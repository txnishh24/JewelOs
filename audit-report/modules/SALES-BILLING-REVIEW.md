# JewelOS module review: Sales and billing

- Date: 2 Dec 2026
- Code reviewed: `main` at `cb80675` (batch78 build in the repo; batch77 is what is live)
- Method: read-only. No application code changed, nothing deployed, no migration, no live shop touched.
- Evidence: code reading plus a throwaway probe script that loads the real `js/*.js` files through `tests/harness.js` with synthetic data (results in "Test commands and actual results"). The probe is not committed.

## Plain-words summary

- The everyday sale works and adds up. A gold + silver bill with a discount, 3% GST and a Cash + UPI split came to the right rupee, stock went down by the right pieces and weight, and the Day Book showed the cash and the UPI separately. A double tap cannot make two bills, a failed save leaves nothing behind, and an old bill does not change when today's gold rate changes.
- The weak spots are the "after the sale" paths and three typed-in money boxes:
  1. **Refunds are not tied to money actually received.** A manager can refund in cash the full value of a bill the customer never paid, and after a refund the customer is still shown as owing the balance.
  2. **"Advance already paid" is a free box.** Anyone who can sell, staff included, can type an advance with no order behind it. The bill shows fully paid and no rupee appears anywhere. That is an easy way to pocket cash.
  3. **Deleting or voiding a bill erases its history.** If an item had already been returned, deleting the bill puts the piece back in stock a second time, and the refund cash-out disappears from the Day Book.
- Smaller gaps: old gold worth more than the bill silently loses the difference, an order's "Final Rate" is ignored when the order is billed, and Edit Bill can still rewrite issued bills (known from earlier audits).

## Executive verdict

**CONDITIONALLY READY** for a trusted-shop pilot; **NOT READY** for commercial production.

- Pilot: safe if the owner is the only person who refunds and deletes bills, staff are trusted, and the owner is told not to refund unpaid bills or delete bills that had a return. The core sale maths, stock deduction and Day Book posting are correct.
- Commercial: not safe. SB-01, SB-02 and SB-03 let normal users (manager or staff) create cash movements or stock that do not match reality, and the server still only logs role violations (F-01 in the 25 Nov register). A shop with hired staff could lose money without the books showing it.

## Module scope and architecture

- Frontend only. ES5 PWA. The whole shop is one JSON blob; every sale action edits `S` in memory and calls `saveToCloud()` (`js/01-sync-core.js:239`), which does a compare-and-swap PUT through `store-proxy`. There is no server-side sale logic: the server checks roles in log mode and does not validate amounts.
- Main functions:
  - Entry and totals: `updateSum` (live preview, `js/02-ui-inactivity-modals.js:1244`), `buildSaleObj` (`js/02:1469`), `calcSaleTotals` (`js/02:48`), `getRate` / `getItemRate` / `productMakingAmount` / `itemMakingAmount` (`js/01`).
  - Commit: `recordSale` (`js/02:1677`), `_commitSaleTransaction` / `_commitSaleTransactionNow` (`js/02:1877`, `:1921`), `deductSoldStock` (`js/02:1625`), invoice pool and offline outbox (`js/02:1797-1875`), `allocInvNo` (`js/01:960`).
  - After the sale: `openEditBill` / `_applyEditBillForm` / `saveEditBill` (`js/01:1399-1670`), `submitSalePayment` / `reverseSalePayment` (`js/01:2526`, `:2570`), `markSalePaid` (`js/03:577`), `openRefundModal` / `_submitRefund` (`js/01:2595`, `:2682`), `deleteSale` / `_deleteSaleGo` (`js/03:861`, `:875`).
  - Integration: Day Book derivation `dbAutoLines` section A (`js/10-daybook.js:129-198`), profit `calcSaleProfit` / `calcRefundAdj` / `calcMonthProfit` (`js/01:2222`, `:2245`, `:2943`), customer balances `buildCustMap` / `renderBalanceTracker` (`js/03:451`, `:471`), order conversion `convertToSale` (`js/04-orders-detail.js:590`).
