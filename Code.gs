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

const SHEET_SURAT_KELUAR = 'Surat Keluar 2026';
const SHEET_BA_JASA = 'BA DOC Jasa Terkait 2026';
const SHEET_MASTER_BANDARA = 'Master Bandara';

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
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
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
 * Parsing angka koordinat WGS84 yang aman (mengembalikan '' jika kosong/invalid)
 */
function parseCoordValue(val) {
  if (val === null || val === undefined || String(val).trim() === '') return '';
  const cleaned = String(val).trim().replace(',', '.');
  const num = Number(cleaned);
  return isNaN(num) || !isFinite(num) ? '' : num;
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
  const ss = SpreadsheetApp.getActiveSpreadsheet();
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
 * Endpoint GET: Mengambil data Surat Keluar 2026, BA DOC Jasa Terkait 2026, dan Master Bandara
 */
function doGet(e) {
  const action = e && e.parameter ? e.parameter.action : '';
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  try {
    if (action === 'getSuratKeluar') {
      const sheet = ss.getSheetByName(SHEET_SURAT_KELUAR);
      if (!sheet || sheet.getLastRow() < START_ROW_TRANSAKSI) {
        return jsonResponse({ status: 'success', data: [] });
      }

      const numRows = sheet.getLastRow() - START_ROW_TRANSAKSI + 1;
      const range = sheet.getRange(START_ROW_TRANSAKSI, 1, numRows, SURAT_TOTAL_COLS);
      const values = range.getValues();
      const linkRange = sheet.getRange(START_ROW_TRANSAKSI, 8, numRows, 4); // Kolom H:K
      const richTexts = linkRange.getRichTextValues();
      const formulas = linkRange.getFormulas();
      const ssId = typeof ss.getId === 'function' ? ss.getId() : '';
      const sheetsChipMap = ssId
        ? buildSheetsApiChipUrlMap(ssId, SHEET_SURAT_KELUAR, START_ROW_TRANSAKSI, 'H', 'K', numRows)
        : {};
      const smartChipResolver = createSmartChipResolver(
        [PARENT_FOLDER_ND_ID, PARENT_FOLDER_SURAT_ID],
        'DRIVE_INDEX_SURAT_V1',
        sheetsChipMap
      );

      const rows = [];
      for (let i = 0; i < values.length; i++) {
        const row = values[i];
        const colC = String(row[2] || '').trim();
        const colD = String(row[3] || '').trim();
        if (!colC && !colD) continue;

        const actualRowNumber = START_ROW_TRANSAKSI + i;
        const normalizedRow = [
          row[0],
          row[1],
          colC,
          colD,
          String(row[4] || 'Kasubdit 5').trim(),
          String(row[5] || 'Dir Bandara').trim(),
          String(row[6] || '').trim(),
          extractCellUrl(row[7], richTexts[i][0], formulas[i][0], smartChipResolver, i, 0),
          extractCellUrl(row[8], richTexts[i][1], formulas[i][1], smartChipResolver, i, 1),
          extractCellUrl(row[9], richTexts[i][2], formulas[i][2], smartChipResolver, i, 2),
          extractCellUrl(row[10], richTexts[i][3], formulas[i][3], smartChipResolver, i, 3),
          actualRowNumber // indeks 11: rowNumber aktual 1-based (tidak menggeser indeks 0)
        ];
        rows.push(normalizedRow);
      }
      smartChipResolver.flush();

      return jsonResponse({ status: 'success', data: rows });
    }

    if (action === 'getBAJasaTerkait') {
      const sheet = ss.getSheetByName(SHEET_BA_JASA);
      if (!sheet || sheet.getLastRow() < START_ROW_TRANSAKSI) {
        return jsonResponse({ status: 'success', data: [] });
      }

      const numRows = sheet.getLastRow() - START_ROW_TRANSAKSI + 1;
      const range = sheet.getRange(START_ROW_TRANSAKSI, 1, numRows, BA_TOTAL_COLS);
      const values = range.getValues();
      const docRange = sheet.getRange(START_ROW_TRANSAKSI, 6, numRows, 1); // Kolom F
      const richTexts = docRange.getRichTextValues();
      const formulas = docRange.getFormulas();
      const ssId = typeof ss.getId === 'function' ? ss.getId() : '';
      const sheetsChipMap = ssId
        ? buildSheetsApiChipUrlMap(ssId, SHEET_BA_JASA, START_ROW_TRANSAKSI, 'F', 'F', numRows)
        : {};
      const smartChipResolver = createSmartChipResolver(
        [PARENT_FOLDER_BA_ID],
        'DRIVE_INDEX_BA_V1',
        sheetsChipMap
      );

      const rows = [];
      for (let i = 0; i < values.length; i++) {
        const row = values[i];
        const colC = String(row[2] || '').trim();
        const colD = String(row[3] || '').trim();
        const colE = String(row[4] || '').trim();
        if (!colC && !colD && !colE) continue;

        const actualRowNumber = START_ROW_TRANSAKSI + i;
        const normalizedRow = [
          row[0],
          row[1],
          colC,
          colD,
          colE ? cleanNamaBandara(colE) : '',
          extractCellUrl(row[5], richTexts[i][0], formulas[i][0], smartChipResolver, i, 0),
          String(row[6] || '').trim(),
          actualRowNumber // indeks 7: rowNumber aktual 1-based (tidak menggeser indeks 0)
        ];
        rows.push(normalizedRow);
      }
      smartChipResolver.flush();

      return jsonResponse({ status: 'success', data: rows });
    }

    if (action === 'getBandara') {
      const sheet = getOrCreateMasterBandaraSheet(ss);
      const lastRow = sheet.getLastRow();
      if (lastRow < START_ROW_MASTER) {
        return jsonResponse({ status: 'success', data: [] });
      }

      const numRows = lastRow - START_ROW_MASTER + 1;
      const colCount = Math.max(2, Math.min(sheet.getLastColumn(), MASTER_TOTAL_COLS));
      const values = sheet.getRange(START_ROW_MASTER, 1, numRows, colCount).getValues();
      const list = [];

      for (let i = 0; i < values.length; i++) {
        const kode = String(values[i][0] || '').trim().toUpperCase();
        const rawNama = String(values[i][1] || '').trim();
        if (!kode && !rawNama) continue;

        const ref = lookupMasterCoords(kode, rawNama);
        const lat = colCount >= 3 && parseCoordValue(values[i][2]) !== '' ? parseCoordValue(values[i][2]) : (ref ? ref.lat : null);
        const lng = colCount >= 4 && parseCoordValue(values[i][3]) !== '' ? parseCoordValue(values[i][3]) : (ref ? ref.lng : null);
        const provinsi = colCount >= 5 && String(values[i][4] || '').trim() ? String(values[i][4]).trim() : (ref ? ref.provinsi : '');

        list.push({
          kode: kode,
          nama: rawNama ? cleanNamaBandara(rawNama) : (ref ? ref.nama : `Bandar Udara ${kode}`),
          lat: lat === '' ? null : lat,
          lng: lng === '' ? null : lng,
          provinsi: provinsi
        });
      }

      return jsonResponse({ status: 'success', data: list });
    }

    return jsonResponse({ status: 'error', message: 'Aksi GET tidak valid' });
  } catch (err) {
    return jsonResponse({ status: 'error', message: err.toString() });
  }
}

/**
 * Endpoint POST: Menangani mutasi data dan unggahan berkas Base64 dengan proteksi LockService
 */
function doPost(e) {
  const lock = LockService.getScriptLock();
  let lockAcquired = false;
  try {
    lockAcquired = lock.tryLock(15000);
    if (!lockAcquired) {
      return jsonResponse({
        status: 'error',
        message: 'Server sedang sibuk memproses antrean penyimpanan lain. Silakan coba beberapa detik lagi.'
      });
    }

    const payload = JSON.parse(e.postData.contents);
    const action = String(payload.action || '').trim();
    const ss = SpreadsheetApp.getActiveSpreadsheet();

    // 1. Tambah Surat Keluar 2026 (A:K = 11 kolom, mulai Baris 5)
    if (action === 'addSuratKeluar') {
      const sheet = ss.getSheetByName(SHEET_SURAT_KELUAR);
      if (!sheet) {
        return jsonResponse({ status: 'error', message: `Tab '${SHEET_SURAT_KELUAR}' tidak ditemukan.` });
      }

      const numbering = getNextNumbering(sheet, START_ROW_TRANSAKSI);
      const targetRow = findNextWriteRow(sheet, START_ROW_TRANSAKSI, [2, 3]);
      const tanggalObj = parseSafeDate(payload.tanggal);
      const nomorSurat = formatNomorSurat(numbering.nextDocSeq, tanggalObj);

      const perihal = String(payload.perihal || '').trim();
      const dari = String(payload.dari || 'Kasubdit 5').trim();
      const kepada = String(payload.kepada || 'Dir Bandara').trim();
      const konseptor = String(payload.konseptor || '').trim();

      let linkND = '';
      let linkSuratDirektur = '';
      let linkSuratDirjen = '';
      let linkAccHukum = '';

      if (payload.fileNotaKasubdit) {
        linkND = saveBase64File(payload.fileNotaKasubdit, PARENT_FOLDER_ND_ID, `ND_${numbering.nextDocSeq}_${konseptor || 'Subdit5'}.pdf`);
      }
      if (payload.fileSuratDirektur) {
        linkSuratDirektur = saveBase64File(payload.fileSuratDirektur, PARENT_FOLDER_SURAT_ID, `SuratDir_${numbering.nextDocSeq}_${konseptor || 'Subdit5'}.pdf`);
      }
      if (payload.fileSuratDirjen) {
        linkSuratDirjen = saveBase64File(payload.fileSuratDirjen, PARENT_FOLDER_SURAT_ID, `SuratDirjen_${numbering.nextDocSeq}_${konseptor || 'Subdit5'}.pdf`);
      }
      if (payload.fileAccHukum) {
        linkAccHukum = saveBase64File(payload.fileAccHukum, PARENT_FOLDER_SURAT_ID, `AccHukum_${numbering.nextDocSeq}_${konseptor || 'Subdit5'}.pdf`);
      }

      const rowValues = [
        numbering.nextRowNo,
        tanggalObj,
        nomorSurat,
        perihal,
        dari,
        kepada,
        konseptor,
        linkND,
        linkSuratDirektur,
        linkSuratDirjen,
        linkAccHukum
      ];

      sheet.getRange(targetRow, 1, 1, SURAT_TOTAL_COLS).setValues([rowValues]);
      sheet.getRange(targetRow, 2).setNumberFormat('d mmmm yyyy');
      if (linkND || linkSuratDirektur || linkSuratDirjen || linkAccHukum) {
        invalidateDriveFileIndexCache();
      }

      return jsonResponse({
        status: 'success',
        message: 'Surat Keluar berhasil disimpan.',
        nomorSurat: nomorSurat,
        rowNumber: targetRow,
        linkND: linkND,
        linkSurat: linkSuratDirektur,
        linkDirjen: linkSuratDirjen,
        linkHukum: linkAccHukum
      });
    }

    // 2. Pembaruan Surat Keluar (Upload Susulan — hanya menyentuh kolom yang dikirim)
    if (action === 'updateSuratKeluar') {
      const sheet = ss.getSheetByName(SHEET_SURAT_KELUAR);
      if (!sheet) {
        return jsonResponse({ status: 'error', message: `Tab '${SHEET_SURAT_KELUAR}' tidak ditemukan.` });
      }

      const targetRow = findTargetRowForUpdate(sheet, START_ROW_TRANSAKSI, payload.rowNumber, payload.nomorSurat, payload.noUrut);
      if (targetRow === -1) {
        return jsonResponse({ status: 'error', message: 'Surat tidak ditemukan pada lembar kerja.' });
      }

      const fileSuffix = String(payload.noUrut || targetRow).replace(/[^a-zA-Z0-9_-]/g, '');
      let linkND = '';
      let linkSurat = '';
      let linkDirjen = '';
      let linkHukum = '';

      if (payload.fileNotaKasubdit) {
        linkND = saveBase64File(payload.fileNotaKasubdit, PARENT_FOLDER_ND_ID, `ND_${fileSuffix}_update.pdf`);
        if (linkND) sheet.getRange(targetRow, 8).setValue(linkND);
      }
      if (payload.fileSuratDirektur) {
        linkSurat = saveBase64File(payload.fileSuratDirektur, PARENT_FOLDER_SURAT_ID, `SuratDir_${fileSuffix}_update.pdf`);
        if (linkSurat) sheet.getRange(targetRow, 9).setValue(linkSurat);
      }
      if (payload.fileSuratDirjen) {
        linkDirjen = saveBase64File(payload.fileSuratDirjen, PARENT_FOLDER_SURAT_ID, `SuratDirjen_${fileSuffix}_update.pdf`);
        if (linkDirjen) sheet.getRange(targetRow, 10).setValue(linkDirjen);
      }
      if (payload.fileAccHukum) {
        linkHukum = saveBase64File(payload.fileAccHukum, PARENT_FOLDER_SURAT_ID, `AccHukum_${fileSuffix}_update.pdf`);
        if (linkHukum) sheet.getRange(targetRow, 11).setValue(linkHukum);
      }
      if (linkND || linkSurat || linkDirjen || linkHukum) {
        invalidateDriveFileIndexCache();
      }

      return jsonResponse({
        status: 'success',
        message: 'Dokumen surat berhasil diperbarui.',
        nomorSurat: payload.nomorSurat,
        rowNumber: targetRow,
        linkND: linkND,
        linkSurat: linkSurat,
        linkDirjen: linkDirjen,
        linkHukum: linkHukum
      });
    }

    // 3. Tambah Berita Acara (BA DOC Jasa Terkait 2026: A:G = 7 kolom, mulai Baris 5)
    if (action === 'addBAJasaTerkait') {
      const sheet = ss.getSheetByName(SHEET_BA_JASA);
      if (!sheet) {
        return jsonResponse({ status: 'error', message: `Tab '${SHEET_BA_JASA}' tidak ditemukan.` });
      }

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
        linkBA = saveBase64File(payload.fileBA, PARENT_FOLDER_BA_ID, `BA_${String(numbering.nextDocSeq).padStart(3, '0')}_${kodeBandara}_${safePt}.pdf`);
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

      return jsonResponse({
        status: 'success',
        message: 'Berita Acara berhasil disimpan.',
        nomorBA: nomorBA,
        rowNumber: targetRow,
        linkBA: linkBA
      });
    }

    // 4. Pembaruan Berita Acara (hanya menyentuh kolom yang dikirim)
    if (action === 'updateBAJasaTerkait') {
      const sheet = ss.getSheetByName(SHEET_BA_JASA);
      if (!sheet) {
        return jsonResponse({ status: 'error', message: `Tab '${SHEET_BA_JASA}' tidak ditemukan.` });
      }

      const targetRow = findTargetRowForUpdate(sheet, START_ROW_TRANSAKSI, payload.rowNumber, payload.nomorBA, payload.noUrut);
      if (targetRow === -1) {
        return jsonResponse({ status: 'error', message: 'Data Berita Acara tidak ditemukan.' });
      }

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
        sheet.getRange(targetRow, 3).setValue(String(payload.updatedNomorBA).trim());
      }
      if (payload.namaPT !== undefined && String(payload.namaPT).trim() !== '') {
        sheet.getRange(targetRow, 4).setValue(String(payload.namaPT).trim());
      }
      if (lokasiBandara) {
        sheet.getRange(targetRow, 5).setValue(lokasiBandara);
      }
      if (payload.picList !== undefined && String(payload.picList).trim() !== '') {
        sheet.getRange(targetRow, 7).setValue(formatPicList(payload.picList));
      }

      let linkBA = '';
      if (payload.fileBA) {
        const fileSuffix = String(payload.noUrut || targetRow).replace(/[^a-zA-Z0-9_-]/g, '');
        linkBA = saveBase64File(payload.fileBA, PARENT_FOLDER_BA_ID, `BA_${fileSuffix}_update.pdf`);
        if (linkBA) {
          sheet.getRange(targetRow, 6).setValue(linkBA);
          invalidateDriveFileIndexCache();
        }
      }

      return jsonResponse({
        status: 'success',
        message: 'Data Berita Acara berhasil diperbarui.',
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
      return jsonResponse({
        status: 'success',
        message: `Koordinat ${saved.nama} (${saved.kode}) berhasil disimpan ke Master Bandara.`,
        bandara: saved
      });
    }

    return jsonResponse({ status: 'error', message: 'Aksi POST tidak dikenali.' });
  } catch (err) {
    return jsonResponse({ status: 'error', message: err.toString() });
  } finally {
    if (lockAcquired) {
      lock.releaseLock();
    }
  }
}

/**
 * Utilitas untuk menyimpan berkas Base64 ke folder Drive dan mengembalikan URL publik
 */
function saveBase64File(base64Data, parentFolderId, fileName) {
  try {
    const splitData = String(base64Data).split(',');
    const rawData = splitData.length > 1 ? splitData[1] : splitData[0];
    const decoded = Utilities.base64Decode(rawData);
    const blob = Utilities.newBlob(decoded, 'application/pdf', fileName);

    let folder;
    try {
      folder = DriveApp.getFolderById(parentFolderId);
    } catch (e) {
      folder = DriveApp.getRootFolder();
    }

    const file = folder.createFile(blob);
    try {
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    } catch (shareErr) {
      Logger.log('Peringatan setSharing (lanjut dengan izin folder default): ' + shareErr.toString());
    }
    return file.getUrl();
  } catch (err) {
    Logger.log('Gagal menyimpan file: ' + err.toString());
    return '';
  }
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
 * Utility: Normalisasi nama bandara di BA DOC Jasa Terkait 2026 & upgrade Master Bandara dengan koordinat
 */
function normalizeDatabaseBandara() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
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
