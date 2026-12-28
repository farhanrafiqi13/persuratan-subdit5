import {
  INDONESIA_MAP_CONFIG,
  INDONESIA_AIRPORTS_DICT,
  MAP_MODULE_META,
  buildAirportProfiles,
  resolveAirportKey,
  isValidIndonesiaCoord,
  parseCoord,
  cleanBandaraDisplay,
  getValidDocUrl,
} from './airport-map-logic.js';

let leafletMap = null;
let markersLayer = null;
let markerRegistry = new Map();
let activeAirportKey = null;
let activeDrawerTab = 'jasaTerkait';
let activeDrawerLosSubFilter = 'all';
let resizeListenerBound = false;

let lastAggregatedState = {
  airportProfiles: {},
  mappedAirports: [],
  unmappedAirports: [],
  summary: {
    airportsWithBACount: 0,
    totalMarkersCount: 0,
    uniquePTCount: 0,
    totalBACount: 0,
    unmappedCount: 0,
    moduleTotals: {
      jasaTerkait: 0,
      standarPelayanan: 0,
      los: 0,
      konsesi: 0,
    },
  },
};

let mapFilterStatus = 'all';
let mapShowEmpty = false;
let drawerSearchQuery = '';
let activeTileLayer = null;
let fallbackTileLoaded = false;

function esc(val) {
  if (typeof window.escapeHtml === 'function') return window.escapeHtml(val);
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeUrl(url) {
  if (typeof window.sanitizeUrl === 'function') return window.sanitizeUrl(url);
  const valid = getValidDocUrl(url);
  return valid ? encodeURI(valid) : '';
}

function fmtDate(val) {
  if (typeof window.formatDate === 'function') return window.formatDate(val);
  return String(val || '-');
}

function getActiveYearLabel() {
  if (typeof window.getAppActiveYear === 'function') return window.getAppActiveYear();
  return '2026';
}

function fmtPicListHtml(rawPic) {
  if (!rawPic) return '<span class="text-slate-400">-</span>';
  const str = String(rawPic).replace(/\r\n/g, '\n').trim();
  if (!str) return '<span class="text-slate-400">-</span>';
  const lines = str.includes('\n')
    ? str.split('\n').map((l) => l.trim()).filter(Boolean)
    : str.split(/(?=\b\d+[\.\)]\s*)/g).map((l) => l.trim()).filter(Boolean);
  return lines.map((line) => `<div class="leading-snug">${esc(line)}</div>`).join('');
}

function getInitialZoom() {
  return window.innerWidth < 768 ? INDONESIA_MAP_CONFIG.mobileZoom : INDONESIA_MAP_CONFIG.desktopZoom;
}

/**
 * Custom marker peta menampilkan Kode IATA bandara dalam pill Poppins bold kapital
 * dengan warna status kedinasan (Biru Lengkap, Amber Pending, Slate Kosong).
 */
function createMarkerIcon(airport, isSelected) {
  const colorMap = {
    lengkap: '#1d4ed8', // Biru Kedinasan (WCAG AA 6.7:1)
    pending: '#b45309', // Amber Gelap (WCAG AA 5.02:1)
    empty: '#64748b',   // Slate Netral (WCAG AA 4.76:1)
  };
  const bg = colorMap[airport.markerStatus] || '#64748b';
  const label = (airport.kode || airport.markerLabel || 'BND').toUpperCase();
  const width = Math.max(44, label.length * 10 + 18);
  const height = 28;
  const ringStyle = isSelected
    ? 'box-shadow: 0 0 0 4px rgba(15, 23, 42, 0.28), 0 6px 14px rgba(15, 23, 42, 0.35); transform: scale(1.12);'
    : 'box-shadow: 0 2px 6px rgba(15, 23, 42, 0.28);';

  return window.L.divIcon({
    className: 'airport-map-marker-wrapper',
    iconSize: [width, height],
    iconAnchor: [width / 2, height / 2],
    html: `<div class="airport-marker-pin font-sans font-data-tabular tabular-nums font-bold" data-iata="${esc(label)}" style="min-width:44px;width:${width}px;height:${height}px;padding:0 8px;background:${bg};color:#ffffff;border:2px solid #ffffff;border-radius:9999px;display:inline-flex;align-items:center;justify-content:center;font-family:'Poppins',sans-serif;font-variant-numeric:tabular-nums;font-feature-settings:'tnum' 1;font-size:11px;font-weight:700;letter-spacing:0.04em;line-height:1;transition:transform 150ms ease,box-shadow 150ms ease;${ringStyle}" aria-label="Bandara ${esc(label)}">${esc(label)}</div>`,
  });
}

function ensureLeafletInitialized() {
  const mapEl = document.getElementById('indonesiaAirportMapCanvas');
  if (!mapEl || typeof window.L === 'undefined') return false;
  if (leafletMap) return true;

  const bounds = window.L.latLngBounds(INDONESIA_MAP_CONFIG.maxBounds);
  leafletMap = window.L.map(mapEl, {
    center: INDONESIA_MAP_CONFIG.center,
    zoom: getInitialZoom(),
    minZoom: INDONESIA_MAP_CONFIG.minZoom,
    maxZoom: INDONESIA_MAP_CONFIG.maxZoom,
    maxBounds: bounds,
    maxBoundsViscosity: 0.85,
    zoomControl: true,
    attributionControl: true,
  });

  const osmUrl = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
  const esriLightGrayUrl = 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}';

  activeTileLayer = window.L.tileLayer(osmUrl, {
    maxZoom: 19,
    crossOrigin: true,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors',
  });

  let tileErrors = 0;
  activeTileLayer.on('tileerror', () => {
    tileErrors += 1;
    if (!fallbackTileLoaded && tileErrors >= 4 && leafletMap) {
      fallbackTileLoaded = true;
      leafletMap.removeLayer(activeTileLayer);
      activeTileLayer = window.L.tileLayer(esriLightGrayUrl, {
        maxZoom: 16,
        attribution: 'Tiles &copy; Esri',
      }).addTo(leafletMap);
    }
  });

  activeTileLayer.addTo(leafletMap);
  markersLayer = window.L.layerGroup().addTo(leafletMap);

  leafletMap.on('click', () => {
    hideMapSearchDropdown();
  });

  if (!resizeListenerBound) {
    resizeListenerBound = true;
    window.addEventListener('resize', () => {
      const container = document.getElementById('containerPetaBandara');
      if (container && !container.classList.contains('hidden')) {
        invalidateAirportMapSize();
      }
    });
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => {
        const container = document.getElementById('containerPetaBandara');
        if (container && !container.classList.contains('hidden') && leafletMap) {
          leafletMap.invalidateSize();
        }
      });
      ro.observe(mapEl);
    }
  }

  return true;
}

