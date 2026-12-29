import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import vm from 'node:vm';
import {
  INDONESIA_AIRPORTS_DICT,
  MAP_MODULE_META,
  extractIataFromNomorBA,
  extractIataFromDocumentNumber,
  normalizeAirportKey,
  resolveAirportKey,
  resolveAirportForBARow,
  buildAirportProfiles,
  aggregateBAToAirports,
  buildMergedMasterCatalog,
  getValidDocUrl,
} from '../assets/js/airport-map-logic.js';
import {
  resolveNextAccordionGroup,
  computePendingSummary,
  filterPendingItems,
  buildDspMasterComparison,
  paginateList,
} from '../assets/js/portal-logic.js';
import { SwrCache } from '../assets/js/swr-cache.js';

/**
 * In-memory Google Sheets mock to execute and verify Code.gs end-to-end
 */
function createMockSheet(name, initialRows = [], richLinks = {}, formulas = {}) {
  const rows = initialRows.map((r) => [...r]);
  const numberFormats = {};
  const mergedRanges = [];

  function ensureSize(rCount, cCount) {
    while (rows.length < rCount) rows.push([]);
    for (let r = 0; r < rows.length; r++) {
      while (rows[r].length < cCount) rows[r].push('');
    }
  }

  return {
    name,
    rows,
    numberFormats,
    getName() {
      return name;
    },
    getLastRow() {
      return rows.length;
    },
    getLastColumn() {
      return rows.reduce((m, r) => Math.max(m, r.length), 0);
    },
    setFrozenRows() {
      return this;
    },
    deleteRow(rowIndex) {
      if (rowIndex >= 1 && rowIndex <= rows.length) {
        rows.splice(rowIndex - 1, 1);
      }
      return this;
    },
    insertRowBefore(rowIndex) {
      const idx = Math.max(0, Math.min(rows.length, rowIndex - 1));
      rows.splice(idx, 0, []);
      return this;
    },
    getDataRange() {
      return this.getRange(1, 1, Math.max(1, rows.length), Math.max(1, this.getLastColumn()));
    },
    getMergedRanges() {
      return mergedRanges.map((m) => this.getRange(m.row, m.col, m.numRows, m.numCols));
    },
    getRange(row, col, numRows = 1, numCols = 1) {
      const sheetRef = this;
      const rEnd = row + numRows - 1;
      const cEnd = col + numCols - 1;
      const findIntersectingMerges = () => mergedRanges.filter((m) => {
        const mRowEnd = m.row + m.numRows - 1;
        const mColEnd = m.col + m.numCols - 1;
        return !(mRowEnd < row || m.row > rEnd || mColEnd < col || m.col > cEnd);
      });
      return {
        getRow() {
          return row;
        },
        getColumn() {
          return col;
        },
        getNumRows() {
          return numRows;
        },
        getNumColumns() {
          return numCols;
        },
        getLastRow() {
          return rEnd;
        },
        getLastColumn() {
          return cEnd;
        },
        getCell(relRow, relCol) {
          return sheetRef.getRange(row + relRow - 1, col + relCol - 1, 1, 1);
        },
        isPartOfMerge() {
          return findIntersectingMerges().length > 0;
        },
        getMergedRanges() {
          return findIntersectingMerges().map((m) => sheetRef.getRange(m.row, m.col, m.numRows, m.numCols));
        },
        getValue() {
          const val = rows[row - 1]?.[col - 1];
          return val === undefined ? '' : val;
        },
        getValues() {
          const out = [];
          for (let r = 0; r < numRows; r++) {
            const line = [];
            for (let c = 0; c < numCols; c++) {
              const val = rows[row - 1 + r]?.[col - 1 + c];
              line.push(val === undefined ? '' : val);
            }
            out.push(line);
          }
          return out;
        },
        getDisplayValues() {
          const out = [];
          for (let r = 0; r < numRows; r++) {
            const line = [];
            for (let c = 0; c < numCols; c++) {
              const val = rows[row - 1 + r]?.[col - 1 + c];
              if (val === undefined || val === null) {
                line.push('');
              } else if (val instanceof Date && !Number.isNaN(val.getTime())) {
                const y = val.getUTCFullYear();
                const m = String(val.getUTCMonth() + 1).padStart(2, '0');
                const d = String(val.getUTCDate()).padStart(2, '0');
                line.push(`${y}-${m}-${d}`);
              } else {
                line.push(String(val));
              }
            }
            out.push(line);
          }
          return out;
        },
        getRichTextValues() {
          const out = [];
          for (let r = 0; r < numRows; r++) {
            const line = [];
            for (let c = 0; c < numCols; c++) {
              const key = `${row + r}:${col + c}`;
              const entry = richLinks[key] || null;
              if (entry && typeof entry === 'object' && Array.isArray(entry.runs)) {
                line.push({
                  getLinkUrl: () => entry.direct || null,
                  getRuns: () => entry.runs.map((u) => ({ getLinkUrl: () => u })),
                });
              } else {
                line.push({
                  getLinkUrl: () => entry,
                  getRuns: () => (entry ? [{ getLinkUrl: () => entry }] : []),
                });
              }
            }
            out.push(line);
          }
          return out;
        },
        getFormulas() {
          const out = [];
          for (let r = 0; r < numRows; r++) {
            const line = [];
            for (let c = 0; c < numCols; c++) {
              const key = `${row + r}:${col + c}`;
              line.push(formulas[key] || '');
            }
            out.push(line);
          }
          return out;
        },
        setValues(vals) {
          ensureSize(row - 1 + numRows, col - 1 + numCols);
          for (let r = 0; r < vals.length; r++) {
            for (let c = 0; c < vals[r].length; c++) {
              rows[row - 1 + r][col - 1 + c] = vals[r][c];
            }
          }
          return this;
        },
        setValue(val) {
          ensureSize(row, col);
          rows[row - 1][col - 1] = val;
          return this;
        },
        setFontWeight() {
          return this;
        },
        setBackground() {
          return this;
        },
        setFontColor() {
          return this;
        },
        merge() {
          if (!this._merged) this._merged = true;
          mergedRanges.push({ row, col, numRows, numCols });
          return this;
        },
        setNumberFormat(fmt) {
          for (let r = 0; r < numRows; r++) {
            for (let c = 0; c < numCols; c++) {
              numberFormats[`${row + r}:${col + c}`] = fmt;
            }
          }
          return this;
        },
      };
    },
    mergedRanges,
    appendRow() {
      throw new Error('appendRow must NOT be called for transactions!');
    },
  };
}

function makeIterator(items = []) {
  let idx = 0;
  return {
    hasNext: () => idx < items.length,
    next: () => items[idx++],
  };
}

function loadCodeGsSandbox(sheetsMap, options = {}) {
  const code = fs.readFileSync(new URL('../Code.gs', import.meta.url), 'utf-8');
  let lockReleased = false;
  const cacheStore = new Map();
  const scriptProps = new Map();
  const logLines = [];
  const sleepCalls = [];
  let cacheInvalidatedCount = 0;
  const folderFilesById = options.folderFilesById || {};
  const globalFilesByName = options.globalFilesByName || {};
  const authSheetsMap = options.authSheetsMap || {};
  const dspSheetsMap = options.dspSheetsMap || {};
  const agendaSheetsMap = options.agendaSheetsMap || {};
  const authSpreadsheetId = options.authSpreadsheetId || 'mock-private-auth-ss-id';
  const dspSpreadsheetId = options.dspSpreadsheetId || '1m6V4FQkq_VB-LVY3yhF-ynnEqhDtyOmZyMT50PJfbmE';
  const agendaSpreadsheetId = options.agendaSpreadsheetId || '1zVumk-UiR2qvYj7fso48Mz98YEIvsdOO4fhTomKmi2I';
  const openByIdCalls = [];

  if (!options.unconfiguredAuth) {
    scriptProps.set('AUTH_SPREADSHEET_ID', authSpreadsheetId);
  }
  if (options.scriptProperties) {
    Object.entries(options.scriptProperties).forEach(([k, v]) => scriptProps.set(k, String(v)));
  }

  function buildMockSpreadsheet(id, name, mapObj) {
    return {
      getId: () => id,
      getName: () => name,
      getSheets: () => Object.values(mapObj),
      getSheetByName: (sheetName) => mapObj[sheetName] || null,
      insertSheet: (sheetName) => {
        mapObj[sheetName] = createMockSheet(sheetName, []);
        return mapObj[sheetName];
      },
    };
  }

  const mockOperationalSpreadsheet = buildMockSpreadsheet('mock-operational-ss-id', 'Spreadsheet Operasional Subdit 5', sheetsMap);
  const mockAuthSpreadsheet = buildMockSpreadsheet(authSpreadsheetId, 'Spreadsheet Auth Pribadi Subdit 5', authSheetsMap);
  const mockDspSpreadsheet = buildMockSpreadsheet(dspSpreadsheetId, 'Spreadsheet DSP Subdit 5', dspSheetsMap);
  const mockAgendaSpreadsheet = buildMockSpreadsheet(agendaSpreadsheetId, 'Spreadsheet Agenda Subdit 5', agendaSheetsMap);
  const extraSpreadsheetsById = options.extraSpreadsheetsById || {};

  function createMockDriveFolder(folderPath) {
    const children = new Map();
    return {
      _path: folderPath,
      getName: () => folderPath,
      getFoldersByName: (name) => makeIterator(children.has(name) ? [children.get(name)] : []),
      createFolder: (name) => {
        const sub = createMockDriveFolder(`${folderPath}/${name}`);
        children.set(name, sub);
        return sub;
      },
      createFile: (blob) => ({
        setSharing: () => {},
        getUrl: () => `https://drive.google.com/file/d/${encodeURIComponent(folderPath)}_${encodeURIComponent(blob.name)}/view`,
      }),
    };
  }
  const mockRootFolder = createMockDriveFolder('root');

  const context = {
    SpreadsheetApp: {
      getActiveSpreadsheet: () => mockOperationalSpreadsheet,
      openById: (id) => {
        openByIdCalls.push(id);
        if (id === authSpreadsheetId) return mockAuthSpreadsheet;
        if (id === dspSpreadsheetId) return mockDspSpreadsheet;
        if (id === agendaSpreadsheetId) return mockAgendaSpreadsheet;
        if (extraSpreadsheetsById[id]) return extraSpreadsheetsById[id];
        throw new Error(`Spreadsheet ID tidak dikenal: ${id}`);
      },
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => (scriptProps.has(k) ? scriptProps.get(k) : null),
        setProperty: (k, v) => scriptProps.set(k, String(v)),
      }),
    },
    CacheService: {
      getScriptCache: () => ({
        get: (k) => (cacheStore.has(k) ? cacheStore.get(k) : null),
        getAll: (keys) => {
          const out = {};
          (keys || []).forEach((k) => {
            if (cacheStore.has(k)) out[k] = cacheStore.get(k);
          });
          return out;
        },
        put: (k, v) => cacheStore.set(k, String(v)),
        putAll: (mapObj) => {
          Object.entries(mapObj || {}).forEach(([k, v]) => cacheStore.set(k, String(v)));
        },
        remove: (k) => cacheStore.delete(k),
        removeAll: (keys) => {
          cacheInvalidatedCount += 1;
          (keys || []).forEach((k) => cacheStore.delete(k));
        },
      }),
    },
    LockService: {
      getScriptLock: () => ({
        tryLock: () => true,
        releaseLock: () => {
          lockReleased = true;
        },
      }),
    },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: (txt) => ({
        _txt: txt,
        setMimeType() {
          return this;
        },
        getContent() {
          return this._txt;
        },
      }),
    },
    DriveApp: {
      Access: { ANYONE_WITH_LINK: 'ANYONE' },
      Permission: { VIEW: 'VIEW' },
      getFolderById: (id) => ({
        getId: () => id,
        getFiles: () => makeIterator((folderFilesById[id] || []).map((f) => ({
          getName: () => f.name,
          getUrl: () => f.url,
        }))),
        getFolders: () => makeIterator([]),
        createFile: (blob) => ({
          setSharing: () => {},
          getUrl: () => `https://drive.google.com/file/d/mock_${blob.name}/view`,
        }),
      }),
      getFilesByName: (name) => makeIterator((globalFilesByName[name] || []).map((u) => ({
        getName: () => name,
        getUrl: () => u,
      }))),
      getRootFolder: () => mockRootFolder,
    },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'SHA_256' },
      Charset: { UTF_8: 'UTF_8' },
      computeDigest: (_alg, value) => {
        const buf = crypto.createHash('sha256').update(String(value), 'utf8').digest();
        return Array.from(buf, (b) => (b > 127 ? b - 256 : b));
      },
      getUuid: () => crypto.randomUUID(),
      base64Decode: (s) => Buffer.from(s, 'base64'),
      newBlob: (_bytes, _mime, name) => ({ name }),
      formatDate: (dateObj, tz, pattern) => {
        const d = dateObj instanceof Date ? dateObj : new Date(dateObj);
        const offsetMs = tz === 'Asia/Jakarta' ? 7 * 60 * 60 * 1000 : 0;
        const shifted = new Date(d.getTime() + offsetMs);
        const pad = (n) => String(n).padStart(2, '0');
        const y = shifted.getUTCFullYear();
        const m = pad(shifted.getUTCMonth() + 1);
        const day = pad(shifted.getUTCDate());
        const hh = pad(shifted.getUTCHours());
        const mm = pad(shifted.getUTCMinutes());
        const ss = pad(shifted.getUTCSeconds());
        if (pattern === 'yyyy-MM-dd') return `${y}-${m}-${day}`;
        return `${y}-${m}-${day} ${hh}:${mm}:${ss}`;
      },
      sleep: (ms) => sleepCalls.push(Number(ms)),
    },
    Logger: { log: (msg) => logLines.push(String(msg)) },
    __wasLockReleased: () => lockReleased,
    __getCacheInvalidatedCount: () => cacheInvalidatedCount,
    __authSheetsMap: authSheetsMap,
    __dspSheetsMap: dspSheetsMap,
    __agendaSheetsMap: agendaSheetsMap,
    __openByIdCalls: openByIdCalls,
    __cacheStore: cacheStore,
    __logLines: logLines,
    __sleepCalls: sleepCalls,
  };
  if (options.mockSheetsApi) {
    context.Sheets = options.mockSheetsApi;
  }
  vm.createContext(context);
  vm.runInContext(code, context);
  return context;
}

function postJson(ctx, bodyObj) {
  return JSON.parse(
    ctx.doPost({
      postData: {
        contents: JSON.stringify(bodyObj),
      },
    }).getContent()
  );
}

function loginAsOwner(ctx) {
  const res = postJson(ctx, {
    action: 'login',
    nip: '200104132023101004',
    password: '123456',
  });
  assert.equal(res.status, 'success');
  return res.token;
}

test('INDONESIA_AIRPORTS_DICT covers 40+ required Indonesian airports with valid WGS84 coords', () => {
  const required = [
    'CGK', 'HLP', 'SUB', 'DPS', 'KNO', 'UPG', 'LOP', 'TKG', 'KDI', 'MKQ',
    'GTO', 'TIM', 'BDO', 'TRK', 'BWX', 'PLM', 'SRG', 'LBJ', 'BIK', 'BPN',
    'YIA', 'KJT', 'DHX', 'PKU', 'PDG', 'BTH', 'PNK', 'BDJ', 'MDC', 'AMQ',
    'SOQ', 'DJJ', 'MXB', 'PGK', 'TJQ', 'TNJ', 'DJB', 'BKS', 'BTJ', 'SOC',
    'MLG', 'KOE', 'PLW', 'TTE', 'PKY', 'AAP', 'BEJ',
  ];
  const codes = new Set(INDONESIA_AIRPORTS_DICT.map((a) => a.kode));
  for (const code of required) {
    assert.equal(codes.has(code), true, `Missing required airport code ${code}`);
  }
  assert.ok(INDONESIA_AIRPORTS_DICT.length >= 50);
});

test('Airport matching prioritizes IATA regex from Nomor BA and falls back to hyphen-insensitive name', () => {
  assert.equal(extractIataFromNomorBA('084/BA.SS/DOK-UPG/XII/2026'), 'UPG');
  assert.equal(normalizeAirportKey('Bandar Udara Internasional Soekarno-Hatta - Tangerang'), normalizeAirportKey('Bandar Udara Soekarno Hatta Tangerang'));

  const catalog = buildMergedMasterCatalog([]);
  const byIata = resolveAirportForBARow([1, '2026-12-01', '010/BA.SS/DOK-CGK/XII/2026', 'PT A', 'Nama Lain', '', '1. Budi'], catalog);
  assert.equal(byIata.kode, 'CGK');
  assert.equal(byIata.matchedBy, 'iata');

  const byName = resolveAirportForBARow([2, '2026-12-01', '011/BA.SS/TANPA-KODE/XII/2026', 'PT B', 'Bandara Soekarno Hatta - Tangerang', '', '1. Budi'], catalog);
  assert.equal(byName.kode, 'CGK');
  assert.equal(byName.matchedBy, 'name');

  const unmapped = resolveAirportForBARow([3, '2026-12-01', '012/BA.SS/DOK-ZZZ/XII/2026', 'PT C', 'Bandar Udara ZZZ Baru', '', '1. Budi'], catalog);
  assert.equal(unmapped.matchedBy, 'unmapped');
  assert.equal(unmapped.kode, 'ZZZ');
});

test('aggregateBAToAirports computes per-airport status, PT grouping, and unmapped airports', () => {
  const sampleBA = [
    [1, '2026-11-01', '001/BA.SS/DOK-CGK/XI/2026', 'PT Alpha', 'Bandar Udara Internasional Soekarno-Hatta - Tangerang', 'https://drive.google.com/file/d/1/view', '1. Farhan'],
    [2, '2026-11-02', '002/BA.SS/DOK-CGK/XI/2026', 'PT Beta', 'Bandar Udara Soekarno Hatta Tangerang', '', '1. Hafizh'],
    [3, '2026-11-03', '003/BA.SS/DOK-DPS/XI/2026', 'PT Gamma', 'Bandar Udara I Gusti Ngurah Rai - Denpasar', 'https://drive.google.com/file/d/2/view', '1. Andy'],
    [4, '2026-11-04', '004/BA.SS/DOK-XYZ/XI/2026', 'PT Delta', 'Bandar Udara Fiktif XYZ', '', '1. Dedi'],
  ];

  const result = aggregateBAToAirports(sampleBA, [], { statusFilter: 'all', showEmptyAirports: false });
  assert.equal(result.summary.airportsWithBACount, 2);
  assert.equal(result.summary.uniquePTCount, 3);
  assert.equal(result.summary.totalBACount, 3);
  assert.equal(result.summary.unmappedCount, 1);

  const cgk = result.mappedAirports.find((a) => a.kode === 'CGK');
  assert.equal(cgk.totalPT, 2);
  assert.equal(cgk.totalBA, 2);
  assert.equal(cgk.markerStatus, 'pending');

  const dps = result.mappedAirports.find((a) => a.kode === 'DPS');
  assert.equal(dps.markerStatus, 'lengkap');
});

test('Code.gs respects Row 5 start, avoids appendRow, syncs numbering, extracts rich-text/formula hyperlinks, and updates via rowNumber', () => {
  const suratRows = [
    ['KOP 1'],
    ['KOP 2'],
    [''],
    ['No', 'Tanggal', 'Nomor Surat', 'Perihal', 'Dari', 'Kepada', 'Konseptor', 'ND', 'Dir', 'Dirjen', 'Acc'],
    [10, new Date(2026, 10, 1), '15/PBU-ND/XI/2026', 'Perihal A', 'Kasubdit 5', 'Dir Bandara', 'Farhan Rafiqi', 'Lihat ND', 'Lihat Dir', '', ''],
    // Pre-numbered empty formatted row at Row 6 (should be overwritten cleanly rather than jumping to Row 7!)
    [11, '', '', '', '', '', '', '', '', '', ''],
  ];
  const baRows = [
    ['KOP 1'],
    ['KOP 2'],
    [''],
    ['No.', 'Tanggal', 'Nomor BA', 'Nama PT', 'Cabang', 'Dokumen', 'PIC'],
    [5, new Date(2026, 10, 2), '008/BA.SS/DOK-SUB/XI/2026', 'PT Gapura', 'Bandar Udara Juanda - Surabaya', 'Link BA', '1. Farhan Rafiqi'],
    [6, '', '', '', '', '', ''],
  ];
  const masterRows = [
    ['Kode IATA', 'Nama Bandara'],
    ['CGK', 'Bandar Udara Internasional Soekarno-Hatta - Tangerang'],
  ];

  const suratSheet = createMockSheet(
    'Surat Keluar 2026',
    suratRows,
    { '5:8': 'https://drive.google.com/file/d/nd15/view' },
    { '5:9': '=HYPERLINK("https://drive.google.com/file/d/dir15/view","Surat Dir")' }
  );
  const baSheet = createMockSheet(
    'BA DOC Jasa Terkait 2026',
    baRows,
    { '5:6': 'https://drive.google.com/file/d/ba008/view' }
  );
  const masterSheet = createMockSheet('Master Bandara', masterRows);

  const ctx = loadCodeGsSandbox({
    'Surat Keluar 2026': suratSheet,
    'BA DOC Jasa Terkait 2026': baSheet,
    'Master Bandara': masterSheet,
  });

  // 1. Test doGet rich-text & formula hyperlink extraction + rowNumber
  const getSuratRes = JSON.parse(ctx.doGet({ parameter: { action: 'getSuratKeluar' } }).getContent());
  assert.equal(getSuratRes.status, 'success');
  assert.equal(getSuratRes.data.length, 1);
  assert.equal(getSuratRes.data[0][7], 'https://drive.google.com/file/d/nd15/view');
  assert.equal(getSuratRes.data[0][8], 'https://drive.google.com/file/d/dir15/view');
  assert.equal(getSuratRes.data[0][11], 5);

  const getBARes = JSON.parse(ctx.doGet({ parameter: { action: 'getBAJasaTerkait' } }).getContent());
  assert.equal(getBARes.data.length, 1);
  assert.equal(getBARes.data[0][5], 'https://drive.google.com/file/d/ba008/view');
  assert.equal(getBARes.data[0][7], 5);

  const ownerToken = loginAsOwner(ctx);

  // 2. Test addSuratKeluar writes to Row 6 (not Row 7), uses Col A max+1 (11) & Col C seq+1 (16), and exact A:K mapping
  const addSuratRes = postJson(ctx, {
    action: 'addSuratKeluar',
    token: ownerToken,
    tanggal: '2026-12-16',
    perihal: '  Uji Coba Surat  ',
    konseptor: '  Hafizh  ',
  });
  assert.equal(addSuratRes.status, 'success');
  assert.equal(addSuratRes.rowNumber, 6);
  assert.equal(addSuratRes.nomorSurat, '16/PBU-ND/XII/2026');
  assert.equal(suratSheet.rows[5][0], 11);
  assert.equal(suratSheet.rows[5][3], 'Uji Coba Surat');
  assert.equal(suratSheet.rows[5][4], 'Kasubdit 5');
  assert.equal(suratSheet.rows[5][5], 'Dir Bandara');
  assert.equal(suratSheet.rows[5][6], 'Hafizh');
  assert.equal(suratSheet.numberFormats['6:2'], 'd mmmm yyyy');
  assert.equal(ctx.__wasLockReleased(), true);

  // 3. Test addBAJasaTerkait writes to Row 6 with clean airport name, seq 009, and saves manual bandara coords
  const addBARes = postJson(ctx, {
    action: 'addBAJasaTerkait',
    token: ownerToken,
    tanggal: '2026-12-16',
    namaPT: 'PT Uji Terbang',
    kodeBandara: 'XYZ',
    lokasiBandara: '(XYZ) Bandar Udara Baru - Kota',
    picList: '1. Farhan Rafiqi\n2. Andy Bastian',
    isManualBandara: true,
    namaBandaraBaru: 'Bandar Udara Baru - Kota',
    lat: '-5.1234',
    lng: '119.5678',
    provinsi: 'Sulawesi Selatan',
  });
  assert.equal(addBARes.status, 'success');
  assert.equal(addBARes.rowNumber, 6);
  assert.equal(addBARes.nomorBA, '009/BA.SS/DOK-XYZ/XII/2026');
  assert.equal(baSheet.rows[5][0], 6);
  assert.equal(baSheet.rows[5][4], 'Bandar Udara Baru - Kota');
  assert.equal(baSheet.rows[5][6], '1. Farhan Rafiqi\n2. Andy Bastian');

  // 4. Test updateBAJasaTerkait uses rowNumber and preserves untouched columns
  const updBARes = postJson(ctx, {
    action: 'updateBAJasaTerkait',
    token: ownerToken,
    rowNumber: 6,
    nomorBA: '009/BA.SS/DOK-XYZ/XII/2026',
    namaPT: 'PT Uji Terbang Revisi',
  });
  assert.equal(updBARes.status, 'success');
  assert.equal(baSheet.rows[5][3], 'PT Uji Terbang Revisi');
  assert.equal(baSheet.rows[5][4], 'Bandar Udara Baru - Kota'); // preserved!
  assert.equal(baSheet.rows[5][6], '1. Farhan Rafiqi\n2. Andy Bastian'); // preserved!

  // 5. Test upgradeMasterBandaraWithCoords upgrades existing CGK without deleting it or XYZ
  const upgRes = ctx.upgradeMasterBandaraWithCoords();
  assert.equal(upgRes.status, 'success');
  const getBandaraRes = JSON.parse(ctx.doGet({ parameter: { action: 'getBandara' } }).getContent());
  const cgkEntry = getBandaraRes.data.find((b) => b.kode === 'CGK');
  const xyzEntry = getBandaraRes.data.find((b) => b.kode === 'XYZ');
  assert.equal(cgkEntry.lat, -6.125556);
  assert.equal(cgkEntry.provinsi, 'Banten');
  assert.equal(xyzEntry.lat, -5.1234);
  assert.equal(xyzEntry.lng, 119.5678);
});

test('getValidDocUrl normalizes http/https and protocol-less Drive/Docs URLs while rejecting empty/filenames', () => {
  assert.equal(getValidDocUrl('https://drive.google.com/file/d/abc/view'), 'https://drive.google.com/file/d/abc/view');
  assert.equal(getValidDocUrl('http://example.com/doc.pdf'), 'http://example.com/doc.pdf');
  assert.equal(getValidDocUrl('drive.google.com/file/d/abc/view'), 'https://drive.google.com/file/d/abc/view');
  assert.equal(getValidDocUrl('docs.google.com/document/d/xyz/edit'), 'https://docs.google.com/document/d/xyz/edit');
  assert.equal(getValidDocUrl(''), '');
  assert.equal(getValidDocUrl('-'), '');
  assert.equal(getValidDocUrl('null'), '');
  assert.equal(getValidDocUrl('undefined'), '');
  assert.equal(getValidDocUrl('ND_202_update.pdf'), '');

  const agg = aggregateBAToAirports([
    [1, '2026-12-01', '001/BA.SS/DOK-SUB/XII/2026', 'PT Test', 'Bandar Udara Juanda - Surabaya', 'drive.google.com/file/d/sub1/view', '1. Budi'],
  ]);
  const sub = agg.mappedAirports.find((a) => a.kode === 'SUB');
  assert.equal(sub.markerStatus, 'lengkap');
  assert.equal(sub.daftarPT[0].riwayatBA[0].fileUrl, 'https://drive.google.com/file/d/sub1/view');
});

test('Code.gs extractCellUrl resolves run-level RichText, protocol-less URLs, Drive Smart Chips (folder & global), and doPost returns uploaded URLs', () => {
  const suratRows = [
    ['KOP 1'],
    ['KOP 2'],
    [''],
    ['No', 'Tanggal', 'Nomor Surat', 'Perihal', 'Dari', 'Kepada', 'Konseptor', 'ND', 'Dir', 'Dirjen', 'Acc'],
    [1, new Date(2026, 10, 1), '1/PBU-ND/XI/2026', 'Uji Smart Chip & Run Link', 'Kasubdit 5', 'Dir Bandara', 'Farhan',
      'ND Laporan LoS 2026.pdf', // Smart Chip resolved via Drive folder index
      'Lihat sebagian teks',     // Run-level RichText link (direct null, run[1] has link)
      'drive.google.com/file/d/dirjen1/view', // Protocol-less Drive URL
      '-' // Empty placeholder -> must return ''
    ],
    [2, new Date(2026, 10, 2), '2/PBU-ND/XI/2026', 'Uji External Smart Chip', 'Kasubdit 5', 'Dir Bandara', 'Hafizh',
      'ND External Folder.pdf', // Resolved via DriveApp.getFilesByName
      'Nama File Tidak Ditemukan.pdf', // Unresolvable -> must return '' (not raw filename!)
      '', ''
    ],
  ];
  const baRows = [
    ['KOP 1'],
    ['KOP 2'],
    [''],
    ['No.', 'Tanggal', 'Nomor BA', 'Nama PT', 'Cabang', 'Dokumen', 'PIC'],
    [1, new Date(2026, 10, 3), '001/BA.SS/DOK-GTO/XI/2026', 'PT Maleo', 'Bandar Udara Djalaluddin - Gorontalo',
      'BA VERIFIKASI PT MALEO - GORONTALO.pdf', '1. Farhan'],
  ];

  const suratSheet = createMockSheet(
    'Surat Keluar 2026',
    suratRows,
    { '5:9': { direct: null, runs: [null, 'https://drive.google.com/file/d/run_dir_1/view'] } },
    {}
  );
  const baSheet = createMockSheet('BA DOC Jasa Terkait 2026', baRows, {}, {});

  const ctx = loadCodeGsSandbox(
    {
      'Surat Keluar 2026': suratSheet,
      'BA DOC Jasa Terkait 2026': baSheet,
    },
    {
      folderFilesById: {
        '1r8nIEbTO02s6z0Vho2Hdqjg0GOXe5cEV': [
          { name: 'ND Laporan LoS 2026.pdf', url: 'https://drive.google.com/file/d/chip_nd_1/view' },
        ],
        '16Lzah4zdj-Lsd5col1xEeR_SkUT_kAWk': [
          { name: 'BA VERIFIKASI PT MALEO - GORONTALO.pdf', url: 'https://drive.google.com/file/d/chip_ba_1/view' },
        ],
      },
      globalFilesByName: {
        'ND External Folder.pdf': ['https://drive.google.com/file/d/chip_ext_2/view'],
      },
    }
  );

  const suratRes = JSON.parse(ctx.doGet({ parameter: { action: 'getSuratKeluar' } }).getContent());
  assert.equal(suratRes.data.length, 2);
  assert.equal(suratRes.data[0][7], 'https://drive.google.com/file/d/chip_nd_1/view');
  assert.equal(suratRes.data[0][8], 'https://drive.google.com/file/d/run_dir_1/view');
  assert.equal(suratRes.data[0][9], 'https://drive.google.com/file/d/dirjen1/view');
  assert.equal(suratRes.data[0][10], '');
  assert.equal(suratRes.data[0][11], 5);
  assert.equal(suratRes.data[1][7], 'https://drive.google.com/file/d/chip_ext_2/view');
  assert.equal(suratRes.data[1][8], '');
  assert.equal(suratRes.data[1][11], 6);

  const baRes = JSON.parse(ctx.doGet({ parameter: { action: 'getBAJasaTerkait' } }).getContent());
  assert.equal(baRes.data.length, 1);
  assert.equal(baRes.data[0][5], 'https://drive.google.com/file/d/chip_ba_1/view');
  assert.equal(baRes.data[0][7], 5);

  // Verify updateSuratKeluar & updateBAJasaTerkait return clean URLs & invalidate Drive cache
  const ownerToken = loginAsOwner(ctx);
  const sampleBase64 = 'data:application/pdf;base64,' + Buffer.from('%PDF-1.4').toString('base64');
  const updSurat = postJson(ctx, {
    action: 'updateSuratKeluar',
    token: ownerToken,
    rowNumber: 6,
    noUrut: 2,
    nomorSurat: '2/PBU-ND/XI/2026',
    fileSuratDirektur: sampleBase64,
  });
  assert.equal(updSurat.status, 'success');
  assert.ok(updSurat.linkSurat.startsWith('https://drive.google.com/file/d/mock_SuratDir_2026_2_update.pdf'));
  assert.equal(suratSheet.rows[5][8], updSurat.linkSurat);

  const updBA = postJson(ctx, {
    action: 'updateBAJasaTerkait',
    token: ownerToken,
    rowNumber: 5,
    noUrut: 1,
    nomorBA: '001/BA.SS/DOK-GTO/XI/2026',
    fileBA: sampleBase64,
  });
  assert.equal(updBA.status, 'success');
  assert.ok(updBA.linkBA.startsWith('https://drive.google.com/file/d/mock_BA_2026_1_update.pdf'));
  assert.equal(baSheet.rows[4][5], updBA.linkBA);
  assert.ok(ctx.__getCacheInvalidatedCount() >= 2);
});

