# Dashboard (Home) module review

- **Date:** 2 Dec 2026
- **Code reviewed:** `main` at `cb80675` (APP_BUILD 78)
- **Reviewer:** Claude Code, cloud session. Read-only audit. No app code changed, nothing deployed, no migration, no live data touched.
- **Scope:** section 1 (shared review rules) and section 10 (Dashboard) of Tanish's module review prompts.

---

## Plain-words summary (for Tanish)

**Verdict: CONDITIONALLY READY.** Safe for a trusted-shop pilot. Not ready to sell until four fixes go in.

The Home screen does not damage any data. It only reads data and shows it. Nothing on it can change a bill, stock or a loan. Most numbers are right: outstanding dues, pending Girvi, stock value, pieces in stock and the stock-by-purity bars all match their source modules.

Four things are wrong and matter:

1. **"Net Cash" leaves out money paid to suppliers.** If you pay ₹5,00,000 cash for stock today, Home still says your net cash is unchanged. The Day Book shows the ₹5,00,000 correctly. So the two screens disagree.
2. **Money a customer pays later is put on the wrong month.** If a customer clears an old bill today, Home's "Cash Flow - This Month" does not count it. It adds it to the month of the old bill instead.
3. **Returns are not taken off "Today's Sales" and "Today's Profit".** A bill made and fully returned today still shows as a sale and a profit on Home. The Reports screen takes it off correctly.
4. **Staff can see things you decided they must not see.** On Home, staff see the "Pending Balances" list (customer names, phones and how much each owes), Girvi loans due this week with the borrower's name, and the rupee value of old stock. Your earlier rules (R26, R27) say staff see no dues, no Girvi and no stock value. Managers also see the old-stock rupee value.

Also: if one part of Home crashes, the rest of Home stops updating and keeps showing old numbers with no warning.

None of these lose data. All four are small, contained fixes in two files (`js/06-inventory-stock.js`, `js/05-auth-login.js`) plus `calcCashFlow` in `js/01-sync-core.js`.

---

## Executive verdict

**CONDITIONALLY READY.**

- **Trusted-shop pilot:** yes, with the owner told that the Day Book, not Home, is the cash truth until P2-1 and P2-2 are fixed.
- **Commercial production:** not yet. P2-1 to P2-5 should be fixed first. The dashboard is the first screen a paying jeweller sees, and three of its money figures can disagree with the Day Book and Reports.
- No P0 or P1 finding belongs to the dashboard itself. One inherited P1 (staff receive the whole shop blob from the server) is listed for context only; it belongs to the auth and multi-tenant audits.

---

## Module scope and architecture

**What the dashboard is:** the Home tab, `#panel-dashboard` in `index.html:2229-2321`. One render function, `renderDash()` in `js/06-inventory-stock.js:244-524`, fills every card.

**Data flow:**

1. Login or app start: `js/04-orders-detail.js:1595-1632` loads the per-shop cache (`loadCache`), calls `renderDash()`, then fetches the shop blob from `store-proxy` and calls `renderDash()` again.
2. Every 60 s (`AUTO_REFRESH_MS`, `js/00-config-state.js:29`) `startAutoRefresh` (`js/01-sync-core.js:798-841`) polls the cloud. It re-renders the active tab only when the data fingerprint changed.
3. Opening the Home tab calls `renderDash()` (`js/02-ui-inactivity-modals.js:115`). Many save callbacks also call it directly.
4. `renderDash()` reads only the in-memory global `S` (one JSON blob per shop). It writes nothing back. No dashboard path saves data.

**Persistence:** none. The dashboard is a pure view over `S.sales`, `S.products`, `S.purchases`, `S.girvi`, `S.orders`, `S.dayBook`.

**Backend:** none of its own. `store-proxy` GET returns the whole shop blob to every role that can read (`supabase/functions/store-proxy/index.ts:350-367`). Every role gate on Home is client-side only.

**Helpers it depends on:** `calcSaleTotals` (`js/02:48`), `calcSaleProfit`, `calcRefundAdj`, `calcCashFlow`, `calcMonthProfit`, `mktVal`, `getSalesDueSoon`, `getAgingDays` (`js/01`), `girviOutstanding`, `girviComputeStatus` (`js/04`), `runInsightEngine`, `buildTodayActions` (`js/05:1720-1990`), `calcCategoryPerf`, `orderDelayRisk`, `getDeadStock`, `fsnCard` (`js/06`), `dbDayKey`, `dbDayView` (`js/10`).