- Data flow: form inputs -> `buildSaleObj` (locks `lockedRate` per item, `lockedGrand` rounded to the rupee, payment tiers `splitPayments` / `nowPaying` / `prevAdvance` / `oldGold`, `advance` capped at grand) -> in-memory push + stock deduction + stock movement + audit line -> one `saveToCloud` -> rollback of all of it on failure. Later money goes into append-only `extraPayments[]` (with reversal entries) and `refunds[]`. The Day Book and reports derive from these arrays at read time; nothing is posted twice.
- There is no separate customer ledger. A customer's balance is the sum of `calcSaleTotals(sale).bal` over bills grouped by the text "name_phone".
- There is no quotation document. The nearest thing is an Order's `quote`, converted with `convertToSale`.

## Findings

Severity: P0 catastrophic, P1 major operation broken or serious abuse path, P2 important with workaround, P3 minor. "CONFIRMED (run)" means reproduced in the probe; "CONFIRMED (read)" means the code path is unambiguous but was not executed.

### Critical (P0)

None found. No cross-shop exposure or silent loss of a saved bill was found in this module.

### High (P1)

#### SB-01 Refunds are capped at the bill total, not at money received, and never reduce the balance due. CONFIRMED (run)
- Where: `js/01-sync-core.js:2603` (`maxR = t.grand - done`), `:2697` (same check on submit), `:2713` (`refundStatus`); `calcSaleTotals` (`js/02:48-89`) never reads `sale.refunds`.
- Failure 1: bill ₹79,310, nothing paid. A manager opens Refund, the modal pre-fills ₹79,310, Cash. The refund saves, the Day Book shows ₹79,310 cash out, and the bill still shows ₹79,310 balance due. Status "REFUNDED".
- Failure 2: bill ₹79,310, customer paid ₹60,000, returns the piece, gets ₹60,000 back. The bill stays "PART REFUND" with ₹19,310 still due; it stays in the "customers with pending balance" banner and Record Payment is still offered.
- Impact: real cash can leave the drawer against money never received; customer balances and the dues banner are wrong after any refund. Managers can do this (`canEditBills()` is owner or manager).
- Fix: cap a refund at money actually collected (`calcSaleTotals(sale).adv` minus earlier refunds); treat a refund as either a return (reduces the bill, so balance due falls) or a money-back on a paid bill, and make `calcSaleTotals` aware of refunds. Block refunds while a balance is due unless the owner confirms a write-off.
- Test to add: refund on an unpaid bill is refused; after a full return the bill shows 0 due.

#### SB-02 "Advance already paid" is a free-typed amount with no source. CONFIRMED (run)
- Where: input `index.html:2554`; read in `updateSum` (`js/02:1337`) and `buildSaleObj` (`js/02:1584`); only `convertToSale` fills it (`js/04:657`), but it stays editable. Day Book never posts it by design (`js/10:166`, test "sale.prevAdvance never produces a line").
- Failure: with no order at all, type ₹79,310 in "Advance already paid", record. The bill prints fully paid, balance 0, Day Book cash in 0, no payment record. The same works from a **staff** login (probe: payStatus `full`). On an order conversion the pre-filled advance can also be raised above the order's real advance.
- Impact: a salesperson can take the customer's cash, mark the bill paid as "advance", and nothing in the Day Book, reports or dues list shows the missing money. Only a manual comparison against orders would catch it.
- Fix: allow an advance only from a linked order (read `ordAdvance(o)` at save and refuse a higher figure), or require a recorded advance receipt; make the field read-only for staff.

#### SB-03 Deleting or voiding a bill after an item was returned puts the piece back in stock twice. CONFIRMED (run)
- Where: `_deleteSaleGo` restores every item with a `pid` (`js/03-billing-numbers.js:879-888`) and never checks `sale.returnedItemIdx` or `sale.refunds`; `_submitRefund` already created a separate "returned" product for that item (`js/01:2725-2765`).
- Failure: sell 1 chain (qty 1 -> 0, sold). Customer returns it via Refund with the item ticked: a new row `RET-INV-0001-1` (returned, qty 1). Owner then deletes the bill: the original chain goes back to `available`, qty 1. One physical chain is now two stock rows. The refund's ₹79,310 cash-out also disappears from the Day Book (it lived inside the deleted sale).
- Impact: phantom stock that can be sold again, stock value overstated, and a real cash payout erased from the cash book.
- Fix: refuse delete or void on a bill with any refund or return; or restore only items not in `returnedItemIdx` and keep the refund records. See SB-04 for the broader fix.