test('Code.gs multi-year 2026/2027 returns empty array for missing 2027 tabs and auto-creates Row 4 headers + Row 5 data on first write', () => {
  const surat2026 = createMockSheet('Surat Keluar 2026', [
    ['KOP 1'],
    ['KOP 2'],
    [''],
    ['No', 'Tanggal', 'Nomor Surat', 'Perihal', 'Dari', 'Kepada', 'Konseptor', 'ND', 'Dir', 'Dirjen', 'Acc'],
    [1, new Date(2026, 0, 10), '1/PBU-ND/I/2026', 'Surat 2026 Eksisting', 'Kasubdit 5', 'Dir Bandara', 'Farhan', 'https://drive.google.com/file/d/s2026/view', '', '', ''],
  ]);
  const ba2026 = createMockSheet('BA DOC Jasa Terkait 2026', [
    ['KOP 1'],
    ['KOP 2'],
    [''],
    ['No.', 'Tanggal', 'Nomor BA', 'Nama PT', 'Cabang', 'Dokumen', 'PIC'],
    [1, new Date(2026, 0, 11), '001/BA.SS/DOK-SUB/I/2026', 'PT 2026', 'Bandar Udara Juanda - Surabaya', 'https://drive.google.com/file/d/b2026/view', '1. Farhan'],
  ]);

  const sheetsMap = {
    'Surat Keluar 2026': surat2026,
    'BA DOC Jasa Terkait 2026': ba2026,
  };
  const ctx = loadCodeGsSandbox(sheetsMap);

  // 1. Missing 2027 sheets return clean empty arrays (no error!)
  const emptySurat2027 = JSON.parse(ctx.doGet({ parameter: { action: 'getSuratKeluar', year: '2027' } }).getContent());
  assert.equal(emptySurat2027.status, 'success');
  assert.equal(emptySurat2027.year, '2027');
  assert.deepEqual(emptySurat2027.data, []);

  const emptyBA2027 = JSON.parse(ctx.doGet({ parameter: { action: 'getBAJasaTerkait', year: '2027' } }).getContent());
  assert.equal(emptyBA2027.status, 'success');
  assert.equal(emptyBA2027.year, '2027');
  assert.deepEqual(emptyBA2027.data, []);

  // 2. First write to 2027 auto-creates tabs with Row 4 headers and writes at Row 5 starting at seq 1
  const ownerToken = loginAsOwner(ctx);
  const addSurat2027 = postJson(ctx, {
    action: 'addSuratKeluar',
    token: ownerToken,
    year: '2027',
    tanggal: '2027-01-15',
    perihal: 'Surat Perdana 2027',
    konseptor: 'Hafizh Nur Rafi Sarputra',
  });
  assert.equal(addSurat2027.status, 'success');
  assert.equal(addSurat2027.year, '2027');
  assert.equal(addSurat2027.rowNumber, 5);
  assert.equal(addSurat2027.nomorSurat, '1/PBU-ND/I/2027');
  assert.ok(sheetsMap['Surat Keluar 2027']);
  assert.equal(sheetsMap['Surat Keluar 2027'].rows[3][2], 'Nomor Surat');
  assert.equal(sheetsMap['Surat Keluar 2027'].rows[4][3], 'Surat Perdana 2027');

  const addBA2027 = postJson(ctx, {
    action: 'addBAJasaTerkait',
    token: ownerToken,
    year: '2027',
    tanggal: '2027-02-05',
    namaPT: 'PT Angkasa Baru 2027',
    kodeBandara: 'CGK',
    lokasiBandara: 'Bandar Udara Internasional Soekarno-Hatta - Tangerang',
    picList: '1. Farhan Rafiqi',
  });
  assert.equal(addBA2027.status, 'success');
  assert.equal(addBA2027.year, '2027');
  assert.equal(addBA2027.rowNumber, 5);
  assert.equal(addBA2027.nomorBA, '001/BA.SS/DOK-CGK/II/2027');
  assert.ok(sheetsMap['BA DOC Jasa Terkait 2027']);
  assert.equal(sheetsMap['BA DOC Jasa Terkait 2027'].rows[3][2], 'Nomor Berita Acara');

  // 3. Subsequent reads keep 2026 and 2027 strictly isolated
  const readSurat2027 = JSON.parse(ctx.doGet({ parameter: { action: 'getSuratKeluar', year: '2027' } }).getContent());
  assert.equal(readSurat2027.data.length, 1);
  assert.equal(readSurat2027.data[0][2], '1/PBU-ND/I/2027');

  const readSurat2026 = JSON.parse(ctx.doGet({ parameter: { action: 'getSuratKeluar', year: '2026' } }).getContent());
  assert.equal(readSurat2026.data.length, 1);
  assert.equal(readSurat2026.data[0][2], '1/PBU-ND/I/2026');
  assert.equal(readSurat2026.data[0][7], 'https://drive.google.com/file/d/s2026/view');
});

test('resolveAirportKey and buildAirportProfiles unify 4 non-SS-BUBU domains under airportProfiles[kodeIATA] with IATA markers and LOS subtypes', () => {
  const catalog = buildMergedMasterCatalog([]);

  // Reusable document-number IATA extraction across module formats
  assert.equal(extractIataFromDocumentNumber('084/BA.SS/DOK-UPG/XII/2026'), 'UPG');
  assert.equal(extractIataFromDocumentNumber('012/BA.LOS-TARIF/SUB/XI/2026'), 'SUB');
  assert.equal(extractIataFromDocumentNumber('005/DSP-CGK/X/2026'), 'CGK');
  assert.equal(extractIataFromDocumentNumber('009/BA.BLU/KNO/XII/2026'), 'KNO');
  assert.equal(extractIataFromDocumentNumber('004/KONSESI-DPS/X/2026'), 'DPS');

  const resolvedIata = resolveAirportKey('012/BA.LOS-TARIF/SUB/XI/2026', 'Nama Lain', catalog);
  assert.equal(resolvedIata.kode, 'SUB');
  assert.equal(resolvedIata.matchedBy, 'iata');

  const resolvedName = resolveAirportKey('TANPA-KODE/2026', 'Bandar Udara I Gusti Ngurah Rai - Denpasar', catalog);
  assert.equal(resolvedName.kode, 'DPS');
  assert.equal(resolvedName.matchedBy, 'name');

  // Verify exact 4 domains and explicit exclusion of SS BUBU
  assert.deepEqual(Object.keys(MAP_MODULE_META), ['jasaTerkait', 'standarPelayanan', 'los', 'konsesi']);
  assert.equal(MAP_MODULE_META.jasaTerkait.underConstruction, false);
  assert.equal(MAP_MODULE_META.standarPelayanan.underConstruction, true);
  assert.equal(MAP_MODULE_META.los.underConstruction, true);
  assert.equal(MAP_MODULE_META.konsesi.underConstruction, true);

  const moduleData = {
    standarPelayanan: [
      { nomorDokumen: '001/DSP-CGK/XI/2026', tanggal: '2026-11-10', bandara: 'Soekarno-Hatta', judul: 'Standar Pelayanan Terminal 3', fileUrl: 'https://drive.google.com/file/d/dsp1/view' },
    ],
    los: [
      { nomorDokumen: '002/LOS-BUBU/CGK/XI/2026', tanggal: '2026-11-11', bandara: 'Soekarno-Hatta', subType: 'bubu-upbu', fileUrl: 'https://drive.google.com/file/d/los1/view' },
      { nomorDokumen: '003/LOS-BLU/SUB/XI/2026', tanggal: '2026-11-12', bandara: 'Juanda', subType: 'blu', fileUrl: '' },
    ],
    konsesi: [
      { nomorDokumen: '004/KONSESI-CGK/XI/2026', tanggal: '2026-11-13', bandara: 'Soekarno-Hatta', fileUrl: 'https://drive.google.com/file/d/kon1/view' },
    ],
    // Must be completely ignored by map builder
    ssBubu: [
      { nomorDokumen: '099/SSBUBU-KNO/XI/2026', tanggal: '2026-11-14', bandara: 'Kualanamu', fileUrl: 'https://drive.google.com/file/d/ss1/view' },
    ],
    jasaTerkait: [
      [1, '2026-11-01', '001/BA.SS/DOK-CGK/XI/2026', 'PT Alpha', 'Bandar Udara Internasional Soekarno-Hatta - Tangerang', 'https://drive.google.com/file/d/1/view', '1. Farhan'],
      [2, '2026-11-02', '002/BA.SS/DOK-DPS/XI/2026', 'PT Beta', 'Bandar Udara I Gusti Ngurah Rai - Denpasar', '', '1. Hafizh'],
    ],
  };

  const allRes = buildAirportProfiles(moduleData, [], { statusFilter: 'all', showEmptyAirports: false });
  assert.ok(allRes.airportProfiles.CGK);
  assert.equal(allRes.airportProfiles.KNO, undefined, 'SS BUBU must never create or populate map markers');
  assert.equal(allRes.airportProfiles.CGK.markerLabel, 'CGK');
  assert.equal(allRes.airportProfiles.CGK.markerStatus, 'lengkap');
  assert.equal(allRes.airportProfiles.CGK.modules.jasaTerkait.length, 1);
  assert.equal(allRes.airportProfiles.CGK.modules.standarPelayanan.length, 1);
  assert.equal(allRes.airportProfiles.CGK.modules.los.length, 1);
  assert.equal(allRes.airportProfiles.CGK.moduleCounts.losBubuUpbu, 1);
  assert.equal(allRes.airportProfiles.CGK.modules.konsesi.length, 1);
  assert.equal(allRes.airportProfiles.CGK.totalDocuments, 4);
  assert.equal(allRes.airportProfiles.DPS.markerStatus, 'pending');
  assert.equal(allRes.airportProfiles.SUB.moduleCounts.losBlu, 1);
  assert.equal(allRes.airportProfiles.SUB.markerStatus, 'pending');
  assert.equal(allRes.mappedAirports.length, 3);

  // Status filter: pending only -> DPS & SUB
  const pendingRes = buildAirportProfiles(moduleData, [], { statusFilter: 'pending', showEmptyAirports: false });
  assert.equal(pendingRes.mappedAirports.length, 2);
});

test('Code.gs getAirportProfiles returns unified 4-domain non-SS-BUBU airportProfiles keyed by IATA', () => {
  const ba2026 = createMockSheet(
    'BA DOC Jasa Terkait 2026',
    [
      ['KOP 1'],
      ['KOP 2'],
      [''],
      ['No.', 'Tanggal', 'Nomor BA', 'Nama PT', 'Cabang', 'Dokumen', 'PIC'],
      [1, new Date(2026, 10, 12), '015/BA.SS/DOK-CGK/XI/2026', 'PT Jasa Angkasa', 'Bandar Udara Internasional Soekarno-Hatta - Tangerang', 'Link BA', '1. Farhan'],
    ],
    { '5:6': 'https://drive.google.com/file/d/cgk15/view' }
  );
  const masterSheet = createMockSheet('Master Bandara', [
    ['Kode IATA', 'Nama Bandara', 'Latitude', 'Longitude', 'Provinsi'],
    ['CGK', 'Bandar Udara Internasional Soekarno-Hatta - Tangerang', -6.125556, 106.655833, 'Banten'],
  ]);

  const ctx = loadCodeGsSandbox({
    'BA DOC Jasa Terkait 2026': ba2026,
    'Master Bandara': masterSheet,
  });

  const res = JSON.parse(ctx.doGet({ parameter: { action: 'getAirportProfiles', year: '2026' } }).getContent());
  assert.equal(res.status, 'success');
  assert.equal(res.year, '2026');
  assert.ok(res.airportProfiles.CGK);
  assert.equal(res.airportProfiles.CGK.kode, 'CGK');
  assert.equal(res.airportProfiles.CGK.modules.jasaTerkait.length, 1);
  assert.equal(res.airportProfiles.CGK.modules.jasaTerkait[0].fileUrl, 'https://drive.google.com/file/d/cgk15/view');
  assert.deepEqual(res.airportProfiles.CGK.modules.standarPelayanan, []);
  assert.deepEqual(res.airportProfiles.CGK.modules.los, []);
  assert.deepEqual(res.airportProfiles.CGK.modules.konsesi, []);
  assert.equal(res.airportProfiles.CGK.modules.ssBubu, undefined);
});

test('Exclusive Sidebar Accordion closes previous group on switch, closes on re-click, and closes all on single-menu navigation', () => {
  let active = null;

  // Open Konsesi
  active = resolveNextAccordionGroup(active, 'toggle', 'konsesi');
  assert.equal(active, 'konsesi');

  // Click Tarif Jasa Kebandarudaraan -> Konsesi auto-closes, only tarif is open
  active = resolveNextAccordionGroup(active, 'toggle', 'tarif');
  assert.equal(active, 'tarif');

  // Navigate to each Tarif sub-menu -> keeps ONLY tarif open
  for (const tarifRoute of ['tarif-bubu', 'tarif-blu', 'tarif-upbu']) {
    active = resolveNextAccordionGroup('konsesi', 'navigate', tarifRoute);
    assert.equal(active, 'tarif', `Expected tarif accordion open for route "${tarifRoute}"`);
  }

  // Click Laporan -> Tarif auto-closes, only Laporan is open
  active = resolveNextAccordionGroup(active, 'toggle', 'laporan');
  assert.equal(active, 'laporan');

  // Re-click Laporan -> closes completely
  active = resolveNextAccordionGroup(active, 'toggle', 'laporan');
  assert.equal(active, null);

  // Navigate to sub-menu inside Jasa Terkait -> opens ONLY jaster
  active = resolveNextAccordionGroup('tarif', 'navigate', 'ba-jaster');
  assert.equal(active, 'jaster');

  // Navigate to single-level menus -> closes all open accordions
  for (const singleRoute of ['dashboard', 'surat-keluar', 'agenda-kegiatan', 'peta-bandara', 'pending']) {
    active = resolveNextAccordionGroup('tarif', 'navigate', singleRoute);
    assert.equal(active, null, `Expected all accordions closed on single menu "${singleRoute}"`);
  }
});

test('computePendingSummary & filterPendingItems produce consistent counters across Surat Keluar, BA Verifikasi, and 0-count upcoming modules', () => {
  const sampleSurat = [
    [1, '2026-11-01', '1/PBU-ND/XI/2026', 'Surat Lengkap', 'Kasubdit 5', 'Dir', 'Farhan', 'https://drive.google.com/file/d/nd1/view', 'https://drive.google.com/file/d/dir1/view'],
    [2, '2026-11-02', '2/PBU-ND/XI/2026', 'Surat Pending Dir', 'Kasubdit 5', 'Dir', 'Hafizh', 'https://drive.google.com/file/d/nd2/view', ''],
    [3, '2026-11-03', '3/PBU-ND/XI/2026', 'Surat Kosong ND', 'Kasubdit 5', 'Dir', 'Andy', '', 'https://drive.google.com/file/d/dir3/view'],
    [4, '2026-11-04', '4/PBU-ND/XI/2026', 'Surat Belum Ada Berkas', 'Kasubdit 5', 'Dir', 'Dedi', '', ''],
  ];
  const sampleBA = [
    [1, '2026-11-01', '001/BA.SS/DOK-CGK/XI/2026', 'PT Lengkap', 'Bandar Udara Soekarno-Hatta', 'https://drive.google.com/file/d/ba1/view', '1. Farhan'],
    [2, '2026-11-05', '002/BA.SS/DOK-SUB/XI/2026', 'PT Pending BA', 'Bandar Udara Juanda - Surabaya', '', '1. Hafizh'],
  ];

  const summary = computePendingSummary(sampleSurat, sampleBA);
  assert.equal(summary.totalPending, 4);
  assert.equal(summary.suratPendingTotal, 3);
  assert.equal(summary.suratPendingDir, 1);
  assert.equal(summary.suratKosongND, 1);
  assert.equal(summary.suratBelumAdaBerkas, 1);
  assert.equal(summary.baBelumAdaBerkas, 1);

  assert.equal(summary.categoryCounts.all, 4);
  assert.equal(summary.categoryCounts['surat-keluar'], 3);
  assert.equal(summary.categoryCounts['ba-jaster'], 1);
  assert.equal(summary.categoryCounts.konsesi, 0);
  assert.equal(summary.categoryCounts.tarif, 0);
  assert.equal(summary.categoryCounts.los, 0);
  assert.equal(summary.categoryCounts.dsp, 0);
  assert.equal(summary.categoryCounts.ssbubu, 0);

  assert.equal(filterPendingItems(summary.items, { category: 'surat-keluar' }).length, 3);
  assert.equal(filterPendingItems(summary.items, { category: 'ba-jaster' }).length, 1);
  assert.equal(filterPendingItems(summary.items, { category: 'konsesi' }).length, 0);
  assert.equal(filterPendingItems(summary.items, { category: 'tarif' }).length, 0);
  assert.equal(filterPendingItems(summary.items, { category: 'all', query: 'juanda' }).length, 1);
});

test('buildDspMasterComparison pulls Master Bandara, computes coverage metrics, and paginates 5 rows by default', () => {
  const customMaster = [
    { kode: 'CGK', nama: 'Bandar Udara Internasional Soekarno-Hatta - Tangerang' },
    { kode: 'NEW', nama: 'Bandar Udara Nusantara Baru - IKN' },
  ];

  const res = buildDspMasterComparison(customMaster);
  assert.ok(res.summary.totalBandara >= 51);
  assert.equal(res.summary.sudahDsp, 0);
  assert.equal(res.summary.belumDsp, res.summary.totalBandara);
  assert.equal(res.summary.persentaseCakupan, 0);
  assert.ok(res.rows.some((r) => r.kode === 'NEW' && r.statusLabel === 'Belum Ada Data DSP'));

  const page1 = paginateList(res.rows, 1, 5);
  assert.equal(page1.pagedRows.length, 5);
  assert.equal(page1.startIdx, 1);
  assert.equal(page1.endIdx, 5);
  assert.ok(page1.totalPages >= 11);
});

test('Code.gs Auth & RBAC: seeds 27 Subdit 5 users with SHA-256 hash, enforces OWNER/ADMIN/USER permissions, and locks OWNER account', () => {
  const sheetsMap = {
    'Surat Keluar 2026': createMockSheet('Surat Keluar 2026', [
      ['KOP 1'],
      ['KOP 2'],
      [''],
      ['No', 'Tanggal', 'Nomor Surat', 'Perihal', 'Dari', 'Kepada', 'Konseptor', 'ND', 'Dir', 'Dirjen', 'Acc'],
    ]),
  };
  const ctx = loadCodeGsSandbox(sheetsMap);

  // 1. Login as OWNER triggers auto-seed of Master User (27 employees) with '@' NIP format & hashed password
  const ownerLogin = postJson(ctx, {
    action: 'login',
    nip: '200104132023101004',
    password: '123456',
  });
  assert.equal(ownerLogin.status, 'success');
  assert.ok(ownerLogin.token);
  assert.equal(ownerLogin.user.nama, 'FARHAN RAFIQI');
  assert.equal(ownerLogin.user.role, 'OWNER');
  assert.equal(ownerLogin.user.status, 'AKTIF');
  assert.equal('passwordHash' in ownerLogin.user, false);

  // Master User MUST exist ONLY in the isolated private Auth Spreadsheet, NEVER in the Operational Spreadsheet
  assert.equal(sheetsMap['Master User'], undefined, 'Master User must NEVER be created in operational spreadsheet');
  const masterSheet = ctx.__authSheetsMap['Master User'];
  assert.ok(masterSheet, 'Master User tab must be auto-created in private Auth Spreadsheet');
  assert.equal(masterSheet.rows.length, 28); // 1 header + 27 employees
  assert.equal(masterSheet.numberFormats['2:1'], '@');
  // Verify password is stored as per-user unique "salt$hash" (never plaintext '123456')
  const storedOwnerHash = String(masterSheet.rows.find((r) => r[0] === '200104132023101004')[4]);
  const storedAndyHash = String(masterSheet.rows.find((r) => r[0] === '198203262005021003')[4]);
  assert.match(storedOwnerHash, /^[a-f0-9]{32}\$[a-f0-9]{64}$/);
  assert.match(storedAndyHash, /^[a-f0-9]{32}\$[a-f0-9]{64}$/);
  assert.notEqual(storedOwnerHash, storedAndyHash, 'Two users with identical default password must produce distinct salt$hash values');
  assert.notEqual(storedOwnerHash, '123456');

  // Fauziah (empty NIP) is seeded as USER / NONAKTIF
  const fauziahRow = masterSheet.rows.find((r) => r[1] === 'FAUZIAH ISRAYANI PUTRI');
  assert.ok(fauziahRow);
  assert.equal(fauziahRow[0], '');
  assert.equal(fauziahRow[3], 'USER');
  assert.equal(fauziahRow[5], 'NONAKTIF');

  // 2. Wrong password rejected
  const badLogin = postJson(ctx, {
    action: 'login',
    nip: '200104132023101004',
    password: 'wrongpassword',
  });
  assert.equal(badLogin.status, 'error');
  assert.equal(badLogin.code, 401);

  // 3. Login as standard USER (Andy Bastian)
  const userLogin = postJson(ctx, {
    action: 'login',
    nip: '198203262005021003',
    password: '123456',
  });
  assert.equal(userLogin.status, 'success');
  assert.equal(userLogin.user.role, 'USER');

  // 4. USER cannot write Surat Keluar, BA, or access getUsers (must return 403)
  const userWriteAttempt = postJson(ctx, {
    action: 'addSuratKeluar',
    token: userLogin.token,
    tanggal: '2026-12-20',
    perihal: 'Percobaan User',
    konseptor: 'Andy Bastian',
  });
  assert.equal(userWriteAttempt.status, 'error');
  assert.equal(userWriteAttempt.code, 403);

  const userGetUsersAttempt = postJson(ctx, {
    action: 'getUsers',
    token: userLogin.token,
  });
  assert.equal(userGetUsersAttempt.status, 'error');
  assert.equal(userGetUsersAttempt.code, 403);

  // Unauthenticated mutation rejected with 401
  const noTokenWrite = postJson(ctx, {
    action: 'addSuratKeluar',
    tanggal: '2026-12-20',
    perihal: 'Tanpa Token',
    konseptor: 'Anonim',
  });
  assert.equal(noTokenWrite.status, 'error');
  assert.equal(noTokenWrite.code, 401);

  // 5. OWNER fetches getUsers (never exposes PasswordHash) and promotes Andy to ADMIN
  const getUsersRes = postJson(ctx, { action: 'getUsers', token: ownerLogin.token });
  assert.equal(getUsersRes.status, 'success');
  assert.equal(getUsersRes.data.length, 27);
  assert.equal(getUsersRes.data.every((u) => !('passwordHash' in u) && !('PasswordHash' in u)), true);

  const andyRecord = getUsersRes.data.find((u) => u.nip === '198203262005021003');
  const promoteRes = postJson(ctx, {
    action: 'updateUserRole',
    token: ownerLogin.token,
    targetRowNumber: andyRecord.rowNumber,
    targetNip: andyRecord.nip,
    newRole: 'ADMIN',
  });
  assert.equal(promoteRes.status, 'success');

  // Live verifySession immediately reflects ADMIN role for Andy
  const verifyAdminGet = JSON.parse(
    ctx.doGet({ parameter: { action: 'verifySession', token: userLogin.token } }).getContent()
  );
  assert.equal(verifyAdminGet.status, 'success');
  assert.equal(verifyAdminGet.user.role, 'ADMIN');

  // ADMIN can write data, but still gets 403 on OWNER endpoints
  const adminWriteOk = postJson(ctx, {
    action: 'addSuratKeluar',
    token: userLogin.token,
    tanggal: '2026-12-20',
    perihal: 'Surat Oleh Admin',
    konseptor: 'Andy Bastian',
  });
  assert.equal(adminWriteOk.status, 'success');

  const adminUsersDenied = postJson(ctx, {
    action: 'getUsers',
    token: userLogin.token,
  });
  assert.equal(adminUsersDenied.status, 'error');
  assert.equal(adminUsersDenied.code, 403);

  // 6. OWNER lock: cannot downgrade or deactivate 200104132023101004
  const ownerRecord = getUsersRes.data.find((u) => u.nip === '200104132023101004');
  const downgradeOwner = postJson(ctx, {
    action: 'updateUserRole',
    token: ownerLogin.token,
    targetRowNumber: ownerRecord.rowNumber,
    targetNip: ownerRecord.nip,
    newRole: 'ADMIN',
  });
  assert.equal(downgradeOwner.status, 'error');

  const deactivateOwner = postJson(ctx, {
    action: 'toggleUserStatus',
    token: ownerLogin.token,
    targetRowNumber: ownerRecord.rowNumber,
    targetNip: ownerRecord.nip,
    status: 'NONAKTIF',
  });
  assert.equal(deactivateOwner.status, 'error');

  // 7. OWNER adds new employee, changes password, resets password, deactivates & logs out
  const addEmp = postJson(ctx, {
    action: 'saveUser',
    token: ownerLogin.token,
    mode: 'add',
    nama: 'PEGAWAI BARU UJI',
    nip: '199901012026011001',
    pangkat: 'Penata Muda (III/a)',
    role: 'USER',
  });
  assert.equal(addEmp.status, 'success');

  const newEmpLogin = postJson(ctx, {
    action: 'login',
    nip: '199901012026011001',
    password: '123456',
  });
  assert.equal(newEmpLogin.status, 'success');

  const chgPwd = postJson(ctx, {
    action: 'changePassword',
    token: newEmpLogin.token,
    oldPassword: '123456',
    newPassword: 'PasswordBaru2026!',
  });
  assert.equal(chgPwd.status, 'success');

  const oldPwdRejected = postJson(ctx, {
    action: 'login',
    nip: '199901012026011001',
    password: '123456',
  });
  assert.equal(oldPwdRejected.status, 'error');

  const newPwdAccepted = postJson(ctx, {
    action: 'login',
    nip: '199901012026011001',
    password: 'PasswordBaru2026!',
  });
  assert.equal(newPwdAccepted.status, 'success');

  const resetRes = postJson(ctx, {
    action: 'resetUserPassword',
    token: ownerLogin.token,
    targetRowNumber: addEmp.user.rowNumber,
    targetNip: '199901012026011001',
  });
  assert.equal(resetRes.status, 'success');

  const afterResetLogin = postJson(ctx, {
    action: 'login',
    nip: '199901012026011001',
    password: '123456',
  });
  assert.equal(afterResetLogin.status, 'success');

  // Deactivating employee blocks login & invalidates active session
  const deactRes = postJson(ctx, {
    action: 'toggleUserStatus',
    token: ownerLogin.token,
    targetRowNumber: addEmp.user.rowNumber,
    targetNip: '199901012026011001',
    status: 'NONAKTIF',
  });
  assert.equal(deactRes.status, 'success');

  const inactiveVerify = postJson(ctx, {
    action: 'verifySession',
    token: afterResetLogin.token,
  });
  assert.equal(inactiveVerify.status, 'unauthorized');
  assert.equal(inactiveVerify.code, 401);

  // Logout invalidates token
  const logoutRes = postJson(ctx, { action: 'logout', token: ownerLogin.token });
  assert.equal(logoutRes.status, 'success');
  const postLogoutVerify = postJson(ctx, { action: 'verifySession', token: ownerLogin.token });
  assert.equal(postLogoutVerify.status, 'unauthorized');
  assert.equal(postLogoutVerify.code, 401);
});

test('Code.gs Isolated Auth DB: strict fail-closed error without AUTH_SPREADSHEET_ID, pepper + legacy fallback, login rate limiting, and setupAuthDatabase()', () => {
  // 1. Fail-closed isolation when AUTH_SPREADSHEET_ID is not configured
  const opSheetsUnconfigured = {};
  const unconfiguredCtx = loadCodeGsSandbox(opSheetsUnconfigured, { unconfiguredAuth: true });
  assert.throws(
    () => unconfiguredCtx.getAuthSpreadsheet(),
    /AUTH_SPREADSHEET_ID belum dikonfigurasi\. Isi ID Spreadsheet pribadi di Script Properties atau Code\.gs\./
  );
  const unconfiguredLogin = postJson(unconfiguredCtx, {
    action: 'login',
    nip: '200104132023101004',
    password: '123456',
  });
  assert.equal(unconfiguredLogin.status, 'error');
  assert.match(unconfiguredLogin.message, /AUTH_SPREADSHEET_ID belum dikonfigurasi/);
  assert.equal(opSheetsUnconfigured['Master User'], undefined, 'Must never fallback to operational spreadsheet');

  // 2. setupAuthDatabase() with AUTH_PEPPER configured
  const opSheets = {};
  const authSheets = {};
  const ctx = loadCodeGsSandbox(opSheets, {
    authSheetsMap: authSheets,
    scriptProperties: {
      AUTH_PEPPER: 'subdit5-secret-pepper-2026',
      SUBDIT5_AUTH_PASSWORD_SALT: 'legacy-global-salt-v1',
    },
  });

  const setupRes = ctx.setupAuthDatabase();
  assert.equal(setupRes.status, 'success');
  assert.equal(setupRes.totalUsers, 27);
  assert.equal(opSheets['Master User'], undefined);
  assert.ok(authSheets['Master User']);
  assert.ok(ctx.__logLines.some((line) => line.includes('[setupAuthDatabase]')));

  // 3. Legacy password hash fallback still authenticates cleanly
  const legacyDigest = crypto
    .createHash('sha256')
    .update('legacy-global-salt-v1' + 'LegacyPass2026')
    .digest('hex');
  const ceceRowIdx = authSheets['Master User'].rows.findIndex((r) => r[0] === '196912241993011001');
  assert.ok(ceceRowIdx >= 1);
  authSheets['Master User'].rows[ceceRowIdx][4] = legacyDigest;

  const legacyLogin = postJson(ctx, {
    action: 'login',
    nip: '196912241993011001',
    password: 'LegacyPass2026',
  });
  assert.equal(legacyLogin.status, 'success');
  assert.equal(legacyLogin.user.nama, 'CECE TARYA');

  // 4. Rate limiting: 5 consecutive failed logins trigger 5-minute lockout; success before 5 clears counter
  // 2 failures then success clears counter
  for (let i = 0; i < 2; i++) {
    const f = postJson(ctx, { action: 'login', nip: '198203262005021003', password: 'wrong' });
    assert.equal(f.status, 'error');
    assert.equal(f.code, 401);
  }
  assert.equal(ctx.__cacheStore.get('login_fail_198203262005021003'), '2');

  const okBeforeLimit = postJson(ctx, { action: 'login', nip: '198203262005021003', password: '123456' });
  assert.equal(okBeforeLimit.status, 'success');
  assert.equal(ctx.__cacheStore.has('login_fail_198203262005021003'), false, 'Successful login must clear fail counter');

  // Now fail 5 times in a row -> 5th attempt & subsequent valid attempt must be rejected with lockout message
  for (let i = 1; i <= 4; i++) {
    const f = postJson(ctx, { action: 'login', nip: '198203262005021003', password: 'wrong-' + i });
    assert.equal(f.status, 'error');
    assert.equal(f.code, 401);
  }
  const fifthFail = postJson(ctx, { action: 'login', nip: '198203262005021003', password: 'wrong-5' });
  assert.equal(fifthFail.status, 'error');
  assert.equal(fifthFail.message, 'Terlalu banyak percobaan gagal. Coba lagi dalam 5 menit.');

  // Even correct password is rejected during lockout
  const blockedValidAttempt = postJson(ctx, { action: 'login', nip: '198203262005021003', password: '123456' });
  assert.equal(blockedValidAttempt.status, 'error');
  assert.equal(blockedValidAttempt.message, 'Terlalu banyak percobaan gagal. Coba lagi dalam 5 menit.');
});