function getActiveBASourceRows() {
  const allBA = typeof window.getAppDataBA === 'function' ? window.getAppDataBA() : [];
  const dateStart = document.getElementById('filterDateStartBA')?.value || '';
  const dateEnd = document.getElementById('filterDateEndBA')?.value || '';
  if (!dateStart && !dateEnd) return allBA;

  return allBA.filter((r) => {
    const iso = typeof window.formatISODateOnly === 'function' ? window.formatISODateOnly(r[1]) : '';
    if (!iso) return true;
    if (dateStart && iso < dateStart) return false;
    if (dateEnd && iso > dateEnd) return false;
    return true;
  });
}

function getUnifiedModuleData() {
  const extra = typeof window.getAppAirportModuleData === 'function' ? window.getAppAirportModuleData() : {};
  return {
    jasaTerkait: getActiveBASourceRows(),
    standarPelayanan: Array.isArray(extra?.standarPelayanan) ? extra.standarPelayanan : [],
    los: Array.isArray(extra?.los) ? extra.los : [],
    konsesi: Array.isArray(extra?.konsesi) ? extra.konsesi : [],
  };
}

function getMasterBandaraList() {
  return typeof window.getAppBandaraOptions === 'function' ? window.getAppBandaraOptions() : INDONESIA_AIRPORTS_DICT;
}

function updateToolbarSummary(summary) {
  const mappedEl = document.getElementById('mapSummaryAirports');
  const ptEl = document.getElementById('mapSummaryPT');
  const baEl = document.getElementById('mapSummaryBA');
  if (mappedEl) mappedEl.textContent = summary.airportsWithBACount.toLocaleString('id-ID');
  if (ptEl) ptEl.textContent = summary.uniquePTCount.toLocaleString('id-ID');
  if (baEl) baEl.textContent = summary.totalBACount.toLocaleString('id-ID');

  const unmappedBanner = document.getElementById('mapUnmappedAlert');
  const unmappedCountEl = document.getElementById('mapUnmappedCount');
  if (unmappedBanner && unmappedCountEl) {
    if (summary.unmappedCount > 0) {
      unmappedCountEl.textContent = String(summary.unmappedCount);
      unmappedBanner.classList.remove('hidden');
    } else {
      unmappedBanner.classList.add('hidden');
    }
  }
}

function buildMarkerTooltipHtml(airport) {
  const counts = airport.moduleCounts || { jasaTerkait: airport.totalBA, standarPelayanan: 0, los: 0, konsesi: 0 };
  const statusLabel = airport.markerStatus === 'lengkap'
    ? '<span class="text-blue-700 font-semibold">Lengkap</span>'
    : airport.markerStatus === 'pending'
      ? '<span class="text-amber-700 font-semibold">Pending</span>'
      : '<span class="text-slate-500 font-semibold">Belum Ada Data</span>';

  return `
    <div class="font-sans text-xs leading-snug min-w-[220px]">
      <div class="flex items-center justify-between gap-2">
        <div class="font-semibold text-slate-800">
          ${airport.kode ? `<span class="font-sans font-data-tabular tabular-nums font-semibold text-blue-800 mr-1">[${esc(airport.kode)}]</span>` : ''}${esc(airport.nama)}
        </div>
      </div>
      <div class="font-sans font-data-tabular tabular-nums text-[11px] text-slate-700 mt-1 flex items-center justify-between gap-2">
        <span>Jasa Terkait: <strong class="text-slate-800">${airport.totalPT}</strong> PT (${airport.totalBA} BA)</span>
        <span>${statusLabel}</span>
      </div>
      <div class="font-sans font-data-tabular tabular-nums text-[10px] text-slate-500 mt-1 pt-1 border-t border-slate-100 flex flex-wrap gap-x-2 gap-y-0.5">
        <span>DSP: ${counts.standarPelayanan}</span>
        <span>&bull;</span>
        <span>LOS: ${counts.los}</span>
        <span>&bull;</span>
        <span>Konsesi: ${counts.konsesi}</span>
      </div>
    </div>
  `;
}

export function renderAirportMarkers() {
  if (!ensureLeafletInitialized()) return;

  const moduleData = getUnifiedModuleData();
  const masterList = getMasterBandaraList();
  lastAggregatedState = buildAirportProfiles(moduleData, masterList, {
    statusFilter: mapFilterStatus,
    showEmptyAirports: mapShowEmpty,
  });

  updateToolbarSummary(lastAggregatedState.summary);

  markersLayer.clearLayers();
  markerRegistry.clear();

  lastAggregatedState.mappedAirports.forEach((airport) => {
    const isSelected = activeAirportKey === airport.key;
    const marker = window.L.marker([airport.lat, airport.lng], {
      icon: createMarkerIcon(airport, isSelected),
      title: '',
      alt: '',
      keyboard: true,
      zIndexOffset: isSelected ? 1000 : airport.totalDocuments * 10,
    });

    marker.bindTooltip(buildMarkerTooltipHtml(airport), {
      direction: 'top',
      offset: [0, -14],
      opacity: 0.98,
      className: 'airport-leaflet-tooltip',
    });

    marker.on('click', () => {
      selectAirportOnMap(airport.key, true);
    });

    marker.addTo(markersLayer);
    const el = marker.getElement();
    if (el) el.removeAttribute('title');
    markerRegistry.set(airport.key, { marker, airport });
  });

  if (activeAirportKey) {
    const updated = lastAggregatedState.mappedAirports.find((a) => a.key === activeAirportKey);
    if (updated) {
      renderAirportDrawerContent(updated);
    }
  }
}

