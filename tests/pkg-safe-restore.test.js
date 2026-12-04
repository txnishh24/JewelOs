// Package P2 (safe restore, audit fix 16). Synthetic data only.
// Run: node tests/pkg-safe-restore.test.js   (exit 1 on any failure)
const { loadApp } = require('./harness.js');
var passed = 0, failed = 0, failures = [];
function test(name, fn){
  try{ fn(); passed++; console.log('  ✓ ' + name); }
  catch(e){ failed++; failures.push(name + ': ' + e.message); console.log('  ✗ ' + name + '\n      ' + e.message); }
}
function ok(c, msg){ if(!c) throw new Error(msg || 'assertion failed'); }

function fresh(){
  var a = loadApp();
  a.SAAS.user = { name: 'Owner', email: 'o@example.com', role: 'owner' };
  a.SAAS.shop = { id: 'shop-A', name: 'Shop A' };
  a.normaliseData();
  return a;
}
function sale(id, inv){ return { id:id, invNo:inv, customer:'C', date:'2026-12-01T10:00:00.000Z', items:[], advance:0 }; }
function goodFile(extra){
  var f = { version:'jewelos-v9', exportedAt:'2026-12-01T00:00:00.000Z', shopId:'shop-A', shopName:'Shop A',
    data:{ products:[{id:1,name:'Ring'}], sales:[sale(1,'INV-001')], girvi:[], orders:[], nextSaleId:2, nextInvNo:2 } };
  for(var k in (extra||{})) f[k] = extra[k];
  return f;
}
// Runs processBackupFile with a fake file; confirm auto-accepts. Returns what happened.
function runRestore(a, parsed, opts){
  opts = opts || {};
  var downloads = [], saves = 0;
  a.safeConfirm = function(t, m, okFn){ a._confirmMsg = m; if(opts.cancel) return; okFn(); };
  a.downloadBackupFile = function(p){ if(opts.noCopy) throw new Error('disk full'); downloads.push(p); };
  a.saveToCloud = function(cb){ saves++; cb(opts.saveErr ? new Error(opts.saveErr) : null); };
  a.renderDash = function(){};
  a.FileReader = function(){ var self=this; this.readAsText = function(){ self.onload({target:{result: typeof parsed==='string'?parsed:JSON.stringify(parsed)}}); }; };
  a.processBackupFile({ files:[{name:'b.json'}], value:'x' });
  return { downloads:downloads, saves:saves };
}

