// Package P5 (audit fix 10, void instead of delete): cancelling a bill keeps it in S.voidedSales,
// reverses its money on the day of cancellation and its stock, unlinks its order, keeps the invoice number used,
// and lists it as cancelled in the GSTR-1 export. Synthetic data only.
// Run:  node tests/pkg-void.test.js      (exit 1 on any failure). Needs an IST clock:  TZ=Asia/Kolkata
const { loadApp } = require('./harness.js');

var passed = 0, failed = 0;
function test(name, fn){
  try{ fn(); passed++; console.log('  ✓ ' + name); }
  catch(e){ failed++; console.log('  ✗ ' + name + '\n      ' + e.message); }
}
function ok(c, msg){ if(!c) throw new Error(msg || 'assertion failed'); }
function eq(a, b, msg){ if(a !== b) throw new Error((msg || 'values differ') + ': got ' + a + ', expected ' + b); }

function dayKeyAgo(a, n){ var d = new Date(); d.setDate(d.getDate() - n); return a.dbDayKey(d); }
function isoAgo(n){ var d = new Date(); d.setDate(d.getDate() - n); d.setHours(11, 0, 0, 0); return d.toISOString(); }

function fresh(role){
  var a = loadApp();
  a.SAAS.user = { name:'Tester', email:'t@example.com', role: role || 'owner' };
  a.S.sales = []; a.S.girvi = []; a.S.purchases = []; a.S.orders = []; a.S.voidedSales = []; a.S.voidedInvNos = [];
  a.S.dayBook = { opening:null, entries:[], closes:[], accounts:[], reopens:[] };
  a.S.products = [{ id:'p1', name:'Ring', qty:0, unitWeight:2, weight:0, status:'sold', metal:'gold', purity:'22K', _origQty:1 }];
  // the screen and the save are not under test: the confirm and the reason box answer yes at once, the save always works
  a.askReason = function(t, h, ok2, cb){ cb('wrong customer'); };
  a.safeConfirm = function(t, m, yes){ yes(); };
  a.saveToCloud = function(cb){ if(cb) cb(null); };
  a.showCustHistory = function(){}; a.closeCustModal = function(){}; a.renderCustomers = function(){}; a.toast = function(){};
  return a;
}
// A bill made 3 days ago: 6000 cash + 2000 UPI taken, grand 10000 (no GST).
function bill(a, extra){
  var s = { id:'s1', invNo:'INV-001', date:isoAgo(3), customer:'Asha', phone:'9876543210',
    items:[{ pid:'p1', name:'Ring', purity:'22K', metal:'gold', weight:2, qty:1, rate:5000, making:0 }],
    gst:0, discount:0, lockedGrand:10000, advance:8000, payment:'Cash',
    splitPayments:[{ amount:6000, mode:'Cash' }, { amount:2000, mode:'UPI' }] };
  for(var k in extra) s[k] = extra[k];
  a.S.sales.push(s);
  return s;
}
function lines(a, k){ return a.dbAutoLines(k); }
function sum(ls, dir, cashOnly){
  return ls.filter(function(l){ return l.dir === dir && (cashOnly ? !l.nonCash : true); })
           .reduce(function(t, l){ return t + l.amount; }, 0);
}

console.log('\nvoid: the bill is kept');
test('cancelling moves the whole bill to S.voidedSales and out of S.sales', function(){
  var a = fresh(); bill(a);
  a.deleteSale('s1');
  eq(a.S.sales.length, 0, 'live list');
  eq(a.S.voidedSales.length, 1, 'cancelled list');
  var v = a.S.voidedSales[0];
  eq(v.id, 's1'); eq(v.invNo, 'INV-001'); eq(v.customer, 'Asha'); eq(v.reason, 'wrong customer');
  ok(v.items.length === 1 && v.items[0].pid === 'p1', 'items kept whole');
  ok(!!v.voidedOn && !isNaN(new Date(v.voidedOn).getTime()), 'voidedOn is a real timestamp');
  eq(v.voidedBy, 'Tester'); eq(v.voidedRole, 'owner');
});
test('an owner cancels too (no outright delete any more)', function(){
  var a = fresh('owner'); bill(a); a.deleteSale('s1');
  eq(a.S.voidedSales.length, 1);
});
test('staff cannot cancel a bill', function(){
  var a = fresh('staff'); bill(a); a.deleteSale('s1');
  eq(a.S.sales.length, 1); eq(a.S.voidedSales.length, 0);
});
test('a second tap on the same confirm does not cancel twice', function(){
  var a = fresh(); bill(a);
  var yes; a.safeConfirm = function(t, m, y){ yes = y; };
  a.deleteSale('s1'); yes(); yes();
  eq(a.S.voidedSales.length, 1); eq(a.S.voidedInvNos.length, 1);
});
test('stock goes back', function(){
  var a = fresh(); bill(a); a.deleteSale('s1');
  var p = a.S.products[0];
  eq(p.qty, 1); eq(p.status, 'available'); eq(p.weight, 2);
});
test('the invoice number stays used', function(){
  var a = fresh(); bill(a); a.deleteSale('s1');
  ok(a.S.voidedInvNos.indexOf('INV-001') !== -1, 'recorded in voidedInvNos');
  ok(a.invNoInUse('INV-001') === true, 'invNoInUse still says used');
});
test('the audit trail line carries the reason', function(){
  var a = fresh(); bill(a); a.deleteSale('s1');
  ok(/\| reason: wrong customer/.test(a.S.auditLog[0].note), a.S.auditLog[0].note);
});
test('a bill with a refund still cannot be cancelled', function(){
  var a = fresh(); bill(a, { refunds:[{ id:'r1', amount:500, mode:'Cash', date:isoAgo(1) }] });
  a.deleteSale('s1');
  eq(a.S.sales.length, 1); eq(a.S.voidedSales.length, 0);
});
test('a manager is kept off a bill on a closed day (the server refuses it too)', function(){
  var a = fresh('manager'); bill(a);
  a.S.dayBook.closes.push({ date:dayKeyAgo(a, 3), autoIn:0, autoOut:0, manualIn:0, manualOut:0 });
  a.deleteSale('s1');
  eq(a.S.sales.length, 1);
});