function updateMarkerHighlight() {
  markerRegistry.forEach(({ marker, airport }, key) => {
    const isSelected = key === activeAirportKey;
    marker.setIcon(createMarkerIcon(airport, isSelected));
    marker.setZIndexOffset(isSelected ? 1000 : airport.totalDocuments * 10);
  });
}

export function selectAirportOnMap(airportKey, shouldFly = true) {
  const entry = markerRegistry.get(airportKey);
  if (!entry) return;

  const { airport } = entry;
  activeAirportKey = airportKey;
  drawerSearchQuery = '';
  // Default aktif tetap 'jasaTerkait' agar data BA Verifikasi Lapangan langsung tampil saat bandara diklik
  activeDrawerTab = 'jasaTerkait';
  activeDrawerLosSubFilter = 'all';
  updateMarkerHighlight();

  if (shouldFly && leafletMap && isValidIndonesiaCoord(airport.lat, airport.lng)) {
    leafletMap.flyTo([airport.lat, airport.lng], 9, {
      duration: 0.75,
      easeLinearity: 0.25,
    });
  }

  renderAirportDrawerContent(airport);
  openAirportDrawerShell();
}

function openAirportDrawerShell() {
  const drawer = document.getElementById('airportDetailDrawer');
  const backdrop = document.getElementById('airportDrawerBackdrop');
  if (drawer) {
    drawer.classList.remove('hidden');
    requestAnimationFrame(() => {
      drawer.classList.remove('translate-y-full', 'lg:translate-x-full');
    });
  }
  if (backdrop) {
    backdrop.classList.remove('hidden');
  }
}

export function closeAirportDrawer() {
  const drawer = document.getElementById('airportDetailDrawer');
  const backdrop = document.getElementById('airportDrawerBackdrop');
  if (drawer) {
    drawer.classList.add('translate-y-full', 'lg:translate-x-full');
    setTimeout(() => {
      if (drawer.classList.contains('translate-y-full')) {
        drawer.classList.add('hidden');
      }
    }, 200);
  }
  if (backdrop) {
    backdrop.classList.add('hidden');
  }
  activeAirportKey = null;
  updateMarkerHighlight();
}

function syncDrawerTabButtons(airport) {
  const counts = airport.moduleCounts || { jasaTerkait: airport.totalBA, standarPelayanan: 0, los: 0, konsesi: 0 };
  const totalAll = airport.totalDocuments || 0;

  const badgeMap = {
    all: { el: document.getElementById('drawerTabBadgeAll'), val: totalAll },
    jasaTerkait: { el: document.getElementById('drawerTabBadgeJaster'), val: counts.jasaTerkait || 0 },
    standarPelayanan: { el: document.getElementById('drawerTabBadgeStandar'), val: counts.standarPelayanan || 0 },
    los: { el: document.getElementById('drawerTabBadgeLos'), val: counts.los || 0 },
    konsesi: { el: document.getElementById('drawerTabBadgeKonsesi'), val: counts.konsesi || 0 },
  };

  Object.entries(badgeMap).forEach(([key, { el, val }]) => {
    if (!el) return;
    const isActive = key === activeDrawerTab;
    el.textContent = String(val);
    el.classList.toggle('bg-white/20', isActive);
    el.classList.toggle('text-white', isActive);
    el.classList.toggle('bg-slate-200/80', !isActive);
    el.classList.toggle('text-slate-800', !isActive);
  });

  document.querySelectorAll('.drawer-module-tab').forEach((btn) => {
    const key = btn.getAttribute('data-drawer-tab');
    const isActive = key === activeDrawerTab;
    btn.setAttribute('aria-selected', String(isActive));
    btn.classList.toggle('bg-slate-900', isActive);
    btn.classList.toggle('hover:bg-slate-800', isActive);
    btn.classList.toggle('text-white', isActive);
    btn.classList.toggle('border-slate-900', isActive);
    btn.classList.toggle('bg-white', !isActive);
    btn.classList.toggle('text-slate-700', !isActive);
    btn.classList.toggle('border-slate-200', !isActive);
    btn.classList.toggle('hover:bg-slate-50', !isActive);
  });

  const searchWrap = document.getElementById('drawerPTSearchWrap');
  if (searchWrap) {
    searchWrap.classList.toggle('hidden', activeDrawerTab !== 'jasaTerkait' && activeDrawerTab !== 'all');
  }

  const losSubWrap = document.getElementById('drawerLosSubFilterWrap');
  if (losSubWrap) {
    losSubWrap.classList.toggle('hidden', activeDrawerTab !== 'los');
  }

  document.querySelectorAll('.drawer-los-sub-btn').forEach((btn) => {
    const sub = btn.getAttribute('data-drawer-los-sub');
    const isActive = sub === activeDrawerLosSubFilter;
    btn.setAttribute('aria-pressed', String(isActive));
    btn.classList.toggle('bg-blue-700', isActive);
    btn.classList.toggle('hover:bg-blue-800', isActive);
    btn.classList.toggle('text-white', isActive);
    btn.classList.toggle('border-blue-700', isActive);
    btn.classList.toggle('bg-white', !isActive);
    btn.classList.toggle('hover:bg-slate-50', !isActive);
    btn.classList.toggle('text-slate-700', !isActive);
    btn.classList.toggle('border-slate-200', !isActive);
  });
}

export function setDrawerTab(tabKey) {
  const allowed = ['all', 'jasaTerkait', 'standarPelayanan', 'los', 'konsesi'];
  if (!allowed.includes(tabKey)) return;
  activeDrawerTab = tabKey;
  if (!activeAirportKey) return;
  const current = lastAggregatedState.mappedAirports.find((a) => a.key === activeAirportKey);
  if (current) {
    syncDrawerTabButtons(current);
    renderActiveDrawerTabPanel(current);
  }
}

