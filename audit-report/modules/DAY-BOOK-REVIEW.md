# Day Book (Rojmel) module — audit report

- **Date:** 2 Dec 2026
- **Code reviewed:** `main` at `cb80675` (batch78 + PR #11). Read-only audit: no app code changed.
- **Auditor:** Claude Code (cloud project thread). No live backend, no e2e shop, no real shop data. Every reproduction below uses synthetic data loaded into the real `js/` files through `tests/harness.js`.

---

## 1. Executive verdict

**Headline: NOT READY for commercial production. CONDITIONALLY READY for a trusted-shop pilot once three small P1 fixes land.**

The Day Book's core engine is careful and well tested: auto lines are derived at read time (nothing stored twice), payment-mode tiers are not double counted, old gold and previous advances never post as cash, closed days are frozen and later changes surface as a visible correction entry instead of a rewrite. That design is good.

But three defects make the cash figures wrong in ordinary use, and a cash book that is wrong is worse than none, because the shop will blame staff for a "shortage" that is a software error:

1. **P1. Karigar cash paid on a day with no other movement disappears from every later opening balance.** The next day opens with too much cash, and the next close shows a false shortage.
2. **P1. A Girvi renewal posts the full new loan as cash paid out**, although no cash left the drawer (R37 finding, still open).
3. **P1. Every expense typed in the Day Book (rent, salary, tea) is ignored by Profit & Loss**, because the Add Entry screen now only offers "Credit"/"Debit", and only the old preset categories count as expenses (R37 finding, still open). Net profit is overstated.

Plus owner-only financier and bank-account details shown to staff and manager, a print sheet whose rows do not add up to its own total, and a duplicate entry on a quick double tap.

---

## 2. Module scope and architecture

| Layer | What it is |
|---|---|
| UI | `js/10-daybook.js` lines 899-1532: Day view, Month view, Add Entry, Void, Close Day, Correct count, Reopen, Money accounts, Print, WhatsApp. HTML shells for the modals in `index.html`. |
| Engine (pure) | `js/10-daybook.js` lines 113-540: `dbAutoLines` (sales A1-A5, purchases B1-B2, girvi C1-C2, orders D1-D2, karigar salary E, karigar order payments F), `dbManualLines`, `dbOpening`, `dbDayView`, `dbBuildTrend`. |
| Writes | `dbSetOpening`, `dbAddEntry`, `dbVoidEntry`, `dbCloseDay`, `dbCorrectCount`, `dbReopenDay`, `dbAddAccount`, `dbSweepRestatements` (lines 557-897). Each snapshots `S.dayBook`, saves, and restores the snapshot on a failed save (`_dbCommit`, line 571). |
| Other modules that write Day Book entries | `js/07-settings-plans.js:678` `finAddPayment` (financier payment as an `otherOut` debit). |
| Other modules that read it | `js/01-sync-core.js:2313` cash-flow report, `js/01-sync-core.js:2921` `calcDayBookExpenses` (P&L), `js/07-settings-plans.js:288` Excel export, `js/06` onboarding checklist. |
| Persistence | `S.dayBook = {opening, entries[], closes[], reopens[], accounts[]}` inside the shop's single JSON blob, saved through `store-proxy` with a compare-and-swap on `_v` (`saveToCloud`, `js/01`). Included in backup and restore (`checks/backup-check.js`, `checks/roundtrip.js` both pass). |
| Server | `supabase/functions/store-proxy/role-check.ts` lines 285-327 (entries) and 401-410 (closes, reopens). **Runs in `ROLE_CHECK_MODE=log`: it records but never refuses.** Every role rule below is enforced only in the browser. |

**Data flow:** a sale, purchase, girvi payment, order advance or karigar payment is saved by its own module. The Day Book never copies it: each time the screen paints, `dbAutoLines(day)` re-reads every record and builds that day's lines. Opening balance = last close's closing + net movement of each later day (`dbOpening`, line 455). Closing a day freezes its totals in `closes[]`. When the screen opens, `dbSweepRestatements` re-derives each closed day; if a record inside it changed, it posts one `kind:'adjust'` entry on the first open day.

---

## 3. Findings

Severity: P0 catastrophic, P1 major business operation broken, P2 important with workaround, P3 minor.
"Confirmed" means reproduced with the real code (script in section 9). "Code-read" means seen in the code but not executed.

### Critical (P0)

None found. No cross-shop exposure or data loss path was found inside this module.

### High (P1)

#### DB-1 (NEW) — Karigar cash on a "quiet" day is lost from every later opening balance — Confirmed

- **Where:** `js/10-daybook.js:413-442` `dbMovementDatesInRange`, used by `dbOpening` lines 462 and 470.
- **What:** `dbOpening` adds up only the days returned by `dbMovementDatesInRange`. That function lists dates from sales, purchases, girvi, orders and manual entries, but **not** from `S.kgSalary` (section E) or `S.karigarPayments` (section F), although `dbAutoLines` posts cash lines from both.
- **Failure:** owner pays karigar Ramu ₹3,000 cash salary on a day with no sale. That day's own screen is right (closing ₹7,000). The next day opens at ₹10,000. When that day is closed, the stored close freezes the wrong figure and the count shows "short ₹3,000".
- **Reproduced:** day 2 closing ₹7,000, day 3 opening ₹10,000 (salary register). Same with a karigar order payment after a close: day 2 closing ₹7,500, day 3 opening ₹10,000.
- **Who is hit:** every shop that pays karigars from the Karigars screen (the module is on for every shop). Only days with no other cash movement; a day that also has a sale is counted correctly, which makes the error look random.
- **Fix (not implemented):** add `S.kgSalary` and `S.karigarPayments` dates (`e.date || e.ts`) to `dbMovementDatesInRange`. Better long term: build the date set from the same source list as `dbAutoLines`, so a new source cannot be added to one and missed in the other. Add a regression test: karigar-only day, opening of the next day.

#### DB-2 (R37, still open) — Girvi renewal posts a phantom cash payout — Confirmed

- **Where:** `js/08-girvi-viewmode.js:1019-1036` `confirmGirviRenewal` clones the old loan (`JSON.parse(JSON.stringify(g))`), so the new loan keeps `disburseMode:'Cash'`. `js/10-daybook.js:231-238` (C1) then posts the whole new principal as cash out on the new `startDate`.
- **Failure:** loan ₹50,000 renewed at ₹55,000 (interest rolled in). No cash moved, but the Day Book shows ₹55,000 cash out. Reproduced: renewal day cash in ₹0, cash out ₹55,000.
- **Extra detail (new):** `newG.startDate = ts.slice(0,10)` (line 1025) takes the **UTC** date. A renewal after 6:30 pm IST is dated the previous day; if that day is closed, the sweep then posts a correction entry for it as well.
- **Fix:** a renewed loan should post nothing for the rolled-over amount. Set `disburseMode` from what actually happened (cash top-up only, if any), mark `renewedFrom` loans as no-disbursement in C1, and date `startDate` with `dbDayKey(new Date())`.

#### DB-3 (R37, still open) — Expenses typed in the Day Book are not counted in Profit & Loss — Confirmed

- **Where:** Add Entry offers only `otherIn` / `otherOut` (`js/10-daybook.js:1312`). `otherOut` has `group:'manual'` (line 30). `calcDayBookExpenses` (`js/01-sync-core.js:2921-2942`) and the cash-flow report (`js/01-sync-core.js:2312-2317`) count only `group:'expense'`.
- **Failure:** owner enters "Shop rent September" ₹25,000 as a Debit. P&L "Operating Expenses" = ₹0, so Net Profit is ₹25,000 too high. Month view's "Operating Expenses" tile also shows ₹0. Reproduced.
- **Note:** the project record says the decision was already made ("Typed Day Book Debit counts as expense by default with a 'Not an expense' chip", R37). It is not in the code.
- **Fix:** implement that decision: an `otherOut` entry is an expense unless it carries a `notExpense` flag; financier payments (`finAddPayment`) set the flag; old preset categories keep working.

### Medium (P2)

#### DB-4 (R37, still open) — Staff and manager see financier payments and bank/GPay account names — Confirmed

- **Where:** `dbManualLines` (`js/10-daybook.js:371-375`) returns every manual entry to every role; `dbStaffMaskGirvi` (line 335) folds only auto lines. `finAddPayment` writes the note "Paid to financier <name>: <note>" (`js/07-settings-plans.js:678`). Account entries show the account name as a tag (line 373, rendered at 1085).
- **Failure:** a staff member opens the Day Book and reads "Paid to financier Mehta: Oct interest ₹40,000" and "HDFC current a/c". Reproduced: 2 of 2 owner-only lines visible to staff. The owner hides the Money accounts card from others (line 1052), so this is clearly unintended.
- **Severity note:** R37 rated it HIGH. Rated P2 here only because the whole shop blob is in every browser anyway until the server enforces roles; on screen it is a real leak.
- **Fix:** mark financier and account entries as owner-only and fold them into "Other cash movements" for non-owners, as girvi lines already are.

#### DB-5 (R37, still open) — A manager can void a financier payment or an account entry — Confirmed

- **Where:** `canVoid` (`js/10-daybook.js:1087`) and `dbVoidEntry` (line 699) block staff only.
- **Failure:** manager voids "Paid to financier Mehta" ₹40,000. The Day Book drops it, but the financier profile still lists the payment (`f.payments`), so the two disagree. Reproduced.
- **Fix:** only the owner voids an entry that has `acct` set or was written by `finAddPayment`; voiding a financier entry should also update or flag the profile row.

#### DB-6 (R37, still open) — Print and WhatsApp show the code word "otherOut"; print rows do not add up to the printed total — Confirmed

- **Where:** `dbBuildDaySummary` line 1490 and `dbPrintDay` line 1514 use `l.label || l.cat`. Manual entries have no `label`, so the raw key is printed. `dbPrintDay` line 1509 keeps non-cash lines (UPI, account entries), but the printed Total is the cash-only total.
- **Failure:** WhatsApp shows `otherOut: ₹300` instead of "Tea for staff". Printed Cash Out lists ₹300 and ₹5,000 (GPay) under a Total of ₹300. The screen uses the note (line 1083) and tags non-cash rows, so screen and paper disagree.
- **Fix:** use the same label rule as `_dbColumnsHtml` (note for typed entries); in print, drop non-cash rows or put them in a separate "Not cash" section.

#### DB-7 (NEW) — Double tap on "Save" in Add Entry records the entry twice — Confirmed (harness)

- **Where:** `dbSubmitEntry` (`js/10-daybook.js:1370`) has no busy flag; the modal closes only in the save callback.
- **Failure:** on a slow connection the jeweller taps Save twice; two ₹500 rent entries are stored. Reproduced with a delayed save: 2 entries. (`finAddPayment` already has a busy flag; this screen does not.)
- **Fix:** a `_dbEntryBusy` flag set before `dbAddEntry`, cleared in the callback; disable the button meanwhile. Same for the account and opening forms.

### Low (P3)

#### DB-8 (R36 F1, still open) — A correction can be a ₹0 entry — Confirmed

- `dbPostAdjustment` (`js/10-daybook.js:851`) posts even when cash in and cash out both change by the same amount. Reproduced: one adjust entry, amount 0. Today it is clutter ("₹0 correction"). Once the server enforces, `role-check.ts:306` refuses any entry ≤ 0, so a manager's Day Book would fail to open-save every time (P1 at enforce time). Fix per `docs/R36-FIX-QUEUE.md` F1: re-baseline the close without an entry when the net is under 1 paisa.

#### DB-9 (R36 note, still open) — A staff device writes correction entries — Confirmed

- `renderDayBook` always runs `dbSweepRestatements` (line 1016) with no role check. Reproduced: staff opening the screen saved one correction. In log mode this works; in enforce mode the server refuses it (`staff_close` / `staff_daybook`) every time the staff member opens the Day Book. Fix: skip the sweep for `isStaff()`.

#### DB-10 (R36 F4, partly open) — Opening balance can be changed again before the first close — Confirmed

- `dbSetOpening` (line 620) blocks staff but lets a manager overwrite the owner's opening (₹10,000 to ₹9,00,000 reproduced) until the first close. The UI only shows the setup card when no opening exists, so this needs a crafted call; the server does not check `dayBook.opening` at all. Fix: owner-only once set, plus the server rule from the R36 queue.

#### DB-11 (NEW, design question) — An archived girvi loan still moves Day Book cash — Confirmed

- `dbAutoLines` C1/C2 (lines 227-262) do not skip `g._deleted`. Archiving a loan entered by mistake leaves its ₹50,000 cash out in the Day Book (reproduced), while the Girvi list hides it. The cash-flow report does the same, so the app is consistent; the business rule is not written anywhere. **Tanish's call:** if archive means "entered by mistake", skip `_deleted` loans (the sweep will post the correction on closed days).

#### DB-12 (NEW, design question) — A shortfall that is not recorded carries the book figure forward

- After Close Day with counted ≠ book, the app asks "Record the shortfall?" (line 1434). If the owner taps Cancel, the next day opens at the book closing, not the counted cash (reproduced: counted ₹9,000, next opening ₹10,000). The difference is kept on the close record, so nothing is lost, but the drawer and the book stay apart until someone adds an entry. Acceptable for a pilot; worth one line of explanation in the dialog.

#### DB-13 (code-read) — Closed-day lines can disagree with the frozen totals

- For a closed day, `dbDayView` shows live lines but frozen totals (lines 492-510). After a correction, the line list no longer adds to the totals on that day; the screen explains it with the "After this day closed..." card (line 1149), print and WhatsApp do not. Low; mention in print.

---

## 4. Business-logic defects (summary)

| # | Rule broken | Effect |
|---|---|---|
| DB-1 | Opening = previous closing + every cash movement in between | Karigar cash skipped; false shortages |
| DB-2 | Only real cash moves the cash book | Renewal shows lakhs of phantom cash out |
| DB-3 | Shop expenses reduce profit | Net profit overstated by all typed expenses |
| DB-11 | Mistaken records do not move cash | Archived loan still moves cash (needs a decision) |

## 5. Data-integrity risks

- DB-1 freezes a wrong opening into `closes[]` the moment the next day is closed. Frozen closes are never recomputed (by design), so after a fix the past figures stay wrong; a repair would need the sweep to compare openings too, or a one-time recheck. **A fix should ship before real shops close many days.**
- DB-2 has the same freezing effect on closed days.
- Reopen (`dbReopenDay`) refuses when a correction for that day was already posted (line 747), which correctly prevents double counting. Good.
- Failed saves roll back the whole `S.dayBook` (`_dbCommit`). Good. Known accepted gap: activity/audit log lines written before a failed save remain.
- Concurrency: two phones sweeping at once are protected by the `_v` compare-and-swap; the loser rolls back and reloads. Not tested live here.

## 6. Security risks

- **All Day Book role rules are client-side only** while `ROLE_CHECK_MODE=log`. Any staff member with browser developer tools can add, void or rewrite entries and closes. Already known (R29-R36); listed so it is not forgotten. The server rule also cannot see a manager rewriting a close's own figures (comment at `role-check.ts:313-315`).
- DB-4 and DB-5 (owner-only money details shown to and changeable by others).
- Output escaping checked: every data string into `innerHTML` uses `escHtml`, every inline `onclick` id uses `jsAttrEsc` (lines 985, 1091, 1258, 1288, 1351). The print window writes escaped labels. No XSS found in this module. `checks/unescaped-ids.js` reports none.

## 7. Comparison with earlier reviews

| Earlier finding | Status on `cb80675` |
|---|---|
| R37 HIGH: typed Debit not counted as expense | **Confirmed, still open** (DB-3) |
| R37 HIGH: manager/staff see "Paid to financier" and account tags | **Confirmed, still open** (DB-4) |
| R37 HIGH: manager can void financier/account entries | **Confirmed, still open** (DB-5) |
| R37 HIGH: Girvi renewal posts phantom cash OUT | **Confirmed, still open** (DB-2) |
| R37 MEDIUM: Day Book print vs screen totals | **Confirmed, still open** (DB-6) |
| R37 MEDIUM: raw otherIn/otherOut text in print and WhatsApp | **Confirmed, still open** (DB-6) |
| R36 F1: zero-amount correction entry | **Confirmed, still open** (DB-8) |
| R36 F4: opening can change | **Partly open**: client blocks staff, not manager; server has no rule (DB-10) |
| R36: staff device runs the sweep | **Confirmed, still open** (DB-9) |
| R36: `deepEq(undefined, [])` on `reopens` refuses non-owner saves | Server-side, matters only at enforce. **Not verified here** (needs live blobs). |
| 2 Dec phone check: Day Book tile amounts overflow at 390px | Fixed in PR #7 (batch78); not re-checked on a phone here. |

The `TO-CLAUDE-CODE-R37.md` file and `R37-reviews/` folder are on Tanish's PC, not in the GitHub repo, so this comparison uses the R37 summary in the project context file. **Fixed: none of the R37 Day Book items.** **New:** DB-1, DB-7, DB-11, DB-12, DB-13 and the UTC renewal date in DB-2.

## 8. Missing tests

Existing coverage is strong for posting rules, closes, reopen, count correction and the sweep (about 490 Day Book references in `tests/regression.test.js`, plus karigar lines in `tests/karigar-v2.test.js`, plus `tests/e2e/daybook.spec.js`). Gaps:

1. Opening balance across a day whose only movement is karigar salary or a karigar order payment (DB-1).
2. Girvi renewal: renewal day cash in/out (DB-2).
3. `calcDayBookExpenses` with `otherOut` entries (DB-3).
4. Non-owner view of financier and account entries; manager void of them (DB-4, DB-5).
5. Print/WhatsApp label for typed entries; print rows vs total with non-cash lines (DB-6).
6. Double submit of Add Entry (DB-7).
7. Sweep with equal in/out change (DB-8); sweep on a staff session (DB-9).
8. Archived girvi in the Day Book (DB-11), once the rule is decided.

## 9. Reproduction steps

All steps are synthetic, run from the repo root with `TZ=Asia/Kolkata`. The script loads the real `js/` files with `tests/harness.js` and stubs `saveToCloud`, so nothing leaves the machine.

Script used (kept outside the repo): it builds each scenario below and prints CONFIRMED / NOT REPRODUCED.

| ID | Synthetic setup | Observed |
|---|---|---|
| DB-1 | Opening ₹10,000 on 1 Sep; `kgSalary` PAYMENT ₹3,000 cash on 2 Sep; nothing else | 2 Sep closing ₹7,000; 3 Sep opening ₹10,000 |
| DB-1b | Close 1 Sep at ₹10,000; `karigarPayments` cash ₹2,500 `dbPost:true` on 2 Sep | 2 Sep closing ₹7,500; 3 Sep opening ₹10,000 |
| DB-2 | Loan ₹50,000 `disburseMode:'Cash'`, cloned as renewal ₹55,000 dated 5 Sep | 5 Sep cash in ₹0, cash out ₹55,000 |
| DB-3 | `otherOut` ₹25,000 "Shop rent September" | `calcDayBookExpenses(2026, 8).total` = 0 |
| DB-4 | Staff session; financier debit and an account entry | both lines in `dbDayView().lines` |
| DB-5 | Manager session; void financier debit with a reason | allowed, entry voided |
| DB-6 | Today: ₹300 cash Debit "Tea for staff", ₹5,000 GPay Debit | WhatsApp `otherOut: ₹300`; print lists ₹300 and ₹5,000 under Total ₹300 |
| DB-7 | Delayed save; `dbSubmitEntry()` called twice | 2 entries |
| DB-8 | Close 1 Sep autoIn 1,000 / autoOut 500; live sale +2,000 cash and purchase 1,500 cash | 1 adjust entry, amount 0 |
| DB-9 | Staff session; closed day changed; sweep | 1 save, 1 entry written |
| DB-10 | Manager; opening exists; `dbSetOpening` ₹9,00,000 | accepted |
| DB-11 | Archived loan ₹50,000 cash | Day Book cash out ₹50,000 |
| DB-12 | Opening ₹10,000 yesterday; close with counted ₹9,000; no shortfall entry | today opens at ₹10,000 |

In the app (for Claude Code on Tanish's PC, e2e shop `77c4aefe` only): DB-1: Karigars > pay a salary in cash on a day with no sale, then open the next day in Day Book and compare its Opening to the previous day's Closing.

## 10. Recommended fixes (not implemented)

In order of value for selling:

1. DB-1: add karigar dates to `dbMovementDatesInRange` (a few lines) plus a test.
2. DB-3: implement the agreed "Debit is an expense unless marked Not an expense" rule; financier payments marked not-expense.
3. DB-2: renewal posts no disbursement for the rolled-over amount; local date for `startDate`.
4. DB-6: typed-entry labels and non-cash rows in print/WhatsApp.
5. DB-7: busy flag on Add Entry.
6. DB-4, DB-5: owner-only financier/account entries (mask and void).
7. DB-8, DB-9, DB-10: the R36 queue items, before `ROLE_CHECK_MODE=enforce`.
8. DB-11, DB-12: Tanish decides the rule; then a small change each.

Items 1-5 touch Day Book, Girvi or P&L, so they need `check.bat` plus `npm run test:e2e` on Tanish's PC before deploy.

## 11. Files and functions reviewed

- `js/10-daybook.js`: whole file (1-1532), every function.
- `js/01-sync-core.js`: `calcDayBookExpenses` (2921), cash-flow report (2270-2330), `calcMonthProfit`, `calcAllTimeProfit`, load/save of `dayBook` (172, 356).
- `js/03-billing-numbers.js`: `deleteSale`, `_deleteSaleGo` (861-905).
- `js/04-orders-detail.js`: `deleteGirviEntry`, `recoverGirviEntry` (1978-2005).
- `js/05-auth-login.js`: role helpers (716-736), Day Book tab gating (643-649).
- `js/07-settings-plans.js`: `finAddPayment` (670-695), Excel export Day Book sheet (285-295).
- `js/08-girvi-viewmode.js`: `confirmGirviRenewal` (990-1045).
- `supabase/functions/store-proxy/role-check.ts`: `checkEntries` (285-327), Day Book close/reopen (401-410); `index.ts` mode switch (66, 392-400).
- `docs/R36-FIX-QUEUE.md`, `HANDOFF.md` (NOW, WAITING ON TANISH, newest LOG entries).

## 12. Unverified areas

- `npm run test:e2e` (including `tests/e2e/daybook.spec.js`): not run. This cloud machine cannot reach the live backend and has no test env file.
- No real phone or browser click-through; UI behaviour (double tap, print window) was exercised through the harness only.
- Live shop data: not read. Whether any real shop already has frozen closes affected by DB-1 or DB-2 is unknown; Cowork can check read-only (closed days after a karigar-only day, or renewed loans with `disburseMode` set).
- Server behaviour in `enforce` mode (DB-8, DB-9, the `reopens` deepEq note) is inferred from code, not run.
- Offline billing interaction with closed days was not exercised.
- Performance of `dbOpening` on a shop with thousands of records over many unclosed days: not measured.

## 13. Test commands and actual results

Run on Linux with `TZ=Asia/Kolkata` (same steps as `check.bat`, not `check.bat` itself):

| Command | Result |
|---|---|
| `node --check js/*.js` | all 13 files ok |
| `node tests/regression.test.js` | 586 passed, 0 failed |
| `node tests/karigar-v2.test.js` | 344 passed, 0 failed |
| `node tests/karigar-ledger-client.test.js` | 91 passed, 0 failed |
| `node tests/edge-functions.test.js` (with `SUCRASE_PATH` set to a local `sucrase`) | 94 passed, 0 failed |
| `node tests/sql-kg-ledger.test.mjs` | all passed |
| `node tests/sql-store-history.test.mjs` | all passed |
| `checks/` (scope, handlers, ids, css, loadorder, backup-check, roundtrip, making-basis, unquoted-args, unescaped-ids) | all exit 0; backup-check OK; roundtrip 33/33 |
| Audit reproduction script (synthetic) | 13 of 13 scenarios reproduced as described |

The existing suites pass because none of them covers the scenarios in section 8.

---

## Final verdict

**NOT READY** for commercial production.

- **Trusted-shop pilot:** CONDITIONALLY READY after DB-1, DB-2 and DB-3 are fixed (each is small). Until then, a pilot shop that pays karigars in cash, renews girvi loans, or types expenses will see wrong cash or profit figures.
- **Commercial production:** also needs DB-4 to DB-7 fixed and the server role check moved from `log` to `enforce` (with the R36 queue items DB-8 to DB-10), because every Day Book rule today is enforced only in the browser.
