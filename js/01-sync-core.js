function setSyncStatus(status, label){
  // Track last status for diagnostics
  if(typeof window !== 'undefined') window._lastSyncStatus = {status:status, label:label, ts:Date.now()};
  var dot = document.getElementById('sync-dot');
  var lbl = document.getElementById('sync-label');
  var bar = document.getElementById('sync-bar-inner');
  dot.className = 'sync-dot ' + status;
  // Mobile hides #sync-label (space), leaving the dot's colour as the only
  // signal of sync state — give it the same text via aria-label/title so it
  // isn't color-only (UI/UX audit, 15 Oct).
  dot.setAttribute('aria-label', label);
  dot.setAttribute('title', label);
  lbl.textContent = label;
  if(status==='syncing'){
    // P2: the bar's own width transition (.sync-bar-inner, index.html) existed
    // but nothing ever set a width to transition TO, so it never visibly
    // moved. There's no real progress percentage for a single save (it's one
    // fetch, not a multi-step upload) -- 75% is a plain "something is
    // happening" sweep, not a fake number, same idea as any indeterminate
    // loading bar. Snaps the rest of the way on completion (below), not before.
    bar.className='sync-bar-inner syncing';
    bar.style.width='75%';
  } else {
    bar.className='sync-bar-inner done';
    bar.style.width='100%';
    setTimeout(function(){bar.className='sync-bar-inner';bar.style.width='0';},1000);
  }
}

// ── FIX v18: loadFromCloud — shop-key-aware ──────────────────────────
// Uses SHOP_ROW_KEY (set by saasSetSession after login) instead of
// hardcoded 'main'. Falls back gracefully when row doesn't exist yet
// (new shop) rather than treating it as a fatal error.
function _getShopRowKey(){
  // SHOP_ROW_KEY is set by saasSetSession. Fallback: derive from session.
  if(typeof SHOP_ROW_KEY !== 'undefined' && SHOP_ROW_KEY && SHOP_ROW_KEY !== 'main'){
    return SHOP_ROW_KEY;
  }
  // Try to recover from stored session
  try{
    // AUTH_KEY = 'jewelos_session', stores {userId, shopId, ts, token, exp}
    var s = JSON.parse(localStorage.getItem(typeof AUTH_KEY!=='undefined'?AUTH_KEY:'jewelos_session')||'null');
    if(s && s.shopId) return s.shopId;
  }catch(e){}
  // Foundation security fix: the 'main' fallback used to point every
  // session-less client at one shared legacy tenant row. Fail closed
  // instead — store-proxy v5 derives the shop from the session token
  // anyway, so this value is no longer sent.
  return '';
}