**Roles:** `isOwner` / `isStaff` (staff and readonly) / `canSeeProfit` (owner only), `js/05-auth-login.js:716-734`. A manager is neither owner nor staff.

---

## Metric table

Metric → Source → Formula → Verification result. "Probe" means checked by running the real code on synthetic data (see Test commands). "Read" means checked by reading the code only.

| # | Card / metric | Source | Formula (as coded) | Result |
|---|---|---|---|---|
| 1 | Date header | device clock | `new Date().toLocaleDateString('en-IN')` | OK while re-rendered. Stale overnight (P3-3). Read |
| 2 | Rates strip | `S.rates` | 22K and silver ₹/g; "Set today's rate" until saved | OK. Covered by regression R26 test |
| 3 | Today's Sales | `S.sales` | sum `calcSaleTotals(s).grand` where `dbDayKey(s.date)` = today | **Wrong after a return**: refunds not subtracted (P2-3). Probe |
| 4 | Today's Purchase (owner) | `S.purchases` | sum `totalAmount`, `!_deleted`, dated today | OK. Read |
| 5 | Today's Profit (owner) | `S.sales` | sum `calcSaleProfit(s).profit` for today; cost-missing sales flagged | **Wrong after a return** (P2-3). Cost-missing handling OK. Probe |
| 6 | No-cost note (owner) | `S.products`, `S.sales` | count products with no `costRate`; sales with `saleCostMissing` | OK. Read |
| 7 | Stock Value (owner, hidden by default) | `S.products` not sold | `mktVal(p)` = net weight (if set and < gross) x today's rate | OK. Matches Stock tab and CSV export (`js/07:236`). Read |
| 8 | Outstanding Payments (owner, manager) | `S.sales` | sum `calcSaleTotals(x).bal` | OK, matches Customers. Voided bills are removed from `S.sales` (`js/03:889`), so excluded correctly. Probe |
| 9 | Pending Girvi (owner, manager) | `S.girvi` not deleted, not closed | sum `girviOutstanding(g)` (Girvi interest engine) | OK; matches Girvi tab "expected" (`js/08:31`). Includes defaulted loans (label says "active loans"). Read |
| 10 | Pieces in Stock | `S.products` not sold | sum `qty` (null = 1) | OK. Read |
| 11 | Today's Actions | girvi, sales, orders | `buildTodayActions()` | Staff leak (P2-4). Girvi due rule uses `duration`, same as Girvi tab. Probe |
| 12 | Recent Activity | last 5 `S.sales` (staff: own bills) | grand, profit, due | Loss shown as green "↑" (P3-5). Read |
| 13 | Business Insights | many | `runInsightEngine()` | Rule 12 false alarm (P3-1). Rules 3, 8, 9 leak to staff; rule 8 to manager (P2-4). Probe |
| 14 | Cash Flow - This Month | `S.sales`, `S.girvi`, `S.dayBook` | `calcCashFlow(month start, today)` | **Wrong**: no purchases or supplier payments (P2-1); later payments dated to the bill (P2-2); first 5 h 30 min of the 1st left out (P3-2). Probe |
| 15 | Capital Status (owner) | as 7, 8, 9 | stock + credit + girvi | OK (same figures as 7, 8, 9). Read |
| 16 | Gold / Silver by Purity | `S.products` not sold | sum `p.weight` (gross) per purity | OK as gross weight; label does not say gross (P3-8). Read |
| 17 | Pending Balances (detail) | `S.sales` | per name+phone sum of `bal`, oldest age | Figures OK. **Shown to staff** (P2-4). Probe |
| 18 | Orders Due Soon | `S.orders` not delivered/cancelled | first 4 by delivery date, `orderDelayRisk` | Label off near midnight (P3-4). Est. profit owner only. Read |
| 19 | Top Categories | `S.sales` this vs last month | `calcCategoryPerf()` revenue, units, profit | Revenue not net of refunds (part of P2-3). Read |
| 20 | Girvi Portfolio card (owner, manager) | `S.girvi` not deleted | counts by stored `status`; outstanding in ₹K | Counts can be stale (P3-7); ₹K rounding (P3-6). Read |