test('Code.gs Tahap 1: Log Aktivitas isolation in DB_Auth_Subdit5 & OWNER vs ADMIN vs USER visibility', () => {
  const opSheets = {
    'Surat Keluar 2026': createMockSheet('Surat Keluar 2026', [
      ['DAFTAR SURAT KELUAR'],
      [''],
      [''],
      ['No.', 'Tanggal', 'Nomor Surat', 'Perihal', 'Dari', 'Kepada', 'Keterangan / Konseptor', 'ND', 'Dir', 'Dirjen', 'Acc'],
    ]),
  };
  const authSheets = {};
  const ctx = loadCodeGsSandbox(opSheets, {
    authSheetsMap: authSheets,
    scriptProperties: {
      AUTH_PEPPER: 'unit-test-pepper',
    },
  });

  // setupAuthDatabase creates all 3 auth sheets inside private auth spreadsheet, never operational spreadsheet
  const setupRes = ctx.setupAuthDatabase();
  assert.equal(setupRes.status, 'success');
  assert.ok(authSheets['Master User'], 'Master User must exist in auth spreadsheet');
  assert.ok(authSheets['Log Aktivitas'], 'Log Aktivitas must exist in auth spreadsheet');
  assert.ok(authSheets['Akses Tarif BUBU'], 'Akses Tarif BUBU must exist in auth spreadsheet');
  assert.equal(opSheets['Log Aktivitas'], undefined, 'Log Aktivitas must NOT exist in operational spreadsheet');
  assert.equal(opSheets['Akses Tarif BUBU'], undefined, 'Akses Tarif BUBU must NOT exist in operational spreadsheet');

  const ownerToken = loginAsOwner(ctx);

  // Promote a second account to ADMIN (not in BUBU approvers) to test ADMIN visibility
  const promoteRes = postJson(ctx, {
    action: 'updateUserRole',
    token: ownerToken,
    nip: '198106232002121003',
    role: 'ADMIN',
  });
  assert.equal(promoteRes.status, 'success');

  // Perform an operational mutation (addSuratKeluar) so we have both Manajemen Pegawai & Surat Keluar logs
  const addSuratRes = postJson(ctx, {
    action: 'addSuratKeluar',
    token: ownerToken,
    year: '2026',
    tanggal: '2026-06-15',
    nomorSurat: 'UM.001/01/06/DBU-2026',
    perihal: 'Pengujian Log Aktivitas',
    dari: 'Subdit 5',
    kepada: 'Seluruh BUBU',
    keterangan: 'Konsep Uji',
  });
  assert.equal(addSuratRes.status, 'success');

  // Verify Log Aktivitas rows recorded in DB_Auth_Subdit5 with LOG-YYYYMMDD-HHmmss-XXXX ID & Jakarta timestamp
  const logRows = authSheets['Log Aktivitas'].rows.slice(1);
  assert.ok(logRows.length >= 2, 'Should record both UBAH_ROLE and TAMBAH logs');
  for (const r of logRows) {
    assert.match(String(r[0]), /^LOG-\d{8}-\d{6}-[A-Z0-9]{4}$/);
    assert.match(String(r[1]), /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
  }

  // OWNER sees all logs including Manajemen Pegawai / UBAH_ROLE
  const ownerLogs = postJson(ctx, { action: 'getActivityLogs', token: ownerToken });
  assert.equal(ownerLogs.status, 'success');
  assert.ok(ownerLogs.data.some((l) => l.modul === 'Manajemen Pegawai' && l.aksi === 'UBAH_ROLE'));
  assert.ok(ownerLogs.data.some((l) => l.modul === 'Surat Keluar' && l.aksi === 'TAMBAH'));

  // ADMIN sees operational logs, NEVER Manajemen Pegawai or admin-hidden actions (even if explicitly filtered)
  const adminLogin = postJson(ctx, { action: 'login', nip: '198106232002121003', password: '123456' });
  assert.equal(adminLogin.status, 'success');
  const adminLogs = postJson(ctx, { action: 'getActivityLogs', token: adminLogin.token });
  assert.equal(adminLogs.status, 'success');
  assert.ok(adminLogs.data.some((l) => l.modul === 'Surat Keluar' && l.aksi === 'TAMBAH'));
  assert.equal(
    adminLogs.data.some((l) => l.modul === 'Manajemen Pegawai' || l.aksi === 'UBAH_ROLE'),
    false,
    'ADMIN must never see Manajemen Pegawai or UBAH_ROLE logs'
  );
  // Attempting to explicitly filter modul='Manajemen Pegawai' as ADMIN returns 0 rows
  const adminProbe = postJson(ctx, {
    action: 'getActivityLogs',
    token: adminLogin.token,
    modul: 'Manajemen Pegawai',
  });
  assert.equal(adminProbe.status, 'success');
  assert.equal(adminProbe.data.length, 0);

  // Regular USER gets 403 Forbidden
  const userLogin = postJson(ctx, { action: 'login', nip: '198203262005021003', password: '123456' });
  assert.equal(userLogin.status, 'success');
  const userLogs = postJson(ctx, { action: 'getActivityLogs', token: userLogin.token });
  assert.equal(userLogs.status, 'error');
  assert.equal(userLogs.code, 403);
});

test('Code.gs Tahap 1 & Update 24 Jam: Tarif BUBU 24-hour persistence across logout, immutable ExpiresAt, legacy migration & expiry', () => {
  const authSheets = {
    // Simulasikan sheet lama (9 kolom tanpa ExpiresAt) untuk uji migrasi otomatis header kolom ke-10
    'Akses Tarif BUBU': createMockSheet('Akses Tarif BUBU', [
      ['RequestID', 'Timestamp', 'NIP', 'Nama', 'SessionTokenHash', 'Status', 'ProcessedByNIP', 'ProcessedByNama', 'ProcessedAt'],
      ['REQ-BUBU-LEGACY-01', '2026-04-01 08:00:00', '199001012015011001', 'PEGAWAI LEGACY', 'oldhash', 'APPROVED', '200104132023101004', 'FARHAN RAFIQI', '2026-04-01 08:15:00'],
    ]),
  };
  const ctx = loadCodeGsSandbox({}, {
    authSheetsMap: authSheets,
    scriptProperties: {
      AUTH_PEPPER: 'unit-test-pepper',
    },
  });
  ctx.setupAuthDatabase();

  // Pastikan ensureBubuAccessSheet otomatis menambahkan header ExpiresAt di kolom ke-10 (J)
  ctx.ensureBubuAccessSheet();
  assert.equal(authSheets['Akses Tarif BUBU'].rows[0][9], 'ExpiresAt', 'Kolom ke-10 wajib otomatis terisi header ExpiresAt');
  // Fallback legacy row tanpa kolom ExpiresAt -> Timestamp + 24 jam
  const legacyRead = ctx.readAllBubuAccessRequests();
  assert.equal(legacyRead.requests[0].expiresAt, '2026-04-02 08:00:00');

  const ownerToken = loginAsOwner(ctx); // 200104132023101004 (OWNER + Approver)

  // Promote a non-approver pegawai to ADMIN to verify only the 4 designated NIPs can approve
  postJson(ctx, { action: 'updateUserRole', token: ownerToken, nip: '198106232002121003', role: 'ADMIN' });
  const nonApproverAdminLogin = postJson(ctx, { action: 'login', nip: '198106232002121003', password: '123456' });
  assert.equal(nonApproverAdminLogin.status, 'success');

  // Approver #2 (CECE TARYA - 196912241993011001)
  const approver2Login = postJson(ctx, { action: 'login', nip: '196912241993011001', password: '123456' });
  assert.equal(approver2Login.status, 'success');

  // Bypass check: OWNER, non-approver ADMIN, and Approver #2 all bypass lock directly
  assert.equal(postJson(ctx, { action: 'checkBubuAccess', token: ownerToken }).hasAccess, true);
  assert.equal(postJson(ctx, { action: 'checkBubuAccess', token: nonApproverAdminLogin.token }).hasAccess, true);
  assert.equal(postJson(ctx, { action: 'checkBubuAccess', token: approver2Login.token }).hasAccess, true);

  // Regular USER starts locked and getTarifBubu returns 403
  const userLogin = postJson(ctx, { action: 'login', nip: '198203262005021003', password: '123456' });
  assert.equal(userLogin.status, 'success');

  const t0 = new Date('2026-06-10T03:00:00Z'); // 2026-06-10 10:00:00 WIB
  const tApprove = new Date('2026-06-10T06:00:00Z'); // 3 jam kemudian: 2026-06-10 13:00:00 WIB
  const tStillValid = new Date('2026-06-11T02:59:00Z'); // 23 jam 59 menit: masih berlaku
  const tExpired = new Date('2026-06-11T03:00:05Z'); // 24 jam + 5 detik: kedaluwarsa

  const initialCheck = JSON.parse(ctx.handleCheckBubuAccessRequest(userLogin.token, { _nowDate: t0 }).getContent());
  assert.equal(initialCheck.hasAccess, false);
  assert.equal(initialCheck.accessStatus, 'NONE');

  const blockedTarif = postJson(ctx, { action: 'getTarifBubu', token: userLogin.token });
  assert.equal(blockedTarif.status, 'error');
  assert.equal(blockedTarif.code, 403);

  // USER requests access at t0 -> ExpiresAt = t0 + 24 jam (2026-06-11 10:00:00 WIB)
  const req1 = JSON.parse(ctx.handleRequestBubuAccess(userLogin.token, { _nowDate: t0 }).getContent());
  assert.equal(req1.status, 'success');
  assert.equal(req1.accessStatus, 'PENDING');
  assert.equal(req1.requestedAt, '2026-06-10 10:00:00');
  assert.equal(req1.expiresAt, '2026-06-11 10:00:00');
  assert.equal(req1.remainingSeconds, 86400);
  assert.ok(req1.requestId);

  // Idempotent duplicate request by same NIP returns existing PENDING row
  const req2 = JSON.parse(ctx.handleRequestBubuAccess(userLogin.token, { _nowDate: tApprove }).getContent());
  assert.equal(req2.status, 'success');
  assert.equal(req2.alreadyExists, true);
  assert.equal(req2.requestId, req1.requestId);

  const userBubuRow = authSheets['Akses Tarif BUBU'].rows[2];
  assert.equal(userBubuRow[0], req1.requestId);
  assert.equal(userBubuRow[9], '2026-06-11 10:00:00');
  assert.notEqual(userBubuRow[4], userLogin.token, 'Plaintext session token must NEVER be stored in spreadsheet');
  assert.match(String(userBubuRow[4]), /^[a-f0-9]{64}$/, 'SessionTokenHash must be 64-char SHA-256 hex');

  // Non-approver ADMIN cannot approve BUBU request (403)
  const deniedApprove = JSON.parse(ctx.handleProcessBubuAccess(nonApproverAdminLogin.token, {
    requestId: req1.requestId,
    decision: 'APPROVED',
    _nowDate: tApprove,
  }).getContent());
  assert.equal(deniedApprove.status, 'error');
  assert.equal(deniedApprove.code, 403);

  // Approver #1 approves 3 hours later -> ExpiresAt MUST remain exact Timestamp + 24h (never extended!)
  const approve1 = JSON.parse(ctx.handleProcessBubuAccess(ownerToken, {
    requestId: req1.requestId,
    decision: 'APPROVED',
    _nowDate: tApprove,
  }).getContent());
  assert.equal(approve1.status, 'success');
  assert.equal(approve1.decision, 'APPROVED');
  assert.equal(approve1.statusLabel, 'Sudah diproses oleh Admin');
  assert.equal(approve1.expiresAt, '2026-06-11 10:00:00');
  assert.equal(authSheets['Akses Tarif BUBU'].rows[2][9], '2026-06-11 10:00:00', 'Approval must NOT modify ExpiresAt');

  // Approver #2 attempts to process the same request -> race-safe already_processed
  const approve2 = JSON.parse(ctx.handleProcessBubuAccess(approver2Login.token, {
    requestId: req1.requestId,
    decision: 'REJECTED',
    _nowDate: tApprove,
  }).getContent());
  assert.equal(approve2.status, 'already_processed');
  assert.equal(approve2.message, 'Sudah diproses oleh Admin');

  // Logout MUST NOT touch Akses Tarif BUBU (persisten 24 jam, tidak ada EXPIRED_LOGOUT)
  const logoutRes = postJson(ctx, { action: 'logout', token: userLogin.token });
  assert.equal(logoutRes.status, 'success');
  assert.equal(authSheets['Akses Tarif BUBU'].rows[2][5], 'APPROVED', 'Logout must NOT expire BUBU access');

  // Re-login with a brand new session token within 24h -> STILL UNLOCKED & notifications remain visible!
  const userRelogin = postJson(ctx, { action: 'login', nip: '198203262005021003', password: '123456' });
  assert.equal(userRelogin.status, 'success');
  assert.notEqual(userRelogin.token, userLogin.token);

  const reloginCheck = JSON.parse(ctx.handleCheckBubuAccessRequest(userRelogin.token, { _nowDate: tStillValid }).getContent());
  assert.equal(reloginCheck.hasAccess, true, 'USER must remain unlocked after logout & re-login within 24 hours');
  assert.equal(reloginCheck.accessStatus, 'APPROVED');
  assert.equal(reloginCheck.requestedAt, '2026-06-10 10:00:00');
  assert.equal(reloginCheck.expiresAt, '2026-06-11 10:00:00');
  assert.equal(reloginCheck.remainingSeconds, 60);

  const guardValid = ctx.requireBubuTabAccess(userRelogin.token, { _nowDate: tStillValid });
  assert.equal(guardValid.ok, true);

  // Calling requestBubuAccess again with new session token while APPROVED & active returns existing row
  const dupActiveReq = JSON.parse(ctx.handleRequestBubuAccess(userRelogin.token, { _nowDate: tStillValid }).getContent());
  assert.equal(dupActiveReq.alreadyExists, true);
  assert.equal(dupActiveReq.hasAccess, true);
  assert.equal(dupActiveReq.accessStatus, 'APPROVED');
  assert.equal(dupActiveReq.requestId, req1.requestId);

  // USER notifications after re-login still show BUBU_ACCESS_APPROVED matched by NIP within 24h
  const reloginNotifs = JSON.parse(ctx.handleGetNotificationsRequest(userRelogin.token, { _nowDate: tStillValid }).getContent());
  assert.equal(reloginNotifs.status, 'success');
  const approvedNotifAfterRelogin = reloginNotifs.notifications.find((n) => n.type === 'BUBU_ACCESS_APPROVED');
  assert.ok(approvedNotifAfterRelogin, 'USER must still see approval notification after re-login within 24h');
  assert.equal(reloginNotifs.bubuAccess.hasAccess, true);
  assert.equal(reloginNotifs.bubuAccess.expiresAt, '2026-06-11 10:00:00');

  // After 24 hours -> automatically marked EXPIRED and access is revoked
  const expiredCheck = JSON.parse(ctx.handleCheckBubuAccessRequest(userRelogin.token, { _nowDate: tExpired }).getContent());
  assert.equal(expiredCheck.hasAccess, false);
  assert.equal(expiredCheck.accessStatus, 'EXPIRED');
  assert.equal(expiredCheck.remainingSeconds, 0);
  assert.equal(authSheets['Akses Tarif BUBU'].rows[2][5], 'EXPIRED');

  const guardExpired = ctx.requireBubuTabAccess(userRelogin.token, { _nowDate: tExpired });
  assert.equal(guardExpired.ok, false);

  // After expiry, USER can submit a fresh request -> new PENDING row
  const reqFresh = JSON.parse(ctx.handleRequestBubuAccess(userRelogin.token, { _nowDate: tExpired }).getContent());
  assert.equal(reqFresh.status, 'success');
  assert.equal(reqFresh.accessStatus, 'PENDING');
  assert.notEqual(reqFresh.requestId, req1.requestId);

  // If Admin tries to approve that PENDING request after its 24h window -> marked EXPIRED & rejected cleanly
  const tFreshExpired = new Date(tExpired.getTime() + 24 * 60 * 60 * 1000 + 60 * 1000);
  const approverNotifsExpired = JSON.parse(ctx.handleGetNotificationsRequest(ownerToken, { _nowDate: tFreshExpired }).getContent());
  assert.equal(
    approverNotifsExpired.notifications.find((n) => n.meta && n.meta.requestId === reqFresh.requestId && n.type === 'BUBU_ACCESS_REQUEST'),
    undefined,
    'Expired PENDING request must not appear in Approver active request notifications'
  );

  const approveExpiredRes = JSON.parse(ctx.handleProcessBubuAccess(ownerToken, {
    requestId: reqFresh.requestId,
    decision: 'APPROVED',
    _nowDate: tFreshExpired,
  }).getContent());
  assert.equal(approveExpiredRes.status, 'error');
  assert.equal(approveExpiredRes.accessStatus, 'EXPIRED');
  assert.equal(approveExpiredRes.message, 'Permintaan akses telah kedaluwarsa (melewati batas 24 jam).');
  assert.equal(authSheets['Akses Tarif BUBU'].rows[3][5], 'EXPIRED');
});

test('Code.gs Tahap 1: DSP granular permissions, logBeforeDelete snapshot, and getNotifications payloads', () => {
  const opSheets = {
    'BA DOC Jasa Terkait 2026': createMockSheet('BA DOC Jasa Terkait 2026', [
      ['DAFTAR BA'],
      [''],
      [''],
      ['No.', 'Tanggal', 'Nomor Berita Acara', 'Nama PT', 'Cabang (Bandara)', 'Dokumen', 'PIC'],
      [1, '2026-05-01', '001/BA.SS/DOK-CGK/V/2026', 'PT Pending Uji', 'CGK', '', '1. Farhan'],
    ]),
  };
  const authSheets = {};
  const ctx = loadCodeGsSandbox(opSheets, {
    authSheetsMap: authSheets,
    scriptProperties: {
      AUTH_PEPPER: 'unit-test-pepper',
    },
  });
  ctx.setupAuthDatabase();

  const activeUser = { nip: '198203262005021003', nama: 'PEGAWAI UJI', role: 'USER', status: 'AKTIF' };
  const inactiveUser = { nip: '198203262005021003', nama: 'PEGAWAI NONAKTIF', role: 'USER', status: 'NONAKTIF' };
  const activeAdmin = { nip: '198106232002121003', nama: 'ADMIN UJI', role: 'ADMIN', status: 'AKTIF' };

  // DSP full access for all AKTIF accounts across CREATE/UPDATE/UPLOAD/DELETE
  for (const act of ['CREATE', 'UPDATE', 'UPLOAD', 'DELETE']) {
    assert.equal(ctx.canMutateModule(activeUser, 'DSP', act), true, `USER AKTIF must be allowed ${act} on DSP`);
    assert.equal(ctx.canMutateModule(activeUser, 'dsp-asistensi', act), true);
    assert.equal(ctx.canMutateModule(inactiveUser, 'DSP', act), false, 'NONAKTIF user must be denied DSP mutation');
  }
  // Non-DSP modules remain OWNER/ADMIN only
  assert.equal(ctx.canMutateModule(activeUser, 'SURAT_KELUAR', 'CREATE'), false);
  assert.equal(ctx.canMutateModule(activeUser, 'JASA_TERKAIT', 'UPDATE'), false);
  assert.equal(ctx.canMutateModule(activeAdmin, 'SURAT_KELUAR', 'CREATE'), true);

  // logBeforeDelete writes compact snapshot before delete
  const loggedDel = ctx.logBeforeDelete(activeUser, 'DSP - Berita Acara Asistensi', 'DSP/001/2026', {
    bandara: 'Bandar Udara Soekarno-Hatta',
    status: 'SELESAI',
  });
  assert.match(String(loggedDel), /^LOG-\d{8}-\d{6}-[A-Z0-9]{4}$/);
  const delRow = authSheets['Log Aktivitas'].rows[authSheets['Log Aktivitas'].rows.length - 1];
  assert.equal(delRow[5], 'DSP - Berita Acara Asistensi');
  assert.equal(delRow[6], 'HAPUS');
  assert.equal(delRow[7], 'DSP/001/2026');
  assert.ok(String(delRow[8]).includes('Hapus baris'));
  assert.ok(String(delRow[8]).includes('Bandar Udara Soekarno-Hatta'));

  // getNotifications payload check: USER creates BUBU request -> Approver sees PENDING actionRequired + Operational Pending
  const ownerToken = loginAsOwner(ctx);
  const userLogin = postJson(ctx, { action: 'login', nip: '198203262005021003', password: '123456' });
  const reqRes = postJson(ctx, { action: 'requestBubuAccess', token: userLogin.token });
  assert.equal(reqRes.status, 'success');

  const approverNotifs = postJson(ctx, { action: 'getNotifications', token: ownerToken });
  assert.equal(approverNotifs.status, 'success');
  const pendingReqNotif = approverNotifs.notifications.find((n) => n.type === 'BUBU_ACCESS_REQUEST');
  assert.ok(pendingReqNotif, 'Approver must receive PENDING BUBU_ACCESS_REQUEST notification');
  assert.equal(pendingReqNotif.actionRequired, true);
  assert.equal(pendingReqNotif.targetMenu, 'tarif-bubu');
  assert.equal(pendingReqNotif.meta.requestId, reqRes.requestId);

  const opPendingNotif = approverNotifs.notifications.find((n) => n.type === 'OPERATIONAL_PENDING');
  assert.equal(opPendingNotif, undefined, 'OPERATIONAL_PENDING must NEVER appear in getNotifications after Tahap 2');

  // Approve -> USER receives BUBU_ACCESS_RESULT (APPROVED) in active session; Approver sees processed statusLabel
  postJson(ctx, {
    action: 'processBubuAccess',
    token: ownerToken,
    requestId: reqRes.requestId,
    decision: 'APPROVED',
  });

  const userNotifs = postJson(ctx, { action: 'getNotifications', token: userLogin.token });
  assert.equal(userNotifs.status, 'success');
  const resultNotif = userNotifs.notifications.find((n) => n.type === 'BUBU_ACCESS_APPROVED');
  assert.ok(resultNotif, 'USER must receive BUBU_ACCESS_APPROVED notification after approval');
  assert.equal(resultNotif.meta.decision, 'APPROVED');
  assert.equal(resultNotif.targetMenu, 'tarif-bubu');

  const approverNotifsAfter = postJson(ctx, { action: 'getNotifications', token: ownerToken });
  const processedNotif = approverNotifsAfter.notifications.find((n) => n.id === `BUBU-PROC-${reqRes.requestId}`);
  assert.ok(processedNotif, 'Approver should still see 24h processed item');
  assert.equal(processedNotif.actionRequired, false);
  assert.equal(processedNotif.statusLabel, 'Sudah diproses oleh Admin');
});

test('Code.gs Tahap 2: getSpreadsheetBySource Script Properties priority, fallback, memoization & clear error', () => {
  const customDspId = 'custom-script-prop-dsp-id';
  const customDspSheet = createMockSheet('Acceptance 2026', []);
  const customDspSs = {
    getId: () => customDspId,
    getName: () => 'Custom DSP Override',
    getSheets: () => [customDspSheet],
    getSheetByName: (n) => (n === 'Acceptance 2026' ? customDspSheet : null),
    insertSheet: () => customDspSheet,
  };

  const ctx = loadCodeGsSandbox({}, {
    scriptProperties: { SS_DSP_ID: customDspId },
    extraSpreadsheetsById: { [customDspId]: customDspSs },
  });

  // 1. Script Property SS_DSP_ID takes priority over fallback constant & memoizes openById
  const s1 = ctx.getSpreadsheetBySource('dsp');
  const s2 = ctx.getSpreadsheetBySource('dsp');
  assert.equal(s1.getId(), customDspId);
  assert.equal(s2.getId(), customDspId);
  assert.equal(ctx.__openByIdCalls.filter((id) => id === customDspId).length, 1, 'getSpreadsheetBySource must memoize per execution');

  // 2. Agenda falls back to DATA_SOURCE_DEFAULTS.agenda.fallbackId when SS_AGENDA_ID not set
  const agSs = ctx.getSpreadsheetBySource('agenda');
  assert.equal(agSs.getId(), '1zVumk-UiR2qvYj7fso48Mz98YEIvsdOO4fhTomKmi2I');

  // 3. Invalid ID throws clear Indonesian permission/ID error
  const badCtx = loadCodeGsSandbox({}, {
    scriptProperties: { SS_DSP_ID: 'invalid-unshared-id' },
  });
  assert.throws(
    () => badCtx.getSpreadsheetBySource('dsp'),
    /Gagal membuka Spreadsheet sumber "dsp"/
  );
});

test('Code.gs Tahap 2: DSP Multi-Tab read, dynamic header detection, rich-text links, and full USER CRUD + Upload + logBeforeDelete', () => {
  const dspSheets = {
    'Acceptance 2026': createMockSheet(
      'Acceptance 2026',
      [
        ['DOKUMEN STANDAR PELAYANAN 2026'],
        [''],
        ['No', 'Bandar Udara', 'Nomor Lembar Penerimaan', 'Nomor Dokumen Standar Pelayanan', 'PIC', 'Tanggal', 'WILKER', 'Ket'],
        [1, 'Bandar Udara Soekarno-Hatta', 'LP.001/DSP/2026', 'DSP-CGK-01\nDSP-CGK-02\nDSP-CGK-03\nDSP-CGK-04', 'Farhan', new Date(2026, 2, 15), 'OBU I', 'Lengkap'],
        ['', '', '', '', '', '', '', ''], // Blank row must be skipped
      ],
      { '4:3': 'https://drive.google.com/file/d/dsp_cgk_2026/view' }
    ),
    'Acceptance 2025': createMockSheet(
      'Acceptance 2025',
      [
        ['JUDUL'],
        ['SUBJUDUL'],
        [''],
        ['No', 'Bandar Udara', 'Nomor Lembar Penerimaan', 'Nomor Dokumen Standar Pelayanan', 'PIC', 'Tanggal', 'WILKER', 'Ket'], // Row 4 header!
        [1, 'Bandar Udara Juanda', 'LP.010/DSP/2025', 'DSP-SUB-2025', 'Andy', '2025-11-20', 'OBU III', 'Arsip'],
      ]
    ),
    'Acceptance Addendum 2026': createMockSheet(
      'Acceptance Addendum 2026',
      [
        ['AMANDEMEN DSP 2026'],
        [''],
        ['No', 'Bandar Udara', 'Nomor Lembar Penerimaan', 'Nomor Dokumen Standar Pelayanan', 'PIC', 'Tanggal', 'WILKER', 'Ket'],
        [1, 'Bandar Udara I Gusti Ngurah Rai', 'ADD.001/DSP/2026', 'DSP-DPS-AMD-1', 'Hafizh', '2026-04-01', 'OBU IV', 'Amandemen 1'],
      ]
    ),
  };

  const authSheets = {};
  const ctx = loadCodeGsSandbox({}, { authSheetsMap: authSheets, dspSheetsMap: dspSheets });
  ctx.setupAuthDatabase();

  // Regular USER account MUST have full CRUD + Upload + Delete access on DSP
  const userLogin = postJson(ctx, { action: 'login', nip: '198203262005021003', password: '123456' });
  assert.equal(userLogin.status, 'success');
  assert.equal(userLogin.user.role, 'USER');

  // 1. Read ACCEPTANCE across 2026 & 2025 (detects header row 3 & row 4, skips blank rows, extracts rich-text URL)
  const getAcc = postJson(ctx, { action: 'getDspData', token: userLogin.token, category: 'ACCEPTANCE', year: 'ALL' });
  assert.equal(getAcc.status, 'success');
  assert.equal(getAcc.total, 2);
  assert.deepEqual(getAcc.availableYears, ['2026', '2025']);
  assert.deepEqual(getAcc.availableWilker, ['OBU I', 'OBU III']);
  assert.equal(getAcc.data[0].bandarUdara, 'Bandar Udara Soekarno-Hatta');
  assert.equal(getAcc.data[0].tanggal, '15 Maret 2026');
  assert.equal(getAcc.data[0].linkBerkas, undefined, 'DSP no longer exposes linkBerkas');
  assert.equal(getAcc.data[1].bandarUdara, 'Bandar Udara Juanda');
  assert.equal(getAcc.data[1].rowNumber, 5);

  // 2. Read ADDENDUM only
  const getAdd = postJson(ctx, { action: 'getDspData', token: userLogin.token, category: 'ADDENDUM', year: 'ALL' });
  assert.equal(getAdd.status, 'success');
  assert.equal(getAdd.total, 1);
  assert.equal(getAdd.data[0].bandarUdara, 'Bandar Udara I Gusti Ngurah Rai');

  // 3. USER creates new DSP record
  const created = postJson(ctx, {
    action: 'createDspRecord',
    token: userLogin.token,
    category: 'ACCEPTANCE',
    year: '2026',
    bandarUdara: 'Bandar Udara Kualanamu',
    nomorLembar: 'LP.002/DSP/2026',
    nomorDsp: 'DSP-KNO-01',
    pic: 'Andy Bastian',
    tanggal: '2026-07-10',
    wilker: 'OBU II',
    ket: 'Baru Ditambahkan',
  });
  assert.equal(created.status, 'success');
  assert.equal(created.sheetName, 'Acceptance 2026');
  assert.ok(created.rowNumber >= 5);

  // 4. uploadDspFile is disabled (returns 410) after DSP overhaul
  const samplePdfB64 = 'data:application/pdf;base64,' + Buffer.from('%PDF-1.4 DSP').toString('base64');
  const uploaded = postJson(ctx, {
    action: 'uploadDspFile',
    token: userLogin.token,
    sheetName: 'Acceptance 2026',
    rowNumber: created.rowNumber,
    fileData: samplePdfB64,
    fileName: 'LP_KNO_2026.pdf',
    mimeType: 'application/pdf',
  });
  assert.equal(uploaded.status, 'error');
  assert.equal(uploaded.code, 410);
  assert.equal(dspSheets['Acceptance 2026'].rows[created.rowNumber - 1][1], 'Bandar Udara Kualanamu');

  // 5. USER updates DSP record
  const updated = postJson(ctx, {
    action: 'updateDspRecord',
    token: userLogin.token,
    sheetName: 'Acceptance 2026',
    rowNumber: created.rowNumber,
    bandarUdara: 'Bandar Udara Internasional Kualanamu',
    nomorLembar: 'LP.002-REV/DSP/2026',
    nomorDsp: 'DSP-KNO-01-REV',
    pic: 'Andy Bastian',
    tanggal: '2026-07-11',
    wilker: 'OBU II',
    ket: 'Revisi',
  });
  assert.equal(updated.status, 'success');
  assert.equal(dspSheets['Acceptance 2026'].rows[created.rowNumber - 1][1], 'Bandar Udara Internasional Kualanamu');

  // 6. USER deletes DSP record -> logBeforeDelete snapshot written + row physically deleted
  const beforeRowsLen = dspSheets['Acceptance 2026'].rows.length;
  const deleted = postJson(ctx, {
    action: 'deleteDspRecord',
    token: userLogin.token,
    sheetName: 'Acceptance 2026',
    rowNumber: created.rowNumber,
  });
  assert.equal(deleted.status, 'success');
  assert.equal(dspSheets['Acceptance 2026'].rows.length, beforeRowsLen - 1);
  const delLog = authSheets['Log Aktivitas'].rows.slice(1).find((r) => r[6] === 'HAPUS' && String(r[7]).includes('LP.002-REV/DSP/2026'));
  assert.ok(delLog, 'deleteDspRecord must write HAPUS snapshot via logBeforeDelete');
});

test('Code.gs Tahap 2: Agenda 2027 flat CRUD, OWNER/ADMIN RBAC, differential participant notifs, active users privacy & Legacy 4-row read-only parser', () => {
  const agendaSheets = {
    'Agenda 2026': createMockSheet('Agenda 2026', [
      ['AGENDA KEGIATAN MINGGU I JANUARI 2026', '', '', '', ''],
      ['NO', 'TANGGAL / TEMPAT', 'ACARA', 'PESERTA', 'KETERANGAN'],
      [1, '12 Januari 2026', 'Rapat Pembahasan Tarif BUBU', 'Farhan, Andy', 'Offline'],
      ['', 'Senin', '', '', ''],
      ['', '09.00 - 11.30 WIB', '', '', ''],
      ['', 'Ruang Rapat DBU Lt. 23', '', '', ''],
      ['AGENDA KEGIATAN MINGGU II JANUARI 2026', '', '', '', ''],
      ['NO', 'TANGGAL / TEMPAT', 'ACARA', 'PESERTA', 'KETERANGAN'],
      [2, '20 Januari 2026', 'Asistensi DSP Wilayah II', 'Hafizh', 'Online'],
      ['', 'Selasa', '', '', ''],
      ['', '13.30 - selesai', '', '', ''],
      ['', 'Zoom Meeting', '', '', ''],
    ]),
  };
  const authSheets = {};
  const ctx = loadCodeGsSandbox({}, { authSheetsMap: authSheets, agendaSheetsMap: agendaSheets });
  const setupRes = ctx.setupAuthDatabase();
  assert.ok(setupRes.verifiedSheets.includes('Notifikasi Agenda'));
  assert.ok(authSheets['Notifikasi Agenda'], 'setupAuthDatabase must verify Notifikasi Agenda sheet');

  const ownerToken = loginAsOwner(ctx);
  const userLogin = postJson(ctx, { action: 'login', nip: '198203262005021003', password: '123456' });

  // 1. Legacy 4-row merged parser on Agenda 2026 (terurut DESCENDING: 20 Januari 2026 di atas 12 Januari 2026)
  const legacyRes = postJson(ctx, { action: 'getAgendaList', token: userLogin.token, tabName: 'Agenda 2026' });
  assert.equal(legacyRes.status, 'success');
  assert.equal(legacyRes.isReadOnlyArchive, true);
  assert.equal(legacyRes.data.length, 2);
  assert.equal(legacyRes.data[0].tanggalTeks, '20 Januari 2026');
  assert.equal(legacyRes.data[0].hari, 'Selasa');
  assert.equal(legacyRes.data[0].waktuTeks, '13.30 - selesai');
  assert.equal(legacyRes.data[0].acara, 'Asistensi DSP Wilayah II');
  assert.equal(legacyRes.data[0].tempat, 'Zoom Meeting');
  assert.equal(legacyRes.data[1].tanggalTeks, '12 Januari 2026');
  assert.equal(legacyRes.data[1].hari, 'Senin');
  assert.equal(legacyRes.data[1].waktuTeks, '09.00 - 11.30 WIB');
  assert.equal(legacyRes.data[1].tempat, 'Ruang Rapat DBU Lt. 23');
  assert.equal(legacyRes.data[1].acara, 'Rapat Pembahasan Tarif BUBU');

  // 2. Writing to Legacy Archive tab rejected with 403 even for OWNER
  const writeLegacyDenied = postJson(ctx, {
    action: 'createAgenda',
    token: ownerToken,
    tabName: 'Agenda 2026',
    tanggal: '2026-08-10',
    jamMulai: '10:00',
    acara: 'Coba Ubah Arsip',
  });
  assert.equal(writeLegacyDenied.status, 'error');
  assert.equal(writeLegacyDenied.code, 403);

  // 3. Regular USER cannot createAgenda on Agenda 2027 (403)
  const userCreateDenied = postJson(ctx, {
    action: 'createAgenda',
    token: userLogin.token,
    tabName: 'Agenda 2027',
    tanggal: '2027-02-15',
    jamMulai: '09:00',
    acara: 'Agenda Oleh User',
  });
  assert.equal(userCreateDenied.status, 'error');
  assert.equal(userCreateDenied.code, 403);

  // 4. getActiveUsersForAgenda returns ONLY { nip, nama } of AKTIF users, never passwordHash
  const activeUsersRes = postJson(ctx, { action: 'getActiveUsersForAgenda', token: ownerToken });
  assert.equal(activeUsersRes.status, 'success');
  assert.ok(activeUsersRes.users.length >= 25);
  assert.equal(activeUsersRes.users.every((u) => Object.keys(u).sort().join(',') === 'nama,nip'), true);

  // 5. OWNER creates Agenda 2027 -> auto-creates flat header, computes Hari, writes AGENDA_ASSIGNED notif
  const createRes = postJson(ctx, {
    action: 'createAgenda',
    token: ownerToken,
    tabName: 'Agenda 2027',
    tanggal: '2027-02-15',
    jamMulai: '09:30',
    jamSelesai: '11:30',
    tempat: 'Ruang Rapat Subdit 5',
    acara: 'Rapat Koordinasi DSP & Tarif 2027',
    keterangan: 'Hybrid',
    linkRapat: 'https://zoom.us/j/123456789',
    pesertaNips: ['198203262005021003'], // Andy Bastian
  });
  assert.equal(createRes.status, 'success');
  assert.ok(createRes.agendaId.startsWith('AGD-'));
  assert.equal(createRes.data.hari, 'Senin');
  assert.equal(agendaSheets['Agenda 2027'].rows[0][0], 'AgendaID');
  assert.equal(agendaSheets['Agenda 2027'].numberFormats['2:3'], '@');
  assert.equal(agendaSheets['Agenda 2027'].numberFormats['2:9'], '@');
  assert.equal(authSheets['Notifikasi Agenda'].rows.length, 2); // header + 1 notif for Andy

  // 6. updateAgenda adds Cece Tarya (196912241993011001) while keeping Andy -> notifies ONLY Cece!
  const updateRes = postJson(ctx, {
    action: 'updateAgenda',
    token: ownerToken,
    tabName: 'Agenda 2027',
    agendaId: createRes.agendaId,
    tanggal: '2027-02-16',
    jamMulai: '10:00',
    jamSelesai: '',
    tempat: 'Zoom Meeting',
    acara: 'Rapat Koordinasi DSP & Tarif 2027 (Revisi)',
    keterangan: 'Online',
    linkRapat: 'https://zoom.us/j/987654321',
    pesertaNips: ['198203262005021003', '196912241993011001'],
  });
  assert.equal(updateRes.status, 'success');
  assert.equal(updateRes.data.hari, 'Selasa');
  assert.equal(updateRes.data.jamSelesai, 'selesai');
  assert.deepEqual(updateRes.newlyNotifiedNips, ['196912241993011001']);
  assert.equal(authSheets['Notifikasi Agenda'].rows.length, 3); // header + Andy + Cece (no duplicate Andy!)

  // 7. deleteAgenda writes logBeforeDelete + deletes row + cleans all Notifikasi Agenda for this agendaId
  const delRes = postJson(ctx, {
    action: 'deleteAgenda',
    token: ownerToken,
    tabName: 'Agenda 2027',
    agendaId: createRes.agendaId,
  });
  assert.equal(delRes.status, 'success');
  assert.equal(agendaSheets['Agenda 2027'].rows.length, 1); // header only
  assert.equal(authSheets['Notifikasi Agenda'].rows.length, 1); // header only — cleaned!
  const delAgendaLog = authSheets['Log Aktivitas'].rows.slice(1).find((r) => r[5] === 'Agenda Kegiatan' && r[6] === 'HAPUS');
  assert.ok(delAgendaLog, 'deleteAgenda must log HAPUS snapshot');
});

test('Code.gs Tahap 2: 3 WIB Agenda Notification triggers (ASSIGNED, 08:00 WIB, H-1h window) & complete exclusion of OPERATIONAL_PENDING', () => {
  const opSheets = {
    'BA DOC Jasa Terkait 2026': createMockSheet('BA DOC Jasa Terkait 2026', [
      ['DAFTAR BA'],
      [''],
      [''],
      ['No.', 'Tanggal', 'Nomor Berita Acara', 'Nama PT', 'Cabang (Bandara)', 'Dokumen', 'PIC'],
      [1, '2026-05-01', '001/BA.SS/DOK-CGK/V/2026', 'PT Pending Banyak', 'CGK', '', '1. Farhan'],
    ]),
  };
  const authSheets = {};
  const agendaSheets = {};
  const ctx = loadCodeGsSandbox(opSheets, { authSheetsMap: authSheets, agendaSheetsMap: agendaSheets });
  ctx.setupAuthDatabase();

  const ownerToken = loginAsOwner(ctx);
  const userLogin = postJson(ctx, { action: 'login', nip: '198203262005021003', password: '123456' });

  // Create an agenda on 2027-05-20 at 10:00 WIB assigned to Andy (198203262005021003)
  const created = postJson(ctx, {
    action: 'createAgenda',
    token: ownerToken,
    tabName: 'Agenda 2027',
    tanggal: '2027-05-20',
    jamMulai: '10:00',
    jamSelesai: '12:00',
    tempat: 'Ruang Rapat DBU',
    acara: 'Evaluasi Kinerja Pelayanan Bandar Udara',
    keterangan: 'Offline',
    pesertaNips: ['198203262005021003'],
  });
  assert.equal(created.status, 'success');

  // Helper to invoke handleGetNotificationsRequest with deterministic Jakarta time
  const getNotifsAtWib = (isoWithOffset) => {
    const out = ctx.handleGetNotificationsRequest(userLogin.token, {
      _nowDate: new Date(isoWithOffset),
    });
    return JSON.parse(out.getContent());
  };

  // A. At 07:59 WIB on event day -> ONLY AGENDA_ASSIGNED (NOT 08:00, NOT H-1h, NEVER OPERATIONAL_PENDING)
  const at0759 = getNotifsAtWib('2027-05-20T07:59:00+07:00');
  assert.equal(at0759.notifications.some((n) => n.type === 'OPERATIONAL_PENDING'), false);
  assert.equal(at0759.notifications.some((n) => n.type === 'AGENDA_ASSIGNED'), true);
  assert.equal(at0759.notifications.some((n) => n.type === 'AGENDA_0800'), false);
  assert.equal(at0759.notifications.some((n) => n.type === 'AGENDA_1H'), false);

  // B. At 08:00 WIB on event day -> AGENDA_ASSIGNED + AGENDA_0800 (NOT H-1h yet since diff=120m)
  const at0800 = getNotifsAtWib('2027-05-20T08:00:00+07:00');
  assert.equal(at0800.notifications.some((n) => n.type === 'AGENDA_0800'), true);
  assert.equal(at0800.notifications.some((n) => n.type === 'AGENDA_1H'), false);

  // C. At 09:15 WIB (diff = +45m -> inside <=60 && >=-15) -> AGENDA_1H fires!
  const at0915 = getNotifsAtWib('2027-05-20T09:15:00+07:00');
  const h1Notif = at0915.notifications.find((n) => n.type === 'AGENDA_1H');
  assert.ok(h1Notif, 'AGENDA_1H must fire at H-45 minutes');
  assert.equal(h1Notif.targetMenu, 'agenda');
  assert.equal(h1Notif.meta.agendaId, created.agendaId);

  // D. At 10:10 WIB (diff = -10m -> inside catch-up tolerance >= -15) -> AGENDA_1H still fires!
  const at1010 = getNotifsAtWib('2027-05-20T10:10:00+07:00');
  assert.equal(at1010.notifications.some((n) => n.type === 'AGENDA_1H'), true);

  // E. At 10:20 WIB (diff = -20m -> past catch-up window) -> AGENDA_1H stops firing!
  const at1020 = getNotifsAtWib('2027-05-20T10:20:00+07:00');
  assert.equal(at1020.notifications.some((n) => n.type === 'AGENDA_1H'), false);
  assert.equal(at1020.notifications.some((n) => n.type === 'OPERATIONAL_PENDING'), false);
});

test('Code.gs Agenda Descending Sort: Agenda 2027 (Tanggal -> JamMulai -> CreatedAt/rowNumber DESC) & Legacy 4-row Indonesian Date/Time Parser + Fallback', () => {
  const flatHeaders = [
    'AgendaID', 'No', 'Tanggal', 'Hari', 'JamMulai', 'JamSelesai',
    'Tempat', 'Acara', 'PesertaNIP', 'PesertaNama', 'Keterangan',
    'LinkRapat', 'CreatedBy', 'CreatedAt', 'UpdatedAt'
  ];
  const agendaSheets = {
    'Agenda 2027': createMockSheet('Agenda 2027', [
      flatHeaders,
      ['AGD-1', 1, '2027-03-10', 'Rabu', '09:00', '11:00', 'Ruang A', 'Agenda Lama Pagi', '', '', 'Offline', '', 'Owner', '2027-03-01 08:00:00', '2027-03-01 08:00:00'],
      ['AGD-2', 2, '2027-03-10', 'Rabu', '14:30', '16:00', 'Ruang B', 'Agenda Lama Sore', '', '', 'Online', '', 'Owner', '2027-03-01 09:00:00', '2027-03-01 09:00:00'],
      ['AGD-3', 3, '2027-06-20', 'Minggu', '10:00', '12:00', 'Ruang C', 'Agenda Terbaru Batch 1', '', '', 'Hybrid', '', 'Owner', '2027-06-01 08:00:00', '2027-06-01 08:00:00'],
      ['AGD-4', 4, '2027-06-20', 'Minggu', '10:00', '12:00', 'Ruang D', 'Agenda Terbaru Batch 2 (CreatedAt Lebih Baru)', '', '', 'Hybrid', '', 'Owner', '2027-06-02 10:15:00', '2027-06-02 10:15:00'],
      ['AGD-5', 5, '2027-06-20', 'Minggu', '10:00', '12:00', 'Ruang E', 'Agenda Terbaru Batch 3 (CreatedAt Sama, Row Lebih Besar)', '', '', 'Hybrid', '', 'Owner', '2027-06-02 10:15:00', '2027-06-02 10:15:00'],
    ]),
    'Agenda 2026': createMockSheet('Agenda 2026', [
      ['AGENDA KEGIATAN MINGGU I JANUARI 2026', '', '', '', ''],
      ['NO', 'TANGGAL / TEMPAT', 'ACARA', 'PESERTA', 'KETERANGAN'],
      [1, '19 Januari 2026', 'Rapat Januari Pagi', 'Farhan', 'Offline'],
      ['', 'Senin', '', '', ''],
      ['', '09.30 WIB - selesai', '', '', ''],
      ['', 'Ruang 1', '', '', ''],
      [2, '19 Januari 2026', 'Rapat Januari Siang', 'Andy', 'Online'],
      ['', 'Senin', '', '', ''],
      ['', '14:00 - 16:00', '', '', ''],
      ['', 'Zoom', '', '', ''],
      [3, '5   FEBRUARI 2026', 'Rapat Februari', 'Hafizh', 'Offline'],
      ['', 'Kamis', '', '', ''],
      ['', '10.00 WIB', '', '', ''],
      ['', 'Ruang 2', '', '', ''],
      [4, '12 Desember 2026', 'Evaluasi Akhir Tahun Desember', 'Farhan', 'Hybrid'],
      ['', 'Sabtu', '', '', ''],
      ['', '08.30 - 12.00 WIB', '', '', ''],
      ['', 'Auditorium', '', '', ''],
      [5, 'Tentatif (Menunggu Arahan)', 'Agenda Non-Standar Pertama', 'Tim', 'Offline'],
      ['', '-', '', '', ''],
      ['', '-', '', '', ''],
      ['', 'DBU', '', '', ''],
      [6, 'Menyusul', 'Agenda Non-Standar Kedua (Row Lebih Bawah)', 'Tim', 'Online'],
      ['', '-', '', '', ''],
      ['', '-', '', '', ''],
      ['', 'Zoom', '', '', ''],
    ]),
  };

  const authSheets = {};
  const ctx = loadCodeGsSandbox({}, { authSheetsMap: authSheets, agendaSheetsMap: agendaSheets });
  ctx.setupAuthDatabase();
  const ownerToken = loginAsOwner(ctx);

  // 1. Verify full Indonesian months helper (Januari - Desember)
  assert.ok(ctx.parseIndonesianDateTimeToSortKey('12 Desember 2026', '15:45') > ctx.parseIndonesianDateTimeToSortKey('5   FEBRUARI 2026', '10.00 WIB'));
  assert.ok(ctx.parseIndonesianDateTimeToSortKey('19 Januari 2026', '14:00') > ctx.parseIndonesianDateTimeToSortKey('19 Januari 2026', '09.30 WIB - selesai'));
  assert.equal(ctx.parseIndonesianDateTimeToSortKey('Tentatif', '-'), 0);

  // 2. Agenda 2027 flat DESCENDING: Tanggal -> JamMulai -> CreatedAt -> rowNumber
  const flatRes = postJson(ctx, { action: 'getAgendaList', token: ownerToken, tabName: 'Agenda 2027' });
  assert.equal(flatRes.status, 'success');
  assert.deepEqual(
    flatRes.data.map((x) => x.agendaId),
    ['AGD-5', 'AGD-4', 'AGD-3', 'AGD-2', 'AGD-1']
  );

  // 3. Agenda 2026 legacy DESCENDING: Desember -> Februari -> Januari 14:00 -> Januari 09.30 -> Unparseable Row Bawah -> Unparseable Row Atas
  const legacyRes = postJson(ctx, { action: 'getAgendaList', token: ownerToken, tabName: 'Agenda 2026' });
  assert.equal(legacyRes.status, 'success');
  assert.equal(legacyRes.isReadOnlyArchive, true);
  assert.deepEqual(
    legacyRes.data.map((x) => x.acara),
    [
      'Evaluasi Akhir Tahun Desember',
      'Rapat Februari',
      'Rapat Januari Siang',
      'Rapat Januari Pagi',
      'Agenda Non-Standar Kedua (Row Lebih Bawah)',
      'Agenda Non-Standar Pertama',
    ]
  );
  assert.ok(legacyRes.data[0].sortKey > legacyRes.data[1].sortKey);
  assert.equal(legacyRes.data[4].sortKey, 0);
  assert.equal(legacyRes.data[5].sortKey, 0);
  assert.ok(legacyRes.data[4].rowNumber > legacyRes.data[5].rowNumber);
});

test('Code.gs DSP Overhaul: Dynamic Column Mapping (2023-2026), Template Row #31 InsertBefore, Cross-Year Auto-Numbering & Master Bandara KPI', () => {
  const operationalSheets = {
    'Master Bandara': createMockSheet('Master Bandara', [
      ['Kode IATA', 'Nama Bandar Udara', 'Provinsi'],
      ['CGK', 'Bandar Udara Soekarno-Hatta', 'Banten'],
      ['SUB', 'Bandar Udara Juanda', 'Jawa Timur'],
      ['KNO', 'Bandar Udara Kualanamu', 'Sumatera Utara'],
      ['UPG', 'Bandar Udara Sultan Hasanuddin', 'Sulawesi Selatan'],
      ['BPN', 'Bandar Udara Sultan Aji Muhammad Sulaiman Sepinggan', 'Kalimantan Timur'],
    ]),
  };

  const dspSheets = {
    'Bandar Udara': createMockSheet('Bandar Udara', [
      ['Kode IATA', 'Nama Bandara', 'Latitude', 'Longitude', 'Provinsi / Wilayah', 'Pengelola'],
      ['CGK', 'Bandar Udara Soekarno-Hatta', '-6,12556', '106,65583', 'Banten', 'PT Angkasa Pura Indonesia'],
      ['SUB', 'Bandar Udara Juanda', '-7,37983', '112,78686', 'Jawa Timur', 'PT Angkasa Pura Indonesia'],
      ['KNO', 'Bandar Udara Kualanamu', '3,64222', '98,88528', 'Sumatera Utara', 'PT Angkasa Pura Aviasi'],
      ['UPG', 'Bandar Udara Sultan Hasanuddin', '-5,06163', '119,55404', 'Sulawesi Selatan', 'PT Angkasa Pura Indonesia'],
      ['BPN', 'Bandar Udara Sultan Aji Muhammad Sulaiman Sepinggan', '-1,26827', '116,89448', 'Kalimantan Timur', 'PT Angkasa Pura Indonesia'],
    ]),
    'Belum Acceptance': createMockSheet('Belum Acceptance', [
      ['No', 'Kode IATA', 'Nama Bandara', 'Provinsi / Wilayah', 'Latitude', 'Longitude'],
      [1, 'BPN', 'Bandar Udara Sultan Aji Muhammad Sulaiman Sepinggan', 'Kalimantan Timur', '-1,26827', '116,89448'],
      [2, 'KNO', 'Bandar Udara Kualanamu', 'Sumatera Utara', '3,64222', '98,88528'],
    ]),
    'Pegawai': createMockSheet('Pegawai', [
      ['No', 'Nama', 'Jabatan'],
      [1, 'Bukan Tab Acceptance', 'Staf'],
    ]),
    'Acceptance 2023': createMockSheet('Acceptance 2023', [
      ['No', 'Bandar Udara', 'Nomor Lembar Penerimaan', 'Nomor Dokumen Standar Pelayanan', 'PIC', 'Wilker', 'Ket'],
      [1, 'Soekarno-Hatta', 'SBU/DSP-0163/VI/2023', 'DSP-CGK-2023', 'Puti, Uli', 'OBU Wilayah I', ''],
    ]),
    'Acceptance 2025': createMockSheet('Acceptance 2025', [
      ['No', 'Bandar Udara', 'Nomor Lembar Penerimaan', 'Nomor Dokumen Standar Pelayanan', 'PIC', 'WILKER', 'Tanggal', 'Ket'],
      [1, 'Bandar Udara Juanda', 'RBU/DSP-0180/XI/2025', 'DSP-SUB-2025', '1. Andy Bastian\n2. Farhan', 'OBU Wilayah III', 'Januari 2026', ''],
    ]),
    'Acceptance 2026': createMockSheet('Acceptance 2026', [
      ['DOKUMEN STANDAR PELAYANAN 2026'],
      ['No', 'Bandar Udara', 'Nomor Lembar Penerimaan', 'Nomor Dokumen Standar Pelayanan', 'PIC', 'Tanggal', 'WILKER', 'Ket'],
      [1, 'Bandar Udara Sultan Hasanuddin', 'SBU/DSP-0180/III/2026', 'DSP-UPG-2026', '1. Hafizh', new Date(2026, 4, 22), 'OBU Wilayah V', ''],
      [31, '', 'SBU atau RBU/DSP-0001/bulan dalam romawi/tahun (diisi oleh staf)', '', '', '', '', ''], // Template row #31!
    ]),
    'Acceptance Addendum 2026': createMockSheet('Acceptance Addendum 2026', [
      ['No', 'Bandar Udara', 'Nomor Lembar Penerimaan', 'Nomor Dokumen Standar Pelayanan', 'PIC', 'WILKER', 'Tanggal', 'Ket'],
      [1, 'Soekarno-Hatta', 'SBU/DSP-0163-01/II/2026', 'DSP-CGK-AMD-1', '1. Puti', 'OBU Wilayah I', new Date(2026, 1, 14), ''],
    ]),
  };

  const authSheets = {};
  const ctx = loadCodeGsSandbox(operationalSheets, { authSheetsMap: authSheets, dspSheetsMap: dspSheets });
  ctx.setupAuthDatabase();
  const userLogin = postJson(ctx, { action: 'login', nip: '198203262005021003', password: '123456' });
  assert.equal(userLogin.status, 'success');

  // 1. Dynamic column mapping + Pegawai ignored + Template row #31 filtered + Date ID + Master Bandara KPI
  const getAcc = postJson(ctx, { action: 'getDspData', token: userLogin.token, category: 'ACCEPTANCE', year: 'ALL' });
  assert.equal(getAcc.status, 'success');
  assert.equal(getAcc.total, 3, 'Must read 2026, 2025, 2023 and ignore Pegawai & template row #31');
  assert.deepEqual(getAcc.availableYears, ['2026', '2025', '2023']);

  const row2026 = getAcc.data.find((r) => r.year === '2026');
  const row2025 = getAcc.data.find((r) => r.year === '2025');
  const row2023 = getAcc.data.find((r) => r.year === '2023');

  assert.equal(row2026.tanggal, '22 Mei 2026', 'Date object must format into Indonesian date');
  assert.equal(row2026.wilker, 'OBU Wilayah V');
  assert.equal(row2025.tanggal, 'Januari 2026', 'Swapped 2025 col G Tanggal free-text must be preserved');
  assert.equal(row2025.wilker, 'OBU Wilayah III', 'Swapped 2025 col F WILKER must be mapped correctly');
  assert.equal(row2023.tanggal, '', '2023 tab without Tanggal column must yield empty string');
  assert.equal(row2023.wilker, 'OBU Wilayah I', '2023 tab col F Wilker must be mapped correctly');

  // 2. Cross-year nextAcceptanceSeq = max(0163, 0180, 0180) + 1 = 0181
  assert.equal(getAcc.nextAcceptanceSeq, '0181');

  // 3. Master Bandara KPI smart-matching ("Soekarno-Hatta" matches "Bandar Udara Soekarno-Hatta")
  assert.equal(getAcc.kpi.totalMasterBandara, 5);
  assert.equal(getAcc.kpi.coveredMasterBandara, 3);
  assert.equal(getAcc.kpi.missingMasterBandara, 2);
  assert.deepEqual(
    getAcc.missingAirports.map((a) => a.kodeIata),
    ['KNO', 'BPN'],
    'missingAirports must be sorted Aceh-Papua (Sumatera Utara before Kalimantan Timur)'
  );

  // 4. Acceptance directory computes nextAmendmentSeq2 = 02 for Soekarno-Hatta (0163 already has -01)
  const dirCgk = getAcc.acceptanceDirectory.find((d) => d.dspSeq4 === '0163');
  assert.ok(dirCgk, 'acceptanceDirectory must contain Soekarno-Hatta 0163');
  assert.equal(dirCgk.nextAmendmentSeq2, '02');

  // 5. Create ACCEPTANCE auto-number & insertRowBefore(templateRow) keeps template row #31 at bottom
  const createdAcc = postJson(ctx, {
    action: 'createDspRecord',
    token: userLogin.token,
    category: 'ACCEPTANCE',
    year: '2026',
    bandarUdara: 'Bandar Udara Kualanamu',
    jenisSertifikat: 'SBU',
    nomorDsp: 'DSP-KNO-2026',
    pic: '1. Andy Bastian',
    tanggal: '2026-08-17',
    wilker: 'OBU Wilayah II',
  });
  assert.equal(createdAcc.status, 'success');
  assert.equal(createdAcc.record.nomorLembar, 'SBU/DSP-0181/VIII/2026', 'Server must assign cross-year auto number 0181');
  assert.equal(createdAcc.rowNumber, 4, 'Must insert before template row #31 (previously row 4)');
  assert.equal(dspSheets['Acceptance 2026'].rows[3][0], 2, 'Inserted row No must be maxValidNo + 1 = 2');
  assert.equal(dspSheets['Acceptance 2026'].rows[3][5], '17 Agustus 2026');
  assert.equal(dspSheets['Acceptance 2026'].rows[4][0], 31, 'Template row #31 must remain preserved at the bottom');
  assert.ok(String(dspSheets['Acceptance 2026'].rows[4][2]).includes('bulan dalam romawi'));

  // 6. Create ADDENDUM auto-number uses swapped columns of Acceptance Addendum 2026 (WILKER col F, Tanggal col G)
  const createdAdd = postJson(ctx, {
    action: 'createDspRecord',
    token: userLogin.token,
    category: 'ADDENDUM',
    year: '2026',
    bandarUdara: 'Soekarno-Hatta',
    jenisSertifikat: 'SBU',
    dspSeq4: '0163',
    nomorDsp: 'DSP-CGK-AMD-2',
    pic: '1. Farhan',
    tanggal: '2026-11-05',
    wilker: 'OBU Wilayah I',
  });
  assert.equal(createdAdd.status, 'success');
  assert.equal(createdAdd.record.nomorLembar, 'SBU/DSP-0163-02/XI/2026');
  const addWrittenRow = dspSheets['Acceptance Addendum 2026'].rows[createdAdd.rowNumber - 1];
  assert.equal(addWrittenRow[5], 'OBU Wilayah I', 'Addendum col F must receive WILKER via dynamic mapping');
  assert.equal(addWrittenRow[6], '5 November 2026', 'Addendum col G must receive Tanggal via dynamic mapping');

  // 7. Deleting template row #31 must be blocked
  const delTemplate = postJson(ctx, {
    action: 'deleteDspRecord',
    token: userLogin.token,
    sheetName: 'Acceptance 2026',
    rowNumber: 5,
  });
  assert.equal(delTemplate.status, 'error');
  assert.equal(delTemplate.code, 400);
});

test('Code.gs Dashboard Automation & Multi-Year Jaster: WIB helpers, getBAJasaTerkait?year=ALL, and getDashboardSummary', () => {
  const operationalSheets = {
    'Master Bandara': createMockSheet('Master Bandara', [
      ['Kode IATA', 'Nama Bandar Udara', 'Provinsi'],
      ['CGK', 'Bandar Udara Soekarno-Hatta', 'Banten'],
      ['SUB', 'Bandar Udara Juanda', 'Jawa Timur'],
      ['KNO', 'Bandar Udara Kualanamu', 'Sumatera Utara'],
    ]),
    'Surat Keluar 2026': createMockSheet('Surat Keluar 2026', [
      ['SURAT KELUAR 2026'],
      [''],
      [''],
      ['No.', 'Tanggal', 'Nomor Surat', 'Perihal', 'Tujuan', 'PIC', 'Konseptor', 'ND', 'Surat Direktur'],
      [1, '2026-12-20', 'UM.001/2026', 'Undangan Verifikasi Juanda', 'OBU III', 'Farhan', 'Farhan', 'https://drive.google.com/file/nd1', 'https://drive.google.com/file/sd1'],
      [2, '2026-12-24', 'UM.002/2026', 'Penyampaian DSP CGK', 'PT AP II', 'Puti', 'Puti', 'https://drive.google.com/file/nd2', ''],
    ]),
    'BA DOC Jasa Terkait 2026': createMockSheet('BA DOC Jasa Terkait 2026', [
      ['BA DOC JASA TERKAIT 2026'],
      [''],
      [''],
      ['No.', 'Tanggal', 'Nomor BA', 'Nama PT', 'Nama Bandara', 'Link BA', 'PIC', 'Ket'],
      [1, '2026-06-15', 'BA.01/SUB/2026', 'PT Jasa Angkasa Semesta', 'Bandar Udara Juanda (SUB)', 'https://drive.google.com/file/ba1', 'Farhan', ''],
      [2, '2026-09-10', 'BA.02/CGK/2026', 'PT Gapura Angkasa', 'Bandar Udara Soekarno-Hatta (CGK)', '', 'Puti', ''],
    ]),
    'BA DOC Jasa Terkait 2027': createMockSheet('BA DOC Jasa Terkait 2027', [
      ['BA DOC JASA TERKAIT 2027'],
      [''],
      [''],
      ['No.', 'Tanggal', 'Nomor BA', 'Nama PT', 'Nama Bandara', 'Link BA', 'PIC', 'Ket'],
      [1, '2027-01-12', 'BA.01/SUB/2027', 'PT Aerofood Indonesia', 'Bandar Udara Juanda (SUB)', 'https://drive.google.com/file/ba3', 'Farhan', ''],
      [2, '2027-02-05', 'BA.02/KNO/2027', 'PT Kokapura Aviasi', 'Bandar Udara Kualanamu (KNO)', 'https://drive.google.com/file/ba4', 'Andy', ''],
    ]),
  };

  const dspSheets = {
    'Bandar Udara': createMockSheet('Bandar Udara', [
      ['Kode IATA', 'Nama Bandara', 'Latitude', 'Longitude', 'Provinsi / Wilayah', 'Pengelola'],
      ['CGK', 'Bandar Udara Soekarno-Hatta', '-6,12556', '106,65583', 'Banten', 'PT Angkasa Pura Indonesia'],
      ['SUB', 'Bandar Udara Juanda', '-7,37983', '112,78686', 'Jawa Timur', 'PT Angkasa Pura Indonesia'],
      ['KNO', 'Bandar Udara Kualanamu', '3,64222', '98,88528', 'Sumatera Utara', 'PT Angkasa Pura Aviasi'],
    ]),
    'Belum Acceptance': createMockSheet('Belum Acceptance', [
      ['No', 'Kode IATA', 'Nama Bandara', 'Provinsi / Wilayah', 'Latitude', 'Longitude'],
      [1, 'KNO', 'Bandar Udara Kualanamu', 'Sumatera Utara', '3,64222', '98,88528'],
    ]),
    'Acceptance 2025': createMockSheet('Acceptance 2025', [
      ['No', 'Bandar Udara', 'Nomor Lembar Penerimaan', 'Nomor Dokumen Standar Pelayanan', 'PIC', 'WILKER', 'Tanggal', 'Ket'],
      [1, 'Bandar Udara Soekarno-Hatta', 'SBU/DSP-0163/VI/2025', 'DSP-CGK-2025', '1. Puti', 'OBU Wilayah I', '12 Juni 2025', ''],
    ]),
    'Acceptance 2026': createMockSheet('Acceptance 2026', [
      ['No', 'Bandar Udara', 'Nomor Lembar Penerimaan', 'Nomor Dokumen Standar Pelayanan', 'PIC', 'Tanggal', 'WILKER', 'Ket'],
      [1, 'Bandar Udara Juanda', 'SBU/DSP-0181/VIII/2026', 'DSP-SUB-2026', '1. Farhan', '2026-08-18', 'OBU Wilayah III', ''],
      [31, '', 'SBU atau RBU/DSP-0001/bulan dalam romawi/tahun', '', '', '', '', ''],
    ]),
    'Acceptance Addendum 2026': createMockSheet('Acceptance Addendum 2026', [
      ['No', 'Bandar Udara', 'Nomor Lembar Penerimaan', 'Nomor Dokumen Standar Pelayanan', 'PIC', 'WILKER', 'Tanggal', 'Ket'],
      [1, 'Bandar Udara Soekarno-Hatta', 'SBU/DSP-0163-01/X/2026', 'DSP-CGK-AMD-1', '1. Puti', 'OBU Wilayah I', '2026-10-05', ''],
    ]),
  };

  const agendaSheets = {
    'Agenda 2027': createMockSheet('Agenda 2027', [
      ['AgendaID', 'No', 'Tanggal', 'Hari', 'JamMulai', 'JamSelesai', 'Tempat', 'Acara', 'PesertaNIP', 'PesertaNama', 'Keterangan', 'LinkRapat', 'CreatedBy', 'CreatedAt', 'UpdatedAt'],
      ['AGD-TODAY', 1, '2026-12-25', 'Jumat', '10:00', '12:00', 'Ruang Rapat DBU Lt. 22', 'Rapat Evaluasi Layanan Akhir Tahun', '198608202009122003', 'FARHAN RAFIQI', 'Hybrid', 'https://zoom.us/j/123', 'Owner', '2026-12-20 09:00:00', ''],
      ['AGD-UP1', 2, '2026-12-28', 'Senin', '09:30', '11:30', 'Bandar Udara Juanda', 'Verifikasi Lapangan Bandara Juanda', '198608202009122003', 'FARHAN RAFIQI', 'Offline', '', 'Owner', '2026-12-20 10:00:00', ''],
      ['AGD-UP2', 3, '2027-01-05', 'Selasa', '14:00', '16:00', 'Zoom Meeting', 'Sosialisasi DSP Awal Tahun', '198608202009122003', 'FARHAN RAFIQI', 'Online', 'https://zoom.us/j/456', 'Owner', '2026-12-21 10:00:00', ''],
      ['AGD-PAST', 4, '2026-12-01', 'Selasa', '08:00', '10:00', 'Ruang Rapat 1', 'Rapat Lampau', '', '', 'Offline', '', 'Owner', '2026-11-28 08:00:00', ''],
    ]),
  };

  const ctx = loadCodeGsSandbox(operationalSheets, {
    authSheetsMap: {},
    dspSheetsMap: dspSheets,
    agendaSheetsMap: agendaSheets,
  });
  ctx.setupAuthDatabase();

  // 1. WIB helpers handle UTC midnight rollover properly (2026-12-31T18:00:00Z = 2027-01-01 01:00 WIB)
  const rolloverUtc = new Date('2026-12-31T18:00:00.000Z');
  assert.equal(ctx.getCurrentJakartaYear(rolloverUtc), '2027');
  assert.equal(ctx.getTodayJakartaDateString(rolloverUtc), '2027-01-01');

  // 2. doGet getBAJasaTerkait?year=ALL aggregates all BA DOC Jasa Terkait YYYY tabs with source year in col 8
  const allBaRes = JSON.parse(ctx.doGet({ parameter: { action: 'getBAJasaTerkait', year: 'ALL' } }).getContent());
  assert.equal(allBaRes.status, 'success');
  assert.deepEqual(allBaRes.availableYears, ['2027', '2026']);
  assert.equal(allBaRes.data.length, 4);
  assert.equal(allBaRes.data[0][8], '2027');
  assert.equal(allBaRes.data[2][8], '2026');

  // 3. Backward-compatible single-year getBAJasaTerkait?year=2026
  const ba2026Res = JSON.parse(ctx.doGet({ parameter: { action: 'getBAJasaTerkait', year: '2026' } }).getContent());
  assert.equal(ba2026Res.status, 'success');
  assert.equal(ba2026Res.data.length, 2);
  assert.deepEqual(ba2026Res.availableYears, ['2027', '2026']);

  // 4. Safe empty response for non-existent Surat Keluar year
  const surat2029Res = JSON.parse(ctx.doGet({ parameter: { action: 'getSuratKeluar', year: '2029' } }).getContent());
  assert.equal(surat2029Res.status, 'success');
  assert.deepEqual(surat2029Res.data, []);

  // 5. Login as OWNER and verify deterministic getDashboardSummary
  const ownerLogin = postJson(ctx, { action: 'login', nip: '198608202009122003', password: '123456' });
  assert.equal(ownerLogin.status, 'success');

  const fixedWibDate = new Date('2026-12-25T02:00:00.000Z'); // 2026-12-25 09:00 WIB
  const summaryRes = JSON.parse(ctx.handleGetDashboardSummaryRequest(ownerLogin.token, { _nowDate: fixedWibDate }).getContent());
  assert.equal(summaryRes.status, 'success');
  assert.equal(summaryRes.todayDateWib, '2026-12-25');
  assert.equal(summaryRes.currentYear, '2026');
  assert.equal(summaryRes.suratKeluarCurrentYear.length, 2);
  assert.equal(summaryRes.baAllYears.length, 4);
  assert.deepEqual(summaryRes.baAvailableYears, ['2027', '2026']);
  assert.equal(summaryRes.dsp.totalAcceptance, 2);
  assert.equal(summaryRes.dsp.totalAddendum, 1);
  assert.equal(summaryRes.dsp.totalDocuments, 3);
  assert.equal(summaryRes.dsp.coveredMasterBandara, 2);
  assert.equal(summaryRes.dsp.totalMasterBandara, 3);
  assert.equal(summaryRes.dsp.missingMasterBandara, 1);
  assert.equal(summaryRes.agenda.totalToday, 1);
  assert.equal(summaryRes.agenda.totalUpcoming, 2);
  assert.equal(summaryRes.agenda.todayItems[0].agendaId, 'AGD-TODAY');
  assert.equal(summaryRes.agenda.upcomingItems[0].agendaId, 'AGD-UP1');
  assert.equal(summaryRes.agenda.upcomingItems[1].agendaId, 'AGD-UP2');

  // 6. postJson getDashboardSummary works via doPost too
  const postSummary = postJson(ctx, { action: 'getDashboardSummary', token: ownerLogin.token });
  assert.equal(postSummary.status, 'success');
  assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(postSummary.todayDateWib));
});


