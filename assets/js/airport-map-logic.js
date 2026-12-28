/**
 * Pure data & geospatial matching logic for Peta Bandara Indonesia
 * Shared by the browser map controller and Node.js unit tests.
 */

export const INDONESIA_MAP_CONFIG = {
  center: [-2.5489, 118.0149],
  desktopZoom: 5,
  mobileZoom: 4,
  minZoom: 4,
  maxZoom: 15,
  maxBounds: [
    [-13.0, 92.0],
    [9.0, 144.0],
  ],
};

export const INDONESIA_AIRPORTS_DICT = [
  { kode: 'CGK', nama: 'Bandar Udara Internasional Soekarno-Hatta - Tangerang', lat: -6.125556, lng: 106.655833, provinsi: 'Banten' },
  { kode: 'HLP', nama: 'Bandar Udara Halim Perdanakusuma - Jakarta', lat: -6.266611, lng: 106.891000, provinsi: 'DKI Jakarta' },
  { kode: 'SUB', nama: 'Bandar Udara Juanda - Surabaya', lat: -7.379831, lng: 112.786858, provinsi: 'Jawa Timur' },
  { kode: 'DPS', nama: 'Bandar Udara I Gusti Ngurah Rai - Denpasar', lat: -8.748169, lng: 115.167172, provinsi: 'Bali' },
  { kode: 'KNO', nama: 'Bandar Udara Kualanamu - Deli Serdang', lat: 3.642222, lng: 98.885278, provinsi: 'Sumatera Utara' },
  { kode: 'UPG', nama: 'Bandar Udara Internasional Sultan Hasanuddin - Makassar', lat: -5.061631, lng: 119.554042, provinsi: 'Sulawesi Selatan' },
  { kode: 'LOP', nama: 'Bandar Udara Zainuddin Abdul Madjid - Lombok', lat: -8.757322, lng: 116.276675, provinsi: 'Nusa Tenggara Barat' },
  { kode: 'TKG', nama: 'Bandar Udara Radin Inten II - Bandar Lampung', lat: -5.242339, lng: 105.178939, provinsi: 'Lampung' },
  { kode: 'KDI', nama: 'Bandar Udara Haluoleo - Kendari', lat: -4.081611, lng: 122.418222, provinsi: 'Sulawesi Tenggara' },
  { kode: 'MKQ', nama: 'Bandar Udara Mopah - Merauke', lat: -8.520294, lng: 140.418456, provinsi: 'Papua Selatan' },
  { kode: 'GTO', nama: 'Bandar Udara Djalaluddin - Gorontalo', lat: 0.637119, lng: 122.849856, provinsi: 'Gorontalo' },
  { kode: 'TIM', nama: 'Bandar Udara Mozes Kilangin - Timika', lat: -4.528275, lng: 136.887358, provinsi: 'Papua Tengah' },
  { kode: 'BDO', nama: 'Bandar Udara Husein Sastranegara - Bandung', lat: -6.900625, lng: 107.576294, provinsi: 'Jawa Barat' },
  { kode: 'TRK', nama: 'Bandar Udara Juwata - Tarakan', lat: 3.326694, lng: 117.565583, provinsi: 'Kalimantan Utara' },
  { kode: 'BWX', nama: 'Bandar Udara Banyuwangi - Banyuwangi', lat: -8.310278, lng: 114.340000, provinsi: 'Jawa Timur' },
  { kode: 'PLM', nama: 'Bandar Udara Sultan Mahmud Badaruddin II - Palembang', lat: -2.898289, lng: 104.699903, provinsi: 'Sumatera Selatan' },
  { kode: 'SRG', nama: 'Bandar Udara Jenderal Ahmad Yani - Semarang', lat: -6.971447, lng: 110.374122, provinsi: 'Jawa Tengah' },
  { kode: 'LBJ', nama: 'Bandar Udara Komodo - Labuan Bajo', lat: -8.486667, lng: 119.889167, provinsi: 'Nusa Tenggara Timur' },
  { kode: 'BIK', nama: 'Bandar Udara Frans Kaisiepo - Biak', lat: -1.190017, lng: 136.107997, provinsi: 'Papua' },
  { kode: 'BPN', nama: 'Bandar Udara Sultan Aji Muhammad Sulaiman Sepinggan - Balikpapan', lat: -1.268272, lng: 116.894478, provinsi: 'Kalimantan Timur' },
  { kode: 'YIA', nama: 'Bandar Udara Internasional Yogyakarta - Kulon Progo', lat: -7.905833, lng: 110.056667, provinsi: 'DI Yogyakarta' },
  { kode: 'JOG', nama: 'Bandar Udara Adisutjipto - Yogyakarta', lat: -7.788181, lng: 110.431758, provinsi: 'DI Yogyakarta' },
  { kode: 'KJT', nama: 'Bandar Udara Internasional Jawa Barat Kertajati - Majalengka', lat: -6.654444, lng: 108.156944, provinsi: 'Jawa Barat' },
  { kode: 'DHX', nama: 'Bandar Udara Dhoho - Kediri', lat: -7.741944, lng: 111.950833, provinsi: 'Jawa Timur' },
  { kode: 'PKU', nama: 'Bandar Udara Sultan Syarif Kasim II - Pekanbaru', lat: 0.460786, lng: 101.444539, provinsi: 'Riau' },
  { kode: 'PDG', nama: 'Bandar Udara Internasional Minangkabau - Padang', lat: -0.786853, lng: 100.280464, provinsi: 'Sumatera Barat' },
  { kode: 'BTH', nama: 'Bandar Udara Hang Nadim - Batam', lat: 1.121033, lng: 104.118644, provinsi: 'Kepulauan Riau' },
  { kode: 'PNK', nama: 'Bandar Udara Supadio - Pontianak', lat: -0.150711, lng: 109.403892, provinsi: 'Kalimantan Barat' },
  { kode: 'BDJ', nama: 'Bandar Udara Syamsudin Noor - Banjarmasin', lat: -3.442356, lng: 114.762553, provinsi: 'Kalimantan Selatan' },
  { kode: 'MDC', nama: 'Bandar Udara Sam Ratulangi - Manado', lat: 1.549447, lng: 124.925881, provinsi: 'Sulawesi Utara' },
  { kode: 'AMQ', nama: 'Bandar Udara Pattimura - Ambon', lat: -3.710264, lng: 128.089136, provinsi: 'Maluku' },
  { kode: 'SOQ', nama: 'Bandar Udara Domine Eduward Osok - Sorong', lat: -0.891917, lng: 131.287917, provinsi: 'Papua Barat Daya' },
  { kode: 'DJJ', nama: 'Bandar Udara Sentani - Jayapura', lat: -2.576953, lng: 140.516372, provinsi: 'Papua' },
  { kode: 'MXB', nama: 'Bandar Udara Andi Jemma - Masamba', lat: -2.556111, lng: 120.324722, provinsi: 'Sulawesi Selatan' },
  { kode: 'PGK', nama: 'Bandar Udara Depati Amir - Pangkal Pinang', lat: -2.162200, lng: 106.139400, provinsi: 'Kepulauan Bangka Belitung' },
  { kode: 'TJQ', nama: 'Bandar Udara H.A.S. Hanandjoeddin - Tanjung Pandan', lat: -2.745722, lng: 107.754889, provinsi: 'Kepulauan Bangka Belitung' },
  { kode: 'TNJ', nama: 'Bandar Udara Raja Haji Fisabilillah - Tanjung Pinang', lat: 0.922661, lng: 104.532000, provinsi: 'Kepulauan Riau' },
  { kode: 'DJB', nama: 'Bandar Udara Sultan Thaha - Jambi', lat: -1.638017, lng: 103.644383, provinsi: 'Jambi' },
  { kode: 'BKS', nama: 'Bandar Udara Fatmawati Soekarno - Bengkulu', lat: -3.863700, lng: 102.339000, provinsi: 'Bengkulu' },
  { kode: 'BTJ', nama: 'Bandar Udara Sultan Iskandar Muda - Banda Aceh', lat: 5.523522, lng: 95.420372, provinsi: 'Aceh' },
  { kode: 'SOC', nama: 'Bandar Udara Adi Soemarmo - Solo', lat: -7.516089, lng: 110.756892, provinsi: 'Jawa Tengah' },
  { kode: 'MLG', nama: 'Bandar Udara Abdul Rachman Saleh - Malang', lat: -7.926558, lng: 112.714492, provinsi: 'Jawa Timur' },
  { kode: 'KOE', nama: 'Bandar Udara El Tari - Kupang', lat: -10.171567, lng: 123.671217, provinsi: 'Nusa Tenggara Timur' },
  { kode: 'PLW', nama: 'Bandar Udara Mutiara SIS Al-Jufri - Palu', lat: -0.918542, lng: 119.909642, provinsi: 'Sulawesi Tengah' },
  { kode: 'TTE', nama: 'Bandar Udara Sultan Babullah - Ternate', lat: 0.831414, lng: 127.381017, provinsi: 'Maluku Utara' },
  { kode: 'PKY', nama: 'Bandar Udara Tjilik Riwut - Palangka Raya', lat: -2.225089, lng: 113.942653, provinsi: 'Kalimantan Tengah' },
  { kode: 'AAP', nama: 'Bandar Udara Aji Pangeran Tumenggung Pranoto - Samarinda', lat: -0.374444, lng: 117.249444, provinsi: 'Kalimantan Timur' },
  { kode: 'BEJ', nama: 'Bandar Udara Kalimarau - Berau', lat: 2.155408, lng: 117.432222, provinsi: 'Kalimantan Timur' },
  { kode: 'WMX', nama: 'Bandar Udara Wamena', lat: -4.102514, lng: 138.957453, provinsi: 'Papua Pegunungan' },
  { kode: 'NBX', nama: 'Bandar Udara Douw Aturure - Nabire', lat: -3.368183, lng: 135.496406, provinsi: 'Papua Tengah' },
  { kode: 'TMH', nama: 'Bandar Udara Tanah Merah', lat: -6.096667, lng: 140.300000, provinsi: 'Papua Selatan' },
  { kode: 'MDP', nama: 'Bandar Udara Mindiptana', lat: -5.883333, lng: 140.700000, provinsi: 'Papua Selatan' },
  { kode: 'BUU', nama: 'Bandar Udara Muara Bungo - Jambi', lat: -1.545278, lng: 102.181944, provinsi: 'Jambi' },
  { kode: 'BTO', nama: 'Bandar Udara Budiarto - Curug', lat: -6.293000, lng: 106.569800, provinsi: 'Banten' },
  { kode: 'PWX', nama: 'Bandar Udara Panua - Pohuwato', lat: 0.453611, lng: 121.854167, provinsi: 'Gorontalo' },
  { kode: 'AEG', nama: 'Bandar Udara Aek Godang - Padang Sidempuan', lat: 1.399708, lng: 99.430481, provinsi: 'Sumatera Utara' },
  { kode: 'DTB', nama: 'Bandar Udara Sisingamangaraja XII - Silangit', lat: 2.259633, lng: 98.995219, provinsi: 'Sumatera Utara' },
  { kode: 'LUW', nama: 'Bandar Udara Syukuran Aminuddin Amir - Luwuk', lat: -1.038978, lng: 122.771794, provinsi: 'Sulawesi Tengah' },
  { kode: 'MOF', nama: 'Bandar Udara Frans Seda - Maumere', lat: -8.640639, lng: 122.236889, provinsi: 'Nusa Tenggara Timur' },
  { kode: 'WGP', nama: 'Bandar Udara Umbu Mehang Kunda - Waingapu', lat: -9.669311, lng: 120.301667, provinsi: 'Nusa Tenggara Timur' },
  { kode: 'PKN', nama: 'Bandar Udara Iskandar - Pangkalan Bun', lat: -2.705200, lng: 111.673208, provinsi: 'Kalimantan Tengah' },
  { kode: 'SMQ', nama: 'Bandar Udara H. Asan - Sampit', lat: -2.499278, lng: 112.974667, provinsi: 'Kalimantan Tengah' },
  { kode: 'KTG', nama: 'Bandar Udara Rahadi Oesman - Ketapang', lat: -1.816611, lng: 109.963333, provinsi: 'Kalimantan Barat' },
  { kode: 'MKW', nama: 'Bandar Udara Rendani - Manokwari', lat: -0.891833, lng: 134.049183, provinsi: 'Papua Barat' },
  { kode: 'KNG', nama: 'Bandar Udara Utarom - Kaimana', lat: -3.644517, lng: 133.695550, provinsi: 'Papua Barat' },
  { kode: 'FKQ', nama: 'Bandar Udara Siboru - Fakfak', lat: -2.920233, lng: 132.266944, provinsi: 'Papua Barat' },
];

