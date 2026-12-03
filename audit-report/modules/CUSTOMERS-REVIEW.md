# JewelOS module review: CUSTOMERS

Date: 2 Dec 2026. Code: `main` at `cb80675` (batch78 build, PR #11 merged). Reviewer: Claude (cloud session, read-only audit).
No application code was changed. Nothing was deployed, pushed to `main` or migrated. No live shop data was read.

## Plain-words summary

- The customer list is built by matching the **exact name typed on each bill** plus the phone. It does not use the saved customer record as the key. So one real person often shows as two or three rows, with their money split between them.
- If you rename a customer (Edit customer), all their old bills **leave** that customer. The renamed customer shows 0 bills and Rs 0 due. The bills sit under the old name.
- If a bill is typed with a slightly different name ("Ramesh" instead of "Ramesh Patel", or a space at the end), it makes a separate row. The saved customer shows Rs 0 due while the other row shows the real balance.
- Refunding an **unpaid** bill still shows the full amount as "due" on the customer, and the Day Book posts the refund as cash paid out. The app lets you refund money that was never received.
- Girvi loans typed with "+91" or spaces in the phone are missing from the customer's money totals and from the Excel Customers sheet.
- Customer names, phones, addresses and balances go to every role in the shop data, and the "Export everything" builder still has no owner check inside it (R37 F01, not fixed). No sign of one shop seeing another shop's customers.
- There is no customer delete, so deleting a customer cannot break old bills. There is also no merge, so duplicates cannot be cleaned up.

## Executive verdict

**NOT READY** for commercial production. **CONDITIONALLY READY** for a trusted-shop pilot, on the condition that the shop is told: do not rename customers, always pick the customer from the suggestion list, and do not refund bills that are still unpaid.

The arithmetic inside each bill is fine. The defects are in how bills are grouped into a customer. The customer screen is the place a jeweller checks "how much does this person owe me", and today it can show Rs 0 for someone who owes Rs 60,000. That is the main reason for NOT READY.

## Scope and architecture

- **Storage.** One JSON blob per shop (`public.store`), saved through `store-proxy`. `S.customers` is an array of `{id, name, phone, addr, gstin, email, notes, createdAt, lastSeen}`. No customer table, no per-row history.
- **Creation.** `upsertCustomer` (`js/03-billing-numbers.js:327`) runs on every recorded sale (`js/02-ui-inactivity-modals.js:2006, 2019`), on offline-bill replay (`js/02:1838`) and from Add Customer (`js/03:416`). Girvi creates customers through `findOrCreateGirviCustomer` (`js/03:261`) and stores `g.customerId`.
- **Key.** Phone, normalised to 10 digits by `normPhone10` (`js/01-sync-core.js:1016`); name only when there is no phone.
- **Display and money.** `buildCustMap` (`js/03:451`), `renderCustomers` (`js/03:501`), `showCustHistory` (`js/03:637`) and `calcCustomerFinancials` (`js/01:3024`) do **not** use `customerId` or the phone key. They group sales by the string `sale.customer + '_' + sale.phone`. Balance is the sum of `calcSaleTotals(sale).bal` (`js/02:48`). There is no separate customer ledger.
- **Bills do not store a customer id.** A sale holds only `customer` (free text) and `phone`.
- **Advances.** No customer-level advance balance. "Advance already paid" on a bill (`s-prev-advance`, `js/02:1584`) is a typed number, pre-filled from an order's ledger on order conversion (`js/04-orders-detail.js:657`).
- **Access.** Customers tab hidden from staff (`js/02:145`, `js/05-auth-login.js:641`); read-only sees it. Server role checks (`store-proxy/role-check.ts`) do not cover customer edits beyond the mass-shrink guard (`role-check.ts:28, 380`). `ROLE_CHECK_MODE=log` live.
- **Export.** Excel Customers sheet (`js/07-settings-plans.js:222-229`) and full JSON backup (`buildBackupPayload`, `js/05:1291`).

## Findings

Severity: P0 catastrophic, P1 major business operation broken or serious security hole, P2 important with workaround, P3 minor.
"Confirmed" means reproduced with the probe script (below) against the real `js/` files, or read line by line where stated.

### Critical (P0)

None found. No cross-shop exposure: `store-proxy` derives the shop row from the signed session (`store-proxy/index.ts:238-281`), not from the client. No customer delete exists, so no history can be lost through it.

### High (P1)

**CU-01. A saved customer and their bills are matched by the typed name, so balances split or vanish (Confirmed).**
- Where: `buildCustMap` `js/03-billing-numbers.js:451-467`; `calcCustomerFinancials` `js/01-sync-core.js:3024-3031`; `showCustHistory` `js/03:637-645`; `upsertCustomer` `js/03:340-341` (R32 5: the saved name is never updated by a sale).
- Scenario: Add Customer "Ramesh Patel", 9820022222. Later a bill for Rs 1,00,000 (Rs 40,000 paid) is typed as "Ramesh", same phone. `upsertCustomer` matches by phone and keeps the name "Ramesh Patel". `buildCustMap` makes two rows: `Ramesh Patel_9820022222` (0 bills, Rs 0 due, has the Edit button and the Girvi link) and `Ramesh_9820022222` (Rs 60,000 due, no Edit button, no `custId`).
- Probe output: rows `["Ramesh_9820022222","Ramesh Patel_9820022222"]`; saved record due `0`; bill-name due `60000`.
- Impact: owner sees Rs 0 against the person they look up; risk colour and "Total exposure" (bill balance + Girvi) are split between rows, so a customer over Rs 50,000 can show as low risk. The Excel Customers sheet uses the saved name and reports 0 bills, Rs 0 due.
- Fix: store `customerId` on every sale at record time (from `upsertCustomer`'s return value), group by `customerId` everywhere, fall back to the phone key for old bills. Add a one-time backfill that links old sales by normalised phone. Do not group by the name string.

**CU-02. Renaming a customer detaches all of their bills (Confirmed).**
- Where: `saveCustomerEdit` `js/03:365-399` changes `c.name`; grouping as CU-01.
- Scenario: customer "Sita Devi" with one bill (Rs 40,000 due). Edit to "Sita Devi Sharma". Probe: `"Sita Devi_9876500001 sales=1"`, `"Sita Devi Sharma_9876500001 sales=0"`. Excel balance for the renamed record: `0`.
- Impact: the edit screen, which R32 made the only way to correct a name, is the one action that hides a customer's history. Same happens when a phone is changed.
- Fix: same as CU-01. Until then, warn on rename that old bills stay under the old name.

**CU-03. Refunding an unpaid bill leaves the full balance due and pays out cash that was never received (Confirmed).**
- Where: refund cap `openRefundModal` `js/01-sync-core.js:2601-2603` and `_submitRefund` `js/01:2683` use `grand - refunds`, not money collected. `calcSaleTotals` (`js/02:48-87`) ignores refunds, so `bal` is unchanged. Day Book posts refunds as cash out (`js/10-daybook.js:188-189`).
- Scenario: bill Rs 1,00,000, nothing paid. Refund Rs 1,00,000 Cash, "Customer Return". Probe: balance after refund `100000`, customer "due" `100000`. The customer row still shows "Rs 1,00,000 due" with a WhatsApp Remind button, and the Day Book shows Rs 1,00,000 cash out.
- Impact: a reminder for money the customer does not owe; cash book short by the refund; a manager can pay out cash against a bill that was never paid. Also overlaps the Sales module.
- Fix: cap a refund at money collected (`calcSaleTotals(s).adv` minus earlier refunds); for the unpaid part use a "cancel balance" entry that reduces `bal` without cash. Make `bal` net of that. Sales-module thread should own the change.

### Medium (P2)

**CU-04. Trailing spaces and case on the bill name create separate customers (Confirmed).** `buildSaleObj` stores `s-cust` untrimmed (`js/02:1601`). Probe: `"Anil"` and `"Anil "` are two rows. Case too ("anil" vs "Anil"). Fix: trim and collapse spaces at save; group by id (CU-01).

**CU-05. Girvi loans with a phone typed as "+91 ..." or with spaces drop out of customer totals and the Excel sheet (Confirmed).** Girvi stores the phone as typed (`js/07-settings-plans.js:1163, 1194, 1232`); `calcCustomerFinancials` compares raw strings (`js/01:3029`). Probe: girvi phone `+91 98200 33333`, customer `9820033333`: `girviCount 0`. The card in `renderCustomers` partly hides this because it uses `customerId` (`js/03:545`), so screen and Excel disagree. Fix: normalise girvi phones with `normPhone10` at save, and use `customerId` in `calcCustomerFinancials`.

**CU-06. Customer list "Total bought" is gross; the account screen is net of refunds (Confirmed).** `calcCustomerFinancials` adds `t.grand` (`js/01:3036`); `showCustHistory` subtracts refunds (`js/03:647`). Probe: list 50,000, account 40,000. Excel uses the gross figure. Fix: one function for both, net of refunds.

**CU-07. Family members sharing one phone become one customer record (Confirmed, design).** `upsertCustomer` matches phone first (`js/03:334-340`). Probe: "Suresh Shah" and "Meena Shah" on 9898900001 store one record, "Suresh Shah". Bills stay under each typed name (CU-01), but Girvi loans for Meena attach to Suresh's account (`findOrCreateGirviCustomer`, `js/03:266`). Common in Indian shops. Fix: when the phone matches a different name, ask "Same person or a new customer on this number?" and allow several customers per phone.

**CU-08. Customer data and edits are open to every role in the blob; the Excel builder has no owner check (Confirmed by reading; R37 F01 and F06 still open).** `exportSheetsData` (`js/07:206`) has no gate; only `exportAllExcel` (`js/07:298`) checks. Any role can call it from the console and get the Customers sheet (names, phones, addresses, GSTIN, email, balances, Girvi exposure). Staff can also change or remove customer records by console; the server only blocks removing more than 20% of a list of 5 or more (`role-check.ts:380-383`) and is in log mode. Fix: R37 item 7; add customer rules to `role-check.ts` (staff: add only, no rename, no delete).

**CU-09. Manager and read-only see each customer's lifetime revenue on the list (Confirmed by reading).** R27 hid "Lifetime Value" on the account screen for non-owners (`js/03:665`), but the list card prints `f.totalPurchased` for everyone who can open the tab (`js/03:562`), and read-only can open it. Fix: show it only when `isOwner()`, same as R27.

**CU-10. Editing a bill can move it to another customer, with no trace (Confirmed by reading).** `saveEditBill` overwrites `sale.customer` and `sale.phone` (`js/01:1633-1634`); the edit-history snapshot (`js/01:1626-1631`) records items, payments, discount and GST, not customer or phone. The phone is not validated or normalised here, unlike `recordSale` (`js/02:1690-1703`), and no customer record is created for the new name. Fix: include customer and phone in the snapshot, run the same phone rule, call `upsertCustomer`.

**CU-11. No customer ledger of advances held (Confirmed by reading).** The account screen lists bills and Girvi only. Order advances (`ordAdvance`, `js/04:676`) are not shown, so a customer who has paid Rs 50,000 towards an open order shows "All Cleared" and nothing held. "Advance already paid" on a sale is a free number with no link to any stored advance (`js/02:1584`): a staff member can type any amount and the bill's balance drops by it. Fix: show open orders and their advances on the account; for a sale, take a previous advance only from a linked order (or owner override with a reason).

### Low (P3)

- **CU-12 Phone search fails on how people type a number.** `renderCustomers` uses `c.phone.indexOf(q)` (`js/03:508`). Probe: `"98200 33333"` and `"+91 9820033333"` do not find `9820033333`; `"98200"` does. Name search with Devanagari works. Fix: strip non-digits from `q` before the phone match (keep the name match as is).
- **CU-13 Sale autocomplete reads past bills, not the customer list.** `custAutocomplete` (`js/02:773-790`) offers names from `S.sales` (first spelling only, prefix only). A customer added through Add Customer or Girvi never appears there, which pushes staff to type a new spelling (feeds CU-01, CU-04). Fix: suggest from `S.customers`, match name or phone anywhere.
- **CU-14 No audit trail for customer edits.** `saveCustomerEdit` and Add Customer write no `auditLog` entry (compare bill delete at `js/03:892`). A changed phone or name leaves no record of who or when.
- **CU-15 Failed customer save gives no message and is not rolled back.** `saveCustomerEdit` (`js/03:392-398`) and Add Customer (`js/03:446-448`) handle only success. The change stays in the local cache and is sent with the next save, which is acceptable, but the modal just stays open with no text. Other screens roll back or say what happened.
- **CU-16 GSTIN cannot be entered or corrected on the customer.** The edit form has name, phone, address, email, notes only (`js/03:401-414`). GSTIN is set from the first bill that has one and never updated (`js/03:345`).
- **CU-17 No delete, archive or merge.** Not a data-loss risk (bills never depend on the record), but duplicates from CU-01, CU-04 and CU-07 cannot be cleaned up, and there is no way to honour a "remove my data" request except by hand.

## Business-logic defects

CU-01, CU-02, CU-03, CU-06, CU-07, CU-11. The core one: a customer is not a key on the bill.

## Data-integrity risks

- Orphan-like rows: every spelling of a name on a bill is its own "customer" (CU-01, CU-04, CU-10).
- Balance disagreement between list, account screen and Excel (CU-01, CU-05, CU-06).
- Refund state not reflected in balance (CU-03).
- No orphaned bills from customer deletion: there is no delete.

## Security and privacy risks

- CU-08 (export builder ungated; customer edits not checked by the server).
- CU-09 (revenue per customer to manager and read-only).
- Whole customer list (names, phones, addresses) in every staff browser (R37 F06, known design limit).
- No KYC fields (Aadhaar, PAN) are stored in customer or Girvi records, which keeps the PII exposure smaller.
- Stored XSS: names and phones go through `escHtml` and `jsAttrEsc` on every customer screen I read (`js/03:493-494, 541-559, 696, 802`). No hole found.

## Reproduction steps (manual, on a test shop only)

1. CU-01: Customers > Add Customer "Ramesh Patel" 9820022222. Sale: type "Ramesh", phone 9820022222, one item, pay part, Record. Open Customers: two Ramesh rows; "Ramesh Patel" shows All paid.
2. CU-02: open a customer with a bill, Edit, change the name, Save. The renamed row shows 0 bills; the old name row still holds the bill.
3. CU-03: Sale with Pay status "Credit", nothing paid. Customers > that customer > Refund full amount, Cash. Row still shows the full amount due; Day Book shows the refund as cash out.
4. CU-05: Girvi > New, phone "+91 98200 33333". Settings > Export everything: Customers sheet shows Girvi loans 0 for that person.
5. CU-12: Customers search "98200 33333": no result.

## Recommended fixes (not implemented)

1. Add `customerId` to sales at record, offline replay and bill edit; backfill by normalised phone; group every customer view by id (CU-01, 02, 04, 10).
2. Cap refunds at collected money; add a no-cash "cancel balance" entry (CU-03; with the Sales thread).
3. Normalise Girvi phones; use `customerId` in `calcCustomerFinancials` (CU-05).
4. One money function for list, account and Excel, net of refunds (CU-06).
5. Gate `exportSheetsData` and `buildBackupPayload` inside (R37 item 7); owner-only lifetime revenue on the list (CU-08, 09).
6. Shared-phone prompt; suggestions from `S.customers`; digit-only phone search (CU-07, 12, 13).
7. Show open order advances on the account (CU-11).
8. Audit log on customer edit; GSTIN field; merge tool (CU-14, 16, 17).

## Missing tests

`tests/regression.test.js` has tests for `upsertCustomer` phone normalisation and the R32 rename rule, but none for:
- a bill typed with a different name than the saved customer (CU-01);
- rename then grouping (CU-02);
- refund on an unpaid bill and its balance (CU-03);
- Girvi phone with +91 in `calcCustomerFinancials` (CU-05);
- list vs account vs Excel figures agreeing (CU-06);
- `exportSheetsData` refused for a non-owner (CU-08);
- phone search with spaces (CU-12).
E2e only opens the Customers tab for layout (`layout-phone.spec.js`) and one bill-edit flow (`edit-bill-reports-newsale.spec.js:42`); none checks customer grouping or balances.

## Relation to earlier reviews

- **R37 (`TO-CLAUDE-CODE-R37.md`, 21 Nov):** customer-relevant items are **F01** (export builder ungated) and **F06** (whole blob to every role). Both **confirmed still open** on `main`: `exportSheetsData` at `js/07:206` has no gate. R37's money items (R37-01, -02 financier `closedDate`, still at `js/04:1871` and `js/07:639`) are also still unfixed on `main`, but they belong to Girvi, not this module. No R37 item touching customers is fixed.
- **25 Nov audit register (`audit-report/B-FINDINGS-REGISTER.md`):** F-01 and R2-10 (server rules incomplete) cover the CU-08 server part: **confirmed**. F-18 (shrink guard covers four lists; `customers` is one of them): unchanged. No register item covers customer grouping or refund balance.
- **New in this review:** CU-01 to CU-07, CU-09 to CU-17.

## Files and functions reviewed

- `js/03-billing-numbers.js`: `normPhone`, `normName`, `findOrCreateGirviCustomer`, `linkGirviToCustomer`, `migrateGirviCustomerLinks`, `girviEntriesForCustomer`, `custPhoneKey`, `upsertCustomer`, `saveCustomerEdit`, `showCustomerEditModal`, `showAddCustomerModal`, `buildCustMap`, `renderBalanceTracker`, `renderCustomers`, `markSalePaid`, `showCustHistory`, `deleteSale`, `_deleteSaleGo`.
- `js/01-sync-core.js`: `normPhone10`, `saveToCloud` (cache-first path), `saveEditBill` (customer lines), `calcRefundAdj`, `openRefundModal`, `_submitRefund`, `calcCustomerFinancials`, `refreshOpenCustHistory`.
- `js/02-ui-inactivity-modals.js`: `calcSaleTotals`, `renderTab` gating, `custAutocomplete`, `fillCust`, `buildSaleObj`, `recordSale` (phone rule), offline replay `upsertCustomer` call.
- `js/04-orders-detail.js`: order conversion advance pre-fill, `ordAdvance`, load normalisation of `S.customers`.
- `js/05-auth-login.js`: staff tab hiding, `custBalanceWA`, `buildBackupPayload` (header only).
- `js/07-settings-plans.js`: `exportSheetsData` (Sales and Customers sheets), `exportAllExcel`, Girvi form phone handling.
- `js/10-daybook.js`: refund cash-out line (188-189).
- `supabase/functions/store-proxy/role-check.ts` (shrink guard, lists), `index.ts` (session shop key).

## Unverified areas

- Nothing was run against the live backend or the e2e shop; `npm run test:e2e` was not run (this cloud machine has no test login file and cannot reach Supabase).
- No browser or phone check of the Customers screen at 360 or 390 px.
- Real shop data was not read, so I cannot say how many live customers are already split (Cowork could count `sales` names per normalised phone read-only).
- WhatsApp reminder text and the wa.me link were read, not opened.
- `store-proxy` live behaviour (log mode) not observed.
- `buildBackupPayload` body and restore path for customers checked only by the `roundtrip` and `backup-check` scripts.

## Test commands and actual results

Run on Linux with `TZ=Asia/Kolkata`, from this branch (identical `js/` to `main`). Not `check.bat` itself.

- `node --check js/*.js`: all 13 files ok.
- `node tests/regression.test.js`: 586 passed, 0 failed.
- `node tests/karigar-v2.test.js`: 344 passed, 0 failed.
- `node tests/karigar-ledger-client.test.js`: 91 passed, 0 failed.
- `node tests/edge-functions.test.js`: 94 passed, 0 failed (after installing `sucrase` locally, not saved to `package.json`).
- `node tests/role-check.test.mjs`: 50 passed, 0 failed.
- `checks/` (after `npm ci` in `checks/`): scope, handlers, ids, css, loadorder ran; loadorder `none`; backup-check OK (no orphan restore keys; every key in backup); roundtrip PASS 33/33; making-basis ALL CHECKS PASSED; unquoted-args 30 sites (known list); unescaped-ids none.
- SQL tests (`npm run test:sql`): not run this session.
- Probe script (synthetic data in a Node VM, real `js/` files, no network), output quoted in each finding above. Script text kept out of the repo; it only calls `upsertCustomer`, `buildCustMap`, `calcCustomerFinancials`, `calcSaleTotals`, `calcRefundAdj`, `linkGirviToCustomer`, `normPhone10` on hand-built objects.

## Final verdict

**NOT READY**

- Trusted-shop pilot: acceptable with the three habits above (no renames, pick customers from suggestions, no refunds on unpaid bills), and with the owner told the customer balance screen is a guide, not the books. The bill itself and the Day Book from sales are not affected by CU-01/02.
- Commercial production: not safe until CU-01, CU-02 and CU-03 are fixed and tested. A paying jeweller will rename a customer or mistype a name in the first week, and the "who owes me" screen will then be wrong.
