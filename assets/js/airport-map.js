import {
  INDONESIA_MAP_CONFIG,
  INDONESIA_AIRPORTS_DICT,
  aggregateBAToAirports,
  isValidIndonesiaCoord,
  parseCoord,
  cleanBandaraDisplay,
} from './airport-map-logic.js';

let leafletMap = null;
let markersLayer = null;
let markerRegistry = new Map();
let activeAirportKey = null;
let lastAggregatedState = {
  mappedAirports: [],
  unmappedAirports: [],
  summary: { airportsWithBACount: 0, totalMarkersCount: 0, uniquePTCount: 0, totalBACount: 0, unmappedCount: 0 },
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
  const str = String(url || '').trim();
  return str.startsWith('http://') || str.startsWith('https://') ? encodeURI(str) : '';
}

function fmtDate(val) {
  if (typeof window.formatDate === 'function') return window.formatDate(val);
  return String(val || '-');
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

function createMarkerIcon(airport, isSelected) {
  const colorMap = {
    lengkap: '#1d4ed8', // Biru Kedinasan (WCAG AA 6.7:1 with white)
    pending: '#b45309', // Amber Gelap (WCAG AA 5.02:1 with white)
    empty: '#64748b',   // Slate Netral (WCAG AA 4.76:1 with white)
  };
  const bg = colorMap[airport.markerStatus] || '#64748b';
  const size = airport.totalPT >= 10 ? 38 : airport.totalPT > 0 ? 32 : 24;
  const label = airport.totalPT > 0 ? String(airport.totalPT) : '0';
  const ringStyle = isSelected
    ? 'box-shadow: 0 0 0 4px rgba(15, 23, 42, 0.25), 0 4px 12px rgba(15, 23, 42, 0.3); transform: scale(1.14);'
    : 'box-shadow: 0 2px 6px rgba(15, 23, 42, 0.25);';

  return window.L.divIcon({
    className: 'airport-map-marker-wrapper',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    html: `<div class="airport-marker-pin" style="width:${size}px;height:${size}px;background:${bg};color:#ffffff;border:2px solid #ffffff;border-radius:9999px;display:flex;align-items:center;justify-content:center;font-family:'JetBrains Mono',monospace;font-feature-settings:'tnum' 1,'zero' 1;font-size:${size >= 38 ? '12px' : size >= 32 ? '11px' : '10px'};font-weight:700;transition:transform 150ms ease,box-shadow 150ms ease;${ringStyle}" aria-label="${esc(airport.kode || airport.nama)}">${esc(label)}</div>`,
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

  // Primary basemap: OpenStreetMap (API-key-free, reliable worldwide) with institutional subtle desaturation in CSS
  // Fallback basemap: Esri World Light Gray Canvas (API-key-free)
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
    // Clicking blank map canvas closes search suggestion dropdown
    hideMapSearchDropdown();
  });

  return true;
}

function getActiveBASourceRows() {
  // Respect active date filters from BA tab while letting map status filter control lengkap/pending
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

export function renderAirportMarkers() {
  if (!ensureLeafletInitialized()) return;

  const baRows = getActiveBASourceRows();
  const masterList = getMasterBandaraList();
  lastAggregatedState = aggregateBAToAirports(baRows, masterList, {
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
      title: `${airport.kode ? `[${airport.kode}] ` : ''}${airport.nama}`,
      keyboard: true,
      zIndexOffset: isSelected ? 1000 : airport.totalPT * 10,
    });

    const tooltipHtml = `
      <div class="font-sans text-xs leading-snug">
        <div class="font-semibold text-slate-900">
          ${airport.kode ? `<span class="font-mono font-bold text-blue-800 mr-1">[${esc(airport.kode)}]</span>` : ''}${esc(airport.nama)}
        </div>
        <div class="font-mono font-data-tabular text-[11px] text-slate-600 mt-0.5">
          ${airport.totalPT} Badan Usaha &bull; ${airport.totalBA} Berita Acara
        </div>
      </div>
    `;

    marker.bindTooltip(tooltipHtml, {
      direction: 'top',
      offset: [0, -14],
      opacity: 0.98,
      className: 'airport-leaflet-tooltip',
    });

    marker.on('click', () => {
      selectAirportOnMap(airport.key, true);
    });

    marker.addTo(markersLayer);
    markerRegistry.set(airport.key, { marker, airport });
  });

  // If drawer is currently open, refresh its data live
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
    marker.setZIndexOffset(isSelected ? 1000 : airport.totalPT * 10);
  });
}

