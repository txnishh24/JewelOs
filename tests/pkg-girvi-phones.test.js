// Package P8 (Girvi phone clean-up): loan phones are kept as bare 10 digits,
// shown as "98200 33333", searched by digits, and bad numbers are flagged, not deleted.
// Run:  node tests/pkg-girvi-phones.test.js      (exit 1 on any failure). Synthetic data only.
const { loadApp } = require('./harness.js');

var passed = 0, failed = 0, failures = [];
function test(name, fn){
  try{ fn(); passed++; console.log('  ✓ ' + name); }
  catch(e){ failed++; failures.push(name + ': ' + e.message); console.log('  ✗ ' + name + '\n      ' + e.message); }
}
function ok(c, msg){ if(!c) throw new Error(msg || 'assertion failed'); }
function eq(a, b, msg){ if(a !== b) throw new Error((msg || 'not equal') + ': got ' + JSON.stringify(a) + ', want ' + JSON.stringify(b)); }

function fresh(phones){
  var a = loadApp();
  a.S.girvi = phones.map(function(p, i){ return { id: 'g' + i, grvNo: 'GRV-' + i, customer: 'Test ' + i, phone: p, status: 'active' }; });
  return a;
}

test('+91, spaces, leading 0 all become 10 digits', function(){
  var a = fresh(['+91 98200 33333', '09820033333', '98200-33333', '9820033333']);
  eq(a.girviCleanStoredPhones(), 3, 'changed count');
  a.S.girvi.forEach(function(g){ eq(g.phone, '9820033333'); });
});
test('the number as typed is kept the first time, never overwritten', function(){
  var a = fresh(['+91 98200 33333']);
  a.girviCleanStoredPhones();
  eq(a.S.girvi[0].phoneAsTyped, '+91 98200 33333');
  a.girviCleanStoredPhones();
  eq(a.S.girvi[0].phoneAsTyped, '+91 98200 33333', 'second run');
  eq(a.girviCleanStoredPhones(), 0, 'second run changes nothing');
});
test('landline, short and blank numbers are left exactly as they are', function(){
  var a = fresh(['022 2345 6789', '98200', '', null]);
  eq(a.girviCleanStoredPhones(), 0);
  eq(a.S.girvi[0].phone, '022 2345 6789'); eq(a.S.girvi[1].phone, '98200'); eq(a.S.girvi[2].phone, '');
  ok(a.S.girvi[0].phoneAsTyped === undefined, 'nothing recorded for untouched loans');
});
test('cleaned Girvi phone now counts in the customer totals (audit probe W4)', function(){
  var a = fresh(['+91 98200 33333']);
  a.S.girvi[0].principal = 10000;
  a.girviCleanStoredPhones();
  var f = a.calcCustomerFinancials('Test 0', '9820033333');
  ok(f.girviCount >= 1, 'girviCount ' + f.girviCount);
});
test('display: 5+5 split for mobiles, as-typed for others', function(){
  var a = loadApp();
  eq(a.girviPhoneShow('+91 9820033333'), '98200 33333');
  eq(a.girviPhoneShow('022 2345'), '022 2345');
  eq(a.girviPhoneShow(null), '');
});
test('flag note appears only for a number that is not a mobile', function(){
  var a = loadApp();
  ok(a.girviPhoneHtml('9820033333').indexOf('check number') < 0);
  ok(a.girviPhoneHtml('98200').indexOf('check number') > -1);
  ok(a.girviPhoneHtml('').indexOf('No number') > -1);
});
test('search matches by digits and a text search never matches every loan', function(){
  var a = loadApp();
  ok(a.girviPhoneMatches('+91 98200 33333', '98200'));
  ok(a.girviPhoneMatches('9820033333', '98 200'));
  ok(!a.girviPhoneMatches('9820033333', 'ramesh'), 'letters must not match');
  ok(!a.girviPhoneMatches('9820033333', ''), 'empty must not match');
  ok(!a.girviPhoneMatches('9820033333', '55555'));
});

console.log('\n' + passed + ' passed, ' + failed + ' failed');
if(failed){ failures.forEach(function(f){ console.log('  - ' + f); }); process.exit(1); }
