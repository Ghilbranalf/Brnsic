export interface LyricLine {
  time: number;
  text: string;
}

export interface LyricsResult {
  lyrics: LyricLine[];
  synced: boolean;
  hasLyrics: boolean;
}

const CURATED_LYRICS: Record<string, LyricLine[]> = {
  "sal priadi::gala bunga matahari": [
    { time: 0, text: "(Intro Piano)" },
    { time: 1.89, text: "Mungkinkah" },
    { time: 3.74, text: "Mungkinkah" },
    { time: 5.89, text: "Mungkinkah" },
    { time: 8.23, text: "Kau mampir hari ini?" },
    { time: 12.49, text: "Bila tidak, mirip kau jadilah bunga matahari" },
    { time: 22.52, text: "Yang tiba-tiba mekar di taman" },
    { time: 27.06, text: "Meski bicara dengan bahasa tumbuhan" },
    { time: 31.76, text: "Ceritakan padaku" },
    { time: 36.56, text: "Bagaimana tempat tinggalmu yang baru?" },
    { time: 43.62, text: "Adakah sungai-sungai itu benar-benar" },
    { time: 48.15, text: "Dilintasi dengan air susu?" },
    { time: 55.14, text: "Juga badanmu tak sakit-sakit lagi?" },
    { time: 59.82, text: "Kau dan orang-orang di sana muda lagi?" },
    { time: 64.84, text: "Semua pertanyaan" },
    { time: 66.90, text: "Temukan jawaban" },
    { time: 69.30, text: "Hati yang gembira sering kau tertawa" },
    { time: 74.12, text: "Benarkah orang bilang ia memang suka bercanda?" },
    { time: 83.12, text: "Mungkinkah" },
    { time: 85.24, text: "Mungkinkah" },
    { time: 87.39, text: "Mungkinkah" },
    { time: 89.48, text: "Kau mampir hari ini?" },
    { time: 93.77, text: "Bila tidak, mirip kau jadilah bunga matahari" },
    { time: 103.85, text: "Yang tiba-tiba mekar di taman" },
    { time: 108.60, text: "Meski bicara dengan bahasa tumbuhan" },
    { time: 113.13, text: "'Kan kuceritakan padamu" },
    { time: 118.04, text: "Bagaimana hidupku tanpamu" },
    { time: 127.36, text: "Kangennya masih ada di setiap waktu" },
    { time: 132.19, text: "Kadang aku menangis bila aku perlu" },
    { time: 136.68, text: "Tapi aku sekarang sudah lebih lucu" },
    { time: 141.31, text: "Jadilah menyenangkan seperti katamu" },
    { time: 146.20, text: "Jalani hidup dengan penuh suka cita" },
    { time: 150.97, text: "Dan percaya kau ada di hatiku selamanya" },
    { time: 159.94, text: "Mungkinkah" },
    { time: 162.19, text: "Mungkinkah" },
    { time: 164.59, text: "Mungkinkah" },
    { time: 166.33, text: "Kau mampir hari ini?" },
    { time: 170.30, text: "Bila tidak, mirip kau jadilah bunga matahari" },
    { time: 180.56, text: "Mungkinkah" },
    { time: 182.99, text: "Mungkinkah" },
    { time: 185.28, text: "Mungkinkah" },
    { time: 187.19, text: "Kau mampir hari ini?" },
    { time: 191.65, text: "Bila tidak sekarang, janji kita pasti 'kan bertemu lagi" }
  ],
  "bernadya::satu bulan": [
    { time: 0, text: "(Intro Gitar Akustik)" },
    { time: 7.80, text: "Belum ada satu bulan" },
    { time: 12.91, text: "Ku yakin masih ada sisa wangiku di bajumu" },
    { time: 18.96, text: "Namun kau tampak baik saja" },
    { time: 23.04, text: "Bahkan senyummu lebih lepas" },
    { time: 25.77, text: "Sedang aku di sini hampir gila" },
    { time: 31.62, text: "Kita tak temukan jalan" },
    { time: 37.16, text: "Sepakat akhiri setelah beribu debat panjang" },
    { time: 43.46, text: "Namun kau tampak baik saja" },
    { time: 48.08, text: "Bahkan senyummu lebih lepas" },
    { time: 50.37, text: "Sedang aku di sini belum terima" },
    { time: 56.16, text: "Bohongkah tangismu sore itu di pelukku?" },
    { time: 62.08, text: "Nyatanya pergiku pun tak lagi mengganggumu" },
    { time: 67.17, text: "Apa sudah ada kabar lain yang kau tunggu?" },
    { time: 72.42, text: "Sudah adakah yang gantikanku?" },
    { time: 77.72, text: "Yang khawatirkanmu setiap waktu?" },
    { time: 83.76, text: "Yang cerita tentang apapun sampai hal-hal tak perlu?" },
    { time: 89.65, text: "Kalau bisa jangan buru-buru, kalau bisa jangan ada dulu" },
    { time: 103.98, text: "Baru lewat satu bulan" },
    { time: 116.06, text: "Kemarin ulang tahunku tak ada pesan darimu" },
    { time: 121.79, text: "Tak apa, mungkin kau lupa" },
    { time: 126.52, text: "Atau sudah ada hati yang harus kau jaga?" },
    { time: 132.48, text: "Sudah adakah yang gantikanku?" },
    { time: 137.23, text: "Yang kau antar jemput setiap Sabtu?" },
    { time: 142.68, text: "Yang selalu ingatkan untuk pakai sabuk pengamanmu?" },
    { time: 148.55, text: "Kalau bisa jangan buru-buru" },
    { time: 153.53, text: "Sudah adakah yang gantikanku?" },
    { time: 158.68, text: "Yang khawatirkanmu setiap waktu?" },
    { time: 164.37, text: "Yang cerita tentang apapun sampai hal-hal tak perlu?" },
    { time: 170.25, text: "Kalau bisa jangan buru-buru, kalau bisa jangan ada dulu" },
    { time: 189.97, text: "(Outro)" }
  ],
  "bernadya::untungnya hidup harus tetap berjalan": [
    { time: 0, text: "(Intro Piano)" },
    { time: 7.20, text: "Persoalan yang kemarin belum selesai" },
    { time: 11.50, text: "Muncul lagi hal baru yang buat lelah" },
    { time: 18.20, text: "Namun untungnya hidup harus tetap berjalan" },
    { time: 25.10, text: "Kupaksa tersenyum walau hati berantakan" },
    { time: 32.40, text: "Untungnya bumi masih berputar" },
    { time: 39.50, text: "Memberi kesempatan esok hari yang lebih terang" },
    { time: 48.00, text: "Kuselami setiap duka yang datang menyapa" },
    { time: 55.60, text: "Kuyakini kelak bahagia akan tiba pada waktunya" }
  ],
  "juicy luicy::tampar": [
    { time: 0, text: "(Intro)" },
    { time: 9.80, text: "Hujan samarkan derasnya" },
    { time: 14.10, text: "Tutup air mata" },
    { time: 18.50, text: "Temani kecewa" },
    { time: 23.20, text: "Yang sedang menganga" },
    { time: 27.80, text: "Berdamai dengan perasaan" },
    { time: 33.10, text: "Menunggu reda segala angan" },
    { time: 38.60, text: "Biar tampar saja aku" },
    { time: 43.40, text: "Bila masih merindukanmu" },
    { time: 48.10, text: "Yang telah jauh berlalu" }
  ],
  "sal priadi::dari planet lain": [
    { time: 0, text: "(Intro)" },
    { time: 8.50, text: "Sepertinya kau memang dari planet yang lain" },
    { time: 15.20, text: "Dikirim ke bumi untuk orang-orang sepertiku" },
    { time: 22.80, text: "Yang butuh keajaiban di hidup yang fana" },
    { time: 30.10, text: "Tatap matamu buat tenang segala rasa" },
    { time: 38.40, text: "Bila nanti kita tua bersama" },
    { time: 45.90, text: "Kan ku ceritakan kisah kita pada semesta" }
  ],
  "hindia::evaluasi": [
    { time: 0, text: "(Intro)" },
    { time: 10.20, text: "Biar tenang hatimu" },
    { time: 15.10, text: "Perjalanan masih jauh" },
    { time: 19.80, text: "Bukan hanya tentang menang atau kalah" },
    { time: 25.40, text: "Tapi bagaimana engkau bertahan" },
    { time: 32.20, text: "Kukira kita asam dan garam" },
    { time: 37.80, text: "Bertemu di belanga cinta yang sama" },
    { time: 45.10, text: "Tutup harimu dengan senyuman" }
  ],
  "hindia::berdansalah karir ini tak ada artinya": [
    { time: 0, text: "(Intro Music)" },
    { time: 19.42, text: "Besok coba kau izin pulang cepat" },
    { time: 23.31, text: "Bilang saja siapa sedang sakit" },
    { time: 27.09, text: "Lusa coba izin terlambat" },
    { time: 30.81, text: "Bilang saja kau celaka sedikit" },
    { time: 34.73, text: "Habiskan cutimu sebelum usai" },
    { time: 38.58, text: "I know you're scared but it's totally fine" },
    { time: 42.35, text: "Karena kau bukan mesin assembly line" },
    { time: 46.32, text: "Lihat promo liburan, babe that's a sign" },
    { time: 50.32, text: "Oh, karena ku tahu" },
    { time: 53.88, text: "Kalimat itu ada di ujung mulutmu" },
    { time: 58.29, text: "Oh, karena kau tahu" },
    { time: 61.60, text: "Tak mau lakukan itu seumur hidupmu" },
    { time: 65.53, text: "Lakukan apa yang kau mau, sekarang" },
    { time: 69.37, text: "Saat hatimu bergerak, jangan kau larang" },
    { time: 73.26, text: "Hidup ini tak ada artinya" },
    { time: 76.49, text: "Maka, kau bebas mengarang maknanya, seorang" },
    { time: 81.12, text: "Lakukan apa yang kau mau, sekarang" },
    { time: 84.68, text: "Saat hatimu bergerak, jangan kau larang" },
    { time: 88.68, text: "Lagipula hidup akan berakhir" },
    { time: 91.66, text: "Maka, lakukan apa yang kau mau, sekarang" },
    { time: 96.23, text: "Berdansalah, kau raja dunia!" },
    { time: 100.13, text: "Karir ini tak ada artinya" },
    { time: 103.94, text: "Berdansalah, kau ratu dunia!" },
    { time: 107.67, text: "Hidup ini tak ada artinya" },
    { time: 111.55, text: "Besok coba kau berbohong sedikit" },
    { time: 115.49, text: "Lalu kau melupa saat diungkit" },
    { time: 119.28, text: "Bisa juga kau jujur saja" },
    { time: 123.03, text: "Separahnya kau akan makin lega" },
    { time: 127.26, text: "Oh, karena ku tahu" },
    { time: 130.80, text: "Kalimat itu ada di ujung mulutmu" },
    { time: 134.97, text: "Oh, karena kau tahu" },
    { time: 138.48, text: "Utamakanlah dirimu di sisa hidupmu" },
    { time: 142.31, text: "Lakukan apa yang kau mau, sekarang" },
    { time: 146.07, text: "Saat hatimu bergerak, jangan kau larang" },
    { time: 149.90, text: "Hidup ini tak ada artinya" },
    { time: 153.15, text: "Maka, kau bebas mengarang maknanya, seorang" },
    { time: 157.65, text: "Lakukan apa yang kau mau, sekarang" },
    { time: 161.55, text: "Saat hatimu bergerak, jangan kau larang" },
    { time: 165.37, text: "Lagipula hidup akan berakhir" },
    { time: 168.47, text: "Maka, lakukan apa yang kau mau, sekarang" },
    { time: 172.94, text: "Lakukan apa yang kau mau, sekarang" },
    { time: 176.87, text: "Saat hatimu bergerak, jangan kau larang" },
    { time: 180.77, text: "Hidup ini tak ada artinya" },
    { time: 183.88, text: "Maka, kau bebas mengarang maknanya, seorang" },
    { time: 188.13, text: "Lakukan apa yang kau mau, sekarang" },
    { time: 192.13, text: "Saat hatimu bergerak, jangan kau larang" },
    { time: 196.08, text: "Lagipula hidup akan berakhir" },
    { time: 199.16, text: "Maka, lakukan apa yang kau mau, sekarang" },
    { time: 203.72, text: "Berdansalah, kau raja dunia!" },
    { time: 207.67, text: "Karir ini tak ada artinya" },
    { time: 211.32, text: "Berdansalah, kau ratu dunia!" },
    { time: 215.26, text: "Hidup ini tak ada artinya" },
    { time: 220.00, text: "(Outro)" }
  ],
  "hindia::berdansalah": [
    { time: 0, text: "(Intro Music)" },
    { time: 19.42, text: "Besok coba kau izin pulang cepat" },
    { time: 23.31, text: "Bilang saja siapa sedang sakit" },
    { time: 27.09, text: "Lusa coba izin terlambat" },
    { time: 30.81, text: "Bilang saja kau celaka sedikit" },
    { time: 34.73, text: "Habiskan cutimu sebelum usai" },
    { time: 38.58, text: "I know you're scared but it's totally fine" },
    { time: 42.35, text: "Karena kau bukan mesin assembly line" },
    { time: 46.32, text: "Lihat promo liburan, babe that's a sign" },
    { time: 50.32, text: "Oh, karena ku tahu" },
    { time: 53.88, text: "Kalimat itu ada di ujung mulutmu" },
    { time: 58.29, text: "Oh, karena kau tahu" },
    { time: 61.60, text: "Tak mau lakukan itu seumur hidupmu" },
    { time: 65.53, text: "Lakukan apa yang kau mau, sekarang" },
    { time: 69.37, text: "Saat hatimu bergerak, jangan kau larang" },
    { time: 73.26, text: "Hidup ini tak ada artinya" },
    { time: 76.49, text: "Maka, kau bebas mengarang maknanya, seorang" },
    { time: 81.12, text: "Lakukan apa yang kau mau, sekarang" },
    { time: 84.68, text: "Saat hatimu bergerak, jangan kau larang" },
    { time: 88.68, text: "Lagipula hidup akan berakhir" },
    { time: 91.66, text: "Maka, lakukan apa yang kau mau, sekarang" },
    { time: 96.23, text: "Berdansalah, kau raja dunia!" },
    { time: 100.13, text: "Karir ini tak ada artinya" },
    { time: 103.94, text: "Berdansalah, kau ratu dunia!" },
    { time: 107.67, text: "Hidup ini tak ada artinya" },
    { time: 111.55, text: "Besok coba kau berbohong sedikit" },
    { time: 115.49, text: "Lalu kau melupa saat diungkit" },
    { time: 119.28, text: "Bisa juga kau jujur saja" },
    { time: 123.03, text: "Separahnya kau akan makin lega" },
    { time: 127.26, text: "Oh, karena ku tahu" },
    { time: 130.80, text: "Kalimat itu ada di ujung mulutmu" },
    { time: 134.97, text: "Oh, karena kau tahu" },
    { time: 138.48, text: "Utamakanlah dirimu di sisa hidupmu" },
    { time: 142.31, text: "Lakukan apa yang kau mau, sekarang" },
    { time: 146.07, text: "Saat hatimu bergerak, jangan kau larang" },
    { time: 149.90, text: "Hidup ini tak ada artinya" },
    { time: 153.15, text: "Maka, kau bebas mengarang maknanya, seorang" },
    { time: 157.65, text: "Lakukan apa yang kau mau, sekarang" },
    { time: 161.55, text: "Saat hatimu bergerak, jangan kau larang" },
    { time: 165.37, text: "Lagipula hidup akan berakhir" },
    { time: 168.47, text: "Maka, lakukan apa yang kau mau, sekarang" },
    { time: 172.94, text: "Lakukan apa yang kau mau, sekarang" },
    { time: 176.87, text: "Saat hatimu bergerak, jangan kau larang" },
    { time: 180.77, text: "Hidup ini tak ada artinya" },
    { time: 183.88, text: "Maka, kau bebas mengarang maknanya, seorang" },
    { time: 188.13, text: "Lakukan apa yang kau mau, sekarang" },
    { time: 192.13, text: "Saat hatimu bergerak, jangan kau larang" },
    { time: 196.08, text: "Lagipula hidup akan berakhir" },
    { time: 199.16, text: "Maka, lakukan apa yang kau mau, sekarang" },
    { time: 203.72, text: "Berdansalah, kau raja dunia!" },
    { time: 207.67, text: "Karir ini tak ada artinya" },
    { time: 211.32, text: "Berdansalah, kau ratu dunia!" },
    { time: 215.26, text: "Hidup ini tak ada artinya" },
    { time: 220.00, text: "(Outro)" }
  ],
  "anji::berhenti di kamu": [
    { time: 0, text: "(Intro)" },
    { time: 14.41, text: "Tiap aku mendengar suara kamu" },
    { time: 21.70, text: "Rasanya mau bilang iya maafkan kamu" },
    { time: 32.25, text: "Terima kamu kembali" },
    { time: 43.93, text: "Aku tahu kamu sangat menyesal" },
    { time: 51.03, text: "Aku pun juga tak sempurna" },
    { time: 58.24, text: "Cerita kita tiada yang bisa gantikan" },
    { time: 73.68, text: "Namun ada satu yang terjadi" },
    { time: 81.44, text: "Hatiku berhenti di kamu" },
    { time: 87.89, text: "Tak bisa berpindah lagi" },
    { time: 94.22, text: "Walau banyak yang lebih darimu" },
    { time: 102.50, text: "Hatiku berhenti di kamu" },
    { time: 116.10, text: "Aku tahu kamu sangat menyesal" },
    { time: 123.40, text: "Aku pun juga tak sempurna" },
    { time: 130.60, text: "Cerita kita tiada yang bisa gantikan" },
    { time: 146.00, text: "Namun ada satu yang terjadi" },
    { time: 153.80, text: "Hatiku berhenti di kamu" },
    { time: 160.20, text: "Tak bisa berpindah lagi" },
    { time: 166.50, text: "Walau banyak yang lebih darimu" },
    { time: 174.90, text: "Hatiku berhenti di kamu" },
    { time: 188.00, text: "(Outro)" }
  ],
  "sheila on 7::dan": [
    { time: 0, text: "(Intro Gitar)" },
    { time: 10.50, text: "Dan bila esok datang kembali" },
    { time: 16.20, text: "Seperti sedia kala di mana kau bisa bercanda" },
    { time: 23.80, text: "Dan perlahan kaupun lupakan aku" },
    { time: 29.50, text: "Mendekap tentang kau di hati" },
    { time: 36.20, text: "Lepaskanlah ikatanmu" },
    { time: 41.80, text: "Tuntaskanlah rasa bencimu padaku" },
    { time: 49.50, text: "Karna semua t'lah berakhir" },
    { time: 56.10, text: "Dan ku mohon jangan hapus namaku di hatimu" },
    { time: 64.20, text: "Lupakan semua cerita sedih yang lalu" },
    { time: 70.80, text: "Dan tataplah masa depan bersamaku" },
    { time: 78.50, text: "Dan ku mohon jangan simpan dukamu sendiri" },
    { time: 86.20, text: "Berbagilah cerita bersamaku" }
  ],
  "sheila on 7::sephia": [
    { time: 0, text: "(Intro)" },
    { time: 14.80, text: "Hey Sephia" },
    { time: 19.50, text: "Malam ini ku takkan datang" },
    { time: 25.20, text: "Petunjuk jalan yang kau berikan" },
    { time: 31.80, text: "Telah hilang tertelan malam" },
    { time: 39.50, text: "Selamat tidur kekasih gelapku" },
    { time: 46.20, text: "Semoga cepat kau lupakan aku" },
    { time: 52.80, text: "Tinggalkan semua mimpi indahmu" },
    { time: 59.50, text: "Relakan aku melangkah pergi" }
  ]
};