test('Code.gs & Map Logic: Master Bandara comma coordinates, DSP Bandar Udara & read-only Belum Acceptance KPI, and 38-province Aceh-Papua sorting', () => {
  const operationalSheets = {
    'Master Bandara': createMockSheet('Master Bandara', [
      ['Kode IATA', 'Nama Bandara', 'Latitude', 'Longitude', 'Provinsi / Wilayah', 'Pengelola'],
      ['BTJ', 'Sultan Iskandar Muda', '5,52352', '95,42037', 'Aceh', 'PT Angkasa Pura Indonesia'],
      ['CGK', 'Soekarno-Hatta', '-6,12556', '106,65583', 'Banten', 'PT Angkasa Pura Indonesia'],
      ['MKQ', 'Mopah', '-8,52029', '140,41846', 'Papua Selatan', 'UPBU'],
      ['XYZ', 'Bandara Tanpa Koordinat', 'invalid', '', 'Maluku', 'UPBU'],
    ]),
  };

  const belumAcceptanceInitialRows = [
    ['DAFTAR BANDAR UDARA BELUM ACCEPTANCE DSP'],
    ['No', 'Kode IATA', 'Nama Bandara', 'Provinsi / Wilayah', 'Latitude', 'Longitude'],
    [1, 'MKQ', 'Bandar Udara Mopah', 'Papua Selatan', '-8,52029', '140,41846'],
    [2, 'KOE', 'Bandar Udara El Tari', 'NTT', '-10,17157', '123,67122'],
    [3, 'LOP', 'Bandar Udara Zainuddin Abdul Madjid', 'NTB', '-8,75732', '116,27668'],
    [4, 'JOG', 'Bandar Udara Adisutjipto', 'DIY', '-7,78818', '110,43176'],
    [5, 'HLP', 'Bandar Udara Halim Perdanakusuma', 'Jakarta', '-6,26661', '106,89098'],
    [6, 'PGK', 'Bandar Udara Depati Amir', 'Babel', '-2,16228', '106,13946'],
    [7, 'BTH', 'Bandar Udara Hang Nadim', 'Kep. Riau', '1,12103', '104,11864'],
    [8, 'KNO', 'Bandar Udara Kualanamu', 'Sumut', '3,64222', '98,88528'],
    [9, 'DTB', 'Bandar Udara Silangit', 'Sumatera Utara', '2,25963', '98,99522'],
    [10, 'LSW', 'Bandar Udara Malikussaleh', 'NAD', '5,22869', '96,95043'],
    [11, '', 'Bandar Udara Cut Nyak Dhien', 'Aceh', '4,04833', '96,24917'],
    [12, '', 'Bandar Udara Internasional Khusus Z', 'Wilayah Khusus Z', '0,0', '100,0'],
    ['', '', 'Total', '', '', ''],
  ];

  const dspSheets = {
    'Bandar Udara': createMockSheet('Bandar Udara', [
      ['Kode IATA', 'Nama Bandara', 'Latitude', 'Longitude', 'Provinsi / Wilayah', 'Pengelola'],
      ['MEQ', 'Bandar Udara Cut Nyak Dhien', '4,04833', '96,24917', 'Aceh', 'UPBU'],
      ['LSW', 'Bandar Udara Malikussaleh', '5,22869', '96,95043', 'NAD', 'UPBU'],
      ['KNO', 'Bandar Udara Kualanamu', '3,64222', '98,88528', 'Sumut', 'PT Angkasa Pura Aviasi'],
      ['DTB', 'Bandar Udara Silangit', '2,25963', '98,99522', 'Sumatera Utara', 'PT Angkasa Pura Indonesia'],
      ['BTH', 'Bandar Udara Hang Nadim', '1,12103', '104,11864', 'Kep. Riau', 'BUBU BIB'],
      ['PGK', 'Bandar Udara Depati Amir', '-2,16228', '106,13946', 'Babel', 'PT Angkasa Pura Indonesia'],
      ['HLP', 'Bandar Udara Halim Perdanakusuma', '-6,26661', '106,89098', 'Jakarta', 'PT Angkasa Pura Indonesia'],
      ['CGK', 'Bandar Udara Soekarno-Hatta', '-6,12556', '106,65583', 'Banten', 'PT Angkasa Pura Indonesia'],
      ['JOG', 'Bandar Udara Adisutjipto', '-7,78818', '110,43176', 'DIY', 'PT Angkasa Pura Indonesia'],
      ['SUB', 'Bandar Udara Juanda', '-7,37983', '112,78686', 'Jawa Timur', 'PT Angkasa Pura Indonesia'],
      ['DPS', 'Bandar Udara I Gusti Ngurah Rai', '-8,74817', '115,16717', 'Bali', 'PT Angkasa Pura Indonesia'],
      ['LOP', 'Bandar Udara Zainuddin Abdul Madjid', '-8,75732', '116,27668', 'NTB', 'PT Angkasa Pura Indonesia'],
      ['KOE', 'Bandar Udara El Tari', '-10,17157', '123,67122', 'NTT', 'PT Angkasa Pura Indonesia'],
      ['MKQ', 'Bandar Udara Mopah', '-8,52029', '140,41846', 'Papua Selatan', 'UPBU'],
      ['ZZZ', 'Bandar Udara Internasional Khusus Z', '0,0', '100,0', 'Wilayah Khusus Z', 'Pemda'],
      ['Total', '', '', '', '', ''],
    ]),
    'Belum Acceptance': createMockSheet('Belum Acceptance', belumAcceptanceInitialRows.map((r) => r.slice())),
    'Acceptance 2026': createMockSheet('Acceptance 2026', [
      ['No', 'Bandar Udara', 'Nomor Lembar Penerimaan', 'Nomor Dokumen Standar Pelayanan', 'PIC', 'Tanggal', 'WILKER', 'Ket'],
      [1, 'Bandar Udara Soekarno-Hatta', 'SBU/DSP-0201/II/2026', 'DSP-CGK-2026', '1. Farhan', '2026-02-10', 'OBU Wilayah I', ''],
      [2, 'Bandar Udara Juanda', 'SBU/DSP-0202/III/2026', 'DSP-SUB-2026', '1. Andy', '2026-03-14', 'OBU Wilayah III', ''],
      [3, 'Bandar Udara I Gusti Ngurah Rai', 'SBU/DSP-0203/IV/2026', 'DSP-DPS-2026', '1. Puti', '2026-04-20', 'OBU Wilayah IV', ''],
    ]),
  };

  const ctx = loadCodeGsSandbox(operationalSheets, { authSheetsMap: {}, dspSheetsMap: dspSheets });
  ctx.setupAuthDatabase();
  const ownerLogin = postJson(ctx, { action: 'login', nip: '198608202009122003', password: '123456' });
  assert.equal(ownerLogin.status, 'success');

  // 1. parseCoordinate handles Indonesian comma decimals, dot decimals, numbers, and invalid values
  assert.equal(ctx.parseCoordinate('5,52352'), 5.52352);
  assert.equal(ctx.parseCoordinate('-6,12556'), -6.12556);
  assert.equal(ctx.parseCoordinate(' 106.65583 '), 106.65583);
  assert.equal(ctx.parseCoordinate(-8.52), -8.52);
  assert.equal(ctx.parseCoordinate('invalid'), null);
  assert.equal(ctx.parseCoordinate(''), null);
  assert.equal(ctx.parseCoordinate(null), null);

  // 2. getMasterBandaraList via doGet & doPost reads 6-column Master Bandara with comma decimals & Pengelola
  const getMasterRes = JSON.parse(ctx.doGet({ parameter: { action: 'getMasterBandaraList' } }).getContent());
  assert.equal(getMasterRes.status, 'success');
  assert.equal(getMasterRes.data.length, 4);
  const btj = getMasterRes.data.find((a) => a.kodeIata === 'BTJ');
  assert.ok(btj);
  assert.equal(btj.latitude, 5.52352);
  assert.equal(btj.longitude, 95.42037);
  assert.equal(btj.provinsi, 'Aceh');
  assert.equal(btj.pengelola, 'PT Angkasa Pura Indonesia');
  const xyz = getMasterRes.data.find((a) => a.kodeIata === 'XYZ');
  assert.equal(xyz.latitude, null);
  assert.equal(xyz.longitude, null);

  const postMasterRes = postJson(ctx, { action: 'getMasterBandaraList', token: ownerLogin.token });
  assert.equal(postMasterRes.status, 'success');
  assert.equal(postMasterRes.data.length, 4);

  // Map catalog merges live Master Bandara coordinates & pengelola over local dict
  const mergedCatalog = buildMergedMasterCatalog(getMasterRes.data);
  const mergedBtj = mergedCatalog.find((a) => a.kode === 'BTJ');
  assert.equal(mergedBtj.lat, 5.52352);
  assert.equal(mergedBtj.lng, 95.42037);
  assert.equal(mergedBtj.pengelola, 'PT Angkasa Pura Indonesia');

  // 3. DSP KPI reads tab Bandar Udara (15) and tab Belum Acceptance (12) -> covered = 3 (20%)
  //    AND enriches Pengelola on Belum Acceptance (which has NO Pengelola column!) via IATA & name lookup
  const dspRes = postJson(ctx, { action: 'getDspData', token: ownerLogin.token, category: 'ACCEPTANCE', year: 'ALL' });
  assert.equal(dspRes.status, 'success');
  assert.equal(dspRes.dspKpi.totalBandaraDsp, 15);
  assert.equal(dspRes.dspKpi.missingBandaraDsp, 12);
  assert.equal(dspRes.dspKpi.coveredBandaraDsp, 3);
  assert.equal(dspRes.kpi.totalBandaraDsp, 15, 'Denominator must come strictly from DSP tab Bandar Udara');
  assert.equal(dspRes.kpi.missingBandaraDsp, 12, 'Missing count must come strictly from DSP tab Belum Acceptance');
  assert.equal(dspRes.kpi.coveredBandaraDsp, 3, 'Covered must equal totalBandaraDsp - missingBandaraDsp');
  assert.equal(dspRes.kpi.totalMasterBandara, 15, 'Legacy alias must match totalBandaraDsp');
  assert.equal(dspRes.kpi.coveredMasterBandara, 3, 'Legacy alias must match coveredBandaraDsp');
  assert.equal(dspRes.kpi.missingMasterBandara, 12, 'Legacy alias must match missingBandaraDsp');
  assert.equal(dspRes.kpi.coveragePercent, 20);
  assert.equal(dspRes.dspBandarUdaraList.length, 15, 'dspBandarUdaraList must be returned for Add DSP autocomplete');

  // 4. Missing airports sorted Aceh -> Papua Selatan with Pengelola lookup (IATA + normalized name fallback)
  const orderedNames = dspRes.missingAirports.map((a) => a.namaBandara);
  assert.deepEqual(orderedNames, [
    'Bandar Udara Cut Nyak Dhien',        // Aceh (1) - name fallback lookup -> UPBU
    'Bandar Udara Malikussaleh',          // NAD -> Aceh (1) - IATA LSW -> UPBU
    'Bandar Udara Kualanamu',             // Sumut -> Sumatera Utara (2) - IATA KNO -> PT Angkasa Pura Aviasi
    'Bandar Udara Silangit',              // Sumatera Utara (2)
    'Bandar Udara Hang Nadim',            // Kep. Riau -> Kepulauan Riau (5) - IATA BTH -> BUBU BIB
    'Bandar Udara Depati Amir',           // Babel -> Kepulauan Bangka Belitung (8)
    'Bandar Udara Halim Perdanakusuma',   // Jakarta -> DKI Jakarta (11)
    'Bandar Udara Adisutjipto',           // DIY -> DI Yogyakarta (15)
    'Bandar Udara Zainuddin Abdul Madjid',// NTB -> Nusa Tenggara Barat (18)
    'Bandar Udara El Tari',               // NTT -> Nusa Tenggara Timur (19)
    'Bandar Udara Mopah',                 // Papua Selatan (38)
    'Bandar Udara Internasional Khusus Z',// Unknown province (999) last - name fallback -> Pemda
  ]);
  assert.equal(dspRes.missingAirports[0].pengelola, 'UPBU', 'Name fallback lookup must populate Pengelola when IATA blank');
  assert.equal(dspRes.missingAirports[2].pengelola, 'PT Angkasa Pura Aviasi', 'IATA lookup must populate Pengelola');
  assert.equal(dspRes.missingAirports[4].pengelola, 'BUBU BIB', 'IATA lookup must populate BUBU BIB');
  assert.equal(dspRes.missingAirports[11].pengelola, 'Pemda', 'Name fallback lookup must populate Pemda');

  // 5. Dashboard summary exposes 100% identical DSP KPI (no Master Bandara leakage)
  const dashRes = postJson(ctx, { action: 'getDashboardSummary', token: ownerLogin.token });
  assert.equal(dashRes.status, 'success');
  assert.equal(dashRes.dspKpi.totalBandaraDsp, 15);
  assert.equal(dashRes.dspKpi.coveredBandaraDsp, 3);
  assert.equal(dashRes.dspKpi.missingBandaraDsp, 12);
  assert.equal(dashRes.dsp.totalBandaraDsp, 15);
  assert.equal(dashRes.dsp.coveredBandaraDsp, 3);
  assert.equal(dashRes.dsp.missingBandaraDsp, 12);
  assert.equal(dashRes.dsp.totalMasterBandara, 15);

  // 6. Strict read-only invariant: Belum Acceptance tab rows must remain completely untouched
  assert.deepEqual(
    dspSheets['Belum Acceptance'].rows,
    belumAcceptanceInitialRows,
    'Belum Acceptance tab must be strictly read-only and never mutated'
  );
});