test('file from another shop is refused, nothing changes', function(){
  var a = fresh(); a.S.sales = [sale(9,'INV-009')];
  var r = runRestore(a, goodFile({shopId:'shop-B'}));
  ok(r.downloads.length === 0 && r.saves === 0, 'must not download or save');
  ok(a.S.sales.length === 1 && a.S.sales[0].id === 9, 'data must be untouched');
});
test('not-a-backup / damaged files are refused', function(){
  var bad = [ '{not json', {data:{}}, {version:'x', data:{}}, goodFile({data:{products:'no', sales:[]}}),
    goodFile({data:{products:[], sales:[1]}}), goodFile({data:{products:[], sales:[sale(1,'a'), sale(1,'b')]}}),
    goodFile({data:{products:[], sales:[], nextInvNo:'7'}}), goodFile({data:{products:[], sales:[], dayBook:{entries:'x'}}}),
    goodFile({data:{sales:[]}}) ];
  bad.forEach(function(b, i){
    var a = fresh(); a.S.sales = [sale(9,'INV-009')];
    var r = runRestore(a, b);
    ok(r.saves === 0 && r.downloads.length === 0 && a.S.sales[0].id === 9, 'case ' + i + ' was not refused cleanly');
  });
});
test('a good file replaces data, downloads a safety copy of the OLD data first', function(){
  var a = fresh(); a.S.sales = [sale(9,'INV-009')];
  var r = runRestore(a, goodFile());
  ok(r.downloads.length === 1, 'one safety copy');
  ok(r.downloads[0].data.sales[0].id === 9, 'safety copy must hold the data from BEFORE the restore');
  ok(a.S.sales.length === 1 && a.S.sales[0].id === 1, 'backup bills restored');
  ok(r.saves === 1, 'saved once');
});
test('safety copy fails -> nothing is restored', function(){
  var a = fresh(); a.S.sales = [sale(9,'INV-009')];
  var r = runRestore(a, goodFile(), {noCopy:true});
  ok(r.saves === 0 && a.S.sales[0].id === 9, 'no copy means no restore');
});
test('cancel at the confirm -> nothing happens', function(){
  var a = fresh(); a.S.sales = [sale(9,'INV-009')];
  var r = runRestore(a, goodFile(), {cancel:true});
  ok(r.downloads.length === 0 && r.saves === 0 && a.S.sales[0].id === 9, 'cancel is a no-op');
});
test('cloud save fails -> every list is put back exactly as it was', function(){
  var a = fresh();
  a.S.sales = [sale(9,'INV-009')]; a.S.products = [{id:7,name:'Old'}]; a.S.nextInvNo = 50;
  a.S.dayBook = { opening:{amount:100,date:'2026-11-01'}, entries:[], closes:[] };
  var before = JSON.stringify({s:a.S.sales,p:a.S.products,n:a.S.nextInvNo,d:a.S.dayBook});
  runRestore(a, goodFile({data:{products:[{id:1}], sales:[sale(1,'X')], dayBook:{entries:[],closes:[]}, nextInvNo:99}}), {saveErr:'network'});
  var after = JSON.stringify({s:a.S.sales,p:a.S.products,n:a.S.nextInvNo,d:a.S.dayBook});
  ok(before === after, 'state changed after failed save:\n' + before + '\n' + after);
});
test('counters never go backwards (no re-issued invoice numbers)', function(){
  var a = fresh(); a.S.nextInvNo = 120; a.S.nextSaleId = 80;
  runRestore(a, goodFile());   // file says 2 and 2
  ok(a.S.nextInvNo === 120 && a.S.nextSaleId === 80, 'got ' + a.S.nextInvNo + '/' + a.S.nextSaleId);
  var b = fresh(); b.S.nextInvNo = 1;
  runRestore(b, goodFile({data:{products:[],sales:[],nextInvNo:300}}));
  ok(b.S.nextInvNo === 300, 'higher counter from file is kept');
});
test('backup with no dayBook keeps the current one', function(){
  var a = fresh(); a.S.dayBook = { opening:{amount:5,date:'2026-11-01'}, entries:[{id:'e1'}], closes:[] };
  runRestore(a, goodFile());
  ok(a.S.dayBook.entries.length === 1 && a.S.dayBook.entries[0].id === 'e1', 'dayBook kept');
});
test('restore never posts a "Correction" cash entry; Day Book sweep stays quiet after restore', function(){
  var a = fresh();
  // A closed day whose frozen baseline (500 in) will NOT match the restored bills (a 1000 cash bill that day).
  var day = '2026-12-01';
  var s1 = { id:1, invNo:'INV-001', customer:'C', date:day+'T10:00:00', items:[{name:'R', weight:1, qty:1, lockedRate:1000, metal:'gold', purity:'22K'}],
    lockedGrand:1000, advance:1000, payStatus:'full', billType:'memo', payMode:'cash' };
  var db = { opening:{amount:0,date:'2026-11-30'}, entries:[], accounts:[],
    closes:[{ date:day, autoIn:500, autoOut:0, manualIn:0, manualOut:0, counted:500, closing:500, restatements:[], countCorrections:[] }] };
  var file = goodFile({data:{ products:[], sales:[s1], dayBook:db, nextSaleId:2, nextInvNo:2 }});
  runRestore(a, file);
  var adjusts = (a.S.dayBook.entries||[]).filter(function(e){ return e.kind === 'adjust'; });
  ok(adjusts.length === 0, 'restore posted an adjustment');
  var swept = -1;
  a.saveToCloud = function(cb){ cb(null); };
  a.dbSweepRestatements(function(err, n){ swept = n; });
  ok(swept === 0, 'sweep after restore should post nothing, posted ' + swept);
  ok((a.S.dayBook.entries||[]).filter(function(e){ return e.kind === 'adjust'; }).length === 0, 'sweep posted a correction');
  ok(a.S.dayBook.closes[0].closing === 500, 'frozen closing figure must not change');
});
test('older backup without shop tag asks for an extra warning', function(){
  var a = fresh(); var f = goodFile(); delete f.shopId;
  runRestore(a, f);
  ok(/does not say which shop/.test(a._confirmMsg), 'extra warning missing: ' + a._confirmMsg);
});
test('restore still cannot touch the staff roster (kept from the old rule)', function(){
  var s = require('fs').readFileSync(require('path').join(__dirname,'..','js','05-auth-login.js'),'utf8');
  var fn = s.slice(s.indexOf('function backupCheck('), s.indexOf('// ── WHATSAPP INTEGRATION'));
  ['saasSetUsers','USERS_KEY','add-staff'].forEach(function(n){ ok(fn.indexOf(n) === -1, 'references ' + n); });
});

console.log('\n' + passed + ' passed, ' + failed + ' failed');
if(failed){ failures.forEach(function(f){ console.log('  - ' + f); }); process.exit(1); }
