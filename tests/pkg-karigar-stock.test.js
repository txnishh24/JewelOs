// Package P4 (audit fix 18): a closed karigar job can be added to Stock, one Stock row per piece, with a cost.
// Run:  node tests/pkg-karigar-stock.test.js      (exit 1 on any failure). Synthetic data only.
const { loadApp } = require('./harness.js');

var passed = 0, failed = 0, failures = [];
function test(name, fn){
  try{ fn(); passed++; console.log('  ✓ ' + name); }
  catch(e){ failed++; failures.push(name + ': ' + e.message); console.log('  ✗ ' + name + '\n      ' + e.message); }
}
function eq(a, b, msg){ if(a !== b) throw new Error((msg || 'expected') + ': ' + JSON.stringify(a) + ' !== ' + JSON.stringify(b)); }
function ok(c, msg){ if(!c) throw new Error(msg || 'assertion failed'); }
function call(fn){ var out = {}; fn(function(err, v){ out.err = err; out.v = v; }); return out; }
var seq = 0; function op(){ return 'op-' + (++seq); }

function fresh(role){
  var a = loadApp();
  a.saveToCloud = function(cb){ cb(null); };
  a.saveCache = function(){ return true; };
  a.SAAS.user = {name:'Tester', email:'t@example.com', role:role || 'owner'};
  a.S.karigars = []; a.S.kgJobs = []; a.S.kgLedger = []; a.S.kgSalary = []; a.S.nextKgJobNo = 1;
  a.S.products = []; a.S.stockMovements = []; a.S.nextId = 10;
  a.S.rates = {g24:7000, g22:6400, g18:5200, g14:4000, sil:90};
  return a;
}
function entry(a, j, type, mg, key, extra){
  var res = a.kgResolvePermille(key, '', false);
  var e = {type:type, opId:op(), jobId:j.id, karigarId:j.karigarId, mg:mg, purityKey:key, permille:res.permille, as24k:res.as24k, fineMg:a.kgFineMg(mg, res.permille)};
  Object.keys(extra || {}).forEach(function(x){ e[x] = extra[x]; });
  var r = call(function(cb){ a.kgAddEntry(e, cb); });
  ok(!r.err, type + ': ' + (r.err && r.err.message));
}
// closed job: 10 g of 999 issued, returned as 2 pieces of 5 g each (one receipt, qty 2)
function closedJob(a){
  var k = a.addOrGetKarigar('Test-A');
  ok(!call(function(cb){ a.kgSetTerms(k.id, {kind:'salary', salaryMode:'monthly', rate:'30000'}, cb); }).err);
  var j = call(function(cb){ a.kgCreateJob({karigarId:k.id, title:'Bangles'}, op(), cb); }).v;
  entry(a, j, 'ISSUE', 10000, '999');
  entry(a, j, 'RECEIPT', 10000, '999', {pieceDesc:'Bangle', qty:2, stoneMg:0});
  var c = call(function(cb){ a.kgCloseJob(j.id, cb); });
  ok(!c.err, 'close: ' + (c.err && c.err.message)); eq(j.status, 'closed');
  return j;
}
function add(a, j, paise){ return call(function(cb){ a.kgStockAdd(j.id, paise, cb); }); }