console.log('\nvoid: the order is unlinked');
test('the order opens again and can be billed once more', function(){
  var a = fresh(); bill(a);
  a.S.orders = [{ id:'o1', ordNo:'ORD-1', customer:'Asha', status:'delivered', linkedSale:true, billedSaleId:'s1', billedInvNo:'INV-001', statusHistory:[] }];
  a.deleteSale('s1');
  var o = a.S.orders[0];
  ok(!o.billedSaleId && !o.billedInvNo && !o.linkedSale, 'link fields removed');
  eq(o.status, 'ready');
  ok(/cancelled/.test(o.statusHistory[o.statusHistory.length - 1].note), 'history says why');
});
test('an order billed by a different bill is not touched', function(){
  var a = fresh(); bill(a);
  a.S.orders = [{ id:'o2', status:'delivered', billedSaleId:'other', billedInvNo:'INV-009' }];
  a.deleteSale('s1');
  eq(a.S.orders[0].billedSaleId, 'other'); eq(a.S.orders[0].status, 'delivered');
});

console.log('\nvoid: money is reversed on the day of cancellation');
test('the original day keeps its lines; today shows the reversal out', function(){
  var a = fresh(); bill(a);
  var d1 = dayKeyAgo(a, 3), d2 = dayKeyAgo(a, 0);
  var before = lines(a, d1).length;
  a.deleteSale('s1');
  eq(lines(a, d1).length, before, 'original day lines unchanged');
  eq(sum(lines(a, d1), 'in', true), 6000, 'original cash in still there');
  var t = lines(a, d2);
  eq(sum(t, 'out', true), 6000, 'cash reversed today');
  var upi = t.filter(function(l){ return l.nonCash && l.dir === 'out'; });
  ok(upi.length === 1 && upi[0].amount === 2000 && upi[0].mode === 'UPI', 'UPI reversal listed as non-cash: ' + JSON.stringify(upi));
  ok(t.every(function(l){ return l.cat !== 'sale-void-reversal' || /cancelled/.test(l.label); }), 'labelled as cancelled');
});
test('cash flow over the two days nets to zero', function(){
  var a = fresh(); bill(a); a.deleteSale('s1');
  var cf = a.calcCashFlow(dayKeyAgo(a, 5), dayKeyAgo(a, 0));
  eq(cf.cashIn, 6000, 'cash in'); eq(cf.cashOutTotal, 6000, 'cash out'); eq(cf.netCash, 0, 'net'); eq(cf.nonCashIn, 0, 'non-cash in: the 2000 UPI taken on day 1 is reversed on day 3');
});
test('a payment taken later and a reversed payment are both undone correctly', function(){
  var a = fresh();
  bill(a, { extraPayments:[{ id:'x1', amount:1000, mode:'Cash', date:isoAgo(2) }, { id:'x2', amount:300, mode:'Cash', type:'reversal', date:isoAgo(1) }] });
  a.deleteSale('s1');
  var rev = lines(a, dayKeyAgo(a, 0)).filter(function(l){ return l.cat === 'sale-void-reversal' && !l.nonCash; });
  eq(rev.length, 1); eq(rev[0].amount, 6700, '6000 + 1000 - 300'); eq(rev[0].dir, 'out');
});
test('a closed day is never rewritten: the sweep finds nothing to restate', function(){
  var a = fresh(); bill(a);
  var d1 = dayKeyAgo(a, 3), t = a.dbAutoTotals(d1);
  a.S.dayBook.closes.push({ date:d1, autoIn:t.in, autoOut:t.out, manualIn:0, manualOut:0 });
  a.deleteSale('s1');
  var n = -1; a.dbSweepRestatements(function(err, c){ n = c; });
  eq(n, 0, 'days restated'); eq(a.S.dayBook.entries.length, 0, 'no correction entry');
  eq(a.dbAutoTotals(d1).in, t.in, 'closed day in unchanged');
});
test('the cancelled record cannot be changed by a later day book read (reversal is fixed at cancel time)', function(){
  var a = fresh(); bill(a); a.deleteSale('s1');
  var v = a.S.voidedSales[0];
  ok(Array.isArray(v.reversal) && v.reversal.length === 2, 'two modes stored: ' + JSON.stringify(v.reversal));
  v.splitPayments = [];   // even if the copy were edited, the stored reversal drives today's lines
  eq(sum(lines(a, dayKeyAgo(a, 0)), 'out', true), 6000);
});
test('a bill with no money taken posts no reversal', function(){
  var a = fresh(); bill(a, { advance:0, splitPayments:[], payment:'Credit' });
  a.deleteSale('s1');
  eq(a.S.voidedSales[0].reversal.length, 0);
  eq(sum(lines(a, dayKeyAgo(a, 0)), 'out', false), 0);
});
test('sample (demo) bills never reach the Day Book, cancelled or not', function(){
  var a = fresh(); bill(a, { id:'demo-1' });
  a.deleteSale('demo-1');
  eq(sum(lines(a, dayKeyAgo(a, 3)), 'in', false), 0); eq(sum(lines(a, dayKeyAgo(a, 0)), 'out', false), 0);
});

