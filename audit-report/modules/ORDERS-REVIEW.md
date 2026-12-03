# JewelOS — Orders Module Review

- **Date:** 2 Dec 2026
- **Code reviewed:** `main` at `cb80675` (batch78, APP_BUILD 78)
- **Type:** read-only audit. No app code changed, nothing deployed, no migration, no live data touched.
- **Test data:** synthetic orders only (customer "Test Customer", ORD-001), built in the Node test harness.

---

## Plain-words summary (for Tanish)

The Orders screen works for the happy path: take an order, collect an advance, mark it ready, then press "Deliver & Create Bill". The advance is carried into the bill once, the order is marked delivered only when the bill really saves, and a failed save rolls back.

The trouble is everything off the happy path. Any user, staff included, can:

- press **Reverse** on the same advance twice, so the Day Book shows the cash paid back twice;
- set any status from any status: "Delivered" without a bill, "Cancelled" without the confirm or the audit line, or back from "Cancelled" to "New";
- move an order that is already billed back to "Ready", and then reverse or add advances that the bill never sees.

The server's role check does not look at orders at all, so none of this is blocked server-side either.

The order form also asks for a **Final Rate** (booked gold rate) and **Gold Deposited**, but neither reaches the bill. A customer who booked a rate, or handed over old gold, is billed at today's rate with no gold credit, unless the owner remembers to fix it by hand.

**Verdict: NOT READY** for commercial use. **Conditionally ready** for a trusted-shop pilot, if only the owner uses the Orders tab and is told about the rate and gold-deposit gaps.

---

## Executive verdict

**NOT READY.**

- No P0 found. No cross-shop exposure from this module; orders live inside the shop's own blob.
- 4 P1 findings. Three are money-integrity defects reachable with normal taps by any role. One is a missing business feature (booked rate and gold deposit are not carried to the bill).
- 6 P2 and 5 P3 findings.
- The sale-conversion path itself (B4 work from Sep/Oct) is sound: one bill per order, atomic with the sale, rolled back on failure, and the advance is never posted twice in the Day Book.

---

## Earlier reviews: confirmed, fixed, new

- `TO-CLAUDE-CODE-R37.md` is **not in the repository** (searched every `.md` file and the git log on `main`). Its findings could not be checked against this code. If it exists only on Tanish's PC (`E:\jewelos`), it needs to be committed or pasted in for the integration audit.
- Checked against `HANDOFF.md` and `docs/R36-FIX-QUEUE.md`:

| Earlier item | Status now |
|---|---|
| Order Reverse button never worked (unquoted id) | **Fixed** (`jsAttrEsc`, `js/04-orders-detail.js:107`). Fixing it exposed finding P1-1 below. |
| Reversal skipped instead of subtracted in `ordAdvance` | **Fixed** (`js/04-orders-detail.js:691`). |
| Convert-to-sale marked delivered before the sale existed (Foundation B4) | **Fixed** (`js/02-ui-inactivity-modals.js:1950-1960`, rollback at ~2022). |
| Order payment/status/cancel saves with no rollback (Foundation B3) | **Fixed** via `_orderCommit` (`js/01-sync-core.js:706`). Karigar-stage saves were not included: see P3-2. |
| Advance more than quote accepted on create (QA 30 Sep) | **Fixed** at create (`js/03-billing-numbers.js:1761`). Later payments only warn above 105%: see P3-4. |
| Billed karigar stages counted twice (B2) | **Fixed** (`js/01-sync-core.js:2033-2056`). |
| 248th entry: `orderProfitEst` suspected of subtracting making as cost | **Confirmed** still true, and `%` making is subtracted as rupees: see P3-3. |
| WAITING: "Karigar cost on orders" (order bills show profit 0) | Still open by Tanish's choice; not re-reported. |
| Role check has no order rules (`ROLE-CHECK-DESIGN.md` lists only "may not shrink") | **Confirmed**, and made concrete: see P1-2. |
| Order payments, status, finalRate, goldDeposit, closed day | **New** in this review. |

---

## Module scope and architecture

