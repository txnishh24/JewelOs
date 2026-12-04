// Package P3 (audit fix 17): shop details are frozen onto each bill.
// Run:  node tests/pkg-bill-seller.test.js      (exit 1 on any failure). Synthetic data only.
const { loadApp } = require('./harness.js');
var passed = 0, failed = 0;
function test(name, fn){
  try{ fn(); passed++; console.log('  ✓ ' + name); }
  catch(e){ failed++; console.log('  ✗ ' + name + '\n      ' + e.message); }
}
function ok(c, msg){ if(!c) throw new Error(msg || 'assertion failed'); }

var app = loadApp();
app.SAAS.user = { name:'T', email:'t@example.com', role:'owner' };
var OLD = { id:'test-shop-1', name:'Old Name Jewellers', city:'Pune', phone:'9000000001', gstin:'27ABCDE1234F1Z0' };
var NEW = { id:'test-shop-1', name:'New Name Gold', city:'Mumbai', phone:'9000000002', gstin:'' };
function sale(extra){
  var s = { id:'s1', invNo:'INV-1', date:new Date().toISOString(), customer:'C', phone:'9',
    items:[{ name:'Ring', purity:'22K', metal:'gold', weight:2, qty:1, lockedRate:7000, making:0 }], gst:3, discount:0 };
  for(var k in extra) s[k] = extra[k];
  return s;
}

test('sellerSnapshot copies name, city, phone and GSTIN (upper case)', function(){
  app.SAAS.shop = { id:'x', name:'Shop A', city:'Pune', phone:'9', gstin:' 27abcde1234f1z0 ' };
  var s = app.sellerSnapshot();
  ok(s.name === 'Shop A' && s.city === 'Pune' && s.phone === '9' && s.gstin === '27ABCDE1234F1Z0', JSON.stringify(s));
});

test('a bill keeps its own shop details after Settings change', function(){
  app.SAAS.shop = OLD;
  var b = sale({ seller: app.sellerSnapshot() });
  app.SAAS.shop = NEW;   // owner edits Settings later: new name, GSTIN removed
  var h = app.buildInvoiceHTML(b, 'gst');
  ok(h.indexOf('Old Name Jewellers') !== -1, 'old shop name must print');
  ok(h.indexOf('New Name Gold') === -1, 'new shop name must not print on the old bill');
  ok(h.indexOf('27ABCDE1234F1Z0') !== -1 && h.indexOf('Tax Invoice') !== -1, 'old GSTIN and Tax Invoice must stay');
  ok(h.indexOf('Pune') !== -1, 'old city must print');
});

test('an old bill without a copy uses the live shop details', function(){
  app.SAAS.shop = NEW;
  var h = app.buildInvoiceHTML(sale({}), 'gst');
  ok(h.indexOf('New Name Gold') !== -1, 'live name used');
});

test('a bill made with no GSTIN stays a Memo Bill after the shop adds one', function(){
  app.SAAS.shop = NEW;
  var b = sale({ gst:0, seller: app.sellerSnapshot() });
  app.SAAS.shop = OLD;
  var h = app.buildInvoiceHTML(b, 'gst');
  ok(h.indexOf('Memo Bill') !== -1 && h.indexOf('Tax Invoice') === -1, 'must stay Memo Bill');
  ok(h.indexOf('27ABCDE1234F1Z0') === -1, 'later GSTIN must not appear');
});

test('seller details are HTML-escaped on the bill', function(){
  app.SAAS.shop = OLD;
  var b = sale({ seller:{ name:'<img src=x onerror=1>', city:'', phone:'', gstin:'' } });
  var h = app.buildInvoiceHTML(b, 'memo');
  ok(h.indexOf('<img src=x onerror=1>') === -1, 'raw tag must not appear');
});

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
