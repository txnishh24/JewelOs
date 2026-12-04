// Package S1 (server role list, fix 19): the server role check also guards the two lists P0 added,
// S.voidedSales and S.advanceReceipts. Synthetic data only. Needs Node 22+ (it reads the .ts file directly).
// Run:  node tests/pkg-role-allowlist.test.js      (exit 1 on any failure)
var path = require('path');
var url = require('url');

var passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ✓ ' + name); }
  catch (e) { failed++; console.log('  ✗ ' + name + '\n      ' + e.message); }
}
function ok(c, m) { if (!c) throw new Error(m || 'assertion failed'); }
function clone(x) { return JSON.parse(JSON.stringify(x)); }

import(url.pathToFileURL(path.join(__dirname, '..', 'supabase', 'functions', 'store-proxy', 'role-check.ts')).href).then(function (mod) {
  var checkRoleWrite = mod.checkRoleWrite;
  function code(role, cur, next) { var v = checkRoleWrite(role, cur, next); return v ? v.code : null; }

  function sale(extra) {
    return Object.assign({ id: 's1', invNo: 'INV-001', customer: 'C', date: '2026-12-03T05:00:00.000Z', gst: 3, discount: 0,
      items: [{ pid: 'p1', name: 'Ring', weight: 5, qty: 1, lockedRate: 10000, making: 0, diamond: 0 }],
      lockedGrand: 51500, advance: 51500, payStatus: 'full', extraPayments: [], paymentHistory: [], editHistory: [], refunds: [] }, extra || {});
  }
  function blob(extra) {
    return Object.assign({ _v: 5, products: [{ id: 'p1' }], sales: [sale()], customers: [], girvi: [], orders: [], purchases: [],
      rates: { g22: 7200, setAt: 'x', discCaps: { staff: 5, manager: 15 } }, dayBook: { opening: null, entries: [], closes: [], reopens: [] },
      voidedInvNos: [], nextInvNo: 2, auditLog: [], voidedSales: [], advanceReceipts: [] }, extra || {});
  }
  // a legal manager void of s1, plus the voidedSales copy
  function voided(extraRec) {
    var n = blob();
    n.sales = [];
    n.voidedInvNos = ['INV-001'];
    n.auditLog = [{ id: 'a1', entity: 'sale', entityId: 's1', note: 'Voided | reason: wrong customer' }];
    n.voidedSales = [Object.assign({ id: 's1', invNo: 'INV-001', voidedOn: '2026-12-03', reason: 'wrong customer' }, extraRec || {})];
    return n;
  }
  var REC = { id: 'ar1', amount: 5000, orderId: 1, date: '2026-12-03T05:00:00.000Z' };

  console.log('\nrole list: voidedSales');
  test('a blob with the new keys missing is the same as empty lists (old phones)', function () {
    var cur = blob(); delete cur.voidedSales; delete cur.advanceReceipts;
    ['staff', 'manager'].forEach(function (r) { ok(code(r, cur, blob()) === null, r); ok(code(r, blob(), cur) === null, r + ' reverse'); });
  });
  test('owner may change both lists freely', function () {
    var cur = blob({ voidedSales: [{ id: 'x' }], advanceReceipts: [REC] });
    ok(code('owner', cur, blob()) === null);
  });
  test('manager void with its voidedSales record passes', function () { ok(code('manager', blob(), voided()) === null, String(code('manager', blob(), voided()))); });
  test('staff cannot add a cancelled-bill record', function () {
    var n = blob(); n.voidedSales = [{ id: 's1', invNo: 'INV-001' }];
    ok(code('staff', blob(), n) === 'staff_void', String(code('staff', blob(), n)));
  });
  test('manager record for a bill that is still in sales is refused', function () {
    var n = blob(); n.voidedSales = [{ id: 's1', invNo: 'INV-001' }];
    ok(code('manager', blob(), n) === 'void_not_matched', String(code('manager', blob(), n)));
  });
  test('manager record for a bill that never existed is refused', function () {
    var n = blob(); n.voidedSales = [{ id: 'ghost', invNo: 'INV-099' }];
    ok(code('manager', blob(), n) === 'void_not_matched', String(code('manager', blob(), n)));
  });
  test('manager record with a different invoice number is refused', function () {
    ok(code('manager', blob(), voided({ invNo: 'INV-777' })) === 'void_not_matched');
  });
  test('stored cancelled-bill records cannot be removed or edited by staff or manager', function () {
    var cur = blob({ voidedSales: [{ id: 'old', invNo: 'INV-000', reason: 'r' }] });
    ['staff', 'manager'].forEach(function (r) {
      var gone = clone(cur); gone.voidedSales = [];
      ok(code(r, cur, gone) === 'record_removed', r + ' removed: ' + code(r, cur, gone));
      var edit = clone(cur); edit.voidedSales[0].reason = 'changed';
      ok(code(r, cur, edit) === 'record_rewritten', r + ' edited: ' + code(r, cur, edit));
      ok(code(r, cur, clone(cur)) === null, r + ' unchanged');
    });
  });
  test('a damaged list (not an array) is refused', function () {
    var n = blob(); n.voidedSales = 'oops';
    ['staff', 'manager'].forEach(function (r) { ok(code(r, blob(), n) === 'malformed', r); });
  });
  test('records without ids or with a repeated id are refused', function () {
    var cur = blob({ voidedSales: [{ id: 'old' }] });
    var n = clone(cur); n.voidedSales.push({ invNo: 'no id' });
    ok(code('manager', cur, n) === 'bad_ids', 'no id: ' + code('manager', cur, n));
    var d = clone(cur); d.voidedSales.push({ id: 'old' });
    ok(code('manager', cur, d) === 'bad_ids', 'dupe: ' + code('manager', cur, d));
  });

  console.log('\nrole list: advanceReceipts');
  test('staff and manager may add a real receipt', function () {
    ['staff', 'manager'].forEach(function (r) {
      var n = blob(); n.advanceReceipts = [REC];
      ok(code(r, blob(), n) === null, r + ': ' + code(r, blob(), n));
    });
  });
  test('a receipt of zero, negative, text or missing amount is refused', function () {
    [0, -5, '5000', null, NaN].forEach(function (a) {
      ['staff', 'manager'].forEach(function (r) {
        var n = blob(); n.advanceReceipts = [Object.assign({}, REC, { amount: a })];
        var c = code(r, blob(), n);
        ok(c === 'negative_amount', r + ' amount ' + String(a) + ': ' + c);
      });
    });
  });
  test('stored receipts cannot be removed or edited by staff or manager', function () {
    var cur = blob({ advanceReceipts: [REC] });
    ['staff', 'manager'].forEach(function (r) {
      var gone = clone(cur); gone.advanceReceipts = [];
      ok(code(r, cur, gone) === 'record_removed', r + ' removed: ' + code(r, cur, gone));
      var edit = clone(cur); edit.advanceReceipts[0].amount = 1;
      ok(code(r, cur, edit) === 'record_rewritten', r + ' edited: ' + code(r, cur, edit));
      ok(code(r, cur, clone(cur)) === null, r + ' unchanged');
    });
  });
  test('adding a second receipt next to a stored one passes', function () {
    var cur = blob({ advanceReceipts: [REC] });
    var n = clone(cur); n.advanceReceipts.push({ id: 'ar2', amount: 100, orderId: 2 });
    ['staff', 'manager'].forEach(function (r) { ok(code(r, cur, n) === null, r + ': ' + code(r, cur, n)); });
  });
  test('a reversal receipt: manager yes, staff no', function () {
    var n = blob(); n.advanceReceipts = [{ id: 'ar9', amount: 5000, type: 'reversal', orderId: 1 }];
    ok(code('manager', blob(), n) === null, 'manager');
    ok(code('staff', blob(), n) === 'staff_reversal', 'staff: ' + code('staff', blob(), n));
  });
  test('a damaged list or a repeated receipt id is refused', function () {
    var n = blob(); n.advanceReceipts = { a: 1 };
    ok(code('staff', blob(), n) === 'malformed');
    var m = blob(); m.advanceReceipts = [REC, REC];
    ok(code('manager', blob(), m) === 'bad_ids', String(code('manager', blob(), m)));
  });
  test('the new rules do not stop an ordinary staff payment on an old bill', function () {
    var n = blob(); n.sales[0].extraPayments = [{ amount: 10, mode: 'cash' }];
    ok(code('staff', blob(), n) === null, String(code('staff', blob(), n)));
  });

  console.log('\n' + passed + ' passed, ' + failed + ' failed');
  if (failed) process.exit(1);
}).catch(function (e) { console.log('  ✗ could not load role-check.ts (needs Node 22+): ' + e.message); process.exit(1); });
