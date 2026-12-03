# JewelOS module review: Data backup and restore

- Reviewed: `main` at `cb80675` (batch78 build number, merged PR #11), 2 to 3 Dec 2026.
- Type: read-only audit. No app code changed, nothing deployed, no migration, no live data touched.
- Environment: cloud container. No access to the live Supabase project, the e2e shop or Tanish's PC.
- Branch `claude/phase0-remediation` (unreleased restore tool, migrations 016/017) is **not on GitHub**, so it was not reviewed. Main is treated as live.

## Plain-words summary (for Tanish)

- **Verdict: NOT READY** for commercial production. **Conditionally ready** for one trusted pilot shop, once the daily server backup actually runs and one restore has been rehearsed.
- The in-app JSON backup itself is good: it saves every shop list, and a clean backup restores cleanly. The tests prove this.
- The biggest gap is not code. **No off-site daily backup is running today.** The Supabase Free plan keeps no backups. The server keeps only about one day of old copies. If a bad save is noticed after a day, the data is gone.
- The restore button trusts the file too much. A broken file, a file from another shop, or a very old file is accepted and saved over the live shop. A malformed file can save broken data to the cloud.
- A restore quietly loses things: the activity log is cut to 100 lines, and old gold rates come back with no warning.
- If another phone saved at the same moment, the restore is thrown away, but the message says "Restored locally".
- The written manual restore (SQL) breaks on names with an apostrophe, and nobody has ever practised it.

## Executive verdict

| Area | State |
|---|---|
| Export completeness (in-app JSON) | Good. 34 keys, symmetric with restore, enforced by `checks/backup-check.js`, proven by `checks/roundtrip.js` |
| Restore of a clean, current backup | Works (roundtrip PASS) |
| Restore input validation | Weak. Prefix check only (P2) |
| Server-side safety net (`store_history`) | Present, about 24 h deep (P1 together with the item below) |
| Off-site daily backup (`tools/backup-store.js`) | Built and tested, **not running** (postponed by Tanish on 22 Oct) |
| Manual disaster restore | Documented, never rehearsed, SQL recipe fragile (P2) |
| Automated tests of restore failure paths | None |

## Module scope and architecture

- **Storage model.** Each shop is one JSON blob in `public.store`, written only through `store-proxy` PUT, then `store_cas_write` (compare-and-swap on `_v`).
- **In-app backup.** Settings, then Data, then `⬇ JSON Backup` calls `exportFullBackup()` (`js/05-auth-login.js:1283`), then `buildBackupPayload()` (`:1291`), then `downloadBackupFile()` (`:1359`). Owner only (client check). The file is downloaded to the device.
- **In-app restore.** `⬆ Restore Backup` calls `importBackup()` (`:1370`), then `processBackupFile()` (`:1375`). Steps: confirm, then `FileReader`, then the prefix check (`:1384`), then key-by-key assignment into `S`, then `normaliseData()` (`:1429`), then `saveToCloud()`.
- **Clear All Data.** `clearDemoData()` (`js/06-inventory-stock.js:1144`): the owner types DELETE, a backup downloads first, invoice numbers are not reset.
- **Server history.** Migration 013, replaced by 014 (`supabase/migrations/014_history_anchor_and_accrual_owner_only.sql`). Before an update, the trigger copies the old blob if no copy exists from the last 6 h, or if `sales`/`girvi`/`products`/`customers` shrank by more than 20% (only lists with 5 or more records). It keeps the newest 3 copies plus the oldest copy from the last 24 h.
- **Manual-edit guard.** Migration 007 bumps `_v` and `_saveId` on any SQL edit, so open phones reload after a manual restore.
- **Off-site backup tool.** `tools/backup-store.js`. It reads every `public.store` row with the service-role key (env var `SUPABASE_SERVICE_KEY`) and writes `store-YYYY-MM-DD-HHMM.json`. Read-only. Setup is in `docs/BACKUP-SETUP.md`.
- **Device-only state** (not in the blob, so never in any backup). These are in `localStorage` under `shopScopedKey()`: the offline sale outbox, the reserved invoice-number pool, the karigar outbox, the PIN lock, the digest email and time, and the onboarding flag. The outbox replays into the cloud on the next load (`replayOfflineSales`, `js/02-ui-inactivity-modals.js:1821`). All of this is acceptable.

## Earlier reviews: confirmed, fixed or new

`TO-CLAUDE-CODE-R37.md` is **not in the repository**, on `main` or any GitHub branch. A code search for "R37" found nothing. Because of this, R37 findings could not be compared. Earlier reviews that cover this module:

| Earlier finding | Source | Status now |
|---|---|---|
| Backup left out purchases, suppliers and stock history, so a restore wiped them | v9 fix, 8 Sep | **Fixed.** All 34 keys round-trip (tests below) |
| Restore trusts the file completely (finding 10) | `docs/SECURITY-REVIEW-2026-09-14.md:272` | **Still open, confirmed and wider.** See F2. Wrong types are saved to the cloud, not only hostile text |
| File name written unescaped into the activity log (finding 10, second half) | same | **Fixed.** The log note goes through `escHtml()` (`js/05-auth-login.js:1112`) |
| No history of `store` writes (finding 4) | security review, 22 Oct audit | **Fixed** by migrations 013 and 014 (014 applied live on 8 Nov, per the archived HANDOFF). Its depth is limited: see F1 |
| Staff could push the good copy out of history with junk saves | 7 Nov audit | **Fixed** by the 014 anchor (24 h) |
| Daily off-site backup not running | HANDOFF "WAITING", 22 Oct | **Still open.** Accepted by Tanish until launch day. Escalated here because selling-readiness is now the goal |

Everything else below is **new**.

## Critical findings (P0)

None confirmed. No path was found that leaks one shop's data to another shop. Tenant isolation holds: `store-proxy` takes the shop from the session token, never from the backup file.

## High findings (P1)

### F1. No working off-site backup; the server safety net is about 24 hours deep
- **Evidence.** HANDOFF.md:39 says the backup is "deliberately postponed to the last day of launch". `tools/backup-store.js` exists and its test passes, but nothing schedules it. Migration 014 header: "a bad save must be noticed within a day". The Supabase Free plan has no point-in-time recovery (per the comments in `tools/backup-store.js` and `docs/BACKUP-SETUP.md`).
- **Failure scenario.** A shop's bills or loans are wrongly overwritten. This can happen through a client bug, a bad restore (F2 to F5), a careless owner, or a role-check bypass while `ROLE_CHECK_MODE=log`. Nobody notices for 2 days. All `store_history` copies by then are after the damage. There is no other copy. Girvi, credit and GST records are lost for good.
- **Shrink rule gaps.** The shrink rule only watches `sales`, `girvi`, `products` and `customers`. Wiping `dayBook`, `purchases`, `orders`, `karigar*` or `stockMovements`, or changing amounts without removing records, is caught only by the 6-hour rule.
- **The off-site tool has its own limits.** It runs only on Tanish's Windows PC. It writes every shop's customer PII to one unencrypted file on that same PC, with no second location. It needs the service-role key, which is being retired at the end of 2026 (PR 6). Whether it works with a new-style secret key (`apikey` plus `Authorization: Bearer`) was **not verified**.
- **Fix (not implemented).** Turn on the scheduled `backup-store.js` before the first real shop bills. Copy each file to a second place (for example an encrypted cloud drive). Re-test it after the key change. Consider the Supabase paid plan (daily backups plus PITR) as the real fix. Do one restore rehearsal on a throwaway row.

## Medium findings (P2)

### F2. Restore accepts malformed or foreign files and saves them to the cloud
- **Where.** `js/05-auth-login.js:1384`: the only check is `version.startsWith('jewelos')`. Each list is then assigned if truthy (`:1394-1428`), with no type check and no `shopId` check. The file carries `shopId` (`:1317`), but nothing reads it.
- **Proven with synthetic data** (probe on the real code, see "Test commands"):
  - A file from shop B restored into shop A replaces A's products and saves. Toast: "✅ Data restored and synced!" (P2 probe).
  - `version: "jewelos-anything"` is accepted (P9).
  - `orders: "oops"`, `rates: "oops"` and `karigars: "oops"` are accepted, `normaliseData()` does not throw, and `saveToCloud()` is called. Its guard (`js/01-sync-core.js:277`) checks only `products`, `sales` and `girvi`. So a string ends up in the cloud blob where the app expects a list (P10).
- **Failure scenario.** The owner restores a file that was edited by hand, cut short in WhatsApp transfer, or came from another shop. The shop's live data is replaced. With a wrong type, every phone loads a broken blob. Which screens then crash was **not verified**. Recovery needs Tanish and SQL within about 24 h (F1).
- **Fix.** Check that `parsed.shopId` matches `SAAS.shop.id`. If it does not, show a second, explicit confirmation naming both shops. Check every list key with `Array.isArray` and every object key for the right type before touching `S`. Reject unknown versions.

### F3. A restore that fails halfway leaves mixed data in memory, which the next save can push
- **Where.** The assignments into `S` (`:1394-1428`) happen before `normaliseData()` (`:1429`). An exception inside `normaliseData` is caught (`:1435`), shows "Could not read backup file", and does nothing to undo the change.
- **Proven.** A file with valid `products` but `customers: "oops"` left `S.products` replaced with the file's list and `S.customers` as a string, with no save (P10 customers). A file with `products: "oops"` left `S.products` as a string (P4). In that case every later save fails with `Invalid state` until reload.
- **Failure scenario.** The owner sees "Could not read backup file", assumes nothing changed, and keeps billing. The next save sends the half-restored products and lists to the cloud. The array guard passes because `products`, `sales` and `girvi` are arrays. The push itself is inferred from `saveToCloud`'s guard and was **not run end to end**.
- **Fix.** Build the restored state in a copy, normalise and validate the copy, then swap it into `S` in one step. Otherwise reload from the cloud on any error.

### F4. A version conflict during restore throws the restore away but says "Restored locally"
- **Where.** On a real conflict, `saveToCloud` calls `loadFromCloud` (`js/01-sync-core.js:581-593`), which replaces `S` with the cloud copy. The restore callback then shows `⚠ Restored locally — cloud sync failed` (`js/05-auth-login.js:1433`).
- **Failure scenario.** A staff phone saves a bill while the owner restores. The owner reads "Restored locally" and believes the backup is in place. It is not, on this phone or in the cloud. This was confirmed by code reading. The probe (P7) confirms the message text only.
- **Fix.** Handle `err.message === 'version-conflict'` on its own: "Not restored: another phone saved at the same time. Try again."

### F5. A restore cuts the audit trail to 100 entries and erases everything logged since the backup
- **Where.** The export keeps only `.slice(0,100)` of `activityLog`, `auditLog` and `purchaseAuditLog` (`js/05-auth-login.js:1344-1346`). The cloud copy holds the full log. The restore replaces it (`:1419-1421`).
- **Proven.** 250 activity entries became 100 in the file, then 101 after the restore (100 plus the "restored" note). 180 audit entries became 100 (P1 probe). `checks/roundtrip.js` misses this because its sample log has 1 entry.
- **Impact.** After any restore, who edited which bill, discount or rate is gone for the period before the newest 100 entries, and for everything since the backup. This is a weak point for GST and dispute evidence.
- **Fix.** Export the full logs, which are already bounded in the blob. On restore, merge the logs (current plus file, de-duplicated) instead of replacing them.

### F6. Restoring an older backup silently brings back old gold and silver rates
- **Where.** `if(d.rates) S.rates = d.rates;` (`:1412`). Nothing checks `rates.setAt` against today, and no screen asks for today's rate after a restore (`grep setAt` shows only the first-run gate, `js/02-ui-inactivity-modals.js:272-295`).
- **Failure scenario.** The owner restores last week's file. The next bills price gold at last week's rate until someone notices. Historic bills are safe, because each sale locks its own rate. Confirmed by code reading.
- **Fix.** Keep the current rates on restore, or open the rate screen straight after a restore.

### F7. The manual disaster restore is untested and its SQL recipe breaks on common data
- **Where.** `tools/backup-store.js:27-33` says to paste the blob into `set data = '<...>'::jsonb`. Any customer or item name with an apostrophe (for example D'Souza) ends the SQL string early, so the statement fails, or with bad luck runs wrong. A shop blob of 0.5 to 3 MB is also hard to paste into the SQL editor. The `store_history` recipe in the migration 013 header is sound.
- **No restore tool on main.** The restore tool reported on `claude/phase0-remediation` is not on GitHub and was not reviewed. No HANDOFF entry records a restore rehearsal.
- **Fix.** Ship a small restore script (Tanish's yes is needed for a new tool) that uses a parameterised update and a dry-run diff. Rehearse it once on a scratch row.

## Low findings (P3)

- **F8. Old-format files mix old and current data.** A key missing from the file keeps the current value (`if(d.x)`). Proven: a `jewelos-v8` file with only products and sales put back old stock (qty 1, available) but kept the current purchases and today's Day Book entries (P3 probe). A v9 file with `dayBook: null` does the same for the Day Book. The result is stock and cash books that do not agree. Fix: list the keys a restore will replace, and clear or warn about the missing ones.
- **F9. Bill numbers freed by an old restore can be typed again.** After an older file is restored, the newer bills are gone. `invNoInUse('INV-004')` became `false` (P6), so a typed manual number can reuse a number already given to a customer. Server-issued numbers are safe because the counter lives on the server. Fix: after a restore, add the numbers of dropped bills to `voidedInvNos`, or check against the server counter.
- **F10. No safety copy and no preview before a restore.** Clear All Data downloads a backup first. A restore does not. The confirm screen does not show the file's shop, date or record counts against the current ones. Fix: download a backup of the current state first, then show a short "file versus now" summary.
- **F11. Backup files are plain JSON with all customer PII and loan details.** They land in the phone's Downloads folder or on Tanish's PC, unencrypted. Tell owners where the file goes and that it is sensitive. Encrypting it is optional.
- **F12. A manager can export every sale with customer name and phone as CSV.** The Data tab is visible to managers (`index.html:3378`, `exportCSV()` `js/07-settings-plans.js:108`, which hides only the profit column). This may be intended. It is noted for the Customers review.
- **F13. `backup-store.js` checks only the row count and ids after writing, not the content.** No pagination either. This is fine under 1,000 shops.

## Business logic defects

F6 (old gold rate comes back), F8 (stock and cash books disagree after a partial restore), F9 (possible duplicate GST invoice number), F5 (lost audit trail for disputes).

## Data integrity risks

F1 (no off-site copy, about 24 h server history), F2 (wrong types saved to the cloud), F3 (half-restored memory), F4 (a restore silently not applied).

## Security risks

- F2, a file from another shop or a crafted file (the owner must choose to restore it, so the risk is low). Text inside it is still the subject of security-review finding 2 (escaping), which this review did not re-audit.
- F11 and F12, PII in exports.
- `processBackupFile` and `importBackup` are owner-gated only on the client (`ownerGate()`). The server does not check owner writes, and checks manager and staff writes only in `log` mode. A non-owner who crafts a PUT can already overwrite the blob, which is a known R29 item and not specific to restore.

## Missing tests

1. Restore of a file with wrong types: it must refuse and change nothing (F2, F3).
2. Restore of a file from another `shopId` (F2).
3. Restore during a version conflict: the message and the state (F4).
4. A roundtrip with more than 100 log entries (F5). `checks/roundtrip.js` uses one.
5. Restore of an older file: the rates, invoice numbers and missing keys (F6, F8, F9).
6. No e2e spec clicks Backup or Restore. `tests/e2e/edit-bill-reports-newsale.spec.js` only mentions the words.
7. No rehearsal of `backup-store.js` output being restored into a scratch database row.

## Exact reproduction steps (synthetic, local)

1. Run `node /tmp/claude-0/-home-user/20c5456f-762e-506d-92cc-0e6f01079156/scratchpad/probe.js` from the repo with `TZ=Asia/Kolkata`. This file is not committed. The steps it runs are below so anyone can repeat them with `tests/harness.js`.
2. `loadApp()`. Set `SAAS.user.role='owner'`. Stub `safeConfirm` to accept, `saveToCloud` to record calls, and `FileReader` to return the given text.
3. Call `processBackupFile({files:[{name:'b.json'}]})` with these files:
   - `{version:'jewelos-v9', data:{products:[{id:'new'}], sales:[], girvi:[], orders:'oops'}}`. Result: accepted, saved, `S.orders` is a string (F2).
   - The same file with `customers:'oops'` instead. Result: the "Could not read" toast, but `S.products` is now `[{id:'new'}]` (F3).
   - An export made after 250 activity entries, restored again. Result: 101 entries (F5).
   - An export from a `SAAS.shop.id` of `shopB`, restored into `shopA`. Result: replaced and saved (F2).

## Recommended fixes (not implemented)

Priority order for selling-readiness:
1. F1: schedule `backup-store.js` and keep a second copy. Rehearse one restore. This is Tanish's operational step, not code.
2. F2 and F3: validate into a copy, check `shopId`, swap in one step. One `js/05` change plus tests.
3. F4, F5 and F6: the conflict message, log merge, and keeping current rates. Small `js/05` changes.
4. F7: a parameterised restore tool. Needs Tanish's yes for a new tool, or review the phase0 tool once it is pushed.
5. F8 to F13 when convenient.

## Files and functions reviewed

- `js/05-auth-login.js`: `applyBackupButtonRole`, `exportFullBackup`, `buildBackupPayload`, `downloadBackupFile`, `importBackup`, `processBackupFile`, `guardFeature`, the activity log render.
- `js/01-sync-core.js`: `saveToCloud` (save payload, CAS, conflict and rebase branches), `_unsyncedKey`, `invNoInUse`.
- `js/02-ui-inactivity-modals.js`: the invoice pool, offline outbox, `replayOfflineSales`, `quarantineOfflineSales`, the rates gate.
- `js/04-orders-detail.js`: `normaliseData`.
- `js/06-inventory-stock.js`: `clearDemoData`.
- `js/07-settings-plans.js`: `exportCSV`, `exportAllExcel`.
- `index.html`: the Settings Data tab.
- `supabase/functions/store-proxy/index.ts`: PUT and CAS path, role check.
- Migrations 007, 013, 014.
- `tools/backup-store.js` and its test, `docs/BACKUP-SETUP.md`, `checks/backup-check.js`, `checks/roundtrip.js`, `tests/harness.js`, `tests/regression.test.js` (the backup tests).
- `HANDOFF.md`, `docs/SECURITY-REVIEW-2026-09-14.md`, `docs/SECURITY-AUDIT-SEMGREP-ZAP-2026-10-22.md`.

## Unverified areas

- Live state: whether migrations 013 and 014 are still applied, how many `store_history` rows exist, and whether any backup task runs on Tanish's PC. No database or PC access.
- Which screens crash on a blob with a string where a list should be (F2).
- The end-to-end push of half-restored memory on the next save (F3). Inferred from the guard code.
- `backup-store.js` with the new Supabase secret-key format.
- The `claude/phase0-remediation` restore tool and migrations 016/017 (not on GitHub).
- R37 findings (file not in the repo).
- The real browser: download, file picker and the phone at 360 or 390 px. No e2e run (no backend access).
- Escaping of restored text fields across every screen (security-review finding 2). Not re-audited.

## Test commands and actual results

Run on Linux in the cloud container, not `check.bat` itself. `npm ci` was run in the repo root and in `checks/`, and `sucrase` was installed globally for the edge test.

| Command | Result |
|---|---|
| `node --check js/*.js` | all 13 clean |
| `node tests/regression.test.js` (UTC) | 2 failures, both IST date tests that depend on the clock zone |
| `TZ=Asia/Kolkata node tests/regression.test.js` | **586 passed, 0 failed** |
| `node tests/karigar-v2.test.js` | 344 passed, 0 failed |
| `node tests/karigar-ledger-client.test.js` | 91 passed, 0 failed |
| `node tests/edge-functions.test.js` | 94 passed, 0 failed (after installing sucrase; first run: "0 tests ran") |
| `node tests/sql-kg-ledger.test.mjs` | all passed |
| `node tests/sql-store-history.test.mjs` | all passed (includes "014: bounded after the anchor ages out") |
| `node tools/backup-store.test.js` | All backup-store tests passed |
| `checks/backup-check.js ..` | exported 34, restored 34, OK on all three checks |
| `checks/roundtrip.js ..` | PASS, all 33 shop-data keys survived export, wipe and restore |
| other `checks/` scripts | same known lists as recent HANDOFF entries. `loadorder` and `unescaped-ids` report none. `making-basis` ALL PASSED |
| synthetic restore probe (scratch, not committed) | P1 to P10 results as quoted above |
| `npm run test:e2e` | **not run**: needs the live backend and the e2e login |

## Final verdict

**NOT READY**

- **Trusted-shop pilot:** acceptable only after F1 is closed. That means the daily `backup-store.js` runs, keeps a second copy, and has been restored once in a rehearsal. The owner should also be told to restore only files from their own shop's latest download. The code defects (F2 to F6) need a deliberate act by the owner, so a careful pilot can live with them for a short time.
- **Commercial production:** not safe until F1 is closed for real (paid plan or proven off-site backups), and F2 to F6 are fixed with tests.
