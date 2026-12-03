// Package P1 (audit fix 11, one cash source): Dashboard "Cash Flow" and Reports "Cash In" / "Net Cash"
// come from calcCashFlow, and calcCashFlow now reads the Day Book, so all three screens agree.
// Run:  node tests/pkg-one-cash-source.test.js      (exit 1 on any failure). Synthetic data only.
// Needs an IST clock like the other tests:  TZ=Asia/Kolkata
const { loadApp } = require('./harness.js');

var passed = 0, failed = 0, failures = [];
function test(name, fn){
  try{ fn(); passed++; console.log('  ✓ ' + name); }
  catch(e){ failed++; failures.push(name + ': ' + e.message); console.log('  ✗ ' + name + '\n      ' + e.message); }
}
function ok(c, msg){ if(!c) throw new Error(msg || 'assertion failed'); }
function eq(a, b, msg){ if(a !== b) throw new Error((msg || 'values differ') + ': got ' + a + ', expected ' + b); }

function fresh(){
  var a = loadApp();
  a.S.sales = []; a.S.girvi = []; a.S.purchases = []; a.S.orders = [];
  a.S.dayBook = { opening:null, entries:[], closes:[], accounts:[], reopens:[] };
  return a;
}
function item(rate){ return { name:'Ring', purity:'22K', weight:1, qty:1, rate:rate, making:0 }; }
function sale(id, date, adv, mode, extra){
  return Object.assign({ id:id, invNo:'INV-'+id, date:date, customer:'Asha', phone:'9876543210', items:[item(10000)],
    gst:0, discount:0, lockedGrand:10000, advance:adv, payment:mode, splitPayments:[{ amount:adv, mode:mode }] }, extra || {});
}
// Sum of every day's In and Out exactly as the Day Book screen shows it (dbDayView), for each calendar day in [from, to].
function dayBookSums(a, from, to){
  var inn = 0, out = 0, d = new Date(from + 'T12:00:00');
  while(a.dbDayKey(d) <= to){
    var v = a.dbDayView(a.dbDayKey(d));
    inn += v.totalIn; out += v.totalOut;
    d.setDate(d.getDate() + 1);
  }
  return { in: a.dbRound(inn), out: a.dbRound(out) };
}

test('a mixed month: Cash In and Net Cash equal the sum of the Day Book days', function(){
  var a = fresh();
  a.S.sales = [
    sale('1', '2026-09-03', 6000, 'Cash'),
    sale('2', '2026-09-10', 4000, 'UPI', { extraPayments:[{ id:'x1', amount:1500, mode:'Cash', date:'2026-09-20' }] }),
    sale('3', '2026-09-12', 2000, 'Cash', { refunds:[{ id:'r1', amount:700, mode:'Cash', date:'2026-09-25' }] })
  ];
  a.S.purchases = [{ id:'p1', billNo:'PB-1', date:'2026-09-05', supplier:'S', totalAmount:5000, amountPaid:3000, paymentMethod:'Cash' }];
  a.S.orders = [{ id:'o1', ordNo:'ORD-1', createdAt:'2026-09-07', ledger:[{ txnId:'t1', amount:2500, mode:'Cash', date:'2026-09-07' }] }];
  a.S.girvi = [{ id:'g1', grvNo:'GRV-1', startDate:'2026-09-08', principal:8000, disburseMode:'Cash',
    payments:[{ id:'gp1', amount:1000, mode:'Cash', type:'general', date:'2026-09-18' }] }];
  a.S.dayBook.entries = [
    { id:'e1', date:'2026-09-15', dir:'out', amount:500, cat:'rent' },
    { id:'e2', date:'2026-09-16', dir:'in', amount:2000, cat:'capital' }
  ];
  var cf = a.calcCashFlow('2026-09-01', '2026-09-30');
  var db = dayBookSums(a, '2026-09-01', '2026-09-30');
  eq(cf.cashIn, db.in, 'Cash In vs Day Book');
  eq(cf.cashOutTotal, db.out, 'Cash Out vs Day Book');
  eq(cf.netCash, a.dbRound(db.in - db.out), 'Net Cash vs Day Book');
  ok(cf.cashIn > 0 && cf.cashOutTotal > 0, 'sanity: the month has money in and out');
});

test('purchases, order advances and typed debits now count (the old figure ignored them)', function(){
  var a = fresh();
  a.S.purchases = [{ id:'p1', billNo:'PB-1', date:'2026-09-05', supplier:'S', totalAmount:5000, amountPaid:3000, paymentMethod:'Cash' }];
  a.S.orders = [{ id:'o1', ordNo:'ORD-1', createdAt:'2026-09-07', ledger:[{ txnId:'t1', amount:2500, mode:'Cash', date:'2026-09-07' }] }];
  a.S.dayBook.entries = [{ id:'e1', date:'2026-09-09', dir:'out', amount:400, cat:'otherOut', notExpense:true }];
  var cf = a.calcCashFlow('2026-09-01', '2026-09-30');
  eq(cf.cashIn, 2500, 'order advance is cash in');
  eq(cf.cashOutTotal, 3400, 'purchase 3000 + typed debit 400');
  eq(cf.netCash, -900, 'net');
});