export function setDrawerLosSubFilter(subKey) {
  const allowed = ['all', 'bubu-upbu', 'blu'];
  activeDrawerLosSubFilter = allowed.includes(subKey) ? subKey : 'all';
  if (!activeAirportKey) return;
  const current = lastAggregatedState.mappedAirports.find((a) => a.key === activeAirportKey);
  if (current) {
    syncDrawerTabButtons(current);
    if (activeDrawerTab === 'los') {
      renderDrawerGenericModuleList(current, 'los');
    }
  }
}

function renderAirportDrawerContent(airport) {
  const headerNameEl = document.getElementById('drawerAirportName');
  const headerCodeEl = document.getElementById('drawerAirportCode');
  const headerCoordEl = document.getElementById('drawerAirportCoords');
  const headerProvEl = document.getElementById('drawerAirportProvinsi');
  const headerStatusEl = document.getElementById('drawerAirportStatusBadge');
  const metricJasterEl = document.getElementById('drawerMetricJaster');
  const metricStandarEl = document.getElementById('drawerMetricStandar');
  const metricLosEl = document.getElementById('drawerMetricLos');
  const metricKonsesiEl = document.getElementById('drawerMetricKonsesi');
  const searchInput = document.getElementById('drawerPTSearchInput');

  const counts = airport.moduleCounts || { jasaTerkait: airport.totalBA, standarPelayanan: 0, los: 0, konsesi: 0 };

  if (headerNameEl) headerNameEl.textContent = airport.nama;
  if (headerCodeEl) headerCodeEl.textContent = airport.kode || airport.markerLabel || 'N/A';
  if (headerCoordEl) {
    const latStr = typeof airport.lat === 'number' ? airport.lat.toFixed(5) : '-';
    const lngStr = typeof airport.lng === 'number' ? airport.lng.toFixed(5) : '-';
    headerCoordEl.textContent = `${latStr}, ${lngStr}`;
  }
  if (headerProvEl) {
    const provParts = [];
    if (airport.provinsi) provParts.push(airport.provinsi);
    if (airport.pengelola) provParts.push(airport.pengelola);
    headerProvEl.textContent = provParts.length > 0 ? provParts.join(' / ') : 'Indonesia';
  }
  if (headerStatusEl) {
    if (airport.markerStatus === 'lengkap') {
      headerStatusEl.className = 'inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold bg-blue-50 text-blue-800 border border-blue-200';
      headerStatusEl.textContent = 'Lengkap';
    } else if (airport.markerStatus === 'pending') {
      headerStatusEl.className = 'inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold bg-amber-50 text-amber-900 border border-amber-200';
      headerStatusEl.textContent = 'Pending';
    } else {
      headerStatusEl.className = 'inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-100 text-slate-700 border border-slate-200';
      headerStatusEl.textContent = 'Belum Ada Data';
    }
  }

  if (metricJasterEl) metricJasterEl.textContent = `${airport.totalPT} PT`;
  if (metricStandarEl) metricStandarEl.textContent = String(counts.standarPelayanan || 0);
  if (metricLosEl) metricLosEl.textContent = String(counts.los || 0);
  if (metricKonsesiEl) metricKonsesiEl.textContent = String(counts.konsesi || 0);

  if (searchInput && searchInput.value !== drawerSearchQuery) {
    searchInput.value = drawerSearchQuery;
  }

  const btnAdd = document.getElementById('drawerBtnAddBA');
  const btnTable = document.getElementById('drawerBtnOpenTable');
  const btnPrint = document.getElementById('drawerBtnPrintReport');
  const canWrite = typeof window.canCurrentUserWrite === 'function' ? window.canCurrentUserWrite() : true;

  if (btnAdd) {
    btnAdd.classList.toggle('hidden', !canWrite);
    btnAdd.classList.toggle('inline-flex', canWrite);
    btnAdd.onclick = () => {
      if (typeof window.canCurrentUserWrite === 'function' && !window.canCurrentUserWrite()) return;
      closeAirportDrawer();
      if (typeof window.openAddBAModalForAirport === 'function') {
        window.openAddBAModalForAirport(airport.kode, airport.nama);
      }
    };
  }
  if (btnTable) {
    btnTable.onclick = () => {
      closeAirportDrawer();
      if (typeof window.openBATableFilteredByAirport === 'function') {
        window.openBATableFilteredByAirport(airport.kode, airport.nama);
      }
    };
  }
  if (btnPrint) {
    btnPrint.disabled = airport.totalBA === 0;
    btnPrint.classList.toggle('opacity-50', airport.totalBA === 0);
    btnPrint.onclick = () => {
      if (airport.totalBA === 0) return;
      if (typeof window.printSingleAirportReport === 'function') {
        window.printSingleAirportReport(airport);
      }
    };
  }

  syncDrawerTabButtons(airport);
  renderActiveDrawerTabPanel(airport);
}

function renderActiveDrawerTabPanel(airport) {
  if (activeDrawerTab === 'jasaTerkait') {
    renderDrawerPTList(airport, false);
    return;
  }
  if (activeDrawerTab === 'all') {
    renderDrawerAllModulesPanel(airport);
    return;
  }
  renderDrawerGenericModuleList(airport, activeDrawerTab);
}

