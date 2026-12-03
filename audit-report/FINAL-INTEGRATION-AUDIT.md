# JewelOS — Final integration audit

- **Date:** 3 Dec 2026
- **Code reviewed:** `main` at `cb80675` (batch78 build in the repo; batch77 is live)
- **Type:** read-only. No app code changed, nothing deployed, no migration, no live shop or live backend touched. Synthetic data only.
- **Inputs:** the 13 module reports, read from their draft PR branches (they are not on `main`):

| Module | PR | Report | Module verdict |
|---|---|---|---|
| Multi-tenant | #12 | `MULTI-TENANT-REVIEW.md` | Cond. ready (pilot) / not ready (commercial) |
| Customers | #13 | `CUSTOMERS-REVIEW.md` | **Not ready** |
| Inventory | #14 | `INVENTORY-REVIEW.md` | Cond. ready / not ready |
| Reports | #15 | `REPORTS-REVIEW.md` | Cond. ready / not ready |
| Karigar | #16 | `KARIGAR-REVIEW.md` | Cond. ready / not ready |
| Dashboard | #17 | `DASHBOARD-REVIEW.md` | Cond. ready / not ready |
| Settings | #18 | `SETTINGS-REVIEW.md` | Cond. ready / not ready |
| Girvi | #19 | `GIRVI-REVIEW.md` | Cond. ready / not ready |
| Sales and billing | #20 | `SALES-BILLING-REVIEW.md` | Cond. ready / not ready |
| Orders | #21 | `ORDERS-REVIEW.md` | **Not ready** |
| Day Book | #22 | `DAY-BOOK-REVIEW.md` | **Not ready** |
| Auth and access | #23 | `AUTH-ACCESS-REVIEW.md` | Cond. ready / not ready |
| Backup and restore | #24 | `BACKUP-RESTORE-REVIEW.md` | **Not ready** |

`TO-CLAUDE-CODE-R37.md` is not in the GitHub repo, so R37 was not compared line by line (the module reports note where R37 items are still open).

---

## Plain-words summary (for Tanish)

**Verdict: NOT READY for commercial launch. CONDITIONALLY READY for one trusted pilot shop**, after a short list of fixes and one operational step (daily backup).

What is solid, and was checked again here:

- **One shop cannot see or change another shop's data.** The server picks the shop from the signed login, never from the phone. All 13 audits agree; no cross-shop path was found.
- **The everyday bill is right.** Gold plus silver, discount, GST, Cash plus UPI: correct to the rupee. A double tap does not make two bills. A failed save leaves nothing behind. An old bill does not change when today's gold rate changes.
- **The test suites pass**: 586 regression, 344 + 91 karigar, 94 server, 50 role-check, all SQL tests, all 10 code checks.

What is wrong, in plain words. These are problems **between** modules, which a single-module test cannot see:

1. **The shop has three different answers to "how much cash do I have?"** In one synthetic November (an order advance, two bills, a supplier payment, a karigar salary, rent, one Girvi renewal) the real drawer held **₹1,62,000**. The Day Book said **₹1,12,000**. Reports said cash went **up ₹1,26,310** in the month (₹2,26,310 if you add the opening). Three screens, three numbers, none right. The causes are known (renewal posts a fake ₹53,000 payout; karigar salary on a quiet day drops out of the next opening; Reports ignores purchases, karigar pay and typed rent, and books a December payment into November).
2. **Deleting or voiding a bill breaks five modules at once.** Stock comes back twice if an item was returned, the refund cash-out disappears from a past Day Book day, the month's GST and profit change, a linked order is stuck as "billed" for ever, and its advance is no longer on any bill.
3. **"Advance" has no single owner.** An order advance lives in Orders. On the bill it becomes a number anyone can type, including staff. The customer screen shows neither. So money can be marked "paid" without any rupee in the Day Book.
4. **A customer is matched by the typed name, not by an ID.** "Ramesh" and "Ramesh Patel" with the same phone are two customers. Girvi loans with "+91" in the phone are missing from that person's totals. Order advances are not shown at all.
5. **Restoring an old backup (or "Clear All Data") rewrites the Day Book.** In the probe, removing one ₹50,000 bill from closed days made the app post a ₹50,000 cash-out "correction" on today's Day Book. The cash never left the drawer.
6. **The server does not enforce any role today.** Staff and managers download everything (cost, profit, Girvi, karigar pay) and can save any change, because the role check only writes a log line. Even when switched on, it does not cover Girvi edits, customers, orders, karigar records or the audit trail.
7. **There is no working off-site backup.** The server keeps about one day of old copies. A bad save found after two days cannot be undone.

What this means:

