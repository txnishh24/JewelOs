// Package P0 (data keys): the two new shop lists S.voidedSales and S.advanceReceipts
// are carried everywhere shop data is carried. Nothing uses them yet; later
// packages (void-instead-of-delete, advance ledger) only need to fill them.
// Run:  node tests/pkg-data-keys.test.js      (exit 1 on any failure). Synthetic data only.
const fs = require('fs');
const path = require('path');
const { loadApp } = require('./harness.js');

var passed = 0, failed = 0, failures = [];
function test(name, fn){
  try{ fn(); passed++; console.log('  ✓ ' + name); }
  catch(e){ failed++; failures.push(name + ': ' + e.message); console.log('  ✗ ' + name + '\n      ' + e.message); }
}
function ok(c, msg){ if(!c) throw new Error(msg || 'assertion failed'); }

var KEYS = ['voidedSales', 'advanceReceipts'];
var VOID = [{ id: 9, invNo: 'INV-009', voidedOn: '2026-12-01', reason: 'wrong customer' }];
var ADV  = [{ id: 'ar1', amount: 5000, orderId: 1 }];

function fresh(){
  var a = loadApp();
  a.SAAS.user = { name: 'Tester', email: 't@example.com', role: 'owner' };
  a.SAAS.shop = { id: 'test-shop-1', name: 'Test Shop' }; // loadCache only accepts a cache tagged with the signed-in shop
  return a;
}
function src(f){ return fs.readFileSync(path.join(__dirname, '..', 'js', f), 'utf8'); }

test('a fresh shop starts with both lists empty', function(){
  var a = fresh();
  a.normaliseData();
  KEYS.forEach(function(k){ ok(Array.isArray(a.S[k]) && a.S[k].length === 0, k + ' should be []'); });
});

test('normaliseData repairs a missing or wrong-type list', function(){
  var a = fresh();
  a.S.voidedSales = null; a.S.advanceReceipts = 'oops';
  a.normaliseData();
  KEYS.forEach(function(k){ ok(Array.isArray(a.S[k]), k + ' should be an array'); });
});

test('device cache keeps both lists (saveCache then loadCache)', function(){
  var a = fresh();
  a.S.voidedSales = VOID; a.S.advanceReceipts = ADV;
  ok(a.saveCache() === true, 'saveCache should succeed');
  a.S.voidedSales = []; a.S.advanceReceipts = [];
  ok(a.loadCache() === true, 'loadCache should succeed');
  ok(JSON.stringify(a.S.voidedSales) === JSON.stringify(VOID), 'voidedSales lost: ' + JSON.stringify(a.S.voidedSales));
  ok(JSON.stringify(a.S.advanceReceipts) === JSON.stringify(ADV), 'advanceReceipts lost: ' + JSON.stringify(a.S.advanceReceipts));
});

test('backup export writes both lists', function(){
  var a = fresh();
  a.S.voidedSales = VOID; a.S.advanceReceipts = ADV;
  var fn = ['buildBackupPayload', 'exportBackup', 'makeBackupPayload'].filter(function(n){ return typeof a[n] === 'function'; })[0];
  ok(fn, 'backup payload builder not found');
  var p = a[fn]();
  KEYS.forEach(function(k){ ok(Array.isArray(p.data[k]), k + ' missing from backup data'); });
  ok(p.data.voidedSales.length === 1 && p.data.advanceReceipts.length === 1, 'backup lists lost rows');
});

// Cloud load, cloud save and restore are tied to the network or a file picker, so
// these three are checked in the source: each must name both keys (checks/roundtrip.js
// also proves export -> restore keeps them).
test('cloud load (js/01) reads both lists', function(){
  var s = src('01-sync-core.js');
  KEYS.forEach(function(k){ ok(new RegExp('Array\\.isArray\\(record\\.' + k + '\\)\\)\\s*S\\.' + k + '\\s*=\\s*record\\.' + k).test(s), k + ' not loaded from the cloud record'); });
});
test('cloud save (js/01) sends both lists', function(){
  var s = src('01-sync-core.js');
  KEYS.forEach(function(k){ ok(new RegExp(k + ':\\s*S\\.' + k + '\\s*\\|\\|\\s*\\[\\]').test(s), k + ' not in the save payload'); });
});
test('backup restore (js/05) reads both lists', function(){
  var s = src('05-auth-login.js');
  KEYS.forEach(function(k){ ok(new RegExp('if\\(d\\.' + k + '\\)\\s*S\\.' + k + '\\s*=\\s*d\\.' + k).test(s), k + ' not restored'); });
});

console.log('\n' + passed + ' passed, ' + failed + ' failed');
if(failed){ failures.forEach(function(f){ console.log('  - ' + f); }); process.exit(1); }
