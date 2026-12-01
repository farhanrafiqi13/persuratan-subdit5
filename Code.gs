/**
 * Google Apps Script Backend — Portal Persuratan & BA Subdit 5 (2026)
 * Subdirektorat Sistem Penyelenggaraan dan Pengusahaan Bandar Udara
 * Direktorat Bandar Udara, Direktorat Jenderal Perhubungan Udara, Kementerian Perhubungan RI
 */

const SHEET_SURAT_KELUAR = 'Surat Keluar 2026';
const SHEET_BA_JASA = 'BA DOC Jasa Terkait 2026';
const SHEET_MASTER_BANDARA = 'Master Bandara';

// ID Folder Google Drive (Disesuaikan dengan folder Drive dinas Anda)
const PARENT_FOLDER_ND_ID = '1r8nIEbTO02s6z0Vho2Hdqjg0GOXe5cEV';
const PARENT_FOLDER_SURAT_ID = '1r8nIEbTO02s6z0Vho2Hdqjg0GOXe5cEV';
const PARENT_FOLDER_BA_ID = '16Lzah4zdj-Lsd5col1xEeR_SkUT_kAWk';

const MASTER_BANDARA_BAKU = [
  ["SUB", "Bandar Udara Juanda - Surabaya"],
  ["TKG", "Bandar Udara Radin Inten II - Bandar Lampung"],
  ["KDI", "Bandar Udara Haluoleo - Kendari"],
  ["MKQ", "Bandar Udara Mopah - Merauke"],
  ["LOP", "Bandar Udara Zainuddin Abdul Madjid - Lombok"],
  ["DPS", "Bandar Udara I Gusti Ngurah Rai - Denpasar"],
  ["CGK", "Bandar Udara Internasional Soekarno-Hatta - Tangerang"],
  ["HLP", "Bandar Udara Halim Perdanakusuma - Jakarta"],
  ["GTO", "Bandar Udara Djalaluddin - Gorontalo"],
  ["TIM", "Bandar Udara Mozes Kilangin - Timika"],
  ["BDO", "Bandar Udara Husein Sastranegara - Bandung"],
  ["TRK", "Bandar Udara Juwata - Tarakan"],
  ["BWX", "Bandar Udara Banyuwangi - Banyuwangi"],
  ["PLM", "Bandar Udara Sultan Mahmud Badaruddin II - Palembang"],
  ["SRG", "Bandar Udara Jenderal Ahmad Yani - Semarang"],
  ["LBJ", "Bandar Udara Komodo - Labuan Bajo"],
  ["UPG", "Bandar Udara Internasional Sultan Hasanuddin - Makassar"],
  ["KNO", "Bandar Udara Kualanamu - Deli Serdang"],
  ["BIK", "Bandar Udara Frans Kaisiepo - Biak"]
];

/**
 * Inisialisasi Sheet Master Bandara jika belum tersedia
 */
function getOrCreateMasterBandaraSheet(ss) {
  let sheet = ss.getSheetByName(SHEET_MASTER_BANDARA);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_MASTER_BANDARA);
    const headers = ['Kode IATA', 'Nama Bandara'];
    sheet.appendRow(headers);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
    MASTER_BANDARA_BAKU.forEach(row => sheet.appendRow(row));
  }
  return sheet;
}

/**
 * Normalisasi dan pembersihan nama bandara agar bersih dari kode IATA dan tanda kurung
 */
function cleanNamaBandara(nama) {
  if (!nama) return '';
  let str = String(nama).trim();
  str = str.replace(/\s*[\(\[][A-Z0-9]{3,4}[\)\]]\s*/gi, " ").trim();
  str = str.replace(/^[A-Z0-9]{3,4}\s*[-–:]\s*/i, "").trim();

  if (!str.toLowerCase().startsWith("bandar udara") && !str.toLowerCase().startsWith("bandara")) {
    str = "Bandar Udara " + str;
  } else if (str.toLowerCase().startsWith("bandara ")) {
    str = str.replace(/^bandara\s+/i, "Bandar Udara ");
  }
  return str.trim();
}

/**
 * Format Nomor Berita Acara resmi kedinasan
 * Contoh: 064/BA.SS/DOK-TKG/XI/2026
 */
