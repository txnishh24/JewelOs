# batch80 - audit waves 1 and 2

Built from main at 2e9aa24 plus the build bump only. Includes everything in batch79 (79 was bumped on a side branch).

- Bills: "Cancel bill" replaces delete (reason asked, money reversed on the cancel day, listed in GSTR-1). Shop details frozen on each bill.
- Sale: advance comes only from a real order; booked rate and gold deposit carry over to the bill.
- Dashboard and Reports cash read the Day Book. "Total Collected" is now "Cash In" (cash only).
- Restore from backup: shop check, safety copy, rollback on failed save.
- Karigar: "Add to stock" on a closed job. Girvi: phone search, renewal dated by India day.
- Login: staff list from server, real sign-out (ends every phone), PIN per person.
- `APP_BUILD` 80, `sw.js` cache `jewelos-v35`. No migration. No Edge Function deploy in this step. `ROLE_CHECK_MODE` untouched.
- Rollback: batch79 (tag `batch79-live`). An older build does not read cancelled bills, so their reversal lines vanish from the Day Book. Needs Tanish's word.