- **Pilot (one trusted shop):** yes, after the 9 "pilot gate" fixes in section 8 and the daily backup running. The owner must be the only person who refunds, deletes bills, renews Girvi and restores backups.
- **Commercial launch (strangers' shops with hired staff):** no. Server role enforcement, a real "void" instead of delete, a customer ID on every bill, one advance ledger, and one cash source for Day Book, Dashboard and Reports are needed first. That is weeks of work, not days.

---

## 1. Overall production readiness verdict

**NOT READY** for commercial production.
**CONDITIONALLY READY** for a single trusted-shop pilot, on the conditions in section 9.

The verdict rests on verified behaviour:

- Every module-level P1 cited in this report was re-checked against `main` at `cb80675` (section 2 lists the spot checks; all held).
- Eight cross-module workflows were traced, five of them by running the real `js/` code through `tests/harness.js` with synthetic data (section 4).
- Passing tests were not counted as evidence of readiness: none of the existing suites covers the failure scenarios below (the module reports list the missing tests).

Four of 13 modules are NOT READY on their own (Customers, Orders, Day Book, Backup). None of the 13 is ready for commercial production. No module has a P0 inside the app; the only P0 is operational (a possibly leaked service-role key, not yet rotated, from the Auth report).

---

## 2. Critical and high-risk findings

### P0

| ID | Finding | Source | Verified here |
|---|---|---|---|
| P0-1 | Possibly leaked Supabase service-role key, not yet rotated. It bypasses every check and reaches every shop. | Auth P0-1, HANDOFF | Not verifiable from the cloud (live project). Retirement is PR 6 plus a dashboard step; old keys stop working end of 2026. |

### P1, cross-module (new in this audit, built from module findings)

| ID | Finding | Modules it spans | Evidence |
|---|---|---|---|
| **I-1** | Day Book, Dashboard/Reports and the real drawer disagree on cash, in normal use, with no staff misbehaviour. | Day Book, Reports, Dashboard, Girvi, Karigar, Purchases | Probe W1, section 4.1 |
| **I-2** | Delete or void of a bill rewrites stock, Day Book history, GST month, order link and advance at once. | Sales, Inventory, Day Book, Reports, Orders | Probe W1b, W2b; `js/03-billing-numbers.js:875-895` |
| **I-3** | Advances have no ledger: order advance, sale "advance already paid", and customer balance are three unconnected numbers. Staff can type an advance. | Orders, Sales, Customers, Day Book, Reports | `js/02:1584`, `js/04:657`, probe W2/W3 |
| **I-4** | Customer identity is the typed name plus phone string, not an ID, in every customer view; Girvi phones are not normalised; order advances are not read. | Customers, Sales, Girvi, Orders, Excel export | Probe W1 (three rows for two people), W4 (+91 loan missing) |
| **I-5** | Restore of an older backup, "Clear All Data" and bill delete all trigger the Day Book restatement sweep, which posts a cash correction for money that never moved. | Backup, Settings, Sales, Day Book | Probe W8b, section 4.8 |
| **I-6** | No server-side role enforcement across any module; staff and read-only download owner-only data. | All (Auth MT-1/MT-2/MT-3, K-1, P1-2 Orders, INV-03, G7, DB-5, S-8, S-9) | `store-proxy/index.ts:66, 350-367, 392-406`; `role-check.ts` |
| **I-7** | No off-site backup; server history ~24 h. Combined with I-6, a bad staff save that does not shrink a list may never be snapshotted. | Backup, Multi-tenant | Backup F1, MT-4; HANDOFF "postponed to launch day" |

### P1, module findings that break a cross-module workflow (confirmed on `main`)

| ID | Finding | Re-checked at |
|---|---|---|
| SB-01 / CU-03 | Refund is capped at bill total, not money received; balance due never falls after a refund. | `js/01-sync-core.js:2603, 2697`; `calcSaleTotals` (`js/02:48-90`) never reads `refunds` |
| SB-02 / CU-11 | "Advance already paid" is a free number, editable by staff. | `js/02:1584` |
| SB-03 / SB-04 | Delete/void restores every item (even returned ones) and removes the bill with its payments and refunds. | `js/03:879-889` |
| G1 | "Full Redemption" closes a loan and releases the item for any amount. | Girvi report, probe output |
| G2 / DB-2 | Girvi renewal clones `disburseMode:'Cash'`, so Day Book C1 posts the whole new principal as cash out. | `js/08-girvi-viewmode.js:1020-1035`, `js/10-daybook.js:231-238` |
| G3 | Financier interest never stops: code reads `closedDate`, every close path writes `closedAt`. | `js/04:1871`, `js/07:639` vs `js/04:1956`, `js/07:2158`, `js/08:855, 1007` |
| G4 / G5 | Late penalty collected but not booked; renewal hides interest income. | Girvi report |
| DB-1 | Karigar salary/payment dates are missing from the opening-balance date list. | `js/10-daybook.js:413-442` (no `kgSalary`, no `karigarPayments`) |
| DB-3 | Typed Day Book debits (rent, salary) are not expenses in P&L or Net Cash. | `js/01:2936` (`group !== 'expense'`), `otherOut` is `group:'manual'` (`js/10:30`) |
| Orders P1-1..P1-4 | Same advance reversible twice; staff can reverse; any status from any status; booked rate and gold deposit never reach the bill. | `js/04-orders-detail.js:226-243` (no "already reversed" check) |
| INV-01..04 | Multi-piece rows bill 0 g, one piece sold twice on one bill, staff Sold/Restore with no bill, refunded lot returns at one piece's weight. | Inventory report |
| CU-01 / CU-02 | Customer grouping by typed name; rename detaches all bills. | `js/03:454`, `js/01:3024-3031` |
| R-1 | GSTR-1 invoice date is malformed on every row. | `js/03:1170-1173` splits a full ISO timestamp on `-` |
| R-2 / R-3 | Reports cash dated by bill, not payment; Net Cash ignores purchases, karigar pay, order advances. | `js/01:2267-2331` |
| S-1 | Owner cannot see or remove staff after signing in again or on another phone. | Settings report; no `list-staff` route in `auth-gateway` |
| F1 (Backup) | No off-site backup running. | HANDOFF WAITING ON TANISH |
| K-1 | No server rule on any karigar key. | `role-check.ts` |
| MT-1..MT-3 / Auth P1-1..P1-3 | Server role check in `log`; rule gaps even in `enforce`; full blob to every role. | `store-proxy/index.ts:66, 392-406, 350-367` |

---

## 3. Cross-module business logic defects

### I-1. Three answers to "how much cash do I have"

Each module computes cash its own way from the same blob:

| Source | Function | What it misses or adds |
|---|---|---|
| Day Book | `dbAutoLines` + `dbOpening` (`js/10`) | Adds renewal as cash out (G2). Drops karigar cash from later openings (DB-1). Correct on purchases, order advances, later payments. |
| Dashboard "Cash Flow" and Reports "Total Collected / Net Cash" | `calcCashFlow` (`js/01:2267`) | Dates later payments and `prevAdvance` by the bill date. Ignores purchases, supplier payments, karigar pay, order advances, typed debits. Counts renewal principal as girvi lent. |
| P&L | `calcMonthProfit` / `calcDayBookExpenses` | Ignores typed debits (DB-3), late penalty (G4), renewal interest (G5). |

The fix is architectural, not a patch per screen: Dashboard and Reports cash should be built from the Day Book lines (`dbDayView` per day), as the Dashboard and Reports audits both recommend. Then only the Day Book has to be right, and DB-1, DB-2, DB-3 fix all three screens at once.

### I-2. Delete/void is the most dangerous button in the app

`_deleteSaleGo` (`js/03-billing-numbers.js:875-895`) is one function that touches five modules and repairs none:

| Module | What happens | Proven |
|---|---|---|
| Inventory | Every item restored, including items already returned through Refund, so one piece becomes two rows. No stock movement logged. Restore capped at `_origQty`. | Probe W1b: 2 sellable rows for 1 chain |
| Day Book | The bill's payments, later payments and refunds vanish from their own past days. On a closed day the sweep posts a correction. | Probe W1b: 6 Nov refund cash-out ₹79,310 → ₹0 |
| Reports / GST | Month revenue, GST and profit change after filing. No credit note. | Reports R-4 |
| Orders | Order stays `delivered` with `billedSaleId` to a missing bill; cannot be billed again. | Probe W2b |
| Customers | Customer's history and balance for that bill disappear. | follows from removal |

Owner can delete any bill on any day; a manager is blocked only on closed days.

### I-3. Advances

- Order advance: `o.ledger`, posted to the Day Book on its date (correct).
- On billing, `convertToSale` copies `ordAdvance(o)` into the free input `s-prev-advance` (`js/04:657`), which stays editable; any role can type any figure with no order (SB-02).
- `prevAdvance` is never a Day Book line (correct, avoids double count), but `calcCashFlow` counts it as collected on the bill date (wrong month when the advance came earlier).
- Customers screen reads neither order advances nor any advance balance (probe W2: `false`).
- Reopening a billed order (Orders P1-3) or reversing twice (P1-1) changes the order ledger after the bill already deducted it.

Result: the same rupee is described in three places that never reconcile, and a typed advance produces a "paid" bill with no cash anywhere.

### I-4. Customer identity

- Sales store `customer` text and `phone`, no `customerId` (`buildSaleObj`).
- `buildCustMap` and `calcCustomerFinancials` group by `name + '_' + phone` string.
- Girvi stores `customerId` but `calcCustomerFinancials` matches on raw phone strings; probe W4: a loan typed `+91 98200 33333` gives `girviCount 0` for customer `9820033333`.
- Probe W1: two real customers (Ramesh, Asha) produced three rows (`Ramesh_…`, `Ramesh Patel_…`, `Asha Mehta_…`).

### I-5. Restatement sweep reacts to records that were removed, not money that moved

The Day Book's sweep (`dbSweepRestatements`, `js/10:880`) is good design for real corrections. But three other modules remove records wholesale: restore of an older backup (Backup F8, Settings S-7), "Clear All Data" (Settings S-6), and bill delete (I-2). Each makes closed days look different, and the sweep then posts a cash correction on today. Probe W8b: four closed days with a ₹50,000 cash bill, the bill then removed as an older restore would do: one `adjust` entry, **₹50,000 cash out, dated today**. A shop owner would read that as cash missing from today's drawer.

### I-6. Karigar work never reaches stock or profit (Workflow 5)

New Karigars screen work (`kgJobs`, `kgLedger`) is read only by the Karigar module, Day Book and backup. `karigarCostOf` (`js/01:1900`) sums only old order-stage `karigarStages`. A finished job is typed into Stock again by hand, with no cost. So a made-to-order piece sells with no making cost in profit (K-2), and metal issued to karigars is not part of stock value.

### I-7. Dates

Most modules use `dbDayKey` (local IST day). These do not:

| Place | Effect |
|---|---|
| GSTR-1 export (`js/03:1170`) | Splits a UTC ISO string: date column malformed; bills 00:00-05:29 IST dated previous day (R-1) |
| Excel / settings CSV (`js/07:116, 221`) | `slice(0,10)` = UTC day (R-9) |
| Girvi renewal `startDate = ts.slice(0,10)` (`js/08:1025`) | Renewal after 18:30 IST dated previous day; if that day is closed, sweep posts a correction (DB-2) |
| Dashboard cash flow `new Date('YYYY-MM-01')` | Drops 00:00-05:30 IST on the 1st (Dashboard P3-2) |
| Insight rule 12 | Compares ISO to day key, never matches (Dashboard P3-1) |

Regression tests themselves assume an IST clock: under UTC 2 of 586 fail (Orders and Backup reports). Run with `TZ=Asia/Kolkata`.

---

## 4. Workflow traces and financial reconciliation results

All probes: real `js/*.js` loaded through `tests/harness.js`, `TZ=Asia/Kolkata`, synthetic data, `saveToCloud` stubbed. Scripts are in scratch, not committed (see section 7).

### 4.1 Workflow 1: Inventory → Sale → Stock → Customer ledger → Day Book → Reports

Synthetic November, every movement in cash, opening ₹1,00,000 on 1 Nov:

| Date | Event | Real drawer effect |
|---|---|---|
| 3 Nov | Order ORD-1 advance | +30,000 |
| 5 Nov | INV-1 ₹79,310, paid 40,000 | +40,000 |
| 10 Nov | Purchase PB-1 paid | −50,000 |
| 12 Nov | Karigar salary (quiet day) | −3,000 |
| 20 Nov | INV-2 ₹1,00,000 from ORD-1, 70,000 now + 30,000 advance | +70,000 |
| 25 Nov | Rent typed as Day Book Debit | −25,000 |
| 28 Nov | Girvi GRV-1 ₹50,000 renewed as GRV-2 ₹53,000 | 0 |
| 2 Dec | INV-1 balance 39,310 paid | (December) +39,310 |

| Figure | Real | App shows | Gap and cause |
|---|---|---|---|
| Cash at close of 30 Nov | **₹1,62,000** | Day Book **₹1,12,000** | −53,000 renewal payout (G2/DB-2); +3,000 karigar salary lost from 13 Nov opening (DB-1: 12 Nov closing 1,17,000, 13 Nov opening 1,20,000) |
| November cash movement | +62,000 | Reports Net Cash **+1,26,310** | +39,310 December payment booked to November (R-2); −53,000 renewal as girvi lent; purchase −50,000, salary −3,000, rent −25,000 not counted (R-3, DB-3); order advance not counted |
| November Total Collected | 1,40,000 (incl. order advance on its date) | **1,79,310** | Dec payment in Nov; advance on bill date |
| December Total Collected (to date) | 39,310 | Reports **0**; Day Book 2 Dec **39,310** | R-2 |
| November expenses | 25,000 | P&L **0** | DB-3 |
| November revenue (bills) | 1,79,310 | P&L 1,79,310 | Correct |
| Customer rows | 2 people | **3 rows** (`Ramesh`, `Ramesh Patel`, `Asha Mehta`) | CU-01 |
| Order advance on customer screen | ₹30,000 held until billed | not shown | CU-11, Orders P2-4 |

Stock deduction itself is correct for qty-1 items (Sales probe S1). Multi-piece rows are not (INV-01..04).

### 4.1b Refund and delete (same workflow, after-sale path)

| Step | Result |
|---|---|
| Unpaid bill ₹79,310, full cash refund next day | Bill balance still **₹79,310**; Day Book 6 Nov cash out **₹79,310** (SB-01) |
| Owner then deletes the bill | **2** sellable stock rows for 1 physical chain (original + `RET-`); 6 Nov refund cash-out becomes **₹0** (SB-03, SB-04) |

### 4.2 Workflow 2: Quotation → Order → Advance → Delivery → Sale

- There is no quotation document; an order's `quote` is the nearest thing (Sales report).
- Happy path is right: advance posted once on its date; `billedSaleId` blocks a second bill; failed save rolls back (Orders report).
- Breaks: booked rate (`finalRate`) and gold deposit never reach the bill (Orders P1-4 / SB-06); status buttons allow `delivered` with no bill (P1-3); double reversal (P1-1).
- Probe W2b: bill voided → order still `delivered`, `billedSaleId: s5`, bill gone, ₹20,000 advance held by an order that can no longer be billed.

### 4.3 Workflow 3: Customer advance → Bill adjustment → Balance due

- No customer advance ledger exists. The bill's `prevAdvance` is a typed number (SB-02), reduces `bal`, posts no Day Book line, and is not checked against any stored advance.
- Overpayment and old gold above the bill total are recorded nowhere (SB-05).
- Refund does not reduce balance due (SB-01).
- Verdict: balance due reconciles at bill creation only. After any refund, typed advance or overpayment it does not.

### 4.4 Workflow 4: Girvi entry → Interest → Payment → Release → Ledger

- Interest engine (`girviLedgerState`) is sound and tested (52 tests); interest before principal, top-ups, waivers handled.
- Breaks between Girvi and other modules: renewal → Day Book phantom payout and Reports girvi-lent (G2); penalty → collected in Day Book, absent from P&L (G4); renewal interest → absent from P&L (G5); closed loan → financier still accrues (G3); archived loan → still in Reports, Day Book and P&L but not Dashboard (R-5, DB-11); Full Redemption for any amount (G1).
- Customer link: `+91`/spaced phones drop out of customer totals (probe W4).

### 4.5 Workflow 5: Karigar gold issue → Manufacturing → Gold return → Inventory

- Karigar maths verified correct in the module audit (mg and paise integers; 10.000 g − 9.369 g credited = 0.631 g open).
- The workflow stops at "gold return": no hand-off from a closed job to a Stock item, no cost snapshot, so profit on the sold piece omits karigar labour and wastage (I-6, K-2). Silver missing from karigar reports (K-5).
- Cash side: karigar salary reaches the Day Book on its day but not the next day's opening when nothing else moved (DB-1, reproduced in 4.1).
- No server rule on any karigar key (K-1).

### 4.6 Workflow 6: Settings / rate change → New bill → Historical reports

- Rate lock holds: probe W6, old bill ₹74,160 before and after 22K moved 7,200 → 9,000. New bills take the new rate.
- Seller details are not snapshotted: no `sellerGstin` on the sale (probe W6 `false`). Old bills and past GSTR-1 exports reprint with today's name and GSTIN; clearing the GSTIN reprints GST bills as "Memo Bill" (S-4).
- Restoring an older backup brings back old rates silently (Backup F6).
- Shop profile changes do not reach other logged-in phones until re-login (S-5).
- Bill delete changes historical months (R-4, I-2).

### 4.7 Workflow 7: Shop login → Tenant identity → Database access → Logout

Read from code; not run against the live backend.

| Step | Result |
|---|---|
| Login | PBKDF2 100k, server throttle per email and device, HMAC session token 6 h. Sound. |
| Tenant identity | `store-proxy` `resolveTenant` reads the live user record; client cannot name a shop. Sound. |
| Database access | RLS default-deny, anon revoked, all RPCs closed to PUBLIC; SQL tests pass. Sound for cross-shop. |
| Role inside shop | `ROLE_CHECK_MODE` defaults to `log` (`store-proxy/index.ts:66`); check skipped on version mismatch and fails open on error (`:392-406`). GET returns full blob to every role (`:350-367`). **Not a boundary.** |
| Device PIN | Per shop, not per user: staff knowing the counter PIN resumes an owner session (Auth P2-1). |
| Logout | Clears local data, outbox, PIN, pool. Token is not revoked server-side; valid up to 6 h (Auth P2-4). |
| Staff removal | Works on the server, but owner cannot see staff after re-login (S-1). |

### 4.8 Workflow 8: Backup → Wipe (isolated) → Restore → Reconciliation

- `checks/roundtrip.js`: PASS, 33 of 33 shop-data keys survive export → wipe → restore. `backup-check`: 34 exported, 34 restored.
- Probe W8: 250 activity and 250 audit entries → backup holds **100** of each (Backup F5). Restore replaces, so history is lost.
- Backup carries `shopId`; restore never reads it (Backup F2).
- Malformed file can half-apply in memory and be saved by the next bill (Backup F3, Settings S-7).
- Probe W8b (I-5): removing a bill that sat on closed days (what an older restore, Clear All Data, or delete does) made the Day Book post **₹50,000 cash out on today**.
- Off-site backup not running; server history ~24 h (F1). Manual SQL restore recipe breaks on apostrophes and was never rehearsed (F7).

Reconciliation verdict: a clean, current backup restores exactly. An older, partial or foreign file does not, and its side effects reach the Day Book and invoice numbers.

---

## 5. Data integrity results

| Check | Result |
|---|---|
| Duplicate transactions | Bill double tap: blocked. Day Book Add Entry double tap: **duplicates** (DB-7). Order advance: **reversible twice** (Orders P1-1). One piece twice on one bill: **allowed** (INV-02). Offline replay: **can oversell** (SB-08, INV-09; fix only on unmerged `claude/phase0-remediation`). |
| Missing transactions | Late penalty income (G4), renewal interest (G5), excess old gold / overpayment (SB-05), typed advance cash (SB-02), refund on delete (SB-04). |
| Incorrect balances | Customer after refund (SB-01), customer split by name (CU-01), Day Book opening after karigar day (DB-1), financier owed (G3), multi-piece stock weight (INV-04/05/06). |
| Inconsistent calculations | Three cash figures (I-1); three revenue figures on one Reports page (R-7); dashboard sales not net of refunds (Dashboard P2-3). |
| Race conditions | Whole-blob compare-and-swap on `_v` prevents silent overwrite; loser reloads. Restore during another phone's save says "Restored locally" when it was discarded (Backup F4). Two-phone races not run end to end. |
| Broken references | Order → deleted bill (I-2); purchases → deleted products after Clear All (S-6, filtered on read); jobs → deleted orders after Clear All (K-7). |
| Date handling | See I-7. |
| Data loss on edit/cancel | Delete removes payment and refund history (I-2); Edit Bill rewrites payments in place on the original date (SB-09); Girvi principal/start-date edit rewrites history (G8). |
| Backup/restore | See 4.8. |

---

## 6. Security and tenant-isolation results

| Area | Result |
|---|---|
| Cross-shop read | **None found** (Auth, Multi-tenant, every module). |
| Cross-shop write | **None found** through `store-proxy`. One narrow cross-tenant loss path: shared `auth_store` arrays and the unused `razorpay-webhook` writing without compare-and-swap (MT-6, MT-7). |
| Platform availability | One tenant can bloat the shared `auth_store` rows (no staff cap, no field length caps); signup open and unthrottled (MT-5, MT-6, Auth P2-3). |
| Role enforcement inside a shop | **Not enforced.** `log` mode. Rule gaps even under `enforce`: Girvi fields, customers, orders, purchases, karigar keys, `auditLog`/`activityLog` (MT-2, probe in Multi-tenant report: 9 of 10 staff changes allowed). |
| Data exposure inside a shop | Every role downloads cost, profit, Girvi, purchases, karigar pay, customer PII (MT-3). Screen-level leaks on top: Dashboard pending balances and girvi due to staff (Dashboard P2-4), Reports girvi and aging to read-only (R-6), financier lines in Day Book to staff (DB-4), financier on Girvi detail to manager (G6). |
| Audit trail | Rewritable by any saving role (S-8, MT-2); cut to 100 on restore (F5). |
| Session | Not revocable server-side (Auth P2-4); PIN shared per shop (P2-1); `mustResetPassword` checked only in browser (P3-1). |
| Operational | Service-role key possibly leaked, not rotated (P0-1). No off-site backup (F1). No password recovery until mail secrets are set (Auth P2-2). |

---

## 7. Test results

Run in this cloud container on `main` `cb80675`, `TZ=Asia/Kolkata`, after `npm ci` in the root and `checks/`. `check.bat` is Windows-only, so its steps were run one by one.

| Command | Result |
|---|---|
| `node --check js/*.js` (13 files) | all clean |
| `node tests/regression.test.js` | **586 passed, 0 failed** |
| `node tests/karigar-v2.test.js` | **344 passed, 0 failed** |
| `node tests/karigar-ledger-client.test.js` | **91 passed, 0 failed** |
| `node tests/edge-functions.test.js` (with `SUCRASE_PATH`) | **94 passed, 0 failed** |
| `node tests/role-check.test.mjs` | **50 passed, 0 failed** (1131 replay flows, 2543 fuzz ops) |
| `tests/sql-auth-store-cas`, `sql-inv-counter-floor`, `sql-kg-ledger`, `sql-login-throttle`, `sql-rls-auto-enable`, `sql-store-history` | all exit 0, all passed |
| `node tools/backup-store.test.js` | All backup-store tests passed |
| `checks/` scope, handlers, ids, css, loadorder, unquoted-args, unescaped-ids | exit 0; only the known lists (`#girvi-cp`, print `onload`, `kg2Q` args) |
| `checks/backup-check.js` | OK (every exported key restored, no orphans) |
| `checks/roundtrip.js` | PASS, 33 of 33 keys |
| `checks/making-basis.js` | ALL CHECKS PASSED |
| Integration probe W1-W8 (scratch, synthetic) | Results in section 4; every "app shows" figure above is probe output |
| Restore-sweep probe W8b (scratch, synthetic) | 4 days closed OK; 1 adjust entry, out ₹50,000, dated today |
| `npm run test:e2e` | **NOT RUN.** Needs the live backend and the e2e login (`.env.test`), which a cloud thread cannot reach. Must run on Tanish's PC before any deploy. |

What the green suites do and do not prove: they prove the rules that exist behave as written. None of them covers the scenarios in sections 3 and 4; the module reports list over 60 missing tests between them.

---

## 8. Prioritised remediation roadmap

Effort is a rough guide for a Claude Code thread. Items marked **(Tanish)** need his explicit word under the hard rules (deploy, `store-proxy`/`auth-gateway` change, env change, migration).

### Stage 0. Operational, before any real shop bills (days, mostly Tanish)

1. Finish service-role key retirement (PR 6 + dashboard step). **(Tanish)**
2. Run `tools/backup-store.js` daily with a second copy; rehearse one restore on a scratch row. Consider the Supabase paid plan (daily backups, PITR). **(Tanish)**
3. Set mail secrets so password reset works, or write the manual recovery steps. **(Tanish)**

### Stage 1. Pilot gate: small client fixes (about 1 week, one PR each or batched)

| # | Fix | Closes |
|---|---|---|
| 1 | Renewal posts no cash: clear `disburseMode` on the clone, use `dbDayKey` for `startDate`; post interest-settled entry on the old loan | G2, DB-2, G5, part of I-1 |
| 2 | Add `kgSalary` and `karigarPayments` dates to `dbMovementDatesInRange` (better: one shared source list with `dbAutoLines`) | DB-1 |
| 3 | Typed Day Book debit counts as expense unless flagged "not an expense" (decision already made, R37) | DB-3 |
| 4 | Full Redemption short-pay: refuse or record a waiver | G1 |
| 5 | Financier accrual reads `closedAt` | G3 |
| 6 | Refund capped at money received; refund reduces balance due | SB-01, CU-03 |
| 7 | Refuse delete/void on a bill with any refund or return; unlink the order on delete | SB-03, Orders P2-2 |
| 8 | Order Reverse: refuse an already-reversed payment; status buttons follow allowed transitions | Orders P1-1, P1-3 |
| 9 | GSTR-1 date from `dbDayKey` | R-1 |

Plus pilot habits until Stage 2: owner-only for refunds, deletes, renewals, restores; one product row per physical piece (INV-01..04); type booked rate by hand on the bill (P1-4).

### Stage 2. Commercial gate: data model (2-4 weeks)

| # | Change | Closes |
|---|---|---|
| 10 | **Void instead of delete**: keep the bill, mark cancelled, post reversals on the void date, log stock movements, unlink order | I-2, SB-04, R-4 |
| 11 | **One cash source**: Dashboard and Reports cash built from Day Book lines | I-1, R-2, R-3, Dashboard P2-1/P2-2 |
| 12 | **`customerId` on every sale** (record, offline replay, Edit Bill), backfill by normalised phone, group by id; normalise Girvi phones | I-4, CU-01/02/04/05/10 |
| 13 | **Advance ledger**: bill advance only from a linked order or recorded receipt; staff cannot type it; customer screen shows open advances | I-3, SB-02, CU-11, Orders P2-4 |
| 14 | Order Final Rate and gold deposit carried to the bill | Orders P1-4, SB-06 |
| 15 | Multi-piece stock: per-piece pre-fill, net weight kept in step, refund rows per piece, sum qty per pid | INV-01..06 |
| 16 | Restore validates every key and `shopId`, builds in a copy, merges logs, keeps current rates, downloads a safety copy first; sweep does not post corrections caused by a restore or clear | I-5, Backup F2-F6, S-6, S-7 |
| 17 | Seller details snapshot on each sale | S-4 |
| 18 | Karigar closed job → "Add to stock" with cost snapshot | I-6, K-2 |

### Stage 3. Commercial gate: server enforcement (2-3 weeks, mostly Tanish's deploys)

| # | Change | Closes |
|---|---|---|
| 19 | `role-check.ts` allow-list per top-level key for non-owners: append-only `auditLog`, `activityLog`, `stockMovements`, `kgLedger`, `kgSalary`; owner-only purchases, karigars, Girvi principal/rate/status, order reversals and status; refuse fail-open on read error. Then `ROLE_CHECK_MODE=enforce`. **(Tanish)** | I-6, MT-1, MT-2, K-1, Orders P1-2, INV-03, G7, S-8, S-9, DB-5 |
| 20 | `list-staff` route in `auth-gateway`; server sign-out bumps `sessionVersion`; PIN per user | S-1, Auth P2-1, P2-4 **(Tanish)** |
| 21 | Signup throttle or invite-only; staff cap and field length caps; undeploy `razorpay-webhook` | MT-5, MT-6, MT-7 **(Tanish)** |
| 22 | Strip owner-only keys on non-owner GET (Phase 2 of `ROLE-CHECK-DESIGN.md`), or tell shops plainly that staff logins are trusted | MT-3 |

### Stage 4. Polish before scale

Dashboard staff leaks and per-section error handling (P2-4, P2-5), Reports revenue definitions and labels (R-5..R-8), Day Book print/WhatsApp labels and owner-only financier lines (DB-4..DB-6), Settings false digest promises (S-2, S-3), bulk stock import (INV-11), dashboard speed on large shops (P3-11), and the 60+ missing tests listed in the module reports. Re-run this integration audit after Stage 3.

---

## 9. Pilot readiness

**CONDITIONALLY READY** for one trusted pilot shop when all of these hold:

1. Stage 0 items 1 and 2 are done (key retired, daily backup running and rehearsed once).
2. Stage 1 fixes 1-9 are merged, deployed by Tanish, and `npm run test:e2e` has passed on his PC.
3. The owner is the only login, or staff are family and fully trusted.
4. The owner alone does refunds, bill deletes, Girvi renewals and backup restores, and never restores a file from another shop or an older date.
5. Multi-piece stock is entered as one row per piece; booked gold rates are typed on the bill by hand.
6. The owner is told: the Day Book is the cash truth; ignore Dashboard and Reports "Net Cash" and "Total Collected" until Stage 2 item 11; do not upload GSTR-1 until fix 9 is live; email digest and daily alert do not work yet.

Without items 1 and 2, even a pilot is not safe: a single bad save noticed after a day cannot be undone.

---

## 10. Commercial launch readiness

**NOT READY.**

Before selling to shops whose staff Tanish does not know:

- Stages 0-3 complete (server enforcement switched on, void instead of delete, one cash source, customer IDs, advance ledger, restore validation, off-site backups on a paid plan or proven schedule).
- Every P1 in section 2 closed with a regression test that reproduces it.
- `npm run test:e2e` green against the e2e shop, plus a real-phone check at 360 px and 390 px.
- This integration audit re-run against the new build, with the section 4.1 reconciliation showing Day Book, Dashboard, Reports and the drawer agreeing to the rupee.
- A CA has confirmed GST treatment of cancelled invoices, invoice-number gaps (SB-10) and the GSTR-1 format.

Honest framing for sales material until then: "Staff logins are for trusted staff. Owner-only screens are hidden on staff phones, but not yet locked on the server."

---

## Unverified areas

- Live settings: actual `ROLE_CHECK_MODE`, deployed function versions, whether the leaked key is live, live RLS. Cowork can read these.
- `npm run test:e2e` (no backend from the cloud).
- Real phones; two phones saving at once; a save that times out but lands.
- `claude/phase0-remediation` branch (restore tool, offline oversell fix, migrations 016/017): not on GitHub, not reviewed.
- `TO-CLAUDE-CODE-R37.md`: not in the repo.
- Workflow 7 was traced by reading code and relying on the Auth and Multi-tenant reports' SQL and edge-function tests, not by calling live endpoints.
- Probe W8b simulates an older restore by removing the bill from `S.sales`; it does not run `processBackupFile` end to end.

## Files and functions reviewed in this pass

`supabase/functions/store-proxy/index.ts` (64-67, 348-407), `role-check.ts` (26-28 and key list); `js/01-sync-core.js` (`_submitRefund`, `openRefundModal` 2598-2700, `karigarCostOf` 1900, `calcCashFlow` 2267-2340, `calcDayBookExpenses`, `calcMonthProfit`, `calcCustomerFinancials` 3024); `js/02-ui-inactivity-modals.js` (`calcSaleTotals` 48-90); `js/03-billing-numbers.js` (`buildCustMap` 451, `_deleteSaleGo` 875-895, `_doGSTR1Export` 1139-1177); `js/04-orders-detail.js` (`reversePayment` 226-243, `ordAdvance` 691, financier accrual 1868-1876, close paths); `js/05-auth-login.js` (`buildBackupPayload`, `processBackupFile` 1382-1386); `js/07-settings-plans.js` (639, 2158); `js/08-girvi-viewmode.js` (`confirmGirviRenewal` 1019-1036); `js/10-daybook.js` (`dbAutoLines` 129-335, `dbMovementDatesInRange` 413-442, `dbOpening` 455, `dbDayView` 483, `dbCloseDay` 779, `dbSweepRestatements` 880). Plus all 13 module reports in full.