- **Frontend only.** ES5 in the browser. No order-specific backend.
- **Storage.** `S.orders[]` inside the shop's single JSON blob (`public.store`), written whole by `saveToCloud()` through `store-proxy` with a compare-and-swap on `_v`.
- **Server checks.** `supabase/functions/store-proxy/role-check.ts` checks only that a non-owner save does not shrink `orders` by more than 20% (`role-check.ts:28`). It is in `ROLE_CHECK_MODE=log` live, so it blocks nothing anyway.
- **Order record.** `{id, _seq, ordNo, customer, phone, addr, items[], quote, finalRate, goldDeposit, goldPurity, priority, delivery, status, advance, ledger[], statusHistory[], billedSaleId, billedInvNo}`. `advance` is a cache; `ledger[]` is the truth (`ordAdvance`).
- **Statuses.** `new`, `progress`, `ready`, `delivered`, `cancelled` (`js/03-billing-numbers.js:1862`).

### Data flow

1. **Create.** Order form, then `saveOrder()` (`js/03-billing-numbers.js:1738`). Validates name, item, delivery date, advance not above quote, karigar stage inputs. Pushes the order, audit line, then `_orderCommit('__new')`.
2. **Payment.** `addPaymentToOrder()` (`js/04-orders-detail.js:194`) appends `{type:'advance'}` to `ledger`.
3. **Reverse.** `reversePayment()` (`:226`) appends `{type:'reversal', reversedTxn}`.
4. **Status.** `updateOrdStatus()` (`:246`) sets any status.
5. **Cancel.** `cancelOrder()` (`:292`) sets `cancelled` with confirm and audit line.
6. **Bill.** `convertToSale()` (`:591`) pre-fills the Sale form (custom lines, `s-prev-advance` = advance). `_commitSaleTransactionNow()` (`js/02-ui-inactivity-modals.js:1897`) sets `delivered` + `billedSaleId` in the same save as the sale.
7. **Day Book.** `dbAutoLines()` section D (`js/10-daybook.js:264-291`) posts each ledger line on its own date: advance in, reversal out. The sale's `prevAdvance` is never posted (`:166`), so the advance is counted once.
8. **Reports/exports.** Excel export "Orders" sheet (`js/07-settings-plans.js:259`). Dashboard "orders due" (`js/06-inventory-stock.js:459`), Home digest (`js/05-auth-login.js:1944`).

---

## State-transition table

"Actual" was run in the Node harness with synthetic data (script described under Test commands) unless marked *code read*.

| Current status | Action | Expected | Actual |
|---|---|---|---|
| (none) | Save new order | `new`, advance in ledger | `new`, advance in ledger. OK |
| new | Status button "In Making" / "Ready" | `progress` / `ready` | Same. OK (*code read*) |
| ready | Deliver & Create Bill, then Record Sale | `delivered`, `billedSaleId` set, one bill | Same. OK (*code read*; covered by existing tests) |
| ready | Deliver & Create Bill, then leave Sale tab | stays `ready`, no bill | Same. OK (`js/02-ui-inactivity-modals.js:97-105`) |
| delivered + billed | Deliver & Create Bill again | refused | Button hidden; `convertToSale` also refuses (`:593`). OK |
| new | Status button "Delivered" | refused, or must go through billing | **`delivered`, no bill, no `billedSaleId`.** P1-3 |
| any | Status button "Cancelled" | confirm + audit line | **`cancelled`, no confirm, no audit line** (0 audit entries). P1-3 |
| cancelled | Status button "New" | refused ("cannot be undone") | **Back to `new`.** P1-3 |
| delivered + billed | Status button "Ready" | refused | **`ready`, `billedSaleId` kept; Reverse and Add Payment buttons reappear.** P1-3 |
| any open | Reverse same advance twice | second refused ("Already reversed") | **Two reversals; advance −30,000; Day Book two cash-outs.** P1-1 |
| any open, staff | Reverse | refused (staff cannot reverse, Tanish 14 Nov) | **Allowed.** P1-2 |
| any, staff | Cancel | owner/manager only, or at least confirm | Allowed after confirm. P2-5 |
| cancelled with advance | Refund the advance | a refund path | **No path: Reverse is hidden on cancelled orders.** P2-1 |
| delivered + billed | Bill deleted / voided | order reopens or shows "bill removed" | **Order stays `delivered` with `billedSaleId` of a missing bill; cannot be re-billed.** P2-2 |

---

## Critical findings (P0)

None.

---

## High findings (P1)

### P1-1. The same order advance can be reversed more than once

- **Where:** `js/04-orders-detail.js:226-243` (`reversePayment`), button at `:106-107`.
- **What:** no check that the payment was already reversed. The original row keeps its Reverse button after a reversal. The sale-side equivalent has this check (`js/01-sync-core.js:2577-2578`, "Already reversed"); orders do not.
- **Failure:** order with a 30,000 cash advance. Tap Reverse, confirm. Tap Reverse on the same row again, confirm.
- **Result (harness):** ledger has 3 rows, `ordAdvance` = **−30,000**, Day Book for today shows **out 30,000** twice. Balance due becomes 1,30,000 on a 1,00,000 quote. Cash count at Close Day is short by 30,000 that never left the drawer.
- **Also:** the per-order lock only covers the save in progress, so it does not stop a second reversal started after the first save ends.