### Medium (P2)

#### SB-04 Delete/void removes the bill and everything hanging off it. CONFIRMED (run + read)
- Where: `js/03-billing-numbers.js:889` (`S.sales = S.sales.filter(...)`).
- What is lost: the sale's creation payments, later `extraPayments`, reversals and refunds, so past Day Book days, reports and GST totals change after the fact. Only an audit-log line and the invoice number in `S.voidedInvNos` remain. No stock movement is written for the stock that goes back (probe: 0 movements). The owner can delete a bill on a closed day (only managers are blocked).
- Order-linked bill: the order stays `delivered` with `billedSaleId` pointing at the deleted bill, and Convert refuses with "already been billed (INV-9)" (probe). The order cannot be billed again.
- GST: a cancelled tax invoice is normally kept and marked cancelled, not removed. CA to confirm.
- Fix: replace delete with a void status that keeps the record, excludes it from totals, writes a reversal on the void date (not the sale date), logs stock movements, and unlinks the order.

#### SB-05 Money above the bill total disappears. CONFIRMED (run)
- Old gold: `saleOverpaidBy` (`js/02:1671`) checks only "Paying now". Old gold ₹1,00,000 against a ₹79,310 bill is accepted; `advance` is capped at the grand (`js/02:1592`). The ₹20,690 the shop owes the customer is recorded nowhere (no cash-out, no customer credit). In practice the shop hands over cash that the Day Book never sees. The form shows a red "Paying more than the bill" line but does not stop the save.
- Record Payment: `submitSalePayment` (`js/01:2561`) only asks "Continue anyway?" for a payment above the balance. Probe: ₹50,000 on a ₹9,310 balance gives ₹1,20,000 collected on a ₹79,310 bill, balance 0, excess not shown anywhere as owed back. It does post ₹50,000 cash in.
- Fix: refuse old gold above the bill, or record the difference as a cash-out line or a customer credit; refuse overpayment, or record the excess as an advance on account.

