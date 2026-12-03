# Girvi (pledged jewellery) module review

- Date: 2 Dec 2026
- Code reviewed: `main` at `cb80675` (batch78; live is batch77, and the Girvi code is the same in both)
- Type: read-only audit. No app code changed. Nothing deployed. No migration. No live or customer data touched.
- Data used: synthetic loans only, loaded into the real app code through `tests/harness.js`.

---

## 1. Executive verdict

**CONDITIONALLY READY for a trusted-shop pilot. NOT READY for commercial production.**

The core interest engine (`girviLedgerState`) is good. It replays payments in date order, settles interest before principal, and handles top-ups, refunds, penalties and waivers in a consistent way. Failed saves roll back cleanly, and a per-loan lock stops double taps. The 586 regression tests pass, and 52 of them cover Girvi.

The money problems are in the screens and flows **around** the engine:

1. **Choosing "Full Redemption" closes the loan whatever amount is typed.** A ₹1,000 payment on a ₹1,04,000 loan closes it and releases the item. No warning appears, and no waiver is recorded.
2. **A renewal books a fake cash-out in the Day Book.** No cash leaves the shop, but the Day Book shows the full new principal as cash paid out. That day's cash count will not match.
3. **Financier interest never stops on closed loans.** The code reads `g.closedDate`, but nothing ever writes it. The "Still to pay" figure for each financier grows every day, forever.
4. **The 2%-per-month late penalty is shown and collected, but never booked.** The customer is asked for it and the Day Book shows the cash, but the profit report leaves it out.
5. **Renewal hides interest income.** The unpaid interest is rolled into the new principal, so it is never counted as interest earned.

None of these leaks one shop's data to another shop. All of them can put wrong money figures in front of the owner, and finding 1 can release gold against a tiny payment. In a pilot, the owner who knows about them can work around them. A paying customer cannot be expected to.

---

## 2. Module scope and architecture

| Layer | Where | What it does |
|---|---|---|
| Interest engine | `js/04-orders-detail.js:1652-1900` | `girviDailyRate`, `girviLedgerState` (payment waterfall), `girviEffectiveLoan` (optional extra interest after one year), financier accrual, `girviTotalPaid`, `girviComputeStatus` |
| Close, default, archive, recover | `js/04-orders-detail.js:1949-2008` | `closeGirviManual`, `markGirviDefault`, `deleteGirviEntry` (soft delete), `recoverGirviEntry` |
| Commit and rollback | `js/01-sync-core.js:619-685` | `_girviSnapshot`, `_girviLock`, `_girviCommit` (restore on failed save) |
| Penalty, LTV, due-soon | `js/01-sync-core.js:1239, 2344-2363, 2895-2912, 3065` | `girviItemWt`, `girviLTV`, `girviOutstandingWithPenalty` (display-only 2% per month), `getGirviDueSoon` |
| Profit | `js/01-sync-core.js:2973-3018` | `calcMonthProfit` and `calcAllTimeProfit` add each payment's `interestPortion` |
| Create loan, Pay dialog, detail, financiers, export | `js/07-settings-plans.js:262-280, 506-760, 897-1300, 1557-2160` | `saveGirviEntry`, `openGirviDetail`, `openGirviPayment`, `submitGirviPayment`, adjusted amount, financier profiles, Excel sheets |
| Card list, edit, ledger entries, top-up, renewal, receipt | `js/08-girvi-viewmode.js` | `saveGirviEdit`, `submitLedgerEntry`, `confirmGirviRenewal`, receipts, WhatsApp |
| Day Book | `js/10-daybook.js:226-261, 333-345` | Disbursement line (C1), payment lines by type (C2), staff folding (`dbStaffMaskGirvi`) |
| Customer link | `js/03-billing-numbers.js:261-320` | `findOrCreateGirviCustomer`, `linkGirviToCustomer` |
| Save and load | `js/05-auth-login.js:1323-1426` | `S.girvi`, `S.girviCfg`, `S.nextGirviId` saved inside the one shop JSON blob |
| Server | `supabase/functions/store-proxy` | Stores the whole blob with a compare-and-swap on `_v`. No Girvi-specific server checks. `ROLE_CHECK_MODE=log`. |

