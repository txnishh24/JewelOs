# Karigar / manufacturing module: audit (2 Dec 2026)

Read-only audit of `main` at `cb80675` (batch78 build). No app code changed. Nothing deployed, migrated or pushed to `main`.
Auditor: Claude Code (cloud thread). Synthetic data only. No live backend, no shop data, no secrets read.

## Plain-words summary (for Tanish)

- The karigar maths is careful and well tested. Gold and silver are kept in whole milligrams, money in whole paise, and touch + wastage points work the way a jeweller expects. I could not find a calculation that loses or invents gold.
- The real weakness is not the maths. It is that only the app on the phone enforces the rules. The server accepts any change to the karigar records from any signed-in user. A manager's phone also holds every salary and payment amount, even though the screen hides them.
- Work done through the new Karigars screen never reaches product cost or profit. A piece made on a karigar job shows no making cost in Reports.
- Fine for a trusted pilot shop run by its owner. Not ready to sell as "tamper-proof karigar accounts" until the server checks karigar writes.

**Verdict: CONDITIONALLY READY.** Safe for a trusted-shop pilot (owner plus trusted staff). Not safe for commercial production where staff or managers are not trusted, until finding K-1 is fixed.

## Executive verdict

| | |
|---|---|
| Calculation correctness | Good. No confirmed money or metal arithmetic defect. |
| Data integrity (honest users) | Good. Append-only ledger, reversals, op-id idempotency, rollback on failed save, tested. |
| Data integrity (dishonest user) | Weak. No server rule on any karigar key (K-1). |
| Privacy between roles | Weak. Rupee figures are hidden on screen only (K-1). |
| Business coverage | Gaps: no link to stock cost/profit (K-2), silver missing from reports (K-5). |
| Tests | 344 karigar-v2 + 91 ledger-client unit tests pass. No end-to-end test of the Karigars screens (K-8). |

## Scope and architecture

- **Client:** `js/11-karigar.js` (3,824 lines: logic lines 1-1980, screens 1981-3824) and `js/12-karigar-data.js` (428 lines: server-ledger client, outbox, migration; idle while `kgLedgerOn` is off).
- **Old system still live alongside:** order-stage karigar work (`karigarStages` on order/sale items, `S.karigarPayments`), derived in `js/01-sync-core.js:1900-2090` (`karigarCostOf`, `karigarMetalHeld`, `karigarOwed`). The new screen pays this old work through `kg3PayOrderSaveNow` (`js/11-karigar.js:3428`).
- **Storage:** the shop's one JSON blob: `karigars, kgJobs, kgLedger, kgSalary, kgPurities, kgAgreements, kgRoutes, kgParked, nextKgJobNo, karigarPayments`. Saved by `saveToCloud` (compare-and-swap on `_v`) through `store-proxy`.
- **Server ledger:** migrations 010-012 (`kg_journal`, immutable by trigger) and `store-proxy` actions exist, but the flag `kgLedgerOn` is OFF everywhere, and points-model jobs refuse it (`js/11-karigar.js:254-258`, `js/12-karigar-data.js:288`). So today every karigar record lives only in the blob.
- **Data flow:** form (`kgForm`) -> builder (`kgBuildIssue` / `kgBuildReceipt` / `kgBuildScrap`, `js/11:1440-1490`) -> validator (`kgValidateEntry` / `kgValidateV3` / `kgValidateKarigarLevel`, `js/11:574-1440`) -> `kgTxn` (`js/11:712`: per-key lock, push, `saveToCloud`, undo on failure) -> blob -> derived views on read (`kgKarigarJobFine`, `kgMetalAccount`, `kgStatementRange`, `kgReport`). Day Book reads `S.kgSalary` and `S.karigarPayments` (`js/10-daybook.js:293-330`).

## Findings

### P0
None found.

### P1

