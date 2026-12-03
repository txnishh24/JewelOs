# Settings and shop configuration: module review

- **Date:** 2 Dec 2026
- **Code reviewed:** `main` at `cb80675` (batch78, APP_BUILD 78)
- **Type:** read-only audit. No app code changed, nothing deployed, no migration, no live data touched.
- **Reviewer:** Claude Code (cloud project thread)

## Plain-words summary (for Tanish)

- Settings is mostly well guarded. Owner-only buttons are hidden for other roles, and each owner-only action checks the role again when it runs. The server also checks roles for team changes and shop details.
- **One serious problem:** the Team list only shows staff that were invited **on this phone, in this login**. After you sign out and in again, or open another phone, the list shows only you. There is no screen that loads the real staff list from the server. So you **cannot remove a fired employee** unless you still have the phone and login where you invited them.
- **Two features promise things that do not happen:** "Email Digest — runs daily at 9am even when app is closed" sends nothing (the email is only kept on that phone). "Schedule Daily Alert" saves a time that nothing ever reads.
- **Old bills reprint with today's shop details.** Change the GSTIN or shop name and every old bill, and the GSTR-1 export for past months, shows the new details. A GST bill reprinted after the GSTIN is cleared is titled "Memo Bill" but still shows GST lines.
- **"Clear All Data" and "Restore Backup" leave other records behind** (Day Book closes, karigar records, real customers and purchases). After a clear, every closed day gets automatic correction entries the next time the Day Book opens.
- Server-side role checks are still in `log` mode (known since R29/R36), so every rule the server has for discounts and settings is advisory only.

**Verdict: CONDITIONALLY READY** for a trusted-shop pilot (one owner, one phone, no staff turnover). **NOT READY** for commercial production until S-1 (team list) and S-2/S-3 (false digest promises) are fixed.

---

## 1. Module scope and architecture

What "Settings" covers in the app (`#panel-settings`, `index.html` 3369-3632):

| Tab | Contents | Code |
|---|---|---|
| Shop | Shop profile (name, city, phone, GSTIN); discount limits | `renderSettings`, `saveShopProfile` (`js/05-auth-login.js` 1070, 1225); `saveDiscountCaps`, `fillDiscountCaps`, `discountCapPct` (`js/05` 742-791) |
| Automation | WhatsApp reminder rules and templates; daily digest; email digest | `renderSettingsAutomation`, `getWaRules`, `saveWaRules` (`js/06-inventory-stock.js` 1286-1530); `scheduleDailyDigest` (`js/06` 1630); `saveDigestEmail` (`js/05` 1039) |
| Analytics | CLV, profit trend, category growth, capital (owner only) | `renderSettingsAnalytics` (`js/06` 1679) |
| Team | Staff list, invite, remove; activity log | `sendStaffInvite`, `removeStaff` (`js/05` 825, 1250); auth-gateway `add-staff`, `remove-staff` |
| Audit | Audit trail and grouped activity log (owner only) | `renderAuditLog`, `renderActivityLogGrouped` (`js/08-girvi-viewmode.js` 1323, 1381) |
| Data | Demo data, Clear All Data, JSON backup and restore, CSV, Excel, PDF report, Repair Display | `loadDemoData`, `clearDemoData` (`js/06` 1000-1185); `buildBackupPayload`, `processBackupFile` (`js/05` 1300-1425); `exportCSV`, `exportAllExcel`, `showPdfReport` (`js/07-settings-plans.js`) |
| Account | Account card, change password, sign out, legal, dev tools | `changePassword` (`js/05` 380), `resetSaveLock` (`js/08` 1640), `cloudDiag` |

Related shop configuration outside the Settings panel, read where it affects this module: rates and `discCaps` in `S.rates`; `girviCfg` (Girvi extra interest, financiers, `js/04-orders-detail.js` 1749); GST behaviour driven by `SAAS.shop.gstin` (`shopCanChargeGST`, `js/02` 2260).

**Data flow**