**Data flow.** A screen action changes `S.girvi` in memory. `_girviCommit` then calls `saveToCloud`, which sends the whole shop blob to `store-proxy` with a compare-and-swap on `_v`. If the save fails, the loan is restored from its snapshot. Every figure on screen (outstanding, interest, Day Book lines, profit) is worked out again from `g.principal`, `g.startDate` and `g.payments[]` each time. Nothing derived is stored, which is good: a fix to a calculation corrects old loans too.

**Units.** Weight is grams and is only used for loan-to-value (`girviItemWt` prefers net weight). Money is rupees, kept as floating-point numbers and rounded only for display. Weight and money are never mixed in the engine.

---

## 3. Findings

Severity: P0 = catastrophic or cross-shop; P1 = major business operation broken; P2 = important defect with a workaround; P3 = minor.
"Confirmed" means I reproduced it on synthetic data with the real code (section 9). "Code read" means I traced it in the source but did not run it.

### Critical (P0)

None found. Girvi data sits inside each shop's own blob, so I found no route to another shop's loans.

### High (P1)

#### G1. "Full Redemption" closes the loan and releases the item for any amount (Confirmed)

- Where: `js/07-settings-plans.js:2157-2161` (`submitGirviPayment`), together with the warning check at `2185`.
- What happens: `if(newOut<=0.5 || payType==='full')` closes the loan whenever the type is Full, whatever the amount. The only warning fires when the amount is **more** than what is owed.
- Reproduction: create a loan of ₹1,00,000 at 2% per month, started 60 days ago. Open Pay, type 1000, choose "Full Redemption", and tap Record Payment.
- Result: the loan status becomes `closed`, the toast says "item released", and no waiver is recorded. The engine still shows ₹1,03,000 owed on a closed loan.
- Business impact: a staff member or manager can release gold against almost nothing, by mistake or on purpose. The record does not show the write-off.
- Fix (not implemented): when Full is chosen and the amount is short, refuse, or ask "Write off ₹X?" and record a `waiver` entry for the difference. Owner approval should be needed above a limit.

#### G2. Renewal posts a cash-out the shop never made (Confirmed)

- Where: `js/08-girvi-viewmode.js:1023-1035` (`confirmGirviRenewal`), and `js/10-daybook.js:231-238` (C1 disbursement line).
- What happens: the new loan is a deep copy of the old one, so it keeps `disburseMode` (for example `Cash`). Its `startDate` is today. The Day Book therefore posts "Loan GRV-xxxx disbursed" as cash out for the whole new principal.
- Reproduction: a ₹50,000 loan, started 90 days ago, `disburseMode:'Cash'`. Renew it with the default new principal of ₹53,000.
- Result: today's Day Book shows `{dir:'out', amount:53000, cat:'girvi-disbursement'}`. No cash moved.
- Business impact: the expected cash in the drawer is ₹53,000 too low. Close Day either shows a false shortage or gets "corrected" by hand. This repeats on every renewal.
- Fix: clear `disburseMode` on the renewed loan, or mark it `renewal`, and skip it in C1. Show any extra cash given at renewal as a separate top-up line.

#### G3. Financier interest keeps growing on closed loans (Confirmed)

- Where: `js/04-orders-detail.js:1868-1876` (`girviFinancerInterestAccrued`) and `js/07-settings-plans.js:639` (financier profile row).
- What happens: both read `g.closedDate`, but every close path writes `g.closedAt` (`04:1956`, `07:2158`, `08:855`, `08:1007`). So a closed loan is treated as still open, and financier interest runs to today.
- Reproduction: a ₹1,00,000 loan with a financier at 1% per month. It was closed 300 days ago, after 100 days.
- Result: "We owe financier" shows ₹13,333 instead of about ₹3,333. The loan margin shows −₹13,333.
- Business impact: the Financiers screen tells the owner they owe more than they do, and the gap grows every day. An owner who trusts it would overpay the financier.
- Fix: read `closedAt`, with `closedDate` kept as a fallback for any old data.