test('an advance paid in an earlier month is not counted again on the bill date', function(){
  var a = fresh();
  a.S.orders = [{ id:'o1', ordNo:'ORD-1', createdAt:'2026-08-20', ledger:[{ txnId:'t1', amount:3000, mode:'Cash', date:'2026-08-20' }] }];
  a.S.sales = [sale('1', '2026-09-05', 2000, 'Cash', { prevAdvance:{ amount:3000 }, advance:5000 })];
  var sep = a.calcCashFlow('2026-09-01', '2026-09-30');
  var aug = a.calcCashFlow('2026-08-01', '2026-08-31');
  eq(sep.cashIn, 2000, 'September: only the 2000 paid on the bill day');
  eq(aug.cashIn, 3000, 'August: the order advance, on its own day');
});

test('UPI / card money is kept out of Cash In and shown separately', function(){
  var a = fresh();
  a.S.sales = [sale('1', '2026-09-03', 6000, 'Cash'), sale('2', '2026-09-04', 4000, 'UPI')];
  var cf = a.calcCashFlow('2026-09-01', '2026-09-30');
  eq(cf.cashIn, 6000, 'cash only');
  eq(cf.nonCashIn, 4000, 'UPI shown on its own');
});

test('old gold is not cash, and credit still reports what is pending', function(){
  var a = fresh();
  a.S.sales = [sale('1', '2026-09-03', 6000, 'Cash', { oldGold:{ value:1000 }, advance:7000, splitPayments:[{ amount:6000, mode:'Cash' }] })];
  var cf = a.calcCashFlow('2026-09-01', '2026-09-30');
  eq(cf.cashIn, 6000, 'old gold adds no cash');
  eq(cf.cashOut, 1000, 'old gold shown as information');
  eq(cf.credit, 3000, 'pending balance');
});

test('girvi: lent, collected net of refunds/top-ups, all from Day Book lines', function(){
  var a = fresh();
  a.S.girvi = [{ id:'g1', grvNo:'GRV-1', startDate:'2026-09-02', principal:10000, disburseMode:'Cash',
    payments:[ { id:'p1', amount:5000, mode:'Cash', type:'general', date:'2026-09-05' },
               { id:'p2', amount:2000, mode:'Cash', type:'topup', date:'2026-09-06' },
               { id:'p3', amount:300, mode:'Cash', type:'penalty', date:'2026-09-07' } ] }];
  var cf = a.calcCashFlow('2026-09-01', '2026-09-30');
  eq(cf.girviOut, 10000, 'lent');
  eq(cf.girviIn, 3000, 'collected 5000 less top-up 2000; penalty is not cash');
  eq(cf.netCash, 5000 - 10000 - 2000, 'net');
});

test('a closed day uses its stored figures, like the Day Book (a later restatement counts once, on its own day)', function(){
  var a = fresh();
  a.S.sales = [sale('1', '2026-09-03', 6000, 'Cash')];
  // Day closed at 6000; afterwards the sale is corrected to 5000: the Day Book keeps 6000 on the 3rd and posts -1000 on a later day.
  a.S.sales[0].splitPayments = [{ amount:5000, mode:'Cash' }]; a.S.sales[0].advance = 5000;
  a.S.dayBook.closes = [{ date:'2026-09-03', opening:0, autoIn:5000, autoOut:0, manualIn:0, manualOut:0, closing:6000, counted:6000, diff:0,
    restatements:[{ prevIn:6000, prevOut:0, newIn:5000, newOut:0, entryId:'adj1' }], countCorrections:[] }];
  a.S.dayBook.entries = [{ id:'adj1', date:'2026-09-10', dir:'out', amount:1000, cat:'adjust', kind:'adjust' }];
  var cf = a.calcCashFlow('2026-09-01', '2026-09-30');
  var db = dayBookSums(a, '2026-09-01', '2026-09-30');
  eq(cf.cashIn, db.in, 'Cash In vs Day Book'); eq(cf.cashOutTotal, db.out, 'Cash Out vs Day Book');
  eq(cf.netCash, 5000, '6000 in on the closed day, 1000 out on the adjustment day');
});

test('a Date window and a text window give the same answer; a window with no movement is zero', function(){
  var a = fresh();
  a.S.sales = [sale('1', '2026-09-03', 6000, 'Cash')];
  var t = a.calcCashFlow('2026-09-01', '2026-09-30');
  var d = a.calcCashFlow(new Date('2026-09-01'), new Date('2026-09-30T23:59:59'));
  eq(d.netCash, t.netCash, 'same answer');
  eq(a.calcCashFlow('2026-10-01', '2026-10-31').netCash, 0, 'empty month');
  eq(a.calcCashFlow('2026-09-03', '2026-09-03').cashIn, 6000, 'one-day window includes both ends');
});

test('sample (demo) bills never count, same as the Day Book', function(){
  var a = fresh();
  a.S.sales = [sale('demo-1', '2026-09-03', 120000, 'Cash')];
  eq(a.calcCashFlow('2026-09-01', '2026-09-30').cashIn, 0, 'demo bill ignored');
});

test('no Day Book object yet (old shop): calcCashFlow still works', function(){
  var a = loadApp();
  a.S.sales = [sale('1', '2026-09-03', 6000, 'Cash')]; a.S.girvi = []; a.S.dayBook = null;
  eq(a.calcCashFlow('2026-09-01', '2026-09-30').cashIn, 6000, 'cash in');
});

console.log('\n' + passed + ' passed, ' + failed + ' failed');
if(failed){ failures.forEach(function(f){ console.log('FAIL ' + f); }); process.exit(1); }
