// Package S2 (fix 20): staff list from the server, real sign-out, PIN per person.
// Runs the REAL auth-gateway against the same in-memory fake database that
// tests/edge-functions.test.js uses (that file's harness is reused, not copied).
// Needs `sucrase` (set SUCRASE_PATH or `npm i -g sucrase`). Synthetic data only.
// Run:  node tests/pkg-staff.test.js      (exit 1 on any failure)
var fs = require('fs'), vm = require('vm'), path = require('path');
var webcrypto = require('crypto').webcrypto;
var sucrase = (function () {
  var tries = ['sucrase', process.env.SUCRASE_PATH];
  for (var i = 0; i < tries.length; i++) { if (!tries[i]) continue; try { return require(tries[i]); } catch (e) {} }
  return null;
})();
if (!sucrase) { console.error('FAILED: pkg-staff.test.js needs `sucrase`. Set SUCRASE_PATH. 0 tests ran.'); process.exit(1); }

var edge = fs.readFileSync(path.join(__dirname, 'edge-functions.test.js'), 'utf8');
var a = edge.indexOf('var SECRET'), b = edge.indexOf('// ── tests');
if (a < 0 || b < 0) { console.error('FAILED: harness markers not found in edge-functions.test.js'); process.exit(1); }
var H = new Function('fs', 'vm', 'path', 'webcrypto', 'sucrase', 'Request',
  edge.slice(a, b) + '\nreturn { makeDb: makeDb, load: load, call: call };')(fs, vm, path, webcrypto, sucrase, Request);

var results = [];
async function test(name, fn) {
  try { await fn(); results.push([true, name]); } catch (e) { results.push([false, name + '\n      ' + e.message]); }
}
function ok(c, m) { if (!c) throw new Error(m || 'assertion failed'); }
function eq(x, y, m) { if (x !== y) throw new Error((m || 'not equal') + ': got ' + JSON.stringify(x) + ', want ' + JSON.stringify(y)); }

var HASH = 's1:' + 'a'.repeat(64), SALT = 'b'.repeat(32);
var HASH2 = 's1:' + 'c'.repeat(64), SALT2 = 'd'.repeat(32);

