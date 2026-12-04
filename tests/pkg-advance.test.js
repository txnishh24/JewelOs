// Package P6 (audit fixes 13 + 14): a bill's "advance already paid" comes only from
// a real order, and an order's booked rate and gold deposit carry over to the bill.
// Run:  TZ=Asia/Kolkata node tests/pkg-advance.test.js      (exit 1 on any failure). Synthetic data only.
const { loadApp } = require('./harness.js');
var passed = 0, failed = 0;
function test(name, fn){
  try{ fn(); passed++; console.log('  ✓ ' + name); }
  catch(e){ failed++; console.log('  ✗ ' + name + '\n      ' + e.message); }
}
function ok(c, msg){ if(!c) throw new Error(msg || 'assertion failed'); }

function freshApp(){
  var a = loadApp();
  a.SAAS.user = { id:'u1', name:'Staff', email:'s@example.com', role:'staff' };
  a.S.rates = { g24:7200, g22:6600, g18:5400, g14:4200, sil:90 };
  a.toast = function(){};
  return a;
}
function order(extra){
  var o = { id:'o1', ordNo:'ORD-001', customer:'Test Customer', phone:'9000000000', quote:100000,
    items:[{ desc:'Necklace', metal:'gold', purity:'22K', orderWt:10, estWt:10, making:500, makingType:'per_gram', qty:1 }],
    ledger:[{ txnId:'t1', type:'advance', amount:30000, mode:'Cash', date:'2026-12-01T10:00:00Z' }], advance:30000 };
  for(var k in extra) o[k] = extra[k];
  return o;
}
// Gets buildSaleObj() ready: one custom line, typed values on the form.
function readyForm(a, typedAdvance){
  a.UI.saleMode = 'custom';
  a.customSaleItems = [{ name:'Ring', metal:'gold', purity:'22K', grossWt:5, blackBeads:0, diamond:0, making:0, stoneCharges:0 }];
  a._els['csi-gw-0'] = { value:'5' }; a._els['csi-bb-0'] = { value:'0' }; a._els['csi-dw-0'] = { value:'0' };
  a._els['csi-mk-0'] = { value:'0' }; a._els['csi-sc-0'] = { value:'0' }; a._els['csi-name-0'] = { value:'Ring' };
  a._els['s-cust'] = { value:'Test Customer' }; a._els['s-phone'] = { value:'' }; a._els['s-addr'] = { value:'' };
  a._els['s-invno'] = { value:'' }; a._els['s-date'] = { value:'2026-12-04' };
  a._els['s-making'] = { value:'0' }; a._els['s-diamond'] = { value:'0' }; a._els['s-gst'] = { value:'0' }; a._els['s-disc'] = { value:'0' };
  a._els['s-oldgold-direct'] = { value:'' }; a._els['s-advance'] = { value:'0' }; a._els['s-pay'] = { value:'Cash' };
  a._els['s-prev-advance'] = { value:String(typedAdvance) }; a._els['s-prev-advance-mode'] = { value:'Cash' };
}

console.log('Fix 13: advance only from a real order');

test('with no order being billed, the advance is 0', function(){
  var a = freshApp(); a.S.orders = [order()]; a._pendingOrderConversion = null;
  ok(a.trustedSaleAdvance().amount === 0, 'expected 0');
});

test('a typed advance (50,000) is ignored when no order is being billed', function(){
  var a = freshApp(); readyForm(a, 50000);
  var s = a.buildSaleObj();
  ok(s.prevAdvance.amount === 0, 'prevAdvance must be 0, got ' + s.prevAdvance.amount);
  ok(s.advance === 0 || s.advance < 50000, 'advance must not include the typed 50,000, got ' + s.advance);
});

test('billing an order takes the advance from the order, not from the box', function(){
  var a = freshApp(); a.S.orders = [order()]; a._pendingOrderConversion = 'o1';
  readyForm(a, 999999);   // someone edits the box through dev tools
  var s = a.buildSaleObj();
  ok(s.prevAdvance.amount === 30000, 'expected 30000, got ' + s.prevAdvance.amount);
  ok(s.prevAdvance.mode === 'Cash', 'mode ' + s.prevAdvance.mode);
});

