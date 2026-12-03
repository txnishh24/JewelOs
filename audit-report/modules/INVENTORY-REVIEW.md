# JewelOS Inventory Module Review

Audit date: 2 Dec 2026. Code: `main` at `cb80675` (APP_BUILD 78). Read-only audit: no app code changed, nothing deployed, pushed to `main` or migrated. Synthetic data only; no live shop and no live backend touched.

## Executive verdict

**CONDITIONALLY READY for a trusted-shop pilot. NOT READY for commercial production.**

The single-piece path (add one item, sell it, refund it, delete it) is solid. It validates input, blocks duplicate SKU and HUID, logs stock movements, and rolls back cleanly on a failed save. Sales copy weight, rate, making and cost at sale time, so editing or deleting a product never rewrites an old bill.

The weak area is **multi-piece stock** (one product row with qty > 1, which every purchase bill with "Total items" > 1 creates). In that path the app can bill zero metal weight, value stock on the wrong weight, return refunded pieces at a third of their weight, and lose pieces when a bill is deleted. A second weak area is **stock control by role**: any staff login can mark a piece "Sold" with no bill, or "Restore" a piece that a real bill sold, and the server does not check it.

Pilot condition: the pilot shop keeps one product row per physical piece (qty 1), or the two P1 multi-piece defects (INV-01, INV-03) are fixed first.

### In plain words (for Tanish)

- Adding, editing, searching and selling single pieces works and is well protected.
- If a product row holds several identical pieces (for example "10 payal from purchase bill"), the bill can come out with 0 g silver on it, because the app subtracts the stones of all 10 pieces from one piece. A cashier who does not read the weight line will under-charge.
- The same piece can be put on one bill twice (scan the tag twice) and the app sells it twice.
- Staff can press "Sold" or "Restore" on any stock item. "Sold" removes a piece with no bill and no money. "Restore" puts a piece that was really sold back on the shelf. Neither the app nor the server stops staff from doing this.
- Gold Plated items are priced at the 18K gold rate. 925 and 800 silver are priced at the pure silver rate.

## Module scope and architecture

- Front end: ES5 PWA. Inventory screen, product add and adjust in `js/02-ui-inactivity-modals.js` (`renderInv` 361, `updQty` 481, `openAdjustStockModal` 517, `toggleStatus` 550, `markReturnedSellable` 595, `addProduct` 625, `delProd` 734, sale item picker `skuSearch` 1007, `onSP` 1051, `buildSaleObj` ~1480, `deductSoldStock` 1625, `recordSale` 1672, offline replay `replayOfflineSales` 1821). Edit product in `js/03-billing-numbers.js` (`editProd` 913, `saveEditProd` 952); bill delete restock `_deleteSaleGo` 875. Shared helpers in `js/01-sync-core.js` (`productSkuIsDuplicate` 733, `logStockMovement` 757, `getRate` 1182, `mktVal` 1195, `productMakingAmount` 1208, `productUnitWeight` 1219, `productExtrasProblem` 1230, refund return ~2700-2760, `openBarcodeLabels` 2807). Purchase to stock in `js/09-purchases.js` (`pbSyncStockFromBill` 779, `pbCreateStockFromBill` 1100, individual items 1143/1187). Dashboard value and dead stock in `js/06-inventory-stock.js` and `js/05-auth-login.js:1835`.
- Persistence: the whole shop is one JSON blob. `saveToCloud` PUTs it through the `store-proxy` Edge Function with a compare-and-swap on `_v`. A version conflict discards the local change, reloads and toasts. No partial writes inside one save.
- Server checks: `supabase/functions/store-proxy/role-check.ts` `checkProducts` (351-366) refuses a non-owner delete, cost change or metal change. It does not look at `status`, `qty` or weight. `ROLE_CHECK_MODE` is `log` live, so even those rules only log.
- Data model per product: `weight` (gross total) = `unitWeight` x `qty`; `netWeight` (net total) = `unitNetWeight` x `qty`; `stoneWt` and `wastagePct` are per piece; `purity` is a label (`24K`, `22K`, `18K`, `14K`, `Gold Plated`, `999 Pure`, `925 Sterling`, `800`, `Silver Plated`); `status` is `available`, `sold` or `returned`. There is no "damaged" status and no CSV stock import.
- Trace: Inventory UI to validation (`addProduct`, `saveEditProd`, `productExtrasProblem`, duplicate checks) to the in-memory `S.products` and `S.stockMovements` to one blob save to `store-proxy` to reports (`mktVal` in the inventory footer, dashboard stock value, dead-stock insight, Excel "Stock" sheet in `js/07-settings-plans.js:236`).