export function parseCoord(val) {
  if (val === null || val === undefined) return null;
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  const cleaned = String(val).trim().replace(/[−–—]/g, '-').replace(/\s+/g, '').replace(',', '.');
  if (!cleaned || !/^[+-]?\d+(\.\d+)?$/.test(cleaned)) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

export function isValidIndonesiaCoord(lat, lng) {
  const nLat = parseCoord(lat);
  const nLng = parseCoord(lng);
  if (nLat === null || nLng === null) return false;
  return nLat >= -13.5 && nLat <= 9.5 && nLng >= 91.5 && nLng <= 145.0;
}

export function getValidDocUrl(val) {
  if (!val) return '';
  const str = String(val).trim();
  if (!str || str === '-' || str.toLowerCase() === 'null' || str.toLowerCase() === 'undefined') {
    return '';
  }
  if (/^https?:\/\//i.test(str)) return str;
  if (/^(drive|docs)\.google\.com\//i.test(str)) return 'https://' + str;
  return '';
}

export function cleanBandaraDisplay(nama) {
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

export function normalizeAirportKey(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/bandar\s*udara|bandara|internasional/gi, ' ')
    .replace(/[-–—_.,()[\]]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export const MAP_MODULE_META = {
  jasaTerkait: {
    key: 'jasaTerkait',
    label: 'Jasa Terkait',
    shortLabel: 'Jasa Terkait',
    icon: 'fa-file-circle-check',
    underConstruction: false,
    description: 'Data aktif BA Verifikasi Lapangan (DOC Jasa Terkait), serta kesiapan modul BA Asistensi dan Pengawasan migrasi KBLI 52296 ke KBLI 52233.',
  },
  standarPelayanan: {
    key: 'standarPelayanan',
    label: 'Dokumen Standar Pelayanan',
    shortLabel: 'Standar Pelayanan',
    icon: 'fa-book-open',
    underConstruction: true,
    description: 'Cakupan Berita Acara Asistensi, Lembar Penerimaan, dan Amandemen Dokumen Standar Pelayanan (DSP) bandar udara sedang dalam tahap penyiapan basis data Subdit 5.',
  },
  los: {
    key: 'los',
    label: 'Level of Service',
    shortLabel: 'Level of Service',
    icon: 'fa-scale-balanced',
    underConstruction: true,
    description: 'Berita Acara Level of Service (LOS) yang mencakup kategori LOS BUBU/UPBU dan LOS BLU sedang dalam tahap pengembangan basis data Subdit 5.',
  },
  konsesi: {
    key: 'konsesi',
    label: 'Konsesi',
    shortLabel: 'Konsesi',
    icon: 'fa-handshake',
    underConstruction: true,
    description: 'Cakupan Berita Acara, Nota Rincian, dan Data Historical Konsesi pengusahaan bandar udara sedang dalam tahap penyiapan basis data Subdit 5.',
  },
};

export function extractIataFromDocumentNumber(nomorDokumen) {
  const str = String(nomorDokumen || '').trim();
  if (!str) return '';

  const patterns = [
    /DOK-([A-Z0-9]{3,4})\//i,
    /PBU-JASTER[/-]([A-Z0-9]{3,4})\//i,
    /(?:LOS-(?:BUBU|UPBU|TARIF|BLU)|BA\.LOS|BA\.BLU)[/-]([A-Z0-9]{3,4})\//i,
    /(?:DSP|KONSESI)[/-]([A-Z0-9]{3,4})\//i,
    /[\(\[]([A-Z]{3})[\)\]]/,
  ];

  for (const regex of patterns) {
    const match = str.match(regex);
    if (match && match[1]) {
      return match[1].trim().toUpperCase();
    }
  }
  return '';
}

export function extractIataFromNomorBA(nomorBA) {
  return extractIataFromDocumentNumber(nomorBA);
}

export function buildMergedMasterCatalog(dynamicAirports = []) {
  const byCode = new Map();

  INDONESIA_AIRPORTS_DICT.forEach((item) => {
    byCode.set(item.kode, { ...item, pengelola: item.pengelola || '' });
  });

  (dynamicAirports || []).forEach((raw) => {
    if (!raw) return;
    const kode = String(raw.kodeIata || raw.kode || '').trim().toUpperCase();
    const rawNama = String(raw.namaBandara || raw.nama || '').trim();
    if (!kode && !rawNama) return;
    const lat = parseCoord(raw.latitude !== undefined ? raw.latitude : raw.lat);
    const lng = parseCoord(raw.longitude !== undefined ? raw.longitude : raw.lng);
    const nama = cleanBandaraDisplay(rawNama) || (kode ? `Bandar Udara ${kode}` : 'Tanpa Nama Bandara');
    const provinsi = String(raw.provinsi || raw.wilayah || '').trim();
    const pengelola = String(raw.pengelola || raw.penyelenggara || '').trim();
    const mapKey = kode || normalizeAirportKey(nama);
    if (!mapKey) return;

    if (kode && byCode.has(kode)) {
      const existing = byCode.get(kode);
      byCode.set(kode, {
        kode,
        nama: rawNama ? nama : existing.nama,
        lat: lat !== null ? lat : existing.lat,
        lng: lng !== null ? lng : existing.lng,
        provinsi: provinsi || existing.provinsi || '',
        pengelola: pengelola || existing.pengelola || '',
      });
    } else {
      byCode.set(mapKey, {
        kode,
        nama,
        lat,
        lng,
        provinsi,
        pengelola,
      });
    }
  });

  return Array.from(byCode.values());
}

/**
 * Fungsi pencocokan bandara reusable untuk seluruh modul Subdit 5
 * (Dokumen Standar Pelayanan, BA LoS Tarif, BA LoS BLU, dan BA Jasa Terkait).
 */
export function resolveAirportKey(nomorDokumen, namaBandara, masterCatalog = INDONESIA_AIRPORTS_DICT) {
  const catalog = Array.isArray(masterCatalog) && masterCatalog.length > 0 ? masterCatalog : INDONESIA_AIRPORTS_DICT;
  const rawNomor = String(nomorDokumen || '').trim();
  const rawBandara = String(namaBandara || '').trim();
  const extractedCode =
    extractIataFromDocumentNumber(rawNomor) ||
    extractIataFromDocumentNumber(rawBandara);

  // 1. Prioritas utama: kecocokan kode IATA dari Nomor Dokumen / Nomor BA
  if (extractedCode) {
    const byCode = catalog.find((a) => a.kode === extractedCode);
    if (byCode) {
      return {
        key: byCode.kode,
        kode: byCode.kode,
        nama: byCode.nama,
        lat: byCode.lat,
        lng: byCode.lng,
        provinsi: byCode.provinsi || '',
        pengelola: byCode.pengelola || '',
        matchedBy: 'iata',
      };
    }
  }

  // 2. Fallback: kecocokan nama bandara (case-insensitive, abaikan tanda hubung & spasi)
  const normRowName = normalizeAirportKey(rawBandara);
  if (normRowName) {
    let bestMatch = null;
    for (const airport of catalog) {
      const normRef = normalizeAirportKey(airport.nama);
      if (!normRef) continue;
      if (normRef === normRowName) {
        bestMatch = airport;
        break;
      }
      if (!bestMatch && normRowName.length >= 4 && (normRef.includes(normRowName) || normRowName.includes(normRef))) {
        bestMatch = airport;
      }
    }
    if (bestMatch) {
      return {
        key: bestMatch.kode || normalizeAirportKey(bestMatch.nama),
        kode: bestMatch.kode || '',
        nama: bestMatch.nama,
        lat: bestMatch.lat,
        lng: bestMatch.lng,
        provinsi: bestMatch.provinsi || '',
        pengelola: bestMatch.pengelola || '',
        matchedBy: 'name',
      };
    }
  }

  const fallbackName = rawBandara
    ? cleanBandaraDisplay(rawBandara)
    : extractedCode
      ? `Bandar Udara ${extractedCode}`
      : 'Tanpa Nama Bandara';

  return {
    key: extractedCode || normalizeAirportKey(fallbackName) || fallbackName,
    kode: extractedCode || '',
    nama: fallbackName,
    lat: null,
    lng: null,
    provinsi: '',
    matchedBy: 'unmapped',
  };
}

export function resolveAirportForBARow(row, masterCatalog) {
  return resolveAirportKey(row ? row[2] : '', row ? row[4] : '', masterCatalog);
}

function createEmptyBucket(resolved, hasCoords, groupKey) {
  return {
    key: groupKey,
    kode: resolved.kode || '',
    nama: resolved.nama,
    lat: hasCoords ? parseCoord(resolved.lat) : null,
    lng: hasCoords ? parseCoord(resolved.lng) : null,
    provinsi: resolved.provinsi || '',
    pengelola: resolved.pengelola || '',
    totalBA: 0,
    lengkapBA: 0,
    pendingBA: 0,
    ptMap: new Map(),
    modules: {
      jasaTerkait: [],
      standarPelayanan: [],
      los: [],
      konsesi: [],
    },
  };
}

function normalizeLosSubType(raw) {
  const val = String(raw?.subType || raw?.kategori || raw?.jenis || '').toLowerCase();
  if (val.includes('blu')) return 'blu';
  return 'bubu-upbu';
}

function normalizeGenericModuleItem(raw, moduleKey, resolved, forcedSubType = '') {
  if (!raw || typeof raw !== 'object') return null;
  const nomor = String(raw.nomorDokumen || raw.nomor || raw.nomorBA || '-').trim();
  const tanggal = raw.tanggal || raw.tanggalPenerimaan || '';
  const judul = String(raw.judul || raw.perihal || raw.keterangan || raw.namaPT || '').trim();
  const fileUrl = getValidDocUrl(raw.fileUrl || raw.dokumen || raw.url || '');
  const status = raw.status || (fileUrl ? 'lengkap' : 'pending');
  const subType = moduleKey === 'los'
    ? (forcedSubType || normalizeLosSubType(raw))
    : String(raw.subType || raw.subModul || '').trim();
  return {
    moduleKey,
    subType,
    nomorDokumen: nomor,
    tanggal,
    judul,
    status,
    fileUrl,
    lokasiBandara: raw.lokasiBandara ? cleanBandaraDisplay(raw.lokasiBandara) : resolved.nama,
    picList: String(raw.picList || raw.pic || '').trim(),
  };
}

/**
 * Membangun objek profil terpadu airportProfiles[kodeIATA] untuk 4 domain peta Subdit 5:
 * Jasa Terkait, Dokumen Standar Pelayanan (DSP), Level of Service (LOS BUBU/UPBU & LOS BLU), dan Konsesi.
 * SS BUBU secara eksplisit diabaikan dari cakupan peta bandara.
 */
export function buildAirportProfiles(moduleData = {}, masterAirports = [], options = {}) {
  const {
    statusFilter = 'all',
    showEmptyAirports = false,
  } = options;

  const catalog = buildMergedMasterCatalog(masterAirports);
  const mappedGroups = new Map();
  const unmappedGroups = new Map();

  const ensureBucket = (resolved) => {
    const hasCoords = isValidIndonesiaCoord(resolved.lat, resolved.lng);
    const groupKey = resolved.kode || resolved.key || normalizeAirportKey(resolved.nama) || resolved.nama;
    const targetMap = hasCoords ? mappedGroups : unmappedGroups;
    if (!targetMap.has(groupKey)) {
      targetMap.set(groupKey, createEmptyBucket(resolved, hasCoords, groupKey));
    }
    return targetMap.get(groupKey);
  };

  // 1. Domain aktif: Jasa Terkait (BA Verifikasi Lapangan)
  const baRows = Array.isArray(moduleData.jasaTerkait) ? moduleData.jasaTerkait : [];
  baRows.forEach((row) => {
    const isArr = Array.isArray(row);
    const rawNomorBA = String(isArr ? (row[2] || '') : (row?.nomorBA || '')).trim();
    const rawPT = String(isArr ? (row[3] || '') : (row?.namaPT || '')).trim();
    const rawBandara = String(isArr ? (row[4] || '') : (row?.lokasiBandara || '')).trim();
    if (!rawNomorBA && !rawPT && !rawBandara) return;

    const rawUrl = isArr ? row[5] : row?.fileUrl;
    const fileUrl = getValidDocUrl(rawUrl);
    const isLengkap = Boolean(fileUrl);
    const rowStatus = isLengkap ? 'lengkap' : 'pending';

    if (statusFilter === 'lengkap' && rowStatus !== 'lengkap') return;
    if (statusFilter === 'pending' && rowStatus !== 'pending') return;

    const resolved = resolveAirportKey(rawNomorBA, rawBandara, catalog);
    const bucket = ensureBucket(resolved);

    bucket.totalBA += 1;
    if (isLengkap) bucket.lengkapBA += 1;
    else bucket.pendingBA += 1;

    const ptName = rawPT || 'Tanpa Nama PT';
    const item = {
      noUrut: isArr ? row[0] : row?.noUrut,
      tanggal: isArr ? row[1] : row?.tanggal,
      nomorBA: rawNomorBA || '-',
      namaPT: ptName,
      lokasiBandara: rawBandara ? cleanBandaraDisplay(rawBandara) : resolved.nama,
      fileUrl: isLengkap ? fileUrl : '',
      picList: String(isArr ? (row[6] || '') : (row?.picList || '')).trim(),
      rowNumber: isArr ? (row[7] || null) : (row?.rowNumber || null),
      status: rowStatus,
      subModul: 'Berita Acara Verifikasi Lapangan',
    };

    bucket.modules.jasaTerkait.push(item);

    if (!bucket.ptMap.has(ptName)) {
      bucket.ptMap.set(ptName, []);
    }
    bucket.ptMap.get(ptName).push(item);
  });

  // 2. Domain siap-data: DSP, LOS (gabungan LOS BUBU/UPBU & LOS BLU), Konsesi (SS BUBU diabaikan!)
  const pushGenericList = (list, targetModKey, forcedSubType = '') => {
    (Array.isArray(list) ? list : []).forEach((raw) => {
      if (!raw) return;
      const nomor = String(raw.nomorDokumen || raw.nomor || raw.nomorBA || '').trim();
      const namaBandara = String(raw.lokasiBandara || raw.bandara || raw.namaBandara || raw.kode || '').trim();
      if (!nomor && !namaBandara) return;

      const resolved = resolveAirportKey(nomor, namaBandara, catalog);
      const normalized = normalizeGenericModuleItem(raw, targetModKey, resolved, forcedSubType);
      if (!normalized) return;

      if (statusFilter === 'lengkap' && normalized.status !== 'lengkap') return;
      if (statusFilter === 'pending' && normalized.status === 'lengkap') return;

      const bucket = ensureBucket(resolved);
      bucket.modules[targetModKey].push(normalized);
    });
  };

  pushGenericList(moduleData.standarPelayanan, 'standarPelayanan');
  pushGenericList(moduleData.los, 'los');
  // Kompatibilitas input terpisah jika ada
  pushGenericList(moduleData.losBubuUpbu || moduleData.losTarif, 'los', 'bubu-upbu');
  pushGenericList(moduleData.losBlu, 'los', 'blu');
  pushGenericList(moduleData.konsesi, 'konsesi');

  // 3. Tampilkan bandara master yang belum memiliki catatan jika diminta
  if (showEmptyAirports && statusFilter === 'all') {
    catalog.forEach((airport) => {
      if (!isValidIndonesiaCoord(airport.lat, airport.lng)) return;
      if (!mappedGroups.has(airport.kode)) {
        mappedGroups.set(airport.kode, createEmptyBucket(airport, true, airport.kode));
      }
    });
  }

  const serialize = (bucket) => {
    const daftarPT = Array.from(bucket.ptMap.entries())
      .map(([namaPT, riwayatBA]) => ({
        namaPT,
        jumlahBA: riwayatBA.length,
        lengkapCount: riwayatBA.filter((b) => b.status === 'lengkap').length,
        pendingCount: riwayatBA.filter((b) => b.status !== 'lengkap').length,
        riwayatBA: [...riwayatBA].sort((a, b) => (parseInt(b.noUrut, 10) || 0) - (parseInt(a.noUrut, 10) || 0)),
      }))
      .sort((a, b) => {
        const aBlank = a.namaPT === 'Tanpa Nama PT' ? 1 : 0;
        const bBlank = b.namaPT === 'Tanpa Nama PT' ? 1 : 0;
        if (aBlank !== bBlank) return aBlank - bBlank;
        return b.jumlahBA - a.jumlahBA || a.namaPT.localeCompare(b.namaPT, 'id');
      });

    const losBubuUpbuCount = bucket.modules.los.filter((x) => x.subType !== 'blu').length;
    const losBluCount = bucket.modules.los.filter((x) => x.subType === 'blu').length;

    const moduleCounts = {
      jasaTerkait: bucket.modules.jasaTerkait.length,
      standarPelayanan: bucket.modules.standarPelayanan.length,
      los: bucket.modules.los.length,
      losBubuUpbu: losBubuUpbuCount,
      losBlu: losBluCount,
      konsesi: bucket.modules.konsesi.length,
    };

    const totalDocuments =
      moduleCounts.jasaTerkait +
      moduleCounts.standarPelayanan +
      moduleCounts.los +
      moduleCounts.konsesi;

    const otherDocs = [
      ...bucket.modules.standarPelayanan,
      ...bucket.modules.los,
      ...bucket.modules.konsesi,
    ];
    const otherPending = otherDocs.filter((it) => it.status !== 'lengkap').length;
    const totalPendingAll = bucket.pendingBA + otherPending;

    let markerStatus = 'empty';
    if (totalDocuments > 0) {
      markerStatus = totalPendingAll === 0 ? 'lengkap' : 'pending';
    }

    const markerLabel = bucket.kode || String(bucket.nama || 'BND').replace(/[^A-Z]/gi, '').slice(0, 3).toUpperCase() || 'BND';

    return {
      key: bucket.key,
      kode: bucket.kode,
      markerLabel,
      nama: bucket.nama,
      lat: bucket.lat,
      lng: bucket.lng,
      provinsi: bucket.provinsi,
      pengelola: bucket.pengelola || '',
      modules: {
        jasaTerkait: bucket.modules.jasaTerkait,
        standarPelayanan: bucket.modules.standarPelayanan,
        los: bucket.modules.los,
        konsesi: bucket.modules.konsesi,
      },
      moduleCounts,
      totalDocuments,
      totalPT: daftarPT.length,
      totalBA: bucket.totalBA,
      lengkapBA: bucket.lengkapBA,
      pendingBA: bucket.pendingBA,
      totalPendingAll,
      markerStatus,
      daftarPT,
    };
  };

  const mappedAirports = Array.from(mappedGroups.values())
    .map(serialize)
    .sort(
      (a, b) =>
        b.totalDocuments - a.totalDocuments ||
        b.totalPT - a.totalPT ||
        b.totalBA - a.totalBA ||
        a.nama.localeCompare(b.nama, 'id')
    );

  const unmappedAirports = Array.from(unmappedGroups.values())
    .map(serialize)
    .sort((a, b) => b.totalBA - a.totalBA || a.nama.localeCompare(b.nama, 'id'));

  const airportProfiles = {};
  mappedAirports.forEach((p) => {
    airportProfiles[p.kode || p.key] = p;
  });

  const activeMappedWithData = mappedAirports.filter((a) => a.totalDocuments > 0);
  const uniquePTSet = new Set();
  let totalBAMapped = 0;
  activeMappedWithData.forEach((a) => {
    totalBAMapped += a.totalBA;
    a.daftarPT.forEach((pt) => uniquePTSet.add(pt.namaPT));
  });

  return {
    airportProfiles,
    mappedAirports,
    unmappedAirports,
    summary: {
      airportsWithBACount: activeMappedWithData.length,
      totalMarkersCount: mappedAirports.length,
      uniquePTCount: uniquePTSet.size,
      totalBACount: totalBAMapped,
      unmappedCount: unmappedAirports.length,
      moduleTotals: {
        jasaTerkait: mappedAirports.reduce((acc, a) => acc + a.moduleCounts.jasaTerkait, 0),
        standarPelayanan: mappedAirports.reduce((acc, a) => acc + a.moduleCounts.standarPelayanan, 0),
        los: mappedAirports.reduce((acc, a) => acc + a.moduleCounts.los, 0),
        konsesi: mappedAirports.reduce((acc, a) => acc + a.moduleCounts.konsesi, 0),
      },
    },
  };
}

export function aggregateBAToAirports(baRows = [], masterAirports = [], options = {}) {
  const extraModules = options.extraModules || {};
  return buildAirportProfiles(
    {
      jasaTerkait: baRows || [],
      standarPelayanan: extraModules.standarPelayanan || [],
      los: extraModules.los || [],
      losBubuUpbu: extraModules.losBubuUpbu || extraModules.losTarif || [],
      losBlu: extraModules.losBlu || [],
      konsesi: extraModules.konsesi || [],
    },
    masterAirports,
    options
  );
}