#### SB-06 An order's "Final Rate" is ignored when the order is billed. CONFIRMED (run)
- Where: the order form saves `finalRate` (`js/03-billing-numbers.js:1818`, input `index.html:2685`); `convertToSale` (`js/04:590-668`) never reads it and `buildSaleObj` locks today's rate (`js/02:1482`).
- Failure: order with Final Rate ₹6,500/g; on delivery the bill locks ₹7,200/g (today's 22K). 10 g = ₹7,000 more than agreed.
- Impact: rate booking is common at Indian counters; the customer is overcharged unless the owner remembers to fix it by hand (and the sale form has no per-item rate field, so only Edit Bill afterwards can do it).
- Fix: when `finalRate > 0`, lock that rate on the converted lines and show it.

#### SB-07 Offline sale with phone storage full leaves stock deducted with no sale. CONFIRMED (run)
- Where: `js/02:1989` deducts stock before the outbox write; the failure branch `js/02:1998-2004` removes the sale and audit line but not the stock deduction, the stock movement, the order link or `S.nextInvNo`.
- Failure: offline, storage full: toast "Phone storage is full. Sale not recorded." but the chain stays `sold`, qty 0, with a "sale" stock movement for a bill that does not exist. The next successful save sends that to the cloud.
- Rare (needs a full phone), but it is exactly the "stock deducted without a sale" case the module promises cannot happen.
- Fix: reuse the online rollback block (stock snapshot, movements, order snapshot, counter).

#### SB-08 Offline replay can still oversell (carried from F-03, still open on `main`). CONFIRMED (read)
- `replayOfflineSales` (`js/02:1821-1843`) pushes each stored sale and calls `deductSoldStock`, which clamps at 0 and never checks availability. Two phones, one piece, one offline: both bills are kept. The Phase 0 fix is on `claude/phase0-remediation`, not merged or deployed.

#### SB-09 Issued bills can be rewritten, including the money already collected (F-09, still open, one new detail). CONFIRMED (read)
- `_applyEditBillForm` (`js/01:1518-1572`) lets owner and manager change weight, locked rate, making, GST %, discount and the creation-time payment rows. Changing a payment row rewrites `splitPayments`, so the Day Book line on the original sale date changes rather than a new dated correction being posted. Only closed days are protected, and only from managers. The owner gives no reason.
- New detail found here: the overpayment check on edit ignores later `extraPayments`, so an edit can push total collected above the bill without a warning.

#### SB-10 Invoice-number gaps from the reserve pool (related to R2-05). CONFIRMED (read)
- `takePoolInvNo` (`js/02:1812`) removes the number from the pool before the save; a failed online save does not put it back, so every failed save leaves a gap in the series. Allowed by the design comment, but Indian GST rules expect consecutive serials with gaps explained. CA to confirm.

### Low (P3)

#### SB-11 Edit Bill: changing a custom item's weight does not change its making charge. CONFIRMED (run)
- `itemMakingWeight` (`js/01:1867`) uses `grossWeight` for gross-basis items, but Edit Bill only edits `weight` (`js/01:1524`). Probe: 10 g -> 12 g at ₹500/g making: gold value moves, making stays ₹5,000 instead of ₹6,000. The field is labelled "Net Wt" so the user cannot change the gross.

#### SB-12 Sale form line value uses the whole stock row's gross weight. CONFIRMED (read)
- `js/02:916` and `js/02:1165`: the small per-line figure is `rate × p.weight` (whole batch, gross), not one piece's net weight × qty. Display only; the totals and the saved bill are right. Confusing on a batch row (shows 2 pieces' value when selling 1).

#### SB-13 Carried, still open (not re-reported in detail)
- R37-12: PDF bill splits by pixel height, so the signature row can be cut across pages (`js/03:108-145`, unchanged).
- R37-13: "Adjust as discount" toast shows the GST-inclusive amount while the discount stored is the pre-GST share (`js/02:1244`, unchanged). Info only.
- R37 roles F10: adjust-as-discount fills the box without a cap check; the cap is applied at Record Sale. Unchanged, acceptable.
- F-07: mixed rounding (grand to the rupee, GST unrounded, per-line GST rounded on the invoice).
- F-08 / R2-01: no GST credit note; GSTR-1 export date and single-HSN problems.
- F-06: unknown purity (for example "Gold Plated") priced at the 18K rate in `getRate` (`js/01:1182-1191`).

## Earlier reviews: what this audit confirms, finds fixed, or adds

`TO-CLAUDE-CODE-R37.md` is not in the GitHub repo. I read the R37 result files on Tanish's PC (`E:\jewelos\R37-reviews\r37-own-report.md`, `r37-roles-report.md`, `r37-phone-report.md`) and the 25 Nov register (`E:\jewelos\audit-report\B-FINDINGS-REGISTER.md`), read-only.

| Earlier finding | Sales-related? | Status on `main` today |
|---|---|---|
| F-03 offline oversell | yes | Still open (SB-08). Fix exists only on the Phase 0 branch. |
| F-06 unknown purity priced at 18K | yes | Still open, `getRate` unchanged. |
| F-07 rounding | yes | Still open. |
| F-08 no credit note | yes | Still open; SB-01 makes refunds worse. |
| F-09 issued invoices rewritable | yes | Still open; SB-09 adds the payment-row detail. |
| R2-01 GSTR-1 export | yes | Still open (not re-tested). |
| R2-05 invoice counter gaps | yes | Still open; SB-10 adds the pool gap. |
| R37-12 PDF page cut | yes | Still open. |
| R37-13 adjust toast amount | yes | Still open (info). |
| R37 roles F10 adjust without cap check | yes | Unchanged; cap still enforced at save. |
| R37-01 to R37-11, F01 to F09 roles | no (Girvi, Day Book, export, financiers) | Out of scope here; not re-checked. |