## Critical findings (P0)

None. No cross-shop exposure, no path that loses a whole shop's stock, and failed saves roll back.

## High findings (P1)

### INV-01 Multi-piece product: the bill can carry 0 g metal (CONFIRMED, reproduced)
- Where: `js/02-ui-inactivity-modals.js:1067-1068` (`onSP`) and `:1523-1524` (`buildSaleObj`).
- Cause: `onSP` pre-fills the deduction as `weight - netWeight`, which are totals for all pieces in the row. `buildSaleObj` then subtracts that total deduction from ONE piece's gross weight (`productUnitWeight`).
- Repro (R1): product qty 10, gross 50 g, net 45 g (5 g / 4.5 g per piece), as a purchase bill with 10 items creates it. Pick it on a sale, qty 1. Pre-filled deduction 5 g; billed net per piece **0 g** (expected 4.5 g). With qty 2 left in the row: billed 4 g (expected 4.5 g).
- Impact: the bill is under-charged on metal, and wastage (charged on net) drops with it. The line does show "= 0.00g net gold", so an attentive cashier can correct it by hand, but nothing stops the save.
- Fix: pre-fill `unitWeight - unitNetWeight` (per piece), or `(weight - netWeight) / qty`. Add a test with a qty-10 product.

### INV-02 One piece can be sold twice on the same bill (CONFIRMED, reproduced)
- Where: `js/02-ui-inactivity-modals.js:1724-1730` (availability check) and `:1625-1641` (`deductSoldStock`).
- Cause: the check runs per row against the product's current qty. Two rows for the same product, qty 1 each, each pass `1 <= 1`. `deductSoldStock` then clamps qty at 0 without complaint. `skuSearch` and `resolveSkuInput` do not hide items already on the bill.
- Repro (R2): product qty 1, rows `[{pid:p2,qty:1},{pid:p2,qty:1}]`: check passes, both rows billed, qty ends 0, two "sale" movements of -1.
- Impact: customer charged twice for one piece, or (more likely) a double scan bills a piece that is not there. Reports count two pieces sold.
- Fix: sum requested qty per `pid` across rows before the check; block or merge duplicates in the picker.

### INV-03 Staff can mark stock Sold or Restore a bill-sold piece; nothing records money and the server does not check (CONFIRMED, reproduced)
- Where: `js/02-ui-inactivity-modals.js:550-583` (`toggleStatus`; gate is only `isReadOnly()`), buttons rendered for every non-read-only role at `:419-422`. Server: `role-check.ts:351-366` ignores `status` and `qty`.
- Repro (R4): sell product p4 on bill INV-4; as staff call `toggleStatus('p4')`: status `available`, qty 1, bill INV-4 still exists. The reverse ("Sold" on an available piece) removes it with no bill, no customer and no Day Book line.
- Impact: (a) a piece can leave the shop with no sale record; the only trace is a stock-movement line "Manual status toggle" by that user. (b) A sold piece reappears as sellable and can be sold again. Staff are already blocked from Edit, Adjust Stock and Delete (R30/R32), so this is the remaining hole in the same rule.
- Fix: owner-only (or owner plus manager with a reason) for both directions; refuse "Restore" when a live, non-refunded bill references the product (point to Refund instead); add a server rule that a non-owner may not change `status` or `qty` except as part of a save that also adds the matching sale or refund.