### P1-2. Staff can reverse order payments and rewrite orders; the server does not check orders

- **Where:** `js/04-orders-detail.js:226` (no role gate). `role-check.ts` has no order rule except "may not shrink" (`:28`).
- **What:** Tanish's 14 Nov rule is "staff cannot reverse a payment". It is enforced for bills on the client (`js/01-sync-core.js:2571`) and server (`role-check.ts:222`), not for orders.
- **Server proof (synthetic, run against the real `role-check.ts`):** a staff save that adds two reversals, sets the order `cancelled` and lowers `quote` to 1 returns `null` (allowed). A staff save that empties an order's `ledger` (deletes the payment record) also returns `null`.
- **Impact:** a staff member can make a customer's advance disappear from the records, and the Day Book posts a cash-out for money they keep. Even with `ROLE_CHECK_MODE=enforce`, this is not blocked.

### P1-3. Status buttons allow any status change, by any role, bypassing billing and cancel rules

- **Where:** `js/04-orders-detail.js:164-176` (all five buttons, always shown), `updateOrdStatus` `:246-289`.
- **What:** no transition rules, no role check, no check of `billedSaleId`.
- **Failures (all reproduced in the harness as staff):**
  1. "Delivered" without a bill: `delivered`, no `billedSaleId`. The Deliver & Create Bill button disappears (`:181`), so the advance is in the Day Book as cash in but no sale ever exists. Sales, GST and profit reports miss the sale.
  2. "Cancelled" from the status row: no confirm, no audit line. `cancelOrder` has both (`:295`, `:304`).
  3. "New" from "Cancelled": the order comes back, though cancel says "This cannot be undone."
  4. "Ready" on a billed order: `billedSaleId` stays, but Reverse and Add Payment reappear (`:106`, `:117`). Reversing now posts a Day Book cash-out while the bill still deducts the same advance as `prevAdvance`. The customer is credited the advance on the bill and also paid it back. New payments added here never reach the bill.

### P1-4. Booked rate ("Final Rate") and gold deposit never reach the bill

- **Where:** saved at `js/03-billing-numbers.js:1818-1820`. Not read anywhere else except `goldDeposit` on the printed receipt (`js/04-orders-detail.js:750`). `convertToSale` (`:591-669`) uses live `getRate()` for `%` making and the custom lines price at the live rate (`js/02-ui-inactivity-modals.js:2188`).
- **Business impact:** in Indian shops a customer often books the gold rate with the advance, or hands over old gold against the order. Example: booked at ₹6,500/g on 10 g, rate at delivery ₹7,000/g. The bill comes out ₹5,000 higher than agreed. A 10 g old-gold deposit (~₹65,000) is not credited at all unless the owner types it into Old Gold by hand.
- **Inconsistency:** the order form's own Balance uses the gold deposit (`calcOrdEst`, `:1700`), but the order list, detail, receipt and the bill do not (`js/04-orders-detail.js:3`, `:695`; `js/03-billing-numbers.js:1889`). The customer is shown one balance at booking and another later.
- **Also:** the deposited gold is not recorded anywhere as metal in the shop's custody (no old-gold or stock entry).

---

## Medium findings (P2)

### P2-1. A cancelled order's advance cannot be refunded or settled

- `js/04-orders-detail.js:106`, `:117`: Reverse and Add Payment are hidden once `cancelled`. `cancelOrder` does not ask about the advance.
- Result (harness): after cancel, `ordAdvance` is still 30,000 and nothing can change it. The money stays "in" the Day Book with no record of refund or forfeit.
- Workaround: reverse before cancelling, or set status back to New (P1-3) and reverse.

### P2-2. Deleting or voiding the bill leaves the order stuck as billed

- `deleteSale` (`js/03-billing-numbers.js:861`) never touches `S.orders`.
- The order keeps `status:'delivered'` and `billedSaleId` pointing at a missing bill. `convertToSale` refuses ("already billed", `js/04-orders-detail.js:593`). The order is also hidden from the default list (`js/03-billing-numbers.js:1929`). The advance it holds is no longer applied to any bill.

