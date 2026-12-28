/**
 * Modul Tarif Jasa Kebandarudaraan (BUBU, BLU, UPBU)
 * Portal Persuratan & BA Subdit 5 - Direktorat Bandar Udara, Ditjen Perhubungan Udara
 *
 * Fitur:
 * - Tab kategori BUBU (4 entitas), BLU (7 kolom), UPBU (7 kolom)
 * - Hormati kunci akses Tarif BUBU 24 jam (persisten saat logout) untuk peran USER
 * - Edit tarif khusus OWNER & ADMIN (penulisan aman ke sel anchor bila Dasar Penetapan ter-merge)
 * - Export & Bahan Paparan selektif lintas entitas + Pratinjau Siap Screenshot + Layar Penuh
 * - 4 Output Instan: Unduh PNG (Canvas 2x DPR), Export PDF/Cetak Resmi, Salin Tabel (Excel/PPT), Unduh CSV (UTF-8 BOM)
 */
(function (global) {
  'use strict';

  const SERVICE_GROUPS = ['PJP2U', 'PJP4U', 'Check In Counter', 'Garbarata', 'JKP2U', 'Lainnya'];
  const SERVICE_FILTER_OPTIONS = ['PJP2U', 'PJP4U', 'Check In Counter', 'Garbarata', 'JKP2U'];
  const BUBU_ENTITIES = [
    { key: 'PT_AP_INDONESIA', sheetName: 'PT AP INDONESIA', shortLabel: 'PT AP Indonesia', entityLabel: 'PT Angkasa Pura Indonesia' },
    { key: 'PT_AP_AVIASI', sheetName: 'PT AP AVIASI', shortLabel: 'PT AP Aviasi', entityLabel: 'PT Angkasa Pura Aviasi' },
    { key: 'PT_BIB_BATAM', sheetName: 'PT BIB BATAM', shortLabel: 'PT BIB Batam', entityLabel: 'PT Bandara Internasional Batam' },
    { key: 'PT_SDHI', sheetName: 'PT SDhI', shortLabel: 'PT SDhI', entityLabel: 'PT Surya Dhoho Investama / PT SDhI' }
  ];

  const state = {
    loaded: false,
    loading: false,
    unconfigured: false,
    errorMessage: '',
    canEdit: false,
    bubuLocked: false,
    tabs: [],
    items: [],
    summary: {
      configured: false,
      totalTabs: 6,
      bubuEntityCount: 4,
      bubuAirportCount: 0,
      bubuUnitCount: 0,
      bluZoneCount: 0,
      upbuClassCount: 0,
      bubuRateCount: 0,
      bluRateCount: 0,
      upbuRateCount: 0,
      totalRateItems: 0,
      totalRows: 0
    },
    cacheInfo: null,
    activeCategory: 'BUBU',
    bubuEntityFilter: 'ALL',
    searchQuery: '',
    airportFilter: 'ALL',
    serviceGroupFilter: 'ALL',
    collapsedBlocks: new Set(),
    selectedBlocks: new Set(),
    editingItem: null,
    exportConfig: {
      title: 'TARIF PELAYANAN JASA KEBANDARUDARAAN',
      categories: new Set(['BUBU', 'BLU', 'UPBU']),
      bubuEntities: new Set(['PT_AP_INDONESIA', 'PT_AP_AVIASI', 'PT_BIB_BATAM', 'PT_SDHI']),
      selectedUnits: new Set(),
      allUnitsSelected: true,
      unitSearch: '',
      serviceGroups: new Set(['ALL']),
      tariffScope: 'BOTH', // BOTH | DOMESTIK | INTERNASIONAL
      showDasar: true,
      showKeterangan: true
    }
  };

  function esc(val) {
    if (typeof global.escapeHtml === 'function') return global.escapeHtml(val);
    return String(val === null || val === undefined ? '' : val)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function getAuthContext() {
    const user = typeof global.getCurrentUserContext === 'function'
      ? global.getCurrentUserContext()
      : null;
    const token = typeof global.getAuthTokenForModules === 'function'
      ? global.getAuthTokenForModules()
      : '';
    const role = user && user.role ? String(user.role).trim().toUpperCase() : 'USER';
    const isPrivileged = role === 'OWNER' || role === 'ADMIN';
    return { user, token, role, isPrivileged };
  }

  function getBubuState() {
    return typeof global.getBubuAccessStateSnapshot === 'function'
      ? global.getBubuAccessStateSnapshot()
      : { hasAccess: false, accessStatus: 'NONE', loading: false, expiresAt: '', requestId: '', errorMessage: '' };
  }

  function isBubuUnlockedForCurrentUser() {
    const ctx = getAuthContext();
    if (ctx.isPrivileged) return true;
    if (typeof global.isCurrentUserBubuApprover === 'function' && global.isCurrentUserBubuApprover()) {
      return true;
    }
    const bs = getBubuState();
    return Boolean(bs && bs.hasAccess && !state.bubuLocked);
  }

  function canCurrentUserEditTarif() {
    const ctx = getAuthContext();
    return ctx.isPrivileged;
  }

  function makeBlockKey(tabKey, bandarUdara) {
    return `${String(tabKey || '').trim()}::${String(bandarUdara || '').trim()}`;
  }

  function formatWibDateStamp() {
    try {
      const now = new Date();
      const d = new Intl.DateTimeFormat('id-ID', {
        timeZone: 'Asia/Jakarta',
        day: '2-digit',
        month: 'long',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
      }).format(now);
      return `${d} WIB`;
    } catch (e) {
      return new Date().toISOString().slice(0, 16).replace('T', ' ') + ' WIB';
    }
  }

  function formatFileDateStamp() {
    try {
      const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Jakarta',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
      }).format(new Date());
      return parts.replace(/-/g, '');
    } catch (e) {
      return new Date().toISOString().slice(0, 10).replace(/-/g, '');
    }
  }

  function routeForCategory(cat) {
    if (cat === 'BLU') return 'tarif-blu';
    if (cat === 'UPBU') return 'tarif-upbu';
    return 'tarif-bubu';
  }

  function categoryFromRoute(route) {
    if (route === 'tarif-blu') return 'BLU';
    if (route === 'tarif-upbu') return 'UPBU';
    return 'BUBU';
  }

  function getCategoryDisplayName(cat) {
    if (cat === 'BLU') return 'BLU (Badan Layanan Umum)';
    if (cat === 'UPBU') return 'UPBU (Unit Penyelenggara Bandar Udara)';
    return 'BUBU (Badan Usaha Bandar Udara)';
  }

  function applyTarifPayload(res, opts = {}) {
    if (!res || typeof res !== 'object') return false;
    const ctx = getAuthContext();

    if (res.bubuAccess && typeof res.bubuAccess === 'object' && typeof global.syncBubuAccessStateFromTarif === 'function') {
      global.syncBubuAccessStateFromTarif(res.bubuAccess);
    }

    state.loaded = true;
    state.unconfigured = Boolean(res.unconfigured);
    state.errorMessage = res.unconfigured ? String(res.message || '') : '';
    state.canEdit = ctx.isPrivileged && (res.canEdit !== false);
    state.cacheInfo = res.cacheInfo || null;

    const bubuUnlocked = ctx.isPrivileged ||
      (typeof global.isCurrentUserBubuApprover === 'function' && global.isCurrentUserBubuApprover()) ||
      (!res.bubuLocked && Boolean(res.bubuAccess ? res.bubuAccess.hasAccess : getBubuState().hasAccess));
    state.bubuLocked = !bubuUnlocked;

    const rawTabs = Array.isArray(res.tabs) ? res.tabs : [];
    const safeTabs = rawTabs.map(tab => {
      if (tab && tab.category === 'BUBU' && state.bubuLocked) {
        return Object.assign({}, tab, { locked: true, items: [], airportCount: 0, unitCount: 0, rateCount: 0, totalRows: 0 });
      }
      return Object.assign({}, tab, {
        locked: false,
        items: Array.isArray(tab.items) ? tab.items.slice() : []
      });
    });

    const safeItems = [];
    safeTabs.forEach(tab => {
      if (!tab.locked && Array.isArray(tab.items)) {
        tab.items.forEach(it => safeItems.push(it));
      }
    });

    state.tabs = safeTabs;
    state.items = safeItems;
    if (res.summary && typeof res.summary === 'object') {
      state.summary = Object.assign({}, state.summary, res.summary);
      if (typeof global.syncDashboardTarifSummary === 'function') {
        global.syncDashboardTarifSummary(state.summary);
      }
    }

    if (!opts.skipRender) {
      renderTarifModuleView();
    }
    return true;
  }

  async function fetchTarifData(opts = {}) {
    const ctx = getAuthContext();
    if (!ctx.token || !ctx.user) return false;

    const forceRefresh = Boolean(opts && opts.forceRefresh);
    const silent = Boolean(opts && opts.silent);
    const skipIfFresh = Boolean(opts && opts.skipIfFresh);
    const swr = global.SwrCache;
    const cacheKey = 'tarif_data';

    const cached = (!forceRefresh && swr && ctx.user) ? swr.get(ctx.user, cacheKey) : null;
    if (cached && cached.data) {
      // Tetap hormati status akses BUBU terkini pada cache lokal
      applyTarifPayload(cached.data, { skipRender: silent && !isTarifRouteActive() });
      if (skipIfFresh && swr.isFresh(cached)) {
        // Untuk USER, tetap segarkan status BUBU 24 jam secara real-time saat membuka tab BUBU
        if (ctx.isPrivileged || state.activeCategory !== 'BUBU') {
          return true;
        }
      }
    }

    const dedupKey = `tarif_data:${forceRefresh ? 'force' : 'swr'}`;
    const fetcher = async () => {
      state.loading = !state.loaded;
      const reloadIcon = document.getElementById('tarifReloadIcon');
      if (!silent && reloadIcon) reloadIcon.classList.add('fa-spin');
      if (!state.loaded && isTarifRouteActive()) {
        renderTarifModuleView();
      }
      try {
        const res = await global.fetchWithTimeout(global.GAS_API_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({
            action: 'getTarifData',
            token: ctx.token,
            forceRefresh: forceRefresh
          })
        }, 25000);

        if (res && res.code === 401) {
          if (typeof global.forceSessionExpiredLogout === 'function') {
            global.forceSessionExpiredLogout(res.message);
          }
          return false;
        }

        if (res && (res.status === 'success' || res.success === true)) {
          if (!res.unconfigured && swr && ctx.user) {
            swr.set(ctx.user, cacheKey, res, { cacheInfo: res.cacheInfo || null });
          }
          applyTarifPayload(res, { skipRender: !isTarifRouteActive() });
          return !res.unconfigured;
        }

        state.loaded = true;
        state.errorMessage = (res && res.message) || 'Gagal memuat data Tarif Jasa Kebandarudaraan.';
        if (isTarifRouteActive()) renderTarifModuleView();
        return false;
      } catch (err) {
        if (!silent && !state.loaded) {
          state.errorMessage = 'Tidak dapat terhubung ke server untuk memuat data Tarif Jasa Kebandarudaraan.';
          if (isTarifRouteActive()) renderTarifModuleView();
        }
        return false;
      } finally {
        state.loading = false;
        if (!silent && reloadIcon) reloadIcon.classList.remove('fa-spin');
      }
    };

    return swr ? swr.dedupFetch(dedupKey, fetcher) : fetcher();
  }

  function isTarifRouteActive() {
    const av = typeof global.getActiveViewRoute === 'function' ? global.getActiveViewRoute() : '';
    return av === 'tarif-bubu' || av === 'tarif-blu' || av === 'tarif-upbu';
  }

  function openTarifView(route = 'tarif-bubu') {
    const targetCat = categoryFromRoute(route);
    state.activeCategory = targetCat;
    state.airportFilter = 'ALL';
    if (targetCat !== 'BUBU') {
      state.bubuEntityFilter = 'ALL';
    }
    renderTarifModuleView();
    fetchTarifData({ skipIfFresh: true });
  }

  function switchCategory(cat) {
    const norm = ['BUBU', 'BLU', 'UPBU'].includes(String(cat || '').toUpperCase())
      ? String(cat).toUpperCase()
      : 'BUBU';
    state.activeCategory = norm;
    state.airportFilter = 'ALL';
    state.searchQuery = '';
    if (norm !== 'BUBU') {
      state.bubuEntityFilter = 'ALL';
    }
    const route = routeForCategory(norm);
    if (typeof global.syncTarifSidebarRoute === 'function') {
      global.syncTarifSidebarRoute(route);
    }
    renderTarifModuleView();
    if (!state.loaded) {
      fetchTarifData({ skipIfFresh: false });
    } else if (norm === 'BUBU' && !canCurrentUserEditTarif()) {
      // Pastikan status 24 jam selalu mutakhir saat membuka tab BUBU
      fetchTarifData({ silent: true, skipIfFresh: false });
    }
  }

  function setBubuEntityFilter(entityKey) {
    state.bubuEntityFilter = String(entityKey || 'ALL');
    state.airportFilter = 'ALL';
    renderTarifModuleView();
  }

  function setSearchQuery(val) {
    state.searchQuery = String(val || '');
    renderTarifDataBodyOnly();
  }

  function setAirportFilter(val) {
    state.airportFilter = String(val || 'ALL');
    renderTarifDataBodyOnly();
  }

  function setServiceGroupFilter(val) {
    state.serviceGroupFilter = String(val || 'ALL');
    renderTarifDataBodyOnly();
  }

  function toggleBlockCollapse(blockKey) {
    if (state.collapsedBlocks.has(blockKey)) {
      state.collapsedBlocks.delete(blockKey);
    } else {
      state.collapsedBlocks.add(blockKey);
    }
    renderTarifDataBodyOnly();
  }

  function toggleAllBlocksCollapse(collapseAll) {
    const blocks = buildFilteredBlocksForActiveTab();
    if (collapseAll) {
      blocks.forEach(b => state.collapsedBlocks.add(b.blockKey));
    } else {
      blocks.forEach(b => state.collapsedBlocks.delete(b.blockKey));
    }
    renderTarifDataBodyOnly();
  }

  function toggleBlockSelection(blockKey, checked) {
    if (checked) {
      state.selectedBlocks.add(blockKey);
    } else {
      state.selectedBlocks.delete(blockKey);
    }
    updateSelectionToolbarBadges();
  }

  function selectAllVisibleBlocks(selectAll) {
    const blocks = buildFilteredBlocksForActiveTab();
    blocks.forEach(b => {
      if (selectAll) state.selectedBlocks.add(b.blockKey);
      else state.selectedBlocks.delete(b.blockKey);
    });
    renderTarifDataBodyOnly();
    updateSelectionToolbarBadges();
  }

  function getActiveTabPool() {
    const cat = state.activeCategory;
    return (state.tabs || []).filter(t => {
      if (!t || t.category !== cat) return false;
      if (cat === 'BUBU' && state.bubuEntityFilter !== 'ALL' && t.key !== state.bubuEntityFilter) {
        return false;
      }
      return true;
    });
  }

  function buildAirportDropdownOptionsForActiveTab() {
    const tabs = getActiveTabPool();
    const parents = new Map();
    const units = new Map();

    tabs.forEach(tab => {
      if (tab.locked) return;
      (tab.items || []).forEach(it => {
        const unit = String(it.bandarUdara || '').trim();
        const parent = String(it.parentBandara || unit).trim();
        if (parent && parent !== unit) {
          const pk = `PARENT::${tab.key}::${parent}`;
          if (!parents.has(pk)) {
            parents.set(pk, { value: pk, label: `${parent} (Semua Terminal)`, tabShort: tab.shortLabel });
          }
        }
        if (unit) {
          const uk = `UNIT::${tab.key}::${unit}`;
          if (!units.has(uk)) {
            units.set(uk, { value: uk, label: unit, parent: parent, tabShort: tab.shortLabel });
          }
        }
      });
    });

    const opts = [];
    parents.forEach(p => opts.push(p));
    units.forEach(u => opts.push(u));
    return opts;
  }

  function buildFilteredBlocksForActiveTab() {
    const tabs = getActiveTabPool();
    const q = String(state.searchQuery || '').trim().toLowerCase();
    const af = String(state.airportFilter || 'ALL');
    const sg = String(state.serviceGroupFilter || 'ALL');

    const blocksMap = new Map();

    tabs.forEach(tab => {
      if (tab.locked) return;
      const items = Array.isArray(tab.items) ? tab.items : [];
      items.forEach(it => {
        const unitName = String(it.bandarUdara || '').trim() || '(Tanpa Nama Unit)';
        const parentName = String(it.parentBandara || unitName).trim();

        if (af !== 'ALL') {
          if (af.startsWith('PARENT::')) {
            const [, tk, pName] = af.split('::');
            if (tab.key !== tk || parentName !== pName) return;
          } else if (af.startsWith('UNIT::')) {
            const [, tk, uName] = af.split('::');
            if (tab.key !== tk || unitName !== uName) return;
          }
        }

        if (sg !== 'ALL' && String(it.serviceGroup || '') !== sg) {
          return;
        }

        if (q) {
          const blob = `${it.no || ''} ${unitName} ${parentName} ${tab.entityLabel || ''} ${tab.shortLabel || ''} ${it.jasaKebandarudaraan || ''} ${it.serviceGroup || ''} ${it.dasarPenetapan || ''} ${it.tarifDomestik || ''} ${it.tarifInternasional || ''} ${it.keterangan || ''}`.toLowerCase();
          if (!blob.includes(q)) return;
        }

        const blockKey = makeBlockKey(tab.key, unitName);
        if (!blocksMap.has(blockKey)) {
          blocksMap.set(blockKey, {
            blockKey,
            tabKey: tab.key,
            sheetName: tab.sheetName,
            category: tab.category,
            entityLabel: tab.entityLabel,
            shortLabel: tab.shortLabel,
            hasKeterangan: Boolean(tab.hasKeterangan),
            no: it.no || '',
            bandarUdara: unitName,
            parentBandara: parentName,
            items: [],
            rateCount: 0
          });
        }
        const blk = blocksMap.get(blockKey);
        blk.items.push(it);
        if (it.isRateRow) blk.rateCount++;
      });
    });

    return Array.from(blocksMap.values());
  }

  function updateSelectionToolbarBadges() {
    const count = state.selectedBlocks.size;
    const headerBadge = document.getElementById('tarifHeaderSelectedCount');
    if (headerBadge) {
      headerBadge.textContent = count > 0 ? `${count} Dipilih` : '';
      headerBadge.classList.toggle('hidden', count === 0);
    }
    const barCount = document.getElementById('tarifSelectedBarCount');
    if (barCount) {
      barCount.textContent = `${count} blok dipilih untuk Bahan Paparan`;
    }
    const btnExportSelected = document.getElementById('btnTarifExportSelectedBar');
    if (btnExportSelected) {
      btnExportSelected.disabled = count === 0;
    }
  }

  function renderBubuAccessGateHtml() {
    const bs = getBubuState();

    if (bs.loading) {
      return `
        <section class="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-8 max-w-xl mx-auto text-center space-y-3">
          <i class="fa-solid fa-spinner fa-spin text-slate-600 text-xl"></i>
          <p class="font-sans text-sm font-medium text-slate-700">Memeriksa status akses Tarif BUBU untuk akun Anda...</p>
        </section>
      `;
    }

    const st = String(bs.accessStatus || 'NONE').toUpperCase();
    if (st === 'PENDING') {
      return `
        <section class="bg-white rounded-2xl border border-amber-300 shadow-xs p-6 sm:p-8 max-w-xl mx-auto text-center space-y-4">
          <div class="w-14 h-14 mx-auto rounded-2xl bg-amber-50 border border-amber-200 text-amber-800 flex items-center justify-center">
            <i class="fa-solid fa-hourglass-half text-xl"></i>
          </div>
          <div class="inline-flex items-center gap-1.5 bg-amber-700 text-white text-xs font-semibold px-3 py-1 rounded-lg">
            <span>Menunggu Persetujuan Admin</span>
          </div>
          <h2 class="font-sans font-bold text-slate-900 text-lg sm:text-xl tracking-tight">Permintaan Akses Tarif BUBU Sedang Diproses</h2>
          <p class="font-sans text-xs sm:text-sm text-slate-600 leading-relaxed">
            Permintaan Anda telah diteruskan kepada Admin Approver Subdit 5. Setelah disetujui, akses berlaku selama 24 jam sejak waktu permintaan dan tetap aktif meskipun Anda keluar (Logout). Sementara menunggu, tab BLU dan UPBU tetap dapat diakses.
          </p>
          ${bs.requestId ? `<div class="font-sans font-data-tabular tabular-nums text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 inline-block">ID Permintaan: ${esc(bs.requestId)}</div>` : ''}
          <div class="pt-2 flex flex-wrap items-center justify-center gap-2.5">
            <button type="button" id="btnCheckBubuStatus" onclick="refreshBubuAccessStatus(true)"
                    class="touch-target min-h-[44px] px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-slate-900">
              <i class="fa-solid fa-rotate-right text-xs"></i>
              <span>Cek Status</span>
            </button>
            <button type="button" onclick="window.TarifModule.switchCategory('BLU')"
                    class="touch-target min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold transition">
              Buka Tab BLU
            </button>
          </div>
        </section>
      `;
    }

    const expiredNoteHtml = st === 'EXPIRED'
      ? `<div class="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950 text-left">Masa berlaku akses 24 jam telah berakhir. Silakan ajukan permintaan akses kembali.</div>`
      : '';
    const rejectedNoteHtml = st === 'REJECTED'
      ? `<div class="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 text-left">Permintaan akses sebelumnya ditolak oleh Admin. Anda dapat menekan tombol di bawah ini untuk mengajukan permintaan akses kembali.</div>`
      : '';
    const errNoteHtml = bs.errorMessage
      ? `<div class="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 text-left">${esc(bs.errorMessage)}</div>`
      : '';

    return `
      <section class="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-6 sm:p-8 max-w-xl mx-auto text-center space-y-4">
        <div class="w-14 h-14 mx-auto rounded-2xl bg-slate-100 border border-slate-200 text-slate-800 flex items-center justify-center">
          <i class="fa-solid fa-lock text-xl"></i>
        </div>
        <div class="inline-flex items-center gap-1.5 bg-slate-900 text-white text-xs font-semibold px-3 py-1 rounded-lg">
          <span>Akses Terbatas - Perlu Persetujuan Admin</span>
        </div>
        <h2 class="font-sans font-bold text-slate-900 text-lg sm:text-xl tracking-tight">Tarif Jasa Kebandarudaraan - BUBU</h2>
        <p class="font-sans text-xs sm:text-sm text-slate-600 leading-relaxed">
          Akses ke tab Badan Usaha Bandar Udara (BUBU) memerlukan persetujuan Admin. Setelah disetujui, akses berlaku selama 24 jam sejak waktu permintaan dan tetap aktif meskipun Anda keluar (Logout). Tab BLU dan UPBU dapat diakses langsung tanpa persetujuan.
        </p>
        ${expiredNoteHtml}
        ${rejectedNoteHtml}
        ${errNoteHtml}
        <div class="pt-2 flex flex-wrap items-center justify-center gap-2.5">
          <button type="button" id="btnRequestBubuAccess" onclick="submitRequestBubuAccess()"
                  class="touch-target min-h-[44px] px-6 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-xs transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-blue-700 active:scale-95">
            <i class="fa-solid fa-key text-xs"></i>
            <span>Minta Akses</span>
          </button>
          <button type="button" onclick="window.TarifModule.switchCategory('BLU')"
                  class="touch-target min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold transition">
            Lihat Tarif BLU
          </button>
        </div>
      </section>
    `;
  }

  function renderTarifBlocksHtml() {
    if (state.loading && !state.loaded) {
      return `
        <div class="bg-white rounded-2xl border border-slate-200/80 p-10 text-center space-y-3">
          <i class="fa-solid fa-spinner fa-spin text-blue-700 text-xl"></i>
          <p class="font-sans text-sm font-medium text-slate-700">Memuat basis data Tarif Jasa Kebandarudaraan...</p>
        </div>
      `;
    }

    if (state.unconfigured) {
      return `
        <div class="bg-white rounded-2xl border border-amber-300 p-6 sm:p-8 text-center max-w-2xl mx-auto space-y-3">
          <div class="w-12 h-12 mx-auto rounded-xl bg-amber-50 border border-amber-200 text-amber-800 flex items-center justify-center">
            <i class="fa-solid fa-triangle-exclamation text-lg"></i>
          </div>
          <h2 class="font-sans text-base font-bold text-slate-900">Spreadsheet Tarif Belum Dikonfigurasi</h2>
          <p class="font-sans text-xs sm:text-sm text-slate-600 leading-relaxed">
            ${esc(state.errorMessage || 'Atur Script Property SHEET_ID_TARIF pada proyek Google Apps Script agar data tarif BUBU, BLU, dan UPBU dapat dimuat.')}
          </p>
        </div>
      `;
    }

    if (state.errorMessage && state.tabs.length === 0) {
      return `
        <div class="bg-white rounded-2xl border border-rose-200 p-6 text-center max-w-xl mx-auto space-y-3">
          <p class="font-sans text-sm font-semibold text-rose-800">${esc(state.errorMessage)}</p>
          <button type="button" onclick="window.TarifModule.fetchTarifData({ forceRefresh: true })"
                  class="touch-target min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold">
            Coba Muat Ulang
          </button>
        </div>
      `;
    }

    const blocks = buildFilteredBlocksForActiveTab();
    const canEdit = canCurrentUserEditTarif();

    if (blocks.length === 0) {
      const activeEntityInfo = state.activeCategory === 'BUBU' && state.bubuEntityFilter !== 'ALL'
        ? BUBU_ENTITIES.find(e => e.key === state.bubuEntityFilter)
        : null;
      const hasFilters = Boolean(state.searchQuery.trim() || state.airportFilter !== 'ALL' || state.serviceGroupFilter !== 'ALL');
      const emptyMsg = hasFilters
        ? 'Tidak ada data tarif yang sesuai dengan filter pencarian saat ini.'
        : (activeEntityInfo
            ? `Belum terdapat entri tarif tercatat pada tab ${activeEntityInfo.sheetName} (${activeEntityInfo.entityLabel}).`
            : `Belum terdapat entri tarif tercatat pada kategori ${state.activeCategory}.`);
      return `
        <div class="bg-white rounded-2xl border border-slate-200/80 p-8 sm:p-10 text-center space-y-3">
          <div class="w-12 h-12 mx-auto rounded-2xl bg-slate-100 border border-slate-200 text-slate-600 flex items-center justify-center">
            <i class="fa-solid fa-folder-open text-lg"></i>
          </div>
          <p class="font-sans text-sm font-semibold text-slate-800">${esc(emptyMsg)}</p>
          ${hasFilters ? `
            <button type="button" onclick="window.TarifModule.resetActiveFilters()"
                    class="touch-target min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800">
              Reset Filter
            </button>
          ` : ''}
        </div>
      `;
    }

    return blocks.map(blk => {
      const isCollapsed = state.collapsedBlocks.has(blk.blockKey);
      const isSelected = state.selectedBlocks.has(blk.blockKey);
      const showParentBadge = blk.parentBandara && blk.parentBandara !== blk.bandarUdara;
      const firstRateItem = blk.items.find(x => x.isRateRow) || blk.items[0];
      const uniqueDasarSet = new Set(blk.items.map(x => String(x.dasarPenetapan || '').trim()).filter(Boolean));
      const sharedDasar = uniqueDasarSet.size === 1 ? Array.from(uniqueDasarSet)[0] : '';

      const desktopRowsHtml = blk.items.map(item => {
        if (item.isSubHeader) {
          const colSpan = 4 + (blk.hasKeterangan ? 1 : 0) + (canEdit ? 1 : 0);
          return `
            <tr class="bg-slate-100/90 border-t border-slate-200">
              <td colspan="${colSpan}" class="px-3.5 py-2 font-sans text-xs font-bold text-slate-800 tracking-wide">
                <span>${esc(item.jasaKebandarudaraan)}</span>
                ${item.serviceGroup && item.serviceGroup !== 'Lainnya' ? `<span class="ml-2 inline-flex items-center px-2 py-0.5 rounded bg-slate-200/90 text-slate-700 text-[10px] font-semibold">${esc(item.serviceGroup)}</span>` : ''}
              </td>
            </tr>
          `;
        }
        return `
          <tr class="border-t border-slate-200/80 hover:bg-slate-50/80 transition align-top">
            <td class="px-3.5 py-2.5 font-sans text-xs text-slate-900 leading-relaxed min-w-[200px]">
              <div class="font-medium text-slate-900 break-words">${esc(item.jasaKebandarudaraan || '-')}</div>
              <div class="mt-0.5 inline-flex items-center gap-1.5 text-[10px] font-semibold text-slate-500">
                <span>${esc(item.serviceGroup || 'Lainnya')}</span>
                <span class="font-sans font-data-tabular tabular-nums text-slate-400">Baris #${item.rowIndex}</span>
              </div>
            </td>
            <td class="px-3.5 py-2.5 font-sans text-xs text-slate-700 leading-relaxed max-w-[260px] break-words">
              ${esc(item.dasarPenetapan || '-')}
            </td>
            <td class="px-3.5 py-2.5 font-sans font-data-tabular tabular-nums text-xs font-semibold text-slate-900 leading-relaxed break-words">
              ${esc(item.tarifDomestik || '-')}
            </td>
            <td class="px-3.5 py-2.5 font-sans font-data-tabular tabular-nums text-xs font-semibold text-slate-900 leading-relaxed break-words">
              ${esc(item.tarifInternasional || '-')}
            </td>
            ${blk.hasKeterangan ? `
              <td class="px-3.5 py-2.5 font-sans text-xs text-slate-700 leading-relaxed break-words">
                ${esc(item.keterangan || '-')}
              </td>
            ` : ''}
            ${canEdit ? `
              <td class="px-3 py-2 text-right whitespace-nowrap w-[86px]">
                <button type="button" onclick="window.TarifModule.openEditModal('${esc(item.id)}')"
                        class="touch-target min-h-[44px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-900 hover:text-white hover:border-slate-900 text-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900">
                  <i class="fa-solid fa-pen-to-square text-[11px]"></i>
                  <span>Edit</span>
                </button>
              </td>
            ` : ''}
          </tr>
        `;
      }).join('');

      const mobileCardsHtml = blk.items.map(item => {
        if (item.isSubHeader) {
          return `
            <div class="px-3.5 py-2 bg-slate-100 border-t border-slate-200 font-sans text-xs font-bold text-slate-800">
              ${esc(item.jasaKebandarudaraan)}
            </div>
          `;
        }
        return `
          <div class="p-3.5 border-t border-slate-200/80 space-y-2 bg-white">
            <div class="flex items-start justify-between gap-2">
              <div class="min-w-0">
                <div class="font-sans text-xs font-semibold text-slate-900 leading-snug break-words">${esc(item.jasaKebandarudaraan || '-')}</div>
                <div class="mt-0.5 text-[11px] font-medium text-slate-500">${esc(item.serviceGroup || 'Lainnya')} | Baris #${item.rowIndex}</div>
              </div>
              ${canEdit ? `
                <button type="button" onclick="window.TarifModule.openEditModal('${esc(item.id)}')"
                        class="touch-target min-h-[44px] min-w-[44px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-1 shrink-0">
                  <i class="fa-solid fa-pen-to-square text-[11px]"></i>
                  <span>Edit</span>
                </button>
              ` : ''}
            </div>
            <div class="grid grid-cols-2 gap-2">
              <div class="rounded-lg bg-slate-50 border border-slate-200/80 p-2">
                <div class="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Domestik</div>
                <div class="font-sans font-data-tabular tabular-nums text-xs font-bold text-slate-900 mt-0.5 break-words">${esc(item.tarifDomestik || '-')}</div>
              </div>
              <div class="rounded-lg bg-slate-50 border border-slate-200/80 p-2">
                <div class="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Internasional</div>
                <div class="font-sans font-data-tabular tabular-nums text-xs font-bold text-slate-900 mt-0.5 break-words">${esc(item.tarifInternasional || '-')}</div>
              </div>
            </div>
            ${item.dasarPenetapan ? `
              <div class="text-[11px] text-slate-700 leading-snug break-words">
                <span class="font-semibold text-slate-600">Dasar:</span> ${esc(item.dasarPenetapan)}
              </div>
            ` : ''}
            ${blk.hasKeterangan && item.keterangan ? `
              <div class="text-[11px] text-slate-700 leading-snug break-words">
                <span class="font-semibold text-slate-600">Keterangan:</span> ${esc(item.keterangan)}
              </div>
            ` : ''}
          </div>
        `;
      }).join('');

      return `
        <article class="bg-white rounded-2xl border ${isSelected ? 'border-blue-500 ring-1 ring-blue-500/30' : 'border-slate-200/90'} shadow-xs overflow-hidden transition">
          <div class="px-3 sm:px-4 py-2.5 bg-slate-50/90 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-2 min-w-0 flex-1">
              <label class="touch-target min-w-[44px] min-h-[44px] -ml-1 flex items-center justify-center cursor-pointer shrink-0" title="Pilih untuk Bahan Paparan">
                <input type="checkbox" ${isSelected ? 'checked' : ''}
                       onchange="window.TarifModule.toggleBlockSelection('${esc(blk.blockKey)}', this.checked)"
                       aria-label="Pilih ${esc(blk.bandarUdara)} untuk Export Bahan Paparan"
                       class="w-4 h-4 rounded border-slate-400 text-blue-700 focus:ring-blue-700 cursor-pointer">
              </label>
              <button type="button" onclick="window.TarifModule.toggleBlockCollapse('${esc(blk.blockKey)}')"
                      aria-expanded="${!isCollapsed}"
                      class="touch-target min-h-[44px] flex-1 min-w-0 text-left flex items-center gap-2.5 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 rounded-lg">
                ${blk.no ? `<span class="font-sans font-data-tabular tabular-nums text-xs font-bold px-2 py-0.5 rounded-md bg-slate-900 text-white shrink-0">${esc(blk.no)}</span>` : ''}
                <div class="min-w-0">
                  <div class="font-sans text-sm font-bold text-slate-900 leading-snug break-words">${esc(blk.bandarUdara)}</div>
                  <div class="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-medium text-slate-600 mt-0.5">
                    <span>${esc(blk.entityLabel)}</span>
                    ${showParentBadge ? `<span class="text-slate-400">|</span><span class="text-blue-800 font-semibold">Induk: ${esc(blk.parentBandara)}</span>` : ''}
                    <span class="text-slate-400">|</span>
                    <span class="font-sans font-data-tabular tabular-nums">${blk.rateCount} item tarif</span>
                  </div>
                </div>
              </button>
            </div>
            <div class="flex items-center gap-1.5 shrink-0">
              ${canEdit && sharedDasar && firstRateItem ? `
                <button type="button" onclick="window.TarifModule.openEditModal('${esc(firstRateItem.id)}', true)"
                        class="touch-target min-h-[44px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 transition"
                        title="Edit Dasar Penetapan Blok Ini">
                  <i class="fa-solid fa-file-pen text-[11px]"></i>
                  <span class="hidden sm:inline">Edit Dasar</span>
                </button>
              ` : ''}
              <button type="button" onclick="window.TarifModule.openExportModalForSingleBlock('${esc(blk.blockKey)}')"
                      class="touch-target min-h-[44px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-900 hover:text-white hover:border-slate-900 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 transition">
                <i class="fa-solid fa-file-export text-[11px]"></i>
                <span class="hidden sm:inline">Paparan</span>
              </button>
              <button type="button" onclick="window.TarifModule.toggleBlockCollapse('${esc(blk.blockKey)}')"
                      aria-label="${isCollapsed ? 'Buka rincian' : 'Tutup rincian'}"
                      class="touch-target min-w-[44px] min-h-[44px] rounded-xl hover:bg-slate-200/70 text-slate-600 flex items-center justify-center transition">
                <i class="fa-solid ${isCollapsed ? 'fa-chevron-down' : 'fa-chevron-up'} text-xs"></i>
              </button>
            </div>
          </div>

          <div class="${isCollapsed ? 'hidden' : ''}">
            ${sharedDasar ? `
              <div class="px-4 py-2 bg-blue-50/60 border-b border-blue-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-800">
                <div class="min-w-0 break-words">
                  <span class="font-semibold text-blue-950">Dasar Penetapan:</span>
                  <span class="ml-1">${esc(sharedDasar)}</span>
                </div>
              </div>
            ` : ''}

            <!-- Desktop Table -->
            <div class="hidden md:block w-full overflow-x-auto">
              <table class="w-full border-collapse text-left">
                <thead>
                  <tr class="bg-slate-900 text-white font-sans text-[11px] font-semibold uppercase tracking-wide">
                    <th class="px-3.5 py-2.5">Jasa Kebandarudaraan</th>
                    <th class="px-3.5 py-2.5">Dasar Penetapan / Penyesuaian</th>
                    <th class="px-3.5 py-2.5">Tarif Domestik</th>
                    <th class="px-3.5 py-2.5">Tarif Internasional</th>
                    ${blk.hasKeterangan ? `<th class="px-3.5 py-2.5">Keterangan</th>` : ''}
                    ${canEdit ? `<th class="px-3 py-2.5 text-right w-[86px]">Aksi</th>` : ''}
                  </tr>
                </thead>
                <tbody>
                  ${desktopRowsHtml}
                </tbody>
              </table>
            </div>

            <!-- Mobile Stacked List (Zero Horizontal Overflow) -->
            <div class="md:hidden">
              ${mobileCardsHtml}
            </div>
          </div>
        </article>
      `;
    }).join('');
  }

  function renderTarifDataBodyOnly() {
    const bodyEl = document.getElementById('tarifBlocksContainer');
    if (bodyEl) {
      bodyEl.innerHTML = renderTarifBlocksHtml();
    }
    const countEl = document.getElementById('tarifResultSummaryText');
    if (countEl) {
      const blocks = buildFilteredBlocksForActiveTab();
      const totalItems = blocks.reduce((acc, b) => acc + b.rateCount, 0);
      countEl.textContent = `Menampilkan ${blocks.length} unit/bandara dengan ${totalItems.toLocaleString('id-ID')} item tarif aktif`;
    }
    updateSelectionToolbarBadges();
  }

  function renderTarifModuleView() {
    const root = document.getElementById('tarifBubuContentRoot');
    if (!root) return;

    const cat = state.activeCategory;
    const isBubuTab = cat === 'BUBU';
    const isPrivileged = canCurrentUserEditTarif();
    const isApprover = typeof global.isCurrentUserBubuApprover === 'function' && global.isCurrentUserBubuApprover();
    const bubuUnlocked = isBubuUnlockedForCurrentUser();
    const bs = getBubuState();

    // Expiry countdown banner khusus USER dengan akses 24 jam aktif pada tab BUBU
    let expiryBannerHtml = '';
    if (isBubuTab && !isPrivileged && !isApprover && bubuUnlocked && bs.expiresAt) {
      const remSec = typeof global.computeBubuRemainingSeconds === 'function'
        ? Math.max(0, global.computeBubuRemainingSeconds())
        : 0;
      const expiryWib = typeof global.formatBubuExpiryBannerWib === 'function'
        ? global.formatBubuExpiryBannerWib(bs.expiresAt)
        : bs.expiresAt;
      const remText = typeof global.formatBubuRemainingText === 'function'
        ? global.formatBubuRemainingText(remSec)
        : '';
      expiryBannerHtml = `
        <div role="status" class="rounded-xl border border-emerald-200 bg-emerald-50/90 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-emerald-950">
          <div class="flex items-center gap-2.5 min-w-0">
            <span class="w-8 h-8 rounded-lg bg-emerald-100 border border-emerald-200 text-emerald-800 flex items-center justify-center shrink-0">
              <i class="fa-solid fa-clock text-xs"></i>
            </span>
            <p class="font-sans text-xs sm:text-sm text-emerald-950 leading-snug">
              Akses BUBU aktif hingga <span class="font-sans font-data-tabular tabular-nums font-semibold">${esc(expiryWib)}</span> (persisten saat logout)
            </p>
          </div>
          <span id="bubuExpiryCountdownText" class="font-sans font-data-tabular tabular-nums text-xs font-semibold text-emerald-900 bg-white border border-emerald-200 rounded-lg px-2.5 py-1 self-start sm:self-auto shrink-0">
            ${esc(remText)}
          </span>
        </div>
      `;
      if (typeof global.startBubuExpiryWatcher === 'function') global.startBubuExpiryWatcher();
    } else if (typeof global.stopBubuExpiryWatcher === 'function') {
      global.stopBubuExpiryWatcher();
    }

    const tabBtnClass = (active) => active
      ? 'touch-target min-h-[44px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-slate-900 text-white shadow-xs transition inline-flex items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900'
      : 'touch-target min-h-[44px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-white text-slate-700 border border-slate-200 hover:bg-slate-50 hover:text-slate-900 transition inline-flex items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900';

    const bubuTabCount = state.summary.bubuUnitCount || 0;
    const bluTabCount = state.summary.bluZoneCount || 0;
    const upbuTabCount = state.summary.upbuClassCount || 0;
    const selectedCount = state.selectedBlocks.size;

    let bodySectionHtml = '';
    if (isBubuTab && !bubuUnlocked) {
      bodySectionHtml = renderBubuAccessGateHtml();
    } else {
      const entityFilterHtml = isBubuTab ? `
        <div class="flex flex-wrap items-center gap-2" role="group" aria-label="Filter Entitas BUBU">
          ${[
            { key: 'ALL', label: 'Semua BUBU' },
            ...BUBU_ENTITIES.map(e => ({ key: e.key, label: e.shortLabel }))
          ].map(opt => {
            const active = state.bubuEntityFilter === opt.key;
            const tabObj = opt.key === 'ALL' ? null : state.tabs.find(t => t.key === opt.key);
            const cnt = tabObj ? tabObj.unitCount : null;
            return `
              <button type="button" onclick="window.TarifModule.setBubuEntityFilter('${opt.key}')"
                      class="touch-target min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold transition inline-flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 ${active ? 'bg-blue-700 text-white shadow-xs' : 'bg-slate-100 hover:bg-slate-200/80 text-slate-800 border border-slate-200/80'}">
                <span>${esc(opt.label)}</span>
                ${cnt !== null ? `<span class="font-sans font-data-tabular tabular-nums text-[11px] px-1.5 py-0.5 rounded ${active ? 'bg-blue-800 text-blue-100' : 'bg-white text-slate-700'}">${cnt}</span>` : ''}
              </button>
            `;
          }).join('')}
        </div>
      ` : '';

      const airportOptions = buildAirportDropdownOptionsForActiveTab();
      const blocks = buildFilteredBlocksForActiveTab();
      const totalItems = blocks.reduce((acc, b) => acc + b.rateCount, 0);

      bodySectionHtml = `
        <section class="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 sm:p-5 space-y-4">
          ${entityFilterHtml}

          <div class="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div class="md:col-span-5 relative">
              <label for="tarifSearchInput" class="sr-only">Cari data tarif</label>
              <i class="fa-solid fa-magnifying-glass text-slate-400 text-xs absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"></i>
              <input type="search" id="tarifSearchInput" value="${esc(state.searchQuery)}"
                     oninput="window.TarifModule.setSearchQuery(this.value)"
                     placeholder="Cari bandara, jasa, dasar penetapan, atau nominal tarif..."
                     class="touch-target min-h-[44px] w-full pl-9 pr-3.5 py-2 rounded-xl border border-slate-300 bg-white font-sans text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900">
            </div>
            <div class="md:col-span-4">
              <label for="tarifAirportSelect" class="sr-only">Filter Bandar Udara / Zona / Kelas</label>
              <select id="tarifAirportSelect" onchange="window.TarifModule.setAirportFilter(this.value)"
                      class="touch-target min-h-[44px] w-full px-3 py-2 rounded-xl border border-slate-300 bg-white font-sans text-xs sm:text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900">
                <option value="ALL">Semua Bandar Udara / Zona / Kelas</option>
                ${airportOptions.map(o => `<option value="${esc(o.value)}" ${state.airportFilter === o.value ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}
              </select>
            </div>
            <div class="md:col-span-3">
              <label for="tarifServiceGroupSelect" class="sr-only">Filter Jenis Jasa</label>
              <select id="tarifServiceGroupSelect" onchange="window.TarifModule.setServiceGroupFilter(this.value)"
                      class="touch-target min-h-[44px] w-full px-3 py-2 rounded-xl border border-slate-300 bg-white font-sans text-xs sm:text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900">
                <option value="ALL" ${state.serviceGroupFilter === 'ALL' ? 'selected' : ''}>Semua Jenis Jasa</option>
                ${SERVICE_FILTER_OPTIONS.map(g => `<option value="${esc(g)}" ${state.serviceGroupFilter === g ? 'selected' : ''}>${esc(g)}</option>`).join('')}
              </select>
            </div>
          </div>

          <div class="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div class="flex flex-wrap items-center gap-2">
              <span id="tarifResultSummaryText" class="font-sans font-data-tabular tabular-nums font-semibold text-slate-700">
                Menampilkan ${blocks.length} unit/bandara dengan ${totalItems.toLocaleString('id-ID')} item tarif aktif
              </span>
              <span class="text-slate-300 hidden sm:inline">|</span>
              <span id="tarifSelectedBarCount" class="font-sans font-data-tabular tabular-nums text-blue-800 font-semibold">
                ${selectedCount} blok dipilih untuk Bahan Paparan
              </span>
            </div>
            <div class="flex flex-wrap items-center gap-1.5">
              <button type="button" onclick="window.TarifModule.selectAllVisibleBlocks(true)"
                      class="touch-target min-h-[44px] px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-semibold transition">
                Pilih Semua Tampil
              </button>
              <button type="button" onclick="window.TarifModule.selectAllVisibleBlocks(false)"
                      class="touch-target min-h-[44px] px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold transition">
                Batal Pilih
              </button>
              <button type="button" id="btnTarifExportSelectedBar" ${selectedCount === 0 ? 'disabled' : ''}
                      onclick="window.TarifModule.openExportModal(true)"
                      class="touch-target min-h-[44px] px-3.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed text-white font-semibold transition">
                Export Pilihan
              </button>
              <button type="button" onclick="window.TarifModule.toggleAllBlocksCollapse(false)"
                      class="touch-target min-h-[44px] px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold transition" title="Buka semua blok">
                Buka Semua
              </button>
              <button type="button" onclick="window.TarifModule.toggleAllBlocksCollapse(true)"
                      class="touch-target min-h-[44px] px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold transition" title="Tutup semua blok">
                Ringkas
              </button>
            </div>
          </div>
        </section>

        <div id="tarifBlocksContainer" class="space-y-4">
          ${renderTarifBlocksHtml()}
        </div>
      `;
    }

    root.innerHTML = `
      <section class="bg-white rounded-2xl border border-slate-200/80 shadow-xs px-4 sm:px-5 py-4 space-y-4">
        <div class="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div class="space-y-1 min-w-0">
            <nav aria-label="Breadcrumb Tarif Jasa Kebandarudaraan" class="text-xs font-medium text-slate-500">
              <span>Menu Utama / Tarif Jasa Kebandarudaraan / ${esc(cat)}</span>
            </nav>
            <h1 class="font-sans text-lg sm:text-xl font-bold text-slate-900 tracking-tight">Tarif Jasa Kebandarudaraan</h1>
            <p class="font-sans text-xs sm:text-sm text-slate-600">
              Basis data tarif pelayanan jasa kebandarudaraan pada BUBU, UPBU BLU, dan UPBU serta penyiapan bahan paparan.
            </p>
          </div>
          <div class="flex flex-wrap items-center gap-2 shrink-0">
            <button type="button" onclick="window.TarifModule.fetchTarifData({ forceRefresh: true })"
                    class="touch-target min-h-[44px] inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs sm:text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900">
              <i id="tarifReloadIcon" class="fa-solid fa-rotate-right text-xs ${state.loading ? 'fa-spin' : ''}"></i>
              <span>Muat Ulang</span>
            </button>
            <button type="button" onclick="window.TarifModule.openExportModal(false)"
                    class="touch-target min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs sm:text-sm font-semibold shadow-xs transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-blue-700 active:scale-95">
              <i class="fa-solid fa-file-export text-xs"></i>
              <span>Export / Bahan Paparan</span>
              <span id="tarifHeaderSelectedCount" class="${selectedCount > 0 ? '' : 'hidden'} font-sans font-data-tabular tabular-nums text-[11px] px-1.5 py-0.5 rounded bg-blue-900 text-blue-100">${selectedCount} Dipilih</span>
            </button>
          </div>
        </div>

        <div class="pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <div class="flex flex-wrap items-center gap-2" role="tablist" aria-label="Kategori Tarif Jasa Kebandarudaraan">
            <button type="button" role="tab" aria-selected="${cat === 'BUBU'}" onclick="window.TarifModule.switchCategory('BUBU')" class="${tabBtnClass(cat === 'BUBU')}">
              ${!bubuUnlocked ? '<i class="fa-solid fa-lock text-[11px]"></i>' : ''}
              <span>BUBU</span>
              ${bubuUnlocked && bubuTabCount > 0 ? `<span class="font-sans font-data-tabular tabular-nums text-[11px] px-1.5 py-0.5 rounded ${cat === 'BUBU' ? 'bg-slate-700 text-slate-100' : 'bg-slate-100 text-slate-700'}">${bubuTabCount}</span>` : ''}
            </button>
            <button type="button" role="tab" aria-selected="${cat === 'BLU'}" onclick="window.TarifModule.switchCategory('BLU')" class="${tabBtnClass(cat === 'BLU')}">
              <span>BLU</span>
              ${bluTabCount > 0 ? `<span class="font-sans font-data-tabular tabular-nums text-[11px] px-1.5 py-0.5 rounded ${cat === 'BLU' ? 'bg-slate-700 text-slate-100' : 'bg-slate-100 text-slate-700'}">${bluTabCount}</span>` : ''}
            </button>
            <button type="button" role="tab" aria-selected="${cat === 'UPBU'}" onclick="window.TarifModule.switchCategory('UPBU')" class="${tabBtnClass(cat === 'UPBU')}">
              <span>UPBU</span>
              ${upbuTabCount > 0 ? `<span class="font-sans font-data-tabular tabular-nums text-[11px] px-1.5 py-0.5 rounded ${cat === 'UPBU' ? 'bg-slate-700 text-slate-100' : 'bg-slate-100 text-slate-700'}">${upbuTabCount}</span>` : ''}
            </button>
          </div>
          ${isPrivileged ? `
            <span class="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg">
              <i class="fa-solid fa-shield-check text-[11px]"></i>
              <span>Mode Kelola Aktif (Edit Tersedia)</span>
            </span>
          ` : ''}
        </div>
      </section>

      ${expiryBannerHtml}
      ${bodySectionHtml}
    `;
  }

  function resetActiveFilters() {
    state.searchQuery = '';
    state.airportFilter = 'ALL';
    state.serviceGroupFilter = 'ALL';
    renderTarifModuleView();
  }

  /* ==================== EDIT MODAL (OWNER & ADMIN ONLY) ==================== */
  function openEditModal(itemId, focusDasar = false) {
    if (!canCurrentUserEditTarif()) {
      if (typeof global.showToast === 'function') {
        global.showToast('Akses ditolak: hanya OWNER dan ADMIN yang dapat mengubah data tarif.', 'error');
      }
      return;
    }

    const item = state.items.find(x => x && x.id === itemId);
    if (!item) {
      if (typeof global.showToast === 'function') global.showToast('Data tarif tidak ditemukan.', 'error');
      return;
    }

    state.editingItem = item;
    const modal = document.getElementById('tarifEditModal');
    if (!modal) return;

    document.getElementById('tarifEditContextCategory').textContent = item.category || '-';
    document.getElementById('tarifEditContextEntity').textContent = `${item.entityLabel || item.sheetName} (${item.sheetName})`;
    document.getElementById('tarifEditContextBandara').textContent = item.bandarUdara || '-';
    document.getElementById('tarifEditContextRow').textContent = `Baris #${item.rowIndex}`;

    document.getElementById('tarifEditInputJasa').value = item.jasaKebandarudaraan || '';
    document.getElementById('tarifEditInputDomestik').value = item.tarifDomestik || '';
    document.getElementById('tarifEditInputInternasional').value = item.tarifInternasional || '';
    document.getElementById('tarifEditInputDasar').value = item.dasarPenetapan || '';

    const ketWrap = document.getElementById('tarifEditKeteranganWrap');
    const ketInput = document.getElementById('tarifEditInputKeterangan');
    if (ketWrap && ketInput) {
      ketWrap.classList.toggle('hidden', !item.hasKeterangan);
      ketInput.value = item.hasKeterangan ? (item.keterangan || '') : '';
    }

    const mergeWarn = document.getElementById('tarifEditMergeNotice');
    if (mergeWarn) {
      const span = Number(item.dasarMergeSpan || 1);
      if (span > 1) {
        mergeWarn.textContent = `Sel Dasar Penetapan ini berlaku untuk ${span} baris jasa terkait pada bandara/kelompok yang sama.`;
        mergeWarn.classList.remove('hidden');
      } else {
        mergeWarn.classList.add('hidden');
      }
    }

    modal.classList.remove('hidden');
    setTimeout(() => {
      const target = document.getElementById(focusDasar ? 'tarifEditInputDasar' : 'tarifEditInputDomestik');
      if (target) target.focus();
    }, 60);
  }

  function closeEditModal() {
    state.editingItem = null;
    document.getElementById('tarifEditModal')?.classList.add('hidden');
  }

  async function submitEditForm(event) {
    event.preventDefault();
    if (!canCurrentUserEditTarif()) {
      if (typeof global.showToast === 'function') {
        global.showToast('Akses ditolak: hanya OWNER dan ADMIN yang dapat mengubah data tarif.', 'error');
      }
      return;
    }
    const item = state.editingItem;
    const ctx = getAuthContext();
    if (!item || !ctx.token) return;

    const btn = document.getElementById('btnSubmitTarifEdit');
    if (btn) {
      btn.disabled = true;
      btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin text-xs"></i><span>Menyimpan...</span>';
    }

    const payload = {
      action: 'updateTarifItem',
      token: ctx.token,
      sheetName: item.sheetName,
      rowIndex: item.rowIndex,
      bandarUdara: item.bandarUdara,
      jasaKebandarudaraan: String(document.getElementById('tarifEditInputJasa')?.value || '').trim(),
      dasarPenetapan: String(document.getElementById('tarifEditInputDasar')?.value || '').trim(),
      tarifDomestik: String(document.getElementById('tarifEditInputDomestik')?.value || '').trim(),
      tarifInternasional: String(document.getElementById('tarifEditInputInternasional')?.value || '').trim()
    };
    if (item.hasKeterangan) {
      payload.keterangan = String(document.getElementById('tarifEditInputKeterangan')?.value || '').trim();
    }

    try {
      const res = await global.fetchWithTimeout(global.GAS_API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload)
      }, 20000);

      if (res && res.code === 401) {
        if (typeof global.forceSessionExpiredLogout === 'function') global.forceSessionExpiredLogout(res.message);
        return;
      }

      if (res && (res.status === 'success' || res.success === true)) {
        const updated = res.updated || res.item || payload;
        const anchorRow = Number(updated.dasarAnchorRow || item.dasarAnchorRow || item.rowIndex);
        const mergeSpan = Number(updated.dasarMergeSpan || item.dasarMergeSpan || 1);

        // Perbarui state lokal segera (termasuk seluruh baris dalam rentang merge Dasar Penetapan yang sama)
        const patchList = (list) => {
          (list || []).forEach(x => {
            if (!x || x.sheetName !== item.sheetName) return;
            if (x.rowIndex === item.rowIndex) {
              x.jasaKebandarudaraan = payload.jasaKebandarudaraan;
              x.tarifDomestik = payload.tarifDomestik;
              x.tarifInternasional = payload.tarifInternasional;
              x.dasarPenetapan = payload.dasarPenetapan;
              if (item.hasKeterangan) x.keterangan = payload.keterangan;
            } else if (mergeSpan > 1 && Number(x.dasarAnchorRow || 0) === anchorRow) {
              x.dasarPenetapan = payload.dasarPenetapan;
            }
          });
        };
        patchList(state.items);
        state.tabs.forEach(t => {
          if (t.sheetName === item.sheetName) patchList(t.items);
        });

        // Perbarui cache SWR lokal modul tarif
        if (global.SwrCache && ctx.user) {
          global.SwrCache.set(ctx.user, 'tarif_data', {
            success: true,
            status: 'success',
            unconfigured: false,
            canEdit: state.canEdit,
            bubuLocked: state.bubuLocked,
            tabs: state.tabs,
            items: state.items,
            summary: state.summary,
            cacheInfo: { hit: false, engine: 'local_mutation', syncedAt: res.syncedAt || new Date().toISOString() }
          });
        }

        closeEditModal();
        renderTarifDataBodyOnly();
        if (typeof global.showToast === 'function') {
          global.showToast(res.message || 'Data tarif berhasil diperbarui.');
        }
      } else {
        if (typeof global.showToast === 'function') {
          global.showToast((res && res.message) || 'Gagal memperbarui data tarif.', 'error');
        }
      }
    } catch (err) {
      if (typeof global.showToast === 'function') {
        global.showToast('Gagal menghubungi server saat menyimpan perubahan tarif.', 'error');
      }
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = '<span>Simpan Perubahan</span>';
      }
    }
  }

  /* ==================== EXPORT & BAHAN PAPARAN STUDIO ==================== */
  function getAvailableUnitsForExport() {
    const cfg = state.exportConfig;
    const bubuUnlocked = isBubuUnlockedForCurrentUser();
    const units = [];
    const seen = new Set();

    (state.tabs || []).forEach(tab => {
      if (!tab || tab.locked) return;
      if (tab.category === 'BUBU' && !bubuUnlocked) return;
      if (!cfg.categories.has(tab.category)) return;
      if (tab.category === 'BUBU' && !cfg.bubuEntities.has(tab.key)) return;

      (tab.items || []).forEach(it => {
        const unitName = String(it.bandarUdara || '').trim();
        if (!unitName) return;
        const bk = makeBlockKey(tab.key, unitName);
        if (!seen.has(bk)) {
          seen.add(bk);
          units.push({
            blockKey: bk,
            category: tab.category,
            tabKey: tab.key,
            shortLabel: tab.shortLabel,
            entityLabel: tab.entityLabel,
            bandarUdara: unitName,
            parentBandara: it.parentBandara || unitName,
            hasKeterangan: Boolean(tab.hasKeterangan)
          });
        }
      });
    });

    return units;
  }

  function getExportSelectedRows() {
    const cfg = state.exportConfig;
    const bubuUnlocked = isBubuUnlockedForCurrentUser();
    const rows = [];
    const includeAllServices = cfg.serviceGroups.has('ALL') || cfg.serviceGroups.size === 0;

    (state.tabs || []).forEach(tab => {
      if (!tab || tab.locked) return;
      if (tab.category === 'BUBU' && !bubuUnlocked) return;
      if (!cfg.categories.has(tab.category)) return;
      if (tab.category === 'BUBU' && !cfg.bubuEntities.has(tab.key)) return;

      (tab.items || []).forEach(it => {
        if (!it.isRateRow) return;
        const bk = makeBlockKey(tab.key, it.bandarUdara);
        if (!cfg.allUnitsSelected && !cfg.selectedUnits.has(bk)) return;
        if (!includeAllServices && !cfg.serviceGroups.has(it.serviceGroup)) return;
        rows.push(it);
      });
    });

    return rows;
  }

  function getExportColumnsConfig(rows) {
    const cfg = state.exportConfig;
    const anyKeterangan = rows.some(r => r.hasKeterangan);
    const cols = [
      { key: 'no', label: 'No.', align: 'center', widthRatio: 0.05 },
      { key: 'bandara', label: 'Bandar Udara / Zona / Kelas', align: 'left', widthRatio: 0.22 },
      { key: 'jasa', label: 'Jasa Kebandarudaraan', align: 'left', widthRatio: 0.25 }
    ];
    if (cfg.showDasar) {
      cols.push({ key: 'dasar', label: 'Dasar Penetapan', align: 'left', widthRatio: 0.18 });
    }
    if (cfg.tariffScope === 'BOTH' || cfg.tariffScope === 'DOMESTIK') {
      cols.push({ key: 'domestik', label: 'Domestik', align: 'left', widthRatio: 0.14 });
    }
    if (cfg.tariffScope === 'BOTH' || cfg.tariffScope === 'INTERNASIONAL') {
      cols.push({ key: 'internasional', label: 'Internasional', align: 'left', widthRatio: 0.14 });
    }
    if (cfg.showKeterangan && anyKeterangan) {
      cols.push({ key: 'keterangan', label: 'Keterangan', align: 'left', widthRatio: 0.12 });
    }
    // Normalisasi widthRatio agar total = 1.0
    const sum = cols.reduce((s, c) => s + c.widthRatio, 0) || 1;
    cols.forEach(c => { c.widthRatio = c.widthRatio / sum; });
    return cols;
  }

  function extractExportRowCell(row, idx, colKey) {
    switch (colKey) {
      case 'no': return String(idx + 1);
      case 'bandara': return `${row.bandarUdara || '-'}${row.category === 'BUBU' ? ` (${row.shortLabel})` : ` (${row.category})`}`;
      case 'jasa': return row.jasaKebandarudaraan || '-';
      case 'dasar': return row.dasarPenetapan || '-';
      case 'domestik': return row.tarifDomestik || '-';
      case 'internasional': return row.tarifInternasional || '-';
      case 'keterangan': return row.hasKeterangan ? (row.keterangan || '-') : '-';
      default: return '-';
    }
  }

  async function openExportModal(useCheckedBlocks = false) {
    if (!state.loaded) {
      await fetchTarifData({ skipIfFresh: false });
    }

    const bubuUnlocked = isBubuUnlockedForCurrentUser();
    const cfg = state.exportConfig;

    if (!bubuUnlocked) {
      cfg.categories.delete('BUBU');
      if (cfg.categories.size === 0) {
        cfg.categories.add('BLU');
        cfg.categories.add('UPBU');
      }
    }

    if (useCheckedBlocks && state.selectedBlocks.size > 0) {
      cfg.allUnitsSelected = false;
      cfg.selectedUnits = new Set(state.selectedBlocks);
      cfg.categories = new Set();
      cfg.bubuEntities = new Set();
      state.selectedBlocks.forEach(bk => {
        const tabKey = bk.split('::')[0];
        const tab = state.tabs.find(t => t.key === tabKey);
        if (tab && !tab.locked) {
          cfg.categories.add(tab.category);
          if (tab.category === 'BUBU') cfg.bubuEntities.add(tab.key);
        }
      });
      if (cfg.categories.size === 0) {
        if (bubuUnlocked) cfg.categories.add('BUBU');
        cfg.categories.add('BLU');
        cfg.categories.add('UPBU');
      }
    } else if (!useCheckedBlocks && state.selectedBlocks.size > 0) {
      // Jika pengguna sudah mencentang blok tertentu di tabel, gunakan pilihan tersebut sebagai default awal
      cfg.allUnitsSelected = false;
      cfg.selectedUnits = new Set(state.selectedBlocks);
      cfg.categories = new Set();
      cfg.bubuEntities = new Set();
      state.selectedBlocks.forEach(bk => {
        const tabKey = bk.split('::')[0];
        const tab = state.tabs.find(t => t.key === tabKey);
        if (tab && !tab.locked) {
          cfg.categories.add(tab.category);
          if (tab.category === 'BUBU') cfg.bubuEntities.add(tab.key);
        }
      });
    } else {
      cfg.allUnitsSelected = false;
      // Default awal: pilih kategori aktif saat ini agar preview langsung ringkas & relevan
      const defaultCat = (state.activeCategory === 'BUBU' && !bubuUnlocked) ? 'BLU' : state.activeCategory;
      cfg.categories = new Set([defaultCat]);
      if (defaultCat === 'BUBU') {
        cfg.bubuEntities = state.bubuEntityFilter !== 'ALL'
          ? new Set([state.bubuEntityFilter])
          : new Set(BUBU_ENTITIES.map(e => e.key));
      } else {
        cfg.bubuEntities = new Set(BUBU_ENTITIES.map(e => e.key));
      }
      const avail = getAvailableUnitsForExport();
      cfg.selectedUnits = new Set(avail.slice(0, 6).map(u => u.blockKey));
      if (avail.length <= 6) cfg.allUnitsSelected = true;
    }

    const modal = document.getElementById('tarifExportModal');
    if (modal) {
      modal.classList.remove('hidden');
      renderExportModalControls();
      renderExportPreviewCanvas();
    }
  }

  function openExportModalForSingleBlock(blockKey) {
    state.selectedBlocks.add(blockKey);
    const tabKey = blockKey.split('::')[0];
    const tab = state.tabs.find(t => t.key === tabKey);
    const cfg = state.exportConfig;
    cfg.allUnitsSelected = false;
    cfg.selectedUnits = new Set([blockKey]);
    if (tab) {
      cfg.categories = new Set([tab.category]);
      if (tab.category === 'BUBU') cfg.bubuEntities = new Set([tab.key]);
    }
    const modal = document.getElementById('tarifExportModal');
    if (modal) {
      modal.classList.remove('hidden');
      renderExportModalControls();
      renderExportPreviewCanvas();
    }
  }

  function closeExportModal() {
    document.getElementById('tarifExportModal')?.classList.add('hidden');
    closeFullscreenPreview();
  }

  function renderExportModalControls() {
    const cfg = state.exportConfig;
    const bubuUnlocked = isBubuUnlockedForCurrentUser();

    const titleInp = document.getElementById('tarifExportTitleInput');
    if (titleInp && titleInp.value !== cfg.title) titleInp.value = cfg.title;

    // 1. Kategori
    const catWrap = document.getElementById('tarifExportCategoriesWrap');
    if (catWrap) {
      catWrap.innerHTML = ['BUBU', 'BLU', 'UPBU'].map(cat => {
        const locked = cat === 'BUBU' && !bubuUnlocked;
        const checked = !locked && cfg.categories.has(cat);
        return `
          <label class="touch-target min-h-[44px] flex items-center justify-between gap-2 px-3 py-2 rounded-xl border ${locked ? 'border-slate-200 bg-slate-100/80 text-slate-400 cursor-not-allowed' : (checked ? 'border-blue-600 bg-blue-50/70 text-slate-900 cursor-pointer' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer')}">
            <span class="flex items-center gap-2 text-xs font-semibold">
              <input type="checkbox" ${checked ? 'checked' : ''} ${locked ? 'disabled' : ''}
                     onchange="window.TarifModule.toggleExportCategory('${cat}', this.checked)"
                     class="w-4 h-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700">
              <span>${cat}</span>
            </span>
            ${locked ? '<span class="text-[10px] font-medium text-amber-800">Perlu Akses 24 Jam</span>' : ''}
          </label>
        `;
      }).join('');
    }

    // 2. Entitas BUBU
    const bubuEntSection = document.getElementById('tarifExportBubuEntitiesSection');
    const bubuEntWrap = document.getElementById('tarifExportBubuEntitiesWrap');
    const showBubuEnt = bubuUnlocked && cfg.categories.has('BUBU');
    if (bubuEntSection) bubuEntSection.classList.toggle('hidden', !showBubuEnt);
    if (bubuEntWrap && showBubuEnt) {
      bubuEntWrap.innerHTML = BUBU_ENTITIES.map(ent => {
        const checked = cfg.bubuEntities.has(ent.key);
        return `
          <label class="touch-target min-h-[44px] flex items-center gap-2 px-2.5 py-1.5 rounded-lg border ${checked ? 'border-blue-500 bg-blue-50/60 text-slate-900' : 'border-slate-200 bg-white text-slate-700'} text-xs font-medium cursor-pointer">
            <input type="checkbox" ${checked ? 'checked' : ''}
                   onchange="window.TarifModule.toggleExportBubuEntity('${ent.key}', this.checked)"
                   class="w-4 h-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700 shrink-0">
            <span class="truncate">${esc(ent.shortLabel)}</span>
          </label>
        `;
      }).join('');
    }

    // 3. Unit / Bandara / Zona / Kelas
    const units = getAvailableUnitsForExport();
    const uSearch = String(cfg.unitSearch || '').trim().toLowerCase();
    const filteredUnits = uSearch
      ? units.filter(u => `${u.bandarUdara} ${u.parentBandara} ${u.shortLabel} ${u.category}`.toLowerCase().includes(uSearch))
      : units;

    const unitCountBadge = document.getElementById('tarifExportUnitCountBadge');
    if (unitCountBadge) {
      const selectedUnitCount = cfg.allUnitsSelected
        ? units.length
        : units.filter(u => cfg.selectedUnits.has(u.blockKey)).length;
      unitCountBadge.textContent = `${selectedUnitCount}/${units.length}`;
    }

    const unitsWrap = document.getElementById('tarifExportUnitsChecklist');
    if (unitsWrap) {
      if (filteredUnits.length === 0) {
        unitsWrap.innerHTML = `<div class="p-3 text-xs text-slate-500 text-center">Tidak ada bandara/zona/kelas tersedia pada filter ini.</div>`;
      } else {
        unitsWrap.innerHTML = filteredUnits.map(u => {
          const checked = cfg.allUnitsSelected || cfg.selectedUnits.has(u.blockKey);
          return `
            <label class="touch-target min-h-[44px] flex items-start gap-2.5 px-2.5 py-2 rounded-lg hover:bg-slate-100/80 cursor-pointer border-b border-slate-100 last:border-b-0">
              <input type="checkbox" ${checked ? 'checked' : ''}
                     onchange="window.TarifModule.toggleExportUnit('${esc(u.blockKey)}', this.checked)"
                     class="mt-0.5 w-4 h-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700 shrink-0">
              <span class="min-w-0 leading-snug">
                <span class="block text-xs font-semibold text-slate-900 break-words">${esc(u.bandarUdara)}</span>
                <span class="block text-[10px] font-medium text-slate-500">${esc(u.category)} | ${esc(u.shortLabel)}</span>
              </span>
            </label>
          `;
        }).join('');
      }
    }

    // 4. Jenis Jasa
    const servicesWrap = document.getElementById('tarifExportServicesWrap');
    if (servicesWrap) {
      const chips = ['ALL', ...SERVICE_FILTER_OPTIONS];
      servicesWrap.innerHTML = chips.map(g => {
        const isAll = g === 'ALL';
        const active = isAll ? cfg.serviceGroups.has('ALL') : (!cfg.serviceGroups.has('ALL') && cfg.serviceGroups.has(g));
        return `
          <button type="button" onclick="window.TarifModule.toggleExportServiceGroup('${esc(g)}')"
                  class="touch-target min-h-[44px] px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${active ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'}">
            ${isAll ? 'Semua Jasa' : esc(g)}
          </button>
        `;
      }).join('');
    }

    // 5. Scope & Column toggles
    document.querySelectorAll('[data-tarif-scope-btn]').forEach(btn => {
      const s = btn.getAttribute('data-tarif-scope-btn');
      const active = cfg.tariffScope === s;
      btn.className = `touch-target min-h-[44px] flex-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition ${active ? 'bg-slate-900 text-white shadow-xs' : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'}`;
    });
    const cbDasar = document.getElementById('tarifExportToggleDasar');
    if (cbDasar) cbDasar.checked = cfg.showDasar;
    const cbKet = document.getElementById('tarifExportToggleKeterangan');
    if (cbKet) cbKet.checked = cfg.showKeterangan;
  }

  function buildSlideReadyCanvasHtml(rows, cols, isFullscreen = false) {
    const cfg = state.exportConfig;
    const titleText = String(cfg.title || 'TARIF PELAYANAN JASA KEBANDARUDARAAN').trim() || 'TARIF PELAYANAN JASA KEBANDARUDARAAN';
    const wibStamp = formatWibDateStamp();
    const catList = Array.from(new Set(rows.map(r => r.category))).join(', ') || '-';
    const unitCount = new Set(rows.map(r => makeBlockKey(r.tabKey, r.bandarUdara))).size;

    if (rows.length === 0) {
      return `
        <div class="bg-white rounded-xl border border-slate-200 p-10 text-center space-y-2">
          <p class="font-sans text-sm font-semibold text-slate-800">Belum ada baris tarif terpilih untuk pratinjau bahan paparan.</p>
          <p class="font-sans text-xs text-slate-600">Pilih minimal satu kategori, bandar udara/zona/kelas, dan jenis jasa di panel kiri.</p>
        </div>
      `;
    }

    const headCells = cols.map(c => `
      <th class="border border-slate-700 px-3 py-2.5 ${c.align === 'center' ? 'text-center' : 'text-left'} font-sans text-[11px] font-bold uppercase tracking-wide text-white bg-[#0F2942]">
        ${esc(c.label)}
      </th>
    `).join('');

    const bodyRows = rows.map((row, idx) => {
      const zebra = idx % 2 === 1 ? 'bg-slate-50' : 'bg-white';
      const tds = cols.map(c => {
        const val = extractExportRowCell(row, idx, c.key);
        const isNumeric = c.key === 'no' || c.key === 'domestik' || c.key === 'internasional';
        const boldCls = (c.key === 'bandara' || c.key === 'domestik' || c.key === 'internasional') ? 'font-semibold text-slate-900' : 'text-slate-800';
        return `
          <td class="border border-slate-300 px-3 py-2 ${c.align === 'center' ? 'text-center' : 'text-left'} font-sans ${isNumeric ? 'font-data-tabular tabular-nums' : ''} text-[11.5px] leading-snug ${boldCls} align-top break-words">
            ${esc(val)}
          </td>
        `;
      }).join('');
      return `<tr class="${zebra}">${tds}</tr>`;
    }).join('');

    return `
      <div class="bg-white text-slate-900 ${isFullscreen ? 'p-8 sm:p-10' : 'p-5 sm:p-6'} font-sans">
        <div class="border-b-2 border-[#0F2942] pb-3 mb-4 flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div class="space-y-0.5 min-w-0">
            <div class="font-sans text-[10px] font-bold uppercase tracking-wider text-[#1E3A5F]">
              Direktorat Jenderal Perhubungan Udara | Subdirektorat Sistem Penyelenggaraan dan Pengusahaan Bandar Udara (Subdit 5 DBU)
            </div>
            <h2 class="font-sans text-base sm:text-lg font-bold text-[#0F2942] tracking-tight break-words">${esc(titleText)}</h2>
          </div>
          <div class="text-left sm:text-right text-[11px] font-medium text-slate-600 shrink-0 font-sans font-data-tabular tabular-nums">
            <div>Kategori: <strong class="text-slate-900">${esc(catList)}</strong> | ${unitCount} Unit | ${rows.length} Item</div>
            <div>Data per ${esc(wibStamp)}</div>
          </div>
        </div>

        <table class="w-full border-collapse table-auto">
          <thead>
            <tr>${headCells}</tr>
          </thead>
          <tbody>
            ${bodyRows}
          </tbody>
        </table>

        <div class="mt-3 pt-2 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500 font-sans">
          <span>Sumber: Basis Data Tarif Jasa Kebandarudaraan - Portal Subdit 5 DBU</span>
          <span class="font-sans font-data-tabular tabular-nums">Dicetak / Disiapkan: ${esc(wibStamp)}</span>
        </div>
      </div>
    `;
  }

  function renderExportPreviewCanvas() {
    const rows = getExportSelectedRows();
    const cols = getExportColumnsConfig(rows);
    const previewEl = document.getElementById('tarifExportPreviewCanvas');
    if (previewEl) {
      previewEl.innerHTML = buildSlideReadyCanvasHtml(rows, cols, false);
    }
    const badge = document.getElementById('tarifExportPreviewCountBadge');
    if (badge) {
      badge.textContent = `${rows.length.toLocaleString('id-ID')} baris siap paparan`;
    }
    const fsCanvas = document.getElementById('tarifFullscreenCanvasBody');
    const fsOverlay = document.getElementById('tarifFullscreenOverlay');
    if (fsCanvas && fsOverlay && !fsOverlay.classList.contains('hidden')) {
      fsCanvas.innerHTML = buildSlideReadyCanvasHtml(rows, cols, true);
    }
  }

  function openFullscreenPreview() {
    const rows = getExportSelectedRows();
    if (rows.length === 0) {
      if (typeof global.showToast === 'function') global.showToast('Pilih minimal satu data tarif terlebih dahulu.', 'error');
      return;
    }
    const cols = getExportColumnsConfig(rows);
    const fsOverlay = document.getElementById('tarifFullscreenOverlay');
    const fsCanvas = document.getElementById('tarifFullscreenCanvasBody');
    if (fsOverlay && fsCanvas) {
      fsCanvas.innerHTML = buildSlideReadyCanvasHtml(rows, cols, true);
      fsOverlay.classList.remove('hidden');
    }
  }

  function closeFullscreenPreview() {
    document.getElementById('tarifFullscreenOverlay')?.classList.add('hidden');
  }

  function toggleExportCategory(cat, checked) {
    if (cat === 'BUBU' && !isBubuUnlockedForCurrentUser()) return;
    if (checked) state.exportConfig.categories.add(cat);
    else state.exportConfig.categories.delete(cat);
    renderExportModalControls();
    renderExportPreviewCanvas();
  }

  function toggleExportBubuEntity(entityKey, checked) {
    if (checked) state.exportConfig.bubuEntities.add(entityKey);
    else state.exportConfig.bubuEntities.delete(entityKey);
    renderExportModalControls();
    renderExportPreviewCanvas();
  }

  function setExportUnitSearch(val) {
    state.exportConfig.unitSearch = String(val || '');
    renderExportModalControls();
  }

  function toggleExportUnit(blockKey, checked) {
    const cfg = state.exportConfig;
    if (cfg.allUnitsSelected) {
      const avail = getAvailableUnitsForExport();
      cfg.selectedUnits = new Set(avail.map(u => u.blockKey));
      cfg.allUnitsSelected = false;
    }
    if (checked) cfg.selectedUnits.add(blockKey);
    else cfg.selectedUnits.delete(blockKey);
    renderExportModalControls();
    renderExportPreviewCanvas();
  }

  function selectAllExportUnits(selectAll) {
    const cfg = state.exportConfig;
    const avail = getAvailableUnitsForExport();
    cfg.allUnitsSelected = false;
    if (selectAll) {
      cfg.selectedUnits = new Set(avail.map(u => u.blockKey));
    } else {
      cfg.selectedUnits = new Set();
    }
    renderExportModalControls();
    renderExportPreviewCanvas();
  }

  function toggleExportServiceGroup(group) {
    const sg = state.exportConfig.serviceGroups;
    if (group === 'ALL') {
      state.exportConfig.serviceGroups = new Set(['ALL']);
    } else {
      sg.delete('ALL');
      if (sg.has(group)) sg.delete(group);
      else sg.add(group);
      if (sg.size === 0) sg.add('ALL');
    }
    renderExportModalControls();
    renderExportPreviewCanvas();
  }

  function setExportTariffScope(scope) {
    state.exportConfig.tariffScope = ['BOTH', 'DOMESTIK', 'INTERNASIONAL'].includes(scope) ? scope : 'BOTH';
    renderExportModalControls();
    renderExportPreviewCanvas();
  }

  function setExportOptionToggle(key, checked) {
    if (key === 'showDasar') state.exportConfig.showDasar = Boolean(checked);
    if (key === 'showKeterangan') state.exportConfig.showKeterangan = Boolean(checked);
    renderExportPreviewCanvas();
  }

  function setExportTitle(val) {
    state.exportConfig.title = String(val || '');
    renderExportPreviewCanvas();
  }

  /* ---- Output 1: Unduh Gambar (PNG) Resolusi Tinggi 2x DPR Client-Side ---- */
  function wrapCanvasText(ctx, text, maxWidth) {
    const str = String(text || '-');
    const paragraphs = str.split(/\r?\n/);
    const lines = [];
    paragraphs.forEach(para => {
      const words = para.split(/\s+/).filter(Boolean);
      if (words.length === 0) {
        lines.push('');
        return;
      }
      let current = words[0];
      for (let i = 1; i < words.length; i++) {
        const test = current + ' ' + words[i];
        if (ctx.measureText(test).width <= maxWidth) {
          current = test;
        } else {
          lines.push(current);
          current = words[i];
        }
      }
      lines.push(current);
    });
    return lines.length ? lines : ['-'];
  }

  async function downloadPng() {
    const rows = getExportSelectedRows();
    if (rows.length === 0) {
      if (typeof global.showToast === 'function') global.showToast('Pilih minimal satu data tarif untuk diunduh sebagai PNG.', 'error');
      return;
    }

    if (document.fonts && document.fonts.ready) {
      try { await document.fonts.ready; } catch (e) { /* lanjutkan */ }
    }

    const cols = getExportColumnsConfig(rows);
    const titleText = String(state.exportConfig.title || 'TARIF PELAYANAN JASA KEBANDARUDARAAN').trim() || 'TARIF PELAYANAN JASA KEBANDARUDARAAN';
    const wibStamp = formatWibDateStamp();
    const catList = Array.from(new Set(rows.map(r => r.category))).join(', ');
    const unitCount = new Set(rows.map(r => makeBlockKey(r.tabKey, r.bandarUdara))).size;

    const canvasWidth = 1480;
    const padX = 40;
    const padY = 36;
    const tableWidth = canvasWidth - padX * 2;
    const colWidths = cols.map(c => Math.floor(tableWidth * c.widthRatio));
    // Koreksi sisa pixel pembulatan pada kolom terakhir
    const widthDiff = tableWidth - colWidths.reduce((a, b) => a + b, 0);
    colWidths[colWidths.length - 1] += widthDiff;

    const measureCanvas = document.createElement('canvas');
    const mCtx = measureCanvas.getContext('2d');
    const fontFamily = '"Poppins", Arial, sans-serif';
    const cellPadX = 10;
    const cellPadY = 9;
    const lineHeight = 18;
    const headerHeight = 42;
    const titleBlockHeight = 74;
    const footerHeight = 36;

    // Ukur tinggi tiap baris secara deterministik
    const rowLayouts = rows.map((row, idx) => {
      let maxLines = 1;
      const wrappedCells = cols.map((col, cIdx) => {
        const bold = col.key === 'bandara' || col.key === 'domestik' || col.key === 'internasional';
        mCtx.font = `${bold ? '600' : '400'} 13px ${fontFamily}`;
        const val = extractExportRowCell(row, idx, col.key);
        const lines = wrapCanvasText(mCtx, val, Math.max(24, colWidths[cIdx] - cellPadX * 2));
        if (lines.length > maxLines) maxLines = lines.length;
        return { lines, bold, align: col.align };
      });
      return {
        height: Math.max(36, maxLines * lineHeight + cellPadY * 2),
        cells: wrappedCells
      };
    });

    const totalBodyHeight = rowLayouts.reduce((s, r) => s + r.height, 0);
    const canvasHeight = padY * 2 + titleBlockHeight + headerHeight + totalBodyHeight + footerHeight;

    const dpr = 2;
    const canvas = document.createElement('canvas');
    canvas.width = canvasWidth * dpr;
    canvas.height = canvasHeight * dpr;
    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);

    // Latar putih bersih
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvasWidth, canvasHeight);

    // Header institusi + judul paparan
    ctx.fillStyle = '#1E3A5F';
    ctx.font = `700 11px ${fontFamily}`;
    ctx.textBaseline = 'top';
    ctx.fillText('DIREKTORAT JENDERAL PERHUBUNGAN UDARA  |  SUBDIT 5 DIREKTORAT BANDAR UDARA', padX, padY);

    ctx.fillStyle = '#0F2942';
    ctx.font = `700 22px ${fontFamily}`;
    ctx.fillText(titleText, padX, padY + 18);

    ctx.fillStyle = '#475569';
    ctx.font = `500 12px ${fontFamily}`;
    ctx.fillText(`Kategori: ${catList}  |  ${unitCount} Unit  |  ${rows.length} Item Tarif  |  Per ${wibStamp}`, padX, padY + 48);

    // Garis bawah header
    const tableTop = padY + titleBlockHeight;
    ctx.fillStyle = '#0F2942';
    ctx.fillRect(padX, tableTop - 8, tableWidth, 2);

    // Header tabel Navy #0F2942
    ctx.fillStyle = '#0F2942';
    ctx.fillRect(padX, tableTop, tableWidth, headerHeight);

    let cursorX = padX;
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 12px ${fontFamily}`;
    ctx.textBaseline = 'middle';
    cols.forEach((col, cIdx) => {
      const w = colWidths[cIdx];
      const textX = col.align === 'center' ? cursorX + w / 2 : cursorX + cellPadX;
      ctx.textAlign = col.align === 'center' ? 'center' : 'left';
      ctx.fillText(col.label.toUpperCase(), textX, tableTop + headerHeight / 2);
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1;
      ctx.strokeRect(cursorX, tableTop, w, headerHeight);
      cursorX += w;
    });

    // Baris data
    let cursorY = tableTop + headerHeight;
    ctx.textBaseline = 'top';
    rowLayouts.forEach((layout, rIdx) => {
      ctx.fillStyle = rIdx % 2 === 1 ? '#F8FAFC' : '#FFFFFF';
      ctx.fillRect(padX, cursorY, tableWidth, layout.height);

      let cx = padX;
      layout.cells.forEach((cell, cIdx) => {
        const w = colWidths[cIdx];
        ctx.strokeStyle = '#CBD5E1';
        ctx.lineWidth = 1;
        ctx.strokeRect(cx, cursorY, w, layout.height);

        ctx.fillStyle = cell.bold ? '#0F172A' : '#1E293B';
        ctx.font = `${cell.bold ? '600' : '400'} 13px ${fontFamily}`;
        ctx.textAlign = cell.align === 'center' ? 'center' : 'left';
        const tx = cell.align === 'center' ? cx + w / 2 : cx + cellPadX;
        cell.lines.forEach((ln, lIdx) => {
          ctx.fillText(ln, tx, cursorY + cellPadY + lIdx * lineHeight);
        });
        cx += w;
      });
      cursorY += layout.height;
    });

    // Footer timestamp WIB
    ctx.textAlign = 'left';
    ctx.fillStyle = '#64748B';
    ctx.font = `500 11px ${fontFamily}`;
    ctx.fillText('Sumber: Basis Data Tarif Jasa Kebandarudaraan - Portal Subdit 5 DBU', padX, cursorY + 12);
    ctx.textAlign = 'right';
    ctx.fillText(`Dicetak: ${wibStamp}`, padX + tableWidth, cursorY + 12);

    const fileName = `Bahan_Paparan_Tarif_${formatFileDateStamp()}.png`;
    const link = document.createElement('a');
    link.download = fileName;
    link.href = canvas.toDataURL('image/png');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    if (typeof global.showToast === 'function') {
      global.showToast(`Gambar PNG berhasil diunduh (${fileName}).`);
    }
  }

  /* ---- Output 2: Export PDF / Cetak Resmi ---- */
  function exportOfficialPdf() {
    const rows = getExportSelectedRows();
    if (rows.length === 0) {
      if (typeof global.showToast === 'function') global.showToast('Pilih minimal satu data tarif untuk dicetak ke PDF.', 'error');
      return;
    }
    const cols = getExportColumnsConfig(rows);
    const titleText = String(state.exportConfig.title || 'TARIF PELAYANAN JASA KEBANDARUDARAAN').trim() || 'TARIF PELAYANAN JASA KEBANDARUDARAAN';
    const catList = Array.from(new Set(rows.map(r => r.category))).join(', ');
    const unitCount = new Set(rows.map(r => makeBlockKey(r.tabKey, r.bandarUdara))).size;

    const headHtml = `
      <tr class="bg-slate-100 font-sans text-[11px] uppercase font-semibold text-black">
        ${cols.map(c => `<th class="border border-black px-2 py-2 ${c.align === 'center' ? 'text-center' : 'text-left'}">${esc(c.label)}</th>`).join('')}
      </tr>
    `;

    const bodyHtml = rows.map((row, idx) => `
      <tr>
        ${cols.map(c => {
          const val = extractExportRowCell(row, idx, c.key);
          const numCls = (c.key === 'no' || c.key === 'domestik' || c.key === 'internasional') ? 'font-data-tabular tabular-nums' : '';
          const boldCls = (c.key === 'bandara' || c.key === 'domestik' || c.key === 'internasional') ? 'font-semibold' : '';
          return `<td class="border border-black px-2 py-1.5 font-sans ${numCls} ${boldCls} text-[10.5px] ${c.align === 'center' ? 'text-center' : 'text-left'} align-top">${esc(val)}</td>`;
        }).join('')}
      </tr>
    `).join('');

    closeExportModal();
    if (typeof global.openOfficialPrintPreview === 'function') {
      global.openOfficialPrintPreview({
        title: titleText.toUpperCase(),
        subtitle: `Kategori: ${catList} - ${unitCount} Unit/Bandar Udara - Direktorat Jenderal Perhubungan Udara - Subdit 5 DBU`,
        metaLeft: `Total Baris Tarif: <strong class="font-sans font-data-tabular tabular-nums">${rows.length.toLocaleString('id-ID')}</strong>`,
        tableHeadHtml: headHtml,
        tableBodyHtml: bodyHtml
      });
    }
  }

  /* ---- Output 3: Salin Tabel (Excel / PowerPoint) ---- */
  async function copyTableToClipboard() {
    const rows = getExportSelectedRows();
    if (rows.length === 0) {
      if (typeof global.showToast === 'function') global.showToast('Pilih minimal satu data tarif untuk disalin.', 'error');
      return;
    }
    const cols = getExportColumnsConfig(rows);

    const tsvLines = [
      cols.map(c => c.label).join('\t'),
      ...rows.map((row, idx) => cols.map(c => extractExportRowCell(row, idx, c.key).replace(/[\t\r\n]+/g, ' ')).join('\t'))
    ];
    const tsvText = tsvLines.join('\n');

    const htmlTable = `
      <table style="border-collapse:collapse;font-family:Poppins,Arial,sans-serif;font-size:11pt;">
        <thead>
          <tr>
            ${cols.map(c => `<th style="background:#0F2942;color:#FFFFFF;border:1px solid #334155;padding:6px 8px;text-align:${c.align};">${esc(c.label)}</th>`).join('')}
          </tr>
        </thead>
        <tbody>
          ${rows.map((row, idx) => `
            <tr style="background:${idx % 2 === 1 ? '#F8FAFC' : '#FFFFFF'};">
              ${cols.map(c => `<td style="border:1px solid #CBD5E1;padding:6px 8px;text-align:${c.align};vertical-align:top;">${esc(extractExportRowCell(row, idx, c.key))}</td>`).join('')}
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;

    try {
      if (navigator.clipboard && typeof navigator.clipboard.write === 'function' && typeof ClipboardItem !== 'undefined') {
        const blobHtml = new Blob([htmlTable], { type: 'text/html' });
        const blobText = new Blob([tsvText], { type: 'text/plain' });
        await navigator.clipboard.write([new ClipboardItem({ 'text/html': blobHtml, 'text/plain': blobText })]);
      } else if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(tsvText);
      } else {
        const ta = document.createElement('textarea');
        ta.value = tsvText;
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      if (typeof global.showToast === 'function') {
        global.showToast(`${rows.length} baris tabel disalin ke clipboard (siap tempel ke Excel / PowerPoint).`);
      }
    } catch (err) {
      if (typeof global.showToast === 'function') {
        global.showToast('Gagal menyalin tabel ke clipboard. Coba gunakan tombol Unduh CSV.', 'error');
      }
    }
  }

  /* ---- Output 4: Unduh CSV (UTF-8 BOM + Formula Guard) ---- */
  function escapeCsvCell(val) {
    let s = String(val === null || val === undefined ? '' : val);
    // Cegah formula injection pada Excel tanpa merusak nilai "-" kosong
    if (/^[=+@]/.test(s)) {
      s = "'" + s;
    }
    if (/[",\r\n]/.test(s)) {
      return '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
  }

  function downloadCsv() {
    const rows = getExportSelectedRows();
    if (rows.length === 0) {
      if (typeof global.showToast === 'function') global.showToast('Pilih minimal satu data tarif untuk diunduh sebagai CSV.', 'error');
      return;
    }
    const cols = getExportColumnsConfig(rows);
    const lines = [
      cols.map(c => escapeCsvCell(c.label)).join(','),
      ...rows.map((row, idx) => cols.map(c => escapeCsvCell(extractExportRowCell(row, idx, c.key))).join(','))
    ];
    const csvContent = '\uFEFF' + lines.join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const fileName = `Tarif_Jasa_Kebandarudaraan_${formatFileDateStamp()}.csv`;
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);

    if (typeof global.showToast === 'function') {
      global.showToast(`File CSV berhasil diunduh (${fileName}).`);
    }
  }

  /* ==================== GLOBAL SEARCH INDEX (CTRL K) ==================== */
  function searchForGlobalCommand(queryLower, limit = 5) {
    if (!queryLower || !Array.isArray(state.items) || state.items.length === 0) return [];
    const bubuUnlocked = isBubuUnlockedForCurrentUser();
    const results = [];
    const seen = new Set();

    for (let i = 0; i < state.items.length && results.length < limit; i++) {
      const it = state.items[i];
      if (!it || !it.isRateRow) continue;
      // KEAMANAN: Jangan pernah bocorkan data BUBU di Ctrl K bila USER tidak memiliki izin 24 jam aktif
      if (it.category === 'BUBU' && !bubuUnlocked) continue;

      const blob = `${it.bandarUdara || ''} ${it.parentBandara || ''} ${it.entityLabel || ''} ${it.jasaKebandarudaraan || ''} ${it.serviceGroup || ''} ${it.dasarPenetapan || ''} ${it.tarifDomestik || ''} ${it.tarifInternasional || ''}`.toLowerCase();
      if (!blob.includes(queryLower)) continue;

      const dedup = `${it.tabKey}:${it.bandarUdara}:${it.jasaKebandarudaraan}`;
      if (seen.has(dedup)) continue;
      seen.add(dedup);

      results.push({
        type: 'tarif',
        route: routeForCategory(it.category),
        category: it.category,
        tabKey: it.tabKey,
        query: it.bandarUdara || it.jasaKebandarudaraan || '',
        title: `${it.bandarUdara || '-'} - ${it.jasaKebandarudaraan || '-'}`,
        subtitle: `Dom: ${it.tarifDomestik || '-'} | Int: ${it.tarifInternasional || '-'}`,
        meta: `${it.category} | ${it.shortLabel}`,
        icon: 'fa-receipt'
      });
    }
    return results;
  }

  function resetOnLogout() {
    state.loaded = false;
    state.loading = false;
    state.unconfigured = false;
    state.errorMessage = '';
    state.canEdit = false;
    state.bubuLocked = false;
    state.tabs = [];
    state.items = [];
    state.selectedBlocks.clear();
    state.collapsedBlocks.clear();
    state.editingItem = null;
    closeEditModal();
    closeExportModal();
  }

  global.TarifModule = {
    state,
    fetchTarifData,
    openTarifView,
    renderTarifModuleView,
    switchCategory,
    setBubuEntityFilter,
    setSearchQuery,
    setAirportFilter,
    setServiceGroupFilter,
    toggleBlockCollapse,
    toggleAllBlocksCollapse,
    toggleBlockSelection,
    selectAllVisibleBlocks,
    resetActiveFilters,
    openEditModal,
    closeEditModal,
    submitEditForm,
    openExportModal,
    openExportModalForSingleBlock,
    closeExportModal,
    openFullscreenPreview,
    closeFullscreenPreview,
    toggleExportCategory,
    toggleExportBubuEntity,
    setExportUnitSearch,
    toggleExportUnit,
    selectAllExportUnits,
    toggleExportServiceGroup,
    setExportTariffScope,
    setExportOptionToggle,
    setExportTitle,
    downloadPng,
    exportOfficialPdf,
    copyTableToClipboard,
    downloadCsv,
    searchForGlobalCommand,
    resetOnLogout
  };
})(window);
