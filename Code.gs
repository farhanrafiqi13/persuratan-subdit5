/**
 * Google Apps Script Backend — Portal Persuratan & BA Subdit 5 (2026)
 * Subdirektorat Sistem Penyelenggaraan dan Pengusahaan Bandar Udara
 * Direktorat Bandar Udara, Direktorat Jenderal Perhubungan Udara, Kementerian Perhubungan RI
 *
 * Skema Kolom Aktual:
 * 1. Surat Keluar 2026 (Header Baris 4, Data mulai Baris 5, Kolom A:K = 11 kolom)
 *    A: No | B: Tanggal | C: Nomor Surat | D: Perihal | E: Dari | F: Kepada
 *    G: Keterangan/Konseptor | H: Link ND Kasubdit | I: Link Surat Direktur
 *    J: Link Surat Dirjen | K: Link Acc Hukum
 * 2. BA DOC Jasa Terkait 2026 (Header Baris 4, Data mulai Baris 5, Kolom A:G = 7 kolom)
 *    A: No. | B: Tanggal | C: Nomor Berita Acara | D: Nama PT
 *    E: Cabang (Bandara) | F: Dokumen | G: PIC
 * 3. Master Bandara (Header Baris 1, Data mulai Baris 2, Kolom A:E = 5 kolom)
 *    A: Kode IATA | B: Nama Bandara | C: Latitude | D: Longitude | E: Provinsi / Wilayah
 */

// Konfigurasi Isolasi Database Autentikasi (Spreadsheet Pribadi Terpisah dari Spreadsheet Kantor)
// Prioritas: Script Properties ("AUTH_SPREADSHEET_ID") -> fallback konstanta di bawah ini.
const AUTH_SPREADSHEET_ID = 'ISI_ID_SPREADSHEET_PRIBADI_DI_SINI';
const AUTH_SPREADSHEET_PLACEHOLDER = 'ISI_ID_SPREADSHEET_PRIBADI_DI_SINI';

const DEFAULT_YEAR = '2026';
const SHEET_SURAT_KELUAR = 'Surat Keluar 2026';
const SHEET_BA_JASA = 'BA DOC Jasa Terkait 2026';
const SHEET_MASTER_BANDARA = 'Master Bandara';
const SHEET_MASTER_USER = 'Master User';
const SHEET_ACTIVITY_LOG = 'Log Aktivitas';
const SHEET_BUBU_ACCESS = 'Akses Tarif BUBU';
const SHEET_AGENDA_NOTIF = 'Notifikasi Agenda';

// Konfigurasi Multi-Spreadsheet Terpusat (prioritas Script Properties, fallback ID default)
const DATA_SOURCE_DEFAULTS = {
  dsp: { propKey: 'SS_DSP_ID', fallbackId: '1m6V4FQkq_VB-LVY3yhF-ynnEqhDtyOmZyMT50PJfbmE' },
  agenda: { propKey: 'SS_AGENDA_ID', fallbackId: '1zVumk-UiR2qvYj7fso48Mz98YEIvsdOO4fhTomKmi2I' },
  ba_asistensi_dsp: { propKey: 'SHEET_ID_BA_ASISTENSI_DSP', fallbackId: '' },
  tarif: { propKey: 'SHEET_ID_TARIF', fallbackId: '' }
};

/**
 * MODULE_REGISTRY — Registri terpusat seluruh modul aktif & slot modul masa depan.
 * Seluruh modul membaca TTL, sumber Spreadsheet, dan namespace cache dari registri ini
 * agar modul baru (Tarif, LOS, Konsesi, Pengawasan, SS BUBU, BA Asistensi) cukup didaftarkan
 * tanpa menulis ulang logika SheetsEngine_ maupun CacheManager_.
 *
 * CATATAN KEAMANAN: DB_Auth_Subdit5 (login, sesi, Tarif BUBU 24 jam, Log Aktivitas) dan
 * getNotifications TIDAK PERNAH didaftarkan ke CacheManager_ dan selalu dibaca real-time.
 */
const MODULE_REGISTRY = {
  // ---- Modul Aktif (TTL 6 jam = 21600 detik, batas maksimum CacheService) ----
  surat_keluar: {
    key: 'surat_keluar',
    label: 'Surat Keluar',
    enabled: true,
    spreadsheetSource: 'operational',
    propKey: '',
    fallbackId: '',
    ttlSeconds: 21600,
    cacheTtl: 21600,
    cachePrefix: 'surat_keluar'
  },
  agenda: {
    key: 'agenda',
    label: 'Agenda Kegiatan',
    enabled: true,
    spreadsheetSource: 'agenda',
    propKey: 'SS_AGENDA_ID',
    fallbackId: '1zVumk-UiR2qvYj7fso48Mz98YEIvsdOO4fhTomKmi2I',
    ttlSeconds: 21600,
    cacheTtl: 21600,
    cachePrefix: 'agenda'
  },
  dsp: {
    key: 'dsp',
    label: 'Dokumen Standar Pelayanan',
    enabled: true,
    spreadsheetSource: 'dsp',
    propKey: 'SS_DSP_ID',
    fallbackId: '1m6V4FQkq_VB-LVY3yhF-ynnEqhDtyOmZyMT50PJfbmE',
    ttlSeconds: 21600,
    cacheTtl: 21600,
    cachePrefix: 'dsp'
  },
  ba_jaster: {
    key: 'ba_jaster',
    label: 'BA Verifikasi Lapangan Jasa Terkait',
    enabled: true,
    spreadsheetSource: 'operational',
    propKey: '',
    fallbackId: '',
    ttlSeconds: 21600,
    cacheTtl: 21600,
    cachePrefix: 'ba_jaster'
  },
  master_bandara: {
    key: 'master_bandara',
    label: 'Master Bandara',
    enabled: true,
    spreadsheetSource: 'operational',
    propKey: '',
    fallbackId: '',
    ttlSeconds: 21600,
    cacheTtl: 21600,
    cachePrefix: 'master_bandara'
  },
  dashboard_summary: {
    key: 'dashboard_summary',
    label: 'Ringkasan Dashboard',
    enabled: true,
    spreadsheetSource: 'operational',
    propKey: '',
    fallbackId: '',
    ttlSeconds: 21600,
    cacheTtl: 21600,
    cachePrefix: 'dashboard_summary'
  },
  tarif: {
    key: 'tarif',
    label: 'Tarif Jasa Kebandarudaraan',
    enabled: true,
    spreadsheetSource: 'tarif',
    propKey: 'SHEET_ID_TARIF',
    fallbackId: '',
    ttlSeconds: 21600,
    cacheTtl: 21600,
    cachePrefix: 'tarif'
  },
  ba_asistensi_dsp: {
    key: 'ba_asistensi_dsp',
    label: 'BA Asistensi DSP',
    enabled: true,
    spreadsheetSource: 'ba_asistensi_dsp',
    propKey: 'SHEET_ID_BA_ASISTENSI_DSP',
    fallbackId: '',
    ttlSeconds: 21600,
    cacheTtl: 21600,
    cachePrefix: 'ba_asistensi_dsp'
  },
  // ---- Slot Modul Masa Depan (siap diaktifkan dengan set enabled: true + isi Script Property) ----
  los: {
    key: 'los',
    label: 'Level of Service (LOS)',
    enabled: false,
    spreadsheetSource: 'los',
    propKey: 'SHEET_ID_LOS',
    fallbackId: '',
    ttlSeconds: 21600,
    cacheTtl: 21600,
    cachePrefix: 'los'
  },
  konsesi: {
    key: 'konsesi',
    label: 'Konsesi dan Kerjasama',
    enabled: false,
    spreadsheetSource: 'konsesi',
    propKey: 'SHEET_ID_KONSESI',
    fallbackId: '',
    ttlSeconds: 21600,
    cacheTtl: 21600,
    cachePrefix: 'konsesi'
  },
  pengawasan: {
    key: 'pengawasan',
    label: 'Jasa Terkait - Pengawasan',
    enabled: false,
    spreadsheetSource: 'pengawasan',
    propKey: 'SHEET_ID_PENGAWASAN',
    fallbackId: '',
    ttlSeconds: 21600,
    cacheTtl: 21600,
    cachePrefix: 'pengawasan'
  },
  ss_bubu: {
    key: 'ss_bubu',
    label: 'SS BUBU',
    enabled: false,
    spreadsheetSource: 'ss_bubu',
    propKey: 'SHEET_ID_SS_BUBU',
    fallbackId: '',
    ttlSeconds: 21600,
    cacheTtl: 21600,
    cachePrefix: 'ss_bubu'
  },
  ba_asistensi_jaster: {
    key: 'ba_asistensi_jaster',
    label: 'BA Asistensi Jasa Terkait',
    enabled: false,
    spreadsheetSource: 'ba_asistensi_jaster',
    propKey: 'SHEET_ID_BA_ASISTENSI_JASTER',
    fallbackId: '',
    ttlSeconds: 21600,
    cacheTtl: 21600,
    cachePrefix: 'ba_asistensi_jaster'
  }
};

function getModuleConfig_(moduleKey) {
  const key = String(moduleKey || '').trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(MODULE_REGISTRY, key) ? MODULE_REGISTRY[key] : null;
}

function resolveSpreadsheetIdForModule_(moduleKey, ssOptional) {
  if (ssOptional && typeof ssOptional.getId === 'function') {
    const idFromObj = String(ssOptional.getId() || '').trim();
    if (idFromObj) return idFromObj;
  }
  const cfg = getModuleConfig_(moduleKey);
  if (cfg && cfg.spreadsheetSource && cfg.spreadsheetSource !== 'operational') {
    let propId = '';
    try {
      if (cfg.propKey && typeof PropertiesService !== 'undefined' && typeof PropertiesService.getScriptProperties === 'function') {
        propId = String(PropertiesService.getScriptProperties().getProperty(cfg.propKey) || '').trim();
      }
    } catch (e) {
      // Abaikan dan gunakan fallback
    }
    if (propId) return propId;
    if (cfg.fallbackId) return String(cfg.fallbackId).trim();
  }
  const opSs = getOperationalSpreadsheet();
  return opSs && typeof opSs.getId === 'function' ? String(opSs.getId() || '').trim() : '';
}

function isForceRefreshFlag_(params) {
  if (!params || typeof params !== 'object') return false;
  const raw = params.forceRefresh;
  if (raw === true || raw === 1) return true;
  const str = String(raw || '').trim().toLowerCase();
  return str === 'true' || str === '1' || str === 'yes';
}

/**
 * LAYER 1: SheetsEngine_ — Mesin Pembacaan Data Universal berbasis Sheets API v4 (batchGet)
 * dengan retry 1x saat rate limit (429)/error transien dan fallback otomatis ke SpreadsheetApp.
 * Khusus jalur BACA (read path); jalur TULIS (create/update/delete) tetap menggunakan
 * SpreadsheetApp + LockService.
 */
const SheetsEngine_ = (function () {
  let _lastEngine = 'spreadsheet_app';

  function hasSheetsApi_() {
    return (
      typeof Sheets !== 'undefined' &&
      Sheets !== null &&
      Sheets.Spreadsheets &&
      typeof Sheets.Spreadsheets.get === 'function' &&
      Sheets.Spreadsheets.Values &&
      typeof Sheets.Spreadsheets.Values.batchGet === 'function'
    );
  }

  function hasSheetsValuesGet_() {
    return (
      typeof Sheets !== 'undefined' &&
      Sheets !== null &&
      Sheets.Spreadsheets &&
      Sheets.Spreadsheets.Values &&
      typeof Sheets.Spreadsheets.Values.get === 'function'
    );
  }

  function escapeSheetName_(name) {
    return "'" + String(name || '').replace(/'/g, "''") + "'";
  }

  function sleepMs_(ms) {
    try {
      if (typeof Utilities !== 'undefined' && typeof Utilities.sleep === 'function') {
        Utilities.sleep(ms);
      }
    } catch (e) {
      // Abaikan pada lingkungan tanpa Utilities.sleep
    }
  }

  function isTransientError_(err) {
    const msg = String(err && err.message ? err.message : err || '').toUpperCase();
    return (
      msg.indexOf('429') !== -1 ||
      msg.indexOf('500') !== -1 ||
      msg.indexOf('502') !== -1 ||
      msg.indexOf('503') !== -1 ||
      msg.indexOf('504') !== -1 ||
      msg.indexOf('RATE') !== -1 ||
      msg.indexOf('QUOTA') !== -1 ||
      msg.indexOf('RESOURCE_EXHAUSTED') !== -1 ||
      msg.indexOf('UNAVAILABLE') !== -1 ||
      msg.indexOf('INTERNAL') !== -1 ||
      msg.indexOf('TIMED OUT') !== -1 ||
      msg.indexOf('TRANSIENT') !== -1
    );
  }

  function callWithRetry_(fn) {
    try {
      return fn();
    } catch (firstErr) {
      if (isTransientError_(firstErr)) {
        sleepMs_(800);
        return fn();
      }
      throw firstErr;
    }
  }

  function resolveFallbackSpreadsheet_(spreadsheetId, ssOptional) {
    if (ssOptional && typeof ssOptional.getSheets === 'function') {
      const optId = typeof ssOptional.getId === 'function' ? String(ssOptional.getId() || '').trim() : '';
      if (!spreadsheetId || !optId || optId === String(spreadsheetId).trim()) {
        return ssOptional;
      }
    }
    const targetId = String(spreadsheetId || '').trim();
    const activeSs = getOperationalSpreadsheet();
    const activeId = activeSs && typeof activeSs.getId === 'function' ? String(activeSs.getId() || '').trim() : '';
    if (!targetId || (activeId && targetId === activeId)) {
      return activeSs;
    }
    return SpreadsheetApp.openById(targetId);
  }

  function listSheetTitlesDetailed(spreadsheetId, ssOptional) {
    const started = Date.now();
    const targetId = String(spreadsheetId || '').trim();
    if (targetId && hasSheetsApi_()) {
      try {
        const meta = callWithRetry_(function () {
          return Sheets.Spreadsheets.get(targetId, { fields: 'sheets.properties.title' });
        });
        const sheetsArr = meta && Array.isArray(meta.sheets) ? meta.sheets : [];
        const titles = [];
        for (let i = 0; i < sheetsArr.length; i++) {
          const title = sheetsArr[i] && sheetsArr[i].properties ? String(sheetsArr[i].properties.title || '') : '';
          if (title.trim()) titles.push(title);
        }
        _lastEngine = 'sheets_api';
        return {
          titles: titles,
          engine: 'sheets_api',
          durationMs: Date.now() - started
        };
      } catch (apiErr) {
        Logger.log('[SheetsEngine_.listSheetTitles] Fallback ke SpreadsheetApp: ' + (apiErr && apiErr.message ? apiErr.message : String(apiErr)));
      }
    }

    const ss = resolveFallbackSpreadsheet_(targetId, ssOptional);
    const sheets = ss && typeof ss.getSheets === 'function' ? ss.getSheets() : [];
    const fallbackTitles = [];
    for (let i = 0; i < sheets.length; i++) {
      const nm = typeof sheets[i].getName === 'function' ? String(sheets[i].getName() || '') : '';
      if (nm.trim()) fallbackTitles.push(nm);
    }
    _lastEngine = 'spreadsheet_app';
    return {
      titles: fallbackTitles,
      engine: 'spreadsheet_app',
      durationMs: Date.now() - started
    };
  }

  function listSheetTitles(spreadsheetId, ssOptional) {
    return listSheetTitlesDetailed(spreadsheetId, ssOptional).titles;
  }

  function readSingleSheetFallback_(sheet) {
    if (!sheet) return [];
    const lastRow = typeof sheet.getLastRow === 'function' ? sheet.getLastRow() : 0;
    const lastCol = typeof sheet.getLastColumn === 'function' ? sheet.getLastColumn() : 0;
    if (lastRow < 1 || lastCol < 1) return [];
    const rng = sheet.getRange(1, 1, lastRow, lastCol);
    if (typeof rng.getDisplayValues === 'function') {
      return rng.getDisplayValues();
    }
    return rng.getValues();
  }

  function batchReadTabsDetailed(spreadsheetId, tabNames, ssOptional) {
    const started = Date.now();
    const cleanNames = [];
    const seen = {};
    const inputList = Array.isArray(tabNames) ? tabNames : [];
    for (let i = 0; i < inputList.length; i++) {
      const nm = String(inputList[i] || '');
      if (nm.trim() && !seen[nm]) {
        seen[nm] = true;
        cleanNames.push(nm);
      }
    }

    const resultMap = {};
    for (let i = 0; i < cleanNames.length; i++) {
      resultMap[cleanNames[i]] = [];
    }
    if (cleanNames.length === 0) {
      return {
        data: resultMap,
        engine: hasSheetsApi_() ? 'sheets_api' : 'spreadsheet_app',
        durationMs: Date.now() - started
      };
    }

    const targetId = String(spreadsheetId || '').trim();
    if (targetId && hasSheetsApi_()) {
      try {
        const escapedRanges = cleanNames.map(escapeSheetName_);
        const res = callWithRetry_(function () {
          return Sheets.Spreadsheets.Values.batchGet(targetId, {
            ranges: escapedRanges,
            valueRenderOption: 'FORMATTED_VALUE'
          });
        });
        const valueRanges = res && Array.isArray(res.valueRanges) ? res.valueRanges : [];
        for (let i = 0; i < cleanNames.length; i++) {
          const vr = valueRanges[i];
          resultMap[cleanNames[i]] = vr && Array.isArray(vr.values) ? vr.values : [];
        }
        _lastEngine = 'sheets_api';
        return {
          data: resultMap,
          engine: 'sheets_api',
          durationMs: Date.now() - started
        };
      } catch (apiErr) {
        Logger.log('[SheetsEngine_.batchReadTabs] Fallback ke SpreadsheetApp: ' + (apiErr && apiErr.message ? apiErr.message : String(apiErr)));
      }
    }

    const ss = resolveFallbackSpreadsheet_(targetId, ssOptional);
    for (let i = 0; i < cleanNames.length; i++) {
      const nm = cleanNames[i];
      const sh = ss && typeof ss.getSheetByName === 'function' ? ss.getSheetByName(nm) : null;
      resultMap[nm] = readSingleSheetFallback_(sh);
    }
    _lastEngine = 'spreadsheet_app';
    return {
      data: resultMap,
      engine: 'spreadsheet_app',
      durationMs: Date.now() - started
    };
  }

  function batchReadTabs(spreadsheetId, tabNames, ssOptional) {
    return batchReadTabsDetailed(spreadsheetId, tabNames, ssOptional).data;
  }

  function getSheetMergesDetailed(spreadsheetId, tabNames, ssOptional) {
    const started = Date.now();
    const cleanNames = [];
    const seen = {};
    const inputList = Array.isArray(tabNames) ? tabNames : [];
    for (let i = 0; i < inputList.length; i++) {
      const nm = String(inputList[i] || '');
      if (nm.trim() && !seen[nm]) {
        seen[nm] = true;
        cleanNames.push(nm);
      }
    }

    const resultMap = {};
    for (let i = 0; i < cleanNames.length; i++) {
      resultMap[cleanNames[i]] = [];
    }
    if (cleanNames.length === 0) {
      return {
        data: resultMap,
        engine: hasSheetsApi_() ? 'sheets_api' : 'spreadsheet_app',
        durationMs: Date.now() - started
      };
    }

    const targetId = String(spreadsheetId || '').trim();
    if (targetId && hasSheetsApi_()) {
      try {
        const meta = callWithRetry_(function () {
          return Sheets.Spreadsheets.get(targetId, { fields: 'sheets(properties.title,merges)' });
        });
        const sheetsArr = meta && Array.isArray(meta.sheets) ? meta.sheets : [];
        const byExact = {};
        const byLower = {};
        for (let i = 0; i < sheetsArr.length; i++) {
          const shMeta = sheetsArr[i];
          const title = shMeta && shMeta.properties ? String(shMeta.properties.title || '') : '';
          const merges = Array.isArray(shMeta && shMeta.merges) ? shMeta.merges : [];
          if (title) {
            byExact[title] = merges;
            byLower[title.trim().toLowerCase()] = merges;
          }
        }
        for (let i = 0; i < cleanNames.length; i++) {
          const nm = cleanNames[i];
          const rawMerges = byExact[nm] || byLower[nm.trim().toLowerCase()] || [];
          resultMap[nm] = rawMerges.map(function (m) {
            return {
              startRowIndex: Number(m.startRowIndex || 0),
              endRowIndex: Number(m.endRowIndex || 0),
              startColumnIndex: Number(m.startColumnIndex || 0),
              endColumnIndex: Number(m.endColumnIndex || 0)
            };
          });
        }
        _lastEngine = 'sheets_api';
        return {
          data: resultMap,
          engine: 'sheets_api',
          durationMs: Date.now() - started
        };
      } catch (apiErr) {
        Logger.log('[SheetsEngine_.getSheetMerges] Fallback ke SpreadsheetApp: ' + (apiErr && apiErr.message ? apiErr.message : String(apiErr)));
      }
    }

    const ss = resolveFallbackSpreadsheet_(targetId, ssOptional);
    for (let i = 0; i < cleanNames.length; i++) {
      const nm = cleanNames[i];
      const sh = ss && typeof ss.getSheetByName === 'function' ? ss.getSheetByName(nm) : null;
      const list = [];
      if (sh && typeof sh.getLastRow === 'function' && typeof sh.getLastColumn === 'function') {
        const lr = sh.getLastRow();
        const lc = sh.getLastColumn();
        if (lr > 0 && lc > 0) {
          const rng = typeof sh.getDataRange === 'function' ? sh.getDataRange() : sh.getRange(1, 1, lr, lc);
          if (rng && typeof rng.getMergedRanges === 'function') {
            const mergedRanges = rng.getMergedRanges() || [];
            for (let m = 0; m < mergedRanges.length; m++) {
              const mr = mergedRanges[m];
              if (!mr) continue;
              const startRow = typeof mr.getRow === 'function' ? Number(mr.getRow()) - 1 : 0;
              const endRow = typeof mr.getLastRow === 'function' ? Number(mr.getLastRow()) : startRow + 1;
              const startCol = typeof mr.getColumn === 'function' ? Number(mr.getColumn()) - 1 : 0;
              const endCol = typeof mr.getLastColumn === 'function' ? Number(mr.getLastColumn()) : startCol + 1;
              list.push({
                startRowIndex: startRow,
                endRowIndex: endRow,
                startColumnIndex: startCol,
                endColumnIndex: endCol
              });
            }
          }
        }
      }
      resultMap[nm] = list;
    }
    _lastEngine = 'spreadsheet_app';
    return {
      data: resultMap,
      engine: 'spreadsheet_app',
      durationMs: Date.now() - started
    };
  }

  function getSheetMerges(spreadsheetId, tabNames, ssOptional) {
    return getSheetMergesDetailed(spreadsheetId, tabNames, ssOptional).data;
  }

  function parseSheetAndRangeA1_(rangeA1) {
    const raw = String(rangeA1 || '').trim();
    const bangIdx = raw.lastIndexOf('!');
    let sheetPart = bangIdx !== -1 ? raw.slice(0, bangIdx).trim() : raw;
    const cellPart = bangIdx !== -1 ? raw.slice(bangIdx + 1).trim() : '';
    if (sheetPart.length >= 2 && sheetPart.charAt(0) === "'" && sheetPart.charAt(sheetPart.length - 1) === "'") {
      sheetPart = sheetPart.slice(1, -1).replace(/''/g, "'");
    }
    return { sheetName: sheetPart, cellRange: cellPart };
  }

  function readSingleRangeDetailed(spreadsheetId, rangeA1, ssOptional) {
    const started = Date.now();
    const targetId = String(spreadsheetId || '').trim();
    const cleanRange = String(rangeA1 || '').trim();
    if (!cleanRange) {
      return {
        values: [],
        engine: hasSheetsValuesGet_() ? 'sheets_api' : 'spreadsheet_app',
        durationMs: Date.now() - started,
        found: false
      };
    }

    if (targetId && hasSheetsValuesGet_()) {
      try {
        const res = callWithRetry_(function () {
          return Sheets.Spreadsheets.Values.get(targetId, cleanRange, {
            valueRenderOption: 'FORMATTED_VALUE'
          });
        });
        const vals = res && Array.isArray(res.values) ? res.values : [];
        _lastEngine = 'sheets_api';
        return {
          values: vals,
          engine: 'sheets_api',
          durationMs: Date.now() - started,
          found: true
        };
      } catch (apiErr) {
        Logger.log('[SheetsEngine_.readSingleRange] Fallback ke SpreadsheetApp (' + cleanRange + '): ' + (apiErr && apiErr.message ? apiErr.message : String(apiErr)));
      }
    }

    const ss = resolveFallbackSpreadsheet_(targetId, ssOptional);
    const parsed = parseSheetAndRangeA1_(cleanRange);
    const sh = ss && typeof ss.getSheetByName === 'function' ? ss.getSheetByName(parsed.sheetName) : null;
    if (!sh) {
      _lastEngine = 'spreadsheet_app';
      return {
        values: [],
        engine: 'spreadsheet_app',
        durationMs: Date.now() - started,
        found: false
      };
    }

    let vals = [];
    if (parsed.cellRange && typeof sh.getRange === 'function') {
      try {
        const lr = typeof sh.getLastRow === 'function' ? sh.getLastRow() : 0;
        const lc = typeof sh.getLastColumn === 'function' ? sh.getLastColumn() : 0;
        if (lr >= 1 && lc >= 1) {
          // Untuk range kolom penuh seperti A:I atau A1:G5, baca aman lewat getRange atau fallback full sheet
          const colRangeMatch = parsed.cellRange.match(/^([A-Z]+)(\d*):([A-Z]+)(\d*)$/i);
          if (colRangeMatch) {
            const colToNum = function (letters) {
              let n = 0;
              const up = letters.toUpperCase();
              for (let i = 0; i < up.length; i++) {
                n = n * 26 + (up.charCodeAt(i) - 64);
              }
              return n;
            };
            const c1 = colToNum(colRangeMatch[1]);
            const r1 = colRangeMatch[2] ? Math.max(1, parseInt(colRangeMatch[2], 10)) : 1;
            const c2 = Math.min(Math.max(colToNum(colRangeMatch[3]), c1), Math.max(lc, colToNum(colRangeMatch[3])));
            const r2 = colRangeMatch[4] ? Math.min(lr, parseInt(colRangeMatch[4], 10)) : lr;
            if (r2 >= r1 && c2 >= c1) {
              const rng = sh.getRange(r1, c1, r2 - r1 + 1, c2 - c1 + 1);
              vals = typeof rng.getDisplayValues === 'function' ? rng.getDisplayValues() : rng.getValues();
            }
          } else {
            vals = readSingleSheetFallback_(sh);
          }
        }
      } catch (rngErr) {
        vals = readSingleSheetFallback_(sh);
      }
    } else {
      vals = readSingleSheetFallback_(sh);
    }

    _lastEngine = 'spreadsheet_app';
    return {
      values: vals,
      engine: 'spreadsheet_app',
      durationMs: Date.now() - started,
      found: true
    };
  }

  function readSingleRange(spreadsheetId, rangeA1, ssOptional) {
    return readSingleRangeDetailed(spreadsheetId, rangeA1, ssOptional).values;
  }

  function getLastEngine() {
    return _lastEngine;
  }

  return {
    hasSheetsApi: hasSheetsApi_,
    hasSheetsValuesGet: hasSheetsValuesGet_,
    escapeSheetName: escapeSheetName_,
    listSheetTitles: listSheetTitles,
    listSheetTitlesDetailed: listSheetTitlesDetailed,
    batchReadTabs: batchReadTabs,
    batchReadTabsDetailed: batchReadTabsDetailed,
    readSingleRange: readSingleRange,
    readSingleRangeDetailed: readSingleRangeDetailed,
    getSheetMerges: getSheetMerges,
    getSheetMergesDetailed: getSheetMergesDetailed,
    getLastEngine: getLastEngine
  };
})();

/**
 * LAYER 2: CacheManager_ — Cache Terpusat dengan Auto-Chunking (> 80 KB dipecah per 75 KB)
 * di atas CacheService.getScriptCache() dengan prefix versi SUBDIT5_CACHE_V2_.
 *
 * PENGECUALIAN KEAMANAN: Tidak boleh digunakan untuk DB_Auth_Subdit5 (login, sesi,
 * Akses Tarif BUBU 24 jam, Log Aktivitas) maupun getNotifications.
 */
const CacheManager_ = (function () {
  const PREFIX = 'SUBDIT5_CACHE_V2_';
  const SINGLE_LIMIT_CHARS = 75000;
  const CHUNK_SIZE_CHARS = 75000;
  const DEFAULT_TTL_SECONDS = 21600;
  const MAX_TTL_SECONDS = 21600;
  const INDEX_TTL_SECONDS = 21600;

  function getScriptCache_() {
    if (typeof CacheService === 'undefined' || !CacheService || typeof CacheService.getScriptCache !== 'function') {
      return null;
    }
    return CacheService.getScriptCache();
  }

  function fullKey_(key) {
    return PREFIX + String(key || '').trim();
  }

  function moduleIndexKey_(moduleKey) {
    return PREFIX + '__MOD_IDX_' + String(moduleKey || '').trim().toLowerCase();
  }

  function clampTtl_(ttlSeconds, moduleKey) {
    let val = Number(ttlSeconds);
    if (!val || isNaN(val)) {
      const cfg = moduleKey ? getModuleConfig_(moduleKey) : null;
      val = cfg && (cfg.cacheTtl || cfg.ttlSeconds) ? Number(cfg.cacheTtl || cfg.ttlSeconds) : DEFAULT_TTL_SECONDS;
    }
    return Math.min(Math.max(1, Math.floor(val || DEFAULT_TTL_SECONDS)), MAX_TTL_SECONDS);
  }

  function registerModuleKey_(cache, moduleKey, key) {
    if (!cache || !moduleKey || !key) return;
    try {
      const idxKey = moduleIndexKey_(moduleKey);
      const raw = cache.get(idxKey);
      let list = [];
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) list = parsed;
      }
      if (list.indexOf(key) === -1) {
        list.push(key);
        if (list.length > 60) list = list.slice(list.length - 60);
        cache.put(idxKey, JSON.stringify(list), INDEX_TTL_SECONDS);
      }
    } catch (e) {
      // Abaikan kegagalan indeks non-kritis
    }
  }

  function getEntry(key) {
    const cache = getScriptCache_();
    if (!cache || !key) return null;
    const fk = fullKey_(key);
    try {
      const rawManifest = cache.get(fk);
      if (!rawManifest) return null;
      const manifest = JSON.parse(rawManifest);
      if (!manifest || typeof manifest !== 'object') return null;

      if (!manifest.chunked) {
        return {
          data: manifest.data,
          savedAt: String(manifest.savedAt || ''),
          engine: String(manifest.engine || ''),
          chunked: false,
          parts: 1
        };
      }

      const parts = Number(manifest.parts) || 0;
      if (parts < 1 || parts > 100) return null;

      const partKeys = [];
      for (let i = 0; i < parts; i++) {
        partKeys.push(fk + '__p' + i);
      }

      let fetchedMap = {};
      if (typeof cache.getAll === 'function') {
        fetchedMap = cache.getAll(partKeys) || {};
      } else {
        for (let i = 0; i < partKeys.length; i++) {
          const v = cache.get(partKeys[i]);
          if (v !== null && v !== undefined) fetchedMap[partKeys[i]] = v;
        }
      }

      let combined = '';
      for (let i = 0; i < partKeys.length; i++) {
        const chunkVal = fetchedMap[partKeys[i]];
        if (typeof chunkVal !== 'string') {
          // Ada chunk hilang/kadaluarsa -> anggap cache miss aman
          return null;
        }
        combined += chunkVal;
      }

      const parsedData = JSON.parse(combined);
      return {
        data: parsedData,
        savedAt: String(manifest.savedAt || ''),
        engine: String(manifest.engine || ''),
        chunked: true,
        parts: parts
      };
    } catch (err) {
      Logger.log('[CacheManager_.get] Cache miss karena gagal parse (' + key + '): ' + err.toString());
      return null;
    }
  }

  function get(key) {
    const entry = getEntry(key);
    return entry ? entry.data : null;
  }

  function set(key, value, ttlSeconds, metaOptions) {
    const cache = getScriptCache_();
    if (!cache || !key) return { stored: false, chunked: false, parts: 0 };

    const opts = metaOptions || {};
    const moduleKey = opts.moduleKey ? String(opts.moduleKey).trim().toLowerCase() : '';
    const engine = opts.engine ? String(opts.engine) : '';
    const savedAt = opts.savedAt ? String(opts.savedAt) : formatIsoNow();
    const ttl = clampTtl_(ttlSeconds, moduleKey);
    const fk = fullKey_(key);

    try {
      const serialized = JSON.stringify(value);
      if (typeof serialized !== 'string') {
        return { stored: false, chunked: false, parts: 0 };
      }

      if (serialized.length <= SINGLE_LIMIT_CHARS) {
        const singleManifest = JSON.stringify({
          chunked: false,
          savedAt: savedAt,
          engine: engine,
          data: value
        });
        if (singleManifest.length <= 95000) {
          cache.put(fk, singleManifest, ttl);
          if (moduleKey) registerModuleKey_(cache, moduleKey, key);
          return { stored: true, chunked: false, parts: 1, savedAt: savedAt };
        }
      }

      const batch = {};
      let partCount = 0;
      for (let offset = 0; offset < serialized.length; offset += CHUNK_SIZE_CHARS) {
        batch[fk + '__p' + partCount] = serialized.slice(offset, offset + CHUNK_SIZE_CHARS);
        partCount++;
      }
      batch[fk] = JSON.stringify({
        chunked: true,
        parts: partCount,
        savedAt: savedAt,
        engine: engine
      });

      if (typeof cache.putAll === 'function') {
        cache.putAll(batch, ttl);
      } else {
        const keys = Object.keys(batch);
        for (let i = 0; i < keys.length; i++) {
          cache.put(keys[i], batch[keys[i]], ttl);
        }
      }

      if (moduleKey) registerModuleKey_(cache, moduleKey, key);
      return { stored: true, chunked: true, parts: partCount, savedAt: savedAt };
    } catch (err) {
      const warnMsg = '[CacheManager_.set] Gagal menyimpan cache (' + key + '): ' + (err && err.message ? err.message : String(err));
      if (typeof console !== 'undefined' && typeof console.warn === 'function') {
        console.warn(warnMsg);
      }
      Logger.log(warnMsg);
      return { stored: false, chunked: false, parts: 0 };
    }
  }

  function invalidate(key) {
    const cache = getScriptCache_();
    if (!cache || !key) return;
    const fk = fullKey_(key);
    let maxParts = 16;
    try {
      const rawManifest = cache.get(fk);
      if (rawManifest) {
        const parsed = JSON.parse(rawManifest);
        if (parsed && parsed.chunked && Number(parsed.parts) > maxParts) {
          maxParts = Number(parsed.parts);
        }
      }
    } catch (e) {
      // Gunakan batas default 16 chunk
    }
    const keysToRemove = [fk];
    for (let i = 0; i < maxParts; i++) {
      keysToRemove.push(fk + '__p' + i);
    }
    try {
      if (typeof cache.removeAll === 'function') {
        cache.removeAll(keysToRemove);
      } else {
        for (let i = 0; i < keysToRemove.length; i++) {
          cache.remove(keysToRemove[i]);
        }
      }
    } catch (err) {
      Logger.log('[CacheManager_.invalidate] Gagal menghapus cache (' + key + '): ' + err.toString());
    }
  }

  function invalidateSingleModuleKeys_(cache, moduleKey) {
    const mod = String(moduleKey || '').trim().toLowerCase();
    if (!mod) return;
    const idxKey = moduleIndexKey_(mod);
    const keysSet = {};
    try {
      const raw = cache.get(idxKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          for (let i = 0; i < parsed.length; i++) {
            if (parsed[i]) keysSet[String(parsed[i])] = true;
          }
        }
      }
    } catch (e) {
      // Lanjut ke daftar default
    }

    // Tambahkan kunci kanonik sebagai pengaman bila indeks sudah kedaluwarsa
    const currentYear = getCurrentJakartaYear();
    const todayWib = getTodayJakartaDateString();
    if (mod === 'dsp') {
      keysSet['dsp:bundle'] = true;
      keysSet['dsp:bandara_list'] = true;
    } else if (mod === 'agenda') {
      keysSet['agenda:tab:' + AGENDA_DEFAULT_TAB] = true;
      keysSet['agenda:dashboard:' + todayWib] = true;
    } else if (mod === 'surat_keluar') {
      keysSet['surat_keluar:' + currentYear] = true;
      keysSet['surat_keluar:' + DEFAULT_YEAR] = true;
      keysSet['surat_keluar:v2:' + currentYear] = true;
      keysSet['surat_keluar:v2:' + DEFAULT_YEAR] = true;
    } else if (mod === 'ba_jaster') {
      keysSet['ba_jaster:ALL'] = true;
      keysSet['ba_jaster:' + currentYear] = true;
      keysSet['ba_jaster:' + DEFAULT_YEAR] = true;
    } else if (mod === 'ba_asistensi_dsp') {
      keysSet['ba_asistensi_dsp:bundle'] = true;
    } else if (mod === 'tarif') {
      keysSet['tarif:bundle'] = true;
    } else if (mod === 'master_bandara') {
      keysSet['master_bandara:list'] = true;
    } else if (mod === 'dashboard_summary') {
      keysSet['dashboard_summary:auth:' + todayWib] = true;
      keysSet['dashboard_summary:public:' + todayWib] = true;
      keysSet['dashboard_summary:bootstrap_light:' + todayWib] = true;
    }

    const keys = Object.keys(keysSet);
    for (let i = 0; i < keys.length; i++) {
      invalidate(keys[i]);
    }
    try {
      cache.remove(idxKey);
    } catch (e) {
      // Abaikan
    }
  }

  function invalidateModule(moduleKey) {
    try {
      const cache = getScriptCache_();
      if (!cache || !moduleKey) return;
      const mod = String(moduleKey).trim().toLowerCase();
      invalidateSingleModuleKeys_(cache, mod);
      if (mod !== 'dashboard_summary') {
        invalidateSingleModuleKeys_(cache, 'dashboard_summary');
      }
    } catch (err) {
      if (typeof console !== 'undefined' && typeof console.error === 'function') {
        console.error('[CacheManager_.invalidateModule] Peringatan gagal invalidasi (' + moduleKey + '):', err && err.stack ? err.stack : String(err));
      }
      Logger.log('[CacheManager_.invalidateModule] Peringatan gagal invalidasi (' + moduleKey + '): ' + String(err));
    }
  }

  return {
    PREFIX: PREFIX,
    DEFAULT_TTL_SECONDS: DEFAULT_TTL_SECONDS,
    SINGLE_LIMIT_CHARS: SINGLE_LIMIT_CHARS,
    CHUNK_SIZE_CHARS: CHUNK_SIZE_CHARS,
    get: get,
    getEntry: getEntry,
    set: set,
    invalidate: invalidate,
    invalidateModule: invalidateModule
  };
})();


const DSP_ACCEPTANCE_HEADERS = [
  'No',
  'Bandar Udara',
  'Nomor Lembar Penerimaan',
  'Nomor Dokumen Standar Pelayanan',
  'PIC',
  'Tanggal',
  'WILKER',
  'Ket'
];

const DSP_ADDENDUM_HEADERS = [
  'No',
  'Bandar Udara',
  'Nomor Lembar Penerimaan Addendum',
  'Nomor Dokumen Standar Pelayanan',
  'PIC',
  'Tanggal',
  'WILKER',
  'Ket'
];
const DSP_TOTAL_COLS = 8; // A:H

const AGENDA_FLAT_HEADERS = [
  'AgendaID',
  'No',
  'Tanggal',
  'Hari',
  'JamMulai',
  'JamSelesai',
  'Tempat',
  'Acara',
  'PesertaNIP',
  'PesertaNama',
  'Keterangan',
  'LinkRapat',
  'CreatedBy',
  'CreatedAt',
  'UpdatedAt'
];
const AGENDA_FLAT_TOTAL_COLS = 15; // A:O
const AGENDA_DEFAULT_TAB = 'Agenda 2027';

const AGENDA_NOTIF_HEADERS = [
  'NotifID',
  'Timestamp',
  'AgendaID',
  'TargetNIP',
  'Type',
  'Title',
  'Message',
  'EventDate',
  'EventTime'
];
const AGENDA_NOTIF_TOTAL_COLS = 9; // A:I

const MASTER_USER_HEADERS = [
  'NIP',
  'Nama',
  'Pangkat',
  'Role',
  'PasswordHash',
  'Status',
  'UpdatedAt'
];
const MASTER_USER_TOTAL_COLS = 7; // A:G

const ACTIVITY_LOG_HEADERS = [
  'LogID',
  'Timestamp',
  'NIP',
  'Nama',
  'Role',
  'Modul',
  'Aksi',
  'RefDokumen',
  'RingkasanPerubahan'
];
const ACTIVITY_LOG_TOTAL_COLS = 9; // A:I

const BUBU_ACCESS_HEADERS = [
  'RequestID',
  'Timestamp',
  'NIP',
  'Nama',
  'SessionTokenHash',
  'Status',
  'ProcessedByNIP',
  'ProcessedByNama',
  'ProcessedAt',
  'ExpiresAt'
];
const BUBU_ACCESS_TOTAL_COLS = 10; // A:J
const BUBU_ACCESS_DURATION_MS = 24 * 60 * 60 * 1000; // 24 jam sejak Timestamp permintaan

// 4 NIP Admin Approver eksklusif untuk persetujuan akses tab Tarif BUBU
const BUBU_APPROVER_NIPS = [
  '196912241993011001', // CECE TARYA
  '198608202009122003', // AMY TRIYANA HARMAWANTI
  '198111062010121003', // TRIS GUMIHARTO
  '200104132023101004'  // FARHAN RAFIQI (OWNER)
];

// Aksi Manajemen Pegawai yang WAJIB disembunyikan dari role ADMIN di sisi server (khusus OWNER)
const ADMIN_HIDDEN_LOG_ACTIONS = [
  'UBAH_ROLE',
  'RESET_PASSWORD',
  'TOGGLE_STATUS',
  'TAMBAH_USER',
  'EDIT_USER'
];

const OWNER_LOCKED_NIP = '200104132023101004';
const DEFAULT_USER_PASSWORD = ['1', '2', '3', '4', '5', '6'].join('');
const AUTH_SESSION_TTL_SEC = 21600; // 6 jam
const AUTH_CACHE_PREFIX = 'AUTH_SESSION_V1_';
const AUTH_LOGIN_FAIL_PREFIX = 'login_fail_';
const AUTH_LOGIN_MAX_ATTEMPTS = 5;
const AUTH_LOGIN_LOCKOUT_SEC = 300; // 5 menit

let __activeScriptLockDepth = 0;
const __dataSourceSpreadsheetCache = {};

// Memoization lokal KHUSUS 1 siklus eksekusi (doGet/doPost). Tidak pernah disimpan ke CacheService.
let __reqMemo = {};

function resetRequestMemo_() {
  __reqMemo = {};
}

function invalidateRequestAuthMemo_(sheetName) {
  if (!__reqMemo) return;
  if (sheetName) {
    delete __reqMemo['auth:' + String(sheetName)];
  } else {
    Object.keys(__reqMemo).forEach(function (k) {
      if (k.indexOf('auth:') === 0) delete __reqMemo[k];
    });
  }
}

function getLastAuthEngineUsed_() {
  return (__reqMemo && __reqMemo._lastAuthEngine) || SheetsEngine_.getLastEngine() || 'spreadsheet_app';
}

/**
 * Mengembalikan Spreadsheet operasional kantor untuk data Surat Keluar, BA DOC Jasa Terkait,
 * Master Bandara, dan modul operasional lainnya.
 */
function getOperationalSpreadsheet() {
  return SpreadsheetApp.getActiveSpreadsheet();
}

/**
 * Mengembalikan ID Spreadsheet Auth Pribadi (DB_Auth_Subdit5) tanpa membuka SpreadsheetApp.
 * DILARANG fallback ke SpreadsheetApp.getActiveSpreadsheet().
 */
function resolveAuthSpreadsheetId_() {
  let propId = '';
  try {
    if (typeof PropertiesService !== 'undefined' && typeof PropertiesService.getScriptProperties === 'function') {
      propId = String(PropertiesService.getScriptProperties().getProperty('AUTH_SPREADSHEET_ID') || '').trim();
    }
  } catch (err) {
    Logger.log('Gagal membaca AUTH_SPREADSHEET_ID dari Script Properties: ' + err.toString());
  }

  const authId = propId || String(AUTH_SPREADSHEET_ID || '').trim();
  if (!authId || authId === AUTH_SPREADSHEET_PLACEHOLDER) {
    throw new Error('AUTH_SPREADSHEET_ID belum dikonfigurasi. Isi ID Spreadsheet pribadi di Script Properties atau Code.gs.');
  }
  return authId;
}

/**
 * Mengembalikan Spreadsheet pribadi khusus tab Master User, Log Aktivitas, Akses Tarif BUBU,
 * dan Notifikasi Agenda (database autentikasi & audit terisolasi).
 * DILARANG fallback ke SpreadsheetApp.getActiveSpreadsheet().
 */
function getAuthSpreadsheet() {
  const authId = resolveAuthSpreadsheetId_();
  return SpreadsheetApp.openById(authId);
}

/**
 * Membaca beberapa tab DB_Auth_Subdit5 sekaligus dalam 1 panggilan SheetsEngine_.batchReadTabs
 * ke memo per-request (__reqMemo) TANPA menyimpan ke CacheManager_ bersama.
 */
function batchPreloadAuthTabsForRequest_(tabNames) {
  const names = Array.isArray(tabNames) ? tabNames.filter(Boolean) : [];
  if (names.length === 0) return;
  try {
    const authId = resolveAuthSpreadsheetId_();
    const missing = names.filter(function (nm) {
      return !__reqMemo['auth:' + nm];
    });
    if (missing.length === 0) return;
    const res = SheetsEngine_.batchReadTabsDetailed(authId, missing);
    __reqMemo._lastAuthEngine = res.engine || 'spreadsheet_app';
    for (let i = 0; i < missing.length; i++) {
      const nm = missing[i];
      const vals = res.data && Array.isArray(res.data[nm]) ? res.data[nm] : [];
      // Hanya memoize jika tab benar-benar sudah berisi header/data (bila kosong biarkan ensureFallback yang menyiapkan)
      if (vals.length > 0) {
        __reqMemo['auth:' + nm] = { values: vals, engine: res.engine || 'spreadsheet_app' };
      }
    }
  } catch (err) {
    // Fallback halus akan ditangani oleh pembacaan masing-masing tab
  }
}

/**
 * Membaca 1 tab DB_Auth_Subdit5 melalui SheetsEngine_.readSingleRange (Sheets API v4 tanpa cache)
 * dengan memoization hanya selama 1 eksekusi request berjalan.
 * Jika tab belum terbentuk/kosong pada instalasi baru, fallback otomatis ke ensureFallbackFn().
 */
function readAuthTabValuesFast_(sheetName, colEndLetter, ensureFallbackFn, requireDataRows) {
  const memoKey = 'auth:' + sheetName;
  if (__reqMemo && __reqMemo[memoKey]) {
    return __reqMemo[memoKey];
  }

  const authId = resolveAuthSpreadsheetId_();
  const rangeA1 = SheetsEngine_.escapeSheetName(sheetName) + '!A:' + (colEndLetter || 'J');
  let readRes = null;
  try {
    readRes = SheetsEngine_.readSingleRangeDetailed(authId, rangeA1);
  } catch (err) {
    readRes = { values: [], engine: 'spreadsheet_app', found: false };
  }

  let values = Array.isArray(readRes && readRes.values) ? readRes.values : [];
  let engine = (readRes && readRes.engine) || 'spreadsheet_app';

  const minRows = requireDataRows ? 2 : 1;
  if ((!readRes || !readRes.found || values.length < minRows) && typeof ensureFallbackFn === 'function') {
    const sh = ensureFallbackFn(getAuthSpreadsheet());
    const lr = sh ? sh.getLastRow() : 0;
    const lc = sh ? sh.getLastColumn() : 0;
    if (lr >= 1 && lc >= 1) {
      const rng = sh.getRange(1, 1, lr, lc);
      values = typeof rng.getDisplayValues === 'function' ? rng.getDisplayValues() : rng.getValues();
    } else {
      values = [];
    }
    engine = 'spreadsheet_app';
  }

  const entry = { values: values, engine: engine };
  if (__reqMemo) {
    __reqMemo[memoKey] = entry;
    if (engine === 'sheets_api' || !__reqMemo._lastAuthEngine) {
      __reqMemo._lastAuthEngine = engine;
    }
  }
  return entry;
}

/**
 * Mengembalikan Google Spreadsheet sumber data eksternal (dsp | agenda) dengan memoization per eksekusi.
 * Membaca Script Properties terlebih dahulu sebelum fallback konstanta DATA_SOURCE_DEFAULTS.
 */
function getSpreadsheetBySource(sourceKey) {
  const key = String(sourceKey || '').trim().toLowerCase();
  const cfg = DATA_SOURCE_DEFAULTS[key];
  if (!cfg) {
    throw new Error('Sumber data Spreadsheet tidak dikenali: ' + key);
  }

  let propId = '';
  try {
    if (typeof PropertiesService !== 'undefined' && typeof PropertiesService.getScriptProperties === 'function') {
      propId = String(PropertiesService.getScriptProperties().getProperty(cfg.propKey) || '').trim();
    }
  } catch (err) {
    Logger.log('Gagal membaca Script Property ' + cfg.propKey + ': ' + err.toString());
  }

  const targetId = propId || String(cfg.fallbackId || '').trim();
  if (!targetId) {
    throw new Error('ID Spreadsheet untuk sumber "' + key + '" (' + cfg.propKey + ') belum dikonfigurasi.');
  }

  const cacheKey = key + ':' + targetId;
  if (__dataSourceSpreadsheetCache[cacheKey]) {
    return __dataSourceSpreadsheetCache[cacheKey];
  }

  try {
    const ss = SpreadsheetApp.openById(targetId);
    __dataSourceSpreadsheetCache[cacheKey] = ss;
    return ss;
  } catch (err) {
    throw new Error(
      'Gagal membuka Spreadsheet sumber "' + key + '" (ID: ' + targetId + '). ' +
      'Pastikan akun pemilik deployment Apps Script memiliki izin Editor pada file tersebut dan sudah menjalankan otorisasi ulang. Detail: ' +
      err.toString()
    );
  }
}

const INITIAL_USERS = [
  { nip: '196912241993011001', nama: 'CECE TARYA', pangkat: 'Pembina Tk.I (IV/b)', role: 'USER', status: 'AKTIF' },
  { nip: '198203262005021003', nama: 'ANDY BASTIAN', pangkat: 'Pembina (IV/a)', role: 'USER', status: 'AKTIF' },
  { nip: '198106232002121003', nama: 'HENDRI SAPUTRA', pangkat: 'Pembina (IV/a)', role: 'USER', status: 'AKTIF' },
  { nip: '198608202009122003', nama: 'AMY TRIYANA HARMAWANTI', pangkat: 'Penata Tk.I (III/d)', role: 'USER', status: 'AKTIF' },
  { nip: '198111062010121003', nama: 'TRIS GUMIHARTO', pangkat: 'Penata Tk.I (III/d)', role: 'USER', status: 'AKTIF' },
  { nip: '196909211996032001', nama: 'AMELIA', pangkat: 'Penata Tk.I (III/d)', role: 'USER', status: 'AKTIF' },
  { nip: '197603261998031002', nama: 'MOHAMMAD ARIFIN', pangkat: 'Penata Tk.I (III/d)', role: 'USER', status: 'AKTIF' },
  { nip: '197405241998031002', nama: 'DEDI SANTOSO', pangkat: 'Penata Tk.I (III/d)', role: 'USER', status: 'AKTIF' },
  { nip: '197107051999031001', nama: 'BUDIYONO', pangkat: 'Penata Tk.I (III/d)', role: 'USER', status: 'AKTIF' },
  { nip: '197401282002122001', nama: 'ROSA DIANITA PERMATA', pangkat: 'Penata Tk.I (III/d)', role: 'USER', status: 'AKTIF' },
  { nip: '198005272005021001', nama: 'TONY FREDRIK HUTABARAT', pangkat: 'Penata Tk.I (III/d)', role: 'USER', status: 'AKTIF' },
  { nip: '198803292010121003', nama: 'PRAYOGA NUGRAHA', pangkat: 'Penata Tk.I (III/d)', role: 'USER', status: 'AKTIF' },
  { nip: '197309051999032002', nama: 'SINTHA ALPANINGRUM', pangkat: 'Penata Tk.I (III/d)', role: 'USER', status: 'AKTIF' },
  { nip: '197908182008121002', nama: 'SADEWO AGUNG PRABOWO', pangkat: 'Penata (III/c)', role: 'USER', status: 'AKTIF' },
  { nip: '198507302010022002', nama: 'PUTI LANGGAWANI JAKUB', pangkat: 'Penata Muda Tk.I (III/b)', role: 'USER', status: 'AKTIF' },
  { nip: '197609022009121003', nama: 'FATHUR RAHMAN DKA.', pangkat: 'Penata Muda Tk.I (III/b)', role: 'USER', status: 'AKTIF' },
  { nip: '198909122014021001', nama: 'ASPAR MALA AMRI', pangkat: 'Penata (III/c)', role: 'USER', status: 'AKTIF' },
  { nip: '197702232003122001', nama: 'ROSDIANA SIAGIAN', pangkat: 'Penata Muda Tk.I (III/b)', role: 'USER', status: 'AKTIF' },
  { nip: '199504022016122001', nama: 'AGNES PRASTIKA VIOANDANI', pangkat: 'Penata Muda (III/a)', role: 'USER', status: 'AKTIF' },
  { nip: '198910142009122001', nama: 'ATIE YULIANTI', pangkat: 'Penata Muda (III/a)', role: 'USER', status: 'AKTIF' },
  { nip: '200010082022101002', nama: 'HAFIZH NUR RAFI SARPUTRA', pangkat: 'Penata Muda (III/a)', role: 'USER', status: 'AKTIF' },
  { nip: '200104132023101004', nama: 'FARHAN RAFIQI', pangkat: 'Penata Muda (III/a)', role: 'OWNER', status: 'AKTIF' },
  { nip: '199511212018121001', nama: 'NOVRINANDA TRITA GEMINTANG', pangkat: 'Pengatur Tk.I (II/d)', role: 'USER', status: 'AKTIF' },
  { nip: '199909272022022001', nama: 'AMELIA TIRTA RAHMADANI', pangkat: 'Pengatur Tk.I (II/d)', role: 'USER', status: 'AKTIF' },
  { nip: '199207312025211019', nama: 'HANIF ABDILLAH', pangkat: '', role: 'USER', status: 'AKTIF' },
  { nip: '197005152025212005', nama: 'SITI HALIMAH', pangkat: '', role: 'USER', status: 'AKTIF' },
  { nip: '', nama: 'FAUZIAH ISRAYANI PUTRI', pangkat: '', role: 'USER', status: 'NONAKTIF' }
];

const SURAT_KELUAR_HEADERS = [
  'No',
  'Tanggal',
  'Nomor Surat',
  'Perihal',
  'Dari',
  'Kepada',
  'Keterangan / Konseptor',
  'Link Dokumen ND Kasubdit',
  'Link Dokumen Surat Direktur',
  'Link Dokumen Surat Dirjen',
  'Link Dokumen Acc Hukum'
];

const BA_JASA_HEADERS = [
  'No.',
  'Tanggal',
  'Nomor Berita Acara',
  'Nama PT',
  'Cabang (Bandara)',
  'Dokumen',
  'PIC'
];

const START_ROW_TRANSAKSI = 5; // Header Baris 4, Data mulai Baris 5 (indeks 4)
const START_ROW_MASTER = 2;    // Header Baris 1, Data mulai Baris 2 (indeks 1)

const SURAT_TOTAL_COLS = 11;   // A:K
const BA_TOTAL_COLS = 7;       // A:G
const MASTER_TOTAL_COLS = 5;   // A:E

// ID Folder Google Drive
const PARENT_FOLDER_ND_ID = '1r8nIEbTO02s6z0Vho2Hdqjg0GOXe5cEV';
const PARENT_FOLDER_SURAT_ID = '1r8nIEbTO02s6z0Vho2Hdqjg0GOXe5cEV';
const PARENT_FOLDER_BA_ID = '16Lzah4zdj-Lsd5col1xEeR_SkUT_kAWk';

const ROMAN_MONTHS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

// Kamus Master Bandara Indonesia dengan Koordinat WGS84 Akurat (55+ bandara)
const MASTER_BANDARA_BAKU = [
  ['CGK', 'Bandar Udara Internasional Soekarno-Hatta - Tangerang', -6.125556, 106.655833, 'Banten'],
  ['HLP', 'Bandar Udara Halim Perdanakusuma - Jakarta', -6.266611, 106.891000, 'DKI Jakarta'],
  ['SUB', 'Bandar Udara Juanda - Surabaya', -7.379831, 112.786858, 'Jawa Timur'],
  ['DPS', 'Bandar Udara I Gusti Ngurah Rai - Denpasar', -8.748169, 115.167172, 'Bali'],
  ['KNO', 'Bandar Udara Kualanamu - Deli Serdang', 3.642222, 98.885278, 'Sumatera Utara'],
  ['UPG', 'Bandar Udara Internasional Sultan Hasanuddin - Makassar', -5.061631, 119.554042, 'Sulawesi Selatan'],
  ['LOP', 'Bandar Udara Zainuddin Abdul Madjid - Lombok', -8.757322, 116.276675, 'Nusa Tenggara Barat'],
  ['TKG', 'Bandar Udara Radin Inten II - Bandar Lampung', -5.242339, 105.178939, 'Lampung'],
  ['KDI', 'Bandar Udara Haluoleo - Kendari', -4.081611, 122.418222, 'Sulawesi Tenggara'],
  ['MKQ', 'Bandar Udara Mopah - Merauke', -8.520294, 140.418456, 'Papua Selatan'],
  ['GTO', 'Bandar Udara Djalaluddin - Gorontalo', 0.637119, 122.849856, 'Gorontalo'],
  ['TIM', 'Bandar Udara Mozes Kilangin - Timika', -4.528275, 136.887358, 'Papua Tengah'],
  ['BDO', 'Bandar Udara Husein Sastranegara - Bandung', -6.900625, 107.576294, 'Jawa Barat'],
  ['TRK', 'Bandar Udara Juwata - Tarakan', 3.326694, 117.565583, 'Kalimantan Utara'],
  ['BWX', 'Bandar Udara Banyuwangi - Banyuwangi', -8.310278, 114.340000, 'Jawa Timur'],
  ['PLM', 'Bandar Udara Sultan Mahmud Badaruddin II - Palembang', -2.898289, 104.699903, 'Sumatera Selatan'],
  ['SRG', 'Bandar Udara Jenderal Ahmad Yani - Semarang', -6.971447, 110.374122, 'Jawa Tengah'],
  ['LBJ', 'Bandar Udara Komodo - Labuan Bajo', -8.486667, 119.889167, 'Nusa Tenggara Timur'],
  ['BIK', 'Bandar Udara Frans Kaisiepo - Biak', -1.190017, 136.107997, 'Papua'],
  ['BPN', 'Bandar Udara Sultan Aji Muhammad Sulaiman Sepinggan - Balikpapan', -1.268272, 116.894478, 'Kalimantan Timur'],
  ['YIA', 'Bandar Udara Internasional Yogyakarta - Kulon Progo', -7.905833, 110.056667, 'DI Yogyakarta'],
  ['JOG', 'Bandar Udara Adisutjipto - Yogyakarta', -7.788181, 110.431758, 'DI Yogyakarta'],
  ['KJT', 'Bandar Udara Internasional Jawa Barat Kertajati - Majalengka', -6.654444, 108.156944, 'Jawa Barat'],
  ['DHX', 'Bandar Udara Dhoho - Kediri', -7.741944, 111.950833, 'Jawa Timur'],
  ['PKU', 'Bandar Udara Sultan Syarif Kasim II - Pekanbaru', 0.460786, 101.444539, 'Riau'],
  ['PDG', 'Bandar Udara Internasional Minangkabau - Padang', -0.786853, 100.280464, 'Sumatera Barat'],
  ['BTH', 'Bandar Udara Hang Nadim - Batam', 1.121033, 104.118644, 'Kepulauan Riau'],
  ['PNK', 'Bandar Udara Supadio - Pontianak', -0.150711, 109.403892, 'Kalimantan Barat'],
  ['BDJ', 'Bandar Udara Syamsudin Noor - Banjarmasin', -3.442356, 114.762553, 'Kalimantan Selatan'],
  ['MDC', 'Bandar Udara Sam Ratulangi - Manado', 1.549447, 124.925881, 'Sulawesi Utara'],
  ['AMQ', 'Bandar Udara Pattimura - Ambon', -3.710264, 128.089136, 'Maluku'],
  ['SOQ', 'Bandar Udara Domine Eduward Osok - Sorong', -0.891917, 131.287917, 'Papua Barat Daya'],
  ['DJJ', 'Bandar Udara Sentani - Jayapura', -2.576953, 140.516372, 'Papua'],
  ['MXB', 'Bandar Udara Andi Jemma - Masamba', -2.556111, 120.324722, 'Sulawesi Selatan'],
  ['PGK', 'Bandar Udara Depati Amir - Pangkal Pinang', -2.162200, 106.139400, 'Kepulauan Bangka Belitung'],
  ['TJQ', 'Bandar Udara H.A.S. Hanandjoeddin - Tanjung Pandan', -2.745722, 107.754889, 'Kepulauan Bangka Belitung'],
  ['TNJ', 'Bandar Udara Raja Haji Fisabilillah - Tanjung Pinang', 0.922661, 104.532000, 'Kepulauan Riau'],
  ['DJB', 'Bandar Udara Sultan Thaha - Jambi', -1.638017, 103.644383, 'Jambi'],
  ['BKS', 'Bandar Udara Fatmawati Soekarno - Bengkulu', -3.863700, 102.339000, 'Bengkulu'],
  ['BTJ', 'Bandar Udara Sultan Iskandar Muda - Banda Aceh', 5.523522, 95.420372, 'Aceh'],
  ['SOC', 'Bandar Udara Adi Soemarmo - Solo', -7.516089, 110.756892, 'Jawa Tengah'],
  ['MLG', 'Bandar Udara Abdul Rachman Saleh - Malang', -7.926558, 112.714492, 'Jawa Timur'],
  ['KOE', 'Bandar Udara El Tari - Kupang', -10.171567, 123.671217, 'Nusa Tenggara Timur'],
  ['PLW', 'Bandar Udara Mutiara SIS Al-Jufri - Palu', -0.918542, 119.909642, 'Sulawesi Tengah'],
  ['TTE', 'Bandar Udara Sultan Babullah - Ternate', 0.831414, 127.381017, 'Maluku Utara'],
  ['PKY', 'Bandar Udara Tjilik Riwut - Palangka Raya', -2.225089, 113.942653, 'Kalimantan Tengah'],
  ['AAP', 'Bandar Udara Aji Pangeran Tumenggung Pranoto - Samarinda', -0.374444, 117.249444, 'Kalimantan Timur'],
  ['BEJ', 'Bandar Udara Kalimarau - Berau', 2.155408, 117.432222, 'Kalimantan Timur'],
  ['WMX', 'Bandar Udara Wamena', -4.102514, 138.957453, 'Papua Pegunungan'],
  ['NBX', 'Bandar Udara Douw Aturure - Nabire', -3.368183, 135.496406, 'Papua Tengah'],
  ['TMH', 'Bandar Udara Tanah Merah', -6.096667, 140.300000, 'Papua Selatan'],
  ['MDP', 'Bandar Udara Mindiptana', -5.883333, 140.700000, 'Papua Selatan'],
  ['BUU', 'Bandar Udara Muara Bungo - Jambi', -1.545278, 102.181944, 'Jambi'],
  ['BTO', 'Bandar Udara Budiarto - Curug', -6.293000, 106.569800, 'Banten'],
  ['PWX', 'Bandar Udara Panua - Pohuwato', 0.453611, 121.854167, 'Gorontalo'],
  ['AEG', 'Bandar Udara Aek Godang - Padang Sidempuan', 1.399708, 99.430481, 'Sumatera Utara'],
  ['DTB', 'Bandar Udara Sisingamangaraja XII - Silangit', 2.259633, 98.995219, 'Sumatera Utara']
];

/**
 * Helper JSON response untuk Apps Script Web App
 */
function jsonResponse(obj) {
  const payload = (obj && typeof obj === 'object') ? Object.assign({}, obj) : { status: 'error', message: String(obj || '') };
  if (payload.success === undefined) {
    payload.success = String(payload.status || '').toLowerCase() === 'success';
  }
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * Validasi parameter tahun (misal '2026', '2027') dengan fallback aman ke '2026'
 */
function resolveYearParam(rawYear, fallbackDate) {
  const yearStr = String(rawYear || '').trim();
  if (/^\d{4}$/.test(yearStr)) {
    const num = parseInt(yearStr, 10);
    if (num >= 2020 && num <= 2100) {
      return String(num);
    }
  }
  if (fallbackDate) {
    const d = parseSafeDate(fallbackDate);
    if (d instanceof Date && !isNaN(d.getTime())) {
      const y = d.getFullYear();
      if (y >= 2020 && y <= 2100) {
        return String(y);
      }
    }
  }
  return DEFAULT_YEAR;
}

/**
 * Menghasilkan nama tab spreadsheet berdasarkan jenis modul dan tahun anggaran
 */
function getYearlySheetName(type, year) {
  const safeYear = resolveYearParam(year);
  if (type === 'ba') {
    return `BA DOC Jasa Terkait ${safeYear}`;
  }
  return `Surat Keluar ${safeYear}`;
}

/**
 * Mengambil atau membuat otomatis tab tahunan baru (Header Baris 4, Data mulai Baris 5)
 * saat transaksi pertama pada tahun baru (misal 2027) dicatat.
 */
function getOrCreateYearlySheet(ss, type, year) {
  const safeYear = resolveYearParam(year);
  const sheetName = getYearlySheetName(type, safeYear);
  let sheet = ss.getSheetByName(sheetName);
  if (sheet) {
    return sheet;
  }

  sheet = ss.insertSheet(sheetName);
  const isBA = type === 'ba';
  const headers = isBA ? BA_JASA_HEADERS : SURAT_KELUAR_HEADERS;
  const totalCols = isBA ? BA_TOTAL_COLS : SURAT_TOTAL_COLS;
  const titleText = isBA
    ? `DAFTAR BERITA ACARA DOC JASA TERKAIT TAHUN ${safeYear}`
    : `DAFTAR SURAT KELUAR SUBDIREKTORAT 5 TAHUN ${safeYear}`;

  const titleRange = sheet.getRange(1, 1, 1, 1);
  titleRange.setValues([[titleText]]);
  if (typeof titleRange.setFontWeight === 'function') {
    titleRange.setFontWeight('bold');
  }

  const headerRange = sheet.getRange(4, 1, 1, totalCols);
  headerRange.setValues([headers]);
  if (typeof headerRange.setFontWeight === 'function') {
    headerRange.setFontWeight('bold');
  }

  return sheet;
}

/**
 * Normalisasi string untuk pembandingan nama bandara yang toleran tanda hubung/spasi
 */
function normalizeAirportKey(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/bandar\s*udara|bandara|internasional/gi, ' ')
    .replace(/[-–—_.,()[\]]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Normalisasi dan pembersihan nama bandara agar bersih dari kode IATA inline
 * Format baku: "Bandar Udara [Nama] - [Kota]"
 */
function cleanNamaBandara(nama) {
  if (!nama) return '';
  let str = String(nama).trim();
  str = str.replace(/\s*[\(\[][A-Z0-9]{3,4}[\)\]]\s*/gi, ' ').trim();
  str = str.replace(/^[A-Z0-9]{3,4}\s*[-–:]\s*/i, '').trim();
  str = str.replace(/\s+/g, ' ').trim();

  if (!str) return '';
  if (!str.toLowerCase().startsWith('bandar udara') && !str.toLowerCase().startsWith('bandara')) {
    str = 'Bandar Udara ' + str;
  } else if (str.toLowerCase().startsWith('bandara ')) {
    str = str.replace(/^bandara\s+/i, 'Bandar Udara ');
  }
  return str.trim();
}

/**
 * Parsing angka koordinat WGS84 yang aman terhadap format koma desimal Indonesia (misal "5,52352" atau "-6,12556").
 * Mengembalikan angka finite (Number) atau null jika kosong/tidak valid.
 */
function parseCoordinate(val) {
  if (val === null || val === undefined) return null;
  if (typeof val === 'number') {
    return isFinite(val) ? val : null;
  }
  const str = String(val).trim();
  if (!str) return null;
  const cleaned = str.replace(/[−–—]/g, '-').replace(/\s+/g, '').replace(',', '.');
  if (!/^[+-]?\d+(\.\d+)?$/.test(cleaned)) return null;
  const num = parseFloat(cleaned);
  return isNaN(num) || !isFinite(num) ? null : num;
}

/**
 * Parsing angka koordinat WGS84 kompatibel mundur (mengembalikan '' jika kosong/invalid)
 */
function parseCoordValue(val) {
  const num = parseCoordinate(val);
  return num === null ? '' : num;
}

/**
 * Daftar resmi urutan geografis 38 provinsi Indonesia dari barat ke timur (Aceh -> Papua Selatan).
 */
const INDONESIA_PROVINCE_ORDER = [
  'Aceh',
  'Sumatera Utara',
  'Sumatera Barat',
  'Riau',
  'Kepulauan Riau',
  'Jambi',
  'Bengkulu',
  'Sumatera Selatan',
  'Kepulauan Bangka Belitung',
  'Lampung',
  'Banten',
  'DKI Jakarta',
  'Jawa Barat',
  'Jawa Tengah',
  'DI Yogyakarta',
  'Jawa Timur',
  'Bali',
  'Nusa Tenggara Barat',
  'Nusa Tenggara Timur',
  'Kalimantan Barat',
  'Kalimantan Tengah',
  'Kalimantan Selatan',
  'Kalimantan Timur',
  'Kalimantan Utara',
  'Sulawesi Utara',
  'Gorontalo',
  'Sulawesi Tengah',
  'Sulawesi Barat',
  'Sulawesi Selatan',
  'Sulawesi Tenggara',
  'Maluku Utara',
  'Maluku',
  'Papua Barat Daya',
  'Papua Barat',
  'Papua Tengah',
  'Papua',
  'Papua Pegunungan',
  'Papua Selatan'
];

const INDONESIA_PROVINCE_ALIASES = {
  'aceh': 'Aceh',
  'nad': 'Aceh',
  'nanggroe aceh darussalam': 'Aceh',
  'di aceh': 'Aceh',
  'daerah istimewa aceh': 'Aceh',
  'sumatera utara': 'Sumatera Utara',
  'sumatra utara': 'Sumatera Utara',
  'sumut': 'Sumatera Utara',
  'sumatera barat': 'Sumatera Barat',
  'sumatra barat': 'Sumatera Barat',
  'sumbar': 'Sumatera Barat',
  'riau': 'Riau',
  'kepulauan riau': 'Kepulauan Riau',
  'kep riau': 'Kepulauan Riau',
  'kepri': 'Kepulauan Riau',
  'jambi': 'Jambi',
  'bengkulu': 'Bengkulu',
  'sumatera selatan': 'Sumatera Selatan',
  'sumatra selatan': 'Sumatera Selatan',
  'sumsel': 'Sumatera Selatan',
  'kepulauan bangka belitung': 'Kepulauan Bangka Belitung',
  'kep bangka belitung': 'Kepulauan Bangka Belitung',
  'bangka belitung': 'Kepulauan Bangka Belitung',
  'babel': 'Kepulauan Bangka Belitung',
  'lampung': 'Lampung',
  'banten': 'Banten',
  'dki jakarta': 'DKI Jakarta',
  'd k i jakarta': 'DKI Jakarta',
  'jakarta': 'DKI Jakarta',
  'dkj': 'DKI Jakarta',
  'daerah khusus ibukota jakarta': 'DKI Jakarta',
  'jawa barat': 'Jawa Barat',
  'jabar': 'Jawa Barat',
  'jawa tengah': 'Jawa Tengah',
  'jateng': 'Jawa Tengah',
  'di yogyakarta': 'DI Yogyakarta',
  'd i yogyakarta': 'DI Yogyakarta',
  'diy': 'DI Yogyakarta',
  'yogyakarta': 'DI Yogyakarta',
  'jogjakarta': 'DI Yogyakarta',
  'jogja': 'DI Yogyakarta',
  'daerah istimewa yogyakarta': 'DI Yogyakarta',
  'jawa timur': 'Jawa Timur',
  'jatim': 'Jawa Timur',
  'bali': 'Bali',
  'nusa tenggara barat': 'Nusa Tenggara Barat',
  'ntb': 'Nusa Tenggara Barat',
  'nusa tenggara timur': 'Nusa Tenggara Timur',
  'ntt': 'Nusa Tenggara Timur',
  'kalimantan barat': 'Kalimantan Barat',
  'kalbar': 'Kalimantan Barat',
  'kalimantan tengah': 'Kalimantan Tengah',
  'kalteng': 'Kalimantan Tengah',
  'kalimantan selatan': 'Kalimantan Selatan',
  'kalsel': 'Kalimantan Selatan',
  'kalimantan timur': 'Kalimantan Timur',
  'kaltim': 'Kalimantan Timur',
  'kalimantan utara': 'Kalimantan Utara',
  'kaltara': 'Kalimantan Utara',
  'kalut': 'Kalimantan Utara',
  'sulawesi utara': 'Sulawesi Utara',
  'sulut': 'Sulawesi Utara',
  'gorontalo': 'Gorontalo',
  'sulawesi tengah': 'Sulawesi Tengah',
  'sulteng': 'Sulawesi Tengah',
  'sulawesi barat': 'Sulawesi Barat',
  'sulbar': 'Sulawesi Barat',
  'sulawesi selatan': 'Sulawesi Selatan',
  'sulsel': 'Sulawesi Selatan',
  'sulawesi tenggara': 'Sulawesi Tenggara',
  'sultra': 'Sulawesi Tenggara',
  'maluku': 'Maluku',
  'maluku utara': 'Maluku Utara',
  'malut': 'Maluku Utara',
  'papua barat': 'Papua Barat',
  'pabar': 'Papua Barat',
  'papbar': 'Papua Barat',
  'papua barat daya': 'Papua Barat Daya',
  'pbd': 'Papua Barat Daya',
  'papua': 'Papua',
  'papua tengah': 'Papua Tengah',
  'papua pegunungan': 'Papua Pegunungan',
  'papua selatan': 'Papua Selatan'
};

function normalizeIndonesianProvince(raw) {
  const original = String(raw || '').trim();
  if (!original) return '';
  const key = original
    .toLowerCase()
    .replace(/\./g, ' ')
    .replace(/^provinsi\s+|^prov\s+/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (INDONESIA_PROVINCE_ALIASES[key]) {
    return INDONESIA_PROVINCE_ALIASES[key];
  }
  return original;
}

function getProvinceGeoOrder(raw) {
  const norm = normalizeIndonesianProvince(raw);
  if (!norm) return 999;
  const idx = INDONESIA_PROVINCE_ORDER.indexOf(norm);
  return idx >= 0 ? idx + 1 : 999;
}

function sortAirportsByProvinceAcehToPapua(list) {
  return (Array.isArray(list) ? list.slice() : []).sort(function (a, b) {
    const orderA = getProvinceGeoOrder(a.provinsi);
    const orderB = getProvinceGeoOrder(b.provinsi);
    if (orderA !== orderB) return orderA - orderB;
    if (orderA === 999) {
      const pCmp = String(a.provinsi || '').localeCompare(String(b.provinsi || ''), 'id');
      if (pCmp !== 0) return pCmp;
    }
    return String(a.namaBandara || a.nama || '').localeCompare(String(b.namaBandara || b.nama || ''), 'id');
  });
}

function parseMasterBandaraFromValues_(allValues) {
  const list = [];
  const seenKey = {};
  if (!Array.isArray(allValues) || allValues.length < START_ROW_MASTER) {
    return list;
  }
  const headerVals = Array.isArray(allValues[0]) ? allValues[0] : [];
  let lastCol = headerVals.length;
  for (let r = 1; r < allValues.length; r++) {
    if (Array.isArray(allValues[r]) && allValues[r].length > lastCol) {
      lastCol = allValues[r].length;
    }
  }
  lastCol = Math.max(2, Math.min(10, lastCol));

  let idxKode = 0;
  let idxNama = 1;
  let idxLat = lastCol >= 3 ? 2 : -1;
  let idxLng = lastCol >= 4 ? 3 : -1;
  let idxProv = lastCol >= 5 ? 4 : -1;
  let idxPengelola = lastCol >= 6 ? 5 : -1;

  for (let c = 0; c < headerVals.length; c++) {
    const h = String(headerVals[c] || '').trim().toLowerCase();
    if (!h) continue;
    if (h.indexOf('kode') !== -1 || h.indexOf('iata') !== -1) idxKode = c;
    else if (h.indexOf('nama') !== -1 || h.indexOf('bandar') !== -1) idxNama = c;
    else if (h.indexOf('lat') !== -1 || h.indexOf('lintang') !== -1) idxLat = c;
    else if (h.indexOf('lng') !== -1 || h.indexOf('lon') !== -1 || h.indexOf('bujur') !== -1) idxLng = c;
    else if (h.indexOf('provinsi') !== -1 || h.indexOf('wilayah') !== -1) idxProv = c;
    else if (h.indexOf('pengelola') !== -1 || h.indexOf('penyelenggara') !== -1) idxPengelola = c;
  }

  for (let i = START_ROW_MASTER - 1; i < allValues.length; i++) {
    const row = Array.isArray(allValues[i]) ? allValues[i] : [];
    const kodeIata = idxKode >= 0 ? String(row[idxKode] || '').trim().toUpperCase() : '';
    const rawNama = idxNama >= 0 ? String(row[idxNama] || '').trim() : '';
    if (!kodeIata && !rawNama) continue;
    if (/^(total|jumlah)\b/i.test(rawNama) || /^(total|jumlah)\b/i.test(kodeIata)) continue;

    const ref = lookupMasterCoords(kodeIata, rawNama);
    const parsedLat = idxLat >= 0 ? parseCoordinate(row[idxLat]) : null;
    const parsedLng = idxLng >= 0 ? parseCoordinate(row[idxLng]) : null;
    const latitude = parsedLat !== null ? parsedLat : (ref ? ref.lat : null);
    const longitude = parsedLng !== null ? parsedLng : (ref ? ref.lng : null);
    const rawProv = idxProv >= 0 ? String(row[idxProv] || '').trim() : '';
    const provinsi = rawProv || (ref ? ref.provinsi : '');
    const pengelola = idxPengelola >= 0 ? String(row[idxPengelola] || '').trim() : '';
    const namaBandara = rawNama ? cleanNamaBandara(rawNama) : (ref ? ref.nama : ('Bandar Udara ' + kodeIata));

    const dedup = (kodeIata || '') + '|' + normalizeAirportName(namaBandara);
    if (seenKey[dedup]) continue;
    seenKey[dedup] = true;

    list.push({
      kodeIata: kodeIata,
      namaBandara: namaBandara,
      latitude: latitude,
      longitude: longitude,
      provinsi: provinsi,
      pengelola: pengelola,
      // Alias kompatibilitas mundur
      kode: kodeIata,
      nama: namaBandara,
      lat: latitude,
      lng: longitude
    });
  }
  return list;
}

function getMasterBandaraListWithMeta_(ssOptional, forceRefresh) {
  const cacheKey = 'master_bandara:list';
  const bypassCache = Boolean(forceRefresh);

  if (!bypassCache) {
    const cached = CacheManager_.getEntry(cacheKey);
    if (cached && Array.isArray(cached.data)) {
      return {
        data: cached.data,
        cacheInfo: {
          hit: true,
          engine: cached.engine || 'spreadsheet_app',
          syncedAt: cached.savedAt || formatIsoNow()
        }
      };
    }
  }

  let list = [];
  let engineUsed = 'spreadsheet_app';
  const syncedAt = formatIsoNow();
  try {
    const ss = ssOptional || getOperationalSpreadsheet();
    const ssId = resolveSpreadsheetIdForModule_('master_bandara', ss);
    const batchRes = SheetsEngine_.batchReadTabsDetailed(ssId, [SHEET_MASTER_BANDARA], ss);
    engineUsed = batchRes.engine;
    let rawValues = batchRes.data[SHEET_MASTER_BANDARA] || [];

    if (!rawValues || rawValues.length < START_ROW_MASTER) {
      const sheet = ss ? getOrCreateMasterBandaraSheet(ss) : null;
      if (sheet && sheet.getLastRow() >= START_ROW_MASTER) {
        const lastRow = sheet.getLastRow();
        const lastCol = Math.max(2, Math.min(10, sheet.getLastColumn()));
        rawValues = sheet.getRange(1, 1, lastRow, lastCol).getValues();
      }
    }

    list = parseMasterBandaraFromValues_(rawValues);
    const modCfg = getModuleConfig_('master_bandara');
    CacheManager_.set(cacheKey, list, modCfg ? modCfg.ttlSeconds : 600, {
      moduleKey: 'master_bandara',
      engine: engineUsed,
      savedAt: syncedAt
    });
  } catch (err) {
    Logger.log('Peringatan getMasterBandaraList: ' + err.toString());
  }

  return {
    data: list,
    cacheInfo: {
      hit: false,
      engine: engineUsed,
      syncedAt: syncedAt
    }
  };
}

/**
 * Membaca tab "Master Bandara" pada Spreadsheet Utama secara terpusat
 * (Kode IATA | Nama Bandara | Latitude | Longitude | Provinsi / Wilayah | Pengelola).
 */
function getMasterBandaraList(ssOptional, options) {
  const forceRefresh = options && typeof options === 'object' ? isForceRefreshFlag_(options) : false;
  return getMasterBandaraListWithMeta_(ssOptional, forceRefresh).data;
}

/**
 * Parsing tanggal input (YYYY-MM-DD / Date / string) menjadi Date lokal tanpa geser zona waktu
 */
function parseSafeDate(dateInput) {
  if (dateInput instanceof Date && !isNaN(dateInput.getTime())) {
    return dateInput;
  }
  const str = String(dateInput || '').trim();
  if (!str) return new Date();

  const isoMatch = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    return new Date(Number(isoMatch[1]), Number(isoMatch[2]) - 1, Number(isoMatch[3]));
  }
  const dmyMatch = str.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmyMatch) {
    return new Date(Number(dmyMatch[3]), Number(dmyMatch[2]) - 1, Number(dmyMatch[1]));
  }
  const parsed = new Date(str);
  return isNaN(parsed.getTime()) ? new Date() : parsed;
}

/**
 * Format Nomor Surat Keluar: [seq]/PBU-ND/[ROMAWI]/[TAHUN]
 */
function formatNomorSurat(docSeq, dateInput) {
  const d = parseSafeDate(dateInput);
  const bulanRomawi = ROMAN_MONTHS[d.getMonth()] || 'I';
  const tahun = d.getFullYear() || new Date().getFullYear();
  return `${docSeq}/PBU-ND/${bulanRomawi}/${tahun}`;
}

/**
 * Format Nomor Berita Acara: [000]/BA.SS/DOK-[IATA]/[ROMAWI]/[TAHUN]
 */
function formatNomorBA(docSeq, kodeBandara, dateInput) {
  const d = parseSafeDate(dateInput);
  const bulanRomawi = ROMAN_MONTHS[d.getMonth()] || 'I';
  const tahun = d.getFullYear() || new Date().getFullYear();
  const noPad = String(docSeq).padStart(3, '0');
  const kode = String(kodeBandara || 'SUB').trim().toUpperCase();
  return `${noPad}/BA.SS/DOK-${kode}/${bulanRomawi}/${tahun}`;
}

/**
 * Mencari baris pertama yang benar-benar kosong pada kolom inti (scan bottom-up dari lastRow ke startRow)
 * Mencegah data melompat jauh ke bawah akibat baris kosong berformat/bernomor pracetak.
 * @param {GoogleAppsScript.Spreadsheet.Sheet} sheet
 * @param {number} startRow - 1-based row index (misal 5 untuk transaksi, 2 untuk master)
 * @param {number[]} checkColIndices - 0-based column indices yang wajib kosong (misal [2, 3] untuk Col C & D)
 * @returns {number} 1-based row number siap tulis
 */
function findNextWriteRow(sheet, startRow, checkColIndices) {
  const lastRow = sheet.getLastRow();
  if (lastRow < startRow) {
    return startRow;
  }

  const maxColIndex = Math.max.apply(null, checkColIndices) + 1;
  const numRows = lastRow - startRow + 1;
  const values = sheet.getRange(startRow, 1, numRows, maxColIndex).getValues();

  let lastOccupiedOffset = -1;
  for (let i = values.length - 1; i >= 0; i--) {
    const row = values[i];
    const hasCoreData = checkColIndices.some(colIdx => String(row[colIdx] !== undefined && row[colIdx] !== null ? row[colIdx] : '').trim() !== '');
    if (hasCoreData) {
      lastOccupiedOffset = i;
      break;
    }
  }

  return lastOccupiedOffset === -1 ? startRow : startRow + lastOccupiedOffset + 1;
}

/**
 * Menghitung sinkronisasi nomor baris (Kolom A) dan nomor urut dinas (prefix Kolom C)
 * mulai dari startRow (Baris 5).
 * @param {GoogleAppsScript.Spreadsheet.Sheet} sheet
 * @param {number} startRow
 * @returns {{ nextRowNo: number, nextDocSeq: number }}
 */
function getNextNumbering(sheet, startRow) {
  const lastRow = sheet.getLastRow();
  if (lastRow < startRow) {
    return { nextRowNo: 1, nextDocSeq: 1 };
  }

  const numRows = lastRow - startRow + 1;
  const values = sheet.getRange(startRow, 1, numRows, 4).getValues();

  let maxRowNo = 0;
  let maxDocSeq = 0;

  for (let i = 0; i < values.length; i++) {
    const colA = values[i][0];
    const colC = String(values[i][2] || '').trim();
    const colD = String(values[i][3] || '').trim();

    // Abaikan baris pracetak kosong yang tidak memiliki Nomor (Col C) maupun Perihal/PT (Col D)
    if (!colC && !colD) continue;

    const parsedA = parseInt(String(colA || '').trim(), 10);
    if (!isNaN(parsedA) && parsedA > maxRowNo) {
      maxRowNo = parsedA;
    }

    if (colC) {
      const prefix = colC.split('/')[0];
      const digitsMatch = String(prefix || '').match(/\d+/);
      if (digitsMatch) {
        const parsedSeq = parseInt(digitsMatch[0], 10);
        if (!isNaN(parsedSeq) && parsedSeq > maxDocSeq) {
          maxDocSeq = parsedSeq;
        }
      }
    }
  }

  const nextRowNo = maxRowNo + 1;
  const nextDocSeq = maxDocSeq > 0 ? maxDocSeq + 1 : nextRowNo;
  return { nextRowNo: nextRowNo, nextDocSeq: nextDocSeq };
}

/**
 * Normalisasi string URL dokumen (menerima http/https dan drive/docs.google.com tanpa protokol)
 */
function normalizeDocUrlString(val) {
  if (val === null || val === undefined) return '';
  const str = String(val).trim();
  if (!str || str === '-' || str.toLowerCase() === 'null' || str.toLowerCase() === 'undefined') {
    return '';
  }
  if (/^https?:\/\//i.test(str)) {
    return str;
  }
  if (/^(drive|docs)\.google\.com\//i.test(str)) {
    return 'https://' + str;
  }
  return '';
}

/**
 * Normalisasi nama berkas untuk pencocokan Google Drive Smart Chip yang toleran spasi/ekstensi
 */
function normalizeDriveFileNameKey(name) {
  return String(name || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

/**
 * Mengecek apakah teks mentah pada sel tampak seperti label/nama berkas Drive Smart Chip
 */
function looksLikeDriveChipFilename(raw) {
  const str = String(raw || '').trim();
  if (!str || str.length < 3) return false;
  const lower = str.toLowerCase();
  if (
    str === '-' ||
    lower === 'null' ||
    lower === 'undefined' ||
    lower === 'pending' ||
    lower === 'belum ada berkas' ||
    lower === 'belum diunggah' ||
    lower === 'tidak ada'
  ) {
    return false;
  }
  return true;
}

/**
 * Mengambil peta URL Google Drive Smart Chip dari Google Sheets API v4 (jika Advanced Sheets Service aktif)
 * Mengembalikan Map<rowOffset:colOffset, url>
 */
function buildSheetsApiChipUrlMap(spreadsheetId, sheetName, startRow, startColLetter, endColLetter, numRows) {
  const chipMap = {};
  if (typeof Sheets === 'undefined' || !Sheets.Spreadsheets || typeof Sheets.Spreadsheets.get !== 'function') {
    return chipMap;
  }
  try {
    const endRow = startRow + numRows - 1;
    const rangeA1 = `'${sheetName}'!${startColLetter}${startRow}:${endColLetter}${endRow}`;
    const res = Sheets.Spreadsheets.get(spreadsheetId, {
      ranges: [rangeA1],
      fields: 'sheets.data.rowData.values.chipRuns'
    });
    const rowData = (res && res.sheets && res.sheets[0] && res.sheets[0].data && res.sheets[0].data[0] && res.sheets[0].data[0].rowData) || [];
    for (let r = 0; r < rowData.length; r++) {
      const cells = (rowData[r] && rowData[r].values) || [];
      for (let c = 0; c < cells.length; c++) {
        const chipRuns = (cells[c] && cells[c].chipRuns) || [];
        for (let k = 0; k < chipRuns.length; k++) {
          const uri =
            chipRuns[k] &&
            chipRuns[k].chip &&
            chipRuns[k].chip.richLinkProperties &&
            chipRuns[k].chip.richLinkProperties.uri;
          const validUri = normalizeDocUrlString(uri);
          if (validUri) {
            chipMap[`${r}:${c}`] = validUri;
            break;
          }
        }
      }
    }
  } catch (err) {
    Logger.log('Info Sheets API chipRuns tidak tersedia/dilewati: ' + err.toString());
  }
  return chipMap;
}

/**
 * Mengindeks berkas pada folder Google Drive target (termasuk 1 tingkat subfolder)
 * dengan caching ScriptCache 5 menit agar pembacaan Smart Chip cepat & ringan.
 */
function getDriveFolderFileIndex(folderIds, cacheKey) {
  const index = {};
  let cache = null;
  try {
    if (typeof CacheService !== 'undefined' && CacheService.getScriptCache) {
      cache = CacheService.getScriptCache();
      const cached = cache.get(cacheKey);
      if (cached) {
        return JSON.parse(cached);
      }
    }
  } catch (cacheErr) {
    Logger.log('Peringatan baca ScriptCache Drive index: ' + cacheErr.toString());
  }

  const visitedFolders = {};
  const scanFolder = function(folder, depth) {
    if (!folder) return;
    const fId = typeof folder.getId === 'function' ? folder.getId() : '';
    if (fId && visitedFolders[fId]) return;
    if (fId) visitedFolders[fId] = true;

    if (typeof folder.getFiles === 'function') {
      const files = folder.getFiles();
      while (files.hasNext()) {
        const file = files.next();
        const url = normalizeDocUrlString(file.getUrl());
        const name = file.getName();
        if (!url || !name) continue;
        const normKey = normalizeDriveFileNameKey(name);
        if (!index[normKey]) index[normKey] = url;
        const withoutExt = normKey.replace(/\.(pdf|docx?|xlsx?)$/i, '');
        if (withoutExt && !index[withoutExt]) index[withoutExt] = url;
      }
    }

    if (depth < 1 && typeof folder.getFolders === 'function') {
      const subFolders = folder.getFolders();
      while (subFolders.hasNext()) {
        scanFolder(subFolders.next(), depth + 1);
      }
    }
  };

  for (let i = 0; i < folderIds.length; i++) {
    const folderId = folderIds[i];
    if (!folderId) continue;
    try {
      const folder = DriveApp.getFolderById(folderId);
      scanFolder(folder, 0);
    } catch (err) {
      Logger.log('Peringatan akses folder Drive ' + folderId + ': ' + err.toString());
    }
  }

  try {
    if (cache) {
      const serialized = JSON.stringify(index);
      if (serialized.length < 95000) {
        cache.put(cacheKey, serialized, 300);
      }
    }
  } catch (putErr) {
    Logger.log('Peringatan tulis ScriptCache Drive index: ' + putErr.toString());
  }

  return index;
}

/**
 * Membersihkan cache indeks file Drive saat ada unggahan dokumen baru via doPost
 */
function invalidateDriveFileIndexCache() {
  try {
    if (typeof CacheService !== 'undefined' && CacheService.getScriptCache) {
      CacheService.getScriptCache().removeAll([
        'DRIVE_INDEX_SURAT_V1',
        'DRIVE_INDEX_BA_V1',
        'DRIVE_NAME_LOOKUP_V1'
      ]);
    }
  } catch (err) {
    // Abaikan jika CacheService tidak tersedia
  }
}

/**
 * Membuat resolver Smart Chip untuk 1 siklus doGet (Sheets API chipRuns -> Indeks Folder Drive -> getFilesByName)
 */
function createSmartChipResolver(folderIds, cacheKey, sheetsChipMap) {
  let folderIndex = null;
  let extraNameCache = null;
  let extraLookupCount = 0;
  let extraCacheDirty = false;
  const MAX_EXTRA_LOOKUPS = 40;

  const ensureFolderIndex = function() {
    if (folderIndex === null) {
      folderIndex = getDriveFolderFileIndex(folderIds, cacheKey);
    }
    return folderIndex;
  };

  const ensureExtraCache = function() {
    if (extraNameCache === null) {
      extraNameCache = {};
      try {
        if (typeof CacheService !== 'undefined' && CacheService.getScriptCache) {
          const cached = CacheService.getScriptCache().get('DRIVE_NAME_LOOKUP_V1');
          if (cached) extraNameCache = JSON.parse(cached);
        }
      } catch (e) {
        extraNameCache = {};
      }
    }
    return extraNameCache;
  };

  const resolve = function(rawValue, rowOffset, colOffset) {
    const chipKey = `${rowOffset}:${colOffset}`;
    if (sheetsChipMap && sheetsChipMap[chipKey]) {
      return sheetsChipMap[chipKey];
    }

    if (!looksLikeDriveChipFilename(rawValue)) return '';
    const rawStr = String(rawValue).trim();
    const normKey = normalizeDriveFileNameKey(rawStr);
    const noExtKey = normKey.replace(/\.(pdf|docx?|xlsx?)$/i, '');

    const idx = ensureFolderIndex();
    if (idx[normKey]) return idx[normKey];
    if (noExtKey && idx[noExtKey]) return idx[noExtKey];

    const extCache = ensureExtraCache();
    if (Object.prototype.hasOwnProperty.call(extCache, normKey)) {
      return extCache[normKey] || '';
    }

    if (extraLookupCount < MAX_EXTRA_LOOKUPS && typeof DriveApp !== 'undefined' && typeof DriveApp.getFilesByName === 'function') {
      extraLookupCount++;
      try {
        const files = DriveApp.getFilesByName(rawStr);
        if (files && files.hasNext()) {
          const url = normalizeDocUrlString(files.next().getUrl());
          extCache[normKey] = url;
          extraCacheDirty = true;
          return url;
        }
        extCache[normKey] = '';
        extraCacheDirty = true;
      } catch (err) {
        Logger.log('Peringatan DriveApp.getFilesByName: ' + err.toString());
      }
    }

    return '';
  };

  const flush = function() {
    if (!extraCacheDirty || !extraNameCache) return;
    try {
      if (typeof CacheService !== 'undefined' && CacheService.getScriptCache) {
        const serialized = JSON.stringify(extraNameCache);
        if (serialized.length < 95000) {
          CacheService.getScriptCache().put('DRIVE_NAME_LOOKUP_V1', serialized, 300);
        }
      }
    } catch (e) {
      // Abaikan kegagalan cache
    }
  };

  return { resolve: resolve, flush: flush };
}

/**
 * Helper Universal Ekstraksi URL Sel Google Sheets:
 * 1. Formula =HYPERLINK("url", "label")
 * 2. Rich Text Hyperlink level sel & level run (termasuk link tersemat)
 * 3. Nilai teks mentah (URL penuh https://... atau drive.google.com/... tanpa protokol)
 * 4. Google Drive Smart Chip (via Sheets API chipRuns atau indeks DriveApp)
 */
function extractCellUrl(rawValue, richTextValue, formulaValue, smartChipResolver, rowOffset, colOffset) {
  // 1. Cek formula =HYPERLINK("url", "label") atau petik tunggal
  if (formulaValue && typeof formulaValue === 'string') {
    const match = formulaValue.match(/HYPERLINK\(\s*["']([^"']+)["']/i);
    if (match && match[1]) {
      const normalizedFormulaUrl = normalizeDocUrlString(match[1]);
      if (normalizedFormulaUrl) return normalizedFormulaUrl;
    }
  }

  // 2. Cek Rich Text Hyperlink level sel & level run
  if (richTextValue) {
    try {
      const directUrl = typeof richTextValue.getLinkUrl === 'function' ? richTextValue.getLinkUrl() : null;
      const normalizedDirect = normalizeDocUrlString(directUrl);
      if (normalizedDirect) return normalizedDirect;

      if (typeof richTextValue.getRuns === 'function') {
        const runs = richTextValue.getRuns();
        for (let i = 0; i < runs.length; i++) {
          const runUrl = runs[i] && typeof runs[i].getLinkUrl === 'function' ? runs[i].getLinkUrl() : null;
          const normalizedRun = normalizeDocUrlString(runUrl);
          if (normalizedRun) return normalizedRun;
        }
      }
    } catch (e) {
      // Lanjut ke pengecekan nilai teks mentah
    }
  }

  // 3. Cek nilai teks mentah (URL penuh atau tanpa protokol)
  const normalizedRaw = normalizeDocUrlString(rawValue);
  if (normalizedRaw) return normalizedRaw;

  // 4. Fallback Google Drive Smart Chip (SpreadsheetApp tidak mengekspos URL Smart Chip via getRichTextValues)
  if (smartChipResolver && typeof smartChipResolver.resolve === 'function') {
    const chipUrl = smartChipResolver.resolve(rawValue, rowOffset, colOffset);
    if (chipUrl) return chipUrl;
  }

  return '';
}

/**
 * Mencari baris target untuk operasi update:
 * Prioritas 1: rowNumber (1-based) yang dikirim doGet (terverifikasi >= startRow)
 * Prioritas 2: Pencocokan tepat Nomor Surat / Nomor BA pada Kolom C mulai startRow
 * Prioritas 3: Fallback pencocokan No Urut pada Kolom A mulai startRow
 */
function findTargetRowForUpdate(sheet, startRow, rowNumber, docNumber, noUrut) {
  const lastRow = sheet.getLastRow();
  if (lastRow < startRow) return -1;

  const targetNum = String(docNumber || '').trim();
  const targetNo = String(noUrut || '').trim();

  const parsedRowNum = parseInt(String(rowNumber || ''), 10);
  if (!isNaN(parsedRowNum) && parsedRowNum >= startRow && parsedRowNum <= lastRow) {
    const rowPreview = sheet.getRange(parsedRowNum, 1, 1, 4).getValues()[0];
    const rowColA = String(rowPreview[0] || '').trim();
    const rowColC = String(rowPreview[2] || '').trim();
    const rowColD = String(rowPreview[3] || '').trim();
    if ((!targetNum || rowColC === targetNum) && (rowColC || rowColD || rowColA === targetNo)) {
      return parsedRowNum;
    }
  }

  const numRows = lastRow - startRow + 1;
  const data = sheet.getRange(startRow, 1, numRows, 3).getValues();

  if (targetNum) {
    for (let i = 0; i < data.length; i++) {
      if (String(data[i][2] || '').trim() === targetNum) {
        return startRow + i;
      }
    }
  }

  if (targetNo) {
    for (let i = 0; i < data.length; i++) {
      if (String(data[i][0] || '').trim() === targetNo) {
        return startRow + i;
      }
    }
  }

  return -1;
}

/**
 * Inisialisasi Sheet Master Bandara (5 kolom A:E) jika belum tersedia
 */
function getOrCreateMasterBandaraSheet(ss) {
  let sheet = ss.getSheetByName(SHEET_MASTER_BANDARA);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_MASTER_BANDARA);
    const headers = ['Kode IATA', 'Nama Bandara', 'Latitude', 'Longitude', 'Provinsi / Wilayah'];
    sheet.getRange(1, 1, 1, MASTER_TOTAL_COLS).setValues([headers]).setFontWeight('bold');
    if (MASTER_BANDARA_BAKU.length > 0) {
      sheet.getRange(START_ROW_MASTER, 1, MASTER_BANDARA_BAKU.length, MASTER_TOTAL_COLS).setValues(MASTER_BANDARA_BAKU);
    }
  }
  return sheet;
}

/**
 * Mencari data referensi koordinat bandara Indonesia dari kamus baku
 */
function lookupMasterCoords(kode, nama) {
  const cleanCode = String(kode || '').trim().toUpperCase();
  if (cleanCode) {
    for (let i = 0; i < MASTER_BANDARA_BAKU.length; i++) {
      if (MASTER_BANDARA_BAKU[i][0] === cleanCode) {
        return {
          kode: MASTER_BANDARA_BAKU[i][0],
          nama: MASTER_BANDARA_BAKU[i][1],
          lat: MASTER_BANDARA_BAKU[i][2],
          lng: MASTER_BANDARA_BAKU[i][3],
          provinsi: MASTER_BANDARA_BAKU[i][4]
        };
      }
    }
  }

  const normTarget = normalizeAirportKey(nama);
  if (normTarget) {
    for (let i = 0; i < MASTER_BANDARA_BAKU.length; i++) {
      const normRef = normalizeAirportKey(MASTER_BANDARA_BAKU[i][1]);
      if (normRef === normTarget || normRef.indexOf(normTarget) !== -1 || normTarget.indexOf(normRef) !== -1) {
        return {
          kode: MASTER_BANDARA_BAKU[i][0],
          nama: MASTER_BANDARA_BAKU[i][1],
          lat: MASTER_BANDARA_BAKU[i][2],
          lng: MASTER_BANDARA_BAKU[i][3],
          provinsi: MASTER_BANDARA_BAKU[i][4]
        };
      }
    }
  }
  return null;
}

/**
 * Menyimpan atau melengkapi koordinat bandara baru ke tab Master Bandara (A:E)
 */
function saveNewMasterBandara(ss, kodeBandara, namaBandara, latInput, lngInput, provinsiInput) {
  const kodeClean = String(kodeBandara || '').trim().toUpperCase();
  if (!kodeClean) return null;

  const ref = lookupMasterCoords(kodeClean, namaBandara);
  const namaClean = cleanNamaBandara(namaBandara || (ref ? ref.nama : kodeClean));
  const latVal = parseCoordValue(latInput) !== '' ? parseCoordValue(latInput) : (ref ? ref.lat : '');
  const lngVal = parseCoordValue(lngInput) !== '' ? parseCoordValue(lngInput) : (ref ? ref.lng : '');
  const provVal = String(provinsiInput || (ref ? ref.provinsi : '') || '').trim();

  const sheet = getOrCreateMasterBandaraSheet(ss);
  const lastRow = sheet.getLastRow();

  // Pastikan header 5 kolom sudah lengkap
  if (sheet.getLastColumn() < MASTER_TOTAL_COLS) {
    sheet.getRange(1, 1, 1, MASTER_TOTAL_COLS)
      .setValues([['Kode IATA', 'Nama Bandara', 'Latitude', 'Longitude', 'Provinsi / Wilayah']])
      .setFontWeight('bold');
  }

  if (lastRow >= START_ROW_MASTER) {
    const numRows = lastRow - START_ROW_MASTER + 1;
    const values = sheet.getRange(START_ROW_MASTER, 1, numRows, MASTER_TOTAL_COLS).getValues();
    for (let i = 0; i < values.length; i++) {
      if (String(values[i][0] || '').trim().toUpperCase() === kodeClean) {
        const targetRow = START_ROW_MASTER + i;
        const nextNama = namaClean || String(values[i][1] || '').trim();
        const nextLat = latVal !== '' ? latVal : parseCoordValue(values[i][2]);
        const nextLng = lngVal !== '' ? lngVal : parseCoordValue(values[i][3]);
        const nextProv = provVal || String(values[i][4] || '').trim();
        sheet.getRange(targetRow, 1, 1, MASTER_TOTAL_COLS).setValues([[kodeClean, nextNama, nextLat, nextLng, nextProv]]);
        return { kode: kodeClean, nama: nextNama, lat: nextLat, lng: nextLng, provinsi: nextProv };
      }
    }
  }

  const targetRow = findNextWriteRow(sheet, START_ROW_MASTER, [0, 1]);
  sheet.getRange(targetRow, 1, 1, MASTER_TOTAL_COLS).setValues([[kodeClean, namaClean, latVal, lngVal, provVal]]);
  return { kode: kodeClean, nama: namaClean, lat: latVal, lng: lngVal, provinsi: provVal };
}

/**
 * Upgrade tab Master Bandara eksisting dengan kolom Latitude, Longitude, dan Provinsi
 * TANPA menghapus baris bandara eksisting yang sudah tercatat.
 */
function upgradeMasterBandaraWithCoords() {
  const ss = getOperationalSpreadsheet();
  const sheet = getOrCreateMasterBandaraSheet(ss);

  const headers = ['Kode IATA', 'Nama Bandara', 'Latitude', 'Longitude', 'Provinsi / Wilayah'];
  sheet.getRange(1, 1, 1, MASTER_TOTAL_COLS).setValues([headers]).setFontWeight('bold');

  const lastRow = sheet.getLastRow();
  const existingCodes = new Set();

  if (lastRow >= START_ROW_MASTER) {
    const numRows = lastRow - START_ROW_MASTER + 1;
    const range = sheet.getRange(START_ROW_MASTER, 1, numRows, MASTER_TOTAL_COLS);
    const values = range.getValues();

    for (let i = 0; i < values.length; i++) {
      const kode = String(values[i][0] || '').trim().toUpperCase();
      const rawNama = String(values[i][1] || '').trim();
      if (!kode && !rawNama) continue;

      if (kode) existingCodes.add(kode);
      const ref = lookupMasterCoords(kode, rawNama);
      const curLat = parseCoordValue(values[i][2]);
      const curLng = parseCoordValue(values[i][3]);
      const curProv = String(values[i][4] || '').trim();

      values[i][0] = kode || (ref ? ref.kode : '');
      values[i][1] = rawNama ? cleanNamaBandara(rawNama) : (ref ? ref.nama : '');
      values[i][2] = curLat !== '' ? curLat : (ref ? ref.lat : '');
      values[i][3] = curLng !== '' ? curLng : (ref ? ref.lng : '');
      values[i][4] = curProv || (ref ? ref.provinsi : '');
    }

    range.setValues(values);
  }

  // Tambahkan bandara referensi baku yang belum ada di Master Bandara
  const rowsToInsert = MASTER_BANDARA_BAKU.filter(item => !existingCodes.has(item[0]));
  if (rowsToInsert.length > 0) {
    const nextRow = findNextWriteRow(sheet, START_ROW_MASTER, [0, 1]);
    sheet.getRange(nextRow, 1, rowsToInsert.length, MASTER_TOTAL_COLS).setValues(rowsToInsert);
  }

  return {
    status: 'success',
    upgradedExistingRows: Math.max(0, lastRow - START_ROW_MASTER + 1),
    addedStandardAirports: rowsToInsert.length
  };
}

/**
 * ==================== AUTENTIKASI, HASHING SHA-256 (SALT UNIK PER USER) & RBAC ====================
 */

let __runtimeLegacySaltFallback = null;

function getLegacyAuthPasswordSalt() {
  try {
    if (typeof PropertiesService !== 'undefined' && typeof PropertiesService.getScriptProperties === 'function') {
      const props = PropertiesService.getScriptProperties();
      const salt = props.getProperty('SUBDIT5_AUTH_PASSWORD_SALT');
      if (salt) return salt;
    }
  } catch (err) {
    Logger.log('Info ScriptProperties legacy salt fallback: ' + err.toString());
  }
  return __runtimeLegacySaltFallback || '';
}

function getAuthPepper() {
  try {
    if (typeof PropertiesService !== 'undefined' && typeof PropertiesService.getScriptProperties === 'function') {
      return String(PropertiesService.getScriptProperties().getProperty('AUTH_PEPPER') || '');
    }
  } catch (err) {
    Logger.log('Info ScriptProperties AUTH_PEPPER: ' + err.toString());
  }
  return '';
}

function normalizeNipString(raw) {
  return String(raw === null || raw === undefined ? '' : raw)
    .replace(/\s+/g, '')
    .trim();
}

function sha256Hex(rawInput) {
  const digest = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    String(rawInput || '')
  );
  return digest
    .map(function (byte) {
      const v = byte < 0 ? byte + 256 : byte;
      return ('0' + v.toString(16)).slice(-2);
    })
    .join('');
}

/**
 * Menghasilkan hash password format "salt$hash" dengan salt acak unik per user
 * ditambah pepper opsional dari Script Properties ("AUTH_PEPPER").
 */
function computePasswordHash(plainPassword) {
  const salt = Utilities.getUuid().replace(/-/g, '');
  const pepper = getAuthPepper();
  const hash = sha256Hex(salt + ':' + pepper + ':' + String(plainPassword || ''));
  return salt + '$' + hash;
}

/**
 * Verifikasi password terhadap hash tersimpan:
 * - Format baru: "salt$hash" (salt unik per akun + optional AUTH_PEPPER)
 * - Fallback legacy: 64-char SHA-256 dengan SUBDIT5_AUTH_PASSWORD_SALT lama
 */
function verifyPasswordHash(plainPassword, storedHash) {
  const stored = String(storedHash || '').trim();
  if (!stored) return false;

  const sepIdx = stored.indexOf('$');
  if (sepIdx > 0 && sepIdx < stored.length - 1) {
    const salt = stored.slice(0, sepIdx);
    const expectedHash = stored.slice(sepIdx + 1);
    const pepper = getAuthPepper();
    const computedHash = sha256Hex(salt + ':' + pepper + ':' + String(plainPassword || ''));
    return timingSafeEqualString(expectedHash, computedHash);
  }

  // Fallback kompatibilitas baris lama yang belum memakai format salt$hash
  const legacySalt = getLegacyAuthPasswordSalt();
  if (!legacySalt) return false;
  const legacyComputed = sha256Hex(legacySalt + String(plainPassword || ''));
  return timingSafeEqualString(stored, legacyComputed);
}

function timingSafeEqualString(a, b) {
  const s1 = String(a || '');
  const s2 = String(b || '');
  if (s1.length !== s2.length || s1.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < s1.length; i++) {
    diff |= s1.charCodeAt(i) ^ s2.charCodeAt(i);
  }
  return diff === 0;
}

function formatIsoNow() {
  return new Date().toISOString();
}

function getLoginFailCacheKey(nip) {
  return AUTH_LOGIN_FAIL_PREFIX + normalizeNipString(nip);
}

function getLoginFailCount(nip) {
  const key = getLoginFailCacheKey(nip);
  if (key === AUTH_LOGIN_FAIL_PREFIX) return 0;
  try {
    if (typeof CacheService !== 'undefined' && typeof CacheService.getScriptCache === 'function') {
      const raw = CacheService.getScriptCache().get(key);
      const count = parseInt(String(raw || '0'), 10);
      return isNaN(count) || count < 0 ? 0 : count;
    }
  } catch (err) {
    Logger.log('Gagal membaca rate limit login: ' + err.toString());
  }
  return 0;
}

function incrementLoginFailCount(nip) {
  const key = getLoginFailCacheKey(nip);
  if (key === AUTH_LOGIN_FAIL_PREFIX) return 0;
  const nextCount = getLoginFailCount(nip) + 1;
  try {
    if (typeof CacheService !== 'undefined' && typeof CacheService.getScriptCache === 'function') {
      CacheService.getScriptCache().put(key, String(nextCount), AUTH_LOGIN_LOCKOUT_SEC);
    }
  } catch (err) {
    Logger.log('Gagal menyimpan rate limit login: ' + err.toString());
  }
  return nextCount;
}

function clearLoginFailCount(nip) {
  const key = getLoginFailCacheKey(nip);
  if (key === AUTH_LOGIN_FAIL_PREFIX) return;
  try {
    if (typeof CacheService !== 'undefined' && typeof CacheService.getScriptCache === 'function') {
      const cache = CacheService.getScriptCache();
      if (typeof cache.remove === 'function') {
        cache.remove(key);
      } else if (typeof cache.removeAll === 'function') {
        cache.removeAll([key]);
      }
    }
  } catch (err) {
    Logger.log('Gagal menghapus rate limit login: ' + err.toString());
  }
}

/**
 * Memastikan tab Master User ada di Spreadsheet Auth Pribadi (getAuthSpreadsheet()).
 * Tidak pernah menggunakan Spreadsheet operasional kantor.
 */
function ensureMasterUserSheet(authSsArg) {
  const authSs = authSsArg || getAuthSpreadsheet();
  let sheet = authSs.getSheetByName(SHEET_MASTER_USER);
  if (!sheet) {
    sheet = authSs.insertSheet(SHEET_MASTER_USER);
    const headerRange = sheet.getRange(1, 1, 1, MASTER_USER_TOTAL_COLS);
    headerRange.setValues([MASTER_USER_HEADERS]);
    if (typeof headerRange.setFontWeight === 'function') {
      headerRange.setFontWeight('bold');
    }

    const nowIso = formatIsoNow();
    const seedRows = INITIAL_USERS.map(function (u) {
      const nipStr = normalizeNipString(u.nip);
      const roleStr = nipStr === OWNER_LOCKED_NIP ? 'OWNER' : String(u.role || 'USER').toUpperCase();
      const statusStr = nipStr === OWNER_LOCKED_NIP
        ? 'AKTIF'
        : (nipStr ? String(u.status || 'AKTIF').toUpperCase() : 'NONAKTIF');
      // Salt unik per akun sehingga dua akun dengan password awal sama menghasilkan hash berbeda
      const uniqueUserHash = computePasswordHash(DEFAULT_USER_PASSWORD);
      return [
        nipStr,
        String(u.nama || '').trim(),
        String(u.pangkat || '').trim(),
        roleStr,
        uniqueUserHash,
        statusStr,
        nowIso
      ];
    });

    if (seedRows.length > 0) {
      const nipColRange = sheet.getRange(START_ROW_MASTER, 1, seedRows.length, 1);
      if (typeof nipColRange.setNumberFormat === 'function') {
        nipColRange.setNumberFormat('@');
      }
      sheet.getRange(START_ROW_MASTER, 1, seedRows.length, MASTER_USER_TOTAL_COLS).setValues(seedRows);
    }
  }
  return sheet;
}

function parseMasterUserRows_(dataValues) {
  const users = [];
  const rows = Array.isArray(dataValues) ? dataValues : [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i] || [];
    const nip = normalizeNipString(r[0]);
    const nama = String(r[1] || '').trim();
    if (!nip && !nama) continue;
    const isLockedOwner = nip === OWNER_LOCKED_NIP;
    const rawRole = String(r[3] || 'USER').trim().toUpperCase();
    const role = isLockedOwner ? 'OWNER' : (rawRole === 'ADMIN' ? 'ADMIN' : 'USER');
    const rawStatus = String(r[5] || 'NONAKTIF').trim().toUpperCase();
    const status = isLockedOwner ? 'AKTIF' : (rawStatus === 'AKTIF' && nip ? 'AKTIF' : 'NONAKTIF');
    users.push({
      rowNumber: START_ROW_MASTER + i,
      nip: nip,
      nama: nama,
      pangkat: String(r[2] || '').trim(),
      role: role,
      passwordHash: String(r[4] || '').trim(),
      status: status,
      updatedAt: r[6] instanceof Date ? r[6].toISOString() : String(r[6] || '').trim()
    });
  }
  return users;
}

function readAllMasterUsers(authSsArg) {
  const authSs = authSsArg || getAuthSpreadsheet();
  const sheet = ensureMasterUserSheet(authSs);
  const lastRow = sheet.getLastRow();
  if (lastRow < START_ROW_MASTER) {
    return { sheet: sheet, users: [] };
  }
  const numRows = lastRow - START_ROW_MASTER + 1;
  const values = sheet.getRange(START_ROW_MASTER, 1, numRows, MASTER_USER_TOTAL_COLS).getValues();
  return { sheet: sheet, users: parseMasterUserRows_(values) };
}

/**
 * Jalur baca cepat Master User via SheetsEngine_ (Sheets API v4 tanpa cache bersama,
 * hanya memoization per-request). Fallback otomatis ke ensureMasterUserSheet bila belum ter-seed.
 */
function readAllMasterUsersFast_() {
  const res = readAuthTabValuesFast_(SHEET_MASTER_USER, 'G', ensureMasterUserSheet, true);
  const allRows = Array.isArray(res.values) ? res.values : [];
  const dataRows = allRows.length >= START_ROW_MASTER ? allRows.slice(START_ROW_MASTER - 1) : [];
  return {
    users: parseMasterUserRows_(dataRows),
    engine: res.engine || 'spreadsheet_app'
  };
}

function sanitizePublicUser(u) {
  return {
    rowNumber: u.rowNumber,
    nip: u.nip,
    nama: u.nama,
    pangkat: u.pangkat,
    role: u.role,
    status: u.status,
    updatedAt: u.updatedAt || ''
  };
}

function getAuthSessionFromCache(token) {
  const cleanToken = String(token || '').trim();
  if (!cleanToken) return null;
  try {
    if (typeof CacheService !== 'undefined' && typeof CacheService.getScriptCache === 'function') {
      const raw = CacheService.getScriptCache().get(AUTH_CACHE_PREFIX + cleanToken);
      if (!raw) return null;
      return JSON.parse(raw);
    }
  } catch (err) {
    Logger.log('Gagal membaca sesi auth dari cache: ' + err.toString());
  }
  return null;
}

function saveAuthSessionToCache(token, userObj) {
  const cleanToken = String(token || '').trim();
  if (!cleanToken) return;
  try {
    if (typeof CacheService !== 'undefined' && typeof CacheService.getScriptCache === 'function') {
      CacheService.getScriptCache().put(
        AUTH_CACHE_PREFIX + cleanToken,
        JSON.stringify({
          nip: userObj.nip,
          nama: userObj.nama,
          pangkat: userObj.pangkat,
          role: userObj.role
        }),
        AUTH_SESSION_TTL_SEC
      );
    }
  } catch (err) {
    Logger.log('Gagal menyimpan sesi auth ke cache: ' + err.toString());
  }
}

function deleteAuthSessionFromCache(token) {
  const cleanToken = String(token || '').trim();
  if (!cleanToken) return;
  try {
    if (typeof CacheService !== 'undefined' && typeof CacheService.getScriptCache === 'function') {
      const cache = CacheService.getScriptCache();
      if (typeof cache.remove === 'function') {
        cache.remove(AUTH_CACHE_PREFIX + cleanToken);
      } else if (typeof cache.removeAll === 'function') {
        cache.removeAll([AUTH_CACHE_PREFIX + cleanToken]);
      }
    }
  } catch (err) {
    Logger.log('Gagal menghapus sesi auth dari cache: ' + err.toString());
  }
}

/**
 * Memverifikasi token sesi dan menyegarkan peran + status terbaru langsung dari
 * tab Master User pada Spreadsheet Auth Pribadi (getAuthSpreadsheet()).
 */
function resolveActiveSessionUser(token) {
  const cleanToken = String(token || '').trim();
  if (!cleanToken) return null;

  const cached = getAuthSessionFromCache(cleanToken);
  if (!cached || !cached.nip) return null;

  const targetNip = normalizeNipString(cached.nip);
  const { users } = readAllMasterUsersFast_();
  const freshUser = users.find(function (u) {
    return u.nip === targetNip;
  });

  if (!freshUser || freshUser.status !== 'AKTIF') {
    deleteAuthSessionFromCache(cleanToken);
    return null;
  }

  saveAuthSessionToCache(cleanToken, freshUser);
  return freshUser;
}

function requireAuthorizedRole(token, allowedRoles) {
  const user = resolveActiveSessionUser(token);
  if (!user) {
    return {
      ok: false,
      response: jsonResponse({
        status: 'error',
        code: 401,
        message: 'Sesi tidak valid atau telah berakhir. Silakan masuk kembali.'
      })
    };
  }
  const normalizedUserRole = String(user.role || '').trim().toUpperCase();
  const normalizedAllowed = Array.isArray(allowedRoles)
    ? allowedRoles.map(function (r) { return String(r || '').trim().toUpperCase(); }).filter(Boolean)
    : null;
  if (normalizedAllowed && normalizedAllowed.indexOf(normalizedUserRole) === -1) {
    const isOwnerOnly = normalizedAllowed.length === 1 && normalizedAllowed[0] === 'OWNER';
    return {
      ok: false,
      response: jsonResponse({
        status: 'error',
        code: 403,
        message: isOwnerOnly
          ? 'Akses ditolak. Fitur ini hanya tersedia untuk akun OWNER.'
          : 'Akses ditolak. Akun Anda hanya memiliki hak lihat.'
      })
    };
  }
  return { ok: true, user: user };
}

function handleVerifySessionRequest(token) {
  const user = resolveActiveSessionUser(token);
  if (!user) {
    return jsonResponse({
      status: 'unauthorized',
      code: 401,
      message: 'Sesi tidak valid atau telah berakhir.'
    });
  }
  return jsonResponse({
    status: 'success',
    user: {
      nip: user.nip,
      nama: user.nama,
      pangkat: user.pangkat,
      role: user.role,
      status: user.status
    }
  });
}

function handleGetUsersRequest(token) {
  const auth = requireAuthorizedRole(token, ['OWNER']);
  if (!auth.ok) return auth.response;

  const { users } = readAllMasterUsersFast_();
  const publicUsers = users.map(sanitizePublicUser);
  return jsonResponse({
    status: 'success',
    users: publicUsers,
    data: publicUsers
  });
}

/**
 * ==================== LOCK HELPER, LOG AKTIVITAS, AKSES TARIF BUBU, DSP GRANULAR & NOTIFIKASI ====================
 */

function withScriptLock(fn, waitMs) {
  if (__activeScriptLockDepth > 0) {
    return fn();
  }
  const lock = LockService.getScriptLock();
  const acquired = lock.tryLock(waitMs || 15000);
  if (!acquired) {
    throw new Error('Server sedang sibuk memproses antrean penyimpanan lain. Silakan coba beberapa detik lagi.');
  }
  __activeScriptLockDepth++;
  try {
    return fn();
  } finally {
    __activeScriptLockDepth = Math.max(0, __activeScriptLockDepth - 1);
    try {
      if (lock && typeof lock.releaseLock === 'function') {
        lock.releaseLock();
      }
    } catch (relErr) {
      if (typeof console !== 'undefined' && typeof console.error === 'function') {
        console.error('withScriptLock releaseLock warning:', relErr && relErr.stack ? relErr.stack : String(relErr));
      }
    }
  }
}

function formatJakartaTimestamp(dateObj) {
  const isValidDate = dateObj && Object.prototype.toString.call(dateObj) === '[object Date]' && !isNaN(dateObj.getTime());
  const d = isValidDate ? dateObj : new Date();
  try {
    if (typeof Utilities !== 'undefined' && typeof Utilities.formatDate === 'function') {
      return Utilities.formatDate(d, 'Asia/Jakarta', 'yyyy-MM-dd HH:mm:ss');
    }
  } catch (err) {
    // Fallback pure JS UTC+7
  }
  const jkt = new Date(d.getTime() + 7 * 60 * 60 * 1000);
  const pad = function (n) { return String(n).padStart(2, '0'); };
  return (
    jkt.getUTCFullYear() + '-' +
    pad(jkt.getUTCMonth() + 1) + '-' +
    pad(jkt.getUTCDate()) + ' ' +
    pad(jkt.getUTCHours()) + ':' +
    pad(jkt.getUTCMinutes()) + ':' +
    pad(jkt.getUTCSeconds())
  );
}

function parseJakartaTimestampMs(tsStr) {
  const clean = String(tsStr || '').trim();
  if (!clean) return 0;
  const match = clean.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/);
  if (match) {
    return Date.UTC(
      Number(match[1]),
      Number(match[2]) - 1,
      Number(match[3]),
      Number(match[4]) - 7,
      Number(match[5]),
      Number(match[6])
    );
  }
  const parsed = Date.parse(clean);
  return isNaN(parsed) ? 0 : parsed;
}

function generateCompactId(prefix, dateObj) {
  const ts = formatJakartaTimestamp(dateObj);
  const compactTs = ts.replace(/[-:]/g, '').replace(' ', '-');
  const randSuffix = Utilities.getUuid().replace(/-/g, '').slice(0, 4).toUpperCase();
  return prefix + '-' + compactTs + '-' + randSuffix;
}

function isBubuApproverNip(nip) {
  const clean = normalizeNipString(nip);
  return Boolean(clean && BUBU_APPROVER_NIPS.indexOf(clean) !== -1);
}

/**
 * Helper granular izin mutasi modul:
 * - Modul 'DSP' terbuka penuh (CREATE, UPDATE, UPLOAD, DELETE) untuk seluruh akun AKTIF (USER, ADMIN, OWNER).
 * - Modul operasional lain tetap terbatas pada OWNER & ADMIN.
 */
function canMutateModule(user, moduleKey, actionType) {
  if (!user) return false;
  const status = String(user.status || '').trim().toUpperCase();
  const role = String(user.role || '').trim().toUpperCase();
  if (status !== 'AKTIF') return false;
  const mod = String(moduleKey || '').trim().toUpperCase();
  const act = String(actionType || '').trim().toUpperCase();
  if (
    mod === 'DSP' ||
    mod.indexOf('DSP-') === 0 ||
    mod.indexOf('DSP_') === 0 ||
    mod === 'BA_ASISTENSI_DSP'
  ) {
    return ['USER', 'ADMIN', 'OWNER'].indexOf(role) !== -1 &&
      ['CREATE', 'UPDATE', 'UPLOAD', 'DELETE'].indexOf(act) !== -1;
  }
  return ['OWNER', 'ADMIN'].indexOf(role) !== -1;
}

function requireModuleMutation(token, moduleKey, actionType) {
  const user = resolveActiveSessionUser(token);
  if (!user) {
    return {
      ok: false,
      response: jsonResponse({
        status: 'error',
        code: 401,
        message: 'Sesi tidak valid atau telah berakhir. Silakan masuk kembali.'
      })
    };
  }
  if (!canMutateModule(user, moduleKey, actionType)) {
    return {
      ok: false,
      response: jsonResponse({
        status: 'error',
        code: 403,
        message: 'Akses ditolak. Akun Anda hanya memiliki hak lihat pada modul ini.'
      })
    };
  }
  return { ok: true, user: user };
}

/**
 * Memastikan tab Log Aktivitas tersedia di Spreadsheet Auth Pribadi (getAuthSpreadsheet()).
 */
function ensureActivityLogSheet(authSsArg) {
  const authSs = authSsArg || getAuthSpreadsheet();
  let sheet = authSs.getSheetByName(SHEET_ACTIVITY_LOG);
  if (!sheet) {
    sheet = authSs.insertSheet(SHEET_ACTIVITY_LOG);
  }
  const hasHeader = sheet.getLastRow() >= 1 &&
    String(sheet.getRange(1, 1).getValues()[0][0] || '').trim() !== '';
  if (!hasHeader) {
    const headerRange = sheet.getRange(1, 1, 1, ACTIVITY_LOG_TOTAL_COLS);
    headerRange.setValues([ACTIVITY_LOG_HEADERS]);
    if (typeof headerRange.setFontWeight === 'function') {
      headerRange.setFontWeight('bold');
    }
  }
  return sheet;
}

/**
 * Mencatat audit log mutasi ke tab Log Aktivitas di Spreadsheet Auth Pribadi.
 */
function appendActivityLog(user, modul, aksi, refDokumen, ringkasan) {
  try {
    return withScriptLock(function () {
      const sheet = ensureActivityLogSheet(getAuthSpreadsheet());
      const now = new Date();
      const logId = generateCompactId('LOG', now);
      const timestamp = formatJakartaTimestamp(now);
      const nip = normalizeNipString(user && user.nip ? user.nip : '');
      const nama = String(user && user.nama ? user.nama : '-').trim();
      const role = String(user && user.role ? user.role : '-').trim().toUpperCase();
      const safeModul = String(modul || '-').trim();
      const safeAksi = String(aksi || '-').trim().toUpperCase();
      const safeRef = String(refDokumen || '-').trim();
      const safeSummary = String(ringkasan || '-').trim().slice(0, 600);

      const nextRow = findNextWriteRow(sheet, START_ROW_MASTER, [0, 1]);
      const nipCell = sheet.getRange(nextRow, 3);
      if (typeof nipCell.setNumberFormat === 'function') {
        nipCell.setNumberFormat('@');
      }
      sheet.getRange(nextRow, 1, 1, ACTIVITY_LOG_TOTAL_COLS).setValues([[
        logId,
        timestamp,
        nip,
        nama,
        role,
        safeModul,
        safeAksi,
        safeRef,
        safeSummary
      ]]);
      invalidateRequestAuthMemo_(SHEET_ACTIVITY_LOG);
      return logId;
    });
  } catch (err) {
    Logger.log('Peringatan gagal mencatat Log Aktivitas: ' + err.toString());
    return '';
  }
}

/**
 * Helper wajib sebelum aksi hapus data (khususnya DSP & modul operasional):
 * mencatat ringkasan snapshot baris sebelum baris dihapus.
 */
function logBeforeDelete(user, modulName, refDokumen, rowSnapshotObj) {
  let snapshotText = '';
  if (rowSnapshotObj && typeof rowSnapshotObj === 'object') {
    const parts = [];
    Object.keys(rowSnapshotObj).forEach(function (k) {
      const v = rowSnapshotObj[k];
      if (v !== undefined && v !== null && String(v).trim() !== '') {
        parts.push(k + ': ' + String(v).trim());
      }
    });
    snapshotText = parts.join(' | ');
  } else {
    snapshotText = String(rowSnapshotObj || '').trim();
  }
  const summary = snapshotText
    ? 'Hapus baris — ' + snapshotText
    : 'Menghapus dokumen ' + String(refDokumen || '-');
  return appendActivityLog(
    user,
    String(modulName || 'Dokumen Standar Pelayanan').trim(),
    'HAPUS',
    String(refDokumen || '-').trim(),
    summary
  );
}

function isActivityLogHiddenFromAdmin(entry) {
  if (!entry) return false;
  const modulLower = String(entry.modul || '').trim().toLowerCase();
  const aksiUpper = String(entry.aksi || '').trim().toUpperCase();
  if (modulLower === 'manajemen pegawai') return true;
  if (ADMIN_HIDDEN_LOG_ACTIONS.indexOf(aksiUpper) !== -1) return true;
  return false;
}

function handleGetActivityLogsRequest(token, params) {
  const user = resolveActiveSessionUser(token);
  if (!user) {
    return jsonResponse({
      status: 'error',
      code: 401,
      message: 'Sesi tidak valid atau telah berakhir. Silakan masuk kembali.'
    });
  }
  const logViewerRole = String(user.role || '').trim().toUpperCase();
  if (logViewerRole === 'USER' || (logViewerRole !== 'OWNER' && logViewerRole !== 'ADMIN')) {
    return jsonResponse({
      status: 'error',
      code: 403,
      message: 'Akses ditolak. Hanya Admin dan Owner yang dapat melihat Log Aktivitas.'
    });
  }

  const p = params || {};
  const filterModul = String(p.modul || '').trim().toLowerCase();
  const filterAksi = String(p.aksi || '').trim().toUpperCase();
  const filterSearch = String(p.search || '').trim().toLowerCase();
  const filterDateFrom = String(p.dateFrom || '').trim();
  const filterDateTo = String(p.dateTo || '').trim();
  const rawLimit = parseInt(String(p.limit || '200'), 10);
  const limit = (!isNaN(rawLimit) && rawLimit > 0) ? Math.min(rawLimit, 1000) : 200;

  const authRead = readAuthTabValuesFast_(SHEET_ACTIVITY_LOG, 'I', ensureActivityLogSheet, false);
  const allLogRows = Array.isArray(authRead.values) ? authRead.values : [];
  let items = [];

  if (allLogRows.length >= START_ROW_MASTER) {
    const values = allLogRows.slice(START_ROW_MASTER - 1);
    for (let i = 0; i < values.length; i++) {
      const r = values[i];
      const logId = String(r[0] || '').trim();
      const tsVal = r[1] instanceof Date ? formatJakartaTimestamp(r[1]) : String(r[1] || '').trim();
      if (!logId && !tsVal) continue;

      const entry = {
        logId: logId,
        timestamp: tsVal,
        nip: normalizeNipString(r[2]),
        nama: String(r[3] || '').trim(),
        role: String(r[4] || '').trim().toUpperCase(),
        modul: String(r[5] || '').trim(),
        aksi: String(r[6] || '').trim().toUpperCase(),
        refDokumen: String(r[7] || '').trim(),
        ringkasan: String(r[8] || '').trim(),
        _rowOrder: i
      };

      // Filter ketat di sisi server: ADMIN tidak pernah menerima log Manajemen Pegawai / sensitif OWNER
      if (user.role === 'ADMIN' && isActivityLogHiddenFromAdmin(entry)) {
        continue;
      }

      if (filterModul && filterModul !== 'all' && entry.modul.toLowerCase() !== filterModul) {
        continue;
      }
      if (filterAksi && filterAksi !== 'ALL' && entry.aksi !== filterAksi) {
        continue;
      }
      if (filterDateFrom) {
        const entryDate = entry.timestamp.slice(0, 10);
        if (entryDate && entryDate < filterDateFrom) continue;
      }
      if (filterDateTo) {
        const entryDate = entry.timestamp.slice(0, 10);
        if (entryDate && entryDate > filterDateTo) continue;
      }
      if (filterSearch) {
        const hay = [
          entry.logId,
          entry.timestamp,
          entry.nip,
          entry.nama,
          entry.role,
          entry.modul,
          entry.aksi,
          entry.refDokumen,
          entry.ringkasan
        ].join(' ').toLowerCase();
        if (hay.indexOf(filterSearch) === -1) continue;
      }

      items.push(entry);
    }
  }

  // Urutkan terbaru terlebih dahulu (descending)
  items.sort(function (a, b) {
    const diff = parseJakartaTimestampMs(b.timestamp) - parseJakartaTimestampMs(a.timestamp);
    if (diff !== 0) return diff;
    return b._rowOrder - a._rowOrder;
  });

  const totalMatched = items.length;
  const sliced = items.slice(0, limit).map(function (it) {
    return {
      logId: it.logId,
      timestamp: it.timestamp,
      nip: it.nip,
      nama: it.nama,
      role: it.role,
      modul: it.modul,
      aksi: it.aksi,
      refDokumen: it.refDokumen,
      ringkasan: it.ringkasan
    };
  });

  return jsonResponse({
    status: 'success',
    role: user.role,
    total: totalMatched,
    logs: sliced,
    data: sliced
  });
}

/**
 * Memastikan tab Akses Tarif BUBU tersedia di Spreadsheet Auth Pribadi (getAuthSpreadsheet())
 * lengkap dengan kolom ExpiresAt di kolom ke-10 (J) tanpa merusak data lama.
 */
function ensureBubuAccessSheet(authSsArg) {
  const authSs = authSsArg || getAuthSpreadsheet();
  let sheet = authSs.getSheetByName(SHEET_BUBU_ACCESS);
  if (!sheet) {
    sheet = authSs.insertSheet(SHEET_BUBU_ACCESS);
  }
  const hasHeader = sheet.getLastRow() >= 1 &&
    String(sheet.getRange(1, 1).getValues()[0][0] || '').trim() !== '';
  if (!hasHeader) {
    const headerRange = sheet.getRange(1, 1, 1, BUBU_ACCESS_TOTAL_COLS);
    headerRange.setValues([BUBU_ACCESS_HEADERS]);
    if (typeof headerRange.setFontWeight === 'function') {
      headerRange.setFontWeight('bold');
    }
  } else {
    const expiresHeaderCell = sheet.getRange(1, BUBU_ACCESS_TOTAL_COLS);
    const existingExpiresHeader = String(expiresHeaderCell.getValues()[0][0] || '').trim();
    if (existingExpiresHeader !== 'ExpiresAt') {
      expiresHeaderCell.setValue('ExpiresAt');
      if (typeof expiresHeaderCell.setFontWeight === 'function') {
        expiresHeaderCell.setFontWeight('bold');
      }
    }
  }
  return sheet;
}

function resolveBubuNowDate(options) {
  const candidate = options && options._nowDate;
  if (candidate && Object.prototype.toString.call(candidate) === '[object Date]' && !isNaN(candidate.getTime())) {
    return candidate;
  }
  return new Date();
}

function computeBubuExpiresAt(timestampVal, storedExpiresAtVal) {
  const timestampStr = timestampVal instanceof Date
    ? formatJakartaTimestamp(timestampVal)
    : String(timestampVal || '').trim();
  const timestampMs = timestampVal instanceof Date
    ? timestampVal.getTime()
    : parseJakartaTimestampMs(timestampStr);

  const storedStr = storedExpiresAtVal instanceof Date
    ? formatJakartaTimestamp(storedExpiresAtVal)
    : String(storedExpiresAtVal || '').trim();
  const storedMs = storedExpiresAtVal instanceof Date
    ? storedExpiresAtVal.getTime()
    : parseJakartaTimestampMs(storedStr);

  if (storedMs > 0) {
    return {
      timestampStr: timestampStr,
      timestampMs: timestampMs,
      expiresAt: formatJakartaTimestamp(new Date(storedMs)),
      expiresAtMs: storedMs
    };
  }

  if (timestampMs > 0) {
    const fallbackMs = timestampMs + BUBU_ACCESS_DURATION_MS;
    return {
      timestampStr: timestampStr,
      timestampMs: timestampMs,
      expiresAt: formatJakartaTimestamp(new Date(fallbackMs)),
      expiresAtMs: fallbackMs
    };
  }

  return {
    timestampStr: timestampStr,
    timestampMs: 0,
    expiresAt: '',
    expiresAtMs: 0
  };
}

function parseBubuAccessRows_(dataValues) {
  const requests = [];
  const rows = Array.isArray(dataValues) ? dataValues : [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i] || [];
    const reqId = String(r[0] || '').trim();
    const nip = normalizeNipString(r[2]);
    if (!reqId && !nip) continue;
    const timing = computeBubuExpiresAt(r[1], r[9]);
    requests.push({
      rowNumber: START_ROW_MASTER + i,
      requestId: reqId,
      timestamp: timing.timestampStr,
      timestampMs: timing.timestampMs,
      nip: nip,
      nama: String(r[3] || '').trim(),
      sessionTokenHash: String(r[4] || '').trim(),
      status: String(r[5] || '').trim().toUpperCase(),
      processedByNip: normalizeNipString(r[6]),
      processedByNama: String(r[7] || '').trim(),
      processedAt: r[8] instanceof Date ? formatJakartaTimestamp(r[8]) : String(r[8] || '').trim(),
      expiresAt: timing.expiresAt,
      expiresAtMs: timing.expiresAtMs
    });
  }
  return requests;
}

function readAllBubuAccessRequests(authSsArg) {
  const sheet = ensureBubuAccessSheet(authSsArg || getAuthSpreadsheet());
  const lastRow = sheet.getLastRow();
  if (lastRow < START_ROW_MASTER) {
    return { sheet: sheet, requests: [] };
  }
  const numRows = lastRow - START_ROW_MASTER + 1;
  const values = sheet.getRange(START_ROW_MASTER, 1, numRows, BUBU_ACCESS_TOTAL_COLS).getValues();
  return { sheet: sheet, requests: parseBubuAccessRows_(values) };
}

/**
 * Jalur baca cepat Akses Tarif BUBU via SheetsEngine_ (Sheets API v4 tanpa cache bersama,
 * hanya memoization per-request) agar evaluasi 24 jam selalu real-time.
 */
function readAllBubuAccessRequestsFast_() {
  const res = readAuthTabValuesFast_(SHEET_BUBU_ACCESS, 'J', ensureBubuAccessSheet, false);
  const allRows = Array.isArray(res.values) ? res.values : [];
  const dataRows = allRows.length >= START_ROW_MASTER ? allRows.slice(START_ROW_MASTER - 1) : [];
  return {
    requests: parseBubuAccessRows_(dataRows),
    engine: res.engine || 'spreadsheet_app'
  };
}

function evaluateBubuAccessForUser(user, token, options) {
  const emptyResult = {
    hasAccess: false,
    accessStatus: 'NONE',
    requestId: '',
    requestedAt: '',
    expiresAt: '',
    remainingSeconds: 0,
    processedLabel: ''
  };
  if (!user) {
    return emptyResult;
  }
  if (user.role === 'OWNER' || user.role === 'ADMIN' || isBubuApproverNip(user.nip)) {
    return {
      hasAccess: true,
      accessStatus: 'BYPASS',
      requestId: '',
      requestedAt: '',
      expiresAt: '',
      remainingSeconds: 0,
      processedLabel: ''
    };
  }

  const nowMs = resolveBubuNowDate(options).getTime();
  const { requests } = readAllBubuAccessRequestsFast_();
  // Validasi persetujuan BUBU berdasarkan NIP & ExpiresAt (tidak terikat SessionTokenHash)
  const userMatches = requests.filter(function (r) {
    return r.nip === user.nip;
  });

  if (userMatches.length === 0) {
    return emptyResult;
  }

  const latest = userMatches[userMatches.length - 1];
  const isExpiredByClock = latest.expiresAtMs > 0 && nowMs > latest.expiresAtMs;

  if (latest.status === 'APPROVED') {
    if (!isExpiredByClock) {
      return {
        hasAccess: true,
        accessStatus: 'APPROVED',
        requestId: latest.requestId,
        requestedAt: latest.timestamp,
        expiresAt: latest.expiresAt,
        remainingSeconds: latest.expiresAtMs > 0 ? Math.max(0, Math.floor((latest.expiresAtMs - nowMs) / 1000)) : 0,
        processedLabel: 'Sudah diproses oleh Admin'
      };
    }
    const writeSheet = ensureBubuAccessSheet(getAuthSpreadsheet());
    writeSheet.getRange(latest.rowNumber, 6).setValue('EXPIRED');
    invalidateRequestAuthMemo_(SHEET_BUBU_ACCESS);
    return {
      hasAccess: false,
      accessStatus: 'EXPIRED',
      requestId: latest.requestId,
      requestedAt: latest.timestamp,
      expiresAt: latest.expiresAt,
      remainingSeconds: 0,
      processedLabel: ''
    };
  }

  if (latest.status === 'PENDING') {
    if (isExpiredByClock) {
      const writeSheet = ensureBubuAccessSheet(getAuthSpreadsheet());
      writeSheet.getRange(latest.rowNumber, 6).setValue('EXPIRED');
      invalidateRequestAuthMemo_(SHEET_BUBU_ACCESS);
      return {
        hasAccess: false,
        accessStatus: 'EXPIRED',
        requestId: latest.requestId,
        requestedAt: latest.timestamp,
        expiresAt: latest.expiresAt,
        remainingSeconds: 0,
        processedLabel: ''
      };
    }
    return {
      hasAccess: false,
      accessStatus: 'PENDING',
      requestId: latest.requestId,
      requestedAt: latest.timestamp,
      expiresAt: latest.expiresAt,
      remainingSeconds: latest.expiresAtMs > 0 ? Math.max(0, Math.floor((latest.expiresAtMs - nowMs) / 1000)) : 0,
      processedLabel: ''
    };
  }

  if (latest.status === 'REJECTED') {
    return {
      hasAccess: false,
      accessStatus: 'REJECTED',
      requestId: latest.requestId,
      requestedAt: latest.timestamp,
      expiresAt: latest.expiresAt,
      remainingSeconds: 0,
      processedLabel: 'Sudah diproses oleh Admin'
    };
  }

  if (latest.status === 'EXPIRED') {
    return {
      hasAccess: false,
      accessStatus: 'EXPIRED',
      requestId: latest.requestId,
      requestedAt: latest.timestamp,
      expiresAt: latest.expiresAt,
      remainingSeconds: 0,
      processedLabel: ''
    };
  }

  return emptyResult;
}

function handleCheckBubuAccessRequest(token, options) {
  const user = resolveActiveSessionUser(token);
  if (!user) {
    return jsonResponse({
      status: 'error',
      code: 401,
      message: 'Sesi tidak valid atau telah berakhir. Silakan masuk kembali.'
    });
  }
  const result = evaluateBubuAccessForUser(user, token, options);
  return jsonResponse({
    status: 'success',
    hasAccess: result.hasAccess,
    accessStatus: result.accessStatus,
    requestId: result.requestId,
    requestedAt: result.requestedAt,
    expiresAt: result.expiresAt,
    remainingSeconds: result.remainingSeconds,
    processedLabel: result.processedLabel
  });
}

/**
 * Guard sisi server untuk melindungi endpoint data Tarif BUBU agar USER tidak dapat
 * membypass kunci frontend melalui permintaan langsung.
 */
function requireBubuTabAccess(token, options) {
  const user = resolveActiveSessionUser(token);
  if (!user) {
    return {
      ok: false,
      response: jsonResponse({
        status: 'error',
        code: 401,
        message: 'Sesi tidak valid atau telah berakhir. Silakan masuk kembali.'
      })
    };
  }
  const evalRes = evaluateBubuAccessForUser(user, token, options);
  if (!evalRes.hasAccess) {
    return {
      ok: false,
      response: jsonResponse({
        status: 'error',
        code: 403,
        accessStatus: evalRes.accessStatus,
        expiresAt: evalRes.expiresAt,
        message: 'Akses tab Tarif BUBU memerlukan persetujuan Admin yang masih berlaku (24 jam sejak waktu permintaan).'
      })
    };
  }
  return {
    ok: true,
    user: user,
    accessStatus: evalRes.accessStatus,
    requestedAt: evalRes.requestedAt,
    expiresAt: evalRes.expiresAt,
    remainingSeconds: evalRes.remainingSeconds
  };
}

function handleRequestBubuAccess(token, options) {
  const user = resolveActiveSessionUser(token);
  if (!user) {
    return jsonResponse({
      status: 'error',
      code: 401,
      message: 'Sesi tidak valid atau telah berakhir. Silakan masuk kembali.'
    });
  }

  if (user.role === 'OWNER' || user.role === 'ADMIN' || isBubuApproverNip(user.nip)) {
    return jsonResponse({
      status: 'success',
      hasAccess: true,
      accessStatus: 'BYPASS',
      requestId: '',
      requestedAt: '',
      expiresAt: '',
      remainingSeconds: 0,
      message: 'Akun Anda memiliki akses langsung ke tab Tarif BUBU.'
    });
  }

  const cleanToken = String(token || '').trim();
  const tokenHash = cleanToken ? sha256Hex(cleanToken) : '';
  return withScriptLock(function () {
    const now = resolveBubuNowDate(options);
    const nowMs = now.getTime();
    const { sheet, requests } = readAllBubuAccessRequests(getAuthSpreadsheet());

    let activeApproved = null;
    let activePending = null;
    for (let i = 0; i < requests.length; i++) {
      const r = requests[i];
      if (r.nip !== user.nip) continue;
      if (r.status === 'APPROVED' || r.status === 'PENDING') {
        const isExpired = r.expiresAtMs > 0 && nowMs > r.expiresAtMs;
        if (isExpired) {
          sheet.getRange(r.rowNumber, 6).setValue('EXPIRED');
          r.status = 'EXPIRED';
          continue;
        }
        if (r.status === 'APPROVED') {
          activeApproved = r;
        } else if (r.status === 'PENDING') {
          activePending = r;
        }
      }
    }

    if (activeApproved) {
      return jsonResponse({
        status: 'success',
        hasAccess: true,
        accessStatus: 'APPROVED',
        requestId: activeApproved.requestId,
        requestedAt: activeApproved.timestamp,
        expiresAt: activeApproved.expiresAt,
        remainingSeconds: activeApproved.expiresAtMs > 0 ? Math.max(0, Math.floor((activeApproved.expiresAtMs - nowMs) / 1000)) : 0,
        alreadyExists: true,
        message: 'Akses Tarif BUBU Anda masih aktif hingga ' + activeApproved.expiresAt + ' WIB.'
      });
    }

    if (activePending) {
      return jsonResponse({
        status: 'success',
        hasAccess: false,
        accessStatus: 'PENDING',
        requestId: activePending.requestId,
        requestedAt: activePending.timestamp,
        expiresAt: activePending.expiresAt,
        remainingSeconds: activePending.expiresAtMs > 0 ? Math.max(0, Math.floor((activePending.expiresAtMs - nowMs) / 1000)) : 0,
        alreadyExists: true,
        message: 'Permintaan akses Anda sedang menunggu persetujuan Admin.'
      });
    }

    const requestId = generateCompactId('REQ-BUBU', now);
    const timestamp = formatJakartaTimestamp(now);
    const expiresAt = formatJakartaTimestamp(new Date(nowMs + BUBU_ACCESS_DURATION_MS));
    const nextRow = findNextWriteRow(sheet, START_ROW_MASTER, [0, 2]);
    const nipCell = sheet.getRange(nextRow, 3);
    if (typeof nipCell.setNumberFormat === 'function') {
      nipCell.setNumberFormat('@');
    }
    sheet.getRange(nextRow, 1, 1, BUBU_ACCESS_TOTAL_COLS).setValues([[
      requestId,
      timestamp,
      user.nip,
      user.nama,
      tokenHash,
      'PENDING',
      '',
      '',
      '',
      expiresAt
    ]]);

    appendActivityLog(
      user,
      'Tarif BUBU',
      'MINTA_AKSES',
      requestId,
      'Mengajukan permintaan akses tab Tarif Jasa Kebandarudaraan (BUBU) berlaku 24 jam hingga ' + expiresAt + ' WIB'
    );

    return jsonResponse({
      status: 'success',
      hasAccess: false,
      accessStatus: 'PENDING',
      requestId: requestId,
      timestamp: timestamp,
      requestedAt: timestamp,
      expiresAt: expiresAt,
      remainingSeconds: Math.floor(BUBU_ACCESS_DURATION_MS / 1000),
      message: 'Permintaan akses Tarif BUBU berhasil dikirim ke Admin.'
    });
  });
}

function handleProcessBubuAccess(token, payload) {
  const user = resolveActiveSessionUser(token);
  if (!user) {
    return jsonResponse({
      status: 'error',
      code: 401,
      message: 'Sesi tidak valid atau telah berakhir. Silakan masuk kembali.'
    });
  }
  if (!isBubuApproverNip(user.nip)) {
    return jsonResponse({
      status: 'error',
      code: 403,
      message: 'Akses ditolak. Hanya Admin Approver Tarif BUBU yang berwenang memproses permintaan ini.'
    });
  }

  const requestId = String((payload && payload.requestId) || '').trim();
  const decision = String((payload && payload.decision) || '').trim().toUpperCase();
  if (!requestId) {
    return jsonResponse({ status: 'error', code: 400, message: 'RequestID wajib diisi.' });
  }
  if (decision !== 'APPROVED' && decision !== 'REJECTED') {
    return jsonResponse({ status: 'error', code: 400, message: 'Keputusan persetujuan hanya boleh APPROVED atau REJECTED.' });
  }

  return withScriptLock(function () {
    const now = resolveBubuNowDate(payload);
    const nowMs = now.getTime();
    const { sheet, requests } = readAllBubuAccessRequests(getAuthSpreadsheet());
    const target = requests.find(function (r) {
      return r.requestId === requestId;
    });
    if (!target) {
      return jsonResponse({ status: 'error', code: 404, message: 'Permintaan akses Tarif BUBU tidak ditemukan.' });
    }
    if (target.status !== 'PENDING') {
      return jsonResponse({
        status: 'already_processed',
        requestId: target.requestId,
        currentStatus: target.status,
        statusLabel: 'Sudah diproses oleh Admin',
        message: 'Sudah diproses oleh Admin'
      });
    }

    if (target.expiresAtMs > 0 && nowMs > target.expiresAtMs) {
      sheet.getRange(target.rowNumber, 6).setValue('EXPIRED');
      return jsonResponse({
        status: 'error',
        code: 410,
        accessStatus: 'EXPIRED',
        requestId: target.requestId,
        expiresAt: target.expiresAt,
        message: 'Permintaan akses telah kedaluwarsa (melewati batas 24 jam).'
      });
    }

    const processedAt = formatJakartaTimestamp(now);
    const procNipCell = sheet.getRange(target.rowNumber, 7);
    if (typeof procNipCell.setNumberFormat === 'function') {
      procNipCell.setNumberFormat('@');
    }
    // Hanya perbarui kolom Status, ProcessedByNIP, ProcessedByNama, ProcessedAt; ExpiresAt (kolom 10) tidak diubah
    sheet.getRange(target.rowNumber, 6, 1, 4).setValues([[
      decision,
      user.nip,
      user.nama,
      processedAt
    ]]);

    appendActivityLog(
      user,
      'Tarif BUBU',
      decision === 'APPROVED' ? 'APPROVAL_SETUJU' : 'APPROVAL_TOLAK',
      target.requestId,
      (decision === 'APPROVED' ? 'Menyetujui' : 'Menolak') +
        ' akses Tarif BUBU untuk ' + target.nama + ' (' + target.nip + ')' +
        (decision === 'APPROVED' && target.expiresAt ? ' aktif hingga ' + target.expiresAt + ' WIB' : '')
    );

    return jsonResponse({
      status: 'success',
      requestId: target.requestId,
      decision: decision,
      processedAt: processedAt,
      requestedAt: target.timestamp,
      expiresAt: target.expiresAt,
      statusLabel: 'Sudah diproses oleh Admin',
      message: decision === 'APPROVED'
        ? 'Permintaan akses Tarif BUBU untuk ' + target.nama + ' telah disetujui.'
        : 'Permintaan akses Tarif BUBU untuk ' + target.nama + ' telah ditolak.'
    });
  });
}

function countOperationalPendingSummary(yearArg) {
  const year = resolveYearParam(yearArg);
  let suratPending = 0;
  let baPending = 0;
  try {
    const ss = getOperationalSpreadsheet();
    if (!ss) return { year: year, suratPending: 0, baPending: 0, totalPending: 0 };

    const suratSheet = ss.getSheetByName(getYearlySheetName('surat', year));
    if (suratSheet && suratSheet.getLastRow() >= START_ROW_TRANSAKSI) {
      const numRows = suratSheet.getLastRow() - START_ROW_TRANSAKSI + 1;
      const vals = suratSheet.getRange(START_ROW_TRANSAKSI, 1, numRows, SURAT_TOTAL_COLS).getValues();
      const linkRange = suratSheet.getRange(START_ROW_TRANSAKSI, 8, numRows, 2);
      const richTexts = linkRange.getRichTextValues();
      const formulas = linkRange.getFormulas();
      for (let i = 0; i < vals.length; i++) {
        const r = vals[i];
        const colC = String(r[2] || '').trim();
        const colD = String(r[3] || '').trim();
        if (!colC && !colD) continue;
        const ndUrl = extractCellUrl(r[7], richTexts[i][0], formulas[i][0], null, i, 0);
        const dirUrl = extractCellUrl(r[8], richTexts[i][1], formulas[i][1], null, i, 1);
        if (!ndUrl || !dirUrl) suratPending++;
      }
    }

    const baSheet = ss.getSheetByName(getYearlySheetName('ba', year));
    if (baSheet && baSheet.getLastRow() >= START_ROW_TRANSAKSI) {
      const numRows = baSheet.getLastRow() - START_ROW_TRANSAKSI + 1;
      const vals = baSheet.getRange(START_ROW_TRANSAKSI, 1, numRows, BA_TOTAL_COLS).getValues();
      const docRange = baSheet.getRange(START_ROW_TRANSAKSI, 6, numRows, 1);
      const richTexts = docRange.getRichTextValues();
      const formulas = docRange.getFormulas();
      for (let i = 0; i < vals.length; i++) {
        const r = vals[i];
        const colC = String(r[2] || '').trim();
        const colD = String(r[3] || '').trim();
        const colE = String(r[4] || '').trim();
        if (!colC && !colD && !colE) continue;
        const docUrl = extractCellUrl(r[5], richTexts[i][0], formulas[i][0], null, i, 0);
        if (!docUrl) baPending++;
      }
    }
  } catch (err) {
    Logger.log('Peringatan hitung ringkasan pending operasional: ' + err.toString());
  }
  return {
    year: year,
    suratPending: suratPending,
    baPending: baPending,
    totalPending: suratPending + baPending
  };
}

/* ==================== MODUL DOKUMEN STANDAR PELAYANAN (DSP — MULTI-TAB) ==================== */

const DSP_INDONESIAN_MONTHS = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

const DSP_ROMAN_MONTHS = [
  'I', 'II', 'III', 'IV', 'V', 'VI',
  'VII', 'VIII', 'IX', 'X', 'XI', 'XII'
];

function classifyDspSheet(sheetName) {
  const name = String(sheetName || '').trim();
  if (!name) return null;
  // Hanya proses tab yang diawali "Acceptance" (abaikan tab non-DSP seperti "Pegawai")
  if (!/^acceptance/i.test(name)) return null;
  const yearMatch = name.match(/\b(20\d{2})\b/);
  const year = yearMatch ? yearMatch[1] : '';
  if (/addendum/i.test(name)) {
    return { category: 'ADDENDUM', year: year, sheetName: name };
  }
  return { category: 'ACCEPTANCE', year: year, sheetName: name };
}

function resolveDspHeaderAndColumns(sheet) {
  const defaultCols = {
    no: 0,
    bandarUdara: 1,
    nomorLembar: 2,
    nomorDsp: 3,
    pic: 4,
    tanggal: 5,
    wilker: 6,
    ket: 7
  };
  if (!sheet) {
    return { headerRow: 3, totalCols: DSP_TOTAL_COLS, cols: defaultCols };
  }
  const sheetLastRow = typeof sheet.getLastRow === 'function' ? sheet.getLastRow() : 0;
  const sheetLastCol = typeof sheet.getLastColumn === 'function' ? sheet.getLastColumn() : 0;
  const maxScanRows = Math.min(6, Math.max(1, sheetLastRow));
  const maxScanCols = Math.min(12, Math.max(1, sheetLastCol));
  if (sheetLastRow < 1 || sheetLastCol < 1) {
    return { headerRow: 3, totalCols: DSP_TOTAL_COLS, cols: defaultCols };
  }

  const values = sheet.getRange(1, 1, maxScanRows, maxScanCols).getValues();
  for (let r = 0; r < values.length; r++) {
    let foundBandaraCol = -1;
    for (let c = 0; c < values[r].length; c++) {
      const cellStr = String(values[r][c] || '').trim().toLowerCase().replace(/\s+/g, ' ');
      if (cellStr.indexOf('bandar udara') !== -1) {
        foundBandaraCol = c;
        break;
      }
    }
    if (foundBandaraCol !== -1) {
      const cols = {
        no: -1,
        bandarUdara: foundBandaraCol,
        nomorLembar: -1,
        nomorDsp: -1,
        pic: -1,
        wilker: -1,
        tanggal: -1,
        ket: -1
      };
      let maxFoundCol = foundBandaraCol;
      for (let c = 0; c < values[r].length; c++) {
        const h = String(values[r][c] || '').trim().toLowerCase().replace(/\s+/g, ' ');
        if (!h) continue;
        if (cols.no === -1 && (h === 'no' || h === 'no.')) {
          cols.no = c;
          if (c > maxFoundCol) maxFoundCol = c;
        } else if (h.indexOf('bandar udara') !== -1) {
          cols.bandarUdara = c;
          if (c > maxFoundCol) maxFoundCol = c;
        } else if (cols.nomorLembar === -1 && (h.indexOf('nomor lembar') !== -1 || h.indexOf('no lembar') !== -1 || h.indexOf('no. lembar') !== -1)) {
          cols.nomorLembar = c;
          if (c > maxFoundCol) maxFoundCol = c;
        } else if (cols.nomorDsp === -1 && (h.indexOf('nomor dokumen') !== -1 || h.indexOf('no dokumen') !== -1 || h.indexOf('no. dokumen') !== -1)) {
          cols.nomorDsp = c;
          if (c > maxFoundCol) maxFoundCol = c;
        } else if (cols.wilker === -1 && (h.indexOf('wilker') !== -1 || h.indexOf('wilayah kerja') !== -1)) {
          cols.wilker = c;
          if (c > maxFoundCol) maxFoundCol = c;
        } else if (cols.tanggal === -1 && (h.indexOf('tanggal') !== -1 || h === 'tgl' || h === 'tgl.')) {
          cols.tanggal = c;
          if (c > maxFoundCol) maxFoundCol = c;
        } else if (cols.ket === -1 && (h === 'ket' || h === 'ket.' || h.indexOf('keterangan') !== -1)) {
          cols.ket = c;
          if (c > maxFoundCol) maxFoundCol = c;
        } else if (cols.pic === -1 && (h === 'pic' || h.indexOf('pic') !== -1)) {
          cols.pic = c;
          if (c > maxFoundCol) maxFoundCol = c;
        }
      }
      const totalCols = Math.max(maxFoundCol + 1, Math.min(12, sheetLastCol));
      return { headerRow: r + 1, totalCols: totalCols, cols: cols };
    }
  }

  return { headerRow: 3, totalCols: Math.max(DSP_TOTAL_COLS, Math.min(12, sheetLastCol)), cols: defaultCols };
}

function detectDspHeaderRow(sheet) {
  return resolveDspHeaderAndColumns(sheet).headerRow;
}

function formatDspDateCellIndonesia(val) {
  if (val === null || val === undefined || val === '') return '';
  if (Object.prototype.toString.call(val) === '[object Date]' && !isNaN(val.getTime())) {
    let isoDate = '';
    if (typeof Utilities !== 'undefined' && typeof Utilities.formatDate === 'function') {
      isoDate = Utilities.formatDate(val, 'Asia/Jakarta', 'yyyy-MM-dd');
    } else {
      const jakartaDate = new Date(val.getTime() + 7 * 60 * 60 * 1000);
      isoDate = jakartaDate.toISOString().slice(0, 10);
    }
    const m = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (m) {
      const y = parseInt(m[1], 10);
      const mo = parseInt(m[2], 10);
      const d = parseInt(m[3], 10);
      const monthName = DSP_INDONESIAN_MONTHS[mo - 1] || '';
      if (monthName && d >= 1 && d <= 31) {
        return d + ' ' + monthName + ' ' + y;
      }
    }
    return isoDate;
  }
  const str = String(val).trim();
  if (!str) return '';
  const isoMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoMatch) {
    const y = parseInt(isoMatch[1], 10);
    const mo = parseInt(isoMatch[2], 10);
    const d = parseInt(isoMatch[3], 10);
    const monthName = DSP_INDONESIAN_MONTHS[mo - 1] || '';
    if (monthName && d >= 1 && d <= 31) {
      return d + ' ' + monthName + ' ' + y;
    }
  }
  return str;
}

function formatDspDateCell(val) {
  if (val === null || val === undefined || val === '') return '';
  if (val instanceof Date && !isNaN(val.getTime())) {
    try {
      return Utilities.formatDate(val, 'Asia/Jakarta', 'yyyy-MM-dd');
    } catch (e) {
      const y = val.getFullYear();
      const m = String(val.getMonth() + 1).padStart(2, '0');
      const d = String(val.getDate()).padStart(2, '0');
      return y + '-' + m + '-' + d;
    }
  }
  return String(val).trim();
}

function isDspTemplateRow(bandarUdara, nomorLembar) {
  const b = String(bandarUdara || '').trim().toLowerCase();
  const n = String(nomorLembar || '').trim().toLowerCase();
  if (n.indexOf('(diisi') !== -1) return true;
  if (n.indexOf('bulan dalam romawi') !== -1) return true;
  if (n.indexOf('sbu atau rbu') !== -1) return true;
  if (n.indexOf('0xxx') !== -1 || b === 'bandar udara ...') return true;
  if ((!b || b === '-') && n.indexOf('dsp-0001/') !== -1) return true;
  return false;
}

function extractDspRomanMonthAndYear(tanggalVal, fallbackYear) {
  const str = String(tanggalVal || '').trim();
  let monthNum = 0;
  let yearStr = '';

  const isoMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoMatch) {
    yearStr = isoMatch[1];
    monthNum = parseInt(isoMatch[2], 10);
  } else if (str) {
    const lower = str.toLowerCase();
    for (let i = 0; i < DSP_INDONESIAN_MONTHS.length; i++) {
      if (lower.indexOf(DSP_INDONESIAN_MONTHS[i].toLowerCase()) !== -1) {
        monthNum = i + 1;
        break;
      }
    }
    const yMatch = str.match(/\b(20\d{2})\b/);
    if (yMatch) yearStr = yMatch[1];
  }

  if (monthNum < 1 || monthNum > 12) {
    const now = new Date();
    let nowIso = '';
    if (typeof Utilities !== 'undefined' && typeof Utilities.formatDate === 'function') {
      nowIso = Utilities.formatDate(now, 'Asia/Jakarta', 'yyyy-MM-dd');
    } else {
      nowIso = new Date(now.getTime() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
    }
    const nm = nowIso.match(/^(\d{4})-(\d{2})-/);
    monthNum = nm ? parseInt(nm[2], 10) : (now.getMonth() + 1);
    if (!yearStr && nm) yearStr = nm[1];
  }

  const finalYear = yearStr || resolveYearParam(fallbackYear);
  const romanMonth = DSP_ROMAN_MONTHS[monthNum - 1] || 'I';
  return { monthNum: monthNum, romanMonth: romanMonth, year: finalYear };
}

function normalizeAirportName(rawName) {
  const str = String(rawName || '')
    .toLowerCase()
    .replace(/[\(\[][^\)\]]*[\)\]]/g, ' ')
    .replace(/[-–—_.,\/]/g, ' ')
    .replace(/\b(bandar\s+udara|bandara|internasional|kantor|unit\s+penyelenggara|upbu|kelas\s+i{1,3}|kelas\s+[1-3]|khusus|satpel|otband|obu)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return str;
}

function getAirportMatchTokens(rawName) {
  const s = String(rawName || '').trim();
  const full = normalizeAirportName(s);
  const parts = s.split(/\s*[-–—]\s*/);
  const beforeDash = parts.length > 0 ? normalizeAirportName(parts[0]) : full;
  const afterDash = parts.length > 1 ? normalizeAirportName(parts.slice(1).join(' ')) : '';
  return { full: full, core: beforeDash || full, city: afterDash };
}

function isAirportNameMatch(masterName, dspName) {
  const m = getAirportMatchTokens(masterName);
  const d = getAirportMatchTokens(dspName);
  if (!m.full || !d.full) return false;
  if (m.full === d.full) return true;
  if (m.core && d.core && m.core === d.core) return true;
  if (m.core && m.core.length >= 4 && d.full.indexOf(m.core) !== -1) return true;
  if (d.core && d.core.length >= 4 && m.full.indexOf(d.core) !== -1) return true;
  if (d.full.length >= 4 && m.full.indexOf(d.full) !== -1) return true;
  if (m.full.length >= 4 && d.full.indexOf(m.full) !== -1) return true;
  return false;
}

function findSheetByNameInsensitive(ss, targetName) {
  if (!ss || !targetName) return null;
  const direct = typeof ss.getSheetByName === 'function' ? ss.getSheetByName(targetName) : null;
  if (direct) return direct;
  const sheets = typeof ss.getSheets === 'function' ? ss.getSheets() : [];
  const needle = String(targetName).trim().toLowerCase();
  for (let i = 0; i < sheets.length; i++) {
    const nm = typeof sheets[i].getName === 'function' ? String(sheets[i].getName() || '').trim().toLowerCase() : '';
    if (nm === needle) return sheets[i];
  }
  return null;
}

function isDspTotalOrEmptyRow(namaBandara, noCell, kodeCell) {
  const n = String(namaBandara || '').trim();
  const noStr = String(noCell === null || noCell === undefined ? '' : noCell).trim();
  const kodeStr = String(kodeCell === null || kodeCell === undefined ? '' : kodeCell).trim();
  if (!n || n === '-' || n === '—') return true;
  if (/^(nama\s*bandar(a|\s+udara)|bandar\s+udara)$/i.test(n)) return true;
  if (/^(total|jumlah|grand\s*total|subtotal|rekapitulasi)\b/i.test(n)) return true;
  if (/^(total|jumlah|grand\s*total|subtotal)\b/i.test(noStr)) return true;
  if (/^(total|jumlah|grand\s*total|subtotal)\b/i.test(kodeStr)) return true;
  return false;
}

function extractDspAirportCoreKey_(nama) {
  const norm = normalizeAirportName(nama);
  if (!norm) return '';
  return norm
    .replace(/^bandar\s+udara\s+/i, '')
    .replace(/^bandara\s+/i, '')
    .replace(/^internasional\s+/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function detectAirportTabHeaderRow(sheet) {
  const lastRow = sheet ? sheet.getLastRow() : 0;
  const lastCol = sheet ? Math.max(1, Math.min(12, sheet.getLastColumn())) : 1;
  if (lastRow < 1) {
    return { headerRow: 1, cols: { no: 0, nama: 1, provinsi: 2, pengelola: 3, kode: -1 }, lastCol: lastCol };
  }
  const scanRows = Math.min(5, lastRow);
  const preview = sheet.getRange(1, 1, scanRows, lastCol).getValues();

  let headerRow = 1;
  let bestScore = -1;
  let bestCols = { no: -1, nama: -1, provinsi: -1, pengelola: -1, kode: -1 };

  for (let r = 0; r < preview.length; r++) {
    const row = preview[r];
    const cols = { no: -1, nama: -1, provinsi: -1, pengelola: -1, kode: -1 };
    let score = 0;
    for (let c = 0; c < row.length; c++) {
      const h = String(row[c] || '').trim().toLowerCase().replace(/\s+/g, ' ');
      if (!h) continue;
      if (cols.no < 0 && (h === 'no' || h === 'no.' || h === 'nomor')) {
        cols.no = c;
        score += 1;
      } else if (cols.kode < 0 && (h === 'kode iata' || h === 'iata' || h === 'kode bandara' || h.indexOf('kode') !== -1 || h.indexOf('iata') !== -1)) {
        cols.kode = c;
        score += 2;
      } else if (cols.nama < 0 && (h === 'nama bandara' || h === 'nama bandar udara' || h === 'bandar udara' || h === 'bandara')) {
        cols.nama = c;
        score += 6;
      } else if (cols.nama < 0 && h.length <= 40 && h.indexOf(' - ') === -1 && (h.indexOf('nama bandara') !== -1 || h.indexOf('nama bandar') !== -1 || h.indexOf('bandar udara') !== -1 || h.indexOf('bandara') !== -1 || h === 'nama')) {
        cols.nama = c;
        score += 4;
      } else if (cols.provinsi < 0 && (h.indexOf('provinsi') !== -1 || h.indexOf('wilayah') !== -1)) {
        cols.provinsi = c;
        score += 2;
      } else if (cols.pengelola < 0 && (h.indexOf('pengelola') !== -1 || h.indexOf('penyelenggara') !== -1 || h.indexOf('operator') !== -1)) {
        cols.pengelola = c;
        score += 2;
      }
    }
    if (cols.nama >= 0 && score > bestScore) {
      bestScore = score;
      headerRow = r + 1;
      bestCols = cols;
    }
  }

  if (bestCols.nama < 0) {
    bestCols = {
      no: lastCol >= 2 ? 0 : -1,
      nama: lastCol >= 2 ? 1 : 0,
      provinsi: lastCol >= 3 ? 2 : -1,
      pengelola: lastCol >= 4 ? 3 : -1,
      kode: -1
    };
  }

  return { headerRow: headerRow, cols: bestCols, lastCol: lastCol };
}

/**
 * Membaca tab "Bandar Udara" pada Spreadsheet DSP (read-only) sebagai satu-satunya
 * sumber penyebut KPI DSP, autocomplete bandara DSP, dan kamus lookup Pengelola.
 * Struktur aktual: Kode IATA | Nama Bandara | Latitude | Longitude | Provinsi / Wilayah | Pengelola
 */
function readDspBandarUdaraList(dspSs) {
  const sheet = findSheetByNameInsensitive(dspSs, 'Bandar Udara');
  if (!sheet) {
    return {
      exists: false,
      list: [],
      count: 0,
      pengelolaByIata: {},
      pengelolaByName: {},
      provinsiByIata: {},
      provinsiByName: {}
    };
  }
  const lastRow = sheet.getLastRow();
  const detected = detectAirportTabHeaderRow(sheet);
  if (lastRow <= detected.headerRow) {
    return {
      exists: true,
      list: [],
      count: 0,
      pengelolaByIata: {},
      pengelolaByName: {},
      provinsiByIata: {},
      provinsiByName: {}
    };
  }

  const cols = detected.cols;
  const numRows = lastRow - detected.headerRow;
  const values = sheet.getRange(detected.headerRow + 1, 1, numRows, detected.lastCol).getValues();
  const list = [];
  const pengelolaByIata = {};
  const pengelolaByName = {};
  const provinsiByIata = {};
  const provinsiByName = {};

  for (let i = 0; i < values.length; i++) {
    const row = values[i];
    const noVal = cols.no >= 0 ? row[cols.no] : '';
    const kodeIata = cols.kode >= 0 ? String(row[cols.kode] || '').trim().toUpperCase() : '';
    const namaBandara = cols.nama >= 0 ? String(row[cols.nama] || '').trim() : '';
    if (isDspTotalOrEmptyRow(namaBandara, noVal, kodeIata)) continue;

    const rawProv = cols.provinsi >= 0 ? String(row[cols.provinsi] || '').trim() : '';
    const pengelola = cols.pengelola >= 0 ? String(row[cols.pengelola] || '').trim() : '';
    const normProv = normalizeIndonesianProvince(rawProv);
    const resolvedProv = normProv || rawProv || '';

    const item = {
      no: list.length + 1,
      kodeIata: kodeIata,
      namaBandara: namaBandara,
      provinsi: resolvedProv,
      pengelola: pengelola,
      geoOrder: getProvinceGeoOrder(rawProv)
    };
    list.push(item);

    const normFull = normalizeAirportName(namaBandara);
    const normCore = extractDspAirportCoreKey_(namaBandara);

    if (pengelola && pengelola !== '-') {
      if (kodeIata && !pengelolaByIata[kodeIata]) {
        pengelolaByIata[kodeIata] = pengelola;
      }
      if (normFull && !pengelolaByName[normFull]) {
        pengelolaByName[normFull] = pengelola;
      }
      if (normCore && !pengelolaByName[normCore]) {
        pengelolaByName[normCore] = pengelola;
      }
    }

    if (resolvedProv && resolvedProv !== '-') {
      if (kodeIata && !provinsiByIata[kodeIata]) {
        provinsiByIata[kodeIata] = resolvedProv;
      }
      if (normFull && !provinsiByName[normFull]) {
        provinsiByName[normFull] = resolvedProv;
      }
      if (normCore && !provinsiByName[normCore]) {
        provinsiByName[normCore] = resolvedProv;
      }
    }
  }

  return {
    exists: true,
    list: list,
    count: list.length,
    pengelolaByIata: pengelolaByIata,
    pengelolaByName: pengelolaByName,
    provinsiByIata: provinsiByIata,
    provinsiByName: provinsiByName
  };
}

/**
 * Mencari nilai Pengelola (atau Provinsi) dari lookup tab "Bandar Udara" Spreadsheet DSP:
 * prioritas 1: Kode IATA, prioritas 2: Nama Bandara ternormalisasi (full/core), prioritas 3: smart match.
 */
function lookupPengelolaFromDspBandarUdara_(kodeIata, namaBandara, bandaraTab) {
  if (!bandaraTab) return '';
  const code = String(kodeIata || '').trim().toUpperCase();
  if (code && bandaraTab.pengelolaByIata && bandaraTab.pengelolaByIata[code]) {
    return bandaraTab.pengelolaByIata[code];
  }
  const normFull = normalizeAirportName(namaBandara);
  if (normFull && bandaraTab.pengelolaByName && bandaraTab.pengelolaByName[normFull]) {
    return bandaraTab.pengelolaByName[normFull];
  }
  const normCore = extractDspAirportCoreKey_(namaBandara);
  if (normCore && bandaraTab.pengelolaByName && bandaraTab.pengelolaByName[normCore]) {
    return bandaraTab.pengelolaByName[normCore];
  }
  const list = Array.isArray(bandaraTab.list) ? bandaraTab.list : [];
  for (let i = 0; i < list.length; i++) {
    const ref = list[i];
    if (!ref || !ref.pengelola || ref.pengelola === '-') continue;
    if (isAirportNameMatch(ref.namaBandara, namaBandara)) {
      return ref.pengelola;
    }
  }
  return '';
}

function lookupProvinsiFromDspBandarUdara_(kodeIata, namaBandara, bandaraTab) {
  if (!bandaraTab) return '';
  const code = String(kodeIata || '').trim().toUpperCase();
  if (code && bandaraTab.provinsiByIata && bandaraTab.provinsiByIata[code]) {
    return bandaraTab.provinsiByIata[code];
  }
  const normFull = normalizeAirportName(namaBandara);
  if (normFull && bandaraTab.provinsiByName && bandaraTab.provinsiByName[normFull]) {
    return bandaraTab.provinsiByName[normFull];
  }
  const normCore = extractDspAirportCoreKey_(namaBandara);
  if (normCore && bandaraTab.provinsiByName && bandaraTab.provinsiByName[normCore]) {
    return bandaraTab.provinsiByName[normCore];
  }
  return '';
}

/**
 * Membaca tab "Belum Acceptance" pada Spreadsheet DSP secara READ-ONLY
 * (tidak pernah mengubah atau menimpa formula spreadsheet), melengkapi kolom Pengelola
 * dari tab "Bandar Udara" Spreadsheet DSP, dan mengurutkannya Aceh -> Papua Selatan.
 * Struktur aktual: No | Kode IATA | Nama Bandara | Provinsi / Wilayah | Latitude | Longitude
 */
function readDspBelumAcceptanceList(dspSs, bandaraTabLookup) {
  const sheet = findSheetByNameInsensitive(dspSs, 'Belum Acceptance');
  if (!sheet) {
    return { exists: false, list: [], count: 0 };
  }
  const lastRow = sheet.getLastRow();
  const detected = detectAirportTabHeaderRow(sheet);
  if (lastRow <= detected.headerRow) {
    return { exists: true, list: [], count: 0 };
  }

  const cols = detected.cols;
  const numRows = lastRow - detected.headerRow;
  const values = sheet.getRange(detected.headerRow + 1, 1, numRows, detected.lastCol).getValues();
  const rawList = [];

  for (let i = 0; i < values.length; i++) {
    const row = values[i];
    const noVal = cols.no >= 0 ? row[cols.no] : '';
    const kodeIata = cols.kode >= 0 ? String(row[cols.kode] || '').trim().toUpperCase() : '';
    const namaBandara = cols.nama >= 0 ? String(row[cols.nama] || '').trim() : '';
    if (isDspTotalOrEmptyRow(namaBandara, noVal, kodeIata)) continue;

    let rawProv = cols.provinsi >= 0 ? String(row[cols.provinsi] || '').trim() : '';
    if (!rawProv || rawProv === '-') {
      const lookedUpProv = lookupProvinsiFromDspBandarUdara_(kodeIata, namaBandara, bandaraTabLookup);
      if (lookedUpProv) rawProv = lookedUpProv;
    }

    let pengelola = cols.pengelola >= 0 ? String(row[cols.pengelola] || '').trim() : '';
    if (!pengelola || pengelola === '-') {
      const lookedUpPengelola = lookupPengelolaFromDspBandarUdara_(kodeIata, namaBandara, bandaraTabLookup);
      if (lookedUpPengelola) pengelola = lookedUpPengelola;
    }

    const normProv = normalizeIndonesianProvince(rawProv);

    rawList.push({
      kodeIata: kodeIata,
      namaBandara: namaBandara,
      provinsi: normProv || rawProv || '-',
      provinsiRaw: rawProv,
      pengelola: pengelola || '-',
      geoOrder: getProvinceGeoOrder(rawProv)
    });
  }

  const sorted = sortAirportsByProvinceAcehToPapua(rawList).map(function (item, idx) {
    return {
      no: idx + 1,
      kodeIata: item.kodeIata,
      namaBandara: item.namaBandara,
      provinsi: item.provinsi,
      pengelola: item.pengelola,
      geoOrder: item.geoOrder
    };
  });

  return {
    exists: true,
    list: sorted,
    count: sorted.length
  };
}

/**
 * Helper terpusat tunggal untuk seluruh KPI DSP (Dashboard & Halaman DSP).
 * Sumber data 100% dikunci ke tab "Bandar Udara" dan tab "Belum Acceptance" pada Spreadsheet DSP.
 * DILARANG mengambil fallback dari Master Bandara Sheet Utama maupun angka hardcode.
 */
function getDspAirportKpi_(dspSpreadsheet) {
  let dspSs = dspSpreadsheet || null;
  if (!dspSs) {
    try {
      dspSs = getSpreadsheetBySource('dsp');
    } catch (err) {
      const msg = 'ERROR getDspAirportKpi_: Gagal membuka Spreadsheet DSP: ' + (err && err.message ? err.message : String(err));
      Logger.log(msg);
      return {
        source: 'dsp_tabs',
        bandarUdaraExists: false,
        belumAcceptanceExists: false,
        totalBandaraDsp: 0,
        coveredBandaraDsp: 0,
        missingBandaraDsp: 0,
        coveragePercent: 0,
        totalMasterBandara: 0,
        coveredMasterBandara: 0,
        missingMasterBandara: 0,
        missingAirports: [],
        dspBandarUdaraList: [],
        pengelolaByIata: {},
        pengelolaByName: {},
        error: msg
      };
    }
  }

  const bandaraTab = readDspBandarUdaraList(dspSs);
  const belumTab = readDspBelumAcceptanceList(dspSs, bandaraTab);
  const errors = [];

  if (!bandaraTab.exists) {
    const errMsg = 'Tab "Bandar Udara" tidak ditemukan pada Spreadsheet DSP.';
    Logger.log('ERROR getDspAirportKpi_: ' + errMsg + ' Denominator KPI DSP dikembalikan 0 (tanpa fallback Master Bandara).');
    errors.push(errMsg);
  }
  if (!belumTab.exists) {
    const warnMsg = 'Tab "Belum Acceptance" tidak ditemukan pada Spreadsheet DSP.';
    Logger.log('PERINGATAN getDspAirportKpi_: ' + warnMsg);
    errors.push(warnMsg);
  }

  const totalBandaraDsp = bandaraTab.exists ? bandaraTab.count : 0;
  const missingBandaraDsp = belumTab.exists ? belumTab.count : 0;
  const coveredBandaraDsp = totalBandaraDsp > 0
    ? Math.max(0, totalBandaraDsp - missingBandaraDsp)
    : 0;
  const coveragePercent = totalBandaraDsp > 0
    ? Math.round((coveredBandaraDsp / totalBandaraDsp) * 100)
    : 0;

  return {
    source: 'dsp_tabs',
    bandarUdaraExists: bandaraTab.exists,
    belumAcceptanceExists: belumTab.exists,
    totalBandaraDsp: totalBandaraDsp,
    coveredBandaraDsp: coveredBandaraDsp,
    missingBandaraDsp: missingBandaraDsp,
    coveragePercent: coveragePercent,
    // Alias kompatibilitas mundur — 100% identik dengan tab Bandar Udara & Belum Acceptance DSP
    totalMasterBandara: totalBandaraDsp,
    coveredMasterBandara: coveredBandaraDsp,
    missingMasterBandara: missingBandaraDsp,
    missingAirports: belumTab.list,
    dspBandarUdaraList: bandaraTab.list,
    pengelolaByIata: bandaraTab.pengelolaByIata,
    pengelolaByName: bandaraTab.pengelolaByName,
    error: errors.join(' ')
  };
}

function computeDspCoverageSummary(dspSs) {
  return getDspAirportKpi_(dspSs);
}

function ensureDspSheetForYear(ss, category, year) {
  const safeCategory = String(category || 'ACCEPTANCE').trim().toUpperCase() === 'ADDENDUM'
    ? 'ADDENDUM'
    : 'ACCEPTANCE';
  const safeYear = resolveYearParam(year);
  const targetName = safeCategory === 'ADDENDUM'
    ? 'Acceptance Addendum ' + safeYear
    : 'Acceptance ' + safeYear;

  let sheet = ss.getSheetByName(targetName);
  if (sheet) {
    const resolved = resolveDspHeaderAndColumns(sheet);
    return {
      sheet: sheet,
      sheetName: targetName,
      headerRow: resolved.headerRow,
      cols: resolved.cols,
      totalCols: resolved.totalCols,
      category: safeCategory,
      year: safeYear
    };
  }

  sheet = ss.insertSheet(targetName);
  const titleText = safeCategory === 'ADDENDUM'
    ? 'DAFTAR LEMBAR PENERIMAAN AMANDEMEN DOKUMEN STANDAR PELAYANAN TAHUN ' + safeYear
    : 'DAFTAR LEMBAR PENERIMAAN DOKUMEN STANDAR PELAYANAN TAHUN ' + safeYear;
  const headers = safeCategory === 'ADDENDUM' ? DSP_ADDENDUM_HEADERS : DSP_ACCEPTANCE_HEADERS;

  const titleRange = sheet.getRange(1, 1, 1, 1);
  titleRange.setValues([[titleText]]);
  if (typeof titleRange.setFontWeight === 'function') titleRange.setFontWeight('bold');

  const headerRange = sheet.getRange(3, 1, 1, DSP_TOTAL_COLS);
  headerRange.setValues([headers]);
  if (typeof headerRange.setFontWeight === 'function') headerRange.setFontWeight('bold');

  const resolvedNew = resolveDspHeaderAndColumns(sheet);
  return {
    sheet: sheet,
    sheetName: targetName,
    headerRow: resolvedNew.headerRow,
    cols: resolvedNew.cols,
    totalCols: resolvedNew.totalCols,
    category: safeCategory,
    year: safeYear
  };
}

function readDspRowsFromSheet(sheet, meta) {
  const resolved = resolveDspHeaderAndColumns(sheet);
  const headerRow = resolved.headerRow;
  const cols = resolved.cols;
  const lastRow = sheet.getLastRow();
  if (lastRow <= headerRow) return [];

  const readCols = Math.max(resolved.totalCols, Math.min(12, sheet.getLastColumn()));
  const numRows = lastRow - headerRow;
  const values = sheet.getRange(headerRow + 1, 1, numRows, readCols).getValues();

  const records = [];
  for (let i = 0; i < values.length; i++) {
    const r = values[i];
    const bandarUdara = cols.bandarUdara >= 0 ? String(r[cols.bandarUdara] || '').trim() : '';
    const nomorLembar = cols.nomorLembar >= 0 ? String(r[cols.nomorLembar] || '').trim() : '';
    if (!bandarUdara && !nomorLembar) continue;
    if (isDspTemplateRow(bandarUdara, nomorLembar)) continue;

    const noVal = cols.no >= 0 ? r[cols.no] : '';
    const nomorDsp = cols.nomorDsp >= 0 ? String(r[cols.nomorDsp] || '').trim() : '';
    const pic = cols.pic >= 0 ? String(r[cols.pic] || '').trim() : '';
    const tanggal = cols.tanggal >= 0 ? formatDspDateCellIndonesia(r[cols.tanggal]) : '';
    const wilker = cols.wilker >= 0 ? String(r[cols.wilker] || '').trim() : '';
    const ket = cols.ket >= 0 ? String(r[cols.ket] || '').trim() : '';

    records.push({
      rowNumber: headerRow + 1 + i,
      sheetName: meta.sheetName,
      category: meta.category,
      year: meta.year,
      no: String(noVal === null || noVal === undefined ? '' : noVal).trim(),
      bandarUdara: bandarUdara,
      nomorLembar: nomorLembar,
      nomorDsp: nomorDsp,
      pic: pic,
      tanggal: tanggal,
      wilker: wilker,
      ket: ket
    });
  }
  return records;
}

function getNextAcceptanceSequence(dspSpreadsheet) {
  const ss = dspSpreadsheet || getSpreadsheetBySource('dsp');
  const sheets = typeof ss.getSheets === 'function' ? ss.getSheets() : [];
  let maxSeq = 0;

  for (let s = 0; s < sheets.length; s++) {
    const sh = sheets[s];
    const name = typeof sh.getName === 'function' ? sh.getName() : '';
    const meta = classifyDspSheet(name);
    if (!meta || meta.category !== 'ACCEPTANCE') continue;
    const rows = readDspRowsFromSheet(sh, meta);
    for (let i = 0; i < rows.length; i++) {
      const m = String(rows[i].nomorLembar || '').match(/\/DSP-(\d{4})\//i);
      if (m) {
        const seq = parseInt(m[1], 10);
        if (!isNaN(seq) && seq > maxSeq) maxSeq = seq;
      }
    }
  }
  return String(maxSeq + 1).padStart(4, '0');
}

function getNextAddendumSeq2ForDsp(dspSpreadsheet, dspSeq4) {
  const ss = dspSpreadsheet || getSpreadsheetBySource('dsp');
  const cleanSeq4 = String(dspSeq4 || '').replace(/\D/g, '').padStart(4, '0');
  if (!cleanSeq4 || cleanSeq4 === '0000') return '01';
  const sheets = typeof ss.getSheets === 'function' ? ss.getSheets() : [];
  let maxAmend = 0;
  const rx = new RegExp('/DSP-' + cleanSeq4 + '-(\\d{2})/', 'i');

  for (let s = 0; s < sheets.length; s++) {
    const sh = sheets[s];
    const name = typeof sh.getName === 'function' ? sh.getName() : '';
    const meta = classifyDspSheet(name);
    if (!meta || meta.category !== 'ADDENDUM') continue;
    const rows = readDspRowsFromSheet(sh, meta);
    for (let i = 0; i < rows.length; i++) {
      const m = String(rows[i].nomorLembar || '').match(rx);
      if (m) {
        const seq2 = parseInt(m[1], 10);
        if (!isNaN(seq2) && seq2 > maxAmend) maxAmend = seq2;
      }
    }
  }
  return String(maxAmend + 1).padStart(2, '0');
}

function buildAcceptanceDirectoryFromRows(allAcceptanceRows, allAddendumRows) {
  const addendumMaxBySeq4 = {};
  for (let i = 0; i < allAddendumRows.length; i++) {
    const m = String(allAddendumRows[i].nomorLembar || '').match(/\/DSP-(\d{4})-(\d{2})\//i);
    if (m) {
      const seq4 = m[1];
      const seq2 = parseInt(m[2], 10);
      if (!isNaN(seq2) && (!addendumMaxBySeq4[seq4] || seq2 > addendumMaxBySeq4[seq4])) {
        addendumMaxBySeq4[seq4] = seq2;
      }
    }
  }

  // Urutkan Acceptance terbaru ke terlama agar data paling mutakhir dipilih saat deduplikasi
  const sortedAcc = allAcceptanceRows.slice().sort(function (a, b) {
    const yDiff = Number(b.year || 0) - Number(a.year || 0);
    if (yDiff !== 0) return yDiff;
    return b.rowNumber - a.rowNumber;
  });

  const seenMap = {};
  const directory = [];
  for (let i = 0; i < sortedAcc.length; i++) {
    const row = sortedAcc[i];
    const bandarUdara = String(row.bandarUdara || '').trim();
    if (!bandarUdara) continue;
    const nomorLembar = String(row.nomorLembar || '').trim();
    const seqMatch = nomorLembar.match(/\/DSP-(\d{4})\//i);
    const dspSeq4 = seqMatch ? seqMatch[1] : '';
    const jenisSertifikat = /^RBU\//i.test(nomorLembar) ? 'RBU' : 'SBU';
    const dedupKey = dspSeq4 ? ('SEQ:' + dspSeq4) : ('NAME:' + normalizeAirportName(bandarUdara));
    if (seenMap[dedupKey]) continue;
    seenMap[dedupKey] = true;

    const nextAmendNum = (dspSeq4 && addendumMaxBySeq4[dspSeq4] ? addendumMaxBySeq4[dspSeq4] : 0) + 1;
    directory.push({
      bandarUdara: bandarUdara,
      wilker: String(row.wilker || '').trim(),
      jenisSertifikat: jenisSertifikat,
      dspSeq4: dspSeq4,
      nomorLembar: nomorLembar,
      year: String(row.year || ''),
      nextAmendmentSeq2: String(nextAmendNum).padStart(2, '0')
    });
  }

  directory.sort(function (a, b) {
    return a.bandarUdara.localeCompare(b.bandarUdara, 'id');
  });
  return directory;
}

function resolveDspHeaderAndColumnsFromValues_(allValues) {
  const defaultCols = {
    no: 0,
    bandarUdara: 1,
    nomorLembar: 2,
    nomorDsp: 3,
    pic: 4,
    tanggal: 5,
    wilker: 6,
    ket: 7
  };
  if (!Array.isArray(allValues) || allValues.length === 0) {
    return { headerRow: 3, totalCols: DSP_TOTAL_COLS, cols: defaultCols };
  }
  const scanCount = Math.min(6, allValues.length);
  let maxColsInPreview = 0;
  for (let r = 0; r < scanCount; r++) {
    if (Array.isArray(allValues[r]) && allValues[r].length > maxColsInPreview) {
      maxColsInPreview = allValues[r].length;
    }
  }
  for (let r = 0; r < scanCount; r++) {
    const row = Array.isArray(allValues[r]) ? allValues[r] : [];
    let foundBandaraCol = -1;
    for (let c = 0; c < row.length; c++) {
      const cellStr = String(row[c] || '').trim().toLowerCase().replace(/\s+/g, ' ');
      if (cellStr.indexOf('bandar udara') !== -1) {
        foundBandaraCol = c;
        break;
      }
    }
    if (foundBandaraCol !== -1) {
      const cols = {
        no: -1,
        bandarUdara: foundBandaraCol,
        nomorLembar: -1,
        nomorDsp: -1,
        pic: -1,
        wilker: -1,
        tanggal: -1,
        ket: -1
      };
      let maxFoundCol = foundBandaraCol;
      for (let c = 0; c < row.length; c++) {
        const h = String(row[c] || '').trim().toLowerCase().replace(/\s+/g, ' ');
        if (!h) continue;
        if (cols.no === -1 && (h === 'no' || h === 'no.')) {
          cols.no = c;
          if (c > maxFoundCol) maxFoundCol = c;
        } else if (h.indexOf('bandar udara') !== -1) {
          cols.bandarUdara = c;
          if (c > maxFoundCol) maxFoundCol = c;
        } else if (cols.nomorLembar === -1 && (h.indexOf('nomor lembar') !== -1 || h.indexOf('no lembar') !== -1 || h.indexOf('no. lembar') !== -1)) {
          cols.nomorLembar = c;
          if (c > maxFoundCol) maxFoundCol = c;
        } else if (cols.nomorDsp === -1 && (h.indexOf('nomor dokumen') !== -1 || h.indexOf('no dokumen') !== -1 || h.indexOf('no. dokumen') !== -1)) {
          cols.nomorDsp = c;
          if (c > maxFoundCol) maxFoundCol = c;
        } else if (cols.wilker === -1 && (h.indexOf('wilker') !== -1 || h.indexOf('wilayah kerja') !== -1)) {
          cols.wilker = c;
          if (c > maxFoundCol) maxFoundCol = c;
        } else if (cols.tanggal === -1 && (h.indexOf('tanggal') !== -1 || h === 'tgl' || h === 'tgl.')) {
          cols.tanggal = c;
          if (c > maxFoundCol) maxFoundCol = c;
        } else if (cols.ket === -1 && (h === 'ket' || h === 'ket.' || h.indexOf('keterangan') !== -1)) {
          cols.ket = c;
          if (c > maxFoundCol) maxFoundCol = c;
        } else if (cols.pic === -1 && (h === 'pic' || h.indexOf('pic') !== -1)) {
          cols.pic = c;
          if (c > maxFoundCol) maxFoundCol = c;
        }
      }
      const totalCols = Math.max(maxFoundCol + 1, Math.min(12, maxColsInPreview));
      return { headerRow: r + 1, totalCols: totalCols, cols: cols };
    }
  }
  return { headerRow: 3, totalCols: Math.max(DSP_TOTAL_COLS, Math.min(12, maxColsInPreview)), cols: defaultCols };
}

function parseDspRowsFromValues_(allValues, meta) {
  if (!Array.isArray(allValues) || allValues.length === 0) return [];
  const resolved = resolveDspHeaderAndColumnsFromValues_(allValues);
  const headerRow = resolved.headerRow;
  const cols = resolved.cols;
  if (allValues.length <= headerRow) return [];

  const records = [];
  for (let i = headerRow; i < allValues.length; i++) {
    const r = Array.isArray(allValues[i]) ? allValues[i] : [];
    const bandarUdara = cols.bandarUdara >= 0 ? String(r[cols.bandarUdara] || '').trim() : '';
    const nomorLembar = cols.nomorLembar >= 0 ? String(r[cols.nomorLembar] || '').trim() : '';
    if (!bandarUdara && !nomorLembar) continue;
    if (isDspTemplateRow(bandarUdara, nomorLembar)) continue;

    const noVal = cols.no >= 0 ? r[cols.no] : '';
    const nomorDsp = cols.nomorDsp >= 0 ? String(r[cols.nomorDsp] || '').trim() : '';
    const pic = cols.pic >= 0 ? String(r[cols.pic] || '').trim() : '';
    const tanggal = cols.tanggal >= 0 ? formatDspDateCellIndonesia(r[cols.tanggal]) : '';
    const wilker = cols.wilker >= 0 ? String(r[cols.wilker] || '').trim() : '';
    const ket = cols.ket >= 0 ? String(r[cols.ket] || '').trim() : '';

    records.push({
      rowNumber: i + 1,
      sheetName: meta.sheetName,
      category: meta.category,
      year: meta.year,
      no: String(noVal === null || noVal === undefined ? '' : noVal).trim(),
      bandarUdara: bandarUdara,
      nomorLembar: nomorLembar,
      nomorDsp: nomorDsp,
      pic: pic,
      tanggal: tanggal,
      wilker: wilker,
      ket: ket
    });
  }
  return records;
}

function detectAirportTabHeaderRowFromValues_(allValues) {
  if (!Array.isArray(allValues) || allValues.length === 0) {
    return { headerRow: 1, cols: { no: 0, nama: 1, provinsi: 2, pengelola: 3, kode: -1 }, lastCol: 4 };
  }
  const scanRows = Math.min(5, allValues.length);
  let lastCol = 1;
  for (let r = 0; r < scanRows; r++) {
    if (Array.isArray(allValues[r]) && allValues[r].length > lastCol) {
      lastCol = allValues[r].length;
    }
  }
  lastCol = Math.min(12, Math.max(1, lastCol));

  let headerRow = 1;
  let bestScore = -1;
  let bestCols = { no: -1, nama: -1, provinsi: -1, pengelola: -1, kode: -1 };

  for (let r = 0; r < scanRows; r++) {
    const row = Array.isArray(allValues[r]) ? allValues[r] : [];
    const cols = { no: -1, nama: -1, provinsi: -1, pengelola: -1, kode: -1 };
    let score = 0;
    for (let c = 0; c < row.length; c++) {
      const h = String(row[c] || '').trim().toLowerCase().replace(/\s+/g, ' ');
      if (!h) continue;
      if (cols.no < 0 && (h === 'no' || h === 'no.' || h === 'nomor')) {
        cols.no = c;
        score += 1;
      } else if (cols.kode < 0 && (h === 'kode iata' || h === 'iata' || h === 'kode bandara' || h.indexOf('kode') !== -1 || h.indexOf('iata') !== -1)) {
        cols.kode = c;
        score += 2;
      } else if (cols.nama < 0 && (h === 'nama bandara' || h === 'nama bandar udara' || h === 'bandar udara' || h === 'bandara')) {
        cols.nama = c;
        score += 6;
      } else if (cols.nama < 0 && h.length <= 40 && h.indexOf(' - ') === -1 && (h.indexOf('nama bandara') !== -1 || h.indexOf('nama bandar') !== -1 || h.indexOf('bandar udara') !== -1 || h.indexOf('bandara') !== -1 || h === 'nama')) {
        cols.nama = c;
        score += 4;
      } else if (cols.provinsi < 0 && (h.indexOf('provinsi') !== -1 || h.indexOf('wilayah') !== -1)) {
        cols.provinsi = c;
        score += 2;
      } else if (cols.pengelola < 0 && (h.indexOf('pengelola') !== -1 || h.indexOf('penyelenggara') !== -1 || h.indexOf('operator') !== -1)) {
        cols.pengelola = c;
        score += 2;
      }
    }
    if (cols.nama >= 0 && score > bestScore) {
      bestScore = score;
      headerRow = r + 1;
      bestCols = cols;
    }
  }

  if (bestCols.nama < 0) {
    bestCols = {
      no: lastCol >= 2 ? 0 : -1,
      nama: lastCol >= 2 ? 1 : 0,
      provinsi: lastCol >= 3 ? 2 : -1,
      pengelola: lastCol >= 4 ? 3 : -1,
      kode: -1
    };
  }
  return { headerRow: headerRow, cols: bestCols, lastCol: lastCol };
}

function parseDspBandarUdaraFromValues_(allValues, exists) {
  if (!exists) {
    return {
      exists: false,
      list: [],
      count: 0,
      pengelolaByIata: {},
      pengelolaByName: {},
      provinsiByIata: {},
      provinsiByName: {}
    };
  }
  const detected = detectAirportTabHeaderRowFromValues_(allValues);
  if (!Array.isArray(allValues) || allValues.length <= detected.headerRow) {
    return {
      exists: true,
      list: [],
      count: 0,
      pengelolaByIata: {},
      pengelolaByName: {},
      provinsiByIata: {},
      provinsiByName: {}
    };
  }

  const cols = detected.cols;
  const list = [];
  const pengelolaByIata = {};
  const pengelolaByName = {};
  const provinsiByIata = {};
  const provinsiByName = {};

  for (let i = detected.headerRow; i < allValues.length; i++) {
    const row = Array.isArray(allValues[i]) ? allValues[i] : [];
    const noVal = cols.no >= 0 ? row[cols.no] : '';
    const kodeIata = cols.kode >= 0 ? String(row[cols.kode] || '').trim().toUpperCase() : '';
    const namaBandara = cols.nama >= 0 ? String(row[cols.nama] || '').trim() : '';
    if (isDspTotalOrEmptyRow(namaBandara, noVal, kodeIata)) continue;

    const rawProv = cols.provinsi >= 0 ? String(row[cols.provinsi] || '').trim() : '';
    const pengelola = cols.pengelola >= 0 ? String(row[cols.pengelola] || '').trim() : '';
    const normProv = normalizeIndonesianProvince(rawProv);
    const resolvedProv = normProv || rawProv || '';

    list.push({
      no: list.length + 1,
      kodeIata: kodeIata,
      namaBandara: namaBandara,
      provinsi: resolvedProv,
      pengelola: pengelola,
      geoOrder: getProvinceGeoOrder(rawProv)
    });

    const normFull = normalizeAirportName(namaBandara);
    const normCore = extractDspAirportCoreKey_(namaBandara);

    if (pengelola && pengelola !== '-') {
      if (kodeIata && !pengelolaByIata[kodeIata]) pengelolaByIata[kodeIata] = pengelola;
      if (normFull && !pengelolaByName[normFull]) pengelolaByName[normFull] = pengelola;
      if (normCore && !pengelolaByName[normCore]) pengelolaByName[normCore] = pengelola;
    }

    if (resolvedProv && resolvedProv !== '-') {
      if (kodeIata && !provinsiByIata[kodeIata]) provinsiByIata[kodeIata] = resolvedProv;
      if (normFull && !provinsiByName[normFull]) provinsiByName[normFull] = resolvedProv;
      if (normCore && !provinsiByName[normCore]) provinsiByName[normCore] = resolvedProv;
    }
  }

  return {
    exists: true,
    list: list,
    count: list.length,
    pengelolaByIata: pengelolaByIata,
    pengelolaByName: pengelolaByName,
    provinsiByIata: provinsiByIata,
    provinsiByName: provinsiByName
  };
}

function parseDspBelumAcceptanceFromValues_(allValues, exists, bandaraTabLookup) {
  if (!exists) {
    return { exists: false, list: [], count: 0 };
  }
  const detected = detectAirportTabHeaderRowFromValues_(allValues);
  if (!Array.isArray(allValues) || allValues.length <= detected.headerRow) {
    return { exists: true, list: [], count: 0 };
  }

  const cols = detected.cols;
  const rawList = [];
  for (let i = detected.headerRow; i < allValues.length; i++) {
    const row = Array.isArray(allValues[i]) ? allValues[i] : [];
    const noVal = cols.no >= 0 ? row[cols.no] : '';
    const kodeIata = cols.kode >= 0 ? String(row[cols.kode] || '').trim().toUpperCase() : '';
    const namaBandara = cols.nama >= 0 ? String(row[cols.nama] || '').trim() : '';
    if (isDspTotalOrEmptyRow(namaBandara, noVal, kodeIata)) continue;

    let rawProv = cols.provinsi >= 0 ? String(row[cols.provinsi] || '').trim() : '';
    if (!rawProv || rawProv === '-') {
      const lookedUpProv = lookupProvinsiFromDspBandarUdara_(kodeIata, namaBandara, bandaraTabLookup);
      if (lookedUpProv) rawProv = lookedUpProv;
    }

    let pengelola = cols.pengelola >= 0 ? String(row[cols.pengelola] || '').trim() : '';
    if (!pengelola || pengelola === '-') {
      const lookedUpPengelola = lookupPengelolaFromDspBandarUdara_(kodeIata, namaBandara, bandaraTabLookup);
      if (lookedUpPengelola) pengelola = lookedUpPengelola;
    }

    const normProv = normalizeIndonesianProvince(rawProv);
    rawList.push({
      kodeIata: kodeIata,
      namaBandara: namaBandara,
      provinsi: normProv || rawProv || '-',
      provinsiRaw: rawProv,
      pengelola: pengelola || '-',
      geoOrder: getProvinceGeoOrder(rawProv)
    });
  }

  const sorted = sortAirportsByProvinceAcehToPapua(rawList).map(function (item, idx) {
    return {
      no: idx + 1,
      kodeIata: item.kodeIata,
      namaBandara: item.namaBandara,
      provinsi: item.provinsi,
      pengelola: item.pengelola,
      geoOrder: item.geoOrder
    };
  });

  return {
    exists: true,
    list: sorted,
    count: sorted.length
  };
}

function buildDspAirportKpiFromTabs_(bandaraTab, belumTab) {
  const errors = [];
  if (!bandaraTab || !bandaraTab.exists) {
    const errMsg = 'Tab "Bandar Udara" tidak ditemukan pada Spreadsheet DSP.';
    Logger.log('ERROR getDspAirportKpi_: ' + errMsg + ' Denominator KPI DSP dikembalikan 0 (tanpa fallback Master Bandara).');
    errors.push(errMsg);
  }
  if (!belumTab || !belumTab.exists) {
    const warnMsg = 'Tab "Belum Acceptance" tidak ditemukan pada Spreadsheet DSP.';
    Logger.log('PERINGATAN getDspAirportKpi_: ' + warnMsg);
    errors.push(warnMsg);
  }

  const totalBandaraDsp = bandaraTab && bandaraTab.exists ? bandaraTab.count : 0;
  const missingBandaraDsp = belumTab && belumTab.exists ? belumTab.count : 0;
  const coveredBandaraDsp = totalBandaraDsp > 0
    ? Math.max(0, totalBandaraDsp - missingBandaraDsp)
    : 0;
  const coveragePercent = totalBandaraDsp > 0
    ? Math.round((coveredBandaraDsp / totalBandaraDsp) * 100)
    : 0;

  return {
    source: 'dsp_tabs',
    bandarUdaraExists: Boolean(bandaraTab && bandaraTab.exists),
    belumAcceptanceExists: Boolean(belumTab && belumTab.exists),
    totalBandaraDsp: totalBandaraDsp,
    coveredBandaraDsp: coveredBandaraDsp,
    missingBandaraDsp: missingBandaraDsp,
    coveragePercent: coveragePercent,
    totalMasterBandara: totalBandaraDsp,
    coveredMasterBandara: coveredBandaraDsp,
    missingMasterBandara: missingBandaraDsp,
    missingAirports: belumTab ? belumTab.list : [],
    dspBandarUdaraList: bandaraTab ? bandaraTab.list : [],
    error: errors.join(' ')
  };
}

/**
 * Membaca seluruh tab DSP (Acceptance*, Addendum*, Bandar Udara, Belum Acceptance)
 * dalam 1x SheetsEngine_.batchReadTabs dan menyimpannya ke CacheManager_ (auto-chunked).
 */
function readDspBundleCached_(forceRefresh, dspSsOptional) {
  const cacheKey = 'dsp:bundle';
  const bypass = Boolean(forceRefresh);

  if (!bypass) {
    const cached = CacheManager_.getEntry(cacheKey);
    if (cached && cached.data && typeof cached.data === 'object') {
      return {
        bundle: cached.data,
        cacheInfo: {
          hit: true,
          engine: cached.engine || 'spreadsheet_app',
          syncedAt: cached.savedAt || formatIsoNow()
        }
      };
    }
  }

  const dspId = resolveSpreadsheetIdForModule_('dsp', dspSsOptional);
  const titleRes = SheetsEngine_.listSheetTitlesDetailed(dspId, dspSsOptional);
  const titles = titleRes.titles || [];

  const dspMetas = [];
  let bandarUdaraTabName = '';
  let belumAcceptanceTabName = '';
  const tabsToRead = [];

  for (let i = 0; i < titles.length; i++) {
    const name = titles[i];
    const lower = String(name || '').trim().toLowerCase();
    const meta = classifyDspSheet(name);
    if (meta) {
      dspMetas.push(meta);
      tabsToRead.push(name);
    } else if (!bandarUdaraTabName && lower === 'bandar udara') {
      bandarUdaraTabName = name;
      tabsToRead.push(name);
    } else if (!belumAcceptanceTabName && lower === 'belum acceptance') {
      belumAcceptanceTabName = name;
      tabsToRead.push(name);
    }
  }

  const batchRes = SheetsEngine_.batchReadTabsDetailed(dspId, tabsToRead, dspSsOptional);
  const dataMap = batchRes.data || {};
  const engineUsed = batchRes.engine || titleRes.engine || 'spreadsheet_app';

  const allAcceptanceRows = [];
  const allAddendumRows = [];
  for (let i = 0; i < dspMetas.length; i++) {
    const meta = dspMetas[i];
    const sheetRows = parseDspRowsFromValues_(dataMap[meta.sheetName] || [], meta);
    if (meta.category === 'ACCEPTANCE') {
      for (let a = 0; a < sheetRows.length; a++) allAcceptanceRows.push(sheetRows[a]);
    } else if (meta.category === 'ADDENDUM') {
      for (let d = 0; d < sheetRows.length; d++) allAddendumRows.push(sheetRows[d]);
    }
  }

  let maxAccSeq = 0;
  let allAcceptanceSbu = 0;
  let allAcceptanceRbu = 0;
  for (let i = 0; i < allAcceptanceRows.length; i++) {
    const nl = String(allAcceptanceRows[i].nomorLembar || '').trim();
    if (/^SBU\//i.test(nl)) allAcceptanceSbu++;
    else if (/^RBU\//i.test(nl)) allAcceptanceRbu++;
    const m = nl.match(/\/DSP-(\d{4})\//i);
    if (m) {
      const seq = parseInt(m[1], 10);
      if (!isNaN(seq) && seq > maxAccSeq) maxAccSeq = seq;
    }
  }
  const nextAcceptanceSeq = String(maxAccSeq + 1).padStart(4, '0');

  const bandaraTab = parseDspBandarUdaraFromValues_(
    bandarUdaraTabName ? (dataMap[bandarUdaraTabName] || []) : [],
    Boolean(bandarUdaraTabName)
  );
  const belumTab = parseDspBelumAcceptanceFromValues_(
    belumAcceptanceTabName ? (dataMap[belumAcceptanceTabName] || []) : [],
    Boolean(belumAcceptanceTabName),
    bandaraTab
  );
  const dspKpi = buildDspAirportKpiFromTabs_(bandaraTab, belumTab);
  const acceptanceDirectory = buildAcceptanceDirectoryFromRows(allAcceptanceRows, allAddendumRows);

  const syncedAt = formatIsoNow();
  const bundle = {
    allAcceptanceRows: allAcceptanceRows,
    allAddendumRows: allAddendumRows,
    allAcceptanceSbu: allAcceptanceSbu,
    allAcceptanceRbu: allAcceptanceRbu,
    nextAcceptanceSeq: nextAcceptanceSeq,
    dspKpi: dspKpi,
    acceptanceDirectory: acceptanceDirectory
  };

  const modCfg = getModuleConfig_('dsp');
  CacheManager_.set(cacheKey, bundle, modCfg ? modCfg.ttlSeconds : 300, {
    moduleKey: 'dsp',
    engine: engineUsed,
    savedAt: syncedAt
  });

  return {
    bundle: bundle,
    cacheInfo: {
      hit: false,
      engine: engineUsed,
      syncedAt: syncedAt
    }
  };
}

function handleGetDspDataRequest(token, params) {
  const user = resolveActiveSessionUser(token);
  if (!user) {
    return jsonResponse({
      status: 'error',
      code: 401,
      message: 'Sesi tidak valid atau telah berakhir. Silakan masuk kembali.'
    });
  }

  const p = params || {};
  const filterCat = String(p.category || 'ALL').trim().toUpperCase();
  const filterYear = String(p.year || 'ALL').trim().toUpperCase();
  const forceRefresh = isForceRefreshFlag_(p);

  const loaded = readDspBundleCached_(forceRefresh);
  const bundle = loaded.bundle;
  const allAcceptanceRows = Array.isArray(bundle.allAcceptanceRows) ? bundle.allAcceptanceRows : [];
  const allAddendumRows = Array.isArray(bundle.allAddendumRows) ? bundle.allAddendumRows : [];
  const dspKpi = bundle.dspKpi || buildDspAirportKpiFromTabs_(null, null);

  const sourceRows = filterCat === 'ACCEPTANCE'
    ? allAcceptanceRows
    : (filterCat === 'ADDENDUM' ? allAddendumRows : allAcceptanceRows.concat(allAddendumRows));

  const yearsSet = {};
  const wilkerSet = {};
  const allRows = [];

  for (let i = 0; i < sourceRows.length; i++) {
    const row = sourceRows[i];
    if (row.year) yearsSet[row.year] = true;
    if (row.wilker) wilkerSet[row.wilker] = true;
    if (filterYear !== 'ALL' && row.year !== filterYear) continue;
    allRows.push(row);
  }

  const availableYears = Object.keys(yearsSet).sort(function (a, b) {
    return Number(b) - Number(a);
  });
  const availableWilker = Object.keys(wilkerSet).sort(function (a, b) {
    return a.localeCompare(b, 'id');
  });

  // Urutkan terbaru ke terlama berdasarkan tahun lalu nomor urut
  allRows.sort(function (a, b) {
    const yDiff = Number(b.year || 0) - Number(a.year || 0);
    if (yDiff !== 0) return yDiff;
    const noA = parseInt(a.no, 10);
    const noB = parseInt(b.no, 10);
    if (!isNaN(noA) && !isNaN(noB) && noA !== noB) return noB - noA;
    return b.rowNumber - a.rowNumber;
  });

  let filteredSbu = 0;
  let filteredRbu = 0;
  for (let i = 0; i < allRows.length; i++) {
    const nl = String(allRows[i].nomorLembar || '').trim();
    if (/^SBU\//i.test(nl)) filteredSbu++;
    else if (/^RBU\//i.test(nl)) filteredRbu++;
  }

  return jsonResponse({
    status: 'success',
    category: filterCat,
    year: filterYear,
    availableYears: availableYears,
    availableWilker: availableWilker,
    total: allRows.length,
    dspKpi: {
      totalBandaraDsp: dspKpi.totalBandaraDsp,
      coveredBandaraDsp: dspKpi.coveredBandaraDsp,
      missingBandaraDsp: dspKpi.missingBandaraDsp,
      coveragePercent: dspKpi.coveragePercent,
      error: dspKpi.error || ''
    },
    kpi: {
      totalBandaraDsp: dspKpi.totalBandaraDsp,
      coveredBandaraDsp: dspKpi.coveredBandaraDsp,
      missingBandaraDsp: dspKpi.missingBandaraDsp,
      coveragePercent: dspKpi.coveragePercent,
      // Alias kompatibilitas mundur (dikunci ke tab Bandar Udara & Belum Acceptance DSP)
      totalMasterBandara: dspKpi.totalBandaraDsp,
      coveredMasterBandara: dspKpi.coveredBandaraDsp,
      missingMasterBandara: dspKpi.missingBandaraDsp,
      filteredTotal: allRows.length,
      filteredSbu: filteredSbu,
      filteredRbu: filteredRbu,
      allAcceptanceSbu: Number(bundle.allAcceptanceSbu || 0),
      allAcceptanceRbu: Number(bundle.allAcceptanceRbu || 0),
      error: dspKpi.error || ''
    },
    missingAirports: dspKpi.missingAirports || [],
    nextAcceptanceSeq: bundle.nextAcceptanceSeq || '0001',
    acceptanceDirectory: bundle.acceptanceDirectory || [],
    dspBandarUdaraList: dspKpi.dspBandarUdaraList || [],
    masterAirports: dspKpi.dspBandarUdaraList || [],
    data: allRows,
    cacheInfo: loaded.cacheInfo
  });
}

function handleCreateDspRecord(token, payload) {
  const auth = requireModuleMutation(token, 'DSP', 'CREATE');
  if (!auth.ok) return auth.response;
  const user = auth.user;

  const p = payload || {};
  const category = String(p.category || 'ACCEPTANCE').trim().toUpperCase() === 'ADDENDUM' ? 'ADDENDUM' : 'ACCEPTANCE';
  const year = resolveYearParam(p.year, p.tanggal);
  const bandarUdara = String(p.bandarUdara || '').trim();
  const rawNomorLembar = String(p.nomorLembar || '').trim();
  const nomorDsp = String(p.nomorDsp || '').trim();
  const pic = String(p.pic || '').trim();
  const rawTanggal = String(p.tanggal || '').trim();
  const tanggalFormatted = formatDspDateCellIndonesia(rawTanggal);
  const wilker = String(p.wilker || '').trim();
  const ket = String(p.ket || '').trim();

  if (!bandarUdara && !rawNomorLembar) {
    return jsonResponse({
      status: 'error',
      code: 400,
      message: 'Bandar Udara atau Nomor Lembar Penerimaan wajib diisi.'
    });
  }

  return withScriptLock(function () {
    const ss = getSpreadsheetBySource('dsp');
    const info = ensureDspSheetForYear(ss, category, year);
    const sheet = info.sheet;
    const headerRow = info.headerRow;
    const cols = info.cols;

    // Susun Nomor Lembar otomatis di dalam ScriptLock untuk mencegah duplikasi lintas pengguna
    let finalNomorLembar = rawNomorLembar;
    const dateParts = extractDspRomanMonthAndYear(rawTanggal || tanggalFormatted, year);
    const isPlaceholderNomor = isDspTemplateRow(bandarUdara, rawNomorLembar);
    const shouldAutoNumber = !finalNomorLembar || isPlaceholderNomor || p.autoGenerateNumber === true || (p.isManualNomor === false);

    if (category === 'ACCEPTANCE' && shouldAutoNumber) {
      const nextSeq4 = getNextAcceptanceSequence(ss);
      const jenisRaw = String(p.jenisSertifikat || '').trim().toUpperCase();
      const jenis = (jenisRaw === 'RBU' || (!jenisRaw && /^RBU\//i.test(rawNomorLembar))) ? 'RBU' : 'SBU';
      finalNomorLembar = jenis + '/DSP-' + nextSeq4 + '/' + dateParts.romanMonth + '/' + dateParts.year;
    } else if (category === 'ADDENDUM' && shouldAutoNumber) {
      const jenisRaw = String(p.jenisSertifikat || '').trim().toUpperCase();
      const jenis = (jenisRaw === 'RBU' || (!jenisRaw && /^RBU\//i.test(rawNomorLembar))) ? 'RBU' : 'SBU';
      let dspSeq4 = String(p.dspSeq4 || '').replace(/\D/g, '');
      if (!dspSeq4) {
        const parsedAdd = rawNomorLembar.match(/\/DSP-(\d{4})(?:-\d{2})?\//i);
        if (parsedAdd) dspSeq4 = parsedAdd[1];
      }
      if (dspSeq4) {
        const paddedSeq4 = dspSeq4.padStart(4, '0');
        let seq2 = String(p.amendmentSeq || '').replace(/\D/g, '');
        if (seq2) {
          seq2 = seq2.padStart(2, '0');
        } else {
          seq2 = getNextAddendumSeq2ForDsp(ss, paddedSeq4);
        }
        finalNomorLembar = jenis + '/DSP-' + paddedSeq4 + '-' + seq2 + '/' + dateParts.romanMonth + '/' + dateParts.year;
      }
    }

    const lastRow = sheet.getLastRow();
    const scanCols = Math.max(info.totalCols, Math.min(12, sheet.getLastColumn() || DSP_TOTAL_COLS));
    let maxValidNo = 0;
    let lastValidDataRow = headerRow;
    let templateRow = -1;

    if (lastRow > headerRow) {
      const numRows = lastRow - headerRow;
      const existing = sheet.getRange(headerRow + 1, 1, numRows, scanCols).getValues();
      for (let i = 0; i < existing.length; i++) {
        const rowArr = existing[i];
        const b = cols.bandarUdara >= 0 ? String(rowArr[cols.bandarUdara] || '').trim() : '';
        const c = cols.nomorLembar >= 0 ? String(rowArr[cols.nomorLembar] || '').trim() : '';
        const absRow = headerRow + 1 + i;

        if (isDspTemplateRow(b, c)) {
          if (templateRow === -1) templateRow = absRow;
          continue;
        }
        if (b || c) {
          if (templateRow === -1) {
            lastValidDataRow = absRow;
          }
          const rawNo = cols.no >= 0 ? String(rowArr[cols.no] || '').trim() : '';
          const n = parseInt(rawNo, 10);
          if (!isNaN(n) && n > maxValidNo) maxValidNo = n;
        }
      }
    }

    let targetRow = lastValidDataRow + 1;
    if (templateRow !== -1) {
      if (lastValidDataRow + 1 < templateRow) {
        // Sudah ada baris kosong tepat di atas baris template
        targetRow = lastValidDataRow + 1;
      } else {
        // Sisipkan baris baru tepat di atas baris template agar template tetap utuh di bawah
        if (typeof sheet.insertRowBefore === 'function') {
          sheet.insertRowBefore(templateRow);
        }
        targetRow = templateRow;
      }
    }

    const nextNo = maxValidNo + 1;
    let maxColIdx = 0;
    Object.keys(cols).forEach(function (k) {
      if (cols[k] > maxColIdx) maxColIdx = cols[k];
    });
    const writeCols = Math.max(maxColIdx + 1, 1);
    const outRow = [];
    for (let c = 0; c < writeCols; c++) outRow.push('');

    if (cols.no >= 0) outRow[cols.no] = nextNo;
    if (cols.bandarUdara >= 0) outRow[cols.bandarUdara] = bandarUdara;
    if (cols.nomorLembar >= 0) outRow[cols.nomorLembar] = finalNomorLembar;
    if (cols.nomorDsp >= 0) outRow[cols.nomorDsp] = nomorDsp;
    if (cols.pic >= 0) outRow[cols.pic] = pic;
    if (cols.tanggal >= 0) {
      const tanggalCell = sheet.getRange(targetRow, cols.tanggal + 1);
      if (typeof tanggalCell.setNumberFormat === 'function') {
        tanggalCell.setNumberFormat('@');
      }
      outRow[cols.tanggal] = tanggalFormatted;
    }
    if (cols.wilker >= 0) outRow[cols.wilker] = wilker;
    if (cols.ket >= 0) outRow[cols.ket] = ket;

    sheet.getRange(targetRow, 1, 1, writeCols).setValues([outRow]);
    CacheManager_.invalidateModule('dsp');

    const modulLabel = category === 'ADDENDUM' ? 'DSP - Amandemen' : 'DSP - Lembar Penerimaan';
    appendActivityLog(
      user,
      modulLabel,
      'TAMBAH',
      finalNomorLembar || bandarUdara,
      'Tambah data pada ' + info.sheetName + ' — Bandara: ' + (bandarUdara || '-') + '; WILKER: ' + (wilker || '-')
    );

    return jsonResponse({
      status: 'success',
      message: 'Data ' + modulLabel + ' berhasil disimpan.',
      sheetName: info.sheetName,
      rowNumber: targetRow,
      record: {
        rowNumber: targetRow,
        sheetName: info.sheetName,
        category: category,
        year: year,
        no: String(nextNo),
        bandarUdara: bandarUdara,
        nomorLembar: finalNomorLembar,
        nomorDsp: nomorDsp,
        pic: pic,
        tanggal: tanggalFormatted,
        wilker: wilker,
        ket: ket
      }
    });
  });
}

function handleUpdateDspRecord(token, payload) {
  const auth = requireModuleMutation(token, 'DSP', 'UPDATE');
  if (!auth.ok) return auth.response;
  const user = auth.user;

  const p = payload || {};
  const sheetName = String(p.sheetName || '').trim();
  const rowNumber = parseInt(String(p.rowNumber || ''), 10);
  const meta = classifyDspSheet(sheetName);
  if (!meta || isNaN(rowNumber) || rowNumber < 2) {
    return jsonResponse({ status: 'error', code: 400, message: 'Parameter tab atau baris DSP tidak valid.' });
  }

  return withScriptLock(function () {
    const ss = getSpreadsheetBySource('dsp');
    const sheet = ss.getSheetByName(sheetName);
    if (!sheet) {
      return jsonResponse({ status: 'error', code: 404, message: 'Tab DSP "' + sheetName + '" tidak ditemukan.' });
    }
    const resolved = resolveDspHeaderAndColumns(sheet);
    const headerRow = resolved.headerRow;
    const cols = resolved.cols;
    if (rowNumber <= headerRow || rowNumber > sheet.getLastRow()) {
      return jsonResponse({ status: 'error', code: 404, message: 'Baris data DSP tidak ditemukan.' });
    }

    const readCols = Math.max(resolved.totalCols, Math.min(12, sheet.getLastColumn()));
    const oldRow = sheet.getRange(rowNumber, 1, 1, readCols).getValues()[0];
    const oldVals = {
      bandarUdara: cols.bandarUdara >= 0 ? String(oldRow[cols.bandarUdara] || '').trim() : '',
      nomorLembar: cols.nomorLembar >= 0 ? String(oldRow[cols.nomorLembar] || '').trim() : '',
      nomorDsp: cols.nomorDsp >= 0 ? String(oldRow[cols.nomorDsp] || '').trim() : '',
      pic: cols.pic >= 0 ? String(oldRow[cols.pic] || '').trim() : '',
      tanggal: cols.tanggal >= 0 ? formatDspDateCellIndonesia(oldRow[cols.tanggal]) : '',
      wilker: cols.wilker >= 0 ? String(oldRow[cols.wilker] || '').trim() : '',
      ket: cols.ket >= 0 ? String(oldRow[cols.ket] || '').trim() : ''
    };

    if (isDspTemplateRow(oldVals.bandarUdara, oldVals.nomorLembar)) {
      return jsonResponse({ status: 'error', code: 400, message: 'Baris template penomoran tidak dapat diubah.' });
    }

    const newVals = {
      bandarUdara: String(p.bandarUdara !== undefined ? p.bandarUdara : oldVals.bandarUdara).trim(),
      nomorLembar: String(p.nomorLembar !== undefined ? p.nomorLembar : oldVals.nomorLembar).trim(),
      nomorDsp: String(p.nomorDsp !== undefined ? p.nomorDsp : oldVals.nomorDsp).trim(),
      pic: String(p.pic !== undefined ? p.pic : oldVals.pic).trim(),
      tanggal: p.tanggal !== undefined ? formatDspDateCellIndonesia(p.tanggal) : oldVals.tanggal,
      wilker: String(p.wilker !== undefined ? p.wilker : oldVals.wilker).trim(),
      ket: String(p.ket !== undefined ? p.ket : oldVals.ket).trim()
    };

    if (!newVals.bandarUdara && !newVals.nomorLembar) {
      return jsonResponse({ status: 'error', code: 400, message: 'Bandar Udara atau Nomor Lembar Penerimaan wajib diisi.' });
    }

    const updatedRow = oldRow.slice();
    if (cols.bandarUdara >= 0) updatedRow[cols.bandarUdara] = newVals.bandarUdara;
    if (cols.nomorLembar >= 0) updatedRow[cols.nomorLembar] = newVals.nomorLembar;
    if (cols.nomorDsp >= 0) updatedRow[cols.nomorDsp] = newVals.nomorDsp;
    if (cols.pic >= 0) updatedRow[cols.pic] = newVals.pic;
    if (cols.tanggal >= 0) {
      const tanggalCell = sheet.getRange(rowNumber, cols.tanggal + 1);
      if (typeof tanggalCell.setNumberFormat === 'function') tanggalCell.setNumberFormat('@');
      updatedRow[cols.tanggal] = newVals.tanggal;
    }
    if (cols.wilker >= 0) updatedRow[cols.wilker] = newVals.wilker;
    if (cols.ket >= 0) updatedRow[cols.ket] = newVals.ket;

    sheet.getRange(rowNumber, 1, 1, readCols).setValues([updatedRow]);
    CacheManager_.invalidateModule('dsp');

    const fieldLabels = {
      bandarUdara: 'Bandar Udara',
      nomorLembar: 'Nomor Lembar',
      nomorDsp: 'Nomor DSP',
      pic: 'PIC',
      tanggal: 'Tanggal',
      wilker: 'WILKER',
      ket: 'Ket'
    };
    const diffs = [];
    Object.keys(fieldLabels).forEach(function (k) {
      if (oldVals[k] !== newVals[k]) {
        diffs.push(fieldLabels[k] + ': ' + (oldVals[k] || '-') + ' -> ' + (newVals[k] || '-'));
      }
    });

    const modulLabel = meta.category === 'ADDENDUM' ? 'DSP - Amandemen' : 'DSP - Lembar Penerimaan';
    appendActivityLog(
      user,
      modulLabel,
      'EDIT',
      newVals.nomorLembar || newVals.bandarUdara,
      diffs.length > 0 ? diffs.join('; ') : 'Pembaruan baris ' + rowNumber + ' pada ' + sheetName
    );

    return jsonResponse({
      status: 'success',
      message: 'Data ' + modulLabel + ' berhasil diperbarui.',
      record: {
        rowNumber: rowNumber,
        sheetName: sheetName,
        category: meta.category,
        year: meta.year,
        no: cols.no >= 0 ? String(oldRow[cols.no] || '').trim() : '',
        bandarUdara: newVals.bandarUdara,
        nomorLembar: newVals.nomorLembar,
        nomorDsp: newVals.nomorDsp,
        pic: newVals.pic,
        tanggal: newVals.tanggal,
        wilker: newVals.wilker,
        ket: newVals.ket
      }
    });
  });
}

function handleDeleteDspRecord(token, payload) {
  const auth = requireModuleMutation(token, 'DSP', 'DELETE');
  if (!auth.ok) return auth.response;
  const user = auth.user;

  const p = payload || {};
  const sheetName = String(p.sheetName || '').trim();
  const rowNumber = parseInt(String(p.rowNumber || ''), 10);
  const meta = classifyDspSheet(sheetName);
  if (!meta || isNaN(rowNumber) || rowNumber < 2) {
    return jsonResponse({ status: 'error', code: 400, message: 'Parameter tab atau baris DSP tidak valid.' });
  }

  return withScriptLock(function () {
    const ss = getSpreadsheetBySource('dsp');
    const sheet = ss.getSheetByName(sheetName);
    if (!sheet) {
      return jsonResponse({ status: 'error', code: 404, message: 'Tab DSP "' + sheetName + '" tidak ditemukan.' });
    }
    const resolved = resolveDspHeaderAndColumns(sheet);
    const headerRow = resolved.headerRow;
    const cols = resolved.cols;
    if (rowNumber <= headerRow || rowNumber > sheet.getLastRow()) {
      return jsonResponse({ status: 'error', code: 404, message: 'Baris data DSP tidak ditemukan.' });
    }

    const readCols = Math.max(resolved.totalCols, Math.min(12, sheet.getLastColumn()));
    const rowValues = sheet.getRange(rowNumber, 1, 1, readCols).getValues()[0];
    const snapshot = {
      sheetName: sheetName,
      no: cols.no >= 0 ? String(rowValues[cols.no] || '').trim() : '',
      bandarUdara: cols.bandarUdara >= 0 ? String(rowValues[cols.bandarUdara] || '').trim() : '',
      nomorLembar: cols.nomorLembar >= 0 ? String(rowValues[cols.nomorLembar] || '').trim() : '',
      nomorDsp: cols.nomorDsp >= 0 ? String(rowValues[cols.nomorDsp] || '').trim() : '',
      pic: cols.pic >= 0 ? String(rowValues[cols.pic] || '').trim() : '',
      tanggal: cols.tanggal >= 0 ? formatDspDateCellIndonesia(rowValues[cols.tanggal]) : '',
      wilker: cols.wilker >= 0 ? String(rowValues[cols.wilker] || '').trim() : '',
      ket: cols.ket >= 0 ? String(rowValues[cols.ket] || '').trim() : ''
    };

    if (isDspTemplateRow(snapshot.bandarUdara, snapshot.nomorLembar)) {
      return jsonResponse({ status: 'error', code: 400, message: 'Baris template penomoran tidak dapat dihapus.' });
    }

    if (p.expectedBandarUdara && snapshot.bandarUdara && String(p.expectedBandarUdara).trim() !== snapshot.bandarUdara) {
      return jsonResponse({
        status: 'error',
        code: 409,
        message: 'Data pada baris tersebut telah berubah. Muat ulang halaman sebelum menghapus.'
      });
    }

    const modulLabel = meta.category === 'ADDENDUM' ? 'DSP - Amandemen' : 'DSP - Lembar Penerimaan';
    logBeforeDelete(user, modulLabel, snapshot.nomorLembar || snapshot.bandarUdara || (sheetName + '#' + rowNumber), snapshot);

    sheet.deleteRow(rowNumber);
    CacheManager_.invalidateModule('dsp');

    return jsonResponse({
      status: 'success',
      message: 'Data ' + modulLabel + ' berhasil dihapus dan dicatat ke Log Aktivitas.',
      sheetName: sheetName,
      deletedRow: rowNumber
    });
  });
}

/* ==================== MODUL BA ASISTENSI DSP (BIMTEK — MULTI-TAB TAHUNAN) ==================== */

const BA_ASISTENSI_DSP_HEADERS = ['No', 'Nomor Bimtek', 'Bandar Udara', 'Tanggal', 'PIC'];
const BA_ASISTENSI_DSP_TOTAL_COLS = 5;

function resolveBaAsistensiDspSpreadsheetId_() {
  const cfg = getModuleConfig_('ba_asistensi_dsp');
  const propKey = cfg && cfg.propKey ? cfg.propKey : 'SHEET_ID_BA_ASISTENSI_DSP';
  try {
    if (typeof PropertiesService !== 'undefined' && typeof PropertiesService.getScriptProperties === 'function') {
      const propId = String(PropertiesService.getScriptProperties().getProperty(propKey) || '').trim();
      if (propId) return propId;
    }
  } catch (err) {
    Logger.log('Gagal membaca Script Property ' + propKey + ': ' + err.toString());
  }
  return cfg && cfg.fallbackId ? String(cfg.fallbackId).trim() : '';
}

function buildBaAsistensiUnconfiguredResponse_() {
  return jsonResponse({
    status: 'error',
    code: 503,
    unconfigured: true,
    message: 'Spreadsheet BA Asistensi DSP belum dikonfigurasi. Tambahkan Script Property SHEET_ID_BA_ASISTENSI_DSP pada Google Apps Script.'
  });
}

function resolveBaAsistensiHeaderColumnsFromValues_(values) {
  const rows = Array.isArray(values) ? values : [];
  const maxScan = Math.min(rows.length, 6);
  let headerRowIdx = 3; // Default Baris 4 (0-based = 3)
  let foundHeader = false;
  const colMap = {
    no: 0,
    nomorBimtek: 1,
    bandarUdara: 2,
    tanggal: 3,
    pic: 4
  };

  for (let r = 0; r < maxScan; r++) {
    const row = Array.isArray(rows[r]) ? rows[r] : [];
    let hasNomorBimtek = false;
    let hasBandarUdara = false;
    for (let c = 0; c < row.length; c++) {
      const txt = String(row[c] || '').trim().toLowerCase().replace(/\s+/g, ' ');
      if (txt.indexOf('nomor bimtek') !== -1 || txt.indexOf('no. bimtek') !== -1 || txt.indexOf('no bimtek') !== -1) {
        hasNomorBimtek = true;
      }
      if (txt.indexOf('bandar udara') !== -1 || txt === 'bandara') {
        hasBandarUdara = true;
      }
    }
    if (hasNomorBimtek && hasBandarUdara) {
      headerRowIdx = r;
      foundHeader = true;
      break;
    }
  }

  const headerRow = foundHeader && Array.isArray(rows[headerRowIdx])
    ? rows[headerRowIdx]
    : (Array.isArray(rows[3]) ? rows[3] : []);

  if (headerRow.length > 0) {
    for (let c = 0; c < headerRow.length; c++) {
      const h = String(headerRow[c] || '').trim().toLowerCase().replace(/\s+/g, ' ');
      if (!h) continue;
      if ((h === 'no' || h === 'no.') && colMap.no === 0) {
        colMap.no = c;
      } else if (h.indexOf('nomor bimtek') !== -1 || h.indexOf('no. bimtek') !== -1 || h.indexOf('no bimtek') !== -1 || h.indexOf('nomor ba') !== -1) {
        colMap.nomorBimtek = c;
      } else if (h.indexOf('bandar udara') !== -1 || h === 'bandara') {
        colMap.bandarUdara = c;
      } else if (h.indexOf('tanggal') !== -1 || h === 'tgl') {
        colMap.tanggal = c;
      } else if (h === 'pic' || h.indexOf('pic') !== -1 || h.indexOf('petugas') !== -1) {
        colMap.pic = c;
      }
    }
  }

  return {
    headerRowIndex: headerRowIdx,
    headerRowNumber: headerRowIdx + 1,
    colMap: colMap
  };
}

function extractBaAsistensiSeqNum_(noVal, nomorBimtek) {
  const nomorStr = String(nomorBimtek || '').trim();
  const mLead = nomorStr.match(/^(\d{1,4})\s*\/\s*BIMTEK/i);
  if (mLead && mLead[1]) {
    const parsedLead = parseInt(mLead[1], 10);
    if (!isNaN(parsedLead) && parsedLead > 0) return parsedLead;
  }
  const mAny = nomorStr.match(/^(\d{1,4})\s*\//);
  if (mAny && mAny[1]) {
    const parsedAny = parseInt(mAny[1], 10);
    if (!isNaN(parsedAny) && parsedAny > 0) return parsedAny;
  }
  const parsedNo = parseInt(String(noVal || '').replace(/[^\d]/g, ''), 10);
  return !isNaN(parsedNo) && parsedNo > 0 ? parsedNo : 0;
}

function extractBaAsistensiIata_(nomorBimtek) {
  const m = String(nomorBimtek || '').trim().match(/\/BIMTEK\/DSP\/([A-Z0-9]{2,4})\//i);
  return m && m[1] ? m[1].toUpperCase() : '';
}

function buildBaAsistensiNumber_(seqNum, kodeIata, romanMonth, yearStr) {
  const nn = String(Math.max(1, parseInt(seqNum, 10) || 1)).padStart(2, '0');
  const iata = String(kodeIata || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
  const rom = String(romanMonth || 'I').trim().toUpperCase();
  const yr = String(yearStr || getCurrentJakartaYear()).trim();
  if (iata) {
    return nn + '/BIMTEK/DSP/' + iata + '/' + rom + '/' + yr;
  }
  return nn + '/BIMTEK/DSP/' + rom + '/' + yr;
}

function resolveRomanAndYearFromDateInput_(isoDateStr, fallbackYear) {
  const clean = String(isoDateStr || '').trim();
  const mIso = clean.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (mIso) {
    const monthIdx = Math.max(0, Math.min(11, parseInt(mIso[2], 10) - 1));
    return {
      year: mIso[1],
      romanMonth: ROMAN_MONTHS[monthIdx] || 'I'
    };
  }
  const lower = clean.toLowerCase();
  const idMonths = [
    ['januari', 'jan'],
    ['februari', 'pebruari', 'feb'],
    ['maret', 'mar'],
    ['april', 'apr'],
    ['mei', 'may'],
    ['juni', 'jun'],
    ['juli', 'jul'],
    ['agustus', 'agu', 'ags', 'aug'],
    ['september', 'sep'],
    ['oktober', 'okt', 'oct'],
    ['november', 'nop', 'nov'],
    ['desember', 'des', 'dec']
  ];
  const mYearText = clean.match(/\b(20\d{2})\b/);
  let matchedMonthIdx = -1;
  for (let i = 0; i < idMonths.length; i++) {
    for (let j = 0; j < idMonths[i].length; j++) {
      if (new RegExp('\\b' + idMonths[i][j] + '\\b', 'i').test(lower)) {
        matchedMonthIdx = i;
        break;
      }
    }
    if (matchedMonthIdx >= 0) break;
  }
  if (matchedMonthIdx >= 0) {
    const resolvedYear = mYearText
      ? mYearText[1]
      : (/^\d{4}$/.test(String(fallbackYear || '').trim()) ? String(fallbackYear).trim() : getCurrentJakartaYear());
    return {
      year: resolvedYear,
      romanMonth: ROMAN_MONTHS[matchedMonthIdx] || 'I'
    };
  }
  const d = parseSafeDate(clean);
  const parts = getJakartaDateParts(d);
  const safeYear = /^\d{4}$/.test(String(fallbackYear || '').trim())
    ? String(fallbackYear).trim()
    : String(parts.year);
  return {
    year: safeYear,
    romanMonth: ROMAN_MONTHS[Math.max(0, Math.min(11, parts.month - 1))] || 'I'
  };
}

function parseBaAsistensiDspTabFromValues_(yearStr, allValues) {
  const rows = Array.isArray(allValues) ? allValues : [];
  const resolved = resolveBaAsistensiHeaderColumnsFromValues_(rows);
  const colMap = resolved.colMap;
  const startIdx = resolved.headerRowIndex + 1;
  const records = [];
  let maxValidNo = 0;

  for (let i = startIdx; i < rows.length; i++) {
    const r = Array.isArray(rows[i]) ? rows[i] : [];
    const nomorBimtek = String(r[colMap.nomorBimtek] !== undefined && r[colMap.nomorBimtek] !== null ? r[colMap.nomorBimtek] : '').trim();
    const bandarUdara = String(r[colMap.bandarUdara] !== undefined && r[colMap.bandarUdara] !== null ? r[colMap.bandarUdara] : '').trim();
    // WAJIB: Saring keluar baris pracetak bernomor kosong (kolom Nomor Bimtek & Bandar Udara sama-sama kosong)
    if (!nomorBimtek && !bandarUdara) {
      continue;
    }

    const rawNo = r[colMap.no] !== undefined && r[colMap.no] !== null ? r[colMap.no] : '';
    const parsedNo = parseInt(String(rawNo).replace(/[^\d]/g, ''), 10);
    const seqNum = extractBaAsistensiSeqNum_(rawNo, nomorBimtek);
    const effectiveNo = (!isNaN(parsedNo) && parsedNo > 0) ? parsedNo : seqNum;
    if (effectiveNo > maxValidNo) maxValidNo = effectiveNo;
    if (seqNum > maxValidNo) maxValidNo = seqNum;

    const rawTanggal = r[colMap.tanggal];
    let tanggalStr = '';
    if (Object.prototype.toString.call(rawTanggal) === '[object Date]' && !isNaN(rawTanggal.getTime())) {
      tanggalStr = formatTanggalDisplayIndonesia(rawTanggal);
    } else {
      tanggalStr = String(rawTanggal !== undefined && rawTanggal !== null ? rawTanggal : '').trim();
    }

    const picStr = String(r[colMap.pic] !== undefined && r[colMap.pic] !== null ? r[colMap.pic] : '').trim();
    const rowNumber = i + 1;
    records.push({
      id: yearStr + ':' + rowNumber,
      year: yearStr,
      sheetName: yearStr,
      rowNumber: rowNumber,
      no: effectiveNo || records.length + 1,
      seqNum: seqNum || effectiveNo || records.length + 1,
      nomorBimtek: nomorBimtek,
      bandarUdara: bandarUdara,
      kodeIata: extractBaAsistensiIata_(nomorBimtek),
      tanggal: tanggalStr,
      pic: picStr
    });
  }

  return {
    records: records,
    maxValidNo: maxValidNo,
    nextSeq: String(maxValidNo + 1).padStart(2, '0')
  };
}

function readBaAsistensiDspBundleCached_(forceRefresh) {
  const ssId = resolveBaAsistensiDspSpreadsheetId_();
  if (!ssId) {
    return { unconfigured: true };
  }

  const cacheKey = 'ba_asistensi_dsp:bundle';
  const bypass = Boolean(forceRefresh);

  if (!bypass) {
    const cached = CacheManager_.getEntry(cacheKey);
    if (cached && cached.data && typeof cached.data === 'object') {
      return {
        unconfigured: false,
        bundle: cached.data,
        cacheInfo: {
          hit: true,
          engine: cached.engine || 'spreadsheet_app',
          syncedAt: cached.savedAt || formatIsoNow()
        }
      };
    }
  }

  const titleRes = SheetsEngine_.listSheetTitlesDetailed(ssId);
  const allTitles = titleRes.titles || [];
  const yearTabs = [];
  for (let i = 0; i < allTitles.length; i++) {
    const t = String(allTitles[i] || '').trim();
    // Abaikan tab non-tahun (seperti "Pegawai"); hanya proses tab 4 digit tahun
    if (/^\d{4}$/.test(t) && yearTabs.indexOf(t) === -1) {
      yearTabs.push(t);
    }
  }
  yearTabs.sort(function (a, b) {
    return parseInt(b, 10) - parseInt(a, 10);
  });

  const batchRes = SheetsEngine_.batchReadTabsDetailed(ssId, yearTabs);
  const dataMap = batchRes.data || {};
  const engineUsed = batchRes.engine || titleRes.engine || 'spreadsheet_app';

  const allRecords = [];
  const nextSequenceByYear = {};
  for (let i = 0; i < yearTabs.length; i++) {
    const yr = yearTabs[i];
    const parsed = parseBaAsistensiDspTabFromValues_(yr, dataMap[yr] || []);
    nextSequenceByYear[yr] = parsed.nextSeq;
    for (let r = 0; r < parsed.records.length; r++) {
      allRecords.push(parsed.records[r]);
    }
  }

  const currentYear = getCurrentJakartaYear();
  if (!nextSequenceByYear[currentYear]) {
    nextSequenceByYear[currentYear] = '01';
  }

  // Urutkan terbaru ke terlama (tahun terbesar, lalu nomor urut terbesar)
  allRecords.sort(function (a, b) {
    const yrDiff = (parseInt(b.year, 10) || 0) - (parseInt(a.year, 10) || 0);
    if (yrDiff !== 0) return yrDiff;
    const seqDiff = (Number(b.seqNum || b.no || 0)) - (Number(a.seqNum || a.no || 0));
    if (seqDiff !== 0) return seqDiff;
    return (Number(b.rowNumber || 0)) - (Number(a.rowNumber || 0));
  });

  const uniqueAirportsMap = {};
  let currentYearCount = 0;
  for (let i = 0; i < allRecords.length; i++) {
    const rec = allRecords[i];
    if (String(rec.year) === String(currentYear)) currentYearCount++;
    const key = normalizeAirportKey(rec.bandarUdara || rec.kodeIata);
    if (key) uniqueAirportsMap[key] = true;
  }

  const syncedAt = formatIsoNow();
  const bundle = {
    records: allRecords,
    availableYears: yearTabs,
    nextSequenceByYear: nextSequenceByYear,
    currentYear: currentYear,
    kpi: {
      totalAll: allRecords.length,
      totalCurrentYear: currentYearCount,
      uniqueAirports: Object.keys(uniqueAirportsMap).length
    }
  };

  const modCfg = getModuleConfig_('ba_asistensi_dsp');
  CacheManager_.set(cacheKey, bundle, modCfg ? modCfg.ttlSeconds : 300, {
    moduleKey: 'ba_asistensi_dsp',
    engine: engineUsed,
    savedAt: syncedAt
  });

  return {
    unconfigured: false,
    bundle: bundle,
    cacheInfo: {
      hit: false,
      engine: engineUsed,
      syncedAt: syncedAt
    }
  };
}

function ensureBaAsistensiYearSheet_(ss, yearStr) {
  const safeYear = /^\d{4}$/.test(String(yearStr || '').trim())
    ? String(yearStr).trim()
    : getCurrentJakartaYear();
  let sheet = ss.getSheetByName(safeYear);
  if (sheet) return sheet;

  sheet = ss.insertSheet(safeYear);
  const titleText = 'NOMOR BERITA ACARA BIMTEK DOKUMEN STANDAR PELAYANAN TAHUN ' + safeYear;
  const titleRange = sheet.getRange(2, 1, 1, BA_ASISTENSI_DSP_TOTAL_COLS);
  if (typeof titleRange.merge === 'function') {
    titleRange.merge();
  }
  sheet.getRange(2, 1).setValue(titleText);
  if (typeof titleRange.setFontWeight === 'function') {
    titleRange.setFontWeight('bold');
  }

  const headerRange = sheet.getRange(4, 1, 1, BA_ASISTENSI_DSP_TOTAL_COLS);
  headerRange.setValues([BA_ASISTENSI_DSP_HEADERS]);
  if (typeof headerRange.setFontWeight === 'function') {
    headerRange.setFontWeight('bold');
  }
  return sheet;
}

function findFirstEmptyBaAsistensiRow_(sheet) {
  const lastRow = sheet.getLastRow();
  const lastCol = Math.max(sheet.getLastColumn(), BA_ASISTENSI_DSP_TOTAL_COLS);
  const values = lastRow > 0 ? sheet.getRange(1, 1, lastRow, lastCol).getValues() : [];
  const resolved = resolveBaAsistensiHeaderColumnsFromValues_(values);
  const colMap = resolved.colMap;
  const startIdx = resolved.headerRowIndex + 1;

  let firstEmptyRow = -1;
  let maxValidNo = 0;

  for (let i = startIdx; i < values.length; i++) {
    const row = Array.isArray(values[i]) ? values[i] : [];
    const nomorBimtek = String(row[colMap.nomorBimtek] !== undefined && row[colMap.nomorBimtek] !== null ? row[colMap.nomorBimtek] : '').trim();
    const bandarUdara = String(row[colMap.bandarUdara] !== undefined && row[colMap.bandarUdara] !== null ? row[colMap.bandarUdara] : '').trim();
    if (!nomorBimtek && !bandarUdara) {
      if (firstEmptyRow === -1) {
        firstEmptyRow = i + 1;
      }
      continue;
    }
    const rawNo = row[colMap.no];
    const parsedNo = parseInt(String(rawNo || '').replace(/[^\d]/g, ''), 10);
    const seqNum = extractBaAsistensiSeqNum_(rawNo, nomorBimtek);
    if (!isNaN(parsedNo) && parsedNo > maxValidNo) maxValidNo = parsedNo;
    if (seqNum > maxValidNo) maxValidNo = seqNum;
  }

  const targetRow = firstEmptyRow !== -1
    ? firstEmptyRow
    : Math.max(resolved.headerRowNumber + 1, lastRow + 1);

  return {
    targetRow: targetRow,
    headerRowNumber: resolved.headerRowNumber,
    colMap: colMap,
    maxValidNo: maxValidNo,
    nextNo: maxValidNo + 1
  };
}

/**
 * Helper terpusat untuk membaca daftar resmi Bandar Udara dari tab "Bandar Udara"
 * pada Spreadsheet DSP melalui SheetsEngine_ + CacheManager_ (TTL 600 detik).
 * Struktur kolom tab Bandar Udara:
 *   Kode IATA | Nama Bandara | Latitude | Longitude | Provinsi / Wilayah | Pengelola
 */
function getDspBandaraList_(forceRefresh) {
  const cacheKey = 'dsp:bandara_list';
  if (!forceRefresh) {
    const cached = CacheManager_.getEntry(cacheKey);
    if (cached && Array.isArray(cached.data)) {
      return cached.data;
    }
  }

  let dspSs = null;
  let ssId = resolveSpreadsheetIdForModule_('dsp');
  if (!ssId) {
    try {
      dspSs = getSpreadsheetBySource('dsp');
      if (dspSs && typeof dspSs.getId === 'function') {
        ssId = String(dspSs.getId() || '').trim();
      }
    } catch (e) {
      return [];
    }
  }
  if (!ssId) return [];

  const titleRes = SheetsEngine_.listSheetTitlesDetailed(ssId, dspSs);
  const titles = Array.isArray(titleRes.titles) ? titleRes.titles : [];
  let targetTabName = '';
  for (let i = 0; i < titles.length; i++) {
    if (String(titles[i] || '').trim().toLowerCase() === 'bandar udara') {
      targetTabName = titles[i];
      break;
    }
  }
  if (!targetTabName) return [];

  const batchRes = SheetsEngine_.batchReadTabsDetailed(ssId, [targetTabName], dspSs);
  const rows = (batchRes.data && batchRes.data[targetTabName]) || [];
  if (!Array.isArray(rows) || rows.length === 0) return [];

  const detected = detectAirportTabHeaderRowFromValues_(rows);
  const headerIdx = Math.max(0, Number(detected.headerRow || 1) - 1);
  const cols = detected.cols || { no: -1, kode: 0, nama: 1, provinsi: 4, pengelola: 5 };

  const list = [];
  const seen = {};
  for (let r = headerIdx + 1; r < rows.length; r++) {
    const row = rows[r] || [];
    const noVal = cols.no >= 0 ? row[cols.no] : '';
    const rawIata = cols.kode >= 0 ? String(row[cols.kode] || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '') : '';
    const kodeIata = rawIata === '-' ? '' : rawIata;
    const namaBandara = cols.nama >= 0 ? String(row[cols.nama] || '').trim() : '';
    if (isDspTotalOrEmptyRow(namaBandara, noVal, kodeIata)) continue;

    const rawProv = cols.provinsi >= 0 ? String(row[cols.provinsi] || '').trim() : '';
    const normProv = normalizeIndonesianProvince(rawProv);
    const provinsi = normProv || rawProv || '';
    const pengelola = cols.pengelola >= 0 ? String(row[cols.pengelola] || '').trim() : '';

    const dedupKey = namaBandara.toLowerCase() + '|' + kodeIata;
    if (seen[dedupKey]) continue;
    seen[dedupKey] = true;

    list.push({
      kodeIata: kodeIata,
      namaBandara: namaBandara,
      provinsi: provinsi,
      pengelola: pengelola
    });
  }

  list.sort(function (a, b) {
    return String(a.namaBandara || '').localeCompare(String(b.namaBandara || ''), 'id', { sensitivity: 'base' });
  });

  CacheManager_.set(cacheKey, list, 600, {
    moduleKey: 'dsp',
    engine: batchRes.engine || titleRes.engine || 'spreadsheet_app',
    savedAt: formatIsoNow()
  });

  return list;
}

function handleGetBaAsistensiDspRequest(token, params) {
  const user = resolveActiveSessionUser(token);
  if (!user) {
    return jsonResponse({
      status: 'error',
      code: 401,
      message: 'Sesi tidak valid atau telah berakhir. Silakan masuk kembali.'
    });
  }

  const forceRefresh = isForceRefreshFlag_(params);
  let dspBandaraList = [];
  try {
    dspBandaraList = getDspBandaraList_(forceRefresh);
  } catch (e) {
    Logger.log('[handleGetBaAsistensiDspRequest] Gagal memuat daftar Bandar Udara DSP: ' + String(e));
    dspBandaraList = [];
  }

  const loaded = readBaAsistensiDspBundleCached_(forceRefresh);
  if (loaded.unconfigured) {
    return buildBaAsistensiUnconfiguredResponse_();
  }

  const bundle = loaded.bundle;
  const yearFilter = String(params && params.year ? params.year : 'ALL').trim();
  let rows = Array.isArray(bundle.records) ? bundle.records.slice() : [];
  if (yearFilter && yearFilter.toUpperCase() !== 'ALL') {
    rows = rows.filter(function (rec) {
      return String(rec.year) === yearFilter;
    });
  }

  return jsonResponse({
    status: 'success',
    year: yearFilter || 'ALL',
    currentYear: bundle.currentYear,
    availableYears: bundle.availableYears || [],
    nextSequenceByYear: bundle.nextSequenceByYear || {},
    kpi: bundle.kpi || { totalAll: 0, totalCurrentYear: 0, uniqueAirports: 0 },
    total: rows.length,
    data: rows,
    records: rows,
    dspBandaraList: dspBandaraList,
    cacheInfo: loaded.cacheInfo
  });
}

function handleCreateBaAsistensiDsp(token, payload) {
  const auth = requireModuleMutation(token, 'BA_ASISTENSI_DSP', 'CREATE');
  if (!auth.ok) return auth.response;

  const ssId = resolveBaAsistensiDspSpreadsheetId_();
  if (!ssId) return buildBaAsistensiUnconfiguredResponse_();

  const bandarUdara = String(payload.bandarUdara || payload.bandara || '').trim();
  const tanggalDisplay = String(payload.tanggal || '').trim();
  const tanggalMulaiIso = String(payload.tanggalMulai || payload.tanggalIso || '').trim();
  const kodeIata = String(payload.kodeIata || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
  const pic = String(payload.pic || '').trim();

  if (!bandarUdara) {
    return jsonResponse({ status: 'error', code: 400, message: 'Nama Bandar Udara wajib diisi.' });
  }
  if (!tanggalDisplay && !tanggalMulaiIso) {
    return jsonResponse({ status: 'error', code: 400, message: 'Tanggal kegiatan wajib diisi.' });
  }

  const dateMeta = resolveRomanAndYearFromDateInput_(tanggalMulaiIso || tanggalDisplay, payload.year);
  const targetYear = /^\d{4}$/.test(String(payload.year || '').trim())
    ? String(payload.year).trim()
    : dateMeta.year;
  const finalTanggal = tanggalDisplay || formatTanggalDisplayIndonesia(parseSafeDate(tanggalMulaiIso));

  return withScriptLock(function () {
    const ss = SpreadsheetApp.openById(ssId);
    const sheet = ensureBaAsistensiYearSheet_(ss, targetYear);
    const scan = findFirstEmptyBaAsistensiRow_(sheet);
    const colMap = scan.colMap;
    const nextNo = scan.nextNo;

    let nomorBimtek = String(payload.nomorBimtek || '').trim();
    if (!nomorBimtek) {
      nomorBimtek = buildBaAsistensiNumber_(nextNo, kodeIata, dateMeta.romanMonth, targetYear);
    }

    const totalWriteCols = Math.max(
      BA_ASISTENSI_DSP_TOTAL_COLS,
      colMap.no + 1,
      colMap.nomorBimtek + 1,
      colMap.bandarUdara + 1,
      colMap.tanggal + 1,
      colMap.pic + 1
    );
    const rowArr = new Array(totalWriteCols);
    for (let c = 0; c < totalWriteCols; c++) rowArr[c] = '';
    rowArr[colMap.no] = nextNo;
    rowArr[colMap.nomorBimtek] = nomorBimtek;
    rowArr[colMap.bandarUdara] = bandarUdara;
    rowArr[colMap.tanggal] = finalTanggal;
    rowArr[colMap.pic] = pic;

    sheet.getRange(scan.targetRow, 1, 1, totalWriteCols).setValues([rowArr]);
    CacheManager_.invalidateModule('ba_asistensi_dsp');

    appendActivityLog(
      auth.user,
      'BA Asistensi DSP',
      'TAMBAH',
      nomorBimtek,
      'Tambah BA Asistensi DSP (' + targetYear + ') - ' + bandarUdara + ' | Tanggal: ' + finalTanggal
    );

    const savedRecord = {
      year: targetYear,
      sheetName: targetYear,
      rowNumber: scan.targetRow,
      no: nextNo,
      nomorBimtek: nomorBimtek,
      bandarUdara: bandarUdara,
      tanggal: finalTanggal,
      pic: pic
    };

    return jsonResponse({
      status: 'success',
      message: 'BA Asistensi DSP berhasil disimpan.',
      year: targetYear,
      sheetName: targetYear,
      rowNumber: scan.targetRow,
      no: nextNo,
      nomorBimtek: nomorBimtek,
      bandarUdara: bandarUdara,
      tanggal: finalTanggal,
      pic: pic,
      record: savedRecord
    });
  });
}

function handleUpdateBaAsistensiDsp(token, payload) {
  const auth = requireModuleMutation(token, 'BA_ASISTENSI_DSP', 'UPDATE');
  if (!auth.ok) return auth.response;

  const ssId = resolveBaAsistensiDspSpreadsheetId_();
  if (!ssId) return buildBaAsistensiUnconfiguredResponse_();

  const sheetName = String(payload.sheetName || payload.year || '').trim();
  const rowNumber = parseInt(payload.rowNumber, 10);
  const nomorBimtek = String(payload.nomorBimtek || '').trim();
  const bandarUdara = String(payload.bandarUdara || payload.bandara || '').trim();
  const tanggalDisplay = String(payload.tanggal || '').trim();
  const pic = String(payload.pic || '').trim();

  if (!/^\d{4}$/.test(sheetName)) {
    return jsonResponse({ status: 'error', code: 400, message: 'Nama tab tahun BA Asistensi DSP tidak valid.' });
  }
  if (isNaN(rowNumber) || rowNumber < 2) {
    return jsonResponse({ status: 'error', code: 400, message: 'Nomor baris data tidak valid.' });
  }
  if (!nomorBimtek || !bandarUdara) {
    return jsonResponse({ status: 'error', code: 400, message: 'Nomor Bimtek dan Bandar Udara wajib diisi.' });
  }

  return withScriptLock(function () {
    const ss = SpreadsheetApp.openById(ssId);
    const sheet = ss.getSheetByName(sheetName);
    if (!sheet) {
      return jsonResponse({ status: 'error', code: 404, message: 'Tab tahun "' + sheetName + '" tidak ditemukan.' });
    }
    const lastRow = sheet.getLastRow();
    const lastCol = Math.max(sheet.getLastColumn(), BA_ASISTENSI_DSP_TOTAL_COLS);
    const headerScanRows = Math.min(lastRow, 6);
    const headerVals = headerScanRows > 0 ? sheet.getRange(1, 1, headerScanRows, lastCol).getValues() : [];
    const resolved = resolveBaAsistensiHeaderColumnsFromValues_(headerVals);
    if (rowNumber <= resolved.headerRowNumber || rowNumber > lastRow) {
      return jsonResponse({ status: 'error', code: 404, message: 'Baris data BA Asistensi DSP tidak ditemukan.' });
    }

    const colMap = resolved.colMap;
    sheet.getRange(rowNumber, colMap.nomorBimtek + 1).setValue(nomorBimtek);
    sheet.getRange(rowNumber, colMap.bandarUdara + 1).setValue(bandarUdara);
    sheet.getRange(rowNumber, colMap.tanggal + 1).setValue(tanggalDisplay);
    sheet.getRange(rowNumber, colMap.pic + 1).setValue(pic);

    CacheManager_.invalidateModule('ba_asistensi_dsp');

    appendActivityLog(
      auth.user,
      'BA Asistensi DSP',
      'EDIT',
      nomorBimtek,
      'Edit BA Asistensi DSP (' + sheetName + ' baris ' + rowNumber + ') — ' + bandarUdara
    );

    return jsonResponse({
      status: 'success',
      message: 'Data BA Asistensi DSP berhasil diperbarui.',
      year: sheetName,
      sheetName: sheetName,
      rowNumber: rowNumber,
      nomorBimtek: nomorBimtek,
      bandarUdara: bandarUdara,
      tanggal: tanggalDisplay,
      pic: pic
    });
  });
}

function handleDeleteBaAsistensiDsp(token, payload) {
  const auth = requireModuleMutation(token, 'BA_ASISTENSI_DSP', 'DELETE');
  if (!auth.ok) return auth.response;

  const ssId = resolveBaAsistensiDspSpreadsheetId_();
  if (!ssId) return buildBaAsistensiUnconfiguredResponse_();

  const sheetName = String(payload.sheetName || payload.year || '').trim();
  const rowNumber = parseInt(payload.rowNumber, 10);

  if (!/^\d{4}$/.test(sheetName)) {
    return jsonResponse({ status: 'error', code: 400, message: 'Nama tab tahun BA Asistensi DSP tidak valid.' });
  }
  if (isNaN(rowNumber) || rowNumber < 2) {
    return jsonResponse({ status: 'error', code: 400, message: 'Nomor baris data tidak valid.' });
  }

  return withScriptLock(function () {
    const ss = SpreadsheetApp.openById(ssId);
    const sheet = ss.getSheetByName(sheetName);
    if (!sheet) {
      return jsonResponse({ status: 'error', code: 404, message: 'Tab tahun "' + sheetName + '" tidak ditemukan.' });
    }
    const lastRow = sheet.getLastRow();
    const lastCol = Math.max(sheet.getLastColumn(), BA_ASISTENSI_DSP_TOTAL_COLS);
    const headerScanRows = Math.min(lastRow, 6);
    const headerVals = headerScanRows > 0 ? sheet.getRange(1, 1, headerScanRows, lastCol).getValues() : [];
    const resolved = resolveBaAsistensiHeaderColumnsFromValues_(headerVals);
    if (rowNumber <= resolved.headerRowNumber || rowNumber > lastRow) {
      return jsonResponse({ status: 'error', code: 404, message: 'Baris data BA Asistensi DSP tidak ditemukan.' });
    }

    const colMap = resolved.colMap;
    const rowVals = sheet.getRange(rowNumber, 1, 1, lastCol).getValues()[0] || [];
    const snapshot = {
      sheetName: sheetName,
      rowNumber: rowNumber,
      no: rowVals[colMap.no],
      nomorBimtek: String(rowVals[colMap.nomorBimtek] || '').trim(),
      bandarUdara: String(rowVals[colMap.bandarUdara] || '').trim(),
      tanggal: String(rowVals[colMap.tanggal] || '').trim(),
      pic: String(rowVals[colMap.pic] || '').trim()
    };

    logBeforeDelete(
      auth.user,
      'BA Asistensi DSP',
      snapshot.nomorBimtek || snapshot.bandarUdara || (sheetName + '#' + rowNumber),
      snapshot
    );

    sheet.deleteRow(rowNumber);
    CacheManager_.invalidateModule('ba_asistensi_dsp');

    return jsonResponse({
      status: 'success',
      message: 'Data BA Asistensi DSP berhasil dihapus.',
      sheetName: sheetName,
      deletedRow: rowNumber,
      nomorBimtek: snapshot.nomorBimtek
    });
  });
}

/* ==================== MODUL TARIF JASA KEBANDARUDARAAN (BUBU, BLU, UPBU) ==================== */

const TARIF_OFFICIAL_TABS = [
  {
    key: 'PT_AP_INDONESIA',
    sheetName: 'PT AP INDONESIA',
    category: 'BUBU',
    entityLabel: 'PT Angkasa Pura Indonesia',
    shortLabel: 'PT AP Indonesia',
    hasKeterangan: false,
    order: 1
  },
  {
    key: 'PT_AP_AVIASI',
    sheetName: 'PT AP AVIASI',
    category: 'BUBU',
    entityLabel: 'PT Angkasa Pura Aviasi',
    shortLabel: 'PT AP Aviasi',
    hasKeterangan: false,
    order: 2
  },
  {
    key: 'PT_BIB_BATAM',
    sheetName: 'PT BIB BATAM',
    category: 'BUBU',
    entityLabel: 'PT Bandara Internasional Batam',
    shortLabel: 'PT BIB Batam',
    hasKeterangan: false,
    order: 3
  },
  {
    key: 'PT_SDHI',
    sheetName: 'PT SDhI',
    category: 'BUBU',
    entityLabel: 'PT Surya Dhoho Investama / PT SDhI',
    shortLabel: 'PT SDhI',
    hasKeterangan: false,
    order: 4
  },
  {
    key: 'BLU',
    sheetName: 'BLU',
    category: 'BLU',
    entityLabel: 'UPBU Badan Layanan Umum (BLU)',
    shortLabel: 'BLU',
    hasKeterangan: true,
    order: 5
  },
  {
    key: 'UPBU',
    sheetName: 'UPBU',
    category: 'UPBU',
    entityLabel: 'Unit Penyelenggara Bandar Udara (UPBU)',
    shortLabel: 'UPBU',
    hasKeterangan: true,
    order: 6
  }
];

function resolveTarifSpreadsheetId_() {
  try {
    if (typeof PropertiesService !== 'undefined' && typeof PropertiesService.getScriptProperties === 'function') {
      const propId = String(PropertiesService.getScriptProperties().getProperty('SHEET_ID_TARIF') || '').trim();
      if (propId) return propId;
    }
  } catch (e) {
    // Abaikan dan kembalikan string kosong
  }
  return '';
}

function findOfficialTarifTabDef_(sheetName) {
  const norm = String(sheetName || '').trim().toUpperCase();
  if (!norm) return null;
  for (let i = 0; i < TARIF_OFFICIAL_TABS.length; i++) {
    if (TARIF_OFFICIAL_TABS[i].sheetName.trim().toUpperCase() === norm) {
      return TARIF_OFFICIAL_TABS[i];
    }
  }
  return null;
}

function normalizeTarifNo_(raw) {
  return String(raw === null || raw === undefined ? '' : raw)
    .trim()
    .replace(/\.+$/g, '')
    .trim();
}

function classifyTarifServiceGroup_(text) {
  const up = String(text || '').trim().toUpperCase();
  if (!up) return '';
  if (up.indexOf('PJP2U') !== -1 || up.indexOf('PELAYANAN JASA PENUMPANG') !== -1 || up.indexOf('PASSENGER SERVICE') !== -1) {
    return 'PJP2U';
  }
  if (
    up.indexOf('PJP4U') !== -1 ||
    up.indexOf('PENDARATAN') !== -1 ||
    up.indexOf('PENEMPATAN') !== -1 ||
    up.indexOf('PENYIMPANAN') !== -1 ||
    up.indexOf('PARKING SURCHARGE') !== -1
  ) {
    return 'PJP4U';
  }
  if (up.indexOf('CHECK IN') !== -1 || up.indexOf('CHECK-IN') !== -1 || up.indexOf('CHECKIN') !== -1 || up.indexOf('CONVEYOR') !== -1) {
    return 'Check In Counter';
  }
  if (up.indexOf('GARBARATA') !== -1 || up.indexOf('AVIOBRIDGE') !== -1 || up.indexOf('AVIATION BRIDGE') !== -1) {
    return 'Garbarata';
  }
  if (up.indexOf('JKP2U') !== -1 || up.indexOf('KARGO') !== -1) {
    return 'JKP2U';
  }
  return '';
}

function detectTarifDataStartRowIdx_(values) {
  const scanLimit = Math.min(Array.isArray(values) ? values.length : 0, 8);
  for (let r = 0; r < scanLimit; r++) {
    const row = values[r] || [];
    let hasDom = false;
    let hasInt = false;
    for (let c = 0; c < Math.min(row.length, 8); c++) {
      const cell = String(row[c] === null || row[c] === undefined ? '' : row[c]).trim().toUpperCase();
      if (cell.indexOf('DOMESTIK') !== -1) hasDom = true;
      if (cell.indexOf('INTERNASIONAL') !== -1) hasInt = true;
    }
    if (hasDom && hasInt) {
      return r + 1;
    }
  }
  return 4;
}

function buildTarifMergeMap_(merges, values) {
  const map = {};
  if (!Array.isArray(merges)) return map;
  for (let i = 0; i < merges.length; i++) {
    const m = merges[i];
    if (!m) continue;
    const sr = Number(m.startRowIndex || 0);
    const er = Number(m.endRowIndex || sr + 1);
    const sc = Number(m.startColumnIndex || 0);
    const ec = Number(m.endColumnIndex || sc + 1);
    const anchorRow = sr + 1;
    const span = Math.max(1, er - sr);
    const anchorVal = (values[sr] && values[sr][sc] !== undefined && values[sr][sc] !== null)
      ? String(values[sr][sc]).trim()
      : '';
    for (let r = sr; r < er; r++) {
      for (let c = sc; c < ec; c++) {
        map[r + ':' + c] = {
          value: anchorVal,
          anchorRow: anchorRow,
          span: span,
          startRow: sr + 1,
          endRow: er
        };
      }
    }
  }
  return map;
}

function isTarifRepeatedHeaderRow_(rawB, rawC, rawE, rawF) {
  const bUp = String(rawB || '').trim().toUpperCase();
  const cUp = String(rawC || '').trim().toUpperCase();
  const eUp = String(rawE || '').trim().toUpperCase();
  const fUp = String(rawF || '').trim().toUpperCase();
  if (eUp === 'DOMESTIK' && fUp === 'INTERNASIONAL') return true;
  if (bUp === 'BANDAR UDARA' && cUp.indexOf('JASA') !== -1) return true;
  return false;
}

function parseTarifTabValues_(tabDef, actualSheetName, values, merges) {
  const rows = Array.isArray(values) ? values : [];
  const mergeMap = buildTarifMergeMap_(merges, rows);
  const startRowIdx = detectTarifDataStartRowIdx_(rows);
  const items = [];

  let currentNo = '';
  let currentBandara = '';
  let currentBandaraAnchorRow = 0;
  let currentParentNo = '';
  let currentParentBandara = '';
  let currentServiceGroup = '';
  let currentDasar = '';
  let currentDasarAnchorRow = 0;
  let currentDasarSpan = 1;

  const uniqueParentSet = {};
  const uniqueUnitSet = {};
  let rateCount = 0;

  for (let r = startRowIdx; r < rows.length; r++) {
    const row = rows[r] || [];
    const rawA = row[0] !== undefined && row[0] !== null ? String(row[0]).trim() : '';
    const rawB = row[1] !== undefined && row[1] !== null ? String(row[1]).trim() : '';
    const rawC = row[2] !== undefined && row[2] !== null ? String(row[2]).trim() : '';
    const rawD = row[3] !== undefined && row[3] !== null ? String(row[3]).trim() : '';
    const rawE = row[4] !== undefined && row[4] !== null ? String(row[4]).trim() : '';
    const rawF = row[5] !== undefined && row[5] !== null ? String(row[5]).trim() : '';
    const rawG = tabDef.hasKeterangan && row[6] !== undefined && row[6] !== null ? String(row[6]).trim() : '';

    // Lewati baris kosong (jangan hentikan loop agar baris kosong awal di PT SDhI aman)
    if (!rawA && !rawB && !rawC && !rawD && !rawE && !rawF && !rawG) {
      continue;
    }

    // Lewati header berulang bila ada
    if (isTarifRepeatedHeaderRow_(rawB, rawC, rawE, rawF)) {
      continue;
    }

    const mergeA = mergeMap[r + ':0'] || null;
    const mergeB = mergeMap[r + ':1'] || null;
    const mergeD = mergeMap[r + ':3'] || null;

    const cellNo = rawA || (mergeA ? mergeA.value : '');
    const cellBandara = rawB || (mergeB ? mergeB.value : '');
    const cellDasar = rawD || (mergeD ? mergeD.value : '');
    const bandaraAnchorRow = mergeB ? mergeB.anchorRow : (rawB ? (r + 1) : 0);
    const dasarAnchorRow = mergeD ? mergeD.anchorRow : (rawD ? (r + 1) : 0);
    const dasarMergeSpan = mergeD ? mergeD.span : (rawD ? 1 : 1);

    // Deteksi Baris Induk Multi-Terminal (contoh: PT AP INDONESIA baris 5: No=1, Soekarno Hatta (CGK), C:F kosong)
    if (cellBandara && !rawC && !rawE && !rawF && (!tabDef.hasKeterangan || !rawG)) {
      currentParentNo = normalizeTarifNo_(cellNo || currentParentNo);
      currentParentBandara = cellBandara;
      currentNo = currentParentNo;
      currentBandara = cellBandara;
      currentBandaraAnchorRow = bandaraAnchorRow || (r + 1);
      currentServiceGroup = '';
      currentDasar = cellDasar || '';
      currentDasarAnchorRow = dasarAnchorRow || 0;
      currentDasarSpan = dasarMergeSpan || 1;
      continue;
    }

    // Deteksi perpindahan blok Bandar Udara / Terminal / Zona / Kelas
    if (cellBandara && cellBandara !== currentBandara) {
      const normNewNo = normalizeTarifNo_(cellNo);
      const isChildOfParent = Boolean(
        currentParentBandara && (
          cellBandara.toLowerCase().indexOf(currentParentBandara.toLowerCase()) === 0 ||
          (!normNewNo && currentParentNo) ||
          (normNewNo && currentParentNo && normNewNo === currentParentNo) ||
          /^terminal\b/i.test(cellBandara)
        )
      );

      if (isChildOfParent) {
        currentNo = normNewNo || currentParentNo || currentNo;
      } else {
        currentParentBandara = '';
        currentParentNo = '';
        currentNo = normNewNo || currentNo;
      }
      currentBandara = cellBandara;
      currentBandaraAnchorRow = bandaraAnchorRow || (r + 1);
      currentServiceGroup = '';
      if (cellDasar) {
        currentDasar = cellDasar;
        currentDasarAnchorRow = dasarAnchorRow || (r + 1);
        currentDasarSpan = dasarMergeSpan || 1;
      } else {
        currentDasar = '';
        currentDasarAnchorRow = 0;
        currentDasarSpan = 1;
      }
    } else if (cellNo) {
      currentNo = normalizeTarifNo_(cellNo);
    }

    // Resolusi Dasar Penetapan (prioritas merge / nilai langsung baris, lalu carry-down blok yang sama)
    let resolvedDasar = cellDasar;
    let resolvedDasarAnchorRow = dasarAnchorRow;
    let resolvedDasarSpan = dasarMergeSpan;
    if (cellDasar) {
      currentDasar = cellDasar;
      currentDasarAnchorRow = dasarAnchorRow || (r + 1);
      currentDasarSpan = dasarMergeSpan || 1;
    } else if (currentDasar) {
      resolvedDasar = currentDasar;
      resolvedDasarAnchorRow = currentDasarAnchorRow || (r + 1);
      resolvedDasarSpan = currentDasarSpan || 1;
    }

    // Klasifikasi & carry-down serviceGroup per blok
    const detectedGroup = classifyTarifServiceGroup_(rawC);
    if (detectedGroup) {
      currentServiceGroup = detectedGroup;
    }
    const resolvedGroup = currentServiceGroup || 'Lainnya';

    // Bedakan baris sub-header grup vs baris item tarif aktif
    const isSubHeader = Boolean(rawC && !rawE && !rawF && (!tabDef.hasKeterangan || !rawG));
    const isRateRow = !isSubHeader;
    const parentBandara = currentParentBandara || currentBandara;

    if (parentBandara) uniqueParentSet[parentBandara.toLowerCase()] = true;
    if (currentBandara) uniqueUnitSet[currentBandara.toLowerCase()] = true;
    if (isRateRow) rateCount++;

    items.push({
      id: tabDef.key + ':' + (r + 1),
      category: tabDef.category,
      tabKey: tabDef.key,
      sheetName: actualSheetName,
      entityLabel: tabDef.entityLabel,
      shortLabel: tabDef.shortLabel,
      hasKeterangan: tabDef.hasKeterangan,
      rowIndex: r + 1,
      no: currentNo,
      bandarUdara: currentBandara,
      parentBandara: parentBandara,
      bandaraAnchorRow: currentBandaraAnchorRow || (r + 1),
      jasaKebandarudaraan: rawC,
      serviceGroup: resolvedGroup,
      isSubHeader: isSubHeader,
      isRateRow: isRateRow,
      dasarPenetapan: resolvedDasar,
      dasarAnchorRow: resolvedDasarAnchorRow || (r + 1),
      dasarMergeSpan: resolvedDasarSpan || 1,
      tarifDomestik: rawE,
      tarifInternasional: rawF,
      keterangan: tabDef.hasKeterangan ? rawG : ''
    });
  }

  return {
    key: tabDef.key,
    sheetName: actualSheetName,
    category: tabDef.category,
    entityLabel: tabDef.entityLabel,
    shortLabel: tabDef.shortLabel,
    hasKeterangan: tabDef.hasKeterangan,
    order: tabDef.order,
    headerStartRow: startRowIdx + 1,
    airportCount: Object.keys(uniqueParentSet).length,
    unitCount: Object.keys(uniqueUnitSet).length,
    rateCount: rateCount,
    totalRows: items.length,
    items: items
  };
}

function buildEmptyTarifSummary_() {
  return {
    configured: false,
    totalTabs: TARIF_OFFICIAL_TABS.length,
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
  };
}

function readTarifBundleCached_(forceRefresh) {
  const ssId = resolveTarifSpreadsheetId_();
  if (!ssId) {
    return {
      unconfigured: true,
      bundle: null,
      cacheInfo: { hit: false, engine: 'none', syncedAt: formatIsoNow() }
    };
  }

  const cacheKey = 'tarif:bundle';
  if (!forceRefresh) {
    const cached = CacheManager_.getEntry(cacheKey);
    if (cached && cached.data && Array.isArray(cached.data.tabs)) {
      return {
        unconfigured: false,
        bundle: cached.data,
        cacheInfo: {
          hit: true,
          engine: cached.engine || 'spreadsheet_app',
          syncedAt: cached.savedAt || formatIsoNow()
        }
      };
    }
  }

  const titleRes = SheetsEngine_.listSheetTitlesDetailed(ssId);
  const actualTitles = Array.isArray(titleRes.titles) ? titleRes.titles : [];
  const actualByUpper = {};
  for (let i = 0; i < actualTitles.length; i++) {
    const t = String(actualTitles[i] || '');
    const key = t.trim().toUpperCase();
    if (key && !actualByUpper[key]) {
      actualByUpper[key] = t;
    }
  }

  // Petakan hanya 6 tab resmi (abaikan API PJP4U atau tab bantu lain)
  const matchedEntries = [];
  const matchedSheetNames = [];
  for (let i = 0; i < TARIF_OFFICIAL_TABS.length; i++) {
    const def = TARIF_OFFICIAL_TABS[i];
    const actualName = actualByUpper[def.sheetName.trim().toUpperCase()] || '';
    matchedEntries.push({ def: def, actualName: actualName });
    if (actualName) matchedSheetNames.push(actualName);
  }

  const valuesRes = SheetsEngine_.batchReadTabsDetailed(ssId, matchedSheetNames);
  const mergesRes = SheetsEngine_.getSheetMergesDetailed(ssId, matchedSheetNames);
  const valuesMap = valuesRes.data || {};
  const mergesMap = mergesRes.data || {};

  const parsedTabs = [];
  const allItems = [];
  const bubuParentSet = {};
  const bubuUnitSet = {};
  let bluZoneCount = 0;
  let upbuClassCount = 0;
  let bubuRateCount = 0;
  let bluRateCount = 0;
  let upbuRateCount = 0;

  for (let i = 0; i < matchedEntries.length; i++) {
    const entry = matchedEntries[i];
    const def = entry.def;
    const actualName = entry.actualName || def.sheetName;
    const tabValues = entry.actualName ? (valuesMap[actualName] || []) : [];
    const tabMerges = entry.actualName ? (mergesMap[actualName] || []) : [];
    const parsedTab = parseTarifTabValues_(def, actualName, tabValues, tabMerges);
    parsedTab.existsInSheet = Boolean(entry.actualName);
    parsedTabs.push(parsedTab);

    for (let j = 0; j < parsedTab.items.length; j++) {
      const it = parsedTab.items[j];
      allItems.push(it);
      if (def.category === 'BUBU') {
        if (it.parentBandara) bubuParentSet[def.key + ':' + it.parentBandara.toLowerCase()] = true;
        if (it.bandarUdara) bubuUnitSet[def.key + ':' + it.bandarUdara.toLowerCase()] = true;
      }
    }

    if (def.category === 'BUBU') {
      bubuRateCount += parsedTab.rateCount;
    } else if (def.category === 'BLU') {
      bluZoneCount = parsedTab.unitCount;
      bluRateCount = parsedTab.rateCount;
    } else if (def.category === 'UPBU') {
      upbuClassCount = parsedTab.unitCount;
      upbuRateCount = parsedTab.rateCount;
    }
  }

  const summary = {
    configured: true,
    totalTabs: parsedTabs.length,
    bubuEntityCount: 4,
    bubuAirportCount: Object.keys(bubuParentSet).length,
    bubuUnitCount: Object.keys(bubuUnitSet).length,
    bluZoneCount: bluZoneCount,
    upbuClassCount: upbuClassCount,
    bubuRateCount: bubuRateCount,
    bluRateCount: bluRateCount,
    upbuRateCount: upbuRateCount,
    totalRateItems: bubuRateCount + bluRateCount + upbuRateCount,
    totalRows: allItems.length
  };

  const bundle = {
    tabs: parsedTabs,
    items: allItems,
    summary: summary
  };

  const syncedAt = formatIsoNow();
  const engineUsed = valuesRes.engine || titleRes.engine || 'spreadsheet_app';
  const modCfg = getModuleConfig_('tarif');
  CacheManager_.set(cacheKey, bundle, modCfg ? (modCfg.cacheTtl || modCfg.ttlSeconds) : 300, {
    moduleKey: 'tarif',
    engine: engineUsed,
    savedAt: syncedAt
  });

  return {
    unconfigured: false,
    bundle: bundle,
    cacheInfo: {
      hit: false,
      engine: engineUsed,
      syncedAt: syncedAt
    }
  };
}

function buildDashboardTarifSummary_(forceRefresh) {
  try {
    const loaded = readTarifBundleCached_(forceRefresh);
    if (loaded.unconfigured || !loaded.bundle) {
      return buildEmptyTarifSummary_();
    }
    return loaded.bundle.summary || buildEmptyTarifSummary_();
  } catch (err) {
    Logger.log('[buildDashboardTarifSummary_] Gagal memuat ringkasan Tarif: ' + String(err));
    return buildEmptyTarifSummary_();
  }
}

function handleGetTarifDataRequest(token, params) {
  const user = resolveActiveSessionUser(token);
  if (!user) {
    return jsonResponse({
      success: false,
      status: 'error',
      code: 401,
      message: 'Sesi tidak valid atau telah berakhir. Silakan masuk kembali.'
    });
  }

  const roleUpper = String(user.role || '').trim().toUpperCase();
  const isPrivileged = roleUpper === 'OWNER' || roleUpper === 'ADMIN';
  const canEdit = isPrivileged;

  // Cek akses BUBU 24 jam secara real-time di DB_Auth_Subdit5 (TIDAK PERNAH di-cache di CacheManager_)
  let bubuLocked = false;
  let bubuAccess = {
    hasAccess: true,
    accessStatus: 'BYPASS',
    bypass: true,
    requestId: '',
    requestedAt: '',
    expiresAt: '',
    remainingSeconds: 0,
    processedLabel: ''
  };

  if (!isPrivileged) {
    const evalRes = evaluateBubuAccessForUser(user, token);
    bubuLocked = !evalRes.hasAccess;
    bubuAccess = {
      hasAccess: Boolean(evalRes.hasAccess),
      accessStatus: evalRes.accessStatus || 'NONE',
      bypass: false,
      requestId: evalRes.requestId || '',
      requestedAt: evalRes.requestedAt || '',
      expiresAt: evalRes.expiresAt || '',
      remainingSeconds: Number(evalRes.remainingSeconds || 0),
      processedLabel: evalRes.processedLabel || ''
    };
  }

  const forceRefresh = isForceRefreshFlag_(params);
  const loaded = readTarifBundleCached_(forceRefresh);
  if (loaded.unconfigured) {
    return jsonResponse({
      success: true,
      status: 'success',
      unconfigured: true,
      message: 'Spreadsheet Tarif Jasa Kebandarudaraan belum dikonfigurasi. Tambahkan Script Property SHEET_ID_TARIF pada Apps Script.',
      canEdit: canEdit,
      bubuLocked: bubuLocked,
      bubuAccess: bubuAccess,
      tabs: [],
      items: [],
      summary: buildEmptyTarifSummary_(),
      cacheInfo: loaded.cacheInfo
    });
  }

  const categoryFilter = String(params && params.category ? params.category : 'ALL').trim().toUpperCase();
  const bundle = loaded.bundle;
  const rawTabs = Array.isArray(bundle.tabs) ? bundle.tabs : [];

  const filteredTabs = [];
  const filteredItems = [];

  for (let i = 0; i < rawTabs.length; i++) {
    const tab = rawTabs[i];
    if (categoryFilter && categoryFilter !== 'ALL' && tab.category !== categoryFilter) {
      continue;
    }

    // Jika USER belum memiliki akses BUBU 24 jam aktif, jangan kirim data mentah 4 tab BUBU
    if (tab.category === 'BUBU' && bubuLocked) {
      filteredTabs.push({
        key: tab.key,
        sheetName: tab.sheetName,
        category: tab.category,
        entityLabel: tab.entityLabel,
        shortLabel: tab.shortLabel,
        hasKeterangan: tab.hasKeterangan,
        order: tab.order,
        existsInSheet: tab.existsInSheet,
        locked: true,
        airportCount: 0,
        unitCount: 0,
        rateCount: 0,
        totalRows: 0,
        items: []
      });
      continue;
    }

    const tabCopy = Object.assign({}, tab, { locked: false });
    filteredTabs.push(tabCopy);
    if (Array.isArray(tab.items)) {
      for (let j = 0; j < tab.items.length; j++) {
        filteredItems.push(tab.items[j]);
      }
    }
  }

  return jsonResponse({
    success: true,
    status: 'success',
    unconfigured: false,
    canEdit: canEdit,
    bubuLocked: bubuLocked,
    bubuAccess: bubuAccess,
    tabs: filteredTabs,
    items: filteredItems,
    summary: bundle.summary || buildEmptyTarifSummary_(),
    cacheInfo: loaded.cacheInfo
  });
}

function applySingleTarifMutation_(ss, user, itemPayload) {
  const reqSheetName = String(itemPayload.sheetName || '').trim();
  const tabDef = findOfficialTarifTabDef_(reqSheetName);
  if (!tabDef) {
    return {
      ok: false,
      code: 400,
      message: 'Tab target tidak valid. Hanya 6 tab resmi Tarif yang diizinkan.'
    };
  }

  const rowIndex = parseInt(itemPayload.rowIndex, 10);
  if (isNaN(rowIndex) || rowIndex < 5) {
    return {
      ok: false,
      code: 400,
      message: 'Nomor baris tarif tidak valid (minimal baris 5).'
    };
  }

  // Cari tab aktual secara case-insensitive
  let sheet = ss.getSheetByName(reqSheetName);
  if (!sheet) {
    sheet = findSheetByNameInsensitive(ss, tabDef.sheetName);
  }
  if (!sheet) {
    return {
      ok: false,
      code: 404,
      message: 'Tab "' + tabDef.sheetName + '" tidak ditemukan pada Spreadsheet Tarif.'
    };
  }

  const lastRow = sheet.getLastRow();
  if (rowIndex > lastRow) {
    return {
      ok: false,
      code: 404,
      message: 'Baris #' + rowIndex + ' berada di luar rentang data pada tab "' + sheet.getName() + '".'
    };
  }

  const colCount = tabDef.hasKeterangan ? 7 : 6;
  const rowRange = sheet.getRange(rowIndex, 1, 1, colCount);
  const beforeVals = (typeof rowRange.getDisplayValues === 'function'
    ? rowRange.getDisplayValues()[0]
    : rowRange.getValues()[0]) || [];

  // Baca nilai Dasar Penetapan lama (perhatikan jika sel D bagian dari merge)
  const colDRange = sheet.getRange(rowIndex, 4);
  const colDMerged = typeof colDRange.getMergedRanges === 'function' ? (colDRange.getMergedRanges() || []) : [];
  let dasarTargetCell = colDRange;
  let dasarAnchorRow = rowIndex;
  let dasarMergeSpan = 1;
  if (colDMerged.length > 0 && colDMerged[0]) {
    dasarTargetCell = colDMerged[0].getCell(1, 1);
    dasarAnchorRow = typeof colDMerged[0].getRow === 'function' ? Number(colDMerged[0].getRow()) : rowIndex;
    dasarMergeSpan = typeof colDMerged[0].getNumRows === 'function'
      ? Number(colDMerged[0].getNumRows())
      : (typeof colDMerged[0].getLastRow === 'function' ? (Number(colDMerged[0].getLastRow()) - dasarAnchorRow + 1) : 1);
  }
  const oldDasar = String(
    (typeof dasarTargetCell.getDisplayValue === 'function' ? dasarTargetCell.getDisplayValue() : dasarTargetCell.getValue()) || ''
  ).trim();

  const oldValues = {
    bandarUdara: String(beforeVals[1] || itemPayload.bandarUdara || '').trim(),
    jasaKebandarudaraan: String(beforeVals[2] || '').trim(),
    dasarPenetapan: oldDasar,
    tarifDomestik: String(beforeVals[4] || '').trim(),
    tarifInternasional: String(beforeVals[5] || '').trim(),
    keterangan: tabDef.hasKeterangan ? String(beforeVals[6] || '').trim() : ''
  };

  const changes = [];
  const nextValues = Object.assign({}, oldValues);

  if (Object.prototype.hasOwnProperty.call(itemPayload, 'jasaKebandarudaraan')) {
    const newJasa = String(itemPayload.jasaKebandarudaraan === null || itemPayload.jasaKebandarudaraan === undefined ? '' : itemPayload.jasaKebandarudaraan).trim();
    if (newJasa !== oldValues.jasaKebandarudaraan) {
      sheet.getRange(rowIndex, 3).setValue(newJasa);
      changes.push('Jasa: "' + oldValues.jasaKebandarudaraan + '" -> "' + newJasa + '"');
      nextValues.jasaKebandarudaraan = newJasa;
    }
  }

  if (Object.prototype.hasOwnProperty.call(itemPayload, 'dasarPenetapan')) {
    const newDasar = String(itemPayload.dasarPenetapan === null || itemPayload.dasarPenetapan === undefined ? '' : itemPayload.dasarPenetapan).trim();
    if (newDasar !== oldValues.dasarPenetapan) {
      // WAJIB: jika sel D bagian dari merge, tulis ke sel anchor kiri-atas tanpa memecah merge
      dasarTargetCell.setValue(newDasar);
      changes.push('Dasar Penetapan' + (dasarMergeSpan > 1 ? ' (merge ' + dasarMergeSpan + ' baris, anchor #' + dasarAnchorRow + ')' : '') + ': "' + oldValues.dasarPenetapan + '" -> "' + newDasar + '"');
      nextValues.dasarPenetapan = newDasar;
    }
  }

  if (Object.prototype.hasOwnProperty.call(itemPayload, 'tarifDomestik')) {
    const newDom = String(itemPayload.tarifDomestik === null || itemPayload.tarifDomestik === undefined ? '' : itemPayload.tarifDomestik).trim();
    if (newDom !== oldValues.tarifDomestik) {
      sheet.getRange(rowIndex, 5).setValue(newDom);
      changes.push('Domestik: "' + oldValues.tarifDomestik + '" -> "' + newDom + '"');
      nextValues.tarifDomestik = newDom;
    }
  }

  if (Object.prototype.hasOwnProperty.call(itemPayload, 'tarifInternasional')) {
    const newInt = String(itemPayload.tarifInternasional === null || itemPayload.tarifInternasional === undefined ? '' : itemPayload.tarifInternasional).trim();
    if (newInt !== oldValues.tarifInternasional) {
      sheet.getRange(rowIndex, 6).setValue(newInt);
      changes.push('Internasional: "' + oldValues.tarifInternasional + '" -> "' + newInt + '"');
      nextValues.tarifInternasional = newInt;
    }
  }

  if (tabDef.hasKeterangan && Object.prototype.hasOwnProperty.call(itemPayload, 'keterangan')) {
    const newKet = String(itemPayload.keterangan === null || itemPayload.keterangan === undefined ? '' : itemPayload.keterangan).trim();
    if (newKet !== oldValues.keterangan) {
      sheet.getRange(rowIndex, 7).setValue(newKet);
      changes.push('Keterangan: "' + oldValues.keterangan + '" -> "' + newKet + '"');
      nextValues.keterangan = newKet;
    }
  }

  const targetLabel = sheet.getName() + ' | ' + (nextValues.bandarUdara || ('Baris #' + rowIndex)) + ' | Baris #' + rowIndex;
  const detailText = changes.length > 0
    ? changes.join(' ; ')
    : 'Tidak ada perubahan nilai pada baris #' + rowIndex;

  if (changes.length > 0) {
    appendActivityLog(user, 'Tarif Jasa Kebandarudaraan', 'EDIT', targetLabel, detailText);
  }

  return {
    ok: true,
    updated: {
      id: tabDef.key + ':' + rowIndex,
      category: tabDef.category,
      tabKey: tabDef.key,
      sheetName: sheet.getName(),
      rowIndex: rowIndex,
      bandarUdara: nextValues.bandarUdara,
      jasaKebandarudaraan: nextValues.jasaKebandarudaraan,
      dasarPenetapan: nextValues.dasarPenetapan,
      dasarAnchorRow: dasarAnchorRow,
      dasarMergeSpan: dasarMergeSpan,
      tarifDomestik: nextValues.tarifDomestik,
      tarifInternasional: nextValues.tarifInternasional,
      keterangan: nextValues.keterangan,
      changedFieldsCount: changes.length
    }
  };
}

function handleUpdateTarifItem(token, payload) {
  const user = resolveActiveSessionUser(token);
  if (!user) {
    return jsonResponse({
      success: false,
      status: 'error',
      code: 401,
      message: 'Sesi tidak valid atau telah berakhir. Silakan masuk kembali.'
    });
  }

  const roleUpper = String(user.role || '').trim().toUpperCase();
  if (roleUpper !== 'OWNER' && roleUpper !== 'ADMIN') {
    return jsonResponse({
      success: false,
      status: 'error',
      code: 403,
      message: 'Akses ditolak: hanya OWNER dan ADMIN yang dapat mengubah data tarif.'
    });
  }

  const ssId = resolveTarifSpreadsheetId_();
  if (!ssId) {
    return jsonResponse({
      success: false,
      status: 'error',
      code: 400,
      message: 'Spreadsheet Tarif Jasa Kebandarudaraan belum dikonfigurasi (SHEET_ID_TARIF kosong).'
    });
  }

  return withScriptLock(function () {
    const ss = SpreadsheetApp.openById(ssId);
    const res = applySingleTarifMutation_(ss, user, payload || {});
    if (!res.ok) {
      return jsonResponse({
        success: false,
        status: 'error',
        code: res.code || 400,
        message: res.message
      });
    }
    if (typeof SpreadsheetApp.flush === 'function') {
      SpreadsheetApp.flush();
    }
    CacheManager_.invalidateModule('tarif');
    return jsonResponse({
      success: true,
      status: 'success',
      message: 'Data tarif berhasil diperbarui.',
      syncedAt: formatIsoNow(),
      item: res.updated,
      updated: res.updated
    });
  });
}

function handleUpdateTarifBatch(token, payload) {
  const user = resolveActiveSessionUser(token);
  if (!user) {
    return jsonResponse({
      success: false,
      status: 'error',
      code: 401,
      message: 'Sesi tidak valid atau telah berakhir. Silakan masuk kembali.'
    });
  }

  const roleUpper = String(user.role || '').trim().toUpperCase();
  if (roleUpper !== 'OWNER' && roleUpper !== 'ADMIN') {
    return jsonResponse({
      success: false,
      status: 'error',
      code: 403,
      message: 'Akses ditolak: hanya OWNER dan ADMIN yang dapat mengubah data tarif.'
    });
  }

  const ssId = resolveTarifSpreadsheetId_();
  if (!ssId) {
    return jsonResponse({
      success: false,
      status: 'error',
      code: 400,
      message: 'Spreadsheet Tarif Jasa Kebandarudaraan belum dikonfigurasi (SHEET_ID_TARIF kosong).'
    });
  }

  const items = Array.isArray(payload && payload.items) ? payload.items : [];
  if (items.length === 0) {
    return jsonResponse({
      success: false,
      status: 'error',
      code: 400,
      message: 'Daftar perubahan tarif tidak boleh kosong.'
    });
  }
  if (items.length > 50) {
    return jsonResponse({
      success: false,
      status: 'error',
      code: 400,
      message: 'Maksimal 50 baris tarif per penyimpanan massal.'
    });
  }

  return withScriptLock(function () {
    const ss = SpreadsheetApp.openById(ssId);
    const updatedList = [];
    for (let i = 0; i < items.length; i++) {
      const res = applySingleTarifMutation_(ss, user, items[i] || {});
      if (!res.ok) {
        return jsonResponse({
          success: false,
          status: 'error',
          code: res.code || 400,
          message: 'Gagal pada item #' + (i + 1) + ': ' + res.message
        });
      }
      updatedList.push(res.updated);
    }
    if (typeof SpreadsheetApp.flush === 'function') {
      SpreadsheetApp.flush();
    }
    CacheManager_.invalidateModule('tarif');
    return jsonResponse({
      success: true,
      status: 'success',
      message: updatedList.length + ' baris data tarif berhasil diperbarui.',
      syncedAt: formatIsoNow(),
      items: updatedList
    });
  });
}

/* ==================== MODUL AGENDA KEGIATAN (FLAT 2027+ & ARSIP LEGACY 4-BARIS) ==================== */

function getIndonesiaDayName(dateStr) {
  const m = String(dateStr || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return '';
  const d = new Date(Date.UTC(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10)));
  if (isNaN(d.getTime())) return '';
  const names = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  return names[d.getUTCDay()] || '';
}

function isAgendaSheetFlatFormat(sheet) {
  if (!sheet || sheet.getLastRow() < 1 || sheet.getLastColumn() < 1) return false;
  const firstCell = String(sheet.getRange(1, 1).getValue() || '').trim();
  return firstCell === 'AgendaID';
}

function ensureAgendaFlatSheet(ss, tabName) {
  const targetTab = String(tabName || AGENDA_DEFAULT_TAB).trim() || AGENDA_DEFAULT_TAB;
  let sheet = ss.getSheetByName(targetTab);
  if (!sheet) {
    sheet = ss.insertSheet(targetTab);
  }
  const lastRow = sheet.getLastRow();
  const firstCell = lastRow >= 1 ? String(sheet.getRange(1, 1).getValue() || '').trim() : '';
  if (lastRow === 0 || !firstCell) {
    const headerRange = sheet.getRange(1, 1, 1, AGENDA_FLAT_TOTAL_COLS);
    headerRange.setValues([AGENDA_FLAT_HEADERS]);
    if (typeof headerRange.setFontWeight === 'function') headerRange.setFontWeight('bold');
    if (typeof headerRange.setBackground === 'function') headerRange.setBackground('#1e293b');
    if (typeof headerRange.setFontColor === 'function') headerRange.setFontColor('#ffffff');
    if (typeof sheet.setFrozenRows === 'function') sheet.setFrozenRows(1);
  }
  return sheet;
}

const INDONESIAN_MONTH_MAP = {
  januari: 0, jan: 0,
  februari: 1, pebruari: 1, feb: 1,
  maret: 2, mar: 2,
  april: 3, apr: 3,
  mei: 4,
  juni: 5, jun: 5,
  juli: 6, jul: 6,
  agustus: 7, agust: 7, agu: 7, agt: 7,
  september: 8, sept: 8, sep: 8,
  oktober: 9, okt: 9,
  november: 10, nopember: 10, nov: 10, nop: 10,
  desember: 11, des: 11
};

function extractAgendaStartTimeParts(waktuTeks) {
  const raw = String(waktuTeks || '').trim();
  if (!raw) return { hh: 0, mm: 0, normalized: '' };
  const m = raw.match(/(\d{1,2})\s*[:.]\s*(\d{2})/);
  if (!m) return { hh: 0, mm: 0, normalized: '' };
  const hh = parseInt(m[1], 10);
  const mm = parseInt(m[2], 10);
  if (isNaN(hh) || isNaN(mm) || hh < 0 || hh > 23 || mm < 0 || mm > 59) {
    return { hh: 0, mm: 0, normalized: '' };
  }
  return {
    hh: hh,
    mm: mm,
    normalized: String(hh).padStart(2, '0') + ':' + String(mm).padStart(2, '0')
  };
}

function parseIndonesianDateTimeToSortKey(tanggalTeks, waktuTeks) {
  const cleanDate = String(tanggalTeks || '').replace(/\s+/g, ' ').trim();
  if (!cleanDate) return 0;

  const timeParts = extractAgendaStartTimeParts(waktuTeks);
  let year = 0;
  let monthIdx = -1;
  let day = 0;

  // 1. Format ISO YYYY-MM-DD (atau YYYY/MM/DD)
  const isoMatch = cleanDate.match(/(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})/);
  if (isoMatch) {
    year = parseInt(isoMatch[1], 10);
    monthIdx = parseInt(isoMatch[2], 10) - 1;
    day = parseInt(isoMatch[3], 10);
  } else {
    // 2. Format teks Indonesia: "19 Januari 2026", "5  Februari 2026", "19-21 Januari 2026", "19 s.d. 21 Maret 2026"
    const idMatch = cleanDate.match(/(\d{1,2})(?:\s*(?:-|–|—|s\.?d\.?|sampai)\s*\d{1,2})?\s+([A-Za-z]+)\.?\s+(\d{4})/i);
    if (idMatch) {
      day = parseInt(idMatch[1], 10);
      const monthKey = String(idMatch[2] || '').toLowerCase();
      if (Object.prototype.hasOwnProperty.call(INDONESIAN_MONTH_MAP, monthKey)) {
        monthIdx = INDONESIAN_MONTH_MAP[monthKey];
      }
      year = parseInt(idMatch[3], 10);
    } else {
      // 3. Format numerik DD/MM/YYYY atau DD-MM-YYYY
      const dmyMatch = cleanDate.match(/(\d{1,2})[-\/](\d{1,2})[-\/](\d{4})/);
      if (dmyMatch) {
        day = parseInt(dmyMatch[1], 10);
        monthIdx = parseInt(dmyMatch[2], 10) - 1;
        year = parseInt(dmyMatch[3], 10);
      }
    }
  }

  if (!year || monthIdx < 0 || monthIdx > 11 || !day || day < 1 || day > 31) {
    return 0;
  }

  const ts = Date.UTC(year, monthIdx, day, timeParts.hh, timeParts.mm, 0, 0);
  return isNaN(ts) ? 0 : ts;
}

function parseFlatAgendaSheet(sheet, tabName) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];
  const numRows = lastRow - 1;
  const values = sheet.getRange(2, 1, numRows, AGENDA_FLAT_TOTAL_COLS).getValues();
  const items = [];
  for (let i = 0; i < values.length; i++) {
    const r = values[i];
    const agendaId = String(r[0] || '').trim();
    const acara = String(r[7] || '').trim();
    if (!agendaId && !acara) continue;

    const tanggal = formatDspDateCell(r[2]);
    const hari = String(r[3] || '').trim() || getIndonesiaDayName(tanggal);
    const jamMulai = String(r[4] || '').trim();
    const jamSelesai = String(r[5] || '').trim() || 'selesai';
    const pesertaNipRaw = String(r[8] || '').trim();
    const pesertaNips = pesertaNipRaw
      ? pesertaNipRaw.split(',').map(function (n) { return normalizeNipString(n); }).filter(Boolean)
      : [];
    const pesertaNamaRaw = String(r[9] || '').trim();
    const pesertaNames = pesertaNamaRaw
      ? pesertaNamaRaw.split(',').map(function (s) { return String(s || '').trim(); }).filter(Boolean)
      : [];
    const createdAtStr = r[13] && Object.prototype.toString.call(r[13]) === '[object Date]'
      ? formatJakartaTimestamp(r[13])
      : String(r[13] || '').trim();
    const updatedAtStr = r[14] && Object.prototype.toString.call(r[14]) === '[object Date]'
      ? formatJakartaTimestamp(r[14])
      : String(r[14] || '').trim();
    const sortKey = parseIndonesianDateTimeToSortKey(tanggal, jamMulai);

    items.push({
      rowNumber: 2 + i,
      tabName: tabName,
      isArchive: false,
      agendaId: agendaId,
      no: String(r[1] === null || r[1] === undefined ? '' : r[1]).trim(),
      tanggal: tanggal,
      tanggalTeks: tanggal,
      hari: hari,
      jamMulai: jamMulai,
      jamSelesai: jamSelesai,
      waktuTeks: jamMulai ? (jamMulai + (jamMulai.toUpperCase().indexOf('WIB') === -1 ? ' WIB' : '') + ' - ' + jamSelesai) : '-',
      tempat: String(r[6] || '').trim(),
      acara: acara,
      pesertaNip: pesertaNips.join(','),
      pesertaNips: pesertaNips,
      pesertaNama: pesertaNamaRaw,
      pesertaNames: pesertaNames,
      keterangan: String(r[10] || 'Offline').trim() || 'Offline',
      linkRapat: String(r[11] || '').trim(),
      createdBy: String(r[12] || '').trim(),
      createdAt: createdAtStr,
      updatedAt: updatedAtStr,
      sortKey: sortKey
    });
  }

  // Urutkan format modern DESCENDING: Tanggal terbaru -> JamMulai terbaru -> CreatedAt terbaru -> rowNumber terbesar
  items.sort(function (a, b) {
    const dateCmp = String(b.tanggal || '').localeCompare(String(a.tanggal || ''));
    if (dateCmp !== 0) return dateCmp;
    const timeA = extractAgendaStartTimeParts(a.jamMulai).normalized || String(a.jamMulai || '');
    const timeB = extractAgendaStartTimeParts(b.jamMulai).normalized || String(b.jamMulai || '');
    const timeCmp = timeB.localeCompare(timeA);
    if (timeCmp !== 0) return timeCmp;
    const createdCmp = String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
    if (createdCmp !== 0) return createdCmp;
    return (Number(b.rowNumber) || 0) - (Number(a.rowNumber) || 0);
  });
  return items;
}

function parseLegacyAgendaSheet(sheet, tabName) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 1) return [];
  const lastCol = Math.max(5, Math.min(8, sheet.getLastColumn()));
  const values = sheet.getRange(1, 1, lastRow, lastCol).getValues();
  const items = [];

  for (let i = 0; i < values.length; i++) {
    const r = values[i];
    const colA = String(r[0] || '').trim();
    const colB = String(r[1] || '').trim();
    const colC = String(r[2] || '').trim();
    const colD = String(r[3] || '').trim();
    const colE = String(r[4] || '').trim();

    const rowJoined = (colA + ' ' + colB + ' ' + colC).toUpperCase();
    // Lewati baris pemisah mingguan & header berulang
    if (rowJoined.indexOf('AGENDA KEGIATAN MINGGU') !== -1) continue;
    if (
      colA.toUpperCase() === 'NO' ||
      colA.toUpperCase() === 'NO.' ||
      (colB.toUpperCase().indexOf('TANGGAL') !== -1 && (colB.toUpperCase().indexOf('TEMPAT') !== -1 || colC.toUpperCase().indexOf('ACARA') !== -1))
    ) {
      continue;
    }

    const hasNumericNo = /^\d+\.?$/.test(colA);
    if (!hasNumericNo && !colC) continue;

    // Gabungkan 4 baris Kolom B berurutan (+0 tanggalTeks, +1 hari, +2 waktuTeks, +3 tempat)
    const tanggalTeks = colB;
    const next1 = i + 1 < values.length ? values[i + 1] : [];
    const next2 = i + 2 < values.length ? values[i + 2] : [];
    const next3 = i + 3 < values.length ? values[i + 3] : [];

    const isContinuationRow = function (rowArr) {
      if (!rowArr || rowArr.length === 0) return false;
      const a = String(rowArr[0] || '').trim();
      const c = String(rowArr[2] || '').trim();
      const bUpper = String(rowArr[1] || '').trim().toUpperCase();
      if (bUpper.indexOf('AGENDA KEGIATAN MINGGU') !== -1) return false;
      if (a.toUpperCase() === 'NO' || a.toUpperCase() === 'NO.') return false;
      if (/^\d+\.?$/.test(a)) return false;
      if (c && !a) return false;
      return true;
    };

    let consumedExtra = 0;
    let hari = '';
    let waktuTeks = '';
    let tempat = '';

    if (isContinuationRow(next1)) {
      hari = String(next1[1] || '').trim().replace(/^\(|\)$/g, '');
      consumedExtra = 1;
      if (isContinuationRow(next2)) {
        waktuTeks = String(next2[1] || '').trim();
        consumedExtra = 2;
        if (isContinuationRow(next3)) {
          tempat = String(next3[1] || '').trim();
          consumedExtra = 3;
        }
      }
    }

    const pesertaNames = colD
      ? colD.split(/[\n,;]+/).map(function (s) { return String(s || '').replace(/^\d+[\.\)]\s*/, '').trim(); }).filter(Boolean)
      : [];

    const ketLower = colE.toLowerCase();
    const normalizedKet = ketLower.indexOf('hybrid') !== -1
      ? 'Hybrid'
      : (ketLower.indexOf('online') !== -1 || ketLower.indexOf('zoom') !== -1 || ketLower.indexOf('daring') !== -1)
        ? 'Online'
        : (colE || 'Offline');

    const sortKey = parseIndonesianDateTimeToSortKey(tanggalTeks, waktuTeks);

    items.push({
      rowNumber: i + 1,
      tabName: tabName,
      isArchive: true,
      agendaId: 'ARCHIVE-' + tabName.replace(/\s+/g, '_') + '-' + (i + 1),
      no: colA.replace(/\.$/, ''),
      tanggal: '',
      tanggalTeks: tanggalTeks || '-',
      hari: hari,
      jamMulai: '',
      jamSelesai: '',
      waktuTeks: waktuTeks || '-',
      tempat: tempat || '-',
      acara: colC || '-',
      pesertaNip: '',
      pesertaNips: [],
      pesertaNama: colD,
      pesertaNames: pesertaNames,
      keterangan: normalizedKet,
      linkRapat: '',
      createdBy: '',
      createdAt: '',
      updatedAt: '',
      sortKey: sortKey
    });

    i += consumedExtra;
  }

  // Urutkan arsip legacy DESCENDING berdasarkan sortKey (timestamp); fallback rowNumber DESCENDING
  items.sort(function (a, b) {
    const keyA = Number(a.sortKey) || 0;
    const keyB = Number(b.sortKey) || 0;
    if (keyA > 0 && keyB > 0) {
      if (keyB !== keyA) return keyB - keyA;
      return (Number(b.rowNumber) || 0) - (Number(a.rowNumber) || 0);
    }
    if (keyA > 0 && keyB === 0) return -1;
    if (keyA === 0 && keyB > 0) return 1;
    return (Number(b.rowNumber) || 0) - (Number(a.rowNumber) || 0);
  });

  return items;
}

function isAgendaValuesFlatFormat_(allValues) {
  if (!Array.isArray(allValues) || allValues.length < 1) return false;
  const firstRow = Array.isArray(allValues[0]) ? allValues[0] : [];
  return String(firstRow[0] || '').trim() === 'AgendaID';
}

function parseFlatAgendaValues_(allValues, tabName) {
  if (!Array.isArray(allValues) || allValues.length < 2) return [];
  const items = [];
  for (let i = 1; i < allValues.length; i++) {
    const r = Array.isArray(allValues[i]) ? allValues[i] : [];
    const agendaId = String(r[0] || '').trim();
    const acara = String(r[7] || '').trim();
    if (!agendaId && !acara) continue;

    const tanggal = formatDspDateCell(r[2]);
    const hari = String(r[3] || '').trim() || getIndonesiaDayName(tanggal);
    const jamMulai = String(r[4] || '').trim();
    const jamSelesai = String(r[5] || '').trim() || 'selesai';
    const pesertaNipRaw = String(r[8] || '').trim();
    const pesertaNips = pesertaNipRaw
      ? pesertaNipRaw.split(',').map(function (n) { return normalizeNipString(n); }).filter(Boolean)
      : [];
    const pesertaNamaRaw = String(r[9] || '').trim();
    const pesertaNames = pesertaNamaRaw
      ? pesertaNamaRaw.split(',').map(function (s) { return String(s || '').trim(); }).filter(Boolean)
      : [];
    const createdAtStr = r[13] && Object.prototype.toString.call(r[13]) === '[object Date]'
      ? formatJakartaTimestamp(r[13])
      : String(r[13] || '').trim();
    const updatedAtStr = r[14] && Object.prototype.toString.call(r[14]) === '[object Date]'
      ? formatJakartaTimestamp(r[14])
      : String(r[14] || '').trim();
    const sortKey = parseIndonesianDateTimeToSortKey(tanggal, jamMulai);

    items.push({
      rowNumber: i + 1,
      tabName: tabName,
      isArchive: false,
      agendaId: agendaId,
      no: String(r[1] === null || r[1] === undefined ? '' : r[1]).trim(),
      tanggal: tanggal,
      tanggalTeks: tanggal,
      hari: hari,
      jamMulai: jamMulai,
      jamSelesai: jamSelesai,
      waktuTeks: jamMulai ? (jamMulai + (jamMulai.toUpperCase().indexOf('WIB') === -1 ? ' WIB' : '') + ' - ' + jamSelesai) : '-',
      tempat: String(r[6] || '').trim(),
      acara: acara,
      pesertaNip: pesertaNips.join(','),
      pesertaNips: pesertaNips,
      pesertaNama: pesertaNamaRaw,
      pesertaNames: pesertaNames,
      keterangan: String(r[10] || 'Offline').trim() || 'Offline',
      linkRapat: String(r[11] || '').trim(),
      createdBy: String(r[12] || '').trim(),
      createdAt: createdAtStr,
      updatedAt: updatedAtStr,
      sortKey: sortKey
    });
  }

  items.sort(function (a, b) {
    const dateCmp = String(b.tanggal || '').localeCompare(String(a.tanggal || ''));
    if (dateCmp !== 0) return dateCmp;
    const timeA = extractAgendaStartTimeParts(a.jamMulai).normalized || String(a.jamMulai || '');
    const timeB = extractAgendaStartTimeParts(b.jamMulai).normalized || String(b.jamMulai || '');
    const timeCmp = timeB.localeCompare(timeA);
    if (timeCmp !== 0) return timeCmp;
    const createdCmp = String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
    if (createdCmp !== 0) return createdCmp;
    return (Number(b.rowNumber) || 0) - (Number(a.rowNumber) || 0);
  });
  return items;
}

function parseLegacyAgendaValues_(allValues, tabName) {
  if (!Array.isArray(allValues) || allValues.length < 1) return [];
  const items = [];
  for (let i = 0; i < allValues.length; i++) {
    const r = Array.isArray(allValues[i]) ? allValues[i] : [];
    const colA = String(r[0] || '').trim();
    const colB = String(r[1] || '').trim();
    const colC = String(r[2] || '').trim();
    const colD = String(r[3] || '').trim();
    const colE = String(r[4] || '').trim();

    const rowJoined = (colA + ' ' + colB + ' ' + colC).toUpperCase();
    if (rowJoined.indexOf('AGENDA KEGIATAN MINGGU') !== -1) continue;
    if (
      colA.toUpperCase() === 'NO' ||
      colA.toUpperCase() === 'NO.' ||
      (colB.toUpperCase().indexOf('TANGGAL') !== -1 && (colB.toUpperCase().indexOf('TEMPAT') !== -1 || colC.toUpperCase().indexOf('ACARA') !== -1))
    ) {
      continue;
    }

    const hasNumericNo = /^\d+\.?$/.test(colA);
    if (!hasNumericNo && !colC) continue;

    const tanggalTeks = colB;
    const next1 = i + 1 < allValues.length && Array.isArray(allValues[i + 1]) ? allValues[i + 1] : [];
    const next2 = i + 2 < allValues.length && Array.isArray(allValues[i + 2]) ? allValues[i + 2] : [];
    const next3 = i + 3 < allValues.length && Array.isArray(allValues[i + 3]) ? allValues[i + 3] : [];

    const isContinuationRow = function (rowArr) {
      if (!rowArr || rowArr.length === 0) return false;
      const a = String(rowArr[0] || '').trim();
      const c = String(rowArr[2] || '').trim();
      const bUpper = String(rowArr[1] || '').trim().toUpperCase();
      if (bUpper.indexOf('AGENDA KEGIATAN MINGGU') !== -1) return false;
      if (a.toUpperCase() === 'NO' || a.toUpperCase() === 'NO.') return false;
      if (/^\d+\.?$/.test(a)) return false;
      if (c && !a) return false;
      return true;
    };

    let consumedExtra = 0;
    let hari = '';
    let waktuTeks = '';
    let tempat = '';

    if (isContinuationRow(next1)) {
      hari = String(next1[1] || '').trim().replace(/^\(|\)$/g, '');
      consumedExtra = 1;
      if (isContinuationRow(next2)) {
        waktuTeks = String(next2[1] || '').trim();
        consumedExtra = 2;
        if (isContinuationRow(next3)) {
          tempat = String(next3[1] || '').trim();
          consumedExtra = 3;
        }
      }
    }

    const pesertaNames = colD
      ? colD.split(/[\n,;]+/).map(function (s) { return String(s || '').replace(/^\d+[\.\)]\s*/, '').trim(); }).filter(Boolean)
      : [];

    const ketLower = colE.toLowerCase();
    const normalizedKet = ketLower.indexOf('hybrid') !== -1
      ? 'Hybrid'
      : (ketLower.indexOf('online') !== -1 || ketLower.indexOf('zoom') !== -1 || ketLower.indexOf('daring') !== -1)
        ? 'Online'
        : (colE || 'Offline');

    const sortKey = parseIndonesianDateTimeToSortKey(tanggalTeks, waktuTeks);

    items.push({
      rowNumber: i + 1,
      tabName: tabName,
      isArchive: true,
      agendaId: 'ARCHIVE-' + tabName.replace(/\s+/g, '_') + '-' + (i + 1),
      no: colA.replace(/\.$/, ''),
      tanggal: '',
      tanggalTeks: tanggalTeks || '-',
      hari: hari,
      jamMulai: '',
      jamSelesai: '',
      waktuTeks: waktuTeks || '-',
      tempat: tempat || '-',
      acara: colC || '-',
      pesertaNip: '',
      pesertaNips: [],
      pesertaNama: colD,
      pesertaNames: pesertaNames,
      keterangan: normalizedKet,
      linkRapat: '',
      createdBy: '',
      createdAt: '',
      updatedAt: '',
      sortKey: sortKey
    });

    i += consumedExtra;
  }

  items.sort(function (a, b) {
    const keyA = Number(a.sortKey) || 0;
    const keyB = Number(b.sortKey) || 0;
    if (keyA > 0 && keyB > 0) {
      if (keyB !== keyA) return keyB - keyA;
      return (Number(b.rowNumber) || 0) - (Number(a.rowNumber) || 0);
    }
    if (keyA > 0 && keyB === 0) return -1;
    if (keyA === 0 && keyB > 0) return 1;
    return (Number(b.rowNumber) || 0) - (Number(a.rowNumber) || 0);
  });

  return items;
}

function handleGetAgendaListRequest(token, params) {
  const user = resolveActiveSessionUser(token);
  if (!user) {
    return jsonResponse({
      status: 'error',
      code: 401,
      message: 'Sesi tidak valid atau telah berakhir. Silakan masuk kembali.'
    });
  }

  const p = params || {};
  const requestedTab = String(p.tabName || AGENDA_DEFAULT_TAB).trim() || AGENDA_DEFAULT_TAB;
  const forceRefresh = isForceRefreshFlag_(p);
  const cacheKey = 'agenda:tab:' + requestedTab;

  if (!forceRefresh) {
    const cached = CacheManager_.getEntry(cacheKey);
    if (cached && cached.data && typeof cached.data === 'object') {
      return jsonResponse({
        status: 'success',
        tabName: cached.data.tabName || requestedTab,
        availableTabs: cached.data.availableTabs || [requestedTab],
        isReadOnlyArchive: Boolean(cached.data.isReadOnlyArchive),
        total: Array.isArray(cached.data.data) ? cached.data.data.length : 0,
        data: Array.isArray(cached.data.data) ? cached.data.data : [],
        cacheInfo: {
          hit: true,
          engine: cached.engine || 'spreadsheet_app',
          syncedAt: cached.savedAt || formatIsoNow()
        }
      });
    }
  }

  const agendaId = resolveSpreadsheetIdForModule_('agenda');
  const titleRes = SheetsEngine_.listSheetTitlesDetailed(agendaId);
  let titles = titleRes.titles || [];

  // Pastikan tab Agenda 2027 selalu siap dengan header datar aman bila belum terbentuk
  if (requestedTab === AGENDA_DEFAULT_TAB && titles.indexOf(AGENDA_DEFAULT_TAB) === -1) {
    const ss = getSpreadsheetBySource('agenda');
    ensureAgendaFlatSheet(ss, AGENDA_DEFAULT_TAB);
    titles = titles.concat([AGENDA_DEFAULT_TAB]);
  }

  const availableTabs = [];
  for (let i = 0; i < titles.length; i++) {
    const nm = String(titles[i] || '').trim();
    if (nm && /^agenda/i.test(nm) && availableTabs.indexOf(nm) === -1) {
      availableTabs.push(nm);
    }
  }
  if (availableTabs.indexOf(AGENDA_DEFAULT_TAB) === -1) {
    availableTabs.unshift(AGENDA_DEFAULT_TAB);
  }
  // Urutkan tab terbaru ke terlama (2027, 2026, 2025, 2023-2024)
  availableTabs.sort(function (a, b) {
    const ya = (a.match(/20\d{2}/g) || ['0']).slice(-1)[0];
    const yb = (b.match(/20\d{2}/g) || ['0']).slice(-1)[0];
    return Number(yb) - Number(ya);
  });

  const syncedAt = formatIsoNow();
  if (titles.indexOf(requestedTab) === -1) {
    const emptyPayload = {
      tabName: requestedTab,
      availableTabs: availableTabs,
      isReadOnlyArchive: requestedTab !== AGENDA_DEFAULT_TAB,
      data: []
    };
    const modCfg = getModuleConfig_('agenda');
    CacheManager_.set(cacheKey, emptyPayload, modCfg ? modCfg.ttlSeconds : 300, {
      moduleKey: 'agenda',
      engine: titleRes.engine,
      savedAt: syncedAt
    });
    return jsonResponse({
      status: 'success',
      tabName: requestedTab,
      availableTabs: availableTabs,
      isReadOnlyArchive: requestedTab !== AGENDA_DEFAULT_TAB,
      total: 0,
      data: [],
      cacheInfo: {
        hit: false,
        engine: titleRes.engine,
        syncedAt: syncedAt
      }
    });
  }

  const batchRes = SheetsEngine_.batchReadTabsDetailed(agendaId, [requestedTab]);
  const rawValues = batchRes.data[requestedTab] || [];
  let isFlat = isAgendaValuesFlatFormat_(rawValues);
  // Jika tab Agenda 2027 ada tetapi header belum terbentuk, bentuk header datar
  if (requestedTab === AGENDA_DEFAULT_TAB && rawValues.length === 0) {
    const ss = getSpreadsheetBySource('agenda');
    ensureAgendaFlatSheet(ss, AGENDA_DEFAULT_TAB);
    isFlat = true;
  }

  const items = isFlat
    ? parseFlatAgendaValues_(rawValues, requestedTab)
    : parseLegacyAgendaValues_(rawValues, requestedTab);

  const payloadToCache = {
    tabName: requestedTab,
    availableTabs: availableTabs,
    isReadOnlyArchive: !isFlat,
    data: items
  };
  const modCfg = getModuleConfig_('agenda');
  CacheManager_.set(cacheKey, payloadToCache, modCfg ? modCfg.ttlSeconds : 300, {
    moduleKey: 'agenda',
    engine: batchRes.engine,
    savedAt: syncedAt
  });

  return jsonResponse({
    status: 'success',
    tabName: requestedTab,
    availableTabs: availableTabs,
    isReadOnlyArchive: !isFlat,
    total: items.length,
    data: items,
    cacheInfo: {
      hit: false,
      engine: batchRes.engine,
      syncedAt: syncedAt
    }
  });
}

function handleGetActiveUsersForAgendaRequest(token) {
  const user = resolveActiveSessionUser(token);
  if (!user) {
    return jsonResponse({
      status: 'error',
      code: 401,
      message: 'Sesi tidak valid atau telah berakhir. Silakan masuk kembali.'
    });
  }

  const { users } = readAllMasterUsersFast_();
  const activeUsers = users
    .filter(function (u) { return u.status === 'AKTIF' && u.nip; })
    .map(function (u) {
      return {
        nip: u.nip,
        nama: u.nama
      };
    });

  return jsonResponse({
    status: 'success',
    users: activeUsers
  });
}

function resolvePesertaListFromPayload(payload, activeUsersMap) {
  const rawNips = Array.isArray(payload.pesertaNips)
    ? payload.pesertaNips
    : String(payload.pesertaNip || '').split(',');
  const seen = {};
  const cleanNips = [];
  const cleanNames = [];

  for (let i = 0; i < rawNips.length; i++) {
    const nip = normalizeNipString(rawNips[i]);
    if (!nip || seen[nip]) continue;
    seen[nip] = true;
    cleanNips.push(nip);
    cleanNames.push(activeUsersMap[nip] || nip);
  }

  // Jika pesertaNama dikirim eksplisit tanpa NIP (fallback aman), tetap terima nama bersih
  if (cleanNips.length === 0 && payload.pesertaNama) {
    const fallbackNames = String(payload.pesertaNama).split(',').map(function (s) { return s.trim(); }).filter(Boolean);
    return { nips: [], names: fallbackNames };
  }

  return { nips: cleanNips, names: cleanNames };
}

function normalizeAgendaTimeStr(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  const m = s.match(/^(\d{1,2})[:.](\d{2})/);
  if (!m) return s;
  return String(m[1]).padStart(2, '0') + ':' + String(m[2]).padStart(2, '0');
}

function handleCreateAgenda(token, payload) {
  const auth = requireAuthorizedRole(token, ['OWNER', 'ADMIN']);
  if (!auth.ok) return auth.response;
  const user = auth.user;

  const p = payload || {};
  const tabName = String(p.tabName || AGENDA_DEFAULT_TAB).trim() || AGENDA_DEFAULT_TAB;
  const tanggal = String(p.tanggal || '').trim();
  const jamMulai = normalizeAgendaTimeStr(p.jamMulai);
  const jamSelesaiRaw = normalizeAgendaTimeStr(p.jamSelesai);
  const jamSelesai = jamSelesaiRaw || 'selesai';
  const tempat = String(p.tempat || '').trim();
  const acara = String(p.acara || '').trim();
  const rawKet = String(p.keterangan || 'Offline').trim();
  const keterangan = ['Online', 'Offline', 'Hybrid'].indexOf(rawKet) !== -1 ? rawKet : 'Offline';
  const linkRapat = String(p.linkRapat || '').trim();

  if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggal)) {
    return jsonResponse({ status: 'error', code: 400, message: 'Format tanggal wajib YYYY-MM-DD.' });
  }
  if (!jamMulai) {
    return jsonResponse({ status: 'error', code: 400, message: 'Jam mulai agenda wajib diisi.' });
  }
  if (!acara) {
    return jsonResponse({ status: 'error', code: 400, message: 'Nama acara wajib diisi.' });
  }
  if (linkRapat && !/^https?:\/\//i.test(linkRapat)) {
    return jsonResponse({ status: 'error', code: 400, message: 'Link Rapat harus diawali http:// atau https://.' });
  }

  return withScriptLock(function () {
    const ss = getSpreadsheetBySource('agenda');
    let sheet = ss.getSheetByName(tabName);
    if (sheet && sheet.getLastRow() > 0 && !isAgendaSheetFlatFormat(sheet)) {
      return jsonResponse({
        status: 'error',
        code: 403,
        message: 'Tab "' + tabName + '" merupakan arsip format lama (hanya baca) dan tidak dapat diubah.'
      });
    }
    sheet = ensureAgendaFlatSheet(ss, tabName);

    const { users } = readAllMasterUsers(getAuthSpreadsheet());
    const activeMap = {};
    users.forEach(function (u) {
      if (u.nip) activeMap[u.nip] = u.nama;
    });
    const peserta = resolvePesertaListFromPayload(p, activeMap);

    const lastRow = sheet.getLastRow();
    let maxNo = 0;
    if (lastRow >= 2) {
      const noVals = sheet.getRange(2, 2, lastRow - 1, 1).getValues();
      for (let i = 0; i < noVals.length; i++) {
        const n = parseInt(String(noVals[i][0] || '').trim(), 10);
        if (!isNaN(n) && n > maxNo) maxNo = n;
      }
    }

    const now = new Date();
    const nowStr = formatJakartaTimestamp(now);
    const agendaId = 'AGD-' + tanggal.replace(/-/g, '') + '-' + String(Math.floor(1000 + Math.random() * 9000));
    const nextNo = maxNo + 1;
    const hari = getIndonesiaDayName(tanggal);
    const targetRow = lastRow + 1;

    const textCols = [3, 5, 6, 9]; // Tanggal, JamMulai, JamSelesai, PesertaNIP
    for (let c = 0; c < textCols.length; c++) {
      const cell = sheet.getRange(targetRow, textCols[c]);
      if (typeof cell.setNumberFormat === 'function') cell.setNumberFormat('@');
    }

    sheet.getRange(targetRow, 1, 1, AGENDA_FLAT_TOTAL_COLS).setValues([[
      agendaId,
      nextNo,
      tanggal,
      hari,
      jamMulai,
      jamSelesai,
      tempat,
      acara,
      peserta.nips.join(','),
      peserta.names.join(', '),
      keterangan,
      linkRapat,
      user.nama + ' (' + user.nip + ')',
      nowStr,
      nowStr
    ]]);

    appendActivityLog(
      user,
      'Agenda Kegiatan',
      'TAMBAH',
      agendaId,
      'Tambah agenda "' + acara + '" pada ' + tanggal + ' ' + jamMulai + ' WIB (' + keterangan + ')'
    );

    if (peserta.nips.length > 0) {
      insertAgendaAssignedNotifs(
        agendaId,
        peserta.nips,
        acara,
        tanggal,
        jamMulai,
        tempat,
        user.nama
      );
    }

    const createdAgendaObj = {
      rowNumber: targetRow,
      tabName: tabName,
      agendaId: agendaId,
      no: String(nextNo),
      tanggal: tanggal,
      hari: hari,
      jamMulai: jamMulai,
      jamSelesai: jamSelesai,
      tempat: tempat,
      acara: acara,
      pesertaNip: peserta.nips.join(','),
      pesertaNips: peserta.nips,
      pesertaNama: peserta.names.join(', '),
      pesertaNames: peserta.names,
      keterangan: keterangan,
      linkRapat: linkRapat
    };

    CacheManager_.invalidateModule('agenda');

    return jsonResponse({
      status: 'success',
      message: 'Agenda kegiatan berhasil ditambahkan.',
      agendaId: agendaId,
      agenda: createdAgendaObj,
      data: createdAgendaObj
    });
  });
}

function handleUpdateAgenda(token, payload) {
  const auth = requireAuthorizedRole(token, ['OWNER', 'ADMIN']);
  if (!auth.ok) return auth.response;
  const user = auth.user;

  const p = payload || {};
  const tabName = String(p.tabName || AGENDA_DEFAULT_TAB).trim() || AGENDA_DEFAULT_TAB;
  const agendaId = String(p.agendaId || '').trim();
  const rowNumber = parseInt(String(p.rowNumber || ''), 10);

  if (!agendaId && (isNaN(rowNumber) || rowNumber < 2)) {
    return jsonResponse({ status: 'error', code: 400, message: 'ID atau baris agenda wajib diisi.' });
  }

  return withScriptLock(function () {
    const ss = getSpreadsheetBySource('agenda');
    const sheet = ss.getSheetByName(tabName);
    if (!sheet) {
      return jsonResponse({ status: 'error', code: 404, message: 'Tab "' + tabName + '" tidak ditemukan.' });
    }
    if (!isAgendaSheetFlatFormat(sheet)) {
      return jsonResponse({
        status: 'error',
        code: 403,
        message: 'Tab "' + tabName + '" merupakan arsip format lama (hanya baca) dan tidak dapat diubah.'
      });
    }

    const lastRow = sheet.getLastRow();
    if (lastRow < 2) {
      return jsonResponse({ status: 'error', code: 404, message: 'Agenda tidak ditemukan.' });
    }

    const allRows = sheet.getRange(2, 1, lastRow - 1, AGENDA_FLAT_TOTAL_COLS).getValues();
    let targetIdx = -1;
    if (agendaId) {
      for (let i = 0; i < allRows.length; i++) {
        if (String(allRows[i][0] || '').trim() === agendaId) {
          targetIdx = i;
          break;
        }
      }
    } else if (!isNaN(rowNumber) && rowNumber >= 2 && rowNumber <= lastRow) {
      targetIdx = rowNumber - 2;
    }

    if (targetIdx === -1) {
      return jsonResponse({ status: 'error', code: 404, message: 'Agenda tidak ditemukan.' });
    }

    const actualRowNumber = targetIdx + 2;
    const oldRow = allRows[targetIdx];
    const existingAgendaId = String(oldRow[0] || '').trim();
    const oldTanggal = formatDspDateCell(oldRow[2]);
    const oldJamMulai = String(oldRow[4] || '').trim();
    const oldJamSelesai = String(oldRow[5] || '').trim() || 'selesai';
    const oldTempat = String(oldRow[6] || '').trim();
    const oldAcara = String(oldRow[7] || '').trim();
    const oldPesertaNips = String(oldRow[8] || '').trim()
      ? String(oldRow[8]).split(',').map(function (n) { return normalizeNipString(n); }).filter(Boolean)
      : [];
    const oldKet = String(oldRow[10] || 'Offline').trim();
    const oldLink = String(oldRow[11] || '').trim();

    const newTanggal = p.tanggal !== undefined ? String(p.tanggal).trim() : oldTanggal;
    const newJamMulai = p.jamMulai !== undefined ? normalizeAgendaTimeStr(p.jamMulai) : oldJamMulai;
    const newJamSelesai = p.jamSelesai !== undefined ? (normalizeAgendaTimeStr(p.jamSelesai) || 'selesai') : oldJamSelesai;
    const newTempat = p.tempat !== undefined ? String(p.tempat).trim() : oldTempat;
    const newAcara = p.acara !== undefined ? String(p.acara).trim() : oldAcara;
    const rawKet = p.keterangan !== undefined ? String(p.keterangan).trim() : oldKet;
    const newKet = ['Online', 'Offline', 'Hybrid'].indexOf(rawKet) !== -1 ? rawKet : oldKet;
    const newLink = p.linkRapat !== undefined ? String(p.linkRapat).trim() : oldLink;

    if (!/^\d{4}-\d{2}-\d{2}$/.test(newTanggal)) {
      return jsonResponse({ status: 'error', code: 400, message: 'Format tanggal wajib YYYY-MM-DD.' });
    }
    if (!newJamMulai || !newAcara) {
      return jsonResponse({ status: 'error', code: 400, message: 'Jam mulai dan nama acara wajib diisi.' });
    }
    if (newLink && !/^https?:\/\//i.test(newLink)) {
      return jsonResponse({ status: 'error', code: 400, message: 'Link Rapat harus diawali http:// atau https://.' });
    }

    const { users } = readAllMasterUsers(getAuthSpreadsheet());
    const activeMap = {};
    users.forEach(function (u) {
      if (u.nip) activeMap[u.nip] = u.nama;
    });
    const peserta = (p.pesertaNips !== undefined || p.pesertaNip !== undefined)
      ? resolvePesertaListFromPayload(p, activeMap)
      : {
        nips: oldPesertaNips,
        names: String(oldRow[9] || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean)
      };

    const newHari = getIndonesiaDayName(newTanggal);
    const nowStr = formatJakartaTimestamp(new Date());

    const textCols = [3, 5, 6, 9];
    for (let c = 0; c < textCols.length; c++) {
      const cell = sheet.getRange(actualRowNumber, textCols[c]);
      if (typeof cell.setNumberFormat === 'function') cell.setNumberFormat('@');
    }

    sheet.getRange(actualRowNumber, 3, 1, 10).setValues([[
      newTanggal,
      newHari,
      newJamMulai,
      newJamSelesai,
      newTempat,
      newAcara,
      peserta.nips.join(','),
      peserta.names.join(', '),
      newKet,
      newLink
    ]]);
    sheet.getRange(actualRowNumber, 15).setValue(nowStr);

    const diffs = [];
    if (oldTanggal !== newTanggal) diffs.push('Tanggal: ' + oldTanggal + ' -> ' + newTanggal);
    if (oldJamMulai !== newJamMulai) diffs.push('JamMulai: ' + oldJamMulai + ' -> ' + newJamMulai);
    if (oldJamSelesai !== newJamSelesai) diffs.push('JamSelesai: ' + oldJamSelesai + ' -> ' + newJamSelesai);
    if (oldTempat !== newTempat) diffs.push('Tempat: ' + (oldTempat || '-') + ' -> ' + (newTempat || '-'));
    if (oldAcara !== newAcara) diffs.push('Acara: ' + oldAcara + ' -> ' + newAcara);
    if (oldKet !== newKet) diffs.push('Keterangan: ' + oldKet + ' -> ' + newKet);
    if (oldPesertaNips.join(',') !== peserta.nips.join(',')) diffs.push('Peserta diperbarui (' + peserta.nips.length + ' pegawai)');

    appendActivityLog(
      user,
      'Agenda Kegiatan',
      'EDIT',
      existingAgendaId,
      diffs.length > 0 ? diffs.join('; ') : 'Pembaruan agenda ' + existingAgendaId
    );

    // Kirim notifikasi AGENDA_ASSIGNED HANYA untuk NIP peserta yang baru ditambahkan
    const oldSet = {};
    oldPesertaNips.forEach(function (n) { oldSet[n] = true; });
    const newlyAddedNips = peserta.nips.filter(function (n) { return !oldSet[n]; });
    if (newlyAddedNips.length > 0) {
      insertAgendaAssignedNotifs(
        existingAgendaId,
        newlyAddedNips,
        newAcara,
        newTanggal,
        newJamMulai,
        newTempat,
        user.nama
      );
    }

    const updatedAgendaObj = {
      rowNumber: actualRowNumber,
      tabName: tabName,
      agendaId: existingAgendaId,
      tanggal: newTanggal,
      hari: newHari,
      jamMulai: newJamMulai,
      jamSelesai: newJamSelesai,
      tempat: newTempat,
      acara: newAcara,
      pesertaNip: peserta.nips.join(','),
      pesertaNips: peserta.nips,
      pesertaNama: peserta.names.join(', '),
      pesertaNames: peserta.names,
      keterangan: newKet,
      linkRapat: newLink
    };

    CacheManager_.invalidateModule('agenda');

    return jsonResponse({
      status: 'success',
      message: 'Agenda kegiatan berhasil diperbarui.',
      agendaId: existingAgendaId,
      newlyNotifiedNips: newlyAddedNips,
      agenda: updatedAgendaObj,
      data: updatedAgendaObj
    });
  });
}

function handleDeleteAgenda(token, payload) {
  const auth = requireAuthorizedRole(token, ['OWNER', 'ADMIN']);
  if (!auth.ok) return auth.response;
  const user = auth.user;

  const p = payload || {};
  const tabName = String(p.tabName || AGENDA_DEFAULT_TAB).trim() || AGENDA_DEFAULT_TAB;
  const agendaId = String(p.agendaId || '').trim();
  const rowNumber = parseInt(String(p.rowNumber || ''), 10);

  return withScriptLock(function () {
    const ss = getSpreadsheetBySource('agenda');
    const sheet = ss.getSheetByName(tabName);
    if (!sheet) {
      return jsonResponse({ status: 'error', code: 404, message: 'Tab "' + tabName + '" tidak ditemukan.' });
    }
    if (!isAgendaSheetFlatFormat(sheet)) {
      return jsonResponse({
        status: 'error',
        code: 403,
        message: 'Tab "' + tabName + '" merupakan arsip format lama (hanya baca) dan tidak dapat dihapus.'
      });
    }

    const lastRow = sheet.getLastRow();
    if (lastRow < 2) {
      return jsonResponse({ status: 'error', code: 404, message: 'Agenda tidak ditemukan.' });
    }

    const allRows = sheet.getRange(2, 1, lastRow - 1, AGENDA_FLAT_TOTAL_COLS).getValues();
    let targetIdx = -1;
    if (agendaId) {
      for (let i = 0; i < allRows.length; i++) {
        if (String(allRows[i][0] || '').trim() === agendaId) {
          targetIdx = i;
          break;
        }
      }
    } else if (!isNaN(rowNumber) && rowNumber >= 2 && rowNumber <= lastRow) {
      targetIdx = rowNumber - 2;
    }

    if (targetIdx === -1) {
      return jsonResponse({ status: 'error', code: 404, message: 'Agenda tidak ditemukan.' });
    }

    const actualRowNumber = targetIdx + 2;
    const row = allRows[targetIdx];
    const targetId = String(row[0] || '').trim();
    const snapshot = {
      agendaId: targetId,
      tanggal: formatDspDateCell(row[2]),
      jamMulai: String(row[4] || '').trim(),
      tempat: String(row[6] || '').trim(),
      acara: String(row[7] || '').trim(),
      pesertaNama: String(row[9] || '').trim()
    };

    logBeforeDelete(user, 'Agenda Kegiatan', targetId || snapshot.acara, snapshot);
    sheet.deleteRow(actualRowNumber);
    if (targetId) {
      deleteAgendaNotifsByAgendaId(targetId);
    }
    CacheManager_.invalidateModule('agenda');

    return jsonResponse({
      status: 'success',
      message: 'Agenda kegiatan berhasil dihapus.',
      agendaId: targetId
    });
  });
}

/* ==================== TAB NOTIFIKASI AGENDA (DB_Auth_Subdit5) & 3 PEMICU WIB ==================== */

function ensureAgendaNotifSheet(authSsArg) {
  const authSs = authSsArg || getAuthSpreadsheet();
  let sheet = authSs.getSheetByName(SHEET_AGENDA_NOTIF);
  if (!sheet) {
    sheet = authSs.insertSheet(SHEET_AGENDA_NOTIF);
  }
  const lastRow = sheet.getLastRow();
  const firstVal = lastRow >= 1 ? String(sheet.getRange(1, 1).getValue() || '').trim() : '';
  if (lastRow === 0 || firstVal !== AGENDA_NOTIF_HEADERS[0]) {
    const headerRange = sheet.getRange(1, 1, 1, AGENDA_NOTIF_TOTAL_COLS);
    headerRange.setValues([AGENDA_NOTIF_HEADERS]);
    if (typeof headerRange.setFontWeight === 'function') headerRange.setFontWeight('bold');
  }
  return sheet;
}

function insertAgendaAssignedNotifs(agendaId, targetNips, acara, eventDate, eventTime, tempat, assignedByName) {
  if (!agendaId || !Array.isArray(targetNips) || targetNips.length === 0) return 0;
  try {
    const sheet = ensureAgendaNotifSheet(getAuthSpreadsheet());
    const now = new Date();
    const ts = formatJakartaTimestamp(now);
    const rowsToWrite = [];
    for (let i = 0; i < targetNips.length; i++) {
      const nip = normalizeNipString(targetNips[i]);
      if (!nip) continue;
      const notifId = generateCompactId('NTF-AGD', now) + '-' + i;
      const msg = 'Anda dijadwalkan mengikuti "' + acara + '" pada ' + eventDate + ' pukul ' + eventTime + ' WIB' + (tempat ? ' di ' + tempat : '') + (assignedByName ? ' (dijadwalkan oleh ' + assignedByName + ').' : '.');
      rowsToWrite.push([
        notifId,
        ts,
        agendaId,
        nip,
        'AGENDA_ASSIGNED',
        'Penugasan Agenda Kegiatan Baru',
        msg,
        eventDate,
        eventTime
      ]);
    }
    if (rowsToWrite.length === 0) return 0;
    const startRow = sheet.getLastRow() + 1;
    const nipRange = sheet.getRange(startRow, 4, rowsToWrite.length, 1);
    if (typeof nipRange.setNumberFormat === 'function') nipRange.setNumberFormat('@');
    const dateRange = sheet.getRange(startRow, 8, rowsToWrite.length, 2);
    if (typeof dateRange.setNumberFormat === 'function') dateRange.setNumberFormat('@');
    sheet.getRange(startRow, 1, rowsToWrite.length, AGENDA_NOTIF_TOTAL_COLS).setValues(rowsToWrite);
    return rowsToWrite.length;
  } catch (err) {
    Logger.log('Peringatan insertAgendaAssignedNotifs: ' + err.toString());
    return 0;
  }
}

function deleteAgendaNotifsByAgendaId(agendaId) {
  const cleanId = String(agendaId || '').trim();
  if (!cleanId) return 0;
  try {
    const sheet = ensureAgendaNotifSheet(getAuthSpreadsheet());
    const lastRow = sheet.getLastRow();
    if (lastRow < 2) return 0;
    const vals = sheet.getRange(2, 3, lastRow - 1, 1).getValues();
    let deleted = 0;
    for (let i = vals.length - 1; i >= 0; i--) {
      if (String(vals[i][0] || '').trim() === cleanId) {
        sheet.deleteRow(i + 2);
        deleted++;
      }
    }
    return deleted;
  } catch (err) {
    Logger.log('Peringatan deleteAgendaNotifsByAgendaId: ' + err.toString());
    return 0;
  }
}

function getJakartaDateParts(dateObj) {
  const isValidDate = dateObj && Object.prototype.toString.call(dateObj) === '[object Date]' && !isNaN(dateObj.getTime());
  const d = isValidDate ? dateObj : new Date();
  const ts = formatJakartaTimestamp(d); // yyyy-MM-dd HH:mm:ss
  const m = ts.match(/^(\d{4}-\d{2}-\d{2})\s+(\d{2}):(\d{2}):(\d{2})$/);
  if (!m) {
    return { dateStr: '', yearStr: DEFAULT_YEAR, hours: 0, minutes: 0, totalMinutes: 0, fullTs: ts };
  }
  const hh = parseInt(m[2], 10);
  const mm = parseInt(m[3], 10);
  return {
    dateStr: m[1],
    yearStr: m[1].slice(0, 4),
    hours: hh,
    minutes: mm,
    totalMinutes: hh * 60 + mm,
    fullTs: ts
  };
}

/**
 * Mengembalikan tahun berjalan dalam zona waktu WIB (Asia/Jakarta), misal '2026' atau '2027'.
 */
function getCurrentJakartaYear(dateObj) {
  const isValidDate = dateObj && Object.prototype.toString.call(dateObj) === '[object Date]' && !isNaN(dateObj.getTime());
  const d = isValidDate ? dateObj : new Date();
  try {
    if (typeof Utilities !== 'undefined' && typeof Utilities.formatDate === 'function') {
      const y = String(Utilities.formatDate(d, 'Asia/Jakarta', 'yyyy') || '').trim();
      if (/^\d{4}$/.test(y)) return y;
    }
  } catch (err) {
    Logger.log('Peringatan getCurrentJakartaYear: ' + err.toString());
  }
  const parts = getJakartaDateParts(d);
  return /^\d{4}$/.test(parts.yearStr) ? parts.yearStr : DEFAULT_YEAR;
}

/**
 * Mengembalikan tanggal hari ini format YYYY-MM-DD dalam zona waktu WIB (Asia/Jakarta).
 */
function getTodayJakartaDateString(dateObj) {
  const isValidDate = dateObj && Object.prototype.toString.call(dateObj) === '[object Date]' && !isNaN(dateObj.getTime());
  const d = isValidDate ? dateObj : new Date();
  try {
    if (typeof Utilities !== 'undefined' && typeof Utilities.formatDate === 'function') {
      const ds = String(Utilities.formatDate(d, 'Asia/Jakarta', 'yyyy-MM-dd') || '').trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(ds)) return ds;
    }
  } catch (err) {
    Logger.log('Peringatan getTodayJakartaDateString: ' + err.toString());
  }
  return getJakartaDateParts(d).dateStr;
}

/**
 * Pemetaan kolom dinamis Surat Keluar berbasis teks header dengan fallback aman
 * ke struktur resmi: No | Tanggal | Nomor Surat Keluar | Perihal | Dari | Kepada | Keterangan / Konsep | Link ND..Hukum
 */
function resolveSuratHeaderColumns_(allValues) {
  const rows = Array.isArray(allValues) ? allValues : [];
  const colMap = {
    no: 0,
    tanggal: 1,
    nomorSurat: 2,
    perihal: 3,
    dari: 4,
    kepada: 5,
    konseptor: 6,
    linkND: 7,
    linkSurat: 8,
    linkDirjen: 9,
    linkHukum: 10
  };

  let headerRowIdx = START_ROW_TRANSAKSI - 2; // Default baris 4 (indeks 3)
  let foundHeader = false;
  const maxScan = Math.min(rows.length, START_ROW_TRANSAKSI);
  for (let r = 0; r < maxScan; r++) {
    const row = Array.isArray(rows[r]) ? rows[r] : [];
    let score = 0;
    for (let c = 0; c < row.length; c++) {
      const h = String(row[c] || '').trim().toLowerCase().replace(/\s+/g, ' ');
      if (h.indexOf('nomor surat') !== -1 || h.indexOf('no surat') !== -1 || h.indexOf('no. surat') !== -1) score += 2;
      if (h.indexOf('perihal') !== -1) score += 2;
      if (h.indexOf('kepada') !== -1) score += 2;
      if (h.indexOf('tanggal') !== -1) score += 1;
      if (h.indexOf('dari') !== -1) score += 1;
    }
    if (score >= 4) {
      headerRowIdx = r;
      foundHeader = true;
      break;
    }
  }

  const headerRow = foundHeader && Array.isArray(rows[headerRowIdx])
    ? rows[headerRowIdx]
    : (Array.isArray(rows[START_ROW_TRANSAKSI - 2]) ? rows[START_ROW_TRANSAKSI - 2] : []);

  if (headerRow.length > 0) {
    let matchedKepada = false;
    let matchedDari = false;
    let matchedKonseptor = false;
    let matchedLinkND = false;
    let matchedLinkSurat = false;
    let matchedLinkDirjen = false;
    let matchedLinkHukum = false;
    for (let c = 0; c < headerRow.length; c++) {
      const h = String(headerRow[c] || '').trim().toLowerCase().replace(/\s+/g, ' ');
      if (!h) continue;
      if (h === 'no' || h === 'no.' || h === 'no urut') {
        colMap.no = c;
      } else if (h.indexOf('tanggal') !== -1 || h === 'tgl') {
        colMap.tanggal = c;
      } else if (h.indexOf('nomor surat') !== -1 || h.indexOf('no surat') !== -1 || h.indexOf('no. surat') !== -1) {
        colMap.nomorSurat = c;
      } else if (h.indexOf('perihal') !== -1 || h === 'hal') {
        colMap.perihal = c;
      } else if (!matchedDari && (h === 'dari' || h.indexOf('pengirim') !== -1)) {
        colMap.dari = c;
        matchedDari = true;
      } else if (!matchedKepada && (h === 'kepada' || h.indexOf('kepada') !== -1 || h.indexOf('tujuan') !== -1)) {
        colMap.kepada = c;
        matchedKepada = true;
      } else if (!matchedKonseptor && (h.indexOf('konsep') !== -1 || h.indexOf('keterangan') !== -1 || h === 'ket' || h === 'pic')) {
        colMap.konseptor = c;
        matchedKonseptor = true;
      } else if (
        !matchedLinkND &&
        (h.indexOf('nota dinas') !== -1 || /\bnd\b/.test(h) || h.indexOf('dokumen nd') !== -1 || h.indexOf('link nd') !== -1 || h.indexOf('file nd') !== -1 || h.indexOf('berkas nd') !== -1)
      ) {
        colMap.linkND = c;
        matchedLinkND = true;
      } else if (
        !matchedLinkSurat &&
        (h.indexOf('surat direktur') !== -1 || h.indexOf('direktur') !== -1 || h.indexOf('link surat') !== -1 || h.indexOf('dokumen surat') !== -1 || h.indexOf('file surat') !== -1 || h.indexOf('berkas surat') !== -1 || h.indexOf('surat final') !== -1)
      ) {
        colMap.linkSurat = c;
        matchedLinkSurat = true;
      } else if (!matchedLinkDirjen && h.indexOf('dirjen') !== -1) {
        colMap.linkDirjen = c;
        matchedLinkDirjen = true;
      } else if (!matchedLinkHukum && h.indexOf('hukum') !== -1) {
        colMap.linkHukum = c;
        matchedLinkHukum = true;
      }
    }

    // Jika tab lama 10 kolom belum memiliki kolom Kepada, cegah kolisi dengan kolom Konseptor
    if (!matchedKepada && matchedKonseptor && colMap.konseptor === colMap.kepada) {
      colMap.kepada = -1;
    }
  }

  return {
    headerRowIndex: headerRowIdx,
    colMap: colMap
  };
}

function ensureSheetHasColumns_(sheet, minCols) {
  if (!sheet || !minCols || minCols < 1) return;
  try {
    if (typeof sheet.getMaxColumns === 'function' && typeof sheet.insertColumnsAfter === 'function') {
      const currentMax = sheet.getMaxColumns();
      if (currentMax > 0 && currentMax < minCols) {
        sheet.insertColumnsAfter(currentMax, minCols - currentMax);
      }
    }
  } catch (err) {
    Logger.log('Peringatan ensureSheetHasColumns_: ' + String(err));
  }
}

function resolveSuratHeaderColumnsFromSheet_(sheet) {
  if (!sheet || typeof sheet.getLastRow !== 'function') {
    return resolveSuratHeaderColumns_([]);
  }
  const lastRow = sheet.getLastRow();
  const rawLastCol = typeof sheet.getLastColumn === 'function' ? sheet.getLastColumn() : SURAT_TOTAL_COLS;
  const maxCols = typeof sheet.getMaxColumns === 'function' ? sheet.getMaxColumns() : Math.max(rawLastCol, SURAT_TOTAL_COLS);
  const lastCol = Math.min(Math.max(rawLastCol, SURAT_TOTAL_COLS), Math.max(maxCols, 1));
  const scanRows = Math.min(lastRow, START_ROW_TRANSAKSI);
  if (scanRows < 1 || lastCol < 1) return resolveSuratHeaderColumns_([]);
  const headerVals = sheet.getRange(1, 1, scanRows, lastCol).getValues();
  return resolveSuratHeaderColumns_(headerVals);
}

/**
 * Parser baris Surat Keluar dari array 2D hasil SheetsEngine_.
 */
function parseSuratKeluarFromValues_(ss, sheetName, allValues) {
  if (!Array.isArray(allValues) || allValues.length < START_ROW_TRANSAKSI) {
    return [];
  }
  const resolved = resolveSuratHeaderColumns_(allValues);
  const colMap = resolved.colMap;
  const dataValues = allValues.slice(START_ROW_TRANSAKSI - 1);
  const numRows = dataValues.length;
  if (numRows < 1) return [];

  const linkCols = [colMap.linkND, colMap.linkSurat, colMap.linkDirjen, colMap.linkHukum];
  let needsLinkMeta = false;
  for (let i = 0; i < dataValues.length && !needsLinkMeta; i++) {
    const row = Array.isArray(dataValues[i]) ? dataValues[i] : [];
    for (let li = 0; li < linkCols.length; li++) {
      const val = String(row[linkCols[li]] || '').trim();
      if (val && !/^https?:\/\//i.test(val)) {
        needsLinkMeta = true;
        break;
      }
    }
  }

  let richTexts = null;
  let formulas = null;
  let smartChipResolver = null;
  if (needsLinkMeta && ss && typeof ss.getSheetByName === 'function') {
    const sheet = ss.getSheetByName(sheetName);
    if (sheet && sheet.getLastRow() >= START_ROW_TRANSAKSI) {
      const sheetNumRows = Math.min(numRows, sheet.getLastRow() - START_ROW_TRANSAKSI + 1);
      if (sheetNumRows > 0) {
        const startLinkColOneBased = colMap.linkND + 1;
        const linkRange = sheet.getRange(START_ROW_TRANSAKSI, startLinkColOneBased, sheetNumRows, 4);
        richTexts = typeof linkRange.getRichTextValues === 'function' ? linkRange.getRichTextValues() : null;
        formulas = typeof linkRange.getFormulas === 'function' ? linkRange.getFormulas() : null;
        const ssId = typeof ss.getId === 'function' ? ss.getId() : '';
        const sheetsChipMap = ssId
          ? buildSheetsApiChipUrlMap(ssId, sheetName, START_ROW_TRANSAKSI, 'H', 'K', sheetNumRows)
          : {};
        smartChipResolver = createSmartChipResolver(
          [PARENT_FOLDER_ND_ID, PARENT_FOLDER_SURAT_ID],
          'DRIVE_INDEX_SURAT_V1',
          sheetsChipMap
        );
      }
    }
  }

  const rows = [];
  for (let i = 0; i < dataValues.length; i++) {
    const row = Array.isArray(dataValues[i]) ? dataValues[i] : [];
    const colNomor = String(row[colMap.nomorSurat] !== undefined && row[colMap.nomorSurat] !== null ? row[colMap.nomorSurat] : '').trim();
    const colPerihal = String(row[colMap.perihal] !== undefined && row[colMap.perihal] !== null ? row[colMap.perihal] : '').trim();
    if (!colNomor && !colPerihal) continue;

    const rtRow = richTexts && richTexts[i] ? richTexts[i] : [null, null, null, null];
    const fmRow = formulas && formulas[i] ? formulas[i] : ['', '', '', ''];
    const actualRowNumber = START_ROW_TRANSAKSI + i;
    const rawDari = row[colMap.dari] !== undefined && row[colMap.dari] !== null ? String(row[colMap.dari]).trim() : '';
    const rawKepada = colMap.kepada >= 0 && row[colMap.kepada] !== undefined && row[colMap.kepada] !== null ? String(row[colMap.kepada]).trim() : '';
    const rawKonseptor = row[colMap.konseptor] !== undefined && row[colMap.konseptor] !== null ? String(row[colMap.konseptor]).trim() : '';

    rows.push([
      row[colMap.no] !== undefined ? row[colMap.no] : '',
      row[colMap.tanggal] !== undefined ? row[colMap.tanggal] : '',
      colNomor,
      colPerihal,
      rawDari || 'Kasubdit 5',
      rawKepada,
      rawKonseptor,
      extractCellUrl(row[colMap.linkND], rtRow[0], fmRow[0], smartChipResolver, i, 0),
      extractCellUrl(row[colMap.linkSurat], rtRow[1], fmRow[1], smartChipResolver, i, 1),
      extractCellUrl(row[colMap.linkDirjen], rtRow[2], fmRow[2], smartChipResolver, i, 2),
      extractCellUrl(row[colMap.linkHukum], rtRow[3], fmRow[3], smartChipResolver, i, 3),
      actualRowNumber // indeks 11: rowNumber aktual 1-based
    ]);
  }
  if (smartChipResolver && typeof smartChipResolver.flush === 'function') {
    smartChipResolver.flush();
  }
  return rows;
}

/**
 * Membaca seluruh baris Surat Keluar untuk satu tahun tertentu dengan SheetsEngine_ + CacheManager_.
 * Menggunakan namespace versi v2 agar cache lama sebelum dukungan penuh kolom Kepada otomatis ter-reset.
 */
function readSuratKeluarCached_(ss, year, forceRefresh) {
  const resolvedYear = resolveYearParam(year);
  const cacheKey = 'surat_keluar:v2:' + resolvedYear;
  const bypass = Boolean(forceRefresh);

  if (!bypass) {
    const cached = CacheManager_.getEntry(cacheKey);
    if (cached && Array.isArray(cached.data)) {
      return {
        year: resolvedYear,
        data: cached.data,
        cacheInfo: {
          hit: true,
          engine: cached.engine || 'spreadsheet_app',
          syncedAt: cached.savedAt || formatIsoNow()
        }
      };
    }
  }

  const sheetName = getYearlySheetName('surat', resolvedYear);
  const ssId = resolveSpreadsheetIdForModule_('surat_keluar', ss);
  const titleRes = SheetsEngine_.listSheetTitlesDetailed(ssId, ss);
  const syncedAt = formatIsoNow();
  let rows = [];
  let engineUsed = titleRes.engine;

  if ((titleRes.titles || []).indexOf(sheetName) !== -1) {
    const batchRes = SheetsEngine_.batchReadTabsDetailed(ssId, [sheetName], ss);
    engineUsed = batchRes.engine;
    rows = parseSuratKeluarFromValues_(ss, sheetName, batchRes.data[sheetName] || []);
  }

  const modCfg = getModuleConfig_('surat_keluar');
  CacheManager_.set(cacheKey, rows, modCfg ? modCfg.ttlSeconds : 300, {
    moduleKey: 'surat_keluar',
    engine: engineUsed,
    savedAt: syncedAt
  });

  return {
    year: resolvedYear,
    data: rows,
    cacheInfo: {
      hit: false,
      engine: engineUsed,
      syncedAt: syncedAt
    }
  };
}

/**
 * Membaca seluruh baris Surat Keluar untuk satu tahun tertentu.
 * Mengembalikan array kosong tanpa error apabila tab tahun belum tersedia.
 */
function readSuratKeluarRowsForYear(ss, year) {
  return readSuratKeluarCached_(ss, year, false).data;
}

function extractBAYearsFromTitles_(titles) {
  const yearsMap = {};
  const list = Array.isArray(titles) ? titles : [];
  for (let i = 0; i < list.length; i++) {
    const nm = String(list[i] || '').trim();
    const m = nm.match(/^BA\s+DOC\s+Jasa\s+Terkait\s+(\d{4})$/i);
    if (m && m[1]) {
      yearsMap[m[1]] = true;
    }
  }
  return Object.keys(yearsMap).sort(function (a, b) {
    return Number(b) - Number(a);
  });
}

/**
 * Mengambil daftar tahun tersedia dari seluruh tab "BA DOC Jasa Terkait YYYY" (descending).
 */
function listAvailableBAYears(ss) {
  const ssId = resolveSpreadsheetIdForModule_('ba_jaster', ss);
  const titleRes = SheetsEngine_.listSheetTitlesDetailed(ssId, ss);
  return extractBAYearsFromTitles_(titleRes.titles || []);
}

function parseBAJasaTerkaitFromValues_(ss, sheetName, resolvedYear, allValues) {
  if (!Array.isArray(allValues) || allValues.length < START_ROW_TRANSAKSI) {
    return [];
  }
  const dataValues = allValues.slice(START_ROW_TRANSAKSI - 1);
  const numRows = dataValues.length;
  if (numRows < 1) return [];

  let needsLinkMeta = false;
  for (let i = 0; i < dataValues.length; i++) {
    const row = Array.isArray(dataValues[i]) ? dataValues[i] : [];
    const val = String(row[5] || '').trim();
    if (val && !/^https?:\/\//i.test(val)) {
      needsLinkMeta = true;
      break;
    }
  }

  let richTexts = null;
  let formulas = null;
  let smartChipResolver = null;
  if (needsLinkMeta && ss && typeof ss.getSheetByName === 'function') {
    const sheet = ss.getSheetByName(sheetName);
    if (sheet && sheet.getLastRow() >= START_ROW_TRANSAKSI) {
      const sheetNumRows = Math.min(numRows, sheet.getLastRow() - START_ROW_TRANSAKSI + 1);
      if (sheetNumRows > 0) {
        const docRange = sheet.getRange(START_ROW_TRANSAKSI, 6, sheetNumRows, 1);
        richTexts = typeof docRange.getRichTextValues === 'function' ? docRange.getRichTextValues() : null;
        formulas = typeof docRange.getFormulas === 'function' ? docRange.getFormulas() : null;
        const ssId = typeof ss.getId === 'function' ? ss.getId() : '';
        const sheetsChipMap = ssId
          ? buildSheetsApiChipUrlMap(ssId, sheetName, START_ROW_TRANSAKSI, 'F', 'F', sheetNumRows)
          : {};
        smartChipResolver = createSmartChipResolver(
          [PARENT_FOLDER_BA_ID],
          'DRIVE_INDEX_BA_V1',
          sheetsChipMap
        );
      }
    }
  }

  const rows = [];
  for (let i = 0; i < dataValues.length; i++) {
    const row = Array.isArray(dataValues[i]) ? dataValues[i] : [];
    const colC = String(row[2] || '').trim();
    const colD = String(row[3] || '').trim();
    const colE = String(row[4] || '').trim();
    if (!colC && !colD && !colE) continue;

    const rtCell = richTexts && richTexts[i] ? richTexts[i][0] : null;
    const fmCell = formulas && formulas[i] ? formulas[i][0] : '';
    const actualRowNumber = START_ROW_TRANSAKSI + i;
    rows.push([
      row[0] !== undefined ? row[0] : '',
      row[1] !== undefined ? row[1] : '',
      colC,
      colD,
      colE ? cleanNamaBandara(colE) : '',
      extractCellUrl(row[5], rtCell, fmCell, smartChipResolver, i, 0),
      String(row[6] || '').trim(),
      actualRowNumber, // indeks 7: rowNumber aktual 1-based
      resolvedYear     // indeks 8: tahun tab sumber
    ]);
  }
  if (smartChipResolver && typeof smartChipResolver.flush === 'function') {
    smartChipResolver.flush();
  }
  return rows;
}

/**
 * Membaca BA DOC Jasa Terkait (satu tahun atau ALL akumulatif dalam 1x batchGet) dengan CacheManager_.
 */
function readBAJasaTerkaitCached_(ss, rawYear, forceRefresh) {
  const yearStr = String(rawYear || '').trim();
  const isAll = yearStr.toUpperCase() === 'ALL';
  const resolvedYear = isAll
    ? 'ALL'
    : (yearStr.toUpperCase() === 'CURRENT' ? getCurrentJakartaYear() : resolveYearParam(yearStr));
  const cacheKey = 'ba_jaster:' + resolvedYear;
  const bypass = Boolean(forceRefresh);

  if (!bypass) {
    const cached = CacheManager_.getEntry(cacheKey);
    if (cached && cached.data && typeof cached.data === 'object') {
      return {
        year: resolvedYear,
        availableYears: Array.isArray(cached.data.availableYears) ? cached.data.availableYears : [],
        data: Array.isArray(cached.data.data) ? cached.data.data : [],
        cacheInfo: {
          hit: true,
          engine: cached.engine || 'spreadsheet_app',
          syncedAt: cached.savedAt || formatIsoNow()
        }
      };
    }
  }

  const ssId = resolveSpreadsheetIdForModule_('ba_jaster', ss);
  const titleRes = SheetsEngine_.listSheetTitlesDetailed(ssId, ss);
  const titles = titleRes.titles || [];
  const availableYears = extractBAYearsFromTitles_(titles);
  const syncedAt = formatIsoNow();
  let engineUsed = titleRes.engine;
  const combined = [];

  if (isAll) {
    const yearsToScan = availableYears.length > 0 ? availableYears : [getCurrentJakartaYear()];
    const tabEntries = [];
    for (let i = 0; i < yearsToScan.length; i++) {
      const y = yearsToScan[i];
      const nm = getYearlySheetName('ba', y);
      if (titles.indexOf(nm) !== -1) {
        tabEntries.push({ year: y, sheetName: nm });
      }
    }
    if (tabEntries.length > 0) {
      const batchRes = SheetsEngine_.batchReadTabsDetailed(
        ssId,
        tabEntries.map(function (t) { return t.sheetName; }),
        ss
      );
      engineUsed = batchRes.engine;
      for (let i = 0; i < tabEntries.length; i++) {
        const entry = tabEntries[i];
        const parsed = parseBAJasaTerkaitFromValues_(ss, entry.sheetName, entry.year, batchRes.data[entry.sheetName] || []);
        for (let r = 0; r < parsed.length; r++) combined.push(parsed[r]);
      }
    }
  } else {
    const sheetName = getYearlySheetName('ba', resolvedYear);
    if (titles.indexOf(sheetName) !== -1) {
      const batchRes = SheetsEngine_.batchReadTabsDetailed(ssId, [sheetName], ss);
      engineUsed = batchRes.engine;
      const parsed = parseBAJasaTerkaitFromValues_(ss, sheetName, resolvedYear, batchRes.data[sheetName] || []);
      for (let r = 0; r < parsed.length; r++) combined.push(parsed[r]);
    }
  }

  const bundleToStore = {
    availableYears: availableYears,
    data: combined
  };
  const modCfg = getModuleConfig_('ba_jaster');
  CacheManager_.set(cacheKey, bundleToStore, modCfg ? modCfg.ttlSeconds : 300, {
    moduleKey: 'ba_jaster',
    engine: engineUsed,
    savedAt: syncedAt
  });

  return {
    year: resolvedYear,
    availableYears: availableYears,
    data: combined,
    cacheInfo: {
      hit: false,
      engine: engineUsed,
      syncedAt: syncedAt
    }
  };
}

/**
 * Membaca seluruh baris BA DOC Jasa Terkait untuk satu tahun tertentu.
 * Indeks 0..7 tetap kompatibel 100%, indeks 8 berisi string tahun sumber.
 */
function readBAJasaTerkaitRowsForYear(ss, year) {
  return readBAJasaTerkaitCached_(ss, year, false).data;
}

/**
 * Membaca seluruh BA DOC Jasa Terkait lintas semua tab tahun (akumulatif).
 */
function readBAJasaTerkaitAllYears(ss) {
  const res = readBAJasaTerkaitCached_(ss, 'ALL', false);
  return {
    availableYears: res.availableYears,
    data: res.data
  };
}

function listAgendaTabs(agendaSs) {
  if (!agendaSs || typeof agendaSs.getSheets !== 'function') return [];
  const sheets = agendaSs.getSheets();
  const availableTabs = [];
  for (let i = 0; i < sheets.length; i++) {
    const nm = typeof sheets[i].getName === 'function' ? String(sheets[i].getName() || '').trim() : '';
    if (nm && /^agenda/i.test(nm)) {
      availableTabs.push(nm);
    }
  }
  availableTabs.sort(function (a, b) {
    const ya = (a.match(/20\d{2}/g) || ['0']).slice(-1)[0];
    const yb = (b.match(/20\d{2}/g) || ['0']).slice(-1)[0];
    return Number(yb) - Number(ya);
  });
  return availableTabs;
}

/**
 * Mengumpulkan ringkasan Agenda Hari Ini & Mendatang berdasarkan tanggal WIB (Asia/Jakarta)
 * menggunakan 1x SheetsEngine_.batchReadTabs lintas tab relevan.
 */
function buildDashboardAgendaSummary(todayWib, currentYear, forceRefresh) {
  const result = {
    todayItems: [],
    upcomingItems: [],
    allItems: [],
    availableTabs: [],
    totalToday: 0,
    totalUpcoming: 0,
    error: ''
  };

  const dashAgendaCacheKey = 'agenda:dashboard:' + String(todayWib || getTodayJakartaDateString());
  if (!forceRefresh) {
    const cached = CacheManager_.getEntry(dashAgendaCacheKey);
    if (cached && cached.data && typeof cached.data === 'object') {
      return Object.assign({}, cached.data, { _cacheHit: true, _engine: cached.engine || 'spreadsheet_app' });
    }
  }

  try {
    const agendaId = resolveSpreadsheetIdForModule_('agenda');
    const titleRes = SheetsEngine_.listSheetTitlesDetailed(agendaId);
    const titles = titleRes.titles || [];
    const tabs = [];
    for (let i = 0; i < titles.length; i++) {
      const nm = String(titles[i] || '').trim();
      if (nm && /^agenda/i.test(nm) && tabs.indexOf(nm) === -1) {
        tabs.push(nm);
      }
    }
    tabs.sort(function (a, b) {
      const ya = (a.match(/20\d{2}/g) || ['0']).slice(-1)[0];
      const yb = (b.match(/20\d{2}/g) || ['0']).slice(-1)[0];
      return Number(yb) - Number(ya);
    });
    result.availableTabs = tabs;

    const currentYearNum = parseInt(currentYear, 10) || Number(DEFAULT_YEAR);
    const tabsToRead = [];
    for (let t = 0; t < tabs.length; t++) {
      const tabName = tabs[t];
      const yearMatches = tabName.match(/20\d{2}/g) || [];
      const maxTabYear = yearMatches.length ? Math.max.apply(null, yearMatches.map(Number)) : currentYearNum;
      if (maxTabYear < currentYearNum && t > 1) continue;
      tabsToRead.push(tabName);
    }

    const batchRes = SheetsEngine_.batchReadTabsDetailed(agendaId, tabsToRead);
    const dataMap = batchRes.data || {};
    const seen = {};
    const combined = [];

    for (let t = 0; t < tabsToRead.length; t++) {
      const tabName = tabsToRead[t];
      const rawValues = dataMap[tabName] || [];
      const isFlat = isAgendaValuesFlatFormat_(rawValues);
      const parsed = isFlat
        ? parseFlatAgendaValues_(rawValues, tabName)
        : parseLegacyAgendaValues_(rawValues, tabName);
      for (let i = 0; i < parsed.length; i++) {
        const item = parsed[i];
        const key = String(item.agendaId || (tabName + '#' + item.rowNumber));
        if (seen[key]) continue;
        seen[key] = true;
        combined.push(item);
      }
    }

    const todayItems = [];
    const upcomingItems = [];
    for (let i = 0; i < combined.length; i++) {
      const item = combined[i];
      const evDate = String(item.tanggal || '').trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(evDate)) continue;
      if (evDate === todayWib) {
        todayItems.push(item);
      } else if (evDate > todayWib) {
        upcomingItems.push(item);
      }
    }

    const sortChronoAsc = function (a, b) {
      const dCmp = String(a.tanggal || '').localeCompare(String(b.tanggal || ''));
      if (dCmp !== 0) return dCmp;
      const mA = parseMinutesFromTimeStr(a.jamMulai);
      const mB = parseMinutesFromTimeStr(b.jamMulai);
      if (mA >= 0 && mB >= 0 && mA !== mB) return mA - mB;
      return String(a.acara || '').localeCompare(String(b.acara || ''), 'id');
    };
    todayItems.sort(sortChronoAsc);
    upcomingItems.sort(sortChronoAsc);

    result.todayItems = todayItems;
    result.upcomingItems = upcomingItems;
    result.allItems = combined.slice(0, 150);
    result.totalToday = todayItems.length;
    result.totalUpcoming = upcomingItems.length;
    result._cacheHit = false;
    result._engine = batchRes.engine || titleRes.engine || 'spreadsheet_app';

    const agModCfg = getModuleConfig_('agenda');
    CacheManager_.set(dashAgendaCacheKey, {
      todayItems: result.todayItems,
      upcomingItems: result.upcomingItems,
      allItems: result.allItems,
      availableTabs: result.availableTabs,
      totalToday: result.totalToday,
      totalUpcoming: result.totalUpcoming,
      error: ''
    }, agModCfg ? (agModCfg.cacheTtl || agModCfg.ttlSeconds) : 21600, {
      moduleKey: 'agenda',
      engine: result._engine,
      savedAt: formatIsoNow()
    });
  } catch (err) {
    result.error = err && err.message ? err.message : String(err);
  }
  return result;
}

/**
 * Mengumpulkan ringkasan akumulatif DSP (lintas seluruh tahun) untuk Dashboard, Export PDF, & Global Search.
 * Memakai ulang readDspBundleCached_ (SheetsEngine_.batchReadTabs + CacheManager_).
 * Penyebut KPI dibaca langsung dari tab "Bandar Udara" dan daftar belum acceptance dari tab "Belum Acceptance" (read-only).
 */
function buildDashboardDspSummary(forceRefresh) {
  const result = {
    totalAcceptance: 0,
    totalAddendum: 0,
    totalDocuments: 0,
    sbuCount: 0,
    rbuCount: 0,
    totalBandaraDsp: 0,
    coveredBandaraDsp: 0,
    missingBandaraDsp: 0,
    coveragePercent: 0,
    totalMasterBandara: 0,
    coveredMasterBandara: 0,
    missingMasterBandara: 0,
    dspKpi: {
      totalBandaraDsp: 0,
      coveredBandaraDsp: 0,
      missingBandaraDsp: 0,
      coveragePercent: 0,
      error: ''
    },
    availableYears: [],
    dspBandarUdaraList: [],
    missingAirports: [],
    records: [],
    error: ''
  };

  try {
    const loaded = readDspBundleCached_(Boolean(forceRefresh));
    const bundle = loaded.bundle || {};
    const acceptanceRows = Array.isArray(bundle.allAcceptanceRows) ? bundle.allAcceptanceRows : [];
    const addendumRows = Array.isArray(bundle.allAddendumRows) ? bundle.allAddendumRows : [];
    const dspKpi = bundle.dspKpi || buildDspAirportKpiFromTabs_(null, null);

    const yearsSet = {};
    for (let i = 0; i < acceptanceRows.length; i++) {
      if (acceptanceRows[i].year) yearsSet[acceptanceRows[i].year] = true;
    }
    for (let i = 0; i < addendumRows.length; i++) {
      if (addendumRows[i].year) yearsSet[addendumRows[i].year] = true;
    }

    result.totalAcceptance = acceptanceRows.length;
    result.totalAddendum = addendumRows.length;
    result.totalDocuments = acceptanceRows.length + addendumRows.length;
    result.sbuCount = Number(bundle.allAcceptanceSbu || 0);
    result.rbuCount = Number(bundle.allAcceptanceRbu || 0);
    result.totalBandaraDsp = dspKpi.totalBandaraDsp;
    result.coveredBandaraDsp = dspKpi.coveredBandaraDsp;
    result.missingBandaraDsp = dspKpi.missingBandaraDsp;
    result.coveragePercent = dspKpi.coveragePercent;
    result.totalMasterBandara = dspKpi.totalBandaraDsp;
    result.coveredMasterBandara = dspKpi.coveredBandaraDsp;
    result.missingMasterBandara = dspKpi.missingBandaraDsp;
    result.dspKpi = {
      totalBandaraDsp: dspKpi.totalBandaraDsp,
      coveredBandaraDsp: dspKpi.coveredBandaraDsp,
      missingBandaraDsp: dspKpi.missingBandaraDsp,
      coveragePercent: dspKpi.coveragePercent,
      error: dspKpi.error || ''
    };
    result.dspBandarUdaraList = dspKpi.dspBandarUdaraList || [];
    result.missingAirports = dspKpi.missingAirports || [];
    result.availableYears = Object.keys(yearsSet).sort(function (a, b) {
      return Number(b) - Number(a);
    });
    result.records = acceptanceRows.concat(addendumRows);
    if (dspKpi.error) {
      result.error = dspKpi.error;
    }
  } catch (err) {
    result.error = err && err.message ? err.message : String(err);
    result.dspKpi.error = result.error;
  }
  return result;
}

/**
 * Endpoint terpadu Dashboard berbasis waktu WIB (Asia/Jakarta):
 * - Surat Keluar: otomatis tahun berjalan WIB (kosong tanpa error jika tab belum ada)
 * - BA Jasa Terkait: akumulatif lintas seluruh tab tahun
 * - Agenda Kegiatan: Hari Ini & Mendatang berdasarkan tanggal WIB
 * - DSP: akumulatif lintas seluruh tahun (KPI 100% dari tab Bandar Udara & Belum Acceptance DSP)
 */
function handleGetDashboardSummaryRequest(token, params) {
  const p = params || {};
  const isValidNow = p._nowDate && Object.prototype.toString.call(p._nowDate) === '[object Date]' && !isNaN(p._nowDate.getTime());
  const nowArg = isValidNow ? p._nowDate : new Date();
  const currentYear = getCurrentJakartaYear(nowArg);
  const todayWib = getTodayJakartaDateString(nowArg);
  const forceRefresh = isForceRefreshFlag_(p);

  const user = token ? resolveActiveSessionUser(token) : null;
  const scopeKey = user ? 'auth' : 'public';
  const cacheKey = 'dashboard_summary:' + scopeKey + ':' + todayWib;

  if (!forceRefresh) {
    const cached = CacheManager_.getEntry(cacheKey);
    if (cached && cached.data && typeof cached.data === 'object') {
      const cachedResp = Object.assign({}, cached.data, {
        status: 'success',
        cacheInfo: {
          hit: true,
          engine: cached.engine || 'spreadsheet_app',
          syncedAt: cached.savedAt || formatIsoNow()
        }
      });
      return jsonResponse(cachedResp);
    }
  }

  const ss = getOperationalSpreadsheet();
  const suratRes = readSuratKeluarCached_(ss, currentYear, forceRefresh);
  const baRes = readBAJasaTerkaitCached_(ss, 'ALL', forceRefresh);

  const agendaSummary = user
    ? buildDashboardAgendaSummary(todayWib, currentYear, forceRefresh)
    : { todayItems: [], upcomingItems: [], allItems: [], availableTabs: [], totalToday: 0, totalUpcoming: 0, error: '' };
  const dspSummary = user
    ? buildDashboardDspSummary(forceRefresh)
    : {
      totalAcceptance: 0,
      totalAddendum: 0,
      totalDocuments: 0,
      sbuCount: 0,
      rbuCount: 0,
      totalBandaraDsp: 0,
      coveredBandaraDsp: 0,
      missingBandaraDsp: 0,
      coveragePercent: 0,
      totalMasterBandara: 0,
      coveredMasterBandara: 0,
      missingMasterBandara: 0,
      dspKpi: {
        totalBandaraDsp: 0,
        coveredBandaraDsp: 0,
        missingBandaraDsp: 0,
        coveragePercent: 0,
        error: ''
      },
      availableYears: [],
      dspBandarUdaraList: [],
      missingAirports: [],
      records: [],
      error: ''
    };

  const tarifSummary = user
    ? buildDashboardTarifSummary_(forceRefresh)
    : buildEmptyTarifSummary_();

  const syncedAt = formatIsoNow();
  const engineUsed = (suratRes.cacheInfo && suratRes.cacheInfo.engine === 'sheets_api') ||
    (baRes.cacheInfo && baRes.cacheInfo.engine === 'sheets_api') ||
    SheetsEngine_.getLastEngine() === 'sheets_api'
    ? 'sheets_api'
    : 'spreadsheet_app';

  const summaryPayload = {
    currentYear: currentYear,
    todayDateWib: todayWib,
    suratKeluarCurrentYear: suratRes.data,
    baAllYears: baRes.data,
    baAvailableYears: baRes.availableYears,
    agenda: agendaSummary,
    dsp: dspSummary,
    dspKpi: dspSummary.dspKpi,
    tarif: tarifSummary
  };

  const modCfg = getModuleConfig_('dashboard_summary');
  CacheManager_.set(cacheKey, summaryPayload, modCfg ? modCfg.ttlSeconds : 300, {
    moduleKey: 'dashboard_summary',
    engine: engineUsed,
    savedAt: syncedAt
  });

  return jsonResponse(Object.assign({ status: 'success' }, summaryPayload, {
    cacheInfo: {
      hit: false,
      engine: engineUsed,
      syncedAt: syncedAt
    }
  }));
}

function parseMinutesFromTimeStr(timeStr) {
  const m = String(timeStr || '').trim().match(/^(\d{1,2})[:.](\d{2})/);
  if (!m) return -1;
  const hh = parseInt(m[1], 10);
  const mm = parseInt(m[2], 10);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return -1;
  return hh * 60 + mm;
}

function buildAgendaNotificationsForUser(user, nowDateArg) {
  const out = [];
  if (!user || !user.nip) return out;
  const isValidArg = nowDateArg && Object.prototype.toString.call(nowDateArg) === '[object Date]' && !isNaN(nowDateArg.getTime());
  const nowDate = isValidArg ? nowDateArg : new Date();
  const nowMs = nowDate.getTime();
  const wib = getJakartaDateParts(nowDate);
  const todayWib = wib.dateStr;
  const last14DaysMs = 14 * 24 * 60 * 60 * 1000;

  // 1. AGENDA_ASSIGNED dari tab Notifikasi Agenda di DB_Auth_Subdit5 (via SheetsEngine_ tanpa cache bersama)
  try {
    const notifRead = readAuthTabValuesFast_(SHEET_AGENDA_NOTIF, 'I', ensureAgendaNotifSheet, false);
    const allNotifRows = Array.isArray(notifRead.values) ? notifRead.values : [];
    if (allNotifRows.length >= 2) {
      const rows = allNotifRows.slice(1);
      for (let i = rows.length - 1; i >= 0; i--) {
        const r = rows[i] || [];
        const notifId = String(r[0] || '').trim();
        const tsVal = r[1] instanceof Date ? formatJakartaTimestamp(r[1]) : String(r[1] || '').trim();
        const agendaId = String(r[2] || '').trim();
        const targetNip = normalizeNipString(r[3]);
        const evDate = formatDspDateCell(r[7]);
        const evTime = String(r[8] || '').trim();
        if (!notifId || targetNip !== user.nip) continue;

        const tsMs = parseJakartaTimestampMs(tsVal);
        const within14Days = tsMs > 0 && (nowMs - tsMs) <= last14DaysMs;
        const isUpcomingOrToday = evDate && todayWib && evDate >= todayWib;
        if (!within14Days && !isUpcomingOrToday) continue;

        out.push({
          id: 'agenda-assigned-' + notifId,
          type: 'AGENDA_ASSIGNED',
          title: String(r[5] || 'Penugasan Agenda Kegiatan Baru').trim(),
          message: String(r[6] || '').trim(),
          timestamp: tsVal,
          actionRequired: false,
          statusLabel: 'Agenda Baru',
          targetMenu: 'agenda',
          meta: {
            agendaId: agendaId,
            eventDate: evDate,
            eventTime: evTime,
            tabName: AGENDA_DEFAULT_TAB
          }
        });
      }
    }
  } catch (err) {
    Logger.log('Peringatan baca Notifikasi Agenda: ' + err.toString());
  }

  // 2 & 3. AGENDA_0800 & AGENDA_1H dari tab Agenda flat (memanfaatkan SheetsEngine_ / cache Agenda)
  try {
    const agendaId = resolveSpreadsheetIdForModule_('agenda');
    const candidateTabs = [];
    const currentYearTab = 'Agenda ' + wib.yearStr;
    candidateTabs.push(currentYearTab);
    if (candidateTabs.indexOf(AGENDA_DEFAULT_TAB) === -1) {
      candidateTabs.push(AGENDA_DEFAULT_TAB);
    }

    const tabsDataMap = {};
    const missingTabs = [];
    for (let t = 0; t < candidateTabs.length; t++) {
      const tabName = candidateTabs[t];
      const cachedTab = CacheManager_.getEntry('agenda:tab:' + tabName);
      if (cachedTab && cachedTab.data && Array.isArray(cachedTab.data.data) && !cachedTab.data.isReadOnlyArchive) {
        tabsDataMap[tabName] = cachedTab.data.data;
      } else {
        missingTabs.push(tabName);
      }
    }

    if (missingTabs.length > 0 && agendaId) {
      const titleRes = SheetsEngine_.listSheetTitlesDetailed(agendaId);
      const existingTitles = Array.isArray(titleRes.titles) ? titleRes.titles : [];
      const toFetch = missingTabs.filter(function (nm) {
        return existingTitles.indexOf(nm) !== -1;
      });
      if (toFetch.length > 0) {
        const batchRes = SheetsEngine_.batchReadTabsDetailed(agendaId, toFetch);
        const rawMap = batchRes.data || {};
        for (let t = 0; t < toFetch.length; t++) {
          const tabName = toFetch[t];
          const rawVals = rawMap[tabName] || [];
          if (isAgendaValuesFlatFormat_(rawVals)) {
            tabsDataMap[tabName] = parseFlatAgendaValues_(rawVals, tabName);
          }
        }
      }
    }

    const seenAgendaIds = {};
    for (let t = 0; t < candidateTabs.length; t++) {
      const tabName = candidateTabs[t];
      const items = Array.isArray(tabsDataMap[tabName]) ? tabsDataMap[tabName] : [];
      for (let i = 0; i < items.length; i++) {
        const ag = items[i];
        if (!ag.agendaId || seenAgendaIds[ag.agendaId]) continue;
        if (ag.tanggal !== todayWib) continue;
        if (!ag.pesertaNips || ag.pesertaNips.indexOf(user.nip) === -1) continue;
        seenAgendaIds[ag.agendaId] = true;

        // Pemicu 2: AGENDA_0800 (setiap pukul >= 08:00 WIB pada hari H)
        if (wib.totalMinutes >= 8 * 60) {
          out.push({
            id: 'agenda-0800-' + ag.agendaId + '-' + user.nip,
            type: 'AGENDA_0800',
            title: 'Pengingat Agenda Hari Ini (08.00 WIB)',
            message: ag.acara + ' — pukul ' + ag.jamMulai + ' WIB' + (ag.tempat ? ' di ' + ag.tempat : '') + '.',
            timestamp: todayWib + ' 08:00:00',
            actionRequired: false,
            statusLabel: 'Hari Ini 08.00 WIB',
            targetMenu: 'agenda',
            meta: {
              agendaId: ag.agendaId,
              eventDate: ag.tanggal,
              eventTime: ag.jamMulai,
              tempat: ag.tempat,
              linkRapat: ag.linkRapat,
              tabName: tabName
            }
          });
        }

        // Pemicu 3: AGENDA_1H (H-1 jam hingga +15 menit toleransi catch-up)
        const startMins = parseMinutesFromTimeStr(ag.jamMulai);
        if (startMins >= 0) {
          const diffMinutes = startMins - wib.totalMinutes;
          if (diffMinutes <= 60 && diffMinutes >= -15) {
            const locSuffix = ag.tempat
              ? ' di ' + ag.tempat
              : (ag.linkRapat ? ' (tautan rapat tersedia)' : '');
            out.push({
              id: 'agenda-1h-' + ag.agendaId + '-' + user.nip,
              type: 'AGENDA_1H',
              title: 'Agenda Dimulai Kurang dari 1 Jam',
              message: ag.acara + ' dimulai pukul ' + ag.jamMulai + ' WIB' + locSuffix + '.',
              timestamp: wib.fullTs,
              actionRequired: true,
              statusLabel: 'Segera Dimulai',
              targetMenu: 'agenda',
              meta: {
                agendaId: ag.agendaId,
                eventDate: ag.tanggal,
                eventTime: ag.jamMulai,
                diffMinutes: diffMinutes,
                tempat: ag.tempat,
                linkRapat: ag.linkRapat,
                tabName: tabName
              }
            });
          }
        }
      }
    }
  } catch (err) {
    Logger.log('Peringatan evaluasi pengingat Agenda 08:00 / H-1 jam: ' + err.toString());
  }

  return out;
}

/**
 * Helper internal Pusat Notifikasi (In-App + Browser Notification):
 * HANYA mengembalikan notifikasi Approval Tarif BUBU & 3 pemicu Agenda Kegiatan (tanpa Berkas Pending).
 */
function buildNotificationsPayloadForUser_(user, token, nowDateArg) {
  const isValidNowParam = nowDateArg && Object.prototype.toString.call(nowDateArg) === '[object Date]' && !isNaN(nowDateArg.getTime());
  const nowDate = isValidNowParam ? nowDateArg : new Date();
  const notifications = [];
  const nowMs = nowDate.getTime();
  const last24hMs = 24 * 60 * 60 * 1000;
  const isApprover = isBubuApproverNip(user.nip);

  // Baca DB_Auth_Subdit5 secara real-time via SheetsEngine_ (tanpa cache bersama, memo per-request)
  const { requests } = readAllBubuAccessRequestsFast_();

  if (isApprover) {
    const pendingReqs = requests.filter(function (r) {
      if (r.status !== 'PENDING') return false;
      return r.expiresAtMs === 0 || nowMs <= r.expiresAtMs;
    });
    pendingReqs.sort(function (a, b) {
      return parseJakartaTimestampMs(b.timestamp) - parseJakartaTimestampMs(a.timestamp);
    });
    pendingReqs.forEach(function (r) {
      notifications.push({
        id: 'BUBU-REQ-' + r.requestId,
        type: 'BUBU_ACCESS_REQUEST',
        title: 'Permintaan Akses Tarif BUBU',
        message: r.nama + ' (' + r.nip + ') meminta akses tab Tarif Jasa Kebandarudaraan (BUBU).',
        timestamp: r.timestamp,
        actionRequired: true,
        statusLabel: 'Menunggu Persetujuan',
        targetMenu: 'tarif-bubu',
        meta: {
          canProcess: true,
          requestId: r.requestId,
          requesterNip: r.nip,
          requesterName: r.nama,
          expiresAt: r.expiresAt
        }
      });
    });

    const processedRecent = requests.filter(function (r) {
      if (r.status !== 'APPROVED' && r.status !== 'REJECTED') return false;
      const procMs = parseJakartaTimestampMs(r.processedAt || r.timestamp);
      return procMs > 0 && (nowMs - procMs) <= last24hMs;
    });
    processedRecent.sort(function (a, b) {
      return parseJakartaTimestampMs(b.processedAt || b.timestamp) - parseJakartaTimestampMs(a.processedAt || a.timestamp);
    });
    processedRecent.slice(0, 15).forEach(function (r) {
      notifications.push({
        id: 'BUBU-PROC-' + r.requestId,
        type: 'BUBU_ACCESS_PROCESSED',
        title: 'Permintaan Akses Tarif BUBU',
        message: r.nama + ' (' + r.nip + ') - permintaan akses tab Tarif BUBU telah ditindaklanjuti.',
        timestamp: r.processedAt || r.timestamp,
        actionRequired: false,
        statusLabel: 'Sudah diproses oleh Admin',
        targetMenu: 'tarif-bubu',
        meta: {
          canProcess: false,
          requestId: r.requestId,
          decision: r.status,
          requesterNip: r.nip,
          requesterName: r.nama,
          expiresAt: r.expiresAt
        }
      });
    });
  }

  // Status persetujuan BUBU untuk USER berdasarkan NIP dalam 24 jam terakhir (tidak dibatasi SessionTokenHash)
  const bubuAccess = evaluateBubuAccessForUser(user, token, { _nowDate: nowDate });
  if (user.role === 'USER' && !isApprover) {
    const userRecentDecisions = requests.filter(function (r) {
      if (r.nip !== user.nip) return false;
      if (r.status !== 'APPROVED' && r.status !== 'REJECTED') return false;
      const refMs = parseJakartaTimestampMs(r.processedAt || r.timestamp);
      if (refMs <= 0 || (nowMs - refMs) > last24hMs) return false;
      if (r.status === 'APPROVED' && r.expiresAtMs > 0 && nowMs > r.expiresAtMs) return false;
      return true;
    });
    if (userRecentDecisions.length > 0) {
      userRecentDecisions.sort(function (a, b) {
        return parseJakartaTimestampMs(b.processedAt || b.timestamp) - parseJakartaTimestampMs(a.processedAt || a.timestamp);
      });
      const latestReq = userRecentDecisions[0];
      if (latestReq.status === 'APPROVED') {
        notifications.push({
          id: 'BUBU-USER-APPROVED-' + latestReq.requestId,
          type: 'BUBU_ACCESS_APPROVED',
          title: 'Akses Tarif BUBU Disetujui',
          message: latestReq.expiresAt
            ? 'Permintaan akses Anda ke tab Tarif Jasa Kebandarudaraan (BUBU) telah disetujui Admin dan berlaku hingga ' + latestReq.expiresAt + ' WIB.'
            : 'Permintaan akses Anda ke tab Tarif Jasa Kebandarudaraan (BUBU) telah disetujui Admin selama 24 jam sejak permintaan.',
          timestamp: latestReq.processedAt || latestReq.timestamp,
          actionRequired: false,
          statusLabel: 'Disetujui',
          targetMenu: 'tarif-bubu',
          meta: {
            requestId: latestReq.requestId,
            decision: 'APPROVED',
            hasAccess: true,
            expiresAt: latestReq.expiresAt
          }
        });
      } else if (latestReq.status === 'REJECTED') {
        notifications.push({
          id: 'BUBU-USER-REJECTED-' + latestReq.requestId,
          type: 'BUBU_ACCESS_REJECTED',
          title: 'Akses Tarif BUBU Ditolak',
          message: 'Permintaan akses Anda ke tab Tarif Jasa Kebandarudaraan (BUBU) ditolak Admin. Anda dapat mengajukan ulang bila diperlukan.',
          timestamp: latestReq.processedAt || latestReq.timestamp,
          actionRequired: false,
          statusLabel: 'Ditolak',
          targetMenu: 'tarif-bubu',
          meta: {
            requestId: latestReq.requestId,
            decision: 'REJECTED',
            hasAccess: false,
            expiresAt: latestReq.expiresAt
          }
        });
      }
    }
  }

  // 3 Pemicu Notifikasi Pengingat Agenda (AGENDA_1H, AGENDA_0800, AGENDA_ASSIGNED)
  const agendaNotifs = buildAgendaNotificationsForUser(user, nowDate);
  const priorityOrder = {
    BUBU_ACCESS_REQUEST: 1,
    AGENDA_1H: 2,
    AGENDA_0800: 3,
    AGENDA_ASSIGNED: 4,
    BUBU_ACCESS_APPROVED: 5,
    BUBU_ACCESS_REJECTED: 6,
    BUBU_ACCESS_PROCESSED: 7
  };
  agendaNotifs.forEach(function (an) {
    notifications.push(an);
  });
  notifications.sort(function (a, b) {
    const pa = priorityOrder[a.type] || 99;
    const pb = priorityOrder[b.type] || 99;
    if (pa !== pb) return pa - pb;
    return parseJakartaTimestampMs(b.timestamp) - parseJakartaTimestampMs(a.timestamp);
  });

  const unreadCount = notifications.filter(function (n) {
    return (
      n.actionRequired ||
      n.type === 'BUBU_ACCESS_APPROVED' ||
      n.type === 'BUBU_ACCESS_REJECTED' ||
      n.type === 'AGENDA_ASSIGNED' ||
      n.type === 'AGENDA_0800' ||
      n.type === 'AGENDA_1H'
    );
  }).length;

  return {
    unreadCount: unreadCount,
    isBubuApprover: isApprover,
    bubuAccess: bubuAccess,
    notifications: notifications
  };
}

function handleGetNotificationsRequest(token, params) {
  batchPreloadAuthTabsForRequest_([SHEET_MASTER_USER, SHEET_BUBU_ACCESS, SHEET_AGENDA_NOTIF]);
  const user = resolveActiveSessionUser(token);
  if (!user) {
    return jsonResponse({
      status: 'error',
      code: 401,
      message: 'Sesi tidak valid atau telah berakhir. Silakan masuk kembali.'
    });
  }

  const p = params || {};
  const isValidNowParam = p._nowDate && Object.prototype.toString.call(p._nowDate) === '[object Date]' && !isNaN(p._nowDate.getTime());
  const nowDate = isValidNowParam ? p._nowDate : new Date();
  const payload = buildNotificationsPayloadForUser_(user, token, nowDate);

  return jsonResponse({
    status: 'success',
    unreadCount: payload.unreadCount,
    isBubuApprover: payload.isBubuApprover,
    bubuAccess: payload.bubuAccess,
    notifications: payload.notifications
  });
}

/**
 * Helper ringan menghitung ringkasan KPI & daftar ringkas Berkas Pending tanpa mengirim
 * array penuh Surat Keluar maupun BA Jasa Terkait ke client saat bootstrap awal.
 */
function computeLightweightOperationalStats_(suratRows, baRows, currentYear) {
  const cleanSurat = (Array.isArray(suratRows) ? suratRows : []).filter(function (r) {
    return r && r[0] !== 'No.' && r[0] !== 'No';
  });
  let lengkapSurat = 0;
  let pendingSurat = 0;
  let draftSurat = 0;
  const pendingItems = [];

  for (let i = 0; i < cleanSurat.length; i++) {
    const r = cleanSurat[i];
    const hasNd = Boolean(String(r[7] || '').trim());
    const hasSurat = Boolean(String(r[8] || '').trim() || String(r[9] || '').trim() || String(r[10] || '').trim());
    if (hasNd && hasSurat) {
      lengkapSurat++;
    } else if (hasNd && !hasSurat) {
      pendingSurat++;
      if (pendingItems.length < 30) {
        pendingItems.push({
          type: 'surat',
          noUrut: r[0] || '',
          tanggal: String(r[1] || '').trim(),
          nomor: String(r[2] || '').trim(),
          perihal: String(r[3] || '').trim(),
          kepada: String(r[5] || '').trim(),
          konseptor: String(r[6] || '').trim(),
          status: 'pending',
          missingLabel: 'Belum Upload Surat',
          year: String(currentYear || DEFAULT_YEAR),
          rowNumber: Number(r[11] || 0)
        });
      }
    } else if (!hasNd && hasSurat) {
      pendingSurat++;
      if (pendingItems.length < 30) {
        pendingItems.push({
          type: 'surat',
          noUrut: r[0] || '',
          tanggal: String(r[1] || '').trim(),
          nomor: String(r[2] || '').trim(),
          perihal: String(r[3] || '').trim(),
          kepada: String(r[5] || '').trim(),
          konseptor: String(r[6] || '').trim(),
          status: 'pending-nd',
          missingLabel: 'Belum Upload ND Kasubdit',
          year: String(currentYear || DEFAULT_YEAR),
          rowNumber: Number(r[11] || 0)
        });
      }
    } else {
      draftSurat++;
      if (pendingItems.length < 30) {
        pendingItems.push({
          type: 'surat',
          noUrut: r[0] || '',
          tanggal: String(r[1] || '').trim(),
          nomor: String(r[2] || '').trim(),
          perihal: String(r[3] || '').trim(),
          kepada: String(r[5] || '').trim(),
          konseptor: String(r[6] || '').trim(),
          status: 'draft',
          missingLabel: 'Draft (Belum Upload Berkas)',
          year: String(currentYear || DEFAULT_YEAR),
          rowNumber: Number(r[11] || 0)
        });
      }
    }
  }

  const validBa = (Array.isArray(baRows) ? baRows : []).filter(function (r) {
    return r && r[0] !== 'No.' && r[0] !== 'No' && (r[2] || r[3] || r[4]);
  });
  let lengkapBA = 0;
  let belumBA = 0;
  const ptSet = {};
  const bandaraSet = {};

  for (let i = 0; i < validBa.length; i++) {
    const r = validBa[i];
    const hasDoc = Boolean(String(r[5] || '').trim());
    if (hasDoc) {
      lengkapBA++;
    } else {
      belumBA++;
      if (pendingItems.length < 40) {
        pendingItems.push({
          type: 'ba',
          noUrut: r[0] || '',
          tanggal: String(r[1] || '').trim(),
          nomor: String(r[2] || '').trim(),
          pt: String(r[3] || '').trim(),
          bandara: String(r[4] || '').trim(),
          pic: String(r[6] || '').trim(),
          status: 'belum',
          missingLabel: 'Belum Upload BA',
          year: String(r[8] || currentYear || DEFAULT_YEAR),
          rowNumber: Number(r[7] || 0)
        });
      }
    }
    const ptKey = String(r[3] || '').trim().toLowerCase();
    const bdrKey = String(r[4] || '').trim().toLowerCase();
    if (ptKey) ptSet[ptKey] = true;
    if (bdrKey) bandaraSet[bdrKey] = true;
  }

  const totalSurat = cleanSurat.length;
  const totalBA = validBa.length;
  return {
    suratStats: {
      totalSurat: totalSurat,
      lengkapSurat: lengkapSurat,
      pendingSurat: pendingSurat,
      draftSurat: draftSurat,
      pctSurat: totalSurat > 0 ? Math.round((lengkapSurat / totalSurat) * 100) : 0
    },
    baStats: {
      totalBA: totalBA,
      lengkapBA: lengkapBA,
      belumBA: belumBA,
      pctBA: totalBA > 0 ? Math.round((lengkapBA / totalBA) * 100) : 0,
      uniquePT: Object.keys(ptSet).length,
      uniqueBandara: Object.keys(bandaraSet).length
    },
    pendingSummary: {
      totalPending: pendingSurat + draftSurat + belumBA,
      totalPendingSurat: pendingSurat + draftSurat,
      totalPendingBa: belumBA,
      items: pendingItems
    }
  };
}

function buildNavMetaForRole_(roleUpper) {
  const role = String(roleUpper || 'USER').trim().toUpperCase();
  const isOwner = role === 'OWNER';
  const isAdmin = role === 'ADMIN';
  const menus = [
    { id: 'dashboard', label: 'Dashboard', group: 'Utama', active: true },
    { id: 'surat-keluar', label: 'Surat Keluar', group: 'Persuratan', active: true },
    { id: 'agenda-kegiatan', label: 'Agenda Kegiatan', group: 'Operasional', active: true },
    { id: 'tarif-bubu', label: 'Tarif Jasa Kebandarudaraan - BUBU', group: 'Tarif', active: true },
    { id: 'tarif-blu', label: 'Tarif Jasa Kebandarudaraan - BLU', group: 'Tarif', active: true },
    { id: 'tarif-upbu', label: 'Tarif Jasa Kebandarudaraan - UPBU', group: 'Tarif', active: true },
    { id: 'dsp-penerimaan', label: 'DSP - Lembar Penerimaan', group: 'DSP', active: true },
    { id: 'dsp-amandemen', label: 'DSP - Amandemen', group: 'DSP', active: true },
    { id: 'dsp-asistensi', label: 'DSP - Berita Acara Asistensi (Bimtek)', group: 'DSP', active: true },
    { id: 'ba-jaster', label: 'Jasa Terkait - BA Verifikasi Lapangan', group: 'Jasa Terkait', active: true },
    { id: 'peta-bandara', label: 'Peta Sebaran Bandar Udara', group: 'Geospasial', active: true },
    { id: 'pending', label: 'Berkas Pending', group: 'Operasional', active: true },
    { id: 'laporan-jaster', label: 'Laporan Rekapitulasi Jaster', group: 'Laporan', active: true },
    { id: 'laporan-dsp', label: 'Laporan Dokumen Standar Pelayanan', group: 'Laporan', active: true }
  ];
  if (isOwner || isAdmin) {
    menus.push({ id: 'log-aktivitas', label: 'Log Aktivitas', group: 'Sistem', active: true });
  }
  if (isOwner) {
    menus.push({ id: 'manajemen-pegawai', label: 'Manajemen Pegawai', group: 'Sistem', active: true });
  }
  return menus;
}

/**
 * ENDPOINT BOOTSTRAP TUNGGAL (`getBootstrap`):
 * Memangkas redirect 302 awal menjadi 1 panggilan jaringan tunggal untuk perangkat/akun baru.
 * Mengembalikan payload RAMPING (tanpa array baris mentah Tarif, DSP, BA Asistensi, maupun seluruh riwayat Surat Keluar).
 */
function handleGetBootstrapRequest(token, params) {
  const startedAt = Date.now();
  const p = params || {};
  const isValidNow = p._nowDate && Object.prototype.toString.call(p._nowDate) === '[object Date]' && !isNaN(p._nowDate.getTime());
  const nowDate = isValidNow ? p._nowDate : new Date();
  const currentYear = getCurrentJakartaYear(nowDate);
  const todayWib = getTodayJakartaDateString(nowDate);
  const forceRefresh = isForceRefreshFlag_(p);

  // 1x batchGet ke DB_Auth_Subdit5 (tanpa cache bersama, memo per-request saja)
  batchPreloadAuthTabsForRequest_([SHEET_MASTER_USER, SHEET_BUBU_ACCESS, SHEET_AGENDA_NOTIF]);
  const user = resolveActiveSessionUser(token);
  if (!user) {
    return jsonResponse({
      success: false,
      status: 'error',
      code: 401,
      message: 'Sesi tidak valid atau telah berakhir. Silakan masuk kembali.'
    });
  }

  const roleUpper = String(user.role || 'USER').trim().toUpperCase();
  const isPrivileged = roleUpper === 'OWNER' || roleUpper === 'ADMIN';
  const notifPayload = buildNotificationsPayloadForUser_(user, token, nowDate);
  const bubuEval = notifPayload.bubuAccess || evaluateBubuAccessForUser(user, token, { _nowDate: nowDate });

  const authState = {
    user: {
      nip: user.nip,
      nama: user.nama,
      pangkat: user.pangkat,
      role: user.role,
      status: user.status
    },
    isBubuApprover: Boolean(notifPayload.isBubuApprover),
    canEditTarif: isPrivileged,
    bubuAccess: {
      allowed: Boolean(bubuEval.hasAccess),
      hasAccess: Boolean(bubuEval.hasAccess),
      accessStatus: String(bubuEval.accessStatus || 'NONE').toUpperCase(),
      bypass: String(bubuEval.accessStatus || '').toUpperCase() === 'BYPASS',
      requestId: String(bubuEval.requestId || ''),
      requestedAt: String(bubuEval.requestedAt || ''),
      expiresAt: String(bubuEval.expiresAt || ''),
      remainingSeconds: Number(bubuEval.remainingSeconds || 0),
      pendingRequest: String(bubuEval.accessStatus || '').toUpperCase() === 'PENDING',
      processedLabel: String(bubuEval.processedLabel || '')
    }
  };

  // Baca ringkasan Dashboard (memanfaatkan cache server 6 jam bila tersedia & !forceRefresh)
  const cacheHits = {
    dashboard: false,
    suratKeluar: false,
    baJaster: false,
    dsp: false,
    agenda: false,
    tarif: false
  };

  let lightDash = null;
  let agendaPreview = null;
  let engineUsed = 'spreadsheet_app';
  let syncedAt = formatIsoNow();

  const bootDashCacheKey = 'dashboard_summary:bootstrap_light:' + todayWib;
  if (!forceRefresh) {
    const cachedLight = CacheManager_.getEntry(bootDashCacheKey);
    if (cachedLight && cachedLight.data && cachedLight.data.dashboardSummary && cachedLight.data.agendaPreview) {
      lightDash = cachedLight.data.dashboardSummary;
      agendaPreview = cachedLight.data.agendaPreview;
      engineUsed = cachedLight.engine || 'spreadsheet_app';
      syncedAt = cachedLight.savedAt || syncedAt;
      cacheHits.dashboard = true;
    }
  }

  if (!lightDash) {
    const ss = getOperationalSpreadsheet();
    const suratRes = readSuratKeluarCached_(ss, currentYear, forceRefresh);
    const baRes = readBAJasaTerkaitCached_(ss, 'ALL', forceRefresh);
    const agendaSummary = buildDashboardAgendaSummary(todayWib, currentYear, forceRefresh);
    const dspSummary = buildDashboardDspSummary(forceRefresh);
    const tarifSummary = buildDashboardTarifSummary_(forceRefresh);

    cacheHits.suratKeluar = Boolean(suratRes.cacheInfo && suratRes.cacheInfo.hit);
    cacheHits.baJaster = Boolean(baRes.cacheInfo && baRes.cacheInfo.hit);
    cacheHits.agenda = Boolean(agendaSummary && agendaSummary._cacheHit);
    cacheHits.dsp = Boolean(CacheManager_.getEntry('dsp:bundle'));
    cacheHits.tarif = Boolean(CacheManager_.getEntry('tarif:bundle'));

    const opStats = computeLightweightOperationalStats_(suratRes.data, baRes.data, currentYear);

    lightDash = {
      currentYear: currentYear,
      todayDateWib: todayWib,
      suratStats: opStats.suratStats,
      baStats: Object.assign({}, opStats.baStats, {
        availableYears: Array.isArray(baRes.availableYears) ? baRes.availableYears : []
      }),
      pendingSummary: opStats.pendingSummary,
      dsp: {
        totalAcceptance: Number(dspSummary.totalAcceptance || 0),
        totalAddendum: Number(dspSummary.totalAddendum || 0),
        totalDocuments: Number(dspSummary.totalDocuments || 0),
        sbuCount: Number(dspSummary.sbuCount || 0),
        rbuCount: Number(dspSummary.rbuCount || 0),
        totalBandaraDsp: Number(dspSummary.totalBandaraDsp || 0),
        coveredBandaraDsp: Number(dspSummary.coveredBandaraDsp || 0),
        missingBandaraDsp: Number(dspSummary.missingBandaraDsp || 0),
        coveragePercent: Number(dspSummary.coveragePercent || 0),
        availableYears: Array.isArray(dspSummary.availableYears) ? dspSummary.availableYears : [],
        error: String(dspSummary.error || '')
      },
      dspKpi: dspSummary.dspKpi || {
        totalBandaraDsp: Number(dspSummary.totalBandaraDsp || 0),
        coveredBandaraDsp: Number(dspSummary.coveredBandaraDsp || 0),
        missingBandaraDsp: Number(dspSummary.missingBandaraDsp || 0),
        coveragePercent: Number(dspSummary.coveragePercent || 0),
        error: String(dspSummary.error || '')
      },
      tarif: tarifSummary
    };

    agendaPreview = {
      todayDateWib: todayWib,
      todayItems: Array.isArray(agendaSummary.todayItems) ? agendaSummary.todayItems.slice(0, 20) : [],
      upcomingItems: Array.isArray(agendaSummary.upcomingItems) ? agendaSummary.upcomingItems.slice(0, 20) : [],
      availableTabs: Array.isArray(agendaSummary.availableTabs) ? agendaSummary.availableTabs : [],
      totalToday: Number(agendaSummary.totalToday || 0),
      totalUpcoming: Number(agendaSummary.totalUpcoming || 0),
      error: String(agendaSummary.error || '')
    };

    engineUsed = (suratRes.cacheInfo && suratRes.cacheInfo.engine === 'sheets_api') ||
      (baRes.cacheInfo && baRes.cacheInfo.engine === 'sheets_api') ||
      (agendaSummary && agendaSummary._engine === 'sheets_api') ||
      SheetsEngine_.getLastEngine() === 'sheets_api'
      ? 'sheets_api'
      : 'spreadsheet_app';

    const modCfg = getModuleConfig_('dashboard_summary');
    CacheManager_.set(bootDashCacheKey, {
      dashboardSummary: lightDash,
      agendaPreview: agendaPreview
    }, modCfg ? (modCfg.cacheTtl || modCfg.ttlSeconds) : 21600, {
      moduleKey: 'dashboard_summary',
      engine: engineUsed,
      savedAt: syncedAt
    });
  }

  const navMeta = buildNavMetaForRole_(roleUpper);
  const authEngine = getLastAuthEngineUsed_();

  return jsonResponse({
    success: true,
    status: 'success',
    authState: authState,
    dashboardSummary: lightDash,
    agendaPreview: agendaPreview,
    notifications: {
      unreadCount: notifPayload.unreadCount,
      isBubuApprover: notifPayload.isBubuApprover,
      bubuAccess: notifPayload.bubuAccess,
      items: notifPayload.notifications
    },
    navMeta: navMeta,
    searchDirectory: navMeta,
    meta: {
      syncedAt: syncedAt,
      durationMs: Date.now() - startedAt,
      engine: engineUsed,
      authEngine: authEngine,
      cacheHits: cacheHits
    }
  });
}

/**
 * ENDPOINT PENCARIAN GLOBAL SERVER (`globalSearch`):
 * Mencari lintas seluruh modul memakai cache server 6 jam (warmAllCaches) tanpa memaksa
 * download tabel mentah di client saat login. RBAC & izin Tarif BUBU 24 jam dicek real-time.
 */
function handleGlobalSearchRequest(token, params) {
  const startedAt = Date.now();
  batchPreloadAuthTabsForRequest_([SHEET_MASTER_USER, SHEET_BUBU_ACCESS]);
  const user = resolveActiveSessionUser(token);
  if (!user) {
    return jsonResponse({
      success: false,
      status: 'error',
      code: 401,
      message: 'Sesi tidak valid atau telah berakhir. Silakan masuk kembali.'
    });
  }

  const p = params || {};
  const rawQuery = String(p.query || p.q || '').trim();
  const qLower = rawQuery.toLowerCase();
  const limitRaw = parseInt(String(p.limit || '5'), 10);
  const limit = (!isNaN(limitRaw) && limitRaw > 0) ? Math.min(limitRaw, 10) : 5;

  const roleUpper = String(user.role || 'USER').trim().toUpperCase();
  const bubuEval = evaluateBubuAccessForUser(user, token);
  const bubuAllowed = Boolean(bubuEval && bubuEval.hasAccess);

  if (qLower.length < 2) {
    return jsonResponse({
      success: true,
      status: 'success',
      query: rawQuery,
      limit: limit,
      groups: [],
      totalMatches: 0,
      meta: {
        durationMs: Date.now() - startedAt,
        authEngine: getLastAuthEngineUsed_(),
        bubuAllowed: bubuAllowed
      }
    });
  }

  const matchesText = function (parts) {
    return parts.join(' ').toLowerCase().indexOf(qLower) !== -1;
  };

  const groups = [];
  let totalMatches = 0;

  // 1. Menu & Sub-Menu (terfilter RBAC ketat: USER tidak melihat Log Aktivitas / Manajemen Pegawai)
  const menuMatches = buildNavMetaForRole_(roleUpper)
    .filter(function (m) { return matchesText([m.label, m.group, m.id]); })
    .slice(0, limit)
    .map(function (m) {
      return {
        id: 'menu:' + m.id,
        title: m.label,
        subtitle: m.group,
        badge: 'Menu',
        targetView: m.id,
        queryText: ''
      };
    });
  if (menuMatches.length > 0) {
    groups.push({ key: 'menu', label: 'Menu & Navigasi', items: menuMatches });
    totalMatches += menuMatches.length;
  }

  const ss = getOperationalSpreadsheet();
  const currentYear = getCurrentJakartaYear();
  const todayWib = getTodayJakartaDateString();

  // 2. Surat Keluar (dari cache server, baca jika cache miss)
  let suratRows = [];
  try {
    const suratRes = readSuratKeluarCached_(ss, currentYear, false);
    suratRows = Array.isArray(suratRes.data) ? suratRes.data : [];
    const suratMatches = [];
    for (let i = 0; i < suratRows.length && suratMatches.length < limit; i++) {
      const r = suratRows[i];
      if (!r || r[0] === 'No.' || r[0] === 'No') continue;
      if (matchesText([r[2], r[3], r[4], r[5], r[6], r[1]])) {
        suratMatches.push({
          id: 'surat:' + (r[11] || i),
          title: String(r[2] || 'Tanpa Nomor').trim(),
          subtitle: String(r[3] || '-').trim().slice(0, 120),
          meta: [r[5] ? 'Kepada: ' + String(r[5]).trim() : '', r[6] ? 'Konseptor: ' + String(r[6]).trim() : ''].filter(Boolean).join(' · '),
          badge: 'Surat Keluar',
          targetView: 'surat-keluar',
          queryText: String(r[2] || r[3] || '').trim()
        });
      }
    }
    if (suratMatches.length > 0) {
      groups.push({ key: 'surat_keluar', label: 'Surat Keluar (' + currentYear + ')', items: suratMatches });
      totalMatches += suratMatches.length;
    }
  } catch (e) {
    // Abaikan modul gagal agar pencarian lain tetap berjalan
  }

  // 3. Agenda Kegiatan
  try {
    const agendaSummary = buildDashboardAgendaSummary(todayWib, currentYear, false);
    const agPool = (agendaSummary.todayItems || []).concat(agendaSummary.upcomingItems || [], agendaSummary.allItems || []);
    const seenAg = {};
    const agMatches = [];
    for (let i = 0; i < agPool.length && agMatches.length < limit; i++) {
      const ag = agPool[i];
      if (!ag) continue;
      const agKey = String(ag.agendaId || (ag.tabName + ':' + ag.rowNumber));
      if (seenAg[agKey]) continue;
      seenAg[agKey] = true;
      if (matchesText([ag.acara, ag.tempat, ag.tanggal, ag.pesertaText, ag.keterangan])) {
        agMatches.push({
          id: 'agenda:' + agKey,
          title: String(ag.acara || 'Agenda Kegiatan').trim(),
          subtitle: [ag.tanggal || '', ag.jamMulai ? ag.jamMulai + ' WIB' : '', ag.tempat || ''].filter(Boolean).join(' · '),
          badge: 'Agenda',
          targetView: 'agenda-kegiatan',
          queryText: String(ag.acara || '').trim()
        });
      }
    }
    if (agMatches.length > 0) {
      groups.push({ key: 'agenda', label: 'Agenda Kegiatan', items: agMatches });
      totalMatches += agMatches.length;
    }
  } catch (e) {
    // Abaikan
  }

  // 4. Dokumen Standar Pelayanan (DSP: Lembar Penerimaan & Amandemen)
  try {
    const dspLoaded = readDspBundleCached_(false);
    const bundle = dspLoaded && dspLoaded.bundle ? dspLoaded.bundle : {};
    const dspAll = (bundle.allAcceptanceRows || []).concat(bundle.allAddendumRows || []);
    const dspMatches = [];
    for (let i = 0; i < dspAll.length && dspMatches.length < limit; i++) {
      const rec = dspAll[i];
      if (!rec) continue;
      if (matchesText([rec.bandarUdara, rec.nomorLembar, rec.nomorDsp, rec.wilker, rec.pic, rec.year])) {
        const isAdd = String(rec.category || '').toUpperCase() === 'ADDENDUM';
        dspMatches.push({
          id: 'dsp:' + (rec.recordKey || i),
          title: String(rec.bandarUdara || rec.nomorLembar || '-').trim(),
          subtitle: [rec.nomorLembar || '', rec.nomorDsp || '', rec.wilker || ''].filter(Boolean).join(' · '),
          badge: isAdd ? 'DSP Amandemen' : 'DSP Penerimaan',
          targetView: isAdd ? 'dsp-amandemen' : 'dsp-penerimaan',
          queryText: String(rec.bandarUdara || rec.nomorLembar || '').trim()
        });
      }
    }
    if (dspMatches.length > 0) {
      groups.push({ key: 'dsp', label: 'Dokumen Standar Pelayanan (DSP)', items: dspMatches });
      totalMatches += dspMatches.length;
    }
  } catch (e) {
    // Abaikan
  }

  // 5. BA Asistensi DSP (Bimtek)
  try {
    const baDspLoaded = readBaAsistensiDspBundleCached_(false);
    if (baDspLoaded && !baDspLoaded.unconfigured && baDspLoaded.bundle) {
      const allAsistensi = Array.isArray(baDspLoaded.bundle.allItems) ? baDspLoaded.bundle.allItems : [];
      const baDspMatches = [];
      for (let i = 0; i < allAsistensi.length && baDspMatches.length < limit; i++) {
        const it = allAsistensi[i];
        if (!it) continue;
        if (matchesText([it.nomorBimtek, it.bandarUdara, it.kodeIata, it.tim, it.keterangan, it.year])) {
          baDspMatches.push({
            id: 'ba_asistensi:' + (it.rowIndex || i) + ':' + (it.year || ''),
            title: String(it.nomorBimtek || it.bandarUdara || '-').trim(),
            subtitle: [it.bandarUdara || '', it.kodeIata ? '(' + it.kodeIata + ')' : '', it.tanggalDisplay || it.tanggal || ''].filter(Boolean).join(' · '),
            badge: 'BA Asistensi DSP',
            targetView: 'dsp-asistensi',
            queryText: String(it.bandarUdara || it.nomorBimtek || '').trim()
          });
        }
      }
      if (baDspMatches.length > 0) {
        groups.push({ key: 'ba_asistensi_dsp', label: 'BA Asistensi DSP (Bimtek)', items: baDspMatches });
        totalMatches += baDspMatches.length;
      }
    }
  } catch (e) {
    // Abaikan
  }

  // 6. BA Verifikasi Lapangan Jasa Terkait
  let baRows = [];
  try {
    const baRes = readBAJasaTerkaitCached_(ss, 'ALL', false);
    baRows = Array.isArray(baRes.data) ? baRes.data : [];
    const baMatches = [];
    for (let i = 0; i < baRows.length && baMatches.length < limit; i++) {
      const r = baRows[i];
      if (!r || r[0] === 'No.' || r[0] === 'No') continue;
      if (matchesText([r[2], r[3], r[4], r[6], r[1]])) {
        baMatches.push({
          id: 'ba_jaster:' + (r[7] || i) + ':' + (r[8] || ''),
          title: String(r[2] || 'BA Jasa Terkait').trim(),
          subtitle: [r[3] || '', r[4] || '', r[1] || ''].filter(Boolean).join(' · '),
          badge: 'BA Jasa Terkait',
          targetView: 'ba-jaster',
          queryText: String(r[2] || r[3] || '').trim()
        });
      }
    }
    if (baMatches.length > 0) {
      groups.push({ key: 'ba_jaster', label: 'BA Verifikasi Lapangan Jasa Terkait', items: baMatches });
      totalMatches += baMatches.length;
    }
  } catch (e) {
    // Abaikan
  }

  // 7. Berkas Pending (dari Surat Keluar + BA Jasa Terkait)
  try {
    const opStats = computeLightweightOperationalStats_(suratRows, baRows, currentYear);
    const pendingMatches = (opStats.pendingSummary.items || [])
      .filter(function (it) {
        return matchesText([it.nomor, it.perihal, it.pt, it.bandara, it.kepada, it.missingLabel]);
      })
      .slice(0, limit)
      .map(function (it, idx) {
        return {
          id: 'pending:' + it.type + ':' + (it.rowNumber || idx),
          title: String(it.nomor || it.pt || 'Berkas Pending').trim(),
          subtitle: [it.perihal || it.pt || '', it.missingLabel || ''].filter(Boolean).join(' · '),
          badge: 'Berkas Pending',
          targetView: 'pending',
          queryText: String(it.nomor || '').trim()
        };
      });
    if (pendingMatches.length > 0) {
      groups.push({ key: 'berkas_pending', label: 'Berkas Pending', items: pendingMatches });
      totalMatches += pendingMatches.length;
    }
  } catch (e) {
    // Abaikan
  }

  // 8. Tarif Jasa Kebandarudaraan (STRICT RBAC: BUBU hanya muncul bila bubuAllowed === true)
  try {
    const tarifLoaded = readTarifBundleCached_(false);
    if (tarifLoaded && !tarifLoaded.unconfigured && tarifLoaded.bundle && Array.isArray(tarifLoaded.bundle.items)) {
      const tarifItems = tarifLoaded.bundle.items;
      const tarifMatches = [];
      for (let i = 0; i < tarifItems.length && tarifMatches.length < limit; i++) {
        const it = tarifItems[i];
        if (!it || !it.isRateRow) continue;
        // Blokir total kategori BUBU bagi USER tanpa izin 24 jam aktif
        if (it.category === 'BUBU' && !bubuAllowed) continue;
        if (matchesText([it.bandarUdara, it.parentBandara, it.jasaKebandarudaraan, it.dasarPenetapan, it.tarifDomestik, it.tarifInternasional, it.keterangan, it.entityLabel])) {
          const targetRoute = it.category === 'BLU' ? 'tarif-blu' : (it.category === 'UPBU' ? 'tarif-upbu' : 'tarif-bubu');
          tarifMatches.push({
            id: 'tarif:' + it.id,
            title: String(it.parentBandara && it.parentBandara !== it.bandarUdara ? (it.parentBandara + ' - ' + it.bandarUdara) : (it.bandarUdara || it.entityLabel)).trim(),
            subtitle: [it.jasaKebandarudaraan || '', it.tarifDomestik ? 'Dom: ' + it.tarifDomestik : '', it.tarifInternasional ? 'Int: ' + it.tarifInternasional : ''].filter(Boolean).join(' · '),
            badge: 'Tarif ' + it.category,
            targetView: targetRoute,
            queryText: String(it.bandarUdara || it.jasaKebandarudaraan || '').trim()
          });
        }
      }
      if (tarifMatches.length > 0) {
        groups.push({ key: 'tarif', label: 'Tarif Jasa Kebandarudaraan', items: tarifMatches });
        totalMatches += tarifMatches.length;
      }
    }
  } catch (e) {
    // Abaikan
  }

  return jsonResponse({
    success: true,
    status: 'success',
    query: rawQuery,
    limit: limit,
    groups: groups,
    totalMatches: totalMatches,
    meta: {
      durationMs: Date.now() - startedAt,
      authEngine: getLastAuthEngineUsed_(),
      bubuAllowed: bubuAllowed
    }
  });
}

/**
 * CACHE WARMER OTOMATIS (`warmAllCaches`):
 * Memanaskan cache server 6 jam secara berurutan pada jam kerja WIB (Senin-Jumat, 06:00-19:59)
 * agar perangkat baru / akun baru langsung mendapat cache hit cepat.
 * Data DB_Auth_Subdit5 TIDAK PERNAH dihangatkan ke CacheManager_ bersama.
 */
function warmAllCaches(ignoreSchedule, options) {
  const startedAt = Date.now();
  const opts = options && typeof options === 'object' ? options : {};
  const isValidNow = opts._nowDate && Object.prototype.toString.call(opts._nowDate) === '[object Date]' && !isNaN(opts._nowDate.getTime());
  const now = isValidNow ? opts._nowDate : new Date();
  const isIgnore = ignoreSchedule === true || String(ignoreSchedule || '').toLowerCase() === 'true';

  if (!isIgnore) {
    let dayNum = 0;
    let hourNum = -1;
    try {
      if (typeof Utilities !== 'undefined' && typeof Utilities.formatDate === 'function') {
        dayNum = parseInt(Utilities.formatDate(now, 'Asia/Jakarta', 'u'), 10);
        hourNum = parseInt(Utilities.formatDate(now, 'Asia/Jakarta', 'HH'), 10);
      }
    } catch (e) {
      dayNum = 0;
    }
    if (!dayNum) {
      const jkt = new Date(now.getTime() + 7 * 60 * 60 * 1000);
      const jsDay = jkt.getUTCDay(); // 0=Sun..6=Sat
      dayNum = jsDay === 0 ? 7 : jsDay;
      hourNum = jkt.getUTCHours();
    }
    // Hanya Senin (1) s.d. Jumat (5), jam 06 s.d. 19 WIB
    if (dayNum < 1 || dayNum > 5 || hourNum < 6 || hourNum > 19) {
      const skippedRes = {
        status: 'skipped',
        reason: 'outside_working_hours',
        wibDay: dayNum,
        wibHour: hourNum,
        durationMs: Date.now() - startedAt
      };
      Logger.log('[warmAllCaches] Dilewati (di luar jam kerja WIB): ' + JSON.stringify(skippedRes));
      return skippedRes;
    }
  }

  const lock = LockService.getScriptLock();
  const acquired = lock.tryLock(1000);
  if (!acquired) {
    const busyRes = {
      status: 'skipped',
      reason: 'lock_busy',
      durationMs: Date.now() - startedAt
    };
    Logger.log('[warmAllCaches] Dilewati (lock sedang digunakan): ' + JSON.stringify(busyRes));
    return busyRes;
  }

  const warmedModules = [];
  const failedModules = [];
  const sleepBrief = function () {
    try {
      if (typeof Utilities !== 'undefined' && typeof Utilities.sleep === 'function') {
        Utilities.sleep(150);
      }
    } catch (e) {
      // Abaikan
    }
  };

  try {
    const opSs = getOperationalSpreadsheet();
    const currentYear = getCurrentJakartaYear(now);
    const todayWib = getTodayJakartaDateString(now);

    const steps = [
      {
        key: 'master_bandara',
        run: function () {
          getMasterBandaraListWithMeta_(opSs, true);
        }
      },
      {
        key: 'surat_keluar',
        run: function () {
          readSuratKeluarCached_(opSs, currentYear, true);
        }
      },
      {
        key: 'agenda',
        run: function () {
          buildDashboardAgendaSummary(todayWib, currentYear, true);
        }
      },
      {
        key: 'dsp',
        run: function () {
          readDspBundleCached_(true);
          getDspBandaraList_(true);
        }
      },
      {
        key: 'ba_jaster',
        run: function () {
          readBAJasaTerkaitCached_(opSs, 'ALL', true);
        }
      },
      {
        key: 'ba_asistensi_dsp',
        run: function () {
          const res = readBaAsistensiDspBundleCached_(true);
          if (res && res.unconfigured) return 'unconfigured';
        }
      },
      {
        key: 'tarif',
        run: function () {
          // Cache internal server saja; akses BUBU 24 jam tetap dicek real-time pada getTarifData & globalSearch
          const res = readTarifBundleCached_(true);
          if (res && res.unconfigured) return 'unconfigured';
        }
      },
      {
        key: 'dashboard_summary',
        run: function () {
          // Dibangun paling akhir dari cache modul di atas (forceRefresh: false)
          const suratRes = readSuratKeluarCached_(opSs, currentYear, false);
          const baRes = readBAJasaTerkaitCached_(opSs, 'ALL', false);
          const agendaSummary = buildDashboardAgendaSummary(todayWib, currentYear, false);
          const dspSummary = buildDashboardDspSummary(false);
          const tarifSummary = buildDashboardTarifSummary_(false);
          const syncedAt = formatIsoNow();
          const engineNow = SheetsEngine_.getLastEngine();
          const modCfg = getModuleConfig_('dashboard_summary');
          const ttl = modCfg ? (modCfg.cacheTtl || modCfg.ttlSeconds) : 21600;

          // Simpan cache ringkasan penuh (untuk getDashboardSummary) & cache ringan (untuk getBootstrap)
          CacheManager_.set('dashboard_summary:auth:' + todayWib, {
            currentYear: currentYear,
            todayDateWib: todayWib,
            suratKeluarCurrentYear: suratRes.data,
            baAllYears: baRes.data,
            baAvailableYears: baRes.availableYears,
            agenda: agendaSummary,
            dsp: dspSummary,
            dspKpi: dspSummary.dspKpi,
            tarif: tarifSummary
          }, ttl, { moduleKey: 'dashboard_summary', engine: engineNow, savedAt: syncedAt });

          const opStats = computeLightweightOperationalStats_(suratRes.data, baRes.data, currentYear);
          CacheManager_.set('dashboard_summary:bootstrap_light:' + todayWib, {
            dashboardSummary: {
              currentYear: currentYear,
              todayDateWib: todayWib,
              suratStats: opStats.suratStats,
              baStats: Object.assign({}, opStats.baStats, {
                availableYears: Array.isArray(baRes.availableYears) ? baRes.availableYears : []
              }),
              pendingSummary: opStats.pendingSummary,
              dsp: {
                totalAcceptance: Number(dspSummary.totalAcceptance || 0),
                totalAddendum: Number(dspSummary.totalAddendum || 0),
                totalDocuments: Number(dspSummary.totalDocuments || 0),
                sbuCount: Number(dspSummary.sbuCount || 0),
                rbuCount: Number(dspSummary.rbuCount || 0),
                totalBandaraDsp: Number(dspSummary.totalBandaraDsp || 0),
                coveredBandaraDsp: Number(dspSummary.coveredBandaraDsp || 0),
                missingBandaraDsp: Number(dspSummary.missingBandaraDsp || 0),
                coveragePercent: Number(dspSummary.coveragePercent || 0),
                availableYears: Array.isArray(dspSummary.availableYears) ? dspSummary.availableYears : [],
                error: String(dspSummary.error || '')
              },
              dspKpi: dspSummary.dspKpi,
              tarif: tarifSummary
            },
            agendaPreview: {
              todayDateWib: todayWib,
              todayItems: Array.isArray(agendaSummary.todayItems) ? agendaSummary.todayItems.slice(0, 20) : [],
              upcomingItems: Array.isArray(agendaSummary.upcomingItems) ? agendaSummary.upcomingItems.slice(0, 20) : [],
              availableTabs: Array.isArray(agendaSummary.availableTabs) ? agendaSummary.availableTabs : [],
              totalToday: Number(agendaSummary.totalToday || 0),
              totalUpcoming: Number(agendaSummary.totalUpcoming || 0),
              error: String(agendaSummary.error || '')
            }
          }, ttl, { moduleKey: 'dashboard_summary', engine: engineNow, savedAt: syncedAt });
        }
      }
    ];

    for (let i = 0; i < steps.length; i++) {
      const step = steps[i];
      try {
        step.run();
        warmedModules.push(step.key);
      } catch (modErr) {
        failedModules.push({
          module: step.key,
          error: modErr && modErr.message ? modErr.message : String(modErr)
        });
      }
      if (i < steps.length - 1) {
        sleepBrief();
      }
    }

    const report = {
      status: failedModules.length === 0 ? 'success' : 'partial',
      engine: SheetsEngine_.getLastEngine(),
      warmedModules: warmedModules,
      failedModules: failedModules,
      durationMs: Date.now() - startedAt
    };
    const logMsg = '[warmAllCaches] ' + JSON.stringify(report);
    Logger.log(logMsg);
    if (typeof console !== 'undefined' && typeof console.log === 'function') {
      console.log(logMsg);
    }
    return report;
  } finally {
    try {
      lock.releaseLock();
    } catch (relErr) {
      // Abaikan
    }
  }
}

/**
 * Fungsi sekali klik dari editor Apps Script untuk memasang trigger pemanasan cache
 * otomatis setiap 15 menit (hanya aktif Senin-Jumat 06:00-19:59 WIB) dan langsung
 * menjalankan pemanasan awal 1 kali.
 */
function setupCacheWarmerTrigger(runWarmNow) {
  let removed = 0;
  if (typeof ScriptApp !== 'undefined' && typeof ScriptApp.getProjectTriggers === 'function') {
    const existing = ScriptApp.getProjectTriggers() || [];
    for (let i = 0; i < existing.length; i++) {
      const trig = existing[i];
      if (trig && typeof trig.getHandlerFunction === 'function' && trig.getHandlerFunction() === 'warmAllCaches') {
        ScriptApp.deleteTrigger(trig);
        removed++;
      }
    }
    ScriptApp.newTrigger('warmAllCaches').timeBased().everyMinutes(15).create();
  }
  const warmResult = runWarmNow === false ? null : warmAllCaches(true);
  const out = {
    status: 'success',
    removedOldTriggers: removed,
    intervalMinutes: 15,
    warmResult: warmResult
  };
  Logger.log('[setupCacheWarmerTrigger] ' + JSON.stringify(out));
  return out;
}

/**
 * Utilitas untuk menghapus seluruh trigger terjadwal warmAllCaches.
 */
function removeCacheWarmerTrigger() {
  let removed = 0;
  if (typeof ScriptApp !== 'undefined' && typeof ScriptApp.getProjectTriggers === 'function') {
    const existing = ScriptApp.getProjectTriggers() || [];
    for (let i = 0; i < existing.length; i++) {
      const trig = existing[i];
      if (trig && typeof trig.getHandlerFunction === 'function' && trig.getHandlerFunction() === 'warmAllCaches') {
        ScriptApp.deleteTrigger(trig);
        removed++;
      }
    }
  }
  const out = { status: 'success', removedCount: removed };
  Logger.log('[removeCacheWarmerTrigger] ' + JSON.stringify(out));
  return out;
}

/**
 * Endpoint GET: Mengambil data Surat Keluar 2026, BA DOC Jasa Terkait 2026, Master Bandara,
 * Verifikasi Sesi, Log Aktivitas, Akses Tarif BUBU, dan Pusat Notifikasi
 */
function doGet(e) {
  const action = e && e.parameter ? e.parameter.action : '';
  resetRequestMemo_();

  try {
    if (action === 'getBootstrap') {
      const token = e && e.parameter ? e.parameter.token : '';
      return handleGetBootstrapRequest(token, e ? e.parameter : {});
    }

    if (action === 'globalSearch') {
      const token = e && e.parameter ? e.parameter.token : '';
      return handleGlobalSearchRequest(token, e ? e.parameter : {});
    }

    if (action === 'verifySession') {
      const token = e && e.parameter ? e.parameter.token : '';
      return handleVerifySessionRequest(token);
    }

    if (action === 'getUsers') {
      const token = e && e.parameter ? e.parameter.token : '';
      return handleGetUsersRequest(token);
    }

    if (action === 'getActivityLogs') {
      const token = e && e.parameter ? e.parameter.token : '';
      return handleGetActivityLogsRequest(token, e ? e.parameter : {});
    }

    if (action === 'checkBubuAccess') {
      const token = e && e.parameter ? e.parameter.token : '';
      return handleCheckBubuAccessRequest(token);
    }

    if (action === 'getTarifBubu') {
      const token = e && e.parameter ? e.parameter.token : '';
      const guard = requireBubuTabAccess(token);
      if (!guard.ok) return guard.response;
      return jsonResponse({
        status: 'success',
        accessStatus: guard.accessStatus,
        requestedAt: guard.requestedAt || '',
        expiresAt: guard.expiresAt || '',
        remainingSeconds: Number(guard.remainingSeconds || 0),
        data: []
      });
    }

    if (action === 'getTarifData') {
      const token = e && e.parameter ? e.parameter.token : '';
      return handleGetTarifDataRequest(token, e ? e.parameter : {});
    }

    if (action === 'getNotifications') {
      const token = e && e.parameter ? e.parameter.token : '';
      return handleGetNotificationsRequest(token, e ? e.parameter : {});
    }

    if (action === 'getDspData') {
      const token = e && e.parameter ? e.parameter.token : '';
      return handleGetDspDataRequest(token, e ? e.parameter : {});
    }

    if (action === 'getBaAsistensiDsp') {
      const token = e && e.parameter ? e.parameter.token : '';
      return handleGetBaAsistensiDspRequest(token, e ? e.parameter : {});
    }

    if (action === 'getAgendaList') {
      const token = e && e.parameter ? e.parameter.token : '';
      return handleGetAgendaListRequest(token, e ? e.parameter : {});
    }

    if (action === 'getActiveUsersForAgenda') {
      const token = e && e.parameter ? e.parameter.token : '';
      return handleGetActiveUsersForAgendaRequest(token);
    }

    if (action === 'getDashboardSummary') {
      const token = e && e.parameter ? e.parameter.token : '';
      return handleGetDashboardSummaryRequest(token, e ? e.parameter : {});
    }

    const ss = getOperationalSpreadsheet();
    const forceRefresh = isForceRefreshFlag_(e ? e.parameter : {});

    if (action === 'getSuratKeluar') {
      const rawYear = e && e.parameter ? String(e.parameter.year || '').trim() : '';
      const year = rawYear.toUpperCase() === 'CURRENT'
        ? getCurrentJakartaYear()
        : resolveYearParam(rawYear);
      const res = readSuratKeluarCached_(ss, year, forceRefresh);
      return jsonResponse({
        status: 'success',
        year: res.year,
        data: res.data,
        cacheInfo: res.cacheInfo
      });
    }

    if (action === 'getBAJasaTerkait' || action === 'getBaData') {
      const rawYear = e && e.parameter ? String(e.parameter.year || '').trim() : '';
      const res = readBAJasaTerkaitCached_(ss, rawYear, forceRefresh);
      return jsonResponse({
        status: 'success',
        year: res.year,
        availableYears: res.availableYears,
        data: res.data,
        cacheInfo: res.cacheInfo
      });
    }

    if (action === 'getMasterBandaraList' || action === 'getBandara') {
      const res = getMasterBandaraListWithMeta_(ss, forceRefresh);
      return jsonResponse({
        status: 'success',
        total: res.data.length,
        data: res.data,
        cacheInfo: res.cacheInfo
      });
    }

    if (action === 'getAllData') {
      const rawYear = e && e.parameter ? String(e.parameter.year || '').trim() : '';
      const year = rawYear.toUpperCase() === 'CURRENT'
        ? getCurrentJakartaYear()
        : resolveYearParam(rawYear);
      const suratRes = readSuratKeluarCached_(ss, year, forceRefresh);
      const baRes = readBAJasaTerkaitCached_(ss, year, forceRefresh);
      const masterRes = getMasterBandaraListWithMeta_(ss, forceRefresh);
      return jsonResponse({
        status: 'success',
        year: year,
        suratKeluar: suratRes.data,
        baJasaTerkait: baRes.data,
        baAvailableYears: baRes.availableYears,
        masterBandara: masterRes.data,
        cacheInfo: {
          hit: Boolean(suratRes.cacheInfo.hit && baRes.cacheInfo.hit && masterRes.cacheInfo.hit),
          engine: suratRes.cacheInfo.engine || baRes.cacheInfo.engine || 'spreadsheet_app',
          syncedAt: suratRes.cacheInfo.syncedAt || formatIsoNow()
        }
      });
    }

    if (action === 'getAirportProfiles') {
      const year = resolveYearParam(e.parameter.year);
      const masterList = getMasterBandaraList(ss);
      const profiles = {};
      const catalog = [];

      for (let i = 0; i < masterList.length; i++) {
        const m = masterList[i];
        const entry = {
          kode: m.kodeIata,
          kodeIata: m.kodeIata,
          nama: m.namaBandara,
          namaBandara: m.namaBandara,
          lat: m.latitude,
          lng: m.longitude,
          latitude: m.latitude,
          longitude: m.longitude,
          provinsi: m.provinsi,
          pengelola: m.pengelola,
          modules: {
            jasaTerkait: [],
            standarPelayanan: [],
            los: [],
            konsesi: []
          }
        };
        catalog.push(entry);
        if (m.kodeIata) profiles[m.kodeIata] = entry;
      }

      const baSheet = ss.getSheetByName(getYearlySheetName('ba', year));
      if (baSheet && baSheet.getLastRow() >= START_ROW_TRANSAKSI) {
        const lastRow = baSheet.getLastRow();
        const numRows = lastRow - START_ROW_TRANSAKSI + 1;
        const range = baSheet.getRange(START_ROW_TRANSAKSI, 1, numRows, BA_TOTAL_COLS);
        const vals = range.getValues();
        const richTexts = range.getRichTextValues();
        const formulas = range.getFormulas();
        const resolver = createSmartChipResolver([PARENT_FOLDER_BA_ID]);

        for (let i = 0; i < vals.length; i++) {
          const r = vals[i];
          const nomorBA = String(r[2] || '').trim();
          const namaPT = String(r[3] || '').trim();
          const rawBandara = String(r[4] || '').trim();
          if (!nomorBA && !namaPT && !rawBandara) continue;

          const codeMatch = nomorBA.match(/DOK-([A-Z0-9]{3,4})\//i) || nomorBA.match(/PBU-JASTER\/([A-Z0-9]{3,4})\//i);
          let targetKode = codeMatch ? codeMatch[1].toUpperCase() : '';
          if (!targetKode || !profiles[targetKode]) {
            const normTarget = normalizeAirportKey(rawBandara);
            const found = catalog.find((c) => {
              const normC = normalizeAirportKey(c.nama);
              return normTarget && normC && (normC === normTarget || normC.includes(normTarget) || normTarget.includes(normC));
            });
            if (found) targetKode = found.kode;
          }

          if (targetKode && profiles[targetKode]) {
            const docUrl = extractCellUrl(r[5], richTexts[i][5], formulas[i][5], resolver);
            profiles[targetKode].modules.jasaTerkait.push({
              noUrut: r[0] === '' ? i + 1 : r[0],
              tanggal: r[1] instanceof Date ? Utilities.formatDate(r[1], Session.getScriptTimeZone(), 'yyyy-MM-dd') : String(r[1] || ''),
              nomorBA: nomorBA,
              namaPT: namaPT,
              lokasiBandara: cleanNamaBandara(rawBandara),
              fileUrl: docUrl,
              picList: String(r[6] || ''),
              rowNumber: START_ROW_TRANSAKSI + i
            });
          }
        }
        resolver.flush();
      }

      return jsonResponse({ status: 'success', year: year, airportProfiles: profiles });
    }

    return jsonResponse({ status: 'error', message: 'Aksi GET tidak valid' });
  } catch (err) {
    return jsonResponse({ status: 'error', message: err.toString() });
  } finally {
    resetRequestMemo_();
  }
}

/**
 * Endpoint POST: Menangani mutasi data dan unggahan berkas Base64 dengan proteksi LockService
 */
function doPost(e) {
  let lock = null;
  let lockAcquired = false;
  resetRequestMemo_();
  try {
    lock = LockService.getScriptLock();
    lockAcquired = lock.tryLock(15000);
    if (!lockAcquired) {
      return jsonResponse({
        success: false,
        status: 'error',
        message: 'Server sedang sibuk memproses antrean penyimpanan lain. Silakan coba beberapa detik lagi.'
      });
    }
    __activeScriptLockDepth++;

    const rawBody = e && e.postData && typeof e.postData.contents === 'string'
      ? e.postData.contents.trim()
      : '';
    if (!rawBody) {
      return jsonResponse({
        success: false,
        status: 'error',
        code: 400,
        message: 'Body permintaan POST kosong atau tidak valid.'
      });
    }
    const payload = JSON.parse(rawBody);
    const action = String(payload && payload.action ? payload.action : '').trim();
    const token = String(payload && payload.token ? payload.token : '').trim();

    // ==================== AUTH & SESSION ENDPOINTS (ISOLATED AUTH SPREADSHEET) ====================
    if (action === 'login') {
      const nipInput = normalizeNipString(payload.nip);
      const passwordInput = String(payload.password === null || payload.password === undefined ? '' : payload.password);

      if (!nipInput || !passwordInput) {
        return jsonResponse({
          status: 'error',
          code: 400,
          message: 'NIP dan password wajib diisi.'
        });
      }

      // Rate limiting percobaan login per NIP (maksimal 5 gagal dalam 5 menit)
      if (getLoginFailCount(nipInput) >= AUTH_LOGIN_MAX_ATTEMPTS) {
        return jsonResponse({
          status: 'error',
          code: 429,
          message: 'Terlalu banyak percobaan gagal. Coba lagi dalam 5 menit.'
        });
      }

      const { users } = readAllMasterUsersFast_();
      const matched = users.find(function (u) {
        return u.nip === nipInput;
      });

      if (!matched || !verifyPasswordHash(passwordInput, matched.passwordHash)) {
        const failCount = incrementLoginFailCount(nipInput);
        if (failCount >= AUTH_LOGIN_MAX_ATTEMPTS) {
          return jsonResponse({
            status: 'error',
            code: 429,
            message: 'Terlalu banyak percobaan gagal. Coba lagi dalam 5 menit.'
          });
        }
        return jsonResponse({
          status: 'error',
          code: 401,
          message: 'NIP atau password tidak sesuai.'
        });
      }

      if (matched.status !== 'AKTIF') {
        return jsonResponse({
          status: 'error',
          code: 403,
          message: 'Akun Anda sedang nonaktif. Hubungi Owner Subdit 5.'
        });
      }

      clearLoginFailCount(nipInput);
      const newToken = Utilities.getUuid() + '-' + Utilities.getUuid() + '-' + Date.now();
      saveAuthSessionToCache(newToken, matched);

      return jsonResponse({
        status: 'success',
        token: newToken,
        user: {
          nip: matched.nip,
          nama: matched.nama,
          pangkat: matched.pangkat,
          role: matched.role,
          status: matched.status
        }
      });
    }

    if (action === 'verifySession') {
      return handleVerifySessionRequest(token);
    }

    if (action === 'logout') {
      // Logout hanya menghapus sesi auth di CacheService; tidak mengubah status akses Tarif BUBU (persisten 24 jam)
      deleteAuthSessionFromCache(token);
      return jsonResponse({
        status: 'success',
        message: 'Berhasil keluar dari sesi.'
      });
    }

    // ==================== BOOTSTRAP TUNGGAL, GLOBAL SEARCH, LOG AKTIVITAS, BUBU & NOTIFIKASI ====================
    if (action === 'getBootstrap') {
      return handleGetBootstrapRequest(token, payload);
    }

    if (action === 'globalSearch') {
      return handleGlobalSearchRequest(token, payload);
    }

    if (action === 'getDashboardSummary') {
      return handleGetDashboardSummaryRequest(token, payload);
    }

    if (action === 'getActivityLogs') {
      return handleGetActivityLogsRequest(token, payload);
    }

    if (action === 'checkBubuAccess') {
      return handleCheckBubuAccessRequest(token, payload);
    }

    if (action === 'requestBubuAccess') {
      return handleRequestBubuAccess(token, payload);
    }

    if (action === 'processBubuAccess') {
      return handleProcessBubuAccess(token, payload);
    }

    if (action === 'getTarifBubu') {
      const guard = requireBubuTabAccess(token, payload);
      if (!guard.ok) return guard.response;
      return jsonResponse({
        status: 'success',
        accessStatus: guard.accessStatus,
        requestedAt: guard.requestedAt || '',
        expiresAt: guard.expiresAt || '',
        remainingSeconds: Number(guard.remainingSeconds || 0),
        data: []
      });
    }

    if (action === 'getTarifData') {
      return handleGetTarifDataRequest(token, payload);
    }

    if (action === 'updateTarifItem') {
      return handleUpdateTarifItem(token, payload);
    }

    if (action === 'updateTarifBatch') {
      return handleUpdateTarifBatch(token, payload);
    }

    if (action === 'getNotifications') {
      return handleGetNotificationsRequest(token, payload);
    }

    // ==================== MODUL DSP (SPREADSHEET TERPISAH, FULL ACCESS USER/ADMIN/OWNER) ====================
    if (action === 'getDspData') {
      return handleGetDspDataRequest(token, payload);
    }

    if (action === 'createDspRecord') {
      return handleCreateDspRecord(token, payload);
    }

    if (action === 'updateDspRecord') {
      return handleUpdateDspRecord(token, payload);
    }

    if (action === 'uploadDspFile') {
      return jsonResponse({
        status: 'error',
        code: 410,
        message: 'Fitur unggah berkas pada modul DSP telah dinonaktifkan.'
      });
    }

    if (action === 'deleteDspRecord') {
      return handleDeleteDspRecord(token, payload);
    }

    // ==================== MODUL BA ASISTENSI DSP (BIMTEK — SPREADSHEET TERPISAH) ====================
    if (action === 'getBaAsistensiDsp') {
      return handleGetBaAsistensiDspRequest(token, payload);
    }

    if (action === 'createBaAsistensiDsp') {
      return handleCreateBaAsistensiDsp(token, payload);
    }

    if (action === 'updateBaAsistensiDsp') {
      return handleUpdateBaAsistensiDsp(token, payload);
    }

    if (action === 'deleteBaAsistensiDsp') {
      return handleDeleteBaAsistensiDsp(token, payload);
    }

    // ==================== MODUL AGENDA KEGIATAN (SPREADSHEET TERPISAH) ====================
    if (action === 'getAgendaList') {
      return handleGetAgendaListRequest(token, payload);
    }

    if (action === 'getActiveUsersForAgenda') {
      return handleGetActiveUsersForAgendaRequest(token);
    }

    if (action === 'createAgenda') {
      return handleCreateAgenda(token, payload);
    }

    if (action === 'updateAgenda') {
      return handleUpdateAgenda(token, payload);
    }

    if (action === 'deleteAgenda') {
      return handleDeleteAgenda(token, payload);
    }

    if (action === 'getMasterBandaraList' || action === 'getBandara') {
      const ssOp = getOperationalSpreadsheet();
      const res = getMasterBandaraListWithMeta_(ssOp, isForceRefreshFlag_(payload));
      return jsonResponse({
        status: 'success',
        total: res.data.length,
        data: res.data,
        cacheInfo: res.cacheInfo
      });
    }

    if (action === 'getSuratKeluar') {
      const ssOp = getOperationalSpreadsheet();
      const rawYear = String(payload.year || '').trim();
      const year = rawYear.toUpperCase() === 'CURRENT'
        ? getCurrentJakartaYear()
        : resolveYearParam(rawYear);
      const res = readSuratKeluarCached_(ssOp, year, isForceRefreshFlag_(payload));
      return jsonResponse({
        status: 'success',
        year: res.year,
        data: res.data,
        cacheInfo: res.cacheInfo
      });
    }

    if (action === 'getBAJasaTerkait' || action === 'getBaData') {
      const ssOp = getOperationalSpreadsheet();
      const rawYear = String(payload.year || '').trim();
      const res = readBAJasaTerkaitCached_(ssOp, rawYear, isForceRefreshFlag_(payload));
      return jsonResponse({
        status: 'success',
        year: res.year,
        availableYears: res.availableYears,
        data: res.data,
        cacheInfo: res.cacheInfo
      });
    }

    if (action === 'getAllData') {
      const ssOp = getOperationalSpreadsheet();
      const forceRefresh = isForceRefreshFlag_(payload);
      const rawYear = String(payload.year || '').trim();
      const year = rawYear.toUpperCase() === 'CURRENT'
        ? getCurrentJakartaYear()
        : resolveYearParam(rawYear);
      const suratRes = readSuratKeluarCached_(ssOp, year, forceRefresh);
      const baRes = readBAJasaTerkaitCached_(ssOp, year, forceRefresh);
      const masterRes = getMasterBandaraListWithMeta_(ssOp, forceRefresh);
      return jsonResponse({
        status: 'success',
        year: year,
        suratKeluar: suratRes.data,
        baJasaTerkait: baRes.data,
        baAvailableYears: baRes.availableYears,
        masterBandara: masterRes.data,
        cacheInfo: {
          hit: Boolean(suratRes.cacheInfo.hit && baRes.cacheInfo.hit && masterRes.cacheInfo.hit),
          engine: suratRes.cacheInfo.engine || baRes.cacheInfo.engine || 'spreadsheet_app',
          syncedAt: suratRes.cacheInfo.syncedAt || formatIsoNow()
        }
      });
    }

    if (action === 'changePassword') {
      const auth = requireAuthorizedRole(token, ['OWNER', 'ADMIN', 'USER']);
      if (!auth.ok) return auth.response;

      const oldPassword = String(payload.oldPassword === null || payload.oldPassword === undefined ? '' : payload.oldPassword);
      const newPassword = String(payload.newPassword === null || payload.newPassword === undefined ? '' : payload.newPassword);

      if (!oldPassword || !newPassword) {
        return jsonResponse({ status: 'error', code: 400, message: 'Password lama dan password baru wajib diisi.' });
      }
      if (newPassword.length < 6) {
        return jsonResponse({ status: 'error', code: 400, message: 'Password baru minimal terdiri dari 6 karakter.' });
      }

      if (!verifyPasswordHash(oldPassword, auth.user.passwordHash)) {
        return jsonResponse({ status: 'error', code: 400, message: 'Password lama tidak sesuai.' });
      }

      const sheet = ensureMasterUserSheet(getAuthSpreadsheet());
      const newHash = computePasswordHash(newPassword);
      const nowIso = formatIsoNow();
      sheet.getRange(auth.user.rowNumber, 5).setValue(newHash);
      sheet.getRange(auth.user.rowNumber, 7).setValue(nowIso);

      return jsonResponse({
        status: 'success',
        message: 'Password berhasil diperbarui.'
      });
    }

    // ==================== OWNER-ONLY USER MANAGEMENT ENDPOINTS (ISOLATED AUTH SPREADSHEET) ====================
    if (action === 'getUsers') {
      return handleGetUsersRequest(token);
    }

    if (action === 'saveUser') {
      const auth = requireAuthorizedRole(token, ['OWNER']);
      if (!auth.ok) return auth.response;

      const nama = String(payload.nama || '').trim();
      const nip = normalizeNipString(payload.nip);
      const pangkat = String(payload.pangkat || '').trim();
      const requestedRole = String(payload.role || 'USER').trim().toUpperCase();
      const rowNumber = parseInt(String(payload.rowNumber || ''), 10);

      if (!nama) {
        return jsonResponse({ status: 'error', code: 400, message: 'Nama pegawai wajib diisi.' });
      }
      if (nip && !/^\d{8,20}$/.test(nip)) {
        return jsonResponse({ status: 'error', code: 400, message: 'Format NIP harus berupa angka (8–20 digit).' });
      }

      const { sheet, users } = readAllMasterUsers(getAuthSpreadsheet());
      const nowIso = formatIsoNow();

      // Mode Edit jika rowNumber valid
      if (!isNaN(rowNumber) && rowNumber >= START_ROW_MASTER) {
        const existing = users.find(function (u) {
          return u.rowNumber === rowNumber;
        });
        if (!existing) {
          return jsonResponse({ status: 'error', code: 404, message: 'Data pegawai tidak ditemukan.' });
        }

        const isOwnerRow = existing.nip === OWNER_LOCKED_NIP;
        const finalNip = isOwnerRow ? OWNER_LOCKED_NIP : nip;

        if (finalNip) {
          const duplicate = users.find(function (u) {
            return u.nip === finalNip && u.rowNumber !== existing.rowNumber;
          });
          if (duplicate) {
            return jsonResponse({ status: 'error', code: 409, message: 'NIP tersebut sudah digunakan oleh pegawai lain.' });
          }
        }

        const finalRole = isOwnerRow ? 'OWNER' : (requestedRole === 'ADMIN' ? 'ADMIN' : (existing.role === 'ADMIN' && !payload.role ? 'ADMIN' : 'USER'));
        const finalStatus = isOwnerRow ? 'AKTIF' : (!finalNip ? 'NONAKTIF' : existing.status);

        const nipCell = sheet.getRange(existing.rowNumber, 1);
        if (typeof nipCell.setNumberFormat === 'function') {
          nipCell.setNumberFormat('@');
        }
        sheet.getRange(existing.rowNumber, 1, 1, 4).setValues([[finalNip, nama, pangkat, finalRole]]);
        sheet.getRange(existing.rowNumber, 6).setValue(finalStatus);
        sheet.getRange(existing.rowNumber, 7).setValue(nowIso);

        const diffParts = [];
        if (existing.nama !== nama) diffParts.push('Nama: ' + existing.nama + ' -> ' + nama);
        if (existing.nip !== finalNip) diffParts.push('NIP: ' + (existing.nip || '-') + ' -> ' + (finalNip || '-'));
        if (existing.pangkat !== pangkat) diffParts.push('Pangkat: ' + (existing.pangkat || '-') + ' -> ' + (pangkat || '-'));
        if (existing.role !== finalRole) diffParts.push('Role: ' + existing.role + ' -> ' + finalRole);
        if (existing.status !== finalStatus) diffParts.push('Status: ' + existing.status + ' -> ' + finalStatus);
        appendActivityLog(
          auth.user,
          'Manajemen Pegawai',
          'EDIT_USER',
          finalNip || nama,
          diffParts.length > 0 ? diffParts.join('; ') : 'Memperbarui profil pegawai ' + nama
        );

        return jsonResponse({
          status: 'success',
          message: `Data pegawai ${nama} berhasil diperbarui.`,
          user: {
            rowNumber: existing.rowNumber,
            nip: finalNip,
            nama: nama,
            pangkat: pangkat,
            role: finalRole,
            status: finalStatus,
            updatedAt: nowIso
          }
        });
      }

      // Mode Tambah Pegawai Baru
      if (nip) {
        const duplicateNew = users.find(function (u) {
          return u.nip === nip;
        });
        if (duplicateNew) {
          return jsonResponse({ status: 'error', code: 409, message: 'NIP tersebut sudah terdaftar pada Master User.' });
        }
      }

      const safeRole = requestedRole === 'ADMIN' ? 'ADMIN' : 'USER';
      const initialStatus = nip ? 'AKTIF' : 'NONAKTIF';
      const defaultHash = computePasswordHash(DEFAULT_USER_PASSWORD);
      const nextRow = findNextWriteRow(sheet, START_ROW_MASTER, [0, 1]);
      const nipCellNew = sheet.getRange(nextRow, 1);
      if (typeof nipCellNew.setNumberFormat === 'function') {
        nipCellNew.setNumberFormat('@');
      }
      sheet.getRange(nextRow, 1, 1, MASTER_USER_TOTAL_COLS).setValues([[
        nip,
        nama,
        pangkat,
        safeRole,
        defaultHash,
        initialStatus,
        nowIso
      ]]);

      appendActivityLog(
        auth.user,
        'Manajemen Pegawai',
        'TAMBAH_USER',
        nip || nama,
        'Menambahkan pegawai ' + nama + ' (Role: ' + safeRole + ', Status: ' + initialStatus + ')'
      );

      return jsonResponse({
        status: 'success',
        message: `Pegawai ${nama} berhasil ditambahkan.`,
        user: {
          rowNumber: nextRow,
          nip: nip,
          nama: nama,
          pangkat: pangkat,
          role: safeRole,
          status: initialStatus,
          updatedAt: nowIso
        }
      });
    }

    if (action === 'updateUserRole') {
      const auth = requireAuthorizedRole(token, ['OWNER']);
      if (!auth.ok) return auth.response;

      const targetNip = normalizeNipString(payload.nip || payload.targetNip);
      const rowNumber = parseInt(String(payload.rowNumber || payload.targetRowNumber || ''), 10);
      const nextRole = String(payload.role || payload.newRole || '').trim().toUpperCase();

      if (nextRole !== 'ADMIN' && nextRole !== 'USER') {
        return jsonResponse({ status: 'error', code: 400, message: 'Peran yang diizinkan hanya ADMIN atau USER.' });
      }

      const { sheet, users } = readAllMasterUsers(getAuthSpreadsheet());
      const target = users.find(function (u) {
        return (!isNaN(rowNumber) && u.rowNumber === rowNumber) || (targetNip && u.nip === targetNip);
      });

      if (!target) {
        return jsonResponse({ status: 'error', code: 404, message: 'Data pegawai tidak ditemukan.' });
      }
      if (target.nip === OWNER_LOCKED_NIP) {
        return jsonResponse({ status: 'error', code: 403, message: 'Peran akun OWNER terkunci dan tidak dapat diubah.' });
      }

      const nowIso = formatIsoNow();
      sheet.getRange(target.rowNumber, 4).setValue(nextRole);
      sheet.getRange(target.rowNumber, 7).setValue(nowIso);

      appendActivityLog(
        auth.user,
        'Manajemen Pegawai',
        'UBAH_ROLE',
        target.nip || target.nama,
        target.nama + ' — Role: ' + target.role + ' -> ' + nextRole
      );

      return jsonResponse({
        status: 'success',
        message: `Peran ${target.nama} berhasil diubah menjadi ${nextRole}.`,
        user: {
          rowNumber: target.rowNumber,
          nip: target.nip,
          nama: target.nama,
          pangkat: target.pangkat,
          role: nextRole,
          status: target.status,
          updatedAt: nowIso
        }
      });
    }

    if (action === 'toggleUserStatus') {
      const auth = requireAuthorizedRole(token, ['OWNER']);
      if (!auth.ok) return auth.response;

      const targetNip = normalizeNipString(payload.nip || payload.targetNip);
      const rowNumber = parseInt(String(payload.rowNumber || payload.targetRowNumber || ''), 10);
      const { sheet, users } = readAllMasterUsers(getAuthSpreadsheet());
      const target = users.find(function (u) {
        return (!isNaN(rowNumber) && u.rowNumber === rowNumber) || (targetNip && u.nip === targetNip);
      });

      if (!target) {
        return jsonResponse({ status: 'error', code: 404, message: 'Data pegawai tidak ditemukan.' });
      }
      if (target.nip === OWNER_LOCKED_NIP) {
        return jsonResponse({ status: 'error', code: 403, message: 'Status akun OWNER terkunci dan tidak dapat dinonaktifkan.' });
      }

      const requestedStatus = String(payload.status || '').trim().toUpperCase();
      const nextStatus = (requestedStatus === 'AKTIF' || requestedStatus === 'NONAKTIF')
        ? requestedStatus
        : (target.status === 'AKTIF' ? 'NONAKTIF' : 'AKTIF');

      if (nextStatus === 'AKTIF' && !target.nip) {
        return jsonResponse({ status: 'error', code: 400, message: 'Lengkapi NIP pegawai terlebih dahulu sebelum mengaktifkan akun.' });
      }

      const nowIso = formatIsoNow();
      sheet.getRange(target.rowNumber, 6).setValue(nextStatus);
      sheet.getRange(target.rowNumber, 7).setValue(nowIso);

      appendActivityLog(
        auth.user,
        'Manajemen Pegawai',
        'TOGGLE_STATUS',
        target.nip || target.nama,
        target.nama + ' — Status: ' + target.status + ' -> ' + nextStatus
      );

      return jsonResponse({
        status: 'success',
        message: `Status akun ${target.nama} berhasil diubah menjadi ${nextStatus}.`,
        user: {
          rowNumber: target.rowNumber,
          nip: target.nip,
          nama: target.nama,
          pangkat: target.pangkat,
          role: target.role,
          status: nextStatus,
          updatedAt: nowIso
        }
      });
    }

    if (action === 'resetUserPassword') {
      const auth = requireAuthorizedRole(token, ['OWNER']);
      if (!auth.ok) return auth.response;

      const targetNip = normalizeNipString(payload.nip || payload.targetNip);
      const rowNumber = parseInt(String(payload.rowNumber || payload.targetRowNumber || ''), 10);
      const { sheet, users } = readAllMasterUsers(getAuthSpreadsheet());
      const target = users.find(function (u) {
        return (!isNaN(rowNumber) && u.rowNumber === rowNumber) || (targetNip && u.nip === targetNip);
      });

      if (!target) {
        return jsonResponse({ status: 'error', code: 404, message: 'Data pegawai tidak ditemukan.' });
      }

      const defaultHash = computePasswordHash(DEFAULT_USER_PASSWORD);
      const nowIso = formatIsoNow();
      sheet.getRange(target.rowNumber, 5).setValue(defaultHash);
      sheet.getRange(target.rowNumber, 7).setValue(nowIso);
      if (target.nip) {
        clearLoginFailCount(target.nip);
      }

      appendActivityLog(
        auth.user,
        'Manajemen Pegawai',
        'RESET_PASSWORD',
        target.nip || target.nama,
        'Reset password akun ' + target.nama + ' ke password bawaan'
      );

      return jsonResponse({
        status: 'success',
        message: `Password akun ${target.nama} berhasil direset ke password bawaan.`
      });
    }

    // ==================== MUTASI BERKAS OPERASIONAL (VERIFIKASI ROLE GRANULAR VIA AUTH SS, TULIS KE OPERATIONAL SS) ====================
    let actorUser = null;
    if (
      action === 'addSuratKeluar' ||
      action === 'createSuratKeluar' ||
      action === 'updateSuratKeluar' ||
      action === 'addBAJasaTerkait' ||
      action === 'updateBAJasaTerkait' ||
      action === 'updateBandaraCoords'
    ) {
      const moduleMap = {
        addSuratKeluar: { mod: 'SURAT_KELUAR', act: 'CREATE' },
        createSuratKeluar: { mod: 'SURAT_KELUAR', act: 'CREATE' },
        updateSuratKeluar: { mod: 'SURAT_KELUAR', act: 'UPDATE' },
        addBAJasaTerkait: { mod: 'BA_JASA', act: 'CREATE' },
        updateBAJasaTerkait: { mod: 'BA_JASA', act: 'UPDATE' },
        updateBandaraCoords: { mod: 'MASTER_BANDARA', act: 'UPDATE' }
      };
      const meta = moduleMap[action];
      const writeAuth = requireModuleMutation(token, meta.mod, meta.act);
      if (!writeAuth.ok) return writeAuth.response;
      actorUser = writeAuth.user;
    }

    const ss = getOperationalSpreadsheet();

    // 1. Tambah Surat Keluar Multi-Tahun (A:K = 11 kolom, mulai Baris 5; auto-create tab tahun baru)
    if (action === 'addSuratKeluar' || action === 'createSuratKeluar') {
      const year = resolveYearParam(payload.year, payload.tanggal);
      const sheet = getOrCreateYearlySheet(ss, 'surat', year);
      const colMap = resolveSuratHeaderColumnsFromSheet_(sheet).colMap;

      const numbering = getNextNumbering(sheet, START_ROW_TRANSAKSI);
      const targetRow = findNextWriteRow(sheet, START_ROW_TRANSAKSI, [colMap.nomorSurat, colMap.perihal]);
      const tanggalObj = parseSafeDate(payload.tanggal);
      const nomorSurat = formatNomorSurat(numbering.nextDocSeq, tanggalObj);

      const perihal = String(payload.perihal || '').trim();
      const dari = String(payload.dari || 'Kasubdit 5').trim();
      const hasKepadaPayload = Object.prototype.hasOwnProperty.call(payload, 'kepada') && payload.kepada !== undefined && payload.kepada !== null;
      const kepada = hasKepadaPayload ? String(payload.kepada).trim() : 'Dir Bandara';
      const konseptor = String(payload.konseptor || '').trim();

      let linkND = '';
      let linkSuratDirektur = '';
      let linkSuratDirjen = '';
      let linkAccHukum = '';

      if (payload.fileNotaKasubdit) {
        linkND = saveBase64File(payload.fileNotaKasubdit, PARENT_FOLDER_ND_ID, `ND_${year}_${numbering.nextDocSeq}_${konseptor || 'Subdit5'}.pdf`);
      }
      if (payload.fileSuratDirektur) {
        linkSuratDirektur = saveBase64File(payload.fileSuratDirektur, PARENT_FOLDER_SURAT_ID, `SuratDir_${year}_${numbering.nextDocSeq}_${konseptor || 'Subdit5'}.pdf`);
      }
      if (payload.fileSuratDirjen) {
        linkSuratDirjen = saveBase64File(payload.fileSuratDirjen, PARENT_FOLDER_SURAT_ID, `SuratDirjen_${year}_${numbering.nextDocSeq}_${konseptor || 'Subdit5'}.pdf`);
      }
      if (payload.fileAccHukum) {
        linkAccHukum = saveBase64File(payload.fileAccHukum, PARENT_FOLDER_SURAT_ID, `AccHukum_${year}_${numbering.nextDocSeq}_${konseptor || 'Subdit5'}.pdf`);
      }

      const writeColCount = Math.max(
        SURAT_TOTAL_COLS,
        colMap.no + 1,
        colMap.tanggal + 1,
        colMap.nomorSurat + 1,
        colMap.perihal + 1,
        colMap.dari + 1,
        colMap.kepada >= 0 ? colMap.kepada + 1 : 0,
        colMap.konseptor + 1,
        colMap.linkND + 1,
        colMap.linkSurat + 1,
        colMap.linkDirjen + 1,
        colMap.linkHukum + 1
      );
      ensureSheetHasColumns_(sheet, writeColCount);
      const rowValues = new Array(writeColCount);
      for (let c = 0; c < writeColCount; c++) rowValues[c] = '';
      rowValues[colMap.no] = numbering.nextRowNo;
      rowValues[colMap.tanggal] = tanggalObj;
      rowValues[colMap.nomorSurat] = nomorSurat;
      rowValues[colMap.perihal] = perihal;
      rowValues[colMap.dari] = dari;
      if (colMap.kepada >= 0) rowValues[colMap.kepada] = kepada;
      rowValues[colMap.konseptor] = konseptor;
      rowValues[colMap.linkND] = linkND;
      rowValues[colMap.linkSurat] = linkSuratDirektur;
      rowValues[colMap.linkDirjen] = linkSuratDirjen;
      rowValues[colMap.linkHukum] = linkAccHukum;

      sheet.getRange(targetRow, 1, 1, writeColCount).setValues([rowValues]);
      sheet.getRange(targetRow, colMap.tanggal + 1).setNumberFormat('d mmmm yyyy');
      if (linkND || linkSuratDirektur || linkSuratDirjen || linkAccHukum) {
        invalidateDriveFileIndexCache();
      }
      CacheManager_.invalidateModule('surat_keluar');

      appendActivityLog(
        actorUser,
        'Surat Keluar',
        'TAMBAH',
        nomorSurat,
        'Tambah Surat Keluar ' + year + ' — Perihal: ' + (perihal || '-') + '; Kepada: ' + (kepada || '-') + '; Konseptor: ' + (konseptor || '-')
      );

      return jsonResponse({
        status: 'success',
        message: `Surat Keluar ${year} berhasil disimpan.`,
        year: year,
        nomorSurat: nomorSurat,
        kepada: kepada,
        rowNumber: targetRow,
        linkND: linkND,
        linkSurat: linkSuratDirektur,
        linkDirjen: linkSuratDirjen,
        linkHukum: linkAccHukum
      });
    }

    // 2. Pembaruan Surat Keluar Multi-Tahun (Edit Kepada & Upload Susulan — hanya menyentuh kolom yang dikirim)
    if (action === 'updateSuratKeluar') {
      const year = resolveYearParam(payload.year, payload.tanggal);
      const sheetName = getYearlySheetName('surat', year);
      const sheet = ss.getSheetByName(sheetName);
      if (!sheet) {
        return jsonResponse({ status: 'error', message: `Tab '${sheetName}' tidak ditemukan.` });
      }

      const targetRow = findTargetRowForUpdate(sheet, START_ROW_TRANSAKSI, payload.rowNumber, payload.nomorSurat, payload.noUrut);
      if (targetRow === -1) {
        return jsonResponse({ status: 'error', message: 'Surat tidak ditemukan pada lembar kerja.' });
      }

      const colMap = resolveSuratHeaderColumnsFromSheet_(sheet).colMap;
      const fileSuffix = String(payload.noUrut || targetRow).replace(/[^a-zA-Z0-9_-]/g, '');
      let linkND = '';
      let linkSurat = '';
      let linkDirjen = '';
      let linkHukum = '';
      let updatedKepada = null;

      const maxNeededCol = Math.max(
        colMap.kepada >= 0 ? colMap.kepada + 1 : 0,
        colMap.linkND + 1,
        colMap.linkSurat + 1,
        colMap.linkDirjen + 1,
        colMap.linkHukum + 1
      );
      ensureSheetHasColumns_(sheet, maxNeededCol);

      if (colMap.kepada >= 0 && Object.prototype.hasOwnProperty.call(payload, 'kepada') && payload.kepada !== undefined && payload.kepada !== null) {
        updatedKepada = String(payload.kepada).trim();
        sheet.getRange(targetRow, colMap.kepada + 1).setValue(updatedKepada);
      }

      const uploadedSlots = [];
      if (payload.fileNotaKasubdit) {
        linkND = saveBase64File(payload.fileNotaKasubdit, PARENT_FOLDER_ND_ID, `ND_${year}_${fileSuffix}_update.pdf`);
        if (linkND) {
          sheet.getRange(targetRow, colMap.linkND + 1).setValue(linkND);
          uploadedSlots.push('ND Kasubdit');
        }
      }
      if (payload.fileSuratDirektur) {
        linkSurat = saveBase64File(payload.fileSuratDirektur, PARENT_FOLDER_SURAT_ID, `SuratDir_${year}_${fileSuffix}_update.pdf`);
        if (linkSurat) {
          sheet.getRange(targetRow, colMap.linkSurat + 1).setValue(linkSurat);
          uploadedSlots.push('Surat Direktur');
        }
      }
      if (payload.fileSuratDirjen) {
        linkDirjen = saveBase64File(payload.fileSuratDirjen, PARENT_FOLDER_SURAT_ID, `SuratDirjen_${year}_${fileSuffix}_update.pdf`);
        if (linkDirjen) {
          sheet.getRange(targetRow, colMap.linkDirjen + 1).setValue(linkDirjen);
          uploadedSlots.push('Surat Dirjen');
        }
      }
      if (payload.fileAccHukum) {
        linkHukum = saveBase64File(payload.fileAccHukum, PARENT_FOLDER_SURAT_ID, `AccHukum_${year}_${fileSuffix}_update.pdf`);
        if (linkHukum) {
          sheet.getRange(targetRow, colMap.linkHukum + 1).setValue(linkHukum);
          uploadedSlots.push('Acc Hukum');
        }
      }
      if (linkND || linkSurat || linkDirjen || linkHukum) {
        invalidateDriveFileIndexCache();
      }
      CacheManager_.invalidateModule('surat_keluar');

      const summaryParts = [];
      if (updatedKepada !== null) {
        summaryParts.push('Kepada: ' + (updatedKepada || '-'));
      }
      if (uploadedSlots.length > 0) {
        summaryParts.push('Unggah berkas susulan: ' + uploadedSlots.join(', '));
      }
      appendActivityLog(
        actorUser,
        'Surat Keluar',
        uploadedSlots.length > 0 ? 'UPLOAD' : 'EDIT',
        String(payload.nomorSurat || ('Baris ' + targetRow)).trim(),
        summaryParts.length > 0
          ? 'Perbarui Surat Keluar (' + year + ') — ' + summaryParts.join('; ')
          : 'Memperbarui data Surat Keluar (' + year + ')'
      );

      return jsonResponse({
        status: 'success',
        message: 'Data Surat Keluar berhasil diperbarui.',
        year: year,
        nomorSurat: payload.nomorSurat,
        kepada: updatedKepada !== null ? updatedKepada : undefined,
        rowNumber: targetRow,
        linkND: linkND,
        linkSurat: linkSurat,
        linkDirjen: linkDirjen,
        linkHukum: linkHukum
      });
    }

    // 3. Tambah Berita Acara Multi-Tahun (BA DOC Jasa Terkait [Tahun]: A:G = 7 kolom, mulai Baris 5)
    if (action === 'addBAJasaTerkait') {
      const year = resolveYearParam(payload.year, payload.tanggal);
      const sheet = getOrCreateYearlySheet(ss, 'ba', year);

      const numbering = getNextNumbering(sheet, START_ROW_TRANSAKSI);
      const targetRow = findNextWriteRow(sheet, START_ROW_TRANSAKSI, [2, 3]);
      const tanggalObj = parseSafeDate(payload.tanggal);

      const kodeBandara = String(payload.kodeBandara || 'SUB').trim().toUpperCase();
      const lokasiBandara = cleanNamaBandara(payload.lokasiBandara || kodeBandara);
      const namaPT = String(payload.namaPT || '').trim();
      const picFormatted = formatPicList(payload.picList);

      if (payload.isManualBandara) {
        saveNewMasterBandara(
          ss,
          kodeBandara,
          payload.namaBandaraBaru || lokasiBandara,
          payload.lat,
          payload.lng,
          payload.provinsi
        );
      }

      const nomorBA = formatNomorBA(numbering.nextDocSeq, kodeBandara, tanggalObj);

      let linkBA = '';
      if (payload.fileBA) {
        const safePt = namaPT.replace(/[^a-zA-Z0-9\s_-]/g, '').substring(0, 40).trim() || 'PT';
        linkBA = saveBase64File(payload.fileBA, PARENT_FOLDER_BA_ID, `BA_${year}_${String(numbering.nextDocSeq).padStart(3, '0')}_${kodeBandara}_${safePt}.pdf`);
      }

      const rowValues = [
        numbering.nextRowNo,
        tanggalObj,
        nomorBA,
        namaPT,
        lokasiBandara,
        linkBA,
        picFormatted
      ];

      sheet.getRange(targetRow, 1, 1, BA_TOTAL_COLS).setValues([rowValues]);
      sheet.getRange(targetRow, 2).setNumberFormat('d mmmm yyyy');
      if (linkBA) {
        invalidateDriveFileIndexCache();
      }
      CacheManager_.invalidateModule('ba_jaster');
      if (payload.isManualBandara) {
        CacheManager_.invalidateModule('master_bandara');
      }

      appendActivityLog(
        actorUser,
        'BA Jasa Terkait',
        'TAMBAH',
        nomorBA,
        'Tambah BA Verifikasi ' + year + ' — PT: ' + (namaPT || '-') + '; Bandara: ' + (lokasiBandara || kodeBandara)
      );

      return jsonResponse({
        status: 'success',
        message: `Berita Acara ${year} berhasil disimpan.`,
        year: year,
        nomorBA: nomorBA,
        rowNumber: targetRow,
        linkBA: linkBA
      });
    }

    // 4. Pembaruan Berita Acara Multi-Tahun (hanya menyentuh kolom yang dikirim)
    if (action === 'updateBAJasaTerkait') {
      const year = resolveYearParam(payload.year, payload.tanggal);
      const sheetName = getYearlySheetName('ba', year);
      const sheet = ss.getSheetByName(sheetName);
      if (!sheet) {
        return jsonResponse({ status: 'error', message: `Tab '${sheetName}' tidak ditemukan.` });
      }

      const targetRow = findTargetRowForUpdate(sheet, START_ROW_TRANSAKSI, payload.rowNumber, payload.nomorBA, payload.noUrut);
      if (targetRow === -1) {
        return jsonResponse({ status: 'error', message: 'Data Berita Acara tidak ditemukan.' });
      }

      const prevRow = sheet.getRange(targetRow, 1, 1, BA_TOTAL_COLS).getValues()[0];
      const prevNomor = String(prevRow[2] || '').trim();
      const prevPt = String(prevRow[3] || '').trim();
      const prevBandara = String(prevRow[4] || '').trim();
      const prevPic = String(prevRow[6] || '').trim();
      const changes = [];

      const kodeBandara = String(payload.kodeBandara || '').trim().toUpperCase();
      const lokasiBandara = payload.lokasiBandara ? cleanNamaBandara(payload.lokasiBandara) : '';

      if (payload.isManualBandara && kodeBandara) {
        saveNewMasterBandara(
          ss,
          kodeBandara,
          payload.namaBandaraBaru || lokasiBandara,
          payload.lat,
          payload.lng,
          payload.provinsi
        );
      }

      if (payload.updatedNomorBA !== undefined && String(payload.updatedNomorBA).trim() !== '') {
        const nextNomor = String(payload.updatedNomorBA).trim();
        sheet.getRange(targetRow, 3).setValue(nextNomor);
        if (nextNomor !== prevNomor) changes.push('Nomor BA: ' + prevNomor + ' -> ' + nextNomor);
      }
      if (payload.namaPT !== undefined && String(payload.namaPT).trim() !== '') {
        const nextPt = String(payload.namaPT).trim();
        sheet.getRange(targetRow, 4).setValue(nextPt);
        if (nextPt !== prevPt) changes.push('Nama PT: ' + prevPt + ' -> ' + nextPt);
      }
      if (lokasiBandara) {
        sheet.getRange(targetRow, 5).setValue(lokasiBandara);
        if (lokasiBandara !== prevBandara) changes.push('Bandara: ' + prevBandara + ' -> ' + lokasiBandara);
      }
      if (payload.picList !== undefined && String(payload.picList).trim() !== '') {
        const nextPic = formatPicList(payload.picList);
        sheet.getRange(targetRow, 7).setValue(nextPic);
        if (nextPic !== prevPic) changes.push('PIC diperbarui');
      }

      let linkBA = '';
      if (payload.fileBA) {
        const fileSuffix = String(payload.noUrut || targetRow).replace(/[^a-zA-Z0-9_-]/g, '');
        linkBA = saveBase64File(payload.fileBA, PARENT_FOLDER_BA_ID, `BA_${year}_${fileSuffix}_update.pdf`);
        if (linkBA) {
          sheet.getRange(targetRow, 6).setValue(linkBA);
          invalidateDriveFileIndexCache();
          changes.push('Unggah dokumen PDF BA');
        }
      }

      const finalRefBA = String(payload.updatedNomorBA || payload.nomorBA || prevNomor || ('Baris ' + targetRow)).trim();
      const logActionBA = (linkBA && changes.length === 1) ? 'UPLOAD' : 'EDIT';
      CacheManager_.invalidateModule('ba_jaster');
      if (payload.isManualBandara && kodeBandara) {
        CacheManager_.invalidateModule('master_bandara');
      }
      appendActivityLog(
        actorUser,
        'BA Jasa Terkait',
        logActionBA,
        finalRefBA,
        changes.length > 0 ? changes.join('; ') : 'Memperbarui data Berita Acara (' + year + ')'
      );

      return jsonResponse({
        status: 'success',
        message: 'Data Berita Acara berhasil diperbarui.',
        year: year,
        nomorBA: payload.updatedNomorBA || payload.nomorBA,
        rowNumber: targetRow,
        linkBA: linkBA
      });
    }

    // 5. Pembaruan / Penambahan Koordinat Master Bandara dari Peta Indonesia
    if (action === 'updateBandaraCoords') {
      const saved = saveNewMasterBandara(
        ss,
        payload.kode,
        payload.nama,
        payload.lat,
        payload.lng,
        payload.provinsi
      );
      if (!saved) {
        return jsonResponse({ status: 'error', message: 'Kode IATA bandara wajib diisi.' });
      }
      CacheManager_.invalidateModule('master_bandara');

      appendActivityLog(
        actorUser,
        'Master Bandara',
        'EDIT',
        saved.kode,
        'Koordinat ' + saved.nama + ' (' + saved.lat + ', ' + saved.lng + ')'
      );

      return jsonResponse({
        status: 'success',
        message: `Koordinat ${saved.nama} (${saved.kode}) berhasil disimpan ke Master Bandara.`,
        bandara: saved
      });
    }

    return jsonResponse({ success: false, status: 'error', message: 'Aksi POST tidak dikenali.' });
  } catch (err) {
    if (typeof console !== 'undefined' && typeof console.error === 'function') {
      console.error('doPost ERROR:', err && err.stack ? err.stack : String(err));
    }
    Logger.log('doPost ERROR: ' + (err && err.stack ? err.stack : String(err)));
    return ContentService
      .createTextOutput(JSON.stringify({
        success: false,
        status: 'error',
        message: String(err && err.message ? err.message : err)
      }))
      .setMimeType(ContentService.MimeType.JSON);
  } finally {
    resetRequestMemo_();
    if (lockAcquired) {
      __activeScriptLockDepth = Math.max(0, __activeScriptLockDepth - 1);
      try {
        if (lock && typeof lock.releaseLock === 'function') {
          lock.releaseLock();
        }
      } catch (relErr) {
        if (typeof console !== 'undefined' && typeof console.error === 'function') {
          console.error('doPost releaseLock warning:', relErr && relErr.stack ? relErr.stack : String(relErr));
        }
      }
    }
  }
}

/**
 * Utilitas untuk menyimpan berkas Base64 ke folder Drive dan mengembalikan URL publik
 */
function saveBase64File(base64Data, parentFolderId, fileName) {
  const inputStr = String(base64Data || '').trim();
  if (!inputStr) {
    throw new Error('Data berkas unggahan kosong.');
  }
  const safeFileName = String(fileName || ('dokumen_' + Date.now() + '.pdf')).trim();
  let mimeType = 'application/pdf';
  let rawData = inputStr;
  const commaIdx = inputStr.indexOf(',');
  if (commaIdx !== -1) {
    const headerPart = inputStr.slice(0, commaIdx);
    const mimeMatch = headerPart.match(/^data:([^;]+);base64$/i);
    if (mimeMatch && mimeMatch[1]) {
      mimeType = String(mimeMatch[1]).trim();
    }
    rawData = inputStr.slice(commaIdx + 1);
  }
  rawData = rawData.replace(/\s+/g, '');
  if (!rawData) {
    throw new Error('Isi Base64 berkas "' + safeFileName + '" kosong atau tidak valid.');
  }

  let decoded;
  try {
    decoded = Utilities.base64Decode(rawData);
  } catch (decodeErr) {
    if (typeof console !== 'undefined' && typeof console.error === 'function') {
      console.error('saveBase64File decode ERROR:', decodeErr && decodeErr.stack ? decodeErr.stack : String(decodeErr));
    }
    throw new Error('Gagal mendekode berkas Base64 "' + safeFileName + '": ' + String(decodeErr && decodeErr.message ? decodeErr.message : decodeErr));
  }

  const blob = Utilities.newBlob(decoded, mimeType, safeFileName);
  let folder = null;
  const targetFolderId = String(parentFolderId || '').trim();
  if (targetFolderId) {
    try {
      folder = DriveApp.getFolderById(targetFolderId);
    } catch (folderErr) {
      if (typeof console !== 'undefined' && typeof console.error === 'function') {
        console.error('saveBase64File getFolderById warning (' + targetFolderId + '):', folderErr && folderErr.stack ? folderErr.stack : String(folderErr));
      }
      Logger.log('Peringatan akses folder Drive (' + targetFolderId + '), mencoba fallback root folder: ' + String(folderErr));
      try {
        folder = DriveApp.getRootFolder();
      } catch (rootErr) {
        if (typeof console !== 'undefined' && typeof console.error === 'function') {
          console.error('saveBase64File DriveApp ERROR:', rootErr && rootErr.stack ? rootErr.stack : String(rootErr));
        }
        throw new Error(
          'Gagal mengakses Google Drive untuk mengunggah "' + safeFileName +
          '". Jalankan fungsi testDriveUpload() satu kali di Apps Script Editor untuk otorisasi ulang izin Drive. Detail: ' +
          String(folderErr && folderErr.message ? folderErr.message : folderErr)
        );
      }
    }
  } else {
    folder = DriveApp.getRootFolder();
  }

  let file;
  try {
    file = folder.createFile(blob);
  } catch (createErr) {
    if (typeof console !== 'undefined' && typeof console.error === 'function') {
      console.error('saveBase64File createFile ERROR:', createErr && createErr.stack ? createErr.stack : String(createErr));
    }
    throw new Error('Gagal menyimpan berkas "' + safeFileName + '" ke Google Drive: ' + String(createErr && createErr.message ? createErr.message : createErr));
  }

  try {
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  } catch (shareErr) {
    Logger.log('Peringatan setSharing (lanjut dengan izin folder default): ' + shareErr.toString());
  }
  return file.getUrl();
}

/**
 * Utilitas untuk membersihkan dan menomori ulang Tim PIC vertikal (\n murni)
 */
function formatPicList(raw) {
  if (!raw) return '';
  const str = String(raw).replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!str) return '';
  let lines = [];
  if (str.indexOf('\n') !== -1) {
    lines = str.split('\n').map(l => l.replace(/^\d+[\.\)]\s*/, '').trim()).filter(Boolean);
  } else {
    const parts = str.split(/(?=\b\d+[\.\)]\s*)/g).map(l => l.replace(/^\d+[\.\)]\s*/, '').trim()).filter(Boolean);
    lines = parts.length > 0 ? parts : [str];
  }
  return lines.map((name, idx) => `${idx + 1}. ${name}`).join('\n');
}

/**
 * Utility: Inisialisasi & verifikasi database autentikasi pada Spreadsheet pribadi.
 * Jalankan fungsi ini satu kali secara manual melalui Apps Script Editor untuk memicu
 * izin akses (Authorization) ke Spreadsheet pribadi dan memastikan tab Master User terbentuk.
 */
function setupAuthDatabase() {
  const authSs = getAuthSpreadsheet();
  const sheet = ensureMasterUserSheet(authSs);
  const logSheet = ensureActivityLogSheet(authSs);
  const bubuSheet = ensureBubuAccessSheet(authSs);
  const agendaNotifSheet = ensureAgendaNotifSheet(authSs);
  const { users } = readAllMasterUsers(authSs);
  const spreadsheetId = typeof authSs.getId === 'function' ? authSs.getId() : '';
  const spreadsheetName = typeof authSs.getName === 'function' ? authSs.getName() : SHEET_MASTER_USER;

  Logger.log(
    '[setupAuthDatabase] Berhasil memverifikasi database auth terisolasi. ' +
    'Spreadsheet: ' + spreadsheetName + ' (' + spreadsheetId + '), ' +
    'Tab: ' + SHEET_MASTER_USER + ', ' + SHEET_ACTIVITY_LOG + ', ' + SHEET_BUBU_ACCESS + ', ' + SHEET_AGENDA_NOTIF +
    ', Total Pegawai: ' + users.length
  );

  return {
    status: 'success',
    spreadsheetId: spreadsheetId,
    spreadsheetName: spreadsheetName,
    sheetName: typeof sheet.getName === 'function' ? sheet.getName() : SHEET_MASTER_USER,
    verifiedSheets: [
      typeof sheet.getName === 'function' ? sheet.getName() : SHEET_MASTER_USER,
      typeof logSheet.getName === 'function' ? logSheet.getName() : SHEET_ACTIVITY_LOG,
      typeof bubuSheet.getName === 'function' ? bubuSheet.getName() : SHEET_BUBU_ACCESS,
      typeof agendaNotifSheet.getName === 'function' ? agendaNotifSheet.getName() : SHEET_AGENDA_NOTIF
    ],
    totalUsers: users.length
  };
}

/**
 * Utility: Normalisasi nama bandara di BA DOC Jasa Terkait 2026 & upgrade Master Bandara dengan koordinat
 */
function normalizeDatabaseBandara() {
  const ss = getOperationalSpreadsheet();
  upgradeMasterBandaraWithCoords();

  const iataMap = new Map();
  MASTER_BANDARA_BAKU.forEach(item => iataMap.set(item[0], item[1]));

  const baSheet = ss.getSheetByName(SHEET_BA_JASA);
  if (baSheet && baSheet.getLastRow() >= START_ROW_TRANSAKSI) {
    const numRows = baSheet.getLastRow() - START_ROW_TRANSAKSI + 1;
    const range = baSheet.getRange(START_ROW_TRANSAKSI, 1, numRows, BA_TOTAL_COLS);
    const values = range.getValues();

    for (let i = 0; i < values.length; i++) {
      const noBA = String(values[i][2] || '').trim();
      const namaBandara = String(values[i][4] || '').trim();
      if (!noBA && !namaBandara) continue;

      const match = noBA.match(/DOK-([A-Z0-9]+)\//i);
      if (match && match[1]) {
        const kode = match[1].toUpperCase();
        if (iataMap.has(kode)) {
          values[i][4] = iataMap.get(kode);
          continue;
        }
      }
      values[i][4] = cleanNamaBandara(namaBandara);
    }
    range.setValues(values);
  }
}

/**
 * Fungsi pengujian satu-klik untuk mengotorisasi scope Google Sheets API v4 (Advanced Service)
 * sekaligus memverifikasi kinerja SheetsEngine_ (batchGet / fallback) dan CacheManager_ (auto-chunking).
 * Jalankan langsung dari Apps Script Editor (0 parameter).
 */
function testSheetsApiEngine() {
  const startedAll = Date.now();
  const report = {
    status: 'success',
    sheetsApiEnabled: SheetsEngine_.hasSheetsApi(),
    operational: { engine: 'unknown', tabCount: 0, sampleTabs: [], durationMs: 0 },
    dsp: { engine: 'unknown', tabCount: 0, sampleTabs: [], durationMs: 0, error: '' },
    authEngine: 'unknown',
    auth: { engine: 'unknown', rowCount: 0, durationMs: 0, error: '' },
    cacheTest: { normalOk: false, chunkedOk: false, chunkParts: 0 },
    totalDurationMs: 0
  };

  // 1. Uji Spreadsheet Operasional
  const opStart = Date.now();
  const opSs = getOperationalSpreadsheet();
  const opId = resolveSpreadsheetIdForModule_('surat_keluar', opSs);
  const opTitlesRes = SheetsEngine_.listSheetTitlesDetailed(opId, opSs);
  const opSample = (opTitlesRes.titles || []).slice(0, 3);
  const opBatchRes = SheetsEngine_.batchReadTabsDetailed(opId, opSample, opSs);
  report.operational = {
    engine: opBatchRes.engine,
    tabCount: (opTitlesRes.titles || []).length,
    sampleTabs: opSample,
    durationMs: Date.now() - opStart
  };

  // 2. Uji Spreadsheet DSP (multi-tab)
  const dspStart = Date.now();
  try {
    const dspId = resolveSpreadsheetIdForModule_('dsp');
    const dspTitlesRes = SheetsEngine_.listSheetTitlesDetailed(dspId);
    const dspSample = (dspTitlesRes.titles || []).slice(0, 4);
    const dspBatchRes = SheetsEngine_.batchReadTabsDetailed(dspId, dspSample);
    report.dsp = {
      engine: dspBatchRes.engine,
      tabCount: (dspTitlesRes.titles || []).length,
      sampleTabs: dspSample,
      durationMs: Date.now() - dspStart,
      error: ''
    };
  } catch (dspErr) {
    report.dsp.durationMs = Date.now() - dspStart;
    report.dsp.error = dspErr && dspErr.message ? dspErr.message : String(dspErr);
  }

  // 3. Uji pembacaan ringan DB_Auth_Subdit5 via SheetsEngine_ (tanpa cache)
  const authStart = Date.now();
  try {
    const authId = resolveAuthSpreadsheetId_();
    const authRes = SheetsEngine_.readSingleRangeDetailed(authId, SheetsEngine_.escapeSheetName(SHEET_MASTER_USER) + '!A1:G5');
    report.authEngine = authRes.engine || 'spreadsheet_app';
    report.auth = {
      engine: report.authEngine,
      rowCount: Array.isArray(authRes.values) ? authRes.values.length : 0,
      durationMs: Date.now() - authStart,
      error: ''
    };
  } catch (authErr) {
    report.authEngine = 'error';
    report.auth = {
      engine: 'error',
      rowCount: 0,
      durationMs: Date.now() - authStart,
      error: authErr && authErr.message ? authErr.message : String(authErr)
    };
  }

  // 4. Uji CacheManager_ (payload normal + auto-chunking > 75 KB)
  const normalKey = '__self_test_normal__';
  const chunkKey = '__self_test_chunk__';
  try {
    CacheManager_.set(normalKey, { ok: true, ts: startedAll }, 60);
    const readNormal = CacheManager_.get(normalKey);
    report.cacheTest.normalOk = Boolean(readNormal && readNormal.ok === true && readNormal.ts === startedAll);

    const largePayload = { marker: 'CHUNK_OK', blob: new Array(95001).join('A') };
    const setMeta = CacheManager_.set(chunkKey, largePayload, 60);
    const readChunked = CacheManager_.get(chunkKey);
    report.cacheTest.chunkParts = Number(setMeta && setMeta.parts ? setMeta.parts : 0);
    report.cacheTest.chunkedOk = Boolean(
      setMeta && setMeta.chunked === true &&
      readChunked && readChunked.marker === 'CHUNK_OK' &&
      readChunked.blob && readChunked.blob.length === 95000
    );
  } finally {
    CacheManager_.invalidate(normalKey);
    CacheManager_.invalidate(chunkKey);
  }

  report.totalDurationMs = Date.now() - startedAll;
  Logger.log(
    '[testSheetsApiEngine] SheetsAPI=' + report.sheetsApiEnabled +
    ' | Operasional: engine=' + report.operational.engine + ', tabs=' + report.operational.tabCount + ', ' + report.operational.durationMs + 'ms' +
    ' | DSP: engine=' + report.dsp.engine + ', tabs=' + report.dsp.tabCount + ', ' + report.dsp.durationMs + 'ms' + (report.dsp.error ? ' (err: ' + report.dsp.error + ')' : '') +
    ' | Auth(DB_Auth_Subdit5): engine=' + report.authEngine + ', rows=' + report.auth.rowCount + ', ' + report.auth.durationMs + 'ms' + (report.auth.error ? ' (err: ' + report.auth.error + ')' : '') +
    ' | Cache normal=' + report.cacheTest.normalOk + ', chunked=' + report.cacheTest.chunkedOk + ' (' + report.cacheTest.chunkParts + ' parts)' +
    ' | Total=' + report.totalDurationMs + 'ms'
  );
  return report;
}

/**
 * Utility diagnostik (0 parameter): jalankan satu kali dari Apps Script Editor
 * untuk memicu otorisasi ulang DriveApp dan memverifikasi validitas seluruh folder unggahan aktif.
 */
function testDriveUpload() {
  const targets = [
    { key: 'PARENT_FOLDER_ND_ID', label: 'Folder Nota Dinas (ND Kasubdit)', folderId: PARENT_FOLDER_ND_ID },
    { key: 'PARENT_FOLDER_SURAT_ID', label: 'Folder Surat Keluar (Direktur/Dirjen/Hukum)', folderId: PARENT_FOLDER_SURAT_ID },
    { key: 'PARENT_FOLDER_BA_ID', label: 'Folder BA Verifikasi Lapangan Jasa Terkait', folderId: PARENT_FOLDER_BA_ID }
  ];
  const results = [];
  let allAccessible = true;

  for (let i = 0; i < targets.length; i++) {
    const item = targets[i];
    const entry = {
      key: item.key,
      label: item.label,
      folderId: item.folderId,
      accessible: false,
      folderName: '',
      folderUrl: '',
      error: ''
    };
    try {
      const folder = DriveApp.getFolderById(item.folderId);
      entry.accessible = true;
      entry.folderName = typeof folder.getName === 'function' ? String(folder.getName() || '') : '';
      entry.folderUrl = typeof folder.getUrl === 'function' ? String(folder.getUrl() || '') : '';
      const okLine = '[testDriveUpload] OK | ' + entry.key + ' (' + entry.folderId + ') -> ' + (entry.folderName || '(tanpa nama)');
      Logger.log(okLine);
      if (typeof console !== 'undefined' && typeof console.log === 'function') {
        console.log(okLine);
      }
    } catch (err) {
      allAccessible = false;
      entry.error = String(err && err.message ? err.message : err);
      const errLine = '[testDriveUpload] GAGAL | ' + entry.key + ' (' + entry.folderId + ') -> ' + entry.error;
      Logger.log(errLine);
      if (typeof console !== 'undefined' && typeof console.error === 'function') {
        console.error(errLine);
      }
    }
    results.push(entry);
  }

  const report = {
    success: allAccessible,
    status: allAccessible ? 'success' : 'error',
    checkedAt: formatIsoNow(),
    allAccessible: allAccessible,
    folders: results
  };
  Logger.log('[testDriveUpload] Ringkasan: allAccessible=' + allAccessible + ', totalFolders=' + results.length);
  if (typeof console !== 'undefined' && typeof console.log === 'function') {
    console.log('[testDriveUpload] Ringkasan:', JSON.stringify(report));
  }
  return report;
}
