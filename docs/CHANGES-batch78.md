# batch78 - phone-check fixes (2 Dec): Day Book tiles, Orders overdue split, dates, small polish

Built from main at 15856bd (PR #7) plus the build bump only. NOT deployed when written. Not tried on a real phone.

- Metric tiles (Day Book, dashboard) shrink their figures on phones up to 599px, so long amounts no longer overflow.
- Orders: overdue orders are no longer counted in "Due This Week". The tile shows the due-soon count with an "N overdue" line; the urgent list shows overdue and due-soon in separate boxes (first 8, then "+N more").
- Dates: delivery dates are read as a local day, not UTC midnight. Fixes off-by-one overdue and day counts on phones west of UTC. Home and Orders use the same overdue rule.
- Polish: no-cost products note and "Show them" button laid out on separate lines; Reports no-cost links styled as links; footer copyright no longer wraps.
- NOT fixed (needs a real phone): Sale icon looking selected (not reproducible emulated); month-first date display (comes from the browser's own date picker language).
- `APP_BUILD` 78, `sw.js` cache `jewelos-v33`. No migration. `ROLE_CHECK_MODE` untouched.
- Rollback: batch77 is commit `e3d8053` (tag `batch77-live`), Version ID `a51b34a1-f2fb-4187-b5e7-f75dbe0c2fd4`. The phone fixes touch display and date reading only, so a code rollback is safe (needs Tanish's word).