New in this audit: SB-01, SB-02, SB-03, SB-04, SB-05, SB-06, SB-07, SB-11, SB-12. None of these appears in R37 or the 25 Nov register.

Nothing in the sales area that earlier reviews raised was found fixed since they ran, apart from items already marked closed before 25 Nov.

## Business logic defects (summary)

- Refund is not a return: it never reduces what the customer owes (SB-01).
- Advance is trusted from a typed number (SB-02).
- Exchange (old gold) and overpayment have no "change given back" or customer-credit concept (SB-05).
- Rate booking on orders is stored but not honoured (SB-06).
- Old gold received is recorded only on the bill (weight, purity, value). It never enters any stock or metal register, so the shop's old-gold holdings cannot be reported. Design gap, not a bug.

## Data integrity risks

- SB-03 and SB-07 create stock that does not match the shelf.
- SB-04 and SB-09 change past days' cash and sales totals after the fact.
- One-blob design: every check above is client-side. Any of these states can also be written directly by a logged-in staff or manager token while `ROLE_CHECK_MODE=log` (F-01).

## Security risks

- SB-02 is the main abuse path a staff login has in this module.
- Refund, void and edit are role-gated only in the browser for managers versus staff; the server rules (`role-check.ts`) are in log mode.
- Escaping looked consistent in the code read (`escHtml` on names and items in the edit and refund modals, `jsAttrEsc` on inline ids). `checks/unescaped-ids.js` reports none.

## Financial reconciliation table (synthetic data, probe)

Rates: 22K ₹7,200/g, silver ₹90/g. Products: gold chain 10 g, making ₹500/g, qty 1; silver payal 25 g each, making ₹20/g, qty 2.

| Scenario | Bill total | Payments | Advance applied | Balance due | Stock before -> after | Customer balance change | Day Book (sale day) | Verdict |
|---|---|---|---|---|---|---|---|---|
| S1 gold + 2 silver, discount ₹1,000, GST 3%, Cash 50,000 + UPI 33,945 | ₹83,945 (metal 76,500 + making 6,000 = 82,500; -1,000 = 81,500; GST 2,445) | 83,945 | 0 | 0 | chain 1 -> 0 (sold, 10 g -> 0); payal 2 -> 0 (50 g -> 0); 2 movements | 0 | cash in 50,000; non-cash 33,945 | Correct |
| S2 same chain, then 22K rate changed to 9,000 | ₹79,310 before and after | | | | | | | Correct (locked) |
| S3 old gold ₹1,00,000 against chain | ₹79,310 | 0 | old gold 79,310 stored | 0 | 1 -> 0 | 0 | 0 | Wrong: ₹20,690 owed to customer recorded nowhere (SB-05) |
| S4 "advance already paid" ₹79,310, no order (owner and staff) | ₹79,310 | 0 | 79,310 typed | 0 | 1 -> 0 | 0 | 0 | Wrong: paid with no money anywhere (SB-02) |
| S5a unpaid bill, refund ₹79,310 cash | ₹79,310 | 0 | 0 | 79,310 (unchanged) | | still owes 79,310 | refund day: cash out 79,310 | Wrong (SB-01) |
| S5b paid 60,000, returned, refund 60,000 | ₹79,310 | 60,000 | 0 | 19,310 (unchanged) | | still owes 19,310 | refund day: cash out 60,000 | Wrong (SB-01) |
| S6 S5-style full return with item ticked, then owner deletes bill | (deleted) | | | | 1 physical chain -> 2 rows (original available + RET- returned) | bill gone | refund cash-out 79,310 -> 0 | Wrong (SB-03, SB-04) |
| S7 offline, storage full | none | | | | chain 1 -> 0, sold, 1 orphan movement | | | Wrong (SB-07) |
| S8 online save fails | none | | | | 1 -> 1 available, 0 movements, lock released | | | Correct |
| S9 two taps while saving | 1 bill | | | | | | | Correct |
| S10 order Final Rate 6,500, advance 20,000 | locks 7,200/g | | 20,000 from order | | | | | Wrong rate (SB-06); advance right |
| S13 balance 9,310, payment 50,000 | ₹79,310 | 1,20,000 total | | 0 | | excess not shown | cash in 50,000 | Wrong (SB-05) |