- **Shop profile** lives in the server's `auth_store` `shops` blob, not in the shop JSON blob. Browser `saveShopProfile` -> `authGatewayCall('update-shop')` -> `auth-gateway/index.ts` 560 (owner or manager, `hasMarkup` check only) -> `mutateBlob('shops')`. The browser caches it in `localStorage` (`saasSetShops`). It is fetched from the server only at login (`js/05` 106).
- **Team roster** lives in `auth_store` `users`. Browser cache `saasGetUsers()` is written only at login (with the signed-in user alone, `js/05` 106) and after add/remove on the same device.
- **Discount caps, WhatsApp rules, Girvi config** live in the shop JSON blob (`S.rates.discCaps`, `S.waRules`, `S.girviCfg`), saved through `saveToCloud` -> `store-proxy` (compare-and-swap on `_v`). Non-owner saves pass through `role-check.ts`, which runs in `ROLE_CHECK_MODE=log` (logs, never refuses).
- **Digest email and digest time** live only in this device's `localStorage` (`shopScopedKey('jewelos_digest_email')`, `shopScopedKey('jewelos_digest_time')`).
- **Role gating:** staff and read-only never reach Settings (`switchTab` refuses, `js/02` 143-148; nav hidden, `js/05` 639-649). Manager reaches Settings but owner-only parts are hidden (`applyBackupButtonRole`, `js/05` 1059) and owner-only functions call `ownerGate()` first.

---

## 2. Findings

Severity: P0 catastrophic / cross-shop / critical money; P1 major operation broken or serious security hole; P2 important defect with workaround; P3 minor.

"Confirmed" means proven by code reading of an exact path, and where marked, by a local probe. Nothing here was run against the live backend.

### Critical (P0)

None found. No cross-shop exposure path was found in Settings: every auth-gateway route scopes to `session.shopId`, `remove-staff` refuses a user of another shop (`auth-gateway/index.ts` 659), and digest keys use `shopScopedKey`.

### High (P1)

#### S-1. The owner cannot see or remove staff after signing in again, or on a second phone. Confirmed.

- **Where:** `js/05-auth-login.js` 106 (`saasSetUsers([user])` at login), 1090 and `js/06-inventory-stock.js` 958 (team list read from `saasGetUsers()`), `auth-gateway/index.ts` 370-797 (routes: `login`, `signup`, `change-password`, `update-shop`, `add-staff`, `remove-staff`, `request-password-reset`, `reset-password`, `email-status`; there is no route that lists a shop's users).
- **What happens:** at login the device's user cache is overwritten with the signed-in user only. The Team tab builds its list from that cache. Staff added earlier, or added from another phone, are not shown, so there is no Remove button for them.
- **Repro (synthetic shop):** 1) Owner invites "Staff A" on phone 1; the list shows Staff A. 2) Owner signs out and signs in again (or opens phone 2). 3) Settings > Team shows only the owner, "You". 4) There is no way in the app to remove Staff A. Staff A's login keeps working.
- **Why it matters:** in a jewellery shop, removing a dismissed employee's access the same day is a security need. Today it depends on the owner still holding the original phone and login.
- **Also:** there is no way to change a staff member's role (for example demote a manager); only add and remove exist.
- **Fix (not implemented):** add an owner-only `list-staff` route to auth-gateway (sanitised users of `session.shopId`, no hashes or salts) and call it when the Team tab opens. Optional `change-role` route. Needs an auth-gateway deploy, so Tanish's word.

### Medium (P2)

#### S-2. "Email Digest (Automated): runs daily at 9am even when app is closed" sends nothing. Confirmed.

- **Where:** `index.html` (Automation tab, "Email Digest" card), `js/05-auth-login.js` 1039-1045.
- The email is stored only in this phone's `localStorage`. No server code reads it: `grep digest supabase/` finds only a SHA-256 helper. The card's small print says "Contact support to turn on", but its title promises an automatic daily email.
- **Fix:** relabel as "Coming soon" or remove the card until a server job exists. Do not sell it.

#### S-3. "Schedule Daily Alert" schedules nothing. Confirmed.

- **Where:** `js/06-inventory-stock.js` 1630-1640.
- It saves `jewelos_digest_time` and shows "Daily digest reminder set for 09:00". Nothing in the code reads that key (`grep jewelos_digest_time js/` finds only this function). There is no timer or notification. Any text is accepted as a time ("abc"). The button label resets on the next render.
- **Fix:** remove the button, or label it honestly ("Open Today's Digest any time").

#### S-4. Old bills and past GST exports use today's shop name, phone, city and GSTIN. Confirmed.

