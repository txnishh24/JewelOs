# JewelOS module review: REPORTS

- Date: 2 Dec 2026
- Code reviewed: `main` at `cb80675` (batch78)
- Reviewer: Claude Code (cloud project thread), read-only audit
- No app code was changed. Nothing was deployed, pushed to `main` or migrated. No live data was read.

## Plain-words summary (for Tanish)

- The Reports screen's main numbers (Revenue, GST, Profit, Expenses, refunds) are worked out the same way as the bills themselves. Cancelled (deleted or voided) bills are left out, refunds are taken off in the month they were paid, and customer advances are not counted as sales. That core is sound.
- **The GSTR-1 file is broken for every bill.** The "Invoice Date" column comes out as garbage like `30T19:00:00.000Z-11-2026`. A CA or the GST portal cannot use it as it is. A bill made between midnight and 5:30 AM also shows the previous day.
- **"Total Collected", "Credit Given" and "Net Cash" for a past month keep changing.** Money a customer pays in December against a November bill is shown as collected in November. The Day Book puts that same money in December, so the two screens disagree.
- **"Net Cash" leaves out money paid to suppliers, karigar payments and order advances.** It reads higher than the cash the shop really has.
- **Deleting an old bill rewrites a month already closed and filed for GST.** No credit-note line is left in Reports.
- **Archived (deleted) Girvi loans still count** in Reports' Girvi Portfolio, in Girvi interest income and in the PDF. The Dashboard leaves them out, so the two disagree.
- **A "View only" user can see the Girvi borrower list and every unpaid customer balance on Reports**, although the same user is blocked from Girvi and from receivables on the Dashboard. As with every screen, this is a screen-only lock: the full shop data is already on the phone.
- Smaller issues: two different "category revenue" numbers on one page, "Interest Earned" shows interest not yet received, the month CSV file is named "SriSai-…", and the PDF always shows the current month.

**Verdict: CONDITIONALLY READY for a trusted-shop pilot, NOT READY for commercial production.** Fix the GSTR-1 date (one small change) before any shop uses that export.

---

## 1. Executive verdict

**CONDITIONALLY READY.**

- Trusted-shop pilot: safe, if the shop is told (a) not to upload the GSTR-1 CSV until R-1 is fixed, and (b) to read "Total Collected" / "Net Cash" as indicative and use the Day Book for cash.
- Commercial production: not safe. A paying shop will file GST from R-1 and reconcile cash from R-2/R-3. Both give wrong figures today. R-4 (retroactive month change on delete) breaks a filed GST month.

No P0 found in Reports itself. Cross-shop exposure is not possible from this module: every figure is computed in the browser from the one shop blob already loaded.

## 2. Module scope and architecture

- Frontend only. Every report is computed in the browser from the global state `S` (one JSON blob per shop, loaded through `store-proxy`). There is no server-side report, no SQL report, no cache. Reports re-compute on every render.
- So the "source of truth" of every report is the same in-memory blob the bills, girvi and Day Book use. Correctness depends only on the formulas below.
- Persistence: Reports write nothing except an `activityLog` line on export.
- Access control: client-side tab gating only (`switchTab` `js/02-ui-inactivity-modals.js:142-150`, `applyFeatureGates` `js/05-auth-login.js:638-650`). `store-proxy` does not gate reads per role. Known and documented; not re-reported as a new finding.

Screens and files in scope:

| Report | Where shown | Code |
|---|---|---|
| Monthly metrics (Revenue, Profit, GST, Total Collected, Credit Given, Net Cash) | Reports tab | `renderReports` `js/03-billing-numbers.js:1233-1286` |
| 6-month revenue/profit chart | Reports | `js/03-billing-numbers.js:1288-1310` |
| P&L statement + All-time summary | Reports (owner only) | `js/03-billing-numbers.js:1312-1366` |
| Top products, By category, Sales in month | Reports | `js/03-billing-numbers.js:1368-1410` |
| Top customers, Pending aging | Reports | `js/03-billing-numbers.js:1412-1460` |
| Girvi Portfolio | Reports | `js/03-billing-numbers.js:1462-1500` |
| Metal-wise, Category-wise, Week-over-week, Category Intelligence | Reports | `renderReportsIntelligence` `js/06-inventory-stock.js:677-800`, helpers `:88-155` |
| Month CSV | Reports "Export CSV" | `exportMonthCSV` `js/03-billing-numbers.js:1082-1101` |
| GSTR-1 CSV | Reports | `exportGSTR1`, `exportGSTR1Month`, `_doGSTR1Export` `js/03-billing-numbers.js:1108-1215` |
| All-sales CSV, Excel workbook, PDF report | Settings > Backup & Export | `exportCSV`, `exportSheetsData`, `exportAllExcel`, `showPdfReport` `js/07-settings-plans.js:6-330` |
| Dashboard cards (consistency only) | Home | `renderDash` `js/06-inventory-stock.js:244-520` |
| Karigar fine-gold report | Karigars > Reports | `kg2ReportsHtml` `js/11-karigar.js:2791` (light look only, see section 12) |