#### G4. Late penalty is collected but never reaches the profit report (Confirmed)

- Where: `js/01-sync-core.js:2895-2912` (`girviOutstandingWithPenalty`, a fixed 2% per month) and `js/04-orders-detail.js:1808-1813` (the waterfall caps the principal part).
- What happens: the Pay dialog, quick "Full" button, card, receipt, renewal and WhatsApp reminder all show outstanding **plus** a 2% per month penalty. That penalty is worked out on the fly and never stored. When the customer pays that figure, the engine only books interest and principal. The rest is booked nowhere.
- Reproduction: a ₹1,00,000 loan at 2% per month, 3-month term, started 240 days ago. Pay the screen's "Full" amount.
- Result: the screen asked for ₹1,27,600 (₹1,16,000 owed plus ₹11,600 penalty). The Day Book records ₹1,27,600 cash in. The profit report counts ₹16,000 interest. ₹11,600 is not counted anywhere.
- Also: the 2% rate is hard-coded and charged on interest as well as principal. Each shop cannot set it or turn it off. Customers are shown it in WhatsApp messages whether or not the shop agreed to it with them.
- Fix: either book the penalty as a real `penalty` entry when it is collected, or stop adding it to the amount asked for. Make the rate a shop setting, off by default.

#### G5. Renewal hides interest income (Confirmed)

- Where: `js/08-girvi-viewmode.js:955-968, 990-1036`.
- What happens: the renewal form defaults the new principal to everything owed (principal + interest + display penalty). The old loan closes with no payment, so its interest is never counted as paid. The new loan treats that interest as principal, so when it is repaid it counts as principal, not interest.
- Reproduction: same as G2. Old loan interest paid = ₹0, and ₹3,000 of interest is rolled into the new principal.
- Business impact: girvi interest income is understated by the full interest of every renewed loan. Interest also starts to be charged on interest from the renewal date. That may be the shop's intent, but the customer and the owner are not told.
- Fix: post an internal "interest settled by renewal" entry on the old loan (interest part only, no cash line), and show the split on the renewal screen.

### Medium (P2)

#### G6. A manager sees the financier name, rate and margin (Code read)

- Where: `js/07-settings-plans.js:1836-1847` (inside `openGirviDetail`, with no role check).
- The Financiers screens check `isOwner()`, but the loan detail sheet shows "Financer: name (rate)", "We pay financer" and "Our margin" to anyone who can open the Girvi tab. Managers can open it. Only staff and read-only accounts have the tab hidden (`js/05-auth-login.js:641-643`).
- Fix: wrap that block in `isOwner()`.

#### G7. A manager can write off or rewrite a loan with no owner check (Code read)

- Force-close with money still owed (`closeGirviManual`), mark defaulted, archive, edit principal, rate or start date after payments (`saveGirviEdit`), and set an "Owner Adjusted" payable amount (`gdSaveAdjAmount`, `js/07-settings-plans.js:1957-1986`) are all open to a manager.
- None of them has a `guardWrite` or `isOwner` check. `submitLedgerEntry` is the only Girvi function with `guardWrite`.
- Staff are kept out only because the tab is hidden on their screen. The server's role check is in `log` mode, and staff still receive the whole Girvi list in the shop blob. That is the known one-blob design limit (HANDOFF 250th entry, item 1).
- Fix: owner-only, or owner approval above a limit, for force-close with balance, write-offs, principal or start-date edits after payments, and adjusted amounts. Add the matching rules to `role-check.ts` before switching it to `enforce`.

#### G8. Editing principal, rate or start date after payments silently rewrites history (Code read)