- **Where:** `buildInvoiceHTML` `js/02-ui-inactivity-modals.js` 2326-2338 and 2439; `calcSaleGSTBreakdown` `js/01-sync-core.js` 2365-2368; `_doGSTR1Export` `js/03-billing-numbers.js` 1140.
- A sale stores no snapshot of the seller's details. Effects:
  - Reprint of a bill made before a GSTIN change prints the new GSTIN.
  - IGST versus CGST+SGST is decided from the current shop GSTIN's state code, so a corrected or changed GSTIN can flip the tax split on old bills.
  - If the GSTIN is cleared, an old GST bill reprints with GST lines (because `sale.gst > 0`) but titled "Memo Bill" without a GSTIN (because `_taxInvoice` needs a valid current GSTIN).
  - GSTR-1 export for a past month carries the current GSTIN.
- **Business impact:** a reprinted tax invoice must match the original. This matters for a GST audit and a customer dispute.
- **Fix:** store `sellerName`, `sellerGstin`, `sellerPhone`, `sellerCity` on each sale at save time (like `costSnap`), read those when present, fall back to current details for old bills.

#### S-5. Shop profile changes do not reach other logged-in phones until they sign in again. Confirmed.

- **Where:** shop details come from the server only at login (`js/05` 106); `saasBootCheck` restores the cached shop (`js/05` 1529-1531). No refresh call exists (see route list in S-1).
- **Effect:** owner fixes the GSTIN on phone 1; phone 2 keeps printing bills with the old GSTIN and keeps treating the shop as non-GST (or GST) until its session ends (token life up to 6 h, then re-login).
- **Fix:** return the shop record with the store load (`store-proxy`) or add a small `me` route, and refresh `SAAS.shop` on each cloud load.

#### S-6. "Clear All Data" leaves Day Book closes and other records behind; the next Day Book open then writes correction entries for every closed day. Confirmed by code reading.

- **Where:** `clearDemoData` `js/06-inventory-stock.js` 1144-1185; `dbSweepRestatements` `js/10-daybook.js` 880-897 (called on Day Book open, line 1016).
- Clear removes products, sales, orders, girvi and stock movements, and only `demo-` customers, purchases, suppliers and financiers. It keeps `dayBook` (entries and closes), all karigar records, real customers, real purchases and suppliers, `auditLog`, `activityLog`.
- Each closed day stores `autoIn`/`autoOut`. With the sales gone, the derived totals change, so the sweep posts an `adjust` entry for every closed day and logs "N day(s) restated".
- The button is labelled "Clear All Data" and the card says "wipe everything and start over"; the typed-DELETE prompt is narrower ("ALL products, sales, orders and girvi records"). The label oversells what is cleared.
- Purchases kept after a clear still hold `stockProductIds` pointing to deleted products (they are filtered out where read, `js/09` 1408, so no crash found).
- **Good:** owner only, typed DELETE, backup downloads first, failed save puts everything back, invoice numbers are never reused (`nextInvNo` and `voidedInvNos` kept; invoice numbers come from the server counter).
- **Fix:** decide what "clear" means. Either clear the Day Book and karigar data too (true reset, for test shops), or restrict the button to shops whose records are all `demo-` (its real purpose), and rename it "Remove sample data".

#### S-7. Restore can leave a half-applied mix in memory, which the next save writes to the cloud. Confirmed by local probe.

- **Where:** `processBackupFile` `js/05-auth-login.js` 1374-1425.
- Each list is assigned to `S` one by one, then `normaliseData()` runs. If the file has a wrong shape (for example `sales` is an object, not a list), `normaliseData` throws after `S` is already changed. The catch shows "Could not read backup file" but does not put the old data back.
- **Probe (local harness, synthetic data):** `S.products=[{id:"x",name:"From backup"}]; S.sales={}; normaliseData()` -> throws `(S.sales || []).forEach is not a function`; `S.products` afterwards is `["From backup"]`. Any later save (a bill, a rate change) then sends that mixed state to the cloud.
- Related, by design but risky: keys missing from the file keep current data (`if(d.x)`), so an older backup mixes old sales with current Day Book closes, purchases and karigar records. `parsed.shopId` is never compared with the current shop, so a backup from another shop restores without a warning.
- **Fix:** validate every key is an array/object of the right type before touching `S`; snapshot `S` and roll back on any throw; warn (owner confirms) when `shopId` differs.

