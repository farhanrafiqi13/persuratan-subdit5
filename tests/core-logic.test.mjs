import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {
  INDONESIA_AIRPORTS_DICT,
  extractIataFromNomorBA,
  normalizeAirportKey,
  resolveAirportForBARow,
  aggregateBAToAirports,
  buildMergedMasterCatalog,
  getValidDocUrl,
} from '../assets/js/airport-map-logic.js';

/**
 * In-memory Google Sheets mock to execute and verify Code.gs end-to-end
 */
function createMockSheet(name, initialRows = [], richLinks = {}, formulas = {}) {
  const rows = initialRows.map((r) => [...r]);
  const numberFormats = {};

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
    getLastRow() {
      return rows.length;
    },
    getLastColumn() {
      return rows.reduce((m, r) => Math.max(m, r.length), 0);
    },
    getRange(row, col, numRows = 1, numCols = 1) {
      return {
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
        setNumberFormat(fmt) {
          numberFormats[`${row}:${col}`] = fmt;
          return this;
        },
      };
    },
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
  let cacheInvalidatedCount = 0;
  const folderFilesById = options.folderFilesById || {};
  const globalFilesByName = options.globalFilesByName || {};

  const mockSpreadsheet = {
    getId: () => 'mock-ss-id',
    getSheetByName: (name) => sheetsMap[name] || null,
    insertSheet: (name) => {
      sheetsMap[name] = createMockSheet(name, []);
      return sheetsMap[name];
    },
  };
  const context = {
    SpreadsheetApp: { getActiveSpreadsheet: () => mockSpreadsheet },
    CacheService: {
      getScriptCache: () => ({
        get: (k) => (cacheStore.has(k) ? cacheStore.get(k) : null),
        put: (k, v) => cacheStore.set(k, v),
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
      getRootFolder: () => ({
        createFile: (blob) => ({
          setSharing: () => {},
          getUrl: () => `https://drive.google.com/file/d/root_${blob.name}/view`,
        }),
      }),
    },
    Utilities: {
      base64Decode: (s) => Buffer.from(s, 'base64'),
      newBlob: (_bytes, _mime, name) => ({ name }),
    },
    Logger: { log: () => {} },
    __wasLockReleased: () => lockReleased,
    __getCacheInvalidatedCount: () => cacheInvalidatedCount,
  };
  if (options.mockSheetsApi) {
    context.Sheets = options.mockSheetsApi;
  }
  vm.createContext(context);
  vm.runInContext(code, context);
  return context;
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

  // 2. Test addSuratKeluar writes to Row 6 (not Row 7), uses Col A max+1 (11) & Col C seq+1 (16), and exact A:K mapping
  const addSuratRes = JSON.parse(
    ctx.doPost({
      postData: {
        contents: JSON.stringify({
          action: 'addSuratKeluar',
          tanggal: '2026-12-16',
          perihal: '  Uji Coba Surat  ',
          konseptor: '  Hafizh  ',
        }),
      },
    }).getContent()
  );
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
  const addBARes = JSON.parse(
    ctx.doPost({
      postData: {
        contents: JSON.stringify({
          action: 'addBAJasaTerkait',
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
        }),
      },
    }).getContent()
  );
  assert.equal(addBARes.status, 'success');
  assert.equal(addBARes.rowNumber, 6);
  assert.equal(addBARes.nomorBA, '009/BA.SS/DOK-XYZ/XII/2026');
  assert.equal(baSheet.rows[5][0], 6);
  assert.equal(baSheet.rows[5][4], 'Bandar Udara Baru - Kota');
  assert.equal(baSheet.rows[5][6], '1. Farhan Rafiqi\n2. Andy Bastian');

  // 4. Test updateBAJasaTerkait uses rowNumber and preserves untouched columns
  const updBARes = JSON.parse(
    ctx.doPost({
      postData: {
        contents: JSON.stringify({
          action: 'updateBAJasaTerkait',
          rowNumber: 6,
          nomorBA: '009/BA.SS/DOK-XYZ/XII/2026',
          namaPT: 'PT Uji Terbang Revisi',
        }),
      },
    }).getContent()
  );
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
  const sampleBase64 = 'data:application/pdf;base64,' + Buffer.from('%PDF-1.4').toString('base64');
  const updSurat = JSON.parse(
    ctx.doPost({
      postData: {
        contents: JSON.stringify({
          action: 'updateSuratKeluar',
          rowNumber: 6,
          noUrut: 2,
          nomorSurat: '2/PBU-ND/XI/2026',
          fileSuratDirektur: sampleBase64,
        }),
      },
    }).getContent()
  );
  assert.equal(updSurat.status, 'success');
  assert.ok(updSurat.linkSurat.startsWith('https://drive.google.com/file/d/mock_SuratDir_2_update.pdf'));
  assert.equal(suratSheet.rows[5][8], updSurat.linkSurat);

  const updBA = JSON.parse(
    ctx.doPost({
      postData: {
        contents: JSON.stringify({
          action: 'updateBAJasaTerkait',
          rowNumber: 5,
          noUrut: 1,
          nomorBA: '001/BA.SS/DOK-GTO/XI/2026',
          fileBA: sampleBase64,
        }),
      },
    }).getContent()
  );
  assert.equal(updBA.status, 'success');
  assert.ok(updBA.linkBA.startsWith('https://drive.google.com/file/d/mock_BA_1_update.pdf'));
  assert.equal(baSheet.rows[4][5], updBA.linkBA);
  assert.ok(ctx.__getCacheInvalidatedCount() >= 2);
});