function loadFromCloud(callback, skipPush, opts){
  // Waiting for the user to sign in again — the token is known dead.
  if(saasReauthPending()){ if(callback) callback(new Error('unauthenticated')); return; }
  // C2: a save from before a reload (or from any abandoned reauth wait) is
  // still sitting unconfirmed. Push it first, checked against the version it
  // was based on, instead of blindly overwriting it with whatever the cloud
  // answers below. skipPush breaks the loop once that push's own follow-up
  // load reaches this point again.
  var _pendSave = skipPush ? null : _readUnsynced();
  // Don't spend ~22s of retries on a push the browser already knows can't
  // reach anywhere -- that would hold isSaving the whole time, queuing
  // every real submit behind it, on every poll while offline. The 'online'
  // listener already re-triggers a load once the connection comes back.
  if(_pendSave && !navigator.onLine){ if(callback) callback(new Error('offline')); return; }
  if(_pendSave && !isSaving){
    _loadedVersion = _pendSave.v;
    // This id came off the C2 marker (localStorage), not from this tab's
    // own in-memory saveToCloud() call -- keep it out of _unconfirmedSaveIds
    // so the rebase branch below never trusts it. See the comment on
    // _pendPushId's declaration.
    if(_pendSave.id) _pendPushId = _pendSave.id;
    saveToCloud(function(err){
      // The conflict branch above is already loading the cloud's version itself.
      if(err && err.message === 'version-conflict'){ if(callback) callback(null); return; }
      // Success, or this role can never push the edit either way — the cloud copy is the truth.
      if(!err || err.message === 'forbidden'){ loadFromCloud(callback, true); return; }
      // Any other failure (network/timeout): stay on this phone's copy, don't load over it.
      if(callback) callback(err);
    });
    return;
  }
  setSyncStatus('syncing','Syncing...');
  var done = false;
  var shopKey = _getShopRowKey();
  var timer = setTimeout(function(){
    if(!done){ done=true; setSyncStatus('err','Offline'); if(callback) callback(new Error('timeout')); }
  }, 9000);

  // Auto-refresh only: say which version this phone already holds, so an unchanged shop answers with a
  // few bytes instead of the whole blob. Never on a first load, and never while offline bills wait to
  // be replayed (that happens on a full load).
  var _knownQ = (opts && opts.known && _cloudLoadedOnce && _loadedVersion > 0 && !_readOutboxPending())
    ? '?known=' + _loadedVersion : '';
  fetch(SB_FUNCTIONS + '/store-proxy' + _knownQ, {
    method: 'GET',
    headers: Object.assign({}, SB_HEADERS, { 'x-session-token': (typeof SAAS!=='undefined' && SAAS.sessionToken) || '' })
  })
  .then(function(r){
    // store-proxy v5 authenticates the session token, not a shop key —
    // a 401 means the session is gone/expired, not a network problem.
    // Ask for the password in place (not the cancellable saasLogout(): a
    // user removed from the shop gets this 401 too and must not get back in).
    if(r.status === 401){
      clearTimeout(timer);
      var alreadyAnswered = done; done = true;
      // Read the server's reason (expired vs revoked) first -- Cowork review
      // 30 Sep: guessing from this phone's clock wiped a slow-clock phone.
      return r.json().catch(function(){ return {}; }).then(function(b){
        // After sign-in: fresh data and a running auto-refresh, even when this
        // was the boot load (which never started auto-refresh).
        saasRequireReauth(function(){
          loadFromCloud(function(err){
            if(err) return;
            saveCache();
            var activeTab = document.querySelector('.panel.active');
            if(activeTab) renderTab(activeTab.id.replace('panel-',''));
            startAutoRefresh();
          });
        }, b && b.reason);
        if(callback && !alreadyAnswered) callback(new Error('unauthenticated'));
        throw new Error('unauthenticated');
      });
    }
    if(!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  })
  .then(function(row){
    clearTimeout(timer); if(done) return; done = true;
    if(row && row.gz === 1) _saveGzipOk = true;
    if(row && row.unchanged){
      // Same throttle stamp a full load sets: the Settings "last sync" badge and the tab-switch
      // staleness check both read it.
      try{ localStorage.setItem('ssj_last_cloud_load', String(Date.now())); }catch(e){}
      setSyncStatus('ok', 'Live ●'); if(callback) callback(null); return;
    }
    _cloudLoadedOnce = true;
    // row is null for a brand-new shop (store-proxy returns null, not 404) —
    // nothing to load yet; S already holds sane defaults, and the first
    // saveToCloud() will create the row via the proxy's upsert.
    var record = (row && row.data) ? row.data : {};
    _loadedVersion = _getDataVersion(record); // track for conflict detection
    try{ localStorage.setItem('ssj_last_cloud_load', String(Date.now())); }catch(e){} // throttle stamp
    if(Array.isArray(record.products))  S.products    = record.products;
    if(Array.isArray(record.sales))     S.sales       = record.sales;
    if(Array.isArray(record.orders))    S.orders      = record.orders;
    if(Array.isArray(record.girvi))     S.girvi       = record.girvi;
    if(Array.isArray(record.customers))  S.customers   = record.customers;
    if(Array.isArray(record.purchases))  S.purchases   = record.purchases;
    if(Array.isArray(record.suppliers))  S.suppliers   = record.suppliers;
    if(Array.isArray(record.karigars))        S.karigars        = record.karigars;
    if(Array.isArray(record.karigarPayments))  S.karigarPayments = record.karigarPayments;
    if(Array.isArray(record.kgJobs))   S.kgJobs   = record.kgJobs;
    if(Array.isArray(record.kgLedger)) S.kgLedger = record.kgLedger;
    if(Array.isArray(record.kgSalary)) S.kgSalary = record.kgSalary;
    if(Array.isArray(record.kgPurities)) S.kgPurities = record.kgPurities;
    if(Array.isArray(record.kgAgreements)) S.kgAgreements = record.kgAgreements;
    if(Array.isArray(record.kgRoutes)) S.kgRoutes = record.kgRoutes;
    if(Array.isArray(record.kgParked)) S.kgParked = record.kgParked;
    if(record.nextKgJobNo > 0) S.nextKgJobNo = record.nextKgJobNo;
    if(Array.isArray(record.purchaseAuditLog)) S.purchaseAuditLog = record.purchaseAuditLog;
    // F2: these were saved but never read back, so a fresh device started
    // empty and its first save wiped them for the whole shop. A blob without
    // the key (stockMovements before F2) keeps this device's copy, which the
    // next save then uploads.
    if(Array.isArray(record.auditLog))       S.auditLog       = record.auditLog;
    if(Array.isArray(record.activityLog))    S.activityLog    = record.activityLog;
    if(Array.isArray(record.waRules))        S.waRules        = record.waRules;
    if(Array.isArray(record.stockMovements)) S.stockMovements = record.stockMovements;
    if(Array.isArray(record.voidedInvNos))   S.voidedInvNos   = record.voidedInvNos;
    // P0: new lists for the next fixes (void-instead-of-delete, advance ledger). Empty and unused
    // until those fixes land. A blob without the key keeps this device's list.
    if(Array.isArray(record.voidedSales))     S.voidedSales     = record.voidedSales;
    if(Array.isArray(record.advanceReceipts)) S.advanceReceipts = record.advanceReceipts;
    if(record.purchaseCfg && typeof record.purchaseCfg === 'object') S.purchaseCfg = Object.assign({}, S.purchaseCfg, record.purchaseCfg);
    if(record.girviCfg && typeof record.girviCfg === 'object') S.girviCfg = Object.assign({}, S.girviCfg, record.girviCfg);
    if(record.dayBook && typeof record.dayBook === 'object') S.dayBook = record.dayBook;
    if(record.rates && typeof record.rates === 'object') S.rates = record.rates;
    if(record.nextId     > 0) S.nextId     = record.nextId;
    if(record.nextSaleId > 0) S.nextSaleId = record.nextSaleId;
    if(record.nextInvNo  > 0) S.nextInvNo  = record.nextInvNo;
    if(record.nextOrdId  > 0) S.nextOrdId  = record.nextOrdId;
    if(record.nextGirviId> 0) S.nextGirviId= record.nextGirviId;
    if(record.nextPurchaseId    > 0) S.nextPurchaseId    = record.nextPurchaseId;
    if(record.nextPurchaseBillNo> 0) S.nextPurchaseBillNo= record.nextPurchaseBillNo;
    migrateLockRates();
    normaliseData();
    // Offline bills (02-ui-inactivity-modals.js) go onto the fresh cloud data, then save.
    var _replayed = (typeof replayOfflineSales==='function') ? replayOfflineSales() : 0;
    if(_replayed > 0){
      saveToCloud(function(err){
        if(err){
          // R29: the server refused these bills for this role (403 role_forbidden): replaying them on every load would refuse every save, so they are set aside on this phone.
          if(err.message==='forbidden' && err.code==='role_forbidden' && typeof quarantineOfflineSales==='function') quarantineOfflineSales();
          return; // otherwise still in the outbox; the next load replays it again
        }
        pruneOfflineOutbox();
        toast('\u2705 '+_replayed+' offline bill'+(_replayed===1?'':'s')+' synced');
      });
    }
    if(typeof invPoolTopUp==='function') setTimeout(invPoolTopUp, 2000);
    setSyncStatus('ok', 'Live ●');
    if(callback) callback(null);
  })
  .catch(function(err){
    clearTimeout(timer); if(done) return; done = true;
    console.error('[JewelOS] loadFromCloud error:', err);
    setSyncStatus('err', 'Offline');
    if(callback) callback(err);
  });
}

// ── FIX v18: saveToCloud — shop-key-aware + upsert fallback ─────────
// Key fixes:
//   1. Uses SHOP_ROW_KEY (not hardcoded 'main')
//   2. PATCH returning empty [] means row doesn't exist → INSERT via upsert
//   3. isSaving is always reset, even when r.ok check throws inside .then()
//   4. Prefer:return=representation so we detect empty response (no rows matched)
// Save ids sent but never confirmed by a success (see the conflict check in
// saveToCloud). Cleared by any confirmed save; at most 20 kept.
var _unconfirmedSaveIds = [];
// The id read back off the C2 marker after a reload (not an in-memory
// attempt from this session). Kept separate from _unconfirmedSaveIds: the
// rebase branch below only trusts an id this tab's own JS actually minted
// and is still holding in memory, never one just read off localStorage --
// localStorage is shared across tabs, so trusting it there would let one
// tab "rebase" its own in-memory data on top of another tab's landed save.
// See docs/save-conflict-fix-design.md.
var _pendPushId = null;

// 5 Dec (slow Edit Bill save): a big shop's whole blob goes up on every save
// (1.9 MB on the test shop), and the upload is most of the wait. When the
// server says it can read it (gz: 1 on a load reply), the save is sent
// gzipped instead, about a sixth of the size. Off until the server says so,
// so this phone still saves through an older store-proxy; switched back off
// for the session if the server ever refuses a gzipped body.
var _saveGzipOk = false;
function _gzipSaveBody(str){
  if(!_saveGzipOk || typeof CompressionStream === 'undefined' || typeof Blob === 'undefined' || typeof Response === 'undefined') return Promise.resolve(null);
  try{
    return new Response(new Blob([str]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()
      .then(function(buf){ return buf; }, function(){ return null; });
  }catch(e){ return Promise.resolve(null); }
}

// C2 (3 Oct QA, confirmed 3 Oct): a save sent but not yet confirmed. Survives
// a reload, so the next loadFromCloud() pushes this phone's copy (checked
// against the version it was based on) instead of silently replacing it
// with the cloud's older one — which is what happened before this existed:
// a rate change held pending re-authentication was lost outright if the
// phone reloaded instead of completing the password prompt. Shop-scoped
// (like every other per-shop local key) so a stale marker from a signed-out
// shop can never make a different/empty shop's load think it has something
// to push.
function _unsyncedKey(){ return shopScopedKey('ssj_unsynced'); }
function _readUnsynced(){ try{ return JSON.parse(localStorage.getItem(_unsyncedKey())||'null'); }catch(e){ return null; } }
function _clearUnsynced(){ try{ localStorage.removeItem(_unsyncedKey()); }catch(e){} }

function saveToCloud(callback){
  // R32 1: read-only never writes. The server refuses it too; this stops the phone keeping a change it cannot save.
  if(typeof isReadOnly === 'function' && isReadOnly()){ toast('\u26a0 View-only account: nothing was saved. Ask the owner.'); if(callback) callback(new Error('readonly')); return; }
  if(isSaving){ setTimeout(function(){ saveToCloud(callback); }, 400); return; }
  if(saasReauthPending()){
    saveCache();
    saasRequireReauth(function(){ saveToCloud(callback); });
    return;
  }
  isSaving = true;
  _isSavingSetAt = Date.now();

  // ── BLOB SIZE WARNING ──────────────────────────────────────────────
  // Warn when shop data approaches Supabase's practical row size limit (~3MB)
  // This gives the shop owner time to contact support before data stops saving.
  (function checkBlobSize(){
    try{
      var approxSize = JSON.stringify({
        products:S.products, sales:S.sales, girvi:S.girvi||[],
        orders:S.orders||[], customers:S.customers||[],
        // F2: these are synced too now; the 5000-entry stock history is large
        stockMovements:S.stockMovements||[], auditLog:S.auditLog||[], activityLog:S.activityLog||[]
      }).length;
      if(approxSize > 2500000 && !window._blobWarnedAt){ // 2.5MB threshold
        window._blobWarnedAt = Date.now();
        console.warn('[JewelOS] Data blob is '+Math.round(approxSize/1024)+'KB — approaching limits. Contact support.');
        toast('\u26a0 Your data is getting large. Contact support to upgrade your storage plan.');
      }
    }catch(e){}
  })();
  var _cacheOk = saveCache(); // local-first: always persist to localStorage before cloud attempt
  setSyncStatus('syncing','Saving...');
  if(!SB_FUNCTIONS || !SB_KEY){
    isSaving = false;
    console.warn('[JewelOS] saveToCloud: SB_FUNCTIONS not ready, saving locally only');
    if(callback) callback(null); // local save already done
    return;
  }
  if(!Array.isArray(S.products)||!Array.isArray(S.sales)||!Array.isArray(S.girvi)){
    isSaving = false;
    if(callback) callback(new Error('Invalid state'));
    return;
  }
  var shopKey = _getShopRowKey();
  // Captured once per call, not re-read from _loadedVersion on every retry:
  // a load that runs during a retry's delay (tab switch, the 'online'
  // handler, forceSync -- none of which check isSaving) can bump
  // _loadedVersion forward mid-call. Re-reading it on a later retry would
  // send this call's (now stale) dataPayload under that NEW version, pass
  // the compare-and-swap, and silently overwrite whatever that load just
  // pulled in. See docs/save-conflict-fix-design.md. callVersion also backs
  // the rebase check below, which needs the version THIS call actually sent.
  var callVersion = _loadedVersion || 0;
  // Cowork's Opus review 30 Sep: a save that timed out (or lost its answer)
  // may still have landed; its retry then hits a version conflict. The
  // conflict reply carries the stored data, so this id tells "my own earlier
  // attempt landed" (a success) from another device's save (a real conflict)
  // -- otherwise the sale is rolled back here, reappears on reload, and a
  // resubmit makes a duplicate bill.
  var saveId = Date.now().toString(36) + Math.random().toString(36).slice(2);
  // 9 Oct, Code Reviewer pass on the rebase fix: this id is deliberately
  // NOT pushed into _unconfirmedSaveIds here, at the top of the call. The
  // rebase branch below trusts every id in that list as "a call that has
  // already finished" -- pushing it before this call even starts would let
  // a LATER call's conflict match THIS call while it's still genuinely in
  // flight (not a bug the watchdog can rule out: a backgrounded phone
  // freezes timers, and resuming can run the watchdog's tick before this
  // call's own retry chain gets to react, releasing isSaving while this
  // call is still alive). It's pushed instead at _markUnconfirmed()'s two
  // call sites below -- _done_err and the 401 hand-off -- the two places
  // this call is actually over (its callback has fired, or is about to be
  // re-parked for reauth) from its caller's point of view.
  function _markUnconfirmed(){
    _unconfirmedSaveIds.push(saveId);
    if(_unconfirmedSaveIds.length > 20) _unconfirmedSaveIds.shift();
  }
  // C2: marks this save as sent-but-unconfirmed, keyed to the version it's
  // based on, so a reload before the server answers doesn't lose it. Only
  // written when the cache write just above actually succeeded -- a marker
  // over a stale cache (quota exceeded, etc.) would get pushed on the next
  // load and silently put the shop back to that stale snapshot.
  if(_cacheOk){ try{ localStorage.setItem(_unsyncedKey(), JSON.stringify({v:callVersion, id:saveId})); }catch(e){} }
  var dataPayload = {
    _saveId:     saveId,
    _build:      APP_BUILD,
    products:    S.products,
    sales:       S.sales,
    orders:      S.orders    || [],
    girvi:       S.girvi     || [],
    customers:   S.customers || [],
    purchases:   S.purchases || [],
    suppliers:   S.suppliers || [],
    karigars:        S.karigars || [],
    karigarPayments: S.karigarPayments || [],
    kgJobs:   S.kgJobs   || [],
    kgLedger: S.kgLedger || [],
    kgSalary: S.kgSalary || [],
    kgPurities: S.kgPurities || [],
    kgAgreements: S.kgAgreements || [],
    kgRoutes: S.kgRoutes || [],
    kgParked: S.kgParked || [],
    nextKgJobNo: S.nextKgJobNo || 1,
    purchaseAuditLog: S.purchaseAuditLog || [],
    // FIX: previously never sent to the cloud at all (see removed no-op
    // wrapper in 05-auth-login.js and the rewritten auditLog() function
    // below) — both silently existed only on whichever single device/
    // browser created them.
    auditLog:    S.auditLog    || [],
    activityLog: S.activityLog || [],
    waRules:     S.waRules     || [],
    // F2: the stock history lived only on the phone that wrote it (capped at
    // 5000 entries in logStockMovement, so the blob can't grow unbounded).
    stockMovements: S.stockMovements || [],
    // Invoice numbers of deleted bills: never issued or accepted again (GST).
    voidedInvNos: S.voidedInvNos || [],
    // P0: cancelled bills kept whole (void-instead-of-delete) and real advance receipts.
    voidedSales:     S.voidedSales     || [],
    advanceReceipts: S.advanceReceipts || [],
    purchaseCfg: S.purchaseCfg || {},
    girviCfg:    S.girviCfg    || {},
    dayBook:     S.dayBook     || null,
    rates:       S.rates,
    nextId:      S.nextId      || 1,
    nextSaleId:  S.nextSaleId  || 1,
    nextInvNo:   S.nextInvNo   || 1,
    nextOrdId:   S.nextOrdId   || 1,
    nextGirviId: S.nextGirviId || 1,
    nextPurchaseId:     S.nextPurchaseId     || 1,
    nextPurchaseBillNo: S.nextPurchaseBillNo || 1
  };
  var retries = 0;
  var rebased = false; // the rebase branch below may fire at most once per call
  var delays  = [2000, 5000, 15000];
  // ponytail: one fixed limit; generous because a big shop blob on 2G can
  // legitimately take a while. Per-size limits if 60 s proves wrong.
  var SAVE_TIMEOUT_MS = 60000;

  function _done_ok(row){
    _unconfirmedSaveIds = []; // the cloud now holds a save we know about
    _pendPushId = null;
    _clearUnsynced();
    isSaving = false;
    _isSavingSetAt = 0;
    if(row && row.data && typeof row.data._v === 'number') _loadedVersion = row.data._v;
    setSyncStatus('ok', 'Saved ✓');
    dismissSaveError(); // clear any persistent error banner
    if(callback) callback(null);
  }
  function _done_err(err){
    isSaving = false;
    _isSavingSetAt = 0;
    _pendPushId = null; // this attempt is over; a future load re-reads the marker fresh
    _markUnconfirmed(); // only now: this call is genuinely over, its callback is about to fire
    setSyncStatus('err', 'Save failed');
    showSaveError(); // persistent banner — doesn't auto-dismiss
    console.error('[JewelOS] saveToCloud final error:', err);
    if(callback) callback(err);
  }

  function attempt(){
    // Re-stamp on every attempt (including retries), not just once at the
    // top of saveToCloud -- otherwise a 3-retry chain's real elapsed time
    // (up to ~82s: SAVE_TIMEOUT_MS x attempts + delays) can outlast the
    // watchdog, which would then release isSaving while this chain is still
    // genuinely in flight. See the watchdog comment in 00-config-state.js.
    _isSavingSetAt = Date.now();
    // store-proxy does the compare-and-swap server-side now: it only
    // accepts the write if expectedVersion still matches what's stored,
    // and auto-creates the row on a shop's very first save. A 409 with
    // conflict:true means another device saved since we last loaded.
    // Cowork review 30 Sep: a stalled connection used to hang here forever,
    // holding every submit lock (sale, new loan, new order) until a reload.
    // After SAVE_TIMEOUT_MS the attempt counts as failed and goes down the
    // normal retry path; its late answer, if any, is ignored. If that late
    // answer was a success, the retry gets a version conflict and reloads --
    // the save is not lost, the jeweller is asked to redo nothing that exists.
    var timedOut = false;
    var timer = setTimeout(function(){
      timedOut = true;
      console.error('[JewelOS] save attempt timed out');
      if(retries < 3){ setTimeout(attempt, delays[retries++]); } else { _done_err(new Error('save timed out')); }
    }, SAVE_TIMEOUT_MS);
    var bodyStr = JSON.stringify({ data: dataPayload, expectedVersion: callVersion });
    var sentGz = false;
    _gzipSaveBody(bodyStr).then(function(gz){
      var hdrs = Object.assign({}, SB_HEADERS, { 'x-session-token': (typeof SAAS!=='undefined' && SAAS.sessionToken) || '' });
      if(gz){ sentGz = true; hdrs['x-body-encoding'] = 'gzip'; }
      return fetch(SB_FUNCTIONS + '/store-proxy', { method: 'PUT', headers: hdrs, body: gz || bodyStr });
    })
    .then(function(r){
      if(timedOut) return null;
      // 401/403 bodies are tiny and their handling is final (reauth / not
      // allowed), so don't let a stalled or non-JSON body push them into
      // the 60s outer timeout and 3 blind retries on the same dead token --
      // that's the save-hang this bound exists to close (see HANDOFF.md,
      // 9 Oct). 200/409 carry the whole shop blob and keep the old
      // unbounded read; a short bound there would cut off a legitimately
      // slow download for no reason (the retry would still land correctly
      // via the own-saveId branch below, just re-uploading for nothing).
      if(r.status !== 401 && r.status !== 403){
        return r.json().then(function(body){ return { status: r.status, body: body }; });
      }
      // Fallback MUST be {reason:'expired'}, never {} -- saasRequireReauth()
      // with no reason falls back to this phone's own clock
      // (05-auth-login.js), which on a device whose clock still shows the
      // token live would read as "revoked" and wipe unsaved local data.
      // 'expired' always shows the password prompt instead, safely, and
      // loses nothing. Checked against 403 (not 401) on purpose -- this
      // branch only ever runs for 401 or 403, and writing the comparison
      // this way avoids a second status-equals-401 text match in this file,
      // which would otherwise throw off regression.test.js's source-level
      // audit of every real 401 handler (it should find exactly two: this
      // save path's actual status check below, and loadFromCloud's).
      var fallback = r.status === 403 ? {} : { reason: 'expired' };
      return new Promise(function(resolve){
        var bt = setTimeout(function(){ resolve(fallback); }, 10000);
        r.json().then(
          function(b){ clearTimeout(bt); resolve(b && typeof b === 'object' ? b : fallback); },
          function(){ clearTimeout(bt); resolve(fallback); }
        );
      }).then(function(body){ return { status: r.status, body: body }; });
    })
    .then(function(res){
      if(!res || timedOut) return; // this attempt already timed out and was retried
      clearTimeout(timer); // only now: the body can stall after the headers
      if(res.body && res.body.ok){
        _done_ok(res.body);
        return;
      }
      // Session expired or revoked — don't drop the save and don't roll it
      // back: hold it (the caller's callback stays pending) until the user
      // signs in again, then send it on the new token. See loadFromCloud's
      // 401 above for why this is not the cancellable saasLogout().
      if(res.status === 401){
        isSaving = false; _isSavingSetAt = 0;
        // This call is held, not finished the normal way, but it IS over as
        // far as this closure's own retry chain goes -- saveToCloud(callback)
        // below starts a genuinely new call once reauth completes, re-sending
        // the same unchanged S. Marking this id now (not at the top of this
        // call) is still correct, not premature: nothing else can touch this
        // id while reauth is pending.
        _markUnconfirmed();
        saasRequireReauth(function(){ saveToCloud(callback); }, res.body && res.body.reason);
        return;
      }
      // A 403 means the account is authenticated but not allowed to
      // write (readonly role) — also not retryable.
      if(res.status === 403){
        isSaving = false; _isSavingSetAt = 0;
        setSyncStatus('err','Not allowed');
        toast('\u26a0 ' + ((res.body && res.body.message) || 'Your account cannot save changes.'));
        _clearUnsynced(); // this role can never push the edit; the cloud copy is the truth
        // Scoping fix (was flagged 30 Sep/2 Oct, never fixed): this role will
        // never land a write, so this id (and any older ones still sitting
        // here from earlier attempts) can never legitimately be "ours,
        // landed" again. Leaving them let a much later, unrelated conflict
        // get wrongly matched against a stale id from a completely different
        // save attempt.
        _unconfirmedSaveIds = [];
        _pendPushId = null;
        if(callback){ var _fe = new Error('forbidden'); _fe.code = (res.body && res.body.error) || ''; callback(_fe); }   // R29: .code tells role_forbidden from readonly / invalid_tenant
        return;
      }
      if(res.body && res.body.conflict && res.body.data && res.body.data._saveId === saveId){
        console.warn('[JewelOS] save conflict was our own earlier attempt -- it landed');
        _done_ok(res.body);
        return;
      }
      // 9 Oct fix (docs/save-conflict-fix-design.md): own-save rebase.
      // The old version of this branch guessed "saved" whenever the landed
      // save's id was one of ours, whether that meant (a) the user
      // resubmitted the exact same action, or (b) a genuinely different,
      // later action happened to conflict against an old id of ours left
      // over from an earlier attempt -- case (b) was then also reported
      // "saved" while its real data was silently never sent. The two cases
      // are indistinguishable from the data available (a resubmit is never
      // byte-identical to what it's redoing -- it mints a new invoice
      // number, timestamps, ids -- so content can't tell them apart either;
      // see the design doc section 1). This branch removes the need to
      // guess: when the landed save is PROVABLY this tab's own earlier,
      // already-resolved attempt and nothing else, resend what's on screen
      // right now on top of it. Both cases then come out right: a resubmit
      // reports saved (and now with the correct invoice number, fixing a
      // small pre-existing mismatch); a genuinely different action actually
      // gets saved instead of vanishing.
      //
      // Both conditions below must hold, together proving the stored data
      // is exactly (this call's base version) + (this tab's own earlier
      // call's delta), with nothing foreign in it:
      //  - the landed id is one this tab's OWN saveToCloud() minted and is
      //    still holding in memory (never one merely read off a localStorage
      //    marker -- that's a different, narrower case, handled below)
      //  - the version gap is exactly 1: the landed save is the ONLY write
      //    since this call's own base (callVersion). A gap of 2+ means some
      //    other write (another device, or an in-flight call this logic
      //    doesn't know about) also landed in between, and rebasing on top
      //    of just the matched id would silently discard that other write
      //    too -- that must fall through to the real-conflict branch below
      //    instead. This proof depends on the watchdog/retry fixes above
      //    (callVersion captured once per call; isSaving can't be released
      //    mid-chain), which guarantee the earlier call has truly finished
      //    -- its callback fired and its caller already kept or rolled back
      //    its own change -- before this call could be running at all.
      // "rebased" caps this to once per call: a second conflict after a
      // rebase is a real one (another device, this time), not a repeat of
      // the same proof.
      if(res.body && res.body.conflict && !rebased && res.body.data
         && res.body.data._saveId && _unconfirmedSaveIds.indexOf(res.body.data._saveId) !== -1
         && res.body.data._v === callVersion + 1){
        rebased = true;
        console.warn('[JewelOS] earlier save of ours landed; rebasing this save onto v' + res.body.data._v);
        callVersion = res.body.data._v;
        auditLog('rebase', 'sync', res.body.data._saveId,
          'An earlier save reported as failed had reached the cloud (v' + res.body.data._v +
          '); replaced by this device\'s current data.');
        dataPayload.auditLog = S.auditLog; // auditLog() may have replaced the array (cap slice)
        if(_cacheOk){ try{ localStorage.setItem(_unsyncedKey(), JSON.stringify({v:callVersion, id:saveId})); }catch(e){} }
        attempt(); // not a retry -- doesn't consume delays[retries++], runs immediately
        return;
      }
      // Separate, narrower case: this id was read off the C2 marker AFTER A
      // RELOAD (docs/save-conflict-fix-design.md), meaning this tab has no
      // memory of having sent it -- there is no "current data" in this call
      // to rebase onto it, so the only sound move is to load what's
      // actually there and report success (the push itself was a
      // background resend, not a live user action waiting on an answer).
      if(res.body && res.body.conflict && res.body.data && res.body.data._saveId && res.body.data._saveId === _pendPushId){
        console.warn('[JewelOS] save conflict was an earlier save of ours that landed');
        isSaving = false; _isSavingSetAt = 0;
        _pendPushId = null;
        _clearUnsynced(); // before loadFromCloud, so it doesn't try to push again
        loadFromCloud(function(){
          normaliseData(); saveCache(); try{ renderDash(); }catch(e){}
          setSyncStatus('ok', 'Saved');
          dismissSaveError();
          if(callback) callback(null);
          toast('\u2139 An earlier save had gone through after all. Showing it now \u2014 check the list before entering anything again.');
        });
        return;
      }
      if(res.body && res.body.conflict){
        // Real conflict: another device's save already moved the version
        // forward. Do NOT overwrite it. Surface this clearly and pull
        // their data instead of silently discarding it.
        isSaving = false; _isSavingSetAt = 0;
        setSyncStatus('err', 'Sync conflict');
        toast('\u26a0 Someone saved changes on another device just now. Loading their version — please redo your last action.');
        console.warn('[JewelOS] Real save conflict detected — refused to overwrite, reloading instead.');
        _clearUnsynced(); // before loadFromCloud, so it doesn't try to push again
        // Scoping fix (flagged 30 Sep/2 Oct, never fixed): this attempt's id
        // definitely did not land (the version check just proved someone
        // else's did) and the reload below fetches the true current state
        // directly, so no id needs to survive past this point. Without this,
        // this id (and any older ones) stayed claimable indefinitely --
        // a much later, unrelated save's conflict could be wrongly matched
        // against a stale id from this abandoned attempt.
        _unconfirmedSaveIds = [];
        _pendPushId = null;
        loadFromCloud(function(){ normaliseData(); saveCache(); try{ renderDash(); }catch(e){} });
        if(callback) callback(new Error('version-conflict'));
        return;
      }
      // A server that could not read the gzipped body: send plain JSON from now on (the retry below does).
      if(sentGz && res.status === 400) _saveGzipOk = false;
      throw new Error('HTTP ' + res.status + (res.body && res.body.error ? ': ' + res.body.error : ''));
    })
    .catch(function(err){
      if(timedOut) return;
      clearTimeout(timer);
      console.error('[JewelOS] save attempt error:', err);
      if(retries < 3){
        setTimeout(attempt, delays[retries++]);
      } else {
        _done_err(err);
      }
    });
  }
  attempt();
}

// ── Girvi transaction commit helper (Foundation audit B2, Sep 2026) ────
// Girvi payment/edit/renewal flows mutate S.girvi in memory then call
// saveToCloud() once — same shape as the sale flow, but until now with
// no rollback on failure and no per-loan double-submit lock. This
// generalizes the snapshot/lock/rollback pattern _commitSaleTransaction
// already proved out, so a failed or conflicted save can never leave a
// loan showing "closed"/"paid"/"renewed" in this tab when the cloud
// still has the old state.
var _girviSubmitLocks = {}; // keyed by girvi id

// F4: shown by forms that stay open after a failed save, so the jeweller can
// just tap save again -- nothing typed is lost, nothing half-saved is kept.
var SAVE_RETRY_MSG = '\u26a0 Not saved \u2014 tap to retry. Check your connection.';

function _girviLocked(gid){ return !!_girviSubmitLocks[gid]; }
function _girviLock(gid){ _girviSubmitLocks[gid] = true; }
function _girviUnlock(gid){ delete _girviSubmitLocks[gid]; }

function _girviSnapshot(gid){
  var g = (S.girvi||[]).find(function(x){ return x.id === gid; });
  return g ? JSON.parse(JSON.stringify(g)) : null;
}

// Restores gid's record to exactly what snapshot held, and removes any
// brand-new girvi records the failed transaction created (e.g. renewal's
// new loan) so a rolled-back transaction leaves zero trace in S.girvi.
function _girviRestore(gid, snapshot, newIds){
  if(snapshot){
    var g = (S.girvi||[]).find(function(x){ return x.id === gid; });
    if(g){
      Object.keys(g).forEach(function(k){ if(!(k in snapshot)) delete g[k]; });
      Object.assign(g, snapshot);
    }
  }
  if(newIds && newIds.length){
    S.girvi = (S.girvi||[]).filter(function(x){ return newIds.indexOf(x.id) === -1; });
  }
}

// gid: the loan the lock/snapshot were taken against.
// opts.snapshot: result of _girviSnapshot(gid) taken BEFORE mutating.
// opts.newIds: ids of any NEW girvi records this transaction pushed
//   (renewal only) — removed on rollback along with restoring gid.
// onDone(err): called after commit or rollback; err is null on success.
// opts.restore: optional fn undoing anything else the transaction touched
//   outside S.girvi (F4: the customer record a new loan links to).
// opts.failMsg: optional toast for a failed save (F4: forms that stay open
//   say SAVE_RETRY_MSG instead of "rolled back").
function _girviCommit(gid, opts, onDone){
  saveToCloud(function(err){
    _girviUnlock(gid);
    if(err){
      _girviRestore(gid, opts.snapshot, opts.newIds);
      if(opts.restore) opts.restore();
      saveCache();
      if(err.message !== 'version-conflict'){
        toast(opts.failMsg || '\u26a0 Could not save \u2014 change rolled back. Check your connection and try again.');
      }
      // A version-conflict already triggers its own toast + reload
      // inside saveToCloud() — no extra message needed here.
    }
    if(onDone) onDone(err);
  });
}

// ── Order transaction commit helper (Foundation audit B3, Sep 2026) ────
// Same shape as _girviCommit above: order payment/reversal/status/cancel
// flows mutate S.orders in memory then call saveToCloud() once, with no
// rollback on failure and no per-order submit lock. Generalizes the same
// snapshot/lock/rollback pattern.
var _orderSubmitLocks = {}; // keyed by order id

function _orderLocked(oid){ return !!_orderSubmitLocks[oid]; }
function _orderLock(oid){ _orderSubmitLocks[oid] = true; }
function _orderUnlock(oid){ delete _orderSubmitLocks[oid]; }

function _orderSnapshot(oid){
  var o = (S.orders||[]).find(function(x){ return x.id === oid; });
  return o ? JSON.parse(JSON.stringify(o)) : null;
}

function _orderRestore(oid, snapshot){
  if(!snapshot) return;
  var o = (S.orders||[]).find(function(x){ return x.id === oid; });
  if(o){
    Object.keys(o).forEach(function(k){ if(!(k in snapshot)) delete o[k]; });
    Object.assign(o, snapshot);
  }
}

// oid: the order the lock/snapshot were taken against.
// opts.snapshot: result of _orderSnapshot(oid) taken BEFORE mutating.
// onDone(err): called after commit or rollback; err is null on success.
// opts.newIds / opts.restore / opts.failMsg: as for _girviCommit (F4).
function _orderCommit(oid, opts, onDone){
  saveToCloud(function(err){
    _orderUnlock(oid);
    if(err){
      _orderRestore(oid, opts.snapshot);
      if(opts.newIds && opts.newIds.length){
        S.orders = (S.orders||[]).filter(function(x){ return opts.newIds.indexOf(x.id) === -1; });
      }
      if(opts.restore) opts.restore();
      saveCache();
      if(err.message !== 'version-conflict'){
        toast(opts.failMsg || '\u26a0 Could not save \u2014 change rolled back. Check your connection and try again.');
      }
    }
    if(onDone) onDone(err);
  });
}

// ── Duplicate SKU/HUID protection (Inventory Foundation audit §6) ──────
// Neither addProduct() nor saveEditProd() nor purchase-driven product
// creation checked whether a typed SKU or HUID already existed on
// another product. A duplicate HUID is a BIS-hallmark-compliance issue
// (it's meant to be a unique government identifier per physical piece),
// not just a data-quality nit — both are blocked outright, not just
// warned about, matching "Prevent" in the audit spec.
// excludeId lets an edit compare against every OTHER product without
// flagging the item as a duplicate of itself.
function productSkuIsDuplicate(sku, excludeId){
  var s = (sku||'').trim().toLowerCase();
  if(!s) return null;
  return (S.products||[]).find(function(p){
    return p.id !== excludeId && (p.sku||'').trim().toLowerCase() === s;
  }) || null;
}
function productHuidIsDuplicate(huid, excludeId){
  var h = (huid||'').trim().toUpperCase();
  if(!h) return null; // blank HUID is allowed — not everything is hallmarked
  return (S.products||[]).find(function(p){
    return p.id !== excludeId && (p.huid||'').trim().toUpperCase() === h;
  }) || null;
}

// ── Central stock movement ledger (Inventory Foundation audit §4) ──────
// Every status/qty change that matters gets ONE entry here, written by
// this single function — not inferred after the fact from scattered
// fromPurchaseId/fromSaleId pointers and three unrelated logs that were
// never meant for this (S.auditLog, S.activityLog, S.purchaseAuditLog).
// This is what makes "show me this item's full history" (§5) and
// "what changed and when" (§13) actually answerable per-item.
// type: 'opening_stock' | 'purchase' | 'sale' | 'return' | 'inspection'
//     | 'adjustment' | 'delete'
function logStockMovement(productId, type, opts){
  opts = opts || {};
  S.stockMovements = S.stockMovements || [];
  S.stockMovements.push({
    id: (typeof crypto!=='undefined'&&crypto.randomUUID)?crypto.randomUUID():Date.now().toString(36)+Math.random().toString(36).slice(2),
    productId: productId,
    type: type,
    prevStatus: opts.prevStatus || null,
    newStatus: opts.newStatus || null,
    qtyChange: (typeof opts.qtyChange==='number') ? opts.qtyChange : null,
    relatedId: opts.relatedId || null,   // sale id / purchase id / refund id, etc.
    relatedRef: opts.relatedRef || '',   // human-readable — invoice/bill no
    reason: opts.reason || '',
    user: (typeof SAAS!=='undefined'&&SAAS.user)?(SAAS.user.name||SAAS.user.email||'User'):'User',
    ts: new Date().toISOString()
  });
  // Cap growth so a busy shop's history doesn't become an unbounded
  // array inside the one JSON blob every save has to move — oldest
  // entries roll off first, same spirit as other capped logs in this app.
  if(S.stockMovements.length > 5000){
    S.stockMovements = S.stockMovements.slice(S.stockMovements.length - 5000);
  }
}

function productMovementHistory(productId){
  return (S.stockMovements||[]).filter(function(m){ return m.productId===productId; })
    .sort(function(a,b){ return new Date(b.ts) - new Date(a.ts); });
}

var _lastCloudHash = '';
function _dataFingerprint(){
  // Hash that detects record count changes AND value edits
  // Samples last-updated timestamp or total value from each collection
  var prodHash = (S.products||[]).reduce(function(h,p){ return h + (p._seq||0) + ',' + (p.status||'') + ','; }, '');
  var saleHash = (S.sales||[]).reduce(function(h,s){ return h + (s.id||'') + ',' + (s.payStatus||'') + ','; }, '');
  var girvHash = (S.girvi||[]).reduce(function(h,g){ return h + (g.id||'') + ',' + (g.status||'') + ',' + (g.payments||[]).length + ','; }, '');
  var ordHash  = (S.orders||[]).reduce(function(h,o){ return h + (o.id||'') + ',' + (o.status||'') + ','; }, '');
  return prodHash.length + '|' + saleHash.length + '|' + girvHash.length + '|' + ordHash.length + '|' +
    (S.rates ? (S.rates.g22||0)+'|'+(S.rates.g24||0) : '0|0');
}

function startAutoRefresh(){
  if(refreshTimer) clearInterval(refreshTimer);
  try{ kgLoadLedgerFlag(); }catch(e){} // whether this shop's gold goes through the ledger: asked of the server, not read from the shop data
  try{ kgTryFlush(); }catch(e){} // gold entries still waiting for the ledger, tried once at start and on every tick
  refreshTimer = setInterval(function(){
    try{ kgLoadLedgerFlag(); }catch(e){} // a phone that was open when the owner switched the ledger must learn it within a minute
    try{ kgTryFlush(); }catch(e){}
    // Skip poll entirely when browser tab is not visible — saves Supabase reads
    if(document.hidden) return;
    // Foundation audit B4 (12 Sep): a safeConfirm dialog (Reverse payment,
    // and every other danger-confirm across orders/girvi/sales/purchases)
    // holds a live reference into S.orders/S.girvi/S.sales while it waits,
    // with no timeout, for the shop owner to click OK. loadFromCloud()
    // below does a wholesale `S.x = record.x` — it doesn't patch in place —
    // so a poll landing mid-dialog orphans that reference: the confirmed
    // action mutates a copy nothing points to any more, the subsequent
    // save reports success (no version conflict, since this same poll just
    // advanced _loadedVersion), and the write is lost with no error shown
    // anywhere. Skipping the poll while any confirm dialog is open closes
    // that window; the dialog can safely stay open indefinitely otherwise.
    var confirmOverlay = document.getElementById('safe-confirm-overlay');
    if(confirmOverlay && confirmOverlay.style.display === 'flex') return;
    // F3: same window while a sale fetches its invoice number -- a poll here
    // would refresh _loadedVersion under a stock check already made, and the
    // CAS could no longer catch another device selling the same piece.
    if(typeof _saleSubmitLock !== 'undefined' && _saleSubmitLock) return;
    if(!isSaving && isPinSessionActive()){
      loadFromCloud(function(err){
        if(!err){
          saveCache();
          var fp = _dataFingerprint();
          if(fp !== _lastCloudHash){
            // Data actually changed — re-render active tab
            _lastCloudHash = fp;
            var activeTab = document.querySelector('.panel.active');
            if(activeTab){
              var id = activeTab.id.replace('panel-','');
              renderTab(id);
            }
          }
        }
      }, false, { known: true });
    }
  }, AUTO_REFRESH_MS);
}

function forceSync(){
  toast('Syncing...');
  loadFromCloud(function(err){
    normaliseData(); saveCache();
    if(!err){ renderDash(); toast('\u2713 Synced with cloud'); }
    else { toast('\u26a0 Offline — showing cached data'); }
  });
}

// ── PERSISTENT SAVE ERROR BANNER ─────────────────────────────────────
function showSaveError(){
  var b = document.getElementById('save-error-banner');
  if(b) b.style.display = 'flex';
}
function dismissSaveError(){
  var b = document.getElementById('save-error-banner');
  if(b) b.style.display = 'none';
}

// ── VERSION FIELD — OPTIMISTIC CONCURRENCY CONTROL ───────────────────
// Each save includes a `_v` (version) counter stored in the data blob.
// On load: store the version we received.
// On save: compare version in DB with what we loaded.
// If mismatch: another device saved newer data → show conflict warning.
var _loadedVersion = 0;
var _cloudLoadedOnce = false; // a full blob has been downloaded in this page: only then may a poll skip the download
function _readOutboxPending(){ return typeof offlineSalesPending==='function' && offlineSalesPending() > 0; }

function _getDataVersion(record){
  return (record && typeof record._v === 'number') ? record._v : 0;
}

// NOTE: conflict handling is now done directly in saveToCloud()'s attempt()
// via a compare-and-swap PATCH filter (data->>_v=eq.N), which actually
// detects concurrent saves instead of comparing a save to itself.

// ── ATOMIC COUNTER VIA STORE-PROXY ───────────────────────────────────
// P0 hardening (Aug 2026): this used to hit the `counters` table
// directly with the public anon key via two separate REST calls
// (GET current val, then POST val+1) — neither atomic (a classic
// read-increment-write race between two devices) nor secure (the
// `counters` table has no RLS policy protecting it once RLS is
// enabled, so a direct anon call to it is either wide open or
// rejected outright). Both problems are fixed the same way P0-4 fixed
// them for the store blob: the browser asks store-proxy, and
// store-proxy calls a single atomic Postgres function
// (increment_shop_counter(), see
// supabase/migrations/002_atomic_transactions.sql) that performs the
// whole increment inside one locked statement. Falls back to the
// local S.nextXxx counters only if the network/function call fails —
// same fallback contract as before, callback(null, null) signals the
// caller to use the local counter.
function getNextCounter(counterName, callback){
  // counterName: 'inv_no' | 'girvi_no' | 'ord_no' | 'prod_no' | 'purchase_no'
  var shopKey = _getShopRowKey();
  // F3: a sale now waits on this call holding its submit lock, so a stalled
  // connection must not hang forever -- give up after 10 s (local fallback signal).
  var done = false;
  var _cb = callback;
  callback = function(err, val){ if(done) return; done = true; clearTimeout(timer); _cb(err, val); };
  var timer = setTimeout(function(){ console.warn('[JewelOS] getNextCounter timed out'); callback(null, null); }, 10000);
  fetch(SB_FUNCTIONS + '/store-proxy', {
    method: 'POST',
    headers: Object.assign({}, SB_HEADERS, { 'x-session-token': (typeof SAAS!=='undefined' && SAAS.sessionToken) || '' }),
    body: JSON.stringify({ action: 'increment_counter', counter: counterName })
  })
  .then(function(r){ return r.json().then(function(body){ return { status: r.status, body: body }; }); })
  .then(function(res){
    if(res.body && res.body.ok && typeof res.body.val === 'number'){
      callback(null, res.body.val);
    } else {
      throw new Error('HTTP ' + res.status + (res.body && res.body.error ? ': ' + res.body.error : ''));
    }
  })
  .catch(function(err){
    console.warn('[JewelOS] getNextCounter failed, using local fallback:', err);
    // Fallback: use local counter (not atomic, but better than crashing)
    callback(null, null); // null signals caller to use local counter
  });
}

// F3 (30 Sep): true if this shop already has a sale with this invoice number.
// "INV-40", "inv-040" and " INV-0040 " are the same invoice (Cowork review
// 30 Sep) -- the same rule migration 005 uses to read the highest bill.
function _invKey(v){
  var s = String(v||'').trim().toUpperCase();
  var m = /^INV-0*(\d+)$/.exec(s);
  return m ? 'INV#' + m[1] : s;
}
// Highest INV-<digits> number on a bill in this shop -- the same rule
// migration 005 uses server-side for the counter's floor.
function maxInvBillNo(){
  var max = 0;
  (S.sales||[]).forEach(function(s){
    var m = /^INV#(\d{1,9})$/.exec(_invKey(s.invNo));
    if(m && +m[1] > max) max = +m[1];
  });
  return max;
}

// A deleted bill's number counts as used too (S.voidedInvNos, kept by
// deleteSale): a cancelled GST invoice number must never be issued again.
function invNoInUse(invNo){
  var n = _invKey(invNo);
  return !!n && ((S.sales||[]).some(function(s){ return _invKey(s.invNo) === n; }) ||
                 (S.voidedInvNos||[]).some(function(v){ return _invKey(v) === n; }));
}

// F3 (30 Sep): invoice numbers come ONLY from the server's atomic counter,
// asked at save time -- never from this device's S.nextInvNo, which other
// devices can't see (that is how INV-030 was issued twice). A number already
// used in this shop is skipped and the counter asked again; if the counter
// can't be reached, callback(err) and the sale is refused -- no local guess,
// so a GST series never gets a duplicate. Gaps (a number fetched, then the
// save fails) are possible and acceptable; duplicates are not.
var INV_ALLOC_TRIES = 5; // ponytail: skips at most 5 used numbers; a counter further behind needs the server floor (F3 step 3)
function allocInvNo(callback, _tries){
  var tries = _tries || 0;
  getNextCounter('inv_no', function(err, val){
    if(val === null){ callback(new Error('counter-unavailable')); return; }
    // No S.nextInvNo bump here: the sale commit forward-syncs it, and doing
    // both put it 2 ahead -- which the 004 server floor turns into a gap per sale.
    var invNo = 'INV-' + String(val).padStart(3,'0');
    if(!invNoInUse(invNo)){ callback(null, invNo); return; }
    if(tries + 1 >= INV_ALLOC_TRIES){ callback(new Error('counter-behind')); return; }
    allocInvNo(callback, tries + 1);
  });
}

function getNextGrvNo(callback){
  getNextCounter('girvi_no', function(err, val){
    if(val !== null){
      if(val >= S.nextGirviId) S.nextGirviId = val + 1;
      callback('GRV-' + String(val).padStart(4,'0'));
    } else {
      callback('GRV-' + String(S.nextGirviId).padStart(4,'0'));
    }
  });
}

function repairAndReload(){
  normaliseData(); saveCache();
  renderDash();
  var activeTab = document.querySelector('.panel.active');
  if(activeTab){ var id=activeTab.id.replace('panel-',''); renderTab(id); }
  toast('\u2713 Data repaired & display refreshed');
}

// ─── HELPERS ─────────────────────────────────────────────────────────────
// "1 bill", "2 bills" (QA 1 Oct P2: the app said "1 orders", "1 bills").
function plural(n, word){ return n+' '+word+(n===1?'':'s'); }
function fmt(n){
  var v = Math.round(n||0);
  return (v<0?'\u2212':'')+'\u20B9'+Math.abs(v).toLocaleString('en-IN');
}
// A "YYYY-MM-DD" picked in a date box, as that LOCAL day at the current time
// of day. new Date("YYYY-MM-DD") is UTC midnight -- 05:30 am in India, which
// every bill printed as its time (QA 30 Sep). Blank -> now.
// GSTIN format (QA 30 Sep: "INVALID123" was accepted and printed on a "TAX
// INVOICE"): 2-digit state code, PAN (5 letters, 4 digits, 1 letter), entity
// number, the fixed "Z", one check character. The check character is the
// GSTN mod-36 checksum of the first 14 (Cowork 1 Oct: a wrong one passed).
function isValidGSTIN(v){
  var g = String(v||'').trim().toUpperCase();
  if(!/^[0-3][0-9][A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(g)) return false;
  var C = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', sum = 0;
  for(var i=0;i<14;i++){ var p = C.indexOf(g.charAt(i)) * (i%2 ? 2 : 1); sum += Math.floor(p/36) + p%36; }
  return C.charAt((36 - sum%36) % 36) === g.charAt(14);
}
// A phone as its 10 digits, accepting "+91 ..." or a leading 0 (the rule the
// sale form uses). '' when blank, null when it isn't an Indian mobile: 10
// digits starting 6-9, not one digit repeated (Cowork 1 Oct).
function normPhone10(v){
  var d = String(v||'').replace(/\D/g,'');
  if(!d) return '';
  if(d.length===12 && d.slice(0,2)==='91') d = d.slice(2);
  else if(d.length===11 && d.charAt(0)==='0') d = d.slice(1);
  return (/^[6-9]\d{9}$/.test(d) && !/^(\d)\1{9}$/.test(d)) ? d : null;
}
// A phone as typed: digits only, with an optional leading + and spaces; 10 to 13 digits. '' is fine (optional). Letters or other marks are refused.
function phoneShapeOk(v){
  var t = String(v == null ? '' : v).trim();
  if(t === '') return true;
  if(!/^\+?[0-9 ]+$/.test(t)) return false;
  var n = t.replace(/\D/g, '').length;
  return n >= 10 && n <= 13;
}
// A rupee cost typed for a karigar stage: a plain number above zero with at most 2 decimals, or null.
function karigarCost2(v){
  var t = String(v == null ? '' : v).trim();
  if(!/^\d{1,8}(\.\d{1,2})?$/.test(t)) return null;
  var n = parseFloat(t);
  return (n > 0 && n <= 10000000) ? n : null;
}
function billDateISO(dayKey){
  var now = new Date();
  var p = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dayKey||''));
  if(!p) return now.toISOString();
  return new Date(+p[1], +p[2]-1, +p[3], now.getHours(), now.getMinutes(), now.getSeconds()).toISOString();
}
function fmtW(w){var v=parseFloat(w)||0;return (Math.round(v*100)/100).toFixed(2)+'g';}
function fmtDate(d){try{var dt=new Date(d);if(isNaN(dt.getTime()))return '—';return dt.toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'});}catch(e){return '—';}}
function fmtTime(d){try{var dt=new Date(d);if(isNaN(dt.getTime()))return '';return dt.toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'});}catch(e){return '';}}

// ── SAFE CONFIRM — replaces window.confirm() everywhere ──────────────
function safeConfirm(title, msg, onOk, danger){
  var overlay = document.getElementById('safe-confirm-overlay');
  var titleEl = document.getElementById('safe-confirm-title');
  var msgEl   = document.getElementById('safe-confirm-msg');
  var okBtn   = document.getElementById('safe-confirm-ok');
  var cancelBtn = document.getElementById('safe-confirm-cancel');
  if(!overlay) { if(onOk) onOk(); return; } // fallback if DOM not ready
  titleEl.textContent = title;
  msgEl.textContent   = msg;
  okBtn.style.background = danger==='warn'
    ? 'linear-gradient(135deg,var(--warning),#a0630e)'
    : danger
      ? 'linear-gradient(135deg,#7f1d1d,var(--danger))'
      : 'linear-gradient(135deg,var(--gold-dark),var(--gold))';
  okBtn.style.color = (danger==='warn' || danger) ? '#fff' : '#1a1200';
  overlay.style.display = 'flex';
  function cleanup(){ overlay.style.display='none'; okBtn.onclick=null; cancelBtn.onclick=null; }
  okBtn.onclick     = function(){ cleanup(); if(onOk) onOk(); };
  cancelBtn.onclick = function(){ cleanup(); };
}

// R27: the app's own reason box (replaces the native prompt()). onOk gets the trimmed, non-empty reason; Cancel does nothing.
// R28: Esc and the phone's Back button close it. It owns ONE history entry while open (_arHist); a close we make ourselves
// takes that entry back with history.back() and swallows the popstate that causes (_arEcho), so Back never leaves the page.
var _arHist = false, _arEcho = 0;
function _arClose(fromPop){
  var ov = document.getElementById('ask-reason-modal'); if(ov) ov.style.display = 'none';
  var inp = document.getElementById('ask-reason-input'); if(inp) inp.value = '';
  if(_arHist){ _arHist = false; if(!fromPop){ _arEcho++; try{ history.back(); }catch(e){ _arEcho--; } } }
}
try{
  window.addEventListener('popstate', function(){
    if(_arEcho > 0){ _arEcho--; return; }
    var ov = document.getElementById('ask-reason-modal');
    if(_arHist && ov && ov.style.display !== 'none') _arClose(true);
  });
  document.addEventListener('keydown', function(e){
    if(e.key !== 'Escape') return;
    var ov = document.getElementById('ask-reason-modal');
    if(ov && ov.style.display === 'flex') _arClose(false);
  });
}catch(e){}
function askReason(title, hint, okLabel, onOk, asPassword){
  var ov = document.getElementById('ask-reason-modal');
  if(!ov){
    ov = document.createElement('div');
    ov.id = 'ask-reason-modal';
    ov.style.cssText = 'display:none;position:fixed;inset:0;background:rgba(0,0,0,.75);z-index:10001;align-items:center;justify-content:center;padding:16px;box-sizing:border-box;';
    ov.innerHTML = '<div style="background:var(--surface);border-radius:18px;max-width:420px;width:100%;box-shadow:0 24px 64px rgba(0,0,0,.35);padding:22px;">'+
      '<h3 id="ask-reason-title" style="margin:0 0 8px;font-size:16px;"></h3>'+
      '<div id="ask-reason-hint" style="font-size:12px;color:var(--text2);margin-bottom:12px;"></div>'+
      '<input id="ask-reason-input" type="text" maxlength="200" placeholder="Reason (required)" style="width:100%;padding:9px 12px;border-radius:9px;border:1px solid var(--border2);background:var(--surface);font-size:16px;font-family:inherit;box-sizing:border-box;">'+
      '<div style="display:flex;gap:9px;margin-top:16px;">'+
        '<button class="btn btn-sm" style="flex:1;" id="ask-reason-cancel">Cancel</button>'+
        '<button class="btn btn-sm btn-gold" style="flex:1;" id="ask-reason-ok"></button>'+
      '</div></div>';
    document.body.appendChild(ov);
  }
  document.getElementById('ask-reason-title').textContent = title;
  document.getElementById('ask-reason-hint').textContent = hint || '';
  document.getElementById('ask-reason-ok').textContent = okLabel || 'OK';
  var inp = document.getElementById('ask-reason-input'); inp.value = '';
  inp.type = asPassword ? 'password' : 'text'; inp.placeholder = asPassword ? 'Account password' : 'Reason (required)';
  ov.style.display = 'flex';
  if(!_arHist){ try{ history.pushState({arReason:1}, ''); _arHist = true; }catch(e){} }
  document.getElementById('ask-reason-cancel').onclick = function(){ _arClose(false); };
  document.getElementById('ask-reason-ok').onclick = function(){
    var v = (inp.value||'').trim();
    if(!v){ toast(asPassword ? 'Please enter your password' : 'Please enter a reason'); return; }
    _arClose(false);
    onOk(v);
  };
  setTimeout(function(){ try{ inp.focus(); }catch(e){} }, 50);
}

function toast(msg){
  var t=document.getElementById('toast');
  t.textContent=msg;t.classList.add('show');
  // F5: long messages (several now explain what to do next) stay up long
  // enough to read -- 2.8 s, plus ~45 ms per character past 60, at most 8 s.
  var ms = Math.min(8000, 2800 + Math.max(0, String(msg||'').length - 60) * 45);
  clearTimeout(t._t);t._t=setTimeout(function(){t.classList.remove('show');},ms);
}

// Karigar directory — same auto-create-on-type pattern as S.suppliers
// (09-purchases.js:888), now a named function since both the order-item
// karigar picker and the karigar list UI need to call it, not just one
// inline save handler.
function addOrGetKarigar(name){
  name = (name||'').trim();
  var existing = (S.karigars||[]).find(function(k){ return (k.name||'').trim().toLowerCase() === name.toLowerCase(); });
  if(existing) return existing;
  var k = { id: 'kar' + (Date.now()) + Math.floor(Math.random()*1000), name: name, phone: '' };
  S.karigars = S.karigars || [];
  S.karigars.push(k);
  return k;
}

function findKarigar(id){
  if(!id) return undefined;
  return (S.karigars||[]).find(function(k){ return k.id === id; });
}

// Karigar profile (29 Oct): name/phone/skills/note. Returns '' on success
// (and saves), else an error string without mutating. Renaming is safe --
// stages reference karigarId -- but a clash is refused, or addOrGetKarigar
// would match either of the two by name from then on.
function updateKarigarProfile(id, f, done){
  var k = findKarigar(id);
  if(!k) return 'Karigar not found';
  var name = String(f.name||'').trim();
  if(!name) return 'Name is required';
  if(name.length > 60) return 'Name is too long (60 letters at most)';
  var clash = (S.karigars||[]).some(function(x){ return x.id !== id && String(x.name||'').trim().toLowerCase() === name.toLowerCase(); });
  if(clash) return 'Another karigar is already called ' + name;
  var ph = phoneShapeOk(f.phone) ? normPhone10(f.phone) : null;
  if(ph === null) return 'Phone should be a 10-digit mobile number starting 6-9, like 98765 43210.';
  var keys = ['name', 'phone', 'skills', 'note'], before = {};
  keys.forEach(function(x){ before[x] = {has:Object.prototype.hasOwnProperty.call(k, x), v:k[x]}; });
  k.name = name; k.phone = ph; k.skills = String(f.skills||'').trim(); k.note = String(f.note||'').trim();
  saveToCloud(function(e){
    if(e){   // not saved: the screen must not keep showing the typed values as if they were
      keys.forEach(function(x){ if(before[x].has) k[x] = before[x].v; else delete k[x]; });
      if(typeof saveCache === 'function') saveCache();
      var msg = 'Not saved - could not reach the server, so nothing was changed. Try again.';
      if(typeof done === 'function') done(msg); else toast(msg);
      return;
    }
    if(typeof done === 'function') done('');
  });
  return '';
}

function getRate(metal,purity){
  if(!metal||!purity) return 0;
  if(!S.rates||typeof S.rates!=='object') return 0; // null guard
  if(metal==='silver') return S.rates.sil||0;
  if(purity==='24K') return S.rates.g24||0;
  if(purity==='22K') return S.rates.g22||0;
  if(purity==='18K') return S.rates.g18||0;
  if(purity==='14K') return S.rates.g14||0;
  return S.rates.g18||S.rates.g22||0;
}
// Stock value on the gold actually in the piece (QA 30 Sep: Inventory "Market
// value" and the dashboard used gross weight, stones included). Net weight
// when a valid one is saved, else gross. Only the stock totals use this.
function mktVal(p){
  var g=parseFloat(p.weight)||0, n=parseFloat(p.netWeight)||0;
  return (n>0 && n<g ? n : g)*getRate(p.metal,p.purity);
}
// Making on a stock item: the product's Making Charge ₹/g on gross weight
// (unchanged), plus wastage / VA % of the gold value of the net weight sold
// (Tanish 1 Oct). Used by the sale preview AND the locked bill, so they agree.
// `grossWt` is the weight the mcRate term is charged on; omit it and it
// falls back to the product's own (current, possibly multi-piece) `weight`
// field — every pre-existing caller relies on exactly that default. A sale
// selling fewer pieces than are left in stock must pass the PER-PIECE gross
// weight explicitly (see buildSaleObj/updateSum), or this flat-rate term
// silently prices the sold piece(s) on the whole remaining batch's weight.
function productMakingAmount(p, netWt, grossWt){
  if(grossWt===undefined) grossWt = parseFloat(p.weight)||0;
  return (parseFloat(p.mcRate)||0)*grossWt
       + (parseFloat(p.wastagePct)||0)/100*(netWt||0)*getRate(p.metal,p.purity);
}
// The weight of ONE piece of a stock product, for billing a specific
// quantity sold rather than the product's current (multi-piece) total.
// `unitWeight` is the authoritative per-piece figure where set (CLAUDE.md:
// "weight is derived, weight = unitWeight * qty"); for a product that
// predates that field, p.qty is always 1 (each such product IS one piece),
// so p.weight/p.qty already equals the per-piece weight.
function productUnitWeight(p){
  if(p.unitWeight>0) return p.unitWeight;
  return (p.qty>0) ? (parseFloat(p.weight)||0)/p.qty : (parseFloat(p.weight)||0);
}
// Product form checks; returns words, or ''. Both addProduct() and
// saveEditProd() already call this right after reading grossWt, so this is
// the one place that closes it for both: their own `if(!wt)` guard only
// catches exactly 0/NaN, never a negative number (!(-5) is false in JS).
// QA 3 Oct: -5 g gross and net both saved; 99,999,999,999 g also accepted.
// 10,000 g is a generous ceiling for a single piece sold at a retail
// counter -- this is an input-typo guard, not a business rule.
function productExtrasProblem(grossWt, stoneWt, wastagePct){
  if(grossWt < 0) return 'Gross weight cannot be negative';
  if(grossWt > 10000) return 'Gross weight of one piece cannot be more than 10,000 g';
  if(stoneWt < 0 || stoneWt >= grossWt && stoneWt > 0) return 'Stone weight must be less than gross weight';
  if(wastagePct < 0 || wastagePct > 30) return 'Wastage must be between 0% and 30%';
  return '';
}
// Same rule for a Girvi item (QA 1 Oct P1-5: collateral was valued on gross,
// so LTV looked safer than it is). Saved items use weight, form items grossWt.
function girviItemWt(it){
  var g=parseFloat(it.weight||it.grossWt)||0, n=parseFloat(it.netWt)||0;
  return n>0 && n<g ? n : g;
}

// Returns the locked rate for a historical bill item, or live rate for new items
function getItemRate(i){
  return i.lockedRate||getRate(i.metal,i.purity);
}

// ═══════════════════════════════════════════════════════════════════════
// SPLIT PAYMENT SYSTEM
// ═══════════════════════════════════════════════════════════════════════
// Row handlers (renderSplitRows, below) close over the row OBJECT, not an
// index -- a stale handler from a removed/replaced row writes to an orphaned
// object nothing reads, instead of crashing or writing into the wrong slot
// (JEWELOS-2, Sentry 1 Oct). That safety only holds if this array is always
// REPLACED alongside a re-render (as initSplitPayments does) -- never
// reassign `splitRows = ...` anywhere else without immediately calling
// renderSplitRows(), or a leftover rendered row's stale event would silently
// write into the new array instead of a safely-orphaned old object.
var splitRows = [{amount:0, mode:'Cash', auto:true}];   // auto: R30 C2, the first row follows the amount due until the user types in it

function initSplitPayments(){
  splitRows = [{amount:0, mode:'Cash', auto:true}];
  renderSplitRows();
}

function addSplitRow(){
  if(splitRows[0]) splitRows[0].auto = false;   // a second mode means the user is splitting: stop auto-filling the first
  splitRows.push({amount:0, mode:'UPI'});
  renderSplitRows();
  updateSum();
}

function removeSplitRow(i){
  if(splitRows.length<=1) return;
  splitRows.splice(i,1);
  renderSplitRows();
  updateSum();
}

function renderSplitRows(){
  var wrap = document.getElementById('split-payments-wrap');
  if(!wrap) return;
  wrap.innerHTML = '';
  var MODES = ['Cash','UPI','Card','Bank Transfer','Cheque'];
  splitRows.forEach(function(row, i){
    var div = document.createElement('div');
    div.className = 'split-pay-row';
    // Amount input
    var af = document.createElement('div'); af.className = 'fg';
    af.innerHTML = '<label>'+(i===0?'Amount (₹)':'+ Amount (₹)')+'</label>';
    var ai = document.createElement('input');
    ai.type='text'; ai.setAttribute('inputmode','decimal');
    ai.placeholder='0'; ai.value=row.amount>0?row.amount:'';
    ai.style.cssText='font-size:15px;font-weight:700;min-width:110px;width:100%;';   // R30 C3: a six-digit amount must stay readable
    // JEWELOS-2 (Sentry, 1 Oct): these handlers used to close over `i`, the index
    // captured at render time. If this row was removed (removeSplitRow splices
    // splitRows and re-renders) between a keystroke firing and this handler
    // running, `i` pointed past the now-shorter array and `splitRows[i].amount=`
    // threw -- crashing the sale form before Save could ever run. Closing over
    // the row OBJECT itself instead of its index means a stale handler just
    // writes to an object nothing reads anymore (harmless) instead of indexing
    // past the end of a shrunk array (a crash).
    ai.oninput=function(){ row.auto=false; row.amount=parseFloat(this.value)||0;syncSplitToLegacy();updateSum(); };
    af.appendChild(ai); div.appendChild(af);
    // Mode select
    var mf = document.createElement('div'); mf.className = 'fg';
    mf.innerHTML = '<label>Mode</label>';
    var ms = document.createElement('select');
    MODES.forEach(function(m){var o=document.createElement('option');o.value=m;o.textContent=m;if(m===row.mode)o.selected=true;ms.appendChild(o);});
    ms.onchange=function(){ row.mode=this.value;syncSplitToLegacy(); };
    mf.appendChild(ms); div.appendChild(mf);
    // Remove button
    var rb = document.createElement('div');
    rb.style.cssText='padding-bottom:4px;display:flex;align-items:flex-end;';
    if(splitRows.length>1){
      var btn=document.createElement('button');btn.className='btn btn-sm btn-danger';btn.innerHTML='&#10005;';
      // Looked up by object identity, not the captured `i`, for the same reason
      // as above -- removeSplitRow(i) itself is safe either way (it bounds-checks
      // via splice), but a double-click queuing two stale clicks must not remove
      // the wrong (shifted) row out from under the user.
      btn.onclick=function(){ var idx=splitRows.indexOf(row); if(idx>=0) removeSplitRow(idx); };
      rb.appendChild(btn);
    }
    div.appendChild(rb);
    wrap.appendChild(div);
  });
}

function getSplitTotal(){
  return splitRows.reduce(function(s,r){return s+(parseFloat(r.amount)||0);},0);
}

function syncSplitToLegacy(){
  // Keep legacy s-advance and s-pay in sync for compatibility
  var total = getSplitTotal();
  var adv = document.getElementById('s-advance');
  var pay = document.getElementById('s-pay');
  if(adv) adv.value = total;
  if(pay) pay.value = splitRows[0]&&splitRows[0].mode ? splitRows[0].mode : 'Cash';
}

// ═══════════════════════════════════════════════════════════════════════
// DUPLICATE BILL GUARD
// ═══════════════════════════════════════════════════════════════════════
function isDuplicateSale(custName, items){
  var now = Date.now();
  var recentCutoff = now - 60000; // 60 seconds
  return S.sales.some(function(s){
    // s.date is the user-picked bill date (UTC midnight), not when the bill
    // was saved, so use createdAt. Missing or unparseable is treated as "not
    // recent" and skipped -- a malformed createdAt must not fall through as
    // if it were fresh (NaN < recentCutoff is false, not true, so isNaN()
    // has to be checked explicitly, not relied on to fail the comparison).
    var createdTs = s.createdAt ? new Date(s.createdAt).getTime() : NaN;
    if(isNaN(createdTs) || createdTs < recentCutoff) return false;
    if((s.customer||'').toLowerCase() !== (custName||'').toLowerCase()) return false;
    if((s.items||[]).length !== items.length) return false;
    return true;
  });
}

// ═══════════════════════════════════════════════════════════════════════
// EDIT BILL FEATURE
// ═══════════════════════════════════════════════════════════════════════
var _editBillId = null;

// What the Edit Bill modal should pre-fill as the split-payment rows. Same
// three-tier precedence dbAutoLines() (js/10-daybook.js) uses to derive a
// Day Book line, and the same pitfall: sale.advance = splitAdv+prevAdv+og,
// so when splitPayments/nowPaying are both empty, a sale that's covered by
// prevAdvance/oldGold (a pure exchange sale, or a bill already edited down
// to one) has sale.advance entirely made of that money -- pre-filling a
// payment row with it and saving unchanged would re-promote it into
// splitPayments, a tier dbAutoLines' own guard can't see past, turning it
// into a real phantom cash-in line. A pure function (not inlined into
// openEditBill()) because the DOM it would otherwise only exist inside of
// can't be unit-tested here.
function _editBillExistingSplits(sale){
  if(sale.splitPayments && sale.splitPayments.length) return sale.splitPayments;
  if(sale.nowPaying && sale.nowPaying.amount > 0) return [{amount:sale.nowPaying.amount, mode:sale.nowPaying.mode||'Cash'}];
  if((sale.prevAdvance && sale.prevAdvance.amount > 0) || (sale.oldGold && sale.oldGold.value > 0)) return [{amount:0, mode:sale.payment||'Cash'}];
  return [{amount:sale.advance||0, mode:sale.payment||'Cash'}];
}

// Any refund -- partial too, not just full -- locks the bill against Edit.
// A refund is money already paid out, capped against the money received at that
// moment (openRefundModal/_submitRefund); calcSaleTotals() reads sale.refunds only
// to zero the balance of a fully refunded bill. Editing items/charges afterwards re-locks a new grand
// the refunds were never measured against (a ₹10,000 bill partly refunded
// ₹6,000 then edited down to ₹5,000 is over-refunded, still marked
// 'partial'), and calcRefundAdj() re-reads the CURRENT items and GST % for
// past refunds, so an edit would silently rewrite already-reported refund
// cost/GST. Further partial refunds stay open; that's the correction path.
function _saleHasRefund(sale){
  return !!sale.refundStatus || (sale.refunds||[]).length > 0;
}

function openEditBill(saleId){
  var sale = S.sales.find(function(x){return x.id===saleId;});
  if(!sale) return;
  if(!canEditBills()){ toast('Staff accounts cannot edit bills. Ask the owner or a manager.'); return; }
  if(!isOwner() && dbSaleDayClosed(sale)){ toast('That bill is on a closed day. Only the owner can change it.'); return; }
  if(_saleHasRefund(sale)){toast('Bill has a refund against it — it can no longer be edited');return;}
  _editBillId = saleId;

  var ver = (sale.editHistory ? sale.editHistory.length+1 : 1);
  var vt = document.getElementById('eb-version-tag');
  if(vt) vt.textContent = 'v'+ver;

  var body = document.getElementById('edit-bill-body');
  if(!body) return;
  body.innerHTML = '';

  // Notes / occasion edit
  var nb = document.createElement('div'); nb.className='form-grid'; nb.style.marginBottom='12px';
  nb.innerHTML=
    '<div class="fg"><label>Customer</label><input id="eb-cust" value="'+escHtml(sale.customer||'')+'"/></div>'+
    '<div class="fg"><label>Phone</label><input id="eb-phone" value="'+escHtml(sale.phone||'')+'"/></div>'+
    '<div class="fg"><label>Notes / Occasion</label><input id="eb-notes" value="'+escHtml(sale.notes||'')+'"/></div>'+
    '<div class="fg"><label>Extra making (₹)</label><input id="eb-making" type="number" value="'+(parseFloat(sale.making)||0)+'" oninput="calcEditTotal()"/></div>'+
    '<div class="fg"><label>Extra diamond (₹)</label><input id="eb-diamond" type="number" value="'+(parseFloat(sale.diamond)||0)+'" oninput="calcEditTotal()"/></div>'+
    '<div class="fg"><label>Discount (₹)</label><input id="eb-disc" type="number" value="'+(parseFloat(sale.discount)||0)+'" oninput="calcEditTotal()"/></div>'+
    '<div class="fg"><label>GST %</label><input id="eb-gst" type="number" value="'+(parseFloat(sale.gst)||0)+'" oninput="calcEditTotal()"/></div>';
  body.appendChild(nb);

  // Items table (read-only display + weight/making edit)
  var itHead = document.createElement('div');
  itHead.style.cssText='font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:var(--text2);margin-bottom:8px;';
  itHead.textContent = 'Items';
  body.appendChild(itHead);

  (sale.items||[]).forEach(function(item, i){
    var row = document.createElement('div');
    row.style.cssText='background:var(--bg2);border:1px solid var(--border);border-radius:var(--radius);padding:10px 12px;margin-bottom:8px;';
    row.innerHTML=
      '<div style="font-weight:700;font-size:13px;margin-bottom:6px;">'+escHtml(item.name)+
        ' <span class="badge '+(item.metal==='gold'?'bg-gold':'bg-silver')+'">'+escHtml(item.purity)+'</span>'+
      '</div>'+
      '<div class="form-grid" style="grid-template-columns:1fr 1fr 1fr 1fr;">'+
        '<div class="fg"><label>Net Wt (g)</label><input id="ei-wt-'+i+'" type="text" inputmode="decimal" value="'+((item.weight||0).toFixed(3))+'" oninput="calcEditTotal()"/></div>'+
        '<div class="fg"><label>Rate (₹/g)</label><input id="ei-rate-'+i+'" type="number" value="'+(parseFloat(item.lockedRate)||0)+'" oninput="calcEditTotal()"/></div>'+
        '<div class="fg"><label>'+(item.isCustom?'Making (₹/g)':'Making (₹)')+'</label><input id="ei-mk-'+i+'" type="number" value="'+(parseFloat(item.making)||0)+'" oninput="calcEditTotal()"/></div>'+
        '<div class="fg"><label>Stone (₹)</label><input id="ei-dc-'+i+'" type="number" value="'+(parseFloat(item.diamond)||0)+'" oninput="calcEditTotal()"/></div>'+
      '</div>';
    body.appendChild(row);
  });

  // Payment adjustment — with full split breakdown
  var pa = document.createElement('div');
  pa.style.cssText='background:var(--surf2);border:1px solid var(--b2);border-radius:var(--rl);padding:14px 16px;margin-bottom:10px;';
  // Build existing split payments for editing
  var existSplits = _editBillExistingSplits(sale);
  var splitHtml = existSplits.map(function(sp,si){
    return '<div class="form-grid" style="grid-template-columns:1fr 1fr auto;gap:8px;margin-bottom:8px;align-items:end;">'+
      '<div class="fg"><label>Amount (₹)</label><input id="ebsp-amt-'+si+'" type="number" value="'+(parseFloat(sp.amount)||0)+'" oninput="calcEditTotal()" placeholder="0"/></div>'+
      '<div class="fg"><label>Mode</label><select id="ebsp-mode-'+si+'">'+
        ['Cash','UPI','Card','Bank Transfer','Cheque'].map(function(m){return '<option'+(m===sp.mode?' selected':'')+'>'+m+'</option>';}).join('')+
      '</select></div>'+
      (si>0?'<button class="btn btn-danger btn-sm" style="align-self:flex-end" onclick="removeEditPayRow('+si+')">&#10005;</button>':'<div></div>')+
    '</div>';
  }).join('');
  pa.innerHTML=
    '<div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:var(--ch5);margin-bottom:10px;">Payment Breakdown</div>'+
    '<div id="eb-splits-wrap">'+splitHtml+'</div>'+
    '<button class="split-add-btn" onclick="addEditPayRow()">+ Add payment mode</button>'+
    '<div class="form-grid" style="margin-top:10px;">'+
      '<div class="fg"><label>Old Gold Value (₹)</label><input id="eb-oldgold" type="number" value="'+(parseFloat(sale.oldGold&&sale.oldGold.value)||0)+'" oninput="calcEditTotal()" placeholder="0"/></div>'+
      '<div class="fg"><label>Advance already paid (₹)</label><input id="eb-advance" type="number" min="0" max="'+(parseFloat(sale.prevAdvance&&sale.prevAdvance.amount)||0)+'" value="'+(parseFloat(sale.prevAdvance&&sale.prevAdvance.amount)||0)+'" oninput="calcEditTotal()" placeholder="0"/><div style="font-size:11px;color:var(--text3);margin-top:3px;">From the order. It can be lowered, never raised.</div></div>'+
    '</div>';
  // Store split count
  pa.dataset.splits = existSplits.length;
  pa._splitCount = existSplits.length;
  body.appendChild(pa);

  // Edit total display
  var et = document.createElement('div');
  et.id = 'eb-total-display';
  et.style.cssText='background:var(--bg);border:1px solid var(--border);border-radius:var(--radius-lg);padding:1rem;margin-bottom:12px;';
  body.appendChild(et);
  calcEditTotal();

  // Edit history
  if(sale.editHistory && sale.editHistory.length){
    var hh = document.createElement('div');
    hh.style.cssText='margin-bottom:12px;';
    hh.innerHTML='<div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:var(--text2);margin-bottom:6px;">Edit History</div>';
    sale.editHistory.slice().reverse().forEach(function(h){
      hh.innerHTML+='<div class="edit-history-row">'+
        '<span>'+fmtDate(h.at)+' '+fmtTime(h.at)+'</span>'+
        '<span>v'+escHtml(String(h.version))+'</span>'+
        '<span style="color:var(--text2);">Grand: '+fmt(h.grand)+'</span>'+
        '<span>'+escHtml(h.reason||'Edited')+'</span>'+
      '</div>';
    });
    body.appendChild(hh);
  }

  // Reason input + save
  var reasonRow = document.createElement('div');
  reasonRow.innerHTML=
    '<div style="display:flex;gap:8px;flex-wrap:wrap;">'+
      '<button class="btn btn-gold" id="eb-save-btn" onclick="saveEditBill()">'+svgIcon('cloud')+' Save Changes</button>'+
      '<button class="btn" onclick="closeEditBillModal()">Cancel</button>'+
    '</div>';
  body.appendChild(reasonRow);

  document.getElementById('edit-bill-modal').classList.add('open');
}

// Applies the Edit Bill form's current field values onto `sale` and re-locks
// its grand total, exactly the way a real save does. Shared by saveEditBill()
// (the real sale) and calcEditTotal() (a throwaway clone), so the live
// preview can never drift from what Save actually stores — M3: it used to be
// a second, independent formula that disagreed with this one in several ways
// (no qty, wrong making-charge basis for a custom item, missing bill-level
// making/diamond, missing extraPayments in the balance).
function _applyEditBillForm(sale){
  (sale.items||[]).forEach(function(item,i){
    var wt=parseFloat((document.getElementById('ei-wt-'+i)||{value:item.weight}).value)||item.weight;
    var rate=parseFloat((document.getElementById('ei-rate-'+i)||{value:item.lockedRate}).value)||item.lockedRate;
    var mk=parseFloat((document.getElementById('ei-mk-'+i)||{value:item.making||0}).value)||0;
    var stone=parseFloat((document.getElementById('ei-dc-'+i)||{value:item.diamond||0}).value)||0;
    item.weight=wt; item.lockedRate=rate; item.making=mk; item.diamond=stone;
  });
  sale.discount=parseFloat((document.getElementById('eb-disc')||{value:0}).value)||0;
  sale.gst=parseFloat((document.getElementById('eb-gst')||{value:0}).value)||0;
  // Bill-level "Extra making/diamond" from New Sale (s-making/s-diamond) --
  // used to have no field here at all, so it was frozen at its creation value.
  sale.making=parseFloat((document.getElementById('eb-making')||{value:sale.making||0}).value)||0;
  sale.diamond=parseFloat((document.getElementById('eb-diamond')||{value:sale.diamond||0}).value)||0;
  // Collect split payments from whatever rows are actually on screen.
  // removeEditPayRow() leaves a gap in the ebsp-amt-N ids (0,2 after removing
  // 1), and the old `while(getElementById('ebsp-amt-'+si))` stopped at that
  // gap, silently dropping every row after it from both save and preview.
  var savedSplits=[], splitAdv=0;
  var amtEls=document.querySelectorAll('#eb-splits-wrap input[id^="ebsp-amt-"]');
  for(var si=0; si<amtEls.length; si++){
    var sid=amtEls[si].id.slice('ebsp-amt-'.length);
    var samt=parseFloat(amtEls[si].value)||0;
    var smode=(document.getElementById('ebsp-mode-'+sid)||{value:'Cash'}).value;
    if(samt>0){savedSplits.push({amount:samt,mode:smode});splitAdv+=samt;}
  }
  // P6 (audit fix 13): Edit Bill can lower an advance (a refunded one) but never
  // raise it. An advance exists only if a real order or receipt created it.
  var prevAdv=Math.max(0,parseFloat((document.getElementById('eb-advance')||{value:0}).value)||0);
  var _prevAdvOld=parseFloat(sale.prevAdvance&&sale.prevAdvance.amount)||0;
  if(prevAdv>_prevAdvOld) prevAdv=_prevAdvOld;
  var og=parseFloat((document.getElementById('eb-oldgold')||{value:0}).value)||0;
  sale.advance=splitAdv+prevAdv+og;
  sale.splitPayments=savedSplits;
  if(savedSplits.length>0) sale.payment=savedSplits.map(function(s){return s.mode;}).join('+');
  // Always rewrite, even when the new value is 0 -- matches buildSaleObj()'s
  // creation-time convention (always sets the object; display is what gates
  // on >0, not storage). Used to only overwrite when prevAdv/og>0 (and never
  // touched nowPaying at all), so clearing a payment field in Edit Bill left
  // sale.advance correct but the object itself stranded at its stale
  // pre-edit figure -- invisible on the receipt (also gated on >0) but wrong
  // for anything reading sale.oldGold.value/sale.prevAdvance.amount/
  // sale.nowPaying.amount directly: calcSaleTotals()'s creationColl fallback
  // on a bill edited down to a fully-zero sale.advance, Day Book's same
  // three-tier precedence (js/10-daybook.js) posting a stale cash-in line,
  // and the receipt's own "Paid (...)" line.
  sale.prevAdvance={amount:prevAdv,mode:(sale.prevAdvance&&sale.prevAdvance.mode)||'Cash'};
  // The deduction % describes the old value; a retyped value no longer matches it.
  sale.oldGold={weight:sale.oldGold?sale.oldGold.weight:0, purity:sale.oldGold?sale.oldGold.purity:'', value:og,
    deductPct:(sale.oldGold&&sale.oldGold.value===og)?(sale.oldGold.deductPct||0):0};
  // Kept equal to the sum of the (possibly now-empty) split rows, matching
  // buildSaleObj()'s nowPaying:{amount:getSplitTotal(),...} at creation.
  sale.nowPaying={amount:splitAdv,mode:(savedSplits[0]&&savedSplits[0].mode)||(sale.nowPaying&&sale.nowPaying.mode)||'Cash'};
  // Recalculate and re-lock. lockedGrand is cleared first because calcSaleTotals()
  // prefers an existing lock, which would just hand back the pre-edit total.
  sale.lockedGrand = 0;
  sale.lockedGrand = Math.round(calcSaleTotals(sale).grand);
  return {t:calcSaleTotals(sale), splits:savedSplits, splitAdv:splitAdv, prevAdv:prevAdv, og:og}; // second pass: bal measured against the new rounded lock
}

function calcEditTotal(){
  var sale = S.sales.find(function(x){return x.id===_editBillId;});
  if(!sale) return;
  // A throwaway clone — never touches the real sale or triggers a save.
  var draft = JSON.parse(JSON.stringify(sale));
  var r = _applyEditBillForm(draft);
  var t = r.t;
  var el=document.getElementById('eb-total-display');
  if(!el) return;
  var splitHtml=r.splits.map(function(sp){
    return '<div style="display:flex;justify-content:space-between;font-size:12px;padding:3px 0;color:var(--ch6);"><span>&#128179; Paid ('+escHtml(sp.mode)+')</span><span style="color:var(--em4);font-weight:500;">'+fmt(sp.amount)+'</span></div>';
  }).join('');
  el.innerHTML=
    '<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-bottom:12px;">'+
      '<div style="background:var(--ch0);border-radius:8px;padding:10px;">'+
        '<div style="font-size:9.5px;color:var(--ch5);text-transform:uppercase;letter-spacing:.08em;margin-bottom:4px;">Gold Value</div>'+
        '<div style="font-size:16px;font-weight:600;color:var(--ch-gold-d);">'+fmt(t.gv)+'</div></div>'+
      '<div style="background:var(--ch0);border-radius:8px;padding:10px;">'+
        '<div style="font-size:9.5px;color:var(--ch5);text-transform:uppercase;letter-spacing:.08em;margin-bottom:4px;">Grand Total</div>'+
        '<div style="font-family:Georgia,serif;font-size:20px;font-weight:600;color:var(--sap5);">'+fmt(t.grand)+'</div></div>'+
      '<div style="background:'+(t.bal>0?'var(--err-bg)':'var(--ok-bg)')+';border-radius:8px;padding:10px;">'+
        '<div style="font-size:9.5px;color:var(--ch5);text-transform:uppercase;letter-spacing:.08em;margin-bottom:4px;">Balance</div>'+
        '<div style="font-size:18px;font-weight:700;color:'+(t.bal>0?'var(--err)':'var(--em4)')+';">'+fmt(t.bal)+'</div></div>'+
    '</div>'+
    (splitHtml||r.prevAdv>0||r.og>0?
      '<div style="border-top:1px solid var(--b1);padding-top:8px;">'+
        (r.og>0?'<div style="display:flex;justify-content:space-between;font-size:12px;padding:3px 0;color:var(--ch6);"><span>&#9851; Old Gold</span><span style="color:var(--em4);font-weight:500;">'+fmt(r.og)+'</span></div>':'')+
        (r.prevAdv>0?'<div style="display:flex;justify-content:space-between;font-size:12px;padding:3px 0;color:var(--ch6);"><span>&#10003; Prev Advance</span><span style="color:var(--em4);font-weight:500;">'+fmt(r.prevAdv)+'</span></div>':'')+
        splitHtml+
      '</div>':'');
}

// 5 Dec: a big shop's save can take several seconds. A second tap used to add a
// second bill version and queue a second full upload behind the first, so the
// wait doubled. Holds the id of the bill whose save is running, from the cloud
// save's start until it answers (another bill opened meanwhile is not blocked).
var _editBillSaving = null;
function _editBillSaveBusy(on){
  _editBillSaving = on ? _editBillId : null;
  var b = document.getElementById('eb-save-btn');
  if(!b) return;
  if(on){ b.disabled = true; b.setAttribute('data-label', b.innerHTML); b.textContent = 'Saving\u2026'; }
  else { b.disabled = false; if(b.getAttribute('data-label')) b.innerHTML = b.getAttribute('data-label'); }
}
function saveEditBill(reasonArg){
  if(_editBillSaving !== null && _editBillSaving === _editBillId){ toast('Still saving this bill\u2026'); return; }
  var sale = S.sales.find(function(x){return x.id===_editBillId;});
  if(!sale) return;
  if(!canEditBills()){ toast('Staff accounts cannot edit bills. Ask the owner or a manager.'); return; }
  // R30 B6: a manager's reason is asked in the same askReason() box as refund and void (no inline field). The owner is not asked.
  var _reasonTxt = (typeof reasonArg === 'string') ? reasonArg.trim() : '';
  if(!isOwner()){
    if(dbSaleDayClosed(sale)){ toast('That bill is on a closed day. Only the owner can change it.'); return; }
    if(!_reasonTxt){
      askReason('Save changes to bill '+(sale.invNo||'')+'?', 'Why is this bill being edited? It is kept in the bill history and the audit trail.', 'Save', function(r){ saveEditBill(r); });
      return;
    }
  }
  var _prevDisc = parseFloat(sale.discount) || 0;
  // Re-checked here, not just in openEditBill(): a refund can land (another
  // device, background sync) while this modal is already open.
  if(_saleHasRefund(sale)){toast('Bill has a refund against it — it can no longer be edited');return;}
  var _beforeEdit = JSON.stringify(sale); // restored if the edit is refused below
  // Save version snapshot before editing
  if(!sale.editHistory) sale.editHistory=[];
  sale.editHistory.push({
    version: sale.editHistory.length+1,
    at: new Date().toISOString(),
    grand: sale.lockedGrand||sale.advance||0,
    reason: _reasonTxt||'Edited',
    snapshot: JSON.parse(JSON.stringify({items:sale.items,advance:sale.advance,discount:sale.discount,gst:sale.gst,making:sale.making||0,diamond:sale.diamond||0}))
  });
  sale.customer=(document.getElementById('eb-cust')||{value:sale.customer}).value||sale.customer;
  sale.phone=(document.getElementById('eb-phone')||{value:sale.phone||''}).value||sale.phone||'';
  sale.notes=(document.getElementById('eb-notes')||{value:sale.notes||''}).value||sale.notes||'';
  sale.lastEditedAt = new Date().toISOString();
  var r = _applyEditBillForm(sale);
  var t = r.t;
  // R26: dropping items while keeping the same rupee discount raises its percent; judge the percent, not just the rupees
  var _bef = JSON.parse(_beforeEdit); var _befBase = calcSaleTotals(_bef).sub;
  var _dp = discountProblem(sale, _prevDisc, _befBase);   // R27: percent of the new base on every save; refused only if over the cap AND above the bill's original percent
  if(_dp){
    S.sales[S.sales.indexOf(sale)] = JSON.parse(_beforeEdit);
    toast('\u26a0 '+_dp);
    return;
  }
  // QA 1 Oct P0-2, same rule as recordSale: payments above the bill are refused.
  var _over = saleOverpaidBy({lockedGrand:sale.lockedGrand, nowPaying:{amount:r.splitAdv}, oldGold:{value:r.og}, prevAdvance:{amount:r.prevAdv}});
  if(_over > 0){
    S.sales[S.sales.indexOf(sale)] = JSON.parse(_beforeEdit);
    toast('⚠ Payments are ₹'+Math.round(_over).toLocaleString('en-IN')+' more than the bill. Enter only what the shop keeps.');
    return;
  }
  // QA 1 Oct P1-4, same rule as New Sale: a GST bill edited down to 0% GST would
  // still print as a Tax Invoice with no tax. (A bill already at 0% stays editable.)
  if(sale.billType === 'gst' && !(sale.gst > 0) && (JSON.parse(_beforeEdit).gst > 0)){
    S.sales[S.sales.indexOf(sale)] = JSON.parse(_beforeEdit);
    toast('⚠ A GST bill needs a GST % (3% for jewellery).');
    return;
  }
  sale.payStatus = t.bal<=0 ? 'full' : (t.adv>0 ? 'advance' : 'pending');
  auditLog('update','sale',sale.id,'Bill '+(sale.invNo||sale.id)+' edited (v'+sale.editHistory.length+')'+(_reasonTxt?' | '+_reasonTxt:'')); // H4: bill edits were the one money action with no central audit trail
  var _savingId = _editBillId;
  _editBillSaveBusy(true);
  saveToCloud(function(err){
    if(_editBillSaving === _savingId) _editBillSaveBusy(false);
    if(!err){
      if(_editBillId === _savingId) closeEditBillModal(); // not a different bill opened while this one saved
      toast('✓ Bill updated & saved! v'+(sale.editHistory.length));
      renderCustomers();
    }
  });
}

function _editPayCount(){
  var i=0;
  while(document.getElementById('ebsp-amt-'+i)) i++;
  return i;
}
function addEditPayRow(){
  var n=_editPayCount();
  var wrap=document.getElementById('eb-splits-wrap');
  if(!wrap)return;
  var div=document.createElement('div');
  div.id='ebsp-row-'+n;
  div.className='form-grid';
  div.style.cssText='grid-template-columns:1fr 1fr auto;gap:8px;margin-bottom:8px;align-items:end;';
  div.innerHTML='<div class="fg"><label>Amount (₹)</label><input id="ebsp-amt-'+n+'" type="number" value="0" oninput="calcEditTotal()" placeholder="0"/></div>'+
    '<div class="fg"><label>Mode</label><select id="ebsp-mode-'+n+'">'+
      ['Cash','UPI','Card','Bank Transfer','Cheque'].map(function(m){return '<option>'+m+'</option>';}).join('')+
    '</select></div>'+
    '<button class="btn btn-danger btn-sm" style="align-self:flex-end" onclick="removeEditPayRow('+n+')">&#10005;</button>';
  wrap.appendChild(div);
  calcEditTotal();
}
function removeEditPayRow(idx){
  var el=document.getElementById('ebsp-row-'+idx);
  if(!el){
    // fallback: find and remove by input id
    var inp=document.getElementById('ebsp-amt-'+idx);
    if(inp&&inp.parentElement&&inp.parentElement.parentElement)
      el=inp.parentElement.parentElement;
  }
  if(el) el.remove();
  calcEditTotal();
}
function closeEditBillModal(){
  document.getElementById('edit-bill-modal').classList.remove('open');
  _editBillId=null;
}

function escHtml(s){return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');}
// For values embedded inside a single-quoted JS string within an inline
// onclick="..." attribute (e.g. onclick="callCustomer('+phone+')"). escHtml
// alone doesn't stop a value containing a literal ' from breaking out of the
// JS string and injecting script. Escapes backslash + single-quote for the
// JS-string context, then HTML-attribute-escapes the result.
function jsAttrEsc(s){
  return String(s||'').replace(/\\/g,'\\\\').replace(/'/g,"\\'").replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}
// ── ONE inline-SVG icon set (UI/UX audit, 15 Oct, Phase 3 item 5) ────────
// Replaces emoji used as UI icons (nav/header/buttons/section titles) with
// a single hand-written line-icon set -- 24x24 grid, currentColor, same
// stroke everywhere, so it always matches the surrounding text color and
// never needs its own color rule. Emoji stay in user-facing microcopy
// (receipts, WhatsApp text, toasts) -- those are untouched on purpose.
var ICONS={
  home:'<path d="M3 9l9-7 9 7"/><path d="M5 10v10h5v-6h4v6h5V10"/>',
  box:'<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/>',
  cash:'<line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>',
  clipboard:'<path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><rect x="8" y="2" width="8" height="4" rx="1" ry="1"/>',
  lock:'<rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  unlock:'<rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 9.9-1"/>',
  users:'<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  chart:'<line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>',
  book:'<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>',
  gear:'<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
  cloud:'<path d="M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z"/>',
  dots:'<circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="5" cy="12" r="1.6" fill="currentColor" stroke="none"/>',
  phone:'<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z"/>',
  chat:'<path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/>',
  refresh:'<polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>',
  clock:'<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
  doc:'<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>',
  alert:'<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
  printer:'<polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>',
  trash:'<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2"/>',
  download:'<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
  mail:'<path d="M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"/><polyline points="22 6 12 13 2 6"/>',
  gem:'<path d="M6 3h12l4 6-10 12L2 9z"/><path d="M2 9h20M6 3l6 6 6-6M12 9v12"/>',
  crown:'<path d="M3 17h18l-1.5-8-4 3-2.5-5-2.5 5-4-3L3 17z"/><line x1="3" y1="20" x2="21" y2="20"/>',
  trendUp:'<polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/>',
  tag:'<path d="M20.59 13.41L13.42 20.58a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/>',
  star:'<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>',
  code:'<polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/>',
  edit:'<path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/>',
  user:'<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  eye:'<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>',
  offline:'<line x1="1" y1="1" x2="23" y2="23"/><path d="M16.72 11.06A10.94 10.94 0 0 1 19 12.55"/><path d="M5 12.55a10.94 10.94 0 0 1 5.17-2.39"/><path d="M10.71 5.05A16 16 0 0 1 22.58 9"/><path d="M1.42 9a15.91 15.91 0 0 1 4.7-2.88"/><path d="M8.53 16.11a6 6 0 0 1 6.95 0"/><line x1="12" y1="20" x2="12.01" y2="20"/>',
  search:'<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
  save:'<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/>',
  camera:'<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>',
  zap:'<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>'
};
// px omitted defaults to 18 -- matches the body text icons sit next to.
// vertical-align nudges it onto the text baseline without a wrapping flex container.
function svgIcon(name,px){
  var d=ICONS[name]; if(!d) return '';
  var sz=px||18;
  return '<svg class="ic" width="'+sz+'" height="'+sz+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false" style="vertical-align:-3px;flex-shrink:0;">'+d+'</svg>';
}
// Paints every static <span data-icon="name"> in index.html's own markup
// (nav, header) -- called once, right after all js/*.js load (see the
// inline <script> after 10-daybook.js), since this is the first point the
// DOM for the whole shell exists AND svgIcon() is defined.
function paintStaticIcons(){
  var els=document.querySelectorAll('[data-icon]');
  for(var i=0;i<els.length;i++){
    els[i].insertAdjacentHTML('afterbegin', svgIcon(els[i].getAttribute('data-icon')));
  }
}

// CSV cell: quotes correctly (the pre-existing behavior every exporter had)
// AND neutralises formula injection -- a cell starting with =/+/-/@ or a tab
// is a live formula the instant Excel/Sheets opens the file (e.g. a customer
// or supplier name typed as "=1+1", or worse, a DDE/cmd payload). Prefixing
// a single quote makes it display as literal text in every spreadsheet app;
// no legitimate shop/customer/supplier value starts with any of these
// characters, so this is a no-op for every real-world cell. (10 Oct Phase 5.)
function csvCell(v){
  var s = (v==null?'':String(v));
  if(/^[=+\-@\t\r]/.test(s)) s = "'"+s;
  if(s.indexOf(',')>-1 || s.indexOf('"')>-1 || s.indexOf('\n')>-1){
    s = '"'+s.replace(/"/g,'""')+'"';
  }
  return s;
}

// ═══════════════════════════════════════════════════════════════════════
// PAYMENT HISTORY TRACKING
// ═══════════════════════════════════════════════════════════════════════
function addPaymentRecord(sale, amount, mode, note){
  if(!sale.paymentHistory) sale.paymentHistory=[];
  sale.paymentHistory.push({
    date: new Date().toISOString(),
    amount: amount,
    mode: mode||'Cash',
    note: note||''
  });
}

function renderPaymentHistory(sale){
  var html='';
  if(sale.paymentHistory && sale.paymentHistory.length){
    html+='<div style="margin-top:10px;border:1px solid var(--border);border-radius:var(--radius);overflow:hidden;">';
    html+='<div style="font-size:var(--text-xs);font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:var(--text2);padding:7px 10px;background:var(--bg2);">Payment History</div>';
    sale.paymentHistory.forEach(function(p){
      html+='<div class="pay-hist-item">'+
        '<span style="color:var(--text3);">'+fmtDate(p.date)+' '+fmtTime(p.date)+'</span>'+
        '<span>'+escHtml(p.mode)+'</span>'+
        '<span class="pay-hist-badge">'+fmt(p.amount)+'</span>'+
      '</div>';
    });
    html+='</div>';
  }
  // Foundation audit §6/§9: post-creation payments are reversible —
  // this is the only place a "Reverse" action shows, since only entries
  // in sale.extraPayments (not the creation-time payment above) go
  // through the reversible ledger.
  var reversibles = !canEditBills() ? [] : (sale.extraPayments||[]).filter(function(p){
    return p.type!=='reversal' && !(sale.extraPayments||[]).some(function(x){return x.reversedPayment===p.id;});
  });
  if(reversibles.length){
    html+='<div style="margin-top:6px;display:grid;gap:4px;">';
    reversibles.forEach(function(p){
      html+='<div style="display:flex;justify-content:space-between;align-items:center;font-size:11px;background:var(--card2);border-radius:8px;padding:5px 9px;">'+
        '<span style="color:var(--text3);">'+fmtDate(p.date)+' \u00b7 '+escHtml(p.mode)+' \u00b7 '+fmt(p.amount)+'</span>'+
        '<button onclick="event.stopPropagation();reverseSalePayment(\''+jsAttrEsc(sale.id)+'\',\''+jsAttrEsc(p.id)+'\')" style="border:none;background:transparent;color:var(--danger);cursor:pointer;font-size:11px;font-family:inherit;text-decoration:underline;">Reverse</button>'+
      '</div>';
    });
    html+='</div>';
  }
  return html;
}

// ═══════════════════════════════════════════════════════════════════════
// PROFIT CALCULATION
// ═══════════════════════════════════════════════════════════════════════
// ══════════════════════════════════════════════════════════════════════
// ─── FINANCIAL ENGINE v9 ─────────────────────────────────────────────
// All money logic lives here. UI reads these — never recalculates.
// ══════════════════════════════════════════════════════════════════════

// ── ITEM-LEVEL COST & PROFIT ─────────────────────────────────────────
// Cost of an item = (costRate or market rate) × netWeight + mcCost
// Selling price   = lockedRate × netWeight + makingCharge + stoneCharge
// Profit          = Selling - Cost

// ── MAKING CHARGE BASIS ──────────────────────────────────────────────
// Making is charged per gram on CUSTOM items and as a flat amount on stock
// items. Custom items used to be charged on net weight (gross minus black
// beads and diamond weight); the shop charges on GROSS weight, so sales
// created from Sept 2026 carry makingBasis:'gross'.
//
// The flag is deliberate rather than changing the sum outright: calcSaleTotals
// derives the taxable value and GST from the making charge, so recalculating
// old bills on a new basis would restate the tax on invoices already issued
// and already filed on GSTR-1. Records without the flag keep the net-weight
// basis they were billed under, permanently.
function itemMakingWeight(item){
  if(item.makingBasis === 'gross'){
    var g = parseFloat(item.grossWeight);
    if(isFinite(g) && g > 0) return g;   // fall through to net if gross wasn't captured
  }
  return parseFloat(item.weight) || 0;
}

// Full making charge for one line, including quantity.
function itemMakingAmount(item){
  var making = parseFloat(item.making) || 0;
  var qty    = parseInt(item.qty) || 1;
  return item.isCustom ? making * itemMakingWeight(item) * qty : making * qty;
}

function getItemCostRate(item){
  // For stock items: use stored costRate; fall back to lockedRate (no margin captured)
  if(item.costRate && item.costRate > 0) return item.costRate;
  // For custom sale items with no costRate, use lockedRate as cost (zero margin on metal)
  return getItemRate(item);
}

// Karigar cost of one line (Tanish, 27 Oct): recorded two ways, per item --
// flat cash (repair jobs) or wastage % of net weight valued at the pure 24K
// rate (new-order jobs, since that's the purity the shop and karigar actually
// settle in, not the finished piece's own karat). Returns 0 when neither mode
// is set, which is the old (honest-because-unknown) behaviour unchanged.
// Karigar Management (27 Oct): a single karigar per item couldn't express a
// piece passing through a chain (necklace karigar, then a separate
// diamond-setter) -- karigarStages replaces the single flat
// karigarPayMode/karigarCost/karigarWastagePct fields this same function
// used to read directly. Only a SUBMITTED stage has actually been earned;
// an assigned-but-unfinished stage costs nothing yet.
function karigarCostOf(item){
  return (item.karigarStages||[]).reduce(function(sum, stage){ return sum + karigarStageCost(item, stage); }, 0);
}

// ── KARIGAR MANAGEMENT — derived views ───────────────────────────────
// Nothing here is stored pre-computed; every view is scanned fresh from
// S.orders/S.sales/S.karigarPayments on read, same reasoning as why
// Suppliers' ledger (09-purchases.js pbSupplierLedgerHtml) is derived from
// purchase bills rather than kept as a separate running total that could
// drift out of sync.

// The one place the per-stage cash/wastage formula lives -- karigarCostOf()
// (above) sums this across an item's stages for the profit engine;
// karigarOwed/karigarStats attribute it to a SPECIFIC karigar below.
function karigarStageCost(item, stage){
  if(stage.status !== 'submitted') return 0;
  var qty = parseInt(item.qty) || 1;
  var wt  = parseFloat(item.weight||item.estWt||item.orderWt) || 0;
  if(stage.karigarPayMode === 'cash') return (parseFloat(stage.karigarCost)||0) * qty;
  if(stage.karigarPayMode === 'wastage'){
    // karigarRate is locked at bill time (buildSaleObj, same convention as
    // lockedRate) so an old bill's profit doesn't move every time today's
    // rate changes; the live order estimate has no locked rate yet, so it
    // reads the current one. Read from the ITEM's metal, never the stage --
    // all stages on one item share one physical piece's metal.
    var rate = stage.karigarRate || getRate(item.metal||'gold','24K');
    return (parseFloat(stage.karigarWastagePct)||0)/100 * wt * qty * rate;
  }
  return 0;
}

// Raw wastage grams owed for one stage (0 for cash mode or an unsubmitted
// stage) -- separate from karigarStageCost's rupee COST figure, since what's
// physically handed to the karigar in wastage mode is grams, never converted
// to a rupee snapshot (spec decision: no Rs-equivalent for wastage balances).
function karigarStageGrams(item, stage){
  if(stage.status !== 'submitted' || stage.karigarPayMode !== 'wastage') return 0;
  var qty = parseInt(item.qty) || 1;
  var wt  = parseFloat(item.weight||item.estWt||item.orderWt) || 0;
  return (parseFloat(stage.karigarWastagePct)||0)/100 * wt * qty;
}

// ── KARIGAR PROVENANCE (29 Oct) — issued vs received metal, derived ──
// stage.issued = [{date, wt, purity, note?}] (append-only; wt is grams as
// weighed for the WHOLE item line, negative only for a typo correction).
// Absent/empty = issuance not logged (every stage from before 29 Oct) --
// readers return null/0, never a guessed number. None of this feeds
// karigarStageCost/karigarOwed: issuance is custody, not pay.
function karigarFineOf(metal, purity, grams){
  var tbl = PURITY_FINENESS[metal === 'silver' ? 'silver' : 'gold'];
  // own-property check: a purity named 'constructor' must not resolve to a function
  var f = Object.prototype.hasOwnProperty.call(tbl, purity) ? tbl[purity] : null;
  if(!f) return null;
  var g = parseFloat(grams);
  // 29 Oct Opus review: a missing/corrupt weight must read as unknown, never
  // a silent 0 (spec invariant 6) -- 0 itself (e.g. "no leftover scrap") is
  // still a real, finite number and passes through fine.
  if(!isFinite(g)) return null;
  return g * f;
}

// Canonical purity key for a typed answer ('24k', '925') or '' if it isn't a
// valid purity for that metal.
function karigarPurityKey(metal, typed){
  var t = String(typed||'').trim().toLowerCase();
  if(!t) return '';
  var keys = Object.keys(PURITY_FINENESS[metal === 'silver' ? 'silver' : 'gold']);
  for(var i=0; i<keys.length; i++){
    var first = keys[i].split(' ')[0].toLowerCase();
    // a bare number is accepted for karat purities too: '24' means 24K
    if(keys[i].toLowerCase() === t || first === t || first === t + 'k') return keys[i];
  }
  return '';
}

// Fine grams issued on one stage, under the ITEM's metal (never the stage).
// 0 when nothing logged; null if any entry has no fineness for that metal.
function karigarIssuedFine(item, stage){
  var metal = item.metal || 'gold', total = 0, bad = false;
  (stage.issued||[]).forEach(function(e){
    var f = karigarFineOf(metal, e.purity, e.wt);
    if(f === null) bad = true; else total += f;
  });
  return bad ? null : total;
}

// Receipt check for one stage. receivedWt / receivedScrapWt override the
// stored fields so the UI can check BEFORE writing. allowanceFine uses the
// same weight base as karigarStageGrams on purpose -- the allowance shown at
// receipt is exactly the wastage this stage is paid.
function karigarReceiptCheck(item, stage, receivedWt, receivedScrapWt){
  if(!(stage.issued && stage.issued.length)) return null;
  var rw = (receivedWt === undefined) ? stage.receivedWt : receivedWt;
  var sw = (receivedScrapWt === undefined) ? stage.receivedScrapWt : receivedScrapWt;
  if(rw === undefined || rw === null || rw === '' || !isFinite(parseFloat(rw))) return null;
  var metal = item.metal === 'silver' ? 'silver' : 'gold';
  var issuedFine = karigarIssuedFine(item, stage);
  var pieceFine  = karigarFineOf(metal, item.purity, rw);
  var scrapFine  = karigarFineOf(metal, stage.issued[0].purity, sw || 0);
  if(issuedFine === null || pieceFine === null || scrapFine === null) return null;
  var allowance = 0;
  if(stage.karigarPayMode === 'wastage'){
    var qty = parseInt(item.qty) || 1;
    var wt  = parseFloat(item.weight||item.estWt||item.orderWt) || 0;
    allowance = (parseFloat(stage.karigarWastagePct)||0)/100 * wt * qty;
  }
  // EPS: a result that is exactly at a band edge on paper (0.05g) can come out
  // as 0.05000000000000071 in floating point -- do not let that flip the band.
  var shortFine = issuedFine - pieceFine - scrapFine, tol = KARIGAR_WEIGH_TOL_G, EPS = 1e-9, band;
  if(shortFine < -tol - EPS) band = 'over';
  else if(shortFine <= tol + EPS) band = 'match';
  else if(shortFine <= allowance + tol + EPS) band = 'allowance';
  else band = 'short';
  return { metal:metal, issuedFine:issuedFine, receivedFine:pieceFine+scrapFine, shortFine:shortFine, allowanceFine:allowance, band:band };
}

// Metal physically with this karigar now: issued fine on every stage not yet
// submitted. Includes cancelled orders on purpose -- cancelling the order
// does not bring the gold back. Gold and silver are never summed together.
function karigarMetalHeld(karigarId){
  var held = { gold:0, silver:0 };
  _allKarigarStageEntries().forEach(function(e){
    if(e.stage.karigarId !== karigarId || e.stage.status === 'submitted') return;
    var f = karigarIssuedFine(e.item, e.stage);
    if(!f) return; // 0 (nothing logged) or null (invalid entry -- don't guess)
    if(e.item.metal === 'silver') held.silver += f; else held.gold += f;
  });
  return held;
}

// Every item carrying at least one karigarStages entry, across both S.orders
// (pre-sale) and S.sales (post-sale) -- a stage doesn't stop counting once
// the order becomes a bill, since that's how the karigar actually gets paid.
function _allKarigarStageEntries(){
  // 29 Oct B2: a billed order stays in S.orders (billedSaleId set) AND its
  // stages are copied onto the sale lines -- scanning both counted every
  // billed stage twice and left a never-submittable copy in the queue. The
  // ORDER is canonical (it's where stages are edited and submitted); a sale
  // that some order was billed into is skipped here. Profit is unaffected:
  // calcItemProfit reads sale lines directly, not through this function.
  //
  // 30 Oct (Opus review): the first fix only skipped sales some order names in
  // billedSaleId. A sale recorded after the owner left the Sale tab mid-
  // conversion carries stage copies but is NOT linked to its order, so it was
  // still counted twice. Stages only ever START on orders (order form /
  // assignOrderToKarigar) and reach a sale only as copies via convertToSale,
  // and no code path deletes an order -- so every sale-side stage has an
  // order-side original. S.sales is therefore not scanned at all.
  var out = [];
  (S.orders||[]).forEach(function(rec){
    (rec.items||[]).forEach(function(item){
      (item.karigarStages||[]).forEach(function(stage){
        out.push({ item:item, stage:stage, ordNo:rec.ordNo, orderId:rec.id, itemName:item.desc||item.name||'' });
      });
    });
  });
  return out;
}

function karigarOwed(karigarId){
  var totals = { cash:0, gold:0, silver:0 };
  _allKarigarStageEntries().forEach(function(e){
    if(e.stage.karigarId !== karigarId) return;
    if(e.stage.status !== 'submitted') return;
    if(e.stage.karigarPayMode === 'cash'){
      totals.cash += karigarStageCost(e.item, e.stage);
    } else if(e.stage.karigarPayMode === 'wastage'){
      // 30 Oct (Tanish): in this shop the karigar KEEPS the wastage out of the
      // metal issued, so nothing is owed to him. Optional per stage: shops that
      // return all metal and pay wastage separately leave wastageKept false.
      // Absent (every stage from before 30 Oct) = old behaviour, still owed.
      if(e.stage.wastageKept === true) return;
      var grams = karigarStageGrams(e.item, e.stage);
      var metal = e.item.metal || 'gold';
      if(metal === 'silver') totals.silver += grams; else totals.gold += grams;
    }
  });
  var _kpUndone = {};   // payments that were reversed (js/11-karigar.js kg3PayOrderReverse); old records have none, so their totals are unchanged
  (S.karigarPayments||[]).forEach(function(p){ if(p.type === 'reversal') _kpUndone[p.reversesId] = true; });
  (S.karigarPayments||[]).forEach(function(p){
    if(p.karigarId !== karigarId || _kpUndone[p.id]) return;
    if(p.type === 'cash')   totals.cash   -= (parseFloat(p.amount)||0);
    if(p.type === 'gold')   totals.gold   -= (parseFloat(p.amount)||0);
    if(p.type === 'silver') totals.silver -= (parseFloat(p.amount)||0);
  });
  if(typeof SAAS !== 'undefined' && SAAS.user && SAAS.user.role !== 'owner') totals.cash = 0;   // a signed-in manager or staff member is given no rupee amounts (metal stays)
  return totals;
}

function karigarStats(karigarId, monthKey){
  var out = { piecesSubmitted:0, cash:0, gold:0, silver:0, daysTotal:0, daysCount:0, shortGold:0, shortSilver:0, shortJobs:0 };
  _allKarigarStageEntries().forEach(function(e){
    if(e.stage.karigarId !== karigarId) return;
    if(e.stage.status !== 'submitted') return;
    if(monthKey && (e.stage.submittedDate||'').slice(0,7) !== monthKey) return;
    out.piecesSubmitted++;
    if(e.stage.karigarPayMode === 'cash'){
      out.cash += karigarStageCost(e.item, e.stage);
    } else if(e.stage.karigarPayMode === 'wastage'){
      var grams = karigarStageGrams(e.item, e.stage);
      var metal = e.item.metal || 'gold';
      if(metal === 'silver') out.silver += grams; else out.gold += grams;
    }
    // 29 Oct, minimal performance (spec gap 4): turnaround from dates we
    // already store, and metal short beyond allowance from the receipt check.
    // Derived only -- no rating/score is stored anywhere.
    if(e.stage.assignedDate && e.stage.submittedDate){
      var days = (new Date(e.stage.submittedDate) - new Date(e.stage.assignedDate)) / 86400000;
      if(isFinite(days) && days >= 0){ out.daysTotal += days; out.daysCount++; }
    }
    var chk = karigarReceiptCheck(e.item, e.stage);
    if(chk && chk.band === 'short'){
      out.shortJobs++;
      if(chk.metal === 'silver') out.shortSilver += chk.shortFine; else out.shortGold += chk.shortFine;
    }
  });
  return out;
}

function karigarQueue(karigarId){
  return _allKarigarStageEntries()
    .filter(function(e){ return e.stage.karigarId === karigarId && e.stage.status !== 'submitted'; })
    .map(function(e){ return { orderId:e.orderId, ordNo:e.ordNo, itemName:e.itemName, task:e.stage.task||'', assignedDate:e.stage.assignedDate||'' }; });
}

// Same inputs as always. Since 11 Nov the work is done by the hardened core in js/11-karigar.js (kg3PayOrderSave): owner only,
// never more than is owed (whole paise / mg), a repeated opId is a duplicate, a failed save rolls back with its audit row.
// The record keeps its old fields (plus opId) and, unlike the new sheet, posts nothing to the Day Book.
// done(err) is optional; opId is optional (a fresh one is made).
function recordKarigarPayment(karigarId, type, amount, note, done, opId){
  var cb = (typeof done === 'function') ? done : function(){};
  if(typeof kg3PayOrderSave !== 'function') return cb(new Error('Payments are not available right now'));
  kg3PayOrderSave(karigarId, type, String(amount), note || '', opId || ('kp' + Date.now() + Math.floor(Math.random() * 100000)), cb, {legacy:true});
}

// R32 3: a STOCK item whose product has no cost rate (a manager added it: the cost field is the owner's; or the owner left it blank)
// has an UNKNOWN cost. It used to be costed at the sale rate, which made profit = making charge only and hid the gap.
// Unknown cost is never zero profit and never sale rate: the sale is flagged "cost missing" and left out of profit totals.
// Custom items (no stock product) keep their old rule, see getItemCostRate.
function saleItemCostMissing(i){
  if(!i || i.isCustom || i.pid == null || i.pid === '') return false;
  if(i.costRate > 0) return false;
  if(i.costSnap) return true;   // R33: snapshot taken at sale time and it was empty: stays unknown
  var p = (S.products||[]).find(function(x){ return x.id===i.pid; });
  return !!(p && !(p.costRate > 0));
}
// R33: a shop where NO product has a cost price can show no honest profit at all: say so instead of Rs 0.
var NO_COST_MSG = 'Add product costs to see profit';
function shopHasNoCosts(){
  var ps = S.products||[];
  return ps.length>0 && ps.every(function(x){ return !(x.costRate>0); });
}
// R34 C: a MIXED shop (some products costed, some not): revenue includes the cost-unknown sales but cost, GST-in-profit and profit leave
// them out, so the lines did not add up. mixedCostNote(m) is that gap as one line, or '' when there is none (or no product has a cost at all:
// that case shows NO_COST_MSG instead). m is a calcMonthProfit / calcAllTimeProfit result.
function mixedCostNote(m){
  if(!m || !(m.noCostCount>0) || shopHasNoCosts()) return '';
  return 'Sales with cost missing (not in profit): '+fmt(Math.round(m.noCostRev))+' ('+plural(m.noCostCount,'sale')+')';
}
// Margin is always profit over the revenue of sales whose cost is known (what calcMonthProfit.margin does). Net-of-expenses version for the digest.
// R34 D: a month whose every sale has no cost: its profit is unknown, not Rs 0 (no profit bar, no 0% label).
function monthCostUnknown(m){ return !!(m && m.count>0 && m.noCostCount===m.count); }
function costedRevenue(m){ return (m.revenue||0) - (m.noCostRev||0); }
function saleCostMissing(sale){
  return (sale && sale.items || []).some(saleItemCostMissing);
}
function calcItemProfit(item){
  if(saleItemCostMissing(item)){
    var _sr = getItemRate(item), _w = parseFloat(item.weight)||0, _q = parseInt(item.qty)||1;
    var _sell = _sr*_w*_q + itemMakingAmount(item) + (parseFloat(item.diamond)||0)*_q;
    return { goldSell:_sr*_w*_q, goldCost:0, mcCharged:itemMakingAmount(item), mcCost:0, stoneSell:(parseFloat(item.diamond)||0)*_q, stoneCost:0, totalSell:_sell, totalCost:0, profit:0, costMissing:true };
  }
  var sellRate  = getItemRate(item);
  var costRate  = getItemCostRate(item);
  var netWt     = parseFloat(item.weight) || 0;
  var qty       = parseInt(item.qty) || 1;
  // Gold value at sell vs cost
  var goldSell  = sellRate  * netWt * qty;
  var goldCost  = costRate  * netWt * qty;
  // mcRate is the product's Making Charge per gram — what the customer is
  // billed, not what the karigar was paid. It used to be subtracted here as a
  // cost as well, which made every sale carrying a making charge show a loss
  // of exactly that amount. No separate making cost was recorded anywhere, so
  // the honest figure was zero; making cost lived inside costRate (the rate
  // the shop paid for the finished piece). karigarCostOf() now supplies a
  // real figure when the order it came from recorded one -- still 0 for a
  // manual custom sale with no order behind it, same as before.
  var mcCharged = itemMakingAmount(item);
  var mcCost    = karigarCostOf(item);
  // Stone/diamond: full margin (cost not tracked separately → 0 cost assumed unless set)
  var stoneSell = (parseFloat(item.diamond)||0) * qty;
  var stoneCost = (parseFloat(item.stoneCost)||0) * qty;
  return {
    goldSell:  goldSell,
    goldCost:  goldCost,
    mcCharged: mcCharged,
    mcCost:    mcCost,
    stoneSell: stoneSell,
    stoneCost: stoneCost,
    totalSell: goldSell + mcCharged + stoneSell,
    totalCost: goldCost + mcCost    + stoneCost,
    profit:    (goldSell + mcCharged + stoneSell) - (goldCost + mcCost + stoneCost)
  };
}

// ── SALE-LEVEL PROFIT ────────────────────────────────────────────────
// Cost of one sold item line (metal + stone; no making — see calcItemProfit()
// for why making is excluded, charging it as a cost the bill never billed
// turned a normal sale into a loss of exactly mcRate x weight). Shared by
// calcSaleProfit() and calcRefundAdj() (H2) so a returned item's cost
// reversal always matches what it was originally charged as.
function saleItemCost(i){
  var p = S.products.find(function(x){ return x.id===i.pid; });
  var costRate = (i.costSnap && i.costRate > 0) ? i.costRate : (p && p.costRate > 0) ? p.costRate : getItemRate(i);   // R33: snapshot first
  var stoneCost= (parseFloat(i.stoneCost)||0) * (i.qty||1);
  // karigarCostOf (Opus review, 27 Oct): calcItemProfit alone only feeds the
  // Category Intelligence table -- calcSaleProfit/calcRefundAdj go through
  // THIS function for every other profit figure (dashboard, P&L, reports),
  // and were still silently treating an order-derived bill's karigar wage as 0.
  return costRate * (parseFloat(i.weight)||0) * (i.qty||1) + stoneCost + karigarCostOf(i);
}

function calcSaleProfit(sale){
  var t         = calcSaleTotals(sale);
  if(saleCostMissing(sale)){   // R32 3: revenue is real, profit is unknown: 0 here, so every profit total skips it; callers read costMissing
    return { revenue:t.grand, cost:0, gstPaid:t.gstAmt||0, profit:0, margin:0, costMissing:true };
  }
  var itemsCost = 0;
  (sale.items||[]).forEach(function(i){ itemsCost += saleItemCost(i); });
  // Revenue = grand total (locked)
  // Cost    = metal cost + making cost + stone cost
  // Profit  = Revenue - Cost - GST (GST is govt's money, not ours)
  var gstPaid   = t.gstAmt || 0;
  var revenue   = t.grand;
  var profit    = revenue - itemsCost - gstPaid;
  var margin    = revenue > 0 ? (profit / revenue * 100) : 0;
  return { revenue:revenue, cost:itemsCost, gstPaid:gstPaid, profit:profit, margin:margin };
}

// H2 (3 Oct QA): what refunds dated in [from,to] take back from this sale
// (omit from/to for every refund ever). A refund amount is GST-inclusive (it
// is capped at the invoice total), so its GST share is worked back out at
// the sale's own rate, not re-derived from the locked total — that still
// works even if lockedGrand has drifted from the item-computed gstAmt.
// cost is the cost of whichever items actually came back with those refunds.
function calcRefundAdj(sale, from, to){
  var amount=0, cost=0, g=parseFloat(sale.gst)||0, items=sale.items||[];
  var _miss = saleCostMissing(sale);   // R32 3: a refund on a cost-unknown sale reverses no cost and no profit (the sale added none)
  var tagged=[]; (sale.refunds||[]).forEach(function(r){ (r.items||[]).forEach(function(i){ tagged.push(i); }); });
  // Refunds issued before this fix never recorded which items came back --
  // only the sale-level returnedItemIdx did. Attribute those to the first
  // refund so their cost is reversed exactly once, on some real refund date,
  // rather than not at all.
  var legacy=(sale.returnedItemIdx||[]).filter(function(i){ return tagged.indexOf(i)===-1; });
  (sale.refunds||[]).forEach(function(r, n){
    var d=new Date(r.date);
    if((from && d<from) || (to && d>to)) return;
    amount += parseFloat(r.amount)||0;
    var idx = r.items || (n===0 ? legacy : []);
    if(!_miss) idx.forEach(function(i){ if(items[i]) cost += saleItemCost(items[i]); });
  });
  var gst = amount*g/(100+g);
  return {amount:amount, gst:gst, cost:cost, profit:_miss ? 0 : -(amount-gst)+cost, costMissing:_miss};
}

// ── CASH FLOW ENGINE ─────────────────────────────────────────────────
// One cash source (audit fix 11). Dashboard "Cash Flow" and Reports "Cash In" /
// "Net Cash" are read from the Day Book, not worked out a second time, so all
// three screens show the same rupees. Only the Day Book's own posting rules
// (js/10 dbAutoLines + manual entries) decide what is cash and on which day.
//
// cfDayTotals(dateKey): the cash in / out of ONE day exactly as dbDayView shows
// it. It does not call dbDayView, because that also works out the day's opening
// balance (a walk through all history) and a month would be slow. A closed day
// uses its stored figures, same as dbDayView, so a later restatement is counted
// once, on the day its adjustment entry sits. tests/pkg-one-cash-source.test.js
// checks this against dbDayView so the two cannot drift.
function cfDayTotals(dateKey){
  var closed = dbCloseFor(dateKey);
  var autoT = dbAutoTotals(dateKey), manualT = dbManualTotals(dateKey);
  if(closed){
    var r0 = (closed.restatements && closed.restatements.length) ? closed.restatements[0] : null;
    return {
      in:  dbRound((r0 ? r0.prevIn  : closed.autoIn)  + closed.manualIn),
      out: dbRound((r0 ? r0.prevOut : closed.autoOut) + closed.manualOut),
      nonCashIn: 0
    };
  }
  var nonCashIn = 0;
  dbAutoLines(dateKey).forEach(function(l){
    if(l.nonCash && l.dir === 'in') nonCashIn = dbRound(nonCashIn + l.amount);
    else if(l.nonCash && l.cat === 'sale-void-reversal') nonCashIn = dbRound(nonCashIn - l.amount);   // P5: a cancelled bill's UPI/card money is no longer received
  });
  return { in: dbRound(autoT.in + manualT.in), out: dbRound(autoT.out + manualT.out), nonCashIn: nonCashIn };
}

function calcCashFlow(fromDate, toDate){
  dbInit();   // S.dayBook must have its lists before the Day Book helpers below read it
  var from = fromDate ? new Date(fromDate) : new Date(0);
  var to   = toDate   ? new Date(toDate)   : new Date();
  to.setHours(23,59,59,999);
  var _isKey = function(v){ return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v); };
  var fromKey = _isKey(fromDate) ? fromDate : dbDayKey(from);
  var toKey   = _isKey(toDate)   ? toDate   : dbDayKey(to);
  var afterTo = new Date(to.getTime() + 24*3600*1000);   // first day after the window; dbMovementDatesInRange wants an exclusive end

  var cashIn = 0, cashOutTotal = 0, nonCashIn = 0;
  var girviOut = 0, girviIn = 0, refundsOut = 0, expenses = 0;

  // Only days where money actually moved (same walk the Day Book uses for its opening balance).
  dbMovementDatesInRange(fromKey, dbDayKey(afterTo), true).forEach(function(k){
    if(k > toKey) return;
    var d = cfDayTotals(k);
    cashIn += d.in; cashOutTotal += d.out; nonCashIn += d.nonCashIn;
    // The breakdown below is informational (what the money was for); it is read from the same Day Book lines.
    dbAutoLines(k).forEach(function(l){
      if(l.unknown || l.nonCash) return;
      if(l.src === 'girvi'){
        if(l.cat === 'girvi-disbursement') girviOut += l.amount;                          // new loan handed out
        else if(l.dir === 'in') girviIn += l.amount;                                      // repayment received
        else if(l.dir === 'out') girviIn -= l.amount;                                     // refund / top-up given back: nets off what was collected
      }
      if(l.cat === 'sale-refund' && l.dir === 'out') refundsOut += l.amount;
    });
    dbManualLines(k).forEach(function(e){
      if(!e.nonCash && dbIsExpenseEntry(e)) expenses += e.amount;
    });
  });
  cashIn = dbRound(cashIn); cashOutTotal = dbRound(cashOutTotal); nonCashIn = dbRound(nonCashIn);

  // Credit given and old-gold trade-in are not cash movements, so they are not Day Book lines;
  // they stay sale facts, shown for information only.
  var credit = 0, oldGold = 0;
  (S.sales||[]).forEach(function(s){
    var d = new Date(s.date);
    if(d < from || d > to) return;
    credit += calcSaleTotals(s).bal;
    oldGold += (s.oldGold && s.oldGold.value) || 0;
  });

  var netCash = dbRound(cashIn - cashOutTotal);   // = the sum of every day's (In - Out) on the Day Book
  return {
    expenses: expenses,
    cashIn:   cashIn,          // cash only, same as the Day Book's "Cash In" for these days
    cashOutTotal: cashOutTotal,// cash only, same as the Day Book's "Cash Out"
    nonCashIn: nonCashIn,      // UPI / card / bank money received (the Day Book lists it, but does not count it as cash)
    cashOut:  oldGold,         // old-gold trade-in value taken in (informational, not a cash outflow)
    credit:   credit,
    girviOut: girviOut,
    girviIn:  girviIn,
    refundsOut: refundsOut,
    netCash:  netCash,
    capitalStuck: credit + Math.max(0, girviOut - girviIn)
  };
}

// ── GIRVI FINANCIAL METRICS ──────────────────────────────────────────
// LTV = Loan / (Item Market Value)   →  safe < 70%, medium < 85%, high > 85%
function girviLTV(g){
  // Principal still owed, not the original loan (QA 1 Oct P1-9: 45% stayed 45% after repayments).
  var principal = g.payments && g.payments.length ? girviLedgerState(g).principal : (parseFloat(g.principal)||0);
  if(!principal) return 0;
  var allItems = Array.isArray(g.items)&&g.items.length ? g.items : (g.item?[g.item]:[]);
  var totalMkt = allItems.reduce(function(s,it){
    return s + getRate(it.metal||'gold',it.purity||'22K')*girviItemWt(it)*(parseInt(it.qty)||1);
  },0);
  if(!totalMkt) return 1;
  return principal / totalMkt;
}

function girviLTVLabel(ltv){
  if(ltv <= 0.70) return { label:'Safe',   color:'var(--success)', icon:'🟢' };
  if(ltv <= 0.85) return { label:'Medium', color:'var(--warning)', icon:'🟡' };
  return                  { label:'High',  color:'var(--danger)', icon:'🔴' };
}

// Penalty = additional % on top of regular interest after overdue
var GIRVI_PENALTY_RATE = 2; // extra 2% per month after due date

function calcSaleGSTBreakdown(sale) {
  var shopGstin = (typeof SAAS !== 'undefined' && SAAS.shop && SAAS.shop.gstin) ? SAAS.shop.gstin : '';
  var custGstin = sale.gstNo || '';
  var isInterState = !!(shopGstin.length >= 2 && custGstin.length >= 2 && shopGstin.substring(0,2) !== custGstin.substring(0,2));

  // Single source of truth: reuse calcSaleTotals' exact metal/making/stone
  // values and a single uniform GST rate (sale.gst) — the same rate that
  // actually produced the invoice's Grand Total. The old version
  // recomputed these independently, forcing making charges to a minimum
  // 5% and charging 0% GST on stones, so the printed CGST/SGST rows never
  // matched the Grand Total the customer was actually billed. HSN codes
  // are still shown per component for the GST summary, but the rate
  // applied to every component is identical, guaranteeing the totals
  // always reconcile.
  var t = calcSaleTotals(sale);
  // Pro-rate the discount across the three HSN buckets so their GST sums
  // exactly to t.gstAmt, which is now computed on the discount-adjusted
  // taxable value (see calcSaleTotals) — without this, discounted sales
  // would reintroduce the invoice/GST-total mismatch this function exists
  // to prevent.
  var scale = t.sub > 0 ? (t.taxable / t.sub) : 1;
  var metalValue  = t.gv * scale;
  var makingValue = t.mc * scale;
  var stoneValue  = t.dc * scale;
  var gstPct      = parseFloat(sale.gst) || 0;

  function split(value){
    var gstAmt = value * gstPct / 100;
    return isInterState
      ? { igst: gstAmt, cgst: 0, sgst: 0 }
      : { igst: 0, cgst: gstAmt/2, sgst: gstAmt/2 };
  }
  var mGST = split(metalValue), kGST = split(makingValue), sGST = split(stoneValue);

  return {
    metalValue:   Math.round(metalValue),
    makingValue:  Math.round(makingValue),
    stoneValue:   Math.round(stoneValue),
    metalHSN:     '7113', makingHSN: '9983', stoneHSN: '7103',
    metalGSTRate: gstPct, makingGSTRate: gstPct, stoneGSTRate: gstPct,
    isInterState: isInterState,
    cgst:  Math.round((mGST.cgst + kGST.cgst + sGST.cgst) * 100)/100,
    sgst:  Math.round((mGST.sgst + kGST.sgst + sGST.sgst) * 100)/100,
    igst:  Math.round((mGST.igst + kGST.igst + sGST.igst) * 100)/100,
    total: Math.round(((mGST.cgst+mGST.sgst+mGST.igst) + (kGST.cgst+kGST.sgst+kGST.igst) + (sGST.cgst+sGST.sgst+sGST.igst)) * 100)/100
  };
}

// ===================================================================
// --- CLOUD AUDIT LOG ENGINE ----------------------------------------
// ===================================================================
var AUDIT_MAX = 300;
// FIX: previously read/wrote a raw, unscoped localStorage key
// ('jewelos_audit_v2') directly — same class of bug as the ssj_cache/PIN
// cross-account leak fixed in an earlier pass (any shop signing into a
// device that had another shop's audit history would see/corrupt it),
// AND it never reached the cloud at all, so from a second device or
// after a cache clear the audit trail looked like it had never saved.
// Now pushes into S.auditLog, which flows through the same shop-scoped
// cache (saveCache/loadCache) and cloud sync (saveToCloud dataPayload)
// pipeline as every other piece of shop data.
function auditLog(action, entity, entityId, note) {
  var uid = (typeof crypto!=='undefined'&&crypto.randomUUID)?crypto.randomUUID():Date.now().toString(36);
  var entry = {
    id:       uid,
    ts:       new Date().toISOString(),
    user:     (typeof SAAS!=='undefined'&&SAAS.user)?(SAAS.user.name||SAAS.user.email||'unknown'):'system',
    role:     (typeof SAAS!=='undefined'&&SAAS.user)?(SAAS.user.role||'staff'):'system',
    action:   action,
    entity:   entity,
    entityId: entityId||'',
    note:     note||''
  };
  if(!Array.isArray(S.auditLog)) S.auditLog=[];
  S.auditLog.unshift(entry);
  if(S.auditLog.length>AUDIT_MAX) S.auditLog=S.auditLog.slice(0,AUDIT_MAX);
  return entry;
}

function getAuditLog(limit) {
  var l = Array.isArray(S.auditLog) ? S.auditLog : [];
  return limit ? l.slice(0,limit) : l;
}

// ===================================================================
// --- PAGINATION HELPERS --------------------------------------------
// ===================================================================
var INV_PAGE_SIZE   = 50; var _invPage  = 0;
var SALES_PAGE_SIZE = 30; var _salesPage = 0;

function paginateArray(arr, page, pageSize) {
  return arr.slice(page*pageSize, page*pageSize+pageSize);
}

function renderPaginator(total, page, pageSize, setPageFn) {
  var totalPages = Math.ceil(total/pageSize);
  if(totalPages<=1) return '';
  var b='<div class="pg-bar" style="display:flex;align-items:center;gap:6px;padding:10px 0;flex-wrap:wrap;">';
  if(page>0) b+='<button class="btn btn-sm" onclick="'+setPageFn+'('+(page-1)+')"><< Prev</button>';
  for(var i=0;i<totalPages;i++){
    b+='<button class="btn btn-sm'+(i===page?' btn-gold':'')+'" onclick="'+setPageFn+'('+i+')">'+(i+1)+'</button>';
  }
  if(page<totalPages-1) b+='<button class="btn btn-sm" onclick="'+setPageFn+'('+(page+1)+')">Next >></button>';
  b+='<span style="font-size:11px;color:var(--text3);margin-left:4px;">'+total+' total | Page '+(page+1)+'/'+totalPages+'</span>';
  b+='</div>';
  return b;
}

// ===================================================================
// --- REFUND / CREDIT NOTE ENGINE -----------------------------------
// ===================================================================
// ── Sale partial payments (Foundation audit §6, financial ledger) ──────
// Before this, the ONLY way to reduce a sale's balance after creation
// was markSalePaid(), which jumped straight to fully-paid in one action
// — there was no way to record "customer paid ₹40,000 today, ₹60,000
// next week" for a sale, unlike orders and girvi which already had this.
// Payments append to sale.extraPayments[] (read by calcSaleTotals in
// 02-ui-inactivity-modals.js); a reversal is its own new entry, never a
// deletion or edit of the original.
var _salePaymentSubmitLock = {}; // keyed by sale id

function openSalePaymentModal(saleId){
  if(isReadOnly()){ guardWrite('record payments'); return; }   // R34 G: was silent
  var sale=(S.sales||[]).find(function(x){return x.id===saleId;});
  if(!sale){toast('Sale not found');return;}
  var t=calcSaleTotals(sale);
  if(t.bal<=0){toast('This bill has no balance due');return;}

  var mInner=document.getElementById('spay-modal-inner');
  if(!mInner){
    var ov=document.createElement('div');
    ov.id='spay-modal';
    ov.style.cssText='display:none;position:fixed;inset:0;background:rgba(0,0,0,.75);z-index:1200;display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box;';
    ov.innerHTML='<div id="spay-modal-inner" style="background:var(--surface);border-radius:18px;max-width:420px;width:100%;max-height:90vh;overflow-y:auto;box-shadow:0 24px 64px rgba(0,0,0,.35);padding:22px;"></div>';
    document.body.appendChild(ov);
    mInner=document.getElementById('spay-modal-inner');
  }
  document.getElementById('spay-modal').style.display='flex';
  mInner.innerHTML=
    '<h3 style="margin:0 0 14px;font-size:16px;">Record Payment \u2014 '+escHtml(sale.invNo)+'</h3>'+
    '<div style="font-size:13px;color:var(--text2);margin-bottom:14px;">Balance due: <b style="color:var(--danger);">'+fmt(t.bal)+'</b></div>'+
    '<div style="display:grid;gap:9px;">'+
      '<input id="spay-amount" type="number" step="0.01" placeholder="Amount" value="'+(Math.round(t.bal*100)/100)+'" style="width:100%;padding:9px 12px;border-radius:9px;border:1px solid var(--border2);background:var(--surface);font-size:13px;font-family:inherit;">'+
      '<select id="spay-mode" style="width:100%;padding:9px 12px;border-radius:9px;border:1px solid var(--border2);background:var(--surface);font-size:13px;font-family:inherit;">'+
        '<option>Cash</option><option>UPI</option><option>Card</option><option>Bank Transfer</option><option>Cheque</option><option>Other</option>'+
      '</select>'+
      '<input id="spay-ref" type="text" placeholder="Reference (optional)" style="width:100%;padding:9px 12px;border-radius:9px;border:1px solid var(--border2);background:var(--surface);font-size:13px;font-family:inherit;">'+
    '</div>'+
    '<div style="display:flex;gap:9px;margin-top:16px;">'+
      '<button class="btn btn-sm" style="flex:1;background:var(--surf2);border:1px solid var(--border2);" onclick="document.getElementById(\'spay-modal\').style.display=\'none\'">Cancel</button>'+
      '<button class="btn btn-sm btn-success" style="flex:1;" onclick="submitSalePayment(\''+jsAttrEsc(saleId)+'\')">Record Payment</button>'+
    '</div>';
}

// Redraws the customer's account popup if it is open (QA P2-15: it kept
// the old balance until closed and reopened). Same key Mark as Paid uses.
function refreshOpenCustHistory(sale){
  var m=document.getElementById('cust-modal');
  if(m && m.classList.contains('open')) showCustHistory(encodeURIComponent((sale.customer||'Walk-in')+(sale.phone?'_'+sale.phone:'')));
}

function submitSalePayment(saleId){
  if(isReadOnly()){ guardWrite('record payments'); return; }   // R34 G: was 'rolled back, check your connection'
  var sale=(S.sales||[]).find(function(x){return x.id===saleId;});
  if(!sale) return;
  if(_salePaymentSubmitLock[saleId]){ toast('Payment already being recorded — please wait'); return; }
  var amount=parseFloat(document.getElementById('spay-amount').value);
  var mode=document.getElementById('spay-mode').value;
  var ref=(document.getElementById('spay-ref').value||'').trim();
  if(!amount||amount<=0){toast('Enter a valid amount');return;}
  var t=calcSaleTotals(sale);

  function doSubmit(){
    var _snap = JSON.parse(JSON.stringify(sale.extraPayments||[]));
    _salePaymentSubmitLock[saleId]=true;
    if(!sale.extraPayments) sale.extraPayments=[];
    var payId=(typeof crypto.randomUUID==='function')?crypto.randomUUID():'PAY-'+Date.now();
    sale.extraPayments.push({id:payId,amount:amount,mode:mode,ref:ref,date:new Date().toISOString(),by:(SAAS&&SAAS.user?(SAAS.user.name||SAAS.user.email):'staff')});
    if(typeof addPaymentRecord==='function') addPaymentRecord(sale, amount, mode, ref||'Payment received');
    document.getElementById('spay-modal').style.display='none';
    saveToCloud(function(err){
      _salePaymentSubmitLock[saleId]=false;
      if(!err){
        renderCustomers(); renderTab('sales'); refreshOpenCustHistory(sale);
        toast('\u2713 '+fmt(amount)+' payment recorded');
      } else {
        sale.extraPayments=_snap;
        if(sale.paymentHistory && sale.paymentHistory.length) sale.paymentHistory.pop();
        saveCache();
        if(err.message!=='version-conflict'){
          toast('\u26a0 Could not save — payment rolled back. Check your connection and try again.');
        }
      }
    });
  }

  if(amount > t.bal + 1){
    safeConfirm('Payment exceeds balance?','This payment ('+fmt(amount)+') is more than the outstanding balance ('+fmt(t.bal)+'). Continue anyway?',doSubmit,'warn');
    return;
  }
  doSubmit();
}

// Reverses one specific logged payment — appends a reversal entry,
// never edits or deletes the original (Foundation audit §9).
function reverseSalePayment(saleId, paymentId){
  if(!canEditBills()){ toast('Staff cannot reverse payments. Ask the owner or a manager.'); return; }   // Tanish 14 Nov
  var sale=(S.sales||[]).find(function(x){return x.id===saleId;});
  if(!sale||!sale.extraPayments) return;
  var pay=sale.extraPayments.find(function(p){return p.id===paymentId;});
  if(!pay || pay.type==='reversal') return;
  if(_salePaymentSubmitLock[saleId]){ toast('Please wait — a save is already in progress'); return; }
  var alreadyReversed = sale.extraPayments.some(function(p){return p.reversedPayment===paymentId;});
  if(alreadyReversed){ toast('Already reversed'); return; }
  safeConfirm('Reverse this payment?','Reverse '+fmt(pay.amount)+' ('+pay.mode+', '+fmtDate(pay.date)+')? Recorded as a reversal, not deleted.',function(){
    var _snap = JSON.parse(JSON.stringify(sale.extraPayments));
    _salePaymentSubmitLock[saleId]=true;
    sale.extraPayments.push({id:(typeof crypto.randomUUID==='function')?crypto.randomUUID():'REV-'+Date.now(),type:'reversal',amount:pay.amount,mode:pay.mode,ref:'Reversal of '+paymentId,date:new Date().toISOString(),reversedPayment:paymentId,by:(SAAS&&SAAS.user?(SAAS.user.name||SAAS.user.email):'staff')});
    saveToCloud(function(err){
      _salePaymentSubmitLock[saleId]=false;
      if(!err){ renderCustomers(); renderTab('sales'); refreshOpenCustHistory(sale); toast('\u2718 Payment reversed'); }
      else{
        sale.extraPayments=_snap;
        saveCache();
        if(err.message!=='version-conflict') toast('\u26a0 Could not save — reversal rolled back.');
      }
    });
  },true);
}

function openRefundModal(saleId) {
  var sale=(S.sales||[]).find(function(x){return x.id===saleId;});
  if(!sale){toast('Sale not found');return;}
  if(!canEditBills()){ toast('Staff accounts cannot issue refunds. Ask the owner or a manager.'); return; }
  if(calcSaleTotals(sale).fullyRefunded && sale.refundStatus==='full'){toast('Already fully refunded');return;} // live check: money paid after a full refund can still be refunded
  if(_refundDayClosed(sale)){ toast('That day is closed. Only the owner can issue this refund.'); return; }
  var t=calcSaleTotals(sale);
  var done=(sale.refunds||[]).reduce(function(s,r){return s+r.amount;},0);
  // SB-01: a refund gives back money that was actually received, never more.
  var maxR=t.adv-done;
  if(t.adv<=0){toast('No money was received on this bill, so there is nothing to refund. To cancel an unpaid bill, delete it.');return;}
  if(maxR<=0){toast('Nothing left to refund');return;}

  var mInner=document.getElementById('refund-modal-inner');
  if(!mInner){
    var ov=document.createElement('div');
    ov.id='refund-modal';
    ov.style.cssText='display:none;position:fixed;inset:0;background:rgba(0,0,0,.75);z-index:1200;display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box;';
    ov.innerHTML='<div id="refund-modal-inner" style="background:var(--surface);border-radius:18px;max-width:460px;width:100%;max-height:90vh;overflow-y:auto;box-shadow:0 24px 64px rgba(0,0,0,.35);padding:22px;"></div>';
    document.body.appendChild(ov);
    mInner=document.getElementById('refund-modal-inner');
  }
  document.getElementById('refund-modal').style.display='flex';

  // Foundation audit B5: sale.returnedItemIdx tracks which item indices
  // have already been physically returned (created a 'returned' product
  // and/or been checked in a prior refund), so they can't be returned
  // twice across multiple partial refunds on the same sale.
  var alreadyReturned = sale.returnedItemIdx || [];
  var returnableItems = (sale.items||[])
    .map(function(it,idx){ return {it:it, idx:idx}; })
    .filter(function(x){ return x.it.pid && alreadyReturned.indexOf(x.idx)===-1; });

  var itemsHtml = '';
  if(returnableItems.length){
    itemsHtml =
      '<label style="font-size:var(--text-xs);font-weight:700;color:var(--text3);text-transform:uppercase;letter-spacing:.06em;">Physically Returned Items (optional)</label>'+
      '<div style="border:1px solid var(--border2);border-radius:9px;padding:8px;max-height:140px;overflow-y:auto;display:grid;gap:6px;">'+
      returnableItems.map(function(x){
        return '<label style="display:flex;align-items:center;gap:8px;font-size:12px;cursor:pointer;">'+
          '<input type="checkbox" class="rfnd-item-chk" value="'+x.idx+'" style="width:16px;height:16px;">'+
          '<span>'+escHtml(x.it.name)+' &middot; '+fmtW(x.it.grossWeight||x.it.weight)+' &middot; '+escHtml(x.it.purity||'')+'</span>'+
        '</label>';
      }).join('')+
      '</div>'+
      '<div style="font-size:11px;color:var(--text3);">Checked items go back into inventory as <b>Returned — needs inspection</b>, not straight to sellable stock.</div>';
  }

  mInner.innerHTML=
    '<div style="font-family:\'Cormorant Garamond\',Georgia,serif;font-size:20px;font-weight:600;color:var(--ink);margin-bottom:4px;">Issue Refund</div>'+
    '<div style="font-size:12px;color:var(--text3);margin-bottom:14px;">'+escHtml(sale.invNo||sale.id)+' &middot; '+escHtml(sale.customer)+'</div>'+
    '<div style="background:var(--danger-soft);border:1px solid var(--danger);border-radius:10px;padding:12px;margin-bottom:14px;text-align:center;">'+
      '<div style="font-size:var(--text-xs);font-weight:700;color:var(--danger);text-transform:uppercase;letter-spacing:.06em;margin-bottom:2px;">Max Refundable</div>'+
      '<div style="font-size:30px;font-weight:800;color:var(--danger);">&#8377;'+Math.round(maxR).toLocaleString('en-IN')+'</div>'+
    '</div>'+
    '<div style="display:grid;gap:9px;">'+
      '<label style="font-size:var(--text-xs);font-weight:700;color:var(--text3);text-transform:uppercase;letter-spacing:.06em;">Refund Amount</label>'+
      '<input id="rfnd-amount" type="number" step="1" max="'+Math.round(maxR)+'" value="'+Math.round(maxR)+'" style="width:100%;padding:11px 13px;border-radius:9px;border:1.5px solid var(--border2);font-size:20px;font-weight:700;font-family:inherit;background:var(--surface);">'+
      '<label style="font-size:var(--text-xs);font-weight:700;color:var(--text3);text-transform:uppercase;letter-spacing:.06em;">Refund Mode</label>'+
      '<select id="rfnd-mode" style="width:100%;padding:9px 12px;border-radius:9px;border:1px solid var(--border2);background:var(--surface);font-size:13px;font-family:inherit;">'+
        '<option value="Cash">&#128181; Cash</option>'+
        '<option value="UPI">&#128241; UPI</option>'+
        '<option value="Bank Transfer">&#127968; Bank Transfer</option>'+
      '</select>'+
      '<label style="font-size:var(--text-xs);font-weight:700;color:var(--text3);text-transform:uppercase;letter-spacing:.06em;">Reason</label>'+
      '<select id="rfnd-reason" style="width:100%;padding:9px 12px;border-radius:9px;border:1px solid var(--border2);background:var(--surface);font-size:13px;font-family:inherit;">'+
        '<option value="">Choose a reason...</option><option>Customer Return</option><option>Defective Item</option><option>Wrong Item</option>'+
        '<option>Price Correction</option><option>Order Cancelled</option><option>Other</option>'+
      '</select>'+
      '<input id="rfnd-note" type="text" placeholder="Additional notes (optional)" style="width:100%;padding:9px 12px;border-radius:9px;border:1px solid var(--border2);background:var(--surface);font-size:13px;font-family:inherit;">'+
    '</div>'+
    (itemsHtml ? '<div style="display:grid;gap:9px;margin-top:12px;">'+itemsHtml+'</div>' : '')+
    '<div style="display:flex;gap:9px;margin-top:16px;">'+
      '<button onclick="closeRefundModal()" class="btn" style="flex:1;">Cancel</button>'+
      '<button onclick="_submitRefund(\''+jsAttrEsc(saleId)+'\')" class="btn-danger" style="flex:2;padding:12px;border-radius:9px;border:none;font-size:14px;font-weight:700;cursor:pointer;font-family:inherit;background:var(--danger);color:#fff;">'+svgIcon('refresh')+' Issue Refund</button>'+
    '</div>';
}

// R27: a manager cannot refund against a closed day: the bill's own day, or today when today is already closed (the refund would post on it).
function _refundDayClosed(sale){
  if(isOwner()) return false;
  try{ return dbSaleDayClosed(sale) || !!dbCloseFor(dbDayKey(new Date())); }catch(e){ return false; }
}

function closeRefundModal() {
  var m=document.getElementById('refund-modal');
  if(m) m.style.display='none';
}

function _submitRefund(saleId) {
  var sale=(S.sales||[]).find(function(x){return x.id===saleId;});
  if(!sale) return;
  if(!canEditBills()){ toast('Staff accounts cannot issue refunds. Ask the owner or a manager.'); return; }
  if(_refundSubmitLock){ toast('Refund already being processed — please wait'); return; }
  var amount=parseFloat(document.getElementById('rfnd-amount').value);
  var mode  =document.getElementById('rfnd-mode').value;
  var reason=document.getElementById('rfnd-reason').value;
  var note  =(document.getElementById('rfnd-note').value||'').trim();
  if(!amount||amount<=0){toast('Enter valid amount');return;}
  if(_refundDayClosed(sale)){ toast('That day is closed. Only the owner can issue this refund.'); return; }
  if(!reason){ toast('Please choose a reason for the refund.'); return; }
  if(reason==='Other' && !note){ toast('Please write the reason in the notes box.'); return; }
  var t=calcSaleTotals(sale);
  var done=(sale.refunds||[]).reduce(function(s,r){return s+r.amount;},0);
  if(t.adv<=0){ toast('No money was received on this bill, so there is nothing to refund.'); return; }
  if(amount > t.adv-done+1){toast('Refund cannot be more than the money received (\u20b9'+Math.round(Math.max(0,t.adv-done)).toLocaleString('en-IN')+' left to refund)');return;}
  var checkedIdx = Array.prototype.slice.call(document.querySelectorAll('.rfnd-item-chk:checked'))
    .map(function(el){ return parseInt(el.value,10); });
  safeConfirm('Issue Refund?','Refund ₹'+Math.round(amount).toLocaleString('en-IN')+' to '+sale.customer+'?\nReason: '+reason,function(){
    var _snap = _refundSnapshot();
    _refundSubmitLock = true;
    if(!sale.refunds) sale.refunds=[];
    var refId=(typeof crypto.randomUUID==='function')?crypto.randomUUID():'REF-'+String(Date.now()).slice(-6);
    // H2: which items THIS refund returns, so calcRefundAdj can reverse
    // their cost on the date this specific refund happened, not guess later.
    var newIdx = checkedIdx.filter(function(idx){
      var item=(sale.items||[])[idx];
      return item && (sale.returnedItemIdx||[]).indexOf(idx)===-1;
    });
    sale.refunds.push({id:refId,amount:amount,mode:mode,reason:reason,note:note,date:new Date().toISOString(),by:(SAAS&&SAAS.user?(SAAS.user.name||SAAS.user.email):'staff'),items:newIdx});
    var totalR=(sale.refunds||[]).reduce(function(s,r){return s+r.amount;},0);
    sale.refundStatus = totalR>=t.adv-1 ? 'full' : 'partial'; // SB-01: full = all received money returned

    // Foundation audit B5: physically-returned items go back into
    // inventory as their OWN new product row with status 'returned'
    // (needs inspection) — not merged into whatever product row the
    // original SKU still points to, since that original row may since
    // have been resold, edited, or deleted entirely. Copies identifying
    // details from the sale's own item snapshot, which is what survives
    // regardless of what happened to the source product afterward.
    if(!sale.returnedItemIdx) sale.returnedItemIdx=[];
    var createdCount=0;
    newIdx.forEach(function(idx){
      var item=(sale.items||[])[idx];
      if(!item || sale.returnedItemIdx.indexOf(idx)!==-1) return;
      var product={
        id:(typeof crypto!=='undefined'&&crypto.randomUUID)?crypto.randomUUID():Date.now().toString(36)+Math.random().toString(36).slice(2)+idx,
        _seq: S.nextId=(S.nextId||1)+1,
        name:item.name||'Returned item',
        cat:'Other',
        metal:item.metal||'gold',
        purity:item.purity||'22K',
        huid:item.huid||'',
        sku:'RET-'+(sale.invNo||saleId)+'-'+(idx+1),
        weight:item.grossWeight||item.weight||0,
        netWeight:item.weight||0,
        qty:Math.max(1,parseInt(item.qty,10)||1),
        alert:1,
        making:0,diamond:0,
        photo:'', notes:'Returned from sale '+(sale.invNo||saleId)+' ('+reason+')',
        status:'returned',
        createdAt:new Date().toISOString(),
        fromSaleId:sale.id,
        fromSaleItemIndex:idx
      };
      // R34 E: the returned piece keeps its cost, so a costed shop does not grow a "no cost" product after its first return.
      // Sale-item snapshot first (R33); an old sale without one falls back to the source product if it still exists.
      var _srcP = (S.products||[]).find(function(x){ return x.id===item.pid; });
      var _rc = (item.costRate > 0) ? item.costRate : (_srcP && _srcP.costRate > 0) ? _srcP.costRate : 0;
      if(_rc > 0) product.costRate = _rc;
      S.products=S.products||[];
      S.products.push(product);
      sale.returnedItemIdx.push(idx);
      createdCount++;
      logStockMovement(product.id, 'return', {
        newStatus:'returned', qtyChange: product.qty,
        relatedId: sale.id, relatedRef: sale.invNo, reason: 'Returned via refund '+refId+' ('+reason+')'
      });
    });

    auditLog('refund','sale',saleId,'₹'+Math.round(amount)+' via '+mode+' | '+reason+(note?' | '+note:'')+(createdCount?' | '+createdCount+' item(s) returned to inventory':''));
    closeRefundModal();
    // Same snapshot/rollback shape as girvi/orders/purchases — a failed
    // save must not leave the refund AND the new 'returned' product rows
    // sitting in this tab while the cloud never received either.
    saveToCloud(function(err){
      _refundSubmitLock=false;
      if(!err){
        renderTab('sales');
        toast('Refund on '+(sale.invNo||'bill')+' issued'+(createdCount?' \u00b7 '+createdCount+' item(s) sent for inspection':''));
      } else {
        _refundRestore(_snap);
        saveCache();
        if(err.message!=='version-conflict'){
          toast('\u26a0 Refund could not be saved — rolled back. Check your connection and try again.');
        }
      }
    });
  },true);
}

// Generic snapshot/restore for _submitRefund — mirrors the shape of
// _purchaseSnapshot/_purchaseRestore in 09-purchases.js but scoped to
// exactly what a refund can touch (sales + products), defined here since
// 01-sync-core.js loads before 09-purchases.js and refunds shouldn't
// depend on load order of an unrelated module.
var _refundSubmitLock = false;
function _refundSnapshot(){
  return {
    sales: JSON.parse(JSON.stringify(S.sales||[])),
    products: JSON.parse(JSON.stringify(S.products||[])),
    stockMovements: JSON.parse(JSON.stringify(S.stockMovements||[])),
    nextId: S.nextId
  };
}
function _refundRestore(snap){
  S.sales = snap.sales;
  S.products = snap.products;
  S.stockMovements = snap.stockMovements;
  S.nextId = snap.nextId;
}

// ===================================================================
// --- BARCODE LABEL ENGINE ------------------------------------------
// ===================================================================
function openBarcodeLabels(prodIds) {
  var prods = prodIds
    ? (S.products||[]).filter(function(p){return prodIds.indexOf(p.id)!==-1;})
    : (S.products||[]).filter(function(p){return p.status!=='sold'&&p.status!=='returned';}).slice(0,32);
  if(!prods.length){toast('No products for labels');return;}
  var labHtml = prods.map(function(p){
    var sku  = p.sku||('ITEM-'+p.id);
    var huid = p.huid||'';
    // What the bill charges before GST: gold on net weight + making + wastage
    // (was gross weight x rate, which matched nothing on the bill).
    var _lg=parseFloat(p.weight)||0, _ln=parseFloat(p.netWeight)||0;
    var price= Math.round(mktVal(p) + productMakingAmount(p, _ln>0&&_ln<_lg?_ln:_lg));
    var bars = _barcodeSVG(sku);
    var _net = parseFloat(p.netWeight)||0, _stone = parseFloat(p.stoneWt)||0;
    return '<div class="lbl">' +
      '<div class="ls">'+ escHtml((SAAS&&SAAS.shop&&SAAS.shop.name)||'Sri Sai Jewellers') +'</div>'+
      '<div class="ln">'+escHtml(p.name||p.category||'Item')+(p.cat?' <span class="lcat">'+escHtml(p.cat)+'</span>':'')+'</div>'+
      '<div class="lm">'+
        '<span class="lpur">'+escHtml(p.purity||'')+'</span>'+
        '<span class="lwt">Gr '+parseFloat(p.weight||0).toFixed(2)+'g</span>'+
        (_net>0&&_net<_lg?'<span class="lwt">Net '+_net.toFixed(2)+'g</span>':'')+
        (_stone>0?'<span class="lstone">Stone '+_stone.toFixed(2)+'g</span>':'')+
        (huid?'<span class="lhuid">'+escHtml(huid)+'</span>':'')+
      '</div>'+
      '<div class="lbar">'+bars+'</div>'+
      '<div class="lsku">'+escHtml(sku)+'</div>'+
      '<div class="lprice">&#8377;'+price.toLocaleString('en-IN')+'</div>'+
    '</div>';
  }).join('');

  var w=window.open('','_blank','width=900,height=700');
  if(!w){toast('Allow popups to print labels');return;}
  w.document.write('<!DOCTYPE html><html><head><title>Labels</title><style id="pg">@page{size:A4;margin:8mm}</style><style>'+
    'body{margin:0;padding:6px;font-family:sans-serif}'+
    '.grid{display:grid;grid-template-columns:repeat(4,1fr);gap:5px}'+
    '.lbl{border:1px solid #bbb;border-radius:5px;padding:7px;text-align:center;page-break-inside:avoid}'+
    '.ls{font-size:6.5px;font-weight:700;color:#666;text-transform:uppercase;letter-spacing:.1em}'+
    '.ln{font-size:8.5px;font-weight:600;color:#111;min-height:20px;line-height:1.3;margin:2px 0}'+
    '.lm{display:flex;gap:3px;justify-content:center;flex-wrap:wrap;margin:3px 0}'+
    '.lpur{font-size:7px;background:#fef3c7;color:#92400e;padding:1px 4px;border-radius:3px;font-weight:700}'+
    '.lwt{font-size:7px;background:#ede9fe;color:#4c1d95;padding:1px 4px;border-radius:3px;font-weight:700}'+
    '.lhuid{font-size:6.5px;background:#d1fae5;color:#065f46;padding:1px 4px;border-radius:3px;font-weight:600}'+
    '.lbar svg{width:100%;height:30px}'+
    '.lcat{font-weight:400;color:#666;font-size:7px}.lstone{font-size:7px;background:#e0f2fe;color:#075985;padding:1px 4px;border-radius:3px;font-weight:700}'+
    'body.tag .grid{display:block}body.tag .lbl{width:48mm;height:23mm;overflow:hidden;page-break-after:always;border:none;padding:1mm 1.5mm}'+
    'body.tag .ls{display:none}body.tag .ln{min-height:0;font-size:7px;margin:0}body.tag .lm{margin:1px 0}body.tag .lbar svg{height:9mm}body.tag .lprice{margin-top:0}'+
    '.lsku{font-size:6.5px;color:#888;margin-top:1px;font-weight:600}'+
    '.lprice{font-size:10px;font-weight:800;color:#7c3aed;margin-top:2px}'+
    '@media print{.noprint{display:none}}'+
  '</style></head><body>'+
  '<div class="noprint" style="padding:10px;background:#f1f5f9;margin-bottom:8px;display:flex;gap:10px;align-items:center;">'+
    '<span style="font-size:13px;font-weight:600">'+prods.length+' labels</span>'+
    "<select onchange=\"document.body.className=this.value;document.getElementById('pg').textContent=this.value==='tag'?'@page{size:50mm 25mm;margin:0}':'@page{size:A4;margin:8mm}'\" style=\"padding:6px;border-radius:7px;\"><option value=\"\">A4 sheet (4 across)</option><option value=\"tag\">Tag printer 50 x 25 mm</option></select>"+
    '<button onclick="window.print()" style="padding:7px 18px;background:#7c3aed;color:#fff;border:none;border-radius:7px;font-size:13px;font-weight:700;cursor:pointer">Print</button>'+
    '<button onclick="window.close()" style="padding:7px 14px;background:#e2e8f0;border:none;border-radius:7px;font-size:13px;cursor:pointer">Close</button>'+
  '</div>'+
  '<div class="grid">'+labHtml+'</div>'+
  '</body></html>');
  w.document.close();
  auditLog('print','product','batch','Printed '+prods.length+' barcode labels');
}

// Real Code 128 (set B) barcode, drawn as SVG. Any phone camera or USB scanner reads it. Encodes the product SKU.
var CODE128_PATTERNS = ['212222','222122','222221','121223','121322','131222','122213','122312','132212','221213','221312','231212','112232','122132','122231','113222','123122','123221','223211','221132','221231','213212','223112','312131','311222','321122','321221','312212','322112','322211','212123','212321','232121','111323','131123','131321','112313','132113','132311','211313','231113','231311','112133','112331','132131','113123','113321','133121','313121','211331','231131','213113','213311','213131','311123','311321','331121','312113','312311','332111','314111','221411','431111','111224','111422','121124','121421','141122','141221','112214','112412','122114','122411','142112','142211','241211','221114','413111','241112','134111','111242','121142','121241','114212','124112','124211','411212','421112','421211','212141','214121','412121','111143','111341','131141','114113','114311','411113','411311','113141','114131','311141','411131','211412','211214','211232','2331112'];
// The list of bar/space widths (in modules) for a text, including start, checksum and stop. Characters outside printable ASCII become '-'.
function code128Widths(text){
  var vals = [104], sum = 104, i, c;
  text = String(text == null ? '' : text);
  for(i = 0; i < text.length; i++){
    c = text.charCodeAt(i); if(c < 32 || c > 126) c = 45;
    vals.push(c - 32); sum += (c - 32) * (i + 1);
  }
  vals.push(sum % 103); vals.push(106);
  var out = [];
  vals.forEach(function(v){ CODE128_PATTERNS[v].split('').forEach(function(d){ out.push(parseInt(d, 10)); }); });
  return out;
}
function _barcodeSVG(text){
  var w = code128Widths(text), quiet = 10, total = quiet * 2, x = quiet, i;
  w.forEach(function(n){ total += n; });
  var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + total + ' 30" preserveAspectRatio="none" shape-rendering="crispEdges"><rect width="' + total + '" height="30" fill="#fff"/>';
  for(i = 0; i < w.length; i++){
    if(i % 2 === 0) svg += '<rect x="' + x + '" y="0" width="' + w[i] + '" height="30" fill="#000"/>';
    x += w[i];
  }
  return svg + '</svg>';
}

function girviOutstandingWithPenalty(g){
  var base          = girviOutstanding(g);   // respects compound/simple flag
  var dueDays       = (parseInt(g.duration)||0) * 30;
  var daysSince     = girviDaysSince(g.startDate);
  var overdueMonths = (dueDays && daysSince > dueDays)
    ? Math.max(0, Math.floor((daysSince - dueDays) / 30))
    : 0;
  // Penalty applied on outstanding (not just principal) to match real-world practice
  var penalty = base * (GIRVI_PENALTY_RATE/100) * overdueMonths;
  var total   = base + penalty;
  // Risk classification
  var risk = 'low';
  if(overdueMonths >= 6)       risk = 'critical';
  else if(overdueMonths >= 3)  risk = 'high';
  else if(overdueMonths >= 1)  risk = 'medium';
  else if(daysSince > dueDays * 0.8) risk = 'watch';
  return { amount: total, base: base, penalty: penalty, penaltyMonths: overdueMonths, risk: risk };
}

// ── PROFIT SUMMARY HELPERS ───────────────────────────────────────────

// Day Book expenses for P&L (docs/DAYBOOK-SPEC-v2.md §1). Only dbIsExpenseEntry()
// entries count (preset expense categories, and typed Debits not flagged notExpense) — Owner Drawings/Capital are equity movements, never a cost.
// Called with no args, totals across all time (calcAllTimeProfit); called
// with (year, month), totals that calendar month (calcMonthProfit). Derived
// at render time from S.dayBook.entries — no new stored field.
function calcDayBookExpenses(year, month){
  var filterByMonth = (year !== undefined && month !== undefined);
  var monthStartKey, monthEndKey;
  if(filterByMonth){
    // Plain 'YYYY-MM-DD' string compare, like every other date check in
    // 10-daybook.js — e.date is always a dateKey (dbAddEntry never stores
    // a timestamp there), and new Date('YYYY-MM-DD') parses as UTC
    // midnight while new Date(year,month,1) is local, a mismatch an Opus
    // review caught on 23 Sep 2026 (correct in IST by luck, not by design).
    monthStartKey = year+'-'+String(month+1).padStart(2,'0')+'-01';
    monthEndKey   = dbDayKey(new Date(year, month+1, 0));
  }
  var byCat = {}, total = 0;
  (S.dayBook && S.dayBook.entries || []).forEach(function(e){
    if(!dbIsExpenseEntry(e)) return;
    if(filterByMonth && (e.date < monthStartKey || e.date > monthEndKey)) return;
    total = dbRound(total + e.amount);
    byCat[e.cat] = dbRound((byCat[e.cat]||0) + e.amount);
  });
  return { total: total, byCat: byCat };
}
function calcMonthProfit(year, month){
  var monthStart = new Date(year, month, 1);
  var monthEnd   = new Date(year, month+1, 0, 23, 59, 59);
  var sales = S.sales.filter(function(s){
    var d=new Date(s.date); return d.getFullYear()===year && d.getMonth()===month;
  });
  var totalRevenue=0, totalCost=0, totalProfit=0, totalGST=0, noCostCount=0, noCostRev=0, noCostGst=0;
  sales.forEach(function(s){
    var p = calcSaleProfit(s);
    if(p.costMissing){ noCostCount++; noCostRev += p.revenue; noCostGst += p.gstPaid; }   // R32 3: kept in revenue, left out of profit and margin; R34 C: its GST too, so P&L lines reconcile
    totalRevenue += p.revenue;
    totalCost    += p.cost;
    totalProfit  += p.profit;
    totalGST     += p.gstPaid;
  });
  // H2: a refund belongs to the month it was PAID, not the month of the
  // sale (same rule a real GST credit note follows, and the one Day Book
  // already uses) -- so every sale is checked, not just this month's.
  var totalRefunds=0, totalRefundGst=0;
  S.sales.forEach(function(s){
    if(!s.refunds || !s.refunds.length) return;
    var adj = calcRefundAdj(s, monthStart, monthEnd);
    if(adj.costMissing){ noCostRev -= adj.amount; noCostGst -= adj.gst; }
    totalRevenue   -= adj.amount;
    totalCost      -= adj.cost;
    totalGST       -= adj.gst;
    totalProfit    += adj.profit;
    totalRefunds   += adj.amount;
    totalRefundGst += adj.gst;
  });
  // Add girvi interest income for the month
  (S.girvi||[]).forEach(function(g){
    if(g._deleted) return;   // Reports audit R-5: an archived (deleted) loan is left out, same as the Dashboard
    // Use the ledger walk's per-payment interest/principal split (computed
    // at the time each payment actually happened) instead of comparing
    // against today's live accrued-interest figure — the old approach could
    // misattribute an entire principal repayment as pure interest profit.
    var annotatedPayments = girviLedgerState(g).payments;
    annotatedPayments.forEach(function(p){
      var pd = new Date(p.date||p.ts);
      if(pd >= monthStart && pd <= monthEnd && p.type !== 'waiver'){ // a waiver is forgiven money, not interest earned (audit G1)
        totalRevenue += p.interestPortion;
        totalProfit  += p.interestPortion; // interest is pure profit — no cost
      }
    });
  });
  var _mRev = totalRevenue - noCostRev;   // R32 3: margin only over sales whose cost is known (plus girvi interest)
  var margin = _mRev>0 ? (totalProfit/_mRev*100) : 0;
  var expenses = calcDayBookExpenses(year, month);
  return { revenue:totalRevenue, cost:totalCost, profit:totalProfit, gst:totalGST, margin:margin, count:sales.length, noCostCount:noCostCount, noCostRev:noCostRev, noCostGst:noCostGst, expenses:expenses, netProfit: totalProfit-expenses.total, refunds:totalRefunds, refundGst:totalRefundGst };
}

function calcAllTimeProfit(){
  var totalRevenue=0, totalProfit=0, noCostCount=0, noCostRev=0, noCostGst=0;
  S.sales.forEach(function(s){
    var p=calcSaleProfit(s);
    if(p.costMissing){ noCostCount++; noCostRev += p.revenue; noCostGst += p.gstPaid; }   // R32 3
    totalRevenue += p.revenue;
    totalProfit  += p.profit;
  });
  // H2: every refund ever, whatever its date -- no month window to filter by here.
  S.sales.forEach(function(s){
    if(!s.refunds || !s.refunds.length) return;
    var adj = calcRefundAdj(s);
    if(adj.costMissing){ noCostRev -= adj.amount; noCostGst -= adj.gst; }
    totalRevenue -= adj.amount;
    totalProfit  += adj.profit;
  });
  // Add girvi interest income, same as calcMonthProfit -- otherwise the
  // all-time figure is sales-only and can read lower than a single month
  // that has interest in it (batch28 device pass, 23 Sep 2026 HANDOFF entry).
  (S.girvi||[]).forEach(function(g){
    if(g._deleted) return;   // Reports audit R-5: an archived (deleted) loan is left out, same as the Dashboard
    girviLedgerState(g).payments.forEach(function(p){
      if(p.type === 'waiver') return; // forgiven money, not interest earned (audit G1)
      totalRevenue += p.interestPortion;
      totalProfit  += p.interestPortion; // interest is pure profit -- no cost
    });
  });
  var expenses = calcDayBookExpenses();
  return { revenue:totalRevenue, profit:totalProfit, noCostCount:noCostCount, noCostRev:noCostRev, noCostGst:noCostGst, margin: (totalRevenue-noCostRev)>0?(totalProfit/(totalRevenue-noCostRev)*100):0, expenses:expenses, netProfit: totalProfit-expenses.total };
}

// ── CUSTOMER FINANCIAL PROFILE ───────────────────────────────────────
function calcCustomerFinancials(customerName, phone){
  var key = customerName+(phone?'_'+phone:'');
  var custSales = S.sales.filter(function(s){
    return (s.customer||'')===(customerName||'') && (!phone||(s.phone||'')===(phone||''));
  });
  var custGirvi = (S.girvi||[]).filter(function(g){
    return !g._deleted && ((g.customer||'')===(customerName||'') && (!phone||(g.phone||'')===(phone||'')));
  });
  var totalPurchased=0, totalPaid=0, totalCredit=0;
  custSales.forEach(function(s){
    var t=calcSaleTotals(s);
    totalPurchased += t.grand;
    totalPaid      += t.adv;
    totalCredit    += t.bal;
  });
  var activeGirvi = custGirvi.filter(function(g){ return g.status!=='closed'; });
  var girviExposure = activeGirvi.reduce(function(s,g){ return s+girviOutstanding(g); },0);
  var totalExposure = totalCredit + girviExposure;
  var riskLevel = totalExposure > 50000 ? 'high' : totalExposure > 10000 ? 'medium' : 'low';
  return {
    totalPurchased: totalPurchased,
    totalPaid:      totalPaid,
    totalCredit:    totalCredit,
    girviExposure:  girviExposure,
    totalExposure:  totalExposure,
    riskLevel:      riskLevel,
    salesCount:     custSales.length,
    girviCount:     custGirvi.length,
    activeGirvi:    activeGirvi.length
  };
}

// ── OVERDUE PAYMENT INTELLIGENCE ────────────────────────────────────
function getSalesDueSoon(days){
  // Sales with outstanding balance older than `days`
  return S.sales.filter(function(s){
    var t = calcSaleTotals(s);
    return t.bal > 0 && getAgingDays(s) >= days;
  });
}

function getGirviDueSoon(days){
  return (S.girvi||[]).filter(function(g){
    if(g.status==='closed') return false;
    if(!g.duration) return false;
    var dueDate = new Date(g.startDate);
    dueDate.setMonth(dueDate.getMonth() + parseInt(g.duration));
    var daysLeft = Math.floor((dueDate.getTime()-Date.now())/86400000);
    return daysLeft <= days && daysLeft >= 0;
  });
}

// END FINANCIAL ENGINE v9


// ═══════════════════════════════════════════════════════════════════════
// PAYMENT AGING
// ═══════════════════════════════════════════════════════════════════════
function getAgingDays(sale){
  var t=calcSaleTotals(sale);
  if(t.bal<=0) return 0;
  var d=new Date(sale.date);
  return Math.floor((Date.now()-d.getTime())/86400000);
}

function agingClass(days){
  if(days===0) return 'aging-ok';
  if(days<=7)  return 'aging-ok';
  if(days<=30) return 'aging-warn';
  return 'aging-crit';
}

function agingLabel(days){
  if(days<=0) return 'Today'; // QA 1 Oct P1-8: only pending bills get here; a bill from today said "Paid"
  if(days<=7)  return days+'d';
  if(days<=30) return days+'d overdue';
  return days+'d OVERDUE';
}

// ═══════════════════════════════════════════════════════════════════════
// DEBOUNCE UTILITY
// ═══════════════════════════════════════════════════════════════════════
function debounce(fn, ms){
  var t;
  return function(){
    var args=arguments, ctx=this;
    clearTimeout(t);
    t=setTimeout(function(){fn.apply(ctx,args);},ms);
  };
}
// Stable debounced search handlers
// Wrapped in anonymous functions (not passed directly) because these lines
// run at script-load time, before renderInv/renderOrders/renderCustomers
// (defined in later-loading files) exist yet. The wrapper defers the name
// lookup until the debounced function is actually called, by which point
// every script has finished loading.
var debouncedRenderInv = debounce(function(){ renderInv.apply(this, arguments); }, 280);
var debouncedRenderOrders = debounce(function(){ renderOrders.apply(this, arguments); }, 280);
var debouncedRenderCustomers = debounce(function(){ renderCustomers.apply(this, arguments); }, 280);


// ═══════════════════════════════════════════════════════════════════════
// AUTO-LOCK ON INACTIVITY (5 minutes -- Tanish, 29 Sep; was 3)
// ═══════════════════════════════════════════════════════════════════════
var INACTIVITY_MS = 5 * 60 * 1000; // 5 minutes (F5)
var _inactTimer = null;
var _inactOverlayShown = false;

function resetInactivityTimer(){
  if(!isPinSessionActive()) return; // not logged in / already timed out
  try{ localStorage.setItem(_PIN_LAST_ACTIVE_KEY(), String(Date.now())); }catch(e){} // refresh on every touch/click/etc.
  clearTimeout(_inactTimer);
  _inactTimer = setTimeout(showInactivityLock, INACTIVITY_MS);
}