#### S-8. Audit and activity logs can be rewritten by any role that can save. Confirmed by code reading.

- **Where:** `saasActivityLog` `js/05` 691 (comment says "Immutable append-only"); `role-check.ts` has no rule for `activityLog` or `auditLog` (only a lookup at 278 for edit approval), and `SHRINK_LISTS` (line 28) does not include them.
- A manager or staff session can send a blob with log entries edited or removed. Even with `enforce` on, the server would accept it. Exploiting this needs a hand-made request, not the normal UI.
- **Fix:** in `role-check.ts`, for non-owners require `next.auditLog`/`next.activityLog` to start with the current entries unchanged (append only). Batch it with the R36 queue.

#### S-9. Settings role rules on the server are advisory only. Already known (R29/R36), still open.

- `role-check.ts` 387 refuses a non-owner change to `rates.discCaps`, and rates are owner-only (389-399). `index.ts` 392-400 only refuses when `ROLE_CHECK_MODE=enforce`; it is `log`. So the discount limit a jeweller sets in Settings is enforced by the browser only.
- `girviCfg` (Girvi extra interest after 1 year, applied to existing loans, `js/04` 1749) and `waRules` have no server rule at all; the client gate `girviSetCfg` is owner-only.
- Not a new finding; listed so the Settings scorecard is honest. Tracked in `docs/R36-FIX-QUEUE.md`.

### Low (P3)

- **S-10. Excel export button shown to managers, then refused.** `index.html` "Export everything (Excel)" is not in the `applyBackupButtonRole` hide list (`js/05` 1062) but `exportAllExcel` starts with `ownerGate()` (`js/07` 299). Hide it for non-owners. Managers can still export the sales CSV with every customer name and phone (`exportCSV`, `js/07` 108); that is a policy choice, worth a sentence in the staff guide.
- **S-11. Dead Razorpay key code.** `saveRazorpayKey` and the reader in `renderSettings` (`js/05` 1048-1054, 1154-1157, 957) use an element `#set-rzp-key` that does not exist (ids check flags it) and an unscoped `localStorage` key. Billing is outside the app (closed decision, 9 Sep). Remove.
- **S-12. GSTIN check accepts state codes 00 and 39.** `isValidGSTIN` regex `^[0-3][0-9]` (`js/01` 1005). Real codes are 01-38 (and 97/99 special). The checksum still applies, so a typo is still caught most of the time. By code reading only.
- **S-13. Server does not validate shop fields.** `update-shop` (`auth-gateway/index.ts` 571-574) checks only for markup. GSTIN format, phone format and length are client checks. A hand-made request can store a 10 KB shop name or an invalid GSTIN that then prints on bills.
- **S-14. Shop profile save logs an activity entry that is not saved until the next blob save.** `saveShopProfile` calls `saasActivityLog` (`js/05` 1242) but no `saveToCloud`. Lost if the app closes first.
- **S-15. Invite shows the temporary password in `alert()`.** `js/05` 851. It cannot be copied on many phones and vanishes on tap. A small sheet with a Copy button would help. The password is never stored in plaintext (good).
- **S-16. `resetSaveLock` (dev-only button) clears the save lock while a save may still be running.** `js/08` 1640. The server's compare-and-swap on `_v` protects data, so the effect is a conflict message, not a loss. Keep it dev-only.

---

## 3. Business logic defects (jewellery-specific)

- Tax invoices are not immutable with respect to seller details (S-4). In India a reprint must match the original GST invoice.
- Discount limits are per role, as a percent of the pre-discount subtotal, and Edit Bill does not re-refuse an unchanged old discount (`discountProblem`, `js/05` 750-769). Logic reads correct. Probe: defaults staff 5 %, manager 15 %, owner unlimited.
- The Girvi "extra interest after 1 year" switch applies to existing loans retroactively ("on the whole loan from day 1", `js/04` 1744). That is the stated design (F1, 20 Nov), but it changes the money owed on loans already running. Make sure the jeweller understands that before switching it on; consider dating the switch and applying it only to loans started after.

## 4. Data integrity risks

- Clear All leaves Day Book closes that no longer match (S-6).
- Restore can half-apply (S-7) and mixes old and current data when keys are missing.
- Team roster on the device is a partial cache, not the truth (S-1).