- Where: `js/08-girvi-viewmode.js:608-686`.
- All past interest splits, earlier months' profit and the Day Book disbursement line for that day are worked out again from the new values. The edit log keeps old values for name, phone, principal and rate, but not the old start date or rate type.
- Fix: once a loan has any payment, block principal and start-date edits. Use top-up, refund or waiver entries instead. Always log old start date and rate type.

#### G9. "Adjusted amount" save has no rollback and claims "Saved locally" (Code read)

- Where: `js/07-settings-plans.js:1983-1986` and `1994-1997`.
- These call a bare `saveToCloud` with no snapshot. On failure they show "⚠ Saved locally", but nothing retries, so the change is lost on the next reload. This is the same pattern Foundation audit B2 removed from every other Girvi flow.
- The adjusted amount only changes what is displayed, not what the engine expects. It is easy to misread as a real settlement figure.

#### G10. Financier interest is charged on the original principal from the loan's start date (Confirmed)

- Where: `js/04-orders-detail.js:1868-1876`.
- Repayments and top-ups are ignored (already listed in HANDOFF as item 6). Also, a loan placed with a financier months after it started is charged financier interest from day 1. `submitPlaceFinancier` does not store a placement date.
- Reproduction: a ₹1,00,000 loan from 200 days ago with ₹60,000 repaid 100 days ago shows ₹6,667 owed to the financier. That is the full principal for all 200 days.

### Low (P3)

- **G11. A closed loan with money still owed keeps accruing interest on screen.** `girviOutstanding` uses today, not `closedAt`. A loan force-closed 300 days ago with ₹10,667 owed now shows ₹12,667 (Confirmed). This matters for financier margin and any closed-loan figures.
- **G12. A future-dated payment books future interest now.** The date field has no `max`. An "interest" payment dated 60 days ahead counted ₹1,000 as interest earned and showed ₹0 interest due today (Confirmed). Profit is posted in a future month.
- **G13. An archived loan still shows in the Day Book and the profit report.** The C1 and C2 lines and `calcMonthProfit` do not skip `_deleted` (Confirmed for the Day Book). If the loan was archived because it was a typing mistake, its cash line stays. If it was real, that is correct. The owner is not told which.
- **G14. The due date is worked out two ways.** Status uses `duration × 30` days (`girviComputeStatus`). "Due soon" uses calendar months (`setMonth`, `getGirviDueSoon`). A 6-month loan can be "due in 3 days" on one screen and "overdue" on another, depending on month lengths.
- **G15. The monthly rate is applied per 30 days.** For example, 2% per month works out to 24.3% a year (365/30 × 2). Compound interest is compounded daily. Both are common simplifications, but confirm with a real jeweller that this matches the slip they give customers.
- **G16. The "Extra interest after 1 year" switch reprices closed loans and past profit when it is turned on or off.** This is already documented in the 246th HANDOFF entry. The owner is not warned on the switch itself.
- **G17. Interest-only payments write `interestResetDate` and `_lastInterestPaidDate`, and nothing reads either.** These are dead fields, harmless but misleading to anyone reading the data.
- **G18. The renewal screen shows the original principal, not the topped-up one** (`08:960`). This is already listed in HANDOFF as item 6 and is still open.
- **G19. A loan can be created with no due date.** `duration` can be 0, and such a loan never becomes overdue or at risk.

---

## 4. Business logic defects (summary)

| # | Rule a jeweller expects | What the code does |
|---|---|---|
| G1 | The item is released only when the loan is settled or the write-off is recorded | It closes on any amount if "Full" is chosen |
| G2 | Renewal moves no cash | It posts the full new principal as cash out |
| G4 | A penalty asked for is a penalty earned | It is shown and collected but not booked |
| G5 | Interest settled at renewal is income | It is turned into principal |
| G3, G10 | Financier interest runs while the shop holds their money | It runs forever, on the original amount, from the loan's first day |

## 5. Data integrity risks