function renderDrawerAllModulesPanel(airport) {
  const listEl = document.getElementById('drawerPTListContainer');
  if (!listEl) return;

  const counts = airport.moduleCounts || { jasaTerkait: 0, standarPelayanan: 0, los: 0, konsesi: 0 };
  const summaryHtml = `
    <div class="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2">
      <div class="flex items-center justify-between">
        <h4 class="font-sans text-[11px] font-semibold uppercase tracking-wide text-slate-600">Ringkasan 4 Domain Bandara</h4>
        <span class="font-sans font-data-tabular tabular-nums text-[11px] font-semibold text-slate-600">${airport.totalDocuments || 0} Dokumen</span>
      </div>
      <div class="divide-y divide-slate-100 text-[13px]">
        <button type="button" onclick="window.AirportMapController?.setDrawerTab('jasaTerkait')" class="w-full min-h-[44px] py-2 flex items-center justify-between gap-2 text-left hover:text-blue-700 transition">
          <span class="font-semibold text-slate-800">Jasa Terkait (BA Verifikasi Lapangan)</span>
          <span class="font-sans font-data-tabular tabular-nums text-[11px] font-semibold text-blue-700 whitespace-nowrap">${airport.totalPT} PT &bull; ${counts.jasaTerkait} BA &rarr;</span>
        </button>
        <button type="button" onclick="window.AirportMapController?.setDrawerTab('standarPelayanan')" class="w-full min-h-[44px] py-2 flex items-center justify-between gap-2 text-left hover:text-blue-700 transition">
          <span class="font-medium text-slate-700">Dokumen Standar Pelayanan (DSP)</span>
          <span class="inline-flex items-center gap-1.5 shrink-0">
            <span class="font-sans font-data-tabular tabular-nums text-[11px] font-semibold text-slate-700">${counts.standarPelayanan}</span>
            <span class="font-sans text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 whitespace-nowrap">Under Construction</span>
          </span>
        </button>
        <button type="button" onclick="window.AirportMapController?.setDrawerTab('los')" class="w-full min-h-[44px] py-2 flex items-center justify-between gap-2 text-left hover:text-blue-700 transition">
          <span class="font-medium text-slate-700">Level of Service (LOS BUBU/UPBU &amp; BLU)</span>
          <span class="inline-flex items-center gap-1.5 shrink-0">
            <span class="font-sans font-data-tabular tabular-nums text-[11px] font-semibold text-slate-700">${counts.los}</span>
            <span class="font-sans text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 whitespace-nowrap">Under Construction</span>
          </span>
        </button>
        <button type="button" onclick="window.AirportMapController?.setDrawerTab('konsesi')" class="w-full min-h-[44px] py-2 flex items-center justify-between gap-2 text-left hover:text-blue-700 transition">
          <span class="font-medium text-slate-700">Konsesi (BA, Nota Rincian, Historical)</span>
          <span class="inline-flex items-center gap-1.5 shrink-0">
            <span class="font-sans font-data-tabular tabular-nums text-[11px] font-semibold text-slate-700">${counts.konsesi}</span>
            <span class="font-sans text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 whitespace-nowrap">Under Construction</span>
          </span>
        </button>
      </div>
    </div>
  `;

  const ptCardsHtml = buildDrawerPTCardsHtml(airport);
  listEl.innerHTML = summaryHtml + ptCardsHtml;
}

function renderDrawerGenericModuleList(airport, moduleKey) {
  const listEl = document.getElementById('drawerPTListContainer');
  if (!listEl) return;

  const meta = MAP_MODULE_META[moduleKey] || MAP_MODULE_META.standarPelayanan;
  let items = (airport.modules && Array.isArray(airport.modules[moduleKey])) ? airport.modules[moduleKey] : [];

  let subTitleNote = meta.label;
  let subDesc = meta.description;
  if (moduleKey === 'los') {
    if (activeDrawerLosSubFilter === 'bubu-upbu') {
      items = items.filter((it) => it.subType !== 'blu');
      subTitleNote = 'Berita Acara LOS - LOS BUBU/UPBU';
      subDesc = 'Data Berita Acara Level of Service (LOS) kategori BUBU/UPBU untuk bandar udara ini sedang dalam tahap penyiapan basis data Subdit 5.';
    } else if (activeDrawerLosSubFilter === 'blu') {
      items = items.filter((it) => it.subType === 'blu');
      subTitleNote = 'Berita Acara LOS - LOS BLU';
      subDesc = 'Data Berita Acara Level of Service (LOS) kategori Badan Layanan Umum (BLU) untuk bandar udara ini sedang dalam tahap penyiapan basis data Subdit 5.';
    } else {
      subTitleNote = 'Level of Service - Semua LOS (BUBU/UPBU & BLU)';
    }
  }

  if (items.length === 0) {
    const subDocChips = moduleKey === 'standarPelayanan'
      ? 'BA Asistensi &middot; Lembar Penerimaan &middot; Amandemen DSP'
      : moduleKey === 'los'
        ? (activeDrawerLosSubFilter === 'bubu-upbu'
            ? 'Berita Acara LOS &middot; Klasifikasi LOS BUBU/UPBU'
            : activeDrawerLosSubFilter === 'blu'
              ? 'Berita Acara LOS &middot; Klasifikasi LOS BLU'
              : 'Berita Acara LOS &middot; LOS BUBU/UPBU &amp; LOS BLU')
        : 'Berita Acara &middot; Nota Rincian &middot; Data Historical';

    listEl.innerHTML = `
      <div class="rounded-2xl border border-slate-200 bg-white p-6 text-center space-y-3 shadow-xs">
        <div class="w-12 h-12 rounded-2xl bg-slate-100 border border-slate-200/80 text-slate-700 mx-auto flex items-center justify-center">
          <i class="fa-solid ${esc(meta.icon)} text-lg"></i>
        </div>
        <div class="inline-flex items-center font-sans text-[11px] font-semibold uppercase tracking-wide px-2.5 py-1 rounded-md bg-amber-50 text-amber-900 border border-amber-300">
          UNDER CONSTRUCTION
        </div>
        <h4 class="font-sans text-sm font-semibold text-slate-800">${esc(subTitleNote)}</h4>
        <p class="font-sans text-[13px] font-normal text-slate-600 leading-relaxed max-w-xs mx-auto">
          ${esc(subDesc)}
        </p>
        <div class="text-[11px] font-medium text-slate-700 pt-1">
          ${subDocChips}
        </div>
        <div class="pt-2 border-t border-slate-100 text-[11px] font-sans font-data-tabular tabular-nums text-slate-500">
          Bandara: <strong class="text-slate-700">${esc(airport.kode || '-')}</strong> &bull; 0 Dokumen Tercatat
        </div>
      </div>
    `;
    return;
  }

  listEl.innerHTML = items
    .map((doc, idx) => {
      const pdfUrl = safeUrl(doc.fileUrl);
      const isLengkap = Boolean(pdfUrl);
      const statusBadge = isLengkap
        ? '<span class="inline-flex items-center px-2 py-0.5 rounded-md font-sans text-[11px] font-semibold uppercase tracking-wide bg-emerald-50 text-emerald-800 border border-emerald-200">Lengkap</span>'
        : '<span class="inline-flex items-center px-2 py-0.5 rounded-md font-sans text-[11px] font-semibold uppercase tracking-wide bg-amber-50 text-amber-900 border border-amber-200">Pending</span>';
      const subBadge = moduleKey === 'los'
        ? `<span class="font-sans text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200">${doc.subType === 'blu' ? 'LOS BLU' : 'LOS BUBU/UPBU'}</span>`
        : '';
      const pdfBtn = isLengkap
        ? `<a href="${pdfUrl}" target="_blank" rel="noopener noreferrer" class="touch-target min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white font-sans text-[11px] font-semibold uppercase tracking-wide transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"><i class="fa-solid fa-file-pdf text-[11px]"></i><span>Buka PDF</span></a>`
        : '';

      return `
        <article class="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-1.5">
                <span class="font-sans font-data-tabular tabular-nums text-[11px] font-semibold text-slate-600 bg-slate-100 border border-slate-200 px-1.5 py-0.5 rounded">${idx + 1}</span>
                <span class="font-sans font-data-tabular tabular-nums text-[13px] font-semibold text-slate-800 break-all">${esc(doc.nomorDokumen)}</span>
                ${subBadge}
              </div>
              <div class="font-sans font-data-tabular tabular-nums text-[11px] text-slate-600 mt-1">${fmtDate(doc.tanggal)}</div>
            </div>
            <div class="shrink-0">${statusBadge}</div>
          </div>
          ${doc.judul ? `<p class="font-sans text-[13px] font-normal text-slate-700 leading-relaxed">${esc(doc.judul)}</p>` : ''}
          ${pdfBtn ? `<div class="pt-1">${pdfBtn}</div>` : ''}
        </article>
      `;
    })
    .join('');
}