export function selectAirportOnMap(airportKey, shouldFly = true) {
  const entry = markerRegistry.get(airportKey);
  if (!entry) return;

  const { airport } = entry;
  activeAirportKey = airportKey;
  drawerSearchQuery = '';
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

function renderAirportDrawerContent(airport) {
  const headerNameEl = document.getElementById('drawerAirportName');
  const headerCodeEl = document.getElementById('drawerAirportCode');
  const headerCoordEl = document.getElementById('drawerAirportCoords');
  const headerProvEl = document.getElementById('drawerAirportProvinsi');
  const metricPTEl = document.getElementById('drawerMetricPT');
  const metricBAEl = document.getElementById('drawerMetricBA');
  const metricStatusEl = document.getElementById('drawerMetricStatus');
  const searchInput = document.getElementById('drawerPTSearchInput');

  if (headerNameEl) headerNameEl.textContent = airport.nama;
  if (headerCodeEl) headerCodeEl.textContent = airport.kode || 'N/A';
  if (headerCoordEl) {
    const latStr = typeof airport.lat === 'number' ? airport.lat.toFixed(5) : '-';
    const lngStr = typeof airport.lng === 'number' ? airport.lng.toFixed(5) : '-';
    headerCoordEl.textContent = `${latStr}, ${lngStr}`;
  }
  if (headerProvEl) {
    headerProvEl.textContent = airport.provinsi ? airport.provinsi : 'Indonesia';
  }
  if (metricPTEl) metricPTEl.textContent = String(airport.totalPT);
  if (metricBAEl) metricBAEl.textContent = String(airport.totalBA);
  if (metricStatusEl) {
    metricStatusEl.textContent = `${airport.lengkapBA} / ${airport.pendingBA}`;
  }
  if (searchInput && searchInput.value !== drawerSearchQuery) {
    searchInput.value = drawerSearchQuery;
  }

  // Bind footer action buttons with current airport context
  const btnAdd = document.getElementById('drawerBtnAddBA');
  const btnTable = document.getElementById('drawerBtnOpenTable');
  const btnPrint = document.getElementById('drawerBtnPrintReport');

  if (btnAdd) {
    btnAdd.onclick = () => {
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

  renderDrawerPTList(airport);
}

function renderDrawerPTList(airport) {
  const listEl = document.getElementById('drawerPTListContainer');
  if (!listEl) return;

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
    listEl.innerHTML = `
      <div class="rounded-xl border border-slate-200 bg-slate-50 p-6 text-center space-y-2">
        <div class="w-10 h-10 rounded-xl bg-white border border-slate-200 text-slate-500 mx-auto flex items-center justify-center">
          <i class="fa-solid fa-plane-circle-check text-sm"></i>
        </div>
        <p class="text-xs font-semibold text-slate-800">Belum Ada Berita Acara 2026</p>
        <p class="text-[11px] text-slate-600 leading-relaxed">
          Bandara ini terdaftar di Master Bandara, namun belum memiliki catatan BA Jasa Terkait pada periode filter aktif.
        </p>
      </div>
    `;
    return;
  }

  if (filteredPTs.length === 0) {
    listEl.innerHTML = `
      <div class="rounded-xl border border-slate-200 bg-slate-50 p-5 text-center text-xs text-slate-600 font-medium">
        Tidak ditemukan badan usaha yang cocok dengan kata kunci "${esc(drawerSearchQuery)}".
      </div>
    `;
    return;
  }

  listEl.innerHTML = filteredPTs
    .map((pt, idx) => {
      const baCardsHtml = pt.riwayatBA
        .map((ba) => {
          const pdfUrl = safeUrl(ba.fileUrl);
          const isLengkap = Boolean(pdfUrl);
          const statusBadge = isLengkap
            ? '<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200"><span class="w-1.5 h-1.5 rounded-full bg-emerald-600"></span>Lengkap</span>'
            : '<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-amber-50 text-amber-900 border border-amber-200"><span class="w-1.5 h-1.5 rounded-full bg-amber-700"></span>Belum Ada Berkas</span>';

          const openPdfBtn = isLengkap
            ? `<a href="${pdfUrl}" target="_blank" rel="noopener noreferrer" class="touch-target min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"><i class="fa-solid fa-file-pdf text-[11px]"></i><span>Buka PDF</span></a>`
            : '';

          return `
            <div class="rounded-xl border border-slate-200/90 bg-slate-50/70 p-3 space-y-2.5">
              <div class="flex items-start justify-between gap-2">
                <div class="min-w-0">
                  <div class="font-mono font-data-tabular tabular-nums text-xs font-semibold text-slate-900 break-all">${esc(ba.nomorBA)}</div>
                  <div class="font-mono font-data-tabular tabular-nums text-[11px] text-slate-600 mt-0.5">${fmtDate(ba.tanggal)}</div>
                </div>
                <div class="shrink-0">${statusBadge}</div>
              </div>
              <div class="text-xs text-slate-700 bg-white rounded-lg border border-slate-200/70 px-2.5 py-2">
                <div class="text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1">Tim PIC Pemeriksa</div>
                <div class="space-y-0.5 text-slate-800">${fmtPicListHtml(ba.picList)}</div>
              </div>
              <div class="flex flex-wrap items-center gap-2 pt-0.5">
                ${openPdfBtn}
                <button type="button" onclick="openEditBAModal('${esc(ba.noUrut)}')"
                        class="touch-target min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900">
                  <i class="fa-solid fa-pen-to-square text-[11px] text-slate-600"></i>
                  <span>Kelola / Upload</span>
                </button>
              </div>
            </div>
          `;
        })
        .join('');

      return `
        <article class="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div class="px-3.5 py-2.5 bg-slate-50/90 border-b border-slate-200/80 flex items-center justify-between gap-2">
            <div class="flex items-center gap-2 min-w-0">
              <span class="font-mono font-data-tabular tabular-nums text-[11px] font-bold text-slate-600 bg-white border border-slate-200 px-1.5 py-0.5 rounded shrink-0">${idx + 1}</span>
              <h4 class="font-sans text-xs sm:text-sm font-semibold text-slate-900 leading-snug break-words">${esc(pt.namaPT)}</h4>
            </div>
            <span class="font-mono font-data-tabular tabular-nums text-[11px] font-semibold text-slate-700 bg-white border border-slate-200 px-2 py-0.5 rounded-md whitespace-nowrap shrink-0">${pt.jumlahBA} BA</span>
          </div>
          <div class="p-3 space-y-2.5">
            ${baCardsHtml}
          </div>
        </article>
      `;
    })
    .join('');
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
          <div class="text-xs font-semibold text-slate-900 truncate">
            ${airport.kode ? `<span class="font-mono text-blue-800 mr-1.5">[${esc(airport.kode)}]</span>` : ''}${esc(airport.nama)}
          </div>
          ${matchedPT ? `<div class="text-[11px] text-slate-600 truncate mt-0.5">PT cocok: ${esc(matchedPT)}</div>` : ''}
        </div>
        <span class="font-mono font-data-tabular tabular-nums text-[11px] font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-800 shrink-0">${airport.totalPT} PT</span>
      </button>
    `)
    .join('');

  dropdown.querySelectorAll('.map-search-result-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.getAttribute('data-airport-key');
      const input = document.getElementById('mapSearchInput');
      const entry = markerRegistry.get(key);
      if (input && entry) {
        input.value = entry.airport.kode ? `${entry.airport.kode} — ${entry.airport.nama}` : entry.airport.nama;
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
    renderDrawerPTList(current);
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
              <div class="text-xs font-semibold text-slate-900 truncate">${esc(item.nama)}</div>
              <div class="text-[11px] font-mono text-slate-600">${item.totalPT} PT &bull; ${item.totalBA} BA</div>
            </div>
            <span class="font-mono text-[11px] font-semibold px-2 py-0.5 rounded bg-amber-100 text-amber-900 shrink-0">${esc(item.kode || 'KODE?')}</span>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-4 gap-2">
            <div>
              <label class="block text-[10px] font-semibold uppercase text-slate-600 mb-1">Kode IATA *</label>
              <input type="text" name="kode" maxlength="4" required value="${esc(item.kode)}" placeholder="MIS"
                     class="touch-target min-h-[44px] w-full text-xs font-mono font-bold uppercase border border-slate-300 rounded-lg px-2.5 py-2 bg-white focus:ring-2 focus:ring-blue-700 outline-none">
            </div>
            <div>
              <label class="block text-[10px] font-semibold uppercase text-slate-600 mb-1">Latitude *</label>
              <input type="text" name="lat" required placeholder="-6.125556"
                     class="touch-target min-h-[44px] w-full text-xs font-mono border border-slate-300 rounded-lg px-2.5 py-2 bg-white focus:ring-2 focus:ring-blue-700 outline-none">
            </div>
            <div>
              <label class="block text-[10px] font-semibold uppercase text-slate-600 mb-1">Longitude *</label>
              <input type="text" name="lng" required placeholder="106.655833"
                     class="touch-target min-h-[44px] w-full text-xs font-mono border border-slate-300 rounded-lg px-2.5 py-2 bg-white focus:ring-2 focus:ring-blue-700 outline-none">
            </div>
            <div>
              <label class="block text-[10px] font-semibold uppercase text-slate-600 mb-1">Provinsi</label>
              <input type="text" name="provinsi" placeholder="Provinsi"
                     class="touch-target min-h-[44px] w-full text-xs border border-slate-300 rounded-lg px-2.5 py-2 bg-white focus:ring-2 focus:ring-blue-700 outline-none">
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

// Expose global bridge for inline handlers in index.html
window.AirportMapController = {
  INDONESIA_AIRPORTS_DICT,
  refreshAirportMap,
  invalidateAirportMapSize,
  renderAirportMarkers,
  selectAirportOnMap,
  closeAirportDrawer,
  handleMapSearchInput,
  resetIndonesiaMapView,
  setMapStatusFilter,
  setMapShowEmptyAirports,
  handleDrawerPTSearch,
  openUnmappedCoordsModal,
  closeUnmappedCoordsModal,
};