- The whole Girvi book is one array inside the shop blob. Two devices saving at once get a `version-conflict`, the losing change is rolled back, and the app reloads. Nothing is lost silently, but the person has to enter it again. This was not tested live.
- No Girvi figures are stored, so the risk is in edits to the inputs (G8) and in missing input fields (`closedDate` in G3, no financier placement date in G10).
- The Day Book is derived from loans. Edits to past loans show up as "adjustment" lines on locked days, by design. G2 and G13 add wrong lines this way.
- Backup and restore: `roundtrip` passes 33 of 33 keys, including `girvi` and `girviCfg`.

## 6. Security risks

- No cross-shop exposure was found in the Girvi code. Shops are separated by the blob and by `store-proxy`. I did not re-audit `store-proxy`.
- Role gates are only on the client (G6, G7). Staff receive every loan, with customer names, phone numbers, addresses and ornament photos, in the shop blob. That is the known one-blob limit. Live `ROLE_CHECK_MODE` is `log`.
- Text going into HTML: the Girvi card, detail, ledger and timeline use `escHtml` and `jsAttrEsc` on the paths I read. WhatsApp text is plain text in a URL. I did not do a full re-audit for stored XSS. The 22 and 23 Oct XSS plans cover this module.

## 7. Missing tests

There is no regression test for:
1. "Full" with an amount below what is owed (G1).
2. Day Book lines on the day of a renewal (G2).
3. Financier interest on a closed loan (G3).
4. Paying the penalty-inclusive amount and checking that profit plus principal equals cash in (G4).
5. Interest income across a renewal (G5).
6. Role checks for the financier block on the detail sheet and for manager force-close (G6, G7).
7. Future-dated payments (G12) and archived loans in the Day Book and profit report (G13).

## 8. Recommended fix order (not implemented)

1. G1 (blocks a gold-release mistake). Small change in `submitGirviPayment`.
2. G2 and G5 together in `confirmGirviRenewal` and Day Book C1.
3. G3 (one field name) and G11 (accrue to `closedAt` for closed loans). Read-only views only, so the interest engine itself is not rewritten.
4. G4: decide whether the penalty is real. If yes, book it. If no, stop showing it as owed.
5. G6 and G7 role gates, then the matching server rules before `enforce`.
6. G8, G9, G10, then the P3 items.

Each fix needs a regression test from section 7. Fixes 1 to 4 touch Girvi and the Day Book, so they also need `npm run test:e2e` (girvi and daybook specs) on the PC.

## 9. Test commands and actual results

Run in a cloud container with Node v22, using `TZ=Asia/Kolkata`. Without it, 2 date tests fail because the container clock is UTC. They are not product bugs.

| Command | Result |
|---|---|
| `node --check js/*.js` (13 files) | all OK |
| `node tests/regression.test.js` | **586 passed, 0 failed** |
| `node tests/karigar-v2.test.js` | 344 passed, 0 failed |
| `node tests/karigar-ledger-client.test.js` | 91 passed, 0 failed |
| `node tests/edge-functions.test.js` | **did not run**: needs `sucrase`, which is not installed here |
| `checks/backup-check.js` | OK, no orphan keys |
| `checks/roundtrip.js` | PASS, 33/33 keys |
| `checks/making-basis.js` | ALL CHECKS PASSED |
| `checks/loadorder.js`, `unescaped-ids.js` | none |
| `checks/scope.js`, `handlers.js`, `ids.js`, `css.js`, `unquoted-args.js` | same known lists as before (`#girvi-cp` dead lookup, print `onload` strings, karigar `onclick` args). No new Girvi hits. |
| `npm run test:e2e` | **not run**: no backend or test shop is reachable from the cloud |

**Synthetic probe.** This was a throwaway script, not committed. It loads the real app through `tests/harness.js` and uses fake loans only. Output:

```
P1 full-redemption short pay: owed before 104000 | paid 1000 | status closed | outstanding the engine still sees 103000 | waiver recorded? false
P2 renewal: ... Day Book girvi lines today: [{"dir":"out","amt":53000,"cat":"girvi-disbursement","label":"Loan GRV-0003 disbursed"}]
   old loan interest paid 0 | interest rolled into new principal 3000
P3 financier on loan closed 300 days ago after 100 days: financier interest shown 13333 | should be about 3333 | margin -13333
P4 penalty: screen Full 127600 (engine 116000 + penalty 11600) | paid in Day Book/totalPaid 127600 | ledger interest+principal 116000 | unbooked 11600
P5 force-closed 300 days ago, outstanding today 12667 | at close 10667
P6 future-dated interest payment +60d: interest accrued today shown 0 | true 30-day interest 200 | interest counted 1000
P7 archived loan Day Book lines 1
P8 financier interest from loan start, on original principal despite 60k repaid: 6667
```

## 10. Earlier reviews: confirmed, fixed or new

`TO-CLAUDE-CODE-R37.md` is **not in the GitHub repo** (any branch). It probably exists only on the PC in `E:\jewelos`, so I could not compare against R37 line by line. I compared against `HANDOFF.md` (entries 246 to 252) and `docs/R36-FIX-QUEUE.md` instead.

| Earlier item | Status now |
|---|---|
| 250th entry item 6: renewal screen and closed card show original principal; financier interest ignores top-ups | **Confirmed still open** (G18, G10) |
| 250th entry item 1: no server guard for financiers or top-ups; staff receive them in the blob | **Confirmed still open** (G7, section 6) |
| Rollback to batch76 is unsafe once a top-up exists | Still true. Top-up is `type:'topup'` in `girviLedgerState`. |
| guardWrite on Girvi ledger entries (security fix applied 20 Nov) | **Fixed**, at `08:823` |
| A financier typed into a failed loan create is rolled back | **Fixed**, at `07:1288` |
| QA 1 Oct P1-9 (interest-only overpay), P1-10 (double-listed payments), P0-1 (all Pay types reach the Day Book) | **Fixed**, with tests |
| Foundation audit B2 (rollback and lock on Girvi saves) | **Fixed**, except adjusted amount (G9, new) |
| G1, G2, G3, G4, G5, G6, G8, G9, G11 to G17, G19 | **New** in this review |

## 11. Files and functions reviewed

`js/04-orders-detail.js` 1640-2008 (whole engine, plus close, default, archive and recover). `js/01-sync-core.js` 619-685, 1239, 2344-2363, 2895-2912, 2973-3018, 3065. `js/07-settings-plans.js` 262-280, 506-760, 897-1300, 1577-1660, 1826-1850, 1957-2160. `js/08-girvi-viewmode.js` 330-345, 386-422, 600-1060. `js/10-daybook.js` 220-261, 333-345, 420-440. `js/05-auth-login.js` 617-650, 794-804, 1323-1426. Tests: `tests/regression.test.js` (Girvi tests), `tests/harness.js`, and the list of `tests/e2e/` specs.

## 12. Not verified

- Nothing was clicked in a browser, at any phone width. Every finding comes from code reading or running the real code in Node.
- No e2e tests were run (`girvi.spec.js`, `daybook.spec.js`), and the live backend was not touched.
- `store-proxy` and `role-check.ts` were not re-audited.
- Receipt printing, photo viewer, Excel export layout and WhatsApp output were read briefly, not tested.
- How a locked Day Book shows G2 as an adjustment line was not traced end to end.
- Concurrency between two devices was only reasoned about, not tested.
- R37 findings could not be compared, because the file is not in the repo.

---

## READY / CONDITIONALLY READY / NOT READY

**CONDITIONALLY READY** for a trusted-shop pilot, on two conditions: the owner is told not to use "Full Redemption" for a partial payment, and the owner checks the Day Book by hand on any day with a renewal.

**NOT READY** for commercial production until G1 to G5 are fixed and tested. G6 and G7 must also be fixed before managers are given accounts.