## Critical business checks (from the brief)

1. Exact total: correct for stock and custom lines, gold and silver mixed, discount before GST, rounded to the rupee (S1). Rounding note F-07.
2. Payments, advance and balance reconcile at creation (S1). They stop reconciling after refunds (SB-01), typed advances (SB-02) and excess old gold or overpayment (SB-05).
3. Locked rate cannot change unexpectedly: holds (S2). Only Edit Bill changes it, on purpose (SB-09). Order Final Rate is not used (SB-06).
4. Editing a bill and stock: Edit cannot add or remove items or quantity, so stock is untouched. Weight edits do not change inventory weight. Financial records are rewritten in place (SB-09, SB-11).
5. Cancelling reverses the right transactions: no. Delete restores stock but erases payments and refunds, double-restores returned items, strands orders (SB-03, SB-04).
6. Repeated clicks: protected (S9) by `_saleSubmitLock` plus the 60-second duplicate prompt.
7. Failed saves: online path rolls back sale, stock, movements, order link, counter and audit line (S8). Offline storage-full path does not (SB-07).
8. Sale without payment information: an unpaid bill needs an explicit "Record as unpaid?" yes (`js/02:1757-1761`). But a typed advance counts as payment (SB-02).
9. Rounding: grand to the rupee at lock time; GST and line values unrounded until display; Day Book `dbRound`. No loss found beyond F-07.
10. Historical bills vs current rate: unchanged (S2). Profit uses the cost snapshot taken at sale time (`costSnap`).

## Missing tests

- Refund on an unpaid or part-paid bill, and balance after refund (SB-01).
- Typed advance without an order; advance higher than the order's (SB-02).
- Delete or void of a bill with a refund, a return or an order link (SB-03, SB-04).
- Old gold above the bill; Record Payment above the balance (SB-05).
- Order with `finalRate` converted to a sale (SB-06).
- Offline commit with the outbox write failing: stock must be unchanged (SB-07).
- Edit Bill on a custom gross-basis item: making must follow weight (SB-11).
- e2e: none of the above is in `tests/e2e/` (`sale.spec.js`, `edit-bill-reports-newsale.spec.js`, `failed-saves.spec.js`, `offline.spec.js` cover the happy paths).

## Exact reproduction steps (in the app, on a test shop only)

- SB-01: New Sale, pick any item, set the payment row to 0, Record, answer "Record as unpaid" yes. Open the bill, Refund, keep the pre-filled amount, Cash, reason "Customer Return", Issue. Day Book shows the cash out; Customers still lists the full balance due.
- SB-02: log in as staff. New Sale, pick an item, open "Advance details", type the full total in "Advance already paid", clear the payment row, Record. Bill shows paid; Day Book shows nothing.
- SB-03: sell one single-piece item; Refund with the item ticked; then (owner) Delete the bill. Stock shows the item available and a RET- row.
- SB-05: New Sale, old gold value above the total, payment 0, Record. No line anywhere for the difference.
- SB-06: New Order with Final Rate below today's rate; Mark as Delivered; the sale lines use today's rate.

## Recommended fixes, in order (not implemented)

1. SB-01 and SB-03 together: make refunds and returns reduce the bill, cap refunds at money collected, and block delete on any bill with a refund or return.
2. SB-02: tie "Advance already paid" to an order or a recorded receipt; read-only for staff.
3. SB-04: replace delete with a kept, dated void.
4. SB-05: refuse or record money above the bill.
5. SB-06: honour order Final Rate.
6. SB-07: reuse the online rollback on the offline storage-full branch.
7. Merge the Phase 0 oversell fix (SB-08) when Tanish decides on Phase 0.

## Files and functions reviewed

