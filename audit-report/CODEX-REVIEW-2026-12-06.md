# JewelOS whole-repo review, 6 Dec 2026

- Code reviewed: `main` at `a36b62e` (batch81, the build that is live).
- Type: read-only. No app code changed, nothing deployed, no e2e run, no live or customer data touched.
- **Codex was not used.** The Codex CLI is not installed in the cloud session and there is no OpenAI login, so the `codex-review` skill could not run. This is an independent review by Claude instead, same scope.
- Scope: `index.html`, `js/00` to `js/12`, `sw.js`, `_headers`, `supabase/functions/` (store-proxy, role-check, auth-gateway, razorpay-webhook), the CAS migration, `tests/`.
- Skipped on purpose (already known): slow big-shop saves, PR 48 upload cap, password-reset email.
- Items already on the Lane 2 plan (fixes 12, 15, 19, 21, 22) are marked **[planned]** and not re-argued.

## 1. Verdict

- **Pilot with one trusted jeweller: OK to go**, as long as the two P1 items in section 2 that need no code (setting `MIN_CLIENT_BUILD`, and telling the jeweller "one phone bills at a time while offline") are done first.
- **Selling to strangers: not yet.** Blockers are the already-planned server-side items (role check still in `log`, staff phones receive the whole shop including costs, open signup) plus the GST gaps in P1-3.
- The core is in good shape. Escaping of names into the screen is consistent (no XSS found in a sweep of every `name/customer/note/phone` insert), tenant isolation is done on the server from the session (a phone cannot name another shop), the save is a proper compare-and-swap with careful rollback, and invoice numbers come from an atomic server counter.

Tests run here (IST clock): `regression` 619/619, `pkg-*` and karigar suites all pass (`pkg-staff` needs `sucrase`, not installed here, so it did not run). `node --check` clean on every `js/` file.

## 2. Findings

### P0 (stop-ship)

None found.

### P1 (fix before a real jeweller relies on it)

**P1-1. An app left open on an older build silently deletes newer data on its next save.**
- Where: `supabase/migrations/002_atomic_transactions.sql:133` (save replaces the whole blob), `js/01-sync-core.js:341-390` (the list of keys a phone sends), `supabase/functions/store-proxy/index.ts:68,393` (`MIN_CLIENT_BUILD`).
- Plain words: every save sends the whole shop and the server replaces the stored shop with it. A phone only sends the lists its own app version knows about. If Tanish deploys a build that adds a new list (batch79/80 added "cancelled bills" `voidedSales` and "advance receipts" `advanceReceipts`), a phone or shop PC that was left open on the older build (never reloaded) sends a shop without those lists, and they are erased for everyone. Cancelled bills are needed for the GSTR-1 filing.
- The guard exists (`MIN_CLIENT_BUILD` makes the server refuse old builds) but the docs say it was never set (batch68 to batch72 notes: "not set"). I could not check the live value.
- Also: when it is refused, the phone shows "check your connection" and retries 3 times instead of "please reload" (`js/01-sync-core.js:623`, the 409 `client_outdated` reply is treated as a network error on the save path; only the karigar ledger handles it, `js/12-karigar-data.js:202`).
- Fix: Tanish sets `MIN_CLIENT_BUILD=81` in the store-proxy secrets now (no code, no deploy of code; it is a setting, so it still needs his word), and raises it on every deploy that adds a key. Small code fix: on a 409 `client_outdated`, show "Please reload the app" and stop retrying.
- Blocks first jeweller? **Yes, quietly.** A shop counter PC is exactly the device that stays open for days.

**P1-2. A bill made offline can sell a piece that another phone already sold.**
- Where: `js/02-ui-inactivity-modals.js:1845-1866` (`replayOfflineSales`), `:1655` (`deductSoldStock` floors at 0).
- Plain words: when a phone comes back online, its offline bills are added on top of the latest shop data without checking the stock again. If staff on phone A sold ring #123 while phone B was offline and also sold ring #123, both bills are kept, the stock just stays at 0, and nobody is warned. With one-of-a-kind jewellery this is a real double sale. Online billing does check (the compare-and-swap catches it); only the offline replay skips the check.
- Fix: during replay, if a pid is already sold or short, still keep the bill (never drop money) but flag it on screen and in the audit log ("sold twice, check stock").
- Blocks first jeweller? Only a shop with 2+ phones billing during a net outage. Workaround for the pilot: "one phone bills while offline".

**P1-3. GST: there is no box for the buyer's GSTIN, so every bill is B2C.**
- Where: the sale form has no customer-GSTIN field (`index.html:2430-2470`; the sale object built at `js/02-ui-inactivity-modals.js:1615-1645` has none). GSTR-1 export reads `s.custGSTIN` (`js/03-billing-numbers.js:1187`), the invoice's IGST check reads `sale.gstNo` (`js/01-sync-core.js:2428`); neither is ever written.
- Plain words: a jeweller cannot issue a proper tax invoice to a registered business buyer (another jeweller, a corporate gifting order). The export marks every row B2C and never IGST. Two different field names for the same thing also means fixing one screen will not fix the other.
- Related, smaller: the invoice prints making charges under "HSN 9983" at the metal's 3% (`js/01-sync-core.js:2464`). For a jeweller's own goods, making is part of the jewellery (7113). A CA will query a 9983 line at 3%.
- Related: refunds create no credit note and are not in GSTR-1 (the Reports screen says so, `js/03-billing-numbers.js:1313`), but the feature list in the app advertises "Refund & Credit Notes" (`js/08-girvi-viewmode.js:1498`). Change that text until credit notes exist.
- Blocks first jeweller? Only if they sell B2B or file returns from JewelOS. Ask the first jeweller before building.

