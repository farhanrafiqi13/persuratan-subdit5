/**
 * Pure domain logic for Portal Subdit 5 (Tahap 3)
 * - Exclusive Sidebar Accordion state transitions
 * - Unified Berkas Pending aggregation & category filtering
 * - Master Bandara DSP coverage comparison & pagination
 * - Dashboard Agenda Kegiatan date/period formatting
 */

import { INDONESIA_AIRPORTS_DICT, getValidDocUrl } from './airport-map-logic.js';

export const DEFAULT_SIDEBAR_ACCORDION_ROUTES = {
  konsesi: ['konsesi-ba', 'konsesi-nota', 'konsesi-historical'],
  tarif: ['tarif-bubu', 'tarif-blu', 'tarif-upbu'],
  los: ['los-ba'],
  dsp: ['dsp-asistensi', 'dsp-penerimaan', 'dsp-amandemen'],
  jaster: ['jaster-asistensi', 'ba-jaster', 'jaster-pengawasan'],
  ssbubu: ['ssbubu-ba', 'ssbubu-nota'],
  laporan: ['laporan-los', 'laporan-dsp', 'laporan-jaster'],
};

export const PENDING_CATEGORIES = [
  { id: 'all', label: 'Semua Pending' },
  { id: 'surat-keluar', label: 'Surat Keluar' },
  { id: 'ba-jaster', label: 'Jasa Terkait (BA Verifikasi Lapangan)' },
  { id: 'konsesi', label: 'Konsesi', underConstruction: true },
  { id: 'tarif', label: 'Tarif Jasa Kebandarudaraan', underConstruction: true },
  { id: 'los', label: 'Level of Service (Berita Acara LOS)', underConstruction: true },
  { id: 'dsp', label: 'Dokumen Standar Pelayanan', underConstruction: true },
  { id: 'ssbubu', label: 'SS BUBU', underConstruction: true },
];

/**
 * Single-state exclusive sidebar accordion reducer.
 * - toggle(groupKey): opens groupKey (closing any other), or closes it if already open.
 * - navigate(routeKey): keeps ONLY the parent group owning routeKey open; closes all if single-level menu.
 */
export function resolveNextAccordionGroup(
  currentGroup,
  actionType,
  targetKey,
  accordionsMap = DEFAULT_SIDEBAR_ACCORDION_ROUTES
) {
  if (actionType === 'toggle') {
    if (!targetKey || !Object.prototype.hasOwnProperty.call(accordionsMap, targetKey)) {
      return null;
    }
    return currentGroup === targetKey ? null : targetKey;
  }

  if (actionType === 'open') {
    if (!targetKey || !Object.prototype.hasOwnProperty.call(accordionsMap, targetKey)) {
      return null;
    }
    return targetKey;
  }

  if (actionType === 'close-all') {
    return null;
  }

  if (actionType === 'navigate') {
    for (const [groupKey, routes] of Object.entries(accordionsMap)) {
      const routeList = Array.isArray(routes) ? routes : (routes?.routes || []);
      if (routeList.includes(targetKey)) {
        return groupKey;
      }
    }
    return null;
  }

  return currentGroup ?? null;
}

export function classifySuratRowStatus(row, urlValidator = getValidDocUrl) {
  const linkND = urlValidator(row?.[7]);
  const linkSurat = urlValidator(row?.[8]);
  if (linkND && linkSurat) return 'lengkap';
  if (linkND && !linkSurat) return 'pending';
  if (!linkND && linkSurat) return 'pending-nd';
  return 'draft';
}

export function classifyBARowStatus(row, urlValidator = getValidDocUrl) {
  return urlValidator(row?.[5]) ? 'lengkap' : 'draft';
}

function parseTimestamp(rawDate) {
  if (!rawDate) return 0;
  const d = new Date(rawDate);
  return Number.isNaN(d.getTime()) ? 0 : d.getTime();
}

/**
 * Single source of truth for Berkas Pending counts & unified item list
 * across Sidebar, Footer, Dashboard, and Berkas Pending page.
 */