## 5. Security risks

- Fired staff cannot be removed from a fresh login (S-1). This is the most important security item in the module.
- Audit and activity logs are not tamper-proof for non-owner saves (S-8).
- Server role rules in `log` mode (S-9).
- Good: owner-only checks are at the top of each function (`ownerGate()`), not only on hidden buttons; `add-staff`/`remove-staff` re-check the actor inside the compare-and-swap; `owner` cannot be granted by invite; read-only accounts cannot write at all (`store-proxy/index.ts` 148 `CAN_WRITE`); the backup carries no team roster or credentials (regression test 4099); all rendered strings go through `escHtml`/`jsAttrEsc` (unescaped-ids check: none).

## 6. Missing tests

- No test that the Team list comes from the server after re-login (would have caught S-1).
- No test that a reprint of an old GST bill keeps the original seller GSTIN (S-4).
- No test of `processBackupFile` with a malformed file (S-7), or with a missing key.
- No test of Clear All followed by a Day Book open on a shop with a closed day (S-6).
- No role-check test that a non-owner cannot shrink or edit `auditLog` / `activityLog` (S-8).
- Digest features have no test because they have no behaviour (S-2, S-3).
- Existing coverage that does apply: backup/restore key symmetry (`checks/backup-check.js`, `checks/roundtrip.js`), discount caps and role gates in `tests/regression.test.js` and `tests/role-check.test.mjs`, update-shop roles in `tests/edge-functions.test.js` (line 510).

## 7. Recommended fix order (not implemented)