---

## Critical findings (P0)

None.

## High findings (P1)

None in the dashboard itself.

**Inherited, for context only (not counted here):** `store-proxy` GET returns the full shop blob to staff and readonly users (`supabase/functions/store-proxy/index.ts:350-367`). Every "staff cannot see X" rule on Home is cosmetic: a staff member with browser dev tools can read all dues, Girvi, costs and profit. This is the known one-JSON-blob limit (CLAUDE.md) and the server role check is still `ROLE_CHECK_MODE=log`. It belongs to the Authentication and Multi-tenant audits.

## Medium findings (P2)

### P2-1 "Net Cash" ignores purchases and supplier payments (confirmed)

- **Where:** `js/01-sync-core.js:2267-2340` (`calcCashFlow`), shown at `js/06-inventory-stock.js:363-393`.
- **What:** `netCash = cashIn + girviIn - girviOut - expenses - refundsOut`. Purchase payments (`bill.amountPaid`), later supplier payments (`supplierPayments`), order advances received and karigar payments are never counted. The Day Book counts purchases (`js/10-daybook.js:199-222`).
- **Failure:** the owner pays a supplier ₹5,00,000 cash today. Home "Net Cash" does not move. Day Book "Total Out" shows ₹5,00,000.
- **Proof (probe):** `cash purchase 5,00,000 today -> netCash 0 | daybook today totalOut 500000`.
- **Also:** "Cash Out (old gold)" is shown in red under Cash Flow but is (correctly) not subtracted. A jeweller will read it as cash that left the shop.
- **Fix (not done):** either rename the card to what it measures ("Sales and Girvi collections") or build it from the Day Book lines (`dbDayView` per day) so Home and Day Book can never disagree. The second is better.

### P2-2 Cash Flow books later payments on the bill's date, not the payment date (confirmed)

- **Where:** `js/01-sync-core.js:2281-2295`. A sale is included only if `s.date` is in the window; then `t.adv` (which includes every `extraPayments` entry ever, `js/02:72-77`) is added.
- **Failure 1:** a bill from last month for ₹1,40,000 with ₹40,000 paid. Today the customer pays ₹50,000. This month's "Total Collected" stays the same. Last month's figure rises by ₹50,000 after the month has closed.
- **Failure 2:** an order advance received in October and applied to a December bill (`prevAdvance`) counts as December collection.
- **Proof (probe):** with the sale above and a same-day ₹70,000 refund on another bill, Home shows "Total Collected ₹20,000, Net Cash −₹50,000". Real money for the day: +₹20,000 +₹50,000 −₹70,000 = ₹0.
- **Contrast:** the Day Book posts `extraPayments` on their own date (`js/10-daybook.js:169-184`), and `calcCashFlow` already does this for refunds and Girvi payments.
- **Fix (not done):** same as P2-1. If kept separate, loop `extraPayments` by `p.date` the way refunds are handled.

### P2-3 Returns are not taken off Today's Sales, Today's Profit, weekly sales or Top Categories (confirmed)

- **Where:** `js/06-inventory-stock.js:277-279` (today), `js/05-auth-login.js:1760-1761` (rule 3, week vs week), `js/06-inventory-stock.js:127-157` (`calcCategoryPerf`).
- **What:** these sum `calcSaleTotals(s).grand` and `calcSaleProfit(s).profit` with no `calcRefundAdj`. `calcMonthProfit` (Reports, insight rule 1) and insight rule 9 do subtract refunds.
- **Failure:** a ₹70,000 bill made and fully refunded today. Home: "Today's Sales ₹70,000, Today's Profit ₹5,000". Insight rule 1 for the same month: revenue down 100 % (net of the refund). Two numbers on one screen disagree.
- **Proof (probe):** `OWNER today strip: Today's Sales ₹70,000 1 bill(s) ... Today's Profit ₹5,000` with a same-day full refund.
- **Fix (not done):** subtract `calcRefundAdj(s, dayStart, dayEnd)` (amount and profit) for refunds dated today, across all sales, as `calcMonthProfit` does for the month.