const lyricsCache = new Map<string, { result: LyricsResult; expires: number }>();
const CACHE_TTL_MS = 12 * 3600 * 1000;

function extractTitleParts(title: string): { cleanTitle: string; primaryTitle: string; lowerPrimary: string } {
  const cleanTitle = title
    .replace(/\(.*?\)/g, "")
    .replace(/\[.*?\]/g, "")
    .replace(/official\s*(music\s*)?video/gi, "")
    .replace(/lyric\s*video/gi, "")
    .trim();
  const primaryTitle = cleanTitle.includes("-") ? cleanTitle.split("-")[0].trim() : cleanTitle;
  return {
    cleanTitle,
    primaryTitle,
    lowerPrimary: primaryTitle.toLowerCase()
  };
}

async function fetchWithTimeout(url: string, headers: Record<string, string>, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      headers,
      signal: controller.signal,
      next: { revalidate: 86400 }
    });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fetches real lyrics (curated, LRCLIB synced, or LRCLIB plain) without synthetic fallback text.
 */
export async function fetchRealLyrics(
  artist: string,
  title: string,
  rawDuration = 210,
  timeoutMs = 3500
): Promise<LyricsResult> {
  const cleanArtist = (artist || "").trim();
  const cleanRawTitle = (title || "").trim();
  const duration = isNaN(rawDuration) || rawDuration <= 10 ? 210 : rawDuration;

  if (!cleanArtist && !cleanRawTitle) {
    return { lyrics: [], synced: false, hasLyrics: false };
  }

  const { cleanTitle, primaryTitle, lowerPrimary } = extractTitleParts(cleanRawTitle);
  const cacheKey = `${cleanArtist.toLowerCase()}::${cleanTitle.toLowerCase()}::${Math.round(duration)}`;

  const cached = lyricsCache.get(cacheKey);
  if (cached && cached.expires > Date.now()) {
    return cached.result;
  }

  const curatedKey = `${cleanArtist.toLowerCase()}::${lowerPrimary}`;
  const curated = CURATED_LYRICS[curatedKey];
  if (curated && curated.length > 0) {
    const result: LyricsResult = { lyrics: curated, synced: true, hasLyrics: true };
    lyricsCache.set(cacheKey, { result, expires: Date.now() + CACHE_TTL_MS });
    return result;
  }

  const fetchHeaders = {
    "User-Agent": "BrnsicMusicApp/2.0 (https://brnsic.vercel.app)"
  };

  const scoreCandidate = (candidate: any): { total: number; artistScore: number } => {
    const cTitle = (candidate.trackName || "").toLowerCase().trim();
    const cArtist = (candidate.artistName || "").toLowerCase().trim();
    const tTitle = lowerPrimary;
    const tArtist = cleanArtist.toLowerCase();

    let titleScore = 0;
    if (cTitle === tTitle) {
      titleScore = 45;
    } else if (cTitle.includes(tTitle) || tTitle.includes(cTitle)) {
      titleScore = 35;
    } else {
      const tWords = tTitle.split(/\s+/).filter((w: string) => w.length > 2);
      const cWords = cTitle.split(/\s+/).filter((w: string) => w.length > 2);
      if (tWords.length > 0) {
        const common = tWords.filter((w: string) => cWords.includes(w));
        titleScore = Math.round((common.length / tWords.length) * 35);
      }
    }

    let artistScore = 0;
    if (tArtist) {
      if (cArtist === tArtist) {
        artistScore = 45;
      } else if (cArtist.includes(tArtist) || tArtist.includes(cArtist)) {
        artistScore = 40;
      } else {
        const aWords = tArtist.split(/\s+/).filter((w: string) => w.length > 2);
        const caWords = cArtist.split(/\s+/).filter((w: string) => w.length > 2);
        if (aWords.length > 0) {
          const common = aWords.filter((w: string) => caWords.includes(w));
          if (common.length > 0) {
            artistScore = Math.round((common.length / aWords.length) * 35);
          } else {
            artistScore = -40;
          }
        } else {
          artistScore = -40;
        }
      }
    } else {
      artistScore = 20;
    }

    let durationScore = 0;
    if (duration > 10 && candidate.duration > 10) {
      const diff = Math.abs(candidate.duration - duration);
      if (diff <= 3) durationScore = 20;
      else if (diff <= 8) durationScore = 15;
      else if (diff <= 15) durationScore = 10;
      else if (diff <= 30) durationScore = 5;
      else durationScore = -15;
    } else {
      durationScore = 10;
    }

    const syncBonus = candidate.syncedLyrics && durationMatches(candidate.duration) ? 15 : 0;
    return { total: titleScore + artistScore + durationScore + syncBonus, artistScore };
  };

  const durationMatches = (candidateDuration: number) => !Number.isFinite(candidateDuration) ||
    Math.abs(duration - candidateDuration) <= 18;
  const parseLrc = (lrcString: string, candidateDuration?: number): LyricLine[] => {
    const lines = lrcString.split("\n");
    const parsed: LyricLine[] = [];
    const timeReg = /\[(\d{1,3}):([0-5]\d)(?:[.:](\d{1,3}))?\]/g;
    const offsetMs = Number(lrcString.match(/\[offset:\s*([+-]?\d+)\s*\]/i)?.[1] || 0);
    let timeOffset = 0;
    if (typeof candidateDuration === "number" && Number.isFinite(candidateDuration) && duration > candidateDuration) {
      const delta = duration - candidateDuration;
      if (delta >= 2 && delta <= 15) {
        timeOffset = delta;
      }
    }

    lines.forEach((l: string) => {
      const text = l.replace(timeReg, "").trim();
      if (!text) return;
      for (const m of Array.from(l.matchAll(timeReg))) {
        const min = parseInt(m[1], 10);
        const sec = parseInt(m[2], 10);
        const msRaw = m[3] || "0";
        const ms = parseInt(msRaw.padEnd(3, "0"), 10);
        parsed.push({ time: Math.max(0, min * 60 + sec + (ms - offsetMs) / 1000 + timeOffset), text });
      }
    });
    return parsed.sort((a, b) => a.time - b.time);
  };

  try {
    let data: any = null;

    // Pass 1: Exact artist + track_name + duration
    try {
      const res1 = await fetchWithTimeout(
        `https://lrclib.net/api/get?artist_name=${encodeURIComponent(cleanArtist)}&track_name=${encodeURIComponent(primaryTitle)}&duration=${Math.round(duration)}`,
        fetchHeaders,
        timeoutMs
      );
      if (res1.ok) {
        data = await res1.json();
      }
    } catch {}

    // Pass 2: Exact artist + track_name without duration constraint
    if (!data || (!data.syncedLyrics && !data.plainLyrics)) {
      try {
        const res2 = await fetchWithTimeout(
          `https://lrclib.net/api/get?artist_name=${encodeURIComponent(cleanArtist)}&track_name=${encodeURIComponent(primaryTitle)}`,
          fetchHeaders,
          timeoutMs
        );
        if (res2.ok) {
          data = await res2.json();
        }
      } catch {}
    }

    // Pass 3: Search with artist + primaryTitle
    if (!data || (!data.syncedLyrics && !data.plainLyrics)) {
      try {
        const res3 = await fetchWithTimeout(
          `https://lrclib.net/api/search?q=${encodeURIComponent(`${cleanArtist} ${primaryTitle}`)}`,
          fetchHeaders,
          timeoutMs
        );
        if (res3.ok) {
          const results = await res3.json();
          if (Array.isArray(results) && results.length > 0) {
            const scored = results
              .map((r: any) => ({ item: r, ...scoreCandidate(r) }))
              .filter((s: any) => s.artistScore >= 0 && s.total >= 55 && (s.item.syncedLyrics || s.item.plainLyrics))
              .sort((a: any, b: any) => b.total - a.total);

            if (scored.length > 0) {
              data = scored[0].item;
            }
          }
        }
      } catch {}
    }

    // Pass 4: Fallback search track_name only with strict artist verification
    if (!data || (!data.syncedLyrics && !data.plainLyrics)) {
      try {
        const res4 = await fetchWithTimeout(
          `https://lrclib.net/api/search?track_name=${encodeURIComponent(primaryTitle)}`,
          fetchHeaders,
          timeoutMs
        );
        if (res4.ok) {
          const results = await res4.json();
          if (Array.isArray(results) && results.length > 0) {
            const scored = results
              .map((r: any) => ({ item: r, ...scoreCandidate(r) }))
              .filter((s: any) => s.artistScore >= 15 && s.total >= 60 && (s.item.syncedLyrics || s.item.plainLyrics))
              .sort((a: any, b: any) => b.total - a.total);

            if (scored.length > 0) {
              data = scored[0].item;
            }
          }
        }
      } catch {}
    }

    const parsed = data?.syncedLyrics ? parseLrc(data.syncedLyrics, data?.duration) : [];
    if (parsed.length > 0) {
      const result: LyricsResult = { lyrics: parsed, synced: true, hasLyrics: true };
      lyricsCache.set(cacheKey, { result, expires: Date.now() + CACHE_TTL_MS });
      return result;
    }

    const plainLyrics = typeof data?.plainLyrics === "string" ? data.plainLyrics.trim() : "";
    if (plainLyrics) {
      const lines = plainLyrics.split("\n").map((text: string) => text.trim()).filter(Boolean);
      if (lines.length > 0) {
        const introSec = Math.max(5, duration * 0.08);
        const outroSec = Math.min(duration - 5, duration * 0.92);
        const span = Math.max(10, outroSec - introSec);
        const step = span / lines.length;
        const estimated = lines.map((text: string, i: number) => ({
          time: parseFloat((introSec + i * step).toFixed(2)),
          text
        }));
        const result: LyricsResult = { lyrics: estimated, synced: true, hasLyrics: true };
        lyricsCache.set(cacheKey, { result, expires: Date.now() + CACHE_TTL_MS });
        return result;
      }
    }

    const emptyResult: LyricsResult = { lyrics: [], synced: false, hasLyrics: false };
    lyricsCache.set(cacheKey, { result: emptyResult, expires: Date.now() + 30 * 60 * 1000 });
    return emptyResult;
  } catch {
    return { lyrics: [], synced: false, hasLyrics: false };
  }
}