**K-1. Karigar records have no server-side protection; "owner-only" rupee data sits in every role's browser.** (Security; confirmed by code read and a synthetic run; pre-existing, same class as review R4 of 3 Nov and the R37 role leaks.)
- `supabase/functions/store-proxy/role-check.ts` has no rule for any karigar key. The only karigar entry is `kgLedgerOn` in `PROTECTED_KEYS` (line 38). And `ROLE_CHECK_MODE` is still `log`, so even existing rules only log.
- Every rule that makes the ledger trustworthy is client-only: "append-only, never edited" (comment `js/11:7-9`), owner-only ADJUST/APPROVAL/loss acceptance (`js/11:617-628`, `1882`), owner-only salary register (`js/11:666`), owner-only payments (`js/11:3434`).
- Failure scenario: a manager or staff session sends its own PUT of the blob (browser console or a copied request) with an edited `kgLedger` (an ISSUE deleted, a RECEIPT weight raised) or `kgSalary` (an ADVANCE removed). The server stores it. No REVERSAL row, no audit line survives, and the karigar's balance changes silently.
- Privacy: `kgSalaryBalance` returns 0 for a non-owner (`js/11:559`), but the full `S.kgSalary` and `S.karigarPayments` arrays are loaded into the manager's browser. Synthetic run: as manager, `kgSalaryBalance(k).payable` = 0 while `S.kgSalary.length` = 2 (the ₹4,000 loss bill and ₹490 labour were readable).
- Fix (not implemented): add karigar rules to `role-check.ts` (existing `kgLedger`/`kgSalary`/`karigarPayments` rows may not change or disappear for any role; only new rows; staff may not add any; manager may not add salary, payment, ADJUST, APPROVAL or owner-approved LOSS). Then move to `enforce` per the existing plan. Full privacy needs a per-role blob or the server ledger; that is the known one-blob limit.

### P2