### P2-4 Staff (and managers) see figures the R26/R27 rules hide (confirmed)

The code comments state the rules: "R26: staff see no girvi totals", "R27: staff see no receivables", "R26: manager and staff ... no stock value". These Home items break them:

| Leak | Who sees it | Where | Proof |
|---|---|---|---|
| Pending Balances (detail): every customer's name, phone, amount owed, age, and the total | staff, readonly | `js/06-inventory-stock.js:429-456`, no role check | Probe: `STAFF pending-bal has names: true ... Ramesh Shah 9876543210 ₹50,000` |
| "N girvi due within 7 days: G-1 (Sunita Patil)" | staff, readonly | `js/05-auth-login.js:1916-1922`: `getGirviDueSoon(7)` is not behind `_stf` | Probe: `STAFF actions: 1 girvi due within 7 days G-1 (Sunita Patil)` |
| Old-stock rupee value ("N items (₹70,000) in stock 90+ days"), which is stock value | staff, readonly, manager | `js/05-auth-login.js:1829-1836`, rule 8, no role check | Probe: `STAFF insights: 1 items (₹70,000) ...` |
| Week sales ₹, top-3 customers' names and revenue, category revenue | staff, readonly | rules 3 and 9, `js/06:481-504` | Read. Whether staff may see revenue is not written as a rule anywhere; flagged for Tanish |
| Net Cash still includes Girvi lent, Girvi collected and expenses while those lines are hidden | staff, readonly | `js/06:372-377` | Probe: staff Cash Flow shows only "Total Collected ₹20,000" yet "Net Cash −₹50,000" |

- **Why the tests missed it:** the R26 sweep test (`tests/regression.test.js:7930-7965`) reads `dash-today-strip`, `dash-business-snapshot`, `stock-banner`, `recent-sales`, `dash-insights`, `dash-more-girvi`. It never reads `dash-pending-bal` or `dash-actions`, and its product has no old `createdAt`, so rule 8 never fires.
- **Fix (not done):** gate `dash-pending-bal` and the girvi-due action with `isStaff()`; gate rule 8's value with `canSeeProfit()`; for staff, hide Net Cash or compute it from the lines they can see. Add the two missing ids and an old product to the sweep test.
- **Limit:** even fixed, the data stays readable by staff from the server (see inherited P1).

### P2-5 One failing part stops the whole Home screen, silently (confirmed)

- **Where:** `renderDash()` (`js/06:244-524`) has no try/catch around any section. Most callers wrap it in `try{ renderDash(); }catch(e){}` (`js/01:566,592`, `js/04:1611,1614,1632`), which hides the error. `gold-breakdown`, `silver-breakdown` and `recent-sales` are written with no null check (`js/06:400,404,411`).
- **Failure:** any exception (a malformed Girvi record in `girviLedgerState`, a bad order date, a future code change) stops every section after it. Those cards keep the numbers from the previous render. No banner, no toast.
- **Proof (probe):** with `runInsightEngine` forced to throw, `renderDash` threw and `stock-banner` and `recent-sales` kept their old content (`after throw stock-banner: OLD | recent: OLD`).
- **Fix (not done):** wrap each section in its own try/catch that writes a small "Could not load this card" message and logs to Sentry.

## Low findings (P3)