test('mode spelling does not split the reversal, and a blank mode stays blank', function(){
  var a = fresh(); bill(a, { splitPayments:[{ amount:500, mode:'UPI' }, { amount:700, mode:'upi' }, { amount:300, mode:'' }], advance:1500 });
  a.deleteSale('s1');
  var r = a.S.voidedSales[0].reversal;
  ok(r.length === 2, JSON.stringify(r));
  ok(r.some(function(x){ return x.mode === 'UPI' && x.amount === 1200; }) && r.some(function(x){ return x.mode === '' && x.amount === 300; }), JSON.stringify(r));
});
test('cancelling when today is already closed: the sweep restates it, nothing is hidden', function(){
  var a = fresh(); bill(a, { date:new Date().toISOString() });
  var d = dayKeyAgo(a, 0), t = a.dbAutoTotals(d);
  a.S.dayBook.closes.push({ date:d, autoIn:t.in, autoOut:t.out, manualIn:0, manualOut:0, ts:new Date().toISOString() });
  a.deleteSale('s1');
  var n = -1; a.dbSweepRestatements(function(err, c){ n = c; });
  eq(n, 1, 'closed day restated once'); ok(a.S.dayBook.entries.some(function(e){ return e.kind === 'adjust'; }), 'correction entry posted');
});

console.log('\nvoid: GSTR-1 export lists the cancelled bill');
function runExport(a, fn, arg){
  var csv = '';
  a.Blob = function(parts){ csv = parts.join(''); };
  a.URL = { createObjectURL: function(){ return 'blob:x'; }, revokeObjectURL: function(){} };
  a.document.body = { appendChild: function(){}, removeChild: function(){} };
  a.document.createElement = function(){ return { click: function(){}, style: {} }; };
  a.saasActivityLog = function(){};
  a.SAAS.shop = { id:'s', name:'Test Shop', gstin:'27ABCDE1234F1Z0' };
  a[fn](arg);
  return csv.replace(/^﻿/, '').split('\n').map(function(r){ return r.split(','); });
}
test('the export has a Status column and a cancelled row with the number, no value', function(){
  var a = fresh();
  bill(a, { gst:3 });
  bill(a, { id:'s2', invNo:'INV-002', gst:3, items:[{ pid:'p1', name:'Chain', purity:'22K', metal:'gold', weight:3, qty:1, rate:5000, making:0 }] });
  a.deleteSale('s1');
  var rows = runExport(a, '_doGSTR1Export', a.gstrSales(function(){ return true; }));
  var head = rows[0], st = head.indexOf('Status');
  ok(st !== -1, 'Status column');
  var live = rows.filter(function(r){ return r[1] === 'INV-002'; })[0], gone = rows.filter(function(r){ return r[1] === 'INV-001'; })[0];
  ok(live && gone, 'both invoice numbers listed');
  eq(live[st], 'Active'); eq(gone[st], 'Cancelled');
  eq(gone[head.indexOf('Invoice Value')], '0.00'); eq(gone[head.indexOf('Taxable Value (₹)')], '0.00');
  ok(parseFloat(live[head.indexOf('Invoice Value')]) > 0, 'live bill keeps its value');
});
test('a cancelled bill with no GST is not in the GST export', function(){
  var a = fresh(); bill(a, { gst:0 }); a.deleteSale('s1');
  eq(a.gstrSales(function(){ return true; }).length, 0);
});
test('the month filter finds a cancelled bill by its invoice date', function(){
  var a = fresh(); bill(a, { gst:3 }); a.deleteSale('s1');
  var ym = dayKeyAgo(a, 3).slice(0, 7);
  eq(a.gstrSales(function(s){ return a.dbDayKey(s.date).slice(0, 7) === ym; }).length, 1);
  eq(a.gstrSales(function(s){ return a.dbDayKey(s.date).slice(0, 7) === '1999-01'; }).length, 0);
});

console.log('\n' + passed + ' passed, ' + failed + ' failed');
if(failed) process.exit(1);