function buildDrawerPTCardsHtml(airport) {
  const yearLabel = getActiveYearLabel();
  const q = drawerSearchQuery.trim().toLowerCase();
  const filteredPTs = airport.daftarPT.filter((pt) => {
    if (!q) return true;
    const matchName = pt.namaPT.toLowerCase().includes(q);
    const matchBA = pt.riwayatBA.some(
      (ba) => ba.nomorBA.toLowerCase().includes(q) || ba.picList.toLowerCase().includes(q)
    );
    return matchName || matchBA;
  });

  if (airport.daftarPT.length === 0) {
    return `
      <div class="rounded-xl border border-slate-200 bg-white p-6 text-center space-y-2">
        <div class="w-10 h-10 rounded-xl bg-slate-50 border border-slate-200 text-slate-500 mx-auto flex items-center justify-center">
          <i class="fa-solid fa-plane-circle-check text-sm"></i>
        </div>
        <p class="text-xs font-semibold text-slate-800">Belum Ada BA Verifikasi Lapangan ${esc(yearLabel)}</p>
        <p class="text-[11px] text-slate-600 leading-relaxed">
          Bandara ini terdaftar di Master Bandara, namun belum memiliki catatan BA Verifikasi Lapangan Jasa Terkait pada tahun anggaran ${esc(yearLabel)}.
        </p>
      </div>
    `;
  }

  if (filteredPTs.length === 0) {
    return `
      <div class="rounded-xl border border-slate-200 bg-white p-5 text-center text-xs text-slate-600 font-medium">
        Tidak ditemukan badan usaha yang cocok dengan kata kunci "${esc(drawerSearchQuery)}".
      </div>
    `;
  }

  return filteredPTs
    .map((pt, idx) => {
      const baCardsHtml = pt.riwayatBA
        .map((ba) => {
          const pdfUrl = safeUrl(ba.fileUrl);
          const isLengkap = Boolean(pdfUrl);
          const statusBadge = isLengkap
            ? '<span class="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">Lengkap</span>'
            : '<span class="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-amber-50 text-amber-900 border border-amber-200">Belum Ada Berkas</span>';

          const canWrite = typeof window.canCurrentUserWrite === 'function' ? window.canCurrentUserWrite() : true;
          const openPdfBtn = isLengkap
            ? `<a href="${pdfUrl}" target="_blank" rel="noopener noreferrer" class="touch-target min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"><i class="fa-solid fa-file-pdf text-[11px]"></i><span>Buka PDF</span></a>`
            : '';
          const manageBtn = canWrite
            ? `<button type="button" onclick="openEditBAModal('${esc(ba.noUrut)}')"
                        class="touch-target min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 font-sans text-[11px] font-semibold uppercase tracking-wide transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900">
                  <i class="fa-solid fa-pen-to-square text-[11px] text-slate-600"></i>
                  <span>Kelola / Upload</span>
                </button>`
            : '';
          const actionsRow = (openPdfBtn || manageBtn)
            ? `<div class="flex flex-wrap items-center gap-2 pt-0.5">${openPdfBtn}${manageBtn}</div>`
            : '';

          return `
            <div class="rounded-xl border border-slate-200/90 bg-slate-50/70 p-3 space-y-2.5">
              <div class="flex items-start justify-between gap-2">
                <div class="min-w-0">
                  <div class="font-sans font-data-tabular tabular-nums text-[13px] font-semibold text-slate-800 break-all">${esc(ba.nomorBA)}</div>
                  <div class="font-sans font-data-tabular tabular-nums text-[11px] text-slate-600 mt-0.5">${fmtDate(ba.tanggal)}</div>
                </div>
                <div class="shrink-0">${statusBadge}</div>
              </div>
              <div class="text-[13px] text-slate-700 bg-white rounded-lg border border-slate-200/70 px-2.5 py-2">
                <div class="text-[11px] font-semibold uppercase tracking-wide text-slate-600 mb-1">Tim PIC Pemeriksa</div>
                <div class="space-y-0.5 text-slate-700 leading-relaxed">${fmtPicListHtml(ba.picList)}</div>
              </div>
              ${actionsRow}
            </div>
          `;
        })
        .join('');

      return `
        <article class="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div class="px-3.5 py-2.5 bg-slate-50/90 border-b border-slate-200/80 flex items-center justify-between gap-2">
            <div class="flex items-center gap-2 min-w-0">
              <span class="font-sans font-data-tabular tabular-nums text-[11px] font-semibold text-slate-600 bg-white border border-slate-200 px-1.5 py-0.5 rounded shrink-0">${idx + 1}</span>
              <h4 class="font-sans text-[13px] font-semibold text-slate-800 leading-snug break-words">${esc(pt.namaPT)}</h4>
            </div>
            <span class="font-sans font-data-tabular tabular-nums text-[11px] font-semibold text-slate-700 bg-white border border-slate-200 px-2 py-0.5 rounded-md whitespace-nowrap shrink-0">${pt.jumlahBA} BA</span>
          </div>
          <div class="p-3 space-y-2.5">
            ${baCardsHtml}
          </div>
        </article>
      `;
    })
    .join('');
}

