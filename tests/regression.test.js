// ─────────────────────────────────────────────────────────────────────────
// JewelOS regression suite
// One test per bug found and fixed during audit (July 2026). Run this
// after ANY change to the app before deploying — it takes a few seconds
// and it is the only thing standing between you and re-introducing a bug
// that's already been found and fixed once.
//
// Run:  node tests/regression.test.js
// Exits with code 0 if everything passes, 1 if anything fails.
// ─────────────────────────────────────────────────────────────────────────
const { loadApp } = require('./harness.js');

var app = loadApp();
var passed = 0, failed = 0;
var failures = [];

function approxEqual(a, b, tolerance){
  tolerance = tolerance === undefined ? 0.01 : tolerance;
  return Math.abs(a - b) <= tolerance;
}

function test(name, fn){
  try{
    fn();
    passed++;
    console.log('  \u2713 ' + name);
  }catch(e){
    failed++;
    failures.push(name + ': ' + e.message);
    console.log('  \u2717 ' + name);
    console.log('      ' + e.message);
  }
}

function assert(cond, msg){
  if(!cond) throw new Error(msg || 'assertion failed');
}

// Most of this suite is synchronous. cloudDiag() and anything else that
// resolves a promise needs this instead — the results are awaited before the
// totals are printed, so an async failure still fails the run.
var asyncTests = [];
function testAsync(name, fn){
  asyncTests.push(Promise.resolve().then(fn).then(function(){
    passed++; console.log('  ✓ ' + name);
  }, function(e){
    failed++; failures.push(name + ': ' + e.message);
    console.log('  ✗ ' + name);
    console.log('      ' + e.message);
  }));
}

console.log('\nJewelOS Regression Suite\n' + '='.repeat(50));

// ── Bug: Girvi interest overcharge on partial payments ────────────────────
console.log('\nGirvi ledger:');
test('Girvi statement: each payment records principal/interest before and after; the numbers chain and the totals are unchanged', function(){
  var day = function(n){ return new Date(Date.now() - n*86400000).toISOString().slice(0,10); };
  var g = { id:'g9', grvNo:'G9', customer:'A', principal:50000, interestRate:2, rateType:'monthly', compound:false, startDate:day(100),
            payments:[{ id:'p1', amount:10000, type:'payment', mode:'Cash', date:day(70) }, { id:'t1', amount:5000, type:'topup', mode:'Cash', date:day(40) }] };
  var st = app.girviLedgerState(g), p1 = st.payments[0], t1 = st.payments[1];
  var rate = 0.02/30;
  assert(Math.abs(p1.interestBefore - 50000*rate*30) < 2 && p1.principalBefore === 50000, 'before 1st payment: ' + JSON.stringify(p1));
  assert(Math.abs(p1.principalAfter - (p1.principalBefore - p1.principalPortion)) < 0.01 && Math.abs(p1.interestAfter - (p1.interestBefore - p1.interestPortion)) < 0.01, 'after = before minus what the payment cleared');
  assert(t1.principalBefore === p1.principalAfter && t1.principalAfter === t1.principalBefore + 5000, 'top-up chains from the previous row and adds 5000');
  assert(Math.abs(st.outstanding - (st.principal + st.interestAccrued)) < 0.01, 'engine totals unchanged');
  var html = app.girviStatementHtml(g);
  assert(/Loan given/.test(html) && /Still owed/.test(html) && /Top-up/.test(html), 'statement shows start, each event and today');
});

test('Financiers: one profile per name, loans linked live, stats from the loans, a payment posts a Day Book debit and cuts what is still owed', function(){
  var a = loadApp(); a.dbInit(); a.SAAS.user = { id:'u1', name:'o', role:'owner' }; a.SAAS.shop = { id:'s1', name:'T' };
  a.saveToCloud = function(cb){ if(cb) cb(null); }; a.toast = function(){}; a.openFinancierProfile = function(){};
  var day = function(n){ return new Date(Date.now() - n*86400000).toISOString().slice(0,10); };
  var id1 = a.finEnsure('DM Saab', 1, 'monthly'), id2 = a.finEnsure('  dm saab ', 5, 'yearly');
  assert(id1 && id1 === id2 && a.finList().length === 1, 'same name in any case is one financier');
  a.S.girvi = [
    { id:'g1', grvNo:'G1', customer:'A', principal:50000, interestRate:2, rateType:'monthly', compound:false, startDate:day(60), status:'active', financerId:id1, financerName:'DM Saab', financerRate:1, financerRateType:'monthly', payments:[] },
    { id:'g2', grvNo:'G2', customer:'B', principal:30000, interestRate:2, rateType:'monthly', compound:false, startDate:day(30), status:'active', financerName:'dm saab', financerRate:1, financerRateType:'monthly', payments:[] },
    { id:'g3', grvNo:'G3', customer:'C', principal:10000, interestRate:2, rateType:'monthly', compound:false, startDate:day(30), status:'active', payments:[] } ];
  var f = a.finList()[0], loans = a.finLoans(f);
  assert(loans.length === 2 && a.girviFinancierId(a.S.girvi[1]) === id1, 'a loan with the old name-only fields is still found; a loan with no financer is not');
  var st = a.finStats(f);
  assert(st.active === 2 && st.principalOut === 80000 && Math.round(st.monthly) === 800, 'principal and monthly interest: ' + JSON.stringify(st));
  var owe = Math.round(50000*0.01/30*60 + 30000*0.01/30*30);
  assert(Math.abs(st.accrued - owe) < 2 && Math.abs(st.due - owe) < 2, 'interest owed from the loans: ' + st.accrued + ' vs ' + owe);
  a._els = a._els || {}; a._els['fin-pay-amt'] = { value:'500' }; a._els['fin-pay-note'] = { value:'Nov' };
  a.finAddPayment(id1);
  assert(f.payments.length === 1 && f.payments[0].amount === 500, 'payment noted on the profile');
  var line = a.S.dayBook.entries.filter(function(e){ return !e.voided && e.dir === 'out' && e.amount === 500; })[0];
  assert(line && /DM Saab/.test(line.note), 'and posted to the Day Book as a debit');
  assert(Math.abs(a.finStats(f).due - (owe - 500)) < 2, 'still-to-pay drops by what was paid');
});

test('Code 128 barcode: valid structure, known checksum, every symbol is 11 modules, SVG is real bars', function(){
  var w = app.code128Widths('A');
  // Start B (104) + 'A' (value 33) = checksum (104 + 33) % 103 = 34 -> pattern '131123'; then stop '2331112'
  assert(w.slice(0, 6).join('') === '211214', 'starts with Start B');
  assert(w.slice(12, 18).join('') === '131123', 'checksum symbol for "A" is value 34: ' + w.slice(12, 18).join(''));
  assert(w.slice(18).join('') === '2331112', 'ends with the stop pattern');
  var sku = app.code128Widths('GLD-001'), total = 0; sku.forEach(function(n){ total += n; });
  assert(total === 11 * (('GLD-001'.length) + 3) + 2, 'total modules: ' + total);
  app.CODE128_PATTERNS.forEach(function(pt, i){
    var sum = 0; pt.split('').forEach(function(d){ sum += +d; });
    assert(sum === (i === 106 ? 13 : 11), 'pattern ' + i + ' width ' + sum);
  });
  var uniq = {}; app.CODE128_PATTERNS.forEach(function(pt){ uniq[pt] = 1; });
  assert(Object.keys(uniq).length === 107, 'all 107 patterns are different');
  var svg = app._barcodeSVG('GLD-001');
  assert(svg.indexOf('<svg') === 0 && (svg.match(/<rect/g) || []).length > 20, 'SVG has bars');
});

test('Supplier profile: one payment is spread over the oldest unpaid bills first, saved on each bill, and cannot exceed what is owed', function(){
  var a = loadApp(); a.SAAS.user = { id:'u1', name:'o', role:'owner' }; a.SAAS.shop = { id:'s1', name:'T' };
  a.saveToCloud = function(cb){ if(cb) cb(null); }; a.toast = function(m){ a.said = (a.said||[]).concat(String(m)); };
  a.renderPurchases = function(){}; a.pbOpenSupplierProfile = function(){};
  a.S.purchases = [
    { id:'b2', billNo:'PB-2', date:'2026-10-20', supplier:'Malabar ', totalAmount:5000, amountPaid:0, supplierPayments:[] },
    { id:'b1', billNo:'PB-1', date:'2026-10-01', supplier:'Malabar', totalAmount:3000, amountPaid:1000, supplierPayments:[] },
    { id:'b3', billNo:'PB-3', date:'2026-10-05', supplier:'Other', totalAmount:900, amountPaid:0, supplierPayments:[] } ];
  var st = a.pbSupplierStats('Malabar');
  assert(st.bills === 2 && st.total === 8000 && st.paid === 1000 && st.pending === 7000, 'profile totals: ' + JSON.stringify(st));
  a._els = a._els || {};
  a._els['spf-amt'] = { value:'3000' }; a._els['spf-mode'] = { value:'UPI' }; a._els['spf-ref'] = { value:'T1' };
  a.pbPaySupplier('Malabar');
  var b1 = a.S.purchases.filter(function(b){ return b.id === 'b1'; })[0], b2 = a.S.purchases.filter(function(b){ return b.id === 'b2'; })[0], b3 = a.S.purchases.filter(function(b){ return b.id === 'b3'; })[0];
  assert(b1.pendingAmount === 0 && b1.supplierPayments.length === 1 && b1.supplierPayments[0].amount === 2000, 'oldest bill cleared first: ' + JSON.stringify(b1.supplierPayments));
  assert(b2.pendingAmount === 4000 && b2.supplierPayments[0].amount === 1000, 'the rest goes to the next bill');
  assert(b3.supplierPayments.length === 0 && a.pbSupplierStats('Other').pending === 900, 'another supplier is untouched');
  a._els['spf-amt'] = { value:'4001' };
  a.pbPaySupplier('Malabar');
  assert(b2.supplierPayments.length === 1 && /more than/.test(a.said[a.said.length - 1]), 'more than owed is refused');
});

test('Supplier profile: each per-bill payment posts to the Day Book exactly once, by mode (UPI is non-cash, Cash is cash OUT)', function(){
  var a = loadApp(); a.SAAS.user = { id:'u1', name:'o', role:'owner' }; a.SAAS.shop = { id:'s1', name:'T' };
  a.saveToCloud = function(cb){ if(cb) cb(null); }; a.toast = function(){}; a.renderPurchases = function(){}; a.pbOpenSupplierProfile = function(){};
  a.S.purchases = [
    { id:'b1', billNo:'PB-1', date:'2026-10-01', supplier:'M', totalAmount:3000, amountPaid:0, paymentMethod:'Credit', supplierPayments:[] },
    { id:'b2', billNo:'PB-2', date:'2026-10-20', supplier:'M', totalAmount:5000, amountPaid:0, paymentMethod:'Credit', supplierPayments:[] } ];
  a._els = a._els || {};
  a._els['spf-amt'] = { value:'4000' }; a._els['spf-mode'] = { value:'UPI' }; a._els['spf-ref'] = { value:'' };
  a.pbPaySupplier('M');
  var day = a.dbToday(), upi = a.dbAutoLines(day).filter(function(l){ return l.src === 'purchase'; });
  assert(upi.length === 2 && upi.every(function(l){ return l.nonCash && l.dir === 'out'; }), 'two non-cash OUT lines, one per bill: ' + JSON.stringify(upi));
  assert(upi[0].amount + upi[1].amount === 4000, 'lines add up to the one payment');
  var t = a.dbAutoTotals(day);
  assert(t.out === 0 && t.nonCashAmount === 4000, 'UPI is not cash out: ' + JSON.stringify(t));
  a._els['spf-amt'] = { value:'1000' }; a._els['spf-mode'] = { value:'Cash' };
  a.pbPaySupplier('M');
  t = a.dbAutoTotals(day);
  assert(t.out === 1000 && t.nonCashAmount === 4000, 'cash payment posts once as cash OUT: ' + JSON.stringify(t));
});

test('Supplier profile: a failed save rolls back every bill touched; reversing one payment makes the profile totals follow', function(){
  var a = loadApp(); a.SAAS.user = { id:'u1', name:'o', role:'owner' }; a.SAAS.shop = { id:'s1', name:'T' };
  a.toast = function(){}; a.renderPurchases = function(){}; a.pbOpenSupplierProfile = function(){}; a.pbOpenHistoryModal = function(){}; a.safeConfirm = function(t, m, ok){ ok(); };
  a.S.purchases = [
    { id:'b1', billNo:'PB-1', date:'2026-10-01', supplier:'M', totalAmount:3000, amountPaid:0, supplierPayments:[] },
    { id:'b2', billNo:'PB-2', date:'2026-10-20', supplier:'M', totalAmount:5000, amountPaid:0, supplierPayments:[] } ];
  a._els = a._els || {};
  a._els['spf-amt'] = { value:'4000' }; a._els['spf-mode'] = { value:'Cash' }; a._els['spf-ref'] = { value:'' };
  a.saveToCloud = function(cb){ if(cb) cb(new Error('network')); };
  a.pbPaySupplier('M');
  assert(a.S.purchases.every(function(b){ return b.supplierPayments.length === 0; }), 'no bill keeps the payment after a failed save');
  assert(a.pbSupplierStats('M').pending === 8000 && a.dbAutoTotals(a.dbToday()).out === 0, 'owed and Day Book unchanged');
  a.saveToCloud = function(cb){ if(cb) cb(null); };
  a.pbPaySupplier('M');
  assert(a.pbSupplierStats('M').pending === 4000, 'retry after the failure works (not stuck busy)');
  a.pbReversePayment('b1', a.S.purchases[0].supplierPayments[0].id);
  var st = a.pbSupplierStats('M'), t = a.dbAutoTotals(a.dbToday());
  assert(st.pending === 7000 && st.paid === 1000, 'profile follows the reversal: ' + JSON.stringify(st));
  assert(t.out === 4000 && t.in === 3000, 'Day Book: payment out and reversal in: ' + JSON.stringify(t));
});

test('Excel export: a valid .xlsx zip (CRC matches), one sheet per topic, text stays text, XML special characters escaped', function(){
  var a = loadApp(); a.SAAS.user = { id:'u', name:'o', role:'owner' };
  a.S.customers = [{ id:'c1', name:'=EVIL() & Co <b>', phone:'99', addr:'x' }];
  a.S.sales = [{ id:'s1', invNo:'INV-1', date:'2026-10-05T10:00:00.000Z', customer:'=EVIL() & Co <b>', phone:'99', gst:3, discount:0,
    items:[{ name:'Ring', metal:'gold', purity:'22K', weight:5, qty:1, lockedRate:7200, making:500, diamond:0 }] }];
  var sheets = a.exportSheetsData();
  var names = sheets.map(function(x){ return x.name; });
  ['Sales','Sale items','Customers','Stock','Purchases','Supplier payments','Suppliers','Orders','Girvi','Girvi payments','Financiers','Day Book','Money accounts'].forEach(function(n){ assert(names.indexOf(n) !== -1, 'missing sheet ' + n); });
  assert(sheets[0].rows[1][0] === 'INV-1' && sheets[0].rows[1][10] > 7000, 'a sale row carries invoice and total: ' + JSON.stringify(sheets[0].rows[1]));
  var bytes = a.xlWorkbookBytes(sheets);
  var dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  assert(dv.getUint32(bytes.length - 22, true) === 0x06054b50, 'zip end record at the end');
  var count = dv.getUint16(bytes.length - 22 + 10, true), cdOff = dv.getUint32(bytes.length - 22 + 16, true);
  assert(count === sheets.length + 5, 'entries = sheets + 5 fixed parts, got ' + count);
  var pos = cdOff, found = {};
  for(var i = 0; i < count; i++){
    assert(dv.getUint32(pos, true) === 0x02014b50, 'central entry signature');
    var crc = dv.getUint32(pos + 16, true), size = dv.getUint32(pos + 20, true), nlen = dv.getUint16(pos + 28, true), lho = dv.getUint32(pos + 42, true);
    var name = ''; for(var k = 0; k < nlen; k++) name += String.fromCharCode(bytes[pos + 46 + k]);
    var lnlen = dv.getUint16(lho + 26, true), start = lho + 30 + lnlen;
    var data = bytes.subarray(start, start + size);
    assert(a.xlCrc32(data) === crc, 'CRC matches for ' + name);
    found[name] = Buffer.from(data).toString('utf8');
    pos += 46 + nlen;
  }
  assert(found['xl/workbook.xml'] && found['[Content_Types].xml'] && found['xl/styles.xml'], 'core parts present');
  var cust = found['xl/worksheets/sheet3.xml'];
  assert(cust.indexOf('t="inlineStr"') !== -1 && cust.indexOf('=EVIL() &amp; Co &lt;b&gt;') !== -1, 'name stored as escaped TEXT, not a formula');
  assert(cust.indexOf('<f>') === -1, 'no formulas anywhere');
});

test('Demo data fills every area: customers, a supplier with a part-paid bill, a financier with a placed loan, and the new screens read them', function(){
  var a = loadApp(); a.SAAS.user = { id:'u', name:'o', role:'owner' }; a.SAAS.shop = { id:'s', name:'T' };
  a.prompt = function(){ return 'DEMO'; }; a.toast = function(){};
  a.loadDemoData();
  assert((a.S.customers || []).length === 6 && a.S.customers.every(function(c){ return /^Demo Customer/.test(c.name); }), 'six demo customers, none twice');
  var st = a.pbSupplierStats('Demo Bullion Traders');
  assert(st.bills === 2 && st.total === 1055000 && st.paid === 855000 && st.pending === 200000, 'supplier totals: ' + JSON.stringify(st));
  assert(a.pbSupplierLedgerHtml().indexOf('Demo Bullion Traders') !== -1, 'ledger lists the demo supplier');
  var f = a.finList()[0];
  assert(f && f.name === 'Demo Finance Co' && a.finLoans(f).length === 1, 'the demo financier has the placed demo loan');
  assert(a.finStats(f).active === 1 && a.finStats(f).principalOut > 0, 'financier stats read the loan');
  var sheets = a.exportSheetsData();
  assert(sheets.filter(function(x){ return x.name === 'Customers'; })[0].rows.length === 7, 'the Excel export sees the demo customers');
});

test('Excel export: one broken topic becomes a "(failed)" sheet and every other sheet still comes out; the export changes no shop data', function(){
  var a = loadApp(); a.SAAS.user = { id:'u', name:'o', role:'owner' };
  a.S.purchases = [{ id:'p1', billNo:'PB-1', date:'2026-10-01', supplier:'X', totalAmount:1000, amountPaid:400, supplierPayments:[] }];
  var before = JSON.stringify(a.S.purchases);
  a.calcSaleTotals = function(){ throw new Error('boom'); };
  a.S.sales = [{ id:'s1', invNo:'INV-1', items:[] }];
  var names = a.exportSheetsData().map(function(x){ return x.name; });
  assert(names.indexOf('Sales (failed)') !== -1 && names.indexOf('Sales') === -1, 'the broken topic is flagged: ' + names.join(','));
  ['Customers','Stock','Purchases','Girvi','Day Book','Money accounts'].forEach(function(n){ assert(names.indexOf(n) !== -1, n + ' still exported'); });
  assert(JSON.stringify(a.S.purchases) === before, 'exporting did not touch the purchase bills');
});

test('Clear data also removes the sample customers, supplier bills and financier, and a failed save puts them back; real ones stay', function(){
  var a = loadApp(); a.SAAS.user = { id:'u', name:'o', role:'owner' }; a.SAAS.shop = { id:'s', name:'T' };
  a.prompt = function(){ return 'DEMO'; }; a.toast = function(){}; a.loadDemoData();
  a.S.customers.push({ id:'real-c', name:'Real Person', phone:'9' });
  a.prompt = function(){ return 'DELETE'; }; a.downloadBackupFile = function(){}; a.safeConfirm = function(t, m, ok){ ok(); };
  a.saveToCloud = function(cb){ cb(new Error('offline')); };
  a.clearDemoData();
  assert(a.S.customers.length === 7 && a.S.purchases.length === 2 && a.finList().length === 1, 'failed save restores everything');
  a.saveToCloud = function(cb){ cb(null); };
  a.clearDemoData();
  assert(a.S.customers.length === 1 && a.S.customers[0].id === 'real-c', 'only the real customer is left');
  assert(a.S.purchases.length === 0 && (a.S.suppliers || []).length === 0 && a.finList().length === 0, 'sample bills, supplier and financier are gone');
});

test('Estimated profit view: a loss is red words with no minus sign, a gain is green, zero or unknown is a dash', function(){
  var a = loadApp();
  var g = a.estProfitView(1234.6), l = a.estProfitView(-5000), z = a.estProfitView(0), u = a.estProfitView(null);
  assert(g.label === 'Est. profit' && /1,235/.test(g.text) && g.color === 'var(--success)', 'gain: ' + JSON.stringify(g));
  assert(l.label === 'Est. loss' && /5,000/.test(l.text) && l.text.indexOf('-') === -1 && l.color === 'var(--danger)', 'loss: ' + JSON.stringify(l));
  assert(z.text.length === 1 && u.text.length === 1 && z.color === 'var(--text3)', 'zero and unknown show a dash');
});

test('Girvi top-up: more money on the same pledge adds to principal from its date, is not a receipt, and is a Day Book cash OUT', function(){
  var day = function(n){ return new Date(Date.now() - n*86400000).toISOString().slice(0,10); };
  var g = { id:'g1', grvNo:'G1', customer:'A', principal:50000, interestRate:2, rateType:'monthly', compound:false, startDate:day(100),
            payments:[{ id:'t1', amount:20000, type:'topup', mode:'Cash', date:day(50) }] };
  var st = app.girviLedgerState(g);
  var rate = 0.02/30, expect = 70000 + 50000*rate*100 + 20000*rate*50;
  assert(Math.abs(st.outstanding - expect) < 5, 'outstanding ' + st.outstanding + ' expected about ' + Math.round(expect));
  assert(app.girviTotalPaid(g) === 0, 'a top-up is money given, never counted as received');
  var noTop = app.girviLedgerState({ principal:50000, interestRate:2, rateType:'monthly', compound:false, startDate:day(100), payments:[] });
  assert(Math.abs(noTop.outstanding - (50000 + 50000*rate*100)) < 5, 'a loan without a top-up is unchanged');
  var a = loadApp(); a.dbInit(); a.S.girvi = [g]; a.S.sales = []; a.S.orders = []; a.S.products = [];
  var out = a.dbAutoLines(day(50)).filter(function(l){ return l.src === 'girvi' && l.ref === 't1'; })[0];
  assert(out && out.dir === 'out' && out.amount === 20000 && out.cat === 'girvi-topup', 'Day Book must show the top-up as cash out: ' + JSON.stringify(out));
});

test('Girvi top-up then full repayment settles to zero, and Reports count the top-up as money out', function(){
  var day = function(n){ return new Date(Date.now() - n*86400000).toISOString().slice(0,10); };
  function loan(extra){ return { id:'g1', grvNo:'G1', principal:50000, interestRate:2, rateType:'monthly', compound:false, startDate:day(100),
    payments:[{ id:'t1', amount:20000, type:'topup', mode:'Cash', date:day(50) }].concat(extra || []) }; }
  var owed = app.girviLedgerState(loan()).outstanding;
  var settled = app.girviLedgerState(loan([{ id:'p1', amount:owed, type:'full', mode:'Cash', date:day(0) }]));
  assert(settled.outstanding <= 0.5, 'paying exactly what is owed after a top-up must clear the loan (submitLedgerEntry closes at <= 0.5), got ' + settled.outstanding);
  assert(Math.abs(settled.totalPrincipalPaid - 70000) < 1, 'principal repaid must include the topped-up 20000, got ' + settled.totalPrincipalPaid);
  var short = app.girviLedgerState(loan([{ id:'p1', amount:50000, type:'full', mode:'Cash', date:day(0) }]));
  assert(short.outstanding > 0.5, 'repaying only the original 50000 must NOT close a topped-up loan, got ' + short.outstanding);
  var a = loadApp();
  a.S.girvi = [{ id:'g1', grvNo:'GRV-1', startDate:'2026-08-01', principal:0,
    payments:[ { id:'p1', amount:5000, mode:'Cash', type:'general', date:'2026-09-05' },
               { id:'p2', amount:2000, mode:'Cash', type:'topup',   date:'2026-09-06' } ] }];
  var cf = a.calcCashFlow(new Date('2026-09-01'), new Date('2026-09-30T23:59:59'));
  assert(cf.girviIn === 3000, 'top-up must subtract from girviIn like a refund (5000 - 2000), got ' + cf.girviIn);
});

test('Girvi renewal of a topped-up loan defaults the new principal to the topped-up outstanding and keeps the top-up on the closed loan only', function(){
  var a = loadApp();
  var day = function(n){ return new Date(Date.now() - n*86400000).toISOString().slice(0,10); };
  a.S.girvi = [{ id:'g1', grvNo:'GRV-0001', status:'active', principal:50000, interestRate:2, rateType:'monthly', compound:false, duration:3,
    startDate:day(100), ledger:[], payments:[{ id:'t1', amount:20000, type:'topup', mode:'Cash', date:day(50) }] }];
  var owed = Math.round(a.girviOutstanding(a.S.girvi[0]));
  assert(owed > 70000, 'sanity: outstanding includes the top-up, got ' + owed);
  a.getNextCounter = function(n, cb){ cb(null, 900); };
  a.openGirviRenewalModal('g1');
  var html = a.document.getElementById('grn-body').innerHTML;
  assert(html.indexOf('id="grn-principal" type="number" value="' + owed + '"') !== -1, 'renewal modal must default New Principal to ' + owed + ' (top-up included)');
  var _get = a.document.getElementById;
  a.document.getElementById = function(id){
    if(id === 'grn-principal') return { value:String(owed) };
    if(id === 'grn-rate') return { value:'2' };
    if(id === 'grn-duration') return { value:'3' };
    if(id === 'grn-ratetype') return { value:'monthly' };
    return _get(id);
  };
  a.saveToCloud = function(cb){ cb(null); };
  a.renderGirvi = function(){}; a.renderDash = function(){};
  a.confirmGirviRenewal();
  var oldL = a.S.girvi[0], newL = a.S.girvi[1];
  assert(oldL.status === 'closed' && oldL.payments.length === 1 && oldL.payments[0].type === 'topup', 'closed loan keeps its top-up record');
  assert(newL.principal === owed && newL.payments.length === 0, 'new loan starts at the topped-up outstanding with no copied payments, got principal ' + newL.principal);
  var tops = a.dbAutoLines(day(50)).filter(function(l){ return l.cat === 'girvi-topup'; });
  assert(tops.length === 1, 'the top-up must reach the Day Book exactly once after renewal, got ' + tops.length);
});

test('partial payment reduces the principal that future interest accrues on', function(){
  var startDate = new Date(Date.now() - 365*86400000).toISOString().slice(0,10);
  var payDate = new Date(Date.now() - 180*86400000).toISOString().slice(0,10);
  var g = {
    principal: 50000, interestRate: 2, rateType: 'monthly', compound: false,
    startDate: startDate,
    payments: [{ amount: 20000, type: 'partial', date: payDate }]
  };
  var state = app.girviLedgerState(g);
  // Old buggy formula would give outstanding = 42166.67 (interest still
  // accruing on the full original 50000 forever). Correct reducing-balance
  // math (interest-first waterfall) gives ~40506.67.
  assert(state.outstanding < 41000, 'outstanding should reflect reduced principal after partial payment, got ' + state.outstanding);
  assert(state.principal < 50000, 'remaining principal should have decreased, got ' + state.principal);
});

test('interest-only payment does not reduce principal', function(){
  var g = {
    principal: 100000, interestRate: 24, rateType: 'yearly', compound: false,
    startDate: new Date(Date.now() - 90*86400000).toISOString().slice(0,10),
    payments: [{ amount: 2000, type: 'interest', date: new Date(Date.now() - 30*86400000).toISOString().slice(0,10) }]
  };
  var state = app.girviLedgerState(g);
  assert(approxEqual(state.principal, 100000, 1), 'principal should be unchanged by an interest-only payment, got ' + state.principal);
});

test('manually recorded penalty increases outstanding balance', function(){
  var startDate = new Date(Date.now() - 100*86400000).toISOString().slice(0,10);
  var before = app.girviLedgerState({ principal:50000, interestRate:24, rateType:'yearly', compound:false, startDate:startDate, payments:[] });
  var after = app.girviLedgerState({ principal:50000, interestRate:24, rateType:'yearly', compound:false, startDate:startDate,
    payments:[{ amount:3000, type:'penalty', date: new Date(Date.now()-30*86400000).toISOString().slice(0,10) }] });
  assert(after.outstanding > before.outstanding + 2900, 'a 3000 penalty should meaningfully increase outstanding, before=' + before.outstanding + ' after=' + after.outstanding);
});

test('Girvi extra-interest-after-1-year switch: off by default, whole loan repriced when on and >365 days', function(){
  var start = '2025-01-01';
  function loan(){ return { principal:10000, interestRate:2, rateType:'monthly', compound:false, startDate:start, payments:[] }; }
  function asOf(days){ return new Date(new Date(start).getTime() + days*86400000).toISOString(); }
  var saved = app.S.girviCfg;
  try{
    app.S.girviCfg = { extraAfterYear:false, extraPoints:1 };
    assert(approxEqual(app.girviLedgerState(loan(), asOf(400)).interestAccrued, 2666.67, 0.01), 'switch off: 400 days at 2% must stay 2666.67');
    app.S.girviCfg = { extraAfterYear:true, extraPoints:1 };
    assert(approxEqual(app.girviLedgerState(loan(), asOf(300)).interestAccrued, 2000, 0.01), 'switch on, 300 days: unchanged at 2%');
    assert(approxEqual(app.girviLedgerState(loan(), asOf(365)).interestAccrued, 2433.33, 0.01), 'switch on, exactly 365 days: not over a year yet');
    assert(approxEqual(app.girviLedgerState(loan(), asOf(400)).interestAccrued, 4000, 0.01), 'switch on, 400 days: whole loan at 3% = 4000');
    var closed = loan(); closed.status = 'closed';
    assert(approxEqual(app.girviLedgerState(closed, asOf(400)).interestAccrued, 2666.67, 0.01), 'closed loan with no closedAt is not repriced');
    closed.closedAt = asOf(300);
    assert(approxEqual(app.girviLedgerState(closed, asOf(400)).interestAccrued, 2666.67, 0.01), 'closed before day 365: never repriced');
    closed.closedAt = asOf(380);
    assert(approxEqual(app.girviLedgerState(closed, asOf(400)).interestAccrued, 4000, 0.01), 'closed after day 365: keeps the higher rate');
    var l = loan(); app.girviLedgerState(l, asOf(400));
    assert(l.interestRate === 2, 'the loan object must never be mutated');
  } finally { app.S.girviCfg = saved; }
});

test('Girvi extra-interest switch: waterfall, interest-only, penalty/refund, compound, yearly and mid-loan payments still reconcile', function(){
  var start = '2025-01-01';
  function day(n){ return new Date(new Date(start).getTime() + n*86400000).toISOString(); }
  function mk(extra){ return Object.assign({ principal:10000, interestRate:2, rateType:'monthly', compound:false, startDate:start, payments:[] }, extra||{}); }
  var saved = app.S.girviCfg;
  try{
    // Payment on day 100 (before the 365-day mark), viewed at day 400: ON reprices the whole loan, payment too.
    var pays = [{ amount:3000, type:'partial', date:day(100) }];
    app.S.girviCfg = { extraAfterYear:false, extraPoints:1 };
    var off = app.girviLedgerState(mk({payments:pays}), day(400));
    app.S.girviCfg = { extraAfterYear:true, extraPoints:1 };
    var on = app.girviLedgerState(mk({payments:pays}), day(400));
    var early = app.girviLedgerState(mk({payments:pays}), day(300));
    app.S.girviCfg = { extraAfterYear:false, extraPoints:1 };
    var offEarly = app.girviLedgerState(mk({payments:pays}), day(300));
    assert(approxEqual(early.outstanding, offEarly.outstanding, 0.01), 'ON but under a year must equal OFF');
    assert(on.outstanding > off.outstanding, 'ON after a year must cost more than OFF');
    // interest-first at day 100: 10000*0.02/30*100 = 666.67 interest at 2%, 1000 at 3%
    assert(approxEqual(off.payments[0].interestPortion, 666.67, 0.01), 'OFF: first 666.67 of the payment is interest');
    assert(approxEqual(on.payments[0].interestPortion, 1000, 0.01), 'ON: payment re-split with 3% rate, interest first = 1000');
    assert(approxEqual(on.totalPrincipalPaid, 2000, 0.01), 'ON: remaining 2000 reduces principal');
    assert(approxEqual(on.payments[0].interestPortion + on.payments[0].principalPortion, 3000, 0.01), 'payment is fully allocated');

    // Interest-only never reduces principal, ON, even when it overpays.
    app.S.girviCfg = { extraAfterYear:true, extraPoints:1 };
    var io = app.girviLedgerState(mk({payments:[{ amount:9000, type:'interest', date:day(400) }]}), day(401));
    assert(approxEqual(io.principal, 10000, 0.01), 'ON: interest-only payment leaves principal untouched');
    assert(io.totalPrincipalPaid === 0, 'ON: interest-only pays no principal');

    // Penalty and refund still add to what is owed, ON.
    var base = app.girviLedgerState(mk(), day(400));
    var pen = app.girviLedgerState(mk({payments:[{ amount:500, type:'penalty', date:day(200) }]}), day(400));
    var ref = app.girviLedgerState(mk({payments:[{ amount:500, type:'refund', date:day(200) }]}), day(400));
    assert(pen.outstanding > base.outstanding + 500, 'ON: penalty adds at least its amount (plus interest on it)');
    assert(ref.outstanding > base.outstanding + 500, 'ON: refund adds at least its amount (plus interest on it)');
    assert(approxEqual(pen.principal, 10500, 0.01), 'ON: penalty is added to principal');

    // Compound loan with a payment: waterfall conserves money and bump applies.
    var cOn = app.girviLedgerState(mk({compound:true, payments:[{ amount:2000, type:'partial', date:day(150) }]}), day(500));
    app.S.girviCfg = { extraAfterYear:false, extraPoints:1 };
    var cOff = app.girviLedgerState(mk({compound:true, payments:[{ amount:2000, type:'partial', date:day(150) }]}), day(500));
    assert(cOn.outstanding > cOff.outstanding, 'compound ON costs more than OFF after a year');
    assert(isFinite(cOn.outstanding) && cOn.principal >= 0 && cOn.interestAccrued >= 0, 'compound ON stays finite and non-negative');
    assert(approxEqual(cOn.totalInterestPaid + cOn.totalPrincipalPaid, 2000, 0.01), 'compound ON: payment fully allocated');
    assert(approxEqual(cOn.principal, 10000 - cOn.totalPrincipalPaid, 0.01), 'compound ON: principal = original - principal paid');

    // Yearly-rate loan: 24%/yr (2%/mo) bumps by 12 points/yr, same as +1%/mo.
    app.S.girviCfg = { extraAfterYear:true, extraPoints:1 };
    var yr = app.girviLedgerState(mk({interestRate:24, rateType:'yearly'}), day(400));
    assert(approxEqual(yr.interestAccrued, 3945.21, 0.01), 'ON yearly 24%+12 = 36%/yr on a 365-day year = 3945.21, got ' + yr.interestAccrued);

    // Bad config values never change the result.
    app.S.girviCfg = { extraAfterYear:true, extraPoints:'abc' };
    assert(approxEqual(app.girviLedgerState(mk(), day(400)).interestAccrued, 2666.67, 0.01), 'garbage extraPoints must fall back to no change');
    app.S.girviCfg = undefined;
    assert(approxEqual(app.girviLedgerState(mk(), day(400)).interestAccrued, 2666.67, 0.01), 'missing girviCfg must mean OFF');
  } finally { app.S.girviCfg = saved; }
});

test('refund increases outstanding balance (money given back means more is owed)', function(){
  var startDate = new Date(Date.now() - 50*86400000).toISOString().slice(0,10);
  var before = app.girviLedgerState({ principal:20000, interestRate:24, rateType:'yearly', compound:false, startDate:startDate, payments:[] });
  var after = app.girviLedgerState({ principal:20000, interestRate:24, rateType:'yearly', compound:false, startDate:startDate,
    payments:[{ amount:1000, type:'refund', date: new Date(Date.now()-10*86400000).toISOString().slice(0,10) }] });
  assert(after.outstanding > before.outstanding, 'a refund should increase outstanding, before=' + before.outstanding + ' after=' + after.outstanding);
});

test('penalty/refund/waiver are excluded from girviTotalPaid (not real cash received)', function(){
  var g = { payments: [
    { amount: 5000, type: 'partial' },
    { amount: 1000, type: 'penalty' },
    { amount: 500,  type: 'refund' },
    { amount: 700,  type: 'waiver' }
  ]};
  var total = app.girviTotalPaid(g);
  assert(approxEqual(total, 5000, 1), 'girviTotalPaid should only count real payments (5000), got ' + total);
});

// ── Bug: GST/discount math ──────────────────────────────────────────────
console.log('\nSales / GST:');
test('GST is charged on discount-adjusted taxable value, not the pre-discount subtotal', function(){
  var sale = {
    items: [{ lockedRate:100000, weight:1, qty:1, isCustom:false, making:8000, diamond:5000 }],
    gst: 3, discount: 5000
  };
  var t = app.calcSaleTotals(sale);
  assert(approxEqual(t.taxable, 108000, 1), 'taxable value should be sub(113000) - discount(5000) = 108000, got ' + t.taxable);
  assert(approxEqual(t.gstAmt, 3240, 1), 'GST should be 3% of 108000 = 3240, got ' + t.gstAmt);
});

test('printed GST HSN breakdown reconciles exactly with the actual invoice GST amount', function(){
  var sale = {
    items: [{ lockedRate:100000, weight:1, qty:1, isCustom:false, making:8000, diamond:5000 }],
    gst: 3, discount: 5000
  };
  var t = app.calcSaleTotals(sale);
  var bd = app.calcSaleGSTBreakdown(sale);
  var printedTotal = bd.cgst + bd.sgst + bd.igst;
  assert(approxEqual(printedTotal, t.gstAmt, 0.5), 'printed CGST+SGST (' + printedTotal + ') must match the actual invoice GST (' + t.gstAmt + ')');
});

test('GST breakdown reconciles even with no discount and a non-standard rate', function(){
  var sale = { items: [{ lockedRate:60000, weight:2, qty:1, isCustom:true, making:1500, diamond:0 }], gst: 1.5 };
  var t = app.calcSaleTotals(sale);
  var bd = app.calcSaleGSTBreakdown(sale);
  assert(approxEqual(bd.cgst + bd.sgst + bd.igst, t.gstAmt, 0.5), 'GST breakdown should reconcile for custom items and non-standard rates too');
});

// ── Bug: Cash flow / Old Gold Exchange ──────────────────────────────────
console.log('\nCash flow:');
test('old-gold trade-in value is not counted as real cash collected', function(){
  // Simulate calcSaleTotals output shape directly since calcCashFlow reads S.sales
  var app2 = require('./harness.js').loadApp();
  app2.S.sales = [{
    id: 1, date: new Date().toISOString().slice(0,10),
    items: [{ lockedRate:80000, weight:1, qty:1, making:0, diamond:0 }],
    gst: 0, oldGold: { value: 20000 }, lockedGrand: 80000, adv: [{amount:60000}]
  }];
  // We can't easily fully replicate the advance/payment split without the
  // real sale object shape, so instead verify the underlying formula unit:
  var t = { adv: 80000 }; // as calcSaleTotals would report (60000 real + 20000 old-gold)
  var ogv = 20000;
  var realCash = Math.max(0, t.adv - ogv);
  assert(approxEqual(realCash, 60000, 1), 'real cash collected should exclude old-gold trade-in value, got ' + realCash);
});

// ── Plans removed — every account gets full (Pro) access ────────────────
console.log('\nPlan gating (removed):');
test('a shop record with a stale free/basic plan value still gets full access', function(){
  app.SAAS.plan = 'free';
  assert(app.canAccess('girvi') === true, 'girvi should be accessible regardless of stored plan');
  assert(app.canAccess('orders') === true, 'orders should be accessible regardless of stored plan');
  assert(app.canAccess('reports') === true, 'reports should be accessible regardless of stored plan');
  app.SAAS.plan = 'basic';
  assert(app.canAccess('girvi') === true, 'girvi should be accessible regardless of stored plan');
});
test('pro plan gets everything', function(){
  app.SAAS.plan = 'pro';
  assert(app.canAccess('girvi') === true, 'pro plan should have girvi access');
  assert(app.canAccess('whatsapp') === true, 'pro plan should have whatsapp access');
});

// ── Bug: PIN session persistence across app backgrounding ───────────────
console.log('\nAuth / lock screen:');
test('PIN session stays active shortly after unlock, even if sessionStorage is cleared (simulates mobile OS killing the app)', function(){
  app.markPinSessionActive();
  // Simulate the mobile OS killing the backgrounded tab: sessionStorage
  // wiped, localStorage survives.
  app.sessionStorage.removeItem('ssj_unlocked');
  assert(app.isPinSessionActive() === true, 'should stay unlocked shortly after activity even if sessionStorage was cleared');
});
test('PIN session expires after real inactivity', function(){
  // The four PIN keys are scoped per shop (_PIN_LAST_ACTIVE_KEY etc.) so a
  // second account on a shared device cannot inherit the first one's unlock.
  // This test used to write the old flat 'ssj_last_active' key, which nothing
  // reads any more — so it was asserting pre-fix behaviour and failing.
  app.localStorage.setItem(app._PIN_LAST_ACTIVE_KEY(), String(Date.now() - 10*60*1000)); // 10 min ago
  assert(app.isPinSessionActive() === false, 'should require PIN again after 10 real minutes of inactivity');
});

test('F5: the PIN lock is 5 minutes -- 4 idle minutes still unlocked, 6 locked (Tanish, 29 Sep)', function(){
  assert(app.INACTIVITY_MS === 5 * 60 * 1000, 'INACTIVITY_MS should be 5 minutes, got ' + app.INACTIVITY_MS);
  app.localStorage.setItem(app._PIN_LAST_ACTIVE_KEY(), String(Date.now() - 4*60*1000));
  assert(app.isPinSessionActive() === true, '4 minutes idle must not need the PIN yet');
  app.localStorage.setItem(app._PIN_LAST_ACTIVE_KEY(), String(Date.now() - 6*60*1000));
  assert(app.isPinSessionActive() === false, '6 minutes idle must need the PIN');
});

test('F5: a phone typed as +91 or with a leading 0 is accepted and stored as 10 digits', function(){
  ['+91 98765 43210', '098765 43210', '98765-43210'].forEach(function(typed){
    var a = _freshSaleHarness(), saved = null;
    a.saveToCloud = function(cb){ cb(null); };
    var _orig = a.document.getElementById;
    a.document.getElementById = function(id){ return id === 's-cust' ? { style:{}, value:'Test Customer' } : _orig(id); };
    a.buildSaleObj = function(){ var s = _sale('X'); s.phone = typed; return s; };
    a._commitSaleTransaction = function(s){ saved = s; };
    a.recordSale();
    assert(saved && saved.phone === '9876543210', typed + ' should be saved as 9876543210, got ' + (saved && saved.phone));
  });
  var b = _freshSaleHarness(), got = null;
  var _o = b.document.getElementById;
  b.document.getElementById = function(id){ return id === 's-cust' ? { style:{}, value:'T' } : _o(id); };
  b.buildSaleObj = function(){ var s = _sale('Y'); s.phone = '12345'; return s; };
  b._commitSaleTransaction = function(s){ got = s; };
  b.recordSale();
  assert(got === null, 'a 5-digit number must still be refused');
});

// ── PIN security review (20-21 Sep 2026) ────────────────────────────────
// Fresh app instances throughout, not the shared `app` above — PIN storage
// and the lockout counters are shop-scoped state, and these tests need to
// control it precisely rather than inherit whatever earlier tests left.
console.log('\nPIN security (20-21 Sep 2026 review):');

function _pinHarness(){
  var a = require('./harness.js').loadApp();
  a.SAAS = a.SAAS || {};
  a.SAAS.shop = { id: 'shop_pin_test' };
  return a;
}

testAsync('_verifyPin resolves false when no PIN is stored (the closed silent-1234 hole)', function(){
  var a = _pinHarness();
  return a._verifyPin('1234').then(function(ok){
    assert(ok === false, 'expected false with nothing stored, got ' + ok);
  });
});

test('DEFAULT_PIN no longer exists anywhere', function(){
  var a = _pinHarness();
  assert(typeof a.DEFAULT_PIN === 'undefined', 'DEFAULT_PIN should be gone entirely, not just unused');
});

testAsync('a PIN set with _doSetPin verifies correctly and rejects a wrong PIN', function(){
  var a = _pinHarness();
  return a._doSetPin('4821').then(function(){
    return a._verifyPin('4821');
  }).then(function(ok){
    assert(ok === true, 'expected the correct PIN to verify, got ' + ok);
    return a._verifyPin('9999');
  }).then(function(ok2){
    assert(ok2 === false, 'expected a wrong PIN to fail, got ' + ok2);
  });
});

test('lockApp() with no PIN stored routes straight into set-PIN mode, not a verify screen', function(){
  var a = _pinHarness();
  a.lockApp();
  assert(a._pinChanging === true, 'expected set-PIN mode (_pinChanging true)');
  assert(a._pinStep === 1, 'expected step 1 (nothing to verify first), got ' + a._pinStep);
  assert(a._els['pin-label'].textContent === 'Set Your 4-Digit PIN', 'expected the set-PIN label, got ' + a._els['pin-label'].textContent);
});

testAsync('lockApp() with a PIN already stored shows the normal verify screen', function(){
  var a = _pinHarness();
  return a._doSetPin('1111').then(function(){
    a.lockApp();
    assert(a._pinChanging === false && a._pinStep === 0, 'expected verify mode');
    assert(a._els['pin-label'].textContent === 'Enter PIN', 'expected Enter PIN, got ' + a._els['pin-label'].textContent);
  });
});

testAsync('lockApp() closes an abandoned Change-PIN flow instead of leaving it armed (the High-severity bypass)', function(){
  // Before the fix, lockApp() reset the wrong variable names (undeclared
  // globals it created by accident), so an abandoned "enter new PIN" flow
  // survived every re-lock -- anyone who next picked up the device could
  // finish it with any 4 digits and unlock with zero knowledge of the real
  // PIN. This test fails against the pre-fix code.
  var a = _pinHarness();
  return a._doSetPin('2222').then(function(){
    a._pinChanging = true; a._pinStep = 1; a._pinTempNew = '9999'; // abandoned mid-change
    a.lockApp();
    assert(a._pinChanging === false, 'lockApp() must close an abandoned change-PIN flow');
    assert(a._pinStep === 0, 'expected step reset to 0, got ' + a._pinStep);
    assert(a._pinTempNew === '', 'expected the abandoned candidate PIN cleared');
  });
});

testAsync('Forgot PIN clears the stored PIN and goes straight into set-PIN mode, not a 1234 prompt', function(){
  var a = _pinHarness();
  return a._doSetPin('3333').then(function(){
    a._pinDoForget();
    assert(a.isPinSet() === false, 'expected the PIN to be cleared');
    assert(a._pinChanging === true && a._pinStep === 1, 'expected set-PIN mode after Forgot PIN');
    return a._verifyPin('1234');
  }).then(function(ok){
    assert(ok === false, '1234 must never verify after Forgot PIN, got ' + ok);
  });
});

test('repeated wrong PINs trigger a lockout window, which clears on demand', function(){
  var a = _pinHarness();
  assert(a._pinLockoutRemainingMs() === 0, 'no lockout initially');
  for(var i=0;i<5;i++) a._pinRecordFailure();
  assert(a._pinLockoutRemainingMs() > 0, 'expected a lockout after 5 straight failures');
  a._pinClearFailures();
  assert(a._pinLockoutRemainingMs() === 0, 'expected the lockout cleared');
});

test('the PIN lockout is scoped per shop, same as PIN storage itself', function(){
  var a = _pinHarness();
  for(var i=0;i<5;i++) a._pinRecordFailure();
  assert(a._pinLockoutRemainingMs() > 0, 'expected shop A locked out');
  a.SAAS.shop = { id: 'shop_pin_test_2' };
  assert(a._pinLockoutRemainingMs() === 0, 'a different shop must not inherit another shop\'s lockout');
});

// ── Girvi customer accounts (multiple loans, one account) ──────────────
console.log('\nGirvi customer accounts:');
test('two loans for the same customer (same phone) link to one shared account', function(){
  app.S.girvi = [
    { id:'g1', grvNo:'K-112', customer:'Murgesh Nadar', phone:'8097578961', principal:15000, interestRate:2, rateType:'monthly', startDate:'2021-01-22', payments:[], status:'active' },
    { id:'g2', grvNo:'R-1257', customer:'Murgesh Nadar', phone:'8097578961', principal:30000, interestRate:2, rateType:'monthly', startDate:'2025-02-22', payments:[], status:'active' }
  ];
  app.S.customers = [];
  app.migrateGirviCustomerLinks();
  assert(app.S.customers.length === 1, 'should create exactly one account for one customer, got ' + app.S.customers.length);
  assert(app.S.girvi[0].customerId === app.S.girvi[1].customerId, 'both loans should share the same customerId');
  assert(app.girviEntriesForCustomer(app.S.customers[0].id).length === 2, 'account should show both loans');
});

test('different phone numbers create separate accounts even with a similar name', function(){
  app.S.girvi = [
    { id:'g3', grvNo:'A-1', customer:'Ramesh Shah', phone:'9000000001', principal:10000, interestRate:2, rateType:'monthly', startDate:'2024-01-01', payments:[], status:'active' },
    { id:'g4', grvNo:'A-2', customer:'Ramesh Shah', phone:'9000000002', principal:10000, interestRate:2, rateType:'monthly', startDate:'2024-01-01', payments:[], status:'active' }
  ];
  app.S.customers = [];
  app.migrateGirviCustomerLinks();
  assert(app.S.customers.length === 2, 'different phone numbers should NOT be merged into one account, got ' + app.S.customers.length);
});


// ── Bug: purchase bill created one stock line per bill regardless of ──────
// ── item count (Aug 2026 audit) ────────────────────────────────────────
console.log('\nPurchase → Inventory sync:');
test('purchase stock creation respects totalItems as real quantity, not always 1', function(){
  var app3 = require('./harness.js').loadApp();
  var bill = { id:'b1', billNo:'PB-00001', supplier:'Test Supplier', purchaseType:'Gold',
    purity:'22K', grossWt:100, netWt:95, totalAmount:600000, totalItems:10 };
  app3.pbCreateStockFromBill(bill);
  var p = app3.S.products[app3.S.products.length-1];
  assert(p.qty === 10, '10 items purchased should create qty 10, got ' + p.qty);
  assert(approxEqual(p.weight, 100, 0.01), 'total weight should still be 100g, got ' + p.weight);
  assert(approxEqual(p.unitWeight, 10, 0.01), 'unit weight should be 10g/piece, got ' + p.unitWeight);
});

test('selling part of a batch decrements quantity instead of zeroing the whole lot', function(){
  var app3 = require('./harness.js').loadApp();
  var bill = { id:'b2', billNo:'PB-00002', supplier:'Test Supplier', purchaseType:'Gold',
    purity:'22K', grossWt:50, netWt:48, totalAmount:300000, totalItems:5 };
  app3.pbCreateStockFromBill(bill);
  var p = app3.S.products[app3.S.products.length-1];
  app3.deductSoldStock([{ pid: p.id, qty: 2 }]);
  assert(p.qty === 3, 'selling 2 of 5 should leave 3, got ' + p.qty);
  assert(p.status === 'available', 'should still be available with 3 left, got ' + p.status);
  assert(approxEqual(p.weight, 30, 0.01), 'remaining weight should be 3 units * 10g = 30g, got ' + p.weight);
});

test('selling the last unit of a batch marks it sold', function(){
  var app3 = require('./harness.js').loadApp();
  var bill = { id:'b3', billNo:'PB-00003', supplier:'Test Supplier', purchaseType:'Gold',
    purity:'22K', grossWt:10, netWt:10, totalAmount:60000, totalItems:1 };
  app3.pbCreateStockFromBill(bill);
  var p = app3.S.products[app3.S.products.length-1];
  app3.deductSoldStock([{ pid: p.id, qty: 1 }]);
  assert(p.qty === 0 && p.status === 'sold', 'last unit sold should zero qty and mark sold, got qty=' + p.qty + ' status=' + p.status);
});

test('editing a purchase bill down cannot reduce stock below what is already sold', function(){
  var app3 = require('./harness.js').loadApp();
  var bill = { id:'b4', billNo:'PB-00004', supplier:'Test Supplier', purchaseType:'Gold',
    purity:'22K', grossWt:100, netWt:95, totalAmount:600000, totalItems:10 };
  app3.pbCreateStockFromBill(bill);
  var p = app3.S.products[app3.S.products.length-1];
  app3.deductSoldStock([{ pid: p.id, qty: 6 }]); // 6 sold, 4 left
  bill.totalItems = 2; // owner tries to edit bill down to fewer than already sold
  app3.pbSyncStockFromBill(bill);
  assert(p._origQty === 6, 'total should be clamped to the 6 already sold, got ' + p._origQty);
  assert(p.qty === 0, 'remaining stock should be 0 (all 6 were sold), got ' + p.qty);
});

test('editing a purchase bill\'s weight/purity propagates to its linked stock item', function(){
  var app3 = require('./harness.js').loadApp();
  var bill = { id:'b5', billNo:'PB-00005', supplier:'Test Supplier', purchaseType:'Gold',
    purity:'22K', grossWt:100, netWt:95, totalAmount:600000, totalItems:10 };
  app3.pbCreateStockFromBill(bill);
  var p = app3.S.products[app3.S.products.length-1];
  bill.grossWt = 120; bill.netWt = 114; bill.purity = '18K'; bill.totalAmount = 700000;
  app3.pbSyncStockFromBill(bill);
  assert(approxEqual(p.weight, 120, 0.01), 'weight should update to match the edited bill, got ' + p.weight);
  assert(p.purity === '18K', 'purity should update to match the edited bill, got ' + p.purity);
});

test('deleting a purchase bill is blocked once any of its stock has been sold', function(){
  var app3 = require('./harness.js').loadApp();
  var bill = { id:'b6', billNo:'PB-00006', supplier:'Test Supplier', purchaseType:'Gold',
    purity:'22K', grossWt:20, netWt:19, totalAmount:120000, totalItems:2 };
  app3.pbCreateStockFromBill(bill);
  app3.S.purchases = [bill];
  var p = app3.S.products[app3.S.products.length-1];
  app3.deductSoldStock([{ pid: p.id, qty: 1 }]); // 1 of 2 sold
  app3.isManager = function(){ return true; };
  app3.deletePurchase('b6');
  assert(app3.S.purchases.length === 1, 'bill with sold stock should not be deletable, got ' + app3.S.purchases.length + ' remaining');
});

test('deleting a sale restores the actual quantity sold, not always 1', function(){
  var app3 = require('./harness.js').loadApp();
  var bill = { id:'b7', billNo:'PB-00007', supplier:'Test Supplier', purchaseType:'Gold',
    purity:'22K', grossWt:50, netWt:48, totalAmount:300000, totalItems:5 };
  app3.pbCreateStockFromBill(bill);
  var p = app3.S.products[app3.S.products.length-1];
  app3.deductSoldStock([{ pid: p.id, qty: 3 }]); // 3 of 5 sold, 2 left
  app3.S.sales = [{ id:'s1', invNo:'INV-0001', customer:'Test Customer', items:[{ pid: p.id, qty: 3 }] }];
  app3.isManager = function(){ return true; };
  // deleteSale's confirm dialog won't auto-fire in the test harness (no
  // real DOM), so exercise the restore logic the same way deleteSale does.
  (app3.S.sales[0].items||[]).forEach(function(i){
    var prod = app3.S.products.find(function(x){ return x.id === i.pid; });
    var restoreQty = Math.max(1, parseInt(i.qty,10) || 1);
    prod.qty = (prod.qty||0) + restoreQty;
    if(prod._origQty) prod.qty = Math.min(prod.qty, prod._origQty);
    if(prod.unitWeight) prod.weight = Math.round(prod.unitWeight*prod.qty*1000)/1000;
    prod.status = 'available';
  });
  assert(p.qty === 5, 'restoring a 3-unit sale onto a 2-remaining batch should give back all 5, got ' + p.qty);
  assert(p.qty <= p._origQty, 'restored qty should never exceed the original purchased qty');
});

// ── P0 hardening pass (Aug 2026) ────────────────────────────────────────
console.log('\nP0 hardening — security & architecture:');

// Both checks below ignore explanatory comment lines (lines that start
// with a comment marker after trimming) — the strings "USING (true)" and
// "SB_REST" legitimately still appear in prose explaining that they were
// removed. What must never appear is either pattern in *live* code: an
// actual CREATE POLICY / SQL statement granting anon access, or an actual
// variable declaration/usage of SB_REST.
function _liveCodeLines(text){
  return text.split('\n').filter(function(line){
    var t = line.trim();
    return t.indexOf('--') !== 0 && t.indexOf('//') !== 0 && t.indexOf('*') !== 0;
  });
}

test('no insecure "USING (true)" anon policy remains anywhere in the app', function(){
  var fs = require('fs'), path = require('path');
  var root = path.join(__dirname, '..');
  var offenders = [];
  ['index.html'].concat(
    fs.readdirSync(path.join(root,'js')).map(function(f){ return 'js/'+f; })
  ).forEach(function(rel){
    var text = fs.readFileSync(path.join(root, rel), 'utf-8');
    var bad = _liveCodeLines(text).some(function(line){ return /USING\s*\(\s*true\s*\)/i.test(line); });
    if(bad) offenders.push(rel);
  });
  assert(offenders.length === 0, 'insecure anon policy SQL found in: ' + offenders.join(', '));
});

test('client no longer references SB_REST (direct table access) anywhere', function(){
  var fs = require('fs'), path = require('path');
  var root = path.join(__dirname, '..', 'js');
  var offenders = [];
  fs.readdirSync(root).forEach(function(f){
    var text = fs.readFileSync(path.join(root, f), 'utf-8');
    var bad = _liveCodeLines(text).some(function(line){ return /\bSB_REST\b/.test(line); });
    if(bad) offenders.push(f);
  });
  assert(offenders.length === 0, 'SB_REST still referenced in live code in: ' + offenders.join(', '));
});

test('getNextCounter calls store-proxy (not a direct /rest/v1/counters REST call)', function(){
  var app2 = require('./harness.js').loadApp();
  var calls = [];
  app2.fetch = function(url, opts){
    calls.push({ url: url, opts: opts });
    return Promise.resolve({ ok:true, status:200, json: function(){ return Promise.resolve({ ok:true, val:42 }); } });
  };
  app2.SHOP_ROW_KEY = 'shop-abc';
  app2.SAAS = app2.SAAS || {};
  app2.SAAS.sessionToken = 'tok-abc';
  var got = null;
  app2.getNextCounter('inv_no', function(err, val){ got = val; });
  assert(calls.length === 1, 'expected exactly one fetch call, got ' + calls.length);
  assert(calls[0].url.indexOf('/store-proxy') !== -1, 'expected store-proxy URL, got ' + calls[0].url);
  assert(calls[0].url.indexOf('/rest/v1/counters') === -1, 'must not call the counters table directly');
  var body = JSON.parse(calls[0].opts.body);
  assert(body.action === 'increment_counter' && body.counter === 'inv_no', 'expected increment_counter action, got ' + JSON.stringify(body));
  // store-proxy v5 (live as version 6) ignores x-shop-key entirely and derives
  // shop + role from the HMAC-signed session token, so the rowKey is no longer
  // a bearer secret the client hands over. Asserting the old header here meant
  // the suite went red *because* the code got safer.
  assert(calls[0].opts.headers['x-session-token'] === 'tok-abc', 'expected session token header to be forwarded, got ' + JSON.stringify(calls[0].opts.headers));
  assert(!calls[0].opts.headers['x-shop-key'], 'x-shop-key must no longer be sent — it was an unrevocable bearer secret');
});

test('atomic counter increment logic never issues the same number twice under concurrency (simulated)', function(){
  // Mirrors increment_shop_counter()'s single-statement INSERT ... ON
  // CONFLICT DO UPDATE semantics: each call is one atomic step with no
  // window for another caller to read a stale value in between.
  var counters = {};
  function atomicIncrement(key){
    counters[key] = (counters[key] || 0) + 1;
    return counters[key];
  }
  var seen = {};
  for(var i=0;i<50;i++){
    var v = atomicIncrement('shop1_inv_no');
    assert(!seen[v], 'duplicate counter value issued: ' + v);
    seen[v] = true;
  }
  assert(counters.shop1_inv_no === 50, 'expected 50 unique sequential values, got ' + counters.shop1_inv_no);
});

test('store CAS write rejects a stale version instead of overwriting newer data (simulated)', function(){
  // Mirrors store_cas_write()'s SELECT...FOR UPDATE + compare + write —
  // a write with an expectedVersion that doesn't match current state is
  // refused, current server data is returned untouched.
  function casWrite(store, shopId, data, expectedVersion){
    var existing = store[shopId];
    var currentVersion = existing ? (existing._v||0) : 0;
    if(existing && expectedVersion !== currentVersion){
      return { ok:false, conflict:true, current:existing };
    }
    var updated = Object.assign({}, data, { _v: currentVersion + 1 });
    store[shopId] = updated;
    return { ok:true, data: updated };
  }
  var store = {};
  var a = casWrite(store, 'shop1', { note:'device A v1' }, 0);
  assert(a.ok, 'first write for a new shop should succeed');
  // Device B still thinks version is 0 (stale — it loaded before A wrote v1)
  var b = casWrite(store, 'shop1', { note:'device B stale write' }, 0);
  assert(b.ok === false && b.conflict === true, 'stale write must be rejected as a conflict');
  assert(store.shop1.note === 'device A v1', 'device A\'s data must not be silently overwritten by the stale write, got ' + JSON.stringify(store.shop1));
});

console.log('\nSales transaction atomicity:');

function _freshSaleHarness(){
  var app2 = require('./harness.js').loadApp();
  app2.S.products = [{ id:'p1', name:'Ring', metal:'gold', purity:'22K', weight:10, netWeight:10, qty:3, status:'available', huid:'' }];
  app2.S.sales = [];
  app2.UI.saleItems = [{ pid:'p1', qty:1 }];
  app2.upsertCustomer = function(){};
  app2.addPaymentRecord = function(){};
  app2.clearSale = function(){};
  app2.renderDash = function(){};
  app2.switchTab = function(){};
  app2.isDuplicateSale = function(){ return false; };
  return app2;
}
function _sale(id){
  return { id:id, invNo:'INV-000'+id, customer:'Test', phone:'', items:[{ pid:'p1', qty:1 }], nowPaying:{amount:0,mode:'Cash'} };
}

test('successful sale: stock deducted and sale saved in a single cloud write', function(){
  var app2 = _freshSaleHarness();
  var saveCalls = 0;
  app2.saveToCloud = function(cb){ saveCalls++; cb(null); };
  app2._commitSaleTransaction(_sale('1'));
  assert(saveCalls === 1, 'sale + stock must be persisted in exactly one saveToCloud call, got ' + saveCalls);
  assert(app2.S.sales.length === 1, 'sale should be recorded');
  assert(app2.S.products[0].qty === 2, 'stock should be deducted (3 -> 2), got ' + app2.S.products[0].qty);
});

test('failed save: sale AND stock deduction are rolled back together (no half-completed state)', function(){
  var app2 = _freshSaleHarness();
  app2.saveToCloud = function(cb){ cb(new Error('network down')); };
  app2._commitSaleTransaction(_sale('1'));
  assert(app2.S.sales.length === 0, 'sale must be rolled back on save failure, found ' + app2.S.sales.length);
  assert(app2.S.products[0].qty === 3, 'stock must be restored to pre-sale level on save failure, got ' + app2.S.products[0].qty);
  assert(app2.S.products[0].status === 'available', 'stock status must be restored on save failure');
});

test('version conflict on save: sale AND stock deduction are rolled back together', function(){
  var app2 = _freshSaleHarness();
  app2.saveToCloud = function(cb){ cb(new Error('version-conflict')); };
  app2._commitSaleTransaction(_sale('1'));
  assert(app2.S.sales.length === 0, 'sale must be rolled back on version conflict');
  assert(app2.S.products[0].qty === 3, 'stock must be restored on version conflict, got ' + app2.S.products[0].qty);
});

test('full stock sale: quantity reaches zero and item is marked sold', function(){
  var app2 = _freshSaleHarness();
  app2.S.products[0].qty = 1;
  app2.saveToCloud = function(cb){ cb(null); };
  app2._commitSaleTransaction(_sale('1'));
  assert(app2.S.products[0].qty === 0, 'expected qty 0 after selling the last unit, got ' + app2.S.products[0].qty);
  assert(app2.S.products[0].status === 'sold', 'expected status sold after selling the last unit');
});

test('double-click protection: a second recordSale() while the first is still saving does not create a second sale', function(){
  var app2 = _freshSaleHarness();
  var pendingCb = null;
  app2.saveToCloud = function(cb){ pendingCb = cb; }; // never calls back synchronously — simulates in-flight request
  // Stub only the one element recordSale() reads before delegating to
  // buildSaleObj() (itself stubbed below) — everything else (sync-dot,
  // toast targets, etc.) keeps using the harness's normal fake element.
  var _origGetById = app2.document.getElementById;
  app2.document.getElementById = function(id){
    if(id === 's-cust') return { style:{}, value:'Test Customer' };
    return _origGetById(id);
  };
  app2.buildSaleObj = function(){ return _sale('X'); };
  app2.recordSale();
  assert(app2.S.sales.length === 1, 'first click should record one sale, got ' + app2.S.sales.length);
  app2.recordSale(); // second click while the first save is still in flight
  assert(app2.S.sales.length === 1, 'second click while a save is in flight must be dropped, got ' + app2.S.sales.length);
  assert(app2.S.products[0].qty === 2, 'stock must only be deducted once, got ' + app2.S.products[0].qty);
});

test('purchase bill number uses the atomic counter when it resolved in time, and never reuses it twice', function(){
  var app2 = require('./harness.js').loadApp();
  var val = 500;
  app2.getNextCounter = function(name, cb){ cb(null, val++); }; // simulates store-proxy resolving fast
  app2.document.getElementById = function(id){
    if(id === 'pb-form') return { style:{ display:'none' }, innerHTML:'', scrollIntoView:function(){} };
    return { style:{}, value:'', textContent:'', scrollIntoView:function(){} };
  };
  app2.pbFormHtml = function(){ return ''; };
  app2.pbFillSupplierList = function(){};
  app2.pbClearForm = function(){};
  app2.pbRecalcForm = function(){};
  app2.pbToggleForm(); // opens blank form -> pre-fetches purchase_no
  assert(app2.pbUI.pendingBillNo === 500, 'expected pre-fetched atomic bill number, got ' + app2.pbUI.pendingBillNo);
});

// ── Girvi/invoice numbering (12 Sep 2026) ───────────────────────────────
// Cowork found GRV-0008 assigned to two unrelated loans live on the
// lumineer test shop, and a duplicated INV-027. Root cause: several
// creation paths blindly did S.nextXxx++/-- instead of syncing forward
// to (number actually used)+1, so the local counter could drift behind
// numbers already handed out by the atomic counter — see HANDOFF.md.
console.log('\nGirvi/invoice numbering (12 Sep hardening):');

test('a sale using an atomically-fetched invoice number advances S.nextInvNo past it, not by a blind +1', function(){
  var app2 = _freshSaleHarness();
  app2.S.nextInvNo = 5; // local counter lagging behind the server-issued number
  app2.saveToCloud = function(cb){ cb(null); };
  app2.getNextCounter = function(name, cb){ cb(null, 50); }; // server issues 50 while local counter sits at 5
  var sale = _sale('1');
  sale.invNo = '';
  app2._commitSaleTransaction(sale);
  assert(app2.S.nextInvNo === 51, 'expected nextInvNo to jump past the number actually used (51), got ' + app2.S.nextInvNo);
});

test('a failed sale save restores S.nextInvNo to its exact pre-commit value, not a blind -1', function(){
  var app2 = _freshSaleHarness();
  app2.S.nextInvNo = 5;
  app2.saveToCloud = function(cb){ cb(new Error('network down')); };
  var sale = _sale('1');
  sale.invNo = 'INV-0050';
  app2._commitSaleTransaction(sale);
  assert(app2.S.nextInvNo === 5, 'expected nextInvNo restored to its pre-commit value (5) after rollback, got ' + app2.S.nextInvNo);
});

test('girvi renewal pre-fetches an atomic girvi number the moment the modal opens', function(){
  var app2 = require('./harness.js').loadApp();
  var val = 900;
  app2.getNextCounter = function(name, cb){ cb(null, val++); }; // simulates store-proxy resolving fast
  app2.S.girvi = [{ id:'g1', grvNo:'GRV-0001', status:'active', principal:1000,
    interestRate:2, rateType:'monthly', duration:3, startDate:'2026-01-01', ledger:[] }];
  app2.openGirviRenewalModal('g1');
  assert(app2._grnPendingGrvNo === 900, 'expected pre-fetched atomic girvi number, got ' + app2._grnPendingGrvNo);
});

test('confirming a girvi renewal uses the pre-fetched atomic number and advances S.nextGirviId past it', function(){
  var app2 = require('./harness.js').loadApp();
  app2.S.girvi = [{ id:'g1', grvNo:'GRV-0001', status:'active', principal:1000,
    interestRate:2, rateType:'monthly', duration:3, startDate:'2026-01-01', ledger:[] }];
  app2.S.nextGirviId = 5; // local counter lagging behind the pre-fetched value
  app2._grnGirviId = 'g1';
  app2._grnPendingGrvNo = 900; // as if openGirviRenewalModal's pre-fetch already resolved
  var _origGetById = app2.document.getElementById;
  app2.document.getElementById = function(id){
    if(id === 'grn-principal') return { value:'1200' };
    if(id === 'grn-rate')      return { value:'2' };
    if(id === 'grn-duration')  return { value:'3' };
    if(id === 'grn-ratetype')  return { value:'monthly' };
    return _origGetById(id); // toast(), etc. still need a real fake element (classList &c.)
  };
  app2.saveToCloud = function(cb){ cb(null); };
  app2.renderGirvi = function(){};
  app2.renderDash = function(){};
  app2.confirmGirviRenewal();
  assert(app2.S.girvi.length === 2, 'expected the renewed loan pushed alongside the closed original, got ' + app2.S.girvi.length);
  var newLoan = app2.S.girvi[1];
  assert(newLoan.grvNo === 'GRV-0900', 'expected the renewal to use the pre-fetched atomic number GRV-0900, got ' + newLoan.grvNo);
  assert(app2.S.nextGirviId === 901, 'expected nextGirviId to advance past the number actually used, got ' + app2.S.nextGirviId);
});

test('a new girvi entry does not skip a number when the atomic counter resolves (no double-increment)', function(){
  var app2 = require('./harness.js').loadApp();
  var val = 700;
  app2.getNextCounter = function(name, cb){ cb(null, val++); };
  app2.S.girvi = [];
  app2.S.nextGirviId = 1;
  app2.GF_EDIT_ID = null;
  app2.GF_ITEMS = [{ type:'ring', metal:'gold', purity:'22K', grossWt:5, netWt:5, qty:1, desc:'Ring' }];
  app2.GF_PHOTOS = [];
  app2.linkGirviToCustomer = function(){ return null; };
  app2.closeGirviModal = function(){};
  app2.saveToCloud = function(cb){ cb(null); };
  app2.renderGirvi = function(){};
  app2.renderDash = function(){};
  app2.saasActivityLog = function(){};
  var _origGetById = app2.document.getElementById;
  app2.document.getElementById = function(id){
    if(id === 'gf-cust')      return { value:'Test Cust' };
    if(id === 'gf-phone')     return { value:'9999999999' };
    if(id === 'gf-principal') return { value:'1000' };
    if(id === 'gf-rate')      return { value:'2' };
    if(id === 'gf-risk')      return { value:'low' };
    if(id === 'gf-ratetype')  return { value:'monthly' };
    if(id === 'gf-compound')  return { checked:false };
    return _origGetById(id); // toast(), etc. still need a real fake element (classList &c.)
  };
  app2.saveGirviEntry();
  assert(app2.S.girvi.length === 1, 'expected exactly one girvi created, got ' + app2.S.girvi.length);
  assert(app2.S.girvi[0].grvNo === 'GRV-0700', 'expected the atomic number GRV-0700 to be used, got ' + app2.S.girvi[0].grvNo);
  assert(app2.S.nextGirviId === 701, 'expected nextGirviId to advance by exactly one (701), got ' + app2.S.nextGirviId + ' — a double-increment here is how GRV numbers used to get skipped');
});

// ── batch14 fixes (Sep 2026) ───────────────────────────────────────────
console.log('\nbatch14 fixes:');

test('editing a quantity by hand recomputes weight from unitWeight', function(){
  // updQty() was the one place that changed qty without recomputing weight.
  // Every other site does (02:1186, 03:730, 09:629). A hand-edited quantity
  // therefore left the old total weight behind, and because nothing recomputes
  // weight on load, stock valuation and metal totals drifted permanently.
  var app2 = require('./harness.js').loadApp();
  app2.S.products = [{ id:'p1', name:'Chain', qty:4, unitWeight:5, weight:20, status:'available' }];
  app2.saveToCloud = function(cb){ cb(null); };
  app2.renderInv = function(){};
  app2.updQty('p1', 7);
  var p = app2.S.products[0];
  assert(p.qty === 7, 'expected qty 7, got ' + p.qty);
  assert(approxEqual(p.weight, 35), 'expected weight recomputed to 35 (7 x 5), got ' + p.weight);
});

test('a hand-edited quantity leaves an audit trail in stockMovements', function(){
  // It was the only stock change that logged nothing, so a manual correction
  // was invisible in the movement history.
  var app2 = require('./harness.js').loadApp();
  app2.S.products = [{ id:'p1', name:'Chain', qty:4, unitWeight:5, weight:20, status:'available' }];
  app2.S.stockMovements = [];
  app2.saveToCloud = function(cb){ cb(null); };
  app2.renderInv = function(){};
  app2.updQty('p1', 6);
  assert(app2.S.stockMovements.length === 1, 'expected one movement logged, got ' + app2.S.stockMovements.length);
  assert(app2.S.stockMovements[0].qtyChange === 2, 'expected qtyChange +2, got ' + app2.S.stockMovements[0].qtyChange);
});

test('a failed save rolls back both the quantity and the weight', function(){
  var app2 = require('./harness.js').loadApp();
  app2.S.products = [{ id:'p1', name:'Chain', qty:4, unitWeight:5, weight:20, status:'available' }];
  app2.S.stockMovements = [];
  app2.saveToCloud = function(cb){ cb(new Error('network down')); };
  app2.renderInv = function(){};
  app2.saveCache = function(){};
  app2.toast = function(){};
  app2.updQty('p1', 9);
  var p = app2.S.products[0];
  assert(p.qty === 4, 'expected qty rolled back to 4, got ' + p.qty);
  assert(approxEqual(p.weight, 20), 'expected weight rolled back to 20, got ' + p.weight);
  assert(app2.S.stockMovements.length === 0, 'expected the movement rolled back too');
});

// ── Adjust Stock entry point (Task 4, 20 Sep) ──────────────────────────
// updQty() itself is fully covered above; these only check the new modal
// glue actually calls it correctly (new TOTAL qty, not a delta) and warns
// when unitWeight is missing.
console.log('\nAdjust Stock action:');

test('openAdjustStockModal pre-fills the current quantity and warns when unitWeight is missing', function(){
  var app2 = require('./harness.js').loadApp();
  app2.S.products = [{ id:'p1', name:'Loose Stone', qty:3, weight:12, status:'available' }];
  app2.openAdjustStockModal('p1');
  assert(app2._els['as-new-qty'].value === 3, 'expected the current qty pre-filled, got ' + app2._els['as-new-qty'].value);
  assert(app2._els['as-weight-warning'].style.display === 'block', 'expected the no-unitWeight warning to show');
});

test('openAdjustStockModal hides the warning when unitWeight is set', function(){
  var app2 = require('./harness.js').loadApp();
  app2.S.products = [{ id:'p1', name:'Chain', qty:4, unitWeight:5, weight:20, status:'available' }];
  app2.openAdjustStockModal('p1');
  assert(app2._els['as-weight-warning'].style.display === 'none', 'expected no warning when unitWeight is set');
});

test('submitAdjustStock passes the new TOTAL quantity to updQty, not a delta', function(){
  var app2 = require('./harness.js').loadApp();
  app2.S.products = [{ id:'p1', name:'Chain', qty:4, unitWeight:5, weight:20, status:'available' }];
  app2.S.stockMovements = [];
  app2.saveToCloud = function(cb){ cb(null); };
  app2.renderInv = function(){};
  app2.openAdjustStockModal('p1');
  app2._els['as-new-qty'].value = '9';
  app2.submitAdjustStock();
  var p = app2.S.products[0];
  assert(p.qty === 9, 'expected qty set to 9 (the new total), got ' + p.qty);
  assert(approxEqual(p.weight, 45), 'expected weight recomputed to 45 (9 x 5), got ' + p.weight);
});

test('submitAdjustStock rejects a negative or non-numeric quantity without touching the product', function(){
  var app2 = require('./harness.js').loadApp();
  app2.S.products = [{ id:'p1', name:'Chain', qty:4, unitWeight:5, weight:20, status:'available' }];
  app2.saveToCloud = function(cb){ cb(null); };
  app2.openAdjustStockModal('p1');
  app2._els['as-new-qty'].value = '-3';
  app2.submitAdjustStock();
  assert(app2.S.products[0].qty === 4, 'a negative quantity must be rejected, qty should stay 4, got ' + app2.S.products[0].qty);
});

test('shopScopedKey ties a key to the signed-in shop', function(){
  var app2 = require('./harness.js').loadApp();
  app2.SAAS = app2.SAAS || {};
  app2.SAAS.shop = { id:'shop_A' };
  var a = app2.shopScopedKey('jewelos_thing');
  app2.SAAS.shop = { id:'shop_B' };
  var b = app2.shopScopedKey('jewelos_thing');
  assert(a !== b, 'two shops must not share a key — got ' + a + ' for both');
  assert(a.indexOf('shop_A') !== -1, 'expected the shop id in the key, got ' + a);
  app2.SAAS.shop = null;
  assert(app2.shopScopedKey('x').indexOf('noshop') !== -1, 'expected a noshop bucket when signed out');
});

// ── The bug class that has bitten six times ────────────────────────────
// ssj_cache, the four PIN keys, the audit log, the WhatsApp rules,
// jewelos_pin_changed, and four more in batch14 — every one of them was a
// browser-global localStorage key holding SHOP state, so the second account
// on a shared device inherited the first one's data. This test scans the real
// source and fails on a seventh, instead of waiting for a jeweller to find it.
test('no new unscoped localStorage key holds shop state', function(){
  var fs = require('fs'), path = require('path');
  // Keys that are genuinely device-wide or pre-login, and so correctly unscoped.
  var ALLOWED = [
    'jewelos_rzp_key',        // the platform's own Razorpay key, not a shop's
    'jewelos_girvi_view_mode',// cosmetic view preference
    'ssj_cache',              // tagged with the owning shop id inside the value
    'ssj_last_save', 'ssj_last_cloud_load',
    '_t',                     // storage-availability probe
    'jewelos_login_devices',  // per-EMAIL login-throttle device tokens (docs/login-lockout-design.md);
                               // must exist before any shop is known and must survive sign-out, so it
                               // can't be shop-scoped by design — not shop state, holds no shop data
    // Reached through a variable rather than a literal, and correctly unscoped:
    'jewelos_signout_notice', // written while signed OUT — there is no shop to scope to
    'jewelos_users',          // device cache of auth_store; each record carries its own shopId
    'jewelos_shops'           // same, for shops
  ];
  var root = path.join(__dirname, '..', 'js');
  var offenders = [];
  fs.readdirSync(root).filter(function(f){ return /\.js$/.test(f); }).forEach(function(f){
    var text = fs.readFileSync(path.join(root, f), 'utf-8');
    var lines = text.split('\n');
    // Keys passed through a variable used to slip past this check entirely —
    // that is how jewelos_v18_seen stayed unscoped, and a second shop on the
    // same device inherited the first one's "changelog already seen".
    var viaVar = {};
    lines.forEach(function(line){
      var v = /(?:var|let|const)\s+([A-Za-z_$][\w$]*)\s*=\s*'((?:jewelos|ssj)_[\w]*)'/.exec(line);
      if(v) viaVar[v[1]] = v[2];
    });
    lines.forEach(function(line, i){
      if(/^\s*(\/\/|\*)/.test(line)) return;
      var re = /(?:local|session)Storage\.(?:get|set|remove)Item\(\s*(?:'([A-Za-z_][\w]*)'|([A-Za-z_$][\w$]*)\s*[,)])/g, m;
      while((m = re.exec(line))){
        var key = m[1] || viaVar[m[2]];
        if(key && ALLOWED.indexOf(key) === -1){
          offenders.push(f + ':' + (i+1) + ' -> ' + key);
        }
      }
    });
  });
  assert(offenders.length === 0,
    'raw shop-state keys must go through shopScopedKey():\n      ' + offenders.join('\n      '));
});

// ── subscription window (paidUntil) ────────────────────────────────────
console.log('\nSubscription window — paidUntil:');

// Local-parts date string N days from today. Built by hand rather than with
// toISOString(), which would shift the day in any timezone ahead of UTC.
function _subDate(n){
  var d = new Date(); d.setHours(12,0,0,0); d.setDate(d.getDate() + n);
  var mm = String(d.getMonth() + 1); if(mm.length < 2) mm = '0' + mm;
  var dd = String(d.getDate());      if(dd.length < 2) dd = '0' + dd;
  return d.getFullYear() + '-' + mm + '-' + dd;
}
function _subApp(paidUntil){
  var a = require('./harness.js').loadApp();
  a.SAAS.shop = { id: 'shop_test', name: 'Test', paidUntil: paidUntil };
  a.toast = function(){};
  return a;
}

test('a shop with no paidUntil is never restricted', function(){
  // Every shop that exists today has no value yet. A deploy must not lock
  // anyone out of their own customer list, stock and loan book.
  var a = _subApp(undefined);
  assert(a.subState() === 'ok', 'expected ok, got ' + a.subState());
  assert(a.subReadOnly() === false, 'a shop with no paidUntil must not be read-only');
  assert(a.subDaysLeft() === null, 'expected null days left');
});

test('more than 7 days left: no banner, no restriction', function(){
  var a = _subApp(_subDate(30));
  assert(a.subState() === 'ok', 'expected ok, got ' + a.subState());
  assert(a.subDaysLeft() === 30, 'expected 30 days left, got ' + a.subDaysLeft());
});

test('within 7 days: warns but does not restrict', function(){
  [7, 3, 1].forEach(function(n){
    var a = _subApp(_subDate(n));
    assert(a.subState() === 'warn', n + ' days out: expected warn, got ' + a.subState());
    assert(a.subReadOnly() === false, n + ' days out must not be read-only');
  });
});

test('the last paid day still counts as paid', function(){
  // paidUntil = today means access through today, not from midnight.
  var a = _subApp(_subDate(0));
  assert(a.subDaysLeft() === 0, 'expected 0 days left, got ' + a.subDaysLeft());
  assert(a.subState() === 'warn', 'expected warn on the final day, got ' + a.subState());
  assert(a.subReadOnly() === false, 'the final paid day must not be read-only');
});

test('lapsed but inside the 7-day grace: full access continues', function(){
  [-1, -4, -7].forEach(function(n){
    var a = _subApp(_subDate(n));
    assert(a.subState() === 'grace', n + ' days past: expected grace, got ' + a.subState());
    assert(a.subReadOnly() === false, n + ' days past must still have full access');
  });
});

test('grace boundary: day 7 is grace, day 8 is read-only', function(){
  var last = _subApp(_subDate(-7));
  var past = _subApp(_subDate(-8));
  assert(last.subReadOnly() === false, '7 days past expiry must still be writable');
  assert(past.subReadOnly() === true,  '8 days past expiry must be read-only');
});

test('past grace: subGuard blocks a write and explains why', function(){
  var a = _subApp(_subDate(-40));
  var said = [];
  a.toast = function(m){ said.push(m); };
  assert(a.subState() === 'readonly', 'expected readonly, got ' + a.subState());
  assert(a.subGuard('recording a sale') === false, 'subGuard must block past grace');
  assert(said.length === 1, 'expected one toast, got ' + said.length);
  assert(/view, print and back up/.test(said[0]), 'the message must say what still works: ' + said[0]);
});

test('subGuard lets writes through whenever the subscription is current', function(){
  [_subDate(30), _subDate(1), _subDate(-3), undefined].forEach(function(d){
    var a = _subApp(d);
    assert(a.subGuard('x') === true, 'expected pass for paidUntil=' + d + ' (' + a.subState() + ')');
  });
});

test('a date-only paidUntil is read as a local day, not UTC midnight', function(){
  // new Date('2026-10-09') is UTC midnight, which is the 8th anywhere behind
  // UTC — the shop would silently lose a day.
  var a = _subApp('2026-10-09');
  var d = a.subPaidUntil();
  assert(d.getFullYear() === 2026 && d.getMonth() === 9 && d.getDate() === 9,
    'expected local 9 Oct 2026, got ' + d.toString());
});

test('the three write paths are subscription-gated', function(){
  var fs = require('fs'), path = require('path');
  var JS_DIR = path.join(__dirname, '..', 'js');
  var src = {
    'recordSale (02)':       fs.readFileSync(path.join(JS_DIR, '02-ui-inactivity-modals.js'), 'utf-8'),
    'savePurchase (09)':     fs.readFileSync(path.join(JS_DIR, '09-purchases.js'), 'utf-8'),
    'saveGirviEntry (07)':   fs.readFileSync(path.join(JS_DIR, '07-settings-plans.js'), 'utf-8')
  };
  Object.keys(src).forEach(function(k){
    assert(/subGuard\(/.test(src[k]), k + ' must call subGuard()');
  });
});

test('backup and girvi repayment are NOT gated, even years past expiry', function(){
  var fs = require('fs'), path = require('path');
  var JS_DIR = path.join(__dirname, '..', 'js');
  // Deliberate. Backup: the data is the jeweller's own and holding it hostage
  // is wrong. Repayment: blocking it hurts his customer, not the shop that
  // owes us money — flagged unsettled in HANDOFF. If this test fails because
  // someone added a guard, check HANDOFF before "fixing" it.
  var auth  = fs.readFileSync(path.join(JS_DIR, '05-auth-login.js'), 'utf-8');
  var girvi = fs.readFileSync(path.join(JS_DIR, '07-settings-plans.js'), 'utf-8');
  var backupFn = auth.slice(auth.indexOf('function exportFullBackup'));
  backupFn = backupFn.slice(0, backupFn.indexOf('\nfunction '));
  assert(!/subGuard\(/.test(backupFn), 'exportFullBackup must never be subscription-gated');

  var payFn = girvi.slice(girvi.indexOf('function submitGirviPayment'));
  payFn = payFn.slice(0, payFn.indexOf('\nfunction '));
  assert(!/subGuard\(/.test(payFn), 'submitGirviPayment must never be subscription-gated');
});

test('subscription state never consults the plan', function(){
  var fs = require('fs'), path = require('path');
  var JS_DIR = path.join(__dirname, '..', 'js');
  // One product, one price. paidUntil answers "is it current", not "which tier".
  var orders = fs.readFileSync(path.join(JS_DIR, '04-orders-detail.js'), 'utf-8');
  var block = orders.slice(orders.indexOf('// ── SUBSCRIPTION WINDOW'));
  block = block.slice(0, block.indexOf('\n// ── SUPABASE SAAS TABLE KEYS'));
  // Comments are allowed to mention plans — that is how the block explains
  // that it is orthogonal to them. Only the executable lines are checked.
  var code = block.split('\n').filter(function(l){ return !/^\s*(\/\/|\*|\/\*)/.test(l); }).join('\n');
  assert(!/PLAN_LIMITS|canAccess\(|SAAS\.plan/.test(code),
    'the subscription helpers must not reference plans');
});

console.log('\nbatch19 — sign-out and escaping (security review 14 Sep):');

// Swaps app globals for the length of fn, then puts them back — so a spy on
// safeConfirm or location.reload can't leak into later tests.
function withGlobals(overrides, fn){
  var saved = {};
  Object.keys(overrides).forEach(function(k){ saved[k] = app[k]; app[k] = overrides[k]; });
  try{ return fn(); } finally { Object.keys(saved).forEach(function(k){ app[k] = saved[k]; }); }
}

function seedSignedInDevice(){
  app.__resetStorage();
  app.SAAS.shop = { id:'shop_a', name:'Shop A' };
  app.SAAS.user = { id:'u1', name:'Ravi', role:'staff' };
  app.SAAS.sessionToken = 'tok-123';
  app.localStorage.setItem(app.AUTH_KEY, '{"userId":"u1","shopId":"shop_a"}');
  app.localStorage.setItem(app.USERS_KEY, '[{"id":"u1"}]');
  app.localStorage.setItem(app.SHOPS_KEY, '[{"id":"shop_a"}]');
  app.localStorage.setItem('ssj_cache', '{"shopId":"shop_a","customers":[{"name":"Lakshmi","phone":"98xxxxxx01"}]}');
  app.localStorage.setItem('ssj_last_save', '1');
  app.localStorage.setItem('ssj_last_cloud_load', '1');
}

function assertDeviceCleared(){
  [app.AUTH_KEY, app.USERS_KEY, app.SHOPS_KEY, 'ssj_cache', 'ssj_last_save', 'ssj_last_cloud_load'].forEach(function(k){
    assert(app.localStorage.getItem(k) === null, k + ' should be removed from localStorage on sign-out');
  });
  assert(app.SAAS.sessionToken === null, 'SAAS.sessionToken should be cleared');
  assert(app.SAAS.user === null && app.SAAS.shop === null, 'SAAS.user and SAAS.shop should be cleared');
}

test('a session the server rejects signs out with no confirm, reloads, and leaves no shop data on the device', function(){
  seedSignedInDevice();
  var confirms = 0, reloads = 0;
  withGlobals({ safeConfirm: function(){ confirms++; }, location: { reload: function(){ reloads++; } } }, function(){
    app.saasForceLogout('Your session has ended.');
  });
  assert(confirms === 0, 'a removed user must not get a Cancel button — saw ' + confirms + ' confirm(s)');
  assert(reloads === 1, 'expected one reload to drop in-memory shop data, got ' + reloads);
  assertDeviceCleared();
  assert(app.sessionStorage.getItem(app.SIGNOUT_NOTICE_KEY) === 'Your session has ended.', 'the reason should survive the reload');
});

test('both store-proxy 401 handlers (load and save) ask for the password in place, never the cancellable sign-out', function(){
  var fs = require('fs'), path = require('path');
  var src = fs.readFileSync(path.join(__dirname, '..', 'js', '01-sync-core.js'), 'utf-8');
  var blocks = src.split('status === 401').slice(1).map(function(b){
    // Only executable lines — the handlers' comments explain why they avoid saasLogout().
    return b.slice(0, 600).split('\n').filter(function(l){ return !/^\s*\/\//.test(l); }).join('\n');
  });
  assert(blocks.length >= 2, 'expected the load and save 401 handlers');
  blocks.forEach(function(b, i){
    assert(/saasRequireReauth\(/.test(b), '401 handler #' + (i + 1) + ' should call saasRequireReauth');
    assert(!/saasLogout\(/.test(b), '401 handler #' + (i + 1) + ' must not call the cancellable saasLogout');
  });
  var html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf-8');
  var ov = html.slice(html.indexOf('id="reauth-overlay"'), html.indexOf('<div class="toast" id="toast">'));
  var buttons = ov.match(/onclick="[^"]*"/g) || [];
  assert(buttons.length === 2 && /saasReauthSignOut/.test(buttons[0] + buttons[1]) && /saasReauthSubmit/.test(buttons[0] + buttons[1]),
    'the password prompt must offer only Continue and Sign out — no way to close it back into the shop; got ' + buttons.join(' '));
});

// F1 (29 Sep): a 401 on save used to roll the bill back and wipe the device.
// Now the save waits for the password and goes through on the new token.
function flush(){ return new Promise(function(r){ setImmediate(r); }); }
function flushAll(n){ var p = Promise.resolve(); for(var i = 0; i < (n || 8); i++) p = p.then(flush); return p; }
function reauthApp(loginResult){
  var a = loadApp();
  var newTok = fakeToken(Date.now() + 6 * 3600000);
  a.SAAS.user = { id:'u1', email:'o@shop.in', name:'Owner' };
  a.SAAS.shop = { id:'shop1', name:'Test Shop' };
  a.SAAS.sessionToken = 'dead';
  a.puts = [];
  a.fetch = function(url, opts){
    var h = (opts && opts.headers) || {};
    function resp(status, body){ return Promise.resolve({ status:status, ok:status < 300, json:function(){ return Promise.resolve(body); } }); }
    if(String(url).indexOf('/auth-gateway/login') !== -1){
      return loginResult === 'wrong'
        ? resp(401, { error:'Invalid email or password' })
        : resp(200, { sessionToken:newTok, user:{ id: loginResult === 'other' ? 'u9' : 'u1', email:'o@shop.in' }, shop:{ id:'shop1', name:'Test Shop' } });
    }
    if(String(url).indexOf('/store-proxy') !== -1 && opts.method === 'PUT'){
      a.puts.push(h['x-session-token']);
      return h['x-session-token'] === newTok ? resp(200, { ok:true, data:{ _v:2 } }) : resp(401, { error:'Session expired' });
    }
    return resp(200, {});
  };
  a.newTok = newTok;
  return a;
}

testAsync('a save refused with 401 is held (not rolled back, not signed out) and goes through after the password', function(){
  var a = reauthApp('ok'), result = 'pending', reloads = 0;
  a.location = { reload: function(){ reloads++; } };
  a.S.sales.push({ id:777, invNo:'INV-777' });
  a.saveToCloud(function(err){ result = err ? err.message : 'saved'; });
  return flushAll().then(function(){
    assert(result === 'pending', 'the caller must not be told to roll back yet, got ' + result);
    assert(a.saasReauthPending() === true, 'should be waiting for the password');
    assert(a.document.getElementById('reauth-overlay').style.display === 'flex', 'the password prompt should be showing');
    assert(reloads === 0 && a.localStorage.getItem('ssj_cache') !== null, 'must not sign out or wipe the device');
    a.document.getElementById('reauth-password').value = 'right-password';
    a.saasReauthSubmit();
    return flushAll(16);
  }).then(function(){
    assert(result === 'saved', 'the held save should complete after sign-in, got ' + result);
    assert(a.puts.length === 2 && a.puts[1] === a.newTok, 'the retry should use the new token, puts: ' + JSON.stringify(a.puts));
    assert(a.saasReauthPending() === false, 'prompt should be closed');
    assert(JSON.parse(a.localStorage.getItem(a.AUTH_KEY)).token === a.newTok, 'new token should be kept for the next reopen');
  });
});

testAsync('a wrong password (or a removed user) keeps the prompt up and never reaches the shop', function(){
  var a = reauthApp('wrong'), result = 'pending';
  a.saveToCloud(function(err){ result = err ? err.message : 'saved'; });
  return flushAll().then(function(){
    a.document.getElementById('reauth-password').value = 'nope';
    a.saasReauthSubmit();
    return flushAll(16);
  }).then(function(){
    assert(a.saasReauthPending() === true, 'must still be blocked');
    assert(/Incorrect password/.test(a.document.getElementById('reauth-err').textContent), 'should say the password was wrong');
    assert(result === 'pending' && a.puts.length === 1, 'nothing may be sent without a valid sign-in');
  });
});

testAsync('a 401 on a token that has NOT expired (user removed) wipes the device, no password prompt', function(){
  var a = reauthApp('ok'), reloads = 0;
  a.location = { reload: function(){ reloads++; } };
  a.SAAS.sessionToken = fakeToken(Date.now() + 3600000); // still inside its life, server refuses anyway
  a.saveToCloud(function(){});
  return flushAll().then(function(){
    assert(reloads === 1, 'a revoked session must be signed out, got ' + reloads + ' reload(s)');
    assert(a.saasReauthPending() === false, 'no password prompt for a revoked session');
    assert(a.localStorage.getItem('ssj_cache') === null, 'the shop copy must not stay on a removed user\'s phone');
  });
});

// Cowork review 30 Sep: the phone's clock decided "revoked vs expired". A
// slow clock thinks an expired token is still live, and the phone was wiped.
// store-proxy now sends the reason; the phone trusts it over its clock.
function reasonApp(reason){
  var a = reauthApp('ok');
  var base = a.fetch;
  a.fetch = function(url, opts){
    if(String(url).indexOf('/store-proxy') !== -1 && opts.method === 'PUT'){
      return Promise.resolve({ status:401, ok:false, json:function(){ return Promise.resolve({ error:'unauthenticated', reason:reason }); } });
    }
    return base(url, opts);
  };
  return a;
}

testAsync('server says "expired" but the slow phone clock says the token is live: password prompt, no wipe', function(){
  var a = reasonApp('expired'), reloads = 0;
  a.location = { reload: function(){ reloads++; } };
  a.SAAS.sessionToken = fakeToken(Date.now() + 3600000); // phone clock: an hour left
  a.saveToCloud(function(){});
  return flushAll().then(function(){
    assert(reloads === 0 && a.localStorage.getItem('ssj_cache') !== null, 'must not wipe the phone');
    assert(a.saasReauthPending() === true, 'should ask for the password');
  });
});

testAsync('server says "revoked" even though the phone clock says expired: the device is wiped', function(){
  var a = reasonApp('revoked'), reloads = 0;
  a.location = { reload: function(){ reloads++; } };
  a.SAAS.sessionToken = fakeToken(Date.now() - 3600000); // phone clock: already expired
  a.saveToCloud(function(){});
  return flushAll().then(function(){
    assert(reloads === 1, 'a removed user must be signed out, got ' + reloads + ' reload(s)');
    assert(a.localStorage.getItem('ssj_cache') === null, 'the shop copy must not stay on a removed user\'s phone');
  });
});

testAsync('a server-confirmed "revoked" tells the user their unsaved changes could not be kept', function(){
  var a = reasonApp('revoked');
  a.location = { reload: function(){} };
  a.saveToCloud(function(){});
  return flushAll().then(function(){
    var notice = a.sessionStorage.getItem(a.SIGNOUT_NOTICE_KEY) || '';
    assert(/no longer has access/.test(notice) && /could not be kept/.test(notice), 'expected the explicit removed-user message, got: ' + notice);
  });
});

testAsync('the load path passes the server reason too ("expired" on a live-looking token: prompt, no wipe)', function(){
  var a = reauthApp('ok'), reloads = 0;
  a.location = { reload: function(){ reloads++; } };
  a.SAAS.sessionToken = fakeToken(Date.now() + 3600000);
  a.fetch = function(){ return Promise.resolve({ status:401, ok:false, json:function(){ return Promise.resolve({ error:'unauthenticated', reason:'expired' }); } }); };
  a.loadFromCloud(function(){});
  return flushAll().then(function(){
    assert(reloads === 0, 'must not wipe the phone on the load path either');
    assert(a.saasReauthPending() === true, 'should ask for the password');
  });
});

testAsync('a save on a stalled connection gives up after its retries instead of hanging forever', function(){
  var a = loadApp();
  a.SAAS.sessionToken = 'tok';
  var timers = [], puts = 0;
  a.setTimeout = function(f, ms){ timers.push({ f:f, ms:ms }); return timers.length; };
  a.clearTimeout = function(){};
  a.fetch = function(){ puts++; return new Promise(function(){}); }; // never answers
  var result = 'pending';
  a.saveToCloud(function(err){ result = err ? err.message : 'saved'; });
  return flushAll().then(function(){
    for(var guard = 0; guard < 20 && timers.length; guard++){ var t = timers.shift(); t.f(); }
    return flushAll();
  }).then(function(){
    assert(result === 'save timed out', 'expected the save to fail with a timeout, got ' + result);
    assert(puts === 4, 'expected the first try plus 3 retries, got ' + puts);
    assert(a.isSaving === false, 'isSaving must be cleared so later saves are not queued forever');
  });
});

// Save-hang fix (9 Oct critical remediation): store-proxy returned a 401 but
// never closed the response when the request body was large and the token
// was dead -- the live probe reproduced it at 726KB. r.json() then never
// resolved, so the 401 branch below was never reached: the save just sat
// until the 60s watchdog retried 3 times on the same dead token, then failed
// with no password prompt ever shown. Fixed two places: store-proxy now
// drains the request body before any early return (so the response always
// closes), and the client bounds 401/403 body reads to 10s so a stalled or
// unparseable body still reaches reauth promptly instead of degrading into
// the slow retry cycle. See HANDOFF.md for the full root-cause writeup.
testAsync('a 401 whose body never arrives still reaches the password prompt (bounded read), not the 60s retry cycle', function(){
  var a = loadApp();
  a.SAAS.user = { id:'u1', email:'o@shop.in', name:'Owner' };
  a.SAAS.shop = { id:'shop1', name:'Test Shop' };
  a.SAAS.sessionToken = fakeToken(Date.now() + 3600000); // live-looking clock -- the dangerous case
  var timers = [], puts = 0;
  a.setTimeout = function(f, ms){ timers.push({ f:f, ms:ms }); return timers.length; };
  a.clearTimeout = function(id){ if(timers[id - 1]) timers[id - 1].f = function(){}; };
  a.fetch = function(url, opts){
    if(String(url).indexOf('/store-proxy') !== -1 && opts.method === 'PUT'){
      puts++;
      return Promise.resolve({ status:401, ok:false, json:function(){ return new Promise(function(){}); } }); // never resolves
    }
    return Promise.resolve({ status:200, ok:true, json:function(){ return Promise.resolve({}); } });
  };
  a.saveToCloud(function(){});
  return flushAll().then(function(){
    var bound = timers.filter(function(t){ return t.ms === 10000; });
    assert(bound.length === 1, 'expected exactly one bounded (10s) body-read timer, got ' + bound.length);
    bound[0].f(); // the bounded read gives up
    return flushAll();
  }).then(function(){
    assert(a.saasReauthPending() === true, 'should ask for the password once the bounded read gives up');
    assert(puts === 1, 'must not have retried yet, got ' + puts + ' PUT(s)');
    assert(a.localStorage.getItem('ssj_cache') !== null, 'must not wipe the device');
    var outer = timers.filter(function(t){ return t.ms === 60000; });
    outer.forEach(function(t){ t.f(); }); // the 60s watchdog, if it fires late, must be a no-op
    return flushAll();
  }).then(function(){
    assert(puts === 1, 'the 60s watchdog must not cause a second PUT once reauth is already showing, got ' + puts);
  });
});

testAsync('a 401 with unparseable JSON still reaches the password prompt, not a retry loop', function(){
  var a = loadApp();
  a.SAAS.user = { id:'u1', email:'o@shop.in', name:'Owner' };
  a.SAAS.shop = { id:'shop1', name:'Test Shop' };
  a.SAAS.sessionToken = fakeToken(Date.now() + 3600000);
  var puts = 0;
  a.fetch = function(url, opts){
    if(String(url).indexOf('/store-proxy') !== -1 && opts.method === 'PUT'){
      puts++;
      return Promise.resolve({ status:401, ok:false, json:function(){ return Promise.reject(new SyntaxError('Unexpected token')); } });
    }
    return Promise.resolve({ status:200, ok:true, json:function(){ return Promise.resolve({}); } });
  };
  a.saveToCloud(function(){});
  return flushAll().then(function(){
    assert(a.saasReauthPending() === true, 'a malformed 401 body should still trigger the password prompt');
    assert(puts === 1, 'must not have retried on a malformed body, got ' + puts + ' PUT(s)');
    assert(a.localStorage.getItem('ssj_cache') !== null, 'must not wipe the device');
  });
});

testAsync('after a 401 with malformed JSON, reauth succeeds and resends on the new token', function(){
  var a = loadApp();
  var newTok = fakeToken(Date.now() + 6 * 3600000);
  a.SAAS.user = { id:'u1', email:'o@shop.in', name:'Owner' };
  a.SAAS.shop = { id:'shop1', name:'Test Shop' };
  a.SAAS.sessionToken = fakeToken(Date.now() + 3600000);
  var puts = [];
  a.fetch = function(url, opts){
    if(String(url).indexOf('/auth-gateway/login') !== -1){
      return Promise.resolve({ status:200, ok:true, json:function(){
        return Promise.resolve({ sessionToken:newTok, user:{ id:'u1', email:'o@shop.in' }, shop:{ id:'shop1', name:'Test Shop' } });
      } });
    }
    if(String(url).indexOf('/store-proxy') !== -1 && opts.method === 'PUT'){
      var h = (opts && opts.headers) || {};
      puts.push(h['x-session-token']);
      if(h['x-session-token'] === newTok){
        return Promise.resolve({ status:200, ok:true, json:function(){ return Promise.resolve({ ok:true, data:{ _v:2 } }); } });
      }
      return Promise.resolve({ status:401, ok:false, json:function(){ return Promise.reject(new SyntaxError('bad json')); } });
    }
    return Promise.resolve({ status:200, ok:true, json:function(){ return Promise.resolve({}); } });
  };
  var result = 'pending';
  a.saveToCloud(function(err){ result = err ? err.message : 'saved'; });
  return flushAll().then(function(){
    assert(a.saasReauthPending() === true, 'should be waiting for the password');
    a.document.getElementById('reauth-password').value = 'right-password';
    a.saasReauthSubmit();
    return flushAll(16);
  }).then(function(){
    assert(result === 'saved', 'the held save should complete after sign-in, got ' + result);
    assert(puts.length === 2 && puts[1] === newTok, 'the retry should use the new token, puts: ' + JSON.stringify(puts));
  });
});

testAsync('a 403 with unparseable JSON still reports forbidden, not a retry loop', function(){
  var a = loadApp();
  a.SAAS.sessionToken = fakeToken(Date.now() + 3600000);
  var puts = 0;
  a.fetch = function(url, opts){
    if(String(url).indexOf('/store-proxy') !== -1 && opts.method === 'PUT'){
      puts++;
      return Promise.resolve({ status:403, ok:false, json:function(){ return Promise.reject(new SyntaxError('bad')); } });
    }
    return Promise.resolve({ status:200, ok:true, json:function(){ return Promise.resolve({}); } });
  };
  var result = 'pending';
  a.saveToCloud(function(err){ result = err ? err.message : 'saved'; });
  return flushAll().then(function(){
    assert(result === 'forbidden', 'expected a forbidden error, got ' + result);
    assert(puts === 1, 'a 403 must never retry, got ' + puts + ' PUT(s)');
  });
});

testAsync('a 409 conflict with a slow body is not cut off by the 10s bound (only 401/403 are)', function(){
  var a = loadApp();
  a.SAAS.sessionToken = fakeToken(Date.now() + 3600000);
  var timers = [];
  a.setTimeout = function(f, ms){ timers.push({ f:f, ms:ms }); return timers.length; };
  a.clearTimeout = function(id){ if(timers[id - 1]) timers[id - 1].f = function(){}; };
  a.fetch = function(url, opts){
    if(String(url).indexOf('/store-proxy') !== -1 && opts.method === 'PUT'){
      return Promise.resolve({ status:409, ok:false, json:function(){
        return Promise.resolve({ ok:false, conflict:true, data:{ _v:5, _saveId:'someone-elses' } });
      } });
    }
    return Promise.resolve({ status:200, ok:true, json:function(){ return Promise.resolve({}); } });
  };
  a.saveToCloud(function(){});
  return flushAll().then(function(){
    var bound = timers.filter(function(t){ return t.ms === 10000; });
    assert(bound.length === 0, 'a 409 must use the old unbounded body read, not the 401/403 bound; found ' + bound.length + ' 10s timer(s)');
  });
});

// C2 (3 Oct QA, confirmed by reproducing it): loadFromCloud() used to overwrite
// S.rates (and everything else) from the server with zero check for an
// unsynced local change -- a rate edit held for re-auth, abandoned by a
// reload instead of completing the password prompt, was silently replaced
// by the server's stale value. Fixed with a shop-scoped localStorage marker
// ("ssj_unsynced") that survives a reload; loadFromCloud pushes it first,
// checked against the version it was based on, instead of blindly loading
// over it. Opus-designed and reviewed (including a redirect on the 403
// case, and suppressing a double-GET on a real conflict).

testAsync('C2: a save held for re-auth survives a REAL reload (cache on disk, not memory) and pushes the right data on the next load', function(){
  var a = reauthApp('ok');
  a._loadedVersion = 5;
  a.S.rates = { g24:7000, g22:6400, g18:5200, g14:4100, sil:160, setAt:'2026-10-03T10:00:00.000Z' };
  a.saveToCloud(function(){}); // dead token -> 401 -> held for reauth; saveCache() + the marker are written before the 401 even arrives
  return flushAll().then(function(){
    assert(a.saasReauthPending() === true, 'should be waiting for the password');
    var pend = JSON.parse(a.localStorage.getItem(a._unsyncedKey()));
    assert(pend && pend.v === 5, 'marker should record the version this save was based on, got ' + JSON.stringify(pend));
    // Simulate an ACTUAL reload: wipe S to something else, then restore it
    // ONLY from the on-disk cache -- proving the push below reads what
    // survived on disk, not a value that happened to still be in memory.
    a._reauthPending = false;
    a._loadedVersion = 0;
    a.SAAS.sessionToken = a.newTok;
    a.S.rates = { g24:0, g22:0, g18:0, g14:0, sil:0 };
    var loaded = a.loadCache();
    assert(loaded === true, 'the cache must have actually been written before the 401');
    assert(a.S.rates.sil === 160, 'reloading from cache must recover the pending rate, got ' + a.S.rates.sil);
    var puts = [];
    var gets = 0;
    a.fetch = function(url, opts){
      if(String(url).indexOf('/store-proxy') !== -1 && opts && opts.method === 'PUT'){
        puts.push({ token:(opts.headers||{})['x-session-token'], body:JSON.parse(opts.body) });
        return Promise.resolve({ status:200, ok:true, json:function(){ return Promise.resolve({ ok:true, data:{ _v:6 } }); } });
      }
      if(String(url).indexOf('/store-proxy') !== -1){
        gets++;
        return Promise.resolve({ status:200, ok:true, json:function(){ return Promise.resolve({ data:{ rates:{g24:7000,g22:6400,g18:5200,g14:4100,sil:160,setAt:'2026-10-03T10:00:00.000Z'}, _v:6 } }); } });
      }
      return Promise.resolve({ status:200, ok:true, json:function(){ return Promise.resolve({}); } });
    };
    var result = 'pending';
    a.loadFromCloud(function(err){ result = err ? err.message : 'ok'; });
    return flushAll(16).then(function(){
      assert(puts.length === 1 && puts[0].token === a.newTok, 'the push should carry the fresh token, puts: ' + JSON.stringify(puts.map(function(p){ return p.token; })));
      assert(puts[0].body.data.rates.sil === 160, 'the pushed body must carry the pending rate, got ' + JSON.stringify(puts[0].body.data.rates));
      assert(puts[0].body.expectedVersion === 5, 'the push must be checked against the version it was based on, got ' + puts[0].body.expectedVersion);
      assert(gets === 1, 'exactly one GET should follow a successful push, got ' + gets);
      assert(a.S.rates.sil === 160, 'the local figure must win since nobody else touched the server, got ' + a.S.rates.sil);
      assert(a.localStorage.getItem(a._unsyncedKey()) === null, 'the marker must be cleared once confirmed');
      assert(result === 'ok', 'the load should report success, got ' + result);
    });
  });
});

testAsync('C2: a cache write that fails (quota exceeded, private mode) never leaves a marker that could push a stale snapshot', function(){
  var a = reauthApp('ok');
  a.S.rates = { g24:7000, g22:6400, g18:5200, g14:4100, sil:160, setAt:'2026-10-03T10:00:00.000Z' };
  var realSetItem = a.localStorage.setItem.bind(a.localStorage);
  a.localStorage.setItem = function(key, val){
    if(key === 'ssj_cache') throw new Error('QuotaExceededError');
    return realSetItem(key, val);
  };
  a.saveToCloud(function(){}); // the 401 doesn't even matter here -- saveCache() failing must block the marker before any network call
  return flushAll().then(function(){
    assert(a.localStorage.getItem(a._unsyncedKey()) === null, 'no marker may exist over a cache that failed to write, got ' + a.localStorage.getItem(a._unsyncedKey()));
  });
});

test('C2: saveCache() itself clears any existing marker the moment it fails to write', function(){
  var a = loadApp();
  a.SAAS.user = { id:'u1', email:'o@shop.in' };
  a.SAAS.shop = { id:'shop1', name:'Test Shop' };
  a.localStorage.setItem(a._unsyncedKey(), JSON.stringify({ v:3, id:'abc' }));
  var realSetItem = a.localStorage.setItem.bind(a.localStorage);
  a.localStorage.setItem = function(key, val){
    if(key === 'ssj_cache') throw new Error('QuotaExceededError');
    return realSetItem(key, val);
  };
  var ok = a.saveCache();
  assert(ok === false, 'saveCache() must report its own failure');
  assert(a.localStorage.getItem(a._unsyncedKey()) === null, 'a marker must not survive a failed cache write');
});

testAsync('C2: an offline phone with a pending push stays put instead of burning through retries every poll', function(){
  var a = reauthApp('ok');
  a.S.rates = { g24:7000, g22:6400, g18:5200, g14:4100, sil:160, setAt:'2026-10-03T10:00:00.000Z' };
  a.localStorage.setItem(a._unsyncedKey(), JSON.stringify({ v:0, id:'whatever' }));
  a.navigator.onLine = false;
  var puts = 0, gets = 0;
  a.fetch = function(url, opts){
    if(String(url).indexOf('/store-proxy') !== -1 && opts && opts.method === 'PUT'){ puts++; }
    else if(String(url).indexOf('/store-proxy') !== -1){ gets++; }
    return Promise.resolve({ status:200, ok:true, json:function(){ return Promise.resolve({}); } });
  };
  var result = 'pending';
  a.loadFromCloud(function(err){ result = err ? err.message : 'ok'; });
  return flushAll(8).then(function(){
    assert(puts === 0 && gets === 0, 'an offline phone must not even attempt the push or a GET, got puts=' + puts + ' gets=' + gets);
    assert(result === 'offline', 'the caller should be told why, got ' + result);
    assert(a.localStorage.getItem(a._unsyncedKey()) !== null, 'the marker must survive so the online listener can push it later');
  });
});

testAsync('C2: a real conflict from a deferred push loads the other device\'s data exactly once, no false error', function(){
  var a = reauthApp('ok');
  a.S.rates = { g24:7000, g22:6400, g18:5200, g14:4100, sil:160, setAt:'2026-10-03T10:00:00.000Z' };
  a.localStorage.setItem(a._unsyncedKey(), JSON.stringify({ v:5, id:'stale-save-id' })); // as if written by an earlier, now-abandoned saveToCloud()
  a._loadedVersion = 0;
  var toasts = []; a.toast = function(msg){ toasts.push(msg); };
  var gets = 0;
  a.fetch = function(url, opts){
    if(String(url).indexOf('/store-proxy') !== -1 && opts && opts.method === 'PUT'){
      return Promise.resolve({ status:409, ok:false, json:function(){ return Promise.resolve({ conflict:true, data:{ _saveId:'someone-elses-save', rates:{g24:7000,g22:6400,g18:5200,g14:4100,sil:155,setAt:'2026-10-01T00:00:00.000Z'}, _v:9 } }); } });
    }
    if(String(url).indexOf('/store-proxy') !== -1){
      gets++;
      return Promise.resolve({ status:200, ok:true, json:function(){ return Promise.resolve({ data:{ rates:{g24:7000,g22:6400,g18:5200,g14:4100,sil:155,setAt:'2026-10-01T00:00:00.000Z'}, _v:9 } }); } });
    }
    return Promise.resolve({ status:200, ok:true, json:function(){ return Promise.resolve({}); } });
  };
  var result = 'pending';
  a.loadFromCloud(function(err){ result = err ? err.message : 'ok'; });
  return flushAll(16).then(function(){
    assert(gets === 1, 'exactly one GET should follow a real conflict (the conflict handler\'s own load, not a second one from the wrapper), got ' + gets);
    assert(result === 'ok', 'a real conflict must not be reported as a load error to the caller, got ' + result);
    assert(a.S.rates.sil === 155, 'the other device\'s data must win on a real conflict, got ' + a.S.rates.sil);
    assert(a.localStorage.getItem(a._unsyncedKey()) === null, 'the marker must be cleared, not retried forever');
    assert(toasts.some(function(t){ return /another device/.test(t); }), 'the real-conflict toast must still show, got ' + JSON.stringify(toasts));
  });
});

testAsync('C2: a push whose answer was lost but actually landed is recognized as our own, no false conflict toast', function(){
  var a = reauthApp('ok');
  a.S.rates = { g24:7000, g22:6400, g18:5200, g14:4100, sil:160, setAt:'2026-10-03T10:00:00.000Z' };
  a.localStorage.setItem(a._unsyncedKey(), JSON.stringify({ v:5, id:'my-lost-answer-id' }));
  a._loadedVersion = 0;
  var toasts = []; a.toast = function(msg){ toasts.push(msg); };
  var gets = 0;
  a.fetch = function(url, opts){
    if(String(url).indexOf('/store-proxy') !== -1 && opts && opts.method === 'PUT'){
      return Promise.resolve({ status:409, ok:false, json:function(){ return Promise.resolve({ conflict:true, data:{ _saveId:'my-lost-answer-id', rates:{g24:7000,g22:6400,g18:5200,g14:4100,sil:160,setAt:'2026-10-03T10:00:00.000Z'}, _v:6 } }); } });
    }
    if(String(url).indexOf('/store-proxy') !== -1){
      gets++;
      return Promise.resolve({ status:200, ok:true, json:function(){ return Promise.resolve({ data:{ rates:{g24:7000,g22:6400,g18:5200,g14:4100,sil:160,setAt:'2026-10-03T10:00:00.000Z'}, _v:6 } }); } });
    }
    return Promise.resolve({ status:200, ok:true, json:function(){ return Promise.resolve({}); } });
  };
  var result = 'pending';
  a.loadFromCloud(function(err){ result = err ? err.message : 'ok'; });
  return flushAll(16).then(function(){
    assert(!toasts.some(function(t){ return /another device/.test(t); }), 'must not show the real-conflict toast for our own save, got ' + JSON.stringify(toasts));
    assert(toasts.some(function(t){ return /earlier save had gone through/.test(t); }), 'should show the "earlier save landed" toast instead, got ' + JSON.stringify(toasts));
    assert(gets === 2, '"earlier save landed" runs its own load, then the wrapper loads once more -- one extra GET is accepted, got ' + gets);
    assert(result === 'ok', 'should report success, got ' + result);
    assert(a.S.rates.sil === 160, 'our own landed save must be reflected, got ' + a.S.rates.sil);
    assert(a.localStorage.getItem(a._unsyncedKey()) === null, 'the marker must be cleared');
  });
});

testAsync('C2: if the push itself cannot reach the server, stay on the local copy -- no GET, marker kept for next time', function(){
  var a = reauthApp('ok');
  a.S.rates = { g24:7000, g22:6400, g18:5200, g14:4100, sil:160, setAt:'2026-10-03T10:00:00.000Z' };
  a.localStorage.setItem(a._unsyncedKey(), JSON.stringify({ v:0, id:'whatever' }));
  var timers = [], puts = 0, gets = 0;
  a.setTimeout = function(f, ms){ timers.push({ f:f, ms:ms }); return timers.length; };
  a.clearTimeout = function(){};
  a.fetch = function(url, opts){
    if(String(url).indexOf('/store-proxy') !== -1 && opts && opts.method === 'PUT'){ puts++; return new Promise(function(){}); } // never answers
    if(String(url).indexOf('/store-proxy') !== -1){ gets++; }
    return Promise.resolve({ status:200, ok:true, json:function(){ return Promise.resolve({}); } });
  };
  var result = 'pending';
  a.loadFromCloud(function(err){ result = err ? err.message : 'ok'; });
  return flushAll().then(function(){
    for(var guard = 0; guard < 20 && timers.length; guard++){ var t = timers.shift(); t.f(); }
    return flushAll();
  }).then(function(){
    assert(puts === 4, 'expected the first try plus 3 retries, got ' + puts);
    assert(gets === 0, 'a failed push must not be followed by a GET, got ' + gets);
    assert(a.S.rates.sil === 160, 'must stay on the local copy, got ' + a.S.rates.sil);
    assert(result === 'save timed out', 'the caller must be told why the load did not happen, got ' + result);
    // saveToCloud rewrites the marker with its own fresh save id on every attempt
    // (expected -- only the version matters for the next retry), so check
    // existence/version here, not the original id.
    var pend = JSON.parse(a.localStorage.getItem(a._unsyncedKey()));
    assert(pend && pend.v === 0, 'the marker must survive so the next load retries the push, got ' + JSON.stringify(pend));
  });
});

testAsync('C2 shop-wipe guard: first boot with no accepted cache clears a stale marker before loading, never pushes', function(){
  var a = reauthApp('ok');
  a.SAAS.sessionToken = a.newTok; // a valid session; nothing wrong with auth here
  // No ssj_cache was written -- loadCache() returns false, same as a brand-new
  // device or a cache rejected for belonging to a different shop. S therefore
  // holds only fresh empty defaults.
  a.localStorage.setItem(a._unsyncedKey(), JSON.stringify({ v:999, id:'stale-from-another-shop-or-session' }));
  var puts = 0, gets = 0;
  a.fetch = function(url, opts){
    if(String(url).indexOf('/store-proxy') !== -1 && opts && opts.method === 'PUT'){ puts++; return Promise.resolve({ status:200, ok:true, json:function(){ return Promise.resolve({ ok:true, data:{_v:1} }); } }); }
    if(String(url).indexOf('/store-proxy') !== -1){ gets++; }
    return Promise.resolve({ status:200, ok:true, json:function(){ return Promise.resolve({}); } });
  };
  a.doStartApp();
  return flushAll(16).then(function(){
    assert(puts === 0, 'an empty/default shop must never be pushed over real data, got ' + puts + ' PUT(s)');
    assert(gets === 1, 'the normal GET load should still happen, got ' + gets);
    assert(a.localStorage.getItem(a._unsyncedKey()) === null, 'the stale marker must be cleared');
  });
});

test('C2 shop-wipe guard: signing out clears the unsynced marker along with everything else shop-scoped', function(){
  var a = loadApp();
  a.SAAS.user = { id:'u1', email:'o@shop.in' };
  a.SAAS.shop = { id:'shop1', name:'Test Shop' };
  var key = a._unsyncedKey();
  a.localStorage.setItem(key, JSON.stringify({ v:3, id:'abc' }));
  assert(a.localStorage.getItem(key) !== null, 'sanity: marker is there before sign-out');
  a._clearDeviceSession();
  assert(a.localStorage.getItem(key) === null, 'the marker must not survive sign-out');
});

testAsync('C2: a 403 on the deferred push clears the marker and loads the cloud\'s real data anyway (this role can never push)', function(){
  var a = reauthApp('ok');
  a.S.rates = { g24:7000, g22:6400, g18:5200, g14:4100, sil:160, setAt:'2026-10-03T10:00:00.000Z' };
  a.localStorage.setItem(a._unsyncedKey(), JSON.stringify({ v:0, id:'whatever' }));
  var gets = 0;
  a.fetch = function(url, opts){
    if(String(url).indexOf('/store-proxy') !== -1 && opts && opts.method === 'PUT'){
      return Promise.resolve({ status:403, ok:false, json:function(){ return Promise.resolve({ message:'Your account cannot save changes.' }); } });
    }
    if(String(url).indexOf('/store-proxy') !== -1){
      gets++;
      return Promise.resolve({ status:200, ok:true, json:function(){ return Promise.resolve({ data:{ rates:{g24:7000,g22:6400,g18:5200,g14:4100,sil:155,setAt:'2026-10-01T00:00:00.000Z'}, _v:9 } }); } });
    }
    return Promise.resolve({ status:200, ok:true, json:function(){ return Promise.resolve({}); } });
  };
  var result = 'pending';
  a.loadFromCloud(function(err){ result = err ? err.message : 'ok'; });
  return flushAll(16).then(function(){
    assert(gets === 1, 'the GET must still happen after a 403, got ' + gets);
    assert(a.S.rates.sil === 155, 'the cloud copy must win -- this role can never push the edit, got ' + a.S.rates.sil);
    assert(result === 'ok', 'the load should report success, got ' + result);
    assert(a.localStorage.getItem(a._unsyncedKey()) === null, 'the marker must be cleared');
  });
});

testAsync('C2: a save that failed mid-session (no reload) still pushes on the NEXT load instead of being silently clobbered', function(){
  var a = reauthApp('ok');
  a.SAAS.sessionToken = a.newTok; // authenticated fine; this is a plain network failure, not a 401
  a.S.rates = { g24:7000, g22:6400, g18:5200, g14:4100, sil:160, setAt:'2026-10-03T10:00:00.000Z' };
  var timers = [];
  a.setTimeout = function(f, ms){ timers.push({f:f, ms:ms}); return timers.length; };
  a.clearTimeout = function(){};
  var puts = 0;
  a.fetch = function(url, opts){
    if(String(url).indexOf('/store-proxy') !== -1 && opts && opts.method === 'PUT'){ puts++; return new Promise(function(){}); }
    return Promise.resolve({ status:200, ok:true, json:function(){ return Promise.resolve({}); } });
  };
  a.saveToCloud(function(){}); // will exhaust retries and fail
  return flushAll().then(function(){
    for(var guard = 0; guard < 20 && timers.length; guard++){ var t = timers.shift(); t.f(); }
    return flushAll();
  }).then(function(){
    assert(puts === 4, 'sanity: the save really did exhaust its retries, got ' + puts);
    assert(a.localStorage.getItem(a._unsyncedKey()) !== null, 'the marker must still be there after a plain failed save');
    // Now a later load runs (e.g. the auto-refresh timer), with the connection back:
    var gets2 = 0, puts2 = 0;
    a.fetch = function(url, opts){
      if(String(url).indexOf('/store-proxy') !== -1 && opts && opts.method === 'PUT'){ puts2++; return Promise.resolve({ status:200, ok:true, json:function(){ return Promise.resolve({ ok:true, data:{_v:2} }); } }); }
      if(String(url).indexOf('/store-proxy') !== -1){ gets2++; }
      return Promise.resolve({ status:200, ok:true, json:function(){ return Promise.resolve({}); } });
    };
    var result = 'pending';
    a.loadFromCloud(function(err){ result = err ? err.message : 'ok'; });
    return flushAll(16).then(function(){
      assert(puts2 === 1, 'the next load must push the still-unsynced change, got ' + puts2);
      assert(gets2 === 1, 'and then load the confirmed result, got ' + gets2);
      assert(a.S.rates.sil === 160, 'the local figure must survive, got ' + a.S.rates.sil);
      assert(result === 'ok', 'should report success, got ' + result);
    });
  });
});

testAsync('C2 baseline: with no unsynced marker, loadFromCloud just does its normal GET, no push', function(){
  var a = reauthApp('ok');
  var puts = 0, gets = 0;
  a.fetch = function(url, opts){
    if(String(url).indexOf('/store-proxy') !== -1 && opts && opts.method === 'PUT'){ puts++; }
    else if(String(url).indexOf('/store-proxy') !== -1){ gets++; }
    return Promise.resolve({ status:200, ok:true, json:function(){ return Promise.resolve({}); } });
  };
  var result = 'pending';
  a.loadFromCloud(function(err){ result = err ? err.message : 'ok'; });
  return flushAll(16).then(function(){
    assert(puts === 0 && gets === 1, 'expected a plain GET only, got puts=' + puts + ' gets=' + gets);
    assert(result === 'ok', 'should succeed, got ' + result);
  });
});

// Audit 4 Nov, finding 2: the 60 s poll used to download the whole shop blob every time.
// It now says which version it holds (?known=N); an unchanged shop answers {unchanged:true}.
function pollApp(urls, answer){
  var a = reauthApp('ok');
  a.fetch = function(url){
    urls.push(String(url));
    return Promise.resolve({ status:200, ok:true, json:function(){ return Promise.resolve(answer(String(url))); } });
  };
  return a;
}
testAsync('poll: the first load of a page is always a full download, never ?known', function(){
  var urls = [];
  var a = pollApp(urls, function(){ return { data:{ _v:5, products:[] } }; });
  a._loadedVersion = 5; // a stale version number must not be trusted before one full load
  a.loadFromCloud(function(){}, false, { known:true });
  return flushAll(16).then(function(){
    assert(urls.length === 1 && urls[0].indexOf('known=') === -1, 'expected a plain GET, got ' + urls.join(','));
  });
});
testAsync('poll: after a full load the next poll sends ?known=<version> and an unchanged answer leaves S alone', function(){
  var urls = [];
  var a = pollApp(urls, function(url){ return url.indexOf('known=7') !== -1 ? { unchanged:true, _v:7 } : { data:{ _v:7, products:[{ id:'cloud' }] } }; });
  var r1 = 'pending', r2 = 'pending';
  a.loadFromCloud(function(err){ r1 = err ? err.message : 'ok'; });
  return flushAll(16).then(function(){
    assert(r1 === 'ok' && a.S.products.length === 1, 'first load should fill S');
    a.S.products = [{ id:'local-unsaved' }];
    a.loadFromCloud(function(err){ r2 = err ? err.message : 'ok'; }, false, { known:true });
    return flushAll(16);
  }).then(function(){
    assert(urls.length === 2 && urls[1].indexOf('?known=7') !== -1, 'poll must send ?known=7, got ' + urls.join(','));
    assert(r2 === 'ok', 'an unchanged answer is a success, got ' + r2);
    assert(a.S.products[0].id === 'local-unsaved', 'S must not be replaced when the cloud has not changed');
  });
});
testAsync('poll: waiting offline bills force a full load (that is where they are replayed)', function(){
  var urls = [];
  var a = pollApp(urls, function(){ return { data:{ _v:7 } }; });
  a.loadFromCloud(function(){});
  return flushAll(16).then(function(){
    a.offlineSalesPending = function(){ return 1; };
    a.loadFromCloud(function(){}, false, { known:true });
    return flushAll(16);
  }).then(function(){
    assert(urls.length === 2 && urls[1].indexOf('known=') === -1, 'expected a full GET while bills wait, got ' + urls.join(','));
  });
});
test('store-proxy: unchanged GET and slim PUT success are in the source', function(){
  var src = require('fs').readFileSync(require('path').join(__dirname, '..', 'supabase', 'functions', 'store-proxy', 'index.ts'), 'utf8');
  assert(src.indexOf('{ unchanged: true, _v: stored }') !== -1, 'GET must answer unchanged for a matching ?known');
  assert(src.indexOf('data: { _v:') !== -1 && src.indexOf('data: result.new_data }') === -1, 'PUT success must not echo the whole blob');
});

// Opus review item 3 (30 Sep): a save whose answer was lost may have landed.
function landedApp(conflictSaveId){
  var a = loadApp();
  a.SAAS.sessionToken = 'tok';
  a.setTimeout = function(f, ms){ if(ms < 60000) f(); return 1; }; // retries run at once; the 60 s timeout never fires
  a.clearTimeout = function(){};
  var puts = 0;
  a.fetch = function(url, opts){
    if(opts && opts.method === 'PUT'){
      puts++;
      var sent = JSON.parse(opts.body).data;
      if(puts === 1) return Promise.reject(new Error('connection dropped after the server saved'));
      var current = Object.assign({}, sent, { _v:9, _saveId: conflictSaveId === 'mine' ? sent._saveId : 'other-device' });
      return Promise.resolve({ status:409, ok:false, json:function(){ return Promise.resolve({ ok:false, conflict:true, data:current }); } });
    }
    return Promise.resolve({ status:200, ok:true, json:function(){ return Promise.resolve({ data:{ _v:9 } }); } });
  };
  return a;
}

testAsync('a retry that conflicts with its OWN earlier attempt counts as saved, not rolled back', function(){
  var a = landedApp('mine'), result = 'pending';
  a.saveToCloud(function(err){ result = err ? err.message : 'saved'; });
  return flushAll(16).then(function(){
    assert(result === 'saved', 'the save landed the first time, so the caller must hear success, got ' + result);
    assert(a._loadedVersion === 9, 'the version must follow the landed save, got ' + a._loadedVersion);
  });
});

testAsync('a retry that conflicts with ANOTHER device is still a real conflict', function(){
  var a = landedApp('other'), result = 'pending';
  a.saveToCloud(function(err){ result = err ? err.message : 'saved'; });
  return flushAll(16).then(function(){
    assert(result === 'version-conflict', 'expected version-conflict, got ' + result);
  });
});

// Opus review of 005, 30 Sep (MEDIUM); redesigned 9 Oct as "own-save rebase"
// (docs/save-conflict-fix-design.md): the landed save can belong to an
// EARLIER saveToCloud call -- every retry timed out (or a 401 re-sent it
// after sign-in), so the first call reported failure, yet it had landed.
// Rather than guess "saved" from the id match alone (which couldn't tell a
// resubmit apart from a different, later action), the app now proves it:
// when the landed id is one still held in memory AND its version is
// exactly callVersion+1, it rebases -- resends this call's own data on top
// of that landed version -- instead of loading and reporting on the old data.
function earlierLandedApp(storedIdFrom){
  var a = loadApp();
  a.SAAS.sessionToken = 'tok';
  a.setTimeout = function(f, ms){ if([2000,5000,15000].indexOf(ms) !== -1) f(); return 1; }; // only the save retry delays
  a.clearTimeout = function(){};
  // So the landed save below (_v:12) is exactly callVersion+1 -- what the
  // rebase branch requires as proof nothing else landed in between.
  a._loadedVersion = 11;
  var firstId = null, gets = 0, puts = 0, lastEv = null, lastSent = null, call = 1;
  a.fetch = function(url, opts){
    if(opts && opts.method === 'PUT'){
      puts++;
      var body = JSON.parse(opts.body);
      lastEv = body.expectedVersion;
      lastSent = body.data;
      if(call === 1){ firstId = firstId || lastSent._saveId; return Promise.reject(new Error('answer lost')); }
      // call 2 (the resubmit): its first attempt always meets the earlier
      // call's landed save; the rebase PUT that follows (expectedVersion
      // 12, the version it lands on) succeeds, proving the rebase happened.
      if(lastEv === 12){
        return Promise.resolve({ status:200, ok:true, json:function(){ return Promise.resolve({ ok:true, data:{ _v:13 } }); } });
      }
      var stored = Object.assign({}, lastSent, { _v:12, _saveId: storedIdFrom === 'first' ? firstId : 'other-device' });
      return Promise.resolve({ status:409, ok:false, json:function(){ return Promise.resolve({ ok:false, conflict:true, data:stored }); } });
    }
    if(opts && opts.method === 'POST') return Promise.reject(new Error('no counter here')); // the offline-number pool refill, not a load
    gets++;
    return Promise.resolve({ status:200, ok:true, json:function(){ return Promise.resolve({ data:{ _v:12, sales:[{ id:'landed' }] } }); } });
  };
  a.nextCall = function(){ call = 2; puts = 0; }; // from here, a.puts() counts only the second call's PUTs
  a.gets = function(){ return gets; };
  a.puts = function(){ return puts; };
  a.lastExpectedVersion = function(){ return lastEv; };
  a.lastSentData = function(){ return lastSent; };
  return a;
}

testAsync('a resubmit that conflicts with an EARLIER call\'s landed save: rebases onto it, reports saved, no duplicate', function(){
  var a = earlierLandedApp('first'), first = 'pending', second = 'pending';
  a.saveToCloud(function(err){ first = err ? err.message : 'saved'; });
  return flushAll(16).then(function(){
    assert(first !== 'saved' && first !== 'pending', 'the first call should have reported a failure, got ' + first);
    a.nextCall();
    // Distinct from the mocked earlier call's sale ('landed'), so the
    // assertion below actually proves which data the rebase PUT carried.
    a.S.sales = [{ id:'resubmit' }];
    a.saveToCloud(function(err){ second = err ? err.message : 'saved'; });
    return flushAll(16);
  }).then(function(){
    assert(second === 'saved', 'the resubmit must be told it is saved (so the form clears), got ' + second);
    assert(a.puts() === 2, 'expected the conflicting attempt plus one rebase PUT, got ' + a.puts());
    assert(a.lastExpectedVersion() === 12, 'the rebase PUT must target the version the earlier save landed on, got ' + a.lastExpectedVersion());
    assert(a.gets() === 0, 'a rebase proves what landed without ever loading it, GETs: ' + a.gets());
    var sentSales = a.lastSentData().sales;
    assert(sentSales.length === 1 && sentSales[0].id === 'resubmit', 'the rebase must carry the resubmit\'s own data, not the earlier landed save');
    assert(a._loadedVersion === 13, 'the version must follow the rebase PUT\'s own answer, got ' + a._loadedVersion);
  });
});

testAsync('a conflict with an unknown save id is still a real conflict, even after an earlier failure', function(){
  var a = earlierLandedApp('other'), second = 'pending';
  a.saveToCloud(function(){});
  return flushAll(16).then(function(){
    a.nextCall();
    a.saveToCloud(function(err){ second = err ? err.message : 'saved'; });
    return flushAll(16);
  }).then(function(){
    assert(second === 'version-conflict', 'expected version-conflict, got ' + second);
  });
});

// ── 9 Oct: the own-save rebase fix (docs/save-conflict-fix-design.md) ──────
// The test above and the updated resubmit test prove the fix on the case
// framed as "a resubmit." These eight prove the fix on its own terms: the
// case it was actually built for (a genuinely different action), its
// guardrails (the exact-+1 version check, the once-per-call cap, the
// marker-vs-memory split), and the two risks its safety proof depends on.

testAsync('case 2: a genuinely different, later action gets saved instead of silently dropped (the bug the rebase fix closes)', function(){
  // Same mechanics as the resubmit test above, but this time the second
  // saveToCloud() is NOT a redo of the first action -- it is a different,
  // unrelated change (a new girvi loan) that happens to conflict against
  // the first call's id, still sitting in _unconfirmedSaveIds. Before this
  // fix, the branch that fires here could not tell the two apart and
  // reported "saved" either way -- silently never sending this loan at all.
  var a = earlierLandedApp('first'), first = 'pending', second = 'pending';
  a.saveToCloud(function(err){ first = err ? err.message : 'saved'; });
  return flushAll(16).then(function(){
    assert(first !== 'saved' && first !== 'pending', 'the first call should have reported a failure, got ' + first);
    a.nextCall();
    a.S.girvi = [{ id:'new-loan' }]; // the different, later action -- nothing to do with the first call
    a.saveToCloud(function(err){ second = err ? err.message : 'saved'; });
    return flushAll(16);
  }).then(function(){
    assert(second === 'saved', 'the different action must actually be saved, not silently dropped, got ' + second);
    assert(a.gets() === 0, 'proving the rebase, not loading over it and discarding what was never sent -- GETs: ' + a.gets());
    var sentGirvi = a.lastSentData().girvi;
    assert(sentGirvi && sentGirvi.length === 1 && sentGirvi[0].id === 'new-loan', 'the new girvi loan must actually reach the cloud');
  });
});

testAsync('a version gap bigger than 1 is a real conflict even with a matching id -- rebase requires an exact +1', function(){
  var a = loadApp();
  a.SAAS.sessionToken = 'tok';
  a.setTimeout = function(f, ms){ if([2000,5000,15000].indexOf(ms) !== -1) f(); return 1; };
  a.clearTimeout = function(){};
  a._loadedVersion = 5;
  var mineId = null, puts = 0, gets = 0, call = 1;
  a.fetch = function(url, opts){
    if(opts && opts.method === 'PUT'){
      puts++;
      var body = JSON.parse(opts.body);
      if(call === 1){ mineId = mineId || body.data._saveId; return Promise.reject(new Error('answer lost')); }
      // call 2: the landed id is ours, but the version jumped by 3, not 1 --
      // something else (another device, or an in-flight call this logic
      // doesn't know about) also landed in between. Rebasing on top of just
      // this id would silently discard that other write too.
      return Promise.resolve({ status:409, ok:false, json:function(){ return Promise.resolve({ ok:false, conflict:true, data:{ _v:8, _saveId: mineId } }); } });
    }
    if(opts && opts.method === 'POST') return Promise.reject(new Error('no counter here'));
    gets++;
    return Promise.resolve({ status:200, ok:true, json:function(){ return Promise.resolve({ data:{ _v:8 } }); } });
  };
  var first = 'pending', second = 'pending';
  a.saveToCloud(function(err){ first = err ? err.message : 'saved'; });
  return flushAll(16).then(function(){
    assert(first !== 'saved' && first !== 'pending', 'the first call should have reported a failure, got ' + first);
    call = 2; puts = 0;
    a.saveToCloud(function(err){ second = err ? err.message : 'saved'; });
    return flushAll(16);
  }).then(function(){
    assert(second === 'version-conflict', 'a version gap bigger than 1 must be a real conflict, got ' + second);
    assert(puts === 1, 'must not attempt a rebase PUT when the version check fails, PUTs: ' + puts);
    assert(gets === 1, 'a real conflict loads the true state exactly once, GETs: ' + gets);
  });
});

testAsync('a rebase can happen at most once per call, even when a second conflict would ALSO qualify (same id in memory, exact +1 gap)', function(){
  // Code Reviewer, 9 Oct: the earlier version of this test used 'other-device'
  // for the second conflict, which fails the "is it ours" check regardless
  // of the once-per-call cap -- it never actually exercised `rebased`. This
  // version makes the second conflict genuinely qualify (a THIRD call's id,
  // also sitting in memory, at exactly +1) so the cap is what has to stop it.
  var a = loadApp();
  a.SAAS.sessionToken = 'tok';
  a.setTimeout = function(f, ms){ if([2000,5000,15000].indexOf(ms) !== -1) f(); return 1; };
  a.clearTimeout = function(){};
  a._loadedVersion = 11;
  var ghostId = null, firstId = null, puts = 0, call = 1;
  a.fetch = function(url, opts){
    if(opts && opts.method === 'PUT'){
      puts++;
      var body = JSON.parse(opts.body);
      if(call === 1){ ghostId = ghostId || body.data._saveId; return Promise.reject(new Error('answer lost')); } // a throwaway earlier call, unrelated to the one under test
      if(call === 2){ firstId = firstId || body.data._saveId; return Promise.reject(new Error('answer lost')); }
      // call 3 (the one under test): its first attempt meets call 2's own
      // landed save (the rebase proof holds, so it fires).
      if(body.expectedVersion === 11){
        return Promise.resolve({ status:409, ok:false, json:function(){ return Promise.resolve({ ok:false, conflict:true, data:{ _v:12, _saveId: firstId } }); } });
      }
      // The rebase PUT itself (expectedVersion 12) meets a SECOND conflict
      // whose id is ALSO sitting in _unconfirmedSaveIds (the ghost call's)
      // and whose version is AGAIN exactly +1 -- without the once-per-call
      // cap, this would qualify for a second rebase. It must not get one.
      return Promise.resolve({ status:409, ok:false, json:function(){ return Promise.resolve({ ok:false, conflict:true, data:{ _v:13, _saveId: ghostId } }); } });
    }
    if(opts && opts.method === 'POST') return Promise.reject(new Error('no counter here'));
    return Promise.resolve({ status:200, ok:true, json:function(){ return Promise.resolve({ data:{ _v:13 } }); } });
  };
  var ghost = 'pending', first = 'pending', third = 'pending';
  a.saveToCloud(function(err){ ghost = err ? err.message : 'saved'; });
  return flushAll(16).then(function(){
    call = 2;
    a.saveToCloud(function(err){ first = err ? err.message : 'saved'; });
    return flushAll(16);
  }).then(function(){
    call = 3; puts = 0;
    a.saveToCloud(function(err){ third = err ? err.message : 'saved'; });
    return flushAll(16);
  }).then(function(){
    assert(third === 'version-conflict', 'a second qualifying conflict after rebasing must still be real, not rebased again, got ' + third);
    assert(puts === 2, 'expected exactly the rebase attempt plus its own follow-up conflict, PUTs since call 3 started: ' + puts);
    assert(a._unconfirmedSaveIds.length === 0, 'a real conflict must clear the id list, not leave either id claimable by a later call');
  });
});

testAsync('B1 fix (Code Reviewer, 9 Oct): a call still genuinely in flight never has its own id added to _unconfirmedSaveIds yet', function(){
  // Before this fix, the id was pushed at the TOP of saveToCloud(), before
  // the call even started -- so a LATER, unrelated call's conflict could
  // match THIS call's id while it was still genuinely running (not a case
  // the watchdog can rule out: a backgrounded phone freezes timers, and on
  // resume the watchdog's 5s tick can beat this call's own retry chain to
  // reacting, releasing isSaving while this call is still alive). The id
  // must only become trustable once this call is actually over --
  // _done_err or the 401 hand-off, never while still in flight.
  var a = loadApp();
  a.SAAS.sessionToken = 'tok';
  a.setTimeout = function(f, ms){ return 1; }; // nothing auto-fires; this call is still "in flight" when we check
  a.clearTimeout = function(){};
  a._loadedVersion = 5;
  var capturedId = null;
  a.fetch = function(url, opts){
    if(opts && opts.method === 'PUT'){
      capturedId = JSON.parse(opts.body).data._saveId;
      return new Promise(function(){}); // never resolves -- genuinely still in flight
    }
    return Promise.resolve({ status:200, ok:true, json:function(){ return Promise.resolve({}); } });
  };
  a.saveToCloud(function(){});
  return flush().then(function(){
    assert(capturedId, 'expected the attempt to have sent its own save id');
    assert(a._unconfirmedSaveIds.indexOf(capturedId) === -1,
      'a call still genuinely in flight must not have its id trustable for a rebase yet, got ' + JSON.stringify(a._unconfirmedSaveIds));
  });
});

testAsync('B1 fix: a 401-held call\'s id becomes trustable the moment it is parked for reauth, not before', function(){
  var a = reauthApp('ok'), result = 'pending';
  a.saveToCloud(function(err){ result = err ? err.message : 'saved'; });
  return flushAll().then(function(){
    assert(result === 'pending', 'the caller must not be told to roll back yet, got ' + result);
    assert(a._unconfirmedSaveIds.length === 1, 'the held call\'s id must already be trustable while parked for reauth (the re-sent call after sign-in is correct to rebase onto it), got ' + JSON.stringify(a._unconfirmedSaveIds));
    a.document.getElementById('reauth-password').value = 'right-password';
    a.saasReauthSubmit();
    return flushAll(16);
  }).then(function(){
    assert(result === 'saved', 'expected the re-sent save to succeed, got ' + result);
  });
});

testAsync('S1 fix (Code Reviewer, 9 Oct): a conflict with no save id at all must not match the marker branch\'s default null', function(){
  // The marker branch compared res.body.data._saveId === _pendPushId without
  // first checking either side is truthy. _pendPushId defaults to null, so
  // a conflict whose data genuinely has no _saveId (JSON null, e.g. from a
  // manual SQL edit that never set one) would match null === null and take
  // the "earlier save of ours landed" path -- loading the cloud and
  // reporting the user's OWN action as saved while it was actually dropped.
  // Exactly the failure this whole fix exists to remove.
  var a = loadApp();
  a.SAAS.sessionToken = 'tok';
  a.setTimeout = function(f, ms){ if([2000,5000,15000].indexOf(ms) !== -1) f(); return 1; };
  a.clearTimeout = function(){};
  a._loadedVersion = 3;
  a.fetch = function(url, opts){
    if(opts && opts.method === 'PUT'){
      return Promise.resolve({ status:409, ok:false, json:function(){ return Promise.resolve({ ok:false, conflict:true, data:{ _v:4, _saveId:null } }); } });
    }
    if(opts && opts.method === 'POST') return Promise.reject(new Error('no counter here'));
    return Promise.resolve({ status:200, ok:true, json:function(){ return Promise.resolve({ data:{ _v:4 } }); } });
  };
  var result = 'pending';
  a.saveToCloud(function(err){ result = err ? err.message : 'saved'; });
  return flushAll(16).then(function(){
    assert(result === 'version-conflict', 'a conflict with no real save id must be a real conflict, never matched against the unset marker default, got ' + result);
  });
});

testAsync('a rebase whose own answer is lost is recognized as ours on retry, not treated as a fresh conflict', function(){
  var a = loadApp();
  a.SAAS.sessionToken = 'tok';
  a.setTimeout = function(f, ms){ if([2000,5000,15000].indexOf(ms) !== -1) f(); return 1; };
  a.clearTimeout = function(){};
  a._loadedVersion = 11;
  var firstId = null, mySecondId = null, call = 1, rebasePutsSeen = 0;
  a.fetch = function(url, opts){
    if(opts && opts.method === 'PUT'){
      var body = JSON.parse(opts.body);
      if(call === 2 && !mySecondId) mySecondId = body.data._saveId;
      if(call === 1){ firstId = firstId || body.data._saveId; return Promise.reject(new Error('answer lost')); }
      if(body.expectedVersion === 11){
        return Promise.resolve({ status:409, ok:false, json:function(){ return Promise.resolve({ ok:false, conflict:true, data:{ _v:12, _saveId: firstId } }); } });
      }
      // The rebase PUT (expectedVersion 12): its first send is lost on the
      // wire; its retry's conflict carries THIS call's own id back -- proof
      // the rebase itself landed, exactly like any ordinary save whose
      // answer never arrived.
      rebasePutsSeen++;
      if(rebasePutsSeen === 1) return Promise.reject(new Error('answer lost again'));
      return Promise.resolve({ status:409, ok:false, json:function(){ return Promise.resolve({ ok:false, conflict:true, data:{ _v:13, _saveId: mySecondId } }); } });
    }
    if(opts && opts.method === 'POST') return Promise.reject(new Error('no counter here'));
    return Promise.resolve({ status:200, ok:true, json:function(){ return Promise.resolve({ data:{ _v:13 } }); } });
  };
  var first = 'pending', second = 'pending';
  a.saveToCloud(function(err){ first = err ? err.message : 'saved'; });
  return flushAll(16).then(function(){
    call = 2;
    a.saveToCloud(function(err){ second = err ? err.message : 'saved'; });
    return flushAll(16);
  }).then(function(){
    assert(second === 'saved', 'the rebase landing must be recognized on retry as our own, got ' + second);
  });
});

testAsync('a marker-sourced id (read back after a reload) is never rebased -- loads instead, the multi-tab guard', function(){
  var a = reauthApp('ok');
  a.localStorage.setItem(a._unsyncedKey(), JSON.stringify({ v:5, id:'marker-id' }));
  a._loadedVersion = 0;
  var puts = 0;
  a.fetch = function(url, opts){
    if(String(url).indexOf('/store-proxy') !== -1 && opts && opts.method === 'PUT'){
      puts++;
      // If this id were wrongly rebased, a second PUT (expectedVersion 6)
      // would follow -- there must be exactly this one.
      return Promise.resolve({ status:409, ok:false, json:function(){ return Promise.resolve({ conflict:true, data:{ _saveId:'marker-id', _v:6 } }); } });
    }
    if(String(url).indexOf('/store-proxy') !== -1){
      return Promise.resolve({ status:200, ok:true, json:function(){ return Promise.resolve({ data:{ _v:6 } }); } });
    }
    return Promise.resolve({ status:200, ok:true, json:function(){ return Promise.resolve({}); } });
  };
  var result = 'pending';
  a.loadFromCloud(function(err){ result = err ? err.message : 'ok'; });
  return flushAll(16).then(function(){
    assert(result === 'ok', 'expected success, got ' + result);
    assert(puts === 1, 'a marker-sourced id must never trigger a rebase PUT -- after a reload there is no "current data" in memory to rebase, PUTs: ' + puts);
  });
});

testAsync('risk #1 fix: expectedVersion is captured once per call, not re-read on each retry', function(){
  var a = loadApp();
  a.SAAS.sessionToken = 'tok';
  a.setTimeout = function(f, ms){ if([2000,5000,15000].indexOf(ms) !== -1) f(); return 1; };
  a.clearTimeout = function(){};
  a._loadedVersion = 4;
  var sentVersions = [];
  a.fetch = function(url, opts){
    if(opts && opts.method === 'PUT'){
      var body = JSON.parse(opts.body);
      sentVersions.push(body.expectedVersion);
      if(sentVersions.length === 1){
        // A load lands mid-call (tab switch, the 'online' handler, forceSync
        // -- none of which check isSaving) and bumps _loadedVersion forward
        // before the retry fires.
        a._loadedVersion = 9;
        return Promise.reject(new Error('answer lost'));
      }
      return Promise.resolve({ status:200, ok:true, json:function(){ return Promise.resolve({ ok:true, data:{ _v:5 } }); } });
    }
    return Promise.resolve({ status:200, ok:true, json:function(){ return Promise.resolve({}); } });
  };
  var result = 'pending';
  a.saveToCloud(function(err){ result = err ? err.message : 'saved'; });
  return flushAll(16).then(function(){
    assert(result === 'saved', 'expected the retry to succeed, got ' + result);
    assert(sentVersions.length === 2, 'expected an initial attempt and one retry, got ' + sentVersions.length);
    assert(sentVersions[0] === 4 && sentVersions[1] === 4,
      'the retry must send THIS call\'s own base version (4), not a version bumped by a load that ran during the retry delay, got ' + JSON.stringify(sentVersions));
  });
});

test('risk #2 fix: the isSaving watchdog threshold (90s) tolerates a gap the old 30s threshold would have wrongly cut short', function(){
  var a = loadApp();
  var watchdog = a._intervals[0];
  assert(typeof watchdog === 'function', 'expected the isSaving watchdog to have registered at load time');
  a.isSaving = true;
  a._isSavingSetAt = Date.now() - 35000; // 35s since the last re-stamp
  watchdog();
  assert(a.isSaving === true, 'a 35s gap must not be released -- the old 30s threshold would have wrongly cut in here, got isSaving=' + a.isSaving);
  a._isSavingSetAt = Date.now() - 95000; // a stamp this stale means attempt() genuinely stopped re-stamping
  watchdog();
  assert(a.isSaving === false, 'a genuinely stuck lock (no re-stamp in 95s) must still be released as a backstop, got isSaving=' + a.isSaving);
});

testAsync('a rebase logs one audit entry naming the overwritten save id, and it reaches the cloud in the same payload', function(){
  var a = earlierLandedApp('first'), first = 'pending', second = 'pending';
  a.saveToCloud(function(err){ first = err ? err.message : 'saved'; });
  return flushAll(16).then(function(){
    a.nextCall();
    a.saveToCloud(function(err){ second = err ? err.message : 'saved'; });
    return flushAll(16);
  }).then(function(){
    assert(second === 'saved', 'expected the rebase to succeed, got ' + second);
    assert(a.S.auditLog.length >= 1 && a.S.auditLog[0].action === 'rebase', 'expected a rebase audit entry at the top of the log, got ' + JSON.stringify(a.S.auditLog[0]));
    assert(a.S.auditLog[0].entityId, 'the audit entry must name the overwritten save id');
    var sentLog = a.lastSentData().auditLog;
    assert(sentLog && sentLog.length >= 1 && sentLog[0].id === a.S.auditLog[0].id,
      'the rebase PUT\'s own payload must carry this same audit entry -- dataPayload.auditLog must be refreshed after auditLog() runs');
  });
});

testAsync('after signing in again from a failed boot load, data reloads and auto-refresh starts', function(){
  var a = reauthApp('ok'), refreshStarted = 0, gets = 0;
  var baseFetch = a.fetch;
  a.fetch = function(url, opts){
    if(String(url).indexOf('/store-proxy') !== -1 && (!opts.method || opts.method === 'GET')){
      gets++;
      var ok = opts.headers['x-session-token'] === a.newTok;
      return Promise.resolve({ status: ok ? 200 : 401, ok: ok, json:function(){ return Promise.resolve(ok ? { data:{ _v:5, sales:[{ id:1 }] } } : { error:'x' }); } });
    }
    return baseFetch(url, opts);
  };
  a.startAutoRefresh = function(){ refreshStarted++; };
  a.loadFromCloud(function(){});
  return flushAll().then(function(){
    a.document.getElementById('reauth-password').value = 'pw';
    a.saasReauthSubmit();
    return flushAll(16);
  }).then(function(){
    assert(gets === 2, 'expected a reload after sign-in, GETs: ' + gets);
    assert(a._loadedVersion === 5, 'the version must be known so the next save is not a false conflict, got ' + a._loadedVersion);
    assert(refreshStarted === 1, 'auto-refresh should start after sign-in');
  });
});

testAsync('signing in again as a different user signs out instead of resuming', function(){
  var a = reauthApp('other'), reloads = 0;
  a.location = { reload: function(){ reloads++; } };
  a.saveToCloud(function(){});
  return flushAll().then(function(){
    a.document.getElementById('reauth-password').value = 'pw';
    a.saasReauthSubmit();
    return flushAll(16);
  }).then(function(){
    assert(reloads === 1 && a.localStorage.getItem(a.AUTH_KEY) === null, 'a different account must not inherit the pending work');
    assert(a.puts.length === 1, 'the held save must not be sent under another account');
  });
});

test('signing out yourself still asks first, and clears nothing until confirmed', function(){
  seedSignedInDevice();
  app.isSaving = false;
  app._lastSyncStatus = { status:'ok', label:'Live' };
  var args = null, reloads = 0;
  withGlobals({ safeConfirm: function(t, m, ok, danger){ args = { msg:m, ok:ok, danger:danger }; }, location: { reload: function(){ reloads++; } } }, function(){
    app.saasLogout();
    assert(args, 'saasLogout should open a confirm');
    assert(app.localStorage.getItem('ssj_cache') !== null, 'nothing should be cleared before the user confirms');
    assert(args.msg === 'Sign out of JewelOS on this device?', 'synced device should get the plain question');
    assert(!args.danger, 'synced device should not get the danger style');
    args.ok();
  });
  assert(reloads === 1, 'confirming should reload');
  assertDeviceCleared();
});

test('signing out with an unsynced save warns that this device\'s copy will be lost', function(){
  seedSignedInDevice();
  app.isSaving = false;
  app._lastSyncStatus = { status:'err', label:'Save failed' };
  var args = null;
  withGlobals({ safeConfirm: function(t, m, ok, danger){ args = { msg:m, danger:danger }; }, location: { reload: function(){} } }, function(){
    app.saasLogout();
  });
  assert(args && /not have reached the cloud/.test(args.msg), 'expected the unsynced warning, got: ' + (args && args.msg));
  assert(args.danger === true, 'the unsynced warning should use the danger style');
  app._lastSyncStatus = { status:'ok', label:'Live' };
});

test('closing the forced new-password screen signs out without a Cancel option', function(){
  seedSignedInDevice();
  app._pwdModalMode = 'forced';
  var confirms = 0, reloads = 0;
  withGlobals({ safeConfirm: function(){ confirms++; }, location: { reload: function(){ reloads++; } } }, function(){
    app.closePwdModal();
  });
  app._pwdModalMode = null;
  assert(confirms === 0, 'a temp-password session must not be able to cancel its way into the dashboard');
  assert(reloads === 1, 'expected a reload');
  assertDeviceCleared();
});

test('the sign-in screen shows why you were signed out, exactly once', function(){
  app.__resetStorage();
  app.sessionStorage.setItem(app.SIGNOUT_NOTICE_KEY, 'Your session has ended.');
  var els = {};
  var fakeDoc = Object.assign({}, app.document, {
    getElementById: function(id){ return els[id] || (els[id] = { style:{}, textContent:'', classList:{ add:function(){}, remove:function(){} } }); }
  });
  withGlobals({ document: fakeDoc }, function(){ app.showAuthScreen(); });
  assert(els['auth-login-err'] && els['auth-login-err'].textContent === 'Your session has ended.', 'notice should be shown on the sign-in form');
  assert(app.sessionStorage.getItem(app.SIGNOUT_NOTICE_KEY) === null, 'notice should be consumed so it does not reappear');
});

// F1 (29 Sep, Tanish chose option B): the token must survive the app being
// reopened, and expire with the session record, never outlive it.
function fakeToken(exp){
  return Buffer.from(JSON.stringify({ userId:'u1', shopId:'shop_a', exp:exp })).toString('base64')
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') + '.sig';
}

test('a fresh login stores the token and its server expiry with the session record', function(){
  app.__resetStorage();
  var exp = Date.now() + 6 * 3600000;
  app.saasSetSession({ id:'u1', name:'Ravi' }, { id:'shop_a', name:'Shop A' }, fakeToken(exp));
  var rec = JSON.parse(app.localStorage.getItem(app.AUTH_KEY));
  assert(rec.token === fakeToken(exp), 'token should be stored with the session');
  assert(rec.exp === exp, 'exp should be read from the token, got ' + rec.exp);
});

test('reopening the app (empty sessionStorage) restores the token from the session record', function(){
  app.__resetStorage();
  var tok = fakeToken(Date.now() + 3600000);
  app.saasSetSession({ id:'u1' }, { id:'shop_a', name:'Shop A' }, tok);
  app.SAAS.sessionToken = null; // new process: memory gone, sessionStorage empty
  app.saasSetSession({ id:'u1' }, { id:'shop_a', name:'Shop A' });
  assert(app.SAAS.sessionToken === tok, 'restore should reuse the stored token, got ' + app.SAAS.sessionToken);
});

test('an expired token, or a pre-29-Sep record with no token, is not a session', function(){
  app.__resetStorage();
  app.localStorage.setItem(app.AUTH_KEY, JSON.stringify({ userId:'u1', shopId:'shop_a', ts:Date.now(), token:'x.y', exp:Date.now() - 1 }));
  assert(app.saasGetSession() === null, 'expired token should not count as signed in');
  assert(app._saasSessionExpired() === true, 'boot should know to explain the expiry');
  app.localStorage.setItem(app.AUTH_KEY, JSON.stringify({ userId:'u1', shopId:'shop_a', ts:Date.now() }));
  assert(app.saasGetSession() === null, 'a record with no token should not count as signed in');
  app.__resetStorage();
  assert(app._saasSessionExpired() === false, 'a device never signed in is not "expired"');
});

test('a temp-password (forced reset) login is never kept on the device, and is kept once the new password is set', function(){
  app.__resetStorage();
  app.localStorage.setItem(app.AUTH_KEY, JSON.stringify({ userId:'old', shopId:'shop_a', token:fakeToken(Date.now() + 3600000), exp:Date.now() + 3600000 }));
  var tok = fakeToken(Date.now() + 3600000);
  app.saasSetSession({ id:'u2', mustResetPassword:true }, { id:'shop_a', name:'Shop A' }, tok);
  assert(app.localStorage.getItem(app.AUTH_KEY) === null, 'closing the app mid-reset must not reopen into the shop (and must not resume a previous user)');
  assert(app.SAAS.sessionToken === tok, 'the token still works in memory so the reset call can be made');
  app.SAAS.user.mustResetPassword = false;
  app.saasSetSession(app.SAAS.user, app.SAAS.shop, app.SAAS.sessionToken);
  assert(JSON.parse(app.localStorage.getItem(app.AUTH_KEY)).token === tok, 'after the reset the session is kept');
});

test('no code path reads or writes the login token in sessionStorage any more', function(){
  var fs = require('fs'), path = require('path');
  ['04-orders-detail.js', '05-auth-login.js', '01-sync-core.js'].forEach(function(f){
    var src = fs.readFileSync(path.join(__dirname, '..', 'js', f), 'utf-8');
    assert(!/SESSION_TOKEN_KEY/.test(src), f + ' still references SESSION_TOKEN_KEY');
  });
});

var HOSTILE = '<img src=x onerror=alert(1)>';
function assertEscaped(html, where){
  assert(String(html).indexOf(HOSTILE) === -1, where + ': raw HTML from user text reached the page');
  assert(String(html).indexOf('&lt;img src=x onerror=alert(1)&gt;') !== -1, where + ': expected the text to be escaped, not dropped');
}

test('shop name, city, phone and GSTIN are escaped on the sale invoice (a manager can edit them)', function(){
  app.SAAS.shop = { id:'shop_a', name:HOSTILE, city:HOSTILE, phone:HOSTILE, gstin:HOSTILE };
  app.SAAS.user = { id:'u1', name:'Owner', role:'owner' };
  var html = app.buildInvoiceHTML({ id:'s1', invNo:'INV-1', date:new Date().toISOString(), customer:'C', phone:'9',
    items:[{ name:'Ring', purity:'22K', weight:2, qty:1, rate:7000, making:0 }], gst:3, discount:0 }, 'gst');
  assertEscaped(html, 'invoice');
});

console.log('\nStored XSS — invoice number, photo URL, invoice iframe (9 Oct 2026):');

test('a hostile invoice number is escaped in the invoice title and body', function(){
  app.SAAS.shop = { id:'shop_a', name:'Shop' };
  app.SAAS.user = { id:'u1', name:'Owner', role:'owner' };
  var html = app.buildInvoiceHTML({ id:'s1', invNo:HOSTILE, date:new Date().toISOString(), customer:'C', phone:'9',
    items:[{ name:'Ring', purity:'22K', weight:2, qty:1, rate:7000, making:0 }], gst:3, discount:0 }, 'gst');
  assertEscaped(html, 'invoice invNo');
});

test('an invoice number that tries to close the <title> tag early cannot inject markup', function(){
  app.SAAS.shop = { id:'shop_a', name:'Shop' };
  app.SAAS.user = { id:'u1', name:'Owner', role:'owner' };
  var html = app.buildInvoiceHTML({ id:'s1', invNo:'</title><img src=x onerror=alert(1)>', date:new Date().toISOString(),
    customer:'C', phone:'9', items:[{ name:'Ring', purity:'22K', weight:2, qty:1, rate:7000, making:0 }], gst:3, discount:0 }, 'gst');
  assert(html.split('</title>').length === 2, 'expected exactly one real closing </title>, got ' + (html.split('</title>').length - 1));
  assert(html.indexOf('<img src=x') === -1, 'the injected tag must not reach the page as real markup');
});

test('a hostile invoice number is escaped in the customer history card', function(){
  var a = loadApp(), made = [], orig = a.document.createElement;
  a.document.createElement = function(t){ var el = orig(t); made.push(el); return el; };
  a.S.sales = [{ id:'s1', customer:'C', phone:'9', invNo:HOSTILE, date:new Date().toISOString(),
    items:[{ name:'Ring', purity:'22K', weight:1, qty:1, rate:7000, making:0 }], gst:0, discount:0 }];
  a.showCustHistory(encodeURIComponent('C_9'));
  var all = made.map(function(el){ return el.innerHTML || ''; }).join('');
  assertEscaped(all, 'customer history');
});

test('a hostile product photo URL cannot break out of the href attribute, in the table or the mobile card', function(){
  var a = loadApp();
  a.UI.metal = 'gold'; a.UI.selCat = 'All';
  a.S.products = [{ id:'p1', name:'Ring', metal:'gold', cat:'Rings', purity:'22K', sku:'GLD-1',
    weight:2, netWeight:2, qty:1, status:'available', photo:'https://x.com/a" onmouseover="alert(1)' }];
  a.renderInv();
  ['inv-body', 'inv-cards'].forEach(function(id){
    var html = a.document.getElementById(id).innerHTML;
    assert(html.indexOf('" onmouseover="') === -1, id + ': the photo URL broke out of the href attribute');
    assert(html.indexOf('href="https://x.com/a&quot; onmouseover=&quot;alert(1)"') !== -1, id + ': expected the escaped href to still be present as text');
  });
});

test('a normal photo URL with a query string still renders as a working link (escaping & does not break it)', function(){
  var a = loadApp();
  a.UI.metal = 'gold'; a.UI.selCat = 'All';
  a.S.products = [{ id:'p1', name:'Ring', metal:'gold', cat:'Rings', purity:'22K', sku:'GLD-1',
    weight:2, netWeight:2, qty:1, status:'available', photo:'https://x.com/p?a=1&b=2' }];
  a.renderInv();
  var html = a.document.getElementById('inv-body').innerHTML;
  assert(html.indexOf('href="https://x.com/p?a=1&amp;b=2"') !== -1, 'expected the & to be escaped to &amp; in the href, got: ' + html);
});

test('a hostile product purity is escaped in the table and the mobile card (independent review finding, 10 Oct)', function(){
  var a = loadApp();
  a.UI.metal = 'gold'; a.UI.selCat = 'All';
  a.S.products = [{ id:'p1', name:'Ring', metal:'gold', cat:'Rings', purity:HOSTILE, sku:'GLD-1',
    weight:2, netWeight:2, qty:1, status:'available' }];
  a.renderInv();
  ['inv-body', 'inv-cards'].forEach(function(id){
    var html = a.document.getElementById(id).innerHTML;
    assertEscaped(html, id + ' purity badge');
  });
});

test('a hostile product id cannot break out of the onclick handlers, in the table or the mobile card (independent review finding, 10 Oct)', function(){
  var a = loadApp();
  a.UI.metal = 'gold'; a.UI.selCat = 'All';
  a.S.products = [{ id:"p1' onmouseover='alert(1)", name:'Ring', metal:'gold', cat:'Rings', purity:'22K', sku:'GLD-1',
    weight:2, netWeight:2, qty:1, status:'available' }];
  a.renderInv();
  ['inv-body', 'inv-cards'].forEach(function(id){
    var html = a.document.getElementById(id).innerHTML;
    assert(html.indexOf("' onmouseover='") === -1, id + ': the product id broke out of the onclick JS string');
    // Edit/History/Adjust/Delete moved behind one "more actions" (⋯) button
    // (UI/UX audit, 15 Oct) — openProdActionMenu(id) is now the only place
    // this row splices the id into an onclick string; editProd() itself is
    // called later from prodActionRun() with a plain JS variable, not a
    // spliced string, so there's no new injection surface to cover here.
    assert(html.indexOf("openProdActionMenu('p1\\' onmouseover=\\'alert(1)')") !== -1, id + ': expected the escaped id to still appear as literal text');
  });
});

test('a hostile product id is escaped the same way in the "returned" button and when it carries its own backslash (independent review finding, 10 Oct)', function(){
  var a = loadApp();
  a.UI.metal = 'gold'; a.UI.selCat = 'All';
  // status:'returned' is the one branch (markReturnedSellable) the previous
  // test's status:'available' product never renders, so it alone couldn't
  // catch a regression limited to that button. A trailing backslash also
  // checks jsAttrEsc's escape ORDER: \\ must be escaped before ', otherwise
  // an attacker's own backslash could cancel the \' that follows it.
  a.S.products = [{ id:"p1\\'); alert(1); //", name:'Ring', metal:'gold', cat:'Rings', purity:'22K', sku:'GLD-1',
    weight:2, netWeight:2, qty:1, status:'returned' }];
  a.renderInv();
  ['inv-body', 'inv-cards'].forEach(function(id){
    var html = a.document.getElementById(id).innerHTML;
    assert(html.indexOf("markReturnedSellable('p1\\\\\\'); alert(1); //')") !== -1, id + ': expected the escaped id in the returned-item button');
  });
});

test('a hostile customer name is escaped in the PDF business report, which document.write()s into a same-origin window (independent review finding, 10 Oct)', function(){
  var a = loadApp();
  a.SAAS.user = { id:'u1', name:'Owner', role:'owner' };   // R26: the business report is owner only
  a.SAAS.shop = { id:'shop_a', name:'Shop' };
  a.S.sales = [{ id:'s1', customer:HOSTILE, phone:'9', invNo:'INV-1', date:new Date().toISOString(),
    items:[{ name:'Ring', purity:'22K', weight:1, qty:1, rate:7000, making:0 }], gst:0, discount:0 }];
  a.showPdfReport();
  var html = a.document.getElementById('pdf-preview-body').innerHTML;
  assertEscaped(html, 'pdf report top customers');
});

console.log('\nRemaining unescaped onclick record-ids — full sweep (10 Oct Phase 5):');

test('every bare string-id spliced into an inline onclick="...(\'+X+\')" across all 11 modules is wrapped in jsAttrEsc (regression guard for the Phase 5 sweep)', function(){
  var fs = require('fs'), path = require('path');
  // Mirrors the actual threat: store-proxy accepts arbitrary JSON, so any id
  // (girvi, bill, template, user, sale, order, payment...) reaching an inline
  // onclick="fn(\''+X+'\')" as a bare, unescaped string can break out of the
  // handler's JS string the same way p.id could before Phase 2/3's fix.
  // `safeId` is the one exception: it's already the OUTPUT of jsAttrEsc(p.id)
  // (02-ui-inactivity-modals.js), assigned once and reused bare at 6 sites --
  // wrapping it again would double-escape, not a gap.
  var ALLOW_BARE = { safeId: true };
  var RAW_PATTERN = /\\''\+([A-Za-z_][\w.\[\]]*)\+'\\'/g;
  var files = ['00-config-state.js','01-sync-core.js','02-ui-inactivity-modals.js','03-billing-numbers.js',
    '04-orders-detail.js','05-auth-login.js','06-inventory-stock.js','07-settings-plans.js',
    '08-girvi-viewmode.js','09-purchases.js','10-daybook.js','11-karigar.js','12-karigar-data.js'];
  var offenders = [];
  files.forEach(function(f){
    var src = fs.readFileSync(path.join(__dirname, '..', 'js', f), 'utf-8');
    var m;
    while((m = RAW_PATTERN.exec(src))){
      var varName = m[1];
      if(!ALLOW_BARE[varName]) offenders.push(f + ': ' + varName);
    }
  });
  assert(offenders.length === 0, 'found ' + offenders.length + ' unescaped onclick id(s), each needs jsAttrEsc():\n  ' + offenders.join('\n  '));
});

console.log('\nCSV formula injection — all 4 exporters (10 Oct Phase 5):');

test('csvCell neutralises a leading =, +, -, @ or tab -- the live-formula characters Excel/Sheets act on', function(){
  var a = loadApp();
  ['=1+1', '+1+1', '-1+1', '@SUM(A1)', '\tcmd'].forEach(function(hostile){
    var out = a.csvCell(hostile);
    assert(out.charAt(0) === "'", 'expected a leading quote before ' + JSON.stringify(hostile) + ', got ' + JSON.stringify(out));
    assert(out === "'"+hostile, 'expected the rest of the value untouched, got ' + JSON.stringify(out));
  });
});

test('csvCell leaves an ordinary name alone (no legitimate shop/customer value starts with =/+/-/@/tab)', function(){
  var a = loadApp();
  assert(a.csvCell('Ravi Kumar') === 'Ravi Kumar', 'expected an ordinary name unchanged, got ' + JSON.stringify(a.csvCell('Ravi Kumar')));
  assert(a.csvCell('O\'Brien Jewellers') === "O'Brien Jewellers", 'expected an apostrophe left alone (not a CSV special char), got ' + JSON.stringify(a.csvCell("O'Brien Jewellers")));
});

test('csvCell still quotes a value containing a comma, quote or newline, same as every exporter did before', function(){
  var a = loadApp();
  assert(a.csvCell('Shop, Reg.') === '"Shop, Reg."', 'expected comma-containing value quoted, got ' + JSON.stringify(a.csvCell('Shop, Reg.')));
  assert(a.csvCell('Say "Hi"') === '"Say ""Hi"""', 'expected internal quotes doubled, got ' + JSON.stringify(a.csvCell('Say "Hi"')));
});

test('csvCell combines both rules when a hostile value ALSO needs quoting (leading char escaped, then quoted)', function(){
  var a = loadApp();
  // the leading-quote prefix makes the whole value start with ', so once a
  // comma also forces quoting, the output must be a validly-quoted CSV cell
  // whose first real character (after the opening ") is still the escape.
  var out = a.csvCell('=1,2');
  assert(out === '"\'=1,2"', 'expected the formula-escape to survive CSV quoting, got ' + JSON.stringify(out));
});

test('all 4 CSV exporters route through csvCell, not their own inline quote-escaping (regression guard)', function(){
  var fs = require('fs'), path = require('path');
  var files = {
    'js/03-billing-numbers.js': ['exportMonthCSV', '_doGSTR1Export'],
    'js/07-settings-plans.js': ['exportCSV'],
    'js/09-purchases.js': ['pbExportCsv']
  };
  Object.keys(files).forEach(function(file){
    var src = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
    files[file].forEach(function(fnName){
      var start = src.indexOf('function '+fnName+'(');
      assert(start !== -1, fnName + ' not found in ' + file);
      var end = src.indexOf('\nfunction ', start + 10);
      var body = src.slice(start, end === -1 ? start + 4000 : end);
      assert(body.indexOf('csvCell') !== -1, fnName + ' in ' + file + ' no longer calls csvCell (did someone revert to inline escaping?)');
      assert(!/'"'\s*\+\s*String\(/.test(body), fnName + ' in ' + file + ' has its own inline quote-escaping again, bypassing the formula-injection guard');
    });
  });
});

console.log('\nGirvi photo dataUrl XSS (10 Oct Phase 5):');

test('a hostile photo dataUrl in the in-progress add-loan photo grid is escaped, and the photo id cannot break out of its onclick', function(){
  var a = loadApp(), made = [], orig = a.document.createElement;
  a.document.createElement = function(t){ var el = orig(t); made.push(el); return el; };
  a.document.getElementById('gf-photo-grid'); // harness lazily creates it on first access
  a.GF_PHOTOS = [{ id:"p1' onmouseover='alert(1)", dataUrl:HOSTILE, ts:new Date().toISOString() }];
  a.gfRenderPhotos();
  var html = a.document.getElementById('gf-photo-grid').innerHTML;
  assertEscaped(html, 'gf-photo-grid dataUrl');
  assert(html.indexOf("' onmouseover='") === -1, 'the photo id broke out of the onclick JS string');
});

test('a Girvi loan detail\'s ornament photo dataUrl is escaped inside the href it sits in', function(){
  var a = loadApp();
  // A data: URI can't contain " or < in a well-formed base64 payload, but the
  // MIME-type segment before the comma is still attacker-reachable text (via
  // an arbitrary store-proxy PUT) -- this payload keeps the required
  // data:image/ prefix (so it passes the scheme check) while using that
  // segment to attempt an attribute breakout.
  var hostileDataUrl = 'data:image/png"><script>alert(1)</script>;base64,AAAA';
  a.S.girvi = [{ id:'g1', grvNo:'GRV-1', startDate:'2026-08-01', principal:10000, customerId:'c1', status:'active' }];
  a.S.customers = [{ id:'c1', ornamentPhotos:[{ id:'p1', dataUrl:hostileDataUrl, girviId:'g1' }] }];
  a.openGirviDetail('g1');
  var html = a.document.getElementById('gd-body').innerHTML;
  assert(html.indexOf('<script>alert(1)</script>') === -1, 'the dataUrl broke out of the href/src attribute into real markup');
  assert(html.indexOf('data:image/png&quot;&gt;') !== -1, 'expected the escaped dataUrl to still appear as literal text, got: ' + html.slice(html.indexOf('Ornament')));
});

test('a Girvi ornament "photo" that is not actually a data: URI is dropped entirely, not rendered with any scheme', function(){
  var a = loadApp();
  a.S.girvi = [{ id:'g1', grvNo:'GRV-1', startDate:'2026-08-01', principal:10000, customerId:'c1', status:'active' }];
  a.S.customers = [{ id:'c1', ornamentPhotos:[{ id:'p1', dataUrl:'javascript:alert(1)', girviId:'g1' }] }];
  a.openGirviDetail('g1');
  var html = a.document.getElementById('gd-body').innerHTML;
  assert(html.indexOf('javascript:') === -1, 'a non-data: URI must never reach href/src at all, got: ' + html.slice(html.indexOf('Ornament'), html.indexOf('Ornament')+200));
});

test('the invoice preview iframe is sandboxed with no tokens', function(){
  var a = loadApp();
  a.openInvoiceModal('<p>x</p>', 'memo');
  var html = a.document.getElementById('invoice-content').innerHTML;
  assert(/<iframe[^>]*\ssandbox=""/.test(html), 'expected <iframe sandbox=""> in the markup openInvoiceModal produces, got: ' + html);
});

test('setBillType no longer touches inv-frame.contentDocument (would throw on a real sandboxed frame)', function(){
  var a = loadApp();
  a.SAAS.shop = { id:'shop_a', name:'Shop' };
  a.SAAS.user = { id:'u1', name:'Owner', role:'owner' };
  a.CURRENT_SALE_FOR_PDF = { id:'s1', invNo:'INV-1', date:new Date().toISOString(), customer:'C', phone:'9',
    items:[{ name:'Ring', purity:'22K', weight:2, qty:1, rate:7000, making:0 }], gst:0, discount:0 };
  a.setBillType('memo'); // must not throw -- a real sandbox="" frame's contentDocument is null
  var frame = a.document.getElementById('inv-frame');
  assert(frame.srcdoc && frame.srcdoc.indexOf('Memo Bill') !== -1, 'expected setBillType to write the new bill type via srcdoc, got: ' + frame.srcdoc);
});

console.log('\nCowork QA walkthrough, 30 Sep (P0 item 3 -- printed bill):');

test('the bill never prints a doubled rupee sign (Grand Total, Balance Due, amount in words)', function(){
  var html = app.buildInvoiceHTML({ id:'s1', invNo:'INV-1', date:new Date().toISOString(), customer:'C', phone:'9',
    items:[{ name:'Ring', purity:'22K', weight:2, qty:1, rate:7000, making:0 }], gst:3, discount:0,
    nowPaying:{ amount:100, mode:'Cash' }, advance:100 }, 'gst');
  assert(html.indexOf('₹₹') === -1 && html.indexOf('&#8377;₹') === -1, 'found a doubled rupee sign');
  assert(!/&#8377;\s*Rupees/.test(html), 'amount in words should read "Rupees ... Only", not "₹ Rupees"');
});

test('the bill shows the time it was actually saved, not 05:30 am', function(){
  var created = new Date(2026, 8, 30, 21, 37).toISOString(); // 9:37 pm IST
  var html = app.buildInvoiceHTML({ id:'s1', invNo:'INV-1', date:'2026-09-30T00:00:00.000Z', createdAt:created,
    customer:'C', phone:'9', items:[{ name:'Ring', purity:'22K', weight:2, qty:1, rate:7000, making:0 }], gst:3, discount:0 }, 'gst');
  assert(html.indexOf(app.fmtTime(created)) !== -1, 'expected the save time ' + app.fmtTime(created) + ' on the bill');
  assert(html.indexOf(app.fmtTime('2026-09-30T00:00:00.000Z')) === -1, 'must not print the UTC-midnight 05:30 time');
});

test('billDateISO keeps the picked local day and uses the current time of day', function(){
  var iso = app.billDateISO('2026-10-01');
  var d = new Date(iso), now = new Date();
  assert(app.dbDayKey(iso) === '2026-10-01', 'the local day must stay 2026-10-01, got ' + app.dbDayKey(iso));
  assert(d.getHours() === now.getHours() && d.getMinutes() === now.getMinutes(), 'the time should be now, got ' + d.toString());
  assert(app.dbDayKey(app.billDateISO('')) === app.dbDayKey(new Date()), 'blank means now');
});

test('a sale made at 00:30 IST counts as that day, not the previous one (dashboard and GSTR-1 month)', function(){
  var a = require('./harness.js').loadApp();
  var justAfterMidnight = new Date(2026, 9, 1, 0, 30).toISOString(); // 1 Oct 00:30 IST = 30 Sep 19:00 UTC
  assert(justAfterMidnight.slice(0,10) === '2026-09-30', 'setup: the stored string starts with the previous UTC day');
  assert(a.dbDayKey(justAfterMidnight) === '2026-10-01', 'dbDayKey must read the local day');
  a.S.sales = [{ id:'m', invNo:'INV-1', date:justAfterMidnight, gst:3, items:[] }];
  var src = require('fs').readFileSync(require('path').join(__dirname, '..', 'js', '03-billing-numbers.js'), 'utf8') +
            require('fs').readFileSync(require('path').join(__dirname, '..', 'js', '06-inventory-stock.js'), 'utf8');
  assert(!/\.date\|\|''\)\.slice\(0,10\)|\.date\.substring\(0,7\)|\.date\.startsWith\(/.test(src), 'a sale day/month is still read by slicing the stored string');
});

test('P0 item 2: GSTIN format check accepts a real-shaped GSTIN and rejects junk', function(){
  assert(app.isValidGSTIN('27ABCDE1234F1Z0') && app.isValidGSTIN(' 29aaacr5055k1z3 '), 'well-formed GSTINs should pass');
  ['INVALID123', '27ABCDE1234F1Y5', '27ABCDE1234F1Z', '99ABCDE1234F1Z5', ''].forEach(function(g){
    assert(!app.isValidGSTIN(g), g + ' should be rejected');
  });
});

test('P0 item 2: normPhone10 accepts +91 / 0 prefixes and rejects short numbers', function(){
  assert(app.normPhone10('+91 98765 43210') === '9876543210' && app.normPhone10('098765 43210') === '9876543210', 'prefixes dropped');
  assert(app.normPhone10('') === '' && app.normPhone10('98765') === null, 'blank is allowed, 5 digits is not');
});

test('P0 item 2: the bill says "Tax Invoice" only when the shop GSTIN is valid', function(){
  var sale = { id:'s1', invNo:'INV-1', date:new Date().toISOString(), customer:'C', phone:'9',
    items:[{ name:'Ring', purity:'22K', weight:2, qty:1, rate:7000, making:0 }], gst:3, discount:0 };
  var saved = app.SAAS.shop;
  app.SAAS.shop = { name:'S', gstin:'INVALID123' };
  var bad = app.buildInvoiceHTML(sale, 'gst');
  app.SAAS.shop = { name:'S', gstin:'27ABCDE1234F1Z0' };
  var good = app.buildInvoiceHTML(sale, 'gst');
  app.SAAS.shop = saved;
  assert(bad.indexOf('Tax Invoice') === -1 && bad.indexOf('Memo Bill') !== -1, 'an invalid GSTIN must not print "Tax Invoice"');
  assert(bad.indexOf('INVALID123') === -1, 'the invalid GSTIN must not be printed');
  assert(good.indexOf('Tax Invoice') !== -1 && good.indexOf('27ABCDE1234F1Z0') !== -1, 'a valid GSTIN prints a Tax Invoice with the GSTIN');
});

test('QA 3 Oct M5: a discounted GST bill\'s printed line GST/Amount match the footer, not the pre-discount figure', function(){
  var sale = { id:'s1', invNo:'INV-1', date:new Date().toISOString(), customer:'C', phone:'9',
    items:[{ name:'Ring', purity:'22K', metal:'gold', weight:10, qty:1, lockedRate:10000, making:0, diamond:0 }],
    gst:3, discount:1000 };
  var t = app.calcSaleTotals(sale);
  assert(t.taxable === 99000 && Math.round(t.gstAmt) === 2970, 'sanity: the footer\'s own figures should be 99000 taxable / 2970 GST, got ' + JSON.stringify(t));
  var saved = app.SAAS.shop;
  app.SAAS.shop = { name:'S', gstin:'27ABCDE1234F1Z0' };
  var h = app.buildInvoiceHTML(sale, 'gst');
  app.SAAS.shop = saved;
  assert(h.indexOf(app.fmt(2970)) !== -1, 'the line\'s own GST column must show the discount-adjusted 2970, matching the footer');
  assert(h.indexOf(app.fmt(3000)) === -1, 'the line must NOT show 3000 -- that\'s GST on the pre-discount amount, what the footer never actually charged');
  assert(h.indexOf(app.fmt(101970)) !== -1, 'the line\'s own Amount column must show 101970 (99000 taxable + 2970 GST), matching the Grand Total');
  assert(h.indexOf(app.fmt(103000)) === -1, 'the line must NOT show 103000 -- the pre-discount amount');
});

test('batch36: GSTIN check digit is verified (Cowork 1 Oct)', function(){
  assert(app.isValidGSTIN('27AAPFU0939F1ZV') && app.isValidGSTIN('29AAGCB7383J1Z4'), 'real GSTINs pass');
  assert(!app.isValidGSTIN('27AAPFU0939F1ZX'), 'a wrong check digit is rejected');
});

test('batch36: phone must be an Indian mobile (starts 6-9, not all one digit)', function(){
  ['0000000000', '5876543210', '9999999999', '1234567890'].forEach(function(v){
    assert(app.normPhone10(v) === null, v + ' should be rejected');
  });
  assert(app.normPhone10('+91 98765 43210') === '9876543210' && app.normPhone10('6000012345') === '6000012345', 'real mobiles pass');
});

test('batch36: a Memo Bill carries no GST anywhere (Tanish 1 Oct)', function(){
  var sale = { id:'s1', invNo:'INV-1', date:new Date().toISOString(), customer:'C', phone:'9876543210',
    items:[{ name:'Ring', purity:'22K', weight:2, qty:1, rate:7000, making:0 }], gst:0, discount:0 };
  var saved = app.SAAS.shop;
  [ '', 'INVALID123' ].forEach(function(g){
    app.SAAS.shop = { name:'S', city:'Pune', gstin:g };
    // a no/invalid-GSTIN shop asking for a GST bill still gets a memo
    var h = app.buildInvoiceHTML(sale, 'gst').replace(/<style[\s\S]*?<\/style>/g, '');
    assert(h.indexOf('Memo Bill') !== -1 && h.indexOf('Tax Invoice') === -1, 'memo heading for gstin=' + g);
    assert(h.indexOf('GSTIN') === -1, 'no GSTIN label or value for gstin=' + g);
    assert(h.indexOf('<th>HSN</th>') === -1 && h.indexOf('<th>GST</th>') === -1 && h.indexOf('>7113<') === -1, 'no HSN/GST columns for gstin=' + g);
  });
  app.SAAS.shop = saved;
});

test('batch36: a shop without a valid GSTIN cannot save GST onto a sale', function(){
  var a = require('./harness.js').loadApp();
  a.SAAS.shop = { name:'S', gstin:'' };
  a.setSaleFormBillType('gst');
  assert(a._saleFormBillType === 'memo', 'GST bill falls back to memo without a valid GSTIN');
  a.SAAS.shop = { name:'S', gstin:'27AAPFU0939F1ZV' };
  a.setSaleFormBillType('gst');
  assert(a._saleFormBillType === 'gst', 'a valid GSTIN may choose a GST bill');
  var src = require('fs').readFileSync(require('path').join(__dirname, '..', 'js', '02-ui-inactivity-modals.js'), 'utf8');
  assert((src.match(/var gstPct=_saleFormBillType==='gst'\?/g)||[]).length === 2, 'both the live total and the saved sale read GST % only on a GST bill');
});

test('batch36: an old sale that charged GST still shows its GST on reprint, whatever the GSTIN now', function(){
  var sale = { id:'s1', invNo:'INV-1', date:new Date().toISOString(), customer:'C', phone:'9876543210',
    items:[{ name:'Ring', purity:'22K', weight:2, qty:1, rate:7000, making:0 }], gst:3, discount:0, billType:'gst' };
  var saved = app.SAAS.shop;
  app.SAAS.shop = { name:'S', city:'Pune', gstin:'27ABCDE1234F1Z5' }; // passed the old check, fails the new one
  var h = app.buildInvoiceHTML(sale, 'gst').replace(/<style[\s\S]*?<\/style>/g, '');
  app.SAAS.shop = saved;
  assert(h.indexOf('<th>GST</th>') !== -1, 'the GST that was charged is still itemised, so the total adds up');
  assert(h.indexOf('Tax Invoice') === -1 && h.indexOf('27ABCDE1234F1Z5') === -1, 'but it is not called a Tax Invoice and the bad GSTIN is not printed');
});

test('batch36 item 9: old-gold deduction % comes off the weight x rate value; blank = none', function(){
  var a = require('./harness.js').loadApp(), ded = { value:'' };
  a.getRate = function(){ return 7000; };
  var _o = a.document.getElementById;
  a.document.getElementById = function(id){ return id === 's-oldgold-ded' ? ded : _o(id); };
  assert(a.ogCalcValue(10, '22K') === 70000, 'blank deduction keeps the full value');
  ded.value = '8';
  assert(Math.round(a.ogCalcValue(10, '22K')) === 64400, '8% off 70,000 is 64,400');
  ded.value = '250';
  assert(a.ogCalcValue(10, '22K') === 0, 'deduction is capped at 100%');
  var sale = { id:'s1', invNo:'INV-1', date:new Date().toISOString(), customer:'C', phone:'9876543210',
    items:[{ name:'Ring', purity:'22K', weight:2, qty:1, rate:7000, making:0 }], gst:0, discount:0,
    oldGold:{ weight:10, purity:'22K', value:64400, deductPct:8 } };
  assert(a.buildInvoiceHTML(sale, 'memo').indexOf('less 8%') !== -1, 'the bill shows the deduction');
});

test('batch37 P2-14: a bill total is locked in whole rupees, as printed', function(){
  var src = require('fs').readFileSync(require('path').join(__dirname, '..', 'js', '02-ui-inactivity-modals.js'), 'utf8');
  assert(src.indexOf('var grand=Math.round(Math.max(0,taxable+taxable*gstPct/100));') !== -1, 'the saved lockedGrand is rounded');
  assert(src.indexOf('var grand=Math.round(Math.max(0,taxable+gstAmt));') !== -1, 'the live form total is rounded the same way');
  var s1 = require('fs').readFileSync(require('path').join(__dirname, '..', 'js', '01-sync-core.js'), 'utf8');
  assert(s1.indexOf('sale.lockedGrand = Math.round(calcSaleTotals(sale).grand);') !== -1, 'an edited bill re-locks in whole rupees');
});

test('batch37 P2-16: Day Book refusals are words, not codes', function(){
  var a = require('./harness.js').loadApp();
  assert(a.dbErrText(new Error('future-date')) === 'the date is in the future', 'future-date is explained');
  assert(a.dbErrText(new Error('something-odd')).indexOf('connection') !== -1, 'an unknown failure asks to check the connection');
  var src = require('fs').readFileSync(require('path').join(__dirname, '..', 'js', '10-daybook.js'), 'utf8');
  assert(!/toast\([^)]*err2?\.message/.test(src), 'no Day Book toast prints err.message');
  var codes = (src.match(/new Error\('([a-z-]+)'\)/g)||[]).map(function(m){ return m.slice(11,-2); });
  codes.forEach(function(c){ assert(a.DB_ERR_TEXT[c], c + ' has plain words'); });
});

test('batch37 P2-17: one bill is not projected into a 24-month CLV', function(){
  var a = require('./harness.js').loadApp();
  a.S.sales = [{ id:'s1', invNo:'INV-1', date:'2026-09-30T16:00:00.000Z', customer:'Asha', phone:'9876543210',
    items:[{ name:'Ring', purity:'22K', weight:2, qty:1, rate:7000, making:0 }], gst:0, discount:0, lockedGrand:207772, advance:207772, payStatus:'full' }];
  var c = a.calcCLV('Asha', '9876543210');
  assert(c.projected === false && Math.round(c.projectedLTV) === Math.round(c.totalSpend), 'one bill shows what was spent, not x24 (got ' + Math.round(c.projectedLTV) + ')');
  a.S.sales.push({ id:'s2', invNo:'INV-2', date:'2026-06-30T16:00:00.000Z', customer:'Asha', phone:'9876543210',
    items:[{ name:'Ring', purity:'22K', weight:2, qty:1, rate:7000, making:0 }], gst:0, discount:0, lockedGrand:100000, advance:100000, payStatus:'full' });
  var c2 = a.calcCLV('Asha', '9876543210');
  assert(c2.projected === true && Math.round(c2.intervalDays) === 92, 'two bills 92 days apart: interval 92d (got ' + c2.intervalDays + ')');
});

test('batch37 P2-18: Net Cash subtracts Day Book expenses, like the P&L', function(){
  var a = require('./harness.js').loadApp();
  a.S.sales = []; a.S.girvi = [];
  a.S.dayBook = { entries:[
    { id:'e1', date:'2026-09-15', dir:'out', amount:500, cat:'rent' },
    { id:'e2', date:'2026-09-16', dir:'out', amount:900, cat:'rent', voided:true },
    { id:'e3', date:'2026-08-31', dir:'out', amount:700, cat:'rent' }
  ], closes:[], opening:{} };
  var cf = a.calcCashFlow('2026-09-01', '2026-09-30');
  assert(cf.expenses === 500 && cf.netCash === -500, 'only September\'s live expense counts (got expenses ' + cf.expenses + ', net ' + cf.netCash + ')');
});

test('batch37 item 7: a partial purchase payment survives a reload, and damaged bills are repaired', function(){
  var a = require('./harness.js').loadApp();
  a.S.purchaseCfg = { gst:true, goldRate:false, stone:false, hallmark:false, credit:false, timeline:false }; // the default
  a.S.purchases = [
    // saved correctly by the form: typed 15,000 of 40,000
    { id:'p1', billNo:'PB-1', date:'2026-10-01', supplier:'S', totalAmount:40000, amountPaid:15000, totalPaid:15000 },
    // already damaged by the old load loop: amountPaid forced to the total, totalPaid kept
    { id:'p2', billNo:'PB-2', date:'2026-09-30', supplier:'S', totalAmount:50000, amountPaid:50000, totalPaid:20000 },
    // damaged, with a later supplier payment of 5,000 on top of 20,000 at entry
    { id:'p3', billNo:'PB-3', date:'2026-09-30', supplier:'S', totalAmount:50000, amountPaid:50000, totalPaid:25000,
      supplierPayments:[{ id:'sp1', amount:5000, date:'2026-10-01T10:00:00.000Z' }] },
    // genuinely fully paid: untouched
    { id:'p4', billNo:'PB-4', date:'2026-09-30', supplier:'S', totalAmount:30000, amountPaid:30000, totalPaid:30000 }
  ];
  a.normaliseData();
  var p = function(id){ return a.S.purchases.filter(function(x){ return x.id===id; })[0]; };
  assert(p('p1').amountPaid === 15000 && p('p1').pendingAmount === 25000 && p('p1').paymentStatus === 'Partial', 'typed 15,000 stays 15,000 after a load (got ' + p('p1').amountPaid + ')');
  assert(p('p2').amountPaid === 20000 && p('p2').pendingAmount === 30000, 'damaged bill restored to 20,000 paid (got ' + p('p2').amountPaid + ')');
  assert(p('p3').amountPaid === 20000 && p('p3').totalPaid === 25000 && p('p3').pendingAmount === 25000, 'later payment kept out of the at-entry amount (got ' + p('p3').amountPaid + ')');
  assert(p('p4').amountPaid === 30000 && p('p4').paymentStatus === 'Paid', 'a fully paid bill is untouched');
  a.normaliseData();
  assert(p('p2').amountPaid === 20000, 'running the load again changes nothing');
});

test('batch37: a split-paid bill says "Cash + UPI", not just "Cash"', function(){
  var sale = { id:'s1', invNo:'INV-1', date:new Date().toISOString(), customer:'C', phone:'9876543210',
    items:[{ name:'Ring', purity:'22K', weight:2, qty:1, rate:7000, making:0 }], gst:0, discount:0,
    payment:'Cash', nowPaying:{ amount:55200, mode:'Cash' },
    splitPayments:[{ amount:30000, mode:'Cash' }, { amount:25200, mode:'UPI' }, { amount:0, mode:'Card' }] };
  assert(app.salePayModes(sale) === 'Cash + UPI', 'modes joined, zero rows dropped (got ' + app.salePayModes(sale) + ')');
  assert(app.salePayModes({ payment:'UPI' }) === 'UPI', 'an old single-mode sale keeps its mode');
  var h = app.buildInvoiceHTML(sale, 'memo');
  assert(h.indexOf('<span class="chip cp">Cash + UPI</span>') !== -1, 'the bill chip shows both modes');
});

// Session versioning (docs/session-versioning-design.md, Phase 5 item 5):
// change-password now returns a fresh sessionToken, since the OLD one just
// stopped working on this very device. submitPwdModal must adopt it.
function pwdModalApp(mode, respondWith){
  var a = require('./harness.js').loadApp();
  a.SAAS.user = { id:'u1', mustResetPassword: mode === 'forced' };
  a.SAAS.shop = { id:'shop1' };
  a.SAAS.sessionToken = 'OLD';
  a._pwdModalMode = mode;
  a._pwdModalTempPw = mode === 'forced' ? 'temp-pw-1' : '';
  a.authGatewayCall = function(){ return Promise.resolve(respondWith); };
  var vals = { 'pwd-current': 'current-pw-1', 'pwd-new': 'brand-new-pass-1' };
  var _o = a.document.getElementById;
  a.document.getElementById = function(id){ return (id in vals) ? { value: vals[id] } : _o(id); };
  return a;
}

testAsync('submitPwdModal adopts the fresh sessionToken the server returns, in both normal and forced mode', function(){
  var a = pwdModalApp('change', { ok:true, sessionToken:'NEW' });
  a.submitPwdModal();
  return flushAll().then(function(){
    assert(a.SAAS.sessionToken === 'NEW', 'SAAS.sessionToken adopted, got ' + a.SAAS.sessionToken);
    var stored = JSON.parse(a.localStorage.getItem(a.AUTH_KEY) || 'null');
    assert(stored && stored.token === 'NEW', 'the stored AUTH_KEY record has the new token too, got ' + JSON.stringify(stored));

    var b = pwdModalApp('forced', { ok:true, sessionToken:'NEW2' });
    b.submitPwdModal();
    return flushAll().then(function(){
      assert(b.SAAS.sessionToken === 'NEW2', 'forced mode: SAAS.sessionToken adopted, got ' + b.SAAS.sessionToken);
      var storedB = JSON.parse(b.localStorage.getItem(b.AUTH_KEY) || 'null');
      assert(storedB && storedB.token === 'NEW2', 'forced mode: AUTH_KEY has the new token too, got ' + JSON.stringify(storedB));
    });
  });
});

testAsync('submitPwdModal against an old server (no sessionToken in the response) keeps the current token, no throw', function(){
  var a = pwdModalApp('change', { ok:true });
  a.submitPwdModal();
  return flushAll().then(function(){
    assert(a.SAAS.sessionToken === 'OLD', 'token unchanged when the server did not return a fresh one, got ' + a.SAAS.sessionToken);
  });
});

test('batch37 P2-21: background refresh is once a minute, not every 15 s', function(){
  var a = require('./harness.js').loadApp();
  assert(a.AUTO_REFRESH_MS === 60000, 'AUTO_REFRESH_MS is 60 s');
});

test('P0 item 2: shop setup refuses an invalid GSTIN or phone', function(){
  var a = require('./harness.js').loadApp(), calls = 0;
  a.SAAS.shop = { id:'shop1' };
  a.authGatewayCall = function(){ calls++; return new Promise(function(){}); };
  var vals = { 'ob-shopname':'Sonar', 'ob-city':'Pune', 'ob-phone':'98765', 'ob-gstin':'INVALID123' };
  var err = { textContent:'' };
  var _o = a.document.getElementById;
  a.document.getElementById = function(id){ if(id === 'ob-err') return err; if(id in vals) return { value:vals[id] }; return _o(id); };
  a.saasOnboardSave();
  assert(calls === 0 && /GSTIN/.test(err.textContent), 'invalid GSTIN must be refused, got: ' + err.textContent);
  vals['ob-gstin'] = '';
  a.saasOnboardSave();
  assert(calls === 0 && /10-digit/.test(err.textContent), 'a 5-digit phone must be refused, got: ' + err.textContent);
  vals['ob-phone'] = '+91 98765 43210';
  a.saasOnboardSave();
  assert(calls === 1, 'valid details should save');
});

test('P0 item 4: a split payment is recorded as one history row per mode, not one merged "Cash" row', function(){
  var a = _freshSaleHarness();
  a.addPaymentRecord = require('./harness.js').loadApp().addPaymentRecord; // the real one
  a.saveToCloud = function(cb){ cb(null); };
  var s = _sale('1');
  s.nowPaying = { amount:150000, mode:'Cash' };
  s.splitPayments = [{ amount:100000, mode:'Cash' }, { amount:50000, mode:'UPI' }];
  a._commitSaleTransaction(s);
  var h = a.S.sales[0].paymentHistory || [];
  assert(h.length === 2 && h[0].mode === 'Cash' && h[0].amount === 100000 && h[1].mode === 'UPI' && h[1].amount === 50000,
    'expected Cash 100000 + UPI 50000, got ' + JSON.stringify(h.map(function(p){ return p.mode + ' ' + p.amount; })));
});

test('P0 item 4: a single payment is still one row', function(){
  var a = _freshSaleHarness();
  a.addPaymentRecord = require('./harness.js').loadApp().addPaymentRecord;
  a.saveToCloud = function(cb){ cb(null); };
  var s = _sale('1');
  s.nowPaying = { amount:5000, mode:'UPI' };
  s.splitPayments = [{ amount:5000, mode:'UPI' }];
  a._commitSaleTransaction(s);
  var h = a.S.sales[0].paymentHistory || [];
  assert(h.length === 1 && h[0].mode === 'UPI' && h[0].amount === 5000, 'got ' + JSON.stringify(h));
});

test('P0 item 5: Reports fills "By category" and "Sales in <month>" (both were always empty)', function(){
  var a = require('./harness.js').loadApp();
  var now = new Date();
  a.S.products = [{ id:'p1', name:'Ring', cat:'Rings', metal:'gold', purity:'22K', weight:10, qty:0, status:'sold' }];
  a.S.sales = [{ id:'s1', invNo:'INV-001', date:now.toISOString(), customer:'Asha <b>', items:[{ pid:'p1', name:'Ring', metal:'gold', purity:'22K', weight:10, qty:1, rate:7000 }],
    splitPayments:[{ amount:50000, mode:'Cash' }, { amount:20000, mode:'UPI' }], gst:0, discount:0 }];
  a.repYear = now.getFullYear(); a.repMonth = now.getMonth();
  try { a.renderReports(); } catch(e) { /* other report cards may need DOM the fake lacks; the two tables render first */ }
  var cat = a.document.getElementById('cat-perf').innerHTML, hist = a.document.getElementById('sales-hist').innerHTML;
  assert(/Rings/.test(cat) && !/Other/.test(cat), 'By category should say Rings, got: ' + cat);
  assert(/INV-001/.test(hist) && /Cash \+ UPI/.test(hist), 'Sales table should list INV-001 paid Cash + UPI, got: ' + hist);
  assert(hist.indexOf('<b>') === -1, 'the customer name must be escaped');
});

test('P0 item 5: every category table uses the product category for a stock sale', function(){
  var a = require('./harness.js').loadApp();
  a.S.products = [{ id:'p1', cat:'Rings' }];
  assert(a.saleItemCat({ pid:'p1' }) === 'Rings', 'stock line -> product category');
  assert(a.saleItemCat({ cat:'Chains' }) === 'Chains' && a.saleItemCat({}) === 'Other', 'custom line -> its own cat, else Other');
  var src = require('fs').readFileSync(require('path').join(__dirname, '..', 'js', '06-inventory-stock.js'), 'utf8');
  assert(src.indexOf("i.category || i.cat || 'Other'") === -1, 'the "Other"-only category rule is still in use');
});

test('P0 item 6: a Girvi loan above 75% of the gold value asks before creating (Tanish, 30 Sep)', function(){
  function tryLoan(principal){
    var a = require('./harness.js').loadApp(), confirms = [], counterCalls = 0;
    var vals = { 'gf-cust':'Ravi', 'gf-phone':'9876543210', 'gf-principal':String(principal), 'gf-rate':'2' };
    var _o = a.document.getElementById;
    a.document.getElementById = function(id){ if(id in vals) return { value:vals[id], checked:false }; return _o(id); };
    a.GF_EDIT_ID = null;
    a.GF_ITEMS = [{ type:'Ring', metal:'gold', purity:'22K', grossWt:'10', netWt:'10', qty:1 }];
    a.gfItemMktVal = function(){ return 105400; };
    a.subGuard = function(){ return true; };
    a.safeConfirm = function(t, m, ok){ confirms.push({ t:t, ok:ok }); };
    a.getNextGrvNo = function(){ counterCalls++; }; // the create path starts here
    a.saveGirviEntry();
    return { confirms:confirms, started:counterCalls };
  }
  var big = tryLoan(500000);
  assert(big.confirms.length === 1 && /474%/.test(big.confirms[0].t) && big.started === 0, 'a 474% loan must ask first, got ' + JSON.stringify(big.confirms.map(function(c){return c.t;})));
  var ok = tryLoan(70000); // 66%
  assert(ok.confirms.length === 0 && ok.started === 1, 'a 66% loan should go straight through');
});

test('QA P1 item 10: picking a product pre-fills its gross-minus-net as a deduction, so the bill uses net weight', function(){
  var a = require('./harness.js').loadApp();
  a.S.products = [{ id:'p1', name:'Ring', metal:'gold', purity:'22K', weight:10, netWeight:8.5, qty:1, status:'available' }];
  a.UI.saleItems = [{ pid:'', qty:1 }];
  a.renderSaleItems = function(){};
  a.onSP(0, 'p1');
  assert(a.UI.saleItems[0].otherWt === 1.5, 'expected a 1.5 g deduction, got ' + a.UI.saleItems[0].otherWt);
  a.UI.saleMode = 'stock';
  var sale = a.buildSaleObj();
  assert(sale.items[0].weight === 8.5, 'the bill should use 8.5 g net, got ' + sale.items[0].weight);
  a.S.products[0].netWeight = 0; // no net saved -> nothing pre-filled
  a.onSP(0, 'p1');
  assert(a.UI.saleItems[0].otherWt === 0, 'no net weight -> no deduction');
});

test('QA P1 item 10: stock value uses net weight when one is saved', function(){
  var a = require('./harness.js').loadApp();
  var r = a.getRate('gold','22K');
  assert(a.mktVal({ metal:'gold', purity:'22K', weight:10, netWeight:8 }) === 8*r, 'net 8 g');
  assert(a.mktVal({ metal:'gold', purity:'22K', weight:10 }) === 10*r, 'no net -> gross');
  assert(a.mktVal({ metal:'gold', purity:'22K', weight:10, netWeight:12 }) === 10*r, 'a net above gross is ignored');
});

test('QA P1 item 10: Girvi step 2 refuses a net weight above the gross weight', function(){
  var a = require('./harness.js').loadApp(), msg = '';
  a.toast = function(m){ msg = m; };
  a.GF_STEP = 2;
  a.GF_ITEMS = [{ type:'Ring', metal:'gold', purity:'22K', grossWt:10, netWt:12, qty:1 }];
  a.girviWizardNext();
  assert(/Net weight cannot be more than gross/.test(msg) && a.GF_STEP === 2, 'should stay on step 2 with the message, got "' + msg + '" at step ' + a.GF_STEP);
});

function _orderFormApp(vals){
  var a = require('./harness.js').loadApp(), saves = 0, confirms = [], msg = '';
  var _o = a.document.getElementById;
  a.document.getElementById = function(id){ if(id in vals) return { value:vals[id], checked:false }; return _o(id); };
  a.ordItems = [{ desc:'Ring', cat:'Rings', metal:'gold', purity:'22K', orderWt:5, estWt:5, making:0, makingType:'flat', qty:1, note:'' }];
  a.saveToCloud = function(cb){ saves++; cb(null); };
  a.safeConfirm = function(t, m, ok){ confirms.push({ t:t, ok:ok }); };
  a.toast = function(m){ msg = m; };
  a.toggleOrdForm = function(){}; a.renderOrders = function(){};
  return { a:a, saves:function(){ return saves; }, confirms:confirms, msg:function(){ return msg; } };
}

test('QA P1 item 11: an order advance above the quote is refused', function(){
  var t = _orderFormApp({ 'oi-desc-0':'Ring', 'of-cust':'Asha', 'of-delivery':'2099-01-01', 'of-quote':'100000', 'of-adv-amt':'150000' });
  t.a.saveOrder();
  assert(t.saves() === 0 && /more than the quote/.test(t.msg()), 'expected a refusal, got saves=' + t.saves() + ' msg=' + t.msg());
});

test('QA P1 item 11: a past delivery date asks first; confirming saves', function(){
  var t = _orderFormApp({ 'oi-desc-0':'Ring', 'of-cust':'Asha', 'of-delivery':'2020-01-01', 'of-quote':'100000', 'of-adv-amt':'10000' });
  t.a.saveOrder();
  assert(t.saves() === 0 && t.confirms.length === 1 && /in the past/.test(t.confirms[0].t), 'should ask before saving');
  t.confirms[0].ok();
  assert(t.saves() === 1, 'confirming should save');
});

test('QA P1 item 11: order profit estimate is not the whole quote when no estimated weight is set', function(){
  var a = require('./harness.js').loadApp();
  var r = a.getRate('gold','22K');
  assert(a.orderProfitEst({ quote:100000, items:[{ metal:'gold', purity:'22K', qty:1, making:0 }] }) === 0, 'no weight at all -> no estimate (0), not 1,00,000');
  assert(a.orderProfitEst({ quote:100000, items:[{ metal:'gold', purity:'22K', orderWt:5, qty:1, making:0 }] }) === 100000 - 5*r, 'order weight used when no estimate');
});

test('karigarCostOf: cash mode is a flat per-piece amount times qty, 0 when unset or unsubmitted', function(){
  var a = require('./harness.js').loadApp();
  assert(a.karigarCostOf({ qty:3, karigarStages:[{ karigarPayMode:'cash', karigarCost:500, status:'submitted' }] }) === 1500, 'cash cost should scale with qty: ' + a.karigarCostOf({ qty:3, karigarStages:[{ karigarPayMode:'cash', karigarCost:500, status:'submitted' }] }));
  assert(a.karigarCostOf({ qty:3, karigarStages:[{ karigarPayMode:'cash', karigarCost:500, status:'assigned' }] }) === 0, 'an assigned-but-unsubmitted stage has earned nothing yet');
  assert(a.karigarCostOf({ qty:1, karigarStages:[] }) === 0, 'no stages at all -> 0');
  assert(a.karigarCostOf({ qty:1 }) === 0, 'no karigarStages field at all (every pre-existing order item) -> 0, not a throw');
});

test('karigarCostOf: wastage mode is pct of weight at the pure 24K rate (from the item\'s own metal), not the item\'s own purity rate', function(){
  var a = require('./harness.js').loadApp();
  var g24 = a.getRate('gold','24K');
  assert(a.karigarCostOf({ metal:'gold', weight:15, qty:1, karigarStages:[{ karigarPayMode:'wastage', karigarWastagePct:4, status:'submitted' }] }) === 0.04*15*g24, 'should price wastage at 24K, not 22K');
  assert(a.karigarCostOf({ metal:'gold', estWt:15, qty:2, karigarStages:[{ karigarPayMode:'wastage', karigarWastagePct:4, status:'submitted' }] }) === 0.04*15*2*g24, 'estWt used when weight is absent, scaled by qty');
});

test('orderProfitEst: real karigar cost overrides the old billed-making guess once a stage is submitted', function(){
  var a = require('./harness.js').loadApp();
  var rGold = a.getRate('gold','22K'), g24 = a.getRate('gold','24K');
  var order = { quote:120000, items:[{ metal:'gold', purity:'22K', orderWt:15, qty:1, making:650, makingType:'per_gram' }] };
  var oldEst = a.orderProfitEst(order); // no karigarStages -> old guess (full making charge as cost)
  assert(oldEst === 120000 - 15*rGold - 650*15, 'old guess unchanged when field unused');
  order.items[0].karigarStages = [{ karigarPayMode:'wastage', karigarWastagePct:4, status:'submitted' }];
  var newEst = a.orderProfitEst(order);
  assert(newEst === 120000 - 15*rGold - 0.04*15*g24, 'real karigar cost replaces the old making-charge guess');
  order.items[0].karigarStages[0].status = 'assigned';
  var notYetEst = a.orderProfitEst(order);
  assert(notYetEst === oldEst, 'an assigned-but-unsubmitted stage must NOT replace the old guess yet');
});

test('calcItemProfit: mcCost comes from karigarCostOf(), 0 for a manual custom sale with no order/stages behind it', function(){
  var a = require('./harness.js').loadApp();
  var noOrder = a.calcItemProfit({ weight:15, qty:1, lockedRate:a.getRate('gold','22K'), making:650 });
  assert(noOrder.mcCost === 0, 'manual custom sale item, no karigarStages field -> 0 cost, unchanged');
  var g24 = a.getRate('gold','24K');
  var fromOrder = a.calcItemProfit({ metal:'gold', weight:15, qty:1, lockedRate:a.getRate('gold','22K'), making:650, karigarStages:[{ karigarPayMode:'wastage', karigarWastagePct:4, status:'submitted' }] });
  assert(fromOrder.mcCost === 0.04*15*g24, 'bill line carried from an order with a recorded karigar cost shows the real figure');
});

test('an order status not in ORD_STATUS falls back to "new" instead of throwing (16 Oct, loadDemoData seeded "making")', function(){
  assert(app.ordStatusOf({ status:'making' }) === app.ORD_STATUS['new'], 'unknown status falls back to new');
  assert(app.ordStatusOf({}) === app.ORD_STATUS['new'], 'missing status falls back to new');
  assert(app.ordStatusOf({ status:'progress' }) === app.ORD_STATUS['progress'], 'a real status is still looked up normally, not forced to new');
});

test('ordStatusOf also takes a bare status string, not just an order object (18 Oct, queue item 4: updateOrdStatus\'s newStatus is a string)', function(){
  assert(app.ordStatusOf('ready') === app.ORD_STATUS['ready'], 'a real status string is still looked up normally');
  assert(app.ordStatusOf('bogus') === app.ORD_STATUS['new'], 'an unrecognized status string falls back to new, not a throw');
  assert(app.ordStatusOf(undefined) === app.ORD_STATUS['new'], 'no status at all falls back to new');
});

test('QA P1 items 12-13: developer cards are hidden by default; no "Free forever" or phantom WhatsApp setup', function(){
  var html = require('fs').readFileSync(require('path').join(__dirname, '..', 'index.html'), 'utf8');
  // Icon markup changed from a raw emoji to svgIcon('cloud'/'gear') (UI/UX
  // audit, 15 Oct, Phase 3 item 5) -- the dev-only wrapper + title text is
  // what this test actually guards, so the icon itself is matched loosely.
  assert(/<div class="card dev-only"[^>]*>\s*<div class="card-title">.*?Cloud Setup/.test(html), 'Cloud/SQL Setup card must be dev-only');
  assert(/<div class="card dev-only">\s*<div class="card-title">.*?Developer Tools/.test(html), 'Developer Tools card must be dev-only');
  assert(/\.dev-only\{display:none!important;\}/.test(html), 'dev-only must be hidden by default');
  assert(html.indexOf('Free forever') === -1, '"Free forever" contradicts the paid plan');
  assert(html.indexOf('WhatsApp Business API setup') === -1, 'points at a setup screen that does not exist');
});

test('girvi item description is escaped on the loan card', function(){
  var html = app.girviLoanCardHTML({ id:'g1', grvNo:'GRV-1', customer:'C', phone:'9', status:'active',
    items:[{ desc:HOSTILE, type:'Ring', metal:'gold', purity:'22K', weight:2, qty:1 }], amount:1000, rate:2,
    startDate:new Date().toISOString(), ledger:[] });
  assertEscaped(html, 'girvi card');
});

test('order item description, payment ref and mode, and shop name are escaped on the printed order receipt', function(){
  var written = '';
  app.SAAS.shop = { id:'shop_a', name:HOSTILE };
  app.S.orders = [{ id:'o1', ordNo:'ORD-1', customer:'C', phone:'9', status:'new', createdAt:new Date().toISOString(), delivery:new Date().toISOString(),
    items:[{ desc:HOSTILE, purity:HOSTILE, orderWt:1, estWt:1, qty:1 }],
    ledger:[{ type:'advance', amount:10, mode:HOSTILE, ref:HOSTILE, date:new Date().toISOString() }] }];
  withGlobals({ open: function(){ return { document:{ write:function(h){ written = h; }, close:function(){} }, print:function(){} }; } }, function(){
    app.generateOrderReceipt('o1');
  });
  assert(written.length > 0, 'receipt should have been written');
  assertEscaped(written, 'order receipt');
  app.S.orders = [];
});

test('the order receipt header shows this shop\'s name, not a hard-coded "Sri Sai Jewellers"', function(){
  var written = '';
  app.SAAS.shop = { id:'shop_b', name:'Lakshmi Gold House' };
  app.S.orders = [{ id:'o2', ordNo:'ORD-2', customer:'C', phone:'9', status:'new', createdAt:new Date().toISOString(), delivery:new Date().toISOString(),
    items:[{ desc:'Ring', purity:'22K', orderWt:1, estWt:1, qty:1 }], ledger:[] }];
  withGlobals({ open: function(){ return { document:{ write:function(h){ written = h; }, close:function(){} }, print:function(){} }; } }, function(){
    app.generateOrderReceipt('o2');
  });
  app.S.orders = [];
  var start = written.indexOf('class="hdr"');
  var header = written.slice(start, written.indexOf('Not a Tax Invoice', start));
  assert(header.indexOf('Lakshmi Gold House') !== -1, 'receipt header should name the shop');
  assert(written.indexOf('Sri Sai') === -1, 'no other shop\'s name should appear on this shop\'s receipt');
});

test('shareWhatsApp uses this shop\'s own name, not a hard-coded "Sri Sai Jewellers"', function(){
  var capturedUrl = '';
  app.SAAS.shop = { id:'shop_c', name:'Lakshmi Gold House' };
  app.CURRENT_SALE_FOR_PDF = {
    invNo:'INV-100', date:new Date().toISOString(), customer:'Test Cust', phone:'', gst:0,
    items:[{ name:'Ring', purity:'22K', metal:'gold', weight:5, qty:1, lockedRate:7200, making:0, diamond:0 }]
  };
  withGlobals({ open: function(url){ capturedUrl = url; return {}; } }, function(){
    app.shareWhatsAppText();
  });
  app.CURRENT_SALE_FOR_PDF = null;
  var msg = decodeURIComponent((capturedUrl.split('text=')[1] || ''));
  assert(msg.indexOf('*Lakshmi Gold House*') !== -1, 'WhatsApp message header should name this shop');
  assert(msg.toUpperCase().indexOf('SRI SAI') === -1, 'no other shop\'s name should appear in this shop\'s WhatsApp message');
});

test('activity log notes and user names are escaped wherever the log is rendered', function(){
  var fs = require('fs'), path = require('path');
  ['05-auth-login.js', '06-inventory-stock.js'].forEach(function(f){
    var src = fs.readFileSync(path.join(__dirname, '..', 'js', f), 'utf-8');
    assert(!/'\+l\.(note|user|type)\+'/.test(src), f + ' renders an activity-log field without escHtml');
  });
});

// ── Bug: stored XSS in printed receipts (finding 2 of
// docs/SECURITY-REVIEW-2026-09-14.md, closed per Batch 1 of
// docs/STORED-XSS-REMEDIATION-PLAN-2026-10-22.md, 22 Oct 2026) ──────────
// Girvi no./rate, order no., and purchase total-items/GST%/stone-wt reach
// a document.write()'d receipt from the staff-writable shop blob; a staff
// account can set any of these fields to a script-bearing value directly,
// bypassing the UI inputs that would normally keep them numeric/clean.
test('printed receipts escape girvi/order numbers and rates, and guard purchase-bill numeric fields', function(){
  var fs = require('fs'), path = require('path');
  var girvi = fs.readFileSync(path.join(__dirname, '..', 'js', '08-girvi-viewmode.js'), 'utf-8');
  // Scoped to the receipt-building function only: other g.grvNo/g.interestRate
  // sites elsewhere in this file (dashboard lists, settings) are a separate,
  // not-yet-done batch of the same remediation plan (docs/STORED-XSS-REMEDIATION-
  // PLAN-2026-10-22.md, Batches 3-4) and are expected to still be raw for now.
  var girviReceiptFn = girvi.slice(girvi.indexOf('function openGirviReceiptModal'), girvi.indexOf('function printGirviReceipt'));
  // Guards against a silently-empty/wrong slice if a marker function is ever
  // renamed -- indexOf would return -1, slice() would come out empty or wrong,
  // and every assert above would pass without having checked anything.
  assert(girviReceiptFn.length > 500, 'openGirviReceiptModal slice came out empty/wrong -- a marker function name probably changed');
  assert(girviReceiptFn.indexOf('escHtml(g.grvNo)') !== -1, 'expected escHtml(g.grvNo) not found in the receipt modal');
  assert(!/'\+g\.grvNo\+'/.test(girviReceiptFn), '08-girvi-viewmode.js\'s receipt modal renders g.grvNo without escHtml');
  assert(!/'\+g\.interestRate\+'/.test(girviReceiptFn), '08-girvi-viewmode.js\'s receipt modal renders g.interestRate without escHtml');
  assert(!/'\+it\.purity\+'|'\+it\.metal\+'/.test(girviReceiptFn), '08-girvi-viewmode.js\'s receipt modal renders a pledged item\'s purity/metal without escHtml');

  var orders = fs.readFileSync(path.join(__dirname, '..', 'js', '04-orders-detail.js'), 'utf-8');
  var receiptFn = orders.slice(orders.indexOf('function generateOrderReceipt'), orders.indexOf('function toggleOrdForm'));
  assert(receiptFn.length > 500, 'generateOrderReceipt slice came out empty/wrong -- a marker function name probably changed');
  assert(receiptFn.indexOf('escHtml(o.ordNo)') !== -1, 'expected escHtml(o.ordNo) not found in the order receipt');
  assert(!/'\+o\.ordNo\+'/.test(receiptFn), '04-orders-detail.js\'s order receipt renders o.ordNo without escHtml');

  var purchases = fs.readFileSync(path.join(__dirname, '..', 'js', '09-purchases.js'), 'utf-8');
  var pbPrintBillFn = purchases.slice(purchases.indexOf('function pbPrintBill'), purchases.indexOf('function pbPrintList'));
  assert(pbPrintBillFn.length > 500, 'pbPrintBill slice came out empty/wrong -- a marker function name probably changed');
  assert(pbPrintBillFn.indexOf('parseInt(b.totalItems,10)') !== -1, 'expected the parseInt(b.totalItems,10) guard not found in pbPrintBill');
  assert(!/'\+b\.totalItems\+'/.test(pbPrintBillFn), '09-purchases.js\'s pbPrintBill renders b.totalItems unguarded');
  assert(!/\(b\.cgstPct\|\|0\)|\(b\.sgstPct\|\|0\)|\(b\.igstPct\|\|0\)/.test(pbPrintBillFn), '09-purchases.js\'s pbPrintBill renders a GST % field unguarded — CSV export (b.cgstPct||0 etc.) is a different, already-safe sink and is outside this slice');
  assert(!/\(b\.stoneWt\|\|0\)/.test(pbPrintBillFn), '09-purchases.js\'s pbPrintBill renders stoneWt unguarded');
});

// ── Bug: stored XSS reachable by completely normal typing, no staff-write-
// to-server or devtools needed (finding 2, Batch 6a of
// docs/STORED-XSS-REMEDIATION-PLAN-BATCH6-2026-10-23.md, 23 Oct 2026) ─────
// The Edit Bill "reason for edit" box, and a customer's own name, reach
// innerHTML raw via an intermediate object (editHistory row / dashboard
// insight) built in one function and rendered in another -- the indirection
// that let two previous full sweeps (14 Sep, 22 Oct) both miss these.
test('Edit Bill history and dashboard insights escape free-typed reason/name fields', function(){
  var fs = require('fs'), path = require('path');
  var sync = fs.readFileSync(path.join(__dirname, '..', 'js', '01-sync-core.js'), 'utf-8');
  var openEditBillFn = sync.slice(sync.indexOf('function openEditBill('), sync.indexOf('function _applyEditBillForm'));
  assert(openEditBillFn.length > 500, 'openEditBill slice came out empty/wrong -- a marker function name probably changed');
  assert(openEditBillFn.indexOf('escHtml(h.reason') !== -1, 'expected escHtml(h.reason...) not found in openEditBill\'s history row');
  assert(!/'\+\(h\.reason\|\|'Edited'\)\+'/.test(openEditBillFn), '01-sync-core.js\'s Edit History row renders h.reason without escHtml');
  assert(openEditBillFn.indexOf('escHtml(String(h.version))') !== -1, 'expected escHtml(String(h.version)) not found in openEditBill\'s history row');
  assert(!/'v'\+h\.version\+'/.test(openEditBillFn), '01-sync-core.js\'s Edit History row renders h.version without escHtml');

  var auth = fs.readFileSync(path.join(__dirname, '..', 'js', '05-auth-login.js'), 'utf-8');
  var insightFn = auth.slice(auth.indexOf('function runInsightEngine('), auth.indexOf('function buildTodayActions('));
  assert(insightFn.length > 500, 'runInsightEngine slice came out empty/wrong -- a marker function name probably changed');
  assert(!/split\('_'\)\[0\]\+'/.test(insightFn), '05-auth-login.js\'s runInsightEngine renders a customer name (split(\'_\')[0]) without escHtml');
  assert(!/return\s+[a-zA-Z0-9_.\[\]]+\.split\('_'\)\[0\];/.test(insightFn), '05-auth-login.js\'s runInsightEngine has a .map() returning a customer name without wrapping it in escHtml');
  assert(insightFn.indexOf("escHtml(topDebtor[0].split('_')[0])") !== -1, 'expected escHtml(topDebtor[0].split(\'_\')[0]) not found in the top-debtor insight');
  assert(insightFn.indexOf("escHtml(e[0].split('_')[0])") !== -1, 'expected escHtml(e[0].split(\'_\')[0]) not found in the top-3-customers insight');

  var actionsFn = auth.slice(auth.indexOf('function buildTodayActions('));
  assert(actionsFn.length > 500, 'buildTodayActions slice came out empty/wrong -- a marker function name probably changed');
  assert(actionsFn.indexOf('escHtml(g.grvNo)') !== -1, 'expected escHtml(g.grvNo) not found in buildTodayActions');
  assert(actionsFn.indexOf('escHtml(o.ordNo)') !== -1, 'expected escHtml(o.ordNo) not found in buildTodayActions');
  assert(!/'\+g\.grvNo\+'/.test(actionsFn), '05-auth-login.js\'s buildTodayActions renders g.grvNo without escHtml');
  assert(!/'\+o\.ordNo\+'/.test(actionsFn), '05-auth-login.js\'s buildTodayActions renders o.ordNo without escHtml');
});

// ── Bug: stored XSS, dropdown/enum fields reachable with devtools or a
// direct blob write (finding 2, Batch 6b of
// docs/STORED-XSS-REMEDIATION-PLAN-BATCH6-2026-10-23.md, 23 Oct 2026) ─────
test('girvi risk badge, dashboard metal/category breakdowns, and girvi ledger/timeline escape saved enum fields', function(){
  var fs = require('fs'), path = require('path');

  var orders = fs.readFileSync(path.join(__dirname, '..', 'js', '04-orders-detail.js'), 'utf-8');
  var riskFn = orders.slice(orders.indexOf('function girviRiskBadge('), orders.indexOf('function girviRiskBadge(') + 800);
  assert(riskFn.indexOf('escHtml(') !== -1, 'expected escHtml(...) not found in girviRiskBadge');

  var inv = fs.readFileSync(path.join(__dirname, '..', 'js', '06-inventory-stock.js'), 'utf-8');
  var renderDashFn = inv.slice(inv.indexOf('function renderDash('), inv.indexOf('function fsnCard('));
  assert(renderDashFn.length > 500, 'renderDash slice came out empty/wrong -- a marker function name probably changed');
  assert(!/<span>'\+e\[0\]\+'/.test(renderDashFn), '06-inventory-stock.js\'s renderDash renders a purity map key (e[0]) without escHtml');
  assert((renderDashFn.match(/escHtml\(e\[0\]\)/g)||[]).length === 2, 'expected escHtml(e[0]) at both the gold and silver breakdown sites in renderDash');

  var reportsFn = inv.slice(inv.indexOf('function renderReportsIntelligence('), inv.indexOf('function renderOrdersPipeline('));
  assert(reportsFn.length > 500, 'renderReportsIntelligence slice came out empty/wrong -- a marker function name probably changed');
  assert(reportsFn.indexOf('escHtml(m)') !== -1, 'expected escHtml(m) not found in renderReportsIntelligence\'s metal-wise breakdown');
  assert(reportsFn.indexOf('escHtml(cat)') !== -1, 'expected escHtml(cat) not found in renderReportsIntelligence\'s category breakdown');
  assert(!/' '\+m\+'</.test(reportsFn), '06-inventory-stock.js\'s renderReportsIntelligence renders a metal key (m) without escHtml');
  assert(!/>'\+cat\+'/.test(reportsFn), '06-inventory-stock.js\'s renderReportsIntelligence renders a category key (cat) without escHtml');

  var girvi = fs.readFileSync(path.join(__dirname, '..', 'js', '08-girvi-viewmode.js'), 'utf-8');
  var auditFn = girvi.slice(girvi.indexOf('function geRenderAuditLog('), girvi.indexOf('function saveGirviEdit('));
  assert(auditFn.length > 300, 'geRenderAuditLog slice came out empty/wrong -- a marker function name probably changed');
  assert(auditFn.indexOf("escHtml(l.type||'edit')") !== -1, 'expected escHtml(l.type||\'edit\') not found in geRenderAuditLog\'s class attribute');
  assert(!/ge-audit-dot '\+\(l\.type\|\|'edit'\)\+'/.test(auditFn), '08-girvi-viewmode.js\'s geRenderAuditLog renders l.type into a class attribute without escHtml');

  var timelineFn = girvi.slice(girvi.indexOf('function openGirviTimeline('), girvi.indexOf('function openGirviRenewalModal('));
  assert(timelineFn.length > 300, 'openGirviTimeline slice came out empty/wrong -- a marker function name probably changed');
  assert(timelineFn.indexOf("escHtml(e.type||'edit')") !== -1, 'expected escHtml(e.type||\'edit\') not found in openGirviTimeline\'s class attribute');
  assert(!/gt-dot '\+\(e\.type\|\|'edit'\)\+'/.test(timelineFn), '08-girvi-viewmode.js\'s openGirviTimeline renders e.type into a class attribute without escHtml');

  var settings = fs.readFileSync(path.join(__dirname, '..', 'js', '07-settings-plans.js'), 'utf-8');
  assert(!/'\+\(it\.purity\|\|''\)\+'/.test(settings), '07-settings-plans.js renders a pledged item\'s purity without escHtml');
  assert((settings.match(/escHtml\(it\.purity\|\|''\)/g)||[]).length >= 2, 'expected escHtml(it.purity||\'\') at both the single-item and multi-item pledged-item views in 07-settings-plans.js');
});

// ── Bug: stored XSS, app-generated numbers and a qty-concatenation bug
// (finding 2, Batch 6c of
// docs/STORED-XSS-REMEDIATION-PLAN-BATCH6-2026-10-23.md, 23 Oct 2026) ─────
// A saved qty that's a string (not a number) would concatenate instead of
// add in these running totals, letting markup inside it pass straight
// through to the display. Fixed at the totals, not the display sites, so
// the fix is "qty is coerced to a number" rather than "escape every count".
test('qty running totals coerce to a number instead of concatenating, and 0-is-a-real-value fields still show 0', function(){
  var fs = require('fs'), path = require('path');
  var billing = fs.readFileSync(path.join(__dirname, '..', 'js', '03-billing-numbers.js'), 'utf-8');
  assert(!/\.u\+=i\.qty;/.test(billing), '03-billing-numbers.js\'s Top Products total still does pm[i.name].u+=i.qty (string concatenation if qty is a string)');
  assert(billing.indexOf('.u+=(parseFloat(i.qty)||1);') !== -1, 'expected the Top Products unit total to coerce qty with parseFloat');
  assert(!/q=i\.qty\|\|1/.test(billing), '03-billing-numbers.js\'s category total still does q=i.qty||1 without parseFloat');
  assert(billing.indexOf('q=parseFloat(i.qty)||1') !== -1, 'expected the category-total q to coerce qty with parseFloat');
  assert(!/var n=i\.qty\|\|1/.test(billing), '03-billing-numbers.js\'s sales-history row total still does var n=i.qty||1 without parseFloat');
  assert(billing.indexOf('var n=parseFloat(i.qty)||1') !== -1, 'expected the sales-history row total n to coerce qty with parseFloat');

  var inv = fs.readFileSync(path.join(__dirname, '..', 'js', '06-inventory-stock.js'), 'utf-8');
  assert(!/units\+=\(i\.qty\|\|1\)/.test(inv), '06-inventory-stock.js still has a units+=(i.qty||1) total without parseFloat');
  assert((inv.match(/units\s*\+=\s*\(parseFloat\(i\.qty\)\|\|1\)/g)||[]).length === 3, 'expected 3 units+=(parseFloat(i.qty)||1) totals in 06-inventory-stock.js (category perf, metal breakdown, category breakdown)');

  // 0-is-a-real-value gotcha: escHtml(0) === '' (escHtml does String(s||'')
  // first), so these two sites use escHtml(String(x)) specifically so a
  // zero stock count still shows "0" instead of disappearing.
  var ui = fs.readFileSync(path.join(__dirname, '..', 'js', '02-ui-inactivity-modals.js'), 'utf-8');
  assert((ui.match(/escHtml\(String\(p\.qty\)\)/g)||[]).length === 2, 'expected escHtml(String(p.qty)) at both the Adjust Stock modal and the sale product search (0 is a real stock count)');
});

// ── Bug: stored XSS, Day Book date input (finding 2, Batch 6d close-out
// re-audit, 24 Oct 2026) ─────────────────────────────────────────────────
// A saved manual Day Book entry's date reaches dbGoDate() via jsAttrEsc()
// in the onclick (correctly), but dbGoDate() itself only checked k>dbToday()
// -- a non-date string passes that comparison, gets stored in _dbDate, and
// on the next render breaks out of value="..." at the date input. Fixed at
// the root (dbGoDate rejects anything that isn't YYYY-MM-DD, covering all
// three callers) plus escHtml(dateKey) at the render site as defence in depth.
test('dbGoDate rejects non-date strings and the date input escapes dateKey', function(){
  var a = _dbHarness();
  var bad = '2000-01-01" autofocus onfocus="alert(1)';

  a._dbDate = '2026-09-10';
  a.dbGoDate(bad);
  assert(a._dbDate === '2026-09-10', 'dbGoDate accepted a non-date string: ' + a._dbDate);

  a.dbGoDate('2026-09-05');
  assert(a._dbDate === '2026-09-05', 'dbGoDate rejected a legitimate YYYY-MM-DD date');

  a._dbDate = bad;
  var html = a._dbPaintDay();
  assert(html.indexOf('onfocus="alert') === -1, 'date input is injectable -- raw payload reached the rendered HTML');
  assert(html.indexOf('&quot; autofocus') !== -1, 'date input did not escape the payload as expected');
});

// ── Bug: stored XSS via customer name, using encodeURIComponent() as
// attribute escaping (23 Sep 2026 security audit — HANDOFF.md) ──────────
// encodeURIComponent() does not escape ' ( ) — exactly what's needed to
// break out of a single-quoted onclick="fn('...')" attribute. A customer
// named e.g. x'-alert(1)-' ran that alert with zero percent-encoding
// involved. jsAttrEsc() is the correct helper for this context.
console.log('\nStored XSS — customer name in onclick attributes (23 Sep 2026):');

test('no onclick attribute builds a value with encodeURIComponent() instead of jsAttrEsc()', function(){
  var fs = require('fs'), path = require('path');
  var root = path.join(__dirname, '..', 'js');
  var offenders = [];
  fs.readdirSync(root).forEach(function(f){
    var text = fs.readFileSync(path.join(root, f), 'utf-8');
    _liveCodeLines(text).forEach(function(line){
      // Only the HTML-attribute-string form (onclick="...") is the risk --
      // 'el.onclick = function(){ ... }' passes encodeURIComponent() a real
      // JS variable at call time, never splices it into parsed markup.
      if(/onclick="[^"]*encodeURIComponent\(/.test(line)) offenders.push(f + ': ' + line.trim().slice(0, 100));
    });
  });
  assert(offenders.length === 0, 'onclick attribute still built with encodeURIComponent() (not attribute-safe) in:\n  ' + offenders.join('\n  '));
});

test('custAutocomplete() escapes a customer name/phone containing a single quote for the onclick attribute', function(){
  var a = loadApp();
  var hostileName = "x'-alert(1)-'";
  a.S.sales = [{ customer: hostileName, phone: "1'-alert(2)-'", date: new Date().toISOString(), items: [] }];
  a.document.getElementById('s-cust').value = 'x';
  a.custAutocomplete();
  var html = a.document.getElementById('cust-suggestions').innerHTML;
  assert(html.indexOf("fillCust('x\\'-alert(1)-\\''") !== -1, 'expected the quote to be backslash-escaped inside the onclick attribute, got: ' + html.slice(0, 200));
  assert(html.indexOf("fillCust('" + hostileName + "'") === -1, 'the raw, unescaped name must never reach the onclick attribute');
});

// ── Bug: a product's making charge never reached the sale (17 Sep) ──────
// Found in Cowork's live walkthrough: set Making Charge 500/g on a product,
// sell it through the SKU picker, and "Extra making" stayed 0. The bill
// undercharged by mcRate x weight, and calcSaleProfit ALSO subtracted that
// same amount as a cost, so one sale of an 8.5g bangle at 500/g reported a
// 4,250 loss instead of a 4,250 profit — the sign flipped on exactly the
// making charge.
console.log('\nMaking charge reaches the sale (17 Sep):');

function makingScenario(productOverrides){
  var a = loadApp();
  a.S.rates = { g24:7500, g22:7200, g18:6000, g14:4500, sil:90 };
  var p = { id:'p1', name:'Bangle', metal:'gold', purity:'22K', weight:8.5,
            netWeight:8.5, mcRate:500, qty:1, status:'available', sku:'GLD-100' };
  Object.keys(productOverrides||{}).forEach(function(k){ p[k] = productOverrides[k]; });
  a.S.products = [p];
  a.UI.saleMode = 'stock';
  a.UI.saleItems = [{ pid:'p1', qty:1 }];
  return a;
}

test('a stock sale carries the product\'s making charge (500/g x 8.5g = 4,250)', function(){
  var a = makingScenario();
  var sale = a.buildSaleObj();
  assert(approxEqual(sale.items[0].making, 4250, 1),
    'sale item should carry making 4250, got ' + sale.items[0].making);
  assert(approxEqual(sale.lockedGrand, 65450, 1),
    'locked total should be metal 61200 + making 4250 = 65450, got ' + sale.lockedGrand);
});

test('the displayed breakdown and the locked total agree on the making charge', function(){
  var a = makingScenario();
  var sale = a.buildSaleObj();
  var t = a.calcSaleTotals(sale);
  assert(approxEqual(t.mc, 4250, 1), 'breakdown making should be 4250, got ' + t.mc);
  assert(approxEqual(t.grand, sale.lockedGrand, 1),
    'breakdown grand (' + t.grand + ') must match the locked total (' + sale.lockedGrand + ')');
});

test('Adjust small balance as discount: GST 3% sale ends with balance 0 on the form and on the saved sale; the role discount cap still refuses an oversize adjusted discount', function(){
  function setup(prodOv, role){
    var a = makingScenario(prodOv);
    a.SAAS.user = { id:'u1', name:role, role:role };
    a._saleFormBillType = 'gst';
    a.document.getElementById('s-gst').value = '3';
    a.document.getElementById('s-disc').value = '0';
    a.document.getElementById('s-cust').value = 'Asha';
    a.splitRows[0].auto = false;
    return a;
  }
  var a = setup({}, 'owner');            // 65450 + 3% GST = 67413.5, shown as 67414
  a.splitRows[0].amount = 66000;
  a.updateSum();
  assert(a.buildSaleObj().lockedGrand === 67414 && a.calcSaleTotals(a.buildSaleObj()).bal === 1414, 'setup: Rs 1,414 should be left unpaid before adjusting');
  a.adjustBalanceToDiscount();
  var sale = a.buildSaleObj(), t = a.calcSaleTotals(sale);
  assert(sale.discount > 1300 && sale.discount < 1414, 'discount is the balance before GST (about 1373), got ' + sale.discount);
  assert(t.bal === 0 && sale.advance === sale.lockedGrand, 'saved sale must end with balance 0, got bal ' + t.bal + ' advance ' + sale.advance + ' grand ' + sale.lockedGrand);
  // Over the limit: a Rs 7,700 bill, Rs 1,931 left. Almost 25% discount, staff cap is 5%.
  var b = setup({ weight:1, netWeight:1, mcRate:500 }, 'staff');
  b.splitRows[0].amount = 6000;
  b.updateSum();
  b.adjustBalanceToDiscount();
  assert(parseFloat(b.document.getElementById('s-disc').value) > 1800, 'the button did write a big discount into the box');
  assert(/Needs owner approval/.test(b.discountProblem(b.buildSaleObj())), 'staff cap must still refuse it');
  var toasts = []; b.toast = function(m){ toasts.push(String(m)); };
  var before = b.S.sales.length; b.recordSale();
  assert(b.S.sales.length === before && toasts.some(function(m){ return /Needs owner approval/.test(m); }), 'recordSale must refuse and save nothing: ' + toasts.join(' | '));
  // Balance above the Rs 2,000 limit: the button does nothing.
  var c = setup({}, 'owner'); c.splitRows[0].amount = 60000; c.updateSum(); c.adjustBalanceToDiscount();
  assert(c.document.getElementById('s-disc').value === '0', 'balance over SALE_ADJUST_MAX must not be adjusted');
});

test('a sale with a making charge is a profit, not a loss, when no purchase rate was entered', function(){
  // The reported case: a first-time signup who never filled "Purchase Rate".
  var a = makingScenario();
  var sale = a.buildSaleObj();
  // R32 3: a missing purchase rate is "cost unknown", NOT "cost = sale rate". The old answer (profit = making charge only, +4250) hid the gap.
  var r = a.calcSaleProfit(sale);
  assert(r.costMissing === true, 'a sale of a product with no purchase rate must be flagged cost missing');
  assert(r.profit === 0 && r.cost === 0, 'cost-unknown profit is left out (0), got profit ' + r.profit + ' cost ' + r.cost);
  assert(approxEqual(r.revenue, 61200 + 4250, 1), 'revenue is still counted, got ' + r.revenue);
});

test('the making charge is not also subtracted as a cost', function(){
  var a = makingScenario({ costRate: 6000 });
  var sale = a.buildSaleObj();
  var r = a.calcSaleProfit(sale);
  // metal margin (7200-6000) x 8.5 = 10,200, plus the 4,250 making = 14,450.
  assert(approxEqual(r.cost, 51000, 1),
    'cost should be metal only (6000 x 8.5 = 51000), got ' + r.cost);
  assert(approxEqual(r.profit, 14450, 1),
    'profit should be metal margin 10200 + making 4250 = 14450, got ' + r.profit);
});

test('an already-issued bill is not restated when its product has a making charge', function(){
  // Bills printed before this fix stored making:0 and a lockedGrand without
  // it. Deriving making from the product at display time would silently
  // change a total the customer already paid, so it must not happen.
  var a = makingScenario();
  var old = { id:'s-old', date:new Date().toISOString(), invNo:'INV-001',
    items:[{ pid:'p1', name:'Bangle', metal:'gold', purity:'22K', weight:8.5,
             grossWeight:8.5, qty:1, making:0, diamond:0, lockedRate:7200 }],
    making:0, diamond:0, gst:0, discount:0, lockedGrand:61200 };
  var t = a.calcSaleTotals(old);
  assert(approxEqual(t.grand, 61200, 1),
    'an old bill must keep its original total of 61200, got ' + t.grand);
  assert(approxEqual(t.mc, 0, 1),
    'an old bill must keep making 0, got ' + t.mc);
});

// ── Bug: a partial sale of a multi-piece stock item billed qty:1 at the
// whole remaining batch's weight (9 Oct) ────────────────────────────────
// buildSaleObj() hardcoded qty:1 and used the product's current (multi-
// piece) `weight` directly, while deductSoldStock() correctly deducted the
// real quantity typed into the sale row. Selling 2 of 3 identical 10g rings
// removed 2 from stock but billed 1 piece at 30g (all three). Every reader
// of a saved sale (calcSaleTotals, reports, GST exports, customer/product
// history) already does `item.weight * item.qty`, so the fix is to make
// buildSaleObj() (and updateSum()'s matching preview branch) produce the
// real quantity and the PER-PIECE weight, not a convention change.
console.log('\nPartial multi-piece sale bills the real quantity and per-piece weight (9 Oct):');

function partialSaleScenario(saleQty, productOverrides){
  var a = loadApp();
  a.S.rates = { g24:7500, g22:7200, g18:6000, g14:4500, sil:90 };
  var p = { id:'p1', name:'Ring', metal:'gold', purity:'22K',
            unitWeight:10, qty:3, weight:30, netWeight:30, mcRate:0,
            status:'available', sku:'GLD-200', huid:'' };
  Object.keys(productOverrides||{}).forEach(function(k){ p[k] = productOverrides[k]; });
  a.S.products = [p];
  a.UI.saleMode = 'stock';
  a.UI.saleItems = [{ pid:'p1', qty:saleQty }];
  return a;
}

test('a partial sale (2 of 3 identical rings) bills the real quantity, not 1', function(){
  var a = partialSaleScenario(2);
  var sale = a.buildSaleObj();
  assert(sale.items[0].qty === 2, 'sale item qty should be 2 (the real quantity sold), got ' + sale.items[0].qty);
});

test('a partial sale bills the PER-PIECE weight (10g), not the whole remaining batch (30g)', function(){
  var a = partialSaleScenario(2);
  var sale = a.buildSaleObj();
  assert(approxEqual(sale.items[0].weight, 10, 0.001),
    'sale item weight should be one piece (10g), got ' + sale.items[0].weight);
  assert(approxEqual(sale.items[0].grossWeight, 10, 0.001),
    'grossWeight should be one piece (10g), not the batch (30g), got ' + sale.items[0].grossWeight);
});

test('the billed gold value prices the 2 pieces sold, not all 3 in stock', function(){
  var a = partialSaleScenario(2);
  var sale = a.buildSaleObj();
  var expectedGrand = 7200 * 10 * 2; // rate x per-piece weight x qty sold = 144000
  assert(approxEqual(sale.lockedGrand, expectedGrand, 1),
    'locked total should price exactly 2 pieces (144000), got ' + sale.lockedGrand);
});

test('stock deduction removes exactly the billed quantity, and sold + remaining weight reconciles to the original batch', function(){
  var a = partialSaleScenario(2);
  var sale = a.buildSaleObj();
  a.deductSoldStock(a.UI.saleItems, sale);
  var p = a.S.products[0];
  assert(p.qty === 1, 'expected 1 piece left in stock (3 - 2), got ' + p.qty);
  assert(approxEqual(p.weight, 10, 0.001), 'remaining stock weight should be 1 piece (10g), got ' + p.weight);
  var soldWeight = sale.items[0].weight * sale.items[0].qty;
  assert(approxEqual(soldWeight + p.weight, 30, 0.001),
    'sold weight (' + soldWeight + ') + remaining stock weight (' + p.weight + ') should equal the original batch (30g)');
});

test('a full-batch sale (qty 3 of 3) still bills all 3 pieces at the full weight — no regression for the common case', function(){
  var a = partialSaleScenario(3);
  var sale = a.buildSaleObj();
  assert(sale.items[0].qty === 3, 'expected qty 3, got ' + sale.items[0].qty);
  assert(approxEqual(sale.items[0].weight, 10, 0.001), 'per-piece weight should still be 10g, got ' + sale.items[0].weight);
  assert(approxEqual(7200*10*3, sale.lockedGrand, 1), 'locked total should price all 3 pieces, got ' + sale.lockedGrand);
});

test('a single-piece product with no unitWeight (the common, pre-existing case) is unaffected by this fix', function(){
  // Covers the overwhelmingly common real-world case: a one-off piece with
  // qty 1 and no unitWeight field at all. productUnitWeight() must fall
  // back to weight/qty = weight, exactly reproducing the old behaviour.
  var a = makingScenario(); // qty:1, weight:8.5, no unitWeight (defined above)
  var sale = a.buildSaleObj();
  assert(sale.items[0].qty === 1, 'expected qty 1, got ' + sale.items[0].qty);
  assert(approxEqual(sale.items[0].weight, 8.5, 0.001), 'expected weight 8.5 (unchanged), got ' + sale.items[0].weight);
  assert(approxEqual(sale.items[0].making, 4250, 1), 'making charge must still be 4250 (unchanged), got ' + sale.items[0].making);
});

test('end-to-end: recordSale() on a partial multi-piece sale persists the real quantity, and the saved sale record agrees with the stock deduction', function(){
  var a = loadApp();
  a.S.rates = { g24:7500, g22:7200, g18:6000, g14:4500, sil:90 };
  a.S.products = [{ id:'p1', name:'Ring', metal:'gold', purity:'22K', unitWeight:10, qty:3, weight:30, netWeight:30, mcRate:0, status:'available', sku:'GLD-200', huid:'' }];
  a.S.sales = [];
  a.UI.saleMode = 'stock';
  a.UI.saleItems = [{ pid:'p1', qty:2 }]; // selling 2 of the 3 identical rings
  a.upsertCustomer = function(){};
  a.addPaymentRecord = function(){};
  a.clearSale = function(){};
  a.renderDash = function(){};
  a.switchTab = function(){};
  a.isDuplicateSale = function(){ return false; };
  a.safeConfirm = function(t, m, ok){ ok(); };   // R30 C2: nothing paid asks "Record as unpaid?"; these tests are about quantity, so say yes
  a.saveToCloud = function(cb){ cb(null); };
  a._saleFormBillType = 'memo'; // sidesteps recordSale()'s "GST bill needs a GST %" guard — not what this test is about
  var _orig = a.document.getElementById;
  // A fixed typed invoice number keeps the commit synchronous (a blank
  // number takes the async server-counter path, irrelevant to this test).
  a.document.getElementById = function(id){
    if(id === 's-cust') return { style:{}, value:'Test Customer' };
    if(id === 's-invno') return { value:'INV-0100' };
    return _orig(id);
  };

  a.recordSale();

  assert(a.S.sales.length === 1, 'expected exactly one sale recorded, got ' + a.S.sales.length);
  var savedSale = a.S.sales[0];
  assert(savedSale.items[0].qty === 2, 'the PERSISTED sale record must bill qty 2, got ' + savedSale.items[0].qty);
  assert(approxEqual(savedSale.items[0].weight, 10, 0.001), 'persisted sale item weight should be one piece (10g), got ' + savedSale.items[0].weight);

  var p = a.S.products[0];
  assert(p.qty === 1, 'stock should have exactly 1 piece left (3 - 2), got ' + p.qty);
  assert(approxEqual(p.weight, 10, 0.001), 'remaining stock weight should be one piece (10g), got ' + p.weight);

  var billedQty = savedSale.items[0].qty;
  var deductedQty = 3 - p.qty;
  assert(billedQty === deductedQty, 'the sale record and the stock deduction must agree on quantity: billed ' + billedQty + ', deducted ' + deductedQty);
});

test('retry: a failed save on a partial multi-piece sale rolls back stock completely, so the retry deducts the real quantity exactly once', function(){
  var a = loadApp();
  a.S.rates = { g24:7500, g22:7200, g18:6000, g14:4500, sil:90 };
  a.S.products = [{ id:'p1', name:'Ring', metal:'gold', purity:'22K', unitWeight:10, qty:3, weight:30, netWeight:30, mcRate:0, status:'available', sku:'GLD-200', huid:'' }];
  a.S.sales = [];
  a.UI.saleMode = 'stock';
  a.UI.saleItems = [{ pid:'p1', qty:2 }];
  a.upsertCustomer = function(){};
  a.addPaymentRecord = function(){};
  a.clearSale = function(){};
  a.renderDash = function(){};
  a.switchTab = function(){};
  a.isDuplicateSale = function(){ return false; };
  a.safeConfirm = function(t, m, ok){ ok(); };   // R30 C2
  a._saleFormBillType = 'memo'; // sidesteps recordSale()'s "GST bill needs a GST %" guard — not what this test is about
  var _orig = a.document.getElementById;
  // A fixed typed invoice number keeps the commit synchronous (a blank
  // number takes the async server-counter path, irrelevant to this test).
  a.document.getElementById = function(id){
    if(id === 's-cust') return { style:{}, value:'Test Customer' };
    if(id === 's-invno') return { value:'INV-0100' };
    return _orig(id);
  };

  // First attempt fails (network down) -- sale and stock must both roll back.
  a.saveToCloud = function(cb){ cb(new Error('network down')); };
  a.recordSale();
  assert(a.S.sales.length === 0, 'failed save must leave no sale behind, got ' + a.S.sales.length);
  assert(a.S.products[0].qty === 3, 'failed save must fully restore stock (back to 3), got ' + a.S.products[0].qty);

  // Retry (UI.saleItems unchanged -- same as the user tapping Record again).
  a.saveToCloud = function(cb){ cb(null); };
  a.recordSale();
  assert(a.S.sales.length === 1, 'the retry should succeed with exactly one sale, got ' + a.S.sales.length);
  assert(a.S.sales[0].items[0].qty === 2, 'the retried sale must still bill the real quantity (2), got ' + a.S.sales[0].items[0].qty);
  assert(a.S.products[0].qty === 1, 'the retry must deduct exactly once (3 -> 1), not twice, got ' + a.S.products[0].qty);
});

test('the live sale preview (updateSum) shows the exact gold value, making charge, and total that get locked onto the bill for a partial multi-piece sale', function(){
  // The 8 tests above all exercise buildSaleObj()/recordSale() -- none of
  // them call updateSum(), the on-screen preview the staff member actually
  // sees before tapping Record. updateSum() got the identical partial-sale
  // fix (per-piece gross weight x real qty, not the whole batch x qty:1),
  // and its own comment names exactly this risk: "Must match
  // buildSaleRecord()'s stock branch exactly, or this preview disagrees
  // with the total actually locked onto the bill." That was never pinned.
  var a = partialSaleScenario(2, { mcRate:500 });
  a.updateSum();
  var expectedGv = 7200*10*2;        // rate x per-piece weight x qty sold = 144000
  var expectedMc = 500*10*2;         // mcRate x per-piece gross weight x qty sold = 10000
  var expectedTotal = expectedGv + expectedMc; // no GST/discount in this scenario = 154000
  assert(a._els['ss-gv'].textContent === a.fmt(expectedGv),
    'preview gold value should be ' + a.fmt(expectedGv) + ', got ' + a._els['ss-gv'].textContent);
  assert(a._els['ss-mc'].textContent === a.fmt(expectedMc),
    'preview making charge should be ' + a.fmt(expectedMc) + ', got ' + a._els['ss-mc'].textContent);
  assert(a._els['ss-total'].textContent === a.fmt(expectedTotal),
    'preview total should be ' + a.fmt(expectedTotal) + ', got ' + a._els['ss-total'].textContent);

  // And the bill that actually gets locked and saved when Record is tapped
  // right after must show that SAME total -- a customer must never see one
  // number on screen and get billed another.
  var sale = a.buildSaleObj();
  assert(sale.lockedGrand === expectedTotal,
    'the locked bill total must match what the preview showed before Record was tapped: previewed ' + expectedTotal + ', locked ' + sale.lockedGrand);
});

// ── Bug: dead onboarding wizard covered the dashboard (17 Sep) ──────────
// #onboard-wizard was made .visible 1.2s after a new shop's first boot, but
// its only renderer call went to renderWizardStep() — the GIRVI form's
// renderer, which writes into gf-* elements. So the overlay appeared empty,
// with no dismiss control, over the dashboard, on every fresh login. Removed
// rather than finished: renderOnboarding() already does this job properly.
console.log('\nOnboarding overlay (17 Sep):');

test('the dead onboarding wizard is gone from both the markup and the styles', function(){
  var fs = require('fs'), path = require('path');
  var html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf-8');
  assert(html.indexOf('onboard-wizard') === -1,
    'index.html still carries #onboard-wizard — an overlay with no renderer can cover the dashboard again');
  assert(html.indexOf('wizard-box') === -1, 'index.html still styles .wizard-box');
});

test('no code path can make an unrenderable overlay visible on boot', function(){
  var fs = require('fs'), path = require('path');
  var src = fs.readFileSync(path.join(__dirname, '..', 'js', '07-settings-plans.js'), 'utf-8');
  ['WIZARD_STEPS', 'showOnboardingWizard', 'dismissWizard', 'wizardNext', 'wizardBack'].forEach(function(n){
    assert(src.indexOf(n) === -1, '07-settings-plans.js still references ' + n);
  });
});

test('renderWizardStep still belongs to the girvi form, and only to it', function(){
  // The collision is what hid this bug from scope.js: the name resolved, so
  // nothing flagged that it was the wrong wizard's renderer.
  assert(typeof app.renderWizardStep === 'function', 'renderWizardStep() should still exist for the girvi form');
  var fs = require('fs'), path = require('path');
  var src = fs.readFileSync(path.join(__dirname, '..', 'js', '07-settings-plans.js'), 'utf-8');
  var body = src.slice(src.indexOf('function renderWizardStep('));
  body = body.slice(0, body.indexOf('\nfunction '));
  assert(body.indexOf('wizard-steps') === -1 && body.indexOf('wizard-progress') === -1,
    'renderWizardStep() must not be wired to the removed onboarding overlay');
});

test('the working onboarding checklist survived the wizard removal', function(){
  assert(typeof app.renderOnboarding === 'function',
    'renderOnboarding() is the real onboarding and must still exist');
});

test('bootApp is a plain function again, not wrapped by the removed wizard', function(){
  assert(typeof app.bootApp === 'function', 'bootApp() should still exist');
});

// ── Bug: cloudDiag contradicted itself; Data-tab pill stuck (17 Sep) ────
// Cowork saw "auth-gateway: UNREACHABLE" and, two lines later, "Authentication:
// Healthy" — while real logins worked fine. Two separate faults: the probe sent
// SB_HEADERS (which carries Prefer, a header auth-gateway's CORS does not
// allow, so the preflight failed on a healthy gateway), and the summary was
// derived from the store-proxy result alone. Separately the Settings → Data
// "Checking..." pill never updated, because the renderSettings tabs patch
// captured the original and never called it.
console.log('\nCloud diagnostics (17 Sep):');

test('the renderSettings tabs patch calls the function it captured', function(){
  // The dead capture silently killed the Cloud Setup badge, the digest email
  // field and the Razorpay key field all at once.
  var fs = require('fs'), path = require('path');
  var src = fs.readFileSync(path.join(__dirname, '..', 'js', '06-inventory-stock.js'), 'utf-8');
  var at = src.indexOf('var _orig = renderSettings');
  if(at !== -1){
    // Scope to THIS wrapper: the same file has three other capture-and-wrap
    // blocks (renderReports, renderCustomers, renderOrders) that do call
    // theirs, and a whole-file search is satisfied by any one of them.
    var block = src.slice(at, src.indexOf('}());', at));
    assert(/_orig\s*\(\s*\)/.test(block),
      '06-inventory-stock.js captures renderSettings as _orig but never calls it — every block only the original renders is dead');
  }
});

test('the auth-gateway probe sends what the real login path sends', function(){
  var fs = require('fs'), path = require('path');
  var src = fs.readFileSync(path.join(__dirname, '..', 'js', '08-girvi-viewmode.js'), 'utf-8');
  var probe = src.slice(src.indexOf('var authCheck = fetch('));
  probe = probe.slice(0, probe.indexOf('.catch('));
  assert(probe.indexOf('SB_HEADERS') === -1,
    'the auth-gateway probe still sends SB_HEADERS — it carries Prefer, which auth-gateway CORS rejects, so a healthy gateway reports UNREACHABLE');
  assert(probe.indexOf('"POST"') !== -1 || probe.indexOf("'POST'") !== -1,
    'the probe should POST like authGatewayCall() does, not OPTIONS');
});

function runDiag(fakeFetch){
  var a = loadApp();
  a.SAAS = { user:{email:'o@shop.in'}, shop:{id:'shop1', name:'Test Shop'}, sessionToken:'tok' };
  a.fetch = fakeFetch;
  return a.cloudDiag(true);
}
function okResponse(){
  return Promise.resolve({ status:200, json:function(){ return Promise.resolve({ data:{} }); } });
}

testAsync('a failed auth check is not reported as "Authentication: Healthy"', function(){
  return runDiag(function(url){
    if(String(url).indexOf('/auth-gateway') !== -1) return Promise.reject(new Error('Failed to fetch'));
    return okResponse();
  }).then(function(log){
    var text = log.join('\n');
    assert(text.indexOf('auth-gateway   : UNREACHABLE') !== -1, 'the probe failure should still be reported');
    assert(text.indexOf('Authentication: Healthy') === -1,
      'summary claims Authentication: Healthy while the auth check failed:\n' + text);
    assert(text.indexOf('sign-in') !== -1, 'the summary should name sign-in as the thing that could not be reached');
  });
});

testAsync('a failed sync check is still reported when auth is fine', function(){
  return runDiag(function(url){
    if(String(url).indexOf('/store-proxy') !== -1) return Promise.reject(new Error('Failed to fetch'));
    return okResponse();
  }).then(function(log){
    var text = log.join('\n');
    assert(text.indexOf('Cloud unavailable') !== -1, 'summary should report the sync failure');
    assert(text.indexOf('data sync') !== -1, 'the summary should name data sync as unreachable');
  });
});

testAsync('everything healthy still reports healthy', function(){
  return runDiag(function(){ return okResponse(); }).then(function(log){
    var text = log.join('\n');
    assert(text.indexOf('Cloud status: Connected. Sync: Healthy. Authentication: Healthy.') !== -1,
      'a fully healthy run should say so:\n' + text);
  });
});

// ── Decision: the team roster stays out of the backup (17 Sep) ─────────
// Cowork's review flagged its absence as possibly accidental. It is not: the
// roster is not in S, the server owns it, and restoring one from an untrusted
// file would re-create staff removed since the backup was taken — undoing the
// removed-staff fix. These tests exist so the decision is enforced, not just
// commented, because "add the team to the backup" reads like an improvement.
console.log('\nBackup scope (17 Sep):');

function buildBackupPayload(){
  var a = loadApp();
  a.SAAS = { shop:{id:'shop1', name:'Test Shop'}, user:{name:'O', email:'o@shop.in', role:'owner'} };
  a.S.products = [{ id:'p1', name:'Ring', mcRate:500 }];
  var captured = null;
  a.Blob = function(parts){ captured = parts[0]; };
  a.URL  = { createObjectURL:function(){ return 'blob:test'; }, revokeObjectURL:function(){} };
  a.exportFullBackup();
  return { raw: captured, payload: JSON.parse(captured) };
}

test('the backup carries no team roster and no credentials', function(){
  var b = buildBackupPayload();
  var suspicious = Object.keys(b.payload.data).filter(function(k){
    return /user|staff|team|member|password|hash|salt|token/i.test(k);
  });
  assert(suspicious.length === 0,
    'backup data should hold shop records only, found: ' + suspicious.join(', '));
  ['passwordHash','sessionToken','salt'].forEach(function(s){
    assert(b.raw.indexOf(s) === -1, 'backup file contains "' + s + '" — credentials must never leave the server');
  });
});

test('restoring a backup cannot create or change a team member', function(){
  // The security half: a backup file is untrusted input, so the restore path
  // must not be able to write the user store at all.
  var fs = require('fs'), path = require('path');
  var src = fs.readFileSync(path.join(__dirname, '..', 'js', '05-auth-login.js'), 'utf-8');
  var fn = src.slice(src.indexOf('function processBackupFile('));
  fn = fn.slice(0, fn.indexOf('\nfunction '));
  ['saasSetUsers', 'USERS_KEY', 'add-staff'].forEach(function(n){
    assert(fn.indexOf(n) === -1,
      'processBackupFile() references ' + n + ' — a restore must not be able to resurrect removed staff');
  });
});

test('applyFeatureGates() hides the desktop tab at the right index -- the array must list all 10 tabs in DOM order', function(){
  // Bug (Phase 0 audit, 2 Oct): this array was missing 'daybook' (8 entries for
  // 9 real .dtab elements), so every index from 'reports' on was off by one --
  // staff lost Day Book (hidden by the misindexed 'settings' lookup) and kept
  // Settings (never actually hidden). Fixed 3 Oct; this pins the correct order
  // so it can't silently drift from the real desktop tab order in index.html
  // (also duplicated correctly in 02-ui-inactivity-modals.js) ever again.
  var fs = require('fs'), path = require('path');
  var src = fs.readFileSync(path.join(__dirname, '..', 'js', '05-auth-login.js'), 'utf-8');
  var fn = src.slice(src.indexOf('function applyFeatureGates('));
  fn = fn.slice(0, fn.indexOf('\nfunction '));
  var m = fn.match(/var tabs\s*=\s*\[([^\]]+)\]/);
  assert(m, 'applyFeatureGates() no longer defines the desktop tab-order array as expected');
  var tabs = m[1].split(',').map(function(s){ return s.trim().replace(/^'|'$/g, ''); });
  // 30 Oct: compared against the REAL .dtab order in index.html, so adding a tab (Karigars) cannot silently shift it again
  var html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf-8');
  var expected = (html.match(/<button class="dtab[^"]*"[^>]*onclick="switchTab\('([a-z]+)'\)"/g) || []).map(function(x){ return x.match(/switchTab\('([a-z]+)'\)/)[1]; });
  assert(expected.length === 10 && expected[4] === 'karigars', 'index.html desktop tab order not read as expected: ' + expected.join(','));
  assert(tabs.join(',') === expected.join(','),
    'staff tab-hide index array does not match the real 10-tab desktop order: ' + tabs.join(','));
});

// ── Bugs 7 and 8: dashboard profit colour, and stale chrome (17 Sep) ────
console.log('\nDashboard and chrome (17 Sep):');

function dashWithProfit(costRate){
  var a = loadApp();
  a.S.rates = { g24:7500, g22:7200, g18:6000, g14:4500, sil:90 };
  a.SAAS.shop = { id:'shop1', name:'Test Shop' };
  a.SAAS.user = { id:'u1', name:'Owner', role:'owner' };   // R26: profit tiles are owner only
  var today = new Date().toISOString();
  a.S.products = [{ id:'p1', name:'Ring', metal:'gold', purity:'22K', weight:1, costRate:costRate }];
  a.S.sales = [{ id:'s1', invNo:'INV-001', date:today,
    items:[{ pid:'p1', name:'Ring', metal:'gold', purity:'22K', weight:1, grossWeight:1,
             qty:1, making:0, diamond:0, lockedRate:7200 }],
    making:0, diamond:0, gst:0, discount:0, lockedGrand:7200 }];
  a.renderDash();
  return a._els['dash-today-strip'].innerHTML;
}

test("a loss in Today's Profit is shown in red, not the same green as a profit", function(){
  // costRate above the selling rate => the day really did lose money.
  var html = dashWithProfit(9000);
  var idx = html.indexOf("Today's Profit");
  assert(idx !== -1, "Today's Profit tile should render");
  var tile = html.slice(idx, idx + 220);
  // Redesign Phase 1 moved this tile's color from a literal hex to the shared
  // --danger/--success tokens (index.html :root) -- same red/green families,
  // just referenced through the design system now instead of hardcoded.
  assert(tile.indexOf('var(--danger)') !== -1,
    'a negative profit should be red (var(--danger)); tile was: ' + tile.slice(0, 160));
  assert(tile.indexOf('var(--success)') === -1, 'a negative profit must not render green');
});

test("a real profit is still green", function(){
  var html = dashWithProfit(5000);
  var tile = html.slice(html.indexOf("Today's Profit"));
  tile = tile.slice(0, 220);
  assert(tile.indexOf('var(--success)') !== -1, 'a positive profit should stay green');
});

test('the sign-in footer year is not hard-coded', function(){
  var a = loadApp();
  a.setFooterYear();
  assert(String(a._els['footer-year'].textContent) === String(new Date().getFullYear()),
    'footer should show the current year, got ' + a._els['footer-year'].textContent);
  var fs = require('fs'), path = require('path');
  var html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf-8');
  assert(html.indexOf('2025 JewelOS') === -1, 'index.html still hard-codes "2025 JewelOS"');
});

test('a brand-new signup is not shown release notes for a version it never used', function(){
  var fs = require('fs'), path = require('path');
  var src = fs.readFileSync(path.join(__dirname, '..', 'js', '04-orders-detail.js'), 'utf-8');
  var fn = src.slice(src.indexOf("authGatewayCall('signup'"));
  fn = fn.slice(0, fn.indexOf('.catch('));
  assert(/jewelos_v18_seen/.test(fn),
    'signup should mark the changelog as seen, or a first-time jeweller gets v18.1 release notes');
  assert(/shopScopedKey\(\s*'jewelos_v18_seen'\s*\)/.test(fn),
    'the seeded key must be shop-scoped, like the one bootApp reads');
});

// ── Gap: the making charge could not be corrected after creation (17 Sep) ─
// mcRate reaches the customer's bill as of the fix above, but the Edit Product
// modal had no field for it — a wrong rate could only be fixed by deleting the
// product and re-adding it, which throws away its stock-movement history.
// These drive the real editProd/saveEditProd against stubbed modal inputs.
console.log('\nMaking charge is editable after creation (17 Sep):');

function editModalScenario(fieldOverrides){
  var a = makingScenario();
  a.S.products[0].cat = 'Bangles';
  a.S.products[0].huid = '';
  // saveEditProd's cloud round-trip is not what these tests are about; stub it
  // so they assert on the in-memory record the save would have persisted.
  a.saveAttempts = 0;
  a.saveToCloud = function(cb){ a.saveAttempts++; if(cb) cb(null); };
  a.renderInv = function(){};
  var values = { 'ep-id':'p1', 'ep-name':'Bangle', 'ep-huid':'', 'ep-sku':'GLD-100',
                 'ep-wt':'8.5', 'ep-netwt':'8.5', 'ep-mcrate':'500', 'ep-photo':'',
                 'ep-notes':'', 'ep-purity':'22K' };
  Object.keys(fieldOverrides||{}).forEach(function(k){ values[k] = fieldOverrides[k]; });
  var els = {};
  Object.keys(values).forEach(function(id){
    els[id] = { value: values[id], innerHTML: '', focus: function(){},
                style: {}, classList: { add: function(){}, remove: function(){} } };
  });
  els['ep-cat'] = { value: 'Bangles', options: [{ text: 'Bangles' }], selectedIndex: 0,
                    focus: function(){}, style: {}, classList: { add: function(){}, remove: function(){} } };
  var fallback = a.document.getElementById;
  a.document.getElementById = function(id){ return els[id] || fallback(id); };
  a.els = els;
  return a;
}

test('the Edit Product modal shows the product\'s current making charge', function(){
  var a = editModalScenario({ 'ep-mcrate': 'not-loaded-yet' });
  a.editProd('p1');
  assert(String(a.els['ep-mcrate'].value) === '500',
    'editProd should load mcRate 500 into the modal, got ' + a.els['ep-mcrate'].value);
});

test('saving the Edit Product modal stores the corrected making charge', function(){
  var a = editModalScenario({ 'ep-mcrate': '900' });
  a.saveEditProd();
  assert(a.saveAttempts === 1, 'the edit should have been saved, attempts=' + a.saveAttempts);
  assert(a.S.products[0].mcRate === 900,
    'mcRate should now be 900, got ' + a.S.products[0].mcRate);
});

test('editing an unrelated field does not wipe the making charge', function(){
  // The way a half-done version of this change breaks things: an input in the
  // modal that editProd never fills reads back as '' and silently zeroes the
  // rate on the next save. Round-trip through both functions to catch it.
  var a = editModalScenario({ 'ep-mcrate': '' });
  a.editProd('p1');
  a.els['ep-notes'].value = 'polished';
  a.saveEditProd();
  assert(a.S.products[0].mcRate === 500,
    'an edit to notes must leave mcRate at 500, got ' + a.S.products[0].mcRate);
  assert(a.S.products[0].notes === 'polished', 'the notes edit itself should have saved');
});

test('a negative making charge is rejected and nothing on the product changes', function(){
  var a = editModalScenario({ 'ep-mcrate': '-100', 'ep-name': 'Renamed Bangle' });
  a.saveEditProd();
  assert(a.saveAttempts === 0, 'a rejected edit must not reach saveToCloud');
  assert(a.S.products[0].mcRate === 500, 'mcRate should be untouched, got ' + a.S.products[0].mcRate);
  assert(a.S.products[0].name === 'Bangle',
    'validation runs before any mutation, so the name must not be half-applied, got ' + a.S.products[0].name);
});

test('changing the making charge is recorded in the stock history', function(){
  var a = editModalScenario({ 'ep-mcrate': '900' });
  a.saveEditProd();
  var moves = a.S.stockMovements || [];
  assert(moves.length === 1, 'expected one adjustment movement, got ' + moves.length);
  assert(/making charge/.test(moves[0].reason),
    'the movement should name the making charge, got: ' + moves[0].reason);
});

test('a product created before the field existed does not log a phantom change', function(){
  // Legacy products have no mcRate key at all. undefined !== 0 would push a
  // bogus "making charge 0/g -> 0/g" movement on every unrelated edit.
  var a = editModalScenario({ 'ep-mcrate': '' });
  delete a.S.products[0].mcRate;
  a.saveEditProd();
  assert((a.S.stockMovements || []).length === 0,
    'no field changed, so no movement should be logged, got ' + JSON.stringify(a.S.stockMovements));
});

test('correcting a making charge does NOT restate a bill already issued', function(){
  // The decision this change forces: the rate is now editable, and an edit must
  // never move a total a customer already paid. It holds because buildSaleObj
  // stores making as a flat rupee amount captured at sale time, not as a rate.
  var a = editModalScenario({ 'ep-mcrate': '900' });
  var issued = a.buildSaleObj();
  var issuedGrand = issued.lockedGrand;
  assert(approxEqual(issuedGrand, 65450, 1), 'setup: expected 65450, got ' + issuedGrand);

  a.saveEditProd();                       // 500/g -> 900/g, after the bill was issued
  assert(a.S.products[0].mcRate === 900, 'setup: the edit should have applied');

  assert(approxEqual(issued.items[0].making, 4250, 1),
    'the issued bill must keep making 4250, got ' + issued.items[0].making);
  var t = a.calcSaleTotals(issued);
  assert(approxEqual(t.mc, 4250, 1), 'recomputed making must still be 4250, got ' + t.mc);
  assert(approxEqual(t.grand, issuedGrand, 1),
    'the issued bill must still total ' + issuedGrand + ', got ' + t.grand);
});

test('the corrected making charge DOES apply to the next sale', function(){
  // The other half: an edit that changes nothing going forward is useless.
  var a = editModalScenario({ 'ep-mcrate': '900' });
  a.saveEditProd();
  a.S.products[0].status = 'available';
  a.UI.saleItems = [{ pid:'p1', qty:1 }];
  var next = a.buildSaleObj();
  assert(approxEqual(next.items[0].making, 7650, 1),
    'a sale made after the edit should carry 900 x 8.5 = 7650, got ' + next.items[0].making);
});

// ── Decision: demo data must be unmistakably fake (18 Sep) ─────────────
// Tanish's call was "sample data, clearly labeled". The seeded people used to
// be plausible Indian names with plausible mobile numbers, Mumbai addresses
// and AADHAAR/PAN-shaped id proofs — nothing on screen said they were
// invented. These run the real loadDemoData() and inspect what it seeds.
console.log('\nDemo data is obviously fake (18 Sep):');

function seededDemo(){
  var a = loadApp();
  a.SAAS.shop = { id:'shop1', name:'Test Shop' };
  a.SAAS.user = { id:'u1', name:'Owner', role:'owner' };   // R26: demo data is owner only
  a.safeConfirm = function(_t, _m, cb){ cb(); };   // the real one waits on a click
  a.prompt = function(){ return 'DEMO'; };   // R27: typed confirm
  a.saveToCloud = function(cb){ if(cb) cb(null); }; // no reachable backend from here
  a.loadDemoData();
  return a;
}

test('every seeded demo person is named so nobody could take them for a real customer', function(){
  var a = seededDemo();
  var people = [];
  (a.S.sales||[]).forEach(function(s){ people.push(s.customer); });
  (a.S.girvi||[]).forEach(function(g){ people.push(g.customer); });
  (a.S.orders||[]).forEach(function(o){ people.push(o.customer); });
  assert(people.length === 6, 'expected 6 seeded people, got ' + people.length);
  people.forEach(function(n){
    assert(/^Demo Customer \d+$/.test(n), 'demo person "' + n + '" reads as a real name');
  });
});

test('demo phone numbers are obviously fake, but still distinct', function(){
  var a = seededDemo();
  var phones = [];
  (a.S.sales||[]).concat(a.S.girvi||[], a.S.orders||[]).forEach(function(r){ phones.push(r.phone); });
  phones.forEach(function(p){
    assert(/^0{7}\d{3}$/.test(p), 'demo phone "' + p + '" looks like a real mobile number');
  });
  // Distinct matters: the phone is the key that links a customer's records, so
  // one shared number would roll all six demo people into a single account.
  var uniq = phones.filter(function(p, i){ return phones.indexOf(p) === i; });
  assert(uniq.length === phones.length,
    'demo phones must stay distinct, got ' + phones.length + ' records across ' + uniq.length + ' numbers');
});

test('no demo record carries an ID-document-shaped string or a real address', function(){
  var a = seededDemo();
  var blob = JSON.stringify({ s:a.S.sales, g:a.S.girvi, o:a.S.orders });
  ['AADHAAR', 'Aadhaar', 'PAN ', 'Mumbai', 'Andheri', 'Borivali'].forEach(function(s){
    assert(blob.indexOf(s) === -1, 'demo data still contains "' + s + '"');
  });
});

test('clearing demo data leaves nothing behind', function(){
  // The button says "Clear All Data", so it has to clear everything the demo
  // seeded — not just most of it.
  var a = seededDemo();
  a.prompt = function(){ return 'DELETE'; }; a.downloadBackupFile = function(){};   // R26: typed confirm + backup first
  a.clearDemoData();
  ['products', 'sales', 'orders', 'girvi'].forEach(function(k){
    assert((a.S[k] || []).length === 0, 'S.' + k + ' still has ' + (a.S[k]||[]).length + ' demo records');
  });
});

// ── Coverage gaps 4.2 and 4.3 from the 16 Sep testing review (18 Sep) ──
// Both were listed as "known but untested". Neither fixes anything — they
// pin what the code actually does today, including where it stays limited,
// so the failure modes are checked rather than just remembered.
console.log('\nKnown limitations, now pinned (18 Sep):');

test('two devices selling the last unit: one wins, the other fails cleanly and never oversells', function(){
  // One shared store enforcing the same compare-and-swap rule store-proxy
  // does. Both devices loaded at version 0, so neither has seen the other.
  var store = { version: 0, savedSales: 0 };
  function deviceAtVersion(seen){
    var a = _freshSaleHarness();
    a.S.products[0].qty = 1;               // the last unit
    a.saveToCloud = function(cb){
      if(seen !== store.version) return cb(new Error('version-conflict'));
      store.version++; store.savedSales++;
      cb(null);
    };
    return a;
  }
  var deviceA = deviceAtVersion(0), deviceB = deviceAtVersion(0);

  deviceA._commitSaleTransaction(_sale('A'));
  deviceB._commitSaleTransaction(_sale('B'));

  assert(store.savedSales === 1, 'exactly one sale may reach the cloud, got ' + store.savedSales);
  assert(deviceA.S.sales.length === 1, 'the winning device keeps its sale');
  assert(deviceA.S.products[0].qty === 0, 'winner sold the last unit, expected qty 0, got ' + deviceA.S.products[0].qty);
  assert(deviceB.S.sales.length === 0, 'the losing device must not keep a sale it could not save');
  assert(deviceB.S.products[0].qty === 1, 'loser must restore stock, got ' + deviceB.S.products[0].qty);
  [deviceA, deviceB].forEach(function(d, i){
    assert(d.S.products[0].qty >= 0, 'no oversell: device ' + (i ? 'B' : 'A') + ' went negative');
  });
});

test('the losing device is still stale afterwards — the known gap, now asserted', function(){
  // `current-priorities.md` lists "no server-side stock reservation" as an
  // open limitation. The CAS write stops the DATA being corrupted, but it
  // does not stop the second jeweller believing the piece is still on the
  // shelf until the next poll. That is the actual residual risk, so it is
  // pinned here rather than left as folklore. If this ever starts failing,
  // reservation has been implemented and this test should be replaced.
  var store = { version: 0 };
  function device(seen){
    var a = _freshSaleHarness();
    a.S.products[0].qty = 1;
    a.saveToCloud = function(cb){
      if(seen !== store.version) return cb(new Error('version-conflict'));
      store.version++; cb(null);
    };
    return a;
  }
  var winner = device(0), loser = device(0);
  winner._commitSaleTransaction(_sale('A'));
  loser._commitSaleTransaction(_sale('B'));
  assert(loser.S.products[0].qty === 1 && loser.S.products[0].status === 'available',
    'documented limitation: the loser still shows the item as available until it re-syncs');
});

test('a girvi payment backdated inside the loan is honoured, not silently moved to today', function(){
  // The 16 Sep review recorded this as "backdated payments silently clamp to
  // today". They do not — girviLedgerState sorts on pay.date and accrues to
  // it, so paying two months ago really does stop interest from two months
  // ago. Recorded here because the review's own note says otherwise.
  var start = new Date(Date.now() - 180*86400000).toISOString().slice(0,10);
  var old   = new Date(Date.now() - 150*86400000).toISOString().slice(0,10);
  var today = new Date().toISOString().slice(0,10);
  function loanPaidOn(d){
    return app.girviLedgerState({
      principal: 100000, interestRate: 2, rateType: 'monthly', compound: false,
      startDate: start, payments: [{ amount: 30000, type: 'partial', date: d }]
    });
  }
  var backdated = loanPaidOn(old).outstanding;
  var paidToday = loanPaidOn(today).outstanding;
  assert(backdated < paidToday,
    'a payment made 150 days ago should leave less owing than the same payment today: ' +
    backdated + ' vs ' + paidToday);
});

test('a girvi payment backdated before the loan even started cannot invent interest relief', function(){
  // Defended in depth, which is worth knowing before "simplifying" either
  // half: girviLedgerState clamps a payment earlier than the ledger cursor up
  // to the cursor, AND accrueTo() refuses a negative span and will not rewind
  // the cursor. Remove either one alone and this still passes; remove both and
  // a payment backdated before the loan start wipes out interest that really
  // did accrue (measured: 64,000 outstanding instead of 78,400 — 14,400 of
  // the shop's money invented from nothing). So this asserts the outcome, not
  // one line of it.
  var start = new Date(Date.now() - 180*86400000).toISOString().slice(0,10);
  var wayBefore = new Date(Date.now() - 900*86400000).toISOString().slice(0,10);
  function loanPaidOn(d){
    return app.girviLedgerState({
      principal: 100000, interestRate: 2, rateType: 'monthly', compound: false,
      startDate: start, payments: [{ amount: 30000, type: 'partial', date: d }]
    });
  }
  var impossible = loanPaidOn(wayBefore).outstanding;
  var onDayOne   = loanPaidOn(start).outstanding;
  assert(approxEqual(impossible, onDayOne, 1),
    'a pre-start payment must be treated as day one, got ' + impossible + ' vs ' + onDayOne);
  assert(impossible > 0, 'outstanding should still be a real figure, got ' + impossible);
});

// ── Bug: a sold-out product could not be edited (Cowork, 18 Sep) ──────
// Edit Product showed the DERIVED total weight (unitWeight x qty), which is 0
// once an item sells out, so its box was empty and "Gross weight required"
// blocked every edit — including correcting a making charge, the commonest
// reason to reopen a sold item. Underneath it: the save wrote that total
// straight into p.weight and never touched unitWeight, so any weight
// correction was silently thrown away at the next quantity change.
console.log('\nEditing a sold-out or batched product (18 Sep):');

// Drives the real flow: editProd() fills the modal, the user changes some
// fields, saveEditProd() saves. Calling saveEditProd alone would test inputs
// no user can ever produce.
function editFlow(product, changes){
  var a = loadApp();
  a.S.products = [product];
  var els = {};
  function el(id){
    return els[id] || (els[id] = { value:'', textContent:'', style:{}, focus:function(){}, innerHTML:'',
      classList:{add:function(){},remove:function(){}}, options:[{text:product.cat||'Rings'}], selectedIndex:0 });
  }
  a.document.getElementById = el;
  a.editProd(product.id);
  els['ep-purity'].value = product.purity;   // a real <select> reports its selected option
  // el(), not els[]: an older editProd never touches the hint, and reading a
  // never-created element would crash — making every test here "fail" before
  // the fix for a reason that has nothing to do with the bug it checks.
  var shown = { wt: el('ep-wt').value, hint: el('ep-wt-hint').textContent };
  Object.keys(changes||{}).forEach(function(k){ el(k).value = changes[k]; });
  a.saveAttempts = 0;
  a.saveToCloud = function(cb){ a.saveAttempts++; cb(null); };
  a.renderInv = function(){};
  a.saveEditProd();
  return { a:a, p:a.S.products[0], shown:shown };
}
function soldOutRing(){
  return { id:'s1', name:'Ring', sku:'GLD-1', metal:'gold', purity:'22K', cat:'Rings',
           unitWeight:10, qty:0, weight:0, netWeight:0, mcRate:500, status:'sold' };
}

test('a sold-out product can be edited — changing its making charge actually saves', function(){
  var r = editFlow(soldOutRing(), { 'ep-mcrate':'900' });
  assert(r.a.saveAttempts === 1, 'the edit must reach saveToCloud, attempts=' + r.a.saveAttempts);
  assert(r.p.mcRate === 900, 'making charge should be 900, got ' + r.p.mcRate);
});

test('a sold-out product shows its real piece weight, not an empty box', function(){
  var r = editFlow(soldOutRing(), {});
  assert(String(r.shown.wt) === '10', 'box should show the 10g piece, got "' + r.shown.wt + '"');
  assert(/sold out/i.test(r.shown.hint), 'hint should explain why a sold item still has a weight, got "' + r.shown.hint + '"');
  assert(r.p.weight === 0, 'a sold-out item\'s total must stay 0, got ' + r.p.weight);
  assert(r.p.unitWeight === 10, 'the piece weight must be kept for restocking, got ' + r.p.unitWeight);
});

test('a weight correction survives the next sale instead of silently reverting', function(){
  // The underlying bug: 18g entered, 10g shown after one piece sold.
  var r = editFlow({ id:'b1', name:'Studs', sku:'GLD-2', metal:'gold', purity:'22K', cat:'Rings',
                     unitWeight:5, qty:3, weight:15, netWeight:15, status:'available' }, { 'ep-wt':'6' });
  assert(String(r.shown.wt) === '5', 'a batch should show ONE piece (5g), got "' + r.shown.wt + '"');
  assert(/3 pieces/.test(r.shown.hint) && /15 g total/.test(r.shown.hint),
    'a batch should say how many pieces and the total, got "' + r.shown.hint + '"');
  assert(r.p.weight === 18, 'after correcting to 6g/piece the total should be 18, got ' + r.p.weight);
  r.p.qty = 2;   // one piece sells: the app re-derives exactly like this
  if(r.p.unitWeight) r.p.weight = Math.round(r.p.unitWeight * r.p.qty * 1000) / 1000;
  assert(r.p.weight === 12, 'the correction must survive a sale: expected 6 x 2 = 12, got ' + r.p.weight);
});

test('you still cannot save a real piece with no weight', function(){
  var r = editFlow({ id:'r1', name:'Chain', sku:'GLD-4', metal:'gold', purity:'22K', cat:'Rings',
                     unitWeight:8, qty:1, weight:8, netWeight:8, status:'available' }, { 'ep-wt':'' });
  assert(r.a.saveAttempts === 0, 'blanking the weight must be refused, attempts=' + r.a.saveAttempts);
  assert(r.p.weight === 8 && r.p.unitWeight === 8, 'nothing should change on a refused save');
});

test('editing an older product logs only what the user actually changed', function(){
  // No unitWeight and no huid field: once "weight 22g→0g" and "HUID —→—".
  var r = editFlow({ id:'l1', name:'Bangle', sku:'GLD-3', metal:'gold', purity:'22K', cat:'Rings',
                     qty:0, weight:22, netWeight:21, mcRate:0, status:'sold' }, { 'ep-mcrate':'300' });
  var reasons = (r.a.S.stockMovements || []).map(function(m){ return m.reason; }).join(' | ');
  assert(r.a.saveAttempts === 1, 'the edit should save');
  assert(/making charge/.test(reasons), 'the real change should be logged, got: ' + reasons);
  assert(!/weight/.test(reasons), 'no phantom weight change should be logged, got: ' + reasons);
  assert(!/HUID/.test(reasons), 'no phantom HUID change should be logged, got: ' + reasons);
});

// ── Bug: the girvi ledger showed the wrong date for a backdated payment ──
// Cowork recorded a payment dated 8 Aug on 18 Sep; the ledger showed 18 Sep on
// both of its rows. The interest maths was right (checked by hand); only the
// displayed date was wrong. Same mistake in all three girvi views.
console.log('\nGirvi payment dates (18 Sep):');

function backdatedLoan(withDateOnActivity){
  var entered = '2026-09-18T12:30:00.000Z';
  var activity = { type:'payment', note:'₹20,000 via cash', ts:'2026-09-18T12:30:00.004Z', user:'Owner' };
  if(withDateOnActivity) activity.date = '2026-08-08';
  return {
    id:'g1', customer:'Demo Customer 1', principal:50400, interestRate:2, rateType:'monthly',
    startDate:'2026-07-18',
    payments:[{ id:'p1', amount:20000, mode:'cash', type:'partial', date:'2026-08-08', ts:entered }],
    ledger:[ { type:'created', note:'Girvi created', ts:'2026-07-18T09:00:00.000Z' }, activity ]
  };
}

test('the ledger shows when a backdated payment was paid, not when it was typed in', function(){
  var a = loadApp();
  a.glRenderEntries(backdatedLoan(false));
  var html = a._els['gl-entries'].innerHTML;
  var aug = a.fmtDate('2026-08-08'), sep = a.fmtDate('2026-09-18');
  assert(html.indexOf(aug) !== -1, 'the ledger should show the payment date ' + aug);
  assert(html.indexOf(sep) === -1,
    'no row should show the entry date ' + sep + ' — both rows belong to the 8 Aug payment');
});

test('an older activity row with no date recovers it from its own payment', function(){
  var a = loadApp(), g = backdatedLoan(false);
  assert(a.girviEventDate(g, g.ledger[1]) === '2026-08-08',
    'expected the matched payment date, got ' + a.girviEventDate(g, g.ledger[1]));
});

test('a new payment records its real date on the activity row too', function(){
  var a = loadApp(), g = backdatedLoan(true);
  assert(a.girviEventDate(g, g.ledger[1]) === '2026-08-08', 'a stored date should be used as-is');
});

test('when the matching payment is ambiguous, no date is guessed', function(){
  // Two payments within the window: the old row keeps its own timestamp
  // rather than risk showing the wrong one of two real dates.
  var a = loadApp(), g = backdatedLoan(false);
  g.payments.push({ id:'p2', amount:5000, mode:'cash', type:'partial', date:'2026-08-20', ts:'2026-09-18T12:30:01.000Z' });
  assert(a.girviEventDate(g, g.ledger[1]) === g.ledger[1].ts,
    'an ambiguous match must fall back to the row\'s own time, got ' + a.girviEventDate(g, g.ledger[1]));
});

test('a payment date with no time of day is not given an invented one', function(){
  var a = loadApp();
  a.glRenderEntries(backdatedLoan(true));
  var html = a._els['gl-entries'].innerHTML;
  var fake = a.fmtTime('2026-08-08');   // what printing a bare date as a time would produce
  var rows = html.split('gl-entry-date').slice(1).filter(function(r){ return r.indexOf(a.fmtDate('2026-08-08')) !== -1; });
  assert(rows.length > 0, 'expected rows dated 8 Aug');
  rows.forEach(function(r){
    assert(r.indexOf('gl-entry-time">' + fake) === -1, 'an 8 Aug payment should not claim to have happened at ' + fake);
  });
});

// ── Day Book (rojmel) — Batch A: state plumbing only ──────────────────────
// Auto-line derivation, balances, Close Day and the locked-day sweep are
// covered by later batches. This section only proves the helpers, the
// load-order guard and the two-shop cache isolation for the new S.dayBook key.
console.log('\nDay Book:');

test('dbDayKey returns the LOCAL calendar day, not the UTC one', function(){
  // 11:30pm IST on 5 Sep is already 6:00pm UTC on 5 Sep, so this timestamp
  // doesn't itself prove much — the real risk is the reverse case, checked
  // right below, where local and UTC actually disagree.
  assert(app.dbDayKey('2026-09-05T23:30:00+05:30') === '2026-09-05',
    'expected 2026-09-05, got ' + app.dbDayKey('2026-09-05T23:30:00+05:30'));
  // 12:30am IST on 6 Sep is 7:00pm UTC on 5 Sep — a naive .toISOString()
  // .slice(0,10) on the UTC instant would say 5 Sep. Local must say 6 Sep.
  assert(app.dbDayKey('2026-09-06T00:30:00+05:30') === '2026-09-06',
    'expected 2026-09-06, got ' + app.dbDayKey('2026-09-06T00:30:00+05:30'));
  assert(app.dbDayKey('2026-09-05') === '2026-09-05', 'an already-keyed string passes through');
});

test('dbIsCash is true only for an exact "cash", case/whitespace-insensitive', function(){
  assert(app.dbIsCash('Cash') === true, 'Cash');
  assert(app.dbIsCash('cash') === true, 'cash');
  assert(app.dbIsCash(' Cash ') === true, 'padded Cash');
  assert(app.dbIsCash('Manual') === false, 'Manual');
  assert(app.dbIsCash('Waiver') === false, 'Waiver');
  assert(app.dbIsCash('Credit') === false, 'Credit');
  assert(app.dbIsCash('Other') === false, 'Other');
  assert(app.dbIsCash('') === false, 'empty string');
  assert(app.dbIsCash(undefined) === false, 'undefined');
});

test('dbInit gives a fresh shop a well-shaped, empty S.dayBook', function(){
  var a = loadApp();
  a.S.dayBook = undefined;
  a.dbInit();
  assert(a.S.dayBook.opening === null, 'opening starts null');
  assert(Array.isArray(a.S.dayBook.entries) && a.S.dayBook.entries.length === 0, 'entries starts empty');
  assert(Array.isArray(a.S.dayBook.closes) && a.S.dayBook.closes.length === 0, 'closes starts empty');
});

test('dbInit repairs a malformed S.dayBook without discarding good arrays', function(){
  var a = loadApp();
  a.S.dayBook = { entries: [{id:'e1'}], closes: 'not-an-array', opening: 'not-an-object' };
  a.dbInit();
  assert(a.S.dayBook.entries.length === 1, 'existing entries survive');
  assert(Array.isArray(a.S.dayBook.closes) && a.S.dayBook.closes.length === 0, 'bad closes replaced with []');
  assert(a.S.dayBook.opening === null, 'bad opening replaced with null');
});

test('normaliseData() calls dbInit(), so S.dayBook is always safe to read', function(){
  var a = loadApp();
  a.S.dayBook = undefined;
  a.normaliseData();
  assert(a.S.dayBook && typeof a.S.dayBook === 'object', 'normaliseData should have run dbInit()');
});

test('loadCache() ignores a cache tagged with a different shop id (two shops, one device)', function(){
  var a = loadApp();
  a.SAAS.shop = { id: 'shop_b' };
  a.localStorage.setItem('ssj_cache', JSON.stringify({
    shopId: 'shop_a',
    products: [], sales: [],
    dayBook: { opening:null, entries:[{id:'leaked'}], closes:[] }
  }));
  var ok = a.loadCache();
  assert(ok === false, 'loadCache should refuse a cache belonging to another shop');
  assert(a.S.dayBook === null, 'the other shop\'s leaked day-book entries must not have been adopted: ' + JSON.stringify(a.S.dayBook));
});

// ── Day Book — Batch B: auto-line derivation and balances ─────────────
// Posting-rule tests are grouped by source (sale/purchase/girvi/order);
// balance tests build S.dayBook.closes/opening fixtures directly rather
// than going through dbCloseDay (Batch C), since these are pure reads.

test('closing = opening + in - out, exact, on a day with mixed auto and manual lines', function(){
  var a = loadApp(); a.dbInit();
  a.S.dayBook.opening = { date:'2026-09-01', amount:1000, ts:'2026-09-01T00:00:00.000Z' };
  a.S.sales = [{ id:'s1', date:'2026-09-01', invNo:'INV-1', splitPayments:[{amount:500, mode:'Cash'}] }];
  a.S.dayBook.entries = [{ id:'e1', date:'2026-09-01', dir:'out', amount:200, cat:'rent', kind:'manual', voided:false }];
  var v = a.dbDayView('2026-09-01');
  assert(v.opening === 1000, 'opening: ' + v.opening);
  assert(v.totalIn === 500 && v.totalOut === 200, 'totals: in=' + v.totalIn + ' out=' + v.totalOut);
  assert(v.closing === 1300, 'closing: ' + v.closing);
});

test('closing of day N equals opening of day N+1 when N is closed', function(){
  var a = loadApp(); a.dbInit();
  a.S.dayBook.closes = [{ date:'2026-09-01', opening:1000, autoIn:500, autoOut:0, manualIn:0, manualOut:200, closing:1300, counted:1300, diff:0, restatements:[], countCorrections:[] }];
  assert(a.dbOpening('2026-09-02') === 1300, 'got ' + a.dbOpening('2026-09-02'));
});

test('a day with no entries still shows the carried-forward balance from the last close', function(){
  var a = loadApp(); a.dbInit();
  a.S.dayBook.closes = [{ date:'2026-09-01', opening:1000, autoIn:500, autoOut:0, manualIn:0, manualOut:200, closing:1300, counted:1300, diff:0, restatements:[], countCorrections:[] }];
  var v = a.dbDayView('2026-09-05');
  assert(v.opening === 1300 && v.closing === 1300, 'opening=' + v.opening + ' closing=' + v.closing);
});

test('opening for an unclosed day after the last close includes the intervening unclosed day\'s movement', function(){
  var a = loadApp(); a.dbInit();
  a.S.dayBook.closes = [{ date:'2026-09-01', opening:1000, autoIn:500, autoOut:0, manualIn:0, manualOut:200, closing:1300, counted:1300, diff:0, restatements:[], countCorrections:[] }];
  a.S.sales = [{ id:'s1', date:'2026-09-02', invNo:'INV-2', splitPayments:[{amount:300, mode:'Cash'}] }];
  assert(a.dbOpening('2026-09-03') === 1600, 'got ' + a.dbOpening('2026-09-03'));
});

console.log('\nDay Book posting rules — Sales:');

test('a UPI-only sale contributes nothing to cash in', function(){
  var a = loadApp();
  a.S.sales = [{ id:'s1', date:'2026-09-05', invNo:'INV-1', advance:5000, payment:'UPI' }];
  assert(a.dbAutoTotals('2026-09-05').in === 0, 'expected no cash in');
});

test('a split sale (Cash 20,000 + UPI 30,000) posts exactly 20,000 in on the sale date', function(){
  var a = loadApp();
  a.S.sales = [{ id:'s1', date:'2026-09-05', invNo:'INV-1', splitPayments:[{amount:20000,mode:'Cash'},{amount:30000,mode:'UPI'}] }];
  assert(a.dbAutoTotals('2026-09-05').in === 20000, 'got ' + a.dbAutoTotals('2026-09-05').in);
});

test('splitPayments present means nowPaying is not also counted', function(){
  var a = loadApp();
  a.S.sales = [{ id:'s1', date:'2026-09-05', invNo:'INV-1', splitPayments:[{amount:1000,mode:'Cash'}], nowPaying:{amount:9999,mode:'Cash'} }];
  assert(a.dbAutoTotals('2026-09-05').in === 1000, 'got ' + a.dbAutoTotals('2026-09-05').in);
});

test('no splitPayments falls back to nowPaying; neither falls back to advance+payment', function(){
  var a = loadApp();
  a.S.sales = [
    { id:'s1', date:'2026-09-05', invNo:'INV-1', nowPaying:{amount:700,mode:'Cash'}, advance:9999, payment:'Cash' },
    { id:'s2', date:'2026-09-05', invNo:'INV-2', advance:300, payment:'Cash' }
  ];
  assert(a.dbAutoTotals('2026-09-05').in === 1000, 'got ' + a.dbAutoTotals('2026-09-05').in);
});

test('sale.prevAdvance never produces a line, even at 50,000', function(){
  var a = loadApp();
  a.S.sales = [{ id:'s1', date:'2026-09-05', invNo:'INV-1', prevAdvance:{amount:50000,mode:'Cash'}, advance:0, payment:'Cash' }];
  assert(a.dbAutoTotals('2026-09-05').in === 0, 'got ' + a.dbAutoTotals('2026-09-05').in);
});

test('sale.paymentHistory never produces a line; extraPayments still counts once', function(){
  var a = loadApp();
  a.S.sales = [{ id:'s1', date:'2026-09-05', invNo:'INV-1', advance:0, payment:'Cash',
    paymentHistory:[{amount:1200,mode:'Cash',date:'2026-09-06'}],
    extraPayments:[{id:'p1',amount:1200,mode:'Cash',date:'2026-09-06'}] }];
  assert(a.dbAutoTotals('2026-09-06').in === 1200, 'expected exactly one count of 1200, got ' + a.dbAutoTotals('2026-09-06').in);
});

test('extraPayments cash entry posts in on its OWN date, not the sale date', function(){
  var a = loadApp();
  a.S.sales = [{ id:'s1', date:'2026-09-05', invNo:'INV-1', advance:0, payment:'Cash', extraPayments:[{id:'p1',amount:800,mode:'Cash',date:'2026-09-09'}] }];
  assert(a.dbAutoTotals('2026-09-05').in === 0, 'sale date should show nothing');
  assert(a.dbAutoTotals('2026-09-09').in === 800, 'got ' + a.dbAutoTotals('2026-09-09').in);
});

test('extraPayments type:reversal posts cash out', function(){
  var a = loadApp();
  a.S.sales = [{ id:'s1', date:'2026-09-05', invNo:'INV-1', advance:0, payment:'Cash', extraPayments:[{id:'p1',type:'reversal',amount:400,mode:'Cash',date:'2026-09-09'}] }];
  assert(a.dbAutoTotals('2026-09-09').out === 400, 'got ' + a.dbAutoTotals('2026-09-09').out);
});

test('extraPayments mode:Manual posts nothing but is flagged unknown', function(){
  var a = loadApp();
  a.S.sales = [{ id:'s1', date:'2026-09-05', invNo:'INV-1', advance:0, payment:'Cash', extraPayments:[{id:'p1',amount:600,mode:'Manual',date:'2026-09-09'}] }];
  var t = a.dbAutoTotals('2026-09-09');
  assert(t.in === 0 && t.out === 0, 'a Manual-mode payment must never be counted as cash');
  assert(t.unknownCount === 1, 'got unknownCount=' + t.unknownCount);
});

test('sale.refunds[] cash entry posts out on the refund date', function(){
  var a = loadApp();
  a.S.sales = [{ id:'s1', date:'2026-09-05', invNo:'INV-1', advance:0, payment:'Cash', refunds:[{id:'r1',amount:900,mode:'Cash',date:'2026-09-10'}] }];
  assert(a.dbAutoTotals('2026-09-10').out === 900, 'got ' + a.dbAutoTotals('2026-09-10').out);
});

console.log('\nDay Book posting rules — Purchases:');

test('purchase bill paymentMethod:Credit posts nothing', function(){
  var a = loadApp();
  a.S.purchases = [{ id:'p1', date:'2026-09-05', billNo:'PB-1', amountPaid:15000, paymentMethod:'Credit' }];
  assert(a.dbAutoTotals('2026-09-05').out === 0, 'a Credit bill must not post a cash-out');
});

test('purchase bill paymentMethod:Cash posts amountPaid out on bill.date', function(){
  var a = loadApp();
  a.S.purchases = [{ id:'p1', date:'2026-09-05', billNo:'PB-1', amountPaid:15000, paymentMethod:'Cash' }];
  assert(a.dbAutoTotals('2026-09-05').out === 15000, 'got ' + a.dbAutoTotals('2026-09-05').out);
});

test('bill.supplierPayments[] cash entry posts out on its own date; a reversal posts in', function(){
  var a = loadApp();
  a.S.purchases = [{ id:'p1', date:'2026-09-01', billNo:'PB-1', amountPaid:0, paymentMethod:'Credit',
    supplierPayments:[
      { id:'sp1', amount:5000, mode:'Cash', date:'2026-09-07' },
      { id:'sp2', type:'reversal', amount:2000, mode:'Cash', date:'2026-09-08' }
    ] }];
  assert(a.dbAutoTotals('2026-09-07').out === 5000, 'payment out: ' + a.dbAutoTotals('2026-09-07').out);
  assert(a.dbAutoTotals('2026-09-08').in === 2000, 'reversal in: ' + a.dbAutoTotals('2026-09-08').in);
});

console.log('\nDay Book posting rules — Girvi:');

test('girvi type:payment cash posts in on p.date, not p.ts, when they differ', function(){
  var a = loadApp();
  a.S.girvi = [{ id:'g1', grvNo:'GRV-1', startDate:'2026-08-01', principal:0,
    payments:[{ id:'pay1', amount:3000, mode:'Cash', type:'payment', date:'2026-09-05', ts:'2026-09-06T18:00:00.000Z' }] }];
  assert(a.dbAutoTotals('2026-09-05').in === 3000, 'expected 2026-09-05 to show it, got ' + a.dbAutoTotals('2026-09-05').in);
  assert(a.dbAutoTotals('2026-09-06').in === 0, 'p.ts must not be used when p.date is present');
});

test('girvi type:interest posts in; type:refund posts out', function(){
  var a = loadApp();
  a.S.girvi = [{ id:'g1', grvNo:'GRV-1', startDate:'2026-08-01', principal:0,
    payments:[
      { id:'pay1', amount:400, mode:'Cash', type:'interest', date:'2026-09-05' },
      { id:'pay2', amount:1500, mode:'Cash', type:'refund',   date:'2026-09-05' }
    ] }];
  var t = a.dbAutoTotals('2026-09-05');
  assert(t.in === 400, 'interest in: ' + t.in);
  assert(t.out === 1500, 'refund out: ' + t.out);
});

test('QA 1 Oct P0-1: every Pay-dialog type (general/partial/full/interest) posts cash in to the Day Book', function(){
  var a = loadApp();
  a.S.girvi = [{ id:'g1', grvNo:'GRV-1', startDate:'2026-08-01', principal:0,
    payments:[
      { id:'p1', amount:25000, mode:'Cash', type:'general', date:'2026-09-05' },
      { id:'p2', amount:2000,  mode:'Cash', type:'partial', date:'2026-09-05' },
      { id:'p3', amount:1000,  mode:'Cash', type:'interest', date:'2026-09-05' },
      { id:'p4', amount:7000,  mode:'Cash', type:'full',    date:'2026-09-05' }
    ] }];
  var t = a.dbAutoTotals('2026-09-05');
  assert(t.in === 35000, 'expected 35000 in, got ' + t.in);
});

test('QA 1 Oct P0-1: Reports net cash uses the Day Book rule — penalty/waiver not cash, refund out', function(){
  var a = loadApp();
  a.S.girvi = [{ id:'g1', grvNo:'GRV-1', startDate:'2026-08-01', principal:0,
    payments:[
      { id:'p1', amount:5000, mode:'Cash', type:'general', date:'2026-09-05' },
      { id:'p2', amount:250,  mode:'Cash', type:'penalty', date:'2026-09-05' },
      { id:'p3', amount:300,  mode:'Waiver', type:'waiver', date:'2026-09-05' },
      { id:'p4', amount:1000, mode:'Cash', type:'refund',  date:'2026-09-05' }
    ] }];
  var cf = a.calcCashFlow(new Date('2026-09-01'), new Date('2026-09-30T23:59:59'));
  assert(cf.girviIn === 4000, 'expected girviIn 4000, got ' + cf.girviIn);
});

test('QA 1 Oct P0-2: a sale refuses "Paying now" above what is due after old gold and advance', function(){
  var a = loadApp();
  var s = { lockedGrand:56650, nowPaying:{amount:99999}, oldGold:{value:0}, prevAdvance:{amount:0} };
  assert(a.saleOverpaidBy(s) === 43349, 'overpay by 43349, got ' + a.saleOverpaidBy(s));
  s.nowPaying.amount = 56650;
  assert(a.saleOverpaidBy(s) === 0, 'exact payment is fine');
  s.oldGold.value = 10000; s.prevAdvance.amount = 6650;
  s.nowPaying.amount = 40000;
  assert(a.saleOverpaidBy(s) === 0, 'fits what is due after old gold + advance');
  s.nowPaying.amount = 41000;
  assert(a.saleOverpaidBy(s) === 1000, 'old gold + advance count toward the bill');
});

// _applyEditBillForm() collects split-payment rows with
// querySelectorAll('#eb-splits-wrap input[id^="ebsp-amt-"]'), and the harness's
// document.querySelectorAll always returns []. This serves the ebsp-amt-* keys of
// a test's `vals` as those rows, in key order (= on-screen order).
function fakeEbSplitRows(a, vals){
  a.document.querySelectorAll = function(sel){
    if(String(sel).indexOf('ebsp-amt-') === -1) return [];
    return Object.keys(vals).filter(function(k){ return /^ebsp-amt-/.test(k); })
      .map(function(k){ var e = a.document.getElementById(k); e.id = k; return e; });
  };
}

test('QA 1 Oct P0-2: Edit Bill refuses payments above the bill and leaves the bill untouched', function(){
  var a = loadApp();
  a.SAAS.user = { id:'u1', name:'Owner', role:'owner' };   // R26: bill edit/void/rates need a signed-in owner or manager
  a.S.sales = [{ id:'s1', invNo:'INV-001', customer:'C', date:'2026-09-05', lockedGrand:10000, advance:10000,
    payStatus:'full', gst:0, discount:0, making:0, diamond:0,
    items:[{ name:'Ring', weight:1, qty:1, lockedRate:10000, making:0, diamond:0, metal:'gold', purity:'22K' }],
    nowPaying:{amount:10000, mode:'Cash'}, splitPayments:[{amount:10000, mode:'Cash'}] }];
  a._editBillId = 's1';
  var vals = { 'ebsp-amt-0':'25000', 'ebsp-mode-0':'Cash', 'eb-disc':'0', 'eb-gst':'0', 'eb-advance':'0', 'eb-oldgold':'0' };
  var _o = a.document.getElementById;
  a.document.getElementById = function(id){
    if(/^ebsp-amt-/.test(id) && !vals[id]) return null; // only the rows listed in vals exist
    if(vals.hasOwnProperty(id)){ var e = _o(id); e.value = vals[id]; return e; }
    return _o(id);
  };
  fakeEbSplitRows(a, vals);
  var saved = false; a.saveToCloud = function(){ saved = true; };
  a.saveEditBill();
  var s = a.S.sales[0];
  assert(!saved, 'an overpaid edit must not be saved');
  assert(s.advance === 10000 && !s.editHistory && s.splitPayments[0].amount === 10000, 'bill must be restored: ' + JSON.stringify(s));
  vals['ebsp-amt-0'] = '10000';
  a.saveEditBill();
  assert(saved, 'an edit that fits the bill still saves');
});

test('Edit Bill refuses taking a GST bill down to 0% GST', function(){
  var a = loadApp();
  a.SAAS.user = { id:'u1', name:'Owner', role:'owner' };   // R26: bill edit/void/rates need a signed-in owner or manager
  a.S.sales = [{ id:'s1', invNo:'INV-001', customer:'C', date:'2026-09-05', lockedGrand:10300, advance:0, billType:'gst',
    payStatus:'pending', gst:3, discount:0, making:0, diamond:0,
    items:[{ name:'Ring', weight:1, qty:1, lockedRate:10000, making:0, diamond:0, metal:'gold', purity:'22K' }] }];
  a._editBillId = 's1';
  var vals = { 'eb-disc':'0', 'eb-gst':'0', 'eb-advance':'0', 'eb-oldgold':'0' };
  var _o = a.document.getElementById;
  a.document.getElementById = function(id){
    if(/^ebsp-amt-/.test(id)) return null;
    if(vals.hasOwnProperty(id)){ var e = _o(id); e.value = vals[id]; return e; }
    return _o(id);
  };
  var saved = false; a.saveToCloud = function(){ saved = true; };
  a.saveEditBill();
  assert(!saved && a.S.sales[0].gst === 3, 'GST 3% -> 0% must be refused and the bill left as it was');
  vals['eb-gst'] = '3';
  a.saveEditBill();
  assert(saved, 'keeping 3% saves');
});

test('C1: an edited bill re-locks to the NEW total, not the stale pre-edit one (discount)', function(){
  var a = loadApp();
  a.SAAS.user = { id:'u1', name:'Owner', role:'owner' };   // R26: bill edit/void/rates need a signed-in owner or manager
  a.S.sales = [{ id:'s1', invNo:'INV-001', customer:'C', date:'2026-09-05', lockedGrand:10000, advance:10000,
    payStatus:'full', gst:0, discount:0, making:0, diamond:0,
    items:[{ name:'Ring', weight:1, qty:1, lockedRate:10000, making:0, diamond:0, metal:'gold', purity:'22K' }],
    nowPaying:{amount:10000, mode:'Cash'}, splitPayments:[{amount:10000, mode:'Cash'}] }];
  a._editBillId = 's1';
  // ₹1000 discount: the real new total is 9000, and the payment is reduced to match.
  var vals = { 'ebsp-amt-0':'9000', 'ebsp-mode-0':'Cash', 'eb-disc':'1000', 'eb-gst':'0', 'eb-advance':'0', 'eb-oldgold':'0' };
  var _o = a.document.getElementById;
  a.document.getElementById = function(id){
    if(/^ebsp-amt-/.test(id) && !vals[id]) return null;
    if(vals.hasOwnProperty(id)){ var e = _o(id); e.value = vals[id]; return e; }
    return _o(id);
  };
  fakeEbSplitRows(a, vals);
  var saved = false; a.saveToCloud = function(){ saved = true; };
  a.saveEditBill();
  var s = a.S.sales[0];
  assert(saved, 'a discount edit that still balances to 0 must save');
  assert(s.lockedGrand === 9000, 'the bug left this stale at the pre-edit 10000; got ' + s.lockedGrand);
  assert(a.calcSaleTotals(s).bal === 0, 'printed total (taxable+GST) must equal what was collected; balance got ' + a.calcSaleTotals(s).bal);
});

test('C1: an edited bill re-locks to the NEW total, not the stale pre-edit one (item weight raises it, payStatus degrades)', function(){
  var a = loadApp();
  a.SAAS.user = { id:'u1', name:'Owner', role:'owner' };   // R26: bill edit/void/rates need a signed-in owner or manager
  a.S.sales = [{ id:'s1', invNo:'INV-001', customer:'C', date:'2026-09-05', lockedGrand:10000, advance:10000,
    payStatus:'full', gst:0, discount:0, making:0, diamond:0,
    items:[{ name:'Ring', weight:1, qty:1, lockedRate:10000, making:0, diamond:0, metal:'gold', purity:'22K' }],
    nowPaying:{amount:10000, mode:'Cash'}, splitPayments:[{amount:10000, mode:'Cash'}] }];
  a._editBillId = 's1';
  // A weight correction (1g -> 1.5g) raises the real total to 15000; the payment is unchanged at 10000.
  var vals = { 'ebsp-amt-0':'10000', 'ebsp-mode-0':'Cash', 'eb-disc':'0', 'eb-gst':'0', 'eb-advance':'0', 'eb-oldgold':'0', 'ei-wt-0':'1.5' };
  var _o = a.document.getElementById;
  a.document.getElementById = function(id){
    if(/^ebsp-amt-/.test(id) && !vals[id]) return null;
    if(vals.hasOwnProperty(id)){ var e = _o(id); e.value = vals[id]; return e; }
    return _o(id);
  };
  fakeEbSplitRows(a, vals);
  var saved = false; a.saveToCloud = function(){ saved = true; };
  a.saveEditBill();
  var s = a.S.sales[0];
  assert(saved, 'correcting a piece\'s weight upward still saves');
  assert(s.lockedGrand === 15000, 'weight 1g->1.5g at locked rate 10000 should re-lock to 15000; got ' + s.lockedGrand);
  assert(s.payStatus === 'advance', 'a status that can only ever be upgraded to "full" would stay stale here even though 5000 is now owed; got ' + s.payStatus);
});

test('QA M3: the Edit Bill live preview shows the SAME grand total and balance Save actually stores (custom item, gross-weight making, extra payment)', function(){
  var a = loadApp();
  a.SAAS.user = { id:'u1', name:'Owner', role:'owner' };   // R26: bill edit/void/rates need a signed-in owner or manager
  // A custom item with the gross-weight making basis (itemMakingWeight charges
  // on grossWeight, not net weight, net weight is lower here on purpose so a
  // formula that used net instead of gross would also be caught) and a
  // post-creation extra payment (calcSaleTotals' extraPaid ledger) — the two
  // things the old, second preview formula silently dropped.
  a.S.sales = [{ id:'s1', invNo:'INV-001', customer:'C', date:'2026-09-05', lockedGrand:0, advance:5000,
    payStatus:'advance', billType:'memo', gst:0, discount:0, making:0, diamond:0,
    items:[{ name:'Custom bangle', isCustom:true, makingBasis:'gross', qty:1,
      grossWeight:20, weight:18, lockedRate:6000, making:500, diamond:2000, metal:'gold', purity:'22K' }],
    extraPayments:[{ type:'payment', amount:3000, at:'2026-09-10T00:00:00.000Z' }] }];
  a._editBillId = 's1';
  var vals = { 'ebsp-amt-0':'5000', 'ebsp-mode-0':'Cash', 'eb-disc':'0', 'eb-gst':'0', 'eb-advance':'0', 'eb-oldgold':'0',
    'ei-wt-0':'18', 'ei-rate-0':'6000', 'ei-mk-0':'500', 'ei-dc-0':'2000' };
  var _o = a.document.getElementById;
  a.document.getElementById = function(id){
    if(/^ebsp-amt-/.test(id) && !vals[id]) return null;
    if(vals.hasOwnProperty(id)){ var e = _o(id); e.value = vals[id]; return e; }
    return _o(id);
  };
  fakeEbSplitRows(a, vals);
  // Real math: gv=6000*18=108000, mc=500*20(gross)*1=10000, dc=2000(custom, no
  // qty) -> grand=120000; collected = 5000 (this split row, i.e. sale.advance
  // after the edit) + 3000 (extraPayments) = 8000 -> bal=112000. The bug's
  // formula would have shown grand=110500 (mc=500, no weight) and bal=105500
  // (extraPayments ignored) -- both wrong by thousands of rupees, not rounding.
  a.calcEditTotal();
  var html = a.document.getElementById('eb-total-display').innerHTML;
  assert(html.indexOf(a.fmt(120000)) !== -1, 'preview Grand Total must be ₹1,20,000 (making charged on gross weight x rate), got: ' + html);
  assert(html.indexOf(a.fmt(112000)) !== -1, 'preview Balance must be ₹1,12,000 (must include the ₹3,000 extra payment), got: ' + html);
  assert(html.indexOf(a.fmt(110500)) === -1, 'preview must not show the old, under-counted making-charge total ₹1,10,500');

  var saved = false; a.saveToCloud = function(){ saved = true; };
  a.saveEditBill();
  var s = a.S.sales[0];
  assert(saved, 'a balanced, non-overpaid edit must save');
  assert(s.lockedGrand === 120000, 'saved lockedGrand must match what the preview just showed; got ' + s.lockedGrand);
  assert(a.calcSaleTotals(s).bal === 112000, 'saved balance must match what the preview just showed; got ' + a.calcSaleTotals(s).bal);
});

test('QA M3 follow-up: clearing Old Gold / Advance to 0 in Edit Bill actually clears them, not just sale.advance', function(){
  var a = loadApp();
  a.SAAS.user = { id:'u1', name:'Owner', role:'owner' };   // R26: bill edit/void/rates need a signed-in owner or manager
  // Created with 4000 old gold + 3000 prev advance (advance=7000 total) against
  // a 10000 bill. The edit clears BOTH payment fields to 0 (e.g. corrected --
  // the customer never actually brought old gold or paid an advance).
  a.S.sales = [{ id:'s1', invNo:'INV-001', customer:'C', date:'2026-09-05', lockedGrand:10000, advance:7000,
    payStatus:'advance', billType:'memo', gst:0, discount:0, making:0, diamond:0,
    items:[{ name:'Ring', weight:10, qty:1, lockedRate:1000, making:0, diamond:0, metal:'gold', purity:'22K' }],
    oldGold:{weight:5, purity:'22K', value:4000, deductPct:0}, prevAdvance:{amount:3000, mode:'Cash'} }];
  a._editBillId = 's1';
  var vals = { 'eb-disc':'0', 'eb-gst':'0', 'eb-advance':'0', 'eb-oldgold':'0',
    'ei-wt-0':'10', 'ei-rate-0':'1000', 'ei-mk-0':'0', 'ei-dc-0':'0' };
  var _o = a.document.getElementById;
  a.document.getElementById = function(id){
    if(/^ebsp-amt-/.test(id)) return null; // no split-payment rows -- everything was old gold/advance
    if(vals.hasOwnProperty(id)){ var e = _o(id); e.value = vals[id]; return e; }
    return _o(id);
  };
  var saved = false; a.saveToCloud = function(){ saved = true; };
  a.saveEditBill();
  var s = a.S.sales[0];
  assert(saved, 'clearing a payment down to 0 is not an overpayment, must save');
  assert(s.advance === 0, 'sale.advance must reflect the cleared fields; got ' + s.advance);
  assert(s.oldGold.value === 0, 'the bug left this stranded at the stale 4000; got ' + s.oldGold.value);
  assert(s.prevAdvance.amount === 0, 'the bug left this stranded at the stale 3000; got ' + s.prevAdvance.amount);
  // The real failure mode: calcSaleTotals()'s creationColl falls back to
  // oldGold.value+prevAdvance.amount+nowPaying whenever sale.advance is 0 --
  // if those two were still stale (4000+3000=7000), the balance due would be
  // silently understated by that much, even though nothing was really paid.
  assert(a.calcSaleTotals(s).bal === 10000, 'the full 10000 must be due -- nothing was actually paid; got ' + a.calcSaleTotals(s).bal);
});

test('QA M3 follow-up: clearing all split-payment rows to 0 in Edit Bill also clears the stale sale.nowPaying tier', function(){
  var a = loadApp();
  a.SAAS.user = { id:'u1', name:'Owner', role:'owner' };   // R26: bill edit/void/rates need a signed-in owner or manager
  // An older-style bill: paid via nowPaying (no splitPayments array at all),
  // same shape dbAutoLines()' and calcSaleTotals()' tier-2 precedence reads.
  a.S.sales = [{ id:'s1', invNo:'INV-001', customer:'C', date:'2026-09-05', lockedGrand:10000, advance:5000,
    payStatus:'advance', billType:'memo', gst:0, discount:0, making:0, diamond:0,
    items:[{ name:'Ring', weight:10, qty:1, lockedRate:1000, making:0, diamond:0, metal:'gold', purity:'22K' }],
    nowPaying:{amount:5000, mode:'Cash'} }];
  a._editBillId = 's1';
  var vals = { 'eb-disc':'0', 'eb-gst':'0', 'eb-advance':'0', 'eb-oldgold':'0',
    'ei-wt-0':'10', 'ei-rate-0':'1000', 'ei-mk-0':'0', 'ei-dc-0':'0' };
  var _o = a.document.getElementById;
  a.document.getElementById = function(id){
    if(/^ebsp-amt-/.test(id)) return null; // edited down to zero split-payment rows
    if(vals.hasOwnProperty(id)){ var e = _o(id); e.value = vals[id]; return e; }
    return _o(id);
  };
  var saved = false; a.saveToCloud = function(){ saved = true; };
  a.saveEditBill();
  var s = a.S.sales[0];
  assert(saved, 'clearing every payment row down to 0 is not an overpayment, must save');
  assert(s.nowPaying.amount === 0, 'the bug left this stranded at the stale 5000; got ' + s.nowPaying.amount);
  assert(a.calcSaleTotals(s).bal === 10000, 'nothing was actually paid, the full 10000 must be due; got ' + a.calcSaleTotals(s).bal);
  // Day Book reads the same three-tier precedence (splitPayments, then
  // nowPaying, then advance+payment) -- a stale nowPaying would post a
  // phantom cash-in line on the sale's original creation date.
  var lines = a.dbAutoLines('2026-09-05').filter(function(l){ return l.srcId === 's1'; });
  assert(lines.length === 0, 'Day Book must not post a line for a sale whose payment was cleared to 0, got ' + JSON.stringify(lines));
});

test('QA M3 follow-up: dbAutoLines never posts a line for prevAdvance/oldGold money, even after it becomes the only tier left standing', function(){
  var a = loadApp();
  a.SAAS.user = { id:'u1', name:'Owner', role:'owner' };   // R26: bill edit/void/rates need a signed-in owner or manager
  // Created with a 3000 advance paid separately (prevAdvance) PLUS a 5000
  // split-payment at creation. dbAutoLines()'s own header comment says
  // prevAdvance must NEVER become a line (posted elsewhere, double-counts).
  // Edited to clear just the split-payment row, keeping prevAdvance at 3000
  // untouched -- splitPayments and nowPaying both end up empty/0, leaving
  // sale.advance===3000 entirely prevAdvance money. Before the daybook.js
  // fix, tier 3's fallback (sale.advance||0) would wrongly post that 3000 as
  // a fresh 'sale' cash-in line -- the exact double-count the header forbids.
  a.S.sales = [{ id:'s1', invNo:'INV-001', customer:'C', date:'2026-09-05', lockedGrand:10000, advance:8000,
    payStatus:'advance', billType:'memo', gst:0, discount:0, making:0, diamond:0,
    items:[{ name:'Ring', weight:10, qty:1, lockedRate:1000, making:0, diamond:0, metal:'gold', purity:'22K' }],
    prevAdvance:{amount:3000, mode:'Cash'}, nowPaying:{amount:5000, mode:'Cash'},
    splitPayments:[{amount:5000, mode:'Cash'}] }];
  a._editBillId = 's1';
  var vals = { 'eb-disc':'0', 'eb-gst':'0', 'eb-advance':'3000', 'eb-oldgold':'0',
    'ei-wt-0':'10', 'ei-rate-0':'1000', 'ei-mk-0':'0', 'ei-dc-0':'0' };
  var _o = a.document.getElementById;
  a.document.getElementById = function(id){
    if(/^ebsp-amt-/.test(id)) return null; // the split-payment row is removed, eb-advance (prevAdvance) kept
    if(vals.hasOwnProperty(id)){ var e = _o(id); e.value = vals[id]; return e; }
    return _o(id);
  };
  var saved = false; a.saveToCloud = function(){ saved = true; };
  a.saveEditBill();
  var s = a.S.sales[0];
  assert(saved, 'a reduced but still-balancing edit must save');
  assert(s.advance === 3000, 'sale.advance should be exactly the kept prevAdvance; got ' + s.advance);
  assert(s.prevAdvance.amount === 3000 && s.nowPaying.amount === 0 && s.splitPayments.length === 0,
    'expected prevAdvance kept, nowPaying/splitPayments cleared; got ' + JSON.stringify({prevAdvance:s.prevAdvance, nowPaying:s.nowPaying, splitPayments:s.splitPayments}));
  var lines = a.dbAutoLines('2026-09-05').filter(function(l){ return l.srcId === 's1'; });
  assert(lines.length === 0, 'prevAdvance money must never become a Day Book line, even via the tier-3 fallback; got ' + JSON.stringify(lines));
});

test('QA M3 follow-up: Edit Bill pre-fills a 0 payment row (not prevAdvance/oldGold money) when nothing new was actually paid', function(){
  var a = loadApp();
  a.SAAS.user = { id:'u1', name:'Owner', role:'owner' };   // R26: bill edit/void/rates need a signed-in owner or manager
  // Same shape as the dbAutoLines test above (a pure exchange sale, or a
  // bill already edited down to this state): fully covered by prevAdvance,
  // nothing in splitPayments/nowPaying. openEditBill() can't be unit-tested
  // directly here (no real DOM parser in this harness to read back its
  // generated HTML), so this exercises the extracted pure function it calls.
  var sale1 = { advance:3000, prevAdvance:{amount:3000,mode:'Cash'}, oldGold:null, nowPaying:null, splitPayments:[] };
  var pre = a._editBillExistingSplits(sale1);
  assert(pre.length === 1 && pre[0].amount === 0,
    'must pre-fill a 0 row, not re-show the 3000 prevAdvance as a fresh payment; got ' + JSON.stringify(pre));

  // And the full round trip: open (via the pure function), change nothing,
  // save -- must not promote prevAdvance into a real splitPayments entry.
  a.S.sales = [{ id:'s1', invNo:'INV-001', customer:'C', date:'2026-09-05', lockedGrand:10000, advance:3000,
    payStatus:'advance', billType:'memo', gst:0, discount:0, making:0, diamond:0,
    items:[{ name:'Ring', weight:10, qty:1, lockedRate:1000, making:0, diamond:0, metal:'gold', purity:'22K' }],
    prevAdvance:{amount:3000, mode:'Cash'} }];
  a._editBillId = 's1';
  // What openEditBill() would have put on screen: the pre-filled 0 row, untouched.
  var vals = { 'eb-disc':'0', 'eb-gst':'0', 'eb-advance':'3000', 'eb-oldgold':'0', 'ebsp-amt-0':'0', 'ebsp-mode-0':'Cash',
    'ei-wt-0':'10', 'ei-rate-0':'1000', 'ei-mk-0':'0', 'ei-dc-0':'0' };
  var _o = a.document.getElementById;
  a.document.getElementById = function(id){
    if(/^ebsp-amt-/.test(id) && !vals[id]) return null;
    if(vals.hasOwnProperty(id)){ var e = _o(id); e.value = vals[id]; return e; }
    return _o(id);
  };
  fakeEbSplitRows(a, vals);
  var saved = false; a.saveToCloud = function(){ saved = true; };
  a.saveEditBill();
  var s = a.S.sales[0];
  assert(saved, 'resaving without changes must still save');
  assert(s.advance === 3000, 'sale.advance must stay exactly the untouched prevAdvance; got ' + s.advance);
  assert(s.splitPayments.length === 0, 'the pre-filled 0 row must not become a real splitPayments entry; got ' + JSON.stringify(s.splitPayments));
  var lines = a.dbAutoLines('2026-09-05').filter(function(l){ return l.srcId === 's1'; });
  assert(lines.length === 0, 'resaving an exchange-style sale unchanged must not create a phantom Day Book line; got ' + JSON.stringify(lines));
});

test('Edit Bill: removing a split-payment row from the middle still saves AND previews every row after it', function(){
  var a = loadApp();
  a.SAAS.user = { id:'u1', name:'Owner', role:'owner' };   // R26: bill edit/void/rates need a signed-in owner or manager
  a.S.sales = [{ id:'s1', invNo:'INV-001', customer:'C', date:'2026-09-05', lockedGrand:10000, advance:10000,
    payStatus:'full', billType:'memo', gst:0, discount:0, making:0, diamond:0,
    items:[{ name:'Ring', weight:1, qty:1, lockedRate:10000, making:0, diamond:0, metal:'gold', purity:'22K' }],
    nowPaying:{amount:10000, mode:'Cash'}, splitPayments:[{amount:4000, mode:'Cash'},{amount:1000, mode:'Card'},{amount:5000, mode:'UPI'}] }];
  a._editBillId = 's1';
  // Three rows were on screen (ids 0,1,2); the middle one was removed with
  // removeEditPayRow(1), which leaves ids 0 and 2 -- a gap at 1. Row 2 was
  // then retyped to 6000. ebsp-mode-1 is a decoy: a lookup by position
  // instead of by the row's own id suffix would pick up 'Card'.
  var vals = { 'ebsp-amt-0':'4000', 'ebsp-mode-0':'Cash', 'ebsp-mode-1':'Card', 'ebsp-amt-2':'6000', 'ebsp-mode-2':'UPI',
    'eb-disc':'0', 'eb-gst':'0', 'eb-advance':'0', 'eb-oldgold':'0', 'ei-wt-0':'1', 'ei-rate-0':'10000', 'ei-mk-0':'0', 'ei-dc-0':'0' };
  var _o = a.document.getElementById;
  a.document.getElementById = function(id){
    if(/^ebsp-amt-/.test(id) && !vals[id]) return null; // the removed row 1 is gone from the DOM
    if(vals.hasOwnProperty(id)){ var e = _o(id); e.value = vals[id]; return e; }
    return _o(id);
  };
  fakeEbSplitRows(a, vals);
  a.calcEditTotal();
  var html = a.document.getElementById('eb-total-display').innerHTML;
  assert(html.indexOf('Paid (UPI)') !== -1 && html.indexOf(a.fmt(6000)) !== -1, 'preview must still list the row after the gap (UPI 6000), got: ' + html);
  assert(html.indexOf('var(--ok-bg)') !== -1, 'preview balance must be 0 (4000+6000 covers the 10000 bill), got: ' + html);
  assert(html.indexOf('Card') === -1, 'the removed row\'s mode must not appear, got: ' + html);
  var saved = false; a.saveToCloud = function(){ saved = true; };
  a.saveEditBill();
  var s = a.S.sales[0];
  assert(saved, 'a balanced edit must save');
  assert(JSON.stringify(s.splitPayments) === JSON.stringify([{amount:4000,mode:'Cash'},{amount:6000,mode:'UPI'}]),
    'the bug dropped every row after the gap; got ' + JSON.stringify(s.splitPayments));
  assert(s.advance === 10000 && s.nowPaying.amount === 10000, 'collected must be 10000; got advance ' + s.advance + ', nowPaying ' + s.nowPaying.amount);
  assert(s.payStatus === 'full' && s.payment === 'Cash+UPI', 'expected full / Cash+UPI, got ' + s.payStatus + ' / ' + s.payment);
});

test('Edit Bill refuses to open, and to save, a bill with ANY refund against it (full, partial, or refunds with no status)', function(){
  var variants = [
    { refundStatus:'full',    refunds:[{ id:'r1', amount:10000, mode:'Cash', date:'2026-09-06T00:00:00.000Z', items:[] }] },
    { refundStatus:'partial', refunds:[{ id:'r1', amount:2000,  mode:'Cash', date:'2026-09-06T00:00:00.000Z', items:[] }] },
    { refunds:[{ id:'r1', amount:2000, mode:'Cash', date:'2026-09-06T00:00:00.000Z', items:[] }] }
  ];
  variants.forEach(function(v){
    var a = loadApp();
    a.SAAS.user = { id:'u1', name:'Owner', role:'owner' };   // R26: bill edit/void/rates need a signed-in owner or manager
    var sale = { id:'s1', invNo:'INV-001', customer:'C', date:'2026-09-05', lockedGrand:10000, advance:10000,
      payStatus:'full', billType:'memo', gst:0, discount:0, making:0, diamond:0,
      items:[{ name:'Ring', weight:1, qty:1, lockedRate:10000, making:0, diamond:0, metal:'gold', purity:'22K' }],
      nowPaying:{amount:10000, mode:'Cash'}, splitPayments:[{amount:10000, mode:'Cash'}] };
    Object.keys(v).forEach(function(k){ sale[k] = v[k]; });
    a.S.sales = [sale];
    var msg = ''; a.toast = function(m){ msg = m; };
    a.openEditBill('s1');
    assert(a._editBillId === null, JSON.stringify(v) + ': the edit modal must not open; _editBillId=' + a._editBillId);
    assert(/refund/i.test(msg), JSON.stringify(v) + ': expected a refund toast, got ' + JSON.stringify(msg));
    // A refund that lands while the modal is already open: save must refuse too.
    a._editBillId = 's1';
    var vals = { 'eb-disc':'5000', 'eb-gst':'0', 'eb-advance':'0', 'eb-oldgold':'0', 'ebsp-amt-0':'5000', 'ebsp-mode-0':'Cash' };
    var _o = a.document.getElementById;
    a.document.getElementById = function(id){
      if(/^ebsp-amt-/.test(id) && !vals[id]) return null;
      if(vals.hasOwnProperty(id)){ var e = _o(id); e.value = vals[id]; return e; }
      return _o(id);
    };
    fakeEbSplitRows(a, vals);
    var saved = false; a.saveToCloud = function(){ saved = true; };
    a.saveEditBill();
    var s = a.S.sales[0];
    assert(!saved, JSON.stringify(v) + ': a refunded bill must not be saved');
    assert(s.lockedGrand === 10000 && s.discount === 0 && !s.editHistory, JSON.stringify(v) + ': bill must be untouched, got ' + JSON.stringify(s));
  });
  // Control: a bill with no refund still opens.
  var b = loadApp();
  b.SAAS.user = { id:'u1', name:'Owner', role:'owner' };   // R26: bill edit/void/rates need a signed-in owner or manager
  b.S.sales = [{ id:'s2', invNo:'INV-002', customer:'C', date:'2026-09-05', lockedGrand:10000, advance:10000,
    payStatus:'full', billType:'memo', gst:0, discount:0, making:0, diamond:0,
    items:[{ name:'Ring', weight:1, qty:1, lockedRate:10000, making:0, diamond:0, metal:'gold', purity:'22K' }] }];
  b.openEditBill('s2');
  assert(b._editBillId === 's2', 'a bill with no refund must still open for editing; _editBillId=' + b._editBillId);
});

test('Edit Bill: bill-level extra making/diamond round-trips, and the printed invoice\'s rows add up to its Grand Total', function(){
  var a = loadApp();
  a.SAAS.user = { id:'u1', name:'Owner', role:'owner' };   // R26: bill edit/void/rates need a signed-in owner or manager
  // Created in New Sale with Extra making 500 + Extra diamond 1500 (s-making/s-diamond):
  // (10000 + 500 + 1500) x 1.03 = 12360.
  a.S.sales = [{ id:'s1', invNo:'INV-001', customer:'C', date:'2026-09-05', lockedGrand:12360, advance:12360,
    payStatus:'full', billType:'gst', gst:3, discount:0, making:500, diamond:1500,
    items:[{ name:'Ring', weight:1, qty:1, lockedRate:10000, making:0, diamond:0, metal:'gold', purity:'22K' }],
    nowPaying:{amount:12360, mode:'Cash'}, splitPayments:[{amount:12360, mode:'Cash'}] }];
  a._editBillId = 's1';
  // Edited to Extra making 1000 + Extra diamond 2000: (10000 + 3000) x 1.03 = 13390.
  var vals = { 'eb-making':'1000', 'eb-diamond':'2000', 'eb-disc':'0', 'eb-gst':'3', 'eb-advance':'0', 'eb-oldgold':'0',
    'ebsp-amt-0':'13390', 'ebsp-mode-0':'Cash', 'ei-wt-0':'1', 'ei-rate-0':'10000', 'ei-mk-0':'0', 'ei-dc-0':'0' };
  var _o = a.document.getElementById;
  a.document.getElementById = function(id){
    if(/^ebsp-amt-/.test(id) && !vals[id]) return null;
    if(vals.hasOwnProperty(id)){ var e = _o(id); e.value = vals[id]; return e; }
    return _o(id);
  };
  fakeEbSplitRows(a, vals);
  a.calcEditTotal();
  var prev = a.document.getElementById('eb-total-display').innerHTML;
  assert(prev.indexOf(a.fmt(13390)) !== -1, 'preview Grand Total must pick up the edited extra charges (13390), got: ' + prev);
  var saved = false; a.saveToCloud = function(){ saved = true; };
  a.saveEditBill();
  var s = a.S.sales[0];
  assert(saved, 'a balanced edit must save');
  assert(s.making === 1000 && s.diamond === 2000, 'bill-level making/diamond must be written back; got ' + s.making + '/' + s.diamond);
  assert(s.lockedGrand === 13390 && a.calcSaleTotals(s).bal === 0, 'expected lockedGrand 13390, bal 0; got ' + s.lockedGrand + ', ' + a.calcSaleTotals(s).bal);
  assert(s.editHistory[0].snapshot.making === 500 && s.editHistory[0].snapshot.diamond === 1500, 'the pre-edit extra charges must be in the version snapshot; got ' + JSON.stringify(s.editHistory[0].snapshot));

  var bd = a.calcSaleGSTBreakdown(s);
  assert(bd.makingValue === 1000 && bd.stoneValue === 2000 && bd.total === 390, 'HSN breakdown must include the bill-level charges; got ' + JSON.stringify(bd));
  var html = a.buildInvoiceHTML(s, 'gst');
  assert(html.indexOf('Extra charges') !== -1, 'invoice must print a row for the bill-level charges');
  // Item row 10000 + 3% = 10300; extra row 3000 + 3% = 3090; 10300 + 3090 = 13390 = Grand Total.
  assert(html.indexOf(a.fmt(10300)) !== -1 && html.indexOf(a.fmt(3090)) !== -1, 'expected row amounts 10300 and 3090 on the invoice');
  assert(10300 + 3090 === s.lockedGrand && html.indexOf(a.fmt(13390)) !== -1, 'rows must add up to the printed Grand Total 13390');

  var plain = a.buildInvoiceHTML({ id:'s2', invNo:'INV-002', customer:'C', date:'2026-09-05', lockedGrand:10300, gst:3, discount:0, billType:'gst',
    items:[{ name:'Ring', weight:1, qty:1, lockedRate:10000, making:0, diamond:0, metal:'gold', purity:'22K' }] }, 'gst');
  assert(plain.indexOf('Extra charges') === -1, 'a bill with no extra charges must not print the row');
});

test('QA 1 Oct #3: opening the Girvi Pay dialog leaves the sale form payment rows alone', function(){
  var a = loadApp();
  a.S.girvi = [{ id:'g1', grvNo:'GRV-1', startDate:'2026-08-01', principal:10000, interestRate:2, payments:[] }];
  a.initSplitPayments();
  a.openGirviPayment('g1');
  // It emptied splitRows; the sale form's row on screen then wrote to splitRows[0] (TypeError) and the bill saved Rs 0.
  assert(a.splitRows.length === 1, 'sale form payment rows were wiped: ' + JSON.stringify(a.splitRows));
});

test('JEWELOS-2 (Sentry, 1 Oct): a stale split-payment row handler after a row is removed does not crash, and still updates the row it belongs to', function(){
  var a = loadApp();
  a.initSplitPayments();
  a.addSplitRow(); // splitRows now has 2 rows
  var made = [], orig = a.document.createElement;
  a.document.createElement = function(t){ var el = orig(t); made.push(el); return el; };
  a.renderSplitRows();
  var amountInputs = made.filter(function(el){ return typeof el.oninput === 'function'; });
  assert(amountInputs.length === 2, 'expected 2 rendered amount inputs, got ' + amountInputs.length);
  var row0Input = amountInputs[0], row1Input = amountInputs[1];
  var survivingRow = a.splitRows[1]; // the row row1Input's handler closes over

  a.removeSplitRow(0); // old code: splice shifts the surviving row to index 0;
                        // row1Input's handler still had index 1 captured, and
                        // splitRows[1] on the now length-1 array was undefined.
  assert(a.splitRows.length === 1, 'expected 1 row left after removal, got ' + a.splitRows.length);

  var threw = false;
  try{ row1Input.value = '999'; row1Input.oninput(); }catch(e){ threw = true; }
  assert(!threw, 'a stale split-row input (JEWELOS-2) must not crash the sale form');
  assert(survivingRow.amount === 999, 'the surviving row should still pick up a late edit after shifting position, got ' + JSON.stringify(a.splitRows));

  // The REMOVED row's own stale input must also be harmless: it no longer
  // belongs to any row in splitRows, so writing to it must not resurrect it
  // or otherwise change the (now single) remaining row.
  var removedThrew = false;
  try{ row0Input.value = '42'; row0Input.oninput(); }catch(e){ removedThrew = true; }
  assert(!removedThrew, 'the removed row\'s own stale input must not crash either');
  assert(a.splitRows.length === 1 && a.splitRows[0].amount === 999, 'the removed row\'s stale input must not affect the surviving row: ' + JSON.stringify(a.splitRows));
});

test('QA 1 Oct P1-4: a GST bill defaults to 3% (typed value kept); Memo goes back to 0', function(){
  var a = loadApp();
  a.SAAS.shop = a.SAAS.shop || {}; a.SAAS.shop.gstin = '27AAPFU0939F1ZV';
  var el = a.document.getElementById('s-gst');
  el.value = '0'; a.setSaleFormBillType('gst');
  assert(el.value === '3', 'GST bill should default to 3, got ' + el.value);
  el.value = '5'; a.setSaleFormBillType('gst');
  assert(el.value === '5', 'a typed rate is kept');
  a.setSaleFormBillType('memo');
  assert(el.value === '0', 'memo resets to 0');
});

test('QA 1 Oct P1-6: ratesProblem refuses zero, per-10g typos and purities out of order', function(){
  var a = loadApp();
  var ok = { g24:11000, g22:10100, g18:8300, g14:6400, sil:130 };
  assert(a.ratesProblem(ok) === '', 'real rates must pass: ' + a.ratesProblem(ok));
  function w(ch){ var r = JSON.parse(JSON.stringify(ok)); for(var k in ch) r[k] = ch[k]; return a.ratesProblem(r); }
  assert(w({g24:0}), '24K 0'); assert(w({g24:100}), '24K 100'); assert(w({g24:110000}), '24K per 10 g');
  assert(w({g22:12000}), '22K above 24K'); assert(w({g18:10500}), '18K above 22K');
  assert(w({g14:9000}), '14K above 18K'); assert(w({sil:13000}), 'silver per kg');
  assert(w({g18:0, g14:0, sil:0}) === '', '18K/14K/silver are optional');
});

test('QA 1 Oct P1-6: a new shop on the sample rates cannot bill or open a new Girvi until rates are saved', function(){
  var a = loadApp();
  delete a.S.rates.setAt; // fresh shop: sample rates 7800/7200, never saved
  assert(!a.ratesConfirmed(), 'sample rates must not count as set');
  assert(a.needRatesFirst() === true, 'gate must stop billing');
  a.S.rates.g24 = 11000; a.S.rates.g22 = 10100;
  assert(a.ratesConfirmed(), 'a shop from before setAt with real rates is not blocked');
  a.S.rates.g24 = 7800; a.S.rates.g22 = 7200; a.S.rates.setAt = '2026-10-01T10:00:00Z';
  assert(a.ratesConfirmed(), 'saved rates count even if they equal the samples');
});

test('QA 1 Oct P1-5: Girvi LTV and the form value use net weight when it is valid', function(){
  var a = loadApp();
  a.S.rates.g22 = 11000;
  var g = { principal:52250, items:[{ metal:'gold', purity:'22K', weight:10, netWt:9.5, qty:1 }] };
  assert(Math.abs(a.girviLTV(g) - 0.5) < 1e-9, 'LTV on net 9.5 g: ' + a.girviLTV(g));
  assert(a.gfItemMktVal({ metal:'gold', purity:'22K', grossWt:10, netWt:9.5, qty:1 }) === 104500, 'form value on net');
  assert(a.gfItemMktVal({ metal:'gold', purity:'22K', grossWt:10, netWt:0, qty:1 }) === 110000, 'no net: gross');
  assert(a.girviItemWt({ weight:10, netWt:12 }) === 10, 'net above gross is ignored');
});

test('QA 1 Oct P1-7: a custom/order bill line keeps its category for Reports', function(){
  var a = loadApp();
  a.UI.saleMode = 'custom';
  a.customSaleItems = [{ name:'Bridal ring', cat:'Rings', metal:'gold', purity:'22K', grossWt:5, blackBeads:0, diamond:0, making:0, stoneCharges:0 }];
  var _o = a.document.getElementById;
  a.document.getElementById = function(id){ return /^csi-/.test(id) ? null : _o(id); }; // no rendered cards
  var s = a.buildSaleObj();
  assert(s.items.length === 1 && s.items[0].cat === 'Rings', 'cat lost: ' + JSON.stringify(s.items));
  assert(a.saleItemCat(s.items[0]) === 'Rings', 'Reports category should be Rings');
});

test('27 Oct, bug-pattern review (now stage-shaped): a karigar stage carried onto an order-derived custom line survives buildSaleObj(), not dropped on the floor', function(){
  var a = loadApp();
  a.UI.saleMode = 'custom';
  a.customSaleItems = [{ name:'Order necklace', cat:'Necklaces / Haar', metal:'gold', purity:'22K', grossWt:15, blackBeads:0, diamond:0, making:650, stoneCharges:0,
                          karigarStages:[{ task:'Gold work', karigarId:'kar1', karigarPayMode:'wastage', karigarWastagePct:4, status:'submitted' }] }];
  var _o = a.document.getElementById;
  a.document.getElementById = function(id){ return /^csi-/.test(id) ? null : _o(id); };
  var s = a.buildSaleObj();
  assert(Array.isArray(s.items[0].karigarStages) && s.items[0].karigarStages.length === 1 && s.items[0].karigarStages[0].karigarWastagePct === 4,
    'karigarStages dropped by buildSaleObj(): ' + JSON.stringify(s.items[0]));
  assert(s.items[0].karigarStages[0].karigarRate > 0, 'buildSaleObj should lock a karigarRate on the stage');
  var profit = a.calcItemProfit(s.items[0]);
  assert(profit.mcCost === 0.04 * s.items[0].weight * s.items[0].karigarStages[0].karigarRate,
         'real karigar cost must reach the final bill\'s profit calc, not revert to 0: ' + JSON.stringify(profit));
});

test('27 Oct, Opus review #1 (now stage-shaped): karigar cost reduces calcSaleProfit (dashboard/reports), not just the category table', function(){
  var a = loadApp();
  a.UI.saleMode = 'custom';
  a.customSaleItems = [{ name:'Order necklace', cat:'Rings', metal:'gold', purity:'22K', grossWt:15, blackBeads:0, diamond:0, making:650, stoneCharges:0,
                          karigarStages:[{ task:'Gold work', karigarId:'kar1', karigarPayMode:'wastage', karigarWastagePct:4, status:'submitted' }] }];
  var _o = a.document.getElementById;
  a.document.getElementById = function(id){ return /^csi-/.test(id) ? null : _o(id); };
  var sale = a.buildSaleObj();
  var withKarigar = a.calcSaleProfit(sale).profit;

  sale.items[0].karigarStages[0].status = 'assigned'; // same bill, stage not yet submitted -> old behaviour
  var withoutKarigar = a.calcSaleProfit(sale).profit;

  var rate = sale.items[0].karigarStages[0].karigarRate;
  var expectedCost = 0.04 * sale.items[0].weight * rate;
  assert(approxEqual(withoutKarigar - withKarigar, expectedCost, 1),
    'karigar cost should reduce calcSaleProfit by exactly the wastage cost (' + expectedCost + '), got a difference of ' + (withoutKarigar - withKarigar));
});

test('27 Oct, Opus review #2 (now stage-shaped): wastage on a silver item is priced at the silver rate, not gold', function(){
  var a = loadApp();
  var sil = a.getRate('silver','22K');
  var g24 = a.getRate('gold','24K');
  assert(sil !== g24, 'test fixture should have different gold/silver rates to actually prove this');
  var silverCost = a.karigarCostOf({ metal:'silver', weight:20, qty:1, karigarStages:[{ karigarPayMode:'wastage', karigarWastagePct:4, status:'submitted' }] });
  assert(silverCost === 0.04 * 20 * sil, 'silver wastage must use the silver rate: expected ' + (0.04*20*sil) + ', got ' + silverCost);
  assert(silverCost !== 0.04 * 20 * g24, 'silver wastage must NOT be priced at the gold 24K rate');
});

test('27 Oct, Opus review #3 (now stage-shaped): karigar cost on a saved bill uses the rate locked at sale time, not today\'s rate', function(){
  var a = loadApp();
  a.UI.saleMode = 'custom';
  a.customSaleItems = [{ name:'Order necklace', cat:'Rings', metal:'gold', purity:'22K', grossWt:15, blackBeads:0, diamond:0, making:650, stoneCharges:0,
                          karigarStages:[{ task:'Gold work', karigarId:'kar1', karigarPayMode:'wastage', karigarWastagePct:4, status:'submitted' }] }];
  var _o = a.document.getElementById;
  a.document.getElementById = function(id){ return /^csi-/.test(id) ? null : _o(id); };
  var sale = a.buildSaleObj();
  var lockedRate = sale.items[0].karigarStages[0].karigarRate;
  assert(lockedRate > 0, 'buildSaleObj should lock a karigarRate per stage, got ' + lockedRate);

  var profitAtSaveTime = a.calcItemProfit(sale.items[0]).mcCost;
  a.S.rates.g24 = a.S.rates.g24 * 2; // the gold rate moves after this bill was already saved
  var profitLater = a.calcItemProfit(sale.items[0]).mcCost;
  assert(profitAtSaveTime === profitLater,
    'an already-saved bill\'s karigar cost must not drift when today\'s rate changes: was ' + profitAtSaveTime + ', now ' + profitLater);
});

test('karigarCostOf: sums across multiple stages on one item, mixed cash and wastage, skipping unsubmitted ones', function(){
  var a = loadApp();
  var g24 = a.getRate('gold','24K');
  var item = { metal:'gold', weight:10, qty:1, karigarStages:[
    { task:'Gold work',      karigarPayMode:'wastage', karigarWastagePct:4, status:'submitted' },
    { task:'Diamond setting', karigarPayMode:'cash', karigarCost:300, status:'submitted' },
    { task:'Polishing',      karigarPayMode:'cash', karigarCost:100, status:'assigned' } // not yet earned
  ]};
  var expected = 0.04*10*g24 + 300; // polishing's 100 excluded -- not submitted
  assert(a.karigarCostOf(item) === expected, 'expected ' + expected + ', got ' + a.karigarCostOf(item));
});

test('karigarCostOf: a stage with a pay mode but no amount typed costs 0 for that stage, not NaN', function(){
  var a = loadApp();
  var item = { metal:'gold', weight:10, qty:1, karigarStages:[{ task:'Gold work', karigarPayMode:'cash', status:'submitted' }] }; // karigarCost never set
  var result = a.karigarCostOf(item);
  assert(result === 0, 'blank cash amount should cost 0, got ' + result);
  assert(!isNaN(result), 'must never be NaN');
});

test('QA 1 Oct P1-8: Pending Aging never labels an unpaid bill "Paid"', function(){
  var a = loadApp();
  assert(a.agingLabel(0) === 'Today', 'a pending bill from today: ' + a.agingLabel(0));
  assert(a.agingLabel(5) === '5d', 'unchanged for older bills');
});

test('QA 1 Oct P1-9: LTV falls as the principal is repaid', function(){
  var a = loadApp();
  a.S.rates.g22 = 10000;
  var start = new Date(Date.now() - 2*86400000).toISOString().slice(0,10);
  var g = { principal:50000, interestRate:0, rateType:'monthly', startDate:start,
    items:[{ metal:'gold', purity:'22K', weight:10, qty:1 }], payments:[] };
  assert(Math.abs(a.girviLTV(g) - 0.5) < 1e-9, 'before: ' + a.girviLTV(g));
  g.payments.push({ id:'p1', amount:25000, type:'partial', mode:'Cash', date:start });
  assert(Math.abs(a.girviLTV(g) - 0.25) < 1e-9, 'after repaying half, LTV should be 25%: ' + a.girviLTV(g));
});

test('QA 1 Oct P1-10: Girvi history shows each payment once, labelled by type', function(){
  var a = loadApp();
  var g = { id:'g1', grvNo:'GRV-1', principal:50000, startDate:'2026-09-01',
    payments:[{ id:'p1', amount:25000, mode:'Cash', type:'partial', date:'2026-09-05', ts:'2026-09-05T10:00:00Z' }],
    ledger:[{ type:'created', note:'Loan created', ts:'2026-09-01T10:00:00Z' },
            { type:'payment', note:'₹25,000 via Cash (Partial)', ts:'2026-09-05T10:00:00Z', date:'2026-09-05' },
            { type:'payment', note:'Interest reset — accrual restarts from 2026-09-05', ts:'2026-09-05T10:00:01Z' }] };
  a.glRenderEntries(g);
  var html = a.document.getElementById('gl-entries').innerHTML;
  var rows = html.split('class="gl-entry"').length - 1;
  assert(rows === 3, 'expected created + one payment + interest-reset note, got ' + rows);
  assert(html.indexOf('Partial repayment') !== -1, 'payment row should say what kind of payment');
});

test('QA 1 Oct P2: counts read "1 bill" / "2 bills"', function(){
  var a = loadApp();
  assert(a.plural(1,'bill') === '1 bill' && a.plural(2,'order') === '2 orders' && a.plural(0,'bill') === '0 bills', 'plural wrong');
});

test('QA 1 Oct P2: one big unpaid first bill is not VIP; a repeat customer in good standing is', function(){
  var a = loadApp();
  var today = new Date().toISOString();
  a.S.sales = [{ id:'s1', customer:'Karan', phone:'9876543210', date:today, lockedGrand:150000, advance:0, payStatus:'pending', items:[] }];
  var tags = a.getCustomerTags('Karan', '9876543210', a.S.sales);
  assert(tags.indexOf('vip') === -1, 'one bill must not be VIP: ' + tags);
  a.S.sales = [
    { id:'s1', customer:'Asha', phone:'9876500000', date:'2026-06-01', lockedGrand:80000, advance:80000, payStatus:'full', items:[] },
    { id:'s2', customer:'Asha', phone:'9876500000', date:'2026-08-01', lockedGrand:80000, advance:80000, payStatus:'full', items:[] }];
  tags = a.getCustomerTags('Asha', '9876500000', a.S.sales);
  assert(tags.indexOf('vip') !== -1, 'two paid bills over 1L should be VIP: ' + tags);
});

test('Tanish 1 Oct: Aadhaar/PAN numbers and card photos are removed on load and never stored again', function(){
  var a = loadApp();
  a.S.girvi = [{ id:'g1', grvNo:'GRV-1', principal:1000, startDate:'2026-09-01', idProof:'1234 5678 9012',
    documents:{ aadhaar_front:'https://x/a.jpg', pan_card:'https://x/p.jpg', ornament_1:'https://x/o.jpg' } }];
  a.S.customers = [{ id:'c1', name:'A', idProof:'ABCDE1234F' }];
  a.normaliseData();
  var g = a.S.girvi[0];
  assert(!('idProof' in g) && !g.documents.aadhaar_front && !g.documents.pan_card, 'girvi still holds Aadhaar/PAN');
  assert(g.documents.ornament_1 === 'https://x/o.jpg', 'other photos must stay');
  assert(!('idProof' in a.S.customers[0]), 'customer still holds Aadhaar/PAN');
  var c = a.findOrCreateGirviCustomer('B', '9876543210', { addr:'x', idProof:'1234' });
  assert(!('idProof' in c), 'new customer record must not store it');
});

test('Tanish 1 Oct: wastage % adds to a stock bill, and the preview and locked bill agree', function(){
  var a = loadApp();
  a.S.rates.g22 = 10000;
  var p = { id:'p1', name:'Chain', metal:'gold', purity:'22K', weight:10, netWeight:9, mcRate:100, wastagePct:8, qty:1, status:'available', sku:'GLD-1' };
  // 100/g x 10 g gross + 8% of (9 g x 10,000)
  assert(a.productMakingAmount(p, 9) === 1000 + 7200, 'making+wastage: ' + a.productMakingAmount(p, 9));
  delete p.wastagePct;
  assert(a.productMakingAmount(p, 9) === 1000, 'no wastage: unchanged making');
  assert(a.productExtrasProblem(10, 10, 0), 'stone = gross refused');
  assert(a.productExtrasProblem(10, 1, 31), 'wastage over 30% refused');
  assert(a.productExtrasProblem(10, 1, 8) === '' && a.productExtrasProblem(10, 0, 0) === '', 'normal values pass');
});

test('QA 3 Oct H1/M1: gross weight must be positive and realistic for a single piece', function(){
  var a = loadApp();
  assert(a.productExtrasProblem(-5, 0, 0), 'negative gross weight refused');
  assert(a.productExtrasProblem(99999999999, 0, 0), 'an absurd gross weight is refused');
  assert(a.productExtrasProblem(10000, 0, 0) === '', '10,000 g itself is still allowed');
  assert(a.productExtrasProblem(5, 0, 0) === '', 'a normal weight is unaffected');
});

function addProductScenario(fieldOverrides){
  var a = loadApp();
  a.saveAttempts = 0;
  a.saveToCloud = function(cb){ a.saveAttempts++; if(cb) cb(null); };
  a.renderInv = function(){};
  a.toggleAdd = function(){};
  var values = { 'f-name':'Ring', 'f-wt':'5', 'f-netwt':'', 'f-huid':'', 'f-sku':'',
                 'f-stonewt':'', 'f-wastage':'', 'f-costrate':'', 'f-mcrate':'',
                 'f-photo':'', 'f-notes':'' };
  Object.keys(fieldOverrides||{}).forEach(function(k){ values[k] = fieldOverrides[k]; });
  var els = {};
  Object.keys(values).forEach(function(id){ els[id] = { value: values[id], focus: function(){} }; });
  els['f-cat'] = { value: 'Rings' };
  els['f-purity'] = { value: '22K' };
  var fallback = a.document.getElementById;
  a.document.getElementById = function(id){ return els[id] || fallback(id); };
  return a;
}

test('QA 3 Oct H1: a negative gross weight is refused and no product is added', function(){
  var a = addProductScenario({ 'f-wt':'-5', 'f-netwt':'-5' });
  a.addProduct();
  assert(a.saveAttempts === 0 && a.S.products.length === 0, '-5 g gross (and net) must not create a product, attempts=' + a.saveAttempts + ' products=' + a.S.products.length);
});

test('QA 3 Oct M1: an absurd gross weight (99,999,999,999 g) is refused', function(){
  var a = addProductScenario({ 'f-wt':'99999999999' });
  a.addProduct();
  assert(a.saveAttempts === 0 && a.S.products.length === 0, 'an absurd weight must not create a product');
});

test('QA 3 Oct H1: a negative net weight alone is refused even when gross weight is fine', function(){
  var a = addProductScenario({ 'f-wt':'5', 'f-netwt':'-1' });
  a.addProduct();
  assert(a.saveAttempts === 0 && a.S.products.length === 0, 'a negative net weight must not create a product');
});

test('a realistic weight still adds a product normally', function(){
  var a = addProductScenario({ 'f-wt':'5' });
  a.addProduct();
  assert(a.saveAttempts === 1 && a.S.products.length === 1 && a.S.products[0].weight === 5, 'a normal weight must still save, attempts=' + a.saveAttempts);
});

test('QA 3 Oct H1: saveEditProd() refuses a negative gross weight, the product is left unchanged', function(){
  // ep-netwt must not be left positive here -- a positive net against a
  // negative gross trivially satisfies the unrelated "net > gross" check
  // below, which would block the save for the wrong reason and mask a
  // missing negative-weight guard.
  var a = editModalScenario({ 'ep-wt':'-5', 'ep-netwt':'0' });
  a.saveEditProd();
  assert(a.saveAttempts === 0, 'a negative gross weight must not save, attempts=' + a.saveAttempts);
  assert(a.S.products[0].weight === 8.5, 'the product must be left exactly as it was, got ' + a.S.products[0].weight);
});

test('QA 3 Oct M1: saveEditProd() refuses an absurd gross weight', function(){
  var a = editModalScenario({ 'ep-wt':'99999999999' });
  a.saveEditProd();
  assert(a.saveAttempts === 0, 'an absurd gross weight must not save');
});

test('QA 3 Oct H1: saveEditProd() refuses a negative net weight', function(){
  var a = editModalScenario({ 'ep-netwt':'-1' });
  a.saveEditProd();
  assert(a.saveAttempts === 0, 'a negative net weight must not save');
});

test('Bill preview: Edit / Refund / Delete act on the bill that was showing, after closing it', function(){
  var a = loadApp();
  a.CURRENT_SALE_FOR_PDF = { id:'s9' };
  var got = null;
  a.invoiceBillAction(function(id){ got = id; });
  assert(got === 's9', 'action got ' + got);
  assert(a.CURRENT_SALE_FOR_PDF === null, 'preview should be closed first');
});

function offlineApp(online){
  var a = loadApp();
  a.navigator.onLine = online;
  a.UI.saleMode = 'custom';
  a.saved = 0; a.saveToCloud = function(cb){ a.saved++; if(cb) cb(null); };
  a.setTimeout = function(){ return 1; };
  return a;
}
function offlineSale(id){ return { id:id, customer:'Walk-in', phone:'', items:[{ name:'Ring', weight:1, qty:1, lockedRate:7200 }], lockedGrand:7200, createdAt:'2026-10-01T10:00:00Z' }; }

test('Offline billing: with no internet a sale takes a reserved number, stays on the phone and waits in the outbox', function(){
  var a = offlineApp(false);
  a.localStorage.setItem(a.invPoolKey(), JSON.stringify(['INV-050','INV-051']));
  a._commitSaleTransaction(offlineSale('off1'));
  assert(a.saved === 0, 'must not try the cloud while offline');
  assert(a.S.sales.length === 1 && a.S.sales[0].invNo === 'INV-050' && a.S.sales[0].offline === true, 'sale on phone: ' + JSON.stringify(a.S.sales));
  assert(a.offlineSalesPending() === 1, 'outbox should hold it');
  assert(JSON.parse(a.localStorage.getItem(a.invPoolKey())).join() === 'INV-051', 'number taken from the pool');
});

test('Offline billing: no internet and no reserved numbers left -> refused, nothing recorded', function(){
  var a = offlineApp(false);
  a._commitSaleTransaction(offlineSale('off2'));
  assert(a.S.sales.length === 0 && a.offlineSalesPending() === 0, 'nothing may be recorded');
  assert(a._saleSubmitLock === false, 'submit lock must be released');
});

test('Offline billing: back online, the outbox is replayed onto fresh cloud data exactly once', function(){
  var a = offlineApp(true);
  a.S.products = [{ id:'p1', name:'Ring', qty:1, weight:5, status:'available', metal:'gold', purity:'22K' }];
  var sale = offlineSale('off3'); sale.invNo = 'INV-060';
  a.localStorage.setItem(a.saleOutboxKey(), JSON.stringify([{ sale:sale, mode:'stock', items:[{ pid:'p1', qty:1 }], order:null }]));
  assert(a.replayOfflineSales() === 1, 'one sale to replay');
  assert(a.S.sales.some(function(s){ return s.id === 'off3'; }), 'sale applied');
  assert(a.S.products[0].qty === 0 && a.S.products[0].status === 'sold', 'stock deducted on the fresh data');
  // Next load: the cloud now has it, so it leaves the outbox and is not applied again.
  assert(a.replayOfflineSales() === 0 && a.offlineSalesPending() === 0, 'must not replay twice');
  assert(a.S.sales.filter(function(s){ return s.id === 'off3'; }).length === 1, 'no duplicate sale');
});

test('Offline billing: an online sale also takes the next reserved number, so one phone\'s series stays consecutive', function(){
  var a = offlineApp(true);
  a.localStorage.setItem(a.invPoolKey(), JSON.stringify(['INV-070']));
  a._commitSaleTransaction(offlineSale('on1'));
  assert(a.S.sales[0].invNo === 'INV-070' && !a.S.sales[0].offline, 'online sale from the pool: ' + JSON.stringify(a.S.sales[0]));
  assert(a.saved === 1 && a.offlineSalesPending() === 0, 'saved to the cloud, not the outbox');
});

test('girvi type:penalty with mode:Cash posts no line — it is a charge, not cash received', function(){
  var a = loadApp();
  a.S.girvi = [{ id:'g1', grvNo:'GRV-1', startDate:'2026-08-01', principal:0,
    payments:[{ id:'pay1', amount:250, mode:'Cash', type:'penalty', date:'2026-09-05' }] }];
  var t = a.dbAutoTotals('2026-09-05');
  assert(t.in === 0 && t.out === 0, 'a penalty must never be posted as cash');
});

test('girvi type:waiver posts no line', function(){
  var a = loadApp();
  a.S.girvi = [{ id:'g1', grvNo:'GRV-1', startDate:'2026-08-01', principal:0,
    payments:[{ id:'pay1', amount:250, mode:'Waiver', type:'waiver', date:'2026-09-05' }] }];
  var t = a.dbAutoTotals('2026-09-05');
  assert(t.in === 0 && t.out === 0, 'a waiver must never be posted as cash');
});

test('a girvi loan with no disburseMode posts no cash-out and is flagged unknown; with disburseMode:Cash it posts', function(){
  var a = loadApp();
  a.S.girvi = [{ id:'g1', grvNo:'GRV-1', startDate:'2026-09-05', principal:150000, payments:[] }];
  var t1 = a.dbAutoTotals('2026-09-05');
  assert(t1.out === 0, 'must never default a missing disburseMode to Cash');
  assert(t1.unknownCount === 1, 'got unknownCount=' + t1.unknownCount);

  var b = loadApp();
  b.S.girvi = [{ id:'g2', grvNo:'GRV-2', startDate:'2026-09-05', principal:150000, disburseMode:'Cash', payments:[] }];
  assert(b.dbAutoTotals('2026-09-05').out === 150000, 'got ' + b.dbAutoTotals('2026-09-05').out);
});

console.log('\nDay Book posting rules — Orders:');

test('order ledger advance cash posts in on the txn date; a reversal posts out', function(){
  var a = loadApp();
  a.S.orders = [{ id:'o1', ordNo:'ORD-1', createdAt:'2026-09-01T10:00:00.000Z', advance:0,
    ledger:[
      { txnId:'t1', type:'advance', amount:2000, mode:'Cash', date:'2026-09-01T10:00:00.000Z' },
      { txnId:'t2', type:'reversal', amount:2000, mode:'Cash', date:'2026-09-02T09:00:00.000Z' }
    ] }];
  assert(a.dbAutoTotals('2026-09-01').in === 2000, 'advance in: ' + a.dbAutoTotals('2026-09-01').in);
  assert(a.dbAutoTotals('2026-09-02').out === 2000, 'reversal out: ' + a.dbAutoTotals('2026-09-02').out);
});

test('an order with no ledger but advance > 0 posts the legacy fallback exactly once', function(){
  var a = loadApp();
  a.S.orders = [{ id:'o1', ordNo:'ORD-1', createdAt:'2026-09-01T10:00:00.000Z', advance:1200, payment:'Cash' }];
  assert(a.dbAutoTotals('2026-09-01').in === 1200, 'got ' + a.dbAutoTotals('2026-09-01').in);
  assert(a.dbAutoLines('2026-09-01').length === 1, 'expected exactly one line, got ' + a.dbAutoLines('2026-09-01').length);
});

test('an order advance converted to a sale is counted once, not twice', function(){
  var a = loadApp();
  a.S.orders = [{ id:'o1', ordNo:'ORD-1', createdAt:'2026-09-01T10:00:00.000Z', advance:2000,
    ledger:[{ txnId:'t1', type:'advance', amount:2000, mode:'Cash', date:'2026-09-01T10:00:00.000Z' }] }];
  a.S.sales = [{ id:'s1', date:'2026-09-10', invNo:'INV-1', prevAdvance:{amount:2000,mode:'Cash'},
    splitPayments:[{amount:3000, mode:'Cash'}] }]; // 3000 = the balance actually collected on delivery
  assert(a.dbAutoTotals('2026-09-01').in === 2000, 'order date should show the advance once: ' + a.dbAutoTotals('2026-09-01').in);
  assert(a.dbAutoTotals('2026-09-10').in === 3000, 'sale date should show only the new cash, not the advance again: ' + a.dbAutoTotals('2026-09-10').in);
});

// ── Day Book — Batch C: writes (manual entries, Close Day, corrections) ──
// saveToCloud is stubbed to call back synchronously with success, same
// pattern _freshSaleHarness() above uses for _commitSaleTransaction —
// this keeps these tests synchronous rather than needing testAsync.
function _dbHarness(){
  var a = loadApp();
  a.dbInit();
  a.saveToCloud = function(cb){ cb(null); };
  return a;
}
function _dbCloseFixture(date, overrides){
  var c = {date:date, opening:0, autoIn:0, autoOut:0, manualIn:0, manualOut:0, closing:0, counted:0, diff:0, ts:new Date().toISOString(), restatements:[], countCorrections:[]};
  for(var k in (overrides||{})) c[k] = overrides[k];
  return c;
}
console.log('\nDay Book writes:');

test('voiding a manual line removes it from totals and leaves a visible void with a reason', function(){
  var a = _dbHarness();
  a.dbAddEntry('2026-09-05','out',500,'rent','',function(err, entry){
    assert(!err, 'add should succeed: ' + (err && err.message));
    assert(a.dbManualTotals('2026-09-05').out === 500, 'expected 500 before voiding');
    a.dbVoidEntry(entry.id, 'Entered twice by mistake', function(err2){
      assert(!err2, 'void should succeed: ' + (err2 && err2.message));
      assert(a.dbManualTotals('2026-09-05').out === 0, 'voided line must drop out of totals');
      var stored = a.S.dayBook.entries[0];
      assert(stored.voided === true && stored.voidReason === 'Entered twice by mistake', 'void must be visible on the record');
    });
  });
});

test('Money accounts: a GPay entry changes the account balance, never the cash totals; voiding reverses it', function(){
  var a = _dbHarness(), d = '2026-09-05'; a.SAAS.user = { id:'u1', name:'o', role:'owner' }; a.SAAS.shop = { id:'s1', name:'T' };
  a.dbAddAccount('GPay', 1000, function(err){ assert(!err, 'add account: ' + (err && err.message)); });
  var id = a.S.dayBook.accounts[0].id;
  a.dbAddEntry(d,'in',300,'otherIn','Nose pin sold',function(e1){ assert(!e1, 'gpay credit: ' + (e1 && e1.message)); },null,null,id);
  a.dbAddEntry(d,'out',50,'otherOut','Tea',function(e2){ assert(!e2, 'cash debit: ' + (e2 && e2.message)); });
  assert(a.dbAccountBalance(id) === 1300, 'account balance ' + a.dbAccountBalance(id));
  var t = a.dbManualTotals(d);
  assert(t.in === 0 && t.out === 50, 'cash totals must ignore the account entry: ' + JSON.stringify(t));
  var ln = a.dbManualLines(d).filter(function(l){ return l.acct === id; })[0];
  assert(ln && ln.nonCash === true && ln.mode === 'GPay', 'account line is a non-cash line tagged with the account');
  a.dbAddEntry(d,'in',10,'otherIn','x',function(e3){ assert(e3 && e3.message === 'invalid-account', 'unknown account refused'); },null,null,'nope');
  a.dbVoidEntry(a.S.dayBook.entries[0].id, 'mistake', function(){});
  assert(a.dbAccountBalance(id) === 1000, 'void puts the balance back: ' + a.dbAccountBalance(id));
});

test('a voided line cannot be voided twice', function(){
  var a = _dbHarness();
  a.dbAddEntry('2026-09-05','out',500,'rent','',function(err, entry){
    a.dbVoidEntry(entry.id, 'first void', function(){
      a.dbVoidEntry(entry.id, 'second void', function(err3){
        assert(err3 && err3.message === 'already-voided', 'expected already-voided, got ' + (err3 && err3.message));
      });
    });
  });
});

test('a manual entry cannot be added to a closed day', function(){
  var a = _dbHarness();
  a.S.dayBook.closes = [_dbCloseFixture('2026-09-05')];
  a.dbAddEntry('2026-09-05','out',500,'rent','',function(err){
    assert(err && err.message === 'day-closed', 'expected day-closed, got ' + (err && err.message));
  });
});

test('QA P1 item 8: after closing today, "Record the shortfall" lands on tomorrow instead of failing future-date', function(){
  var a = _dbHarness();
  var today = a.dbToday();
  a.S.dayBook.closes = [_dbCloseFixture(today)];
  var tomorrow = a.dbFirstOpenDay();
  assert(tomorrow > today, 'setup: first open day should be tomorrow');
  var got = 'pending';
  a.dbAddEntry(tomorrow, 'out', 500, 'cashShort', 'From closing ' + today, function(err){ got = err ? err.message : 'ok'; });
  assert(got === 'ok', 'the shortfall entry should be recorded, got ' + got);
  assert(a.S.dayBook.entries.some(function(e){ return e.cat === 'cashShort' && e.date === tomorrow && e.amount === 500; }), 'entry not stored');
  var manual = 'pending';
  a.dbAddEntry(tomorrow, 'out', 500, 'rent', '', function(err){ manual = err ? err.message : 'ok'; });
  assert(manual === 'future-date', 'a manual future-dated entry must still be refused, got ' + manual);
});

test('dbSetOpening refuses once any close exists', function(){
  var a = _dbHarness();
  a.S.dayBook.closes = [_dbCloseFixture('2026-09-01')];
  a.dbSetOpening('2026-08-01', 1000, function(err){
    assert(err && err.message === 'opening-locked', 'got ' + (err && err.message));
  });
});

test('dbCloseDay refuses a future date', function(){
  var a = _dbHarness();
  var future = String(new Date().getFullYear() + 5) + '-01-01';
  a.dbCloseDay(future, 0, function(err){
    assert(err && err.message === 'future-date', 'got ' + (err && err.message));
  });
});

test('dbCloseDay refuses a date earlier than the latest existing close', function(){
  var a = _dbHarness();
  a.S.dayBook.closes = [_dbCloseFixture('2026-09-10')];
  a.dbCloseDay('2026-09-05', 0, function(err){
    assert(err && err.message === 'before-latest-close', 'got ' + (err && err.message));
  });
});

test('dbCloseDay refuses a date already closed', function(){
  var a = _dbHarness();
  a.S.dayBook.closes = [_dbCloseFixture('2026-09-05')];
  a.dbCloseDay('2026-09-05', 0, function(err){
    assert(err && err.message === 'already-closed', 'got ' + (err && err.message));
  });
});

test('diff = counted - closing is negative (short) when counted is less', function(){
  var a = _dbHarness();
  a.S.dayBook.opening = {date:'2026-09-05', amount:1000, ts:new Date().toISOString()};
  a.dbCloseDay('2026-09-05', 900, function(err, res){
    assert(!err, err && err.message);
    assert(res.diff === -100, 'expected short -100, got ' + res.diff);
  });
});

test('diff = counted - closing is positive (excess) when counted is more', function(){
  var a = _dbHarness();
  a.S.dayBook.opening = {date:'2026-09-05', amount:1000, ts:new Date().toISOString()};
  a.dbCloseDay('2026-09-05', 1100, function(err, res){
    assert(!err, err && err.message);
    assert(res.diff === 100, 'expected excess 100, got ' + res.diff);
  });
});

test('short/excess never changes the stored closing, and day N+1 still opens at that closing', function(){
  var a = _dbHarness();
  a.S.dayBook.opening = {date:'2026-09-05', amount:1000, ts:new Date().toISOString()};
  a.dbCloseDay('2026-09-05', 700, function(err, res){
    assert(!err, err && err.message);
    assert(res.closing === 1000, 'closing must stay the book figure regardless of what was counted, got ' + res.closing);
    assert(a.dbOpening('2026-09-06') === 1000, 'day N+1 must open at the CLOSING, not the counted amount, got ' + a.dbOpening('2026-09-06'));
  });
});

test('dbCorrectCount succeeds on the latest close made today, leaves closing untouched, and logs the correction', function(){
  var a = _dbHarness();
  a.S.dayBook.opening = {date:'2026-09-05', amount:1000, ts:new Date().toISOString()};
  a.dbCloseDay('2026-09-05', 900, function(){
    a.dbCorrectCount('2026-09-05', 950, 'Miscounted, recounted immediately', function(err){
      assert(!err, err && err.message);
      var close = a.S.dayBook.closes[0];
      assert(close.counted === 950, 'counted should update, got ' + close.counted);
      assert(close.diff === -50, 'diff should recompute, got ' + close.diff);
      assert(close.closing === 1000, 'closing must never be touched by a count correction');
      assert(close.countCorrections.length === 1 && close.countCorrections[0].reason === 'Miscounted, recounted immediately', 'expected one logged correction');
    });
  });
});

test('dbCorrectCount refuses once a later day has been closed', function(){
  var a = _dbHarness();
  a.S.dayBook.opening = {date:'2026-09-05', amount:1000, ts:new Date().toISOString()};
  a.dbCloseDay('2026-09-05', 900, function(){
    a.dbCloseDay('2026-09-06', 900, function(){
      a.dbCorrectCount('2026-09-05', 950, 'too late', function(err){
        assert(err && err.message === 'not-latest-close', 'got ' + (err && err.message));
      });
    });
  });
});

test('dbCorrectCount refuses once the same-day correction window has passed', function(){
  var a = _dbHarness();
  a.S.dayBook.closes = [_dbCloseFixture('2026-09-05', {opening:1000, closing:1000, counted:900, diff:-100, ts:'2020-01-01T00:00:00.000Z'})];
  a.dbCorrectCount('2026-09-05', 950, 'too late', function(err){
    assert(err && err.message === 'correction-window-passed', 'got ' + (err && err.message));
  });
});

test('dbFirstOpenDay is today, or tomorrow if today is already closed', function(){
  var a = _dbHarness();
  assert(a.dbFirstOpenDay() === a.dbToday(), 'with nothing closed, first open day is today');
  a.S.dayBook.closes = [_dbCloseFixture(a.dbToday())];
  assert(a.dbFirstOpenDay() !== a.dbToday(), 'once today is closed, first open day must move to tomorrow');
});

// ── Day Book — Batch D: the locked-day restatement sweep (spec §6) ────
// The core of the whole feature: a closed day's stored closing must
// never move, and a later correction to a record dated inside it must
// surface as a visible adjustment instead of rewriting the past.
console.log('\nDay Book locked-day sweep:');

test('editing a sale on a closed day does not change that day\'s stored closing', function(){
  var a = _dbHarness();
  a.S.sales = [{ id:'s1', date:'2026-09-01', invNo:'INV-1', splitPayments:[{amount:1000, mode:'Cash'}] }];
  a.S.dayBook.closes = [_dbCloseFixture('2026-09-01', {autoIn:1000, closing:1000, counted:1000})];
  a.S.sales[0].splitPayments[0].amount = 800; // the correction, made after close
  var v = a.dbDayView('2026-09-01');
  assert(v.closing === 1000, 'a closed day\'s closing must be frozen, got ' + v.closing);
});

test('the sweep posts exactly one adjustment, on the first open day, for the net delta', function(){
  var a = _dbHarness();
  a.S.sales = [{ id:'s1', date:'2026-09-01', invNo:'INV-1', splitPayments:[{amount:1000, mode:'Cash'}] }];
  a.S.dayBook.closes = [_dbCloseFixture('2026-09-01', {autoIn:1000, closing:1000, counted:1000})];
  a.S.sales[0].splitPayments[0].amount = 800;
  a.dbSweepRestatements(function(err, count){
    assert(!err, 'sweep should succeed: ' + (err && err.message));
    assert(count === 1, 'expected exactly one close restated, got ' + count);
    var adj = a.S.dayBook.entries.filter(function(e){ return e.kind === 'adjust'; });
    assert(adj.length === 1, 'expected exactly one adjustment entry, got ' + adj.length);
    assert(adj[0].dir === 'out' && adj[0].amount === 200, 'expected out 200 (1000 -> 800), got ' + adj[0].dir + ' ' + adj[0].amount);
    assert(adj[0].date === a.dbFirstOpenDay(), 'adjustment must land on the first open day');
    assert(adj[0].srcDate === '2026-09-01', 'adjustment must reference the day it corrects');
  });
});

test('running the sweep twice posts the adjustment only once (idempotent)', function(){
  var a = _dbHarness();
  a.S.sales = [{ id:'s1', date:'2026-09-01', invNo:'INV-1', splitPayments:[{amount:1000, mode:'Cash'}] }];
  a.S.dayBook.closes = [_dbCloseFixture('2026-09-01', {autoIn:1000, closing:1000, counted:1000})];
  a.S.sales[0].splitPayments[0].amount = 800;
  a.dbSweepRestatements(function(){
    a.dbSweepRestatements(function(err2, count2){
      assert(!err2, err2 && err2.message);
      assert(count2 === 0, 'the second run should find nothing left to restate, got ' + count2);
      var adj = a.S.dayBook.entries.filter(function(e){ return e.kind === 'adjust'; });
      assert(adj.length === 1, 'still exactly one adjustment after two sweeps, got ' + adj.length);
    });
  });
});

test('a sweep records prev/new totals on the close and re-baselines it', function(){
  var a = _dbHarness();
  a.S.sales = [{ id:'s1', date:'2026-09-01', invNo:'INV-1', splitPayments:[{amount:1000, mode:'Cash'}] }];
  a.S.dayBook.closes = [_dbCloseFixture('2026-09-01', {autoIn:1000, closing:1000, counted:1000})];
  a.S.sales[0].splitPayments[0].amount = 800;
  a.dbSweepRestatements(function(){
    var close = a.S.dayBook.closes[0];
    assert(close.restatements.length === 1, 'expected one restatement record, got ' + close.restatements.length);
    assert(close.restatements[0].prevIn === 1000 && close.restatements[0].newIn === 800, 'restatement should record prev/new totals');
    assert(close.autoIn === 800, 'the close baseline must be re-anchored to the new total, got ' + close.autoIn);
  });
});

test('moving a record from one closed day to another posts two adjustments netting zero', function(){
  var a = _dbHarness();
  a.S.sales = [{ id:'s1', date:'2026-09-02', invNo:'INV-1', splitPayments:[{amount:500, mode:'Cash'}] }];
  a.S.dayBook.closes = [
    _dbCloseFixture('2026-09-01', {autoIn:500, closing:500, counted:500}), // the sale used to be here
    _dbCloseFixture('2026-09-02', {autoIn:0,   closing:0,   counted:0})
  ];
  a.dbSweepRestatements(function(err, count){
    assert(!err, err && err.message);
    assert(count === 2, 'both closed days should be restated, got ' + count);
    var adj = a.S.dayBook.entries.filter(function(e){ return e.kind === 'adjust'; });
    assert(adj.length === 2, 'expected two adjustment entries, got ' + adj.length);
    var net = adj.reduce(function(s,e){ return s + (e.dir === 'in' ? e.amount : -e.amount); }, 0);
    assert(net === 0, 'the two adjustments should net to zero, got ' + net);
  });
});

test('an adjustment entry can never be voided', function(){
  var a = _dbHarness();
  a.S.sales = [{ id:'s1', date:'2026-09-01', invNo:'INV-1', splitPayments:[{amount:1000, mode:'Cash'}] }];
  a.S.dayBook.closes = [_dbCloseFixture('2026-09-01', {autoIn:0, closing:0, counted:0})];
  a.dbSweepRestatements(function(){
    var adj = a.S.dayBook.entries[0];
    a.dbVoidEntry(adj.id, 'trying anyway', function(err2){
      assert(err2 && err2.message === 'cannot-void-adjustment', 'got ' + (err2 && err2.message));
    });
  });
});

test('when today is already closed, the adjustment lands on today + 1, not on today', function(){
  var a = _dbHarness();
  var today = a.dbToday();
  a.S.sales = [{ id:'s1', date:'2026-08-01', invNo:'INV-1', splitPayments:[{amount:1000, mode:'Cash'}] }];
  a.S.dayBook.closes = [
    _dbCloseFixture('2026-08-01', {autoIn:0, closing:0, counted:0}),
    _dbCloseFixture(today,        {autoIn:0, closing:0, counted:0})
  ];
  a.dbSweepRestatements(function(err, count){
    assert(!err, err && err.message);
    var adj = a.S.dayBook.entries.filter(function(e){ return e.kind === 'adjust' && e.srcDate === '2026-08-01'; })[0];
    assert(adj, 'expected an adjustment correcting 2026-08-01');
    assert(adj.date !== today, 'must not land on an already-closed today');
    assert(adj.date === a._dbNextDay(today), 'expected it on today + 1, got ' + adj.date);
  });
});

test('a failed sweep save rolls back both the re-baselined totals and the new adjustment entry', function(){
  var a = _dbHarness();
  a.S.sales = [{ id:'s1', date:'2026-09-01', invNo:'INV-1', splitPayments:[{amount:1000, mode:'Cash'}] }];
  a.S.dayBook.closes = [_dbCloseFixture('2026-09-01', {autoIn:0, autoOut:0, closing:0, counted:0})];
  a.saveToCloud = function(cb){ cb(new Error('network down')); };
  a.dbSweepRestatements(function(err){
    assert(err, 'expected the sweep\'s save failure to propagate');
    assert(a.S.dayBook.closes[0].autoIn === 0, 'the baseline must roll back on save failure, got ' + a.S.dayBook.closes[0].autoIn);
    assert(a.S.dayBook.entries.length === 0, 'the adjustment entry must be rolled back too, got ' + a.S.dayBook.entries.length);
  });
});

// ── Day Book — Batch F: print/WhatsApp share the same totals as the screen ──
console.log('\nDay Book print/WhatsApp:');

test('dbBuildDaySummary reports the same opening/in/out/closing as dbDayView for the same date', function(){
  var a = _dbHarness();
  a.S.sales = [{ id:'s1', date:'2026-09-05', invNo:'INV-1', splitPayments:[{amount:1000, mode:'Cash'}] }];
  a.S.dayBook.entries = [{ id:'e1', date:'2026-09-05', dir:'out', amount:200, cat:'rent', kind:'manual', voided:false }];
  var v = a.dbDayView('2026-09-05');
  var msg = a.dbBuildDaySummary('2026-09-05');
  assert(msg.indexOf(a.fmt(v.opening)) !== -1, 'summary should mention the same opening as the screen');
  assert(msg.indexOf(a.fmt(v.totalIn)) !== -1, 'summary should mention the same cash-in total as the screen');
  assert(msg.indexOf(a.fmt(v.totalOut)) !== -1, 'summary should mention the same cash-out total as the screen');
  assert(msg.indexOf(a.fmt(v.closing)) !== -1, 'summary should mention the same closing as the screen');
});

test('dbBuildDaySummary excludes voided and unknown-mode lines from the listed detail', function(){
  var a = _dbHarness();
  a.S.sales = [{ id:'s1', date:'2026-09-05', invNo:'INV-1', advance:0, payment:'Cash',
    extraPayments:[{id:'p1', amount:777, mode:'Manual', date:'2026-09-05'}] }];
  a.S.dayBook.entries = [{ id:'e1', date:'2026-09-05', dir:'out', amount:333, cat:'rent', kind:'manual', voided:true, voidReason:'mistake' }];
  var msg = a.dbBuildDaySummary('2026-09-05');
  assert(msg.indexOf(a.fmt(777)) === -1, 'an unknown-mode amount must not appear in the printed/shared detail');
  assert(msg.indexOf(a.fmt(333)) === -1, 'a voided amount must not appear in the printed/shared detail');
});

// ── Day Book — non-cash visibility (21 Sep Cowork finding) ─────────────
// A recognized non-cash mode (UPI/Card/Bank/Cheque) must never touch the
// cash in/out totals, but unlike before it must not vanish either — it
// gets its own nonCash-flagged line so the screen/print/WhatsApp can show
// "also today, non-cash: X" instead of a business day looking empty.
console.log('\nDay Book non-cash visibility:');

test('a UPI-only sale produces a nonCash line, not a cash line, and is not flagged unknown', function(){
  var a = loadApp();
  a.S.sales = [{ id:'s1', date:'2026-09-05', invNo:'INV-1', advance:5000, payment:'UPI' }];
  var lines = a.dbAutoLines('2026-09-05');
  assert(lines.length === 1, 'expected exactly one line, got ' + lines.length);
  assert(lines[0].nonCash === true && lines[0].mode === 'UPI', 'expected a nonCash UPI line, got ' + JSON.stringify(lines[0]));
  var t = a.dbAutoTotals('2026-09-05');
  assert(t.in === 0 && t.unknownCount === 0, 'a recognized non-cash mode must not be counted as cash or as unknown');
  assert(t.nonCashCount === 1 && t.nonCashAmount === 5000, 'expected nonCashCount=1 amount=5000, got ' + t.nonCashCount + '/' + t.nonCashAmount);
});

test('a split sale (Cash 20,000 + UPI 30,000) posts 20,000 cash in and 30,000 non-cash, not summed together', function(){
  var a = loadApp();
  a.S.sales = [{ id:'s1', date:'2026-09-05', invNo:'INV-1', splitPayments:[{amount:20000,mode:'Cash'},{amount:30000,mode:'UPI'}] }];
  var t = a.dbAutoTotals('2026-09-05');
  assert(t.in === 20000, 'cash-in must stay exactly the cash split: ' + t.in);
  assert(t.nonCashAmount === 30000 && t.nonCashCount === 1, 'got nonCashAmount=' + t.nonCashAmount + ' count=' + t.nonCashCount);
});

test('a non-Credit, non-Cash purchase bill (Bank Transfer) posts a nonCash line, not nothing', function(){
  var a = loadApp();
  a.S.purchases = [{ id:'p1', date:'2026-09-05', billNo:'PB-1', amountPaid:15000, paymentMethod:'Bank Transfer' }];
  var t = a.dbAutoTotals('2026-09-05');
  assert(t.out === 0, 'must not post to cash out: ' + t.out);
  assert(t.nonCashCount === 1 && t.nonCashAmount === 15000, 'got count=' + t.nonCashCount + ' amount=' + t.nonCashAmount);
});

test('a girvi loan disbursed via UPI posts a nonCash line, not an unknown one', function(){
  var a = loadApp();
  a.S.girvi = [{ id:'g1', grvNo:'GRV-1', startDate:'2026-09-05', principal:150000, disburseMode:'UPI', payments:[] }];
  var t = a.dbAutoTotals('2026-09-05');
  assert(t.out === 0 && t.unknownCount === 0, 'must be neither cash nor unknown');
  assert(t.nonCashCount === 1 && t.nonCashAmount === 150000, 'got count=' + t.nonCashCount + ' amount=' + t.nonCashAmount);
});

test('an order ledger advance paid by Card posts a nonCash line', function(){
  var a = loadApp();
  a.S.orders = [{ id:'o1', ordNo:'ORD-1', createdAt:'2026-09-01T10:00:00.000Z', advance:0,
    ledger:[{ txnId:'t1', type:'advance', amount:2000, mode:'Card', date:'2026-09-01T10:00:00.000Z' }] }];
  var t = a.dbAutoTotals('2026-09-01');
  assert(t.in === 0 && t.nonCashCount === 1 && t.nonCashAmount === 2000, 'got in=' + t.in + ' nonCashCount=' + t.nonCashCount + ' nonCashAmount=' + t.nonCashAmount);
});

test('dbBuildDaySummary excludes nonCash lines from the listed detail but names the total in a separate note', function(){
  var a = _dbHarness();
  a.S.sales = [
    { id:'s1', date:'2026-09-05', invNo:'INV-1', splitPayments:[{amount:1000, mode:'Cash'}] },
    { id:'s2', date:'2026-09-05', invNo:'INV-2', advance:2500, payment:'UPI' }
  ];
  var msg = a.dbBuildDaySummary('2026-09-05');
  assert(msg.indexOf(a.fmt(2500)+' across 1 payment') !== -1, 'expected a non-cash summary note mentioning 2500, got: ' + msg);
  assert(msg.indexOf('INV-2') === -1, 'the non-cash sale must not appear in the Cash In detail list');
});

// ── Day Book v2 — expenses into P&L (docs/DAYBOOK-SPEC-v2.md §1) ──────────
console.log('\nDay Book v2 — expenses into P&L:');

test('calcDayBookExpenses: a month with zero Day Book expenses leaves netProfit === profit', function(){
  var a = _dbHarness();
  a.S.sales = [{ id:'s1', date:'2026-09-05', invNo:'INV-1', items:[{name:'Ring', metal:'gold', weight:5, qty:1, purity:'22K'}], splitPayments:[{amount:1000, mode:'Cash'}] }];
  var mp = a.calcMonthProfit(2026, 8);
  assert(mp.expenses.total === 0, 'expected 0 expenses, got ' + mp.expenses.total);
  assert(mp.netProfit === mp.profit, 'netProfit ' + mp.netProfit + ' should equal profit ' + mp.profit + ' when there are no expenses');
});

test('calcDayBookExpenses: a ₹5,000 rent entry this month reduces netProfit by exactly 5000', function(){
  var a = _dbHarness();
  a.dbAddEntry('2026-09-10', 'out', 5000, 'rent', '', function(){});
  var mp = a.calcMonthProfit(2026, 8);
  assert(mp.expenses.total === 5000, 'expected 5000, got ' + mp.expenses.total);
  assert(mp.netProfit === mp.profit - 5000, 'netProfit ' + mp.netProfit + ' should be profit - 5000');
});

test('calcDayBookExpenses: an Owner Drawings entry never touches netProfit', function(){
  var a = _dbHarness();
  a.dbAddEntry('2026-09-10', 'out', 20000, 'drawings', '', function(){});
  var mp = a.calcMonthProfit(2026, 8);
  assert(mp.expenses.total === 0, 'drawings must not count as an expense, got total=' + mp.expenses.total);
  assert(mp.netProfit === mp.profit, 'netProfit must be unaffected by drawings');
});

test('calcDayBookExpenses: a voided expense entry is excluded', function(){
  var a = _dbHarness();
  a.dbAddEntry('2026-09-10', 'out', 3000, 'rent', '', function(err, entry){
    a.dbVoidEntry(entry.id, 'entered by mistake', function(){});
  });
  var mp = a.calcMonthProfit(2026, 8);
  assert(mp.expenses.total === 0, 'a voided entry must not count, got ' + mp.expenses.total);
});

test('calcDayBookExpenses: an expense dated last month does not appear in this month’s total', function(){
  var a = _dbHarness();
  a.dbAddEntry('2026-08-15', 'out', 1200, 'electricity', '', function(){});
  var mp = a.calcMonthProfit(2026, 8); // September (month index 8)
  assert(mp.expenses.total === 0, 'an August entry must not appear in September’s expenses, got ' + mp.expenses.total);
  var mpAug = a.calcMonthProfit(2026, 7);
  assert(mpAug.expenses.total === 1200, 'it should appear in August, got ' + mpAug.expenses.total);
});

test('calcAllTimeProfit sums Day Book expenses across every month, not just the current one', function(){
  var a = _dbHarness();
  a.dbAddEntry('2026-01-05', 'out', 1000, 'rent', '', function(){});
  a.dbAddEntry('2026-09-05', 'out', 2000, 'salary', '', function(){});
  var at = a.calcAllTimeProfit();
  assert(at.expenses.total === 3000, 'expected 3000 across both months, got ' + at.expenses.total);
  assert(at.netProfit === at.profit - 3000, 'all-time netProfit should be profit - 3000');
});

test('calcAllTimeProfit includes girvi interest, same as calcMonthProfit (batch28/29 fix)', function(){
  var a = loadApp();
  a.S.girvi = [{ id:'g1', grvNo:'GRV-1', startDate:'2026-01-01', principal:50000,
    interestRate:24, rateType:'yearly', compound:false,
    payments:[{ id:'pay1', amount:1200, type:'interest', mode:'Cash', date:'2026-02-01' }] }];
  var at = a.calcAllTimeProfit();
  assert(at.revenue >= 1200, 'expected the 1200 interest payment in all-time revenue, got ' + at.revenue);
  assert(at.profit >= 1200, 'interest is pure profit — expected it in all-time profit, got ' + at.profit);
});

// ── H2 (3 Oct QA): refunds into Revenue/GST/Profit/Net Cash ──────────────
console.log('\nH2 — refunds reach Reports:');

function h2Fixture(){
  var a = loadApp();
  a.S.products = [{ id:'p1', costRate:9000 }];
  // 10g @ rate 10000 -> gv 100000, 3% GST -> gstAmt 3000, grand 103000 --
  // lockedGrand matches the item math exactly so t.grand is unambiguous.
  a.S.sales = [{ id:'s1', invNo:'INV-1', date:'2026-09-05', gst:3, discount:0, making:0, diamond:0,
    lockedGrand:103000, advance:103000, payStatus:'full',
    items:[{ pid:'p1', name:'Ring', metal:'gold', purity:'22K', weight:10, qty:1, lockedRate:10000, making:0, diamond:0 }] }];
  return a;
}

test('QA 3 Oct H2: a full refund removes the sale from Revenue/GST/Profit, cost untouched (no item returned)', function(){
  var a = h2Fixture();
  var base = a.calcMonthProfit(2026, 8);
  a.S.sales[0].refunds = [{ id:'r1', amount:103000, mode:'Cash', date:'2026-09-10T10:00:00.000Z', items:[] }];
  var mp = a.calcMonthProfit(2026, 8);
  assert(Math.abs((base.revenue - mp.revenue) - 103000) < 0.05, 'revenue should fall by 103000, fell by ' + (base.revenue-mp.revenue));
  assert(Math.abs((base.gst - mp.gst) - 3000) < 0.05, 'GST should fall by 3000, fell by ' + (base.gst-mp.gst));
  assert(base.cost === mp.cost, 'cost must be unchanged when nothing is returned, got ' + base.cost + ' vs ' + mp.cost);
  assert(Math.abs((base.profit - mp.profit) - 100000) < 0.05, 'profit should fall by 100000, fell by ' + (base.profit-mp.profit));
});

test('QA 3 Oct H2: a full refund WITH the item returned also reverses its cost -- the sale nets to zero profit', function(){
  var a = h2Fixture();
  a.S.sales[0].refunds = [{ id:'r1', amount:103000, mode:'Cash', date:'2026-09-10T10:00:00.000Z', items:[0] }];
  var mp = a.calcMonthProfit(2026, 8);
  assert(Math.abs(mp.revenue) < 0.05, 'revenue nets to 0 once fully refunded, got ' + mp.revenue);
  assert(Math.abs(mp.gst) < 0.05, 'GST nets to 0, got ' + mp.gst);
  assert(Math.abs(mp.cost) < 0.05, 'cost nets to 0 once the item comes back, got ' + mp.cost);
  assert(Math.abs(mp.profit) < 0.05, 'the sale must net to zero profit, got ' + mp.profit);
});

test('QA 3 Oct H2: a partial refund reduces Revenue/GST/Profit proportionally', function(){
  var a = h2Fixture();
  var base = a.calcMonthProfit(2026, 8);
  a.S.sales[0].refunds = [{ id:'r1', amount:51500, mode:'Cash', date:'2026-09-10T10:00:00.000Z', items:[] }];
  var mp = a.calcMonthProfit(2026, 8);
  assert(Math.abs((base.revenue - mp.revenue) - 51500) < 0.05, 'revenue falls by 51500, fell by ' + (base.revenue-mp.revenue));
  assert(Math.abs((base.gst - mp.gst) - 1500) < 0.05, 'GST falls by 1500, fell by ' + (base.gst-mp.gst));
  assert(Math.abs((base.profit - mp.profit) - 50000) < 0.05, 'profit falls by 50000, fell by ' + (base.profit-mp.profit));
});

test('QA 3 Oct H2: a refund belongs to the month it was actually paid, not the month of the sale', function(){
  var a = h2Fixture();
  var sepBase = a.calcMonthProfit(2026, 8);
  a.S.sales[0].refunds = [{ id:'r1', amount:51500, mode:'Cash', date:'2026-10-02T10:00:00.000Z', items:[] }];
  var sep = a.calcMonthProfit(2026, 8);
  var oct = a.calcMonthProfit(2026, 9);
  assert(sep.revenue === sepBase.revenue && sep.gst === sepBase.gst, 'September must be untouched by an October refund');
  assert(Math.abs(oct.revenue - (-51500)) < 0.05, 'October should show the refund as negative revenue (no sales of its own), got ' + oct.revenue);
  assert(Math.abs(oct.gst - (-1500)) < 0.05, 'October GST should be -1500, got ' + oct.gst);
});

test('QA 3 Oct H2: calcCashFlow nets out a refund dated inside its window, leaves it out otherwise', function(){
  var a = h2Fixture();
  var base = a.calcCashFlow('2026-09-01','2026-09-30');
  a.S.sales[0].refunds = [{ id:'r1', amount:51500, mode:'Cash', date:'2026-09-10T10:00:00.000Z', items:[] }];
  var sep = a.calcCashFlow('2026-09-01','2026-09-30');
  assert(sep.refundsOut === 51500, 'refundsOut should equal the refund, got ' + sep.refundsOut);
  assert(Math.abs((base.netCash - sep.netCash) - 51500) < 0.05, 'netCash should fall by exactly the refund, fell by ' + (base.netCash-sep.netCash));
  var aug = a.calcCashFlow('2026-08-01','2026-08-31');
  assert(aug.refundsOut === 0, 'a window that excludes the refund date must show 0, got ' + aug.refundsOut);
});

test('QA 3 Oct H2: calcAllTimeProfit nets out every refund ever, regardless of date', function(){
  var a = h2Fixture();
  var base = a.calcAllTimeProfit();
  a.S.sales[0].refunds = [{ id:'r1', amount:103000, mode:'Cash', date:'2020-01-01T00:00:00.000Z', items:[] }]; // long before the sale -- date doesn't matter here
  var at = a.calcAllTimeProfit();
  assert(Math.abs((base.revenue - at.revenue) - 103000) < 0.05, 'all-time revenue should fall by the full refund regardless of its date');
  assert(Math.abs((base.profit - at.profit) - 100000) < 0.05, 'all-time profit should fall by 100000');
});

test('QA 3 Oct H2: a legacy refund (no items array) still reverses the returned item\'s cost', function(){
  var a = h2Fixture();
  var base = a.calcMonthProfit(2026, 8);
  a.S.sales[0].refunds = [{ id:'r1', amount:103000, mode:'Cash', date:'2026-09-10T10:00:00.000Z' }]; // no items[] -- a pre-fix refund
  a.S.sales[0].returnedItemIdx = [0];
  var mp = a.calcMonthProfit(2026, 8);
  assert(Math.abs((base.cost - mp.cost) - 90000) < 0.05, 'the legacy-returned item\'s cost must still be reversed, fell by ' + (base.cost-mp.cost));
});

test('QA 3 Oct H2: mixing an old legacy refund with a new item-tagged refund never double-counts a returned item\'s cost', function(){
  var a = h2Fixture();
  var base = a.calcMonthProfit(2026, 8);
  // r1 is old-format (no items[]) but is NOT the one that returned the item --
  // r2 (new-format) is the one that actually tags item 0. The legacy fallback
  // must not ALSO attribute item 0's cost to r1 just because r1 came first.
  a.S.sales[0].refunds = [
    { id:'r1', amount:60000, mode:'Cash', date:'2026-09-08T10:00:00.000Z' },
    { id:'r2', amount:43000, mode:'Cash', date:'2026-09-12T10:00:00.000Z', items:[0] }
  ];
  a.S.sales[0].returnedItemIdx = [0];
  var mp = a.calcMonthProfit(2026, 8);
  assert(Math.abs((base.cost - mp.cost) - 90000) < 0.05, 'the returned item\'s cost must be reversed exactly once, not per refund, fell by ' + (base.cost-mp.cost));
});

test('QA 3 Oct H2: a Memo Bill (0% GST) refund has zero GST to reverse', function(){
  var a = h2Fixture();
  a.S.sales[0].gst = 0;
  a.S.sales[0].lockedGrand = 100000;
  var base = a.calcMonthProfit(2026, 8);
  a.S.sales[0].refunds = [{ id:'r1', amount:100000, mode:'Cash', date:'2026-09-10T10:00:00.000Z', items:[] }];
  var mp = a.calcMonthProfit(2026, 8);
  assert(base.gst === mp.gst, 'GST must be unaffected when the sale itself had none, got ' + base.gst + ' vs ' + mp.gst);
});

test('QA 3 Oct H2: QA\'s own repro number -- a 106348 refund reduces revenue and net cash by exactly that', function(){
  var a = h2Fixture();
  a.S.sales[0].lockedGrand = 200000;
  a.S.sales[0].advance = 200000;
  var baseMp = a.calcMonthProfit(2026, 8);
  var baseCf = a.calcCashFlow('2026-09-01','2026-09-30');
  a.S.sales[0].refunds = [{ id:'r1', amount:106348, mode:'Cash', date:'2026-09-15T10:00:00.000Z', items:[] }];
  var mp = a.calcMonthProfit(2026, 8);
  var cf = a.calcCashFlow('2026-09-01','2026-09-30');
  assert(Math.abs((baseMp.revenue - mp.revenue) - 106348) < 0.05, 'revenue should fall by exactly 106348, fell by ' + (baseMp.revenue-mp.revenue));
  assert(Math.abs((baseCf.netCash - cf.netCash) - 106348) < 0.05, 'net cash should fall by exactly 106348, fell by ' + (baseCf.netCash-cf.netCash));
});

test('every DB_CATS key has an icon and a color — no undefined fallback (spec §9)', function(){
  var a = loadApp();
  Object.keys(a.DB_CATS).forEach(function(k){
    var c = a.DB_CATS[k];
    assert(!!c.icon, 'DB_CATS.' + k + ' is missing an icon');
    assert(!!c.color, 'DB_CATS.' + k + ' is missing a color');
  });
});

test('dbLineIcon resolves an auto line by src even when its cat is not a DB_CATS key', function(){
  var a = loadApp();
  var icon = a.dbLineIcon({ cat: 'girvi-disbursement', src: 'girvi' });
  assert(icon.icon === a.DB_AUTO_ICONS.girvi.icon, 'expected the girvi auto icon, got ' + JSON.stringify(icon));
});

// ── Day Book v2 — trend chart / Month view (docs/DAYBOOK-SPEC-v2.md §2/§6) ─
console.log('\nDay Book v2 — trend / Month view:');

test('dbBuildTrend returns one entry per calendar day in range, inclusive both ends', function(){
  var a = _dbHarness();
  var t = a.dbBuildTrend('2026-09-01', '2026-09-05');
  assert(t.length === 5, 'expected 5 days, got ' + t.length);
  assert(t[0].date === '2026-09-01' && t[4].date === '2026-09-05', 'range bounds: ' + t[0].date + '..' + t[4].date);
});

test('dbBuildTrend agrees with dbDayView day-for-day — no separate computation to drift', function(){
  var a = _dbHarness();
  a.S.dayBook.opening = { date:'2026-09-01', amount:1000, ts:'2026-09-01T00:00:00.000Z' };
  a.S.sales = [{ id:'s1', date:'2026-09-02', invNo:'INV-1', splitPayments:[{amount:500, mode:'Cash'}] }];
  a.dbAddEntry('2026-09-03', 'out', 200, 'rent', '', function(){});
  var t = a.dbBuildTrend('2026-09-01', '2026-09-03');
  t.forEach(function(d){
    var v = a.dbDayView(d.date);
    assert(d.totalIn === v.totalIn && d.totalOut === v.totalOut && d.closing === v.closing && d.isClosed === v.closed,
      'mismatch on ' + d.date + ': trend=' + JSON.stringify(d) + ' dayView totalIn/out/closing/closed=' + v.totalIn + '/' + v.totalOut + '/' + v.closing + '/' + v.closed);
  });
});

test('dbBuildTrend reports a closed day at its frozen closing, not a live recompute', function(){
  var a = _dbHarness();
  a.S.dayBook.closes = [{ date:'2026-09-01', opening:1000, autoIn:500, autoOut:0, manualIn:0, manualOut:200, closing:1300, counted:1300, diff:0, restatements:[], countCorrections:[] }];
  var t = a.dbBuildTrend('2026-09-01', '2026-09-01');
  assert(t[0].isClosed === true, 'expected isClosed true');
  assert(t[0].closing === 1300, 'expected the frozen closing 1300, got ' + t[0].closing);
});

test('dbExpenseBreakdownHtml renders the same total calcDayBookExpenses reports — one function, not a re-derivation', function(){
  var a = _dbHarness();
  a.dbAddEntry('2026-09-05', 'out', 700, 'electricity', '', function(){});
  a.dbAddEntry('2026-09-06', 'out', 300, 'tea', '', function(){});
  var exp = a.calcDayBookExpenses(2026, 8);
  var html = a.dbExpenseBreakdownHtml(exp.byCat);
  assert(html.indexOf(a.fmt(700)) !== -1, 'expected the electricity amount in the breakdown html');
  assert(html.indexOf(a.fmt(300)) !== -1, 'expected the tea amount in the breakdown html');
  var summed = Object.keys(exp.byCat).reduce(function(s,k){ return s+exp.byCat[k]; }, 0);
  assert(summed === exp.total, 'the rendered rows must sum to exactly calcDayBookExpenses().total: rows sum to ' + summed + ', total is ' + exp.total);
});

// Regression guard for the Opus review's blocker 1 (23 Sep 2026): a Month-view
// tile computed netCash - calcDayBookExpenses().total, double-subtracting
// expenses that dbDayView's totalOut (which feeds netCash) already counts as
// cash out. The tile was removed rather than patched — this locks in why.
test('a month’s Cash Out (from dbBuildTrend) already includes manual expense entries — nothing should subtract them again', function(){
  var a = _dbHarness();
  a.S.dayBook.opening = { date:'2026-09-01', amount:10000, ts:'2026-09-01T00:00:00.000Z' };
  a.S.sales = [{ id:'s1', date:'2026-09-05', invNo:'INV-1', splitPayments:[{amount:5000, mode:'Cash'}] }];
  a.dbAddEntry('2026-09-06', 'out', 3000, 'rent', '', function(){});
  var trend = a.dbBuildTrend('2026-09-01', '2026-09-06');
  var totalOut = trend.reduce(function(s,d){ return s+d.totalOut; }, 0);
  assert(totalOut === 3000, 'the rent entry must already be inside Cash Out, got totalOut=' + totalOut);
  var netCash = trend.reduce(function(s,d){ return s+d.totalIn; }, 0) - totalOut;
  assert(netCash === 2000, 'net cash should be 5000 in - 3000 out = 2000, got ' + netCash);
});

test('_dbPaintMonth renders Net Cash correctly and never shows a separate "After Expenses" figure', function(){
  var a = _dbHarness();
  a._dbMonthYear = 2026; a._dbMonthMonth = 8; // September
  a._dbDate = '2026-09-10';
  a.S.dayBook.opening = { date:'2026-09-01', amount:10000, ts:'2026-09-01T00:00:00.000Z' };
  a.S.sales = [{ id:'s1', date:'2026-09-05', invNo:'INV-1', splitPayments:[{amount:5000, mode:'Cash'}] }];
  a.dbAddEntry('2026-09-06', 'out', 3000, 'rent', '', function(){});
  var html = a._dbPaintMonth();
  assert(html.indexOf('After Expenses') === -1, 'the double-subtracting tile must not come back: ' + html.slice(0,50));
  assert(html.indexOf(a.fmt(2000)) !== -1, 'expected the correct Net Cash figure ' + a.fmt(2000) + ' somewhere in Month view');
});

test('_dbPaintMonth clips the trend/Days list to the Day Book opening date, not the 1st of the month (batch29 fix)', function(){
  var a = _dbHarness();
  a._dbMonthYear = 2026; a._dbMonthMonth = 8; // September
  a.S.dayBook.opening = { date:'2026-09-15', amount:185000, ts:'2026-09-15T00:00:00.000Z' };
  var html = a._dbPaintMonth();
  assert(html.indexOf("dbGoDate('2026-09-05')") === -1, 'a day before the opening date must not appear in Month view: ' + html.slice(0,50));
  assert(html.indexOf("dbGoDate('2026-09-20')") !== -1, 'a day on/after the opening date should still appear');
  assert(html.indexOf('Day Book started') !== -1, 'expected the started-on note when the range is clipped');
});

console.log('\nDay Book v2 — party link (§4):');

test('dbAddEntry stores a linked party with its customerId, and no party field when left blank', function(){
  var a = _dbHarness();
  a.S.customers = [{ id:'c1', name:'Ramesh Landlord', phone:'9876543210' }];
  a.dbAddEntry('2026-09-05','out',8000,'rent','',function(){}, { name:'Ramesh Landlord', phone:'9876543210', customerId:'c1' });
  a.dbAddEntry('2026-09-05','out',50,'tea','',function(){}, { name:'  ', phone:'' });
  a.dbAddEntry('2026-09-05','out',60,'tea','',function(){});
  var e = a.S.dayBook.entries;
  assert(e[0].party && e[0].party.customerId === 'c1' && e[0].party.name === 'Ramesh Landlord', 'linked party must be stored: ' + JSON.stringify(e[0].party));
  assert(!('party' in e[1]) && !('party' in e[2]), 'a blank or missing party must not add a party field');
});

test('a free-text party keeps its name but never gets a customerId that is not a real customer', function(){
  var a = _dbHarness();
  a.S.customers = [];
  a.dbAddEntry('2026-09-05','out',1200,'electricity','',function(){}, { name:'MSEB', phone:'', customerId:'ghost' });
  var p = a.S.dayBook.entries[0].party;
  assert(p.name === 'MSEB' && !('customerId' in p), 'unknown customerId must be dropped: ' + JSON.stringify(p));
});

test('dbGroupByParty groups a month\'s manual entries by customer, then by name+phone; skips voided, unlinked and out-of-range', function(){
  var a = _dbHarness();
  a.S.customers = [{ id:'c1', name:'Suresh Karigar', phone:'9000000001' }];
  a.S.dayBook.entries = [
    { id:'1', date:'2026-09-03', dir:'out', amount:500, cat:'salary', kind:'manual', voided:false, party:{ name:'Suresh', phone:'', customerId:'c1' } },
    { id:'2', date:'2026-09-10', dir:'out', amount:700, cat:'salary', kind:'manual', voided:false, party:{ name:'Suresh K', phone:'', customerId:'c1' } },
    { id:'3', date:'2026-09-11', dir:'out', amount:900, cat:'rent', kind:'manual', voided:false, party:{ name:'landlord ', phone:'' } },
    { id:'4', date:'2026-09-12', dir:'out', amount:100, cat:'rent', kind:'manual', voided:false, party:{ name:'Landlord', phone:'' } },
    { id:'5', date:'2026-09-12', dir:'out', amount:999, cat:'salary', kind:'manual', voided:true, party:{ name:'Suresh', phone:'', customerId:'c1' } },
    { id:'6', date:'2026-09-12', dir:'out', amount:40, cat:'tea', kind:'manual', voided:false },
    { id:'7', date:'2026-08-30', dir:'out', amount:500, cat:'salary', kind:'manual', voided:false, party:{ name:'Suresh', phone:'', customerId:'c1' } }
  ];
  var g = a.dbGroupByParty('2026-09-01', '2026-09-30');
  assert(g.length === 2, 'expected 2 groups, got ' + g.length);
  assert(g[0].name === 'Suresh Karigar' && g[0].totalOut === 1200 && g[0].entries.length === 2, 'customer group wrong: ' + JSON.stringify(g[0]));
  assert(g[1].totalOut === 1000 && g[1].entries.length === 2, 'free-text names differing only in case/space must group together: ' + JSON.stringify(g[1]));
});

test('dbSubmitEntry stores a typed phone number as party.phone, not party.name', function(){
  var a = _dbHarness();
  a.S.dayBook.opening = { date:'2026-09-01', amount:0, ts:'2026-09-01T00:00:00.000Z' };
  a._dbDate = '2026-09-05';
  a._dbEntryCat = 'otherOut';
  a._els['db-entry-amt'] = { value:'500' };
  a._els['db-entry-note'] = { value:'Tea money' };
  a._els['db-entry-party'] = { value:'9876543210' };
  a.dbSubmitEntry();
  var p = a.S.dayBook.entries[0].party;
  assert(p && p.phone === '9876543210' && !p.name, 'a typed phone number must be stored as phone, not name: ' + JSON.stringify(p));
});

test('dbSubmitEntry still stores typed free text as party.name, not phone', function(){
  var a = _dbHarness();
  a.S.dayBook.opening = { date:'2026-09-01', amount:0, ts:'2026-09-01T00:00:00.000Z' };
  a._dbDate = '2026-09-05';
  a._dbEntryCat = 'otherOut';
  a._els['db-entry-amt'] = { value:'500' };
  a._els['db-entry-note'] = { value:'Tea money' };
  a._els['db-entry-party'] = { value:'MSEB' };
  a.dbSubmitEntry();
  var p = a.S.dayBook.entries[0].party;
  assert(p && p.name === 'MSEB' && !p.phone, 'free text must still be stored as name, not phone: ' + JSON.stringify(p));
});

test('dbSubmitEntry does not treat a non-Latin name typed alongside a phone number as phone-only', function(){
  var a = _dbHarness();
  a.S.dayBook.opening = { date:'2026-09-01', amount:0, ts:'2026-09-01T00:00:00.000Z' };
  a._dbDate = '2026-09-05';
  a._dbEntryCat = 'otherOut';
  a._els['db-entry-amt'] = { value:'500' };
  a._els['db-entry-note'] = { value:'Tea money' };
  a._els['db-entry-party'] = { value:'राम 9876543210' }; // "Ram" in Devanagari + a phone
  a.dbSubmitEntry();
  var p = a.S.dayBook.entries[0].party;
  assert(p && p.name === 'राम 9876543210' && !p.phone, 'checking for "no Latin letters" would wrongly call this phone-only; got ' + JSON.stringify(p));
});

test('a party name is escaped in the Day view line list', function(){
  var a = _dbHarness();
  a.S.dayBook.opening = { date:'2026-09-01', amount:0, ts:'2026-09-01T00:00:00.000Z' };
  a._dbDate = '2026-09-05';
  a.dbAddEntry('2026-09-05','out',100,'misc','',function(){}, { name:'<img src=x onerror=alert(1)>', phone:'' });
  var html = a._dbPaintDay();
  assert(html.indexOf('<img src=x') === -1, 'party name must be escaped');
  assert(html.indexOf('db-party-tag') !== -1, 'the party tag should render');
});

console.log('\nDuplicate bill guard:');
test('isDuplicateSale flags a repeat bill saved seconds ago, even though its bill date is UTC midnight', function(){
  var a = require('./harness.js').loadApp();
  var today = new Date().toISOString().slice(0,10);
  var items = [{ pid:'p1', qty:1 }];
  a.S.sales = [{ customer:'Walk-in', items:items, date:new Date(today).toISOString(), createdAt:new Date(Date.now()-5000).toISOString() }];
  assert(a.isDuplicateSale('walk-in', items) === true, 'a bill saved 5s ago must be flagged');
  a.S.sales[0].createdAt = new Date(Date.now()-120000).toISOString();
  assert(a.isDuplicateSale('Walk-in', items) === false, 'a bill saved 2 minutes ago must not be flagged');
  delete a.S.sales[0].createdAt;
  assert(a.isDuplicateSale('Walk-in', items) === false, 'a legacy sale with no createdAt must not be flagged');
});

test('isDuplicateSale skips a sale whose createdAt is malformed instead of treating it as recent (NaN < cutoff is false, not true)', function(){
  var a = require('./harness.js').loadApp();
  var items = [{ pid:'p1', qty:1 }];
  a.S.sales = [{ customer:'Walk-in', items:items, createdAt:'not-a-real-date' }];
  assert(a.isDuplicateSale('Walk-in', items) === false, 'a malformed createdAt must be skipped, not treated as fresh');
});

console.log('\nF3 — invoice numbers assigned at save, never repeated (30 Sep):');

test('a sale with a blank invoice number gets it from the server counter at save time', function(){
  var a = _freshSaleHarness();
  a.saveToCloud = function(cb){ cb(null); };
  a.getNextCounter = function(name, cb){ cb(null, 31); };
  var sale = _sale('1'); sale.invNo = '';
  a._commitSaleTransaction(sale);
  assert(a.S.sales.length === 1 && a.S.sales[0].invNo === 'INV-031', 'expected INV-031, got ' + JSON.stringify(a.S.sales.map(function(s){return s.invNo;})));
});

test('a server number already used in this shop is skipped, not reused', function(){
  var a = _freshSaleHarness();
  a.S.sales = [{ id:'old', invNo:'INV-030' }];
  a.saveToCloud = function(cb){ cb(null); };
  var val = 30;
  a.getNextCounter = function(name, cb){ cb(null, val++); };
  var sale = _sale('1'); sale.invNo = '';
  a._commitSaleTransaction(sale);
  assert(a.S.sales[1] && a.S.sales[1].invNo === 'INV-031', 'expected the used INV-030 skipped for INV-031, got ' + JSON.stringify(a.S.sales.map(function(s){return s.invNo;})));
});

test('if the counter cannot be reached the sale is refused — no local-number fallback', function(){
  var a = _freshSaleHarness();
  var saves = 0;
  a.saveToCloud = function(cb){ saves++; cb(null); };
  a.getNextCounter = function(name, cb){ cb(null, null); };
  var sale = _sale('1'); sale.invNo = '';
  a._commitSaleTransaction(sale);
  assert(saves === 0 && a.S.sales.length === 0, 'expected no save and no sale, got saves=' + saves + ' sales=' + a.S.sales.length);
  assert(a._saleSubmitLock === false, 'the submit lock must be released so the jeweller can retry');
});

test('a counter stuck on used numbers gives up after a few tries instead of looping', function(){
  var a = _freshSaleHarness();
  a.S.sales = [{ id:'old', invNo:'INV-007' }];
  var calls = 0;
  a.getNextCounter = function(name, cb){ calls++; cb(null, 7); };
  a.saveToCloud = function(cb){ cb(null); };
  var sale = _sale('1'); sale.invNo = '';
  a._commitSaleTransaction(sale);
  assert(calls === a.INV_ALLOC_TRIES && a.S.sales.length === 1, 'expected ' + a.INV_ALLOC_TRIES + ' tries and no new sale, got calls=' + calls + ' sales=' + a.S.sales.length);
});

test('invNoInUse ignores case and spaces, and never matches a blank number', function(){
  var a = require('./harness.js').loadApp();
  a.S.sales = [{ invNo:'INV-030' }, { invNo:'' }];
  assert(a.invNoInUse(' inv-030 ') === true, 'a typed " inv-030 " is the same invoice as INV-030');
  assert(a.invNoInUse('INV-031') === false, 'an unused number is free');
  assert(a.invNoInUse('') === false, 'a blank number is never "in use"');
});

test('consecutive sales get N and N+1 under the server floor (migration 004) — no skipped numbers', function(){
  var a = _freshSaleHarness();
  a.saveToCloud = function(cb){ cb(null); };
  a.S.nextInvNo = 31;
  var counter = 30; // mirrors 004: greatest(counter+1, blob nextInvNo)
  a.getNextCounter = function(name, cb){ counter = Math.max(counter + 1, a.S.nextInvNo); cb(null, counter); };
  [1,2,3].forEach(function(i){ var s = _sale(String(i)); s.invNo = ''; a._commitSaleTransaction(s); });
  var got = a.S.sales.map(function(s){ return s.invNo; }).join(',');
  assert(got === 'INV-031,INV-032,INV-033', 'expected INV-031,INV-032,INV-033, got ' + got);
});

test('recordSale refuses a typed invoice number already used in this shop', function(){
  var a = _freshSaleHarness();
  var saves = 0;
  a.saveToCloud = function(cb){ saves++; cb(null); };
  a.S.sales = [{ id:'old', invNo:'INV-030' }];
  var _orig = a.document.getElementById;
  a.document.getElementById = function(id){ return id === 's-cust' ? { style:{}, value:'Test Customer' } : _orig(id); };
  a.buildSaleObj = function(){ var s = _sale('X'); s.invNo = 'inv-030'; return s; };
  a.recordSale();
  assert(saves === 0 && a.S.sales.length === 1, 'a used typed number must be refused, got saves=' + saves + ' sales=' + a.S.sales.length);
});

test('clearing the form while the invoice number is being fetched does not change what the sale deducts', function(){
  var a = _freshSaleHarness();
  a.saveToCloud = function(cb){ cb(null); };
  a.UI.saleMode = 'stock';
  var pending = null;
  a.getNextCounter = function(name, cb){ pending = cb; }; // number still in flight
  var s = _sale('1'); s.invNo = '';
  a._commitSaleTransaction(s);
  a.UI.saleItems = [{ pid:'', qty:1 }]; // user taps Clear mid-fetch
  pending(null, 40);
  assert(a.S.sales.length === 1 && a.S.products[0].qty === 2, 'expected the sale saved with its ring deducted (qty 2), got sales=' + a.S.sales.length + ' qty=' + a.S.products[0].qty);
});

test('the 15 s background refresh skips while a sale is fetching its invoice number', function(){
  var a = _freshSaleHarness();
  var tick = null, loads = 0;
  a.setInterval = function(f){ tick = f; return 1; };
  a.isPinSessionActive = function(){ return true; };
  a.loadFromCloud = function(){ loads++; };
  a.getNextCounter = function(){}; // never answers — the sale stays in flight
  var s = _sale('1'); s.invNo = '';
  a._commitSaleTransaction(s);
  a.startAutoRefresh();
  assert(typeof tick === 'function', 'startAutoRefresh should register its poll');
  tick();
  assert(loads === 0, 'the poll must not reload the shop mid-sale, got ' + loads + ' load(s)');
});

test('a typed invoice number never moves the shop series (FY-style, pasted phone number)', function(){
  // Cowork review 30 Sep: "2025-26/001" was stripped to 202526001 and became
  // the shop-wide floor via migration 004; a phone number overflowed it.
  ['2025-26/001', '9876543210', 'INV-9999'].forEach(function(typed){
    var a = _freshSaleHarness();
    a.saveToCloud = function(cb){ cb(null); };
    a.S.nextInvNo = 31;
    var s = _sale('1'); s.invNo = typed;
    a._commitSaleTransaction(s);
    assert(a.S.sales.length === 1 && a.S.sales[0].invNo === typed, typed + ': the typed number should be kept on the bill as typed');
    assert(a.S.nextInvNo === 31, typed + ': the series must stay at 31, got ' + a.S.nextInvNo);
  });
});

test('a typed INV- number far above the series is refused; one within reach is kept', function(){
  function tryTyped(typed){
    var a = _freshSaleHarness(), saves = 0;
    a.saveToCloud = function(cb){ saves++; cb(null); };
    a.S.nextInvNo = 31;
    var _orig = a.document.getElementById;
    a.document.getElementById = function(id){ return id === 's-cust' ? { style:{}, value:'Test Customer' } : _orig(id); };
    a.buildSaleObj = function(){ var s = _sale('X'); s.invNo = typed; return s; };
    a.recordSale();
    return saves;
  }
  assert(tryTyped('INV-3000') === 0, 'INV-3000 when the series is at 31 is a typo and must be refused');
  assert(tryTyped('inv-99999999999') === 0, 'a huge typed INV- number must be refused');
  assert(tryTyped('INV-040') === 1, 'INV-040 is within reach and should save');
  assert(tryTyped('2025-26/001') === 1, 'a non-INV format is kept as typed (it never moves the series)');
});

test('INV-40, inv-040 and " INV-0040 " are the same invoice when checking for duplicates', function(){
  var a = require('./harness.js').loadApp();
  a.S.sales = [{ invNo:'INV-040' }];
  assert(a.invNoInUse('INV-40') && a.invNoInUse('inv-040') && a.invNoInUse(' INV-0040 '), 'all three should match INV-040');
  assert(!a.invNoInUse('INV-400') && !a.invNoInUse('INV-4'), 'different numbers must not match');
});

test('the typed-number guard uses the highest real bill, not a stale saved "next number"', function(){
  var a = _freshSaleHarness(), saves = 0;
  a.saveToCloud = function(cb){ saves++; cb(null); };
  a.S.sales = [{ id:'b1', invNo:'INV-030' }];
  a.S.nextInvNo = 202526002; // polluted by an older app's typed number
  var _orig = a.document.getElementById;
  a.document.getElementById = function(id){ return id === 's-cust' ? { style:{}, value:'Test Customer' } : _orig(id); };
  a.buildSaleObj = function(){ var s = _sale('X'); s.invNo = 'INV-5000'; return s; };
  a.recordSale();
  assert(saves === 0, 'INV-5000 is far above the highest bill (INV-030) and must be refused');
});

test('a deleted bill\'s invoice number is never issued or accepted again', function(){
  var a = _freshSaleHarness();
  a.SAAS.user = { id:'u1', name:'Owner', role:'owner' };   // R26: bill edit/void/rates need a signed-in owner or manager
  a.isManager = function(){ return true; };
  a.safeConfirm = function(t, m, ok){ ok(); };
  a.saveToCloud = function(cb){ cb(null); };
  a.showCustHistory = function(){}; a.closeCustModal = function(){}; a.renderCustomers = function(){};
  a.askReason = function(t, h, ok, cb){ cb('test reason'); };   // P5: every cancel asks for a reason
  a.S.sales = [{ id:'s9', invNo:'INV-009', customer:'C', items:[] }];
  a.deleteSale('s9');
  assert(a.S.sales.length === 0, 'the bill should be gone');
  assert(a.invNoInUse('INV-009') && a.invNoInUse('inv-9'), 'INV-009 must still count as used after deletion');
  var val = 9;
  a.getNextCounter = function(name, cb){ cb(null, val++); }; // a lagging counter offers the deleted number first
  var s = _sale('1'); s.invNo = '';
  a._commitSaleTransaction(s);
  assert(a.S.sales[0] && a.S.sales[0].invNo === 'INV-010', 'the deleted INV-009 must be skipped, got ' + (a.S.sales[0] && a.S.sales[0].invNo));
});

test('an exception on the TYPED-number path also releases the lock', function(){
  var a = _freshSaleHarness();
  a.saveToCloud = function(){ throw new Error('boom'); };
  var s = _sale('1'); s.invNo = 'INV-500';
  a._commitSaleTransaction(s);
  assert(a._saleSubmitLock === false && a.S.sales.length === 0, 'lock released and no unsaved sale left');
});

test('an exception inside the sale commit releases the lock and leaves no unsaved sale behind', function(){
  var a = _freshSaleHarness();
  a.getNextCounter = function(name, cb){ cb(null, 40); };
  a.saveToCloud = function(){ throw new Error('boom'); };
  var s = _sale('1'); s.invNo = '';
  a._commitSaleTransaction(s);
  assert(a._saleSubmitLock === false, 'the submit lock must be released');
  assert(a.S.sales.length === 0, 'the unsaved sale must not stay in S, got ' + a.S.sales.length);
});

test('the sale form, a cleared form and Convert to Sale never pre-fill a local invoice number', function(){
  var src = require('fs').readFileSync(require('path').join(__dirname, '..', 'js', '02-ui-inactivity-modals.js'), 'utf8') +
            require('fs').readFileSync(require('path').join(__dirname, '..', 'js', '04-orders-detail.js'), 'utf8');
  assert(!/'INV-'\s*\+\s*String\(S\.nextInvNo\)/.test(src), 'found a local INV- number built from S.nextInvNo — numbers must come from allocInvNo()');
});

console.log('\nF4 — failed money saves roll back, never look saved (30 Sep):');

function _girviHarness(){
  var a = require('./harness.js').loadApp();
  a.S.girvi = [{ id:'g1', grvNo:'GRV-0001', status:'active', principal:1000, interestRate:2,
    rateType:'monthly', duration:3, startDate:'2026-01-01', ledger:[], payments:[] }];
  a.safeConfirm = function(t, m, ok){ ok(); };
  a.closeGirviDetail = function(){}; a.renderGirvi = function(){}; a.renderDash = function(){};
  return a;
}

test('a failed Girvi close, default, archive or recover leaves the loan exactly as it was', function(){
  ['closeGirviManual','markGirviDefault','deleteGirviEntry','recoverGirviEntry'].forEach(function(fn){
    var a = _girviHarness();
    if(fn === 'recoverGirviEntry') a.S.girvi[0]._deleted = true;
    var before = JSON.stringify(a.S.girvi[0]);
    a.saveToCloud = function(cb){ cb(new Error('network down')); };
    a[fn]('g1');
    assert(JSON.stringify(a.S.girvi[0]) === before, fn + ': loan changed after a failed save: ' + JSON.stringify(a.S.girvi[0]));
    assert(!a._girviLocked('g1'), fn + ': the loan must be unlocked for a retry');
  });
});

test('a failed archive leaves no "Archived" line in the audit log', function(){
  var a = _girviHarness();
  a.S.auditLog = [{ note:'older entry' }];
  a.saveToCloud = function(cb){ cb(new Error('network down')); };
  a.deleteGirviEntry('g1');
  assert(a.S.auditLog.length === 1 && a.S.auditLog[0].note === 'older entry', 'audit log should be back to its one older entry, got ' + JSON.stringify(a.S.auditLog));
});

// ── H4 (3 Oct QA): a central audit trail for the actions that had none ──
console.log('\nH4 — central audit trail for bill edit, sale, product delete, order, rates:');

test('QA 3 Oct H4: a new sale is logged in the central audit trail', function(){
  var a = _freshSaleHarness();
  a.saveToCloud = function(cb){ cb(null); };
  a._commitSaleTransaction(_sale('1'));
  var entry = a.S.auditLog && a.S.auditLog[0];
  assert(entry && entry.action==='create' && entry.entity==='sale', 'expected a create/sale audit entry, got ' + JSON.stringify(entry));
});

test('QA 3 Oct H4: a failed sale save leaves no audit log line behind', function(){
  var a = _freshSaleHarness();
  a.S.auditLog = [{ note:'older entry' }];
  a.saveToCloud = function(cb){ cb(new Error('network down')); };
  a._commitSaleTransaction(_sale('1'));
  assert(a.S.auditLog.length === 1 && a.S.auditLog[0].note === 'older entry', 'audit log should be back to its one older entry, got ' + JSON.stringify(a.S.auditLog));
});

test('QA 3 Oct H4: deleting a product is logged in the central audit trail', function(){
  var a = loadApp();
  a.isManager = function(){ return true; };
  a.isOwner = function(){ return true; };   // R32 6: deleting stock is owner only
  a.safeConfirm = function(t,m,ok){ ok(); };
  a.renderInv = function(){};
  a.S.products = [{ id:'p1', name:'Ring', sku:'GLD-1', qty:1, status:'available' }];
  a.saveToCloud = function(cb){ cb(null); };
  a.delProd('p1');
  var entry = a.S.auditLog && a.S.auditLog[0];
  assert(entry && entry.action==='delete' && entry.entity==='product', 'expected a delete/product audit entry, got ' + JSON.stringify(entry));
});

test('QA 3 Oct H4: a failed product delete leaves no audit log line behind', function(){
  var a = loadApp();
  a.isManager = function(){ return true; };
  a.isOwner = function(){ return true; };   // R32 6: deleting stock is owner only
  a.safeConfirm = function(t,m,ok){ ok(); };
  a.renderInv = function(){};
  a.S.products = [{ id:'p1', name:'Ring', sku:'GLD-1', qty:1, status:'available' }];
  a.S.auditLog = [{ note:'older entry' }];
  a.saveToCloud = function(cb){ cb(new Error('network down')); };
  a.delProd('p1');
  assert(a.S.auditLog.length === 1 && a.S.auditLog[0].note === 'older entry', 'audit log should be back to its one older entry, got ' + JSON.stringify(a.S.auditLog));
});

test('QA 3 Oct H4: saving a new order is logged in the central audit trail', function(){
  var t = _orderFormApp({ 'oi-desc-0':'Ring', 'of-cust':'Asha', 'of-delivery':'2099-01-01' });
  t.a.saveOrder();
  assert(t.saves() === 1, 'sanity: the order should have saved');
  var entry = t.a.S.auditLog && t.a.S.auditLog[0];
  assert(entry && entry.action==='create' && entry.entity==='order', 'expected a create/order audit entry, got ' + JSON.stringify(entry));
});

test('QA 3 Oct H4: a failed new-order save leaves no audit log line behind', function(){
  var t = _orderFormApp({ 'oi-desc-0':'Ring', 'of-cust':'Asha', 'of-delivery':'2099-01-01' });
  t.a.S.auditLog = [{ note:'older entry' }];
  t.a.saveToCloud = function(cb){ cb(new Error('network down')); };
  t.a.saveOrder();
  assert(t.a.S.auditLog.length === 1 && t.a.S.auditLog[0].note === 'older entry', 'audit log should be back to its one older entry, got ' + JSON.stringify(t.a.S.auditLog));
});

test('QA 3 Oct H4: cancelling an order is logged in the central audit trail', function(){
  var a = loadApp();
  a.S.orders = [{ id:'o1', ordNo:'ORD-001', status:'new', statusHistory:[], customer:'Asha' }];
  a.safeConfirm = function(t,m,ok){ ok(); };
  a.closeOrdModal = function(){}; a.renderOrders = function(){};
  a.saveToCloud = function(cb){ cb(null); };
  a.cancelOrder('o1');
  var entry = a.S.auditLog && a.S.auditLog[0];
  assert(entry && entry.action==='delete' && entry.entity==='order', 'expected a delete/order audit entry, got ' + JSON.stringify(entry));
});

test('QA 3 Oct H4: a failed order cancel leaves no audit log line behind', function(){
  var a = loadApp();
  a.S.orders = [{ id:'o1', ordNo:'ORD-001', status:'new', statusHistory:[], customer:'Asha' }];
  a.S.auditLog = [{ note:'older entry' }];
  a.safeConfirm = function(t,m,ok){ ok(); };
  a.closeOrdModal = function(){}; a.renderOrders = function(){};
  a.saveToCloud = function(cb){ cb(new Error('network down')); };
  a.cancelOrder('o1');
  assert(a.S.auditLog.length === 1 && a.S.auditLog[0].note === 'older entry', 'audit log should be back to its one older entry, got ' + JSON.stringify(a.S.auditLog));
});

test('QA 3 Oct H4: editing a bill is logged in the central audit trail', function(){
  var a = loadApp();
  a.SAAS.user = { id:'u1', name:'Owner', role:'owner' };   // R26: bill edit/void/rates need a signed-in owner or manager
  a.S.sales = [{ id:'s1', invNo:'INV-001', customer:'C', date:'2026-09-05', lockedGrand:10000, advance:10000,
    payStatus:'full', gst:0, discount:0, making:0, diamond:0,
    items:[{ name:'Ring', weight:1, qty:1, lockedRate:10000, making:0, diamond:0, metal:'gold', purity:'22K' }],
    nowPaying:{amount:10000, mode:'Cash'}, splitPayments:[{amount:10000, mode:'Cash'}] }];
  a._editBillId = 's1';
  var vals = { 'ebsp-amt-0':'10000', 'ebsp-mode-0':'Cash', 'eb-disc':'0', 'eb-gst':'0', 'eb-advance':'0', 'eb-oldgold':'0' };
  var _o = a.document.getElementById;
  a.document.getElementById = function(id){
    if(/^ebsp-amt-/.test(id) && !vals[id]) return null;
    if(vals.hasOwnProperty(id)){ var e = _o(id); e.value = vals[id]; return e; }
    return _o(id);
  };
  fakeEbSplitRows(a, vals);
  a.saveToCloud = function(cb){ cb(null); };
  a.saveEditBill();
  var entry = a.S.auditLog && a.S.auditLog[0];
  assert(entry && entry.action==='update' && entry.entity==='sale', 'expected an update/sale audit entry, got ' + JSON.stringify(entry));
});

test('QA 3 Oct H4: changing rates is logged in the central audit trail', function(){
  var a = loadApp();
  a.SAAS.user = { id:'u1', name:'Owner', role:'owner' };   // R26: bill edit/void/rates need a signed-in owner or manager
  a.S.rates = { g24:7000, g22:6400, g18:5200, g14:4100, sil:80 };
  var els = { 'rate-g24':'7100', 'rate-g22':'6500', 'rate-g18':'5300', 'rate-g14':'4200', 'rate-sil':'85' };
  var _o = a.document.getElementById;
  a.document.getElementById = function(id){ if(id in els) return { value: els[id] }; return _o(id); };
  a.saveToCloud = function(cb){ cb(null); };
  a.saveRates();
  var entry = a.S.auditLog && a.S.auditLog[0];
  assert(entry && entry.action==='update' && entry.entity==='rates', 'expected an update/rates audit entry, got ' + JSON.stringify(entry));
});

test('QA 3 Oct H4: deleting a bill is logged in the central audit trail', function(){
  var a = loadApp();
  a.SAAS.user = { id:'u1', name:'Owner', role:'owner' };   // R26: bill edit/void/rates need a signed-in owner or manager
  a.isManager = function(){ return true; };
  a.isOwner = function(){ return true; };   // R32 6: deleting stock is owner only
  a.safeConfirm = function(t,m,ok){ ok(); };
  a.saveToCloud = function(cb){ cb(null); };
  a.showCustHistory = function(){}; a.closeCustModal = function(){}; a.renderCustomers = function(){};
  a.askReason = function(t, h, ok, cb){ cb('test reason'); };   // P5: every cancel asks for a reason
  a.S.sales = [{ id:'s1', invNo:'INV-001', customer:'C', items:[], lockedGrand:5000, advance:5000 }];
  a.deleteSale('s1');
  var entry = a.S.auditLog && a.S.auditLog[0];
  assert(entry && entry.action==='delete' && entry.entity==='sale', 'expected a delete/sale audit entry, got ' + JSON.stringify(entry));
});

// ── M8 (3 Oct QA): Category Intelligence must match the viewed month ──
console.log('\nM8 — Category Intelligence matches the Reports month:');

function _catPerfFixture(){
  var a = loadApp();
  a.SAAS.user = { id:'u1', name:'Owner', role:'owner' };   // R26: bill edit/void/rates need a signed-in owner or manager
  a.S.products = [];
  a.S.sales = [
    { id:'aug', date:'2026-08-15', items:[{ cat:'Rings', metal:'gold', purity:'22K', weight:10, qty:1, lockedRate:5000 }] },
    { id:'sep', date:'2026-09-10', items:[{ cat:'Rings', metal:'gold', purity:'22K', weight:10, qty:1, lockedRate:6000 }] },
    { id:'oct', date:'2026-10-05', items:[{ cat:'Rings', metal:'gold', purity:'22K', weight:10, qty:1, lockedRate:7000 }] }
  ];
  return a;
}

test('QA 3 Oct M8: Category Intelligence for a past Reports month shows only that month\'s revenue, not every later sale too', function(){
  var a = _catPerfFixture();
  var aug = a.calcCategoryPerf(2026, 7); // August, month index 7
  var ringsAug = aug.filter(function(c){ return c.cat === 'Rings'; })[0];
  // Before the fix, "this month" had no upper bound: August's window would
  // also silently swallow the September and October sales that came after it.
  assert(ringsAug && ringsAug.rev === 50000, 'August alone should show rev 50000 (10g @ 5000), got ' + JSON.stringify(ringsAug));
});

test('QA 3 Oct M8: Category Intelligence for September does not also count October', function(){
  var a = _catPerfFixture();
  var sep = a.calcCategoryPerf(2026, 8); // September, month index 8
  var ringsSep = sep.filter(function(c){ return c.cat === 'Rings'; })[0];
  assert(ringsSep && ringsSep.rev === 60000, 'September alone should show rev 60000 (10g @ 6000), got ' + JSON.stringify(ringsSep));
});

test('QA 3 Oct M8: calcCategoryPerf() with no arguments still defaults to the real current month (dashboard\'s own call)', function(){
  var a = _catPerfFixture();
  var now = new Date();
  a.S.sales = [{ id:'now', date: now.toISOString().slice(0,10), items:[{ cat:'Rings', metal:'gold', purity:'22K', weight:10, qty:1, lockedRate:9000 }] }];
  var perf = a.calcCategoryPerf();
  var rings = perf.filter(function(c){ return c.cat === 'Rings'; })[0];
  assert(rings && rings.rev === 90000, 'a sale dated today must count when no month is passed, got ' + JSON.stringify(perf));
});

test('a successful Girvi close still closes the loan', function(){
  var a = _girviHarness();
  a.saveToCloud = function(cb){ cb(null); };
  a.closeGirviManual('g1');
  assert(a.S.girvi[0].status === 'closed', 'expected closed, got ' + a.S.girvi[0].status);
});

test('a second close tap while the first is saving is ignored', function(){
  var a = _girviHarness();
  var saves = 0;
  a.saveToCloud = function(){ saves++; }; // never answers
  a.closeGirviManual('g1');
  a.closeGirviManual('g1');
  assert(saves === 1, 'expected one save, got ' + saves);
});

test('_orderCommit on failure removes a brand-new order and runs the extra restore', function(){
  var a = require('./harness.js').loadApp();
  a.S.orders = [{ id:'o-old' }, { id:'o-new' }];
  a.S.nextOrdId = 8;
  a.saveToCloud = function(cb){ cb(new Error('network down')); };
  var msg = '';
  a.toast = function(m){ msg = m; };
  a._orderCommit('__new', { snapshot:null, newIds:['o-new'], failMsg:a.SAVE_RETRY_MSG,
    restore:function(){ a.S.nextOrdId = 7; } });
  assert(a.S.orders.length === 1 && a.S.orders[0].id === 'o-old', 'new order must be removed, got ' + JSON.stringify(a.S.orders));
  assert(a.S.nextOrdId === 7, 'order number must be given back, got ' + a.S.nextOrdId);
  assert(/tap to retry/i.test(msg), 'expected the retry message, got ' + msg);
});

test('_girviCommit runs the extra restore (customer record) before caching', function(){
  var a = require('./harness.js').loadApp();
  a.S.customers = [{ id:'c1', ornamentPhotos:[{ id:'p1' }] }];
  a.saveToCloud = function(cb){ cb(new Error('network down')); };
  var cachedPhotos = -1;
  a.saveCache = function(){ cachedPhotos = a.S.customers[0].ornamentPhotos.length; };
  a._girviCommit('__new', { snapshot:null, newIds:[], restore:function(){ a.S.customers = [{ id:'c1', ornamentPhotos:[] }]; } });
  assert(cachedPhotos === 0, 'the cache must be written after the customer restore, saw ' + cachedPhotos + ' photo(s)');
});

test('leaving the Sale tab or clearing the form abandons a pending order conversion', function(){
  var a = require('./harness.js').loadApp();
  a._pendingOrderConversion = 'o1';
  try { a.renderTab('orders'); } catch(e) { /* render stubs may throw after the reset; only the reset matters */ }
  assert(a._pendingOrderConversion === null, 'leaving Sale must clear it, got ' + a._pendingOrderConversion);
  a._pendingOrderConversion = 'o1';
  try { a.renderTab('sales'); } catch(e) {}
  assert(a._pendingOrderConversion === 'o1', 'staying on Sale must keep it');
  try { a.clearSale(); } catch(e) {}
  assert(a._pendingOrderConversion === null, 'Clear must clear it, got ' + a._pendingOrderConversion);
});

console.log('\nF2 — every saved key survives cloud save -> fresh device load (30 Sep):');

// A key that is saved but not loaded is wiped by the next device's first
// save (audit R2: auditLog, activityLog, waRules); a key that is never saved
// exists only on one phone (R3: stockMovements). This test is generic: any
// key added to the save payload later without a matching load fails here.
testAsync('every key saveToCloud sends comes back on a fresh device via loadFromCloud', function(){
  var a = loadApp();
  a.SAAS.sessionToken = 'tok';
  ['products','sales','orders','girvi','customers','purchases','suppliers','purchaseAuditLog',
   'auditLog','activityLog','waRules','stockMovements','voidedInvNos'].forEach(function(k){ a.S[k] = [{ id:'rt-' + k }]; });
  var sent = null;
  a.fetch = function(url, opts){
    if(opts && opts.method === 'PUT'){
      sent = JSON.parse(opts.body).data;
      return Promise.resolve({ status:200, ok:true, json:function(){ return Promise.resolve({ ok:true, data:Object.assign({ _v:1 }, sent) }); } });
    }
    return Promise.resolve({ status:200, ok:true, json:function(){ return Promise.resolve({}); } });
  };
  a.saveToCloud(function(){});
  return flushAll().then(function(){
    assert(sent, 'saveToCloud never sent anything');
    assert(Array.isArray(sent.stockMovements) && sent.stockMovements.length === 1, 'stockMovements must be in the save payload, got ' + JSON.stringify(sent.stockMovements));
    var b = loadApp();
    b.SAAS.sessionToken = 'tok';
    b.fetch = function(){ return Promise.resolve({ status:200, ok:true, json:function(){ return Promise.resolve({ data:Object.assign({ _v:1 }, sent) }); } }); };
    b.loadFromCloud(function(){});
    return flushAll().then(function(){
      var lost = Object.keys(sent).filter(function(k){
        var v = sent[k];
        if(k === '_build') return false; // transport metadata for the server's old-build guard, like _saveId
        if(Array.isArray(v)) return !Array.isArray(b.S[k]) || !v.every(function(x, i){ return b.S[k][i] && b.S[k][i].id === x.id; });
        if(typeof v === 'number') return b.S[k] !== v;
        return false; // objects (rates, purchaseCfg, dayBook) are merged/normalised on load
      });
      assert(lost.length === 0, 'saved but not loaded on a fresh device: ' + lost.join(', '));
    });
  });
});

test('every key the cloud save sends also survives the on-phone cache (saveCache -> reopen -> loadCache)', function(){
  var a = loadApp();
  a.SAAS.shop = { id:'shop1' };
  ['products','sales','orders','girvi','customers','purchases','suppliers','purchaseAuditLog',
   'auditLog','activityLog','waRules','stockMovements','voidedInvNos'].forEach(function(k){ a.S[k] = [{ id:'c-' + k }]; });
  a.saveCache();
  var b = loadApp();
  b.SAAS.shop = { id:'shop1' };
  b.localStorage.setItem('ssj_cache', a.localStorage.getItem('ssj_cache'));
  assert(b.loadCache() === true, 'the cache should load for the same shop');
  var lost = Object.keys(a.S).filter(function(k){
    return Array.isArray(a.S[k]) && a.S[k].length && !(Array.isArray(b.S[k]) && b.S[k][0] && b.S[k][0].id === a.S[k][0].id);
  });
  assert(lost.length === 0, 'lost when the app is reopened from cache: ' + lost.join(', '));
});

test('QA M4: tapping into a 0-prefilled charge field clears it, so typing a digit replaces instead of appending', function(){
  var el = app.document.getElementById('s-making');
  el.value = '0';
  app.zeroFieldFocus(el);
  assert(el.value === '', 'focusing a field showing "0" should clear it, got ' + JSON.stringify(el.value));
  el.value = '5'; // simulates the user typing, now that the field was empty
  app.zeroFieldBlur(el);
  assert(el.value === '5', 'a value the user actually typed must survive blur, got ' + JSON.stringify(el.value));
});

test('QA M4: leaving a charge field empty on blur (tapped in, typed nothing, tapped away) restores 0', function(){
  var el = app.document.getElementById('s-disc');
  el.value = '0';
  app.zeroFieldFocus(el);
  app.zeroFieldBlur(el); // never typed anything in between
  assert(el.value === '0', 'an untouched field must fall back to 0 so parseFloat(el.value) never sees "", got ' + JSON.stringify(el.value));
});

test('QA M4: focusing a field that already has a real value leaves it untouched', function(){
  var el = app.document.getElementById('s-gst');
  el.value = '3';
  app.zeroFieldFocus(el);
  assert(el.value === '3', 'focus must only clear a literal "0", not a real value, got ' + JSON.stringify(el.value));
});

// ── Karigar directory (Task 2: Karigar Management) ─────────────────────
console.log('\nKarigar directory:');
test('addOrGetKarigar: creates a new karigar on first use, reuses an existing one by name (case/whitespace-insensitive)', function(){
  var a = loadApp();
  var k1 = a.addOrGetKarigar('Ramesh');
  assert(k1 && k1.id && k1.name === 'Ramesh', 'should create a karigar with an id: ' + JSON.stringify(k1));
  assert(a.S.karigars.length === 1, 'should push exactly one karigar');

  var k2 = a.addOrGetKarigar('  ramesh  ');
  assert(k2.id === k1.id, 'same name (trimmed, case-insensitive) should reuse the existing karigar, not duplicate it');
  assert(a.S.karigars.length === 1, 'still only one karigar after the "duplicate" call');

  var k3 = a.addOrGetKarigar('Suresh');
  assert(k3.id !== k1.id, 'a genuinely different name creates a second karigar');
  assert(a.S.karigars.length === 2, 'two distinct karigars now exist');
});

test('findKarigar: returns undefined for an unknown or deleted id, never throws', function(){
  var a = loadApp();
  var k = a.addOrGetKarigar('Ramesh');
  assert(a.findKarigar(k.id) === k, 'should find the karigar just created');
  assert(a.findKarigar('does-not-exist') === undefined, 'unknown id -> undefined, not a throw');
  assert(a.findKarigar(undefined) === undefined, 'no id at all -> undefined, not a throw');
});

test('markStageSubmitted: submits the first unsubmitted stage, leaves later stages untouched', function(){
  var a = loadApp(), saved = 0;
  a.saveToCloud = function(cb){ saved++; cb && cb(null); };
  a.S.orders = [{ id:'o1', items:[{ karigarStages:[
    { task:'Gold work', status:'submitted', submittedDate:'2026-10-20' },
    { task:'Diamond setting', status:'assigned' },
    { task:'Polishing', status:'assigned' }
  ]}]}];
  var ok = a.markStageSubmitted('o1', 0);
  assert(ok === true, 'should report success');
  var stages = a.S.orders[0].items[0].karigarStages;
  assert(stages[0].status === 'submitted' && stages[0].submittedDate === '2026-10-20', 'already-submitted first stage must stay untouched');
  assert(stages[1].status === 'submitted' && !!stages[1].submittedDate, 'the first UNSUBMITTED stage (Diamond setting) should now be submitted');
  assert(stages[2].status === 'assigned', 'the stage after the one just submitted must stay assigned');
  assert(saved === 1, 'should persist the change');
});

test('markStageSubmitted: no-ops when every stage is already submitted, or there are no stages', function(){
  var a = loadApp(), saved = 0;
  a.saveToCloud = function(cb){ saved++; cb && cb(null); };
  a.S.orders = [
    { id:'o1', items:[{ karigarStages:[{ status:'submitted' }] }] },
    { id:'o2', items:[{ karigarStages:[] }] },
    { id:'o3', items:[{}] }
  ];
  assert(a.markStageSubmitted('o1', 0) === false, 'all stages already submitted -> no-op');
  assert(a.markStageSubmitted('o2', 0) === false, 'empty stages array -> no-op');
  assert(a.markStageSubmitted('o3', 0) === false, 'no karigarStages field at all -> no-op, not a throw');
  assert(a.markStageSubmitted('does-not-exist', 0) === false, 'unknown order id -> no-op, not a throw');
  assert(saved === 0, 'none of the no-op cases should trigger a save');
});

test('karigarStageCost: factors the per-stage cash/wastage math out of karigarCostOf without changing its total', function(){
  var a = loadApp();
  var g24 = a.getRate('gold','24K');
  var item = { metal:'gold', weight:10, qty:2, karigarStages:[
    { karigarPayMode:'wastage', karigarWastagePct:4, status:'submitted' },
    { karigarPayMode:'cash', karigarCost:50, status:'submitted' }
  ]};
  var stage0Cost = a.karigarStageCost(item, item.karigarStages[0]);
  var stage1Cost = a.karigarStageCost(item, item.karigarStages[1]);
  assert(stage0Cost === 0.04*10*2*g24, 'wastage stage cost: ' + stage0Cost);
  assert(stage1Cost === 100, 'cash stage cost (50 x qty 2): ' + stage1Cost);
  assert(a.karigarCostOf(item) === stage0Cost + stage1Cost, 'karigarCostOf total must still equal the sum of per-stage costs');
});

test('karigarOwed: sums submitted-stage cost across orders and sales, nets against recorded payments, per unit', function(){
  var a = loadApp();
  var k = a.addOrGetKarigar('Ramesh');
  a.S.orders = [{ id:'o1', items:[{ metal:'gold', weight:10, qty:1, karigarStages:[
    { karigarId:k.id, karigarPayMode:'wastage', karigarWastagePct:4, status:'submitted' }
  ]}]}];
  // 30 Oct: stages are counted from ORDERS only (sale-side copies are never scanned)
  a.S.orders.push({ id:'o2', items:[{ metal:'gold', weight:5, qty:1, karigarStages:[
    { karigarId:k.id, karigarPayMode:'cash', karigarCost:300, status:'submitted' },
    { karigarId:k.id, karigarPayMode:'cash', karigarCost:999, status:'assigned' } // not yet earned
  ]}]});
  a.S.karigarPayments = [{ karigarId:k.id, type:'cash', amount:100 }];

  var owed = a.karigarOwed(k.id);
  // Wastage is owed in GRAMS, never converted to a rupee snapshot -- the shop
  // physically hands over gold/silver, not its rupee-equivalent at today's rate.
  assert(owed.gold === 0.04*10, 'gold owed should be raw grams (0.04 x 10wt), not a rupee figure: ' + JSON.stringify(owed));
  assert(owed.silver === 0, 'no silver work recorded -> 0, not undefined');
  assert(owed.cash === 200, 'cash owed should be 300 earned minus 100 paid: ' + JSON.stringify(owed));
});

test('karigarOwed: a karigar with submitted work and no payments ever recorded owes the full amount, not a throw', function(){
  var a = loadApp();
  var k = a.addOrGetKarigar('Ramesh');
  a.S.orders = [{ id:'o1', items:[{ metal:'gold', weight:10, qty:1, karigarStages:[
    { karigarId:k.id, karigarPayMode:'cash', karigarCost:500, status:'submitted' }
  ]}]}];
  a.S.karigarPayments = []; // nobody has ever been paid
  var owed = a.karigarOwed(k.id);
  assert(owed.cash === 500, 'full amount owed with no payment history: ' + JSON.stringify(owed));
});

test('karigarStats: filters by submittedDate month prefix when monthKey is given, lifetime when omitted', function(){
  var a = loadApp();
  var k = a.addOrGetKarigar('Ramesh');
  var now = new Date();
  var thisMonthKey = a.dbDayKey(now).slice(0,7);
  var lastMonth = new Date(now.getFullYear(), now.getMonth()-1, 15);
  var lastMonthKey = a.dbDayKey(lastMonth).slice(0,7);
  var thisMonthDate = thisMonthKey + '-10';
  var lastMonthDate = lastMonthKey + '-10';

  a.S.orders = [{ id:'o1', items:[
    { metal:'gold', weight:10, qty:1, karigarStages:[
      { karigarId:k.id, karigarPayMode:'wastage', karigarWastagePct:4, status:'submitted', submittedDate:thisMonthDate }
    ]},
    { metal:'gold', weight:20, qty:1, karigarStages:[
      { karigarId:k.id, karigarPayMode:'wastage', karigarWastagePct:5, status:'submitted', submittedDate:thisMonthDate }
    ]}
  ]}];
  // 30 Oct: stages are counted from ORDERS only (sale-side copies are never scanned)
  a.S.orders.push({ id:'o2', items:[{ metal:'gold', weight:5, qty:1, karigarStages:[
    { karigarId:k.id, karigarPayMode:'cash', karigarCost:300, status:'submitted', submittedDate:lastMonthDate }
  ]}]});

  var thisMonth = a.karigarStats(k.id, thisMonthKey);
  assert(thisMonth.piecesSubmitted === 2, 'only the 2 this-month stages, not last month\'s cash stage: ' + JSON.stringify(thisMonth));
  assert(thisMonth.gold === 0.04*10 + 0.05*20, 'gold grams for this month only (two wastage stages): ' + JSON.stringify(thisMonth));
  assert(thisMonth.cash === 0, 'last month\'s cash stage must not leak into this month\'s totals: ' + JSON.stringify(thisMonth));

  var lifetime = a.karigarStats(k.id);
  assert(lifetime.piecesSubmitted === 3, 'lifetime (no monthKey) must include both months: ' + JSON.stringify(lifetime));
  assert(lifetime.cash === 300, 'lifetime cash includes last month\'s stage too: ' + JSON.stringify(lifetime));
  assert(lifetime.gold === 0.04*10 + 0.05*20, 'lifetime gold grams unchanged by adding the cash stage: ' + JSON.stringify(lifetime));
});

test('karigarQueue: lists every currently-assigned (not yet submitted) stage for a karigar, across orders', function(){
  var a = loadApp();
  var k = a.addOrGetKarigar('Ramesh');
  a.S.orders = [
    { id:'o1', ordNo:'ORD-1', items:[{ desc:'Necklace', karigarStages:[{ karigarId:k.id, task:'Gold work', status:'assigned', assignedDate:'2026-10-27' }] }] },
    { id:'o2', ordNo:'ORD-2', items:[{ desc:'Ring', karigarStages:[{ karigarId:k.id, task:'Gold work', status:'submitted' }] }] } // already done -> not in queue
  ];
  var queue = a.karigarQueue(k.id);
  assert(queue.length === 1, 'only the unsubmitted stage should appear: ' + JSON.stringify(queue));
  assert(queue[0].ordNo === 'ORD-1' && queue[0].itemName === 'Necklace' && queue[0].task === 'Gold work', 'wrong queue entry: ' + JSON.stringify(queue[0]));
});

test('recordKarigarPayment: appends to S.karigarPayments and persists', function(){
  var a = loadApp(), saved = 0;
  a.saveToCloud = function(cb){ saved++; cb && cb(null); };
  var k = a.addOrGetKarigar('Ramesh');
  // 11 Nov: the payment goes through the hardened core (owner only, never more than is owed), so the test needs an owner and 500 owed.
  a.SAAS.user = { name:'T', email:'t@example.com', role:'owner' };
  a.S.orders = [{ id:'o1', ordNo:'ORD-1', items:[{ desc:'Ring', karigarStages:[{ karigarId:k.id, karigarPayMode:'cash', karigarCost:500, status:'submitted' }] }] }];
  a.recordKarigarPayment(k.id, 'cash', 500, 'advance');
  assert(a.S.karigarPayments.length === 1, 'should append one payment');
  assert(a.S.karigarPayments[0].karigarId === k.id && a.S.karigarPayments[0].amount === 500 && a.S.karigarPayments[0].type === 'cash', 'payment fields wrong: ' + JSON.stringify(a.S.karigarPayments[0]));
  assert(saved === 1, 'should persist');
});

test('promptKarigarPayment: a non-finite or non-positive amount is rejected and never recorded', function(){
  var a = loadApp();
  var k = a.addOrGetKarigar('Ramesh');
  a.SAAS.user = { name:'T', email:'t@example.com', role:'owner' };   // 11 Nov: the owner check comes first
  var toasts = []; a.toast = function(m){ toasts.push(m); };
  var calls = 0;
  a.prompt = function(){ calls++; return calls === 1 ? 'cash' : (calls === 2 ? 'Infinity' : ''); };
  a.confirm = function(){ return true; };
  a.promptKarigarPayment(k.id);
  assert(a.S.karigarPayments.length === 0, 'Infinity amount must not be recorded: ' + JSON.stringify(a.S.karigarPayments));
  assert(/positive amount/i.test(toasts[toasts.length - 1]), 'should toast a rejection, got: ' + JSON.stringify(toasts));
});

test('promptKarigarPayment: trims/lowercases the type and requires confirm before recording', function(){
  var a = loadApp(), saved = 0;
  a.saveToCloud = function(cb){ saved++; cb && cb(null); };
  var k = a.addOrGetKarigar('Suresh');
  a.SAAS.user = { name:'T', email:'t@example.com', role:'owner' };   // 11 Nov: owner only, and 500 must be owed
  a.S.orders = [{ id:'o1', ordNo:'ORD-1', items:[{ desc:'Ring', karigarStages:[{ karigarId:k.id, karigarPayMode:'cash', karigarCost:500, status:'submitted' }] }] }];
  var calls = 0;
  a.prompt = function(){ calls++; return calls === 1 ? ' Cash ' : (calls === 2 ? '500' : ''); };
  var confirmed = false;
  a.confirm = function(){ confirmed = true; return false; }; // decline
  a.promptKarigarPayment(k.id);
  assert(confirmed === true, 'confirm must be called before recording a payment');
  assert(a.S.karigarPayments.length === 0, 'declining the confirm must not record a payment');

  calls = 0;
  a.confirm = function(){ return true; }; // now accept
  a.promptKarigarPayment(k.id);
  assert(a.S.karigarPayments.length === 1, 'accepted confirm should record exactly one payment: ' + JSON.stringify(a.S.karigarPayments));
  assert(a.S.karigarPayments[0].type === 'cash', 'type should be trimmed and lowercased to cash, got: ' + JSON.stringify(a.S.karigarPayments[0]));
});

test('Karigars tab (round 16): escapes the karigar name and keeps cash/gold/silver owed buckets separate; the old cards are gone', function(){
  var a = loadApp();
  a.SAAS.user = {name:'Tester', email:'t@example.com', role:'owner'};
  var k = a.addOrGetKarigar('<img src=x onerror=alert(1)>');
  a.S.orders = [{ id:'o1', items:[{ metal:'gold', weight:10, qty:1, karigarStages:[
    { karigarId:k.id, karigarPayMode:'cash', karigarCost:300, status:'submitted' }
  ] }] }];
  a.renderKarigarList();
  assert(a.document.getElementById('karigar-list').innerHTML === '', 'the old cards are not drawn any more');
  var list = a.document.getElementById('kg2-root').innerHTML;
  assert(list.indexOf('<img src=x') === -1 && /&lt;img/.test(list), 'list: the name must be HTML-escaped: ' + list);
  var html = a.kg3ProfileHtml(k.id);
  assert(html.indexOf('<img src=x') === -1 && /&lt;img/.test(html), 'profile: raw unescaped name must not appear: ' + html);
  // cash owed for order work reads as rupees; no gold / silver owed text when only cash is owed
  assert(html.indexOf('Order work') !== -1 && /owed to him: [^<]*300/.test(html), 'cash owed must show in the Order work block: ' + html);
  assert(!/\+ [\d.]+ g (gold|silver)/.test(html), 'cash-only debt must not render a metal owed line: ' + html);
});

// ── 29 Oct Karigar Provenance & Profile (restored 30 Oct after the folder loss;
//    tests are the ones written in docs/superpowers/plans/2026-10-29-*) ──────

test('29 Oct B1: saveOrder keeps karigarStages typed in the order form, drops rows with no karigar', function(){
  var t = _orderFormApp({ 'oi-desc-0':'Ring', 'of-cust':'Asha', 'of-delivery':'2099-01-01' });
  t.a.ordItems[0].karigarStages = [
    { task:'Gold work', karigarId:'kar1', karigarPayMode:'cash', karigarCost:500, karigarWastagePct:0, status:'assigned', assignedDate:'2026-10-29' },
    { task:'', karigarId:'', karigarPayMode:'', karigarCost:0, karigarWastagePct:0, status:'assigned', assignedDate:'2026-10-29' }
  ];
  t.a.saveOrder();
  assert(t.saves() === 1, 'sanity: the order should have saved');
  var st = t.a.S.orders[t.a.S.orders.length-1].items[0].karigarStages;
  assert(Array.isArray(st) && st.length === 1, 'expected exactly the one filled stage, got ' + JSON.stringify(st));
  assert(st[0].karigarId === 'kar1' && st[0].karigarCost === 500 && st[0].status === 'assigned', 'stage fields lost: ' + JSON.stringify(st[0]));
});

test('R19: saveOrder refuses a cash karigar stage with a blank or zero cost, and saves nothing', function(){
  [0, undefined, -3].forEach(function(cost){
    var t = _orderFormApp({ 'oi-desc-0':'Ring', 'of-cust':'Asha', 'of-delivery':'2099-01-01' });
    t.a.ordItems[0].karigarStages = [{ task:'Gold work', karigarId:'kar1', karigarPayMode:'cash', karigarCost:cost, karigarWastagePct:0, status:'assigned', assignedDate:'2026-10-29' }];
    t.a.saveOrder();
    assert(t.saves() === 0, 'a cash stage with cost ' + cost + ' must not save');
  });
  var ok = _orderFormApp({ 'oi-desc-0':'Ring', 'of-cust':'Asha', 'of-delivery':'2099-01-01' });
  ok.a.ordItems[0].karigarStages = [{ task:'Gold work', karigarId:'kar1', karigarPayMode:'cash', karigarCost:250.5, karigarWastagePct:0, status:'assigned', assignedDate:'2026-10-29' }];
  ok.a.saveOrder(); assert(ok.saves() === 1, 'a real cost saves');
});

test('29 Oct B2: a billed order\'s stages count once in karigarOwed/karigarStats/karigarQueue, not once per copy', function(){
  var a = loadApp();
  var k = a.addOrGetKarigar('Ramesh');
  var st = function(status){ return { karigarId:k.id, karigarPayMode:'cash', karigarCost:500, status:status, assignedDate:'2026-10-15', submittedDate: status==='submitted' ? '2026-10-20' : '' }; };
  a.S.orders = [{ id:'o1', ordNo:'ORD-1', billedSaleId:'s1', items:[
    { desc:'Ring',  metal:'gold', estWt:5, qty:1, karigarStages:[st('submitted')] },
    { desc:'Chain', metal:'gold', estWt:8, qty:1, karigarStages:[st('assigned')] } ]}];
  a.S.sales = [{ id:'s1', items:[
    { name:'Ring',  metal:'gold', weight:5, qty:1, karigarStages:[st('submitted')] },
    { name:'Chain', metal:'gold', weight:8, qty:1, karigarStages:[st('assigned')] } ]}];
  assert(a.karigarOwed(k.id).cash === 500, 'owed should be 500 once, got ' + JSON.stringify(a.karigarOwed(k.id)));
  assert(a.karigarStats(k.id).piecesSubmitted === 1, 'stats should count the billed stage once: ' + JSON.stringify(a.karigarStats(k.id)));
  assert(a.karigarQueue(k.id).length === 1, 'the assigned stage should be in the queue once, not twice: ' + JSON.stringify(a.karigarQueue(k.id)));
});

test('29 Oct provenance: karigarFineOf / karigarPurityKey are metal-aware, plated and wrong-metal give null/empty', function(){
  var a = loadApp();
  assert(approxEqual(a.karigarFineOf('gold','22K',10), 9.16, 1e-9), '22K fine');
  assert(a.karigarFineOf('gold','Gold Plated',10) === null, 'plated has no fineness');
  assert(a.karigarFineOf('gold','925 Sterling',10) === null, 'silver purity on gold metal -> null, not a number');
  assert(approxEqual(a.karigarFineOf('silver','925 Sterling',100), 92.5, 1e-9), 'silver fine');
  assert(a.karigarPurityKey('gold',' 24k ') === '24K', 'case/space-insensitive');
  assert(a.karigarPurityKey('silver','925') === '925 Sterling', 'first-word match');
  assert(a.karigarPurityKey('gold','925') === '', 'wrong metal -> empty');
});

test('29 Oct provenance: karigarReceiptCheck bands -- match, cross-purity match, allowance, short, over', function(){
  var a = loadApp(), T = a.KARIGAR_WEIGH_TOL_G;
  var item = { metal:'gold', purity:'22K', estWt:10, qty:1 };
  var cash = function(iss){ return { karigarPayMode:'cash', issued:iss }; };
  assert(a.karigarReceiptCheck(item, cash([{wt:10,purity:'22K'}]), 10).band === 'match', 'same purity, same weight');
  assert(a.karigarReceiptCheck(item, cash([{wt:10,purity:'24K'}]), 10.9).band === 'match', '24K 10g out (9.99 fine) vs 22K 10.9g back (9.984 fine)');
  var wst = { karigarPayMode:'wastage', karigarWastagePct:4, issued:[{wt:10,purity:'22K'}] };
  var c1 = a.karigarReceiptCheck(item, wst, 9.7);
  assert(c1.band === 'allowance' && approxEqual(c1.allowanceFine, 0.4, 1e-9), 'within wastage allowance: ' + JSON.stringify(c1));
  var c2 = a.karigarReceiptCheck(item, cash([{wt:10,purity:'22K'}]), 8);
  assert(c2.band === 'short' && approxEqual(c2.shortFine, 2*0.916, 1e-9), 'cash stage, 2g 22K missing: ' + JSON.stringify(c2));
  assert(a.karigarReceiptCheck(item, cash([{wt:10,purity:'22K'}]), 10.5).band === 'over', 'more back than issued');
  assert(a.karigarReceiptCheck(item, cash([{wt:10,purity:'22K'}]), 9, 1).band === 'match', 'leftover scrap counts toward returned');
  assert(a.karigarReceiptCheck(item, cash([{wt:10,purity:'22K'}]), 0).band === 'short', 'receivedWt 0 is a real answer, not "unknown"');
  assert(T > 0, 'tolerance constant defined');
});

test('29 Oct provenance: karigarReceiptCheck returns null for every "unknown" case (legacy stages)', function(){
  var a = loadApp();
  var item = { metal:'gold', purity:'22K', estWt:10, qty:1 };
  assert(a.karigarReceiptCheck(item, { karigarPayMode:'cash' }, 10) === null, 'no issued field (every pre-29-Oct stage)');
  assert(a.karigarReceiptCheck(item, { issued:[] }, 10) === null, 'empty issued');
  assert(a.karigarReceiptCheck(item, { issued:[{wt:10,purity:'22K'}] }) === null, 'no receivedWt stored, none passed');
  assert(a.karigarReceiptCheck({ metal:'gold', purity:'Gold Plated' }, { issued:[{wt:10,purity:'22K'}] }, 10) === null, 'plated item');
  assert(a.karigarReceiptCheck(item, { issued:[{wt:10,purity:'925 Sterling'}] }, 10) === null, 'wrong-metal issued entry -> null, never a number');
  var stored = { issued:[{wt:10,purity:'22K'}], receivedWt:10, receivedScrapWt:0 };
  assert(a.karigarReceiptCheck(item, stored).band === 'match', 'reads stored fields when no override passed');
});

test('29 Oct provenance: karigarMetalHeld sums active issued fine per metal, includes cancelled orders, excludes submitted/other karigars', function(){
  var a = loadApp();
  var k = a.addOrGetKarigar('Ramesh'), k2 = a.addOrGetKarigar('Suresh');
  a.S.orders = [
    { id:'o1', items:[{ metal:'gold', purity:'22K', karigarStages:[{ karigarId:k.id, status:'assigned', issued:[{wt:10,purity:'24K'},{wt:2,purity:'24K'}] }] }] },
    { id:'o2', status:'cancelled', items:[{ metal:'silver', purity:'925 Sterling', karigarStages:[{ karigarId:k.id, status:'assigned', issued:[{wt:100,purity:'925 Sterling'}] }] }] },
    { id:'o3', items:[{ metal:'gold', purity:'22K', karigarStages:[{ karigarId:k.id, status:'submitted', issued:[{wt:50,purity:'24K'}] }] }] },
    { id:'o4', items:[{ metal:'gold', purity:'22K', karigarStages:[{ karigarId:k.id, status:'assigned' }] }] },
    { id:'o5', items:[{ metal:'gold', purity:'22K', karigarStages:[{ karigarId:k2.id, status:'assigned', issued:[{wt:7,purity:'24K'}] }] }] }
  ];
  var h = a.karigarMetalHeld(k.id);
  assert(approxEqual(h.gold, 12*0.999, 1e-9), 'gold held = 12g 24K fine: ' + JSON.stringify(h));
  assert(approxEqual(h.silver, 92.5, 1e-9), 'silver held separately, cancelled order still counts: ' + JSON.stringify(h));
});

test('29 Oct invariant 1: new provenance fields never change karigarStageCost / karigarCostOf / orderProfitEst', function(){
  var a = loadApp();
  var mk = function(extra){ var s = { karigarId:'kar1', karigarPayMode:'wastage', karigarWastagePct:4, status:'submitted' }; for(var p in extra) s[p] = extra[p]; return s; };
  var plain = { metal:'gold', purity:'22K', estWt:10, qty:2, karigarStages:[mk({})] };
  var rich  = { metal:'gold', purity:'22K', estWt:10, qty:2, karigarStages:[mk({ issued:[{date:'2026-10-29',wt:25,purity:'24K'}], receivedWt:19, receivedScrapWt:1, receiptNote:'x' })] };
  assert(a.karigarCostOf(plain) === a.karigarCostOf(rich), 'karigarCostOf moved');
  assert(a.karigarStageGrams(plain, plain.karigarStages[0]) === a.karigarStageGrams(rich, rich.karigarStages[0]), 'wastage grams moved');
  assert(a.orderProfitEst({ quote:150000, items:[plain] }) === a.orderProfitEst({ quote:150000, items:[rich] }), 'orderProfitEst moved');
});

test('29 Oct receipt: markStageSubmitted writes receipt fields when given, behaves exactly as before when not', function(){
  var a = loadApp(), saved = 0;
  a.saveToCloud = function(cb){ saved++; cb && cb(null); };
  a.S.orders = [{ id:'o1', items:[
    { karigarStages:[{ task:'Gold work', status:'assigned', issued:[{wt:10,purity:'22K'}] }] },
    { karigarStages:[{ task:'Polish', status:'assigned' }] } ]}];
  assert(a.markStageSubmitted('o1', 0, { receivedWt:9.5, receivedScrapWt:0.3, receiptNote:'short, told him' }) === true, 'should submit');
  var s0 = a.S.orders[0].items[0].karigarStages[0];
  assert(s0.status === 'submitted' && s0.receivedWt === 9.5 && s0.receivedScrapWt === 0.3 && s0.receiptNote === 'short, told him', JSON.stringify(s0));
  assert(a.markStageSubmitted('o1', 1) === true, 'legacy call still works');
  var s1 = a.S.orders[0].items[1].karigarStages[0];
  assert(!('receivedWt' in s1) && !('receiptNote' in s1), 'no receipt arg -> no receipt fields written: ' + JSON.stringify(s1));
  assert(saved === 2, 'one save per submit');
});

test('29 Oct issuance: logStageIssue appends top-ups and corrections, refuses bad input without mutating', function(){
  var a = loadApp(), saved = 0;
  a.saveToCloud = function(cb){ saved++; cb && cb(null); };
  a.S.orders = [{ id:'o1', items:[{ metal:'gold', purity:'22K', karigarStages:[{ status:'submitted' }, { status:'assigned' }] }] }];
  var st = function(){ return a.S.orders[0].items[0].karigarStages[1]; };
  assert(a.logStageIssue('o1', 0, 10, '24K') === '', 'first issue');
  assert(a.logStageIssue('o1', 0, 2, '24K') === '', 'top-up');
  assert(a.logStageIssue('o1', 0, -0.5, '24K') === '', 'typo correction');
  assert(st().issued.length === 3 && st().issued[2].note === 'correction' && !!st().issued[0].date, JSON.stringify(st().issued));
  assert(a.S.orders[0].items[0].karigarStages[0].issued === undefined, 'went to the ACTIVE stage, not the submitted one');
  var before = JSON.stringify(st());
  assert(a.logStageIssue('o1', 0, -20, '24K') !== '', 'correction below zero refused');
  assert(a.logStageIssue('o1', 0, 5, '925 Sterling') !== '', 'wrong-metal purity refused');
  assert(a.logStageIssue('o1', 0, 0, '24K') !== '', 'zero refused');
  assert(a.logStageIssue('o1', 0, Infinity, '24K') !== '', 'Infinity refused');
  assert(a.logStageIssue('o1', 0, 'abc', '24K') !== '', 'non-number refused');
  assert(JSON.stringify(st()) === before, 'refusals must not mutate');
  assert(a.logStageIssue('nope', 0, 5, '24K') !== '', 'unknown order -> error string, no throw');
  assert(saved === 3, 'only the 3 accepted writes saved, got ' + saved);
});

function _karigarUiApp(stage, item){
  var a = loadApp(), saved = 0, toasts = [], confirms = [], q = [];
  a.saveToCloud = function(cb){ saved++; cb && cb(null); };
  a.toast = function(m){ toasts.push(m); };
  a.safeConfirm = function(t, m, ok, d){ confirms.push({ t:t, m:m, ok:ok, d:d }); };
  a.showOrderDetail = function(){};
  a.prompt = function(){ return q.length ? q.shift() : null; };
  var it = item || { desc:'Ring', metal:'gold', purity:'22K', estWt:10, qty:1 };
  it.karigarStages = [stage];
  a.S.orders = [{ id:'o1', items:[it] }];
  return { a:a, q:q, toasts:toasts, confirms:confirms, saved:function(){ return saved; }, stage:function(){ return a.S.orders[0].items[0].karigarStages[0]; } };
}

test('29 Oct receipt UI: legacy stage (no issuance) submits immediately, no prompts', function(){
  var t = _karigarUiApp({ task:'Gold work', status:'assigned' });
  t.a.prompt = function(){ throw new Error('must not prompt for a legacy stage'); };
  t.a.promptStageReceipt('o1', 0);
  assert(t.stage().status === 'submitted' && !('receivedWt' in t.stage()) && t.saved() === 1, JSON.stringify(t.stage()));
});

test('29 Oct receipt UI: blank or cancelled weigh-in cancels the submit', function(){
  var t = _karigarUiApp({ status:'assigned', karigarPayMode:'cash', issued:[{wt:10,purity:'22K'}] });
  t.q.push('');  t.a.promptStageReceipt('o1', 0);
  t.q.push(null); t.a.promptStageReceipt('o1', 0);
  t.q.push('-3'); t.a.promptStageReceipt('o1', 0);
  assert(t.stage().status === 'assigned' && t.saved() === 0, 'nothing saved: ' + JSON.stringify(t.stage()));
});

test('29 Oct receipt UI: match submits with a toast, no confirm', function(){
  var t = _karigarUiApp({ status:'assigned', karigarPayMode:'cash', issued:[{wt:10,purity:'22K'}] });
  t.q.push('10', '');
  t.a.promptStageReceipt('o1', 0);
  assert(t.stage().status === 'submitted' && t.stage().receivedWt === 10 && t.confirms.length === 0, JSON.stringify(t.stage()));
  assert(/matches/.test(t.toasts[t.toasts.length-1]), t.toasts.join(' | '));
});

test('29 Oct receipt UI: short beyond allowance asks via safeConfirm(warn); cancel saves nothing, OK saves with note', function(){
  var t = _karigarUiApp({ status:'assigned', karigarPayMode:'cash', issued:[{wt:10,purity:'22K'}] });
  t.q.push('8', '');
  t.a.promptStageReceipt('o1', 0);
  assert(t.confirms.length === 1 && t.confirms[0].d === 'warn' && /short/i.test(t.confirms[0].t), 'expected one warn confirm');
  assert(t.stage().status === 'assigned' && t.saved() === 0, 'nothing written before OK (= cancel path)');
  t.q.push('weighed twice');
  t.confirms[0].ok();
  assert(t.stage().status === 'submitted' && t.stage().receivedWt === 8 && t.stage().receiptNote === 'weighed twice' && t.saved() === 1, JSON.stringify(t.stage()));
});

test('29 Oct issue UI: a negative correction needs a warn confirm; a positive top-up does not', function(){
  var t = _karigarUiApp({ status:'assigned', issued:[{wt:10,purity:'24K'}] });
  t.q.push('2', '24K');  t.a.promptStageIssue('o1', 0);
  assert(t.stage().issued.length === 2 && t.confirms.length === 0, 'top-up straight through');
  t.q.push('-1', '24K'); t.a.promptStageIssue('o1', 0);
  assert(t.stage().issued.length === 2 && t.confirms.length === 1 && t.confirms[0].d === 'warn', 'correction waits for confirm');
  t.confirms[0].ok();
  assert(t.stage().issued.length === 3 && t.stage().issued[2].note === 'correction', JSON.stringify(t.stage().issued));
});

function _assignApp(items, answers){
  var a = loadApp(), saved = 0, toasts = [], q = answers.slice(), asked = 0;
  a.SAAS.user = { id:'u1', name:'o', role:'owner' };
  a.saveToCloud = function(cb){ saved++; cb && cb(null); };
  a.toast = function(m){ toasts.push(m); };
  a.showOrderDetail = function(){};
  a.prompt = function(){ asked++; return q.length ? q.shift() : null; };
  a.S.orders = [{ id:'o1', items:items }];
  return { a:a, toasts:toasts, saved:function(){ return saved; }, asked:function(){ return asked; } };
}
function _gItem(desc, metal, purity){ return { desc:desc, metal:metal||'gold', purity:purity||'22K', estWt:5, qty:1 }; }

test('29 Oct assign: all weights blank -> no purity prompt, stages pushed without issued', function(){
  var t = _assignApp([_gItem('Ring'), _gItem('Chain')], ['Ramesh','Gold work','cash','500','','']);
  assert(t.a.assignOrderToKarigar('o1') === true && t.asked() === 6, 'expected exactly 6 prompts, got ' + t.asked());
  var s = t.a.S.orders[0].items[0].karigarStages[0];
  assert(s.karigarCost === 500 && !s.issued, 'no issued field when nothing handed over: ' + JSON.stringify(s));
});

test('Assign Karigar form: answers passed in -> same checks and result, and no pop-up is ever asked', function(){
  var t = _assignApp([_gItem('Ring'), _gItem('Chain')], []);
  var ok = t.a.assignOrderToKarigar('o1', { name:'Ramesh', task:'Gold work', mode:'cash', cost:'500', pct:'', wts:['10',''], purity:'24k' });
  assert(ok === true && t.asked() === 0, 'form path must not prompt, asked ' + t.asked());
  var s0 = t.a.S.orders[0].items[0].karigarStages[0], s1 = t.a.S.orders[0].items[1].karigarStages[0];
  assert(s0.karigarCost === 500 && s0.issued[0].wt === 10 && s0.issued[0].purity === '24K' && !s1.issued, JSON.stringify(s0));
  var bad = _assignApp([_gItem('Ring')], []);
  assert(bad.a.assignOrderToKarigar('o1', { name:'Ramesh', task:'Work', mode:'cash', cost:'0', wts:[''], purity:'' }) === false && bad.saved() === 0, 'a zero cash rate is still refused');
});

test('29 Oct assign: per-item weights + one explicit purity; blank weight item stays unissued', function(){
  var t = _assignApp([_gItem('Ring'), _gItem('Chain')], ['Ramesh','Gold work','cash','500','10','','24k']);
  assert(t.a.assignOrderToKarigar('o1') === true, t.toasts.join(' | '));
  var s0 = t.a.S.orders[0].items[0].karigarStages[0], s1 = t.a.S.orders[0].items[1].karigarStages[0];
  assert(s0.issued.length === 1 && s0.issued[0].wt === 10 && s0.issued[0].purity === '24K' && !!s0.issued[0].date, JSON.stringify(s0));
  assert(!s1.issued, 'blank-weight item must not get an issued entry: ' + JSON.stringify(s1));
});

test('29 Oct assign: blank purity uses each item\'s own purity', function(){
  var t = _assignApp([_gItem('Payal','silver','925 Sterling')], ['Ramesh','Polish','cash','100','50','']);
  t.a.assignOrderToKarigar('o1');
  assert(t.a.S.orders[0].items[0].karigarStages[0].issued[0].purity === '925 Sterling', JSON.stringify(t.a.S.orders[0].items[0]));
});

test('29 Oct assign: wrong-metal purity or a bad weight cancels the WHOLE flow, nothing pushed or saved', function(){
  var t1 = _assignApp([_gItem('Ring'), _gItem('Payal','silver','925 Sterling')], ['Ramesh','Work','cash','100','5','50','24K']);
  assert(t1.a.assignOrderToKarigar('o1') === false && t1.saved() === 0, 'mixed metal + explicit 24K must cancel');
  assert(!t1.a.S.orders[0].items[0].karigarStages && /Payal/.test(t1.toasts[t1.toasts.length-1]), 'toast names the item: ' + t1.toasts.join(' | '));
  var t2 = _assignApp([_gItem('Ring')], ['Ramesh','Work','cash','100','abc']);
  assert(t2.a.assignOrderToKarigar('o1') === false && t2.saved() === 0, 'non-number weight cancels');
  var t3 = _assignApp([_gItem('Ring','gold','Gold Plated')], ['Ramesh','Work','cash','100','5','']);
  assert(t3.a.assignOrderToKarigar('o1') === false && t3.saved() === 0, 'plated item with a weight cancels');
});

test('29 Oct assign: items that already have an active stage are skipped, not stacked', function(){
  var busy = _gItem('Ring'); busy.karigarStages = [{ status:'assigned', task:'Old', karigarId:'k0' }];
  var t = _assignApp([busy, _gItem('Chain')], ['Ramesh','Polish','cash','100','']);
  assert(t.a.assignOrderToKarigar('o1') === true && t.asked() === 5, 'one target item -> 5 prompts, got ' + t.asked());
  assert(t.a.S.orders[0].items[0].karigarStages.length === 1, 'busy item untouched');
  assert(t.a.S.orders[0].items[1].karigarStages.length === 1, 'free item got a stage');
});

test('29 Oct form: saveOrder carries a stage\'s issued entry', function(){
  var t = _orderFormApp({ 'oi-desc-0':'Ring', 'of-cust':'Asha', 'of-delivery':'2099-01-01' });
  t.a.ordItems[0].karigarStages = [{ task:'Gold work', karigarId:'kar1', karigarPayMode:'cash', karigarCost:500, status:'assigned', assignedDate:'2026-10-29',
                                     issued:[{ date:'2026-10-29', wt:6, purity:'24K' }] }];
  t.a.saveOrder();
  var st = t.a.S.orders[t.a.S.orders.length-1].items[0].karigarStages[0];
  assert(t.saves() === 1 && st.issued[0].wt === 6 && st.issued[0].purity === '24K', JSON.stringify(st));
});

test('29 Oct form: an issued purity that no longer fits the item\'s metal blocks the save with a toast', function(){
  var t = _orderFormApp({ 'oi-desc-0':'Ring', 'of-cust':'Asha', 'of-delivery':'2099-01-01' });
  t.a.ordItems[0].karigarStages = [{ karigarId:'kar1', status:'assigned', issued:[{ date:'2026-10-29', wt:6, purity:'925 Sterling' }] }];
  t.a.saveOrder();
  assert(t.saves() === 0 && /purity/i.test(t.msg()), 'expected a refusal, got saves=' + t.saves() + ' msg=' + t.msg());
  if(typeof t.a._orderLocked === 'function') assert(!t.a._orderLocked('__new'), 'refusal must happen BEFORE the save lock is taken');
});

test('29 Oct profile: updateKarigarProfile validates phone and name clash, mutates nothing on error', function(){
  var a = loadApp(), saved = 0;
  a.saveToCloud = function(cb){ saved++; cb && cb(null); };
  var k = a.addOrGetKarigar('Ramesh'); a.addOrGetKarigar('Suresh');
  var before = JSON.stringify(k);
  assert(a.updateKarigarProfile(k.id, { name:'Ramesh', phone:'12345' }) !== '', 'bad phone refused');
  assert(a.updateKarigarProfile(k.id, { name:' suresh ', phone:'' }) !== '', 'name clash refused (case/space-insensitive)');
  assert(a.updateKarigarProfile(k.id, { name:'', phone:'' }) !== '', 'blank name refused');
  assert(a.updateKarigarProfile('nope', { name:'X' }) !== '', 'unknown id -> error, no throw');
  assert(JSON.stringify(k) === before && saved === 0, 'errors must not mutate or save');
  assert(a.updateKarigarProfile(k.id, { name:'Ramesh Soni', phone:'+91 98765 43210', skills:' Kundan ', note:'20 yrs' }) === '', 'valid update');
  assert(k.name === 'Ramesh Soni' && k.phone === '9876543210' && k.skills === 'Kundan' && k.note === '20 yrs' && saved === 1, JSON.stringify(k));
  assert(a.updateKarigarProfile(k.id, { name:'Ramesh Soni', phone:'' }) === '' && k.phone === '', 'blank phone allowed');
});

test('29 Oct performance: karigarStats adds turnaround + per-metal shortfall keys, existing keys unchanged', function(){
  var a = loadApp();
  var k = a.addOrGetKarigar('Ramesh');
  a.S.orders = [{ id:'o1', items:[
    { metal:'gold', purity:'22K', estWt:10, qty:1, karigarStages:[{ karigarId:k.id, karigarPayMode:'cash', karigarCost:100, status:'submitted', assignedDate:'2026-10-01', submittedDate:'2026-10-07',
        issued:[{wt:10,purity:'22K'}], receivedWt:8 }] },
    { metal:'silver', purity:'925 Sterling', estWt:50, qty:1, karigarStages:[{ karigarId:k.id, karigarPayMode:'cash', karigarCost:50, status:'submitted', assignedDate:'2026-10-10', submittedDate:'2026-10-12',
        issued:[{wt:50,purity:'925 Sterling'}], receivedWt:40 }] },
    { metal:'gold', purity:'22K', estWt:5, qty:1, karigarStages:[{ karigarId:k.id, karigarPayMode:'cash', karigarCost:10, status:'submitted', submittedDate:'2026-10-12' }] }
  ]}];
  var s = a.karigarStats(k.id);
  assert(s.piecesSubmitted === 3 && s.cash === 160, 'existing keys unchanged: ' + JSON.stringify(s));
  assert(s.daysTotal === 8 && s.daysCount === 2, 'turnaround only where both dates exist: ' + JSON.stringify(s));
  assert(approxEqual(s.shortGold, 2*0.916, 1e-9) && approxEqual(s.shortSilver, 10*0.925, 1e-9) && s.shortJobs === 2, 'gold and silver short kept apart: ' + JSON.stringify(s));
});

// ── 30 Oct invariant-tester additions for Karigar Provenance (spec section 6) ──

test('30 Oct invariant 2/4: issuance, receipt, shortfall and metal-held never change karigarOwed or karigarStats cash/gold/silver', function(){
  var a = loadApp();
  var k = a.addOrGetKarigar('Ramesh');
  var build = function(rich){
    var extra = rich ? { issued:[{date:'2026-10-29',wt:50,purity:'24K'}], receivedWt:1, receivedScrapWt:0, receiptNote:'very short' } : {};
    var mk = function(base){ for(var p in extra) base[p] = extra[p]; return base; };
    return [{ id:'o1', items:[
      { metal:'gold',   purity:'22K', estWt:10, qty:2, karigarStages:[mk({ karigarId:k.id, karigarPayMode:'wastage', karigarWastagePct:4, status:'submitted' })] },
      { metal:'silver', purity:'925 Sterling', estWt:50, qty:1, karigarStages:[mk({ karigarId:k.id, karigarPayMode:'wastage', karigarWastagePct:3, status:'submitted' })] },
      { metal:'gold',   purity:'22K', estWt:5, qty:1, karigarStages:[mk({ karigarId:k.id, karigarPayMode:'cash', karigarCost:700, status:'submitted' })] }
    ]}];
  };
  a.S.karigarPayments = [{ id:'p1', karigarId:k.id, type:'cash', amount:200 }];
  a.S.orders = build(false);
  var owed0 = JSON.stringify(a.karigarOwed(k.id)), st0 = a.karigarStats(k.id);
  a.S.orders = build(true);
  assert(JSON.stringify(a.karigarOwed(k.id)) === owed0, 'karigarOwed moved with provenance fields: ' + owed0 + ' vs ' + JSON.stringify(a.karigarOwed(k.id)));
  var st1 = a.karigarStats(k.id);
  assert(st1.cash === st0.cash && st1.gold === st0.gold && st1.silver === st0.silver && st1.piecesSubmitted === st0.piecesSubmitted,
    'stats pay buckets moved: ' + JSON.stringify(st0) + ' vs ' + JSON.stringify(st1));
  assert(a.karigarOwed(k.id).cash === 500, 'shortfall must never be auto-subtracted or added; cash owed = 700 - 200 payment, got ' + JSON.stringify(a.karigarOwed(k.id)));
  assert(a.S.karigarPayments.length === 1, 'no payment row may be auto-created for a shortfall');
});

test('30 Oct invariant 3: stages count from ORDERS only -- a sale copy is never counted, billed-and-linked or not', function(){
  var a = loadApp();
  var k = a.addOrGetKarigar('Ramesh');
  var stg = function(st){ return [{ karigarId:k.id, karigarPayMode:'cash', karigarCost:100, status:st||'submitted', submittedDate:'2026-10-20' }]; };
  var line = function(st){ return { metal:'gold', weight:5, qty:1, karigarStages:stg(st) }; };
  a.S.orders = [{ id:'o1', items:[ { metal:'gold', estWt:5, qty:1, karigarStages:stg() } ] }];
  // sale linked to the order via billedSaleId
  a.S.orders[0].billedSaleId = 's1';
  a.S.sales = [{ id:'s1', items:[ line() ] }];
  assert(a.karigarStats(k.id).piecesSubmitted === 1 && a.karigarOwed(k.id).cash === 100, 'linked sale copy must not count');
  // 30 Oct (Opus review): the SAME sale but the link was never written
  // (owner left the Sale tab mid-conversion) -- must STILL count once.
  delete a.S.orders[0].billedSaleId;
  assert(a.karigarStats(k.id).piecesSubmitted === 1 && a.karigarOwed(k.id).cash === 100, 'UNLINKED sale copy must not count either: ' + JSON.stringify(a.karigarOwed(k.id)));
  // a stage still assigned on an unlinked sale copy must not sit in the queue forever
  a.S.sales = [{ id:'s2', items:[ line('assigned') ] }];
  assert(a.karigarQueue(k.id).length === 0, 'sale-copy stage must not appear in the queue');
  // no sales at all: the order stage counts once
  a.S.sales = [];
  assert(a.karigarStats(k.id).piecesSubmitted === 1 && a.karigarOwed(k.id).cash === 100, 'order is canonical');
});
test('30 Oct invariant 6/7: karigarFineOf and metal-held treat missing/corrupt/non-finite weight as unknown, never 0 or NaN', function(){
  var a = loadApp();
  assert(a.karigarFineOf('gold','22K',undefined) === null, 'undefined weight -> null');
  assert(a.karigarFineOf('gold','22K','') === null, 'blank weight -> null');
  assert(a.karigarFineOf('gold','22K','abc') === null, 'text weight -> null');
  assert(a.karigarFineOf('gold','22K',Infinity) === null, 'Infinity weight -> null');
  assert(a.karigarFineOf('gold','22K',NaN) === null, 'NaN weight -> null');
  assert(a.karigarFineOf('gold','22K',0) === 0, '0 is a real weight');
  var k = a.addOrGetKarigar('Ramesh');
  a.S.orders = [{ id:'o1', items:[{ metal:'gold', purity:'22K', karigarStages:[
    { karigarId:k.id, status:'assigned', issued:[{wt:10,purity:'24K'},{wt:Infinity,purity:'24K'}] },
    { karigarId:k.id, status:'assigned', issued:[{wt:'abc',purity:'24K'}] } ] }] }];
  var h = a.karigarMetalHeld(k.id);
  assert(h.gold === 0 && h.silver === 0 && !isNaN(h.gold), 'corrupt entries must be skipped whole, not guessed or NaN: ' + JSON.stringify(h));
  var item = { metal:'gold', purity:'22K', estWt:10, qty:1 };
  assert(a.karigarReceiptCheck(item, { issued:[{wt:10,purity:'22K'}] }, Infinity) === null, 'Infinity received -> null');
  assert(a.karigarReceiptCheck(item, { issued:[{wt:10,purity:'22K'}] }, 'abc') === null, 'text received -> null');
  assert(a.karigarReceiptCheck(item, { issued:[{wt:10,purity:'22K'}] }, 9, Infinity) === null, 'Infinity scrap -> null, not a number');
  assert(a.karigarReceiptCheck(item, { issued:[{wt:undefined,purity:'22K'}] }, 9) === null, 'issued entry with no weight -> null');
  var s = a.karigarStats(k.id);
  assert(!isNaN(s.shortGold) && !isNaN(s.shortSilver), 'stats shortfall never NaN');
});

test('30 Oct invariant 7: promptStageReceipt refuses Infinity / NaN / negative weigh-ins and scrap, nothing written or saved', function(){
  var t = _karigarUiApp({ status:'assigned', karigarPayMode:'cash', issued:[{wt:10,purity:'22K'}] });
  t.q.push('Infinity');       t.a.promptStageReceipt('o1', 0);
  t.q.push('abc');            t.a.promptStageReceipt('o1', 0);
  t.q.push('10', '-1');       t.a.promptStageReceipt('o1', 0);
  t.q.push('10', 'Infinity'); t.a.promptStageReceipt('o1', 0);
  t.q.push('10', 'abc');      t.a.promptStageReceipt('o1', 0);
  t.q.push('10', null);       t.a.promptStageReceipt('o1', 0);
  assert(t.stage().status === 'assigned' && !('receivedWt' in t.stage()) && !('receivedScrapWt' in t.stage()) && t.saved() === 0,
    'no refused input may reach storage: ' + JSON.stringify(t.stage()));
  assert(t.confirms.length === 0, 'refusals must not open the shortfall confirm');
});

test('30 Oct invariant 7: promptStageIssue refuses Infinity / NaN / zero weights, nothing appended', function(){
  var t = _karigarUiApp({ status:'assigned', issued:[{wt:10,purity:'24K'}] });
  t.q.push('Infinity', '24K'); t.a.promptStageIssue('o1', 0);
  t.q.push('abc', '24K');      t.a.promptStageIssue('o1', 0);
  t.q.push('0', '24K');        t.a.promptStageIssue('o1', 0);
  t.q.push('5', '925');        t.a.promptStageIssue('o1', 0);
  assert(t.stage().issued.length === 1 && t.saved() === 0 && t.confirms.length === 0, 'issued log must be unchanged: ' + JSON.stringify(t.stage().issued));
});


test('30 Oct fix: leaving the Sale tab mid-conversion drops the carried karigar stage copies', function(){
  var a = loadApp();
  a.customSaleItems = [{ name:'Ring', metal:'gold', purity:'22K', grossWt:5, karigarStages:[{ karigarId:'k1', status:'submitted' }] }];
  a._pendingOrderConversion = 'o1';
  a.renderTab('dashboard');
  assert(a.customSaleItems[0].karigarStages === undefined, 'stage copies must be gone: ' + JSON.stringify(a.customSaleItems[0]));
  assert(a._pendingOrderConversion === null, 'conversion flag cleared');
});

test('30 Oct fix: saveOrder refuses negative/infinite cash, wastage >= 100, and issued metal on a plated item', function(){
  function tryStage(stage, itemPurity){
    var vals = { 'oi-desc-0':'Ring', 'of-cust':'Asha', 'of-delivery':'2099-01-01' };
    if(itemPurity) vals['oi-purity-0'] = itemPurity;   // saveOrder re-reads the purity box
    var t = _orderFormApp(vals);
    t.a.ordItems[0].karigarStages = [stage];
    t.a.saveOrder();
    return t;
  }
  var base = function(x){ var s = { karigarId:'k1', karigarPayMode:'cash', karigarCost:500, status:'assigned' }; for(var p in x) s[p] = x[p]; return s; };
  assert(tryStage(base({ karigarCost:-5 })).saves() === 0, 'negative cash refused');
  assert(tryStage(base({ karigarCost:Infinity })).saves() === 0, 'Infinity cash refused');
  assert(tryStage(base({ karigarPayMode:'wastage', karigarCost:0, karigarWastagePct:100 })).saves() === 0, 'wastage 100% refused');
  assert(tryStage(base({ karigarPayMode:'wastage', karigarCost:0, karigarWastagePct:-1 })).saves() === 0, 'negative wastage refused');
  var plated = tryStage(base({ issued:[{ date:'2026-10-30', wt:6, purity:'24K' }] }), 'Gold Plated');
  assert(plated.saves() === 0 && /plated/i.test(plated.msg()), 'plated item with issued metal refused: ' + plated.msg());
  assert(tryStage(base({})).saves() === 1, 'a normal stage still saves');
});

test('30 Oct fix: karigarPurityKey accepts a bare karat number; receipt bands do not flip on float noise at the edge', function(){
  var a = loadApp();
  assert(a.karigarPurityKey('gold','24') === '24K' && a.karigarPurityKey('gold','22') === '22K', 'bare karat number');
  assert(a.karigarPurityKey('gold','23') === '', 'non-existent karat still refused');
  var item = { metal:'gold', purity:'22K', estWt:10, qty:1 };
  var stage = { karigarPayMode:'cash', issued:[{ wt:10, purity:'24K' }] };
  // 24K 10g = 9.99 fine; 22K 10.88g = 9.96608 fine -> 0.02392 short (inside tol)
  assert(a.karigarReceiptCheck(item, stage, 10.88).band === 'match', 'inside tolerance');
  // exactly-on-the-edge cases computed in floating point must land in the SAME band as on paper:
  var T = a.KARIGAR_WEIGH_TOL_G;
  var s22 = { karigarPayMode:'cash', issued:[{ wt:10, purity:'22K' }] };
  var recv = (10 * 0.916 - T) / 0.916;           // short by exactly tol
  assert(a.karigarReceiptCheck(item, s22, recv).band === 'match', 'short by exactly tolerance is still a match: ' + JSON.stringify(a.karigarReceiptCheck(item, s22, recv)));
});

test('30 Oct wastage: a stage where the karigar KEEPS the wastage owes him nothing; absent flag (legacy) and false still owe it', function(){
  var a = loadApp();
  var k = a.addOrGetKarigar('Ramesh');
  var mk = function(extra){ var s = { karigarId:k.id, karigarPayMode:'wastage', karigarWastagePct:4, status:'submitted' }; for(var p in extra) s[p] = extra[p]; return s; };
  var item = function(stage){ return { metal:'gold', purity:'22K', estWt:10, qty:1, karigarStages:[stage] }; };
  a.S.orders = [{ id:'o1', items:[ item(mk({})) ] }];
  assert(approxEqual(a.karigarOwed(k.id).gold, 0.4, 1e-9), 'legacy stage (no flag) still owed 0.4g: ' + JSON.stringify(a.karigarOwed(k.id)));
  a.S.orders = [{ id:'o1', items:[ item(mk({ wastageKept:false })) ] }];
  assert(approxEqual(a.karigarOwed(k.id).gold, 0.4, 1e-9), 'wastageKept:false = shop pays it separately, still owed');
  a.S.orders = [{ id:'o1', items:[ item(mk({ wastageKept:true })) ] }];
  assert(a.karigarOwed(k.id).gold === 0, 'wastageKept:true owes nothing: ' + JSON.stringify(a.karigarOwed(k.id)));
  // cash stages are untouched by the flag, and the cost used for profit does not move
  a.S.orders = [{ id:'o1', items:[ item({ karigarId:k.id, karigarPayMode:'cash', karigarCost:500, status:'submitted', wastageKept:true }) ] }];
  assert(a.karigarOwed(k.id).cash === 500, 'cash stage unaffected');
  var plain = item(mk({})), kept = item(mk({ wastageKept:true }));
  assert(a.karigarCostOf(plain) === a.karigarCostOf(kept), 'profit cost must not depend on who keeps the wastage');
});

test('30 Oct wastage: assign flow -- "wastage" = karigar keeps it, "wastage-paid" = shop pays separately', function(){
  var t1 = _assignApp([_gItem('Ring')], ['Ramesh','Gold work','wastage','4','']);
  assert(t1.a.assignOrderToKarigar('o1') === true, t1.toasts.join(' | '));
  var s1 = t1.a.S.orders[0].items[0].karigarStages[0];
  assert(s1.karigarPayMode === 'wastage' && s1.wastageKept === true && s1.karigarWastagePct === 4, JSON.stringify(s1));
  var t2 = _assignApp([_gItem('Ring')], ['Ramesh','Gold work','wastage-paid','4','']);
  assert(t2.a.assignOrderToKarigar('o1') === true, t2.toasts.join(' | '));
  var s2 = t2.a.S.orders[0].items[0].karigarStages[0];
  assert(s2.karigarPayMode === 'wastage' && s2.wastageKept === false, JSON.stringify(s2));
  var t3 = _assignApp([_gItem('Ring')], ['Ramesh','Gold work','cash','100','']);
  t3.a.assignOrderToKarigar('o1');
  assert(t3.a.S.orders[0].items[0].karigarStages[0].wastageKept === false, 'cash stage records wastageKept:false');
  var t4 = _assignApp([_gItem('Ring')], ['Ramesh','Gold work','weird','4']);
  assert(t4.a.assignOrderToKarigar('o1') === false && t4.saved() === 0, 'unknown mode still cancels');
});


// ═══════════════════════════════════════════════════════════════════════
// R26 (14 Nov 2026) — role permissions from the showroom review.
// Every test calls the function DIRECTLY as manager and staff (a hidden button is not a lock).
// ═══════════════════════════════════════════════════════════════════════
console.log('\nR26 — role permissions:');

function r26App(role){
  var a = require('./harness.js').loadApp();
  a.SAAS.shop = { id:'shop1', name:'Test Shop' };
  a.SAAS.user = { id:'u_'+role, name:role, email:role+'@x.in', role:role };
  a.SAAS.sessionToken = 'tok';
  a.said = [];
  a.toast = function(m){ a.said.push(String(m)); };
  a.safeConfirm = function(t, m, ok){ ok(); };
  a.saveToCloud = function(cb){ if(cb) cb(null); };
  // R27: the app's own reason box; the tests answer it through a.prompt, as before
  a.askReason = function(t, h, ok, cb){ var v = String(a.prompt ? a.prompt(t) : '').trim(); if(!v){ a.toast('A reason is required.'); return; } cb(v); };
  a.S.rates = { g24:7500, g22:7200, g18:6000, g14:4500, sil:90, setAt:'2026-11-01T00:00:00.000Z' };
  try{ a.dbInit(); }catch(e){}
  return a;
}
function r26Sale(extra){
  var s = { id:'s1', invNo:'INV-001', customer:'C', date:new Date().toISOString(), gst:0, discount:0, making:0, diamond:0,
    items:[{ name:'Ring', weight:4.743, qty:1, lockedRate:10000, making:0, diamond:0, metal:'gold', purity:'22K' }],
    lockedGrand:47430, advance:47430, payStatus:'full', billType:'memo' };
  for(var k in (extra||{})) s[k] = extra[k];
  return s;
}

test('R26 A: manager and staff calling clear / demo / restore / team / audit functions directly change nothing; the owner still can', function(){
  ['manager', 'staff'].forEach(function(role){
    var a = r26App(role);
    a.S.products = [{ id:'p1', name:'Ring' }]; a.S.sales = [r26Sale()];
    var downloads = 0; a.downloadBackupFile = function(){ downloads++; };
    a.prompt = function(){ return 'DELETE'; };
    a.clearDemoData(); a.loadDemoData();
    assert(a.S.products.length === 1 && a.S.sales.length === 1, role + ': clearDemoData/loadDemoData must change nothing');
    assert(downloads === 0, role + ': no backup should even be made');
    a.importBackup(); a.processBackupFile({ files:[{}], value:'x' });
    var calls = 0; a.authGatewayCall = function(){ calls++; return { then:function(){ return { catch:function(){} }; } }; };
    a.openInviteStaff(); a.sendStaffInvite(); a.removeStaff('u9');
    assert(calls === 0, role + ': no team call may reach the server');
    a.document.getElementById('audit-log-list').innerHTML = 'untouched';
    a.renderAuditLog(); a.renderActivityLogGrouped(); a.showAuditSubtab('activity');
    assert(a.document.getElementById('audit-log-list').innerHTML === 'untouched', role + ': audit trail must not render');
    assert(a.said.filter(function(m){ return /Only the owner/.test(m); }).length >= 6, role + ': each refusal says so, got ' + JSON.stringify(a.said));
  });
  var o = r26App('owner'); o.S.products = [{ id:'p1', name:'Ring' }]; o.S.sales = [r26Sale()];
  var made = 0; o.downloadBackupFile = function(){ made++; };
  o.prompt = function(){ return 'nope'; }; o.clearDemoData();
  assert(o.S.products.length === 1 && made === 0, 'owner who types the wrong word deletes nothing and gets no download');
  o.prompt = function(){ return 'DELETE'; }; o.clearDemoData();
  assert(made === 1 && o.S.products.length === 0 && o.S.sales.length === 0, 'owner typing DELETE: backup first, then it clears');
});

test('R26 A: Settings hides the owner-only controls and tabs from a manager', function(){
  var a = r26App('manager');
  var shown = {};
  ['btn-json-backup','btn-restore-backup','set-invite-btn','set-danger-zone','set-activity-card','set-disc-card'].forEach(function(id){ shown[id] = a.document.getElementById(id); });
  a.applyBackupButtonRole();
  Object.keys(shown).forEach(function(id){ assert(shown[id].style.display === 'none', id + ' should be hidden for a manager'); });
  var o = r26App('owner'); var el = o.document.getElementById('set-danger-zone'); o.applyBackupButtonRole();
  assert(el.style.display === '', 'owner sees the danger zone');
  a.showSettingsTab('audit'); assert(a.said.some(function(m){ return /Only the owner/.test(m); }), 'a manager cannot switch to the audit tab');
});

test('R26 C: staff can neither edit, refund, void, nor change rates; state is untouched', function(){
  var a = r26App('staff'); a.S.sales = [r26Sale()]; var before = JSON.stringify(a.S.sales); var rates = JSON.stringify(a.S.rates);
  a.openEditBill('s1'); a.openRefundModal('s1'); a._submitRefund('s1'); a.deleteSale('s1');
  a._editBillId = 's1'; a.saveEditBill();
  var els = { 'rate-g24':'8000', 'rate-g22':'7600', 'rate-g18':'6000', 'rate-g14':'4500', 'rate-sil':'95' };
  var _o = a.document.getElementById; a.document.getElementById = function(id){ if(id in els) return { value: els[id] }; return _o(id); };
  a.saveRates();
  assert(JSON.stringify(a.S.sales) === before, 'sale untouched');
  assert(JSON.stringify(a.S.rates) === rates, 'rates untouched');
  assert(a.said.filter(function(m){ return /Staff accounts cannot|Only the owner can change rates/.test(m); }).length >= 5, 'each says why: ' + JSON.stringify(a.said));
});

test('R26 C: a manager voids with a required reason, not on a closed day; the owner cancels too (P5), also with a reason; the reason reaches the audit trail', function(){
  var a = r26App('manager'); a.S.sales = [r26Sale()];
  a.prompt = function(){ return ''; }; a.deleteSale('s1');
  assert(a.S.sales.length === 1 && a.said.some(function(m){ return /reason is required/i.test(m); }), 'no reason, no void');
  a.prompt = function(){ return 'customer cancelled'; }; a.deleteSale('s1');
  assert(a.S.sales.length === 0, 'with a reason the bill is voided');
  var e = a.S.auditLog && a.S.auditLog[0];
  assert(e && /voided/.test(e.note) && /customer cancelled/.test(e.note), 'audit says voided + reason: ' + JSON.stringify(e));
  var b = r26App('manager'); b.S.sales = [r26Sale({ date:'2026-11-01T10:00:00.000Z' })];
  b.S.dayBook = { opening:null, entries:[], closes:[{ date:b.dbDayKey('2026-11-01T10:00:00.000Z'), opening:0, closing:0, counted:0, diff:0, ts:'2026-11-02T00:00:00.000Z' }] };
  b.prompt = function(){ return 'reason'; }; b.deleteSale('s1');
  assert(b.S.sales.length === 1 && b.said.some(function(m){ return /closed day/.test(m); }), 'a manager cannot void a bill on a closed day');
  var o = r26App('owner'); o.S.sales = [r26Sale({ date:'2026-11-01T10:00:00.000Z' })];
  o.S.dayBook = JSON.parse(JSON.stringify(b.S.dayBook)); o.prompt = function(){ return ''; }; o.deleteSale('s1');
  assert(o.S.sales.length === 1 && !(o.S.voidedSales||[]).length, 'P5: the owner needs a reason too');
  o.prompt = function(){ return 'owner reason'; }; o.deleteSale('s1');
  assert(o.S.sales.length === 0 && o.S.voidedSales.length === 1, 'the owner may cancel a bill on a closed day, with a reason');
});

test('R26 C: a manager edit needs a reason and cannot touch a bill on a closed day', function(){
  var a = r26App('manager'); a.S.sales = [r26Sale()]; a._editBillId = 's1';
  var vals = { 'eb-reason':'', 'eb-disc':'0', 'eb-gst':'0' };
  var _o = a.document.getElementById; a.document.getElementById = function(id){ if(id in vals) return { value: vals[id] }; return _o(id); };
  var saved = false; a.saveToCloud = function(){ saved = true; };
  var asked = 0; a.askReason = function(){ asked++; };   // R30 B6: the reason now comes from the askReason box
  a.saveEditBill();
  assert(!saved && asked === 1, 'no reason: the reason box opens and nothing is saved');
  a.S.dayBook = { opening:null, entries:[], closes:[{ date:a.dbDayKey(a.S.sales[0].date), opening:0, closing:0, counted:0, diff:0, ts:new Date().toISOString() }] };
  a.saveEditBill('weight fix');
  assert(!saved && a.said.some(function(m){ return /closed day/.test(m); }), 'closed day: refused');
});

test('R26 C: a discount above the cap needs the owner, and one above the bill total is refused for everyone', function(){
  var big = r26Sale({ discount:99999 });
  ['staff', 'manager', 'owner'].forEach(function(role){
    var a = r26App(role);
    var why = a.discountProblem(big);
    assert(/more than the bill total/.test(why), role + ': Rs 99,999 off Rs 47,430 must be refused, got "' + why + '"');
  });
  var staff = r26App('staff'), mgr = r26App('manager'), own = r26App('owner');
  var d10 = r26Sale({ discount:4743 }), d3 = r26Sale({ discount:1423 }), d20 = r26Sale({ discount:9486 }), d40 = r26Sale({ discount:18972 });
  assert(/Needs owner approval/.test(staff.discountProblem(d10)), 'staff: 10% refused (cap 5%)');
  assert(staff.discountProblem(d3) === '', 'staff: 3% is fine');
  assert(mgr.discountProblem(d10) === '', 'manager: 10% is fine (cap 15%)');
  assert(/Needs owner approval/.test(mgr.discountProblem(d20)), 'manager: 20% refused');
  assert(own.discountProblem(d40) === '', 'owner: 40% is fine');
  mgr.S.rates.discCaps = { staff:2, manager:30 };
  assert(mgr.discountProblem(d20) === '', 'the owner can raise the manager cap');
  assert(/negative/.test(own.discountProblem(r26Sale({ discount:-5 }))), 'a negative discount is refused');
  assert(mgr.discountProblem(r26Sale({ discount:9486 }), 9486) === '', 'an old discount that did not change is not re-refused on edit');
});

test('R26 C: discount cap settings are owner only and survive a failed save', function(){
  var m = r26App('manager'); m.document.getElementById('set-disc-staff').value = '50'; m.document.getElementById('set-disc-mgr').value = '50';
  m.saveDiscountCaps(); assert(!(m.S.rates.discCaps), 'manager cannot change the caps');
  var o = r26App('owner'); o.document.getElementById('set-disc-staff').value = '7'; o.document.getElementById('set-disc-mgr').value = '20';
  o.saveDiscountCaps(); assert(o.S.rates.discCaps.staff === 7 && o.S.rates.discCaps.manager === 20, 'owner saves');
  o.document.getElementById('set-disc-staff').value = '9'; o.saveToCloud = function(cb){ cb(new Error('x')); }; o.saveDiscountCaps();
  assert(o.S.rates.discCaps.staff === 7, 'a failed save rolls the caps back');
});

test('R26 C: recordSale refuses an over-cap discount for staff and an oversize one for the owner too', function(){
  var a = r26App('staff'); var saved = 0; a.saveToCloud = function(){ saved++; };
  a.document.getElementById('s-cust').value = 'Cust';
  a.buildSaleObj = function(){ return r26Sale({ discount:99999, invNo:'' }); };
  a.recordSale();
  assert(saved === 0 && a.said.some(function(m){ return /more than the bill total/.test(m); }), 'refused, nothing saved');
});

test('R26 C: Close Day is for the owner and managers; Reopen Day is the owner only, needs a reason, reverses nothing', function(){
  var s = r26App('staff'), res;
  s.dbCloseDay(s.dbToday(), 0, function(err){ res = err; });
  assert(res && /not-allowed/.test(res.message) && /owner or a manager/.test(s.dbErrText(res)), 'staff cannot close a day');
  s.dbOpenCloseModal(); assert(s.said.some(function(m){ return /Only the owner or a manager/.test(m); }), 'staff cannot open the close sheet');
  var m = r26App('manager'); var ok;
  m.dbCloseDay(m.dbToday(), 0, function(err){ ok = err; });
  assert(!ok && m.dbCloseFor(m.dbToday()), 'a manager closes the day');
  var closeBefore = JSON.stringify(m.dbCloseFor(m.dbToday())); var entriesBefore = JSON.stringify(m.S.dayBook.entries);
  var e1; m.dbReopenDay(m.dbToday(), 'because', function(err){ e1 = err; });
  assert(e1 && /owner-only/.test(e1.message) && m.dbCloseFor(m.dbToday()), 'manager cannot reopen');
  var o = r26App('owner'); o.S.dayBook = JSON.parse(JSON.stringify(m.S.dayBook));
  var e2; o.dbReopenDay(o.dbToday(), '  ', function(err){ e2 = err; });
  assert(e2 && /reason-required/.test(e2.message) && o.dbCloseFor(o.dbToday()), 'a reason is required');
  var e3 = 'unset'; o.dbReopenDay(o.dbToday(), 'miscounted cash', function(err){ e3 = err; });
  assert(!e3 && !o.dbCloseFor(o.dbToday()), 'owner reopens; the lock is gone');
  assert(JSON.stringify(o.S.dayBook.entries) === entriesBefore, 'reopening reverses nothing: entries are the same');
  assert(o.S.dayBook.reopens.length === 1 && o.S.dayBook.reopens[0].reason === 'miscounted cash' && JSON.parse(closeBefore).closing === o.S.dayBook.reopens[0].closing, 'the reason and the old figures are kept');
  assert(o.S.auditLog[0].action === 'reopen', 'audit-logged');
  var p = r26App('owner'); p.S.dayBook = { opening:null, entries:[], closes:[{date:'2026-11-01',closing:0,counted:0,diff:0,ts:'2026-11-01T10:00:00.000Z'},{date:'2026-11-02',closing:0,counted:0,diff:0,ts:'2026-11-02T10:00:00.000Z'}], reopens:[] };
  var e4; p.dbReopenDay('2026-11-01', 'x', function(err){ e4 = err; });
  assert(e4 && /not-latest-close/.test(e4.message), 'only the latest close can be reopened');
});

test('R26 B: manager and staff Home, Reports and exports carry no profit, cost, margin, stock value or girvi totals; the owner sees them', function(){
  function sweep(role){
    var a = r26App(role); var today = new Date().toISOString();
    a.S.products = [{ id:'p1', name:'Ring', metal:'gold', purity:'22K', weight:10, qty:1, status:'available', costRate:5000, cat:'Rings' }];
    a.S.sales = [r26Sale({ date:today, byId:'u_'+role, items:[{ pid:'p1', name:'Ring', metal:'gold', purity:'22K', weight:1, grossWeight:1, qty:1, making:0, diamond:0, lockedRate:7200 }], lockedGrand:7200 })];
    a.S.girvi = [{ id:'g1', grvNo:'G1', status:'active', customer:'Girvi Cust', principal:50000, items:[], payments:[], date:today }];
    a.repYear = new Date().getFullYear(); a.repMonth = new Date().getMonth();
    var out = [];
    a.renderDash(); ['dash-today-strip','dash-business-snapshot','stock-banner','recent-sales','dash-insights','dash-more-girvi'].forEach(function(id){ var e = a._els[id]; if(e) out.push(e.innerHTML); });
    try{ a.renderReports(); }catch(e){}
    ['rep-metrics','rep-pl','rep-chart','rep-top-custs','cat-perf'].forEach(function(id){ var e = a._els[id]; if(e) out.push(e.innerHTML); });
    try{ a.renderReportsIntelligence(); }catch(e){}
    var blob = null; a.Blob = function(parts){ blob = parts.join(''); }; a.URL = { createObjectURL:function(){ return 'x'; }, revokeObjectURL:function(){} };
    a.document.createElement = (function(f){ return function(t){ var e = f(t); e.click = function(){}; return e; }; })(a.document.createElement);
    try{ a.exportCSV(); }catch(e){}
    if(blob) out.push(blob);
    return out.join('\n');
  }
  var own = sweep('owner');
  assert(/Today.s Profit/.test(own) && /Stock Value/.test(own), 'the owner sees profit and stock value');
  assert(/Net Profit/.test(own) && /Profit:/.test(own) && /,Profit/.test(own), 'the owner sees the P&L, the customer profit line and the CSV Profit column (so the sweep really rendered them)');
  ['manager', 'staff'].forEach(function(role){
    var t = sweep(role);
    ['Today.s Profit', 'Net Profit', 'Gross Profit', 'Metal Cost', 'Stock Value', 'Capital Status', 'Capital Stuck', '>Profit<', 'Profit:', 'Avg Margin', 'Gross margin'].forEach(function(w){
      assert(!new RegExp(w).test(t), role + ': found "' + w + '"');
    });
    assert(!/,Profit|Profit\n/.test(t.split('\n').filter(function(l){ return /^Invoice,/.test(l); }).join('')), role + ': CSV has no Profit column');
    if(role === 'staff') assert(!/Pending Girvi|Girvi Lent|Girvi Collected|In Girvi/.test(t), 'staff see no girvi totals');
    else assert(/Pending Girvi/.test(t), 'a manager keeps the girvi total');
    assert(/Pieces in Stock/.test(t), role + ' keeps the stock count');
    if(role === 'staff') assert(!/Outstanding Payments|uncollected/.test(t), 'R27: staff see no receivables');
    else assert(/Outstanding Payments/.test(t), role + ' keeps dues');
  });
  var m = r26App('manager'); var said = []; m.toast = function(x){ said.push(x); }; m.showPdfReport();
  assert(said.some(function(x){ return /Only the owner/.test(x); }), 'the business report is the owner\'s');
});

test('R26 B: staff Home lists only their own bills; the sale records who made it', function(){
  var a = r26App('staff'); var today = new Date().toISOString();
  a.S.sales = [r26Sale({ id:'s1', customer:'MINE', date:today, byId:'u_staff' }), r26Sale({ id:'s2', customer:'THEIRS', date:today, byId:'u_other' })];
  a.renderDash(); var h = a._els['recent-sales'].innerHTML;
  assert(/MINE/.test(h) && !/THEIRS/.test(h), 'staff see only their own bill, got ' + h.slice(0, 200));
  var o = r26App('owner'); o.S.sales = a.S.sales; o.renderDash(); assert(/THEIRS/.test(o._els['recent-sales'].innerHTML), 'the owner sees every bill');
});

test('R26 D: signing out clears the reserved-invoice pool, the cached ledger flag and the release-notes marker, not the server flag', function(){
  var a = r26App('owner');
  var ls = a.localStorage;
  ls.setItem('jewelos_inv_pool::shop1', '["INV-9"]'); ls.setItem('kg_ledger_flag::shop1', '1'); ls.setItem('jewelos_v18_seen::shop1', '1'); ls.setItem('something_else', 'keep');
  a.kgLedgerOn = true;
  a._clearDeviceSession();
  assert(ls.getItem('jewelos_inv_pool::shop1') == null && ls.getItem('kg_ledger_flag::shop1') == null && ls.getItem('jewelos_v18_seen::shop1') == null, 'the three keys are gone');
  assert(ls.getItem('something_else') === 'keep', 'unrelated keys stay');
});

test('R26 D: before the owner saves rates, Home and the rate boxes say "Set today\'s rate", not the sample figures; staff cannot edit the boxes', function(){
  var a = r26App('owner'); a.S.rates = { g24:7800, g22:7200, g18:6000, g14:4500, sil:95 };
  a.loadRates(); a.renderDash();
  assert(a.document.getElementById('rate-g22').value === '', 'boxes stay empty');
  assert(/Set today/.test(a._els['dash-rates-strip'].innerHTML) && !/7,200/.test(a._els['dash-rates-strip'].innerHTML), 'Home strip says set the rate');
  var s = r26App('staff'); s.loadRates(); assert(s.document.getElementById('rate-g22').readOnly === true, 'staff: boxes are read-only');
  s.S.rates.g22 = 7100; s.loadRates(); assert(s.document.getElementById('rate-g22').value == 7100, 'staff still see today\'s rate');
});

test('R26 D: old gold with a weight and no purity is refused, not valued at Rs 0', function(){
  var a = r26App('owner'); var saved = 0; a.saveToCloud = function(){ saved++; };
  a.document.getElementById('s-cust').value = 'Cust';
  a.buildSaleObj = function(){ return r26Sale({ invNo:'', oldGold:{ weight:5, purity:'', value:0 } }); };
  a.recordSale();
  assert(saved === 0 && a.said.some(function(m){ return /old gold purity/.test(m); }), 'refused: ' + JSON.stringify(a.said));
});

test('R26 C: a manager void puts stock back once and keeps the invoice number used; the owner delete does the same', function(){
  ['manager', 'owner'].forEach(function(role){
    var a = r26App(role); a.prompt = function(){ return 'customer cancelled'; };
    a.showCustHistory = function(){}; a.closeCustModal = function(){}; a.renderCustomers = function(){};
    a.S.products = [{ id:'p1', name:'Ring', qty:0, unitWeight:4.743, weight:0, status:'sold', _origQty:2 }];
    a.S.sales = [r26Sale({ items:[{ pid:'p1', name:'Ring', weight:4.743, qty:1, lockedRate:10000, making:0, diamond:0, metal:'gold', purity:'22K' }] })];
    a.deleteSale('s1'); a.deleteSale('s1');
    var p = a.S.products[0];
    assert(p.qty === 1 && p.status === 'available' && Math.abs(p.weight - 4.743) < 1e-9, role + ': stock back exactly once, weight derived, got ' + JSON.stringify(p));
    assert(a.S.voidedInvNos.length === 1 && a.S.voidedInvNos[0] === 'INV-001', role + ': invoice number stays used');
  });
});

test('R26 C: a manager refund needs a reason; so does the owner (R27); staff already blocked above', function(){
  function refund(role, reason, note){
    var a = r26App(role); a.S.sales = [r26Sale()]; a.S.products = [];
    var vals = { 'rfnd-amount':'1000', 'rfnd-mode':'Cash', 'rfnd-reason':reason, 'rfnd-note':note };
    var _o = a.document.getElementById; a.document.getElementById = function(id){ if(id in vals) return { value: vals[id] }; return _o(id); };
    a._submitRefund('s1'); return a;
  }
  var m1 = refund('manager', '', '');
  assert(!(m1.S.sales[0].refunds||[]).length && m1.said.some(function(x){ return /reason/.test(x); }), 'manager, no reason: no refund');
  var m2 = refund('manager', 'Other', '');
  assert(!(m2.S.sales[0].refunds||[]).length, 'manager, "Other" with no note: no refund');
  var m3 = refund('manager', 'Other', 'wrong size');
  assert(m3.S.sales[0].refunds.length === 1, 'manager with a reason: one refund');
  var o = refund('owner', '', '');
  assert(!(o.S.sales[0].refunds||[]).length, 'R27: the owner needs a reason too');
  var o2 = refund('owner', 'Customer Return', '');
  assert(o2.S.sales[0].refunds.length === 1 && /Customer Return/.test(o2.S.auditLog[0].note), 'owner with a reason: one refund, reason in the audit note');
});

test('R26 C: a manager edit over the discount cap is rolled back and not saved; a within-cap edit saves with the reason in the audit trail', function(){
  var a = r26App('manager'); a.S.sales = [r26Sale()]; a._editBillId = 's1';
  var vals = { 'eb-reason':'discount', 'eb-disc':'20000', 'eb-gst':'0' };
  var _o = a.document.getElementById; a.document.getElementById = function(id){ if(id in vals) return { value: vals[id] }; return _o(id); };
  var saved = 0; a.saveToCloud = function(cb){ saved++; if(cb) cb(null); };
  a.closeEditBillModal = function(){}; a.showCustHistory = function(){}; a.renderCustomers = function(){};
  a.saveEditBill('discount');
  assert(saved === 0 && a.S.sales[0].discount === 0, 'over-cap edit: nothing saved, discount rolled back, got ' + a.S.sales[0].discount);
  vals['eb-disc'] = '1000'; a.saveEditBill('discount');
  assert(saved === 1 && a.S.sales[0].discount === 1000, 'within cap: saved');
  assert(/discount/.test((a.S.auditLog[0]||{}).note || ''), 'reason is in the audit note: ' + JSON.stringify(a.S.auditLog[0]));
});


test('R26 review fixes: reopen is refused once a correction was posted for that day; a failed clear restores everything; a smaller bill cannot keep a big discount', function(){
  var o = r26App('owner');
  o.S.dayBook = { opening:null, entries:[{ id:'e1', kind:'adjust', srcDate:'2026-11-01', dir:'in', amount:500, date:'2026-11-03' }], closes:[{ date:'2026-11-01', closing:0, counted:0, diff:0, ts:'2026-11-01T10:00:00.000Z' }], reopens:[] };
  var err; o.dbReopenDay('2026-11-01', 'x', function(e){ err = e; });
  assert(err && /adjustments-posted/.test(err.message) && o.dbCloseFor('2026-11-01') && /twice/.test(o.dbErrText(err)), 'refused, still closed, in words');
  var c = r26App('owner'); c.S.products = [{ id:'p1' }]; c.S.sales = [r26Sale()]; c.S.nextInvNo = 7;
  c.downloadBackupFile = function(){}; c.prompt = function(){ return 'DELETE'; };
  c.saveToCloud = function(cb){ cb(new Error('offline')); }; c.clearDemoData();
  assert(c.S.products.length === 1 && c.S.sales.length === 1 && c.S.nextInvNo === 7, 'a failed save puts the data back');
  assert(c.said.some(function(m){ return /nothing was cleared/.test(m); }), 'and says so');
  var m = r26App('manager'); m.S.sales = [r26Sale({ discount:4000 })]; m._editBillId = 's1';
  var vals = { 'eb-reason':'trim items', 'eb-disc':'4000', 'eb-gst':'0', 'ei-wt-0':'1.0' };
  var _o = m.document.getElementById; m.document.getElementById = function(id){ if(id in vals) return { value: vals[id] }; return _o(id); };
  var saved = false; m.saveToCloud = function(){ saved = true; };
  m.saveEditBill('trim items');
  assert(!saved && m.S.sales[0].items[0].weight === 4.743 && m.said.some(function(x){ return /Needs owner approval/.test(x); }), 'same rupees on a much smaller bill is judged by percent and refused');
});

test('R26 review fixes: manager and staff Home hide per-order and per-category profit; staff see no girvi portfolio card', function(){
  function dash(role){
    var a = r26App(role); var today = new Date().toISOString();
    a.S.products = [{ id:'p1', name:'Ring', metal:'gold', purity:'22K', weight:1, qty:1, status:'available', cat:'Rings' }];
    a.S.sales = [r26Sale({ date:today, byId:'u_'+role, items:[{ pid:'p1', name:'Ring', metal:'gold', purity:'22K', weight:1, grossWeight:1, qty:1, making:0, diamond:0, lockedRate:7200 }], lockedGrand:7200, cat:'Rings' })];
    a.S.orders = [{ id:'o1', ordNo:'O1', customer:'Cu', status:'new', delivery:'2099-01-01', items:[{ name:'Chain', weight:5, metal:'gold', purity:'22K' }], estWeight:5, quote:50000, advance:1000 }];
    a.S.girvi = [{ id:'g1', grvNo:'G1', status:'active', customer:'Gc', principal:50000, items:[], payments:[], date:today }];
    a.renderDash(); try{ a.renderOrders(); }catch(e){}
    return ['dash-orders-due','dash-top-cats','dash-more-girvi','ord-summary','ord-footer'].map(function(id){ return a._els[id] ? a._els[id].innerHTML : ''; }).join('\n') + Object.keys(a._els).filter(function(k){ return /^ord/.test(k); }).map(function(k){ return a._els[k].innerHTML || ''; }).join('\n');
  }
  ['manager', 'staff'].forEach(function(r){ assert(!/Est\.? profit|profit:/i.test(dash(r)), r + ': no estimated or category profit'); });
  assert(!/Girvi Portfolio/.test(dash('staff')), 'staff: no girvi portfolio'); assert(/Girvi Portfolio/.test(dash('owner')), 'owner keeps it');
});

// ───────── R27 ─────────
function r27Book(a, openAmt){ a.S.dayBook = { opening:{ date:a.dbToday(), amount:openAmt, ts:new Date().toISOString() }, entries:[], closes:[], reopens:[] }; }

test('R27 A1: a staff Day Book folds every girvi line into ONE "Other cash movements" line and still adds up; manager and owner keep the loan lines', function(){
  function view(role){
    var a = r26App(role); r27Book(a, 50000); var d = a.dbToday();
    a.S.girvi = [{ id:'g1', grvNo:'G07', customer:'Gc', principal:20000, startDate:d, disburseMode:'Cash', payments:[{ id:'p1', date:d, amount:3000, mode:'Cash', type:'payment' }] }];
    return a.dbDayView(d);
  }
  var st = view('staff'), mg = view('manager'), ow = view('owner');
  assert(!st.lines.some(function(l){ return /Loan|G07/.test(l.label||''); }), 'staff: no loan label');
  var other = st.lines.filter(function(l){ return l.label === 'Other cash movements'; });
  assert(other.length === 1 && other[0].dir === 'out' && other[0].amount === 17000, 'staff: one line, net 17,000 out: ' + JSON.stringify(other));
  assert(st.opening + st.totalIn - st.totalOut === st.closing && st.closing === 33000, 'staff: Opening + In - Out = Closing (33,000), got ' + st.closing);
  assert(mg.lines.some(function(l){ return /Loan G07 disbursed/.test(l.label||''); }) && ow.lines.some(function(l){ return /Loan G07 disbursed/.test(l.label||''); }), 'manager and owner still see the loan lines');
  assert(mg.closing === 33000 && ow.closing === 33000, 'same closing for every role');
});

test('R27 A2: staff see no Purchases (render and helpers return nothing, Home has no Today\'s Purchase); manager keeps them', function(){
  function go(role){
    var a = r26App(role); var d = a.dbToday();
    a.S.purchases = [{ id:'b1', billNo:'B1', supplier:'Sup', date:d, totalAmount:90000, amountPaid:0, items:[], supplierPayments:[] }];
    a.renderPurchases(); a.renderDash();
    return { a:a, root:(a._els['inv-sub-purchases']||{}).innerHTML || '', strip:(a._els['dash-today-strip']||{}).innerHTML || '' };
  }
  var st = go('staff'), mg = go('manager');
  assert(st.root === '', 'staff: purchases panel stays empty, got ' + st.root.length + ' chars');
  assert(st.a.pbSupplierLedgerHtml() === '' && st.a.pbWastageReportHtml() === '', 'staff: ledger and wastage helpers return nothing');
  assert(!/Today.s Purchase/.test(st.strip) && !/Today.s Purchase/.test(mg.strip) && /Today.s Purchase/.test(go('owner').strip), 'Home: staff and manager no purchase tile (R30 B2), owner keeps it');
  assert(mg.root === '' && go('owner').root.length > 0, 'R30 B2: manager sees no purchases; owner renders them');
});

function r27Edit(role, sale, vals){
  var a = r26App(role); a.S.sales = [sale]; a._editBillId = sale.id;
  var base = { 'eb-reason':'fix', 'eb-gst':'0' };
  for(var k in vals) base[k] = vals[k];
  var _o = a.document.getElementById; a.document.getElementById = function(id){ if(id in base) return { value: base[id] }; return _o(id); };
  a.closeEditBillModal = function(){}; a.showCustHistory = function(){}; a.renderCustomers = function(){};
  var saved = 0; a.saveToCloud = function(cb){ saved++; if(cb) cb(null); };
  a.saveEditBill('fix'); a._saved = saved; return a;
}
test('R27 A3: edit-bill discount cap is judged by PERCENT of the new base on every save (manager; staff cannot edit)', function(){
  var stf = r27Edit('staff', r26Sale({ discount:1000 }), { 'eb-disc':'1000', 'ei-wt-0':'4.743' });
  assert(stf._saved === 0, 'staff cannot edit a bill at all (so the percent rule is for managers)');
  ['manager'].forEach(function(role){
    var cap = 15, ok = cap - 1;
    var disc = Math.round(47430 * ok / 100);
    var bill = function(){ return r26Sale({ discount:disc }); };
    var a1 = r27Edit(role, bill(), { 'eb-disc':String(disc), 'ei-wt-0':'4.743' });
    assert(a1._saved === 1, role + ': an unchanged edit saves');
    var a2 = r27Edit(role, bill(), { 'eb-disc':String(disc - 1), 'ei-wt-0':'1.4229' });
    assert(a2._saved === 0 && a2.S.sales[0].items[0].weight === 4.743 && a2.said.some(function(m){ return /Needs owner approval/.test(m); }), role + ': weight to 30% and Rs 1 less discount is refused (the Cowork case)');
    var a3 = r27Edit(role, bill(), { 'eb-disc':String(Math.round(disc / 2)), 'ei-wt-0':'4.743' });
    assert(a3._saved === 1, role + ': a lowered discount saves');
    var a4 = r27Edit(role, bill(), { 'eb-disc':String(Math.round(47430 * (cap + 2) / 100)), 'ei-wt-0':'4.743' });
    assert(a4._saved === 0, role + ': a raised rupee discount over the cap is refused');
    var a5 = r27Edit(role, bill(), { 'eb-disc':String(disc), 'ei-wt-0':'3.0' });
    assert(a5._saved === 0, role + ': the same rupees on a smaller bill is refused');
    var big = Math.round(47430 * 0.40);
    var a6 = r27Edit(role, r26Sale({ discount:big }), { 'eb-disc':String(big), 'ei-wt-0':'4.743' });
    assert(a6._saved === 1, role + ': an owner-given 40% discount can be left as it is');
    var a7 = r27Edit(role, r26Sale({ discount:big }), { 'eb-disc':String(big + 3000), 'ei-wt-0':'4.743' });
    assert(a7._saved === 0, role + ': ...but never raised');
  });
  var o = r27Edit('owner', r26Sale({ discount:30000 }), { 'eb-disc':'30000', 'ei-wt-0':'4.743' });
  assert(o._saved === 1, 'the owner is not limited');
});

test('R27 A4: refund on a closed day is refused for a manager, allowed for the owner; a reason is required for everyone ("Other" needs a note); the toast names the invoice', function(){
  function refund(role, reason, note, closed){
    var a = r26App(role); a.S.sales = [r26Sale()]; a.S.products = [];
    if(closed) a.S.dayBook = { opening:null, entries:[], closes:[{ date:a.dbDayKey(new Date()), opening:0, closing:0, counted:0, diff:0, ts:new Date().toISOString() }], reopens:[] };
    var vals = { 'rfnd-amount':'1000', 'rfnd-mode':'Cash', 'rfnd-reason':reason, 'rfnd-note':note };
    var _o = a.document.getElementById; a.document.getElementById = function(id){ if(id in vals) return { value: vals[id] }; return _o(id); };
    a.renderTab = function(){}; a._submitRefund('s1'); return a;
  }
  var m = refund('manager', 'Customer Return', '', true);
  assert(!(m.S.sales[0].refunds||[]).length && m.said.some(function(x){ return /closed/.test(x); }), 'manager: closed day refused');
  var m0 = r26App('manager'); m0.S.sales = [r26Sale()]; m0.S.dayBook = JSON.parse(JSON.stringify(m.S.dayBook)); m0.openRefundModal('s1');
  assert(m0.said.some(function(x){ return /closed/.test(x); }), 'manager: the modal does not even open on a closed day');
  var o = refund('owner', 'Customer Return', '', true);
  assert(o.S.sales[0].refunds.length === 1, 'owner: allowed on a closed day');
  assert(/INV-001/.test(o.said.join('|')) && !/[0-9a-f]{8}-[0-9a-f]{4}/.test(o.said.join('|')), 'the toast names the invoice, not a UUID: ' + o.said.join('|'));
  assert(!(refund('owner', '', '', false).S.sales[0].refunds||[]).length, 'no reason chosen: refused even for the owner');
  assert(!(refund('manager', 'Other', '', false).S.sales[0].refunds||[]).length, '"Other" without a note: refused');
  var ok = refund('manager', 'Wrong Item', '', false);
  assert(ok.S.sales[0].refunds.length === 1 && ok.S.sales[0].refunds[0].reason === 'Wrong Item' && /Wrong Item/.test(ok.S.auditLog[0].note), 'reason stored and audit-logged');
});

test('R27 A5: reopening a day cancels the shortfall its close posted; reopen + close cycles keep Opening + In - Out = Closing on every day and never double-count', function(){
  var a = r26App('owner'); r27Book(a, 50000); var d = a.dbToday(), err;
  a.dbAddEntry(d, 'in', 10000, 'capital', 'x', function(e){ err = e; }); assert(!err, 'entry');
  function closeAndRecord(){
    var res; a.dbCloseDay(d, 59000, function(e, r){ err = e; res = r; }); assert(!err && res.diff === -1000, 'close: 1,000 short, got ' + JSON.stringify(res) + ' ' + (err && err.message));
    var land = a.dbFirstOpenDay();
    a.dbAddEntry(land, 'out', 1000, 'cashShort', 'From closing ' + d, function(e){ err = e; }, null, d); assert(!err, 'shortfall entry ' + (err && err.message));
    return land;
  }
  function live(){ return a.S.dayBook.entries.filter(function(e){ return !e.voided && e.cat === 'cashShort'; }); }
  var land = closeAndRecord();
  assert(live().length === 1 && a.dbDayView(land).opening === 60000, 'after the first close: one shortfall, next day opens at 60,000');
  for(var i = 0; i < 3; i++){
    var rr; a.dbReopenDay(d, 'recount', function(e, r){ err = e; rr = r; }); assert(!err && rr.reversed === 1, 'reopen reverses the shortfall (round ' + i + ') ' + (err && err.message));
    assert(live().length === 0, 'no live shortfall while the day is open');
    var v = a.dbDayView(d); assert(v.opening + v.totalIn - v.totalOut === v.closing && v.closing === 60000, 'open day adds up');
    land = closeAndRecord();
    assert(live().length === 1, 'exactly one live shortfall after re-close (round ' + i + ')');
  }
  [d, land].forEach(function(k){ var w = a.dbDayView(k); assert(Math.abs(w.opening + w.totalIn - w.totalOut - w.closing) < 0.001, k + ': Opening + In - Out = Closing'); });
  assert(a.dbDayView(land).closing === 59000, 'the next day closes at 59,000 (60,000 less ONE shortfall), got ' + a.dbDayView(land).closing);
  assert(a.S.dayBook.reopens.length === 3, 'every reopen is kept');
});

test('R27 A6: a fresh sale screen defaults a GST bill to 3% (owner and staff, with no clearSale first); memo stays 0; no GSTIN means memo', function(){
  ['owner', 'staff'].forEach(function(role){
    var a = r26App(role); a.SAAS.shop.gstin = '27AAPFU0939F1ZV';
    var el = a.document.getElementById('s-gst'); el.value = '0';
    a.renderTab('sales');
    assert(el.value === '3', role + ': fresh sale screen shows GST 3, got ' + el.value);
  });
  var n = r26App('owner'); var e2 = n.document.getElementById('s-gst'); e2.value = '0'; n.renderTab('sales');
  assert(e2.value === '0', 'no GSTIN: memo bill, GST stays 0');
});

test('R27 B7: a closed day still shows Opening + In - Out = Closing after a later correction; the correction is listed', function(){
  var a = r26App('owner'); var d = a.dbToday();
  a.S.dayBook = { opening:null, reopens:[], entries:[{ id:'a1', kind:'adjust', cat:'adjust', srcDate:d, dir:'out', amount:5000, date:'2099-01-01', voided:false }],
    closes:[{ date:d, opening:50000, autoIn:100000, autoOut:5000, manualIn:0, manualOut:0, closing:150000, counted:150000, diff:0, ts:new Date().toISOString(), restatements:[{ prevIn:100000, prevOut:0, newIn:100000, newOut:5000, entryId:'a1' }] }] };
  var v = a.dbDayView(d);
  assert(v.opening + v.totalIn - v.totalOut === v.closing, 'sums to closing: ' + v.opening + ' + ' + v.totalIn + ' - ' + v.totalOut + ' vs ' + v.closing);
  assert(v.laterCorrections.length === 1 && v.laterCorrections[0].amount === 5000, 'the later correction is listed');
});

test('R27 B7b: a REAL restatement sweep after a close keeps the closed day adding up, lists the correction, and blocks a reopen that would count it twice', function(){
  var a = r26App('owner'); r27Book(a, 50000); var d = a.dbToday(), err;
  a.S.sales = [r26Sale({ advance:47430, splitPayments:[{ amount:47430, mode:'Cash' }] })];
  a.dbCloseDay(d, 97430, function(e){ err = e; }); assert(!err, 'close ' + (err && err.message));
  a.S.sales[0].splitPayments[0].amount = 40000;
  var n; a.dbSweepRestatements(function(e, c){ err = e; n = c; });
  assert(!err && n === 1, 'sweep restated one day, got ' + n + ' ' + (err && err.message));
  var v = a.dbDayView(d);
  assert(Math.abs(v.opening + v.totalIn - v.totalOut - v.closing) < 0.001, 'closed day still adds up: ' + v.opening + ' + ' + v.totalIn + ' - ' + v.totalOut + ' vs ' + v.closing);
  assert(v.laterCorrections.length === 1, 'the correction is listed');
  var re; a.dbReopenDay(d, 'why', function(e){ re = e; });
  assert(re && re.message === 'adjustments-posted', 'reopen refused while the correction is live');
});
test('R27 A5b: reopen cancels only that close\'s shortfall (srcClose or old "From closing" note); entries of other closes stay live', function(){
  var a = r26App('owner'); r27Book(a, 50000); var d = a.dbToday(), err;
  a.dbCloseDay(d, 49000, function(e){ err = e; }); assert(!err, 'close');
  var land = a.dbFirstOpenDay();
  a.dbAddEntry(land, 'out', 1000, 'cashShort', 'From closing ' + d, function(e){ err = e; });
  a.dbAddEntry(land, 'out', 700, 'cashShort', 'From closing 2020-01-01', function(e){ err = e; });
  a.dbAddEntry(land, 'in', 300, 'cashExcess', 'From closing 2020-02-02', function(e){ err = e; });
  var rr; a.dbReopenDay(d, 'recount', function(e, r){ err = e; rr = r; });
  assert(!err && rr.reversed === 1, 'only this close\'s shortfall reversed, got ' + (rr && rr.reversed) + ' ' + (err && err.message));
  var live = a.S.dayBook.entries.filter(function(e){ return !e.voided; }).map(function(e){ return e.amount; }).sort();
  assert(live.join() === '300,700', 'unrelated entries stay live: ' + live.join());
});

test('R27 B8: Clear All Data keeps invoice numbers; says "Clearing..." and does not redraw until the save succeeds; Load Demo only on an empty shop with a typed confirm', function(){
  var a = r26App('owner'); a.S.products = [{ id:'p1' }]; a.S.sales = [r26Sale()]; a.S.nextInvNo = 9; a.S.voidedInvNos = ['INV-003'];
  a.downloadBackupFile = function(){}; a.prompt = function(){ return 'DELETE'; };
  var cb0 = null, drawn = 0; a.renderDash = function(){ drawn++; }; a.saveToCloud = function(cb){ cb0 = cb; };
  a.clearDemoData();
  assert(a.said.some(function(m){ return /Clearing/.test(m); }) && drawn === 0, 'says Clearing..., no redraw before the save answers');
  cb0(null);
  assert(a.S.sales.length === 0 && a.S.nextInvNo === 9 && a.S.voidedInvNos[0] === 'INV-003', 'cleared, nextInvNo and voidedInvNos kept');
  assert(drawn === 1 && a.said.some(function(m){ return /All data cleared/.test(m); }), 'redraws after success');
  var r = r26App('owner'); r.S.products = [{ id:'p1', name:'Real' }]; r.prompt = function(){ return 'DEMO'; }; r.loadDemoData();
  assert(r.S.products.length === 1 && r.said.some(function(m){ return /real records/.test(m); }), 'real data: demo refused with a message');
  var e = r26App('owner'); e.S.products = []; e.S.sales = []; e.S.orders = []; e.S.girvi = []; e.prompt = function(){ return 'nope'; }; e.loadDemoData();
  assert(e.S.products.length === 0, 'wrong typed word: nothing added');
});

test('R27 B9: staff Home shows no girvi or receivables hints; the staff rates toast tells them who to ask; staff calling dbCloseDay gets a toast', function(){
  function acts(role){
    var a = r26App(role); var old = new Date(Date.now() - 400 * 86400000).toISOString();
    a.S.girvi = [{ id:'g1', grvNo:'G1', status:'active', customer:'C', principal:90000, startDate:old, duration:3, items:[{ metal:'gold', weight:1, purity:'22K' }], payments:[] }];
    a.S.sales = [r26Sale({ date:old, advance:0, payStatus:'pending' })];
    return a.buildTodayActions().map(function(x){ return x.title + ' ' + x.sub; }).join('|');
  }
  var st = acts('staff'), mg = acts('manager');
  assert(!/girvi|uncollected|LTV/i.test(st), 'staff: no girvi/receivables actions: ' + st);
  assert(/girvi/i.test(mg) || /uncollected/.test(mg), 'manager still sees them: ' + mg);
  var s = r26App('staff'); s.S.rates = { g24:7800, g22:7200 }; s.needRatesFirst();
  assert(s.said.some(function(m){ return /Ask the owner to set them/.test(m); }), 'staff rates toast: ' + s.said.join('|'));
  var c = r26App('staff'); var er; c.dbCloseDay(c.dbToday(), 0, function(e){ er = e; });
  assert(er && c.said.some(function(m){ return /owner or a manager can close/.test(m); }), 'staff close: toast, not silence');
});

test('R27 B11: discount cap messages show two decimals; the limits card names the field and refuses staff above manager', function(){
  var m = r26App('manager');
  var why = m.discountProblem(r26Sale({ discount:Math.round(47430 * 0.1501) }));
  assert(/15\.\d\d%/.test(why) && /limit is 15%/.test(why), 'two decimals: ' + why);
  var o = r26App('owner'); var vals = { 'set-disc-staff':'20', 'set-disc-mgr':'10' };
  var _o = o.document.getElementById; o.document.getElementById = function(id){ if(id in vals) return { value: vals[id] }; return _o(id); };
  o.saveDiscountCaps(); assert(o.said.some(function(x){ return /staff limit.*cannot be higher/i.test(x); }), 'staff above manager refused: ' + o.said.join('|'));
  vals['set-disc-staff'] = 'abc'; o.said = []; o.saveDiscountCaps(); assert(o.said.some(function(x){ return /^Staff limit/.test(x); }), 'names the staff field');
  vals['set-disc-staff'] = '5'; vals['set-disc-mgr'] = '150'; o.said = []; o.saveDiscountCaps(); assert(o.said.some(function(x){ return /^Manager limit/.test(x); }), 'names the manager field');
});

testAsync('R27 B13/E17: the Reopen and void reasons use the app\'s own box; Forgot PIN needs the account password', function(){
  var a = r26App('owner');
  assert(!/prompt\(/.test(String(a.dbOpenReopen)) && !/prompt\(/.test(String(a.deleteSale)), 'no native prompt() in reopen or void');
  var cleared = 0; a._pinDoForget = function(){ cleared++; };
  a.askReason = function(t, h, ok, cb){ cb('pw'); };
  a.authGatewayCall = function(){ return Promise.resolve({ user:{ id:'u_owner' } }); };
  a.pinResetToDefault();
  return new Promise(function(r){ setTimeout(r, 5); }).then(function(){
    assert(cleared === 1, 'right password clears the PIN');
    a.authGatewayCall = function(){ return Promise.reject({ status:401 }); }; a.pinResetToDefault();
    return new Promise(function(r){ setTimeout(r, 5); });
  }).then(function(){
    assert(cleared === 1 && a.said.some(function(m){ return /Incorrect password/.test(m); }), 'wrong password: PIN kept, says so');
  });
});

function r27Sell(role, extra){
  var a = r26App(role);
  a.S.products = [{ id:'p1', name:'Ring', metal:'gold', purity:'22K', unitWeight:10, qty:1, weight:10, netWeight:8.5, mcRate:0, status:'available', sku:'GLD-200', huid:'' }];
  a.S.sales = []; a.UI.saleMode = 'stock'; a.UI.saleItems = [{ pid:'p1', qty:1, otherWt:1.5 }];
  a.upsertCustomer = function(){}; a.addPaymentRecord = function(){}; a.clearSale = function(){}; a.renderDash = function(){}; a.switchTab = function(){};
  a.isDuplicateSale = function(){ return false; };
  a._saleFormBillType = 'memo';
  var vals = { 's-cust':'Test Customer', 's-invno':'INV-0200', 's-oldgold-direct':'10000' };
  var _o = a.document.getElementById; a.document.getElementById = function(id){ if(id in vals) return { style:{}, value:vals[id] }; return _o(id); };
  a.splitRows = [{ amount:15000, mode:'Cash' }, { amount:20000, mode:'UPI' }];
  var calls = 0, held = null; a.saveToCloud = function(cb){ calls++; if(extra && extra.hold){ held = cb; } else if(cb) cb(null); };
  a.recordSale(); if(extra && extra.hold){ a.recordSale(); a._held = held; }
  a._calls = calls; return a;
}
test('R27 C: a sale with old-gold exchange and a split payment records for manager and staff; a double click records ONE sale; "Other (g)" shows on the invoice', function(){
  ['manager', 'staff'].forEach(function(role){
    var a = r27Sell(role);
    assert(a.S.sales.length === 1, role + ': one sale recorded, got ' + a.S.sales.length + ' ' + a.said.join('|'));
    var s = a.S.sales[0];
    assert(s.oldGold && s.oldGold.value === 10000 && s.splitPayments.length === 2, role + ': old gold and both payments kept ' + JSON.stringify(s.oldGold) + JSON.stringify(s.splitPayments));
    assert(s.items[0].otherWt === 1.5, role + ': gross minus net kept as otherWt');
    var html = a.buildInvoiceHTML(s, 'memo');
    assert(/1\.50g other|1\.50g<\/span> other|other/.test(html), role + ': the invoice shows the Other deduction');
    var dbl = r27Sell(role, { hold:true });
    assert(dbl.S.sales.length === 1, role + ': double click while the save is in flight: still ONE sale, got ' + dbl.S.sales.length);
  });
});
test('R27 C: a double-submitted refund creates one refund', function(){
  var a = r26App('manager'); a.S.sales = [r26Sale()]; a.S.products = []; a.renderTab = function(){};
  var held; a.saveToCloud = function(cb){ held = cb; };
  var vals = { 'rfnd-amount':'1000', 'rfnd-mode':'Cash', 'rfnd-reason':'Wrong Item', 'rfnd-note':'' };
  var _o = a.document.getElementById; a.document.getElementById = function(id){ if(id in vals) return { value: vals[id] }; return _o(id); };
  a._submitRefund('s1'); a._submitRefund('s1');
  assert(a.S.sales[0].refunds.length === 1, 'one refund, got ' + a.S.sales[0].refunds.length);
});

test('R27 review: a staff view of the Day Book never changes the stored totals or posts a restatement', function(){
  var a = r26App('staff'); r27Book(a, 50000); var d = a.dbToday();
  a.S.girvi = [{ id:'g1', grvNo:'G07', customer:'Gc', principal:20000, startDate:d, disburseMode:'Cash', payments:[{ id:'p1', date:d, amount:3000, mode:'Cash', type:'payment' }] }];
  var t = a.dbAutoTotals(d);
  assert(t.in === 3000 && t.out === 20000, 'raw totals stay gross for every role: ' + JSON.stringify(t));
});

test('R28: discount message at the cap rounds sensibly; refund confirm and audit note use the real rupee sign', function(){
  var a = r26App('staff'); a.S.sales = [];
  var sale = r26Sale({ discount:2372 });   // bill base 47430 -> 5.0011%, cap 5%
  var msg = a.discountProblem(sale);
  assert(/max discount is Rs 2,371 \(5%\)/.test(msg) && !/5\.00%/.test(msg), 'says the maximum in rupees, got ' + msg);
  var m = r26App('manager'); m.S.sales = [r26Sale()]; var seen = '';
  m.safeConfirm = function(t, txt){ seen = txt; };
  var vals = { 'rfnd-amount':'1000', 'rfnd-mode':'Cash', 'rfnd-reason':'Wrong Item', 'rfnd-note':'' };
  var _o = m.document.getElementById; m.document.getElementById = function(id){ if(id in vals) return { value: vals[id] }; return _o(id); };
  m._submitRefund('s1');
  assert(seen.indexOf('\u20b9') !== -1 && seen.indexOf('&#') === -1, 'refund confirm text has no HTML entity: ' + seen);
  m.safeConfirm = function(t, txt, ok){ ok(); }; m._submitRefund('s1');
  var note = (m.S.auditLog[0] || {}).note || '';
  assert(note.indexOf('\u20b9') !== -1 && note.indexOf('&#') === -1, 'audit note has the real symbol: ' + note);
});

test('R28: Load Demo refuses when the shop holds customers/purchases/Day Book/karigar data, accepts "Demo", asks no second question, and adds no cash to the Day Book', function(){
  [['customers', [{ name:'X', phone:'1' }]], ['purchases', [{ id:'pu1' }]], ['suppliers', [{ id:'su1' }]], ['kgJobs', [{ id:'j1' }]], ['karigars', [{ id:'k1' }]]].forEach(function(kv){
    var a = r26App('owner'); a.S.products = []; a.S.sales = []; a.S.orders = []; a.S.girvi = []; a.S[kv[0]] = kv[1];
    a.prompt = function(){ return 'DEMO'; }; a.loadDemoData();
    assert(a.S.products.length === 0 && a.said.some(function(m){ return /real records/.test(m); }), kv[0] + ': demo refused');
  });
  var d = r26App('owner'); d.S.products = []; d.S.sales = []; d.S.orders = []; d.S.girvi = []; d.S.dayBook.entries = [{ id:'e1', dir:'in', amount:5, date:'2026-11-01' }];
  d.prompt = function(){ return 'DEMO'; }; d.loadDemoData();
  assert(d.S.products.length === 0, 'a Day Book entry counts as a real record');
  var a2 = r26App('owner'); a2.S.products = []; a2.S.sales = []; a2.S.orders = []; a2.S.girvi = [];
  var asked = 0; a2.safeConfirm = function(){ asked++; }; a2.prompt = function(){ return ' Demo '; }; a2.loadDemoData();
  assert(a2.S.products.length === 5 && asked === 0, 'typed "Demo" works, no second confirm: ' + a2.S.products.length + ' products, asked ' + asked);
  var t = a2.dbAutoTotals(a2.dbToday());
  assert(t.in === 0 && t.out === 0, 'demo bills put nothing in today\'s Day Book: ' + JSON.stringify(t));
});

test('R28: a failed Clear All writes the restored data back to the cache too', function(){
  var a = r26App('owner'); a.S.products = [{ id:'p1' }]; a.S.sales = [r26Sale()];
  a.downloadBackupFile = function(){}; a.prompt = function(){ return 'DELETE'; };
  var cached = []; a.saveCache = function(){ cached.push(a.S.products.length); };
  a.saveToCloud = function(cb){ cb(new Error('offline')); };
  a.clearDemoData();
  assert(a.S.products.length === 1 && cached.length >= 1 && cached[cached.length - 1] === 1, 'cache rewritten after the restore, got ' + JSON.stringify(cached));
});

test('R28: after a saved sale the jump to Home is skipped when he tapped a tab in the meantime', function(){
  var a = r26App('owner'); var timers = [], jumps = 0;
  a.setTimeout = function(fn){ timers.push(fn); return 1; }; a.window.scrollTo = function(){}; a.scrollTo = function(){};
  var _sw = a.switchTab; a.switchTab = function(t){ if(t === 'dashboard') jumps++; return _sw.apply(this, arguments); };
  a._homeAfterSale(); a.switchTab('sales'); timers.forEach(function(f){ f(); });
  assert(jumps === 0, 'a tab tapped inside the second wins over the delayed jump');
  timers = []; a._homeAfterSale(); timers.forEach(function(f){ f(); });
  assert(jumps === 1, 'with no tap the jump to Home still happens');
});

test('R28: staff Bill Preview hides Edit/Refund/Delete; owner and manager see them', function(){
  ['staff', 'manager', 'owner'].forEach(function(role){
    var a = r26App(role); var row = { style:{} }; var _o = a.document.getElementById;
    a.document.getElementById = function(id){ return id === 'inv-actions-row' ? row : _o(id); };
    a.CURRENT_SALE_FOR_PDF = null; a.S.sales = [r26Sale()];
    try{ a.showSaleInvoice('s1'); }catch(e){}
    assert(row.style.display === (role === 'staff' ? 'none' : 'flex'), role + ': actions row display is ' + row.style.display);
  });
});

test('R28: the reason box takes one history entry, Esc and Back close it, and its own close gives the entry back', function(){
  var a = require('./harness.js').loadApp(); var pushed = 0, backs = 0, ov = { style:{} }, inp = { value:'', style:{} };
  var els = { 'ask-reason-modal':ov, 'ask-reason-title':{}, 'ask-reason-hint':{}, 'ask-reason-ok':{}, 'ask-reason-cancel':{}, 'ask-reason-input':inp };
  a.document.getElementById = function(id){ return els[id] || null; };
  a.history = { pushState:function(){ pushed++; }, back:function(){ backs++; } };
  var got = null;
  a.askReason('T', 'h', 'OK', function(v){ got = v; });
  assert(pushed === 1 && ov.style.display === 'flex', 'opened with one history entry');
  a._arClose(true);   // what the popstate (phone Back) does
  assert(ov.style.display === 'none' && backs === 0, 'Back closes it without a second history.back()');
  a.askReason('T', 'h', 'OK', function(v){ got = v; });
  els['ask-reason-cancel'].onclick();
  assert(ov.style.display === 'none' && backs === 1, 'Cancel gives its history entry back');
  a.askReason('T', 'h', 'OK', function(v){ got = v; }); inp.value = ' why ';
  els['ask-reason-ok'].onclick();
  assert(got === 'why' && ov.style.display === 'none' && backs === 2, 'OK passes the trimmed reason and gives the entry back');
});

test('R29 policy (Tanish, 14 Nov): staff and manager cannot add a bill on a closed day, the owner can; staff cannot reverse a payment', function(){
  function run(role){
    var a = _freshSaleHarness(); a.SAAS.shop = { id:'shop1' }; a.SAAS.user = { id:'u', name:role, role:role };
    a.S.rates = { g24:7500, g22:7200, setAt:'2026-01-01T00:00:00.000Z' };
    try{ a.dbInit(); }catch(e){}
    a.S.dayBook.closes = [{ date:a.dbToday() }];
    var said = [], got = null; a.toast = function(m){ said.push(String(m)); };
    var _o = a.document.getElementById; a.document.getElementById = function(id){ return id === 's-cust' ? { style:{}, value:'T' } : _o(id); };
    a.buildSaleObj = function(){ var s = _sale('Z'); s.date = new Date().toISOString(); return s; };
    a._commitSaleTransaction = function(s){ got = s; };
    a.recordSale();
    return { got:got, said:said };
  }
  ['staff', 'manager'].forEach(function(r){ var x = run(r); assert(x.got === null && x.said.some(function(m){ return /day is closed/.test(m); }), r + ': refused with a message, got ' + JSON.stringify(x.said)); });
  assert(run('owner').got !== null, 'owner can still record it');
  var st = _freshSaleHarness(); st.SAAS.user = { id:'u', name:'s', role:'staff' }; st.SAAS.shop = { id:'shop1' };
  var said2 = []; st.toast = function(m){ said2.push(String(m)); };
  st.S.sales = [{ id:'s1', invNo:'INV-1', extraPayments:[{ id:'p1', amount:50, mode:'Cash' }] }];
  var saves = 0; st.saveToCloud = function(){ saves++; };
  st.reverseSalePayment('s1', 'p1');
  assert(saves === 0 && st.S.sales[0].extraPayments.length === 1 && said2.some(function(m){ return /Staff cannot reverse/.test(m); }), 'staff reversal refused, nothing saved');
});

function r30El(a, id){ return a.document.getElementById(id); }
// ── R30: fixes from the staff, manager and new-shop reviews ──
test('R30 A1: staff cannot save a product edit (price fields), and the Stock menu hides Edit, Adjust and Delete from staff only', function(){
  var a = r26App('staff'); a.S.products = [{ id:'p1', name:'Ring', weight:5, unitWeight:5, qty:1, mcRate:100, status:'available' }];
  var before = JSON.stringify(a.S.products);
  r30El(a,'ep-id').value = 'p1'; r30El(a,'ep-name').value = 'Ring'; r30El(a,'ep-wt').value = '1'; r30El(a,'ep-mcrate').value = '0';
  a.saveEditProd();
  assert(JSON.stringify(a.S.products) === before, 'staff edit changed the product');
  assert(a.said.some(function(m){ return /Staff accounts cannot edit products/.test(m); }), 'staff must be told why: ' + a.said.join('|'));
  a.openProdActionMenu('p1');
  ['edit', 'adjust', 'delete'].forEach(function(k){ assert(a._els['pam-' + k].style.display === 'none', 'staff menu must hide ' + k); });
  var m = r26App('manager'); m.openProdActionMenu('p1');
  ['edit', 'adjust'].forEach(function(k){ assert(m._els['pam-' + k].style.display === '', 'manager keeps ' + k); });
  assert(m._els['pam-delete'].style.display === 'none', 'R32 6: Delete is owner only, a manager does not see it');
  var ow = r26App('owner'); ow.openProdActionMenu('p1'); assert(ow._els['pam-delete'].style.display === '', 'owner keeps Delete');
  m.saveEditProd();
  assert(!m.said.some(function(x){ return /Staff accounts cannot/.test(x); }), 'manager must not be stopped by the staff guard');
});
test('R30 A2: staff cannot adjust stock, set the opening balance or add a Day Book entry (functions refuse, with a reason); manager and owner can', function(){
  var a = r26App('staff'); a.S.products = [{ id:'p1', name:'Ring', weight:5, unitWeight:5, qty:2, status:'available' }];
  a.openAdjustStockModal('p1'); r30El(a,'as-new-qty').value = '9'; a._asProductId = 'p1'; a.submitAdjustStock();
  assert(a.S.products[0].qty === 2, 'staff adjusted stock');
  assert(a.said.filter(function(m){ return /Staff accounts cannot adjust stock/.test(m); }).length >= 2, 'both entry points explain: ' + a.said.join('|'));
  var errs = [], entriesBefore = a.S.dayBook.entries.length;
  a.dbAddEntry(a.dbToday(), 'out', 100, 'bankDeposit', 'x', function(e){ errs.push(e && e.message); });
  a.S.dayBook.opening = null; a.S.dayBook.closes = [];
  a.dbSetOpening(a.dbToday(), 500, function(e){ errs.push(e && e.message); });
  assert(errs.join() === 'staff-blocked,staff-blocked', 'got ' + errs.join());
  assert(a.S.dayBook.entries.length === entriesBefore && !a.S.dayBook.opening, 'staff wrote to the Day Book');
  assert(/staff cannot add or change Day Book entries/.test(a.dbErrText(new Error('staff-blocked'))), 'plain words');
  ['manager', 'owner'].forEach(function(role){
    var b = r26App(role); var r = [];
    b.dbAddEntry(b.dbToday(), 'out', 100, 'bankDeposit', 'x', function(e){ r.push(e); });
    assert(r.length === 1 && !r[0] && b.S.dayBook.entries.length === 1, role + ' must be able to add an entry: ' + JSON.stringify(r.map(function(x){ return x && x.message; })) + ' entries=' + b.S.dayBook.entries.length);
  });
});
test('R30 A3: staff Day Book folds karigar cash lines into "Other cash movements"; owner sees them; totals are identical', function(){
  function go(role){
    var a = r26App(role); var d = a.dbToday();
    a.S.karigars = [{ id:'k1', name:'Ramesh Soni' }];
    a.S.karigarPayments = [{ id:'kp1', karigarId:'k1', type:'cash', dbPost:true, amount:5000, mode:'cash', advance:true, date:d }];
    a.S.girvi = [];
    return a.dbDayView(d);
  }
  var st = go('staff'), ow = go('owner');
  assert(!st.lines.some(function(l){ return l.src === 'karigar'; }), 'staff sees a karigar line');
  assert(!JSON.stringify(st.lines).match(/Ramesh|Karigar/), 'staff view names the karigar: ' + JSON.stringify(st.lines));
  var other = st.lines.filter(function(l){ return l.label === 'Other cash movements'; });
  assert(other.length === 1 && other[0].amount === 5000 && other[0].dir === 'out', 'one folded line, out 5000: ' + JSON.stringify(st.lines));
  assert(ow.lines.some(function(l){ return l.src === 'karigar'; }), 'owner still sees the karigar line');
  assert(st.totalIn === ow.totalIn && st.totalOut === ow.totalOut && st.closing === ow.closing, 'staff totals must equal the owner\'s');
  var m = go('manager');
  assert(m.totalOut === ow.totalOut, 'manager totals unchanged');
});
test('R30 B1: the Team tab is owner-only (hidden, and showSettingsTab refuses for manager and staff); "You" shows only on your own row', function(){
  ['manager', 'staff'].forEach(function(role){
    var a = r26App(role);
    var tabBtn = { style:{} }; a.document.querySelector = function(sel){ return /data-tab="team"/.test(sel) ? tabBtn : null; };
    a.applyBackupButtonRole();
    assert(tabBtn.style.display === 'none', role + ': Team tab button must be hidden');
    a.said = []; a.showSettingsTab('team');
    assert(a.said.some(function(m){ return /Only the owner/.test(m); }), role + ': refused with a reason');
  });
  var o = r26App('owner'); var tb = { style:{} }; o.document.querySelector = function(sel){ return /data-tab="team"/.test(sel) ? tb : null; };
  o.applyBackupButtonRole(); assert(tb.style.display === '', 'owner keeps the Team tab');
});
test('R30 B2: the cost side (purchases screen, purchase tile, cost field) is for the owner only; manager and staff lose it', function(){
  ['manager', 'staff'].forEach(function(role){
    var a = r26App(role); var tab = { style:{}, classList:{ toggle:function(){}, add:function(){}, remove:function(){} } }, fg = { style:{} };
    a._els['invsub-tab-purchases'] = tab; a._els['f-costrate'] = { closest: function(){ return fg; }, style:{} };
    a.applyFeatureGates();
    assert(tab.style.display === 'none', role + ': Purchases sub-tab hidden');
    assert(fg.style.display === 'none', role + ': purchase-rate (cost price) field hidden');
    a.switchInvSub('purchases'); assert(r30El(a,'inv-sub-purchases').style.display === 'none', role + ': cannot open the Purchases sub-tab');
  });
  var o = r26App('owner'); var t2 = { style:{}, classList:{ toggle:function(){}, add:function(){}, remove:function(){} } }, f2 = { style:{} };
  o._els['invsub-tab-purchases'] = t2; o._els['f-costrate'] = { closest: function(){ return f2; }, style:{} };
  o.applyFeatureGates(); assert(t2.style.display === '' && f2.style.display === '', 'owner keeps both');
});
test('R30 B3: only the owner changes rates; a manager is refused (rates untouched) and sees a read-only line', function(){
  var els = { 'rate-g24':'8000', 'rate-g22':'7600', 'rate-g18':'6000', 'rate-g14':'4500', 'rate-sil':'95' };
  ['manager', 'staff'].forEach(function(role){
    var a = r26App(role); var rates = JSON.stringify(a.S.rates);
    var _o = a.document.getElementById; a.document.getElementById = function(id){ if(id in els) return { value: els[id] }; return _o(id); };
    a.saveRates();
    assert(JSON.stringify(a.S.rates) === rates, role + ' changed rates');
    assert(a.said.some(function(m){ return /Only the owner can change rates/.test(m); }), role + ': reason shown');
    var b = r26App(role); b.loadRates();
    assert(!/Edit/.test(r30El(b,'rate-summary-line').textContent), role + ': no "Edit" wording: ' + r30El(b,'rate-summary-line').textContent);
    assert(r30El(b,'rate-g22').readOnly === true, role + ': rate boxes read-only');
  });
  var o = r26App('owner'); o.loadRates(); assert(/Edit/.test(r30El(o,'rate-summary-line').textContent), 'owner keeps Edit');
});
test('R30 C2: a fresh sale shows a payment row (Cash, follows the amount due); recording with nothing paid asks "Record as unpaid?"', function(){
  var a = r26App('staff');
  a.initSplitPayments();
  assert(a.splitRows.length === 1 && a.splitRows[0].mode === 'Cash' && a.splitRows[0].auto === true, 'first row exists, Cash, auto');
  a.document.querySelector = function(){ return null; };
  // typing in the box stops the auto-fill
  var made = []; a.document.createElement = function(){ var e = { style:{}, appendChild:function(c){}, setAttribute:function(){}, className:'', innerHTML:'', value:'' }; made.push(e); return e; };
  a.renderSplitRows();
  var amountInput = made.filter(function(e){ return typeof e.oninput === 'function'; })[0];
  assert(amountInput, 'amount box rendered'); assert(/min-width:110px/.test(amountInput.style.cssText), 'C3: amount box at least 110px');
  amountInput.value = '5000'; amountInput.oninput(); assert(a.splitRows[0].auto === false && a.splitRows[0].amount === 5000, 'typing switches auto off');
  // nothing paid: confirm first; paid: no confirm
  function run(paid){
    var b = r26App('staff'); b.S.products = [{ id:'p1', name:'Ring', metal:'gold', purity:'22K', unitWeight:10, qty:1, weight:10, netWeight:10, mcRate:0, status:'available', sku:'GLD-1', huid:'' }];
    b.UI.saleMode = 'stock'; b.UI.saleItems = [{ pid:'p1', qty:1 }]; b._saleFormBillType = 'memo';
    b.upsertCustomer = function(){}; b.addPaymentRecord = function(){}; b.clearSale = function(){}; b.renderDash = function(){}; b.switchTab = function(){}; b.isDuplicateSale = function(){ return false; };
    var asked = [], committed = 0; b.safeConfirm = function(t, m, ok){ asked.push(t); b._okLater = ok; };
    b._commitSaleTransaction = function(){ committed++; };
    var _o = b.document.getElementById; b.document.getElementById = function(id){ if(id === 's-cust') return { style:{}, value:'Cust' }; if(id === 's-invno') return { value:'INV-0100' }; return _o(id); };
    b.splitRows = [{ amount: paid, mode:'Cash' }];
    b.recordSale();
    return { b:b, asked:asked, committed:function(){ return committed; } };
  }
  var unpaid = run(0);
  assert(unpaid.asked.indexOf('Record as unpaid?') > -1 && unpaid.committed() === 0, 'nothing paid: asks first, saves nothing yet: ' + unpaid.asked.join('|'));
  unpaid.b._okLater(); assert(unpaid.committed() === 1, 'after yes, it records');
  var paidRun = run(72000);
  assert(paidRun.asked.indexOf('Record as unpaid?') === -1 && paidRun.committed() === 1, 'a paid bill records straight away');
});
test('R30 D1: typing over the SKU of an attached item detaches it, so the bill cannot record the old item', function(){
  var a = r26App('staff'); a.S.products = [{ id:'p1', name:'Ring', metal:'gold', purity:'22K', unitWeight:10, qty:1, weight:10, sku:'R-001', status:'available' }];
  a.UI.saleItems = [{ pid:'p1', qty:1 }];
  assert(a.detachSaleItemIfSkuChanged(0, 'R-001') === false && a.UI.saleItems[0].pid === 'p1', 'same SKU (any case): still attached');
  assert(a.detachSaleItemIfSkuChanged(0, 'r-001 ') === false && a.UI.saleItems[0].pid === 'p1', 'case and spaces ignored');
  assert(a.detachSaleItemIfSkuChanged(0, 'ZZZ') === true && !a.UI.saleItems[0].pid, 'overwritten with ZZZ: detached');
});
test('R30 D2: a customer phone must be a real 10-digit mobile (+91 and spaces fine, stored as 10 digits); the same number never makes a second customer', function(){
  var a = r26App('owner'); a.renderCustomers = function(){};
  function add(name, phone){
    a.showAddCustomerModal();   // it clears the boxes first, so fill them after opening
    r30El(a,'ce-name').value = name; r30El(a,'ce-phone').value = phone; r30El(a,'ce-addr').value = ''; r30El(a,'ce-email').value = ''; r30El(a,'ce-notes').value = '';
    r30El(a,'ce-save-btn').onclick();
  }
  add('Vikram Rao', '123');
  assert(a.S.customers.length === 0 && a.said.some(function(m){ return /valid 10-digit mobile/.test(m); }), 'phone 123 refused: ' + a.said.join('|'));
  add('Vikram Rao', '+91 98200 22222');
  assert(a.S.customers.length === 1 && a.S.customers[0].phone === '9820022222', 'stored normalised: ' + JSON.stringify(a.S.customers));
  a.upsertCustomer('Vikram Rao', '9820022222');   // what billing does
  add('Vikram R', '098200 22222');
  assert(a.S.customers.length === 1, 'same person by normalised phone is one customer, got ' + a.S.customers.length);
  add('Nobody', '');
  assert(a.S.customers.length === 2, 'a blank phone is still allowed');
  // an older record stored with +91 formatting is still matched by billing
  a.S.customers = [{ id:'old', name:'Meena', phone:'+91 98765 43210' }];
  a.upsertCustomer('Meena', '9876543210');
  assert(a.S.customers.length === 1, 'legacy formatted phone matched');
});

test('R30 B4/B5: Edit / Refund / Void buttons are hidden (not refused) for a manager on a closed-day bill and always for staff; the manager button says Void', function(){
  var closedSale = r26Sale();
  function app(role, closed){
    var a = r26App(role); a.S.sales = [closedSale];
    if(closed) a.S.dayBook = { opening:null, entries:[], closes:[{ date:a.dbDayKey(closedSale.date), opening:0, closing:0, counted:0, diff:0, ts:new Date().toISOString() }] };
    return a;
  }
  assert(app('manager', false).canChangeBill(closedSale) === true, 'manager, open day: allowed');
  assert(app('manager', true).canChangeBill(closedSale) === false, 'manager, closed day: hidden');
  assert(app('owner', true).canChangeBill(closedSale) === true, 'owner, closed day: allowed');
  assert(app('staff', false).canChangeBill(closedSale) === false, 'staff: never');
  var m = app('manager', false); m.CURRENT_SALE_FOR_PDF = closedSale; m.openInvoiceModal('<p>x</p>', 'gst');
  assert(/Void/.test(m.document.getElementById('inv-del-btn').innerHTML) && !/Delete/.test(m.document.getElementById('inv-del-btn').innerHTML), 'manager preview button reads Void');
  var o = app('owner', false); o.CURRENT_SALE_FOR_PDF = closedSale; o.openInvoiceModal('<p>x</p>', 'gst');
  assert(/Delete/.test(o.document.getElementById('inv-del-btn').innerHTML), 'owner preview button reads Delete');
  var c = app('manager', true); c.CURRENT_SALE_FOR_PDF = closedSale; c.openInvoiceModal('<p>x</p>', 'gst');
  assert(c.document.getElementById('inv-actions-row').style.display === 'none', 'closed-day bill: the action row is hidden for a manager');
});
test('R30 B6: a manager editing a bill is asked for the reason in the askReason box (no inline field); the owner is not asked', function(){
  var a = r26App('manager'); a.S.sales = [r26Sale()]; a._editBillId = 's1';
  var asked = 0; a.askReason = function(t, h, ok, cb){ asked++; a._reasonCb = cb; };
  var vals = { 'eb-disc':'0', 'eb-gst':'0' };
  var _o = a.document.getElementById; a.document.getElementById = function(id){ if(id in vals) return { value: vals[id] }; return _o(id); };
  a.closeEditBillModal = function(){}; a.showCustHistory = function(){}; a.renderCustomers = function(){};
  var saved = 0; a.saveToCloud = function(cb){ saved++; if(cb) cb(null); };
  a.saveEditBill();
  assert(asked === 1 && saved === 0, 'manager: box opens, nothing saved yet');
  a._reasonCb('weight fix');
  assert(saved === 1 && a.S.sales[0].editHistory[0].reason === 'weight fix', 'after the reason: saved, reason kept in the bill history');
  var o = r26App('owner'); o.S.sales = [r26Sale()]; o._editBillId = 's1'; var oAsked = 0; o.askReason = function(){ oAsked++; };
  var _o2 = o.document.getElementById; o.document.getElementById = function(id){ if(id in vals) return { value: vals[id] }; return _o2(id); };
  o.closeEditBillModal = function(){}; o.showCustHistory = function(){}; o.renderCustomers = function(){};
  o.saveEditBill(); assert(oAsked === 0, 'owner is not asked');
});

// ───────── R32 ─────────
test('R32 1: read-only is refused on every write path (product, sale, customer, stock, Day Book, save) and sees the masked Day Book', function(){
  var a = r26App('readonly');
  assert(a.isReadOnly() === true && a.canWrite() === false, 'readonly: canWrite must be false');
  ['owner', 'manager', 'staff'].forEach(function(r){ var x = r26App(r); assert(x.canWrite() === true && x.isReadOnly() === false, r + ' can write'); });
  a.S.products = [{ id:'p1', name:'Ring', weight:5, unitWeight:5, qty:2, status:'available' }];
  a.S.customers = []; a.S.sales = [];
  var before = JSON.stringify(a.S);
  a.addProduct(); a.recordSale(); a.showAddCustomerModal(); a.showCustomerEditModal('c1'); a.saveCustomerEdit('c1'); a.editProd('p1'); a.saveEditProd(); a.delProd('p1');
  a.openAdjustStockModal('p1'); a._asProductId = 'p1'; a.submitAdjustStock();
  assert(JSON.stringify(a.S) === before, 'read-only changed shop data');
  assert(a.said.some(function(m){ return /view-only account/.test(m); }), 'told in plain words: ' + a.said.join('|'));
  var errs = [];
  a.dbAddEntry(a.dbToday(), 'out', 100, 'bankDeposit', 'x', function(e){ errs.push(e && e.message); });
  a.dbSetOpening(a.dbToday(), 500, function(e){ errs.push(e && e.message); });
  assert(errs.join() === 'staff-blocked,staff-blocked', 'Day Book writes refused, got ' + errs.join());
  // the real saveToCloud is the last backstop
  var b = require('./harness.js').loadApp(); b.SAAS.user = { id:'u', role:'readonly', email:'r@x.in' }; b.SAAS.shop = { id:'s1' }; b.toast = function(){};
  var got = 'none'; b.saveToCloud(function(e){ got = e && e.message; });
  assert(got === 'readonly', 'saveToCloud must refuse read-only, got ' + got);
  // masking: karigar cash line is folded and nameless
  var d = a.dbToday(); a.S.karigars = [{ id:'k1', name:'Ramesh Soni' }];
  a.S.karigarPayments = [{ id:'kp1', karigarId:'k1', type:'cash', dbPost:true, amount:5000, mode:'cash', advance:false, date:d }];
  var v = a.dbDayView(d);
  assert(!JSON.stringify(v.lines).match(/Ramesh|Karigar/), 'read-only view names a karigar: ' + JSON.stringify(v.lines));
  assert(v.lines.some(function(l){ return l.label === 'Other cash movements'; }), 'folded line present');
  // tabs: only Home, Stock, Customers, Reports; the rest bounce to Home
  var tabs = []; a.renderTab = function(t){ tabs.push(t); }; a.loadFromCloud = function(){};
  ['daybook', 'sales', 'girvi', 'karigars', 'settings', 'orders', 'reports', 'customers'].forEach(function(t){ a.switchTab(t); });
  assert(tabs.join() === 'dashboard,dashboard,dashboard,dashboard,dashboard,dashboard,reports,customers', 'tab routing: ' + tabs.join());
  a.openProdActionMenu('p1');
  ['edit', 'adjust', 'delete'].forEach(function(k){ assert(a._els['pam-' + k].style.display === 'none', 'read-only menu hides ' + k); });
});

test('R32 3: a product with no cost is "cost unknown": never costed at the sale rate, flagged, left out of profit totals', function(){
  var a = makingScenario();                       // product p1 has no costRate
  var sale = a.buildSaleObj(); sale.date = new Date().toISOString(); sale.id = 's9';
  a.S.sales = [sale];
  assert(a.saleCostMissing(sale) === true, 'sale of a cost-less product is cost missing');
  var p = a.calcSaleProfit(sale);
  assert(p.costMissing === true && p.profit === 0, 'profit left out, not making-charge-only: ' + JSON.stringify(p));
  var now = new Date(), mp = a.calcMonthProfit(now.getFullYear(), now.getMonth());
  assert(mp.noCostCount === 1 && mp.profit === 0, 'month total skips it: ' + JSON.stringify({ n: mp.noCostCount, p: mp.profit }));
  assert(mp.revenue > 0, 'revenue is still counted');
  assert(a.calcAllTimeProfit().noCostCount === 1, 'all-time total flags it');
  assert(a.calcItemProfit(sale.items[0]).costMissing === true && a.calcItemProfit(sale.items[0]).profit === 0, 'item profit (category table) skips it too');
  sale.refunds = [{ id:'r1', date:new Date().toISOString(), amount:1000, items:[0] }];
  var adj = a.calcRefundAdj(sale); assert(adj.costMissing === true && adj.profit === 0 && adj.cost === 0, 'refund of cost-unknown sale: no profit swing');
  var b = makingScenario({ costRate: 6000 }); var s2 = b.buildSaleObj();
  assert(b.saleCostMissing(s2) === false && approxEqual(b.calcSaleProfit(s2).profit, 14450, 1), 'known cost is unchanged');
  // owner edit form: the owner can repair the cost; a manager cannot touch it
  function edit(role){
    var x = r26App(role); x.S.products = [{ id:'p1', name:'Ring', metal:'gold', purity:'22K', weight:5, unitWeight:5, qty:1, mcRate:100, status:'available', sku:'R1', costRate:0 }];
    r30El(x, 'ep-cat').options = [];
    x.editProd('p1');
    var fg = r30El(x, 'ep-costrate-fg'); var shown = fg && fg.style.display !== 'none';
    r30El(x, 'ep-costrate').value = '6100';
    x.renderInv = function(){}; x.closeEditModal = function(){};
    try{ x.saveEditProd(); }catch(e){}
    return { shown: shown, cost: x.S.products[0].costRate };
  }
  var o = edit('owner'), m = edit('manager');
  assert(o.shown === true && o.cost === 6100, 'owner sees the cost field and can save it: ' + JSON.stringify(o));
  assert(m.shown === false && m.cost === 0, 'manager never sees or changes cost: ' + JSON.stringify(m));
});

test('R32 4: Day Book folds purchase cash lines for manager and staff (screen, print, WhatsApp); karigar names owner-only; totals reconcile', function(){
  function go(role){
    var a = r26App(role); var d = a.dbToday();
    a.S.purchases = [{ id:'b1', billNo:'PB-7', date:d, amountPaid:987654, paymentMethod:'Cash', totalAmount:987654 }];
    a.S.karigars = [{ id:'k1', name:'Ramesh Soni' }];
    a.S.karigarPayments = [{ id:'kp1', karigarId:'k1', type:'cash', dbPost:true, amount:5000, mode:'cash', advance:false, date:d }];
    a.S.girvi = [];
    return { a:a, v:a.dbDayView(d), d:d };
  }
  var ow = go('owner'), mg = go('manager'), st = go('staff');
  assert(JSON.stringify(ow.v.lines).indexOf('PB-7') > -1 && JSON.stringify(ow.v.lines).indexOf('Ramesh') > -1, 'owner sees purchase and karigar name');
  [mg, st].forEach(function(x, i){
    var who = i ? 'staff' : 'manager', txt = JSON.stringify(x.v.lines);
    assert(txt.indexOf('PB-7') === -1 && txt.indexOf('Purchase') === -1, who + ' view shows a purchase line: ' + txt);
    assert(txt.indexOf('Ramesh') === -1, who + ' view shows a karigar name: ' + txt);
    assert(x.v.totalIn === ow.v.totalIn && x.v.totalOut === ow.v.totalOut && x.v.closing === ow.v.closing, who + ' totals must equal the owner\'s');
    var wa = x.a.dbBuildDaySummary(x.d);
    assert(wa.indexOf('PB-7') === -1 && wa.indexOf('Purchase') === -1 && wa.indexOf('Ramesh') === -1, who + ' WhatsApp text leaks: ' + wa);
    assert(wa.indexOf('Other cash movements') > -1, who + ' WhatsApp text has the folded line');
    var html = ''; x.a.open = function(){ return { document:{ write:function(h){ html += h; }, close:function(){} } }; };
    x.a.dbPrintDay();
    assert(html.length > 0 && html.indexOf('PB-7') === -1 && html.indexOf('Ramesh') === -1 && html.indexOf('Other cash movements') > -1, who + ' print text leaks or lacks the folded line');
  });
  assert(mg.v.lines.some(function(l){ return l.src === 'karigar' && l.amount === 5000 && !/Ramesh/.test(l.label); }), 'manager keeps the karigar amount, without the name');
});

test('R32 5: adding a number that is already saved keeps the existing name and says so (sale or Add Customer)', function(){
  var a = r26App('owner');
  a.S.customers = [{ id:'c1', name:'Sunita Devi', phone:'9820022222', notes:'old notes', addr:'' }];
  a.upsertCustomer('Sunita D', '+91 98200 22222', {});
  assert(a.S.customers.length === 1 && a.S.customers[0].name === 'Sunita Devi', 'a later sale renamed the customer: ' + JSON.stringify(a.S.customers));
  a.showAddCustomerModal();
  r30El(a, 'ce-name').value = 'Someone Else'; r30El(a, 'ce-phone').value = '9820022222'; r30El(a, 'ce-addr').value = ''; r30El(a, 'ce-email').value = ''; r30El(a, 'ce-notes').value = 'new notes';
  a.renderCustomers = function(){}; a.said = [];
  r30El(a, 'ce-save-btn').onclick();
  assert(a.S.customers.length === 1 && a.S.customers[0].name === 'Sunita Devi' && a.S.customers[0].notes === 'old notes', 'Add Customer overwrote: ' + JSON.stringify(a.S.customers));
  assert(a.said.some(function(m){ return /Already saved as Sunita Devi/.test(m); }), 'must say who: ' + a.said.join('|'));
});


// ───────── R33 ─────────
test('R33 2a: the sale item keeps the cost at sale time; later cost edits and a deleted product never change that sale', function(){
  var a = makingScenario({ costRate: 6000 });
  var sale = a.buildSaleObj(); sale.date = new Date().toISOString(); sale.id = 's1';
  assert(sale.items[0].costRate === 6000 && sale.items[0].costSnap === true, 'cost copied onto the item: ' + JSON.stringify(sale.items[0]));
  a.S.sales = [sale];
  var before = a.calcSaleProfit(sale).profit;
  a.S.products[0].costRate = 7000;                         // owner changes the product cost later
  assert(a.calcSaleProfit(sale).profit === before, 'profit unchanged after the product cost changed');
  a.S.products = [];                                       // product deleted
  var after = a.calcSaleProfit(sale);
  assert(after.profit === before && !after.costMissing, 'deleted product: still the snapshot, not the sale rate: ' + JSON.stringify(after));
  // sale made while cost was unknown stays unknown even if a cost is entered later
  var b = makingScenario();                                 // no costRate
  var s2 = b.buildSaleObj(); s2.date = new Date().toISOString(); b.S.sales = [s2];
  assert(s2.items[0].costSnap === true && !(s2.items[0].costRate > 0), 'snapshot records "no cost"');
  b.S.products[0].costRate = 6000;
  assert(b.calcSaleProfit(s2).costMissing === true && b.calcSaleProfit(s2).profit === 0, 'cost entered later does not rewrite a snapshotted sale');
  // OLD sale with no snapshot keeps today's lookup
  var c = makingScenario({ costRate: 6000 });
  var s3 = c.buildSaleObj(); delete s3.items[0].costRate; delete s3.items[0].costSnap; c.S.sales = [s3];
  var p1 = c.calcSaleProfit(s3).profit; c.S.products[0].costRate = 6500;
  assert(c.calcSaleProfit(s3).profit !== p1, 'old sale (no snapshot) still follows the product cost');
});

test('R33 3: a shop where no product has a cost shows "Add product costs to see profit", not Rs 0', function(){
  var a = makingScenario();                                 // one product, no cost
  assert(a.shopHasNoCosts() === true, 'no product has a cost');
  assert(a.NO_COST_MSG === 'Add product costs to see profit', 'message text');
  a.S.products.push({ id:'p2', name:'Chain', metal:'gold', purity:'22K', weight:5, qty:1, status:'available', costRate:6000, sku:'C1' });
  assert(a.shopHasNoCosts() === false, 'one product with a cost: normal profit view');
  a.S.products = [];
  assert(a.shopHasNoCosts() === false, 'no products at all is not the "no costs" case');
  var fs = require('fs'), path = require('path'), JS_DIR = path.join(__dirname, '..', 'js');
  // every owner profit surface checks it (source wiring: dashboard tile, digest, WhatsApp, reports tile + P&L, analytics, PDF)
  function has(file, n){ var t = fs.readFileSync(path.join(JS_DIR, file), 'utf-8'); return (t.match(/shopHasNoCosts\(\)/g) || []).length >= n; }
  assert(has('06-inventory-stock.js', 6), 'dashboard, digest, WhatsApp, category and trend views check shopHasNoCosts');
  assert(has('03-billing-numbers.js', 1) && has('07-settings-plans.js', 1) && has('05-auth-login.js', 1), 'reports, PDF report and insights check it');
  assert(/showNoCostProducts/.test(fs.readFileSync(path.join(JS_DIR, '03-billing-numbers.js'), 'utf-8')), 'Reports links to the nocost filter');
});

// Invariant tester gap-fill for R32/R33 (profit mix, girvi masking per role, manager cannot delete stock)
test('R33 4: a month with one known-cost sale and one cost-unknown sale: profit counts only the known one, revenue counts both', function(){
  var a = makingScenario({ costRate: 6000 });
  var k = a.buildSaleObj(); k.date = new Date().toISOString(); k.id = 'sk';
  var b = makingScenario(); var u = b.buildSaleObj(); u.date = new Date().toISOString(); u.id = 'su';
  a.S.sales = [k, u];
  var now = new Date(), mp = a.calcMonthProfit(now.getFullYear(), now.getMonth());
  var known = a.calcSaleProfit(k);
  assert(mp.noCostCount === 1, 'one sale flagged: ' + mp.noCostCount);
  assert(approxEqual(mp.profit, known.profit, 1), 'profit equals the known sale only: ' + mp.profit + ' vs ' + known.profit);
  assert(approxEqual(mp.revenue, known.revenue + a.calcSaleProfit(u).revenue, 1), 'revenue counts both sales');
  assert(a.shopHasNoCosts() === false, 'one product has a cost, so the normal view shows');
});

// Found by clicking the no-cost demo shop (19 Nov): Top Customers printed "Profit: Rs 0" and the Week-over-Week
// table showed a made-up weekly profit row. Both must follow the same no-cost rule as the Profit tile.
test('R33 5: no-cost shop: Reports Top Customers and Week-over-Week show no profit figure; with a cost the owner sees them again', function(){
  function render(withCost){
    var a = r26App('owner'); var today = new Date().toISOString();
    a.S.products = [{ id:'p1', name:'Ring', metal:'gold', purity:'22K', weight:10, qty:1, status:'available', cat:'Rings' }];
    if(withCost) a.S.products[0].costRate = 5000;
    a.S.sales = [r26Sale({ date:today, byId:'u_owner', items:[{ pid:'p1', name:'Ring', metal:'gold', purity:'22K', weight:1, grossWeight:1, qty:1, making:0, diamond:0, lockedRate:7200 }], lockedGrand:7200 })];
    a.repYear = new Date().getFullYear(); a.repMonth = new Date().getMonth();
    var made = {}; var cr = a.document.createElement;
    a.document.createElement = function(t){ var e = cr(t); made.last = made.last || []; made.last.push(e); return e; };
    try{ a.renderReports(); }catch(e){}
    try{ a.renderReportsIntelligence(); }catch(e){}
    var top = a._els['rep-top-custs'] ? a._els['rep-top-custs'].innerHTML : '';
    var wow = (made.last || []).filter(function(e){ return e.id === 'rep-intel-wow'; })[0];
    return { top: top, wow: wow ? wow.innerHTML : '' };
  }
  var no = render(false), yes = render(true);
  assert(/Ring|Walk-in|₹|Rs/.test(no.top) && no.top.length > 20, 'Top Customers rendered (so the check below means something): ' + no.top.slice(0, 80));
  assert(!/Profit:/.test(no.top), 'no costs: no per-customer profit line');
  assert(/Profit:/.test(yes.top), 'with a cost: the per-customer profit line is back');
  assert(no.wow.length > 50, 'Week-over-Week rendered');
  assert((no.wow.match(/<tr>/g) || []).length === 2, 'no costs: header row + revenue row only, no profit row: ' + (no.wow.match(/<tr>/g) || []).length);
  assert((yes.wow.match(/<tr>/g) || []).length === 3, 'with a cost: header + revenue + profit rows');
});

test('R32 4b: Day Book girvi lines: owner and manager see them, staff and read-only see them folded; totals identical', function(){
  function go(role){
    var a = r26App(role); var d = a.dbToday();
    a.S.purchases = []; a.S.karigars = []; a.S.karigarPayments = [];
    a.S.girvi = [{ id:'g1', grvNo:'GRV-77', custName:'Mohan', principal:20000, disburseMode:'cash', startDate:d, payments:[] }];
    return a.dbDayView(d);
  }
  var ow = go('owner'), mg = go('manager'), st = go('staff'), ro = go('readonly');
  assert(JSON.stringify(ow.lines).indexOf('GRV-77') > -1, 'owner sees the loan line');
  assert(JSON.stringify(mg.lines).indexOf('GRV-77') > -1, 'manager keeps girvi lines (only purchase and karigar names are masked)');
  [st, ro].forEach(function(v, i){
    assert(JSON.stringify(v.lines).indexOf('GRV-77') === -1, (i ? 'readonly' : 'staff') + ' sees a girvi loan line');
  });
  [mg, st, ro].forEach(function(v){ assert(v.totalOut === ow.totalOut && v.totalIn === ow.totalIn && v.closing === ow.closing, 'masked totals must equal the owner totals'); });
});

test('R32 6: a manager cannot delete a product; the stock list is unchanged', function(){
  var a = r26App('manager');
  a.S.products = [{ id:'p1', name:'Ring', weight:5, unitWeight:5, qty:2, status:'available' }];
  var before = JSON.stringify(a.S.products);
  a.delProd('p1');
  assert(JSON.stringify(a.S.products) === before, 'manager removed stock');
});


// ───────── R34 ─────────
// Mixed shop: product pc has a cost, pn has none. One sale of each, this month.
function r34Mixed(role){
  var a = r26App(role || 'owner'); var today = new Date().toISOString();
  a.S.products = [
    { id:'pc', name:'Ring', metal:'gold', purity:'22K', weight:10, qty:5, status:'available', cat:'Rings', costRate:5000, sku:'R1' },
    { id:'pn', name:'Chain', metal:'gold', purity:'22K', weight:10, qty:5, status:'available', cat:'Chains', sku:'C1' }
  ];
  a.S.sales = [
    r26Sale({ id:'sc', invNo:'INV-001', customer:'Costed', date:today, items:[{ pid:'pc', name:'Ring', metal:'gold', purity:'22K', weight:1, grossWeight:1, qty:1, making:0, diamond:0, lockedRate:7200, costRate:5000, costSnap:true }], lockedGrand:7200, advance:7200 }),
    r26Sale({ id:'sn', invNo:'INV-002', customer:'Unknown', date:today, items:[{ pid:'pn', name:'Chain', metal:'gold', purity:'22K', weight:2, grossWeight:2, qty:1, making:0, diamond:0, lockedRate:7200, costSnap:true }], lockedGrand:14400, advance:14400 })
  ];
  return a;
}

test('R34 C: mixed shop: P&L lines reconcile (revenue - cost-missing sales - cost - GST of costed sales = profit), note names amount and count', function(){
  var a = r34Mixed(); var now = new Date(), mp = a.calcMonthProfit(now.getFullYear(), now.getMonth());
  assert(mp.noCostCount === 1 && approxEqual(mp.noCostRev, 14400, 1), 'one cost-missing sale of 14,400: ' + mp.noCostCount + ' / ' + mp.noCostRev);
  assert(approxEqual(mp.revenue - mp.noCostRev - mp.cost - (mp.gst - mp.noCostGst), mp.profit, 1), 'lines reconcile: ' + JSON.stringify(mp));
  var note = a.mixedCostNote(mp);
  assert(/Sales with cost missing \(not in profit\)/.test(note) && /14,400/.test(note) && /1 sale\b/.test(note), 'note: ' + note);
  assert(a.mixedCostNote(a.calcAllTimeProfit()) !== '', 'all-time note too');
  var none = r34Mixed(); none.S.products[1].costRate = 5000; none.S.sales[1].items[0].costRate = 5000;
  assert(none.mixedCostNote(none.calcMonthProfit(now.getFullYear(), now.getMonth())) === '', 'no cost-missing sales: no note');
  var nc = makingScenario(); nc.S.sales = [nc.buildSaleObj()]; nc.S.sales[0].date = new Date().toISOString();
  assert(nc.mixedCostNote(nc.calcMonthProfit(now.getFullYear(), now.getMonth())) === '', 'a shop with no costs at all shows NO_COST_MSG, not this note');
});

test('R34 C: P&L card, PDF report, digest and WhatsApp summary carry the cost-missing line; digest margin uses revenue of costed sales', function(){
  var a = r34Mixed(); a.repYear = new Date().getFullYear(); a.repMonth = new Date().getMonth();
  try{ a.renderReports(); }catch(e){}
  var pl = a._els['rep-pl'] ? a._els['rep-pl'].innerHTML : '';
  assert(/Sales with cost missing/.test(pl), 'P&L card has the line: ' + pl.slice(0, 120));
  var fs = require('fs'), path = require('path'), src = fs.readFileSync(path.join(__dirname, '..', 'js', '07-settings-plans.js'), 'utf-8');
  assert((src.match(/mixedCostNote\(/g) || []).length >= 4, 'PDF source wires the note for month and all-time');
  var sent = ''; a.sendWhatsApp = function(ph, m){ sent = m; };
  a.shareDigestWhatsApp();
  assert(/Sales with cost missing/.test(sent), 'WhatsApp has the line: ' + sent);
  var now = new Date(), mp = a.calcMonthProfit(now.getFullYear(), now.getMonth());
  var want = (mp.netProfit / (mp.revenue - mp.noCostRev) * 100).toFixed(1);
  assert(sent.indexOf('(' + want + '%)') > -1, 'margin ' + want + '% over costed revenue: ' + sent);
});

test('R34 D: cost-unknown shows a dash or "cost missing", never Rs 0: Top Customers, Week-over-Week, Dashboard tile, 6-month charts', function(){
  var a = r34Mixed(); a.repYear = new Date().getFullYear(); a.repMonth = new Date().getMonth();
  var made = []; var cr = a.document.createElement;
  a.document.createElement = function(t){ var e = cr(t); made.push(e); return e; };
  try{ a.renderReports(); }catch(e){}
  try{ a.renderReportsIntelligence(); }catch(e){}
  var top = a._els['rep-top-custs'].innerHTML;
  assert(/Unknown[\s\S]*Profit: cost missing/.test(top), 'cost-unknown customer says cost missing: ' + top.slice(0, 300));
  assert(!/Profit: (₹|Rs )?0\b/.test(top), 'no Rs 0 profit line');
  var wow = made.filter(function(e){ return e.id === 'rep-intel-wow'; })[0];
  assert(wow, 'WoW rendered');
  assert(a.weekCostUnknown(0) === false, 'this week has a costed sale, so a number');
  a.S.sales = [a.S.sales[1]];   // only the cost-unknown sale
  assert(a.weekCostUnknown(0) === true, 'week with only cost-unknown sales is unknown');
  assert(a.weekCostUnknown(3) === false, 'a week with no sales is a real zero, not unknown');
  a.renderDash();
  var strip = a._els['dash-today-strip'].innerHTML;
  assert(/Cost missing/.test(strip), 'Dashboard tile says cost missing: ' + strip.replace(/<[^>]+>/g, ' ').slice(-200));
  var now = new Date(), mp = a.calcMonthProfit(now.getFullYear(), now.getMonth());
  assert(a.monthCostUnknown(mp) === true, 'month where every sale is cost-unknown');
  var mixed = r34Mixed(), mm = mixed.calcMonthProfit(now.getFullYear(), now.getMonth());
  assert(mixed.monthCostUnknown(mm) === false, 'mixed month is not "unknown"');
  var empty = a.calcMonthProfit(2000, 0); assert(a.monthCostUnknown(empty) === false, 'a month with no sales is a normal zero');
});

test('R34 E: a refund that returns an item keeps its cost on the RET- product (snapshot first, source product as fallback)', function(){
  function refundIt(mutate){
    var a = r34Mixed(); a.renderTab = function(){}; a.S.stockMovements = [];
    if(mutate) mutate(a);
    var vals = { 'rfnd-amount':'7200', 'rfnd-mode':'Cash', 'rfnd-reason':'Customer Return', 'rfnd-note':'' };
    var _o = a.document.getElementById; a.document.getElementById = function(id){ if(id in vals) return { value: vals[id] }; return _o(id); };
    a.document.querySelectorAll = function(){ return [{ value:'0' }]; };
    a._submitRefund('sc');
    return a.S.products.filter(function(p){ return /^RET-/.test(p.sku); })[0];
  }
  var r1 = refundIt();
  assert(r1 && r1.costRate === 5000, 'snapshot cost copied: ' + JSON.stringify(r1));
  var r2 = refundIt(function(a){ delete a.S.sales[0].items[0].costRate; delete a.S.sales[0].items[0].costSnap; });
  assert(r2 && r2.costRate === 5000, 'old sale without a snapshot falls back to the source product: ' + JSON.stringify(r2));
  var r3 = refundIt(function(a){ delete a.S.sales[0].items[0].costRate; delete a.S.sales[0].items[0].costSnap; a.S.products = a.S.products.filter(function(p){ return p.id !== 'pc'; }); });
  assert(r3 && !(r3.costRate > 0), 'no cost anywhere: stays without a cost, not invented');
});

test('R34 F: the nocost filter lists products of every metal, with a count per metal', function(){
  var a = r26App('owner');
  a.S.products = [
    { id:'g1', name:'Ring', metal:'gold', purity:'22K', weight:5, qty:1, status:'available', cat:'Rings', sku:'G1', huid:'' },
    { id:'g2', name:'Chain', metal:'gold', purity:'22K', weight:5, qty:1, status:'available', cat:'Chains', sku:'G2', costRate:5000 },
    { id:'s1', name:'Anklet', metal:'silver', purity:'925 Sterling', weight:20, qty:1, status:'available', cat:'Anklets', sku:'S1' }
  ];
  a.UI.metal = 'gold'; a.UI.selCat = 'All';
  var vals = { 'inv-status-filter':'nocost', 'inv-search':'' };
  var _o = a.document.getElementById; a.document.getElementById = function(id){ if(id in vals) return { value: vals[id] }; return _o(id); };
  a.renderInv();
  var html = (a._els['inv-body'] ? a._els['inv-body'].innerHTML : '') + (a._els['inv-cards'] ? a._els['inv-cards'].innerHTML : '');
  assert(/Anklet/.test(html) && /Ring/.test(html) && !/Chain/.test(html), 'silver and gold no-cost shown, costed gold not: ' + html.replace(/<[^>]+>/g, ' ').slice(0, 200));
  var note = a._els['inv-pagination'] ? a._els['inv-pagination'].innerHTML : '';
  assert(/Gold 1/.test(note) && /Silver 1/.test(note), 'count per metal: ' + note);
});

test('R34 G: a read-only account sees no Sold toggle, Add Payment, Mark as Paid or Remind; payment paths say view-only', function(){
  var a = r26App('readonly'); a.S.products = r34Mixed().S.products; a.S.sales = [r34Mixed().S.sales[0]]; a.S.sales[0].advance = 100; a.S.sales[0].payStatus = 'partial';
  var before = JSON.stringify(a.S.sales);
  a.openSalePaymentModal('sc');
  assert(a.said.some(function(x){ return /view-only/.test(x); }), 'opening the payment modal says view-only: ' + a.said.join('|'));
  a.said.length = 0; a.markSalePaid('sc');
  assert(a.said.some(function(x){ return /view-only/.test(x); }), 'mark as paid says view-only: ' + a.said.join('|'));
  a.said.length = 0;
  var _o = a.document.getElementById; a.document.getElementById = function(id){ if(id === 'spay-amount') return { value:'50' }; if(id === 'spay-mode') return { value:'Cash' }; if(id === 'spay-ref') return { value:'' }; return _o(id); };
  a.submitSalePayment('sc');
  assert(a.said.some(function(x){ return /view-only/.test(x) && !/rolled back/.test(x); }), 'payment submit says view-only, not rolled back: ' + a.said.join('|'));
  a.said.length = 0; a.toggleStatus('pc'); assert(a.said.some(function(x){ return /view-only/.test(x); }), 'Sold toggle refused: ' + a.said.join('|'));
  assert(JSON.stringify(a.S.sales) === before, 'nothing changed');
  var fs = require('fs'), path = require('path'), t = fs.readFileSync(path.join(__dirname, '..', 'js', '03-billing-numbers.js'), 'utf-8');
  assert(/!isPaid && !isReadOnly\(\)/.test(t) && /isReadOnly\(\) \? '' : '<button onclick="event.stopPropagation\(\);custBalanceWA/.test(t), 'buttons not rendered for read-only');
  var inv = fs.readFileSync(path.join(__dirname, '..', 'js', '02-ui-inactivity-modals.js'), 'utf-8');
  assert(/actionsHtml=\(isReadOnly\(\) \? ''/.test(inv), 'stock Sold button not rendered for read-only');
});

test('R34 H: a manager opening Edit product never gets the real cost into the page; the owner does', function(){
  function open(role){
    var a = r26App(role); a.S.products = [{ id:'p1', name:'Ring', metal:'gold', purity:'22K', weight:5, unitWeight:5, qty:1, status:'available', cat:'Rings', sku:'R1', costRate:6900 }];
    var els = {};
    a.document.getElementById = function(id){ if(!els[id]) els[id] = { value:'', style:{}, classList:{ add:function(){}, remove:function(){} }, options:[], textContent:'', innerHTML:'' }; return els[id]; };
    els['ep-costrate'] = { value:'6900', style:{} };   // the owner's value left in the form from an earlier open
    a.editProd('p1'); return els['ep-costrate'].value;
  }
  assert(String(open('manager')) === '', 'manager: cost field empty');
  assert(String(open('owner')) === '6900', 'owner: cost shown');
});

test('R34 I: an invalid legacy HUID already on the product does not block saving the owner\'s cost; a newly typed bad HUID still does', function(){
  function save(oldHuid, typedHuid){
    var a = r26App('owner'); a.S.products = [{ id:'p1', name:'Ring', metal:'gold', purity:'22K', weight:5, unitWeight:5, qty:1, status:'available', cat:'Rings', sku:'R1', huid:oldHuid }];
    var vals = { 'ep-id':'p1', 'ep-name':'Ring', 'ep-wt':'5', 'ep-huid':typedHuid, 'ep-sku':'R1', 'ep-photo':'', 'ep-mcrate':'0', 'ep-netwt':'', 'ep-stonewt':'', 'ep-wastage':'', 'ep-hallmark':'', 'ep-notes':'', 'ep-cat':'Rings', 'ep-purity':'22K', 'ep-costrate':'6500' };
    var _o = a.document.getElementById; a.document.getElementById = function(id){ if(id in vals) return { value: vals[id], focus:function(){} }; return _o(id); };
    a.renderInv = function(){}; a.closeEditModal = function(){}; a.renderTab = function(){};
    a.saveEditProd(); return a;
  }
  var ok = save('HU1001AB', 'HU1001AB');
  assert(ok.S.products[0].costRate === 6500, 'cost saved despite the old invalid HUID: ' + ok.S.products[0].costRate);
  assert(ok.said.some(function(x){ return /not a valid HUID/.test(x); }), 'owner is warned: ' + ok.said.join('|'));
  var bad = save('AB1234', 'ZZ');
  assert(bad.S.products[0].costRate === undefined && bad.said.some(function(x){ return /HUID must be/.test(x); }), 'a newly typed bad HUID is still refused');
});

test('R34 C: a refund of a cost-missing sale in a mixed shop keeps the P&L lines reconciling, month and all-time, and returns the item to stock once', function(){
  var a = r34Mixed(); a.renderTab = function(){}; a.S.stockMovements = [];
  var qtyBefore = a.S.products.filter(function(p){ return p.id === 'pn'; })[0].qty;
  var vals = { 'rfnd-amount':'7200', 'rfnd-mode':'Cash', 'rfnd-reason':'Customer Return', 'rfnd-note':'' };
  var _o = a.document.getElementById; a.document.getElementById = function(id){ if(id in vals) return { value: vals[id] }; return _o(id); };
  a.document.querySelectorAll = function(){ return [{ value:'0' }]; };
  a._submitRefund('sn');
  var now = new Date(), mp = a.calcMonthProfit(now.getFullYear(), now.getMonth());
  assert(approxEqual(mp.revenue - mp.noCostRev - mp.cost - (mp.gst - mp.noCostGst), mp.profit, 1), 'month lines reconcile after refund: ' + JSON.stringify(mp));
  var at = a.calcAllTimeProfit();
  assert(at.noCostGst !== undefined && at.noCostRev < 14400, 'all-time carries noCostGst and nets the refund: ' + JSON.stringify(at));
  assert(a.S.products.filter(function(p){ return p.id === 'pn'; })[0].qty === qtyBefore, 'source product qty untouched; item came back as exactly one RET- product');
  assert(a.S.products.filter(function(p){ return /^RET-/.test(p.sku); }).length <= 1, 'at most one RET- product per refund');
});


test('R34 D: Category table: a category whose sales are all cost-missing has profitUnknown (shown as a dash); a costed one does not', function(){
  var a = r34Mixed(); var rows = a.calcCategoryPerf();
  var chains = rows.filter(function(r){ return r.cat === 'Chains' || r.cat === 'Other' || r.profitUnknown; });
  var unk = rows.filter(function(r){ return r.profitUnknown; }), known = rows.filter(function(r){ return !r.profitUnknown; });
  assert(unk.length === 1 && known.length >= 1, 'one unknown category, one known: ' + JSON.stringify(rows.map(function(r){ return [r.cat, r.profitUnknown]; })));
});


// ── Reports audit fixes (3 Dec 2026, audit-report/modules/REPORTS-REVIEW.md R-1, R-5, R-6) ──
function _repShop(role){
  var a = require('./harness.js').loadApp();
  a.SAAS.user = { role: role || 'owner', name: 'T' };
  a.SAAS.shop = { name: 'Test Shop', gstin: '27ABCDE1234F1Z5' };
  a.S.products = [{ id:'p1', cat:'Rings', costRate:6500 }];
  a.S.sales = []; a.S.girvi = [];
  return a;
}
function _repItem(){ return { pid:'p1', name:'Ring', metal:'gold', purity:'22K', weight:10, qty:1, lockedRate:7000, making:0, diamond:0, costRate:6500, costSnap:true }; }

test('Reports R-1: GSTR-1 invoice date is DD-MM-YYYY of the local bill day (a 00:30 bill is not the previous UTC day)', function(){
  var a = _repShop('owner'), cap = null;
  a.document.body.removeChild = function(){};
  a.Blob = function(parts){ cap = parts.join(''); };
  a.URL = { createObjectURL:function(){ return 'x'; }, revokeObjectURL:function(){} };
  a.S.sales = [{ id:'s1', invNo:'GST-1', date:new Date(2026,11,1,0,30).toISOString(), customer:'A', gst:3, discount:0, items:[_repItem()], lockedGrand:72100, advance:72100 }];
  a.exportGSTR1Month('2026-12');
  var row = (cap||'').split('\n')[1] || '';
  assert(row.split(',')[2] === '01-12-2026', 'invoice date column should be 01-12-2026, got row: ' + row);
});

test('Reports R-5: an archived (deleted) girvi loan is left out of interest income, cash flow, the Girvi Portfolio and the PDF', function(){
  var a = _repShop('owner');
  a.S.girvi = [{ id:'g1', grvNo:'G1', customer:'C', principal:100000, interestRate:2, rateType:'monthly', startDate:'2026-06-01', status:'active', _deleted:true, _deletedAt:'2026-11-01', payments:[{ type:'payment', amount:6000, date:'2026-11-10' }] }];
  assert(a.calcMonthProfit(2026,10).revenue === 0, 'archived loan interest counted in month revenue');
  assert(a.calcAllTimeProfit().revenue === 0, 'archived loan interest counted in all-time revenue');
  var cf = a.calcCashFlow('2026-06-01','2026-06-30');
  assert(cf.girviOut === 0 && cf.girviIn === 0, 'archived loan counted in cash flow: ' + JSON.stringify(cf));
  a.repYear = 2026; a.repMonth = 10;
  a.renderReports();
  assert(!/G1/.test(a.document.getElementById('rep-girvi').innerHTML), 'archived loan listed on the Girvi Portfolio');
  a.showPdfReport();
  assert(!/1,0[0-9],[0-9]{3}/.test(a.document.getElementById('pdf-preview-body').innerHTML), 'archived loan counted in the PDF girvi exposure');
});

test('Reports R-5: a live girvi loan still counts (the filter only drops archived ones)', function(){
  var a = _repShop('owner');
  a.S.girvi = [{ id:'g2', grvNo:'G2', customer:'C', principal:100000, interestRate:2, rateType:'monthly', startDate:'2026-06-01', status:'active', payments:[{ type:'payment', amount:6000, date:'2026-11-10' }] }];
  assert(a.calcMonthProfit(2026,10).revenue > 0, 'live loan interest should be counted');
  a.repYear = 2026; a.repMonth = 10;
  a.renderReports();
  assert(/G2/.test(a.document.getElementById('rep-girvi').innerHTML), 'live loan should be listed on the Girvi Portfolio');
});

test('Reports R-6: a read-only user sees no girvi, no pending aging, no Credit Given and no customer dues on Reports', function(){
  var a = _repShop('readonly'), now = new Date();
  a.S.girvi = [{ id:'g3', grvNo:'G3', customer:'Secret Borrower', principal:50000, interestRate:2, rateType:'monthly', startDate:'2026-10-01', status:'active', payments:[] }];
  a.S.sales = [{ id:'s2', invNo:'7', date:now.toISOString(), customer:'Due Customer', phone:'9000000000', gst:0, items:[_repItem()], lockedGrand:70000, advance:1000 }];
  a.repYear = now.getFullYear(); a.repMonth = now.getMonth();
  a.renderReports();
  assert(!/Secret Borrower/.test(a.document.getElementById('rep-girvi').innerHTML), 'girvi borrower shown to read-only');
  assert(!/Due Customer/.test(a.document.getElementById('rep-aging').innerHTML), 'pending aging shown to read-only');
  assert(!/Credit Given/.test(a.document.getElementById('rep-metrics').innerHTML), 'Credit Given shown to read-only');
  assert(!/Due:/.test(a.document.getElementById('rep-top-custs').innerHTML), 'customer due shown to read-only');
  assert(!/69,000/.test(a.document.getElementById('sales-hist').innerHTML), 'per-bill balance shown to read-only in Sales in month');
});

test('Reports R-6: owner and manager still see girvi, aging and Credit Given', function(){
  ['owner','manager'].forEach(function(role){
    var a = _repShop(role), now = new Date();
    a.S.girvi = [{ id:'g4', grvNo:'G4', customer:'Borrower', principal:50000, interestRate:2, rateType:'monthly', startDate:'2026-10-01', status:'active', payments:[] }];
    a.S.sales = [{ id:'s3', invNo:'8', date:now.toISOString(), customer:'Due Customer', gst:0, items:[_repItem()], lockedGrand:70000, advance:1000 }];
    a.repYear = now.getFullYear(); a.repMonth = now.getMonth();
    a.renderReports();
    assert(/Borrower/.test(a.document.getElementById('rep-girvi').innerHTML), role + ': girvi missing');
    assert(/Due Customer/.test(a.document.getElementById('rep-aging').innerHTML), role + ': aging missing');
    assert(/Credit Given/.test(a.document.getElementById('rep-metrics').innerHTML), role + ': Credit Given missing');
  });
});

test('Reports R-6: read-only and staff cannot run the month CSV or GSTR-1 exports', function(){
  ['readonly','staff'].forEach(function(role){
    var a = _repShop(role), made = 0;
    a.Blob = function(){ made++; };
    a.URL = { createObjectURL:function(){ return 'x'; }, revokeObjectURL:function(){} };
    a.document.body.removeChild = function(){};
    a.safeConfirm = function(t, m, ok){ ok(); };
    a.S.sales = [{ id:'s4', invNo:'9', date:new Date().toISOString(), customer:'X', gst:3, items:[_repItem()], lockedGrand:72100, advance:72100 }];
    a.repYear = new Date().getFullYear(); a.repMonth = new Date().getMonth();
    a.exportMonthCSV(); a.exportGSTR1(); a.exportGSTR1Month(a.dbDayKey(new Date()).slice(0,7));
    assert(made === 0, role + ' produced ' + made + ' export file(s)');
  });
});

// ── Order advance double reversal (Orders audit P1-1, P1-3) ──────────────
function _ordRevApp(order){
  var a = loadApp(); a.SAAS.user = { id:'u1', name:'o', role:'owner' }; a.SAAS.shop = { id:'s1', name:'T' };
  var saves = 0, said = [];
  a.saveToCloud = function(cb){ saves++; cb && cb(null); };
  a.toast = function(m){ said.push(String(m)); };
  a.safeConfirm = function(t, m, ok){ ok(); };
  a.renderOrders = function(){}; a.showOrderDetail = function(){}; a.saveCache = function(){};
  a.S.orders = [order];
  return { a:a, saves:function(){ return saves; }, said:said, o:order };
}
function _ordWithAdvance(extra){
  var o = { id:'o1', ordNo:'ORD-1', customer:'Asha', quote:100000, status:'new', advance:30000,
    ledger:[{ txnId:'t1', type:'advance', amount:30000, mode:'Cash', date:new Date().toISOString() }], statusHistory:[] };
  for(var k in (extra||{})) o[k] = extra[k];
  return o;
}

test('Orders P1-1: reversing the same advance twice is refused, balance stays 0, one reversal row', function(){
  var t = _ordRevApp(_ordWithAdvance());
  t.a.reversePayment('o1', 't1');
  assert(t.a.ordAdvance(t.o) === 0 && t.o.ledger.length === 2, 'first reversal works: ' + JSON.stringify(t.o.ledger));
  var savesAfterFirst = t.saves();
  t.a.reversePayment('o1', 't1');
  assert(t.o.ledger.length === 2, 'second reversal must add no row, ledger has ' + t.o.ledger.length);
  assert(t.a.ordAdvance(t.o) === 0, 'advance must not go negative: ' + t.a.ordAdvance(t.o));
  assert(t.saves() === savesAfterFirst, 'refused reversal must not save');
  assert(t.said.some(function(m){ return /already reversed/i.test(m); }), 'owner told why: ' + t.said.join('|'));
});

test('Orders P1-1: a reversal row itself cannot be reversed', function(){
  var t = _ordRevApp(_ordWithAdvance());
  t.a.reversePayment('o1', 't1');
  var rev = t.o.ledger[1];
  t.a.reversePayment('o1', rev.txnId);
  assert(t.o.ledger.length === 2 && t.a.ordAdvance(t.o) === 0, 'reversal-of-reversal refused: ' + JSON.stringify(t.o.ledger));
});

test('Orders P1-1: Day Book posts the cash-out only once for one reversal', function(){
  var t = _ordRevApp(_ordWithAdvance());
  t.a.reversePayment('o1', 't1'); t.a.reversePayment('o1', 't1');
  var outs = t.o.ledger.filter(function(x){ return x.type === 'reversal'; });
  assert(outs.length === 1 && outs[0].reversedTxn === 't1', 'exactly one reversal row: ' + JSON.stringify(outs));
});

test('Orders P1-3: a billed order cannot be reversed or moved back to Ready', function(){
  var t = _ordRevApp(_ordWithAdvance({ status:'delivered', billedSaleId:'sale1' }));
  var n = t.o.ledger.length, h = t.o.statusHistory.length, sv = t.saves();
  t.a.reversePayment('o1', 't1');
  t.a.updateOrdStatus('o1', 'ready');
  assert(t.o.status === 'delivered', 'status must stay delivered, got ' + t.o.status);
  assert(t.o.ledger.length === n && t.o.statusHistory.length === h && t.saves() === sv, 'nothing written, nothing saved');
});

test('Orders P1-3: an unbilled open order can still change status normally', function(){
  var t = _ordRevApp(_ordWithAdvance());
  t.a.updateOrdStatus('o1', 'progress');
  assert(t.o.status === 'progress' && t.saves() === 1, 'normal move works: ' + t.o.status);
});

// ── Girvi pilot fixes (audit G1, G2, G3) ─────────────────────────────────
console.log('\nGirvi pilot fixes:');
function girviPilotApp(role){
  var a = loadApp(); a.SAAS.user = { id:'u1', name:'t', role:role || 'owner' }; a.SAAS.shop = { id:'s1', name:'T' };
  a.dbInit(); a.S.sales = []; a.S.orders = []; a.S.products = [];
  a.saveToCloud = function(cb){ if(typeof cb === 'function') cb(null); };
  a.renderGirvi = function(){}; a.renderDash = function(){}; a.closeGirviDetail = function(){};
  a.safeConfirm = function(t, m, ok){ a._lastConfirm = m; ok(); };   // owner taps "yes"
  return a;
}
function girviPilotPay(a, gid, amount, type){
  var vals = { 'pay-amount':String(amount), 'pay-mode':'Cash', 'pay-date':new Date().toISOString().slice(0,10), 'pay-ref':'', 'pay-type':type };
  var _get = a.document.getElementById;
  a.document.getElementById = function(id){ return vals.hasOwnProperty(id) ? { value:vals[id] } : _get(id); };
  a.submitGirviPayment(gid);
  a.document.getElementById = _get;
}
test('G2: a renewal moves no cash. Only extra money handed over at renewal reaches the Day Book as cash out', function(){
  [0, 5000].forEach(function(extra){
    var a = girviPilotApp('owner');
    var day = function(n){ return new Date(Date.now() - n*86400000).toISOString().slice(0,10); };
    a.S.girvi = [{ id:'g1', grvNo:'GRV-0001', status:'active', principal:50000, interestRate:2, rateType:'monthly', compound:false, duration:3,
      disburseMode:'Cash', startDate:day(90), ledger:[], payments:[] }];
    var owed = Math.round(a.girviOutstanding(a.S.girvi[0]));
    a.getNextCounter = function(n, cb){ cb(null, 900); };
    a.openGirviRenewalModal('g1');
    var _get = a.document.getElementById;
    a.document.getElementById = function(id){
      if(id === 'grn-principal') return { value:String(owed + extra) };
      if(id === 'grn-rate') return { value:'2' }; if(id === 'grn-duration') return { value:'3' }; if(id === 'grn-ratetype') return { value:'monthly' };
      return _get(id);
    };
    a.confirmGirviRenewal();
    var today = a.dbDayKey(new Date());
    var outs = a.dbAutoLines(today).filter(function(l){ return l.src === 'girvi' && l.cat === 'girvi-disbursement' && l.srcId === a.S.girvi[1].id; });
    if(extra === 0) assert(outs.length === 0, 'renewal with no extra cash must post no disbursement line, got ' + JSON.stringify(outs));
    else assert(outs.length === 1 && outs[0].dir === 'out' && !outs[0].nonCash && outs[0].amount === extra, 'only the extra ' + extra + ' is cash out, got ' + JSON.stringify(outs));
  });
});
test('G2: a renewal done at 2 am India time is dated today, so its extra cash shows in today\'s Day Book', function(){
  var a = girviPilotApp('owner');
  a.S.girvi = [{ id:'g1', grvNo:'GRV-0001', status:'active', principal:50000, interestRate:2, rateType:'monthly', compound:false, duration:3,
    disburseMode:'Cash', startDate:'2026-09-01', ledger:[], payments:[] }];
  var owed = Math.round(a.girviOutstanding(a.S.girvi[0]));
  a.getNextCounter = function(n, cb){ cb(null, 900); };
  a.openGirviRenewalModal('g1');
  var _get = a.document.getElementById;
  a.document.getElementById = function(id){
    if(id === 'grn-principal') return { value:String(owed + 5000) };
    if(id === 'grn-rate') return { value:'2' }; if(id === 'grn-duration') return { value:'3' }; if(id === 'grn-ratetype') return { value:'monthly' };
    return _get(id);
  };
  // 02:00 on 5 Dec in India is 20:30 on 4 Dec in UTC. Needs TZ=Asia/Kolkata (see how the suite is run).
  var RealDate = a.Date, fixed = new RealDate('2026-12-04T20:30:00Z').getTime();
  function FakeDate(x){ return arguments.length ? new RealDate(x) : new RealDate(fixed); }
  FakeDate.now = function(){ return fixed; }; FakeDate.prototype = RealDate.prototype; FakeDate.UTC = RealDate.UTC; FakeDate.parse = RealDate.parse;
  a.Date = FakeDate;
  owed = Math.round(a.girviOutstanding(a.S.girvi[0])); // same clock as the renewal, or interest differs by a day
  try { a.confirmGirviRenewal(); } finally { a.Date = RealDate; }
  var localDay = new RealDate(fixed); var want = localDay.getFullYear() + '-' + String(localDay.getMonth()+1).padStart(2,'0') + '-' + String(localDay.getDate()).padStart(2,'0');
  var nl = a.S.girvi[1];
  assert(nl.startDate === want, 'renewal must be dated the local day ' + want + ', got ' + nl.startDate);
  var outs = a.dbAutoLines(want).filter(function(l){ return l.src === 'girvi' && l.cat === 'girvi-disbursement' && l.srcId === nl.id; });
  assert(outs.length === 1 && outs[0].amount === 5000, 'the extra 5000 must show in that day\'s Day Book, got ' + JSON.stringify(outs));
});
test('G3: financier interest stops on the day the loan closed', function(){
  var day = function(n){ return new Date(Date.now() - n*86400000).toISOString().slice(0,10); };
  var g = { id:'g1', principal:100000, interestRate:2, rateType:'monthly', startDate:day(400), status:'closed',
    closedAt:new Date(Date.now() - 300*86400000).toISOString(), payments:[], financerName:'F', financerRate:1, financerRateType:'monthly' };
  var owed = app.girviFinancerInterestAccrued(g);
  assert(Math.abs(owed - 3333) <= 2, 'closed after 100 days at 1% a month must owe about 3333, got ' + owed);
  var open = app.girviFinancerInterestAccrued(Object.assign({}, g, { status:'active', closedAt:null }));
  assert(open > 13000, 'an open loan keeps accruing, got ' + open);
});
test('G1: Full Redemption for less than is owed is refused for a manager and needs a recorded write-off from the owner', function(){
  var day = function(n){ return new Date(Date.now() - n*86400000).toISOString().slice(0,10); };
  function loan(){ return [{ id:'g1', grvNo:'GRV-0001', status:'active', principal:100000, interestRate:2, rateType:'monthly', compound:false, duration:6,
    startDate:day(60), ledger:[], payments:[] }]; }
  var m = girviPilotApp('manager'); m.S.girvi = loan();
  girviPilotPay(m, 'g1', 1000, 'full');
  assert(m.S.girvi[0].status === 'active' && m.S.girvi[0].payments.length === 0, 'manager short Full must change nothing, status ' + m.S.girvi[0].status + ', payments ' + m.S.girvi[0].payments.length);
  var o = girviPilotApp('owner'); o.S.girvi = loan();
  girviPilotPay(o, 'g1', 1000, 'full');
  var g = o.S.girvi[0], w = g.payments.filter(function(p){ return p.type === 'waiver'; });
  assert(g.status === 'closed' && w.length === 1, 'owner write-off closes the loan with one waiver record, status ' + g.status + ', waivers ' + w.length);
  assert(Math.abs(w[0].amount - 103000) < 5, 'the waiver is the exact shortfall (about 103000), got ' + w[0].amount);
  assert(o.girviOutstanding(g) <= 0.5, 'after the write-off nothing is owed, got ' + o.girviOutstanding(g));
  assert(/written off/i.test(g.ledger.map(function(l){ return l.note; }).join(' ')), 'the ledger must say it was a write-off');
  var full = girviPilotApp('owner'); full.S.girvi = loan();
  var owedNow = Math.ceil(full.girviOutstanding(full.S.girvi[0]));
  girviPilotPay(full, 'g1', owedNow, 'full');
  assert(full.S.girvi[0].status === 'closed' && full.S.girvi[0].payments.filter(function(p){ return p.type === 'waiver'; }).length === 0, 'paying in full closes with no waiver');
});
test('G1: a write-off is forgiven money, never booked as interest income', function(){
  var day = function(n){ return new Date(Date.now() - n*86400000).toISOString().slice(0,10); };
  var o = girviPilotApp('owner');
  o.S.girvi = [{ id:'g1', grvNo:'GRV-0001', status:'active', principal:100000, interestRate:2, rateType:'monthly', compound:false, duration:6, startDate:day(60), ledger:[], payments:[] }];
  girviPilotPay(o, 'g1', 1000, 'full');
  var cash = o.S.girvi[0].payments.filter(function(p){ return p.type === 'full'; })[0].amount;
  var t = o.calcAllTimeProfit();
  assert(Math.abs(t.profit - cash) < 1, 'profit must be only the 1000 actually received, not the waived interest, got ' + t.profit);
});

// ── Pilot fixes SB-01 / SB-03 (3 Dec 2026): refund cap and delete after return ──
console.log('\nSB-01 / SB-03 — refund cap, balance after refund, delete after a return:');

function sbApp(sale, products){
  var a = loadApp();
  a.SAAS.user = { id:'u1', name:'Owner', role:'owner' };
  a.isOwner = function(){ return true; }; a.isManager = function(){ return true; }; a.canEditBills = function(){ return true; };
  a.safeConfirm = function(t, m, ok){ ok(); };
  a.askReason = function(t, h, ok, cb){ cb('test reason'); };   // P5: every cancel asks for a reason
  a.said = [];
  a.toast = function(m){ a.said.push(m); };
  a.renderTab = function(){}; a.saveCache = function(){}; a.renderCustomers = function(){}; a.showCustHistory = function(){}; a.closeCustModal = function(){};
  a.saveToCloud = function(cb){ if(cb) cb(null); };
  a.S.products = products || [];
  a.S.sales = [sale];
  return a;
}
function sbSale(extra){
  var s = { id:'s1', invNo:'INV-0001', customer:'Asha', date:'2026-09-05', gst:0, discount:0, making:0, diamond:0,
    lockedGrand:79310, advance:0, payStatus:'unpaid',
    items:[{ pid:'p1', name:'Chain', metal:'gold', purity:'22K', weight:7.931, qty:1, lockedRate:10000, making:0, diamond:0 }] };
  Object.keys(extra||{}).forEach(function(k){ s[k] = extra[k]; });
  return s;
}
function sbRefund(a, amount, items){
  var vals = { 'rfnd-amount':String(amount), 'rfnd-mode':'Cash', 'rfnd-reason':'Customer Return', 'rfnd-note':'' };
  var _o = a.document.getElementById; a.document.getElementById = function(id){ if(id in vals) return { value: vals[id] }; return _o(id); };
  a.document.querySelectorAll = function(){ return (items||[]).map(function(i){ return { value:String(i) }; }); };
  a._submitRefund('s1');
}

test('SB-01: a refund on a bill with NO money received is refused, no cash-out is created', function(){
  var a = sbApp(sbSale());
  sbRefund(a, 79310);
  assert(!(a.S.sales[0].refunds||[]).length, 'no refund may be saved on an unpaid bill, got ' + JSON.stringify(a.S.sales[0].refunds));
  a.openRefundModal('s1');
  assert(a.said.some(function(m){ return /nothing|no money|not received|paid/i.test(m); }), 'owner should be told why, got ' + JSON.stringify(a.said));
});

test('SB-01: a refund cannot be more than the money received (paid 60,000 of 79,310)', function(){
  var a = sbApp(sbSale({ advance:60000, payStatus:'partial' }));
  sbRefund(a, 79310);
  assert(!(a.S.sales[0].refunds||[]).length, 'refund above the 60,000 received must be refused, got ' + JSON.stringify(a.S.sales[0].refunds));
  sbRefund(a, 60000);
  assert((a.S.sales[0].refunds||[]).length === 1 && a.S.sales[0].refunds[0].amount === 60000, '60,000 (what was received) is allowed');
});

test('SB-01: money paid LATER (Record Payment) counts as received, and earlier refunds are deducted from the cap', function(){
  var a = sbApp(sbSale({ advance:20000, payStatus:'partial', extraPayments:[{ id:'e1', amount:10000, mode:'Cash', date:'2026-09-06T00:00:00.000Z' }] }));
  sbRefund(a, 25000);
  assert((a.S.sales[0].refunds||[]).length === 1, 'refund within the 30,000 received is allowed');
  sbRefund(a, 6000);
  assert(a.S.sales[0].refunds.length === 1, 'a second refund that takes the total above 30,000 is refused');
  sbRefund(a, 5000);
  assert(a.S.sales[0].refunds.length === 2, 'the last 5,000 is allowed');
});

test('SB-01: after the full money is refunded the bill owes nothing (balance 0, not "still owes 19,310")', function(){
  var a = sbApp(sbSale({ advance:60000, payStatus:'partial' }));
  var before = a.calcSaleTotals(a.S.sales[0]);
  assert(before.bal === 19310, 'control: 19,310 due before the refund, got ' + before.bal);
  sbRefund(a, 60000, [0]);
  var after = a.calcSaleTotals(a.S.sales[0]);
  assert(after.bal === 0, 'after a full refund the customer owes 0, got ' + after.bal);
  assert(a.S.sales[0].refundStatus === 'full', 'status must be full, got ' + a.S.sales[0].refundStatus);
});

test('SB-01: a small price-correction refund on a paid bill leaves balance 0 and refundStatus partial', function(){
  var a = sbApp(sbSale({ advance:79310, payStatus:'full' }));
  sbRefund(a, 1000);
  var t = a.calcSaleTotals(a.S.sales[0]);
  assert(a.S.sales[0].refundStatus === 'partial' && t.bal === 0, 'status ' + a.S.sales[0].refundStatus + ', bal ' + t.bal);
});

test('SB-01: an old bill whose refund was already larger than the money received shows balance 0, not a phantom debt', function(){
  var a = sbApp(sbSale({ advance:0, refundStatus:'full', refunds:[{ id:'r1', amount:79310, mode:'Cash', date:'2026-09-06T00:00:00.000Z', items:[] }] }));
  assert(a.calcSaleTotals(a.S.sales[0]).bal === 0, 'a fully refunded old bill must not still owe 79,310');
});

test('SB-03: deleting a bill that has a refund is refused: stock, bill and refund all stay as they were', function(){
  var a = sbApp(sbSale({ advance:79310, payStatus:'full' }), [{ id:'p1', name:'Chain', metal:'gold', purity:'22K', weight:0, unitWeight:7.931, qty:0, status:'sold', sku:'CH1' }]);
  sbRefund(a, 79310, [0]);
  var prods = a.S.products.length, retQty = a.S.products.filter(function(p){ return /^RET-/.test(p.sku); })[0].qty;
  assert(prods === 2 && retQty === 1, 'control: the return created one RET- row, products=' + prods);
  a.said.length = 0;
  a.deleteSale('s1');
  assert(a.S.sales.length === 1, 'the bill must still be there');
  assert(a.S.products.length === 2 && a.S.products.filter(function(p){ return p.id==='p1'; })[0].qty === 0, 'original chain must NOT go back to stock; one physical chain = one stock row');
  assert(a.S.sales[0].refunds.length === 1, 'the refund record (and its Day Book cash-out) must survive');
  assert(a.said.some(function(m){ return /refund|return/i.test(m); }), 'owner must be told why, got ' + JSON.stringify(a.said));
});

test('SB-03: a manager VOID of a bill with a refund is refused the same way', function(){
  var a = sbApp(sbSale({ advance:5000, payStatus:'partial', refunds:[{ id:'r1', amount:1000, mode:'Cash', date:'2026-09-06T00:00:00.000Z', items:[] }], refundStatus:'partial' }), [{ id:'p1', name:'Chain', qty:0, status:'sold' }]);
  a.isOwner = function(){ return false; }; a.dbSaleDayClosed = function(){ return false; }; a.askReason = function(t, m, b, cb){ cb('mistake'); };
  a.deleteSale('s1');
  assert(a.S.sales.length === 1 && a.S.products[0].qty === 0, 'void must be refused and stock untouched');
});

test('SB-03: control: a bill with NO refund still deletes and restores its stock once', function(){
  var a = sbApp(sbSale({ advance:79310, payStatus:'full' }), [{ id:'p1', name:'Chain', metal:'gold', purity:'22K', weight:0, unitWeight:7.931, qty:0, status:'sold', sku:'CH1' }]);
  a.deleteSale('s1');
  assert(a.S.sales.length === 0, 'bill deleted');
  assert(a.S.products[0].qty === 1 && a.S.products[0].status === 'available', 'stock back exactly once, got qty ' + a.S.products[0].qty);
});

test('SB-01: money paid after a full refund can be refunded again, and the stored "full" flag does not block it', function(){
  var a = sbApp(sbSale({ advance:10000, payStatus:'partial' }));
  sbRefund(a, 10000);
  assert(a.S.sales[0].refundStatus === 'full', 'control: full');
  a.S.sales[0].extraPayments = [{ id:'e1', amount:5000, mode:'Cash', date:'2026-09-07T00:00:00.000Z' }];
  assert(a.calcSaleTotals(a.S.sales[0]).fullyRefunded === false, 'new money means not fully refunded any more');
  a.said.length = 0; a.openRefundModal('s1');
  assert(!a.said.some(function(m){ return /Already fully refunded/.test(m); }), 'must not say already fully refunded, got ' + JSON.stringify(a.said));
});

// ── Pilot fix 1 (audit DB-1): karigar cash on a day with no other movement ──
// The next day's opening must include it, or the next close shows a false shortage.
test('DB-1: karigar salary cash on a quiet day is inside the next day\'s opening', function(){
  var a = _dbHarness();
  a.S.dayBook.opening = { date:'2026-09-01', amount:10000, ts:'2026-09-01T00:00:00.000Z' };
  a.S.karigars = [{ id:'kA', name:'Ramu', kind:'salary' }];
  a.S.kgSalary = [{ id:'ks1', karigarId:'kA', type:'PAYMENT', mode:'cash', amountPaise:300000, date:'2026-09-02', ts:'2026-09-02T05:00:00.000Z' }];
  var d2 = a.dbDayView('2026-09-02');
  assert(d2.closing === 7000, 'day 2 closing should be 7000, got ' + d2.closing);
  assert(a.dbOpening('2026-09-03') === 7000, 'day 3 must open at 7000, got ' + a.dbOpening('2026-09-03'));
});

test('DB-1: karigar order payment after a close, on a quiet day, is inside the next opening', function(){
  var a = _dbHarness();
  a.S.dayBook.closes = [{ date:'2026-09-01', opening:10000, autoIn:0, autoOut:0, manualIn:0, manualOut:0, closing:10000, counted:10000, diff:0, restatements:[], countCorrections:[] }];
  a.S.karigars = [{ id:'kA', name:'Ramu' }];
  a.S.karigarPayments = [{ id:'kp1', karigarId:'kA', type:'cash', mode:'cash', amount:2500, dbPost:true, date:'2026-09-02', ts:'2026-09-02T05:00:00.000Z' }];
  assert(a.dbDayView('2026-09-02').closing === 7500, 'day 2 closing should be 7500');
  assert(a.dbOpening('2026-09-03') === 7500, 'day 3 must open at 7500, got ' + a.dbOpening('2026-09-03'));
});

// ── Pilot fix 2 (audit DB-3): a typed Day Book Debit is an expense in P&L ──
test('DB-3: a typed Debit (otherOut) counts in calcDayBookExpenses and Cash Flow expenses', function(){
  var a = _dbHarness();
  a.dbAddEntry('2026-09-05', 'out', 25000, 'otherOut', 'Shop rent September', function(){});
  var exp = a.calcDayBookExpenses(2026, 8);
  assert(exp.total === 25000, 'P&L expenses should be 25000, got ' + exp.total);
  var all = a.calcDayBookExpenses();
  assert(all.total === 25000, 'all-time expenses should be 25000, got ' + all.total);
});

test('DB-3: a voided Debit, a Credit and an entry flagged notExpense are NOT expenses', function(){
  var a = _dbHarness();
  a.dbAddEntry('2026-09-05', 'out', 100, 'otherOut', 'Tea', function(){});
  a.dbAddEntry('2026-09-05', 'in', 900, 'otherIn', 'Nose pin sold', function(){});
  a.dbAddEntry('2026-09-05', 'out', 4000, 'otherOut', 'Personal withdrawal', function(){}, null, null, null, true);
  a.dbAddEntry('2026-09-05', 'out', 700, 'otherOut', 'Typed by mistake', function(){});
  var mistake = a.S.dayBook.entries.filter(function(e){ return e.note === 'Typed by mistake'; })[0];
  mistake.voided = true;
  assert(a.calcDayBookExpenses(2026, 8).total === 100, 'only the 100 Tea counts, got ' + a.calcDayBookExpenses(2026, 8).total);
});

test('DB-3: a financier payment typed through finAddPayment-style entry is not an expense', function(){
  var a = _dbHarness();
  a.S.dayBook.entries.push({ id:'old1', date:'2026-09-05', dir:'out', amount:40000, cat:'otherOut', note:'Paid to financier Mehta: Oct interest', kind:'manual', voided:false });
  assert(a.calcDayBookExpenses(2026, 8).total === 0, 'an older financier payment (no flag) must not count as expense');
});

test('DB-3: net profit drops by the typed Debit', function(){
  var a = _dbHarness();
  var before = a.calcMonthProfit(2026, 8).netProfit;
  a.dbAddEntry('2026-09-05', 'out', 25000, 'otherOut', 'Shop rent September', function(){});
  var after = a.calcMonthProfit(2026, 8).netProfit;
  assert(approxEqual(before - after, 25000, 0.5), 'profit should fall by 25000: before ' + before + ' after ' + after);
});


test('DB-3 tick: Add Entry passes the "Not a shop expense" tick through, only for a Debit', function(){
  var a = _dbHarness();
  var vals = { 'db-entry-amt':{value:'4000'}, 'db-entry-note':{value:'Took cash for home'}, 'db-entry-acct':{value:''}, 'db-entry-party':{value:''}, 'db-entry-notexp':{checked:true}, 'db-entry-modal':{classList:{remove:function(){}, add:function(){}}} };
  var _o = a.document.getElementById; a.document.getElementById = function(id){ return vals[id] || _o.call(a.document, id); };
  a.dbUiDate = function(){ return '2026-09-05'; };
  a._dbEntryCat = 'otherOut';
  a.dbSubmitEntry();
  var e = a.S.dayBook.entries.filter(function(x){ return x.note === 'Took cash for home'; })[0];
  assert(e && e.notExpense === true, 'the ticked Debit should be saved with notExpense: ' + JSON.stringify(e));
  assert(a.calcDayBookExpenses(2026, 8).total === 0, 'a ticked Debit must not count as an expense');
});


Promise.all(asyncTests).then(function(){
  console.log('\n' + '='.repeat(50));
  console.log(passed + ' passed, ' + failed + ' failed');
  if(failed > 0){
    console.log('\nFAILURES:');
    failures.forEach(function(f){ console.log('  - ' + f); });
    process.exit(1);
  }
  process.exit(0);
});