function formatNomorBA(noUrut, kodeBandara, dateInput) {
  const d = dateInput ? new Date(dateInput) : new Date();
  const roman = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];
  const bulanRomawi = roman[d.getMonth()] || "I";
  const tahun = d.getFullYear() || new Date().getFullYear();
  const noPad = String(noUrut).padStart(3, '0');
  const kode = String(kodeBandara || 'SUB').trim().toUpperCase();
  return `${noPad}/BA.SS/DOK-${kode}/${bulanRomawi}/${tahun}`;
}

/**
 * Menambahkan bandara baru ke Master Bandara bila belum terdaftar
 */
function registerBandaraIfNew(ss, kodeBandara, namaBandara) {
  if (!kodeBandara) return;
  const kodeClean = String(kodeBandara).trim().toUpperCase();
  const namaClean = cleanNamaBandara(namaBandara || kodeClean);

  const sheet = getOrCreateMasterBandaraSheet(ss);
  const data = sheet.getDataRange().getValues();
  
  let exists = false;
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0]).trim().toUpperCase() === kodeClean) {
      exists = true;
      break;
    }
  }

  if (!exists) {
    sheet.appendRow([kodeClean, namaClean]);
  }
}

/**
 * Endpoint GET: Mengambil data persuratan, BA, dan Master Bandara
 */