### INV-04 Refunded multi-piece line comes back at one piece's weight (CONFIRMED by code and repro)
- Where: `js/01-sync-core.js:~2728-2745` (refund creates a `RET-` product).
- Cause: the new row gets `qty: item.qty` but `weight: item.grossWeight` and `netWeight: item.weight`, which are per-piece values on a sale item. No `unitWeight` is set, so `productUnitWeight` divides by qty.
- Repro (R5): refund a line of 3 toe rings at 4 g each: returned row qty 3, weight 4 g; selling one later bills **1.333 g** (expected 4 g). Stock value is also a third.
- Impact: under-billing on resale of returned pieces; stock weight and value understated.
- Fix: set `unitWeight`/`unitNetWeight` from the item and `weight`/`netWeight` as unit x qty, as purchase rows do.

## Medium findings (P2)

### INV-05 Changing qty does not update net weight, so stock value uses the wrong weight (CONFIRMED, reproduced)
- Where: `updQty` `js/02-ui-inactivity-modals.js:481-490` and `toggleStatus` `:575` recompute `weight` from `unitWeight` but never `netWeight` from `unitNetWeight` (`deductSoldStock`, bill delete and purchase sync do).
- Repro (R3): lot of 10 (50 g / 45 g). Adjust to 20: gross 100 g, net still 45 g, `mktVal` values 45 g (should be 90 g); value unchanged at Rs 3,29,850 instead of Rs 6,59,700. Adjust to 5: gross 25 g, net 45 g, `mktVal` falls back to gross 25 g (should be 22.5 g).
- Impact: wrong inventory value on Inventory footer and dashboard; the next sale's pre-filled deduction (INV-01) is wrong too.
- Fix: recompute `netWeight` beside `weight` in both functions.

### INV-06 Edit Product mixes per-piece gross with total net; a net-weight edit is lost after one sale (CONFIRMED, reproduced)
- Where: `js/03-billing-numbers.js:924` (gross box shows `unitWeight`), `:934` (net box shows total `netWeight`), `:1011` (saves total net, never `unitNetWeight`), `:1016` (auto net = (gross - stone) x qty).
- Repro (R7): lot of 4 (20 g / 18 g); owner edits net to 16 g; one piece sold: net becomes 13.5 g (from the old `unitNetWeight`), not 12 g.
- Impact: on a lot, an owner who types net per piece (as the gross box suggests) stores one piece's net as the total, which drives INV-01 and INV-05 hard (a qty-5 lot with "4.5" typed bills 0 g). Edits silently undone after a sale.
- Fix: show and save net per piece, set `unitNetWeight`, derive the total; label both boxes "per piece" when qty > 1.

### INV-07 Purity is a label, not a conversion; plated and lower silver grades use full metal rates (CONFIRMED, reproduced)
- Where: `getRate` `js/01-sync-core.js:1182-1191`; used for sale lock (`buildSaleObj`), `mktVal` and tag price.
- Repro (R6): `Gold Plated` = 18K rate (6,000/g in the test); `999 Pure`, `925 Sterling`, `800`, `Silver Plated` all = the one silver rate.
- Impact: a gold-plated item is billed and valued as 18K gold; 925 and 800 silver are valued at pure-silver rate (7.5% and 20% high). 20K and 9K gold cannot be entered at all.
- Fix (owner decision): plated items take no metal rate (making-only or a fixed price); silver rate x fineness (or a per-grade rate); add 20K/9K if the shop needs them. Business basis to be confirmed by Tanish.

### INV-08 Deleting a bill restores at most `_origQty`; manual qty increases are lost (CONFIRMED, reproduced)
- Where: `js/03-billing-numbers.js:884`; `_origQty` is set to 1 by `addProduct` (`js/02:668`) and never raised by `updQty`.
- Repro (R8): coin added (qty 1), adjusted to 5, all 5 sold, bill deleted: qty restored **1** (expected 5). Four pieces vanish from stock; the delete leaves no movement line for the restock either.
- Same root cause in purchases: `pbSyncStockFromBill` and `pbSyncIndividualStockFromBill` compute "sold" as `_origQty - qty` (`js/09-purchases.js:784,1199`), so a manual adjustment is read as sales on the next bill edit.
- Fix: keep `_origQty` in step with every manual adjustment (or derive "sold" from movements); log a `return`/`adjustment` movement on bill delete.

### INV-09 Offline replay can oversell a unique piece (CONFIRMED by code; already F-03 in the 25 Nov audit, still open)
- `js/02-ui-inactivity-modals.js:1821-1830`: replay pushes the sale and calls `deductSoldStock` with no availability check. Two phones can each bill the same piece. Unchanged since the earlier register.