Shared engine (all in `js/01-sync-core.js` unless noted): `calcSaleTotals` (`js/02:48`), `calcSaleProfit` 2222, `saleItemCost` 2209, `calcRefundAdj` 2245, `calcCashFlow` 2267, `calcMonthProfit` 2943, `calcAllTimeProfit` 2994, `calcDayBookExpenses` 2917, `saleItemCostMissing` 2139, `shopHasNoCosts` 2148, `girviLedgerState` (`js/04:1760`), `girviOutstanding` / `girviInterestAccrued` (`js/04:1835-1842`), `mktVal` 1195, `dbDayKey` (`js/10:69`).

## 3. Per-report table (data source, formula, assessment)

| Report | Data source | Formula | Correct? | Known discrepancies | Missing tests |
|---|---|---|---|---|---|
| Revenue (month) | `S.sales` in month by local date; `refunds` by refund date; girvi payments' `interestPortion` | Σ `grand` (locked, GST-incl., net of discount) − Σ refunds in month + girvi interest received | Yes for sales/refunds | Includes interest from archived girvi (R-5) | Archived girvi |
| Profit / P&L | same + product cost snapshot + Day Book expense entries | Σ(grand − cost − GST) for costed sales; refunds reverse cost of returned items; + interest; − expenses | Yes (owner only) | Cost-missing sales left out, shown as a reconciling line (R34 C). Category Intelligence uses a different revenue (R-7) | Mixed-shop P&L reconciles to the rupee |
| GST Collected | same | Σ `taxable × gst%` − GST share of refunds | Yes | Refund GST not in GSTR-1 export (labelled on screen) | — |
| Total Collected | `S.sales` dated in month | Σ (all money ever paid on that bill − old-gold value) | **No** (R-2) | Later payments land in the sale's month; "Manual" settles counted as money | Later payment in next month |
| Credit Given | `S.sales` dated in month | Σ **current** balance of those bills | Mislabelled (R-2) | Changes as bills get paid; is "still unpaid from this month's bills" | — |
| Net Cash | sales, girvi principal/payments, Day Book expenses, refunds | cashIn + girviIn − girviOut − expenses − refunds | **No** (R-3) | No purchases/supplier payments, karigar payments, order advances, owner drawings | Purchase in month |
| 6-month chart | `calcMonthProfit` per month | as above | Yes | — | — |
| Top products | month sales | `rate × weight × qty` labelled "Revenue" | Partly (R-7) | Metal value only, no making/GST | — |
| By category / Sales in month | month sales | units, weight, `grand`, `bal` | Yes | — | covered (`regression.test.js:3230`) |
| Top customers | month sales | Σ grand, Σ profit, Σ bal | Yes | Not net of refunds (PDF version is) | — |
| Pending aging | all sales with `bal>0` | age = today − bill date | Yes | Visible to read-only (R-6) | — |
| Girvi Portfolio | `S.girvi` not closed | Σ `girviOutstanding`, Σ `girviInterestAccrued`, LTV>0.85 | **No** (R-5, R-8) | Includes archived loans; "Interest Earned" is unpaid accrued interest | — |
| Metal-wise / Category-wise revenue | month sales | rate×wt×qty + making + item diamond | Partly (R-7) | Pre-GST, pre-discount; disagrees with Category Intelligence | — |
| Week-over-week | all sales, rolling 7-day windows ending now | Σ grand | Yes as labelled | Not net of refunds; windows are rolling, not calendar weeks | — |
| Category Intelligence | month sales | revenue = rate×wt×qty (no making); profit via `calcItemProfit` (includes making) | **No** (R-7) | Profit can exceed revenue | — |
| Month CSV | month sales | invoice, date, items, weight, modes, grand, bal | Yes (values) | File named `SriSai-…` (R-10) | — |
| GSTR-1 CSV | GST sales by IST month | taxable, CGST/SGST/IGST split, HSN 7113 | **No** (R-1) | Invoice date malformed and UTC day | Date column |
| Settings CSV / Excel | all sales etc. | as Sales sheet | Values yes | Date is UTC day (R-9) | — |
| PDF report | current month only | P&L + capital + all-time + top 5 | Partly | Ignores the month picked on Reports; girvi total includes archived (R-5, R-11) | — |
| Dashboard Today / Outstanding / Girvi | sales by IST day, all balances, non-archived girvi | Σ grand, Σ bal, Σ outstanding | Yes | Girvi total differs from Reports' (R-5) | — |