function doGet(e) {
  const action = e.parameter.action;
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  try {
    if (action === 'getSuratKeluar') {
      const sheet = ss.getSheetByName(SHEET_SURAT_KELUAR);
      if (!sheet) {
        return ContentService.createTextOutput(JSON.stringify({ status: 'success', data: [] }))
          .setMimeType(ContentService.MimeType.JSON);
      }
      const data = sheet.getDataRange().getValues();
      const rows = data.length > 1 ? data.slice(1) : [];
      return ContentService.createTextOutput(JSON.stringify({ status: 'success', data: rows }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    if (action === 'getBAJasaTerkait') {
      const sheet = ss.getSheetByName(SHEET_BA_JASA);
      if (!sheet) {
        return ContentService.createTextOutput(JSON.stringify({ status: 'success', data: [] }))
          .setMimeType(ContentService.MimeType.JSON);
      }
      const data = sheet.getDataRange().getValues();
      const rows = data.length > 1 ? data.slice(1) : [];
      return ContentService.createTextOutput(JSON.stringify({ status: 'success', data: rows }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    if (action === 'getBandara') {
      const sheet = getOrCreateMasterBandaraSheet(ss);
      const data = sheet.getDataRange().getValues();
      const rows = data.length > 1 ? data.slice(1) : [];
      return ContentService.createTextOutput(JSON.stringify({ status: 'success', data: rows }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    return ContentService.createTextOutput(JSON.stringify({ status: 'error', message: 'Aksi GET tidak valid' }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ status: 'error', message: err.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

/**
 * Endpoint POST: Menangani mutasi data dan unggahan berkas Base64
 */
function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(30000); // Batas tunggu concurrency 30 detik
    const payload = JSON.parse(e.postData.contents);
    const action = payload.action;
    const ss = SpreadsheetApp.getActiveSpreadsheet();

    // 1. Tambah Surat Keluar
    if (action === 'addSuratKeluar') {
      const sheet = ss.getSheetByName(SHEET_SURAT_KELUAR);
      const lastRow = sheet.getLastRow();
      const noUrut = lastRow; // Asumsi header pada baris 1
      const tahun = new Date().getFullYear();
      const nomorSurat = `ND.${noUrut}/DBU.5/${tahun}`;

      let linkND = '';
      let linkSurat = '';

      if (payload.fileNotaKasubdit) {
        linkND = saveBase64File(payload.fileNotaKasubdit, PARENT_FOLDER_ND_ID, `ND_${noUrut}_${payload.konseptor}.pdf`);
      }
      if (payload.fileSuratDirektur) {
        linkSurat = saveBase64File(payload.fileSuratDirektur, PARENT_FOLDER_SURAT_ID, `Surat_${noUrut}_${payload.konseptor}.pdf`);
      }

      sheet.appendRow([
        noUrut,
        payload.tanggal,
        nomorSurat,
        payload.konseptor,
        payload.perihal,
        payload.tujuan || 'Direktur Bandar Udara',
        payload.keterangan || '-',
        linkND,
        linkSurat
      ]);

      return ContentService.createTextOutput(JSON.stringify({
        status: 'success',
        message: 'Surat Keluar berhasil disimpan.',
        nomorSurat: nomorSurat
      })).setMimeType(ContentService.MimeType.JSON);
    }

    // 2. Pembaruan Surat Keluar (Upload Susulan)
    if (action === 'updateSuratKeluar') {
      const sheet = ss.getSheetByName(SHEET_SURAT_KELUAR);
      const data = sheet.getDataRange().getValues();
      let targetRowIndex = -1;

      for (let i = 1; i < data.length; i++) {
        if (String(data[i][0]) === String(payload.noUrut) || String(data[i][2]) === String(payload.nomorSurat)) {
          targetRowIndex = i + 1;
          break;
        }
      }

      if (targetRowIndex === -1) {
        return ContentService.createTextOutput(JSON.stringify({ status: 'error', message: 'Surat tidak ditemukan.' }))
          .setMimeType(ContentService.MimeType.JSON);
      }

      if (payload.fileNotaKasubdit) {
        const linkND = saveBase64File(payload.fileNotaKasubdit, PARENT_FOLDER_ND_ID, `ND_${payload.noUrut}_update.pdf`);
        sheet.getRange(targetRowIndex, 8).setValue(linkND);
      }
      if (payload.fileSuratDirektur) {
        const linkSurat = saveBase64File(payload.fileSuratDirektur, PARENT_FOLDER_SURAT_ID, `Surat_${payload.noUrut}_update.pdf`);
        sheet.getRange(targetRowIndex, 9).setValue(linkSurat);
      }

      return ContentService.createTextOutput(JSON.stringify({
        status: 'success',
        message: 'Dokumen surat berhasil diperbarui.',
        nomorSurat: payload.nomorSurat
      })).setMimeType(ContentService.MimeType.JSON);
    }

    // 3. Tambah Berita Acara (BA DOC Jasa Terkait)
    if (action === 'addBAJasaTerkait') {
      const sheet = ss.getSheetByName(SHEET_BA_JASA);
      const lastRow = sheet.getLastRow();
      const noUrut = lastRow;
      
      const kodeBandara = String(payload.kodeBandara || 'SUB').trim().toUpperCase();
      const lokasiBandara = cleanNamaBandara(payload.lokasiBandara || kodeBandara);

      // Otomatis daftarkan bandara baru bila flag isManualBandara aktif
      if (payload.isManualBandara) {
        registerBandaraIfNew(ss, kodeBandara, payload.namaBandaraBaru || lokasiBandara);
      }

      // Format Nomor BA otomatis kedinasan: [NO_URUT]/BA.SS/DOK-[KODE_IATA]/[BULAN_ROMAWI]/[TAHUN]
      const nomorBA = formatNomorBA(noUrut, kodeBandara, payload.tanggal);

      let linkBA = '';
      if (payload.fileBA) {
        linkBA = saveBase64File(payload.fileBA, PARENT_FOLDER_BA_ID, `BA_${noUrut}_${kodeBandara}_${payload.namaPT}.pdf`);
      }

      sheet.appendRow([
        noUrut,
        payload.tanggal,
        nomorBA,
        payload.namaPT,
        lokasiBandara,
        linkBA,
        formatPicList(payload.picList)
      ]);

      return ContentService.createTextOutput(JSON.stringify({
        status: 'success',
        message: 'Berita Acara berhasil disimpan.',
        nomorBA: nomorBA
      })).setMimeType(ContentService.MimeType.JSON);
    }

    // 4. Pembaruan Berita Acara (Update Data & Upload Susulan)
    if (action === 'updateBAJasaTerkait') {
      const sheet = ss.getSheetByName(SHEET_BA_JASA);
      const data = sheet.getDataRange().getValues();
      let targetRowIndex = -1;

      for (let i = 1; i < data.length; i++) {
        if (String(data[i][0]) === String(payload.noUrut) || String(data[i][2]) === String(payload.nomorBA)) {
          targetRowIndex = i + 1;
          break;
        }
      }

      if (targetRowIndex === -1) {
        return ContentService.createTextOutput(JSON.stringify({ status: 'error', message: 'Data Berita Acara tidak ditemukan.' }))
          .setMimeType(ContentService.MimeType.JSON);
      }

      const kodeBandara = String(payload.kodeBandara || '').trim().toUpperCase();
      const lokasiBandara = payload.lokasiBandara ? cleanNamaBandara(payload.lokasiBandara) : '';

      if (payload.isManualBandara && kodeBandara) {
        registerBandaraIfNew(ss, kodeBandara, payload.namaBandaraBaru || lokasiBandara);
      }

      if (payload.namaPT) sheet.getRange(targetRowIndex, 4).setValue(payload.namaPT);
      if (lokasiBandara) sheet.getRange(targetRowIndex, 5).setValue(lokasiBandara);
      if (payload.picList) sheet.getRange(targetRowIndex, 7).setValue(formatPicList(payload.picList));
      if (payload.updatedNomorBA) sheet.getRange(targetRowIndex, 3).setValue(payload.updatedNomorBA);

      if (payload.fileBA) {
        const linkBA = saveBase64File(payload.fileBA, PARENT_FOLDER_BA_ID, `BA_${payload.noUrut}_update.pdf`);
        sheet.getRange(targetRowIndex, 6).setValue(linkBA);
      }

      return ContentService.createTextOutput(JSON.stringify({
        status: 'success',
        message: 'Data Berita Acara berhasil diperbarui.',
        nomorBA: payload.nomorBA
      })).setMimeType(ContentService.MimeType.JSON);
    }

    return ContentService.createTextOutput(JSON.stringify({ status: 'error', message: 'Aksi POST tidak dikenali.' }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ status: 'error', message: err.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
  } finally {
    lock.releaseLock();
  }
}

/**
 * Utilitas untuk menyimpan berkas Base64 ke folder Drive dan mengembalikan URL publik
 */
function saveBase64File(base64Data, parentFolderId, fileName) {
  try {
    const splitData = base64Data.split(',');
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
 * Utilitas untuk membersihkan dan menomori ulang Tim PIC vertikal (\n)
 */
function formatPicList(raw) {
  if (!raw) return '';
  const str = String(raw).trim();
  if (!str) return '';
  let lines = [];
  if (str.includes('\n')) {
    lines = str.split('\n').map(l => l.replace(/^\d+[\.\)]\s*/, '').trim()).filter(Boolean);
  } else {
    const parts = str.split(/(?=\b\d+[\.\)]\s*)/g).map(l => l.replace(/^\d+[\.\)]\s*/, '').trim()).filter(Boolean);
    lines = parts.length > 0 ? parts : [str];
  }
  return lines.map((name, idx) => `${idx + 1}. ${name}`).join('\n');
}

/**
 * Utility: Normalisasi data nama bandara lama agar bersih dari kode IATA
 * dan mengikuti format "Bandar Udara [Nama] - [Kota]"
 */
function normalizeDatabaseBandara() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const masterSheet = getOrCreateMasterBandaraSheet(ss);
  
  // Map master untuk pencarian cepat
  const iataMap = new Map();
  MASTER_BANDARA_BAKU.forEach(([kode, nama]) => iataMap.set(kode, nama));

  // Tulis ulang masterDataBaku ke Master Bandara agar sinkron
  masterSheet.clearContents();
  masterSheet.appendRow(['Kode IATA', 'Nama Bandara']);
  masterSheet.getRange(1, 1, 1, 2).setFontWeight('bold');
  MASTER_BANDARA_BAKU.forEach(row => masterSheet.appendRow(row));

  // Bersihkan Kolom E pada Tab 'BA DOC Jasa Terkait 2026'
  const baSheet = ss.getSheetByName(SHEET_BA_JASA);
  if (baSheet) {
    const lastRow = baSheet.getLastRow();
    let startRow = 2;
    for (let r = 1; r <= Math.min(5, lastRow); r++) {
      const val = baSheet.getRange(r, 1).getValue();
      if (!isNaN(val) && val !== '' && Number(val) >= 1) {
        startRow = r;
        break;
      }
    }

    const numRows = lastRow - startRow + 1;
    if (numRows > 0) {
      const range = baSheet.getRange(startRow, 1, numRows, 7);
      const values = range.getValues();

      for (let i = 0; i < values.length; i++) {
        const noBA = String(values[i][2]);
        let namaBandara = String(values[i][4]);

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
}