test('Code.gs DSP KPI strict lock: 175/258 from DSP tabs (never 268 from Master Bandara) and 0 on missing Bandar Udara tab', () => {
  // Simulate Operational Master Bandara having 268 rows while DSP Bandar Udara has 258 and Belum Acceptance has 83
  const masterRows = [['Kode IATA', 'Nama Bandara', 'Latitude', 'Longitude', 'Provinsi / Wilayah', 'Pengelola']];
  for (let i = 1; i <= 268; i++) {
    masterRows.push(['M' + String(i).padStart(2, '0'), 'Bandar Udara Master ' + i, '-6,1', '106,6', 'Banten', 'UPBU']);
  }

  const dspBandaraRows = [['Kode IATA', 'Nama Bandara', 'Latitude', 'Longitude', 'Provinsi / Wilayah', 'Pengelola']];
  for (let i = 1; i <= 258; i++) {
    dspBandaraRows.push(['D' + String(i).padStart(2, '0'), 'Bandar Udara DSP ' + i, '-6,2', '106,8', 'Jawa Barat', i % 2 === 0 ? 'PT Angkasa Pura Indonesia' : 'UPBU']);
  }

  const dspBelumRows = [['No', 'Kode IATA', 'Nama Bandara', 'Provinsi / Wilayah', 'Latitude', 'Longitude']];
  for (let i = 1; i <= 83; i++) {
    dspBelumRows.push([i, 'D' + String(i).padStart(2, '0'), 'Bandar Udara DSP ' + i, 'Jawa Barat', '-6,2', '106,8']);
  }

  const ctx258 = loadCodeGsSandbox(
    { 'Master Bandara': createMockSheet('Master Bandara', masterRows) },
    {
      authSheetsMap: {},
      dspSheetsMap: {
        ' bandar udara ': createMockSheet(' bandar udara ', dspBandaraRows), // Case-insensitive + whitespace trim
        'Belum Acceptance': createMockSheet('Belum Acceptance', dspBelumRows),
        'Acceptance 2026': createMockSheet('Acceptance 2026', [
          ['No', 'Bandar Udara', 'Nomor Lembar Penerimaan', 'Nomor Dokumen Standar Pelayanan', 'PIC', 'Tanggal', 'WILKER', 'Ket'],
          [1, 'Bandar Udara DSP 100', 'SBU/DSP-0100/I/2026', 'DSP-100', 'Farhan', '2026-01-10', 'OBU I', ''],
        ]),
      },
    }
  );
  ctx258.setupAuthDatabase();
  const login258 = postJson(ctx258, { action: 'login', nip: '198608202009122003', password: '123456' });
  assert.equal(login258.status, 'success');

  const dsp258 = postJson(ctx258, { action: 'getDspData', token: login258.token, category: 'ACCEPTANCE', year: 'ALL' });
  const dash258 = postJson(ctx258, { action: 'getDashboardSummary', token: login258.token });

  assert.equal(dsp258.dspKpi.totalBandaraDsp, 258);
  assert.equal(dsp258.dspKpi.missingBandaraDsp, 83);
  assert.equal(dsp258.dspKpi.coveredBandaraDsp, 175);
  assert.equal(dsp258.kpi.totalBandaraDsp, 258);
  assert.equal(dsp258.kpi.coveredBandaraDsp, 175);
  assert.equal(dsp258.kpi.totalMasterBandara, 258, 'Must NEVER leak 268 from Master Bandara');
  assert.equal(dash258.dspKpi.totalBandaraDsp, 258);
  assert.equal(dash258.dspKpi.coveredBandaraDsp, 175);
  assert.equal(dash258.dsp.totalBandaraDsp, 258);
  assert.equal(dash258.dsp.coveredBandaraDsp, 175);
  assert.equal(dash258.dsp.missingBandaraDsp, 83);
  assert.equal(dsp258.missingAirports[0].pengelola, 'UPBU');
  assert.equal(dsp258.missingAirports.find((a) => a.kodeIata === 'D02').pengelola, 'PT Angkasa Pura Indonesia');

  // Missing "Bandar Udara" tab in DSP spreadsheet MUST return 0 with clear error (NEVER fall back to 268 Master Bandara)
  const ctxMissingTab = loadCodeGsSandbox(
    { 'Master Bandara': createMockSheet('Master Bandara', masterRows) },
    {
      authSheetsMap: {},
      dspSheetsMap: {
        'Acceptance 2026': createMockSheet('Acceptance 2026', [
          ['No', 'Bandar Udara', 'Nomor Lembar Penerimaan', 'Nomor Dokumen Standar Pelayanan', 'PIC', 'Tanggal', 'WILKER', 'Ket'],
          [1, 'Bandar Udara DSP 100', 'SBU/DSP-0100/I/2026', 'DSP-100', 'Farhan', '2026-01-10', 'OBU I', ''],
        ]),
      },
    }
  );
  ctxMissingTab.setupAuthDatabase();
  const loginMissing = postJson(ctxMissingTab, { action: 'login', nip: '198608202009122003', password: '123456' });
  const dspMissing = postJson(ctxMissingTab, { action: 'getDspData', token: loginMissing.token, category: 'ACCEPTANCE', year: 'ALL' });
  const dashMissing = postJson(ctxMissingTab, { action: 'getDashboardSummary', token: loginMissing.token });

  assert.equal(dspMissing.dspKpi.totalBandaraDsp, 0, 'Missing Bandar Udara tab must return 0, NEVER fallback to Master Bandara');
  assert.equal(dspMissing.dspKpi.coveredBandaraDsp, 0);
  assert.ok(String(dspMissing.dspKpi.error).includes('Bandar Udara'), 'Error message must clearly identify missing Bandar Udara tab');
  assert.equal(dashMissing.dsp.totalBandaraDsp, 0);
  assert.equal(dashMissing.dsp.coveredBandaraDsp, 0);
});