test('a reversed order payment is not counted, and mixed modes are named', function(){
  var a = freshApp();
  a.S.orders = [order({ ledger:[
    { txnId:'t1', type:'advance', amount:30000, mode:'Cash' },
    { txnId:'t2', type:'advance', amount:5000, mode:'UPI' },
    { txnId:'t3', type:'advance', amount:2000, mode:'Card' },
    { txnId:'t4', type:'reversal', amount:2000, mode:'Card', reversedTxn:'t3' } ] })];
  a._pendingOrderConversion = 'o1';
  var t = a.trustedSaleAdvance();
  ok(t.amount === 35000, 'expected 35000, got ' + t.amount);
  ok(t.mode === 'Cash+UPI', 'mode ' + t.mode);
});

test('an order that is already billed gives no advance', function(){
  var a = freshApp(); a.S.orders = [order({ billedSaleId:'s9', billedInvNo:'INV-9' })]; a._pendingOrderConversion = 'o1';
  ok(a.trustedSaleAdvance().amount === 0, 'expected 0');
});

test('an order id that does not exist gives no advance', function(){
  var a = freshApp(); a.S.orders = []; a._pendingOrderConversion = 'ghost';
  ok(a.trustedSaleAdvance().amount === 0, 'expected 0');
});

function editBill(a, prevAmt, typed){
  a.SAAS.user = { id:'u1', name:'Owner', role:'owner' };
  a.S.sales = [{ id:'s1', invNo:'INV-001', customer:'C', date:'2026-09-05', lockedGrand:10000, advance:prevAmt,
    payStatus:'advance', gst:0, discount:0, making:0, diamond:0,
    items:[{ name:'Ring', weight:1, qty:1, lockedRate:10000, making:0, diamond:0, metal:'gold', purity:'22K' }],
    prevAdvance:{ amount:prevAmt, mode:'Cash' }, nowPaying:{ amount:0, mode:'Cash' }, splitPayments:[] }];
  a._editBillId = 's1';
  var vals = { 'eb-disc':'0', 'eb-gst':'0', 'eb-advance':String(typed), 'eb-oldgold':'0' };
  var _o = a.document.getElementById;
  a.document.getElementById = function(id){
    if(/^ebsp-amt-/.test(id)) return null;
    if(vals.hasOwnProperty(id)){ var e = _o(id); e.value = vals[id]; return e; }
    return _o(id);
  };
  a.saveToCloud = function(cb){ if(cb) cb(null); };
  return a.S.sales[0];
}

test('Edit Bill cannot raise an advance', function(){
  var a = freshApp(); var s = editBill(a, 3000, 9000);
  a._applyEditBillForm(s);
  ok(s.prevAdvance.amount === 3000, 'expected 3000, got ' + s.prevAdvance.amount);
});

test('Edit Bill cannot add an advance to a bill that had none', function(){
  var a = freshApp(); var s = editBill(a, 0, 5000);
  a._applyEditBillForm(s);
  ok(s.prevAdvance.amount === 0, 'expected 0, got ' + s.prevAdvance.amount);
});

test('Edit Bill can still lower an advance', function(){
  var a = freshApp(); var s = editBill(a, 3000, 1000);
  a._applyEditBillForm(s);
  ok(s.prevAdvance.amount === 1000, 'expected 1000, got ' + s.prevAdvance.amount);
});

console.log('Fix 14: booked rate and gold deposit');

test('booked rate applies to a line of the same purity', function(){
  var a = freshApp(); var o = order({ finalRate:6500 });
  ok(a.orderBookedRate(o, 'gold', '22K') === 6500, 'expected 6500');
});