function renderDrawerPTList(airport) {
  const listEl = document.getElementById('drawerPTListContainer');
  if (!listEl) return;
  listEl.innerHTML = buildDrawerPTCardsHtml(airport);
}

function hideMapSearchDropdown() {
  const dropdown = document.getElementById('mapSearchResultsDropdown');
  if (dropdown) dropdown.classList.add('hidden');
}

export function handleMapSearchInput(rawQuery) {
  const dropdown = document.getElementById('mapSearchResultsDropdown');
  if (!dropdown) return;

  const q = String(rawQuery || '').trim().toLowerCase();
  if (!q) {
    dropdown.classList.add('hidden');
    dropdown.innerHTML = '';
    return;
  }

  const results = [];
  lastAggregatedState.mappedAirports.forEach((airport) => {
    const matchAirport =
      airport.kode.toLowerCase().includes(q) ||
      airport.nama.toLowerCase().includes(q) ||
      (airport.provinsi || '').toLowerCase().includes(q);
    const matchingPTs = airport.daftarPT.filter((pt) => pt.namaPT.toLowerCase().includes(q));

    if (matchAirport || matchingPTs.length > 0) {
      results.push({
        airport,
        matchedPT: matchingPTs.length > 0 ? matchingPTs[0].namaPT : '',
      });
    }
  });

  if (results.length === 0) {
    dropdown.innerHTML = `<div class="px-3.5 py-3 text-xs text-slate-600">Tidak ditemukan bandara atau PT terpetakan untuk "${esc(rawQuery)}".</div>`;
    dropdown.classList.remove('hidden');
    return;
  }

  dropdown.innerHTML = results
    .slice(0, 8)
    .map(({ airport, matchedPT }) => `
      <button type="button" data-airport-key="${esc(airport.key)}"
              class="map-search-result-btn w-full min-h-[44px] text-left px-3.5 py-2.5 hover:bg-slate-50 border-b border-slate-100 last:border-b-0 flex items-center justify-between gap-2 transition focus-visible:outline-none focus-visible:bg-blue-50">
        <div class="min-w-0">
          <div class="text-[13px] font-semibold text-slate-800 truncate">
            ${airport.kode ? `<span class="font-sans font-data-tabular tabular-nums text-blue-800 mr-1.5">[${esc(airport.kode)}]</span>` : ''}${esc(airport.nama)}
          </div>
          ${matchedPT ? `<div class="text-[11px] text-slate-600 truncate mt-0.5">PT cocok: ${esc(matchedPT)}</div>` : ''}
        </div>
        <span class="font-sans font-data-tabular tabular-nums text-[11px] font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-800 shrink-0">${airport.totalPT} PT</span>
      </button>
    `)
    .join('');

  dropdown.querySelectorAll('.map-search-result-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.getAttribute('data-airport-key');
      const input = document.getElementById('mapSearchInput');
      const entry = markerRegistry.get(key);
      if (input && entry) {
        input.value = entry.airport.kode ? `${entry.airport.kode} - ${entry.airport.nama}` : entry.airport.nama;
      }
      hideMapSearchDropdown();
      selectAirportOnMap(key, true);
    });
  });

  dropdown.classList.remove('hidden');
}

export function resetIndonesiaMapView() {
  if (!leafletMap) return;
  leafletMap.flyTo(INDONESIA_MAP_CONFIG.center, getInitialZoom(), { duration: 0.65 });
  const input = document.getElementById('mapSearchInput');
  if (input) input.value = '';
  hideMapSearchDropdown();
}

export function setMapStatusFilter(val) {
  mapFilterStatus = val || 'all';
  renderAirportMarkers();
}

export function setMapShowEmptyAirports(checked) {
  mapShowEmpty = Boolean(checked);
  renderAirportMarkers();
}

export function handleDrawerPTSearch(val) {
  drawerSearchQuery = String(val || '');
  if (!activeAirportKey) return;
  const current = lastAggregatedState.mappedAirports.find((a) => a.key === activeAirportKey);
  if (current) {
    renderActiveDrawerTabPanel(current);
  }
}

export function refreshAirportMap(invalidate = true) {
  if (!ensureLeafletInitialized()) return;
  renderAirportMarkers();
  if (invalidate && leafletMap) {
    requestAnimationFrame(() => {
      leafletMap.invalidateSize();
      setTimeout(() => {
        if (leafletMap) leafletMap.invalidateSize();
      }, 240);
    });
  }
}