### P2 (fix before wider sale; fine for a pilot)

**P2-1. On bad shop Wi-Fi, Record Sale can spin for about 4 minutes and then fail.** `js/01-sync-core.js:391-394`: each try waits up to 60 s, with 3 retries (4 tries plus 22 s of gaps). Offline billing only starts when the phone itself reports "offline", so "connected but no internet" (common on shop Wi-Fi and weak 4G) takes the slow path while the customer waits. Nothing is lost (the form stays filled), but it looks broken. Fix: shorter first-try timeout (about 15 s) and offer "Save offline" after the first failure.

**P2-2. Edit Bill does not undo itself when the save fails.** `js/01-sync-core.js:1705-1716`: on a network failure the edited bill stays on this phone, the modal stays open, and a second tap adds a second history entry. The edit may then land later through the "unsent save" marker, after the jeweller believed it failed. Every other money flow (sale, refund, Girvi, Day Book) rolls back; this one should too.

**P2-3. Subscription expiry is only enforced on the phone.** `paidUntil` is checked in `js/04-orders-detail.js:2119-2200`; store-proxy never looks at it. A shop past its paid date can keep saving by calling the server directly. Low risk with non-technical jewellers; matters once there are many shops. Also, a shop with no `paidUntil` (every self-signup) has no limit at all. **[ties to planned fix 21]**

**P2-4. Open signup can slow down every shop.** `supabase/functions/auth-gateway/index.ts:466` has no rate limit. All users and shops live in one row each, and store-proxy reads both rows on **every** request (`store-proxy/index.ts:268`), and every signup also writes a full copy into `auth_store_history`. A script making thousands of signups would slow every shop's saves. **[planned fix 21: invite-only signup]**

**P2-5. Staff and view-only logins download the whole shop, including cost prices, purchase bills and karigar names.** `store-proxy/index.ts:358-376`. Screens hide these, but the data is on the phone. **[planned fix 22]** Same for the server role check still in `log` mode (`store-proxy/index.ts:401-415`), so a staff login can rewrite or delete anything by calling the server directly. **[planned fix 19]**

**P2-6. Razorpay webhook writes the shops list without the safety check.** `supabase/functions/razorpay-webhook/index.ts` (the raw `.update` near the end) replaces the whole shops row without compare-and-swap, so a payment event at the same moment as a signup or a shop-details change can erase that change. Billing is outside the app, so this function has no job. **[planned fix 21: remove it]**

**P2-7. A manager can change the shop's GSTIN and name** (`auth-gateway/index.ts:581-587`). Those print on every future bill. Suggest owner-only for GSTIN.

**P2-8. A restore cuts the audit trail to 100 entries.** The backup file keeps only the last 100 audit, activity and purchase-audit entries (`js/05-auth-login.js:1455-1457`), and a restore replaces the full list with them (`:1591-1593`). Keep the full lists in the file, or merge on restore.

**P2-9. Girvi numbers can repeat across phones when the counter is unreachable.** `js/01-sync-core.js:1000-1008` falls back to this phone's own counter (invoice numbers do not; they refuse instead). Two phones offline can both issue GRV-0042.

**P2-10. Security headers.** The Content-Security-Policy is report-only (`_headers`), so it does not block anything. Low priority while every insert is escaped; switch to enforcing once a week of reports shows no breakage.

## 3. What would block a first real jeweller

1. Set `MIN_CLIENT_BUILD` (P1-1). Tanish's setting, 2 minutes, needs his yes.
2. Tell the pilot jeweller: one phone bills while offline (P1-2), until the replay check is built.
3. Ask whether they sell B2B or file GST from the app (P1-3). If yes, build the buyer-GSTIN field first.
4. Everything else can wait until after the pilot starts. Stage 0 items (service-key retirement, daily backup) still stand from earlier audits.

## 4. Not verified

- Live settings: whether `MIN_CLIENT_BUILD` or `ROLE_CHECK_MODE` are set on the live store-proxy. Read from repo docs only.
- No e2e run (serialized on shop 77c4aefe; a PR 48 deploy may be running). No login, sale or save was exercised against a real server.
- No phone screen check at 360/390 px in this review. Phone layout was checked in earlier rounds (2 and 3 Dec screenshots); nothing here re-verifies it.
- Findings P1-1, P1-2, P2-1, P2-2 are from reading the code, not reproduced in a running app.
- Girvi interest engine, Day Book and karigar ledger were not re-audited line by line; the 2-3 Dec module audits and pilot fixes cover them, and their tests pass.
- GST points in P1-3 are product/compliance reading, not a CA's opinion.