test('booked rate scales to another purity by today\'s rate ratio', function(){
  var a = freshApp(); var o = order({ finalRate:6500 });
  var r18 = a.orderBookedRate(o, 'gold', '18K');   // 6500 * 5400 / 6600
  ok(Math.abs(r18 - 5318.18) < 0.01, 'expected about 5318.18, got ' + r18);
});

test('no booked rate, silver and plated lines use today\'s rate', function(){
  var a = freshApp();
  ok(a.orderBookedRate(order({}), 'gold', '22K') === 0, 'no booked rate');
  ok(a.orderBookedRate(order({ finalRate:6500 }), 'silver', '925 Sterling') === 0, 'silver');
  ok(a.orderBookedRate(order({ finalRate:6500 }), 'gold', 'Gold Plated') === 0, 'plated');
});

test('a bill line from an order is locked at the booked rate, not today\'s', function(){
  var a = freshApp(); readyForm(a, 0);
  a.customSaleItems[0].bookedRate = 6000;   // today's 22K is 6600
  var s = a.buildSaleObj();
  ok(s.items[0].lockedRate === 6000, 'expected 6000, got ' + s.items[0].lockedRate);
  var t = a.calcSaleTotals(s);
  ok(Math.round(t.gv) === 30000, 'gold value should be 5 g x 6000 = 30000, got ' + t.gv);
});

test('a line without a booked rate still uses today\'s rate', function(){
  var a = freshApp(); readyForm(a, 0);
  var s = a.buildSaleObj();
  ok(s.items[0].lockedRate === 6600, 'expected 6600, got ' + s.items[0].lockedRate);
});

test('convertToSale carries the booked rate and the gold deposit into the form', function(){
  var a = freshApp();
  a.S.orders = [order({ finalRate:6500, goldDeposit:4, goldPurity:'22K' })];
  a.safeConfirm = function(t, b, yes){ yes(); };
  a.closeOrdModal = function(){}; a.switchTab = function(){};
  a.setTimeout = function(fn){ fn(); };
  a.setSaleMode = function(m){ a.UI.saleMode = m; };
  a.updateSum = function(){}; a.setPayStatus = function(){};
  a.setOgMode = function(m){ a.ogMode = m; };
  ['s-cust','s-phone','s-making','s-prev-advance','s-prev-advance-mode','s-notes','s-invno',
   's-oldgold-wt','s-oldgold-purity','s-oldgold-ded','custom-sale-items'].forEach(function(id){ a._els[id] = { value:'', innerHTML:'' }; });
  a.convertToSale('o1');
  ok(a.customSaleItems.length === 1 && a.customSaleItems[0].bookedRate === 6500, 'booked rate: ' + JSON.stringify(a.customSaleItems));
  ok(a._els['s-oldgold-wt'].value === 4 && a._els['s-oldgold-purity'].value === '22K', 'deposit: ' + a._els['s-oldgold-wt'].value + ' ' + a._els['s-oldgold-purity'].value);
  ok(a.ogMode === 'calc', 'old gold set to weight mode');
  ok(a._els['s-prev-advance'].value === 30000, 'advance box shows the order advance');
  ok(a._pendingOrderConversion === 'o1', 'order is pending');
});

test('an order with no booked rate and no deposit changes nothing', function(){
  var a = freshApp();
  a.S.orders = [order()];
  a.safeConfirm = function(t, b, yes){ yes(); };
  a.closeOrdModal = function(){}; a.switchTab = function(){};
  a.setTimeout = function(fn){ fn(); };
  a.setSaleMode = function(m){ a.UI.saleMode = m; };
  a.updateSum = function(){}; a.setPayStatus = function(){};
  var ogCalled = false; a.setOgMode = function(){ ogCalled = true; };
  ['s-cust','s-phone','s-making','s-prev-advance','s-prev-advance-mode','s-notes','s-invno','custom-sale-items'].forEach(function(id){ a._els[id] = { value:'', innerHTML:'' }; });
  a.convertToSale('o1');
  ok(a.customSaleItems[0].bookedRate === 0, 'no booked rate');
  ok(!ogCalled, 'old gold untouched');
});

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