### INV-10 Tag price for a lot shows the whole lot's price (CONFIRMED by code)
- `js/01-sync-core.js:2817-2818`: `mktVal(p)` and making use the row's total weight, so a qty-10 tag prints 10x the piece price.
- Fix: price one piece (`productUnitWeight`).

### INV-11 No bulk stock import; "damaged" status missing (CONFIRMED absence)
- The only file input is the full JSON backup restore (`index.html:3558`, owner only). A shop with 1,500 pieces must type each one. There is no damaged / melt / transfer-to-karigar status; such pieces can only be "Sold" (INV-03) or deleted (owner).
- Impact: onboarding cost for a real jeweller; this is a sellability item rather than a defect.

## Low findings (P3)

- **INV-12 Dead-stock insight counts every hand-added product.** `addProduct` sets no `createdAt` (`js/02:653-673`), so `getDeadStock` (`js/06:1-8`) treats it as added in 1970. Returned pieces are also counted. Home insight overstates "90+ days without selling".
- **INV-13 Weight shown to 0.01 g, stored to 0.001 g.** `fmtW` (`js/01:1044`) prints 4.567 g as "4.57g" on Inventory, tags and pickers. Jewellers weigh to the milligram; the bill maths uses the full value, so screen and scale disagree.
- **INV-14 Returned piece keeps the original HUID, then cannot be edited.** The refund row copies `huid` (`js/01:~2734`) while the sold original still holds it; `saveEditProd`'s duplicate check refuses the save ("HUID already used"). Workaround: clear the HUID.
- **INV-15 Movement history is capped and partly hidden.** `logStockMovement` keeps the last 5,000 entries (`js/01:776`); a busy shop loses older history. A deleted product's history has no screen (history opens from the product row only).
- **INV-16 `markReturnedSellable` has no role gate** (`js/02:595`); the button is hidden from read-only only. Minor, same class as INV-03.
- **INV-17 Edit fallback SKU uses the UUID.** `saveEditProd` builds `GLD-<uuid>` if the SKU box is cleared (`js/03:977`). Cosmetic.

## R37 and earlier reviews: confirm, fixed, new

- **R37 F01** (`exportSheetsData` ungated, Stock sheet carries cost): **still present** on `main` (`js/07-settings-plans.js:205`; the "Owner only" comment has no check). Inventory cost leaks through it.
- **R37 M1** barcode label popup has no viewport meta: **still present** (`js/01-sync-core.js:~2840`).
- **R37 M3** Stock Value eye button ~22x18 px: **still present** (`js/06-inventory-stock.js:322`).
- **R37 L5** Stock Add/Labels/Scan row wraps at 360 px: not re-checked (no screenshot taken in this audit).
- **25 Nov audit F-03** offline oversell: **still present** (INV-09). **R2-08** purchase cost basis includes GST: still as described (`js/09:798`), owner and CA to decide.
- R37's other findings (Girvi, financier, Day Book) are outside this module.
- **Already fixed and verified here:** duplicate SKU and HUID blocked on add and edit; negative and >10 kg gross, stone >= gross, net > gross, wastage outside 0-30% refused; failed saves roll back product, movement and audit line; staff cannot open Edit, Adjust or Delete; manager cannot delete; non-owner cost hidden and refused; sold-item edits do not touch bills (sale items carry their own weight, rate, making and cost snapshot); multi-piece sold-then-restored keeps its count (`_qtyBeforeSold`).
- **New in this audit:** INV-01 to INV-08, INV-10 to INV-17.

## Business logic defects
INV-01, INV-02, INV-04, INV-06, INV-07, INV-08, INV-10.

## Data integrity risks
- Multi-piece rows: weight, net and `_origQty` drift apart under manual adjust, edit, bill delete and refund (INV-04, 05, 06, 08).
- Sold or restored without a bill (INV-03); double sale in one bill or offline (INV-02, INV-09).
- Concurrency: whole-blob compare-and-swap means two devices cannot silently overwrite each other; the loser's change is discarded and reloaded. Safe, but a busy counter will see "change rolled back" toasts.
- Export and restore: `roundtrip` check passes (33 of 33 keys survive export, wipe, restore). Restore replaces the whole shop and trusts the file's product shape.