export function computePendingSummary(dataSurat = [], dataBA = [], urlValidator = getValidDocUrl) {
  let suratLengkap = 0;
  let suratPendingDir = 0;
  let suratKosongND = 0;
  let suratBelumAdaBerkas = 0;

  let baLengkap = 0;
  let baBelumAdaBerkas = 0;

  const items = [];

  (dataSurat || []).forEach((r) => {
    if (!r) return;
    const status = classifySuratRowStatus(r, urlValidator);
    if (status === 'lengkap') {
      suratLengkap += 1;
      return;
    }

    let missingLabel = 'Belum Ada Berkas (ND & Surat Direktur)';
    if (status === 'pending') {
      suratPendingDir += 1;
      missingLabel = 'Pending Surat Direktur (Belum Diunggah)';
    } else if (status === 'pending-nd') {
      suratKosongND += 1;
      missingLabel = 'Kosong ND Kasubdit (Belum Diunggah)';
    } else {
      suratBelumAdaBerkas += 1;
    }

    items.push({
      id: `surat-${r[0]}`,
      category: 'surat-keluar',
      type: 'surat',
      moduleBadge: 'Surat Keluar',
      noUrut: String(r[0] ?? ''),
      rowNum: parseInt(r[0], 10) || 0,
      ts: parseTimestamp(r[1]),
      date: r[1] || '',
      nomor: String(r[2] || '-'),
      title: String(r[3] || '-'),
      subtitle: String(r[6] || ''),
      statusKey: status,
      missingLabel,
    });
  });

  (dataBA || []).forEach((r) => {
    if (!r || !(r[2] || r[3] || r[4])) return;
    const status = classifyBARowStatus(r, urlValidator);
    if (status === 'lengkap') {
      baLengkap += 1;
      return;
    }

    baBelumAdaBerkas += 1;
    items.push({
      id: `ba-${r[0]}`,
      category: 'ba-jaster',
      type: 'ba',
      moduleBadge: 'Jasa Terkait • Verifikasi Lapangan',
      noUrut: String(r[0] ?? ''),
      rowNum: parseInt(r[0], 10) || 0,
      ts: parseTimestamp(r[1]),
      date: r[1] || '',
      nomor: String(r[2] || '-'),
      title: String(r[3] || '-'),
      subtitle: String(r[4] || ''),
      statusKey: 'draft',
      missingLabel: 'Belum Ada Berkas (PDF BA Verifikasi Lapangan)',
    });
  });

  items.sort((a, b) => (b.ts - a.ts) || (b.rowNum - a.rowNum));

  const suratPendingTotal = suratPendingDir + suratKosongND + suratBelumAdaBerkas;
  const totalPending = suratPendingTotal + baBelumAdaBerkas;

  const categoryCounts = {
    all: totalPending,
    'surat-keluar': suratPendingTotal,
    'ba-jaster': baBelumAdaBerkas,
    konsesi: 0,
    tarif: 0,
    los: 0,
    dsp: 0,
    ssbubu: 0,
  };

  return {
    totalPending,
    suratLengkap,
    suratPendingTotal,
    suratPendingDir,
    suratKosongND,
    suratBelumAdaBerkas,
    baLengkap,
    baBelumAdaBerkas,
    categoryCounts,
    items,
  };
}

export function filterPendingItems(items = [], { category = 'all', query = '' } = {}) {
  const q = String(query || '').trim().toLowerCase();
  return (items || []).filter((item) => {
    if (category && category !== 'all' && item.category !== category) {
      return false;
    }
    if (!q) return true;
    return (
      String(item.nomor || '').toLowerCase().includes(q) ||
      String(item.title || '').toLowerCase().includes(q) ||
      String(item.subtitle || '').toLowerCase().includes(q) ||
      String(item.moduleBadge || '').toLowerCase().includes(q) ||
      String(item.missingLabel || '').toLowerCase().includes(q)
    );
  });
}