test('Layer 1 & 2 Backend: MODULE_REGISTRY, SheetsEngine_ v4 batchGet + 429 retry + fallback, and CacheManager_ auto-chunking', () => {
  const apiCalls = { get: 0, batchGet: 0, lastRanges: null };
  let failOnceWith429 = true;
  const mockSheetsApi = {
    Spreadsheets: {
      get: (ssId) => {
        apiCalls.get += 1;
        if (ssId === '1m6V4FQkq_VB-LVY3yhF-ynnEqhDtyOmZyMT50PJfbmE') {
          return {
            sheets: [
              { properties: { title: "Acceptance '26" } },
              { properties: { title: 'Bandar Udara' } },
            ],
          };
        }
        return { sheets: [{ properties: { title: 'Master Bandara' } }] };
      },
      Values: {
        batchGet: (ssId, opts) => {
          apiCalls.batchGet += 1;
          apiCalls.lastRanges = opts.ranges;
          if (failOnceWith429) {
            failOnceWith429 = false;
            throw new Error('429 RESOURCE_EXHAUSTED: Quota exceeded for quota metric');
          }
          return {
            valueRanges: opts.ranges.map((r) => ({
              range: r,
              values: [['HeaderA', 'HeaderB'], ['Val1', r]],
            })),
          };
        },
      },
    },
  };

  const ctx = loadCodeGsSandbox(
    {
      'Master Bandara': createMockSheet('Master Bandara', [
        ['Kode IATA', 'Nama Bandara', 'Latitude', 'Longitude', 'Provinsi / Wilayah', 'Pengelola'],
        ['CGK', 'Soekarno-Hatta', '-6,1255', '106,6558', 'Banten', 'PT Angkasa Pura Indonesia'],
      ]),
    },
    {
      authSheetsMap: {},
      dspSheetsMap: {
        'Bandar Udara': createMockSheet('Bandar Udara', [
          ['Kode IATA', 'Nama Bandara', 'Provinsi / Wilayah', 'Pengelola'],
          ['CGK', 'Soekarno-Hatta', 'Banten', 'PT Angkasa Pura Indonesia'],
        ]),
      },
      mockSheetsApi,
    }
  );

  // 1. MODULE_REGISTRY active + future slots check
  const MODULE_REGISTRY = vm.runInContext('MODULE_REGISTRY', ctx);
  const SheetsEngine_ = vm.runInContext('SheetsEngine_', ctx);
  const CacheManager_ = vm.runInContext('CacheManager_', ctx);
  const activeKeys = ['surat_keluar', 'agenda', 'dsp', 'ba_asistensi_dsp', 'ba_jaster', 'tarif', 'master_bandara', 'dashboard_summary'];
  const futureKeys = ['los', 'konsesi', 'pengawasan', 'ss_bubu', 'ba_asistensi_jaster'];
  for (const k of activeKeys) {
    assert.equal(MODULE_REGISTRY[k].enabled, true, `Active module ${k} must be enabled`);
    assert.ok(MODULE_REGISTRY[k].ttlSeconds >= 300);
  }
  assert.equal(MODULE_REGISTRY.master_bandara.ttlSeconds, 21600);
  assert.equal(MODULE_REGISTRY.dsp.fallbackId, '1m6V4FQkq_VB-LVY3yhF-ynnEqhDtyOmZyMT50PJfbmE');
  assert.equal(MODULE_REGISTRY.agenda.fallbackId, '1zVumk-UiR2qvYj7fso48Mz98YEIvsdOO4fhTomKmi2I');
  for (const k of futureKeys) {
    assert.equal(MODULE_REGISTRY[k].enabled, false, `Future module ${k} must be disabled placeholder`);
    assert.ok(MODULE_REGISTRY[k].propKey.startsWith('SHEET_ID_'));
  }

  // 2. SheetsEngine_ uses Sheets API v4, escapes single quotes in tab names, retries once after 800ms on 429
  const titlesRes = SheetsEngine_.listSheetTitlesDetailed('1m6V4FQkq_VB-LVY3yhF-ynnEqhDtyOmZyMT50PJfbmE');
  assert.equal(titlesRes.engine, 'sheets_api');
  assert.deepEqual(JSON.parse(JSON.stringify(titlesRes.titles)), ["Acceptance '26", 'Bandar Udara']);

  const batchRes = SheetsEngine_.batchReadTabsDetailed('1m6V4FQkq_VB-LVY3yhF-ynnEqhDtyOmZyMT50PJfbmE', ["Acceptance '26", 'Bandar Udara']);
  assert.equal(batchRes.engine, 'sheets_api');
  assert.equal(apiCalls.batchGet, 2, 'Must retry 1x after transient 429 error');
  assert.deepEqual(ctx.__sleepCalls, [800], 'Must wait 800ms before retrying');
  assert.deepEqual(JSON.parse(JSON.stringify(apiCalls.lastRanges)), ["'Acceptance ''26'", "'Bandar Udara'"]);
  assert.equal(batchRes.data["Acceptance '26"].length, 2);

  // 3. SheetsEngine_ falls back automatically to SpreadsheetApp when Sheets API is absent
  const ctxFallback = loadCodeGsSandbox(
    {
      'Master Bandara': createMockSheet('Master Bandara', [
        ['Kode IATA', 'Nama Bandara'],
        ['SUB', 'Juanda'],
      ]),
    },
    { authSheetsMap: {} }
  );
  const fbEngine = vm.runInContext('SheetsEngine_', ctxFallback);
  const fbRes = fbEngine.batchReadTabsDetailed('mock-operational-ss-id', ['Master Bandara']);
  assert.equal(fbRes.engine, 'spreadsheet_app');
  assert.equal(fbRes.data['Master Bandara'].length, 2);

  // 4. CacheManager_ small payload + auto-chunking (> 80,000 chars) + missing part graceful miss + invalidateModule
  const smallSaved = CacheManager_.set('dsp:small', { ok: true, count: 5 }, 300, { moduleKey: 'dsp', engine: 'sheets_api' });
  assert.equal(smallSaved.chunked, false);
  assert.equal(ctx.__cacheStore.has('SUBDIT5_CACHE_V2_dsp:small'), true);
  assert.deepEqual(JSON.parse(JSON.stringify(CacheManager_.get('dsp:small'))), { ok: true, count: 5 });

  const bigRows = [];
  for (let i = 0; i < 1200; i++) {
    bigRows.push({ idx: i, bandara: 'Bandar Udara Internasional Contoh ' + i, ket: 'X'.repeat(65) });
  }
  const bigSaved = CacheManager_.set('dsp:bundle', bigRows, 300, { moduleKey: 'dsp', engine: 'sheets_api' });
  assert.equal(bigSaved.chunked, true, 'Payload > 80,000 chars must be auto-chunked');
  assert.ok(bigSaved.parts >= 2, 'Chunked payload must span multiple parts');
  assert.equal(ctx.__cacheStore.has('SUBDIT5_CACHE_V2_dsp:bundle__p0'), true);
  assert.equal(ctx.__cacheStore.has('SUBDIT5_CACHE_V2_dsp:bundle__p1'), true);
  const restoredBig = CacheManager_.get('dsp:bundle');
  assert.equal(restoredBig.length, 1200);
  assert.equal(restoredBig[1199].idx, 1199);

  // Missing chunk part must return null gracefully without throwing
  ctx.__cacheStore.delete('SUBDIT5_CACHE_V2_dsp:bundle__p1');
  assert.equal(CacheManager_.get('dsp:bundle'), null);

  // invalidateModule clears module keys + dashboard_summary
  CacheManager_.set('dashboard_summary:2026-06-15', { ok: true }, 300, { moduleKey: 'dashboard_summary' });
  CacheManager_.set('dsp:test2', { v: 1 }, 300, { moduleKey: 'dsp' });
  CacheManager_.set('surat_keluar:2026', [{ id: 1 }], 300, { moduleKey: 'surat_keluar' });
  CacheManager_.invalidateModule('dsp');
  assert.equal(CacheManager_.get('dsp:test2'), null);
  assert.equal(CacheManager_.get('dashboard_summary:2026-06-15'), null);
  assert.deepEqual(JSON.parse(JSON.stringify(CacheManager_.get('surat_keluar:2026'))), [{ id: 1 }], 'Unrelated module cache must stay intact');

  // 5. testSheetsApiEngine() 0-arg one-click diagnostic runs cleanly and logs timing
  const diag = ctx.testSheetsApiEngine();
  assert.equal(diag.status, 'success');
  assert.equal(diag.cacheTest.normalOk, true);
  assert.equal(diag.cacheTest.chunkedOk, true);
  assert.ok(ctx.__logLines.some((l) => l.includes('[testSheetsApiEngine]')));
});

test('Layer 2 Backend: cacheInfo hit/miss, forceRefresh, mutation auto-invalidation, and security cache exclusion', () => {
  const ctx = loadCodeGsSandbox(
    {
      'Master Bandara': createMockSheet('Master Bandara', [
        ['Kode IATA', 'Nama Bandara', 'Latitude', 'Longitude', 'Provinsi / Wilayah', 'Pengelola'],
        ['CGK', 'Soekarno-Hatta', '-6,1255', '106,6558', 'Banten', 'PT Angkasa Pura Indonesia'],
      ]),
      'Surat Keluar 2026': createMockSheet('Surat Keluar 2026', [
        [], [], [],
        ['No', 'Bulan', 'Tanggal', 'Nomor Surat', 'Dari', 'Kepada', 'Perihal', 'ND', 'Surat', 'Lamp', 'Status'],
        [1, 'Juni', '2026-06-10', 'UM.001/1/1/SBU-2026', 'Kasubdit 5', 'Dir Bandara', 'Perihal A', '', '', '', ''],
      ]),
      'BA DOC Jasa Terkait 2025': createMockSheet('BA DOC Jasa Terkait 2025', [
        [], [], [],
        ['No', 'Tanggal', 'Nomor BA', 'Nama PT', 'Lokasi Bandara', 'Link BA', 'PIC'],
        [1, '2025-05-01', 'BA.01/CGK/2025', 'PT Alpha', 'Soekarno-Hatta', '', 'Farhan'],
      ]),
      'BA DOC Jasa Terkait 2026': createMockSheet('BA DOC Jasa Terkait 2026', [
        [], [], [],
        ['No', 'Tanggal', 'Nomor BA', 'Nama PT', 'Lokasi Bandara', 'Link BA', 'PIC'],
        [1, '2026-06-12', 'BA.02/CGK/2026', 'PT Beta', 'Soekarno-Hatta', '', 'Farhan'],
      ]),
    },
    {
      authSheetsMap: {},
      dspSheetsMap: {
        'Bandar Udara': createMockSheet('Bandar Udara', [
          ['Kode IATA', 'Nama Bandara', 'Provinsi / Wilayah', 'Pengelola'],
          ['CGK', 'Soekarno-Hatta', 'Banten', 'PT Angkasa Pura Indonesia'],
        ]),
        'Belum Acceptance': createMockSheet('Belum Acceptance', [
          ['No', 'Kode IATA', 'Nama Bandara', 'Provinsi / Wilayah'],
        ]),
        'Acceptance 2026': createMockSheet('Acceptance 2026', [
          ['No', 'Bandar Udara', 'Nomor Lembar Penerimaan', 'Nomor Dokumen Standar Pelayanan', 'PIC', 'Tanggal', 'WILKER', 'Ket'],
          [1, 'Soekarno-Hatta', 'SBU/DSP-0001/I/2026', 'DSP-001', 'Farhan', '2026-01-10', 'OBU I', ''],
        ]),
      },
      agendaSheetsMap: {},
    }
  );
  ctx.setupAuthDatabase();
  const ownerLogin = postJson(ctx, { action: 'login', nip: '200104132023101004', password: '123456' });
  assert.equal(ownerLogin.status, 'success');
  assert.equal(ownerLogin.user.role, 'OWNER');

  // 1. DSP cache miss -> hit -> forceRefresh miss -> mutation invalidates DSP + dashboard_summary
  const dsp1 = postJson(ctx, { action: 'getDspData', token: ownerLogin.token, category: 'ACCEPTANCE', year: 'ALL' });
  assert.equal(dsp1.cacheInfo.hit, false);
  const dsp2 = postJson(ctx, { action: 'getDspData', token: ownerLogin.token, category: 'ACCEPTANCE', year: 'ALL' });
  assert.equal(dsp2.cacheInfo.hit, true);
  const dspForce = postJson(ctx, { action: 'getDspData', token: ownerLogin.token, category: 'ACCEPTANCE', year: 'ALL', forceRefresh: true });
  assert.equal(dspForce.cacheInfo.hit, false);

  const dash1 = postJson(ctx, { action: 'getDashboardSummary', token: ownerLogin.token });
  assert.equal(dash1.cacheInfo.hit, false);
  const dash2 = postJson(ctx, { action: 'getDashboardSummary', token: ownerLogin.token });
  assert.equal(dash2.cacheInfo.hit, true);

  // Creating a DSP record must auto-invalidate both DSP and Dashboard caches
  const createDsp = postJson(ctx, {
    action: 'createDspRecord',
    token: ownerLogin.token,
    sheetName: 'Acceptance 2026',
    category: 'ACCEPTANCE',
    bandara: 'Juanda',
    nomorLembar: 'SBU/DSP-0002/II/2026',
    nomorDsp: 'DSP-002',
    pic: 'Farhan',
    tanggal: '2026-02-15',
    wilker: 'OBU III',
    keterangan: '',
  });
  assert.equal(createDsp.status, 'success');
  const dspAfterWrite = postJson(ctx, { action: 'getDspData', token: ownerLogin.token, category: 'ACCEPTANCE', year: 'ALL' });
  assert.equal(dspAfterWrite.cacheInfo.hit, false, 'DSP cache must be invalidated after createDspRecord');
  assert.equal(dspAfterWrite.data.length, 2);
  const dashAfterWrite = postJson(ctx, { action: 'getDashboardSummary', token: ownerLogin.token });
  assert.equal(dashAfterWrite.cacheInfo.hit, false, 'Dashboard cache must be invalidated after createDspRecord');

  // 2. BA Jasa Terkait year=ALL reuses Dashboard-warmed cache, supports forceRefresh, and invalidates on addBAJasaTerkait
  const baAll1 = postJson(ctx, { action: 'getBAJasaTerkait', year: 'ALL' });
  assert.equal(baAll1.status, 'success');
  assert.equal(baAll1.data.length, 2);
  assert.equal(baAll1.cacheInfo.hit, true, 'BA year=ALL must reuse cache pre-warmed by Dashboard');
  const baAllForce = postJson(ctx, { action: 'getBAJasaTerkait', year: 'ALL', forceRefresh: true });
  assert.equal(baAllForce.cacheInfo.hit, false);
  const baAll2 = postJson(ctx, { action: 'getBAJasaTerkait', year: 'ALL' });
  assert.equal(baAll2.cacheInfo.hit, true);

  const addBa = postJson(ctx, {
    action: 'addBAJasaTerkait',
    token: ownerLogin.token,
    year: '2026',
    tanggal: '2026-06-20',
    kodeBandara: 'SUB',
    lokasiBandara: 'Juanda',
    namaPT: 'PT Contoh Aviasi',
    picList: ['Farhan'],
  });
  assert.equal(addBa.status, 'success', addBa.message || JSON.stringify(addBa));
  const baAll3 = postJson(ctx, { action: 'getBAJasaTerkait', year: 'ALL' });
  assert.equal(baAll3.cacheInfo.hit, false, 'BA cache must be invalidated after addBAJasaTerkait');
  assert.equal(baAll3.data.length, 3);

  // 3. Agenda caches and invalidates on createAgenda
  const ag1 = postJson(ctx, { action: 'getAgendaList', token: ownerLogin.token, tabName: 'Agenda 2027' });
  assert.equal(ag1.cacheInfo.hit, false);
  const ag2 = postJson(ctx, { action: 'getAgendaList', token: ownerLogin.token, tabName: 'Agenda 2027' });
  assert.equal(ag2.cacheInfo.hit, true);
  const createAg = postJson(ctx, {
    action: 'createAgenda',
    token: ownerLogin.token,
    tabName: 'Agenda 2027',
    tanggal: '2027-02-01',
    jamMulai: '10:00',
    jamSelesai: '12:00',
    acara: 'Rapat Evaluasi',
    pesertaNips: ['200104132023101004'],
    tempat: 'Ruang Rapat 2',
  });
  assert.equal(createAg.status, 'success', createAg.message || JSON.stringify(createAg));
  const ag3 = postJson(ctx, { action: 'getAgendaList', token: ownerLogin.token, tabName: 'Agenda 2027' });
  assert.equal(ag3.cacheInfo.hit, false, 'Agenda cache must be invalidated after createAgenda');
  assert.equal(ag3.data.length, 1);

  // 4. Security exclusion: auth, BUBU access, activity logs, notifications NEVER write SUBDIT5_CACHE_V2_* keys
  ctx.__cacheStore.clear();
  postJson(ctx, { action: 'checkBubuAccess', token: ownerLogin.token });
  postJson(ctx, { action: 'getActivityLogs', token: ownerLogin.token, limit: 20 });
  postJson(ctx, { action: 'getNotifications', token: ownerLogin.token });
  const securityCacheKeys = Array.from(ctx.__cacheStore.keys()).filter((k) => k.startsWith('SUBDIT5_CACHE_V2_'));
  assert.deepEqual(securityCacheKeys, [], 'Auth, BUBU access, Log Aktivitas, and Notifications must NEVER be cached in CacheManager_');
});

test('Layer 3 Frontend: SwrCache key naming, security guard, QuotaExceeded eviction, clearAll, dedupFetch, and polling intervals', async () => {
  // In-memory localStorage mock with optional quota limit
  function createMockStorage(maxTotalChars = Infinity) {
    const map = new Map();
    return {
      _map: map,
      get length() {
        return map.size;
      },
      key: (i) => Array.from(map.keys())[i] || null,
      getItem: (k) => (map.has(k) ? map.get(k) : null),
      removeItem: (k) => map.delete(k),
      setItem: (k, v) => {
        const valStr = String(v);
        let projected = valStr.length;
        for (const [ek, ev] of map.entries()) {
          if (ek !== k) projected += ev.length;
        }
        if (projected > maxTotalChars) {
          const err = new Error('QuotaExceededError');
          err.name = 'QuotaExceededError';
          throw err;
        }
        map.set(k, valStr);
      },
    };
  }

  const storage = createMockStorage();
  const user = { nip: '198608202009122003', role: 'OWNER' };

  // 1. Key format & fresh/stale detection
  assert.equal(SwrCache.NOTIF_POLL_INTERVAL_MS, 90000);
  assert.equal(SwrCache.NOTIF_VISIBILITY_MIN_GAP_MS, 60000);
  assert.equal(SwrCache.PREFETCH_TTL_MS, 180000);
  assert.equal(SwrCache.buildStorageKey(user, 'dsp'), 'subdit5_swr_v2_198608202009122003_OWNER_dsp');

  assert.equal(SwrCache.set(user, 'dsp', { rows: [1, 2] }, { nowMs: 100000 }, storage), true);
  const entry = SwrCache.get(user, 'dsp', storage);
  assert.deepEqual(entry.data, { rows: [1, 2] });
  assert.equal(SwrCache.isFresh(entry, 180000, 200000), true);
  assert.equal(SwrCache.isFresh(entry, 180000, 300000), false);

  // 2. Forbidden security modules must NEVER be stored or read
  assert.equal(SwrCache.set(user, 'tarif_bubu', { secret: true }, {}, storage), false);
  assert.equal(SwrCache.set(user, 'log_aktivitas', [{ a: 1 }], {}, storage), false);
  assert.equal(SwrCache.set(user, 'notifications', [{ n: 1 }], {}, storage), false);
  assert.equal(SwrCache.get(user, 'tarif_bubu', storage), null);

  // 3. QuotaExceededError auto-evicts oldest SWR entry without crashing
  const tinyStorage = createMockStorage(320);
  assert.equal(SwrCache.set(user, 'mod_old', { v: 'A'.repeat(60) }, { nowMs: 1000 }, tinyStorage), true);
  assert.equal(SwrCache.set(user, 'mod_mid', { v: 'B'.repeat(60) }, { nowMs: 2000 }, tinyStorage), true);
  assert.equal(SwrCache.set(user, 'mod_new', { v: 'C'.repeat(60) }, { nowMs: 3000 }, tinyStorage), true);
  assert.equal(SwrCache.get(user, 'mod_old', tinyStorage), null, 'Oldest SWR entry must be evicted when quota is full');
  assert.ok(SwrCache.get(user, 'mod_new', tinyStorage), 'Newest SWR entry must be saved after evicting oldest');

  // 4. clearAll clears all subdit5_swr_v2_* entries while keeping unrelated keys intact
  storage.setItem('subdit5_auth_session_v1', 'keep-me');
  const cleared = SwrCache.clearAll(storage);
  assert.ok(cleared >= 1);
  assert.equal(SwrCache.get(user, 'dsp', storage), null);
  assert.equal(storage.getItem('subdit5_auth_session_v1'), 'keep-me');

  // 5. In-flight deduplication ensures concurrent calls execute fetcher only once
  SwrCache.clearInFlight();
  let fetchCount = 0;
  const fetcher = async () => {
    fetchCount += 1;
    await new Promise((r) => setTimeout(r, 15));
    return { ok: true, count: fetchCount };
  };
  const [r1, r2, r3] = await Promise.all([
    SwrCache.dedupFetch('getDspData:ALL', fetcher),
    SwrCache.dedupFetch('getDspData:ALL', fetcher),
    SwrCache.dedupFetch('getDspData:ALL', fetcher),
  ]);
  assert.equal(fetchCount, 1, 'Concurrent identical requests must be deduplicated into 1 fetch');
  assert.deepEqual(r1, r2);
  assert.deepEqual(r2, r3);
  assert.equal(SwrCache.isInFlight('getDspData:ALL'), false, 'In-flight entry must clean up after resolution');
});

test('Surat Keluar Kepada: dynamic header read, create/update preserving Dari/Konseptor/links, and v2 cache invalidation', () => {
  const suratSheet = createMockSheet('Surat Keluar 2026', [
    ['DAFTAR SURAT KELUAR SUBDIT 5'],
    [],
    [],
    ['No', 'Tanggal', 'Nomor Surat Keluar', 'Perihal', 'Dari', 'Kepada', 'Keterangan / Konsep', 'Link ND Kasubdit', 'Link Surat Direktur', 'Link Dirjen', 'Link Hukum'],
    [1, '2026-06-01', 'UM.001/1/1/DBU-2026', 'Permohonan Evaluasi Tarif', 'Kasubdit 5', 'Dir Bandara', 'Farhan', 'https://drive.google.com/file/d/nd1/view', 'https://drive.google.com/file/d/sd1/view', '', ''],
    [2, '2026-06-02', 'UM.001/1/2/DBU-2026', 'Undangan Rapat Kosong Kepada', 'Kasubdit 5', '', 'Tris', 'https://drive.google.com/file/d/nd2/view', '', '', ''],
  ]);

  const ctx = loadCodeGsSandbox(
    {
      'Surat Keluar 2026': suratSheet,
    },
    { authSheetsMap: {} }
  );
  ctx.setupAuthDatabase();
  const ownerLogin = postJson(ctx, { action: 'login', nip: '200104132023101004', password: '123456' });
  assert.equal(ownerLogin.status, 'success');

  // 1. Read returns exact Kepada (empty cell stays '' rather than faked 'Dir Bandara') + v2 cache key
  const read1 = JSON.parse(ctx.doGet({ parameter: { action: 'getSuratKeluar', year: '2026' } }).getContent());
  assert.equal(read1.status, 'success');
  assert.equal(read1.data.length, 2);
  assert.equal(read1.data[0][5], 'Dir Bandara');
  assert.equal(read1.data[1][5], '');
  assert.equal(ctx.__cacheStore.has('SUBDIT5_CACHE_V2_surat_keluar:v2:2026'), true);

  // 2. Create with multi-recipient Kepada preserves Dari ('Kasubdit 5') & Konseptor
  const created = postJson(ctx, {
    action: 'addSuratKeluar',
    token: ownerLogin.token,
    year: '2026',
    tanggal: '2026-06-15',
    perihal: 'Koordinasi Lintas Bagian',
    kepada: 'Bagkum, Bagkeu, Tatanan',
    konseptor: 'Amy',
  });
  assert.equal(created.status, 'success');
  assert.equal(created.kepada, 'Bagkum, Bagkeu, Tatanan');
  assert.equal(suratSheet.rows[6][4], 'Kasubdit 5', 'Kolom Dari harus tetap Kasubdit 5');
  assert.equal(suratSheet.rows[6][5], 'Bagkum, Bagkeu, Tatanan', 'Kolom Kepada harus terisi tepat');
  assert.equal(suratSheet.rows[6][6], 'Amy', 'Kolom Keterangan / Konsep tidak boleh tergeser');

  // Cache must be invalidated after create
  assert.equal(ctx.__cacheStore.has('SUBDIT5_CACHE_V2_surat_keluar:v2:2026'), false);

  // 3. Update ONLY Kepada (without uploading new PDF) preserves existing ND/Surat links, Dari, and Konseptor
  const updated = postJson(ctx, {
    action: 'updateSuratKeluar',
    token: ownerLogin.token,
    year: '2026',
    noUrut: 1,
    rowNumber: 5,
    nomorSurat: 'UM.001/1/1/DBU-2026',
    kepada: 'KSIHU, Dir Bandara',
  });
  assert.equal(updated.status, 'success');
  assert.equal(updated.kepada, 'KSIHU, Dir Bandara');
  assert.equal(suratSheet.rows[4][4], 'Kasubdit 5');
  assert.equal(suratSheet.rows[4][5], 'KSIHU, Dir Bandara');
  assert.equal(suratSheet.rows[4][6], 'Farhan');
  assert.equal(suratSheet.rows[4][7], 'https://drive.google.com/file/d/nd1/view');
  assert.equal(suratSheet.rows[4][8], 'https://drive.google.com/file/d/sd1/view');
});

test('Modul BA Asistensi DSP (Bimtek): unconfigured guard, ignore Pegawai tab, filter blank rows, first-empty-row insert, auto-number, new year 2027, USER CRUD & delete audit', () => {
  // 1. Graceful 503 response when SHEET_ID_BA_ASISTENSI_DSP is not configured
  const ctxUnconf = loadCodeGsSandbox({}, { authSheetsMap: {} });
  ctxUnconf.setupAuthDatabase();
  const unconfLogin = postJson(ctxUnconf, { action: 'login', nip: '200104132023101004', password: '123456' });
  const unconfRes = postJson(ctxUnconf, { action: 'getBaAsistensiDsp', token: unconfLogin.token });
  assert.equal(unconfRes.status, 'error');
  assert.equal(unconfRes.code, 503);
  assert.equal(unconfRes.unconfigured, true);

  // 2. Configured Spreadsheet with Pegawai tab (must be ignored), 2025 tab, and 2026 tab with pre-numbered blank rows + duplicate No 6, 6
  const baAsistensiId = 'mock-ba-asistensi-dsp-ss-id';
  const sheetPegawai = createMockSheet('Pegawai', [
    ['Nama', 'NIP'],
    ['Farhan', '200104132023101004'],
  ]);
  const sheet2025 = createMockSheet('2025', [
    [],
    ['NOMOR BERITA ACARA BIMTEK DOKUMEN STANDAR PELAYANAN TAHUN 2025'],
    [],
    ['No', 'Nomor Bimtek', 'Bandar Udara', 'Tanggal', 'PIC'],
    [1, '01/BIMTEK/DSP/CGK/XI/2025', 'Bandar Udara Soekarno-Hatta', '10 s.d 12 November 2025', '1. Farhan'],
  ]);
  const sheet2026 = createMockSheet('2026', [
    [],
    ['NOMOR BERITA ACARA BIMTEK DOKUMEN STANDAR PELAYANAN TAHUN 2026'],
    [],
    ['No', 'Nomor Bimtek', 'Bandar Udara', 'Tanggal', 'PIC'],
    [1, '01/BIMTEK/DSP/SUB/I/2026', 'Bandar Udara Juanda', '12 s.d 14 Januari 2026', '1. Farhan\n2. Amy'],
    [6, '06/BIMTEK/DSP/KNO/II/2026', 'Bandar Udara Kualanamu', '10 s.d 12 Februari 2026', '1. Tris'],
    [6, '', '', '', ''], // Pre-numbered blank row with duplicate No 6!
    [7, '', '', '', ''], // Pre-numbered blank row
  ]);
  const baSheetsMap = {
    Pegawai: sheetPegawai,
    '2025': sheet2025,
    '2026': sheet2026,
  };
  const baSpreadsheet = {
    getId: () => baAsistensiId,
    getName: () => 'Penomoran BA Bimtek Dokumen Standar Pelayanan',
    getSheets: () => Object.values(baSheetsMap),
    getSheetByName: (name) => baSheetsMap[name] || null,
    insertSheet: (name) => {
      baSheetsMap[name] = createMockSheet(name, []);
      return baSheetsMap[name];
    },
  };

  const ctx = loadCodeGsSandbox(
    {},
    {
      authSheetsMap: {},
      scriptProperties: { SHEET_ID_BA_ASISTENSI_DSP: baAsistensiId },
      extraSpreadsheetsById: { [baAsistensiId]: baSpreadsheet },
    }
  );
  ctx.setupAuthDatabase();
  const ownerLogin = postJson(ctx, { action: 'login', nip: '200104132023101004', password: '123456' });
  const userLogin = postJson(ctx, { action: 'login', nip: '198203262005021003', password: '123456' });
  assert.equal(userLogin.status, 'success');
  assert.equal(userLogin.user.role, 'USER');

  // 3. Read ignores Pegawai & pre-numbered blank rows, returns nextSequenceByYear & caches
  const list1 = postJson(ctx, { action: 'getBaAsistensiDsp', token: userLogin.token });
  assert.equal(list1.status, 'success');
  assert.deepEqual(JSON.parse(JSON.stringify(list1.availableYears)), ['2026', '2025']);
  assert.equal(list1.records.length, 3, 'Pre-numbered blank rows and Pegawai tab must be excluded');
  assert.equal(list1.nextSequenceByYear['2026'], '07');
  assert.equal(list1.nextSequenceByYear['2025'], '02');
  assert.equal(list1.cacheInfo.hit, false);

  const list2 = postJson(ctx, { action: 'getBaAsistensiDsp', token: userLogin.token });
  assert.equal(list2.cacheInfo.hit, true);

  // 4. USER creates record in 2026 -> writes into row 7 (first empty pre-numbered row), corrects duplicate No 6 -> 7, does NOT call appendRow
  const created2026 = postJson(ctx, {
    action: 'createBaAsistensiDsp',
    token: userLogin.token,
    year: '2026',
    kodeIata: 'UPG',
    tanggalIso: '2026-07-13',
    tanggal: '13 s.d 16 Juli 2026',
    bandarUdara: 'Bandar Udara Sultan Hasanuddin',
    pic: '1. Farhan\n2. Staf DSP',
  });
  assert.equal(created2026.status, 'success');
  assert.equal(created2026.record.rowNumber, 7, 'Harus menulis pada baris kosong pertama (row 7), bukan appendRow');
  assert.equal(created2026.record.no, 7, 'Nomor urut duplikat (6, 6) harus diperbaiki menjadi 7');
  assert.equal(created2026.record.nomorBimtek, '07/BIMTEK/DSP/UPG/VII/2026');
  assert.equal(sheet2026.rows[6][0], 7);
  assert.equal(sheet2026.rows[6][1], '07/BIMTEK/DSP/UPG/VII/2026');
  assert.equal(sheet2026.rows[6][2], 'Bandar Udara Sultan Hasanuddin');

  // 5. Create record for new year 2027 without IATA -> auto-creates tab 2027 with merged Row 2 title + Row 4 headers & resets seq to 01
  const created2027 = postJson(ctx, {
    action: 'createBaAsistensiDsp',
    token: userLogin.token,
    year: '2027',
    kodeIata: '',
    tanggalIso: '2027-03-04',
    tanggal: 'Kamis, 4 Maret 2027',
    bandarUdara: 'Bandar Udara Baru Nusantara',
    pic: '1. Staf DSP',
  });
  assert.equal(created2027.status, 'success');
  assert.ok(baSheetsMap['2027'], 'Tab tahun baru 2027 harus dibuat otomatis');
  assert.equal(baSheetsMap['2027'].rows[1][0], 'NOMOR BERITA ACARA BIMTEK DOKUMEN STANDAR PELAYANAN TAHUN 2027');
  assert.equal(baSheetsMap['2027'].mergedRanges.some((m) => m.row === 2 && m.col === 1 && m.numCols === 5), true);
  assert.deepEqual(JSON.parse(JSON.stringify(baSheetsMap['2027'].rows[3].slice(0, 5))), ['No', 'Nomor Bimtek', 'Bandar Udara', 'Tanggal', 'PIC']);
  assert.equal(created2027.record.no, 1);
  assert.equal(created2027.record.nomorBimtek, '01/BIMTEK/DSP/III/2027', 'Segmen IATA kosong harus dihilangkan tanpa garis miring ganda');

  // 6. USER updates record
  const updated2027 = postJson(ctx, {
    action: 'updateBaAsistensiDsp',
    token: userLogin.token,
    sheetName: '2027',
    rowNumber: created2027.record.rowNumber,
    nomorBimtek: '01/BIMTEK/DSP/NTR/III/2027',
    bandarUdara: 'Bandar Udara Nusantara',
    tanggal: '4 s.d 6 Maret 2027',
    pic: '1. Staf DSP\n2. Farhan',
  });
  assert.equal(updated2027.status, 'success');
  assert.equal(baSheetsMap['2027'].rows[4][1], '01/BIMTEK/DSP/NTR/III/2027');
  assert.equal(baSheetsMap['2027'].rows[4][2], 'Bandar Udara Nusantara');

  // 7. USER deletes record -> logs before delete & invalidates cache
  const deleted2027 = postJson(ctx, {
    action: 'deleteBaAsistensiDsp',
    token: userLogin.token,
    sheetName: '2027',
    rowNumber: created2027.record.rowNumber,
  });
  assert.equal(deleted2027.status, 'success');
  const logsRes = postJson(ctx, { action: 'getActivityLogs', token: ownerLogin.token });
  assert.equal(logsRes.status, 'success');
  const baLogs = logsRes.logs.filter((l) => String(l.modul || '').includes('BA Asistensi DSP'));
  assert.ok(baLogs.some((l) => l.aksi === 'TAMBAH'));
  assert.ok(baLogs.some((l) => l.aksi === 'EDIT'));
  assert.ok(baLogs.some((l) => l.aksi === 'HAPUS'));
});