export function invalidateAirportMapSize() {
  if (leafletMap) {
    setTimeout(() => {
      if (leafletMap) leafletMap.invalidateSize();
    }, 220);
  }
}

export function openUnmappedCoordsModal() {
  if (typeof window.canCurrentUserWrite === 'function' && !window.canCurrentUserWrite()) return;
  const modal = document.getElementById('unmappedCoordsModal');
  const listEl = document.getElementById('unmappedCoordsList');
  if (!modal || !listEl) return;

  const items = lastAggregatedState.unmappedAirports || [];
  if (items.length === 0) {
    listEl.innerHTML = `<div class="p-4 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl font-medium">Seluruh bandara pada data BA sudah memiliki koordinat dan tampil di peta.</div>`;
  } else {
    listEl.innerHTML = items
      .map((item, idx) => `
        <form data-unmapped-idx="${idx}" class="unmapped-coord-form p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2.5">
          <div class="flex items-center justify-between gap-2">
            <div class="min-w-0">
              <div class="text-[13px] font-semibold text-slate-800 truncate">${esc(item.nama)}</div>
              <div class="text-[11px] font-sans font-data-tabular tabular-nums text-slate-600">${item.totalPT} PT &bull; ${item.totalBA} BA</div>
            </div>
            <span class="font-sans font-data-tabular tabular-nums text-[11px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded bg-amber-100 text-amber-900 shrink-0">${esc(item.kode || 'KODE?')}</span>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-4 gap-2">
            <div>
              <label class="block text-[11px] font-semibold uppercase tracking-wide text-slate-600 mb-1">Kode IATA *</label>
              <input type="text" name="kode" maxlength="4" required value="${esc(item.kode)}" placeholder="MIS"
                     class="touch-target min-h-[44px] w-full font-sans text-[13px] font-normal font-data-tabular tabular-nums uppercase border border-slate-300 rounded-lg px-2.5 py-2 bg-white text-slate-700 placeholder:text-slate-400 focus:ring-2 focus:ring-blue-700 outline-none">
            </div>
            <div>
              <label class="block text-[11px] font-semibold uppercase tracking-wide text-slate-600 mb-1">Latitude *</label>
              <input type="text" name="lat" required placeholder="-6.125556"
                     class="touch-target min-h-[44px] w-full font-sans text-[13px] font-normal font-data-tabular tabular-nums border border-slate-300 rounded-lg px-2.5 py-2 bg-white text-slate-700 placeholder:text-slate-400 focus:ring-2 focus:ring-blue-700 outline-none">
            </div>
            <div>
              <label class="block text-[11px] font-semibold uppercase tracking-wide text-slate-600 mb-1">Longitude *</label>
              <input type="text" name="lng" required placeholder="106.655833"
                     class="touch-target min-h-[44px] w-full font-sans text-[13px] font-normal font-data-tabular tabular-nums border border-slate-300 rounded-lg px-2.5 py-2 bg-white text-slate-700 placeholder:text-slate-400 focus:ring-2 focus:ring-blue-700 outline-none">
            </div>
            <div>
              <label class="block text-[11px] font-semibold uppercase tracking-wide text-slate-600 mb-1">Provinsi</label>
              <input type="text" name="provinsi" placeholder="Provinsi"
                     class="touch-target min-h-[44px] w-full font-sans text-[13px] font-normal border border-slate-300 rounded-lg px-2.5 py-2 bg-white text-slate-700 placeholder:text-slate-400 focus:ring-2 focus:ring-blue-700 outline-none">
            </div>
          </div>
          <input type="hidden" name="nama" value="${esc(item.nama)}">
          <div class="flex justify-end">
            <button type="submit" class="touch-target min-h-[44px] px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold transition">
              Simpan Koordinat ke Peta
            </button>
          </div>
        </form>
      `)
      .join('');

    listEl.querySelectorAll('.unmapped-coord-form').forEach((form) => {
      form.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        const fd = new FormData(form);
        const kode = String(fd.get('kode') || '').trim().toUpperCase();
        const nama = cleanBandaraDisplay(String(fd.get('nama') || ''));
        const lat = parseCoord(fd.get('lat'));
        const lng = parseCoord(fd.get('lng'));
        const provinsi = String(fd.get('provinsi') || '').trim();

        if (!kode || !isValidIndonesiaCoord(lat, lng)) {
          if (typeof window.showToast === 'function') {
            window.showToast('Masukkan kode IATA valid serta Latitude (-13.5 s.d. 9.5) dan Longitude (91.5 s.d. 145.0).', 'error');
          }
          return;
        }

        const btn = form.querySelector('button[type="submit"]');
        if (btn) {
          btn.disabled = true;
          btn.textContent = 'Menyimpan...';
        }

        try {
          if (typeof window.saveAirportCoordsToBackend === 'function') {
            await window.saveAirportCoordsToBackend({ kode, nama, lat, lng, provinsi });
          }
          renderAirportMarkers();
          openUnmappedCoordsModal();
        } finally {
          if (btn) {
            btn.disabled = false;
            btn.textContent = 'Simpan Koordinat ke Peta';
          }
        }
      });
    });
  }

  modal.classList.remove('hidden');
}

export function closeUnmappedCoordsModal() {
  const modal = document.getElementById('unmappedCoordsModal');
  if (modal) modal.classList.add('hidden');
}

export function getAirportProfiles() {
  return lastAggregatedState.airportProfiles || {};
}

window.AirportMapController = {
  INDONESIA_AIRPORTS_DICT,
  MAP_MODULE_META,
  resolveAirportKey,
  getAirportProfiles,
  refreshAirportMap,
  invalidateAirportMapSize,
  renderAirportMarkers,
  selectAirportOnMap,
  closeAirportDrawer,
  setDrawerTab,
  setDrawerLosSubFilter,
  handleMapSearchInput,
  resetIndonesiaMapView,
  setMapStatusFilter,
  setMapShowEmptyAirports,
  handleDrawerPTSearch,
  openUnmappedCoordsModal,
  closeUnmappedCoordsModal,
};