## Security risks
- INV-03 (status and qty changes by any non-read-only role, no server rule). With `ROLE_CHECK_MODE=log` every client gate here is bypassable from the browser console; that is the known F-01/F06 design limit, not new.
- R37 F01 (cost in Excel for non-owners) still open.
- Output escaping on the Inventory list and pickers uses `escHtml` and `jsAttrEsc`; `unescaped-ids` check clean.

## Missing tests
- Multi-piece sale with net < gross (INV-01); duplicate pid across rows (INV-02); staff `toggleStatus` refused, and Restore refused for a billed piece (INV-03); refund of qty > 1 (INV-04); `updQty` keeps net in step (INV-05); edit net on a lot then sell (INV-06); bill delete after manual qty raise (INV-08); tag price of a lot (INV-10); `createdAt` on new product (INV-12).
- Existing regression tests cover qty-1 deduction, partial lot sale weight, duplicate SKU/HUID, sold/restore count, and net pre-fill only for qty 1 (`tests/regression.test.js:3273`).

## Exact reproduction steps
All repro numbers above come from one Node script against the real app code through `tests/harness.js` (rates set to 22K 7,330, 18K 6,000, silver 95; `saveToCloud` stubbed to succeed). Run from the repo root with `TZ=Asia/Kolkata node <file>`:

```js
var H='./tests/harness.js';
function app(){ var a=require(H).loadApp(); a.saveToCloud=function(cb){cb&&cb(null);}; a.toast=function(){}; a.renderInv=function(){};a.renderDash=function(){};a.renderSaleItems=function(){};
 a.S.rates={g24:8000,g22:7330,g18:6000,g14:4670,sil:95}; return a; }
// R1 (INV-01)
var a=app(); a.S.products=[{id:'p1',name:'Payal lot',metal:'silver',purity:'925 Sterling',sku:'PB-1',qty:10,_origQty:10,weight:50,netWeight:45,unitWeight:5,unitNetWeight:4.5,status:'available'}];
a.UI.saleItems=[{pid:'',qty:1}]; a.UI.saleMode='stock'; a.onSP(0,'p1'); console.log(a.buildSaleObj().items[0].weight); // 0, expected 4.5
// R2 (INV-02): two rows {pid:'p2',qty:1} on a qty-1 product pass the per-row check in recordSale; deductSoldStock logs -1 twice
// R3 (INV-05)
a=app(); a.S.products=[{id:'p3',metal:'gold',purity:'22K',sku:'C',qty:10,weight:50,netWeight:45,unitWeight:5,unitNetWeight:4.5,status:'available'}];
a.updQty('p3',20); console.log(a.S.products[0].weight, a.S.products[0].netWeight); // 100 45
// R4 (INV-03)
a=app(); a.S.products=[{id:'p4',metal:'gold',purity:'22K',sku:'B',qty:1,weight:20,unitWeight:20,status:'available'}];
a.deductSoldStock([{pid:'p4',qty:1}],{id:'S4',invNo:'INV-4'}); a.SAAS.user={role:'staff'}; a.toggleStatus('p4');
console.log(a.S.products[0].status); // available, although bill INV-4 sold it
// R6 (INV-07)
console.log(a.getRate('gold','Gold Plated'), a.getRate('silver','800')); // 6000 95
// R7 (INV-06): lot of 4 (20/18 g), set netWeight=16, sell 1 -> netWeight 13.5 (edit lost)
// R8 (INV-08): qty-1 coin, updQty to 5, sell 5, delete bill -> qty 1
```
In the app, INV-01: Purchases > new bill, Silver, Total items 10, gross 50, net 45, tick "Add to sellable stock"; then New Sale, pick that item: the line reads "= 0.00g net gold".