1. S-1 `list-staff` route plus Team tab refresh (auth-gateway deploy, needs Tanish's word).
2. S-2, S-3: hide or relabel the two digest promises (client only, small).
3. S-4: seller snapshot on new sales; S-5 refresh shop on load.
4. S-7: validate and roll back on restore; S-6 decide what Clear All means.
5. S-8: append-only logs, with the R36 role-check queue.
6. P3 items in one tidy-up batch.

## 8. Earlier reviews: confirmed, fixed, new

- **R37 (`TO-CLAUDE-CODE-R37.md`):** not found. It is not in this repository (any branch searched by name), not in `docs/`, and not in the project's shared files. Its findings could not be compared. If Tanish has the file, put it in the repo and this section can be completed.
- **R36 fix queue (`docs/R36-FIX-QUEUE.md`), items that touch Settings:**
  - Discount caps protected server-side (`role-check.ts` 387): code present. **Still not enforced** (`ROLE_CHECK_MODE=log`). Confirmed still open (S-9).
  - F5 "say in the Settings note for shops that costs are not protected": **not done.** No such note exists in the Settings panel.
  - Section C "missing `rates` on a stored blob refuses every non-owner save": not re-tested here (needs live data, Cowork's item G2).
- **Earlier HANDOFF items that are fixed (confirmed in current code):** Settings tab highlight by `data-tab`, not position (`js/06` 916-927); owner-only Team/Audit/Analytics tabs (R26, R30 B1); "You" label only on own row (R30 B1); PDF report owner-only (R30 B4); typed DELETE plus backup before Clear All (R26/R28); demo data refused on a shop with real records (R27/R28); cost field hidden for non-owners (R34 H).
- **New in this review:** S-1 to S-8, S-10 to S-16.

## 9. Files and functions reviewed

- `index.html` 3369-3632 (Settings panel)
- `js/05-auth-login.js`: `saasSetSession`, `saasGetSession`, `changePassword`, role helpers (716-740), `discountCapPct`, `discountProblem`, `saveDiscountCaps`, `fillDiscountCaps`, `guardWrite`, `openInviteStaff`, `sendStaffInvite`, `saveDigestEmail`, `saveRazorpayKey`, `applyBackupButtonRole`, `renderSettings`, `saveShopProfile`, `removeStaff`, `exportFullBackup`, `buildBackupPayload`, `downloadBackupFile`, `importBackup`, `processBackupFile`, `saasBootCheck`, staff nav hiding (639-660)
- `js/06-inventory-stock.js`: `showSettingsTab`, `renderSettings` wrapper, `loadDemoData`, `clearDemoData`, `_clearBusy`, WhatsApp rules, `renderSettingsAutomation`, `scheduleDailyDigest`, `renderSettingsAnalytics`
- `js/07-settings-plans.js`: `showPdfReport`, `exportCSV`, `exportSheetsData`, `exportAllExcel`
- `js/08-girvi-viewmode.js`: `resetSaveLock`
- `js/01-sync-core.js`: `repairAndReload`, `normPhone10`, `isValidGSTIN`, `calcSaleGSTBreakdown`
- `js/02-ui-inactivity-modals.js`: `switchTab` staff block, `shopCanChargeGST`, `buildInvoiceHTML` (header part)
- `js/03-billing-numbers.js`: `_doGSTR1Export` (header part)
- `js/04-orders-detail.js`: `girviSetCfg`, `normaliseData` (entry), `saasGetUsers`/`saasSetUsers`
- `js/09-purchases.js`: product creation from bills (product id is a UUID), linked-product lookup
- `js/10-daybook.js`: `dbSweepRestatements`
- `supabase/functions/auth-gateway/index.ts`: routes `update-shop`, `add-staff`, `remove-staff`, route list
- `supabase/functions/store-proxy/role-check.ts`: `PROTECTED_KEYS`, `SHRINK_LISTS`, rates and `discCaps` rules; `store-proxy/index.ts` role sets and `ROLE_CHECK_MODE`

## 10. Unverified areas

- Nothing was run against the live backend or the E2E shop `77c4aefe`; `npm run test:e2e` was not run (this cloud session cannot reach the backend and has no test env file).
- S-1 and S-5 are proven from code and the route list, not by logging in on two real devices.
- No phone-width check of the Settings panel at 360 px and 390 px was done in this audit.
- `TO-CLAUDE-CODE-R37.md` was not available (section 8).
- Live data questions (shops with no `rates`, text cost values) were not checked; that needs Cowork's read-only database access.
- The auth-gateway `login` route was read only for what it returns to Settings, not audited in full (separate module).
- S-12 (GSTIN state codes) by code reading only.

## 11. Test commands and actual results

Run on Linux in the cloud session, `TZ=Asia/Kolkata`, on clean `main` `cb80675`. `check.bat` itself is Windows-only, so its steps were run one by one.

| Command | Result |
|---|---|
| `node --check js/*.js` (13 files) | all ok |
| `node tests/regression.test.js` | 586 passed, 0 failed |
| `node tests/karigar-v2.test.js` | 344 passed, 0 failed |
| `node tests/karigar-ledger-client.test.js` | 91 passed, 0 failed |
| `node tests/edge-functions.test.js` (with `SUCRASE_PATH` set to a scratch install of `sucrase`) | 94 passed, 0 failed |
| `node tests/sql-kg-ledger.test.mjs` | all passed |
| `node tests/sql-store-history.test.mjs` | all passed |
| `node tests/role-check.test.mjs` | 50 passed, 0 failed (1131 replay flows, 2543 fuzz operations) |
| `checks/scope.js`, `handlers.js`, `css.js`, `ids.js`, `loadorder.js`, `unescaped-ids.js` | exit 0; only known hits; `ids.js` lists `#set-rzp-key` (S-11) |
| `checks/backup-check.js` | OK, every frequently used shop state key is in the backup |
| `checks/roundtrip.js` | PASS, all 33 shop-data keys survived export, wipe, restore |
| `checks/making-basis.js` | ALL CHECKS PASSED |
| `checks/unquoted-args.js` | 30 sites listed for review (unchanged report type) |
| Local probe (`tests/harness.js`, synthetic data): `normaliseData()` with `S.sales={}` | throws `(S.sales || []).forEach is not a function` after `S.products` was replaced (S-7) |
| Local probe: `discountCapPct` with empty `S.rates` | staff 5, manager 15, owner null (no limit) |
| `npm run test:e2e` | NOT RUN (no backend access, no test env file) |

---

## Final verdict: CONDITIONALLY READY

- **Trusted-shop pilot:** safe, if the shop has one owner phone and no staff turnover during the pilot, and nobody is told the email digest works. Fix S-2 and S-3 wording before the demo; they are the kind of promise a jeweller remembers.
- **Commercial production:** not yet. S-1 (no way to remove staff from a fresh login) is a security gap in exactly the moment that matters, and S-4 (old tax invoices change when shop details change) is a GST compliance risk. Both need fixing, plus `ROLE_CHECK_MODE=enforce` per the R36 queue.