### P2-3. Order payments ignore Day Book close

- `addPaymentToOrder` and `reversePayment` have no closed-day check. Bills (`js/02-ui-inactivity-modals.js:1759`) and refunds (`js/01-sync-core.js:2674`) do.
- A staff or manager payment after Close Day posts a line on a closed day, so the frozen closing no longer matches that day's lines.

### P2-4. Order advances are invisible in the customer's profile

- No customer function reads `S.orders` (only the name autocomplete, `js/03-billing-numbers.js:1712`). A customer holding a ₹30,000 order advance shows nothing owed to them in Customers.

### P2-5. No role gate on cancelling, delivering or re-opening orders

- `cancelOrder`, `updateOrdStatus` have no `isManager()` check; only Assign to Karigar does (`:473`, `:514`). Staff can cancel any order. Policy call for Tanish; listed because P1-3 makes it more serious.

### P2-6. Orders cannot be edited

- There is no edit function for items, quote, delivery date or customer details. A typo in the quote means cancel and re-create, which loses the order number and, by P2-1, strands the advance.

---

## Low findings (P3)

- **P3-1. Weight per piece vs total is ambiguous.** The karigar prompts say "total for all N pieces" (`js/04-orders-detail.js:377`, `:483`, `:545`). `convertToSale` puts the item weight on **each** piece line (`:634-643`) and `orderProfitEst` multiplies by qty (`js/06-inventory-stock.js:70`). A 2-piece item of "20 g" bills 40 g if the owner meant 20 g total. The order form label does not say which.
- **P3-2. Karigar stage saves have no rollback.** `markStageSubmitted` (`:334`), `logStageIssue` (`:358`), `assignOrderToKarigar` (`:571`) call `saveToCloud(function(){})`. A failed save keeps the change on screen until a reload drops it.
- **P3-3. `orderProfitEst` units.** `%` making is subtracted as rupees (12% becomes ₹12, `js/06-inventory-stock.js:79-82`), and billed making is treated as cost. Owner-only display; known since the 248th entry.
- **P3-4. Overpayment only warns.** Later payments above 105% of the quote need one confirm (`js/04-orders-detail.js:218`). Create refuses above 100%. Inconsistent, low risk.
- **P3-5. Prev-advance mode on the bill is always "Cash".** `convertToSale` sets the amount only; the mode field keeps its default. The printed bill can say "Advance (Cash)" for a UPI advance. Day Book is unaffected (prevAdvance is never posted).

---

## Jewellery checks (from the prompt)

| # | Check | Result |
|---|---|---|
| 1 | Order weight vs final delivered weight tracked | Partly. Order keeps `orderWt` and `estWt`; the final weight lives only on the bill line (owner corrects it there). Karigar receipts keep `receivedWt` per stage. Piece/total ambiguity: P3-1. |
| 2 | Quoted making and gold rate preserved | Making: carried to the bill (per-gram, %, flat handled separately, `:617-633`). % making is re-priced at the live rate. Gold rate: **not preserved** (P1-4). |
| 3 | Advance applied exactly once | Yes on the normal path: Day Book posts ledger lines only, bill's `prevAdvance` is never posted. Broken by double reversal (P1-1) and billed-then-reopened orders (P1-3). |
| 4 | Cancelled orders release reserved stock | Not applicable: orders never reserve stock (made-to-order, custom bill lines, no stock deduction). Karigar stages on a cancelled order stay accountable on purpose (`js/01-sync-core.js:2017`). |
| 5 | Completed order delivered twice | Billing twice: blocked (`billedSaleId`). Status "Delivered" can be set any number of times and without a bill (P1-3). |
| 6 | Convert to sale creates duplicate bills | No. `billedSaleId` check in `convertToSale` and in the commit (`js/02-ui-inactivity-modals.js:1952`), offline replay too (`:1831`). Sale-side double-tap is covered by the sale submit lock. |
| 7 | Order status vs payment status contradict | Yes, they can: delivered with no bill and a balance due; cancelled holding an advance; billed order reopened with new payments the bill never sees. |
| 8 | Customer ledger and inventory consistent | Inventory: unaffected (no stock link). Customer ledger: order advances are not in it (P2-4). |

---

## Business logic defects

P1-1, P1-3, P1-4, P2-1, P2-2, P2-6, P3-1.

## Data integrity risks

- Negative advance after double reversal (P1-1).
- Orphaned `billedSaleId` after bill delete (P2-2).
- Booked rate and gold deposit stored but unused, so the stored record disagrees with the bill (P1-4).
- Unsaved karigar-stage changes shown as saved after a failed save (P3-2).