(async function () {
  var db = H.makeDb();
  var auth = H.load(path.join(__dirname, '..', 'supabase/functions/auth-gateway/index.ts'), db);
  var call = function (route, body) { return H.call(auth, route, body); };

  var owner = (await call('signup', { name: 'Owner', email: 'owner@shop.in', password: 'ownerpass1', shopName: 'Shop A', city: 'X' })).body;
  var other = (await call('signup', { name: 'Other', email: 'other@shop.in', password: 'otherpass1', shopName: 'Shop B', city: 'Y' })).body;
  var ravi = (await call('add-staff', { sessionToken: owner.sessionToken, name: 'Ravi', email: 'ravi@shop.in', role: 'staff' })).body;
  var mgr = (await call('add-staff', { sessionToken: owner.sessionToken, name: 'Meena', email: 'meena@shop.in', role: 'manager' })).body;
  var raviLogin = (await call('login', { email: 'ravi@shop.in', password: ravi.tempPassword })).body;
  var mgrLogin = (await call('login', { email: 'meena@shop.in', password: mgr.tempPassword })).body;

  // ── staff list from the server
  await test('owner gets the whole team of their own shop, none of another shop', async function () {
    var r = await call('list-staff', { sessionToken: owner.sessionToken });
    eq(r.status, 200); eq(r.body.users.length, 3, 'owner + 2 staff');
    ok(!r.body.users.some(function (u) { return u.email === 'other@shop.in'; }), 'other shop leaked');
  });
  await test('manager sees the team too; staff sees only themselves', async function () {
    eq((await call('list-staff', { sessionToken: mgrLogin.sessionToken })).body.users.length, 3, 'manager');
    var s = (await call('list-staff', { sessionToken: raviLogin.sessionToken })).body.users;
    eq(s.length, 1, 'staff'); eq(s[0].email, 'ravi@shop.in');
  });
  await test('the list never carries password or PIN hashes', async function () {
    await call('set-pin', { sessionToken: raviLogin.sessionToken, pinHash: HASH, pinSalt: SALT });
    var txt = JSON.stringify((await call('list-staff', { sessionToken: owner.sessionToken })).body);
    ok(!/passwordHash|"salt"|pinHash|pinSalt/.test(txt), 'a hash leaked: ' + txt.slice(0, 200));
    ok(JSON.parse(txt).users.some(function (u) { return u.email === 'ravi@shop.in' && u.hasPin === true; }), 'hasPin missing');
  });
  await test('list-staff rejects a bad token', async function () {
    eq((await call('list-staff', { sessionToken: 'abc.def' })).status, 401);
  });

  // ── PIN per person
  await test('set-pin stores for the caller only; login hands back own PIN, null for someone without', async function () {
    var again = (await call('login', { email: 'ravi@shop.in', password: ravi.tempPassword })).body;
    eq(again.pin.hash, HASH, 'ravi pin'); eq(again.pin.salt, SALT);
    ok(!JSON.stringify(again.user).match(/pinHash|pinSalt/), 'user object carries PIN hash');
    var o = (await call('login', { email: 'owner@shop.in', password: 'ownerpass1' })).body;
    eq(o.pin, null, 'owner has none');
  });
  await test('two people on one shop keep two different PINs', async function () {
    await call('set-pin', { sessionToken: owner.sessionToken, pinHash: HASH2, pinSalt: SALT2 });
    var o = (await call('login', { email: 'owner@shop.in', password: 'ownerpass1' })).body;
    var r = (await call('login', { email: 'ravi@shop.in', password: ravi.tempPassword })).body;
    eq(o.pin.hash, HASH2); eq(r.pin.hash, HASH);
  });
  await test('set-pin refuses a malformed hash or salt', async function () {
    eq((await call('set-pin', { sessionToken: owner.sessionToken, pinHash: '1234', pinSalt: SALT })).status, 400, 'plain PIN as hash');
    eq((await call('set-pin', { sessionToken: owner.sessionToken, pinHash: HASH, pinSalt: 'zz' })).status, 400, 'bad salt');
    eq((await call('set-pin', { sessionToken: 'abc.def', pinHash: HASH, pinSalt: SALT })).status, 401, 'bad token');
  });
  await test('only the owner can reset a PIN, and only inside their own shop', async function () {
    var raviId = raviLogin.user.id;
    eq((await call('reset-pin', { sessionToken: mgrLogin.sessionToken, staffUserId: raviId })).status, 403, 'manager');
    eq((await call('reset-pin', { sessionToken: other.sessionToken, staffUserId: raviId })).status, 403, 'owner of another shop');
    eq((await call('reset-pin', { sessionToken: owner.sessionToken, staffUserId: raviId })).status, 200, 'owner');
    var r = (await call('login', { email: 'ravi@shop.in', password: ravi.tempPassword })).body;
    eq(r.pin, null, 'PIN cleared');
  });

  // ── real sign-out
  await test('sign-out kills the token on the server: it is refused afterwards', async function () {
    var l = (await call('login', { email: 'ravi@shop.in', password: ravi.tempPassword })).body;
    eq((await call('list-staff', { sessionToken: l.sessionToken })).status, 200, 'works before');
    eq((await call('sign-out', { sessionToken: l.sessionToken })).status, 200, 'sign-out');
    eq((await call('list-staff', { sessionToken: l.sessionToken })).status, 401, 'refused after');
    eq((await call('set-pin', { sessionToken: l.sessionToken, pinHash: HASH, pinSalt: SALT })).status, 401, 'set-pin refused after');
  });
  await test('sign-out twice, or with a dead token, still answers ok and does not bump again', async function () {
    var l = (await call('login', { email: 'ravi@shop.in', password: ravi.tempPassword })).body;
    await call('sign-out', { sessionToken: l.sessionToken });
    var v1 = db.auth_store.find(function (r) { return r.id === 'users'; }).data.find(function (u) { return u.email === 'ravi@shop.in'; }).sessionVersion;
    eq((await call('sign-out', { sessionToken: l.sessionToken })).status, 200, 'second');
    eq((await call('sign-out', { sessionToken: 'abc.def' })).status, 200, 'junk token');
    var v2 = db.auth_store.find(function (r) { return r.id === 'users'; }).data.find(function (u) { return u.email === 'ravi@shop.in'; }).sessionVersion;
    eq(v2, v1, 'version unchanged');
  });
  await test('signing out one person does not touch anyone else', async function () {
    eq((await call('list-staff', { sessionToken: owner.sessionToken })).status, 200, 'owner still in');
    eq((await call('list-staff', { sessionToken: mgrLogin.sessionToken })).status, 200, 'manager still in');
  });
  await test('a fresh sign-in after sign-out works', async function () {
    var l = (await call('login', { email: 'ravi@shop.in', password: ravi.tempPassword })).body;
    eq((await call('list-staff', { sessionToken: l.sessionToken })).status, 200);
  });

  var pass = results.filter(function (r) { return r[0]; }).length;
  results.forEach(function (r) { console.log((r[0] ? '  ✓ ' : '  ✗ ') + r[1]); });
  console.log('\n' + pass + ' passed, ' + (results.length - pass) + ' failed');
  process.exit(pass === results.length ? 0 : 1);
})();