function cleanAirportNameSimple(nama) {
  if (!nama) return '';
  let str = String(nama).trim();
  str = str.replace(/\s*[\(\[][A-Z0-9]{3,4}[\)\]]\s*/gi, ' ').trim();
  str = str.replace(/^[A-Z0-9]{3,4}\s*[-–:]\s*/i, '').trim();
  if (!str.toLowerCase().startsWith('bandar udara') && !str.toLowerCase().startsWith('bandara')) {
    str = 'Bandar Udara ' + str;
  } else if (str.toLowerCase().startsWith('bandara ')) {
    str = str.replace(/^bandara\s+/i, 'Bandar Udara ');
  }
  return str.trim();
}

/**
 * Builds DSP coverage comparison table rows directly from Master Bandara catalog.
 */
export function buildDspMasterComparison(
  masterBandara = [],
  fallbackDict = INDONESIA_AIRPORTS_DICT,
  dspRecords = []
) {
  const byCode = new Map();

  (fallbackDict || []).forEach((item) => {
    const kode = String(item?.kode || '').trim().toUpperCase();
    if (!kode) return;
    byCode.set(kode, {
      kode,
      nama: cleanAirportNameSimple(item.nama || `Bandar Udara ${kode}`),
      provinsi: String(item.provinsi || '').trim(),
    });
  });

  (masterBandara || []).forEach((item) => {
    const kode = String(item?.kode || '').trim().toUpperCase();
    if (!kode) return;
    const prev = byCode.get(kode);
    byCode.set(kode, {
      kode,
      nama: cleanAirportNameSimple(item.nama || prev?.nama || `Bandar Udara ${kode}`),
      provinsi: String(item.provinsi || prev?.provinsi || '').trim(),
    });
  });

  const dspByCode = new Map();
  (dspRecords || []).forEach((rec) => {
    const kode = String(rec?.kode || rec?.kodeBandara || '').trim().toUpperCase();
    if (kode) dspByCode.set(kode, rec);
  });

  const rows = Array.from(byCode.values())
    .sort((a, b) => a.kode.localeCompare(b.kode, 'id'))
    .map((airport) => {
      const dsp = dspByCode.get(airport.kode) || null;
      return {
        kode: airport.kode,
        nama: airport.nama,
        provinsi: airport.provinsi,
        hasDsp: Boolean(dsp),
        statusLabel: dsp ? 'Sudah Memiliki DSP' : 'Belum Ada Data DSP',
        nomorDokumen: dsp ? String(dsp.nomorDokumen || '-') : '-',
      };
    });

  const totalBandara = rows.length;
  const sudahDsp = rows.filter((r) => r.hasDsp).length;
  const belumDsp = totalBandara - sudahDsp;
  const persentaseCakupan = totalBandara > 0 ? Math.round((sudahDsp / totalBandara) * 100) : 0;

  return {
    summary: {
      totalBandara,
      sudahDsp,
      belumDsp,
      persentaseCakupan,
    },
    rows,
  };
}

export function formatAgendaDateIndonesia(date = new Date()) {
  const d = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  return d.toLocaleDateString('id-ID', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
}

export function paginateList(rows = [], page = 1, pageSize = 5) {
  const total = rows.length;
  if (total === 0) {
    return { pagedRows: [], currentPage: 1, totalPages: 1, startIdx: 0, endIdx: 0, total: 0 };
  }
  if (pageSize === 'all') {
    return { pagedRows: rows, currentPage: 1, totalPages: 1, startIdx: 1, endIdx: total, total };
  }
  const size = Math.max(1, parseInt(pageSize, 10) || 5);
  const totalPages = Math.max(1, Math.ceil(total / size));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const startZero = (safePage - 1) * size;
  const endZero = Math.min(startZero + size, total);
  return {
    pagedRows: rows.slice(startZero, endZero),
    currentPage: safePage,
    totalPages,
    startIdx: startZero + 1,
    endIdx: endZero,
    total,
  };
}

if (typeof window !== 'undefined') {
  window.PortalLogic = {
    DEFAULT_SIDEBAR_ACCORDION_ROUTES,
    PENDING_CATEGORIES,
    resolveNextAccordionGroup,
    classifySuratRowStatus,
    classifyBARowStatus,
    computePendingSummary,
    filterPendingItems,
    buildDspMasterComparison,
    formatAgendaDateIndonesia,
    paginateList,
  };
}