## Security risks

- Staff reversal and status changes (P1-2, P1-3, P2-5).
- Server role check blind to orders (P1-2), and in log mode.
- XSS: every order field into `innerHTML` goes through `escHtml`; every inline `onclick` id through `jsAttrEsc`. `checks/unescaped-ids.js` reports none. No issue found.
- WhatsApp text uses `encodeURIComponent` (`js/04-orders-detail.js:279`). OK.

## Missing tests

There are 34 regression tests that mention orders; none of these cases are covered:

- Reverse the same order payment twice (expect refusal).
- Staff reverses an order payment (expect refusal, client and `role-check.ts`).
- Status buttons: delivered without bill, cancelled to new, billed order back to ready (expect refusal).
- Cancelled order with an advance: refund or forfeit path.
- Delete/void a bill that came from an order: order state afterwards.
- Order payment on a closed day.
- `finalRate` and `goldDeposit` carried into the bill.
- `role-check.ts` rules for `orders` (ledger append-only, no status rewrite by staff).
- No e2e spec covers orders (`tests/e2e/` has none).

---

## Exact reproduction steps (in the app, test shop only)

Use a local build or the e2e shop `77c4aefe`, never a customer shop.

1. **P1-1:** New order, quote 1,00,000, advance 30,000 Cash. Open the order. Tap Reverse on the 30,000 row, confirm. Tap Reverse on the same row again, confirm. Ledger shows two reversals, Balance 1,30,000. Day Book today shows two "Order ORD-xxx" cash-out lines.
2. **P1-2:** Sign in as a staff user. Repeat step 1. Both reversals save.
3. **P1-3a:** Open a New order, tap the "Delivered" status button. The Deliver & Create Bill button is gone; no bill exists.
4. **P1-3b:** Bill an order normally. Filter the list to Delivered, open it, tap "Ready". Reverse the advance. The bill still shows "Advance − 30,000"; the Day Book shows a 30,000 cash-out.
5. **P1-4:** New order, item 22K 10 g, Final Rate 6,500, Gold Deposited 10 g. Set today's 22K rate to 7,000. Deliver & Create Bill. The line is priced at 7,000/g and Old Gold is empty.
6. **P2-1:** Order with 30,000 advance, Cancel. No Reverse or refund button remains.
7. **P2-2:** Bill an order, then delete the bill as owner. The order stays Delivered and "Deliver & Create Bill" says it is already billed.

## Recommended fixes (not implemented)

1. `reversePayment`: refuse when any ledger row has `reversedTxn === txnId`; hide Reverse on such rows; refuse for non-managers (same `canEditBills()` gate as bills).
2. `updateOrdStatus`: allow only forward moves `new → progress → ready`; remove "Delivered" and "Cancelled" from the status row (they have their own buttons); never change a billed order's status; owner-only re-open of a cancelled order with a reason.
3. `role-check.ts`: add an orders rule like the bill rule: `ledger` append-only, positive amounts, no staff reversals, no change to `quote`/`items`/`billedSaleId`, staff may not set `cancelled` or `delivered`.
4. Cancel flow: ask "Refund the advance / keep it as forfeit"; record a refund ledger line (cash out) or a forfeit note.
5. `convertToSale`: when `finalRate > 0`, price the custom lines at that rate (needs a per-line rate on custom items); pre-fill Old Gold from `goldDeposit`/`goldPurity`. Make the detail, list and receipt balance use the same formula as the form.
6. `deleteSale` / void: if an order has `billedSaleId === sale.id`, clear it and set the order back to `ready` with a history note.
7. Order payments: same closed-day rule as bills.
8. Label order weight as "per piece" (or total) and use one rule everywhere.
9. Route karigar-stage saves through `_orderCommit`.

---

## Files and functions reviewed

