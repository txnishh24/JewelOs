// Slow Edit Bill save (5 Dec 2026): the save is sent gzipped once the server
// says it reads gzip, falls back to plain JSON otherwise, and Edit Bill's Save
// cannot be tapped twice while a save is running. Synthetic data only.
// Run: node tests/pkg-save-gzip.test.js   (exit 1 on any failure)
const { loadApp } = require('./harness.js');
const zlib = require('zlib');
var passed = 0, failed = 0, failures = [], queue = [];
function testAsync(name, fn){ queue.push({ name: name, fn: fn }); }
function ok(c, msg){ if(!c) throw new Error(msg || 'assertion failed'); }
// Real compression finishes on its own schedule: wait 300 ms rather than count ticks.
function flush(){ return new Promise(function(r){ setTimeout(r, 300); }); }

// An app whose save goes to a fake store-proxy. gzOnLoad: the load reply carries gz: 1.
function app(opts){
  opts = opts || {};
  var a = loadApp();
  a.SAAS.sessionToken = 'tok';
  a.CompressionStream = CompressionStream; a.Blob = Blob; a.Response = Response;
  a.setTimeout = function(f, ms){ if([2000, 5000, 15000].indexOf(ms) !== -1) f(); return 1; }; // retries run at once
  a.clearTimeout = function(){};
  a.puts = [];
  a.fetch = function(url, o){
    if(o && o.method === 'PUT'){
      var gz = o.headers['x-body-encoding'] === 'gzip';
      var text = gz ? zlib.gunzipSync(Buffer.from(o.body)).toString('utf8') : o.body;
      a.puts.push({ gz: gz, text: text, bytes: gz ? o.body.byteLength : Buffer.byteLength(o.body) });
      if(gz && opts.refuseGzip) return Promise.resolve({ status: 400, ok: false, json: function(){ return Promise.resolve({ error: 'invalid JSON body' }); } });
      return Promise.resolve({ status: 200, ok: true, json: function(){ return Promise.resolve({ ok: true, data: { _v: 2 } }); } });
    }
    var row = { data: { _v: 1, products: [], sales: [], girvi: [] }, updated_at: 'x' };
    if(opts.gzOnLoad) row.gz = 1;
    return Promise.resolve({ status: 200, ok: true, json: function(){ return Promise.resolve(row); } });
  };
  return a;
}
function bigSales(n){
  var s = [];
  for(var i = 1; i <= n; i++) s.push({ id: i, invNo: 'INV-' + i, customer: 'Customer ' + (i % 300), phone: '98200' + (10000 + i),
    date: '2026-11-' + String(1 + i % 28).padStart(2, '0') + 'T10:00:00.000Z', billType: 'gst', gst: 3,
    items: [{ name: '22K Gold Ring', metal: 'gold', purity: '22K', weight: 4.25 + i % 7, rate: 7250, making: 850, costRate: 6900 }],
    advance: 0, lockedGrand: 32000 + i, payStatus: 'full', nowPaying: { amount: 32000 + i, mode: 'Cash' } });
  return s;
}

testAsync('older server (no gz on load): the save goes up as plain JSON, as before', function(){
  var a = app({});
  return new Promise(function(r){ a.loadFromCloud(function(){ r(); }); }).then(function(){
    var res = 'pending';
    a.saveToCloud(function(err){ res = err ? err.message : 'saved'; });
    return flush().then(function(){
      ok(res === 'saved', 'got ' + res);
      ok(a.puts.length === 1 && !a.puts[0].gz, 'one plain PUT expected');
    });
  });
});