- **P3-1 False "No sales recorded today" insight after 2 pm (confirmed).** `js/05-auth-login.js:1868-1876` compares `s.date === dbDayKey(now)`. Sale dates are full ISO timestamps (`billDateISO`, `js/01:1038-1043`), so the match is always empty. Probe: `Rule12 match count (sale made today): 0 vs dbDayKey match 1`. Fix: `dbDayKey(s.date) === dbDayKey(now)`.
- **P3-2 Cash Flow drops the first 5 h 30 min of the 1st (confirmed).** `renderDash` passes `'YYYY-MM-01'` (`js/06:257`); `calcCashFlow` does `new Date('YYYY-MM-01')`, which is UTC midnight, 05:30 IST. Probe: a sale at 02:00 IST on the 1st gives `cashIn 0` while `calcMonthProfit` counts it. Fix: parse the key as a local day (as `_ordDeliveryDay` does).
- **P3-3 "Today" goes stale overnight (read).** Auto-refresh re-renders only when the data fingerprint changes (`js/01:827-836`). A phone left open on Home overnight keeps yesterday's date header and "Today's" figures until a tab change. The header does show yesterday's date, so it is at least labelled.
- **P3-4 Orders Due Soon label near midnight (read).** `orderDelayRisk` (`js/06:44-50`) uses `new Date('YYYY-MM-DD')` (05:30 IST). Between 00:00 and 05:30 an order due today shows "In 1d". Today's Actions uses `_ordDeliveryDay` and says "due today". Two labels disagree for 5.5 hours.
- **P3-5 A loss is shown as a green "↑" (read).** `js/06:421` always prints `↑` in `--success` colour, even for negative profit. Today's Profit colours by sign; this line does not.
- **P3-6 Girvi card ₹K rounding (read).** `js/06:522` shows `Math.round(total/1000)` + "K". ₹1,49,500 shows as ₹150K; ₹400 shows as ₹0K. Everywhere else uses `fmt()` (full rupees, Indian grouping).
- **P3-7 Girvi Portfolio counts can be stale (read).** Counts use the stored `g.status`. `girviComputeStatus` only runs when the Girvi tab renders (`js/07:1399-1401`), so a loan that became overdue since the last Girvi visit still counts as Active on Home.
- **P3-8 Gold by Purity is gross weight, Stock Value is net weight (read).** `js/06:397-398` sums `p.weight` (gross); `mktVal` uses net. Both are fine, but the card says only "available stock". Label it "gross weight".
- **P3-9 Staff see shop-wide Today's Sales but only their own bills (probe).** Staff Home: "Today's Sales ₹70,000, 1 bill(s)" and Recent Activity "No sales yet". Confusing; business choice for Tanish.
- **P3-10 "Refresh" does not refresh from the cloud (read).** The Business Insights "Refresh" button (`index.html:2284`) calls `renderDash()` on local data only. `forceSync` exists but is not used here.
- **P3-11 Large shops render slowly (probe).** 20,000 sales and 3,000 products: 1,289 ms per `renderDash` in Node on this server; 2,000 sales: 122 ms. `calcSaleTotals` runs several times per sale per render (today, pending, aging twice, insights, cash flow, category). A low-cost Android phone is typically several times slower, so a shop with years of bills would see a multi-second freeze on every Home open and every synced change. Not an issue for a new shop.

---

## Business logic defects (summary)

- Home "Cash Flow" is not a cash flow: it omits purchases (P2-1) and dates later collections to the bill (P2-2).
- Returns are counted in "today" and "this week" but not in "this month" (P2-3), so the same refund moves some numbers and not others.
- Girvi "overdue" and "due in 7 days" depend on `g.duration`. A loan with no duration is never overdue. This matches the Girvi module and Tanish's "no fixed due date" rule, so it is not a dashboard defect.

## Data integrity risks

- None from the dashboard. It never writes to `S` or the server (checked: no `saveToCloud`, `auditLog` or state mutation inside `renderDash`, `runInsightEngine`, `buildTodayActions`, `calcCashFlow`).
- Cross-module note for the Sales audit: `_submitRefund` caps a refund at the bill total, not at the amount paid (`js/01-sync-core.js:2696`). A refund on a credit bill therefore leaves the full balance still showing as owed on Home. Root cause is in Sales, not here.

## Security risks

- P2-4 role leaks on Home (client-side).
- Inherited P1: the server sends the full blob to staff, so client gates cannot protect data.
- XSS: customer names, Girvi numbers and order numbers on Home go through `escHtml()`; regression tests at `tests/regression.test.js:3517-3529` pin this. No unescaped site found in the dashboard path.

## Missing tests

1. Staff sweep that reads `dash-pending-bal` and `dash-actions`, with a Girvi due in 7 days and a product older than 90 days (would catch P2-4).
2. Today's Sales / Today's Profit with a same-day refund (P2-3).
3. `calcCashFlow` with a later `extraPayments` entry and with a cash purchase, compared to `dbDayView` for the same days (P2-1, P2-2).
4. `calcCashFlow` with a sale between 00:00 and 05:30 IST on the 1st (P3-2).
5. Insight rule 12 with a sale made today (P3-1).
6. `renderDash` with one helper throwing: other cards must still render (P2-5).
7. A size test: `renderDash` on 20,000 sales under a time budget (P3-11).