- `js/03-billing-numbers.js`: `ordItems`, `addOrdItem`, `buildOrdItemRow`, `calcOrdEst`, `ordCustAuto`, `orderStageCostProblem`, `saveOrder`, `ORD_STATUS`, `ordStatusOf`, `renderOrders`, `deleteSale` (order links only).
- `js/04-orders-detail.js`: `showOrderDetail`, `addPaymentToOrder`, `reversePayment`, `updateOrdStatus`, `cancelOrder`, `markStageSubmitted`, `logStageIssue`, `promptStageIssue`, `promptStageReceipt`, `_stageLinesHtml`, `openAssignKarigarModal`, `submitAssignKarigar`, `assignOrderToKarigar`, `convertToSale`, `ordAdvance`, `generateOrderReceipt`, `toggleOrdForm`.
- `js/01-sync-core.js`: `_orderLock/_orderSnapshot/_orderRestore/_orderCommit`, `_allKarigarStageEntries`, `karigarOwed`, `reverseSalePayment` (comparison), `_refundDayClosed`.
- `js/02-ui-inactivity-modals.js`: `renderTab` (abandoned conversion), `replayOfflineSales`, `_commitSaleTransaction`, `_commitSaleTransactionNow`, `refreshCustomItemDisplay`.
- `js/05-auth-login.js`: `isOwner`, `isManager`, `canSeeProfit`, `_ordDay0`, `_ordDeliveryDay`.
- `js/06-inventory-stock.js`: `orderDelayRisk`, `orderProfitEst`, `estProfitView`, dashboard orders-due block, `renderOrdersPipeline`.
- `js/07-settings-plans.js`: Excel "Orders" sheet.
- `js/10-daybook.js`: `dbAutoLines` sections A and D, `dbMovementDatesInRange`, `dbCloseFor`.
- `supabase/functions/store-proxy/role-check.ts`: `SHRINK_LISTS`, `checkChangedSale` (comparison), `checkRoleWrite`.
- `index.html`: order form fields (`of-quote`, `of-finalrate`, `of-golddeposit`).

## Unverified areas

- **No click-through.** Nothing was tapped in a real browser or phone; repros ran in the Node harness against the real app code with stubbed DOM.
- **e2e not run.** This cloud thread cannot reach the live backend or the e2e shop.
- **R37 findings** not checked: the file is not in the repo.
- **Live data** not read: I do not know how many real orders already have double reversals, status changes without bills, or orphaned `billedSaleId`.
- `checks/loadorder.js`, `scope.js`, `handlers.js`, `ids.js`, `css.js`, `unquoted-args.js` not run: they need `acorn`, which is not installed here.
- `tests/edge-functions.test.js` did not run: it needs `sucrase`, not installed here.
- Offline billing of an order (outbox path) checked by reading code only.

## Test commands and actual results

All run on `main` at `cb80675`, in this cloud container, no app file changed.

| Command | Result |
|---|---|
| `node --check js/*.js` (13 files) | all clean |
| `node tests/regression.test.js` (container TZ = UTC) | 584 passed, 2 failed. Both failures are IST day-boundary tests that assume the phone's time zone is India. |
| `TZ=Asia/Kolkata node tests/regression.test.js` | **586 passed, 0 failed** |
| `TZ=Asia/Kolkata node tests/karigar-v2.test.js` | 344 passed, 0 failed |
| `TZ=Asia/Kolkata node tests/karigar-ledger-client.test.js` | 91 passed, 0 failed |
| `node tests/role-check.test.mjs` | 50 passed, 0 failed |
| `node tests/edge-functions.test.js` | did not run (needs `sucrase`) |
| `checks/backup-check.js` | OK |
| `checks/roundtrip.js` | PASS, 33 of 33 keys |
| `checks/making-basis.js` | ALL CHECKS PASSED |
| `checks/unescaped-ids.js` | none |
| `checks/loadorder.js` | did not run (needs `acorn`) |
| Scratch harness script (not committed): loads the real app via `tests/harness.js`, synthetic order ORD-001, quote 1,00,000, advance 30,000 | P1-1: ledger 3 rows, advance −30,000, Day Book `out 30000` twice. P1-3: delivered without `billedSaleId`; cancelled then back to `new`; 0 audit lines. Billed order back to `ready`, `billedSaleId` kept, advance reversible. P2-1: cancelled, advance still 30,000. |
| Scratch script against `role-check.ts` (staff role) | double reversal + `cancelled` + quote 1: `null` (allowed). Empty order ledger: `null` (allowed). |

---

## Final verdict

**NOT READY.**

- **Trusted-shop pilot:** conditionally safe, if only the owner uses the Orders tab (no staff logins), the owner never presses Reverse twice or the Delivered/Cancelled status buttons, and the owner enters any booked rate and gold deposit by hand on the bill. These are habits, not safeguards.
- **Commercial production:** not safe. Fix P1-1 to P1-4 and P2-1, P2-2 first. P1-1 and P1-3 are small client changes; P1-2 needs a `role-check.ts` rule and a `store-proxy` deploy (Tanish's word); P1-4 needs a per-line rate on custom bill items.