testAsync('server says gz: 1 -> save goes up gzipped, unzips to the same JSON, and is much smaller', function(){
  var a = app({ gzOnLoad: true });
  return new Promise(function(r){ a.loadFromCloud(function(){ r(); }); }).then(function(){
    a.S.sales = bigSales(1000);
    var res = 'pending';
    a.saveToCloud(function(err){ res = err ? err.message : 'saved'; });
    return flush().then(function(){
      ok(res === 'saved', 'got ' + res);
      ok(a.puts.length === 1 && a.puts[0].gz, 'one gzipped PUT expected');
      var body = JSON.parse(a.puts[0].text);
      ok(body.expectedVersion === 1 && body.data.sales.length === 1000, 'unzipped body must be the normal save body');
      var plain = Buffer.byteLength(a.puts[0].text);
      console.log('      (1000 synthetic bills: ' + Math.round(plain / 1024) + ' KB plain -> ' + Math.round(a.puts[0].bytes / 1024) + ' KB gzipped)');
      ok(a.puts[0].bytes * 4 < plain, 'gzip must cut the upload by more than 4x');
    });
  });
});

testAsync('server refuses the gzipped body (400) -> the retry is plain JSON and the save succeeds', function(){
  var a = app({ gzOnLoad: true, refuseGzip: true });
  return new Promise(function(r){ a.loadFromCloud(function(){ r(); }); }).then(function(){
    var res = 'pending';
    a.saveToCloud(function(err){ res = err ? err.message : 'saved'; });
    return flush().then(function(){
      ok(res === 'saved', 'got ' + res);
      ok(a.puts.length === 2 && a.puts[0].gz && !a.puts[1].gz, 'gzip once, then plain: got ' + JSON.stringify(a.puts.map(function(p){ return p.gz; })));
    });
  });
});

testAsync('Edit Bill: a second tap while saving does nothing (one version, one save)', function(){
  var a = app({});
  a.SAAS.user = { name: 'Owner', email: 'o@example.com', role: 'owner' };
  a.normaliseData();
  a.S.sales = [{ id: 7, invNo: 'INV-7', customer: 'C', date: '2026-12-01T10:00:00.000Z', items: [], advance: 0, lockedGrand: 0 }];
  a._editBillId = 7;
  a._applyEditBillForm = function(){ return { t: { bal: 0, adv: 0 }, splitAdv: 0, og: 0, prevAdv: 0 }; };
  a.discountProblem = function(){ return ''; };
  var saves = 0, pending = null;
  a.saveToCloud = function(cb){ saves++; pending = cb; };
  a.saveEditBill(); a.saveEditBill();
  ok(saves === 1, 'expected one save, got ' + saves);
  ok(a.S.sales[0].editHistory.length === 1, 'expected one bill version, got ' + a.S.sales[0].editHistory.length);
  // Another bill opened while bill 7 still saves is not blocked, and bill 7's answer does not close it.
  a.S.sales.push({ id: 8, invNo: 'INV-8', customer: 'D', date: '2026-12-01T10:00:00.000Z', items: [], advance: 0, lockedGrand: 0 });
  var first = pending, closed = 0, realClose = a.closeEditBillModal;
  a.closeEditBillModal = function(){ closed++; realClose(); };
  a._editBillId = 8;
  a.saveEditBill();
  ok(saves === 2, 'bill 8 must save while bill 7 is still saving');
  first(null); // bill 7's save answers
  ok(closed === 0 && a._editBillId === 8, "bill 7's answer must not close bill 8");
  pending(null);
  ok(closed === 1, "bill 8's own answer closes it");
  a._editBillId = 7;
  a.saveEditBill();
  ok(saves === 3, 'after its answer, bill 7 can be saved again');
  return Promise.resolve();
});

(function run(i){
  if(i >= queue.length){
    console.log('\n' + passed + ' passed, ' + failed + ' failed');
    if(failed){ console.log('FAILURES:\n  - ' + failures.join('\n  - ')); process.exit(1); }
    return;
  }
  var t = queue[i];
  Promise.resolve().then(t.fn).then(function(){ passed++; console.log('  ✓ ' + t.name); },
    function(e){ failed++; failures.push(t.name + ': ' + e.message); console.log('  ✗ ' + t.name + '\n      ' + e.message); })
    .then(function(){ run(i + 1); });
})(0);