**K-2. New-system karigar work never reaches stock cost or profit.** (Business logic; confirmed by code read.)
- `karigarCostOf` (`js/01-sync-core.js:1900`) sums only old `karigarStages`. Nothing outside `js/11`/`js/12` reads `kgJobs`, `kgLedger` labour or wastage, except backup, sync and the empty-shop check (`js/06-inventory-stock.js:995`).
- Scenario (synthetic run): job KJ-0001, 10 g 999 issued, 2 bangles back at 9.8 g net 91.6 touch, 4 points, ₹50/g labour. Close posts ₹490 `JOB_LABOUR` and 0.392 g wastage allowed. When these bangles are added to Stock and sold, the bill's profit shows no karigar cost.
- Also: no hand-off from a finished job to a Stock item (piece weight and purity are typed again by hand).
- Fix: owner-confirmed "Add to stock" from a closed job that copies net weight, touch and a cost snapshot (labour + wastage at the day's rate) onto the product.

**K-3. Blob-size warning ignores all karigar data.** (Data integrity risk; confirmed by code read; limit itself unverified.)
- `saveToCloud` size check (`js/01-sync-core.js:254-260`) counts products, sales, girvi, orders, customers, stock movements and logs only.
- Measured entry sizes (synthetic): ISSUE 327 bytes, RECEIPT 507, LOSS 394, REVERSAL 346. A workshop posting 40 entries a day adds about 6 MB a year with no warning.
- `store-proxy` has no explicit body cap I could find, so the real failure point (Edge Function request limit or row size) is unverified.
- Fix: add the `kg*` arrays and `karigarPayments` to the size estimate; long term, the server ledger.

**K-4. Two karigar systems run side by side with different units.** (Business logic / maintainability; confirmed.)
- Old: rupees and grams as floats (`karigarPayments.amount`, `karigarOwed` in `js/01:2059-2085`). New: integer paise and mg. `kgOrderWork` (`js/11:1696`) rounds to bridge them.
- A karigar can hold metal in both systems; the profile shows them separately (by design, `js/11:1694`), but nothing totals what the shop has out with him across both.
- Fix: decide a cut-over date; stop new order-stage work, keep old records read-only.

### P3

**K-5. Silver is missing from the monthly Reports.** `kgReport` drops every non-gold entry except silver scrap totals (`js/11:317`); "Gold still with karigars" lists gold jobs only. An owner-approved silver loss appears on the karigar's statement but in no report. Fix: a metal switch on Reports.

**K-6. "Export all data" (Excel) has no karigar sheets.** `exportSheetsData` (`js/07-settings-plans.js:206-295`) exports sales, stock, purchases, orders, girvi, Day Book; no karigar ledger, salary or payments. The JSON backup does include them (`roundtrip` check passes). An owner leaving JewelOS gets no readable karigar history.

**K-7. "Clear ALL data" leaves old-system karigar payments without their work.** `clearDemoData` (`js/06-inventory-stock.js:1144-1165`) empties `S.orders` and `S.sales` (where old `karigarStages` live) but keeps `S.karigarPayments`, `kgJobs` and `kgLedger`. After a clear, `karigarOwed` subtracts payments from zero work, so a paid karigar shows as owing the shop; jobs keep `orderRef` to deleted orders. Owner-only and backup-first, so low risk. Not run, code read only.

**K-8. Manager can reverse any earlier-day metal entry a manager made on a points job, with no age limit.** `js/11-karigar.js:650`. Deliberate rule (comment at 649), reason and audit line required, owner entries protected. Synthetic run confirms: owner's old issue refused, manager's old issue reversed. Policy question for Tanish: cap it (for example 7 days), or leave it.

**K-9. Doc mismatch on karigar names.** `CLAUDE.md` map says "karigar names are owner-only". Code shows names to managers on the Karigars tab and hides them only in the Day Book (`js/10-daybook.js:303`, `dbSeesKarigarNames`). The coordinator's record says this was decided (names visible to a manager, needed to assign work). Fix the doc line, not the code.

**K-10. Karigar entries need internet.** `kgTxn` rolls back on any failed save (`js/11:712-730`), unlike offline billing. Safe (nothing half-saved), but a workshop with weak signal cannot record an issue. Product decision.

## Business logic checks (jewellery-specific)

| Check | Result |
|---|---|
| Weight units | Integer mg everywhere; parse refuses commas, >3 decimals, zero, >100 kg (`js/11:39-56`). |
| Gross / stone / net | Net = gross - stones, stone in g or carats (1 ct = 0.2 g); refused when stone >= gross (`js/11:102-115`, `1449-1478`). |
| Purity | 0.01% units; typed 50.00-99.99; 999 chip = 100% (owner rule); unusual touch asks first (`js/11:78-97`, `1205-1222`). Old jobs keep permille. |
| Touch + wastage points | Credit = net x (measured touch + points), capped at 100% and at what he holds (`js/11:123-132`). Verified: 9.8 g @ 91.6 + 4 pts = 9.369 g credit, 0.631 g left open. |
| Fine gold vs money | Separate balances; nothing adds gold, silver and rupees together. |
| Labour | Rate x net weight, rounded once per receipt, posted at close, reversed on reopen (`js/11:924-945`, `1018-1044`). Verified ₹490 on 9.8 g at ₹50/g. |
| Loss | Manager proposes, owner approves; cash loss bill becomes a rupee deduction; settle at close is owner-only. Verified manager refused. |
| Historical stability | Statements and reports put reversals on their own day, so a printed past range never changes. Terms frozen on a job once metal moves. |
| Duplicates | One op-id = one row (`kgOnce`, opId scan, `kgNormalise` drops repeats on load). Tested. |
| Concurrency | Compare-and-swap save; a conflict rolls back and reloads. Two-phone race not tested here. |

## Financial / metal reconciliation (synthetic, owner, points job)

| Step | Fine with karigar | Rupees (you owe him) | Job state |
|---|---|---|---|
| Issue 10.000 g @ 999 (100%) | 10.000 g | ₹0 | open |
| Receipt 2 bangles, 9.800 g net @ 91.60, +4 pts | 0.631 g (8.977 g real fine + 0.392 g wastage credited) | ₹0 | open |
| Close, settle "loss with cash bill ₹4,000" | 0.000 g | -₹3,510 (₹490 labour - ₹4,000 bill: he owes the shop) | closed |

All three lines reconcile: 10.000 - 9.369 = 0.631; 490 - 4,000 = -3,510.

## Comparison with earlier reviews

- **R4 (3 Nov architecture audit), "blob roles are not enforced":** still open. Now K-1.
- **R2, "old device erases new keys":** guard exists (`MIN_CLIENT_BUILD`), still off. Not re-tested.
- **R3, "seven-place key list":** `roundtrip` passes 33/33 keys; `backup-check` clean. Holding.
- **251st entry, "ledger cannot be switched on while points jobs exist":** confirmed still true (`js/11:254-258`).
- **R37 (21 Nov), karigar-related items:** Day Book folding of karigar lines for staff, and names hidden from managers in the Day Book: confirmed in place (`js/10-daybook.js:303`, `337-343`). `exportSheetsData` and `buildBackupPayload` leaks: fixed at every caller (`exportAllExcel` uses `ownerGate`, `js/07:299`; `exportFullBackup` checks `isOwner`, `js/05:1284`; `clearDemoData` uses `ownerGate`, `js/06:1145`). The raw data still sits in the browser (K-1).
- The `TO-CLAUDE-CODE-R37.md` file is on Tanish's PC only, not in the repo. I compared against the R37 summary in the project's uploaded context, not the file itself.
- **New in this audit:** K-2 (no cost link, newly measured), K-3, K-5, K-6, K-7, K-8 (as a policy question), K-9.

## Missing tests

- No e2e test drives the Karigars screens (only an old order-stage assign test in `tests/e2e/batch77-features.spec.js`).
- No test that a manager or staff PUT editing `kgLedger` / `kgSalary` is refused by `role-check.ts` (there is no rule to test).
- No test for silver in `kgReport`.
- No test of the size estimate including karigar data.

## Files and functions reviewed

`js/11-karigar.js` lines 1-1980 in full (parsing, purity, balances, validators, `kgTxn`, jobs, agreements, salary, points model, carry, transfer, refining, close settlement), plus `kgForm`, `kg2Money`, `kg2Accrue`, `kg2ReportsHtml`, `kg3PayOrder*`, `kgAddKarigar*`. `js/12-karigar-data.js` flag and outbox keys. `js/10-daybook.js:290-355`. `js/01-sync-core.js:239-300`, `570-610`, `1900-2090`. `js/05-auth-login.js:1283-1300`. `js/06-inventory-stock.js:1144-1165`. `js/07-settings-plans.js:206-310`. `supabase/functions/store-proxy/role-check.ts` (key list and rule index). Docs: `HANDOFF.md`, `docs/KARIGAR-2-ARCHITECTURE-AUDIT.md`, `docs/KARIGAR-2-LEDGER-ROLLOUT.md`, `skills/jewelos-dev.md`.

## Unverified areas

- Screens (`js/11:1981-3824`) were read in part, not clicked through. No phone check.
- `npm run test:e2e`: not run (cloud thread cannot reach the backend; no test env file).
- `tests/edge-functions.test.js`: did not run, `sucrase` is not installed here.
- Two phones saving at once; a save that times out but lands.
- The real request-size limit behind K-3.
- Server ledger path (`kgLedgerOn` on): code read only; it is off everywhere.

## Test commands and actual results (TZ=Asia/Kolkata, Linux, not `check.bat` itself)

| Command | Result |
|---|---|
| `node --check js/*.js` | all clean |
| `node tests/regression.test.js` | 586 passed, 0 failed |
| `node tests/karigar-v2.test.js` | 344 passed, 0 failed |
| `node tests/karigar-ledger-client.test.js` | 91 passed, 0 failed |
| `node tests/edge-functions.test.js` | DID NOT RUN (needs `sucrase`) |
| `node tests/sql-kg-ledger.test.mjs` | all passed |
| `node tests/sql-store-history.test.mjs` | all passed |
| `node tests/role-check.test.mjs` | 50 passed, 0 failed |
| `checks/` (scope, handlers, css, ids, loadorder, backup-check, roundtrip, making-basis, unescaped-ids, unquoted-args) | backup-check OK; roundtrip 33/33 PASS; making-basis pass; loadorder and unescaped-ids none; unquoted-args karigar hits are all `kg2Q(...)`, which adds its own quotes (false positives) |
| Synthetic probe script (scratch, not committed) | results quoted in the findings and reconciliation table above |

## Final verdict: CONDITIONALLY READY

- **Trusted-shop pilot:** safe. The owner's own numbers will be correct and every mistake is reversible with a trail.
- **Commercial production:** not yet. Fix K-1 (server rules for karigar keys, then `enforce`) before selling to shops whose managers or staff are not fully trusted. K-2 matters before claiming correct profit on made-to-order pieces.