test('plan: one piece per physical piece, weights add back exactly, suggested cost = fine gold at the 24K rate', function(){
  var a = fresh(), j = closedJob(a), p = a.kgStockPlan(j);
  eq(p.pieces.length, 2); eq(p.pieces[0].grossMg + p.pieces[1].grossMg, 10000); eq(p.pieces[0].purity, '24K');
  eq(p.metalPaise, 7000000, '10 g x 7000 = 70,000 rupees'); eq(p.suggestedPaise, 7000000);
});
test('odd weight: the leftover mg lands on the last piece, nothing is lost', function(){
  var a = fresh(), k = a.addOrGetKarigar('Test-B');
  call(function(cb){ a.kgSetTerms(k.id, {kind:'salary', salaryMode:'monthly', rate:'30000'}, cb); });
  var j = call(function(cb){ a.kgCreateJob({karigarId:k.id, title:'Rings'}, op(), cb); }).v;
  entry(a, j, 'ISSUE', 10000, '999'); entry(a, j, 'RECEIPT', 10000, '999', {pieceDesc:'Ring', qty:3, stoneMg:0});
  var p = a.kgStockPlan(j);
  eq(p.pieces.map(function(x){ return x.grossMg; }).join(','), '3333,3333,3334');
});
test('add to stock: one row per piece, qty 1, cost per gram, movement logged, job marked', function(){
  var a = fresh(), j = closedJob(a), r = add(a, j, 7000000);
  ok(!r.err, r.err && r.err.message);
  eq(a.S.products.length, 2);
  a.S.products.forEach(function(p){ eq(p.qty, 1); eq(p.weight, 5); eq(p.unitWeight, 5); eq(p.costRate, 7000); eq(p.status, 'available'); eq(p.purity, '24K'); eq(p.metal, 'gold'); eq(p.fromKarigarJobId, j.id); });
  ok(a.S.products[0].sku !== a.S.products[1].sku, 'unique SKUs'); eq(a.S.products[0].sku, j.jobNo + '-1');
  eq(a.S.stockMovements.length, 2); eq(a.S.nextId, 12);
  ok(j.stockedAt && j.stockProducts.length === 2 && j.stockCostPaise === 7000000);
});
test('owner can override the suggested cost; per-gram rate follows it', function(){
  var a = fresh(), j = closedJob(a); ok(!add(a, j, 5000000).err);
  eq(a.S.products[0].costRate, 5000);
});
test('a job goes to Stock only once', function(){
  var a = fresh(), j = closedJob(a); ok(!add(a, j, 100).err);
  ok(add(a, j, 100).err && /already/.test(add(a, j, 100).err.message)); eq(a.S.products.length, 2);
});
test('only the owner; only a closed job; cost must be valid', function(){
  var a = fresh(), j = closedJob(a);
  a.SAAS.user.role = 'manager'; ok(add(a, j, 100).err, 'manager refused'); eq(a.S.products.length, 0);
  a.SAAS.user.role = 'owner';
  ok(add(a, j, -5).err); ok(add(a, j, 10.5).err); ok(add(a, j, NaN).err); ok(add(a, j, null).err); eq(a.S.products.length, 0);
  var k = a.addOrGetKarigar('Test-C'); call(function(cb){ a.kgSetTerms(k.id, {kind:'salary', salaryMode:'monthly', rate:'30000'}, cb); });
  var open = call(function(cb){ a.kgCreateJob({karigarId:k.id, title:'Open'}, op(), cb); }).v;
  ok(add(a, open, 100).err, 'open job refused');
});
test('a failed save puts everything back (no products, movements, counter or job marks)', function(){
  var a = fresh(), j = closedJob(a); a.saveToCloud = function(cb){ cb(new Error('network')); };
  var auditBefore = (a.S.auditLog || []).length, r = add(a, j, 7000000);
  ok(r.err, 'must report the failure');
  eq(a.S.products.length, 0); eq(a.S.stockMovements.length, 0); eq(a.S.nextId, 10); eq(j.stockedAt, undefined); eq(j.stockProducts, undefined);
  eq((a.S.auditLog || []).length, auditBefore);
  a.saveToCloud = function(cb){ cb(null); }; ok(!add(a, j, 7000000).err, 'can retry after the failure'); eq(a.S.products.length, 2);
});
test('a job already in Stock cannot be reopened (no double stocking)', function(){
  var a = fresh(), j = closedJob(a); ok(!add(a, j, 100).err);
  var r = call(function(cb){ a.kgReopenJob(j.id, cb); }); ok(r.err && /Stock/.test(r.err.message)); eq(j.status, 'closed');
});
test('SKU never clashes with an existing Stock SKU', function(){
  var a = fresh(), j = closedJob(a); a.S.products.push({id:'x', sku:j.jobNo + '-1', name:'old', qty:1});
  ok(!add(a, j, 100).err); eq(a.S.products[1].sku, j.jobNo + '-2'); eq(a.S.products[2].sku, j.jobNo + '-3');
});
test('purity mapping: 22K piece, and silver jobs map to silver purities', function(){
  var a = fresh(); eq(a.kgStockPurity('gold', 916), '22K'); eq(a.kgStockPurity('gold', 750), '18K'); eq(a.kgStockPurity('gold', 1000), '24K'); eq(a.kgStockPurity('gold', 585), '14K');
  eq(a.kgStockPurity('silver', 925), '925 Sterling'); eq(a.kgStockPurity('silver', 999), '999 Pure');
});
test('no rate set: metal is not priced, plan says so (owner types the cost)', function(){
  var a = fresh(), j = closedJob(a); a.S.rates = {}; var p = a.kgStockPlan(j);
  eq(p.rate, 0); eq(p.suggestedPaise, 0);
});

console.log('\n' + passed + ' passed, ' + failed + ' failed');
if(failed){ failures.forEach(function(f){ console.log('FAIL: ' + f); }); process.exit(1); }