- `js/02-ui-inactivity-modals.js`: `migrateLockRates`, `calcSaleTotals`, `updateSum`, `setPayStatus`, `adjustBalanceToDiscount`, old-gold helpers, `refreshStockDeductDisplay`, `buildSaleObj`, `deductSoldStock`, `saleOverpaidBy`, `recordSale`, `_recordSaleDupCheck`, invoice pool, `replayOfflineSales`, `quarantineOfflineSales`, `pruneOfflineOutbox`, `_commitSaleTransaction`, `_commitSaleTransactionNow`, `calcNetGold`.
- `js/01-sync-core.js`: `saveToCloud` (entry and failure handling), `getRate`, `mktVal`, `productMakingAmount`, `productUnitWeight`, `getItemRate`, `isDuplicateSale`, Edit Bill functions, `itemMakingWeight`, `itemMakingAmount`, `saleItemCost`, `calcSaleProfit`, `calcRefundAdj`, `calcCashFlow` (sales part), sale payment, reversal and refund functions, `calcMonthProfit`.
- `js/03-billing-numbers.js`: `buildCustMap`, `renderBalanceTracker`, `markSalePaid`, `deleteSale`, `_deleteSaleGo`, `buildBillPdfBlob`, order form save (`finalRate`).
- `js/04-orders-detail.js`: `convertToSale`, `ordAdvance`.
- `js/05-auth-login.js`: role helpers, `discountProblem`.
- `js/10-daybook.js`: `dbAutoLines` section A, `dbAutoTotals`, manual totals.
- `index.html`: sale form advance and old-gold inputs; order Final Rate input.

## Unverified areas

- Nothing was run against the live backend, the e2e shop `77c4aefe` or a real phone. `npm run test:e2e` was not run (no test env file and no backend access from this cloud machine).
- The probe drives the real functions with stubbed DOM and a stubbed `saveToCloud`; real-browser behaviour of the modals, focus and toasts was not seen.
- `store-proxy` behaviour on these writes (role check in log mode) was read in earlier audits, not re-tested.
- Invoice HTML and PDF content, GST breakdown per HSN, GSTR-1 export: not re-tested (covered by R2-01 / F-07).
- Customer module (grouping by name and phone, renames), Reports screens and charts: only the sales maths behind them was read.
- Mixed bills with stock and custom lines together are not possible in the form (one mode at a time); not tested further.
- Negative numbers in Edit Bill: tried once, inconclusive (the probe closed the modal before the second save). Not reported as a finding.

## Test commands and actual results

Run on Linux in the cloud copy of `main` (`cb80675`), `TZ=Asia/Kolkata`, not `check.bat` itself.

- `node --check js/*.js`: all 13 files clean.
- `node tests/regression.test.js`: 586 passed, 0 failed.
- `node tests/karigar-v2.test.js`: 344 passed, 0 failed.
- `node tests/karigar-ledger-client.test.js`: 91 passed, 0 failed.
- `node tests/edge-functions.test.js`: first run failed to start (`sucrase` missing); after `npm i -g sucrase`: 94 passed, 0 failed.
- `node tests/sql-kg-ledger.test.mjs`, `node tests/sql-store-history.test.mjs`: all passed.
- `checks/` (scope, handlers, ids, css, loadorder, backup-check, roundtrip, making-basis, unquoted-args, unescaped-ids): all exit 0. `backup-check`: "every frequently-used shop state key is in the backup". `roundtrip`: "PASS all 33 shop-data keys survived export -> wipe -> restore".
- Probe (synthetic, not committed): 12 defects reproduced (rows marked Wrong above, plus SB-11), 3 safety controls passed (rate lock, failed-save rollback, double tap).
- Working tree after all runs: clean apart from this report.

## READY / CONDITIONALLY READY / NOT READY

**CONDITIONALLY READY** for a trusted-shop pilot (owner does refunds and deletes, staff trusted, owner briefed on SB-01 to SB-05). **NOT READY** for commercial production until SB-01, SB-02, SB-03 and SB-04 are fixed and the server enforces roles.