test('Upload Hardening, doPost Top-Level Catch, ADMIN/OWNER Upload, Dynamic ND/Surat Mapping, USER DSP RBAC & testDriveUpload', () => {
  const suratRows = [
    ['DAFTAR SURAT KELUAR SUBDIREKTORAT 5 TAHUN 2026'],
    [''],
    [''],
    ['No', 'Tanggal', 'Nomor Surat Keluar', 'Perihal', 'Dari', 'Kepada', 'Keterangan/Konseptor', 'ND Kasubdit', 'Link Surat', 'Surat Dirjen', 'Acc Hukum'],
    [1, new Date(2026, 2, 10), 'UM.001/1/1/DBU-2026', 'Permohonan Verifikasi', 'Kasubdit 5', 'Dir Bandara', 'Farhan', '', '', '', ''],
  ];
  const baRows = [
    ['DAFTAR BERITA ACARA DOC JASA TERKAIT TAHUN 2026'],
    [''],
    [''],
    ['No.', 'Tanggal', 'Nomor Berita Acara', 'Nama PT', 'Cabang (Bandara)', 'Dokumen', 'PIC'],
    [1, new Date(2026, 2, 11), '001/BA/SUB/III/2026', 'PT Aero Nusantara', 'Bandar Udara Juanda - Surabaya', '', '1. Farhan'],
  ];

  const suratSheet = createMockSheet('Surat Keluar 2026', suratRows);
  const baSheet = createMockSheet('BA DOC Jasa Terkait 2026', baRows);
  const ctx = loadCodeGsSandbox(
    {
      'Surat Keluar 2026': suratSheet,
      'BA DOC Jasa Terkait 2026': baSheet,
    },
    { authSheetsMap: {} }
  );
  ctx.setupAuthDatabase();

  let shouldFailLockInit = false;
  let shouldFailReleaseLock = false;
  let shouldFailDrive = false;
  const consoleErrors = [];
  const uploadedBlobs = [];

  ctx.console = {
    log: () => {},
    warn: () => {},
    error: (...args) => consoleErrors.push(args.join(' ')),
  };
  ctx.LockService = {
    getScriptLock: () => {
      if (shouldFailLockInit) throw new Error('Simulated LockService unavailable');
      return {
        tryLock: () => true,
        releaseLock: () => {
          if (shouldFailReleaseLock) throw new Error('Simulated releaseLock failure');
        },
      };
    },
  };
  const driveFolders = {
    '1r8nIEbTO02s6z0Vho2Hdqjg0GOXe5cEV': {
      getName: () => 'Folder Surat & ND Subdit 5',
      getUrl: () => 'https://drive.google.com/drive/folders/1r8nIEbTO02s6z0Vho2Hdqjg0GOXe5cEV',
      createFile: (blob) => {
        uploadedBlobs.push({ folder: 'SURAT_ND', name: blob.name });
        return {
          getUrl: () => `https://drive.google.com/file/d/mock_${uploadedBlobs.length}/view`,
          setSharing: () => {},
        };
      },
    },
    '16Lzah4zdj-Lsd5col1xEeR_SkUT_kAWk': {
      getName: () => 'Folder BA Jasa Terkait',
      getUrl: () => 'https://drive.google.com/drive/folders/16Lzah4zdj-Lsd5col1xEeR_SkUT_kAWk',
      createFile: (blob) => {
        uploadedBlobs.push({ folder: 'BA', name: blob.name });
        return {
          getUrl: () => `https://drive.google.com/file/d/mock_ba_${uploadedBlobs.length}/view`,
          setSharing: () => {},
        };
      },
    },
  };
  ctx.DriveApp = {
    Access: { ANYONE_WITH_LINK: 'ANYONE_WITH_LINK' },
    Permission: { VIEW: 'VIEW' },
    getFolderById: (id) => {
      if (shouldFailDrive) throw new Error('You do not have permission to call DriveApp.getFolderById');
      if (!driveFolders[id]) throw new Error('Folder not found: ' + id);
      return driveFolders[id];
    },
    getRootFolder: () => {
      if (shouldFailDrive) throw new Error('You do not have permission to call DriveApp.getRootFolder');
      return driveFolders['1r8nIEbTO02s6z0Vho2Hdqjg0GOXe5cEV'];
    },
  };

  // 1. Login OWNER, promote 1 user to ADMIN, login ADMIN & USER
  const ownerLogin = postJson(ctx, { action: 'login', nip: '200104132023101004', password: ['1', '2', '3', '4', '5', '6'].join('') });
  assert.equal(ownerLogin.status, 'success');
  assert.equal(ownerLogin.success, true);

  const promoteRes = postJson(ctx, {
    action: 'updateUserRole',
    token: ownerLogin.token,
    nip: '198608202009122003',
    role: 'ADMIN',
  });
  assert.equal(promoteRes.status, 'success');

  const adminLogin = postJson(ctx, { action: 'login', nip: '198608202009122003', password: ['1', '2', '3', '4', '5', '6'].join('') });
  assert.equal(adminLogin.status, 'success');
  assert.equal(adminLogin.user.role, 'ADMIN');

  const userLogin = postJson(ctx, { action: 'login', nip: '198203262005021003', password: ['1', '2', '3', '4', '5', '6'].join('') });
  assert.equal(userLogin.status, 'success');
  assert.equal(userLogin.user.role, 'USER');

  // 2. ADMIN uploads ND & Surat PDF via updateSuratKeluar ("ND Kasubdit" & "Link Surat" headers map accurately without colliding with Kepada)
  const samplePdfB64 = 'data:application/pdf;base64,JVBERi0xLjQK';
  const adminUploadSurat = postJson(ctx, {
    action: 'updateSuratKeluar',
    token: adminLogin.token,
    year: '2026',
    rowNumber: 5,
    noUrut: 1,
    nomorSurat: 'UM.001/1/1/DBU-2026',
    kepada: 'Kepala OBU Wilayah III',
    fileNotaKasubdit: samplePdfB64,
    fileSuratDirektur: samplePdfB64,
  });
  assert.equal(adminUploadSurat.success, true);
  assert.equal(adminUploadSurat.status, 'success');
  assert.match(adminUploadSurat.linkND, /^https:\/\/drive\.google\.com\/file\/d\/mock_/);
  assert.match(adminUploadSurat.linkSurat, /^https:\/\/drive\.google\.com\/file\/d\/mock_/);
  assert.equal(suratSheet.rows[4][5], 'Kepala OBU Wilayah III', 'Kepada written to Col F');
  assert.equal(suratSheet.rows[4][6], 'Farhan', 'Konseptor in Col G must remain untouched');
  assert.equal(suratSheet.rows[4][7], adminUploadSurat.linkND, 'ND Kasubdit written to Col H');
  assert.equal(suratSheet.rows[4][8], adminUploadSurat.linkSurat, 'Link Surat written to Col I');

  // 3. ADMIN uploads BA PDF via updateBAJasaTerkait
  const adminUploadBa = postJson(ctx, {
    action: 'updateBAJasaTerkait',
    token: adminLogin.token,
    year: '2026',
    rowNumber: 5,
    noUrut: 1,
    nomorBA: '001/BA/SUB/III/2026',
    fileBA: samplePdfB64,
  });
  assert.equal(adminUploadBa.success, true);
  assert.match(adminUploadBa.linkBA, /^https:\/\/drive\.google\.com\/file\/d\/mock_ba_/);
  assert.equal(baSheet.rows[4][5], adminUploadBa.linkBA);

  // 4. USER is denied Surat Keluar upload, while case-insensitive RBAC allows USER/ADMIN/OWNER on ALL 3 DSP scopes
  const userUploadDenied = postJson(ctx, {
    action: 'updateSuratKeluar',
    token: userLogin.token,
    year: '2026',
    rowNumber: 5,
    nomorSurat: 'UM.001/1/1/DBU-2026',
    fileNotaKasubdit: samplePdfB64,
  });
  assert.equal(userUploadDenied.success, false);
  assert.equal(userUploadDenied.code, 403);

  assert.equal(ctx.canMutateModule({ role: 'admin', status: 'aktif' }, 'SURAT_KELUAR', 'UPDATE'), true);
  assert.equal(ctx.canMutateModule({ role: ' owner ', status: 'AKTIF' }, 'BA_JASA', 'CREATE'), true);
  assert.equal(ctx.canMutateModule({ role: 'user', status: 'aktif' }, 'DSP', 'CREATE'), true);
  assert.equal(ctx.canMutateModule({ role: 'USER', status: 'AKTIF' }, 'DSP', 'UPDATE'), true);
  assert.equal(ctx.canMutateModule({ role: 'USER', status: 'AKTIF' }, 'DSP', 'DELETE'), true);
  assert.equal(ctx.canMutateModule({ role: 'user', status: 'aktif' }, 'BA_ASISTENSI_DSP', 'CREATE'), true);
  assert.equal(ctx.canMutateModule({ role: 'USER', status: 'AKTIF' }, 'BA_ASISTENSI_DSP', 'DELETE'), true);
  assert.equal(ctx.canMutateModule({ role: 'USER', status: 'AKTIF' }, 'SURAT_KELUAR', 'UPDATE'), false);

  // 5. Top-level doPost try/catch resilience: DriveApp error, LockService error, releaseLock error, empty body
  shouldFailDrive = true;
  const driveErrRes = postJson(ctx, {
    action: 'updateSuratKeluar',
    token: ownerLogin.token,
    year: '2026',
    rowNumber: 5,
    nomorSurat: 'UM.001/1/1/DBU-2026',
    fileNotaKasubdit: samplePdfB64,
  });
  assert.equal(driveErrRes.success, false);
  assert.equal(driveErrRes.status, 'error');
  assert.match(driveErrRes.message, /testDriveUpload\(\)/);
  shouldFailDrive = false;

  shouldFailLockInit = true;
  const lockErrRes = postJson(ctx, { action: 'verifySession', token: ownerLogin.token });
  assert.equal(lockErrRes.success, false);
  assert.equal(lockErrRes.status, 'error');
  assert.match(lockErrRes.message, /LockService unavailable/);
  shouldFailLockInit = false;

  shouldFailReleaseLock = true;
  const relLockRes = postJson(ctx, { action: 'verifySession', token: ownerLogin.token });
  assert.equal(relLockRes.status, 'success', 'releaseLock failure in finally must never crash doPost');
  shouldFailReleaseLock = false;

  const emptyBodyRes = JSON.parse(ctx.doPost({ postData: { contents: '' } }).getContent());
  assert.equal(emptyBodyRes.success, false);
  assert.equal(emptyBodyRes.code, 400);
  assert.ok(consoleErrors.some((line) => line.includes('doPost ERROR:')), 'doPost catch must log to console.error');

  // 6. testDriveUpload() 0-parameter diagnostic utility
  const driveTestOk = ctx.testDriveUpload();
  assert.equal(driveTestOk.success, true);
  assert.equal(driveTestOk.allAccessible, true);
  assert.equal(driveTestOk.folders.length, 3);
  assert.ok(driveTestOk.folders.every((f) => f.accessible === true && f.folderName));

  shouldFailDrive = true;
  const driveTestFail = ctx.testDriveUpload();
  assert.equal(driveTestFail.success, false);
  assert.equal(driveTestFail.allAccessible, false);
  assert.ok(driveTestFail.folders.every((f) => f.accessible === false && f.error));
});

test('BA Asistensi DSP: getDspBandaraList_ & getBaAsistensiDsp lock Bandar Udara dropdown strictly to DSP tab Bandar Udara', () => {
  const dspBandaraSheet = createMockSheet('Bandar Udara', [
    ['DAFTAR BANDAR UDARA TARGET DSP'],
    ['Kode IATA', 'Nama Bandara', 'Latitude', 'Longitude', 'Provinsi / Wilayah', 'Pengelola'],
    ['SUB', 'Juanda', '-7,3798', '112,7868', 'Jawa Timur', 'PT AP Indonesia'],
    ['CGK', 'Soekarno-Hatta', '-6,1256', '106,6559', 'Banten', 'PT AP Indonesia'],
    ['', 'Bandara Perintis X', '-3,1100', '138,1200', 'Papua', 'UPBU'],
    ['CGK', 'Soekarno-Hatta', '-6,1256', '106,6559', 'Banten', 'PT AP Indonesia'],
  ]);
  const mainMasterSheet = createMockSheet('Master Bandara', [
    ['Kode IATA', 'Nama Bandara', 'Latitude', 'Longitude', 'Provinsi', 'Pengelola'],
    ['ZZZ', 'Bandara Khusus Master Utama Saja', '-1,0', '100,0', 'Aceh', 'Khusus'],
  ]);
  const baAsistensi2026 = createMockSheet('2026', [
    ['PENOMORAN BA BIMTEK DSP'],
    ['NO', 'NOMOR BIMTEK', 'BANDAR UDARA', 'KODE', 'TANGGAL', 'TIM', 'KET'],
    [1, '001/BA-DSP/SUBDIT.5/III/2026', 'Juanda', 'SUB', '2026-03-10', 'Tim A', 'Selesai'],
  ]);
  const baSsId = 'mock-ba-asistensi-ss-id';
  const ctx = loadCodeGsSandbox(
    { 'Master Bandara': mainMasterSheet },
    {
      dspSheetsMap: { 'Bandar Udara': dspBandaraSheet },
      extraSpreadsheetsById: {
        [baSsId]: {
          getId: () => baSsId,
          getName: () => 'BA Bimtek DSP',
          getSheets: () => [baAsistensi2026],
          getSheetByName: (n) => (n === '2026' ? baAsistensi2026 : null),
          insertSheet: () => baAsistensi2026,
        },
      },
      scriptProperties: {
        SHEET_ID_BA_ASISTENSI_DSP: baSsId,
      },
    }
  );

  const ownerLogin = postJson(ctx, { action: 'login', nip: '200104132023101004', password: ['1', '2', '3', '4', '5', '6'].join('') });
  assert.equal(ownerLogin.status, 'success');

  const res = JSON.parse(ctx.doGet({
    parameter: { action: 'getBaAsistensiDsp', token: ownerLogin.token, year: '2026' },
  }).getContent());

  assert.equal(res.status, 'success');
  assert.ok(Array.isArray(res.dspBandaraList), 'getBaAsistensiDsp must include dspBandaraList');
  assert.equal(res.dspBandaraList.length, 3, 'Duplicate airport rows must be deduplicated');
  assert.deepEqual(
    res.dspBandaraList.map((b) => b.namaBandara),
    ['Bandara Perintis X', 'Juanda', 'Soekarno-Hatta'],
    'dspBandaraList must be sorted A-Z by namaBandara'
  );
  assert.equal(res.dspBandaraList[0].kodeIata, '');
  assert.equal(res.dspBandaraList[1].kodeIata, 'SUB');
  assert.equal(res.dspBandaraList[2].kodeIata, 'CGK');
  assert.equal(
    res.dspBandaraList.some((b) => b.namaBandara.includes('Master Utama Saja')),
    false,
    'Must NOT fall back to Sheet Utama Master Bandara'
  );
});

test('Tarif Jasa Kebandarudaraan: SheetsEngine_.getSheetMerges, 6 official tabs parsing, RBAC BUBU 24h, safe merge-anchor update & dashboard summary', () => {
  const tarifSsId = 'mock-tarif-ss-id';

  // Tab 1: PT AP INDONESIA (with Soekarno Hatta multi-terminal parent + vertical merges on A, B, D)
  const apIndo = createMockSheet('PT AP INDONESIA', [
    ['TARIF JASA KEBANDARUDARAAN'],
    ['PT ANGKASA PURA INDONESIA'],
    ['No.', 'Bandar Udara', 'Jenis Layanan', 'Dasar Penetapan', 'Tarif Eksisting', ''],
    ['', '', '', '', 'Domestik', 'Internasional'],
    [1, 'Soekarno Hatta (CGK)', '', '', '', ''],
    ['', 'Terminal 1', 'PJP2U', 'KEP-01/2024', 'Rp 108.000', '-'],
    ['', '', 'Garbarata', '', 'Rp 500.000', 'USD 50'],
    ['', 'Terminal 2', 'PJP2U', '', 'Rp 118.000', 'Rp 230.000'],
    ['', '', 'Check In Counter', '', 'Rp 15.000', 'USD 2.50'],
    [2, 'Juanda (SUB)', 'PJP4U', 'KEP-02/2024', 'Rp 8.500 / ton', 'USD 1.25 / ton'],
  ]);
  // Merge No. (col 1) across rows 5..9, Bandar Udara Terminal 1 (col 2) across 6..7, Terminal 2 across 8..9, Dasar Penetapan (col 4) across 6..9
  apIndo.getRange(5, 1, 5, 1).merge();
  apIndo.getRange(6, 2, 2, 1).merge();
  apIndo.getRange(8, 2, 2, 1).merge();
  apIndo.getRange(6, 4, 4, 1).merge();

  // Tab 2: PT AP AVIASI (dotted No. "1.")
  const apAviasi = createMockSheet('PT AP AVIASI', [
    ['TARIF PT AP AVIASI'],
    [''],
    ['No.', 'Bandar Udara', 'Jenis Layanan', 'Dasar Penetapan', 'Tarif Eksisting', ''],
    ['', '', '', '', 'Domestik', 'Internasional'],
    ['1.', 'Kualanamu (KNO)', 'PJP2U', 'SK-KNO/2025', 'Rp 100.000', 'Rp 230.000'],
    ['', '', 'JKP2U', '', 'Rp 25.000', 'USD 3'],
  ]);
  apAviasi.getRange(5, 1, 2, 1).merge();
  apAviasi.getRange(5, 2, 2, 1).merge();
  apAviasi.getRange(5, 4, 2, 1).merge();

  // Tab 3: PT BIB BATAM
  const bibBatam = createMockSheet('PT BIB BATAM', [
    ['TARIF PT BIB BATAM'],
    [''],
    ['No.', 'Bandar Udara', 'Jenis Layanan', 'Dasar Penetapan', 'Tarif Eksisting', ''],
    ['', '', '', '', 'Domestik', 'Internasional'],
    [1, 'Hang Nadim (BTH)', 'PJP2U', 'SK-BIB/2024', 'Rp 80.000', 'Rp 200.000'],
  ]);

  // Tab 4: PT SDhI (leading blank rows, no data rows yet - must return 0 items cleanly)
  const sdhi = createMockSheet('PT SDhI', [
    [''],
    ['TARIF PT SDhI'],
    ['No.', 'Bandar Udara', 'Jenis Layanan', 'Dasar Penetapan', 'Tarif Eksisting', ''],
    ['', '', '', '', 'Domestik', 'Internasional'],
    ['', '', '', '', '', ''],
    ['', '', '', '', '', ''],
  ]);

  // Tab 5: BLU (7 columns with Keterangan)
  const blu = createMockSheet('BLU', [
    ['TARIF BLU'],
    [''],
    ['No.', 'Bandar Udara', 'Jenis Layanan', 'Dasar Penetapan', 'Tarif Eksisting', '', 'Keterangan'],
    ['', '', '', '', 'Domestik', 'Internasional', ''],
    [1, 'Radin Inten II (TKG)', 'PJP2U', 'PMK-10/2024', 'Rp 50.000', '-', 'Berlaku sejak Jan 2024'],
  ]);

  // Tab 6: UPBU (7 columns with Keterangan)
  const upbu = createMockSheet('UPBU', [
    ['TARIF UPBU'],
    [''],
    ['No.', 'Bandar Udara', 'Jenis Layanan', 'Dasar Penetapan', 'Tarif Eksisting', '', 'Keterangan'],
    ['', '', '', '', 'Domestik', 'Internasional', ''],
    [1, 'Kelas I Utama', 'PJP2U', 'PP 15/2016', 'Rp 30.000', 'Rp 100.000', 'PNBP Kemenhub'],
  ]);

  // Unofficial tab that MUST be ignored
  const apiPjp4u = createMockSheet('API PJP4U', [
    ['IGNORED TAB'],
    [''],
    ['No.', 'Bandar Udara', 'Jenis Layanan', 'Dasar Penetapan', 'Tarif Eksisting', ''],
    ['', '', '', '', 'Domestik', 'Internasional'],
    [1, 'Tab Tidak Resmi', 'PJP4U', 'X', 'Rp 999.999', '-'],
  ]);

  const tarifSheets = {
    'PT AP INDONESIA': apIndo,
    'PT AP AVIASI': apAviasi,
    'PT BIB BATAM': bibBatam,
    'PT SDhI': sdhi,
    BLU: blu,
    UPBU: upbu,
    'API PJP4U': apiPjp4u,
  };

  let sheetsApiGetCalls = 0;
  const ctx = loadCodeGsSandbox(
    {},
    {
      extraSpreadsheetsById: {
        [tarifSsId]: {
          getId: () => tarifSsId,
          getName: () => 'Tarif Jasa Kebandarudaraan',
          getSheets: () => Object.values(tarifSheets),
          getSheetByName: (n) => tarifSheets[n] || null,
          insertSheet: (n) => {
            tarifSheets[n] = createMockSheet(n, []);
            return tarifSheets[n];
          },
        },
      },
      scriptProperties: {
        SHEET_ID_TARIF: tarifSsId,
      },
      mockSheetsApi: {
        Spreadsheets: {
          get: (id) => {
            sheetsApiGetCalls += 1;
            if (id !== tarifSsId) return { sheets: [] };
            return {
              sheets: Object.values(tarifSheets).map((sh) => ({
                properties: { title: sh.getName() },
                merges: sh.mergedRanges.map((m) => ({
                  startRowIndex: m.row - 1,
                  endRowIndex: m.row - 1 + m.numRows,
                  startColumnIndex: m.col - 1,
                  endColumnIndex: m.col - 1 + m.numCols,
                })),
              })),
            };
          },
          Values: {
            batchGet: (id, params) => {
              if (id !== tarifSsId) throw new Error('Mock Sheets API only handles Tarif spreadsheet in this test');
              const ranges = Array.isArray(params.ranges) ? params.ranges : [];
              return {
                valueRanges: ranges.map((rng) => {
                  const m = String(rng).match(/^'([^']+)'/);
                  const tabName = m ? m[1] : String(rng).split('!')[0];
                  const sh = tarifSheets[tabName];
                  return {
                    range: rng,
                    values: sh ? sh.rows.map((r) => r.map((v) => (v === undefined || v === null ? '' : String(v)))) : [],
                  };
                }),
              };
            },
          },
        },
      },
    }
  );

  // Verify SheetsEngine_.getSheetMerges (Sheets API v4 path)
  const SheetsEngine_ = vm.runInContext('SheetsEngine_', ctx);
  const mergesApi = SheetsEngine_.getSheetMerges(tarifSsId, ['PT AP INDONESIA']);
  assert.ok(sheetsApiGetCalls >= 1, 'Sheets API v4 getSheetMerges must be called');
  assert.equal(mergesApi['PT AP INDONESIA'].length, 4);

  // Verify SheetsEngine_.getSheetMerges fallback when Sheets API fails
  const savedSheets = ctx.Sheets;
  ctx.Sheets = undefined;
  const mergesFallback = SheetsEngine_.getSheetMerges(tarifSsId, ['PT AP INDONESIA']);
  assert.equal(mergesFallback['PT AP INDONESIA'].length, 4, 'SpreadsheetApp fallback must return identical merge rectangles');
  ctx.Sheets = savedSheets;

  // Login OWNER and USER
  const ownerLogin = postJson(ctx, { action: 'login', nip: '200104132023101004', password: ['1', '2', '3', '4', '5', '6'].join('') });
  assert.equal(ownerLogin.status, 'success');
  const userLogin = postJson(ctx, { action: 'login', nip: '198203262005021003', password: ['1', '2', '3', '4', '5', '6'].join('') });
  assert.equal(userLogin.status, 'success');

  // 1. OWNER gets all 6 official tabs, ignores API PJP4U, resolves merges + parentBandara + exact FORMATTED_VALUE
  const ownerTarif = JSON.parse(ctx.doGet({
    parameter: { action: 'getTarifData', token: ownerLogin.token, category: 'ALL' },
  }).getContent());
  assert.equal(ownerTarif.status, 'success');
  assert.equal(ownerTarif.canEdit, true);
  assert.equal(ownerTarif.bubuLocked, false);
  assert.deepEqual(
    ownerTarif.tabs.map((t) => t.sheetName),
    ['PT AP INDONESIA', 'PT AP AVIASI', 'PT BIB BATAM', 'PT SDhI', 'BLU', 'UPBU'],
    'Must expose ONLY the 6 official tabs and ignore API PJP4U'
  );
  assert.equal(ownerTarif.items.some((it) => it.sheetName === 'API PJP4U'), false);

  const apIndoItems = ownerTarif.items.filter((it) => it.sheetName === 'PT AP INDONESIA');
  assert.equal(apIndoItems.length, 5);
  const t1Pjp2u = apIndoItems.find((it) => it.rowIndex === 6);
  const t2Checkin = apIndoItems.find((it) => it.rowIndex === 9);
  assert.equal(t1Pjp2u.parentBandara, 'Soekarno Hatta (CGK)');
  assert.equal(t1Pjp2u.bandarUdara, 'Terminal 1');
  assert.equal(t1Pjp2u.dasarPenetapan, 'KEP-01/2024');
  assert.equal(t1Pjp2u.dasarAnchorRow, 6);
  assert.equal(t1Pjp2u.dasarMergeSpan, 4);
  assert.equal(t1Pjp2u.tarifDomestik, 'Rp 108.000');
  assert.equal(t1Pjp2u.serviceGroup, 'PJP2U');
  assert.equal(t2Checkin.parentBandara, 'Soekarno Hatta (CGK)');
  assert.equal(t2Checkin.bandarUdara, 'Terminal 2');
  assert.equal(t2Checkin.dasarPenetapan, 'KEP-01/2024');
  assert.equal(t2Checkin.dasarAnchorRow, 6);
  assert.equal(t2Checkin.tarifInternasional, 'USD 2.50');
  assert.equal(t2Checkin.serviceGroup, 'Check In Counter');

  const knoItems = ownerTarif.items.filter((it) => it.sheetName === 'PT AP AVIASI');
  assert.equal(knoItems[0].no, '1', 'Dotted No. "1." must normalize to "1"');
  assert.equal(knoItems[1].bandarUdara, 'Kualanamu (KNO)');
  assert.equal(knoItems[1].serviceGroup, 'JKP2U');

  const sdhiTabMeta = ownerTarif.tabs.find((t) => t.sheetName === 'PT SDhI');
  assert.equal(sdhiTabMeta.totalRows, 0, 'PT SDhI with blank rows must return 0 items cleanly');

  const bluItem = ownerTarif.items.find((it) => it.sheetName === 'BLU');
  assert.equal(bluItem.keterangan, 'Berlaku sejak Jan 2024');
  const upbuItem = ownerTarif.items.find((it) => it.sheetName === 'UPBU');
  assert.equal(upbuItem.keterangan, 'PNBP Kemenhub');

  // 2. USER without BUBU 24h access gets bubuLocked: true (zero BUBU rows) + full BLU & UPBU + canEdit: false
  const userTarifLocked = JSON.parse(ctx.doGet({
    parameter: { action: 'getTarifData', token: userLogin.token, category: 'ALL' },
  }).getContent());
  assert.equal(userTarifLocked.status, 'success');
  assert.equal(userTarifLocked.canEdit, false);
  assert.equal(userTarifLocked.bubuLocked, true);
  assert.equal(userTarifLocked.items.some((it) => it.category === 'BUBU'), false, 'Locked USER must NOT receive raw BUBU rows');
  assert.equal(userTarifLocked.items.filter((it) => it.category === 'BLU').length, 1);
  assert.equal(userTarifLocked.items.filter((it) => it.category === 'UPBU').length, 1);

  // 3. Approve USER BUBU access (24h persistent) -> USER immediately gets full BUBU rows + expiresAt
  const reqBubu = postJson(ctx, { action: 'requestBubuAccess', token: userLogin.token });
  assert.equal(reqBubu.status, 'success');
  const approveBubu = postJson(ctx, {
    action: 'processBubuAccess',
    token: ownerLogin.token,
    requestId: reqBubu.requestId,
    decision: 'APPROVED',
  });
  assert.equal(approveBubu.status, 'success');

  const userTarifUnlocked = JSON.parse(ctx.doGet({
    parameter: { action: 'getTarifData', token: userLogin.token, category: 'ALL' },
  }).getContent());
  assert.equal(userTarifUnlocked.status, 'success');
  assert.equal(userTarifUnlocked.canEdit, false);
  assert.equal(userTarifUnlocked.bubuLocked, false);
  assert.ok(userTarifUnlocked.bubuAccess && userTarifUnlocked.bubuAccess.hasAccess === true);
  assert.ok(userTarifUnlocked.items.filter((it) => it.category === 'BUBU').length > 0, 'Approved USER must receive BUBU rows');

  // 4. updateTarifItem RBAC: USER rejected with 403 exact message
  const userEditDenied = postJson(ctx, {
    action: 'updateTarifItem',
    token: userLogin.token,
    sheetName: 'BLU',
    rowIndex: 5,
    tarifDomestik: 'Rp 99.000',
  });
  assert.equal(userEditDenied.status, 'error');
  assert.equal(userEditDenied.code, 403);
  assert.match(userEditDenied.message, /OWNER dan ADMIN/i);

  // 5. updateTarifItem validation: rejects unofficial tab & header rowIndex < 5
  const badTab = postJson(ctx, {
    action: 'updateTarifItem',
    token: ownerLogin.token,
    sheetName: 'API PJP4U',
    rowIndex: 5,
    tarifDomestik: 'Rp 1',
  });
  assert.equal(badTab.status, 'error');
  assert.equal(badTab.code, 400);

  const badRow = postJson(ctx, {
    action: 'updateTarifItem',
    token: ownerLogin.token,
    sheetName: 'PT AP INDONESIA',
    rowIndex: 3,
    tarifDomestik: 'Rp 1',
  });
  assert.equal(badRow.status, 'error');
  assert.equal(badRow.code, 400);

  // 6. OWNER updates merged Dasar Penetapan on row 8 -> must write safely to anchor cell (row 6, col 4) without breaking merge
  const editMerged = postJson(ctx, {
    action: 'updateTarifItem',
    token: ownerLogin.token,
    sheetName: 'PT AP INDONESIA',
    rowIndex: 8,
    dasarPenetapan: 'KEP-99/2026',
    tarifDomestik: 'Rp 125.000',
    tarifInternasional: 'Rp 250.000',
  });
  assert.equal(editMerged.status, 'success');
  assert.equal(editMerged.updated.dasarAnchorRow, 6, 'Merged Col D update must target anchor row 6');
  assert.equal(apIndo.rows[5][3], 'KEP-99/2026', 'Top-left anchor cell (row 6, col 4) must be updated');
  assert.equal(apIndo.rows[7][3], '', 'Slave cell (row 8, col 4) must stay untouched to preserve merge');
  assert.equal(apIndo.rows[7][4], 'Rp 125.000', 'Col E updated on row 8');
  assert.equal(apIndo.rows[7][5], 'Rp 250.000', 'Col F updated on row 8');
  assert.equal(apIndo.mergedRanges.length, 4, 'Existing merged ranges must remain intact');

  // Verify Log Aktivitas recorded old vs new diff
  const logSheet = ctx.__authSheetsMap['Log Aktivitas'];
  assert.ok(logSheet, 'Log Aktivitas sheet must exist');
  const logSerialized = JSON.stringify(logSheet.rows);
  assert.match(logSerialized, /KEP-01\/2024/);
  assert.match(logSerialized, /KEP-99\/2026/);
  assert.match(logSerialized, /Rp 118\.000/);
  assert.match(logSerialized, /Rp 125\.000/);

  // 7. Re-read getTarifData after cache invalidation confirms live updated value
  const afterEdit = JSON.parse(ctx.doGet({
    parameter: { action: 'getTarifData', token: ownerLogin.token, category: 'BUBU' },
  }).getContent());
  const updatedRow8 = afterEdit.items.find((it) => it.sheetName === 'PT AP INDONESIA' && it.rowIndex === 8);
  assert.equal(updatedRow8.dasarPenetapan, 'KEP-99/2026');
  assert.equal(updatedRow8.tarifDomestik, 'Rp 125.000');

  // 8. Dashboard summary includes live tarif counts (no raw BUBU data)
  const dashSummary = JSON.parse(ctx.doGet({
    parameter: { action: 'getDashboardSummary', token: userLogin.token, year: '2026' },
  }).getContent());
  assert.equal(dashSummary.status, 'success');
  assert.ok(dashSummary.tarif && dashSummary.tarif.totalRateItems >= 10);
  assert.equal(dashSummary.tarif.bluRateCount, 1);
  assert.equal(dashSummary.tarif.upbuRateCount, 1);
  assert.equal(dashSummary.tarif.items, undefined, 'Dashboard summary must not embed raw Tarif rows');
});