## Recommended fixes (not implemented)
1. INV-01, INV-05, INV-06, INV-04, INV-10: one change set making every qty-changing path use per-piece fields (`unitWeight`, `unitNetWeight`) and derive both totals. One helper, used by `updQty`, `toggleStatus`, `saveEditProd`, refund, tag price and `onSP`.
2. INV-02: aggregate qty per product before the stock check; hide or merge already-picked items in the picker.
3. INV-03, INV-16: owner-only (or manager with reason) status changes; refuse Restore while a live bill references the piece; server rule for non-owner `status`/`qty` changes (needs Tanish's yes to deploy `store-proxy`).
4. INV-08: keep `_origQty` in step with manual adjustments, log the restock movement.
5. INV-07: owner decision on plated items and silver grades.
6. INV-09: re-check stock on offline replay (F-03 plan).
7. Lows as time allows; INV-11 (CSV stock import) is the sellability item worth planning.

## Files and functions reviewed
`js/02-ui-inactivity-modals.js` (stockGV/SV, renderInv, updQty, Adjust Stock, toggleStatus, markReturnedSellable, toggleAdd, addProduct, history modal, delProd, skuSearch, onSP, resolveSkuInput, deduction display, buildSaleObj, deductSoldStock, recordSale stock checks, replayOfflineSales); `js/03-billing-numbers.js` (deleteSale, _deleteSaleGo, editProd, saveEditProd); `js/01-sync-core.js` (duplicate checks, logStockMovement, productMovementHistory, getRate, mktVal, productMakingAmount, productUnitWeight, productExtrasProblem, getItemRate, refund return, openBarcodeLabels); `js/09-purchases.js` (pbSyncStockFromBill, pbCreateStockFromBill, individual create and sync); `js/06-inventory-stock.js` (getDeadStock, dashboard stock card, scan lookup); `js/05-auth-login.js` (importBackup, processBackupFile, dead-stock insight); `js/07-settings-plans.js` (exportCSV, exportSheetsData stock sheet); `js/00-config-state.js` (purity lists, categories); `supabase/functions/store-proxy/role-check.ts` (checkProducts); `tests/regression.test.js` (inventory tests); HANDOFF.md, `TO-CLAUDE-CODE-R37.md` and `R37-reviews/` (from Tanish's PC, read only), `audit-report/` A-C of 25 Nov (from Tanish's PC, read only).

## Unverified areas
- No `npm run test:e2e`: this cloud session cannot reach the backend or the test shop and has no test env file.
- No real phone, no screen screenshots in this audit; the UI was read in code, not clicked.
- Live server behaviour of `store-proxy` (role check in `log` mode) not observed; read in source only.
- Barcode printing, camera scan, real Excel and PDF output not run.
- Two-device concurrency and offline replay reasoned from code, not executed.
- Whether real shops hold multi-piece rows today (how often INV-01 bites) needs a read-only data check by Cowork.
- `check.bat` itself not run (Windows); its steps were run one by one on Linux.

## Test commands and actual results (Linux, `TZ=Asia/Kolkata`, 2 Dec 2026)
- `node --check js/*.js`: all 13 files ok.
- `node tests/regression.test.js`: 586 passed, 0 failed.
- `node tests/karigar-v2.test.js`: 344 passed, 0 failed.
- `node tests/karigar-ledger-client.test.js`: 91 passed, 0 failed.
- `node tests/edge-functions.test.js`: 94 passed, 0 failed (after `npm i -g sucrase`; the first run failed with "did not run. It needs `sucrase`").
- `node tests/role-check.test.mjs`: 50 passed, 0 failed.
- `node tests/sql-kg-ledger.test.mjs`, `node tests/sql-store-history.test.mjs`: all passed (after `npm ci`; first run failed with `ERR_MODULE_NOT_FOUND` for `@electric-sql/pglite`).
- `checks/`: scope, handlers, ids, loadorder, css, unescaped-ids, unquoted-args ran (lists only, known entries); making-basis ALL CHECKS PASSED; backup-check OK; roundtrip PASS 33/33.
- Repro script above: results R1-R9 as quoted in each finding.

## Final verdict

**CONDITIONALLY READY.**
- Trusted-shop pilot: safe if the shop keeps one row per physical piece and the owner alone handles stock status, or once INV-01 and INV-03 are fixed. Watch every bill's net-weight line until then.
- Commercial production: not safe yet. Fix INV-01 to INV-06 and INV-08 first, add the server rule for INV-03, and plan bulk import (INV-11).