## Exact reproduction steps (synthetic data, local build, no login needed)

1. **P2-1:** owner. Add a purchase bill today, paid ₹5,00,000 Cash. Open Home > More details. Net Cash is unchanged. Open Day Book for today: Total Out ₹5,00,000.
2. **P2-2:** owner. Make a bill dated last month, ₹1,40,000, ₹40,000 paid. Today, record a ₹50,000 payment on it. Home > Cash Flow - This Month: Total Collected does not include the ₹50,000.
3. **P2-3:** owner. Make a ₹70,000 bill today, fully paid. Refund it in full. Home: Today's Sales ₹70,000 and Today's Profit still positive.
4. **P2-4:** log in as staff. Home > More details: Pending Balances lists every customer who owes money. With a Girvi loan due within 7 days, Today's Actions names the borrower.
5. **P3-1:** make a bill today. After 2 pm, Home > Business Insights says "No sales recorded today yet".

## Recommended fixes (not implemented)

In order of value:

1. Build Home Cash Flow from Day Book lines for the month (fixes P2-1, P2-2, P3-2 together and makes the two screens agree by construction).
2. Net refunds out of Today's Sales, Today's Profit, rule 3 and `calcCategoryPerf` (P2-3).
3. Close the staff and manager leaks and extend the R26 sweep test (P2-4).
4. Per-card try/catch with a visible "could not load" line (P2-5).
5. One-line fixes: rule 12 date compare (P3-1), loss arrow (P3-5), `fmt()` on the Girvi card (P3-6), recompute Girvi status on Home (P3-7).
6. Later, before large shops: compute `calcSaleTotals` once per sale per render (P3-11).

## Files and functions reviewed

- `index.html:2228-2321` (Home markup), `:1338-1350` (Home CSS)
- `js/06-inventory-stock.js`: `renderDash`, `renderOnboarding`, `toggleDashStockValue`, `fsnCard`, `calcCategoryPerf`, `orderDelayRisk`, `getDeadStock`
- `js/05-auth-login.js`: `runInsightEngine`, `buildTodayActions`, `_ordDay0`, `_ordDeliveryDay`, `isOwner`, `isStaff`, `isReadOnly`, `canSeeProfit`
- `js/01-sync-core.js`: `calcCashFlow`, `calcSaleProfit`, `calcRefundAdj`, `saleItemCost`, `saleCostMissing`, `calcMonthProfit`, `calcDayBookExpenses`, `mktVal`, `getSalesDueSoon`, `getGirviDueSoon`, `getAgingDays`, `fmt`, `fmtW`, `billDateISO`, `startAutoRefresh`, `forceSync`, `_submitRefund`
- `js/02-ui-inactivity-modals.js`: `calcSaleTotals`, `stockGV`, `stockSV`, `renderTab`
- `js/03-billing-numbers.js`: `_deleteSaleGo` (void and delete path)
- `js/04-orders-detail.js`: startup render path (1588-1636), `girviOutstanding`, `girviComputeStatus`
- `js/07-settings-plans.js`: Girvi status refresh (1399-1401), CSV stock export (236)
- `js/08-girvi-viewmode.js`: `renderGirviExecDash`
- `js/10-daybook.js`: `dbDayKey`, Day Book line builder (130-260)
- `supabase/functions/store-proxy/index.ts`: GET handler (350-367)
- `tests/regression.test.js`: R26 sweep (7930-7965), XSS pins (3517-3529), `calcCashFlow` tests

## Earlier reviews: confirmed, fixed, new

