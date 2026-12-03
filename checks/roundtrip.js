// End-to-end proof: fill S with data, run the real export payload builder,
// wipe S, run the real restore assignments, and confirm nothing was lost.
const fs = require('fs');
const path = require('path');
const ROOT = process.argv[2];
const auth = fs.readFileSync(path.join(ROOT, 'js', '05-auth-login.js'), 'utf8');

// a shop with data in every list
const before = {
  products: [{ id: 1, name: 'Gold Ring 22K' }],
  sales: [{ id: 1, grand: 45000 }],
  orders: [{ id: 1, ordNo: 'ORD-1', goldPurity: '18K' }],
  girvi: [{ id: 1, grvNo: 'GRV-1', principal: 20000 }],
  customers: [{ id: 1, name: 'R. Kumar' }],
  purchases: [{ id: 1, billNo: 'PB-1', supplier: 'Mehta Bullion' }],
  suppliers: [{ id: 1, name: 'Mehta Bullion' }],
  karigars: [{ id: 1, name: 'Ramesh', phone: '9000000001' }],
  karigarPayments: [{ id: 1, karigarId: 1, date: '2026-10-27', type: 'cash', amount: 500, note: 'advance' },
    { id: 'kp2', opId: 'op-p2', karigarId: 1, date: '2026-11-11', type: 'cash', amount: 300, note: '', mode: 'UPI', dbPost: true },
    { id: 'kr3', opId: 'op-p3', karigarId: 1, date: '2026-11-11', ts: '2026-11-11T05:00:00.000Z', type: 'reversal', reversesId: 'kp2', reason: 'paid twice', by: 'Owner' }],
  kgJobs: [{ id: 'kj1', jobNo: 'KJ-0001', karigarId: 1, title: 'Test job', kind: 'wastage', wastageBp: 400, status: 'open' }],
  kgLedger: [{ id: 'kl1', opId: 'op1', type: 'ISSUE', jobId: 'kj1', karigarId: 1, mg: 100000, purityKey: '999', permille: 1000, fineMg: 100000 }],
  kgSalary: [{ id: 'ks1', opId: 'op2', type: 'ACCRUAL', karigarId: 1, period: '2026-10', amountPaise: 3000000 }],
  kgPurities: [{ key: 'T920', label: '92 touch', permille: 920, custom: true }],
  kgAgreements: [{ id: 'ka1', opId: 'op3', karigarId: 1, effectiveFrom: '2026-10-01', kind: 'wastage', wastageBp: 400, fixedMg: 2000, labour: null }],
  kgRoutes: [{ category: 'Rings', stages: ['Casting', 'Setting', 'Polish'] }],
  kgParked: [{ id: 'kp1', opId: 'op9', at: '2026-11-05T10:00:00.000Z', why: 'Job is closed - reopen it first', entry: { type: 'ISSUE', opId: 'op9', jobId: 'kj1', karigarId: 1, mg: 5000, fineMg: 5000 } }],
  nextKgJobNo: 2,
  rates: { g24: 7800, g22: 7200 },
  purchaseCfg: { showWastage: false },
  girviCfg: { extraAfterYear: true, extraPoints: 1 },
  waRules: { reminder: true },
  dayBook: {
    opening: { date: '2026-09-01', amount: 5000, ts: '2026-09-01T04:00:00.000Z' },
    entries: [
      { id: 'e1', date: '2026-09-05', dir: 'out', amount: 500, cat: 'rent', note: '', party: { name: 'R. Kumar', phone: '9876543210', customerId: 1 }, kind: 'manual', ts: '2026-09-05T06:00:00.000Z', by: 'Tanish', voided: false, voidReason: '' },
      { id: 'e2', date: '2026-09-06', dir: 'in', amount: 2000, cat: 'adjust', note: 'Correction to 2026-09-01', kind: 'adjust', srcDate: '2026-09-01', ts: '2026-09-06T06:00:00.000Z', by: 'system', voided: false, voidReason: '' }
    ],
    closes: [
      { date: '2026-09-01', opening: 5000, autoIn: 12000, autoOut: 3000, manualIn: 0, manualOut: 0, closing: 14000, counted: 13800, diff: -200, ts: '2026-09-01T14:00:00.000Z', by: 'Tanish',
        restatements: [ { ts: '2026-09-06T06:00:00.000Z', by: 'system', prevIn: 12000, prevOut: 3000, newIn: 14000, newOut: 3000, entryId: 'e2' } ],
        countCorrections: [] }
    ]
  },
  stockMovements: [{ productId: 1, type: 'purchase' }],
  voidedSales: [{ id: 9, invNo: 'INV-009', voidedOn: '2026-12-01', reason: 'wrong customer' }],
  advanceReceipts: [{ id: 'ar1', amount: 5000, orderId: 1 }],
  activityLog: [{ t: 'login' }],
  auditLog: [{ t: 'update' }],
  purchaseAuditLog: [{ t: 'bill' }],
  nextId: 7, nextSaleId: 3, nextInvNo: 12, nextOrdId: 4,
  nextGirviId: 2, nextPurchaseId: 5, nextPurchaseBillNo: 9
};

// --- run the real export payload, verbatim from the source ---
const S = JSON.parse(JSON.stringify(before));
const SAAS = { shop: { id: 'shop_1', name: 'Sri Sai Jewellers' } };
const dataSrc = auth.match(/var payload = \{[\s\S]*?\n {2}\};/)[0];
let payload;
eval(dataSrc.replace('var payload =', 'payload ='));

// --- wipe, as after data loss, then run the real restore assignments ---
for (const k of Object.keys(S)) {
  S[k] = Array.isArray(before[k]) ? [] : (typeof before[k] === 'object' ? null : 0);
}
const d = payload.data;
const restoreSrc = auth
  .match(/var d = parsed\.data;[\s\S]*?normaliseData\(\);/)[0]
  .replace('var d = parsed.data;', '')
  .replace('normaliseData();', '');
eval(restoreSrc);

// --- compare ---
let bad = 0;
for (const k of Object.keys(before)) {
  const a = JSON.stringify(before[k]), b = JSON.stringify(S[k]);
  if (a !== b) { console.log('  LOST  ' + k + ':  ' + a + '  ->  ' + b); bad++; }
}
console.log('backup version: ' + payload.version);
console.log('keys in payload: ' + Object.keys(d).length);
console.log(bad === 0
  ? 'PASS  all ' + Object.keys(before).length + ' shop-data keys survived export -> wipe -> restore'
  : 'FAIL  ' + bad + ' key(s) lost in the round trip');