## 4. Findings

### Critical (P0)

None found.

### High (P1)

**R-1. GSTR-1 export writes a broken invoice date for every bill (confirmed by test).**
- Where: `js/03-billing-numbers.js:1171-1176` (`_doGSTR1Export`).
- Why: sale dates are stored as full UTC ISO strings (`billDateISO`, `js/01-sync-core.js:1038-1043`). The export splits that string on `-` and reverses the parts, which was written for a plain `YYYY-MM-DD`.
- Probe result (synthetic bill typed for 1 Dec 2026, saved 00:30 IST): stored date `2026-11-30T19:00:00.000Z`; GSTR-1 row date `30T19:00:00.000Z-11-2026`.
- Two defects: the column is not a date at all, and for bills saved between 00:00 and 05:29 IST the day is the previous UTC day (the month filter at `:1133` uses `dbDayKey`, so the row is in December's file with a 30 Nov date).
- Impact: GST portal / offline tool rejects the file, or a CA re-keys dates by hand. A paid feature that is wrong on every row.
- Fix (not implemented): build the date from `dbDayKey(s.date)` and reformat that to `DD-MM-YYYY`. Add a regression test on the row text.

**R-2. "Total Collected" and "Credit Given" for a month change after the month ends, and disagree with the Day Book (confirmed by test).**
- Where: `calcCashFlow` `js/01-sync-core.js:2277-2290`; `calcSaleTotals` `js/02-ui-inactivity-modals.js:76-82`.
- Why: for each sale dated in the window it adds `t.adv`, which includes every later `extraPayments` entry whatever its date, and `t.bal`, the balance **today**.
- Probe: November bill ₹70,000, ₹20,000 paid at sale. Before: Nov Total Collected ₹20,000, Credit Given ₹50,000. Record ₹50,000 paid on 2 Dec. After: Nov Total Collected ₹70,000, Credit Given ₹0; Dec Total Collected ₹0.
- The Day Book posts the same ₹50,000 on 2 Dec (`js/10-daybook.js:170-183`, "Own date, never the sale date"). The two screens now disagree for both months.
- Also: an `extraPayments` entry with mode `Manual` (settled, mode not recorded) is counted as money collected here, while the Day Book marks it "mode not recorded" (`js/10-daybook.js:173-176`).
- Same cause: order advances and customer advances (`prevAdvance`) are counted on the date of the final sale, not the date the money came in.
- Impact: a jeweller comparing November's report printed on 30 Nov with the same report on 10 Dec sees different "collected" figures. Month-end cash reconciliation from Reports is unreliable.
- Fix: date each payment by its own date (creation payments on the sale date, each `extraPayments` row on `p.date`, reversals negative), as the Day Book already does. Rename "Credit Given" to "Still unpaid from this month's bills" or compute balance as at month end.

**R-3. "Net Cash" leaves out major cash outflows.**
- Where: `calcCashFlow` `js/01-sync-core.js:2331` (`netCash = cashIn + girviIn - girviOut - expenses - refundsOut`).
- Not included: purchase bill payments and supplier payments (`S.purchases[].amountPaid`, `supplierPayments`), karigar payments, Day Book non-expense outflows (owner drawings), order advances received, and refunds of order advances.
- Impact: a shop that buys stock in a month sees Net Cash far higher than the cash it has. Labelled "in − out", so a jeweller reads it as complete.
- Fix: either rename it "Net from sales and girvi", or compute it from the same posted lines the Day Book builds (all accounts), so the two can never drift.

**R-4. Deleting or voiding a past bill rewrites a closed, possibly GST-filed month (confirmed by test).**
- Where: `_deleteSaleGo` `js/03-billing-numbers.js:877-895` removes the sale from `S.sales`; every report re-computes from `S.sales`.
- Probe: October bill ₹72,100 incl. ₹2,100 GST. Owner deletes it in December. October revenue and GST both go to ₹0. Only `voidedInvNos` keeps the number.
- Guard today: a manager cannot void a bill on a closed Day Book day (`:865`); the owner can delete any bill.
- Impact: October GSTR-1 re-exported later no longer matches what was filed; no credit note line appears in the month of cancellation; P&L history changes silently. (This is also a Sales-module finding; listed here because it is what makes report totals change after historical edits.)
- Fix: keep cancelled bills as records (`status:'cancelled'`, `cancelledAt`) and post the reversal in the cancellation month, like refunds already are (H2 rule).

### Medium (P2)

**R-5. Archived (deleted) Girvi loans are still counted in four places (confirmed by test).**
- Girvi Portfolio on Reports: `js/03-billing-numbers.js:1473` filters only `status!=='closed'`. Probe: an archived active ₹1,00,000 loan appears, Outstanding ₹1,06,267.
- PDF "Girvi Exposure" and "Total Capital Stuck": `js/07-settings-plans.js:17`, same filter.
- Interest income in Revenue/Profit: `calcMonthProfit` `js/01-sync-core.js:2971-2984` and `calcAllTimeProfit` `:3011` walk every loan. Probe: archived loan's ₹6,000 interest counted in November revenue.
- Girvi principal out / repayments in Net Cash: `calcCashFlow` `:2297-2309`. Probe: ₹1,00,000 counted as lent in June.
- Every other girvi screen filters `!g._deleted` (Dashboard `js/06:260`, header metric `js/03:1266`, Excel `js/07:276`), so Reports and Dashboard disagree for any shop that has archived a loan.
- Open question for Tanish: if "archive" is used for real, finished-but-not-closed loans, their past interest should still count. If it means "entered by mistake", it should not. The code has no way to tell. Recommended: count interest only from non-archived loans, and make Portfolio/PDF match the Dashboard.

**R-6. "View only" (read-only) users see the Girvi borrower list and every unpaid customer balance on Reports (confirmed by test).**
- `isStaff()` is true for read-only (`js/05-auth-login.js:720`). Dashboard hides receivables and girvi for `isStaff()` (R26/R27, `js/06-inventory-stock.js:328-329`, `:511`). Girvi tab is blocked for read-only.
- But Reports is allowed for read-only (`js/02:146`, R32 1), and `renderReports` shows Girvi Portfolio (customer, principal, outstanding), Pending Aging (customer, amount), Credit Given and Total Collected with no role check.
- Read-only can also run Month CSV and GSTR-1 export (customer names, phones, GSTINs) — no role check in `exportMonthCSV` / `_doGSTR1Export`.
- Probe: read-only user, Reports render: `girviInReports: true`, `agingInReports: true`.
- Severity P2, not P1: it is screen-level only and the blob holds all data anyway (the known architecture limit). It is still a direct contradiction of R26/R27's stated intent.
- Fix: in `renderReports`, hide Girvi Portfolio and Pending Aging for `isStaff()`; gate both exports with `isManager()` (or owner). Decide whether a manager should see girvi on Reports (today: yes).

**R-7. Three different "revenue" numbers for the same items on one Reports page (confirmed by test).**
- Bill: 10 g 22K at ₹7,000 + ₹8,000 making + 3 % GST = grand ₹80,340.
- Category Intelligence: revenue ₹70,000 (metal only, `js/06-inventory-stock.js:145`), profit ₹13,000 (includes making, via `calcItemProfit`). Profit share looks impossible next to its own revenue.
- Category-wise Revenue bar: ₹78,000 (metal + making, `js/06:744`).
- Top products "Revenue": ₹70,000 (metal only, `js/03:1373`).
- Monthly Revenue metric: ₹80,340.
- Fix: one helper, "item net sale value" = share of the bill's taxable value (after discount, before GST), used by all four.

**R-8. "Interest Earned" on the Girvi Portfolio card is interest not yet received.**
- `js/03-billing-numbers.js:1475` sums `girviInterestAccrued` (unpaid accrued interest on open loans). Probe: a ₹1,00,000 loan with no payments shows ₹12,267 "Interest Earned".
- The money actually received is in the P&L (via `interestPortion`). Fix: relabel "Interest due (not yet received)".

### Low (P3)

- **R-9. Settings CSV and Excel use the UTC day.** `exportCSV` writes the raw ISO string (`js/07-settings-plans.js:116`); Excel uses `String(v).slice(0,10)` (`:221`, used for sales, purchases, orders, girvi). A bill saved 00:00-05:29 IST shows the previous day. Probe: 1 Dec 00:30 IST bill reads `2026-11-30`. Fix: `dbDayKey`.
- **R-10. Month CSV file name is hard-coded `SriSai-<Mon>-<Year>.csv`** (`js/03-billing-numbers.js:1098`). Every shop's export carries another business's name. Fix: use the shop name, as `exportCSV` does.
- **R-11. PDF report always shows the real current month**, not the month picked on Reports (`js/07-settings-plans.js:8-12`). Also uses CSS variables (`var(--gold)`) that the print window does not define, so colours drop when printed. Fix: pass `repYear/repMonth`; inline colours.
- **R-12. Month and week filters use the device's local time, not IST.** `filterSalesByMonth`, `calcMonthProfit`, `calcWeekRevenue` use `new Date(s.date)` local; GSTR-1 month and Dashboard "today" use `dbDayKey` (also local). Consistent on an IST phone; a phone set to another time zone shifts edge bills. Low risk for Indian shops; note only.
- **R-13. Top Customers on Reports are gross, the PDF's are net of refunds** (`js/03:1418` vs `js/07:72`). Small mismatch.
- **R-14. `calcMonthProfit` month end is 23:59:59.000**, so a refund at 23:59:59.5 on the last day falls out of every month (`js/01-sync-core.js:2945`). Negligible.
- **R-15. Stock Value (Dashboard, PDF, Excel) is at today's selling rate on net weight**, without making or cost (`mktVal`, `js/01-sync-core.js:1195`). Not confused with sales value, but there is no cost-basis stock valuation anywhere. Label it "at today's rate".

## 5. Business-logic defects (summary)

- Cash is dated by bill, not by payment (R-2). Day Book does it right.
- Net Cash is incomplete (R-3).
- Cancellation rewrites history instead of posting a reversal (R-4); refunds already do it right.
- Girvi archive not respected in Reports (R-5); "earned" means "accrued" (R-8).
- Revenue means different things on one page (R-7).
- Checked and correct: advances are not counted as revenue (order advance and `prevAdvance` reduce the balance only); old-gold exchange is a payment, not revenue reduction and not cash (`calcCashFlow:2283-2289`); historical bills use `lockedRate`/`lockedGrand`, so a rate change does not move past revenue; profit uses the sale-time cost snapshot (`costSnap`), so later product-cost edits do not move past profit; refunds are dated by refund date and reverse the cost of returned items only.

## 6. Data-integrity risks

- Reports never write shop data. The only write is an `activityLog` line on export. The Excel export recalculates purchases on a copy (`js/07:250`). No integrity risk from viewing or exporting.
- Integrity risk comes from upstream edits that reports faithfully reflect: R-4 (delete), and the refund/stone-cost manipulations in R36 F2/F3 (section 8).

## 7. Security risks

- R-6: read-only sees girvi and receivables; read-only can export customer phones and GSTINs.
- All gating is client-side; any role with a session already holds the whole blob (architecture, known since `docs/SECURITY-REVIEW-2026-09-14.md`). Not re-scored here.
- Output escaping: customer names, product names, categories and metals go through `escHtml` on Reports (regression test at `tests/regression.test.js:3548`); PDF names escaped (`js/07:76`); CSV cells via `csvCell`; Excel via `xlEsc` with text cells (no formula injection). No XSS found in this module.

## 8. Earlier reviews: confirmed, fixed, new

- **`TO-CLAUDE-CODE-R37.md` is not in the repository** (not on `main` or any remote branch; `git log --all` has no file with R37 in its name). It probably exists only in `E:\jewelos`. R37's findings could not be compared one by one. **Not verified.**
- Compared instead with `docs/R36-FIX-QUEUE.md` and HANDOFF R26-R34 notes that touch reports:
  - Still present (confirmed by reading the code): R36 F2, a refund with repeated item indices reverses that item's cost many times, inflating profit — `calcRefundAdj` `js/01-sync-core.js:2257-2262` adds `saleItemCost` once per listed index, no de-duplication. R36 F3, negative `stoneCost` raises profit — `saleItemCost` `:2214` uses it unchecked. Both are server-side items on hold in the R36 queue; reports amplify them.
  - Already fixed (checked): refunds dated by refund month (H2); cost-missing sales left out of profit and shown as a reconciling line (R32 3, R33, R34 C/D); profit hidden from non-owners (R26: P&L card, profit metric, CSV profit column, PDF owner gate, Excel owner gate); Day Book expenses in Net Cash (QA P2-18); category from product (QA 30 Sep); Category Intelligence month window (QA 3 Oct M8); girvi interest from ledger split, not live accrued (`calcMonthProfit` comment).
  - New in this review: R-1, R-2, R-3, R-5, R-6, R-7, R-8, R-9, R-10, R-11. R-4 overlaps the Sales module (delete semantics) but its effect on reports is new here.

## 9. Missing tests

None of these is covered by `tests/regression.test.js` today:

1. GSTR-1 row text: invoice date `DD-MM-YYYY` from the IST day (R-1).
2. `calcCashFlow` with an `extraPayments` row in the next month (R-2).
3. `calcCashFlow` vs Day Book month totals reconcile for the same synthetic shop (R-2, R-3).
4. Archived girvi excluded from Reports Portfolio, PDF, interest income (R-5).
5. Reports render as read-only: no girvi, no aging (R-6).
6. Category Intelligence revenue ≥ its profit, and equals Category-wise Revenue (R-7).
7. Excel and Settings CSV date for a 00:30 IST bill (R-9).
8. Month-CSV filename contains the shop name (R-10).
9. A refund with duplicate item indices does not reverse cost twice (R36 F2, client side).

## 10. Exact reproduction steps

Automated (what this audit ran): `TZ=Asia/Kolkata node <scratch>/reports-probe.js`, a read-only script that loads the real `js/*.js` through `tests/harness.js` with synthetic data. It is not committed (audit is report-only); the scenarios are below so anyone can rebuild it.

By hand on a local build or the E2E shop `77c4aefe` (never a customer shop):

- R-1: make a GST bill. Reports > GST Filing Export > month button. Open the CSV: column C reads like `02T09:15:00.000Z-12-2026`.
- R-2: make a bill dated in the previous month with part payment. Note that month's Total Collected. Today, record the remaining payment on that bill. Go back to the previous month on Reports: Total Collected went up, Credit Given went down. Day Book shows the payment today.
- R-3: add a purchase bill paid in cash this month. Reports > Net Cash does not move.
- R-4: as owner, delete a bill from last month. Reports > last month: revenue and GST drop.
- R-5: create a girvi loan, archive it (delete). Dashboard Pending Girvi drops; Reports > Girvi Portfolio still lists it.
- R-6: log in as a View-only user. Open Reports: Girvi Portfolio and Pending Aging show names and amounts.
- R-7: sell one item with making charge. Compare Category Intelligence revenue, Category-wise Revenue and Revenue.
- R-10: Reports > Sales in month > Export CSV. File is `SriSai-….csv`.

## 11. Recommended fixes (not implemented), in order

1. R-1 GSTR-1 date (one line plus a test). Do first.
2. R-6 hide girvi/aging and gate exports for `isStaff()` (small, `js/03` only).
3. R-5 add `!g._deleted` to the four girvi loops; Tanish confirms what "archive" means.
4. R-2 + R-3 rebuild Total Collected / Net Cash from dated payment lines (reuse the Day Book's line builder for all modes). Medium change; touches money figures, so `jewelos-invariant-tester` plus e2e.
5. R-4 cancellation as a dated reversal record instead of removal. Larger; touches sales, invoice numbers and Day Book; needs a plan and Tanish's word.
6. R-7 one "item net value" helper.
7. R-8 … R-15 labels and small fixes, batch together.

## 12. Files and functions reviewed

- `js/03-billing-numbers.js`: 1060-1505 (all Reports, exports, GSTR-1), 861-900 (`deleteSale`).
- `js/01-sync-core.js`: 1038-1046, 1195-1215, 1876-1910, 2135-2340, 2890-3100.
- `js/02-ui-inactivity-modals.js`: 48-90 (`calcSaleTotals`), 120-175 (`renderTab`, `switchTab` gating), 767 (`initSaleDate`), 1490-1545, 1598 (sale item and date build).
- `js/04-orders-detail.js`: 1835-1842.
- `js/05-auth-login.js`: 617-700 (feature/role gates), 716-734 (role helpers).
- `js/06-inventory-stock.js`: 85-155, 244-330, 495-520, 659-800.
- `js/07-settings-plans.js`: 1-330.
- `js/10-daybook.js`: 55-90, 140-200 (posting rules, for comparison).
- `js/11-karigar.js`: 2791-2830 (`kg2ReportsHtml`), light look only.
- `index.html`: 2793-2850 (Reports panel), 3540-3555 (Backup & Export).
- `HANDOFF.md` (NOW, WAITING, newest entries), `docs/R36-FIX-QUEUE.md`.

## 13. Unverified areas

- **R37 findings**: file not in the repo (section 8).
- **Karigar reports**: only read, not tested. Karigar ledger is OFF everywhere. Whether a manager sees karigar names on Karigars > Reports (CLAUDE.md says names are owner-only) was not checked; the Karigar thread should cover it.
- **Girvi interest maths** (`girviLedgerState`): taken as given; it is the Girvi module's subject and must not be rewritten.
- **Screen rendering, phone widths (360/390 px), printing**: not clicked through. No browser run.
- **e2e suite** (`npm run test:e2e`): not run. This cloud thread cannot reach the live backend or the test shop.
- **Live data**: not read. Whether any real shop has archived girvi loans, `Manual` settlements or old-month deletions (which decides how much R-2/R-4/R-5 matter today) is unknown. Cowork can count these read-only.
- **`tests/edge-functions.test.js`**: did not run here (`sucrase` not installed); it does not touch reports.
- **`store-proxy` role checks** on reads: not reviewed (architecture item).

## 14. Test commands and actual results

Run on Linux in the cloud container, `main` at `cb80675`, check.bat steps run by hand (check.bat itself is Windows-only).

| Command | Result |
|---|---|
| `for f in js/*.js; do node --check "$f"; done` (13 files, one at a time) | all ok |
| `node tests/regression.test.js` (container time zone UTC) | 584 passed, 2 failed. Both failures are the IST-day tests; they assume an IST clock |
| `TZ=Asia/Kolkata node tests/regression.test.js` | **586 passed, 0 failed** |
| `node tests/karigar-v2.test.js` | 344 passed, 0 failed |
| `node tests/karigar-ledger-client.test.js` | 91 passed, 0 failed |
| `node tests/edge-functions.test.js` | did not run: `sucrase` missing (0 tests ran) |
| `node tests/sql-kg-ledger.test.mjs` | all passed |
| `node tests/sql-store-history.test.mjs` | all passed |
| `checks/` (10 scripts) | `backup-check` OK, `roundtrip` PASS (33 keys), `making-basis` ALL PASSED, `loadorder` none, `unescaped-ids` none; `scope`, `handlers`, `ids`, `css`, `unquoted-args` printed their usual hit lists (not diffed against a previous run) |
| `TZ=Asia/Kolkata node reports-probe.js` (synthetic data, real code) | R-1, R-2, R-4, R-5, R-6, R-7, R-8, R-9 reproduced; output values quoted in each finding |
| `npm run test:e2e` | **not run** (no backend access from this thread) |

## 15. Final verdict

**CONDITIONALLY READY.**

- **Trusted-shop pilot: yes**, with R-1 fixed first (or the GSTR-1 export hidden), and the shop told to use the Day Book, not Reports' "Total Collected"/"Net Cash", for cash.
- **Commercial production: no.** R-1 to R-4 give wrong GST and cash figures that a paying jeweller or their CA will rely on. R-5 to R-7 make Reports disagree with the Dashboard and with itself, which costs trust quickly.