- **R37 (`TO-CLAUDE-CODE-R37.md`):** this file is not in the repository on `main` or any branch, and no commit mentions R37. Its findings could not be read, so none can be confirmed or marked fixed here. If Tanish or Cowork has the file, it should be committed so audits can check it.
- **R26 / R27 (staff see no profit, stock value, girvi totals, receivables, purchases):** the cards they named are fixed and tested (Today's Profit, Stock Value, Outstanding Payments, Pending Girvi, Girvi lines in Cash Flow, Girvi card, Capital Status). **New:** the Pending Balances list, the Girvi due-soon action and the old-stock value insight were missed (P2-4).
- **QA 30 Sep (sale dates carry time; use `dbDayKey`):** fixed in Today's Sales (`js/06:277`). **New:** insight rule 12 still uses the old string compare (P3-1).
- **QA P2-18 (Net Cash left out expenses):** fixed (`js/01:2310-2316`). **New:** purchases and supplier payments are still left out (P2-1).
- **H2, 3 Oct (refunds belong to the date they are paid):** fixed in `calcCashFlow` and `calcMonthProfit`. **New:** not applied to Today's Sales, Today's Profit, rule 3 or Top Categories (P2-3).
- **Phone check, 2 Dec (`_ordDay0`, order due today is not late):** fixed in Today's Actions and rule 10. **New:** `orderDelayRisk` on the same screen still uses the UTC parse (P3-4).
- Every new finding above is new as far as HANDOFF.md's newest entries and the R36 fix queue (`docs/R36-FIX-QUEUE.md`) show.

## Unverified areas

- `npm run test:e2e`: not run. This cloud machine cannot reach the backend and has no test env file.
- Real phone speed: P3-11 timings are Node on a server, not a phone.
- A real browser render of Home: the probes use the repo's test harness (real app code, fake DOM). Layout, the `<details>` behaviour and the eye toggle were not clicked through.
- Phone time zones other than IST: all date logic uses the device's local time; not tested with a phone set to another zone.
- Live data: not touched. Real shops were not checked for the figures above.
- R37 findings: file not found (see above).
- Whether staff may see revenue (rules 3, 9, Top Categories, Today's Sales): no written rule found; left for Tanish.

## Test commands and actual results

All run on this server with `TZ=Asia/Kolkata`, on `main` `cb80675`. `check.bat` itself is Windows-only, so its steps were run one by one. `acorn`, `acorn-walk` and `sucrase` were installed with `--no-save` for the AST checks and edge test; `npm install` added the repo's own devDependencies. The tree stayed clean apart from this report.

| Command | Result |
|---|---|
| `node --check js/*.js` (13 files) | all ok |
| `node tests/regression.test.js` | 586 passed, 0 failed |
| `node tests/karigar-v2.test.js` | 344 passed, 0 failed |
| `node tests/karigar-ledger-client.test.js` | 91 passed, 0 failed |
| `node tests/edge-functions.test.js` | 94 passed, 0 failed |
| `node tests/sql-kg-ledger.test.mjs` | all passed |
| `node tests/sql-store-history.test.mjs` | all passed |
| `checks/` scope, handlers, ids, css, loadorder, unquoted-args, unescaped-ids | exit 0; lists only (no new dashboard entry) |
| `checks/backup-check.js` | OK, every exported key restored, no orphans |
| `checks/roundtrip.js` | PASS, 33 of 33 keys survived |
| `checks/making-basis.js` | ALL CHECKS PASSED |
| Dashboard probe (synthetic shop, owner and staff, harness from `tests/harness.js`; script kept outside the repo) | Results quoted in each finding above. Key lines: `STAFF pending-bal has names: true`; `STAFF actions: 1 girvi due within 7 days G-1 (Sunita Patil)`; `OWNER today strip: Today's Sales ₹70,000 ... Today's Profit ₹5,000` (with same-day full refund); `Rule12 match count: 0 vs dbDayKey match 1`; `renderDash threw: boom` then `stock-banner: OLD`; `20000 sales/3000 products ms: 1289`; `2000 sales ms: 122`; empty shop renders with ₹0 and "No sales yet"; `S.girvi/orders/purchases` undefined renders OK |
| Cash-flow probe | `sale at 02:00 IST on 1st -> cashIn 0 \| monthProfit revenue 7000`; `cash purchase 5,00,000 today -> netCash 0 \| daybook today totalOut 500000` |
| `npm run test:e2e` | not run (no backend access, no test env file) |

---

## Final verdict: CONDITIONALLY READY

- **Trusted-shop pilot:** safe. The dashboard cannot corrupt data. Tell the pilot owner to trust the Day Book for cash until P2-1 and P2-2 are fixed.
- **Commercial production:** not yet. Fix P2-1 to P2-5 first. They are display-only fixes in `js/06`, `js/05` and `calcCashFlow`, with tests, and need no migration or server change.