test('Frontend integration checks: BA Asistensi combobox locked to dspBandaraList & Tarif module UI/badges/zero-em-dash', () => {
  const indexHtml = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf-8');
  const tarifJs = fs.readFileSync(new URL('../assets/js/tarif-module.js', import.meta.url), 'utf-8');
  const swJs = fs.readFileSync(new URL('../sw.js', import.meta.url), 'utf-8');

  // Tarif module script loaded & precached in Service Worker
  assert.ok(indexHtml.includes('assets/js/tarif-module.js'), 'index.html must load assets/js/tarif-module.js');
  assert.ok(swJs.includes('./assets/js/tarif-module.js'), 'sw.js must precache ./assets/js/tarif-module.js');

  // Tarif routes no longer under construction; other placeholder modules remain under construction
  const ucMatch = indexHtml.match(/const UNDER_CONSTRUCTION_ROUTES = \{[\s\S]*?\n\s*\};/);
  assert.ok(ucMatch, 'UNDER_CONSTRUCTION_ROUTES object must exist in index.html');
  const ucBlock = ucMatch[0];
  assert.ok(!ucBlock.includes("'tarif-blu'"), 'tarif-blu must be removed from UNDER_CONSTRUCTION_ROUTES');
  assert.ok(!ucBlock.includes("'tarif-upbu'"), 'tarif-upbu must be removed from UNDER_CONSTRUCTION_ROUTES');
  assert.ok(ucBlock.includes("'los-ba':"), 'LOS must remain under construction');
  assert.ok(ucBlock.includes("'konsesi-ba':"), 'Konsesi must remain under construction');
  assert.ok(ucBlock.includes("'jaster-pengawasan':"), 'Jasa Terkait Pengawasan must remain under construction');
  assert.ok(ucBlock.includes("'ssbubu-ba':"), 'SS BUBU must remain under construction');

  // BA Asistensi combobox wired strictly to dspBandaraList
  assert.ok(indexHtml.includes('id="baAsistensiBandaraDropdown"'), 'BA Asistensi combobox dropdown must exist');
  assert.ok(indexHtml.includes('ba_asistensi:dsp_bandara_list'), 'BA Asistensi SWR cache key for dspBandaraList must exist');
  assert.ok(indexHtml.includes('selectBaAsistensiBandaraOption'), 'BA Asistensi option selector handler must exist');

  // Tarif modals & screenshot studio present
  assert.ok(indexHtml.includes('id="tarifEditModal"'), 'Tarif Edit modal must exist');
  assert.ok(indexHtml.includes('id="tarifExportModal"'), 'Tarif Export & Screenshot Studio modal must exist');
  assert.ok(indexHtml.includes('id="tarifFullscreenOverlay"'), 'Tarif Fullscreen Screenshot overlay must exist');

  // Zero em dashes in tarif-module.js
  assert.equal(tarifJs.includes('\u2014'), false, 'tarif-module.js must not contain em dash characters');
});

test('Perf Upgrade 1: 6-hour Cache TTL (21600s), safe chunking (<=75000), console.warn resilience, and warmAllCaches + triggers', () => {
  const ctx = loadCodeGsSandbox(
    {
      'Master Bandara': createMockSheet('Master Bandara', [
        ['Kode IATA', 'Nama Bandara', 'Latitude', 'Longitude', 'Provinsi / Wilayah', 'Pengelola'],
        ['CGK', 'Soekarno-Hatta', '-6,1255', '106,6558', 'Banten', 'PT Angkasa Pura Indonesia'],
      ]),
      'Surat Keluar 2026': createMockSheet('Surat Keluar 2026', [
        ['No.', 'Tanggal', 'Nomor Surat', 'Perihal', 'Dari', 'Kepada', 'Konseptor', 'ND', 'Surat', 'Ket'],
        [1, '2026-04-01', 'UM.001/1/2026', 'Surat Uji Cache', 'Subdit 5', 'Direktur', 'Rosa', 'https://drive.google.com/a', 'https://drive.google.com/b', ''],
      ]),
      '2026': createMockSheet('2026', [
        ['No.', 'Tanggal', 'Nomor BA', 'Nama PT', 'Bandar Udara', 'Link BA', 'PIC'],
        [1, '2026-04-01', 'BA.001/2026', 'PT Uji Jaster', 'CGK', 'https://drive.google.com/ba', 'Rosa'],
      ]),
    },
    {
      dspSheetsMap: {
        'Bandar Udara': createMockSheet('Bandar Udara', [
          ['Kode IATA', 'Nama Bandara', 'Provinsi / Wilayah', 'Pengelola'],
          ['CGK', 'Soekarno-Hatta', 'Banten', 'PT Angkasa Pura Indonesia'],
        ]),
        "Acceptance '26": createMockSheet("Acceptance '26", [
          ['No', 'Bandar Udara', 'Nomor Lembar', 'Nomor DSP', 'Tanggal', 'WILKER', 'PIC'],
          [1, 'Soekarno-Hatta (CGK)', 'SBU/0001/2026', 'DSP-01', '12 April 2026', 'OBU I', 'Rosa'],
        ]),
      },
      agendaSheetsMap: {
        'Agenda 2027': createMockSheet('Agenda 2027', [
          ['ID', 'Tanggal', 'Jam Mulai', 'Jam Selesai', 'Acara', 'Tempat', 'Peserta', 'Keterangan', 'CreatedBy', 'CreatedAt'],
          ['AG-1', '2026-12-29', '09:00', '11:00', 'Rapat Uji Warmer', 'Ruang Rapat 1', '198203262005021003', '', 'OWNER', '2026-04-01'],
        ]),
      },
    }
  );

  // 1. All MODULE_REGISTRY entries have ttlSeconds === 21600 and cacheTtl === 21600
  const MODULE_REGISTRY = vm.runInContext('MODULE_REGISTRY', ctx);
  const CacheManager_ = vm.runInContext('CacheManager_', ctx);
  for (const [key, cfg] of Object.entries(MODULE_REGISTRY)) {
    assert.equal(cfg.ttlSeconds, 21600, `MODULE_REGISTRY.${key}.ttlSeconds must be 21600`);
    assert.equal(cfg.cacheTtl, 21600, `MODULE_REGISTRY.${key}.cacheTtl must be 21600`);
  }
  assert.equal(CacheManager_.DEFAULT_TTL_SECONDS, 21600);
  assert.ok(CacheManager_.CHUNK_SIZE_CHARS <= 75000);

  // 2. CacheManager_.set resilience: catches put/putAll error via console.warn and returns false without throwing
  const warned = [];
  const origConsole = ctx.console;
  ctx.console = {
    log: () => {},
    warn: (...args) => warned.push(args.join(' ')),
    error: () => {},
  };
  const origGetScriptCache = ctx.CacheService.getScriptCache;
  ctx.CacheService.getScriptCache = () => ({
    get: () => null,
    getAll: () => ({}),
    put: () => { throw new Error('Simulated CacheService quota error'); },
    putAll: () => { throw new Error('Simulated CacheService quota error'); },
    remove: () => {},
    removeAll: () => {},
  });
  const okOnFail = CacheManager_.set('resilience_test_key', { ok: true }, 21600);
  assert.equal(okOnFail.stored, false, 'CacheManager_.set must return stored:false on write error instead of throwing');
  assert.ok(warned.length >= 1, 'CacheManager_.set must log warning via console.warn on failure');
  ctx.CacheService.getScriptCache = origGetScriptCache;
  ctx.console = origConsole;

  // 3. warmAllCaches working-hours guard: skips outside Mon-Fri 06:00-19:59 WIB when ignoreSchedule=false
  const sundayRes = ctx.warmAllCaches(false, { _nowDate: new Date('2026-04-12T03:00:00Z') }); // Minggu 10:00 WIB
  assert.equal(sundayRes.status, 'skipped');
  assert.equal(sundayRes.reason, 'outside_working_hours');

  const nightRes = ctx.warmAllCaches(false, { _nowDate: new Date('2026-04-13T14:30:00Z') }); // Senin 21:30 WIB
  assert.equal(nightRes.status, 'skipped');
  assert.equal(nightRes.reason, 'outside_working_hours');

  // 4. warmAllCaches lock guard: skips cleanly when script lock is busy
  const origGetScriptLock = ctx.LockService.getScriptLock;
  ctx.LockService.getScriptLock = () => ({ tryLock: () => false, releaseLock: () => {} });
  const busyRes = ctx.warmAllCaches(true);
  assert.equal(busyRes.status, 'skipped');
  assert.equal(busyRes.reason, 'lock_busy');
  ctx.LockService.getScriptLock = origGetScriptLock;

  // 5. warmAllCaches(true) runs sequentially across all 8 modules with per-module isolation
  const warmRes = ctx.warmAllCaches(true);
  assert.ok(warmRes.status === 'success' || warmRes.status === 'partial');
  const allAttempted = [...(warmRes.warmedModules || []), ...(warmRes.failedModules || []).map((f) => f.module)];
  assert.equal(allAttempted.length, 8);
  assert.deepEqual(allAttempted, [
    'master_bandara',
    'surat_keluar',
    'agenda',
    'dsp',
    'ba_jaster',
    'ba_asistensi_dsp',
    'tarif',
    'dashboard_summary',
  ]);
  assert.ok(warmRes.warmedModules.length >= 5, 'Core configured modules must warm cleanly');

  // 6. setupCacheWarmerTrigger & removeCacheWarmerTrigger manage warmAllCaches trigger cleanly
  const triggers = [];
  ctx.ScriptApp = {
    getProjectTriggers: () => triggers.slice(),
    deleteTrigger: (t) => {
      const idx = triggers.indexOf(t);
      if (idx !== -1) triggers.splice(idx, 1);
    },
    newTrigger: (fnName) => ({
      timeBased: () => ({
        everyMinutes: (mins) => ({
          create: () => {
            const tr = { getHandlerFunction: () => fnName, everyMinutes: mins };
            triggers.push(tr);
            return tr;
          },
        }),
      }),
    }),
  };
  const setupRes = ctx.setupCacheWarmerTrigger();
  assert.equal(setupRes.status, 'success');
  assert.equal(setupRes.intervalMinutes, 15);
  assert.equal(triggers.length, 1);
  assert.equal(triggers[0].getHandlerFunction(), 'warmAllCaches');

  const removeRes = ctx.removeCacheWarmerTrigger();
  assert.equal(removeRes.status, 'success');
  assert.equal(removeRes.removedCount, 1);
  assert.equal(triggers.length, 0);
});

test('Perf Upgrade 2: SheetsEngine_.readSingleRange (429 retry + fallback), DB_Auth_Subdit5 via Sheets API without shared cache, per-request memo, and testSheetsApiEngine', () => {
  const apiCounters = { getSingle: 0, batchGet: 0, authCalls: 0 };
  let failSingle429Once = true;

  let authSheetRef = null;
  const ctx = loadCodeGsSandbox(
    {
      'Master Bandara': createMockSheet('Master Bandara', [
        ['Kode IATA', 'Nama Bandara', 'Latitude', 'Longitude', 'Provinsi / Wilayah', 'Pengelola'],
        ['CGK', 'Soekarno-Hatta', '-6,1255', '106,6558', 'Banten', 'PT Angkasa Pura Indonesia'],
      ]),
    },
    {
      mockSheetsApi: {
        Spreadsheets: {
          get: () => ({ sheets: [{ properties: { title: 'Master Bandara' } }] }),
          Values: {
            get: (ssId, rangeA1) => {
              apiCounters.getSingle += 1;
              if (failSingle429Once && String(rangeA1).includes('Master Bandara')) {
                failSingle429Once = false;
                throw new Error('429 RESOURCE_EXHAUSTED');
              }
              if (ssId === 'mock-private-auth-ss-id') {
                apiCounters.authCalls += 1;
                const m = String(rangeA1).match(/^'?([^'!]+)'?/);
                const tabName = m ? m[1] : String(rangeA1);
                const sh = authSheetRef && authSheetRef[tabName];
                return { values: sh ? sh.rows.map((r) => r.map((v) => (v == null ? '' : String(v)))) : [] };
              }
              return { values: [['CGK', 'Soekarno-Hatta']] };
            },
            batchGet: (ssId, opts) => {
              apiCounters.batchGet += 1;
              const ranges = Array.isArray(opts && opts.ranges) ? opts.ranges : [];
              if (ssId === 'mock-private-auth-ss-id') {
                apiCounters.authCalls += 1;
                return {
                  valueRanges: ranges.map((rng) => {
                    const m = String(rng).match(/^'?([^'!]+)'?/);
                    const tabName = m ? m[1] : String(rng);
                    const sh = authSheetRef && authSheetRef[tabName];
                    return {
                      range: rng,
                      values: sh ? sh.rows.map((r) => r.map((v) => (v == null ? '' : String(v)))) : [],
                    };
                  }),
                };
              }
              return {
                valueRanges: ranges.map((rng) => ({
                  range: rng,
                  values: [['Kode IATA', 'Nama Bandara'], ['CGK', 'Soekarno-Hatta']],
                })),
              };
            },
          },
        },
      },
    }
  );
  authSheetRef = ctx.__authSheetsMap;

  // 1. readSingleRange retries once on 429 and returns values
  const SheetsEngine_ = vm.runInContext('SheetsEngine_', ctx);
  const singleRes = SheetsEngine_.readSingleRangeDetailed('mock-operational-ss-id', "'Master Bandara'!A1:B2");
  assert.equal(singleRes.engine, 'sheets_api');
  assert.equal(singleRes.values.length, 1);
  assert.ok(apiCounters.getSingle >= 2, 'readSingleRange must retry once on 429');

  // 2. login uses Sheets API v4 for DB_Auth_Subdit5 and NEVER caches Master User in CacheManager_
  const authBeforeLogin = apiCounters.authCalls;
  const loginRes = postJson(ctx, { action: 'login', nip: '200104132023101004', password: ['1', '2', '3', '4', '5', '6'].join('') });
  assert.equal(loginRes.status, 'success');
  assert.ok(apiCounters.authCalls > authBeforeLogin, 'login must read DB_Auth_Subdit5 via Sheets API v4');

  const cacheKeysAfterLogin = Array.from(ctx.__cacheStore.keys()).join(' ');
  assert.equal(cacheKeysAfterLogin.includes('Master User'), false, 'DB_Auth_Subdit5 Master User must NEVER be stored in CacheService');
  assert.equal(cacheKeysAfterLogin.includes('Akses Tarif BUBU'), false, 'Akses Tarif BUBU must NEVER be stored in CacheService');

  // 3. getUsers, getActivityLogs, getNotifications all succeed via Sheets API v4 auth path
  const usersRes = postJson(ctx, { action: 'getUsers', token: loginRes.token });
  assert.equal(usersRes.status, 'success');
  assert.ok(Array.isArray(usersRes.users) && usersRes.users.length >= 2);

  const logsRes = postJson(ctx, { action: 'getActivityLogs', token: loginRes.token });
  assert.equal(logsRes.status, 'success');
  assert.ok(Array.isArray(logsRes.logs));

  // 4. testSheetsApiEngine tests both operational sheet and DB_Auth_Subdit5 and reports authEngine + durationMs
  const diag = ctx.testSheetsApiEngine();
  assert.equal(diag.status, 'success');
  assert.equal(diag.authEngine, 'sheets_api');
  assert.equal(typeof diag.totalDurationMs, 'number');
  assert.equal(typeof diag.auth.durationMs, 'number');
  assert.ok(diag.auth && diag.auth.engine === 'sheets_api');
});

test('Perf Upgrade 3 & 4 Backend: Single getBootstrap (slim payload, 1x auth batchGet) & RBAC-enforced globalSearch', () => {
  const tarifSsId = 'MOCK_TARIF_BOOT_ID';
  const apIndo = createMockSheet('PT AP INDONESIA', [
    ['TARIF BUBU'],
    [''],
    ['No.', 'Bandar Udara', 'Jenis Layanan', 'Dasar Penetapan', 'Tarif Eksisting', ''],
    ['', '', '', '', 'Domestik', 'Internasional'],
    [1, 'Soekarno Hatta (CGK)', 'PJP2U', 'KEP-01/2026', 'Rp 108.000', 'Rp 230.000'],
  ]);
  const blu = createMockSheet('BLU', [
    ['TARIF BLU'],
    [''],
    ['No.', 'Bandar Udara', 'Jenis Layanan', 'Dasar Penetapan', 'Tarif Eksisting', '', 'Keterangan'],
    ['', '', '', '', 'Domestik', 'Internasional', ''],
    [1, 'Zona I (BTH)', 'PJP2U', 'PMK-10/2025', 'Rp 45.000', 'Rp 120.000', 'BLU Aktif'],
  ]);
  const upbu = createMockSheet('UPBU', [
    ['TARIF UPBU'],
    [''],
    ['No.', 'Bandar Udara', 'Jenis Layanan', 'Dasar Penetapan', 'Tarif Eksisting', '', 'Keterangan'],
    ['', '', '', '', 'Domestik', 'Internasional', ''],
    [1, 'Kelas I Utama', 'PJP2U', 'PP 15/2016', 'Rp 30.000', 'Rp 100.000', 'UPBU Aktif'],
  ]);
  const tarifSheets = { 'PT AP INDONESIA': apIndo, BLU: blu, UPBU: upbu };

  let authBatchCount = 0;
  let authSheetRef = null;
  const ctx = loadCodeGsSandbox(
    {
      'Surat Keluar 2026': createMockSheet('Surat Keluar 2026', [
        ['REKAPITULASI SURAT KELUAR 2026'],
        [''],
        [''],
        ['No.', 'Tanggal', 'Nomor Surat', 'Perihal', 'Dari', 'Kepada', 'Konseptor', 'ND', 'Surat', 'Ket'],
        [1, '2026-04-02', 'UM.001/10/2026', 'Persetujuan Tarif Bandara Juanda', 'Subdit 5', 'PT Angkasa Pura Indonesia', 'Rosa', 'https://drive.google.com/nd1', 'https://drive.google.com/s1', ''],
        [2, '2026-04-03', 'UM.002/11/2026', 'Pending Verifikasi Kualanamu', 'Subdit 5', 'PT AP Aviasi', 'Rosa', '', '', ''],
      ]),
      'BA DOC Jasa Terkait 2026': createMockSheet('BA DOC Jasa Terkait 2026', [
        ['REKAPITULASI BA VERIFIKASI LAPANGAN 2026'],
        [''],
        [''],
        ['No.', 'Tanggal', 'Nomor BA', 'Nama PT', 'Bandar Udara', 'Link BA', 'PIC'],
        [1, '2026-04-04', 'BA.010/2026', 'PT Aero Nusantara', 'Soekarno-Hatta (CGK)', 'https://drive.google.com/ba1', 'Rosa'],
        [2, '2026-04-05', 'BA.011/2026', 'PT Ground Handling Sejahtera', 'Juanda (SUB)', '', 'Rosa'],
      ]),
    },
    {
      dspSheetsMap: {
        'Bandar Udara': createMockSheet('Bandar Udara', [
          ['Kode IATA', 'Nama Bandara', 'Provinsi / Wilayah', 'Pengelola'],
          ['CGK', 'Soekarno-Hatta', 'Banten', 'PT Angkasa Pura Indonesia'],
          ['SUB', 'Juanda', 'Jawa Timur', 'PT Angkasa Pura Indonesia'],
        ]),
        'Belum Acceptance': createMockSheet('Belum Acceptance', [
          ['No', 'Nama Bandara', 'Provinsi', 'Pengelola'],
          [1, 'Juanda', 'Jawa Timur', 'PT Angkasa Pura Indonesia'],
        ]),
        "Acceptance '26": createMockSheet("Acceptance '26", [
          ['No', 'Bandar Udara', 'Nomor Lembar', 'Nomor DSP', 'Tanggal', 'WILKER', 'PIC'],
          [1, 'Soekarno-Hatta (CGK)', 'SBU/0001/2026', 'DSP-CGK-01', '10 April 2026', 'OBU I', 'Rosa'],
        ]),
      },
      agendaSheetsMap: {
        'Agenda 2027': createMockSheet('Agenda 2027', [
          ['ID', 'Tanggal', 'Jam Mulai', 'Jam Selesai', 'Acara', 'Tempat', 'Peserta', 'Keterangan', 'CreatedBy', 'CreatedAt'],
          ['AG-99', '2026-12-29', '10:00', '12:00', 'Rapat Evaluasi Soekarno Hatta', 'Ruang Rapat Utama', '198203262005021003', '', 'OWNER', '2026-04-01'],
        ]),
      },
      extraSpreadsheetsById: {
        [tarifSsId]: {
          getId: () => tarifSsId,
          getName: () => 'Tarif Jasa Kebandarudaraan',
          getSheets: () => Object.values(tarifSheets),
          getSheetByName: (n) => tarifSheets[n] || null,
        },
      },
      scriptProperties: { SHEET_ID_TARIF: tarifSsId },
      mockSheetsApi: {
        Spreadsheets: {
          get: (ssId) => {
            if (ssId === tarifSsId) {
              return { sheets: Object.values(tarifSheets).map((sh) => ({ properties: { title: sh.getName() }, merges: [] })) };
            }
            throw new Error('Fallback to SpreadsheetApp for non-tarif metadata');
          },
          Values: {
            get: (ssId, rangeA1) => {
              if (ssId === 'mock-private-auth-ss-id') {
                const m = String(rangeA1).match(/^'?([^'!]+)'?/);
                const sh = authSheetRef && authSheetRef[m ? m[1] : rangeA1];
                return { values: sh ? sh.rows.map((r) => r.map((v) => (v == null ? '' : String(v)))) : [] };
              }
              throw new Error('Fallback to SpreadsheetApp for non-auth single range');
            },
            batchGet: (ssId, opts) => {
              const ranges = Array.isArray(opts && opts.ranges) ? opts.ranges : [];
              if (ssId === 'mock-private-auth-ss-id') {
                authBatchCount += 1;
                return {
                  valueRanges: ranges.map((rng) => {
                    const m = String(rng).match(/^'?([^'!]+)'?/);
                    const sh = authSheetRef && authSheetRef[m ? m[1] : rng];
                    return { range: rng, values: sh ? sh.rows.map((r) => r.map((v) => (v == null ? '' : String(v)))) : [] };
                  }),
                };
              }
              if (ssId === tarifSsId) {
                return {
                  valueRanges: ranges.map((rng) => {
                    const m = String(rng).match(/^'?([^'!]+)'?/);
                    const sh = tarifSheets[m ? m[1] : rng];
                    return { range: rng, values: sh ? sh.rows.map((r) => r.map((v) => (v == null ? '' : String(v)))) : [] };
                  }),
                };
              }
              throw new Error('Fallback to SpreadsheetApp for non-mocked operational spreadsheet');
            },
          },
        },
      },
    }
  );
  authSheetRef = ctx.__authSheetsMap;

  const ownerLogin = postJson(ctx, { action: 'login', nip: '200104132023101004', password: ['1', '2', '3', '4', '5', '6'].join('') });
  const userLogin = postJson(ctx, { action: 'login', nip: '198203262005021003', password: ['1', '2', '3', '4', '5', '6'].join('') });
  assert.equal(ownerLogin.status, 'success');
  assert.equal(userLogin.status, 'success');

  // 1. Single getBootstrap for USER uses 1x batchGet to DB_Auth_Subdit5 (per-request memo prevents re-reads)
  authBatchCount = 0;
  const bootUser = postJson(ctx, { action: 'getBootstrap', token: userLogin.token });
  assert.equal(bootUser.status, 'success');
  assert.equal(authBatchCount, 1, 'getBootstrap must read DB_Auth_Subdit5 in a single batchGet per request');
  assert.equal(bootUser.authState.user.role, 'USER');
  assert.equal(bootUser.authState.bubuAccess.hasAccess, false);
  assert.equal(bootUser.dashboardSummary.suratStats.totalSurat, 2);
  assert.equal(bootUser.dashboardSummary.suratStats.lengkapSurat, 1);
  assert.equal(bootUser.dashboardSummary.baStats.totalBA, 2);
  assert.equal(bootUser.dashboardSummary.pendingSummary.totalPending, 2);
  assert.equal(bootUser.dashboardSummary.dsp.totalBandaraDsp, 2);
  assert.equal(bootUser.dashboardSummary.dsp.coveredBandaraDsp, 1);
  // Payload MUST be slim: NO raw Tarif items, DSP records, or full Surat/BA rows
  assert.equal(bootUser.dashboardSummary.tarif.items, undefined, 'getBootstrap must not embed raw Tarif rows');
  assert.equal(bootUser.dashboardSummary.dsp.records, undefined, 'getBootstrap must not embed raw DSP records');
  assert.equal(bootUser.dashboardSummary.suratKeluarCurrentYear, undefined, 'getBootstrap must not embed full Surat rows');
  assert.equal(bootUser.dashboardSummary.baAllYears, undefined, 'getBootstrap must not embed full BA rows');
  assert.ok(bootUser.notifications && Array.isArray(bootUser.notifications.items));
  assert.equal(bootUser.navMeta.some((m) => m.id === 'log-aktivitas'), false, 'USER navMeta must exclude log-aktivitas');
  assert.equal(bootUser.meta.authEngine, 'sheets_api');

  // 2. globalSearch for locked USER searching "Soekarno": finds BA/DSP/Agenda, but MUST NOT leak BUBU Tarif
  const userSearchLocked = postJson(ctx, { action: 'globalSearch', token: userLogin.token, query: 'Soekarno', limit: 5 });
  assert.equal(userSearchLocked.status, 'success');
  const tarifGroupLocked = userSearchLocked.groups.find((g) => g.key === 'tarif');
  assert.equal(tarifGroupLocked, undefined, 'Locked USER must NOT receive BUBU tarif matches in globalSearch');

  // Locked USER searching "Zona I": CAN see BLU tarif
  const userSearchBlu = postJson(ctx, { action: 'globalSearch', token: userLogin.token, query: 'Zona I', limit: 5 });
  const bluGroup = userSearchBlu.groups.find((g) => g.key === 'tarif');
  assert.ok(bluGroup && bluGroup.items.length === 1 && bluGroup.items[0].targetView === 'tarif-blu');

  // Locked USER searching "Log Aktivitas": MUST NOT see Log Aktivitas menu
  const userSearchLog = postJson(ctx, { action: 'globalSearch', token: userLogin.token, query: 'Log Aktivitas', limit: 5 });
  const menuGroupUser = userSearchLog.groups.find((g) => g.key === 'menu');
  assert.equal(menuGroupUser, undefined, 'USER must NOT see Log Aktivitas menu in globalSearch');

  // 3. OWNER searching "Soekarno" & "Log Aktivitas": sees BUBU tarif AND Log Aktivitas menu
  const ownerSearchCgk = postJson(ctx, { action: 'globalSearch', token: ownerLogin.token, query: 'Soekarno', limit: 5 });
  const ownerTarifGroup = ownerSearchCgk.groups.find((g) => g.key === 'tarif');
  assert.ok(ownerTarifGroup && ownerTarifGroup.items.some((it) => it.targetView === 'tarif-bubu'), 'OWNER must see BUBU tarif in globalSearch');

  const ownerSearchLog = postJson(ctx, { action: 'globalSearch', token: ownerLogin.token, query: 'Log Aktivitas', limit: 5 });
  const ownerMenuGroup = ownerSearchLog.groups.find((g) => g.key === 'menu');
  assert.ok(ownerMenuGroup && ownerMenuGroup.items.some((it) => it.targetView === 'log-aktivitas'), 'OWNER must see Log Aktivitas menu in globalSearch');

  // 4. Approve 24h BUBU access for USER -> globalSearch immediately exposes BUBU tarif
  const reqBubu = postJson(ctx, { action: 'requestBubuAccess', token: userLogin.token });
  const appBubu = postJson(ctx, { action: 'processBubuAccess', token: ownerLogin.token, requestId: reqBubu.requestId, decision: 'APPROVED' });
  assert.equal(appBubu.status, 'success');

  const userSearchUnlocked = postJson(ctx, { action: 'globalSearch', token: userLogin.token, query: 'Soekarno', limit: 5 });
  const userTarifUnlocked = userSearchUnlocked.groups.find((g) => g.key === 'tarif');
  assert.ok(userTarifUnlocked && userTarifUnlocked.items.some((it) => it.targetView === 'tarif-bubu'), 'Approved USER (24h) must see BUBU tarif in globalSearch');
});

test('Perf Upgrade Frontend checks: single getBootstrap, no mass prefetch, delayed notif polling, 350ms debounced globalSearch & sw v34', () => {
  const indexHtml = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf-8');
  const swJs = fs.readFileSync(new URL('../sw.js', import.meta.url), 'utf-8');

  assert.ok(indexHtml.includes("action: 'getBootstrap'"), 'index.html must call single getBootstrap endpoint');
  assert.ok(indexHtml.includes('function applyBootstrapPayload('), 'index.html must define applyBootstrapPayload');
  assert.ok(indexHtml.includes('function loadBootstrap('), 'index.html must define loadBootstrap');
  assert.equal(indexHtml.includes('function runBackgroundPrefetch'), false, 'Mass background prefetch must be removed');
  assert.equal(indexHtml.includes('function scheduleBackgroundPrefetch'), false, 'Mass background prefetch scheduler must be removed');
  assert.ok(indexHtml.includes('startNotificationPolling({ skipImmediateFetch: true })'), 'Notification polling must skip immediate fetch after getBootstrap');
  assert.ok(indexHtml.includes("action: 'globalSearch'"), 'Global search must call server globalSearch endpoint');
  assert.ok(indexHtml.includes('Mencari di arsip server...'), 'Global search must show subtle server search indicator');
  assert.ok(indexHtml.includes('}, 350);'), 'Global search server query must be debounced at 350 ms');
  assert.ok(swJs.includes("const CACHE_NAME = 'persuratan-subdit5-v35'"), 'sw.js cache version must be bumped to v35');

  // Early PWA install prompt capture in <head> & manifest.json 512x512 separate any/maskable entries
  const headMatch = indexHtml.match(/<head>[\s\S]*?<\/head>/i);
  assert.ok(headMatch, '<head> block must exist');
  const headHtml = headMatch[0];
  const promptListenerPos = headHtml.indexOf("window.addEventListener('beforeinstallprompt'");
  const firstExternalScriptPos = headHtml.indexOf('<script src=');
  assert.ok(promptListenerPos > -1 && promptListenerPos < firstExternalScriptPos, 'beforeinstallprompt listener must be registered in <head> before external scripts');
  assert.ok(headHtml.includes('window.__deferredPwaPrompt'), '<head> must store deferred prompt on window.__deferredPwaPrompt');
  assert.ok(indexHtml.includes('const promptEvent = window.__deferredPwaPrompt;'), 'triggerPWAInstall must use window.__deferredPwaPrompt');

  const manifest = JSON.parse(fs.readFileSync(new URL('../manifest.json', import.meta.url), 'utf-8'));
  assert.deepEqual(manifest.icons, [
    { src: './assets/icon-192.jpg', sizes: '512x512', type: 'image/jpeg', purpose: 'any' },
    { src: './assets/icon-192.jpg', sizes: '512x512', type: 'image/jpeg', purpose: 'maskable' },
  ]);
});