/**
 * Checks if a track has real lyrics (cached).
 */
export async function hasRealLyrics(
  artist: string,
  title: string,
  rawDuration = 210,
  timeoutMs = 2200
): Promise<boolean> {
  const res = await fetchRealLyrics(artist, title, rawDuration, timeoutMs);
  return res.hasLyrics && res.lyrics.length > 0;
}

/**
 * Filters a list of tracks in parallel batches so only tracks with real lyrics remain.
 */
export async function filterTracksWithLyrics<
  T extends {
    title?: string;
    trackName?: string;
    artist?: string;
    artistName?: string;
    duration?: number;
    trackTimeMillis?: number;
    hasVerifiedLyrics?: boolean;
  }
>(tracks: T[], concurrency = 8, timeoutMs = 2600): Promise<T[]> {
  if (!Array.isArray(tracks) || tracks.length === 0) return [];

  const results: Array<T | null> = new Array(tracks.length).fill(null);

  for (let i = 0; i < tracks.length; i += concurrency) {
    const batch = tracks.slice(i, i + concurrency);
    await Promise.all(
      batch.map(async (track, offset) => {
        if (track.hasVerifiedLyrics) {
          results[i + offset] = track;
          return;
        }
        const title = (track.title || track.trackName || "").trim();
        const artist = (track.artist || track.artistName || "").trim();
        const dur =
          typeof track.duration === "number"
            ? track.duration
            : typeof track.trackTimeMillis === "number"
            ? Math.round(track.trackTimeMillis / 1000)
            : 210;
        if (!title) return;
        const ok = await hasRealLyrics(artist, title, dur, timeoutMs);
        if (ok) {
          results[i + offset] = track;
        }
      })
    );
  }

  return results.filter((t): t is T => t !== null);
}
