"use client";

import React, { useState, useEffect, useRef, useMemo, useSyncExternalStore, useCallback } from "react";
import dynamic from "next/dynamic";
import { createPlaybackClock, PlaybackTime } from "@/lib/playback-clock";
import { audioTracks, getPackagedAudio, getYoutubeBeatTrack, searchPackagedAudio } from "@/lib/hls/library";
import { hlsQueueUrl, locateAudioTrack, planAudioQueue } from "@/lib/hls/queue";
import type { SafeUser } from "@/lib/auth";
import PhotoUploadButton from "@/components/PhotoUploadButton";
import WebDynamicIsland from "@/components/WebDynamicIsland";
import {
  buildUserTasteVector,
  buildTasteVectorFromHistory,
  trainUserVectorOnInteraction,
  rankTracksByDeepLearning,
  extractTrackFeatureVector,
  computeCosineSimilarity,
  detectUserMood,
  type MoodInsight,
  type FeatureVector
} from "@/lib/recommendation";
import {
  SeasonalThemeInfo,
  getSeasonalTheme
} from "@/lib/seasonal";

const CinemaConstellations = dynamic(() => import("@/components/CinemaConstellations"), { ssr: false });

// --- Types ---
interface LyricLine {
  time: number;
  text: string;
}

interface Track {
  id: string;
  title: string;
  artist: string;
  album: string;
  year?: string;
  duration: number; // in seconds
  cover: string;
  canvasImg?: string;
  youtubeId?: string;
  previewUrl?: string;
  plays?: string;
  collectionId?: number | string;
  genre?: string;
  lyrics: LyricLine[];
  lyricsSynced?: boolean;
  isSmartRecommendation?: boolean;
}

interface TrendingSong {
  id: string;
  title: string;
  artist: string;
  album: string;
  duration: number;
  cover: string;
  previewUrl?: string;
  rank?: number;
  plays?: string;
  genre?: string;
  releaseDate?: string;
  collectionId?: number | string;
  reason?: string;
  youtubeId?: string;
  youtubeQuery: string;
  isSmartRecommendation?: boolean;
}

interface TrendingArtist {
  id: string;
  name: string;
  image: string;
  position: number;
}

interface TasteProfile {
  userSeed: string;
  persona: string;
  artistWeights: Record<string, number>;
  genreWeights?: Record<string, number>;
  selectedGenres?: string[];
  playCounts: Record<string, number>;
  likedArtists: string[];
  totalPlays: number;
}

interface UserPlaylist {
  id: string;
  name: string;
  description?: string;
  cover?: string;
  songs: any[];
  createdAt: number;
  creator?: {
    name: string;
    avatar?: string;
  };
}

const FALLBACK_COVER =
  "https://images.unsplash.com/photo-1514525253161-7a46d19cd819?q=80&w=600&auto=format&fit=crop";

const handleImgError = (e: React.SyntheticEvent<HTMLImageElement, Event>) => {
  const target = e.currentTarget;
  if (target.classList.contains("rounded-full") && target.alt) {
    target.src = `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(target.alt)}&backgroundColor=1f1f1f&textColor=ffffff`;
  } else if (target.src !== FALLBACK_COVER) {
    target.src = FALLBACK_COVER;
  }
};

// Spotify-Grade Marquee Text Component: Automatically detects overflow and scrolls long text seamlessly ("Teks Berjalan")
const MarqueeText: React.FC<{
  text: string;
  className?: string;
  speedSec?: number;
}> = ({ text, className = "", speedSec = 14 }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLSpanElement>(null);
  const [isOverflowing, setIsOverflowing] = useState<boolean>(false);

  useEffect(() => {
    const check = () => {
      if (containerRef.current && textRef.current) {
        setIsOverflowing(textRef.current.scrollWidth > containerRef.current.clientWidth + 2);
      }
    };
    check();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(check) : null;
    if (ro && containerRef.current) {
      ro.observe(containerRef.current);
    }
    window.addEventListener("resize", check);
    return () => {
      if (ro) ro.disconnect();
      window.removeEventListener("resize", check);
    };
  }, [text]);

  if (!isOverflowing) {
    return (
      <div ref={containerRef} className={`truncate max-w-full ${className}`}>
        <span ref={textRef} className="truncate inline-block max-w-full font-inherit">
          {text}
        </span>
      </div>
    );
  }

  return (
    <div ref={containerRef} className={`overflow-hidden max-w-full mask-marquee-fade ${className}`}>
      <div
        className="animate-marquee-smooth inline-flex whitespace-nowrap"
        style={{ animationDuration: `${speedSec}s` }}
      >
        <span ref={textRef} className="pr-10 inline-block font-inherit">
          {text}
        </span>
        <span className="pr-10 inline-block font-inherit" aria-hidden="true">
          {text}
        </span>
      </div>
    </div>
  );
};

// Rich Master Catalog (Diverse hits so playback never feels empty or repetitive)
const DEFAULT_CATALOG: Track[] = [
  {
    id: "sal-priadi-gala-bunga-matahari",
    title: "Gala Bunga Matahari",
    artist: "Sal Priadi",
    album: "MARKERS AND SUCH PENS FLASHDISKS",
    year: "2024",
    duration: 210,
    cover: "https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/fa/a8/4c/faa84c4f-0f09-3730-6460-8c53e9dc159d/cover.jpg/600x600bb.jpg",
    youtubeId: "gu6rT1Jelis",
    plays: "290M+ Streams",
    lyrics: [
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
    ]
  },
  {
    id: "juicy-luicy-tampar",
    title: "Tampar",
    artist: "Juicy Luicy",
    album: "Tampar - Single",
    year: "2022",
    duration: 228,
    cover: "https://is1-ssl.mzstatic.com/image/thumb/Music126/v4/c1/97/e2/c197e2d2-a9f4-fd0f-f670-de2f88f96879/192641986017_Cover.jpg/600x600bb.jpg",
    youtubeId: "DqJN5Pg3As4",
    plays: "260M+ Streams",
    lyrics: [
      { time: 0, text: "(Intro)" },
      { time: 12.0, text: "Hujan samarkan derasnya" },
      { time: 16.0, text: "Tutup air mata" }
    ]
  },
  {
    id: "bernadya-satu-bulan",
    title: "Satu Bulan",
    artist: "Bernadya",
    album: "Sialnya, Hidup Harus Tetap Berjalan",
    year: "2024",
    duration: 194,
    cover: "https://is1-ssl.mzstatic.com/image/thumb/Video126/v4/b3/7f/04/b37f04d1-8ead-36df-0e8f-37be5828b625/23UM1IM02870.crop.jpg/600x600bb.jpg",
    collectionId: 1749876880,
    youtubeId: "z-XHpftdXEE",
    plays: "320M+ Streams",
    lyrics: [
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
      { time: 158.68, text: "Yang khawatirkanmu setiap waktu" },
      { time: 164.37, text: "Yang cerita tentang apapun sampai hal-hal tak perlu" },
      { time: 170.25, text: "Kalau bisa jangan buru-buru, kalau bisa jangan ada dulu" },
      { time: 189.97, text: "(Outro)" }
    ]
  },
  {
    id: "sal-priadi-dari-planet-lain",
    title: "Dari Planet Lain",
    artist: "Sal Priadi",
    album: "MARKERS AND SUCH PENS FLASHDISKS",
    year: "2024",
    duration: 290,
    cover: "https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/fa/a8/4c/faa84c4f-0f09-3730-6460-8c53e9dc159d/cover.jpg/600x600bb.jpg",
    youtubeId: "Xd-L2O4taPI",
    plays: "180M+ Streams",
    lyrics: [
      { time: 0, text: "(Intro)" },
      { time: 8.0, text: "Sepertinya kau memang dari planet yang lain" },
      { time: 15.0, text: "Dikirim ke bumi untuk orang-orang sepertiku" }
    ]
  },
  {
    id: "hindia-evaluasi",
    title: "Evaluasi",
    artist: "Hindia",
    album: "Menari Dengan Bayangan",
    year: "2019",
    duration: 204,
    cover: "https://is1-ssl.mzstatic.com/image/thumb/Music123/v4/83/f6/8f/83f68f0a-8a30-9653-a3e2-dc37d9714946/cover.jpg/600x600bb.jpg",
    collectionId: 1481804269,
    youtubeId: "cWrSjCZ5AeE",
    plays: "310M+ Streams",
    lyrics: [
      { time: 0, text: "(Intro Music)" },
      { time: 12.0, text: "Yang tak bisa terobati" },
      { time: 15.5, text: "Biar mengering sendiri" },
      { time: 19.0, text: "Mengupayakan yang kau bisa" }
    ]
  },
  {
    id: "juicy-luicy-tampar",
    title: "Tampar",
    artist: "Juicy Luicy",
    album: "Tampar - Single",
    year: "2022",
    duration: 228,
    cover: "https://is1-ssl.mzstatic.com/image/thumb/Music126/v4/c1/97/e2/c197e2d2-a9f4-fd0f-f670-de2f88f96879/192641986017_Cover.jpg/600x600bb.jpg",
    youtubeId: "qmgA_WejI8w",
    plays: "260M+ Streams",
    lyrics: [
      { time: 0, text: "(Intro)" },
      { time: 12.0, text: "Hujan samarkan derasnya" },
      { time: 16.0, text: "Tutup air mata" },
      { time: 20.0, text: "Temani kecewa yang sudah" },
      { time: 26.0, text: "Bukan urusanmu lagi" }
    ]
  },
  {
    id: "tulus-hati-hati-di-jalan",
    title: "Hati-Hati di Jalan",
    artist: "Tulus",
    album: "Manusia",
    year: "2022",
    duration: 242,
    cover: "https://is1-ssl.mzstatic.com/image/thumb/Music116/v4/6f/18/10/6f1810e0-2d6a-a456-1362-de607c70408a/cover.jpg/600x600bb.jpg",
    youtubeId: "_N6vSc_mT6I",
    plays: "380M+ Streams",
    lyrics: [
      { time: 0, text: "(Intro)" },
      { time: 15.0, text: "Kukira kita akan bersama" },
      { time: 23.0, text: "Begitu banyak yang sama" },
      { time: 30.0, text: "Latarmu dan latarku" },
      { time: 38.0, text: "Kukira takkan ada kendala" }
    ]
  },
  {
    id: "mahalini-mati-matian",
    title: "Mati-Matian",
    artist: "Mahalini",
    album: "Mati-Matian - Single",
    year: "2024",
    duration: 247,
    cover: "https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/e6/91/eb/e691eb58-7ae3-cb1b-0a5f-839ad3a010e0/cover.jpg/600x600bb.jpg",
    youtubeId: "LAOxuo6pkdo",
    plays: "245M+ Streams",
    lyrics: [
      { time: 0, text: "(Intro Piano)" },
      { time: 12.0, text: "Kukira kita akan bersama selamanya" }
    ]
  },
  {
    id: "adrian-khalif-sialan",
    title: "Sialan (feat. Juicy Luicy)",
    artist: "Adrian Khalif, Juicy Luicy",
    album: "HARAP-HARAP EMAS",
    year: "2023",
    duration: 251,
    cover: "https://is1-ssl.mzstatic.com/image/thumb/Music116/v4/16/a8/18/16a81850-ca96-0927-a46d-0d9af767006c/196922358449_Cover.jpg/600x600bb.jpg",
    youtubeId: "_m6l5nKEGIA",
    plays: "280M+ Streams",
    lyrics: [
      { time: 0, text: "(Intro)" },
      { time: 10.0, text: "Dari seribu perempuan mengapa kau yang ku mau" }
    ]
  },
  {
    id: "dewa-19-kangen",
    title: "Kangen",
    artist: "Dewa 19",
    album: "19",
    year: "1992",
    duration: 334,
    cover: "https://is1-ssl.mzstatic.com/image/thumb/Music126/v4/39/59/b0/3959b0f9-d9f1-a458-44db-6d1dd2f60a05/190296432903.jpg/600x600bb.jpg",
    youtubeId: "m8cPU4tzGa4",
    plays: "310M+ Streams",
    lyrics: [
      { time: 0, text: "(Intro Acoustic Guitar)" },
      { time: 15.0, text: "Kutrima suratmu, tlah kubaca dan aku mengerti" },
      { time: 26.0, text: "Betapa merindunya dirimu akan hadirnya diriku" },
      { time: 38.0, text: "Didalam hari-harimu bersama lagi" },
      { time: 51.0, text: "Semua kata rindumu semakin membuatku tak berdaya" },
      { time: 63.0, text: "Menahan rasa ingin jumpa" },
      { time: 70.0, text: "Percayalah padaku akupun rindu kamu" },
      { time: 78.0, text: "Ku akan pulang melepas semua kerinduan yang terpendam" }
    ]
  },
  {
    id: "sheila-on-7-dan",
    title: "Dan...",
    artist: "Sheila On 7",
    album: "Sheila On 7",
    year: "1999",
    duration: 288,
    cover: "https://is1-ssl.mzstatic.com/image/thumb/Music/90/01/6d/mzi.ywjxtlbq.jpg/600x600bb.jpg",
    youtubeId: "IWvo2fld3s4",
    plays: "350M+ Streams",
    lyrics: [
      { time: 0, text: "(Intro Guitar)" },
      { time: 14.0, text: "Dan bila kau hadir bagai mawar yang merekah" }
    ]
  },
  {
    id: "denny-caknan-sigar",
    title: "Sigar",
    artist: "Denny Caknan",
    album: "Sigar - Single",
    year: "2024",
    duration: 275,
    cover: "https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/68/33/7a/68337ac5-981a-de0d-8999-a3505f05642f/cover.jpg/600x600bb.jpg",
    youtubeId: "s525A0Bc3z4",
    plays: "190M+ Streams",
    lyrics: [
      { time: 0, text: "(Intro Kendang)" },
      { time: 15.0, text: "Meletop ati iki krungu kabarmu" }
    ]
  },
  {
    id: "rio-clappy-bunga-abadi",
    title: "Bunga Abadi",
    artist: "Rio Clappy",
    album: "Bunga Abadi - Single",
    year: "2024",
    duration: 212,
    cover: "https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/fa/a8/4c/faa84c4f-0f09-3730-6460-8c53e9dc159d/cover.jpg/600x600bb.jpg",
    youtubeId: "fPMB2H450iI",
    plays: "140M+ Streams",
    lyrics: [
      { time: 0, text: "(Intro Acoustic)" },
      { time: 14.0, text: "Bila ku bukan yang kau inginkan" }
    ]
  }
];

// Curated Popular Index for Instant Client-Side Fuzzy & Typo Matching (Like Spotify!)
const POPULAR_SEARCH_CATALOG = [
  {
    title: "Despacito",
    artist: "Luis Fonsi, Daddy Yankee",
    album: "VIDA",
    cover: "https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/bf/20/00/bf2000c0-6d45-6677-ee87-aa97a5a3a7c6/00602557434720.rgb.jpg/600x600bb.jpg",
    duration: 288,
    youtubeId: "kJQP7kiw5Fk",
    tags: ["despacito", "luis", "fonsi", "daddy", "yankee", "justin", "bieber"]
  },
  {
    title: "Only Siji",
    artist: "6sentani",
    album: "Only Siji - Single",
    cover: "https://i.ytimg.com/vi/iQ7gbcjob3w/hq720.jpg",
    duration: 138,
    youtubeId: "iQ7gbcjob3w",
    tags: ["only", "siji", "6sentani", "sentani"]
  },
  {
    title: "Gala Bunga Matahari",
    artist: "Sal Priadi",
    album: "MARKERS AND SUCH PENS FLASHDISKS",
    cover: "https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/fa/a8/4c/faa84c4f-0f09-3730-6460-8c53e9dc159d/cover.jpg/600x600bb.jpg",
    duration: 210,
    youtubeId: "gu6rT1Jelis",
    tags: ["bunga", "matahari", "gala", "matahri", "sal", "priadi", "markers"]
  },
  {
    title: "Dari Planet Lain",
    artist: "Sal Priadi",
    album: "MARKERS AND SUCH PENS FLASHDISKS",
    cover: "https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/fa/a8/4c/faa84c4f-0f09-3730-6460-8c53e9dc159d/cover.jpg/600x600bb.jpg",
    duration: 290,
    youtubeId: "Xd-L2O4taPI",
    tags: ["dari", "planet", "lain", "sepertinya", "kau", "memang", "sal", "priadi"]
  },
  {
    title: "Mesra-mesraannya kecil-kecilan dulu",
    artist: "Sal Priadi",
    album: "MARKERS AND SUCH PENS FLASHDISKS",
    cover: "https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/fa/a8/4c/faa84c4f-0f09-3730-6460-8c53e9dc159d/cover.jpg/600x600bb.jpg",
    duration: 212,
    youtubeId: "mOlx9vm39Pg",
    tags: ["mesra", "kecil", "kecilan", "sal", "priadi"]
  },
  {
    title: "Satu Bulan",
    artist: "Bernadya",
    album: "Sialnya, Hidup Harus Tetap Berjalan",
    cover: "https://is1-ssl.mzstatic.com/image/thumb/Video126/v4/b3/7f/04/b37f04d1-8ead-36df-0e8f-37be5828b625/23UM1IM02870.crop.jpg/600x600bb.jpg",
    duration: 194,
    youtubeId: "z-XHpftdXEE",
    tags: ["satu", "bulan", "berna", "bernadya", "sialnya", "hidup"]
  },
  {
    title: "Berdansalah, Karir Ini Tak Ada Artinya",
    artist: "Hindia",
    album: "Menari Dengan Bayangan",
    cover: "https://is1-ssl.mzstatic.com/image/thumb/Music123/v4/83/f6/8f/83f68f0a-8a30-9653-a3e2-dc37d9714946/cover.jpg/600x600bb.jpg",
    duration: 224,
    youtubeId: "sx2m0ryInTk",
    tags: ["berdansa", "berdansalah", "karir", "tak", "ada", "artinya", "hindia", "baskara"]
  },
  {
    title: "Untungnya, Hidup Harus Tetap Berjalan",
    artist: "Bernadya",
    album: "Sialnya, Hidup Harus Tetap Berjalan",
    cover: "https://is1-ssl.mzstatic.com/image/thumb/Video126/v4/b3/7f/04/b37f04d1-8ead-36df-0e8f-37be5828b625/23UM1IM02870.crop.jpg/600x600bb.jpg",
    duration: 178,
    youtubeId: "eUx-BHUhGLA",
    tags: ["untung", "untungnya", "bernadya", "berna"]
  },
  {
    title: "Evaluasi",
    artist: "Hindia",
    album: "Menari Dengan Bayangan",
    cover: "https://is1-ssl.mzstatic.com/image/thumb/Music123/v4/83/f6/8f/83f68f0a-8a30-9653-a3e2-dc37d9714946/cover.jpg/600x600bb.jpg",
    duration: 204,
    youtubeId: "saXhrw-7rQI",
    tags: ["eval", "evaluasi", "hindia", "baskara", "menari"]
  },
  {
    title: "Tampar",
    artist: "Juicy Luicy",
    album: "Tampar - Single",
    cover: "https://is1-ssl.mzstatic.com/image/thumb/Music126/v4/c1/97/e2/c197e2d2-a9f4-fd0f-f670-de2f88f96879/192641986017_Cover.jpg/600x600bb.jpg",
    duration: 228,
    youtubeId: "qmgA_WejI8w",
    tags: ["tampar", "juicy", "luicy", "jusy"]
  },
  {
    title: "Sialan (feat. Juicy Luicy)",
    artist: "Adrian Khalif, Juicy Luicy",
    album: "HARAP-HARAP EMAS",
    cover: "https://is1-ssl.mzstatic.com/image/thumb/Music116/v4/16/a8/18/16a81850-ca96-0927-a46d-0d9af767006c/196922358449_Cover.jpg/600x600bb.jpg",
    duration: 251,
    youtubeId: "_m6l5nKEGIA",
    tags: ["sialan", "adrian", "khalif", "juicy", "luicy"]
  },
  {
    title: "Mati-Matian",
    artist: "Mahalini",
    album: "Mati-Matian - Single",
    cover: "https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/e6/91/eb/e691eb58-7ae3-cb1b-0a5f-839ad3a010e0/cover.jpg/600x600bb.jpg",
    duration: 247,
    youtubeId: "LAOxuo6pkdo",
    tags: ["mati", "matian", "mati-matian", "mahalini", "lini"]
  },
  {
    title: "Hati-Hati di Jalan",
    artist: "Tulus",
    album: "Manusia",
    cover: "https://is1-ssl.mzstatic.com/image/thumb/Music116/v4/6f/18/10/6f1810e0-2d6a-a456-1362-de607c70408a/cover.jpg/600x600bb.jpg",
    duration: 242,
    youtubeId: "_N6vSc_mT6I",
    tags: ["hati", "jalan", "hati-hati", "tulus", "manusia"]
  },
  {
    title: "Rayuan Perempuan Gila",
    artist: "Nadin Amizah",
    album: "Untuk Dunia, Cinta, dan Kotornya",
    cover: "https://is1-ssl.mzstatic.com/image/thumb/Music126/v4/8d/6f/fa/8d6ffae9-5a5f-75bd-d626-756a539e1b78/cover.jpg/600x600bb.jpg",
    duration: 320,
    youtubeId: "Kk02q89_3Y0",
    tags: ["rayuan", "perempuan", "gila", "nadin", "amizah"]
  },
  {
    title: "Sigar",
    artist: "Denny Caknan",
    album: "Sigar - Single",
    cover: "https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/68/33/7a/68337ac5-981a-de0d-8999-a3505f05642f/cover.jpg/600x600bb.jpg",
    duration: 275,
    youtubeId: "s525A0Bc3z4",
    tags: ["sigar", "denny", "caknan", "koplo"]
  },
  {
    title: "Dan...",
    artist: "Sheila On 7",
    album: "Sheila On 7",
    cover: "https://is1-ssl.mzstatic.com/image/thumb/Music/90/01/6d/mzi.ywjxtlbq.jpg/600x600bb.jpg",
    duration: 288,
    youtubeId: "IWvo2fld3s4",
    tags: ["dan", "sheila", "so7", "duta"]
  },
  {
    title: "Kangen",
    artist: "Dewa 19",
    album: "19",
    cover: "https://is1-ssl.mzstatic.com/image/thumb/Music126/v4/39/59/b0/3959b0f9-d9f1-a458-44db-6d1dd2f60a05/190296432903.jpg/600x600bb.jpg",
    duration: 334,
    youtubeId: "m8cPU4tzGa4",
    tags: ["kangen", "dewa", "dhani", "ari lasso"]
  },
  {
    title: "Cincin",
    artist: "Hindia",
    album: "Lagipula Hidup Akan Berakhir",
    cover: "https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/7f/5f/99/7f5f99c7-1ddd-93cb-9b79-7efec9d6dd53/cover.jpg/600x600bb.jpg",
    duration: 279,
    youtubeId: "S0Kez6MERGE",
    tags: ["cincin", "hindia"]
  },
  {
    title: "Bunga Abadi",
    artist: "Rio Clappy",
    album: "Bunga Abadi - Single",
    cover: "https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/fa/a8/4c/faa84c4f-0f09-3730-6460-8c53e9dc159d/cover.jpg/600x600bb.jpg",
    duration: 212,
    youtubeId: "fPMB2H450iI",
    tags: ["bunga", "abadi", "rio", "clappy"]
  },
  {
    title: "Die With A Smile",
    artist: "Lady Gaga, Bruno Mars",
    album: "Die With A Smile - Single",
    cover: "https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/fa/a8/4c/faa84c4f-0f09-3730-6460-8c53e9dc159d/cover.jpg/600x600bb.jpg",
    duration: 251,
    youtubeId: "kPa7bsKwL-c",
    tags: ["die", "smile", "bruno", "mars", "lady", "gaga"]
  },
  {
    title: "Helena",
    artist: "My Chemical Romance",
    album: "Three Cheers for Sweet Revenge",
    cover: "https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/42/58/f7/4258f7bb-eb5b-62b8-573d-6200df0fe3e1/093624917731.jpg/600x600bb.jpg",
    duration: 206,
    youtubeId: "7SM5laxokpg",
    tags: ["helena", "my", "chemical", "romance", "mcr", "three", "cheers"]
  },
  {
    title: "Welcome to the Black Parade",
    artist: "My Chemical Romance",
    album: "The Black Parade",
    cover: "https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/7e/ac/69/7eac6998-7fa4-f1ab-9601-e8b791c736fa/mzi.fbpszunc.jpg/600x600bb.jpg",
    duration: 311,
    youtubeId: "G-I9csAflBs",
    tags: ["welcome", "black", "parade", "mcr", "my", "chemical", "romance"]
  },
  {
    title: "Baby (feat. Ludacris)",
    artist: "Justin Bieber",
    album: "My World 2.0",
    cover: "https://is1-ssl.mzstatic.com/image/thumb/Music126/v4/73/08/1a/73081a96-0f7c-b5f8-2757-5c17fb714323/12UMGIM31899.rgb.jpg/600x600bb.jpg",
    duration: 214,
    youtubeId: "TpddIBTiDUc",
    tags: ["baby", "justin", "bieber", "ludacris", "pop"]
  },
  {
    title: "Ghost",
    artist: "Justin Bieber",
    album: "Justice",
    cover: "https://is1-ssl.mzstatic.com/image/thumb/Music126/v4/73/08/1a/73081a96-0f7c-b5f8-2757-5c17fb714323/12UMGIM31899.rgb.jpg/600x600bb.jpg",
    duration: 153,
    youtubeId: "Fp8msa5uYsc",
    tags: ["ghost", "justin", "bieber", "justice"]
  },
  {
    title: "Birds of a Feather",
    artist: "Billie Eilish",
    album: "HIT ME HARD AND SOFT",
    cover: "https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/92/9f/69/929f69f1-9977-3a44-d674-11f70c852d1b/24UMGIM36186.rgb.jpg/600x600bb.jpg",
    duration: 196,
    youtubeId: "V9PVRfjEBTI",
    tags: ["birds", "feather", "billie", "eilish", "hit", "hard", "soft"]
  },
  {
    title: "Yellow",
    artist: "Coldplay",
    album: "Parachutes",
    cover: "https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/0c/82/48/0c8248a8-4a5b-d30d-8056-f32d650d2fc9/190295978068.jpg/600x600bb.jpg",
    duration: 269,
    youtubeId: "mRP72Ib2e9I",
    tags: ["yellow", "coldplay", "parachutes", "look", "at", "the", "stars"]
  },
  {
    title: "Bohemian Rhapsody",
    artist: "Queen",
    album: "A Night at the Opera",
    cover: "https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/b0/ca/05/b0ca05aa-29c9-4e01-5a16-f6fa06bce05c/602527594347.jpg/600x600bb.jpg",
    duration: 354,
    youtubeId: "xG16sdjLtc0",
    tags: ["bohemian", "rhapsody", "queen", "freddie", "mercury", "mama"]
  },
  {
    title: "Wonderwall",
    artist: "Oasis",
    album: "(What's the Story) Morning Glory?",
    cover: "https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/91/9d/c6/919dc6db-73f5-48ab-5e68-1d746c3d3042/4550795884898_cover.png/600x600bb.jpg",
    duration: 258,
    youtubeId: "FVdjZYfDuLE",
    tags: ["wonderwall", "oasis", "liam", "gallagher", "today", "is", "gonna"]
  },
  {
    title: "seasons",
    artist: "wave to earth",
    album: "0.1 flaws and all.",
    cover: "https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/fa/c5/61/fac561dc-8db4-b2e9-d3db-6e246da72bfa/5054197890017.jpg/600x600bb.jpg",
    duration: 256,
    youtubeId: "CnVVjLOGVoY",
    tags: ["seasons", "wave", "to", "earth", "korean", "indie", "flaws"]
  },
  {
    title: "SAD!",
    artist: "XXXTENTACION",
    album: "?",
    cover: "https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/bf/16/be/bf16be88-3486-3536-bb15-beaa293ea2eb/00842812106654.rgb.jpg/600x600bb.jpg",
    duration: 166,
    youtubeId: "pgN-vvVVxMA",
    tags: ["sad", "xxxtentacion", "xxx", "tentacion", "who", "am", "i"]
  },
  {
    title: "Moonlight",
    artist: "XXXTENTACION",
    album: "?",
    cover: "https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/bf/16/be/bf16be88-3486-3536-bb15-beaa293ea2eb/00842812106654.rgb.jpg/600x600bb.jpg",
    duration: 135,
    youtubeId: "GX8Hg6kWQYI",
    tags: ["moonlight", "xxxtentacion", "xxx", "tentacion", "spotlight"]
  },
  {
    title: "Jocelyn Flores",
    artist: "XXXTENTACION",
    album: "17",
    cover: "https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/93/ea/a3/93eaa3b6-5fe1-c913-e407-1c39ea9f0f90/888915474635_cover.jpg/600x600bb.jpg",
    duration: 119,
    youtubeId: "FAucVNRx_m0",
    tags: ["jocelyn", "flores", "xxxtentacion", "xxx", "tentacion", "17"]
  },
  {
    title: "changes",
    artist: "XXXTENTACION",
    album: "?",
    cover: "https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/bf/16/be/bf16be88-3486-3536-bb15-beaa293ea2eb/00842812106654.rgb.jpg/600x600bb.jpg",
    duration: 121,
    youtubeId: "f0bbDFRYD_A",
    tags: ["changes", "xxxtentacion", "xxx", "tentacion", "baby"]
  },
  {
    title: "Hope",
    artist: "XXXTENTACION",
    album: "?",
    cover: "https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/bf/16/be/bf16be88-3486-3536-bb15-beaa293ea2eb/00842812106654.rgb.jpg/600x600bb.jpg",
    duration: 110,
    youtubeId: "7PzgK3zYVzU",
    tags: ["hope", "xxxtentacion", "xxx", "tentacion"]
  },
  {
    title: "Look At Me!",
    artist: "XXXTENTACION",
    album: "Revenge",
    cover: "https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/10/7b/25/107b2505-1a8c-a1d2-a74e-5ffbc0f7036a/00842812102144.rgb.jpg/600x600bb.jpg",
    duration: 126,
    youtubeId: "wJGcwEv7838",
    tags: ["look", "at", "me", "xxxtentacion", "xxx", "tentacion"]
  }
];

// Embedded Instant Base64 Fallback Icon (Loads in 0ms, 100% immune to network timeouts/corruptions on Android)
const BRNSIC_APP_ICON_B64 =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAGAAAABgCAYAAADimHc4AAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAADsMAAA7DAcdvqGQAAAkHSURBVHhe7Zx7bE1JGMBvPbp9iNgWm1hBW5V4BYmESPgDZT0SkSyJquci1CNISBB/KolKKCFChXqH3WQlRP+y9QwJJQhCy1Jio5RUF01vv8137p3TOfPN6b3VMzPdZD75JXXvzJy53+/OnDmvGwqFQhWhUOi9xQiY+1BtKBQCixEw944J8Q2LHjD3VoBBrADDWAGGsQIMYwUYxgowjBVgGCvAMFaAYawAw1gBhrECDGMFGMYKMIwVYBgrwDBWgGGsAMO0HQFZWVkwZsxoyBk/3mF8M+Tk5JC/I/VynP+PGzcOhg8fDj169CDbaWOYFZCYmAirV6+GO3fuQH19PQQdtbW1cKe8HLZv3w7Dhg0j228DmBPQu3dvuHXrlpgzddEIcPLkScjOziZ9MYgZAV26dIHHjx9H8tLYGCxhyWuNja6Hjx8/Ql5eHumTIcwI2LWrSE3y44DFihUrSL8MoF9Aeno6fPr0KXgBPt98QrhJwqRfJpH+aUa/gLFjx7oJIMlpaTJj0Uw7GK9fv4bOnTuTPmpEv4CZM2ey7JOkxEpa0GBs2LCB9FEj+gXMmDEjkn/8JyaFmx5YkDKtJuxKxqisrITEHxJJPzVhUAAmQ/i2s7h58yacOnUKHj954UQ8OhgMWrUKNJPTRgQ8CsnQJKQTZs2uWWTkpKgpKTEt3wQYKxdu5b0UxMGBPAjQEjEgwcPSHlcNdXUfPTWCXAkYOzZs4dsVxPmBIg7YYwLFy6Q8u0SEuDp06dSaS5+QsTXxf9Ht3v8+HGyXU2YEyBLRGlpKSnfsWNHqKiokNYJAowjR46Q7WrifyLgmVoBhYWFZLua0C+AHQfIEiETkOgzAvDkmvhaS2FtzJ8/n2xXE/oFuPsAMaE+AmRTkCzE5MYDRrihAbKz+5LtakK/ALxIguf/xcRhxCMAv7WfP3+GlStXwujRo53pQ2wrXjDKysrINjWiXwDSvn17mDt3Lnz79q0psT4C8KJNRUWlp9zWrVs9ZfAqGFspxSuCxdSpU8k2NWJGAOP27duexJaWXiRleAFszp47Zw4pl5b2o3vQxtpsDgzZslczZgVcu3bdTRaG/wjgpiAAWLhwISnHwB3qhw8fmAaSeNbGq1evIDU1ldTXjFoBeCohKysTkpOTyXvI9es3PIm9GGMExCMA6du3L1y6dCkqQT4aqqurnWvFmZmZpL5G1AmYnZsLz549g/pv9fD8+XPIy5tNyty4oUYAY/PmzW4dN/ncmVAMvHCP5XC/JNbXgBoBgwcPdj8gH/g6X04U4D8FfZ8ABFdKjx49cvvgGQnc6e/Lly9Dr169SH3FqBGQn5/f9GGdeTjyIZcvX+4pJ05BfgIqWyEAwateBw8ejHSC9Ys7L8R27n+/eAH9+/cn9RWiQQC34xMF3AhIAN5lsaOwEM6fPw/Lli0jbTByZ+VC9bvqSLZlIgDg5cuX8LO+G7rUCMAkuB+Q+3Biclo+BUUSxwtISAjB77//EXkjGr81M0L69OnjbIcF30fWjytXrkBCQgKpqwDDAsQRcNFvJxxZhrKpYuGCBe77uJR89+6dp50zZ86QdkTWr1sHDQ0Nbj2xr2vWrCF1FKBIwNKl5INhxBIgXQV1pAdi/Ajo1KkTvHnzxtMO3gEntiNj5MiRcPfu3UijXH8xampqIC0tjdQJGEUChBHAEkcEiMtQ3xHgFbCAGwEoAG8v4ds5ceIEacePlJRkKCqiN4ph4CgRyweMIgE+IwB3znw5cRUkEyBeD8CgAsQREL8AxrZt25r6HF2e3r9/X/W+QI2ApbwA7sAnf1nLBcRaBclGwMkWjAAGHhGHG8KedsLhMAwYMICUDRA1AsQpKPp56BQUjwB+HxANOgIEAXHuA3gGDRzoJNxtJ9rn+fPmkbIBokZAPhEQ+TREgLgPkO2EYxwJp6YGIwDryPq8taCAlA0QNQLwYonsw4h3JDMBbIhIR4BkCuJHAC5DWyMAV0LsxB3fX9bW4cOHSZ0AUSNg4sSJTuf5pGDg63w5cQryux7ABMhWQTIB8ayCunbtCkW7ijz9kwk4ffo0qRsgagS0a9cOjh496n4wjJIjJeSMIxXQ/JEwGyneKajlArB+VVVVpE2sx05HSG6VPHbsGKkfIGoEMCZMmACrVq1yHqIT30PIPkA2BTk7Yf9lqEzA0ZIS0g4yYsSImNcJRAE7d+4k7QSIWgGxiEcAuSgfh4Bzf57ztNGtWzfYvXu3+75T1udb7yY/WnTx4sWkTwFiVsDVq1c9iYtXAH+yjayCGgG+fPkCixYtgoyMDCeBr6si77MyUlCEcGYUY8iQIaRPAWJOQEpKinNd1k1cC5ah3hHgFcAn7+vXr+7fJOEikvn/4cOH0KGD0itl+gXgDhpvSeGnH1eAZATIzobyd7KhyKqqJpGiBPf1cDhm0sX6GzduJP0JGP0C8Cl2T2J4ATFWQazcksVL3PeTk5KcC+xie60BAx9n/al7d9KfgNEvYNasWdHsywTIR4B4IIZ31uH8jqchCgoKAk0+gqHh24/oF0DujuZO1kmnIGEZysri3Qzi3B8EGPfu3XPEi31RQBsQgERP/8ruVMN9hiiAJYqFmMTvBaOurg4GDRpE+qEIAwJ8nhHDwPs78RovXz4jow/U1f0rrRMkLKZNm0b6rBADAmQjgEvCgQMHID09cikQ73Ar+6vMt3xQsPZzc3NJfxWjX8DMGfIHNPhk/PP2rXOtFqeD5sq2Fhbv37+HyZMnk75qQL8A8UypeATKJ8Yp08xa/bvh7ojD5wP69etH+qkJ/QJ69uzpeS4gcCRCeVjgD4asX78eQmqv+cZCvwDk7NmzagUIr/GB09q+ffsgIzOD9MsAZgTgQRS7mUqFCFngb0Js2bLF+W06sT8GMSMAGTp0KJSXl4t5CizwN+jwyfu9e/c6O1i/ZxQMY04Agqeap0+fDjt27IBDhw5BcXGxA/7NKC6Wvy6yf/9+54ELvAA0ZcqUtvZN98OsAIsVYBorwDBWgGGsAMNYAYaxAgxjBRjGCjCMFWAYK8AwVoBhrADDWAGGsQIMYwUYxgowjBVgGEdAreQNix4w96GKqAmLfir+A2+IMxNwrGQuAAAAAElFTkSuQmCC";

// Custom Brnsic Loader Component with user-provided white minimalist logo
const BrnsicLoader: React.FC<{ size?: "sm" | "md" | "lg"; text?: string; className?: string }> = ({
  size = "md",
  text = "Memuat audio...",
  className = ""
}) => {
  const logoSize = size === "sm" ? "w-10 h-10" : size === "lg" ? "w-20 h-20" : "w-14 h-14";
  return (
    <div className={`flex flex-col items-center justify-center gap-2.5 ${className}`}>
      <div className="relative flex items-center justify-center">
        {/* Soft neon glow */}
        <div className="absolute inset-0 rounded-full bg-[#1ed760]/20 blur-xl animate-pulse"></div>
        {/* Spinning indicator ring */}
        <div className="absolute -inset-2.5 rounded-full border border-white/15 border-t-[#1ed760] animate-spin"></div>
        {/* Brnsic white minimalist logo provided by user */}
        <img
          src="/app-icon.png"
          alt="Brnsic Loader"
          onError={(e) => { (e.currentTarget as HTMLImageElement).src = BRNSIC_APP_ICON_B64; }}
          className={`${logoSize} rounded-xl object-contain relative z-10 animate-pulse drop-shadow-[0_0_12px_rgba(255,255,255,0.45)]`}
        />
      </div>
      {/* Equalizer bars */}
      <div className="flex items-end gap-1 h-3 z-10 mt-1">
        <span className="w-1 bg-[#1ed760] bar-1 rounded-full"></span>
        <span className="w-1 bg-white bar-2 rounded-full"></span>
        <span className="w-1 bg-[#1ed760] bar-3 rounded-full"></span>
        <span className="w-1 bg-white bar-2 rounded-full"></span>
      </div>
      {text && (
        <span className="text-[11px] font-bold text-white/80 tracking-wide z-10 text-center">{text}</span>
      )}
    </div>
  );
};

function ProfileAvatar({ user }: { user: SafeUser | null }) {
  const [failed, setFailed] = useState<string | null>(null);
  const avatar = user?.avatar;
  if (avatar && avatar !== failed && !avatar.includes("/identicon/")) {
    return <img src={avatar} alt="" className="h-full w-full object-cover" onError={() => setFailed(avatar)} />;
  }
  return <span aria-hidden="true" className="font-black">{(user?.name?.[0] || user?.email?.[0] || "G").toUpperCase()}</span>;
}

// Helper: Taste Profiler Archetype Derivation
const derivePersona = (artistWeights: Record<string, number>, genres?: string[]): string => {
  if (genres && genres.length > 0) {
    const gText = genres.slice(0, 2).join(" & ");
    const sorted = Object.entries(artistWeights).sort((a, b) => b[1] - a[1]);
    if (sorted.length > 0) {
      return `Pencinta ${gText} • Favorit: ${sorted[0][0]}`;
    }
    return `Pencinta ${gText}`;
  }
  const sorted = Object.entries(artistWeights).sort((a, b) => b[1] - a[1]);
  if (sorted.length === 0) return "Penikmat Musik Populer";
  const top = sorted[0][0].toLowerCase();
  if (top.includes("sal priadi") || top.includes("hindia") || top.includes("nadin")) {
    return "Penikmat Indie Pop & Puisi Senja";
  }
  if (top.includes("bernadya") || top.includes("mahalini") || top.includes("juicy")) {
    return "Spesialis Pop Galau & Kisah Cinta";
  }
  if (top.includes("denny") || top.includes("caknan") || top.includes("koplo")) {
    return "Pecinta Dangdut Koplo Modern";
  }
  if (top.includes("sheila") || top.includes("dewa") || top.includes("andra")) {
    return "Pecinta Rock Pop Nostalgia & Legend";
  }
  if (top.includes("bruno") || top.includes("billie") || top.includes("gaga")) {
    return "Pencinta Hits Global & Pop Soul";
  }
  return `Penggemar ${sorted[0][0]}`;
};

// Stable default taste profile: Starts completely clean and neutral
const DEFAULT_INITIAL_TASTE: TasteProfile = {
  userSeed: "brnsic-user-default",
  persona: "Penjelajah Musik",
  artistWeights: {},
  genreWeights: {},
  selectedGenres: [],
  playCounts: {},
  likedArtists: [],
  totalPlays: 0
};

// Initial Cold-Start Taste Profile: Clean fresh slate (learns only from real plays)
const generateInitialTaste = (): TasteProfile => {
  return {
    userSeed: `brnsic-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    persona: "Penjelajah Musik",
    artistWeights: {},
    genreWeights: {},
    playCounts: {},
    likedArtists: [],
    totalPlays: 0
  };
};

// Curated Genres
const GENRES = [
  { name: "Top 50 Indonesia", color: "bg-[#bc5900]" },
  { name: "Paling Sering Diputar", color: "bg-[#006450]" },
  { name: "Viral Indonesia", color: "bg-[#e8115b]" },
  { name: "Top Global 50", color: "bg-[#1e3264]" },
  { name: "Pop Indonesia", color: "bg-[#148a08]" },
  { name: "Indie Lokal", color: "bg-[#608108]" },
  { name: "Dangdut & Koplo", color: "bg-[#8d67ab]" },
  { name: "Hip-Hop / Rap", color: "bg-[#ba5d07]" },
  { name: "Rock & Alternatif", color: "bg-[#e91429]" },
  { name: "K-Pop Worldwide", color: "bg-[#dc148c]" },
  { name: "Akustik Santai", color: "bg-[#477d95]" },
  { name: "Nostalgia 2000-an", color: "bg-[#503750]" }
];

// Cold-Start Onboarding Candidates for New & Existing Users (63 Top Global & Indonesian Artists with 100% Verified HD Covers)
const ONBOARDING_ARTISTS = [
  {
    name: "Sal Priadi",
    sub: "Indie Pop",
    img: "https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/fa/a8/4c/faa84c4f-0f09-3730-6460-8c53e9dc159d/cover.jpg/600x600bb.jpg"
  },
  {
    name: "Bernadya",
    sub: "Pop Galau",
    img: "https://is1-ssl.mzstatic.com/image/thumb/Music116/v4/d8/bb/8c/d8bb8c81-ddb9-e427-a18b-c385afae12c2/23UMGIM65225.rgb.jpg/600x600bb.jpg"
  },
  {
    name: "Hindia",
    sub: "Indie Rock",
    img: "https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/57/f8/d2/57f8d295-5ea9-f7b2-70ff-9494ce50fc5c/cover.jpg/600x600bb.jpg"
  },
  {
    name: "Justin Bieber",
    sub: "Global Pop",
    img: "https://is1-ssl.mzstatic.com/image/thumb/Music126/v4/73/08/1a/73081a96-0f7c-b5f8-2757-5c17fb714323/12UMGIM31899.rgb.jpg/600x600bb.jpg"
  },
  {
    name: "Bruno Mars",
    sub: "Global Pop",
    img: "https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/ed/46/bf/ed46bf4e-7cb9-965a-54f3-03059977fe6c/075679589293.jpg/600x600bb.jpg"
  },
  {
    name: "Taylor Swift",
    sub: "Global Pop",
    img: "https://is1-ssl.mzstatic.com/image/thumb/Music125/v4/49/3d/ab/493dab54-f920-9043-6181-80993b8116c9/19UMGIM53909.rgb.jpg/600x600bb.jpg"
  },
  {
    name: "Billie Eilish",
    sub: "Alt Pop",
    img: "https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/92/9f/69/929f69f1-9977-3a44-d674-11f70c852d1b/24UMGIM36186.rgb.jpg/600x600bb.jpg"
  },
  {
    name: "The Weeknd",
    sub: "R&B / Pop",
    img: "https://is1-ssl.mzstatic.com/image/thumb/Music116/v4/db/28/e7/db28e7c3-f53a-76c8-eaa4-d92a22e4f160/23UMGIM72115.rgb.jpg/600x600bb.jpg"
  },
  {
    name: "Coldplay",
    sub: "Alt Rock",
    img: "https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/0c/82/48/0c8248a8-4a5b-d30d-8056-f32d650d2fc9/190295978068.jpg/600x600bb.jpg"
  },
  {
    name: "Ed Sheeran",
    sub: "Pop Acoustic",
    img: "https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/f0/bc/a9/f0bca9a9-47bc-ec59-0f28-361b7ef5bfde/12UMDIM01011.rgb.jpg/600x600bb.jpg"
  },
  {
    name: "Ariana Grande",
    sub: "Pop R&B",
    img: "https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/d6/21/2d/d6212d80-242c-3ddb-8b66-a722b3937b79/26UM1IM38195.rgb.jpg/600x600bb.jpg"
  },
  {
    name: "Olivia Rodrigo",
    sub: "Pop Rock",
    img: "https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/1d/1b/f9/1d1bf9b1-44c6-9a6c-6ffb-c158488c06ce/26UMGIM39303.rgb.jpg/600x600bb.jpg"
  },
  {
    name: "Sabrina Carpenter",
    sub: "Pop Dance",
    img: "https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/ae/c6/58/aec6589c-f5cf-0d81-2727-bc8775e34049/25UMGIM76990.rgb.jpg/600x600bb.jpg"
  },
  {
    name: "Dua Lipa",
    sub: "Pop Dance",
    img: "https://is1-ssl.mzstatic.com/image/thumb/Music126/v4/82/89/15/828915ea-d716-61c4-3de7-ef00c1f800fb/5054197853630.jpg/600x600bb.jpg"
  },
  {
    name: "NIKI",
    sub: "R&B / Soul",
    img: "https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/6e/ff/43/6eff434b-8a53-3704-41d9-9cf34cb57f41/190296083709.jpg/600x600bb.jpg"
  },
  {
    name: "BTS",
    sub: "K-Pop",
    img: "https://is1-ssl.mzstatic.com/image/thumb/Music116/v4/ce/fb/eb/cefbebd4-d53b-8d6c-33cf-2ee55408bd79/8804775077494_Cover.jpg/600x600bb.jpg"
  },
  {
    name: "BLACKPINK",
    sub: "K-Pop",
    img: "https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/ee/5e/74/ee5e747e-52e5-458c-e850-0ed3d703b184/8809519880736.jpg/600x600bb.jpg"
  },
  {
    name: "NewJeans",
    sub: "K-Pop / R&B",
    img: "https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/ab/ce/d6/abced6f6-2b90-c230-eb4b-e146734a3a22/196922907821_Cover.jpg/600x600bb.jpg"
  },
  {
    name: "Post Malone",
    sub: "Hip-Hop / Pop",
    img: "https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/cd/78/35/cd783589-6ab9-8d51-d99e-308bee672e6f/26UM1IM40196.rgb.jpg/600x600bb.jpg"
  },
  {
    name: "Maroon 5",
    sub: "Pop Rock",
    img: "https://is1-ssl.mzstatic.com/image/thumb/Music122/v4/d3/b1/f9/d3b1f91c-f2c0-7cc8-97fb-035db64b0ab2/12UMGIM26179.rgb.jpg/600x600bb.jpg"
  },
  {
    name: "Harry Styles",
    sub: "Pop",
    img: "https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/07/41/6a/07416a78-38b9-2d47-7ce8-8a52a44c510f/196874010112.jpg/600x600bb.jpg"
  },
  {
    name: "Eminem",
    sub: "Hip-Hop/Rap",
    img: "https://is1-ssl.mzstatic.com/image/thumb/Music126/v4/27/79/d5/2779d529-ff10-c15d-1c50-08cd46dd1237/06UMGIM17625.rgb.jpg/600x600bb.jpg"
  },
  {
    name: "XXXTENTACION",
    sub: "Hip-Hop / Rap",
    img: "https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/bf/16/be/bf16be88-3486-3536-bb15-beaa293ea2eb/00842812106654.rgb.jpg/600x600bb.jpg"
  },
  {
    name: "Juice WRLD",
    sub: "Hip-Hop / Rap",
    img: "https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/37/c4/86/37c48601-e236-fa90-2529-679951660ca3/00602508892404.rgb.jpg/600x600bb.jpg"
  },
  {
    name: "Travis Scott",
    sub: "Trap / Hip-Hop",
    img: "https://is1-ssl.mzstatic.com/image/thumb/Music126/v4/a4/09/b3/a409b30c-7833-c2c5-115f-6a9c1c5ce1d2/196871344406.jpg/600x600bb.jpg"
  },
  {
    name: "Drake",
    sub: "Hip-Hop / R&B",
    img: "https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/bb/6d/8f/bb6d8f67-6d04-10b5-dd62-eb5809ac54fc/00602567879152.rgb.jpg/600x600bb.jpg"
  },
  {
    name: "Kendrick Lamar",
    sub: "Hip-Hop / Rap",
    img: "https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/50/c2/cc/50c2cc95-3658-9417-0d4b-831abde44ba1/24UM1IM28978.rgb.jpg/600x600bb.jpg"
  },
  {
    name: "Rex Orange County",
    sub: "Indie Pop",
    img: "https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/c0/80/be/c080be0b-c579-4dba-27a1-8ac82768e1f2/885288429602.jpg/600x600bb.jpg"
  },
  {
    name: "wave to earth",
    sub: "Indie Rock",
    img: "https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/fa/c5/61/fac561dc-8db4-b2e9-d3db-6e246da72bfa/5054197890017.jpg/600x600bb.jpg"
  },
  {
    name: "SZA",
    sub: "R&B / Soul",
    img: "https://is1-ssl.mzstatic.com/image/thumb/Music122/v4/bd/3b/a9/bd3ba9fb-9609-144f-bcfe-ead67b5f6ab3/196589564931.jpg/600x600bb.jpg"
  },
  {
    name: "Avicii",
    sub: "EDM / Dance",
    img: "https://is1-ssl.mzstatic.com/image/thumb/Music126/v4/35/4d/a0/354da058-972b-dcf9-feec-609895ba8cb2/14UMGIM56567.rgb.jpg/600x600bb.jpg"
  },
  {
    name: "Martin Garrix",
    sub: "EDM / Dance",
    img: "https://is1-ssl.mzstatic.com/image/thumb/Music116/v4/6e/1e/f0/6e1ef055-195a-bb73-d5a8-5926058366a5/8712944577525.png/600x600bb.jpg"
  },
  {
    name: "Alan Walker",
    sub: "EDM / Dance",
    img: "https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/95/14/0d/95140deb-c17e-c44d-b4dc-7fbabf47bee8/8721639532428.png/600x600bb.jpg"
  },
  {
    name: "Queen",
    sub: "Classic Rock",
    img: "https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/b0/ca/05/b0ca05aa-29c9-4e01-5a16-f6fa06bce05c/602527594347.jpg/600x600bb.jpg"
  },
  {
    name: "Oasis",
    sub: "Britpop Rock",
    img: "https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/91/9d/c6/919dc6db-73f5-48ab-5e68-1d746c3d3042/4550795884898_cover.png/600x600bb.jpg"
  },
  {
    name: "Nadin Amizah",
    sub: "Folk Akustik",
    img: "https://is1-ssl.mzstatic.com/image/thumb/Music124/v4/1d/10/9b/1d109b17-1bbf-1894-e774-4d9ad6baa7b3/cover.jpg/600x600bb.jpg"
  },
  {
    name: "Sheila On 7",
    sub: "Pop Rock",
    img: "https://is1-ssl.mzstatic.com/image/thumb/Music/ce/e0/61/mzi.jgqtztab.jpg/600x600bb.jpg"
  },
  {
    name: "Dewa 19",
    sub: "Rock Legend",
    img: "https://is1-ssl.mzstatic.com/image/thumb/Features/v4/64/35/40/643540a2-a05e-3e86-d9ee-da970c76cf8e/V4HttpAssetRepositoryClient-ticket.fxqmvnbz.jpg-3996104797570655989.jpg/600x600bb.jpg"
  },
  {
    name: "Juicy Luicy",
    sub: "Pop Acoustic",
    img: "https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/26/0c/be/260cbe21-9d2d-a2ab-3391-f8fde6ad6840/198704005169_Cover.jpg/600x600bb.jpg"
  },
  {
    name: "Mahalini",
    sub: "Pop Ballad",
    img: "https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/bb/dd/66/bbdd66d0-f0f4-bad8-b15b-ef0b8754da5b/cover.jpg/600x600bb.jpg"
  },
  {
    name: "Tulus",
    sub: "Pop Soul",
    img: "https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/bb/12/3e/bb123e64-7747-78f3-ce81-8b04bfe30e73/cover.jpg/600x600bb.jpg"
  },
  {
    name: "Tiara Andini",
    sub: "Pop Indonesia",
    img: "https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/b2/3e/83/b23e83c3-2abf-28ec-3d04-f51d96ae5284/21UM1IM53102.rgb.jpg/600x600bb.jpg"
  },
  {
    name: "Lyodra",
    sub: "Pop Ballad",
    img: "https://is1-ssl.mzstatic.com/image/thumb/Music125/v4/5f/4f/68/5f4f6824-86e0-0efa-a2c9-9fbd104b0470/21UMGIM62551.rgb.jpg/600x600bb.jpg"
  },
  {
    name: "Denny Caknan",
    sub: "Dangdut Koplo",
    img: "https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/f5/f3/47/f5f3479e-06f4-27cd-4784-15b762104f9d/cover.jpg/600x600bb.jpg"
  },
  {
    name: "Guyon Waton",
    sub: "Koplo Jawa",
    img: "https://is1-ssl.mzstatic.com/image/thumb/Music126/v4/fb/0f/9e/fb0f9e09-0a2b-6d5b-0c70-063c3e2fe1e8/cover.jpg/600x600bb.jpg"
  },
  {
    name: "Happy Asmara",
    sub: "Dangdut Koplo",
    img: "https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/ff/12/95/ff129584-32d7-9e77-00a4-f3d3cf5a96e4/cover.jpg/600x600bb.jpg"
  },
  {
    name: "NDX A.K.A.",
    sub: "Hip Hop Dangdut",
    img: "https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/4a/98/eb/4a98eba2-bbfd-b4ca-7afc-1ac7e3534e2a/5566.jpg/600x600bb.jpg"
  },
  {
    name: "For Revenge",
    sub: "Modern Rock",
    img: "https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/70/0f/eb/700feb8e-04ab-9302-8f10-47df720e9121/196872239584.jpg/600x600bb.jpg"
  },
  {
    name: "Feast",
    sub: "Indie Rock",
    img: "https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/07/95/66/07956604-57ed-5a20-3c98-536c847f8ac2/cover.jpg/600x600bb.jpg"
  },
  {
    name: "Pamungkas",
    sub: "Indie Pop",
    img: "https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/70/60/77/70607770-6c49-ed4f-9827-503eee681c58/8721465617283.png/600x600bb.jpg"
  },
  {
    name: "Fourtwnty",
    sub: "Indie Folk",
    img: "https://is1-ssl.mzstatic.com/image/thumb/Music112/v4/12/67/6a/12676ab7-6d68-0dac-a3ee-aee732198f53/859761675336_cover.jpg/600x600bb.jpg"
  },
  {
    name: "Rio Clappy",
    sub: "Indie Pop",
    img: "https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/bd/88/3d/bd883d83-fa7c-ada2-c750-8e2014c225a9/5654.jpg/600x600bb.jpg"
  },
  {
    name: "Nadhif Basalamah",
    sub: "Pop Soul",
    img: "https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/9c/56/76/9c567682-493a-1063-d424-14232fea7828/cover.jpg/600x600bb.jpg"
  },
  {
    name: "Raisa",
    sub: "Pop R&B",
    img: "https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/e3/c5/de/e3c5dec9-330c-22d0-6671-42bed632f5b2/25UMGIM58920.rgb.jpg/600x600bb.jpg"
  },
  {
    name: "Kunto Aji",
    sub: "Indie Folk",
    img: "https://is1-ssl.mzstatic.com/image/thumb/Music123/v4/c1/32/07/c13207c5-316a-a5e3-863a-29d4b70419aa/20UMGIM30613.rgb.jpg/600x600bb.jpg"
  },
  {
    name: "Yura Yunita",
    sub: "Pop Soul",
    img: "https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/36/da/2f/36da2fee-3e4c-fbc9-aa92-4db1216b907f/cover.jpg/600x600bb.jpg"
  },
  {
    name: "Adrian Khalif",
    sub: "R&B Indonesia",
    img: "https://is1-ssl.mzstatic.com/image/thumb/Music116/v4/16/a8/18/16a81850-ca96-0927-a46d-0d9af767006c/196922358449_Cover.jpg/600x600bb.jpg"
  },
  {
    name: "Fabio Asher",
    sub: "Pop Ballad",
    img: "https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/a5/04/00/a504005b-61ad-0d6d-9109-2764eeceb549/5447.jpg/600x600bb.jpg"
  },
  {
    name: "Ziva Magnolya",
    sub: "Pop Indonesia",
    img: "https://is1-ssl.mzstatic.com/image/thumb/Music126/v4/aa/03/6b/aa036b46-c982-325e-4c4e-6dabef961760/23UMGIM61528.rgb.jpg/600x600bb.jpg"
  },
  {
    name: "Rizky Febian",
    sub: "Pop R&B",
    img: "https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/b8/88/0d/b8880d04-e5a6-acc3-25d0-424d6ae806f4/198704756115_Cover.jpg/600x600bb.jpg"
  },
  {
    name: "Keisya Levronka",
    sub: "Pop Ballad",
    img: "https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/50/a3/cf/50a3cf82-3048-9758-cae6-c91fc6104bd0/26UMGIM31653.rgb.jpg/600x600bb.jpg"
  },
  {
    name: "Anggi Marito",
    sub: "Pop Ballad",
    img: "https://is1-ssl.mzstatic.com/image/thumb/Music112/v4/59/b4/b8/59b4b872-6c07-242b-4a46-dffd4aa22f77/22UM1IM34409.rgb.jpg/600x600bb.jpg"
  },
  {
    name: "Idgitaf",
    sub: "Indie Pop",
    img: "https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/78/d2/b3/78d2b35f-8a06-9449-4d95-9416e16b206f/cover.jpg/600x600bb.jpg"
  },
  {
    name: "Barasuara",
    sub: "Indie Rock",
    img: "https://is1-ssl.mzstatic.com/image/thumb/Music116/v4/32/e0/62/32e06291-5849-ee28-bdfa-4fcbe8c76730/859776425711_cover.jpg/600x600bb.jpg"
  },
  {
    name: "Padi",
    sub: "Rock Indonesia",
    img: "https://is1-ssl.mzstatic.com/image/thumb/Music/f9/5d/f9/mzi.cqsqbhcm.jpg/600x600bb.jpg"
  },
  {
    name: "Noah",
    sub: "Pop Rock",
    img: "https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/3f/0b/52/3f0b5222-7709-df06-aa80-83bbf7225779/24UMGIM29039.rgb.jpg/600x600bb.jpg"
  }
];

const ONBOARDING_GENRES = [
  "Pop Indonesia",
  "Indie Senja",
  "Dangdut Koplo",
  "Pop Galau",
  "Rock Nostalgia",
  "Hits Global",
  "Akustik Santai",
  "Viral TikTok"
];

// Quick lookup for verified official YouTube video IDs (Strict artist + title match so other artists are NEVER hijacked)
const getVerifiedVideoId = (title: string, artist: string): string | undefined => {
  const normT = (title || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
  const normA = (artist || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
  const primaryA = normA.split(/\s*(?:,|&|feat|ft|x)\s*/)[0]?.trim() || normA;

  // 1. Exact title & artist match
  for (const item of POPULAR_SEARCH_CATALOG) {
    const itemT = item.title.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
    const itemA = item.artist.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
    if (
      itemT === normT &&
      normA &&
      (normA.includes(itemA) || itemA.includes(normA) || (primaryA && itemA.includes(primaryA)))
    ) {
      return item.youtubeId;
    }
  }

  // 2. Title-only fallback ONLY if no artist was supplied
  if (!normA) {
    for (const item of POPULAR_SEARCH_CATALOG) {
      const itemT = item.title.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
      if (itemT === normT && itemT.length >= 4) {
        return item.youtubeId;
      }
    }
  }

  return undefined;
};

// Helper to normalize any song object (iTunes, YouTube, custom playlist) into strict Track
const normalizeSong = (raw: any): Track => {
  if (!raw) return DEFAULT_CATALOG[0];
  const title = (raw.title || raw.trackName || raw.name || "Lagu Musik").toString().trim();
  const artist = (raw.artist || raw.artistName || "Brnsic Artist").toString().trim();
  const cover =
    raw.cover ||
    raw.albumCover ||
    raw.albumImg ||
    raw.artworkUrl100 ||
    raw.artworkUrl60 ||
    raw.image ||
    raw.canvasImg ||
    FALLBACK_COVER;
  const album = (raw.album || raw.collectionName || "Single").toString().trim();
  const duration =
    typeof raw.duration === "number" && raw.duration > 0
      ? raw.duration
      : typeof raw.trackTimeMillis === "number" && raw.trackTimeMillis > 0
      ? Math.round(raw.trackTimeMillis / 1000)
      : 210;
  const id = (raw.id || raw.trackId || `track-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`).toString();
  const youtubeId = raw.youtubeId || getVerifiedVideoId(title, artist);
  const plays = raw.plays;
  const collectionId = raw.collectionId;
  const lyrics = trackLyrics(raw.lyrics);
  const lyricsSynced =
    typeof raw.lyricsSynced === "boolean"
      ? raw.lyricsSynced
      : hasTimestampedLyrics(lyrics);

  return {
    id,
    title,
    artist,
    album,
    duration,
    cover,
    canvasImg: cover,
    youtubeId,
    plays,
    collectionId,
    lyrics,
    lyricsSynced,
    isSmartRecommendation: Boolean(raw.isSmartRecommendation)
  };
};

function trackLyrics(lyrics: unknown): LyricLine[] {
  return Array.isArray(lyrics) && !lyrics.some((line) =>
    line?.text === "Menyiapkan lirik sinkron & streaming audio..."
  ) ? lyrics : [];
}

function hasTimestampedLyrics(lyrics: LyricLine[]): boolean {
  return lyrics.some((line) => typeof line?.time === "number" && Number.isFinite(line.time) && line.time > 0);
}

// Mersenne Twister (MT19937) PRNG implementation - the exact RNG algorithm used by Spotify
class MersenneTwister {
  private mt = new Uint32Array(624);
  private mti = 625;

  constructor(seed: number = Date.now()) {
    this.init(seed);
  }

  init(seed: number) {
    this.mt[0] = seed >>> 0;
    for (this.mti = 1; this.mti < 624; this.mti++) {
      const s = this.mt[this.mti - 1] ^ (this.mt[this.mti - 1] >>> 30);
      this.mt[this.mti] =
        (((((s & 0xffff0000) >>> 16) * 1812433253) << 16) +
          (s & 0x0000ffff) * 1812433253 +
          this.mti) >>>
        0;
    }
  }

  random(): number {
    let y: number;
    const mag01 = [0x0, 0x9908b0df];
    if (this.mti >= 624) {
      let kk: number;
      for (kk = 0; kk < 624 - 397; kk++) {
        y = (this.mt[kk] & 0x80000000) | (this.mt[kk + 1] & 0x7fffffff);
        this.mt[kk] = this.mt[kk + 397] ^ (y >>> 1) ^ mag01[y & 0x1];
      }
      for (; kk < 623; kk++) {
        y = (this.mt[kk] & 0x80000000) | (this.mt[kk + 1] & 0x7fffffff);
        this.mt[kk] = this.mt[kk + (397 - 624)] ^ (y >>> 1) ^ mag01[y & 0x1];
      }
      y = (this.mt[623] & 0x80000000) | (this.mt[0] & 0x7fffffff);
      this.mt[623] = this.mt[396] ^ (y >>> 1) ^ mag01[y & 0x1];
      this.mti = 0;
    }
    y = this.mt[this.mti++];
    y ^= y >>> 11;
    y ^= (y << 7) & 0x9d2c5680;
    y ^= (y << 15) & 0xefc60000;
    y ^= y >>> 18;
    return (y >>> 0) / 4294967296;
  }
}

// Spotify-grade Balanced Dispersion Shuffle with "Fewer Repeats" (Mersenne Twister Engine)
// 1. Keeps songs within the playlist's relevant genre (Standard Shuffle)
// 2. Spaces out artists to prevent clumping (Balanced Dispersion)
// 3. Evaluates multiple candidate orders and picks the one minimizing repeats of recently played songs (Fewer Repeats)
const fisherYatesShuffle = <T,>(items: T[], rngFn: () => number): T[] => {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rngFn() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
};

const balancedShuffle = (tracks: any[], playedTitles: Set<string>): any[] => {
  if (tracks.length <= 2) {
    return fisherYatesShuffle(tracks, Math.random);
  }

  const rng = new MersenneTwister(Date.now() + Math.floor(Math.random() * 10000));

  let bestCandidate: any[] = [];
  let lowestPenalty = Infinity;

  const candidateCount = Math.min(12, Math.max(4, tracks.length));

  for (let c = 0; c < candidateCount; c++) {
    // 1. Group tracks by artist to prevent artist clumping
    const artistBuckets: Record<string, any[]> = {};
    for (const track of tracks) {
      const artist = (track.artist || track.artistName || "Artist").toLowerCase().trim();
      if (!artistBuckets[artist]) artistBuckets[artist] = [];
      artistBuckets[artist].push(track);
    }

    // 2. Distribute each artist's songs evenly across [0, 1) with a random phase offset
    // so single-track artists don't clump at the start of the queue
    const weighted: Array<{ track: any; sortKey: number }> = [];
    for (const bucket of Object.values(artistBuckets)) {
      const len = bucket.length;
      const shuffledBucket = fisherYatesShuffle(bucket, () => rng.random());
      const phaseOffset = rng.random();
      shuffledBucket.forEach((track, i) => {
        const baseRatio = ((phaseOffset + i + rng.random() * 0.4) / len) % 1;
        weighted.push({ track, sortKey: baseRatio });
      });
    }

    weighted.sort((a, b) => a.sortKey - b.sortKey);
    const candidate = weighted.map((w) => w.track);

    // 3. Score permutation penalty: "Fewer Repeats" + artist spacing
    let penalty = 0;
    const earlyCutoff = Math.ceil(candidate.length * 0.6);
    for (let i = 0; i < candidate.length; i++) {
      const cleanTitle = (candidate[i].title || candidate[i].trackName || "").toLowerCase().trim();
      if (playedTitles.has(cleanTitle)) {
        penalty += i < earlyCutoff ? (earlyCutoff - i) * 3 : 1;
      }
    }

    // Penalize adjacent or near-adjacent songs by the exact same artist
    for (let i = 1; i < candidate.length; i++) {
      const currArtist = (candidate[i].artist || candidate[i].artistName || "").toLowerCase().trim();
      const prevArtist = (candidate[i - 1].artist || candidate[i - 1].artistName || "").toLowerCase().trim();
      if (currArtist && currArtist === prevArtist) {
        penalty += 6;
      } else if (i >= 2) {
        const prev2Artist = (candidate[i - 2].artist || candidate[i - 2].artistName || "").toLowerCase().trim();
        if (currArtist && currArtist === prev2Artist) {
          penalty += 2.5;
        }
      }
    }

    if (penalty < lowestPenalty) {
      lowestPenalty = penalty;
      bestCandidate = candidate;
    }
  }

  return bestCandidate.length > 0 ? bestCandidate : tracks;
};

// Spotify-grade Hybrid Smart Recommendation Candidate Finder
// Spotify Deep Learning Latent Factor & Multi-Armed Bandit Smart Shuffle Engine
const getSmartShuffleCandidates = (
  currentSeed: any,
  existingQueue: any[],
  playedTitles: Set<string>,
  taste: TasteProfile,
  catalogs: { related: any[]; topIndo: any[]; mostPlayed: any[]; globalTrending: any[] },
  countNeeded: number,
  dislikedTitles: string[] = [],
  userVector?: FeatureVector
): any[] => {
  const existingSet = new Set(
    existingQueue.map((s) => ((s.title || s.trackName || "") as string).toLowerCase().trim())
  );

  // Prefer unplayed related tracks so Smart Shuffle stays in the current musical vibe
  const unplayedRelated = (catalogs.related || []).filter((t) => {
    const cleanT = ((t.title || t.trackName || "") as string).toLowerCase().trim();
    return cleanT && !existingSet.has(cleanT) && !playedTitles.has(cleanT);
  });

  const seedVec = currentSeed ? extractTrackFeatureVector(currentSeed) : null;
  const fallbackCombined = [
    ...catalogs.related,
    ...catalogs.topIndo,
    ...catalogs.mostPlayed,
    ...catalogs.globalTrending
  ];
  const genreMatchedFallback = seedVec
    ? fallbackCombined.filter((t) => computeCosineSimilarity(seedVec, extractTrackFeatureVector(t)) >= 0.78)
    : fallbackCombined;

  const rawPool =
    unplayedRelated.length >= 3
      ? unplayedRelated
      : genreMatchedFallback.length >= 3
      ? genreMatchedFallback
      : fallbackCombined;

  const activeVector =
    userVector ||
    buildTasteVectorFromHistory(
      taste.artistWeights || {},
      taste.likedArtists || [],
      taste.selectedGenres || []
    );

  const cooldownList = Array.from(playedTitles);
  const candidates = rawPool.filter((t) => {
    const cleanT = ((t.title || t.trackName || "") as string).toLowerCase().trim();
    return cleanT && !existingSet.has(cleanT);
  });

  const recentArtists = [
    currentSeed?.artist,
    ...existingQueue.slice(-2).map((s) => s?.artist)
  ].filter(Boolean) as string[];

  const ranked = rankTracksByDeepLearning(
    activeVector,
    candidates,
    cooldownList,
    dislikedTitles,
    countNeeded,
    false,
    [],
    {
      seedTrack: currentSeed,
      seedWeight: 0.82,
      artistWeights: taste.artistWeights,
      playCounts: taste.playCounts,
      maxPerArtist: 2,
      diversityWeight: 0.4,
      recentArtists
    }
  );

  return ranked.map((t) => ({
    ...normalizeSong(t),
    isSmartRecommendation: true
  }));
};

declare global {
  interface Window {
    YT: any;
    onYouTubeIframeAPIReady: () => void;
  }
}

export default function BrnsicMusicPage() {
  // 2. Playback State - Restores from cache or starts fresh
  const [currentTrack, setCurrentTrack] = useState<Track>(() => {
    if (typeof window !== "undefined") {
      try {
        const cached = localStorage.getItem("brnsic_cached_track");
        if (cached) {
          const parsed = JSON.parse(cached);
          if (parsed && parsed.title) {
            if (!parsed.youtubeId) {
              const matched = getVerifiedVideoId(parsed.title, parsed.artist);
              if (matched) parsed.youtubeId = matched;
            }
            const cachedLyrics = trackLyrics(parsed.lyrics);
            return {
              ...parsed,
              lyrics: cachedLyrics,
              lyricsSynced: typeof parsed.lyricsSynced === "boolean" ? parsed.lyricsSynced : hasTimestampedLyrics(cachedLyrics)
            };
          }
        }
      } catch (e) {}
    }
    return normalizeSong(DEFAULT_CATALOG[0]);
  });
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [playbackClock] = useState(createPlaybackClock);
  const currentTimeRef = useRef<number>(0);
  const [volume, setVolume] = useState<number>(0.8);
  const volumeRef = useRef<number>(0.8);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const isMutedRef = useRef<boolean>(false);
  const [isLoadingSong, setIsLoadingSong] = useState<boolean>(false);

  // 3. Repeat & Loop Mode: "off" (default - never repeat!), "all" (repeat list), "one" (repeat single track)
  const [repeatMode, setRepeatMode] = useState<"off" | "all" | "one">("off");
  const [isAlbumLoopMode, setIsAlbumLoopMode] = useState<boolean>(false);

  // 4. Dedicated Queue Engine (Solves endless repeating loop!)
  const [activeQueue, setActiveQueue] = useState<any[]>([]);
  const [activeQueueIndex, setActiveQueueIndex] = useState<number>(0);
  const [relatedQueue, setRelatedQueue] = useState<any[]>([]);
  const [activeAlbumTracks, setActiveAlbumTracks] = useState<any[]>([]);
  const [albumData, setAlbumData] = useState<any | null>(null);

  // 5. Liked & Disliked Songs (Independent state stored in localStorage)
  const [likedSongIds, setLikedSongIds] = useState<string[]>([]);
  const [dislikedSongIds, setDislikedSongIds] = useState<string[]>([]);
  const [dislikedTracks, setDislikedTracks] = useState<Track[]>([]);
  const [hasUserStartedPlayback, setHasUserStartedPlayback] = useState<boolean>(false);
  const [onboardingSearch, setOnboardingSearch] = useState<string>("");
  const recentHistoryRef = useRef<string[]>([]);

  // 6. User Custom Playlists
  const [userPlaylists, setUserPlaylists] = useState<UserPlaylist[]>([]);
  const playlistWritesRef = useRef<Promise<void>>(Promise.resolve());
  const uploadedPlaylistCoversRef = useRef(new Map<string, string>());
  const [activeCustomPlaylist, setActiveCustomPlaylist] = useState<UserPlaylist | null>(null);
  const [isCreatePlaylistModalOpen, setIsCreatePlaylistModalOpen] = useState<boolean>(false);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState<boolean>(false);
  const [newPlaylistName, setNewPlaylistName] = useState<string>("");
  const [songToAddToPlaylist, setSongToAddToPlaylist] = useState<any | null>(null);
  const [songActionMenu, setSongActionMenu] = useState<{ song: any; playlistId?: string } | null>(null);
  const [topArtistShelfTracks, setTopArtistShelfTracks] = useState<any[]>([]);
  const [searchCorrectedQuery, setSearchCorrectedQuery] = useState<string | null>(null);

  // 7. Charts & Navigation State
  const [indonesiaTop50, setIndonesiaTop50] = useState<TrendingSong[]>([]);
  const [mostPlayedIndonesia, setMostPlayedIndonesia] = useState<TrendingSong[]>([]);
  const [userMostPlayedTracks, setUserMostPlayedTracks] = useState<any[]>([]);
  const [viralIndonesia, setViralIndonesia] = useState<TrendingSong[]>([]);
  const [globalTrending, setGlobalTrending] = useState<TrendingSong[]>([]);
  const [popularArtists, setPopularArtists] = useState<TrendingArtist[]>([]);
  const [lastChartUpdated, setLastChartUpdated] = useState<string>("Baru saja");

  const [currentView, setCurrentView] = useState<
    | "home"
    | "search"
    | "now-playing"
    | "top50-indo"
    | "most-played-indo"
    | "viral-indo"
    | "top50-global"
    | "bruno-radio"
    | "album"
    | "custom-playlist"
    | "queue"
    | "liked"
    | "disliked"
    | "playlists"
  >("home");
  const [homeFilter, setHomeFilter] = useState<"all" | "top-indo" | "most-played" | "viral" | "global">("all");
  const [selectedMood, setSelectedMood] = useState<
    "all" | "energetic" | "cheerful" | "chill" | "nostalgia" | "focus" | "melancholy"
  >("all");

  // 8. Mobile & Fullscreen State
  const [isMobilePlayerOpen, setIsMobilePlayerOpen] = useState<boolean>(false);
  const [mobileTab, setMobileTab] = useState<"queue" | "now-playing">("now-playing");
  const [mobileNavTab, setMobileNavTab] = useState<"home" | "search" | "library" | "liked">("home");
  const [isZoomed, setIsZoomed] = useState<boolean>(false);
  const [zoomMode, setZoomMode] = useState<"both" | "lyrics-only" | "video-only">("both");

  // 9. Instant Live Search State (Spotify + YouTube Music Grade)
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [searchTopResult, setSearchTopResult] = useState<any | null>(null);
  const [searchArtists, setSearchArtists] = useState<any[]>([]);
  const [searchAlbums, setSearchAlbums] = useState<any[]>([]);
  const [searchSuggestions, setSearchSuggestions] = useState<string[]>([]);
  const [liveSuggestQueries, setLiveSuggestQueries] = useState<string[]>([]);
  const [liveSuggestEntities, setLiveSuggestEntities] = useState<any[]>([]);
  const [isSearchDropdownOpen, setIsSearchDropdownOpen] = useState<boolean>(false);
  const [activeSuggestIndex, setActiveSuggestIndex] = useState<number>(-1);
  const [recentSearches, setRecentSearches] = useState<Array<{
    id: string;
    type: "query" | "song" | "artist" | "album";
    label: string;
    subtitle?: string;
    cover?: string;
    payload?: any;
  }>>([]);
  const [isVoiceListening, setIsVoiceListening] = useState<boolean>(false);
  const [voiceSearchSupported, setVoiceSearchSupported] = useState<boolean>(false);
  const [searchFilterTab, setSearchFilterTab] = useState<"all" | "songs" | "artists" | "albums">("all");
  const [isSearching, setIsSearching] = useState<boolean>(false);
  const [userIsScrollingLyrics, setUserIsScrollingLyrics] = useState<boolean>(false);
  const [deferredInstallPrompt, setDeferredInstallPrompt] = useState<any>(null);

  // 10. Queue Drag & Reorder State
  const [draggedQueueIndex, setDraggedQueueIndex] = useState<number | null>(null);
  const [dragOverQueueIndex, setDragOverQueueIndex] = useState<number | null>(null);
  const [queueTab, setQueueTab] = useState<"queue" | "history">("queue");

  // 11. Android Native APK & Windows Desktop App Detection
  const [isInsideNativeApk, setIsInsideNativeApk] = useState<boolean>(false);
  const [isInsideDesktopApp, setIsInsideDesktopApp] = useState<boolean>(false);
  const [isAppInstalled, setIsAppInstalled] = useState<boolean>(false);
  const [isInstallModalOpen, setIsInstallModalOpen] = useState<boolean>(false);
  const [installProgress, setInstallProgress] = useState<number>(0);
  const [installStatus, setInstallStatus] = useState<string>("Menyiapkan pengunduhan...");
  const [isInstallReady, setIsInstallReady] = useState<boolean>(false);
  const [showPermissionBanner, setShowPermissionBanner] = useState<boolean>(false);
  const [isDynamicIslandEnabled, setIsDynamicIslandEnabled] = useState<boolean>(true);
  const [islandPosition, setIslandPosition] = useState<"center" | "left" | "right">("center");
  const [isVideoHidden, setIsVideoHidden] = useState<boolean>(true);
  const [audioQuality, setAudioQuality] = useState<"auto" | "low" | "normal" | "high">("auto");

  // 12. Update Popup State
  const [isUpdateModalOpen, setIsUpdateModalOpen] = useState<boolean>(false);
  const [updateInfo, setUpdateInfo] = useState<{
    version: string;
    title: string;
    notes: string;
    apkSize?: string;
    minVersionCode?: number;
    forceUpdate?: boolean;
  } | null>(null);

  // 13. Dynamic User Taste Profile (Personalized Learning Engine)
  const [userTaste, setUserTaste] = useState<TasteProfile>(DEFAULT_INITIAL_TASTE);
  const [userTasteVector, setUserTasteVector] = useState<FeatureVector>(() =>
    buildUserTasteVector(DEFAULT_INITIAL_TASTE.likedArtists || [], DEFAULT_INITIAL_TASTE.selectedGenres || [])
  );

  // 14. Spotify Shuffle Tri-State: "off" | "standard" (balanced fewer repeats) | "smart" (hybrid recommendation)
  const [shuffleMode, setShuffleMode] = useState<"off" | "standard" | "smart">("standard");
  const [shuffleToast, setShuffleToast] = useState<string | null>(null);
  const [toastUndo, setToastUndo] = useState<{ label: string; action: () => void } | null>(null);

  // 14A. Sleep Timer & Smooth Audio Transitions
  const [sleepTimerRemainingSec, setSleepTimerRemainingSec] = useState<number | null>(null);
  const [sleepTimerEndOfTrack, setSleepTimerEndOfTrack] = useState<boolean>(false);
  const [isSleepTimerModalOpen, setIsSleepTimerModalOpen] = useState<boolean>(false);

  // 14B. Automatic Calendar-Aware Seasonal Atmosphere Engine
  const [seasonalTheme, setSeasonalTheme] = useState<SeasonalThemeInfo>(() => getSeasonalTheme("auto"));

  // 14C. Real-time Network Connectivity Guard (Offline Mode Support)
  const [isOnline, setIsOnline] = useState<boolean>(() => (typeof navigator !== "undefined" ? navigator.onLine : true));

  // 15. User Authentication & Cloud Preference Sync (Mandatory Login - No Guest Mode)
  const [currentUser, setCurrentUser] = useState<SafeUser | null>(null);
  const [isAuthChecking, setIsAuthChecking] = useState<boolean>(true);
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [authEmail, setAuthEmail] = useState<string>("");
  const [authPassword, setAuthPassword] = useState<string>("");
  const [authName, setAuthName] = useState<string>("");
  const [isAuthModalOpen, setIsAuthModalOpen] = useState<boolean>(false);
  const [googleEmail, setGoogleEmail] = useState<string>("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [isAuthSubmitting, setIsAuthSubmitting] = useState<boolean>(false);
  const [isProfileDropdownOpen, setIsProfileDropdownOpen] = useState<boolean>(false);

  // 15B. Friends & Playlist Exchange State
  const [isFriendsModalOpen, setIsFriendsModalOpen] = useState<boolean>(false);
  const [friendsTab, setFriendsTab] = useState<"friends" | "inbox">("friends");
  const [friendsList, setFriendsList] = useState<any[]>([]);
  const [incomingFriendRequests, setIncomingFriendRequests] = useState<any[]>([]);
  const [outgoingFriendRequests, setOutgoingFriendRequests] = useState<any[]>([]);
  const [friendSearchQuery, setFriendSearchQuery] = useState<string>("");
  const [friendSearchResults, setFriendSearchResults] = useState<any[]>([]);
  const [receivedShares, setReceivedShares] = useState<any[]>([]);
  const [isFriendsLoading, setIsFriendsLoading] = useState<boolean>(false);
  const [sharePlaylistTarget, setSharePlaylistTarget] = useState<UserPlaylist | null>(null);

  // 16. Cold-Start Onboarding (Pick 3+ Artists or Genres)
  const [isOnboardingModalOpen, setIsOnboardingModalOpen] = useState<boolean>(false);
  const [selectedOnboardingArtists, setSelectedOnboardingArtists] = useState<string[]>([]);
  const [selectedOnboardingGenres, setSelectedOnboardingGenres] = useState<string[]>([]);
  const [isOnboardingSubmitting, setIsOnboardingSubmitting] = useState<boolean>(false);
  const hasLoggedCompletionRef = useRef<boolean>(false);

  // Sync Onboarding Artists from LocalStorage and CurrentUser on startup
  useEffect(() => {
    try {
      const stored = localStorage.getItem("brnsic_selected_artists");
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setSelectedOnboardingArtists(parsed);
        }
      }
    } catch (e) {}
  }, []);

  useEffect(() => {
    if (currentUser?.selectedArtists && currentUser.selectedArtists.length > 0) {
      setSelectedOnboardingArtists(currentUser.selectedArtists);
    }
  }, [currentUser]);

  // 17. Real PWA Install Step State
  const [installStep, setInstallStep] = useState<"downloading" | "ready" | "installed" | "ios_guide">("downloading");

  // Helper to filter out corrupted or invalid artist names (like "Undefined Pattern", "english", etc.)
  const isInvalidArtist = (str: any): boolean => {
    if (!str || typeof str !== "string") return true;
    const l = str.toLowerCase().trim();
    return (
      !l ||
      l === "undefined" ||
      l.includes("undefined") ||
      l === "null" ||
      l.includes("null") ||
      l === "english" ||
      l === "indonesia" ||
      l === "unknown" ||
      l === "various artists"
    );
  };

  // User Preferred Artists from Onboarding Choices or Listening Profile
  const userPreferredArtists = useMemo(() => {
    const sanitize = (list: string[]) =>
      Array.from(new Set(list.map((s) => s.trim()).filter((s) => !isInvalidArtist(s))));

    // 1. Explicit user selections take absolute priority over test history
    if (currentUser?.selectedArtists && currentUser.selectedArtists.length > 0) {
      return sanitize(currentUser.selectedArtists);
    }
    if (selectedOnboardingArtists && selectedOnboardingArtists.length > 0) {
      return sanitize(selectedOnboardingArtists);
    }
    // 2. Fallback to listening weights if no onboarding choices exist
    if (userTaste?.artistWeights) {
      const sorted = Object.entries(userTaste.artistWeights)
        .filter(([_, w]) => w > 0)
        .sort((a, b) => b[1] - a[1])
        .map(([a]) => a);
      const cleaned = sanitize(sorted);
      if (cleaned.length > 0) return cleaned.slice(0, 5);
    }
    if (userTaste?.likedArtists && userTaste.likedArtists.length > 0) {
      return sanitize(userTaste.likedArtists);
    }
    return [];
  }, [currentUser?.selectedArtists, selectedOnboardingArtists, userTaste?.artistWeights, userTaste?.likedArtists]);

  // User Top Artist: Priority from explicit choices
  const topArtistName = useMemo(() => {
    if (userPreferredArtists.length > 0) {
      return userPreferredArtists[0];
    }
    return null;
  }, [userPreferredArtists]);

  // Sync AI Taste Vector whenever User Preferred Artists change
  useEffect(() => {
    const hasWeights = Object.keys(userTaste.artistWeights || {}).length > 0;
    if (userPreferredArtists.length > 0 || hasWeights) {
      const nextVec = buildTasteVectorFromHistory(
        userTaste.artistWeights || {},
        userPreferredArtists,
        selectedOnboardingGenres
      );
      setUserTasteVector(nextVec);
    }
  }, [userPreferredArtists, selectedOnboardingGenres, userTaste.artistWeights]);

  // Real-time dynamic fetch of artist catalog & related albums for user's chosen artists
  useEffect(() => {
    if (userPreferredArtists.length === 0) {
      setTopArtistShelfTracks([]);
      return;
    }

    // Do not attempt background network fetching if device is offline
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      return;
    }

    const queryList = (
      topArtistName
        ? [topArtistName, ...userPreferredArtists.filter((a) => a.toLowerCase().trim() !== topArtistName.toLowerCase().trim())]
        : userPreferredArtists
    ).filter((a) => !isInvalidArtist(a));

    const artistsToQuery = queryList.slice(0, 3);
    Promise.allSettled(
      artistsToQuery.map(async (a) => {
        const results: any[] = [];

        // 1. Fetch top hits directly from /api/search (SAD!, Moonlight, Jocelyn Flores, changes, etc.)
        try {
          const sRes = await fetch(`/api/search?q=${encodeURIComponent(a)}`);
          if (sRes.ok) {
            const sData = await sRes.json();
            const list = sData.songs || sData.results || [];
            list.forEach((s: any) => {
              results.push({
                id: s.trackId || `track-${s.id}`,
                title: s.trackName || s.title,
                artist: s.artistName || s.artist,
                album: s.album || "Single",
                cover: s.artworkUrl100 || s.cover,
                duration: s.duration || 210,
                genre: "Pop"
              });
            });
          }
        } catch (e) {}

        // 2. Fetch discography & related from /api/related
        try {
          const res = await fetch(`/api/related?artist=${encodeURIComponent(a)}`);
          if (res.ok) {
            const data = await res.json();
            if (data && Array.isArray(data.related)) {
              results.push(...data.related);
            }
          }
        } catch (e) {}

        return results;
      })
    ).then((settled) => {
      const combined: any[] = [];
      const seen = new Set<string>();
      for (const res of settled) {
        if (res.status === "fulfilled" && Array.isArray(res.value)) {
          for (const track of res.value) {
            const key = `${track.title} ${track.artist}`.toLowerCase().replace(/[^a-z0-9]/g, "");
            if (!seen.has(key)) {
              seen.add(key);
              combined.push(track);
            }
          }
        }
      }
      if (combined.length > 0) {
        setTopArtistShelfTracks(combined);
        // Replace default Gala Bunga Matahari placeholder with user's OWN chosen artist track if they haven't played yet
        try {
          const alreadyPlayed = localStorage.getItem("brnsic_has_user_played") === "true";
          if (!alreadyPlayed && !isPlayingRef.current) {
            const firstUserTrack = normalizeSong(combined[0]);
            setCurrentTrack(firstUserTrack);
            currentTrackRef.current = firstUserTrack;
            localStorage.setItem("brnsic_cached_track", JSON.stringify(firstUserTrack));
          }
        } catch (e) {}
      }
    });
  }, [userPreferredArtists, topArtistName]);

  // Load & sync per-user real "Sering Diputar" tracks (from albums/songs the user actually selected & played)
  useEffect(() => {
    try {
      const cached = localStorage.getItem("brnsic_user_most_played_v1");
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed)) {
          setUserMostPlayedTracks(parsed);
        }
      }
    } catch {}
  }, []);

  useEffect(() => {
    if (!currentUser?.id) return;
    const token = typeof window !== "undefined" ? localStorage.getItem("brnsic_auth_token") : null;
    const headers: Record<string, string> = {};
    if (token) headers["Authorization"] = `Bearer ${token}`;

    fetch("/api/user/activity", { headers, credentials: "include" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data || !Array.isArray(data.mostPlayed) || data.mostPlayed.length === 0) return;
        setUserMostPlayedTracks((prev) => {
          const map = new Map<string, any>();
          const keyOf = (s: any) =>
            `${(s.title || "").toLowerCase().trim()}::${(s.artist || "").toLowerCase().trim()}`;
          for (const item of prev) {
            const k = keyOf(item);
            if (k !== "::") map.set(k, item);
          }
          for (const row of data.mostPlayed) {
            const k = keyOf(row);
            if (k === "::") continue;
            const existing = map.get(k);
            const mergedCount = Math.max(Number(existing?.playCount || 0), Number(row.playCount || 1));
            map.set(k, {
              ...existing,
              ...row,
              cover: row.cover || existing?.cover || "",
              album: row.album || existing?.album || "Single",
              playCount: mergedCount,
              plays: `${mergedCount}x diputar`,
              lastPlayedAt: Math.max(Number(existing?.lastPlayedAt || 0), Number(row.lastPlayedAt || 0))
            });
          }
          const sorted = Array.from(map.values())
            .sort((a, b) => (b.playCount || 0) - (a.playCount || 0) || (b.lastPlayedAt || 0) - (a.lastPlayedAt || 0))
            .slice(0, 40);
          try {
            localStorage.setItem("brnsic_user_most_played_v1", JSON.stringify(sorted));
          } catch {}
          return sorted;
        });
      })
      .catch(() => {});
  }, [currentUser?.id]);

  // Effective "Sering Diputar": 100% driven by tracks THIS user actually played from albums/playlists/search,
  // or tracks from the user's chosen artists right after onboarding — NEVER hardcoded Bernadya/Sal Priadi/Raim Laode!
  const effectiveMostPlayed = useMemo(() => {
    const filterDisliked = (list: any[]) =>
      list.filter((s: any) => {
        const titleLower = (s.title || s.trackName || "").toLowerCase().trim();
        return titleLower && !dislikedSongIds.includes(s.id) && !dislikedSongIds.includes(titleLower);
      });

    const userPlayed = filterDisliked(userMostPlayedTracks);
    if (userPlayed.length > 0) {
      return userPlayed;
    }

    // Before first play: if user chose artists in onboarding, preview songs from their own chosen artists
    if (userPreferredArtists.length > 0 && topArtistShelfTracks.length > 0) {
      return filterDisliked(topArtistShelfTracks).slice(0, 20);
    }

    return [];
  }, [userMostPlayedTracks, userPreferredArtists, topArtistShelfTracks, dislikedSongIds]);

  // Real-time AI Mood Sentiment & Listening Habit Analyzer (Detects melancholy, nostalgia, energy, chill)
  const currentMoodInsight: MoodInsight = useMemo(() => {
    return detectUserMood(userTasteVector, topArtistName, userTaste?.totalPlays || 0);
  }, [userTasteVector, topArtistName, userTaste?.totalPlays]);

  // Dynamic Mood Vector & Shelf Info based on user's selectedMood or auto-detected mood
  const activeMoodInfo = useMemo(() => {
    if (homeFilter === "most-played") {
      return {
        title: "Sering Kamu Putar",
        description: "Lagu dari album dan artis yang paling sering kamu pilih dan putar di Brnsic.",
        vector: [0.35, 0.85, 0.75, 0.85, 0.95, 0.4, 0.6, 0.4, 0.4, 0.4, 0.5, 0.95] as FeatureVector
      };
    }
    if (homeFilter === "viral") {
      return {
        title: "Viral 50 Indonesia",
        description: "Lagu-lagu yang sedang trending viral di media sosial dan platform streaming.",
        vector: [0.25, 0.9, 0.85, 0.95, 0.7, 0.3, 0.3, 0.9, 0.5, 0.6, 0.3, 0.98] as FeatureVector
      };
    }

    switch (selectedMood) {
      case "energetic":
        return {
          title: "Pembangkit Semangat & Energi",
          description: "Irama penuh energi, upbeat, dan tempo bersemangat untuk menemani harimu.",
          vector: [0.15, 0.95, 0.85, 0.95, 0.5, 0.1, 0.4, 0.9, 0.6, 0.7, 0.4, 0.95] as FeatureVector
        };
      case "cheerful":
        return {
          title: "Bergairah & Penuh Ceria",
          description: "Lagu-lagu riang, melodi cerah, dan energi positif untuk mendongkrak harimu.",
          vector: [0.25, 0.85, 0.95, 0.85, 0.85, 0.2, 0.4, 0.5, 0.6, 0.7, 0.3, 0.9] as FeatureVector
        };
      case "chill":
        return {
          title: "Santai & Menenangkan",
          description: "Petikan gitar akustik, harmoni hangat, dan alunan santai menyejukkan hati.",
          vector: [0.95, 0.35, 0.55, 0.4, 0.6, 0.95, 0.2, 0.0, 0.3, 0.2, 0.2, 0.7] as FeatureVector
        };
      case "nostalgia":
        return {
          title: "Nostalgia & Lagu Legendaris",
          description: "Koleksi lagu pop-rock band klasik Indonesia terbaik era 90-an dan 2000-an.",
          vector: [0.35, 0.8, 0.65, 0.6, 0.6, 0.3, 0.95, 0.0, 0.2, 0.2, 0.95, 0.75] as FeatureVector
        };
      case "focus":
        return {
          title: "Fokus & Alur Belajar",
          description: "Ritme stabil, harmoni tenang, dan alur lembut untuk konsentrasi bekerja.",
          vector: [0.75, 0.45, 0.5, 0.45, 0.4, 0.85, 0.2, 0.0, 0.2, 0.2, 0.1, 0.6] as FeatureVector
        };
      case "melancholy":
        return {
          title: "Lagu Penenang Suasana Hati",
          description: "Melodi sendu dan reflektif untuk menemani saat malam dan hening.",
          vector: [0.8, 0.35, 0.15, 0.35, 0.95, 0.9, 0.2, 0.0, 0.2, 0.2, 0.3, 0.85] as FeatureVector
        };
      case "all":
      default:
        return {
          title: currentMoodInsight.shelfTitle,
          description: currentMoodInsight.shelfDescription,
          vector: currentMoodInsight.targetVector || userTasteVector
        };
    }
  }, [homeFilter, selectedMood, currentMoodInsight, userTasteVector]);

  // 18. Memoized Home ML Recommended Shelf (Adaptive Deep Learning + Real-time Mood Alignment)
  const homeMlRanked = useMemo(() => {
    let rawPool: any[] = [];
    if (homeFilter === "most-played") {
      rawPool = [...effectiveMostPlayed];
    } else if (homeFilter === "viral") {
      rawPool = [...viralIndonesia];
    } else {
      // User Preferred Artists from Onboarding Choices or Listening Profile
      if (userPreferredArtists.length > 0) {
        const primaryArtist = (topArtistName || userPreferredArtists[0] || "").toLowerCase().trim();
        const lowerPrefs = userPreferredArtists.map((a) => a.toLowerCase().trim());

        // Instant verified hits matching user's selected artists (0ms response)
        const instantHits = POPULAR_SEARCH_CATALOG.filter((item) => {
          const a = item.artist.toLowerCase();
          return lowerPrefs.some((pref) => a.includes(pref) || pref.includes(a));
        }).map((item, idx) => ({
          id: `pref-instant-${item.youtubeId || idx}`,
          title: item.title,
          artist: item.artist,
          album: item.album || "Single",
          cover: item.cover,
          duration: item.duration,
          youtubeId: item.youtubeId
        }));

        // ABSOLUTE ISOLATION: DO NOT include relatedQueue!
        // relatedQueue belongs to the player audio queue (which can be any unrelated song)!
        const candidatePool = [...topArtistShelfTracks, ...instantHits];

        // 1. Direct tracks strictly by the primary shelf artist (e.g. XXXTENTACION)
        const primaryArtistTracks = candidatePool.filter((s: any) => {
          const a = ((s as any).artist || (s as any).artistName || "").toLowerCase();
          return primaryArtist && (a.includes(primaryArtist) || primaryArtist.includes(a));
        });

        // 2. Direct tracks by other artists the user selected
        const secondaryArtistTracks = candidatePool.filter((s: any) => {
          const a = ((s as any).artist || (s as any).artistName || "").toLowerCase();
          const isPrimary = primaryArtist && (a.includes(primaryArtist) || primaryArtist.includes(a));
          return !isPrimary && lowerPrefs.some((pref) => a.includes(pref) || pref.includes(a));
        });

        // Blend user's preferred artists + related/chart discovery for a balanced Daily Mix feel
        const isIndo = lowerPrefs.some((p) => /sal|bernadya|hindia|nadin|tulus|sheila|dewa|mahalini|tiara|denny|juicy|lomba/i.test(p));
        const chartDiscovery = isIndo
          ? [...indonesiaTop50, ...effectiveMostPlayed, ...globalTrending]
          : [...globalTrending, ...indonesiaTop50, ...effectiveMostPlayed];

        if (primaryArtistTracks.length > 0) {
          rawPool = [...primaryArtistTracks, ...secondaryArtistTracks, ...chartDiscovery];
        } else {
          rawPool = [...secondaryArtistTracks, ...chartDiscovery];
        }
      } else {
        rawPool = [
          ...globalTrending,
          ...indonesiaTop50,
          ...viralIndonesia
        ];
      }
    }
    const seenTitles = new Set<string>();
    const uniquePool: any[] = [];
    for (const s of rawPool) {
      const cleanTitle = ((s as any).title || (s as any).trackName || "").toLowerCase().replace(/[^a-z0-9]/g, "");
      if (cleanTitle && !seenTitles.has(cleanTitle)) {
        seenTitles.add(cleanTitle);
        uniquePool.push(s);
      }
    }
    return rankTracksByDeepLearning(
      activeMoodInfo.vector,
      uniquePool,
      recentHistoryRef.current,
      dislikedSongIds,
      24,
      true, // allowRecent = true: surfaces user's favorite played songs without monopolizing the shelf
      topArtistName ? [topArtistName] : userPreferredArtists,
      {
        artistWeights: userTaste.artistWeights,
        playCounts: userTaste.playCounts,
        maxPerArtist: 3,
        diversityWeight: 0.35
      }
    );
  }, [homeFilter, userPreferredArtists, topArtistName, topArtistShelfTracks, effectiveMostPlayed, indonesiaTop50, viralIndonesia, globalTrending, activeMoodInfo, dislikedSongIds, userTaste.artistWeights, userTaste.playCounts]);

  const homeMix = useMemo(() => {
    if (homeFilter !== "all") return [];
    const liveFallback = [...globalTrending, ...indonesiaTop50].filter((track: any) =>
      !dislikedSongIds.includes(track.id) && !dislikedSongIds.includes((track.title || "").toLowerCase().trim())
    );
    const catalogFallback = DEFAULT_CATALOG.filter((track) =>
      !dislikedSongIds.includes(track.id) && !dislikedSongIds.includes(track.title.toLowerCase().trim())
    );
    const chosen = homeMlRanked.length ? homeMlRanked : liveFallback.length ? liveFallback : catalogFallback;
    return chosen.slice(0, 10).map(normalizeSong);
  }, [homeFilter, homeMlRanked, globalTrending, indonesiaTop50, dislikedSongIds]);

  // Player State Synchronization Refs (prevents stale closure looping & skips)
  const isPlayingRef = useRef<boolean>(false);
  const activeQueueRef = useRef<any[]>(activeQueue);
  const relatedQueueRef = useRef<any[]>(relatedQueue);
  const activeQueueIndexRef = useRef<number>(0);
  const searchAbortRef = useRef<AbortController | null>(null);
  const repeatModeRef = useRef<"off" | "all" | "one">("off");
  const shuffleModeRef = useRef<"off" | "standard" | "smart">("standard");
  const isAlbumLoopModeRef = useRef<boolean>(false);
  const currentTrackRef = useRef<Track>(currentTrack);
  const playNextSongRef = useRef<(userTriggered?: boolean) => void>(() => {});
  const handleSeekSecondsRef = useRef<(sec: number) => void>(() => {});
  const toggleLikeRef = useRef<(id: string) => void>(() => {});
  const checkAppVersionRef = useRef<() => void>(() => {});
  const hasTriggeredEndRef = useRef<boolean>(false);
  const hasSessionPlaybackStartedRef = useRef<boolean>(false);

  // Back Navigation & Modal State Refs for Android hardware Back & browser popstate
  const isAuthModalOpenRef = useRef<boolean>(false);
  const isMobilePlayerOpenRef = useRef<boolean>(false);
  const isZoomedRef = useRef<boolean>(false);
  const currentViewRef = useRef<string>("home");
  const isOnboardingModalOpenRef = useRef<boolean>(false);

  useEffect(() => { isAuthModalOpenRef.current = isAuthModalOpen; }, [isAuthModalOpen]);
  useEffect(() => { isMobilePlayerOpenRef.current = isMobilePlayerOpen; }, [isMobilePlayerOpen]);
  useEffect(() => { isZoomedRef.current = isZoomed; }, [isZoomed]);
  useEffect(() => { currentViewRef.current = currentView; }, [currentView]);
  useEffect(() => { isOnboardingModalOpenRef.current = isOnboardingModalOpen; }, [isOnboardingModalOpen]);
  useEffect(() => { shuffleModeRef.current = shuffleMode; }, [shuffleMode]);
  useEffect(() => { relatedQueueRef.current = relatedQueue; }, [relatedQueue]);
  useEffect(() => { volumeRef.current = volume; }, [volume]);
  useEffect(() => { isMutedRef.current = isMuted; }, [isMuted]);

  // Unified Bulletproof Track Completion Trigger & Anti-Skipping Guard
  const lastTrackChangeTimeRef = useRef<number>(0);
  const consecutiveErrorsRef = useRef<number>(0);

  const handleTrackEnded = (source = "unknown") => {
    if (packagedPlaybackRef.current) {
      const audio = nativeAudioRef.current;
      if (!audio?.ended || hasTriggeredEndRef.current || isUserExplicitlyPausedRef.current) return;
      syncPackagedClock(audio.currentTime);
      hasTriggeredEndRef.current = true;
      const hasNext = activeQueueIndexRef.current + 1 < activeQueueRef.current.length;
      if (hasNext || repeatModeRef.current !== "off" || isAlbumLoopModeRef.current || sleepTimerEndOfTrackRef.current) {
        playNextSongRef.current(false);
      } else {
        isPlayingRef.current = false;
        setIsPlaying(false);
      }
      return;
    }
    const elapsed = Date.now() - lastTrackChangeTimeRef.current;
    // CRITICAL ANTI-SKIPPING SHIELD:
    // A music track cannot legitimately end within 6 seconds of starting/switching!
    // Rejects false triggers from stale player states, buffering resets, or rapid polling loops.
    if (elapsed < 6000) {
      console.warn(`[BrnsicGuard] Blocked premature track end trigger from: ${source} (${elapsed}ms since track change)`);
      return;
    }
    if (hasTriggeredEndRef.current) return;
    hasTriggeredEndRef.current = true;
    if (playNextSongRef.current) {
      playNextSongRef.current(false);
    }
  };

  // References
  const ytPlayerRef = useRef<any>(null);
  const youtubeReadyRef = useRef(false);
  const youtubeStartTimerRef = useRef<number>();
  const [showYouTubeFallback, setShowYouTubeFallback] = useState(false);
  const [readyYoutubeVideoId, setReadyYoutubeVideoId] = useState<string | null>(null);
  const nativeAudioRef = useRef<HTMLAudioElement | null>(null);
  const playbackModeRef = useRef<"audio" | "youtube">("audio");
  const packagedPlaybackRef = useRef<(ReturnType<typeof planAudioQueue<Track>> & {
    index: number;
    hls: boolean;
    resumePosition: number;
  }) | null>(null);
  const getPackagedTrackPosition = useCallback((seconds: number) => {
    const playback = packagedPlaybackRef.current;
    if (!playback) return null;
    const { index, position } = locateAudioTrack(playback.entries, seconds);
    return { trackId: playback.entries[index].track.id, position };
  }, []);
  const getYoutubeBeatPosition = useCallback(() => {
    if (playbackModeRef.current !== "youtube" || !isPlayingRef.current || isMutedRef.current) return null;
    const videoId = activeVideoIdRef.current;
    const track = videoId ? getYoutubeBeatTrack(videoId) : undefined;
    const player = ytPlayerRef.current;
    if (!track?.youtubeBeat || !player) return null;

    try {
      if (player.getPlayerState() !== 1 || player.isMuted?.() || player.getVideoData?.()?.video_id !== videoId) return null;
      const duration = player.getDuration();
      const offset = track.youtubeBeat.offsetSeconds;
      if (duration <= 0 || Math.abs(duration - track.duration - offset) > 1) return null;
      return { trackId: track.id, position: player.getCurrentTime() - offset };
    } catch {
      return null;
    }
  }, []);
  const hlsFailedRef = useRef(false);
  const pendingFadeInRef = useRef<boolean>(false);
  const isAudioUnlockedRef = useRef<boolean>(false);
  const isUnlockingAudioRef = useRef<boolean>(false);
  const fallbackTriggeredReqIdRef = useRef<number>(-1);
  const prefetchedStreamIdsRef = useRef<Set<string>>(new Set());
  const reconnectingRequestRef = useRef<number>(-1);
  const reconnectPositionRef = useRef<number>(0);
  const retriedRequestRef = useRef<number>(-1);
  const retryCountForRequestRef = useRef<number>(0);
  const retryCurrentStreamRef = useRef<((forceRefresh?: boolean) => boolean) | null>(null);
  const lastKeepaliveTrackKeyRef = useRef<string>("");
  const lastNativeSyncAtRef = useRef<number>(0);
  const isVideoHiddenRef = useRef<boolean>(true);
  const audioQualityRef = useRef<"auto" | "low" | "normal" | "high">("auto");
  const streamProxyUnavailableUntilRef = useRef<number>(0);
  const suggestDebounceRef = useRef<NodeJS.Timeout | null>(null);
  const suggestAbortRef = useRef<AbortController | null>(null);
  const searchCacheRef = useRef<Map<string, { data: any; ts: number }>>(new Map());
  const desktopSearchBoxRef = useRef<HTMLDivElement | null>(null);
  const mobileSearchBoxRef = useRef<HTMLDivElement | null>(null);
  const voiceRecognitionRef = useRef<any>(null);

  const isIOSClient = () =>
    typeof navigator !== "undefined" &&
    (/iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));

  // Synchronous gesture unlock for iOS Safari / iPhone PWA & Chrome mobile:
  // Must be called BEFORE any await/fetch inside a tap handler so <audio> stays unlocked across async track changes & screen-off auto-next!
  const unlockAudioInGesture = () => {
    const audioEl = nativeAudioRef.current;
    if (audioEl && !isAudioUnlockedRef.current) {
      try {
        isUnlockingAudioRef.current = true;
        audioEl.muted = false;
        audioEl.src = "/audio/silence.wav";
        audioEl.load();
        const p = audioEl.play();
        if (p && typeof p.then === "function") {
          p.then(() => {
            isAudioUnlockedRef.current = true;
            isUnlockingAudioRef.current = false;
          }).catch(() => {
            isUnlockingAudioRef.current = false;
          });
        } else {
          isAudioUnlockedRef.current = true;
          isUnlockingAudioRef.current = false;
        }
      } catch {
        isUnlockingAudioRef.current = false;
      }
    }
    try {
      if (ytPlayerRef.current && typeof ytPlayerRef.current.unMute === "function") {
        ytPlayerRef.current.unMute();
      }
    } catch {}
  };
  const pendingYouTubeRef = useRef<{ id: string; position: number } | null>(null);
  const activeVideoIdRef = useRef<string | null>(null);
  const availableCandidatesRef = useRef<string[]>([]);
  const candidateIndexRef = useRef<number>(0);
  const searchDebounceRef = useRef<NodeJS.Timeout | null>(null);
  const activeLyricRef = useRef<HTMLDivElement | null>(null);
  const zoomedActiveLyricRef = useRef<HTMLButtonElement | null>(null);
  const zoomedCloseRef = useRef<HTMLButtonElement | null>(null);
  const lyricsScrollContainerRef = useRef<HTMLDivElement | null>(null);
  const zoomedLyricsScrollRef = useRef<HTMLDivElement | null>(null);
  const scrollTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const playedSongTitlesRef = useRef<Set<string>>(new Set());
  const hasUserStartedPlaybackRef = useRef<boolean>(false);
  const latestSearchQueryRef = useRef<string>("");
  const playRequestIdRef = useRef<number>(0);
  const originalQueueRef = useRef<any[]>([]);
  const shuffleToastTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const sleepTimerEndOfTrackRef = useRef<boolean>(false);
  const volumeFadeIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const prefetchedVideoIdsRef = useRef<Map<string, string>>(new Map());
  const miniPlayerTouchStartRef = useRef<{ x: number; y: number } | null>(null);
  const fullPlayerTouchStartRef = useRef<{ x: number; y: number } | null>(null);

  const fadePlayerVolume = (targetVol: number, durationMs = 260, onDone?: () => void) => {
    if (volumeFadeIntervalRef.current) {
      clearInterval(volumeFadeIntervalRef.current);
      volumeFadeIntervalRef.current = null;
    }
    if (playbackModeRef.current === "audio" && nativeAudioRef.current) {
      const audioEl = nativeAudioRef.current;
      const targetNorm = Math.max(0, Math.min(1, targetVol / 100));
      const startNorm = audioEl.volume;
      if (Math.abs(targetNorm - startNorm) < 0.02 || durationMs <= 0) {
        audioEl.volume = targetNorm;
        onDone?.();
        return;
      }
      const steps = Math.max(4, Math.round(durationMs / 25));
      let step = 0;
      volumeFadeIntervalRef.current = setInterval(() => {
        step++;
        const progress = step / steps;
        audioEl.volume = Math.max(0, Math.min(1, startNorm + (targetNorm - startNorm) * progress));
        if (step >= steps) {
          if (volumeFadeIntervalRef.current) {
            clearInterval(volumeFadeIntervalRef.current);
            volumeFadeIntervalRef.current = null;
          }
          onDone?.();
        }
      }, 25);
      return;
    }
    // For YouTube IFrame, set volume cleanly once (avoid 25ms cross-origin postMessage spam that causes audio stutter)
    const player = ytPlayerRef.current;
    if (player && typeof player.setVolume === "function") {
      try {
        player.setVolume(Math.max(0, Math.min(100, Math.round(targetVol))));
      } catch (e) {}
    }
    onDone?.();
  };

  useEffect(() => {
    sleepTimerEndOfTrackRef.current = sleepTimerEndOfTrack;
  }, [sleepTimerEndOfTrack]);

  // Sleep Timer Countdown Effect
  useEffect(() => {
    if (sleepTimerRemainingSec === null) return;
    if (sleepTimerRemainingSec <= 0) {
      setSleepTimerRemainingSec(null);
      isUserExplicitlyPausedRef.current = true;
      isPlayingRef.current = false;
      setIsPlaying(false);
      stopBackgroundKeepalive(true);
      fadePlayerVolume(0, 600, () => {
        try {
          ytPlayerRef.current?.pauseVideo?.();
          ytPlayerRef.current?.setVolume?.(Math.max(80, volume * 100));
        } catch (e) {}
        if (typeof window !== "undefined" && (window as any).BrnsicNative?.pauseAudio) {
          try {
            (window as any).BrnsicNative.pauseAudio();
          } catch (e) {}
        }
      });
      showToast("Sleep Timer selesai: Pemutaran dihentikan.");
      return;
    }
    const id = setTimeout(() => {
      setSleepTimerRemainingSec((prev) => (prev !== null ? Math.max(0, prev - 1) : null));
    }, 1000);
    return () => clearTimeout(id);
  }, [sleepTimerRemainingSec]);

  // Warm the next upcoming streams once the current song is playing smoothly so auto-next never stalls.
  useEffect(() => {
    if (!isPlaying || isLoadingSong || !hasSessionPlaybackStartedRef.current || activeQueue.length === 0) return;
    const warmStream = (vid: string) => {
      if (!vid || prefetchedStreamIdsRef.current.has(vid)) return;
      if (Date.now() < streamProxyUnavailableUntilRef.current) return;
      if (prefetchedStreamIdsRef.current.size > 80) {
        prefetchedStreamIdsRef.current.clear();
      }
      prefetchedStreamIdsRef.current.add(vid);
      const prefQ = resolveEffectiveAudioQuality(audioQualityRef.current);
      fetch(`/api/stream?id=${encodeURIComponent(vid)}&quality=${prefQ}&prefetch=1`).catch(() => {});
    };
    const timer = setTimeout(() => {
      if (!isPlayingRef.current) return;
      if (
        playbackModeRef.current === "audio" &&
        nativeAudioRef.current &&
        nativeAudioRef.current.readyState < HTMLMediaElement.HAVE_FUTURE_DATA
      ) {
        return;
      }
      const upcoming = activeQueue.slice(activeQueueIndex + 1, activeQueueIndex + 3);
      if (upcoming.length === 0 && relatedQueueRef.current.length > 0) {
        upcoming.push(relatedQueueRef.current[0]);
      }
      upcoming.forEach((track) => {
        if (!track || !track.title || getPackagedAudio(track.id)) return;
        const cacheKey = `${(track.artist || "").toLowerCase().trim()}::${track.title.toLowerCase().trim()}`;
        const existingVid =
          track.youtubeId ||
          getVerifiedVideoId(track.title, track.artist) ||
          prefetchedVideoIdsRef.current.get(cacheKey);
        if (existingVid) {
          warmStream(existingVid);
          return;
        }
        fetch(
          `/api/youtube?artist=${encodeURIComponent(track.artist || "")}&title=${encodeURIComponent(
            track.title
          )}&q=${encodeURIComponent(`${track.artist || ""} ${track.title}`)}&duration=${track.duration || 210}`
        )
          .then((r) => (r.ok ? r.json() : null))
          .then((d) => {
            if (d?.videoId) {
              prefetchedVideoIdsRef.current.set(cacheKey, d.videoId);
              warmStream(d.videoId);
            }
          })
          .catch(() => {});
      });
    }, 1800);
    return () => clearTimeout(timer);
  }, [activeQueueIndex, activeQueue, isPlaying, isLoadingSong]);

  // Synchronize Player Engine Refs
  useEffect(() => {
    activeQueueRef.current = activeQueue;
  }, [activeQueue]);

  useEffect(() => {
    activeQueueIndexRef.current = activeQueueIndex;
  }, [activeQueueIndex]);

  useEffect(() => {
    repeatModeRef.current = repeatMode;
  }, [repeatMode]);

  useEffect(() => {
    isAlbumLoopModeRef.current = isAlbumLoopMode;
  }, [isAlbumLoopMode]);

  useEffect(() => {
    currentTrackRef.current = currentTrack;
  }, [currentTrack]);

  // 2. Native APK Detection & Automatic Update Checker
  useEffect(() => {
    // Clean up any old localStorage flags that might hide the button on web
    try {
      localStorage.removeItem("brnsic_is_installed");
    } catch (e) {}

    const checkNativeApk = () => {
      if (typeof window === "undefined") return;
      // Strict detection: ONLY true if physically executing inside the Android APK WebView!
      const isNative =
        Boolean((window as any).BrnsicNative) ||
        navigator.userAgent.includes("BrnsicNative") ||
        (typeof (window as any).Capacitor?.isNativePlatform === "function" && (window as any).Capacitor.isNativePlatform()) ||
        (window as any).Capacitor?.getPlatform?.() === "android";

      setIsInsideNativeApk(Boolean(isNative));
      const isDesktop = Boolean((window as any).BrnsicDesktop?.isDesktop);
      setIsInsideDesktopApp(isDesktop);
      if (isNative) {
        try {
          const isGranted = (window as any).BrnsicNative?.isPermissionGranted?.();
          if (isGranted === false) {
            setShowPermissionBanner(true);
          }
        } catch (e) {}
      }
    };

    checkNativeApk();
    const nativeTimer = setTimeout(checkNativeApk, 600);

    // Register PWA Service Worker for Offline Cache & Background Audio Engine
    if (typeof window !== "undefined" && "serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("/sw.js")
        .then((reg) => {
          reg.update().catch(() => {});
        })
        .catch(() => {});
    }

    const handler = (e: any) => {
      e.preventDefault();
      setDeferredInstallPrompt(e);
    };
    window.addEventListener("beforeinstallprompt", handler);

    const onAppInstalled = () => {
      setInstallStep("installed");
    };
    window.addEventListener("appinstalled", onAppInstalled);

    // Automatic Update Check via /api/version (Force Update for Outdated APK Versions)
    const checkAppVersion = async () => {
      if (typeof navigator !== "undefined" && !navigator.onLine) return;
      try {
        const res = await fetch(`/api/version?t=${Date.now()}`, { cache: "no-store" });
        if (res.ok) {
          const data = await res.json();
          setUpdateInfo(data);

          const isNative =
            Boolean((window as any).BrnsicNative) ||
            (typeof navigator !== "undefined" && navigator.userAgent.includes("BrnsicNative")) ||
            Boolean((window as any).Capacitor?.isNativePlatform?.()) ||
            (window as any).Capacitor?.getPlatform?.() === "android";

          // 1. Android APK Native Version Guard: Ground truth is nativeCode
          if (isNative) {
            const nativeCode = (window as any).BrnsicNative?.getAppVersionCode?.() ?? null;
            if (nativeCode === null) {
              // Native bridge still binding; retry shortly without prematurely locking modal
              setTimeout(checkAppVersion, 400);
              return;
            }

            if (data.minVersionCode && nativeCode < data.minVersionCode) {
              setIsUpdateModalOpen(true);
            } else {
              // The APK is up to date!
              setIsUpdateModalOpen(false);
              localStorage.setItem("brnsic_app_version", data.version);

              // Live Web OTA Hot-Reload: jika ada buildId baru di server, refresh cache tanpa install ulang APK!
              const currentBuildId = localStorage.getItem("brnsic_build_id");
              if (data.buildId && currentBuildId && currentBuildId !== data.buildId) {
                if (isPlayingRef.current) return;
                localStorage.setItem("brnsic_build_id", data.buildId);
                if ("caches" in window) {
                  try {
                    const keys = await caches.keys();
                    await Promise.all(keys.map((k) => caches.delete(k)));
                  } catch (e) {}
                }
                window.location.reload();
                return;
              }
              if (data.buildId) {
                localStorage.setItem("brnsic_build_id", data.buildId);
              }
            }
            return;
          }

          // 2. Web version guard (Browser / PWA)
          const currentBuildId = localStorage.getItem("brnsic_build_id");
          if (data.buildId && currentBuildId && currentBuildId !== data.buildId) {
            if (isPlayingRef.current) return;
            localStorage.setItem("brnsic_build_id", data.buildId);
            if ("caches" in window) {
              try {
                const keys = await caches.keys();
                await Promise.all(keys.map((k) => caches.delete(k)));
              } catch (e) {}
            }
            window.location.reload();
            return;
          }
          if (data.buildId) {
            localStorage.setItem("brnsic_build_id", data.buildId);
          }
        }
      } catch (e) {}
    };
    checkAppVersionRef.current = checkAppVersion;
    checkAppVersion();
    const updateInterval = setInterval(checkAppVersion, 25000);

    const onOnline = () => {
      setIsOnline(true);
      showToast("Koneksi internet terhubung kembali.");
      checkAppVersion();
    };
    const onOffline = () => {
      setIsOnline(false);
      showToast("Koneksi internet terputus. Mode offline aktif.");
    };

    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);

    return () => {
      window.removeEventListener("beforeinstallprompt", handler);
      window.removeEventListener("appinstalled", onAppInstalled);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      clearInterval(updateInterval);
    };
  }, []);

  const handleInstallClick = () => {
    setIsInstallModalOpen(true);
    setInstallStep("ready");
    if (typeof window !== "undefined") {
      try {
        const apkUrl = "https://brnsic.vercel.app/Brnsic.apk";
        if ((window as any).BrnsicNative?.downloadAndInstallUpdate) {
          (window as any).BrnsicNative.downloadAndInstallUpdate(apkUrl);
          return;
        }
        if ((window as any).BrnsicNative?.openExternalAuth) {
          (window as any).BrnsicNative.openExternalAuth(apkUrl);
          return;
        }
        const link = document.createElement("a");
        link.href = apkUrl;
        link.download = "Brnsic.apk";
        link.target = "_blank";
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        showToast("Mengunduh Brnsic.apk...");
      } catch (e) {}
    }
  };

  const handlePerformInstall = async () => {
    if (typeof window !== "undefined") {
      const apkUrl = "https://brnsic.vercel.app/Brnsic.apk";
      if ((window as any).BrnsicNative?.downloadAndInstallUpdate) {
        (window as any).BrnsicNative.downloadAndInstallUpdate(apkUrl);
      } else if ((window as any).BrnsicNative?.openExternalAuth) {
        (window as any).BrnsicNative.openExternalAuth(apkUrl);
      } else {
        window.location.href = apkUrl;
      }
    }

    if (deferredInstallPrompt) {
      try {
        deferredInstallPrompt.prompt();
        const { outcome } = await deferredInstallPrompt.userChoice;
        if (outcome === "accepted") {
          setDeferredInstallPrompt(null);
          setIsAppInstalled(true);
          try {
            localStorage.setItem("brnsic_is_installed", "true");
          } catch (e) {}
          setInstallStep("installed");
        }
      } catch (e) {
        setInstallStep("installed");
      }
    } else {
      setInstallStep("installed");
      setIsAppInstalled(true);
      try {
        localStorage.setItem("brnsic_is_installed", "true");
      } catch (e) {}
    }
  };

  // 3. Load Saved Liked Songs, Playlists & Taste Profile (LocalStorage + Cloud Supabase Session)
  useEffect(() => {
    try {
      const cachedTrack = localStorage.getItem("brnsic_cached_track");
      if (cachedTrack) {
        try {
          const parsed = JSON.parse(cachedTrack);
          if (parsed && parsed.title) {
            if (!parsed.youtubeId) {
              const matched = getVerifiedVideoId(parsed.title, parsed.artist);
              if (matched) parsed.youtubeId = matched;
            }
            const restoredLyrics = trackLyrics(parsed.lyrics);
            const restored = {
              ...parsed,
              lyrics: restoredLyrics,
              lyricsSynced: typeof parsed.lyricsSynced === "boolean" ? parsed.lyricsSynced : hasTimestampedLyrics(restoredLyrics)
            };
            setCurrentTrack(restored);
            currentTrackRef.current = restored;
            if (parsed.artist) {
              const isNetOnline = typeof navigator === "undefined" || navigator.onLine;
              if (isNetOnline) {
                if (!parsed.youtubeId && !getPackagedAudio(parsed.id)) {
                  fetch(`/api/youtube?artist=${encodeURIComponent(parsed.artist)}&title=${encodeURIComponent(parsed.title)}`)
                    .then((r) => r.json())
                    .then((d) => {
                      if (d.videoId) {
                        setCurrentTrack((prev) => ({ ...prev, youtubeId: d.videoId }));
                        if (currentTrackRef.current) currentTrackRef.current.youtubeId = d.videoId;
                        try {
                          localStorage.setItem("brnsic_cached_track", JSON.stringify({ ...parsed, youtubeId: d.videoId }));
                        } catch (e) {}
                      }
                    })
                    .catch(() => {});
                }
                fetch(`/api/related?artist=${encodeURIComponent(parsed.artist)}&title=${encodeURIComponent(parsed.title)}`)
                  .then((r) => r.json())
                  .then((d) => {
                    if (d.related && d.related.length > 0) {
                      setRelatedQueue(d.related);
                    }
                  })
                  .catch(() => {});
              }
            }
          }
        } catch (e) {}
      }
      const cachedTime = localStorage.getItem("brnsic_cached_time");
      if (cachedTime) {
        const t = parseFloat(cachedTime);
        if (!isNaN(t) && t > 0) {
          playbackClock.set(t);
          currentTimeRef.current = t;
        }
      }
      const cachedQ = localStorage.getItem("brnsic_cached_queue");
      if (cachedQ) {
        try {
          const parsed = JSON.parse(cachedQ);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setActiveQueue(parsed);
            activeQueueRef.current = parsed;
          }
        } catch (e) {}
      }
      const savedShuffle = localStorage.getItem("brnsic_shuffle_mode") as "off" | "standard" | "smart" | null;
      if (savedShuffle === "off" || savedShuffle === "standard" || savedShuffle === "smart") {
        setShuffleMode(savedShuffle);
        shuffleModeRef.current = savedShuffle;
      } else {
        setShuffleMode("standard");
        shuffleModeRef.current = "standard";
        try {
          localStorage.setItem("brnsic_shuffle_mode", "standard");
        } catch (e) {}
      }
      const savedHistory = localStorage.getItem("brnsic_recent_history");
      if (savedHistory) {
        try {
          const parsedHist = JSON.parse(savedHistory);
          if (Array.isArray(parsedHist)) {
            const cleanHist = parsedHist.filter((s) => typeof s === "string" && s.trim()).slice(-40);
            recentHistoryRef.current = cleanHist;
            cleanHist.forEach((t) => playedSongTitlesRef.current.add(t));
          }
        } catch (e) {}
      }
      const hasPlayed = localStorage.getItem("brnsic_has_user_played") === "true";
      setHasUserStartedPlayback(hasPlayed);
      hasUserStartedPlaybackRef.current = hasPlayed;

      const islandEnabled = localStorage.getItem("brnsic_island_enabled");
      if (islandEnabled !== null) setIsDynamicIslandEnabled(islandEnabled === "true");

      const islandPos = localStorage.getItem("brnsic_island_pos");
      if (islandPos === "left" || islandPos === "right") setIslandPosition(islandPos);

      localStorage.removeItem("brnsic_desktop_pip_enabled");
      localStorage.removeItem("brnsic_web_pip_auto");

      const savedHideVideo = localStorage.getItem("brnsic_hide_video");
      const shouldHideVideo = savedHideVideo !== "false";
      setIsVideoHidden(shouldHideVideo);
      isVideoHiddenRef.current = shouldHideVideo;

      const savedAudioQuality = localStorage.getItem("brnsic_audio_quality");
      if (
        savedAudioQuality === "auto" ||
        savedAudioQuality === "low" ||
        savedAudioQuality === "normal" ||
        savedAudioQuality === "high"
      ) {
        setAudioQuality(savedAudioQuality);
        audioQualityRef.current = savedAudioQuality;
      }

      try {
        const savedRecent = localStorage.getItem("brnsic_recent_searches");
        if (savedRecent) {
          const parsedRecent = JSON.parse(savedRecent);
          if (Array.isArray(parsedRecent)) {
            setRecentSearches(parsedRecent.slice(0, 12));
          }
        }
      } catch {}

      if (typeof window !== "undefined") {
        const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
        setVoiceSearchSupported(Boolean(SpeechRec));
      }

      setSeasonalTheme(getSeasonalTheme("auto"));

      const cachedUser = localStorage.getItem("brnsic_user_profile");
      const cachedToken = localStorage.getItem("brnsic_auth_token");
      if (cachedUser && cachedToken) {
        try {
          const parsed = JSON.parse(cachedUser);
          if (parsed && !parsed.email?.includes("@guest.") && !parsed.id?.startsWith("dev_")) {
            setCurrentUser(parsed);
          } else {
            localStorage.removeItem("brnsic_user_profile");
            setCurrentUser(null);
          }
        } catch (e) {}
      } else {
        // Without an active auth token, user is in Guest Mode - NEVER show a fake "Pengguna" profile
        localStorage.removeItem("brnsic_user_profile");
        setCurrentUser(null);
      }

      const storedLikes = localStorage.getItem("brnsic_liked_songs");
      if (storedLikes) {
        setLikedSongIds(JSON.parse(storedLikes));
      }
      const storedPlaylists = localStorage.getItem("brnsic_user_playlists");
      if (storedPlaylists) {
        setUserPlaylists(JSON.parse(storedPlaylists));
      }
      const storedDislikes = localStorage.getItem("brnsic_disliked_songs");
      if (storedDislikes) {
        setDislikedSongIds(JSON.parse(storedDislikes));
      }
      const storedDislikedTracks = localStorage.getItem("brnsic_disliked_tracks_list");
      if (storedDislikedTracks) {
        setDislikedTracks(JSON.parse(storedDislikedTracks));
      }
      const storedTaste = localStorage.getItem("brnsic_user_taste_v1");
      if (storedTaste) {
        try {
          const parsed = JSON.parse(storedTaste);
          // Purge any stale dummy seed weights (like old Sal Priadi) if user has no real plays recorded
          if (parsed && (!parsed.totalPlays || parsed.totalPlays === 0)) {
            parsed.artistWeights = {};
            parsed.likedArtists = [];
            parsed.persona = "Penjelajah Musik";
            setUserTaste(parsed);
            localStorage.setItem("brnsic_user_taste_v1", JSON.stringify(parsed));
          } else if (parsed) {
            setUserTaste(parsed);
          }
          localStorage.removeItem("brnsic_cached_top_artist_tracks");
        } catch (e) {}
      } else {
        const fresh = generateInitialTaste();
        setUserTaste(fresh);
        localStorage.setItem("brnsic_user_taste_v1", JSON.stringify(fresh));
      }
    } catch (e) {}

    // Global touch/click unlock for background audio permission on mobile
    const unlockAudio = () => {
      if (typeof window !== "undefined" && (window.AudioContext || (window as any).webkitAudioContext)) {
        try {
          const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
          ctx.resume().catch(() => {});
        } catch (e) {}
      }
    };
    window.addEventListener("touchstart", unlockAudio, { once: true, passive: true });
    window.addEventListener("click", unlockAudio, { once: true });

    // Check Cloud Session (Supabase / Next.js Auth) - Function declaration hoisted safely
    async function checkAuthSession(explicitToken?: string) {
      try {
        const token =
          explicitToken ||
          (typeof window !== "undefined" ? localStorage.getItem("brnsic_auth_token") : null);
        // Allow cookie session fallback if token is not yet in PWA localStorage
        const headers: Record<string, string> = {};
        if (token) {
          headers["Authorization"] = `Bearer ${token}`;
        }
        const res = await fetch("/api/auth/me", {
          headers,
          cache: "no-store",
          credentials: "include"
        });
        if (res.ok) {
          const data = await res.json();
          if (data.authenticated && data.user) {
            setCurrentUser(data.user);
            if (data.token) {
              try {
                localStorage.setItem("brnsic_auth_token", data.token);
              } catch (e) {}
            }
            try {
              localStorage.setItem("brnsic_user_profile", JSON.stringify(data.user));
            } catch (e) {}
            setIsAuthModalOpen(false);

            // ISOLASI AKUN: Deteksi ganti akun agar cache/antrean/selera akun sebelumnya tidak bocor!
            try {
              const prevUserId = localStorage.getItem("brnsic_last_user_id");
              const isAccountSwitch = Boolean(prevUserId && prevUserId !== data.user.id);
              localStorage.setItem("brnsic_last_user_id", data.user.id);

              if (isAccountSwitch) {
                localStorage.removeItem("brnsic_cached_track");
                localStorage.removeItem("brnsic_cached_queue");
                localStorage.removeItem("brnsic_cached_time");
                localStorage.removeItem("brnsic_recent_history");
                localStorage.removeItem("brnsic_cached_top_artist_tracks");
                localStorage.removeItem("brnsic_selected_artists");
                localStorage.removeItem("brnsic_onboarding_done");
                localStorage.removeItem("brnsic_user_most_played_v1");
                localStorage.removeItem("brnsic_has_user_played");
                playedSongTitlesRef.current.clear();
                recentHistoryRef.current = [];
                setUserMostPlayedTracks([]);
                setRelatedQueue([]);
                setActiveQueue([]);
                activeQueueRef.current = [];
                activeQueueIndexRef.current = 0;
                setActiveQueueIndex(0);
              } else if (!prevUserId) {
                // OTOMATIS GABUNGKAN DATA TAMU KE AKUN (hanya untuk upgrade sesi tamu murni, bukan pindah akun):
                const guestDevId = localStorage.getItem("brnsic_device_id");
                const localLikes = JSON.parse(localStorage.getItem("brnsic_liked_songs") || "[]");
                const localPls = JSON.parse(localStorage.getItem("brnsic_user_playlists") || "[]");
                const localTaste = JSON.parse(localStorage.getItem("brnsic_user_taste_v1") || "{}");

                if (guestDevId || localLikes.length > 0 || localPls.length > 0) {
                  fetch("/api/user/sync", {
                    method: "POST",
                    headers: {
                      "Content-Type": "application/json",
                      ...(token ? { Authorization: `Bearer ${token}` } : {})
                    },
                    credentials: "include",
                    body: JSON.stringify({
                      deviceId: guestDevId,
                      likedSongs: localLikes,
                      playlists: localPls,
                      taste: localTaste
                    })
                  })
                    .then((sRes) => sRes.json())
                    .then((sData) => {
                      if (sData?.user) {
                        setCurrentUser(sData.user);
                        try {
                          localStorage.setItem("brnsic_user_profile", JSON.stringify(sData.user));
                          if (Array.isArray(sData.user.likedSongs)) {
                            setLikedSongIds(sData.user.likedSongs);
                            localStorage.setItem("brnsic_liked_songs", JSON.stringify(sData.user.likedSongs));
                          }
                          if (Array.isArray(sData.user.playlists)) {
                            setUserPlaylists(sData.user.playlists);
                            localStorage.setItem("brnsic_user_playlists", JSON.stringify(sData.user.playlists));
                          }
                        } catch (e) {}
                      }
                    })
                    .catch(() => {});
                }
              }
            } catch (e) {}

            if (data.user.taste) {
              setUserTaste(data.user.taste);
              const dbVector = buildUserTasteVector(
                data.user.taste.likedArtists || [],
                data.user.selectedGenres || Object.keys(data.user.taste.genreWeights || {})
              );
              setUserTasteVector(dbVector);
              try {
                localStorage.setItem("brnsic_user_taste_v1", JSON.stringify(data.user.taste));
              } catch (e) {}
            }
            if (Array.isArray(data.user.likedSongs)) {
              setLikedSongIds(data.user.likedSongs);
              try {
                localStorage.setItem("brnsic_liked_songs", JSON.stringify(data.user.likedSongs));
              } catch (e) {}
            }
            if (Array.isArray(data.user.playlists)) {
              setUserPlaylists(data.user.playlists);
              try {
                localStorage.setItem("brnsic_user_playlists", JSON.stringify(data.user.playlists));
              } catch (e) {}
            }
            if (!data.user.onboardingCompleted && !localStorage.getItem("brnsic_onboarding_done")) {
              setIsOnboardingModalOpen(true);
            }
          } else {
            // Server explicitly returned authenticated: false
            setCurrentUser(null);
            try {
              localStorage.removeItem("brnsic_user_profile");
              localStorage.removeItem("brnsic_auth_token");
            } catch (e) {}
          }
        } else if (res.status === 401 || res.status === 403) {
          // Explicitly unauthorized by server
          setCurrentUser(null);
          try {
            localStorage.removeItem("brnsic_user_profile");
            localStorage.removeItem("brnsic_auth_token");
          } catch (e) {}
        } else {
          // Server error 500/502/504 or proxy failure: Keep cached session!
          const cachedUser = typeof window !== "undefined" ? localStorage.getItem("brnsic_user_profile") : null;
          if (cachedUser) {
            try {
              const parsed = JSON.parse(cachedUser);
              if (parsed && !parsed.email?.includes("@guest.") && !parsed.id?.startsWith("dev_")) {
                setCurrentUser(parsed);
              }
            } catch (e) {}
          }
        }
      } catch (e) {
        // Network error (ERR_INTERNET_DISCONNECTED / offline)
        // CRITICAL: DO NOT wipe currentUser! Retain cached profile so user stays logged in offline
        const cachedUser = typeof window !== "undefined" ? localStorage.getItem("brnsic_user_profile") : null;
        if (cachedUser) {
          try {
            const parsed = JSON.parse(cachedUser);
            if (parsed && !parsed.email?.includes("@guest.") && !parsed.id?.startsWith("dev_")) {
              setCurrentUser(parsed);
            }
          } catch (err) {}
        }
      } finally {
        setIsAuthChecking(false);
      }
    }

    // History Trap: Push an anchor barrier so browser back button never traverses to Google OAuth
    if (typeof window !== "undefined") {
      try {
        window.history.pushState({ page: "home" }, "", window.location.pathname);
      } catch (e) {}

      const urlParams = new URLSearchParams(window.location.search);
      const urlToken = urlParams.get("token");
      const urlUser = urlParams.get("user");
      if (urlToken) {
        try {
          localStorage.setItem("brnsic_auth_token", urlToken);
        } catch (e) {}
      }
      if (urlUser) {
        try {
          const parsedUser = JSON.parse(decodeURIComponent(urlUser));
          if (parsedUser && parsedUser.id) {
            setCurrentUser(parsedUser);
            try {
              localStorage.setItem("brnsic_user_profile", JSON.stringify(parsedUser));
            } catch (e) {}
            setIsAuthModalOpen(false);
          }
        } catch (e) {}
      }

      if (urlParams.get("login_success") === "true") {
        showToast("Login Google Berhasil! Selamat datang di Brnsic.");
        window.history.replaceState({ page: "home" }, "", "/");
        if (urlToken) {
          checkAuthSession(urlToken);
        }
      } else if (urlToken) {
        window.history.replaceState({ page: "home" }, "", "/");
        checkAuthSession(urlToken);
      } else if (urlParams.get("auth_error")) {
        setAuthError(decodeURIComponent(urlParams.get("auth_error") || "Gagal masuk"));
        setIsAuthModalOpen(true);
        window.history.replaceState({ page: "home" }, "", "/");
      }

      // Handle Shared Playlist URL (?playlist=...)
      const playlistParam = urlParams.get("playlist");
      if (playlistParam) {
        fetch(`/api/playlist?id=${encodeURIComponent(playlistParam)}`)
          .then((res) => res.json())
          .then((data) => {
            if (data.success && data.playlist) {
              setActiveCustomPlaylist(data.playlist);
              setCurrentView("custom-playlist");
              showToast(`Membuka playlist: ${data.playlist.name}`);
            }
          })
          .catch(() => {});
      }
    }

    // Handle Supabase OAuth return hash (#access_token=...)
    if (typeof window !== "undefined" && window.location.hash && window.location.hash.includes("access_token=")) {
      const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ""));
      const accessToken = hashParams.get("access_token");
      if (accessToken) {
        fetch("/api/auth/callback", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ accessToken })
        })
          .then((res) => res.json())
          .then((d) => {
            if (d.user) {
              setCurrentUser(d.user);
              try {
                localStorage.setItem("brnsic_user_profile", JSON.stringify(d.user));
              } catch (e) {}
              if (d.token) {
                try {
                  localStorage.setItem("brnsic_auth_token", d.token);
                } catch (e) {}
              }
              if (d.user.taste) {
                setUserTaste(d.user.taste);
                const dbVector = buildUserTasteVector(
                  d.user.taste.likedArtists || [],
                  d.user.selectedGenres || Object.keys(d.user.taste.genreWeights || {})
                );
                setUserTasteVector(dbVector);
              }
              showToast(`Selamat datang, ${d.user.name}! Akun Google terhubung`);
            }
          })
          .catch(() => {})
          .finally(() => {
            window.history.replaceState({ page: "home" }, "", "/");
          });
      }
    }

    (window as any).__handleNativeAuthToken = (token: string, rawUser?: any) => {
      if (token) {
        try {
          localStorage.setItem("brnsic_auth_token", token);
        } catch (e) {}
        if (rawUser) {
          try {
            const parsed = typeof rawUser === "string" ? JSON.parse(decodeURIComponent(rawUser)) : rawUser;
            if (parsed && parsed.id) {
              setCurrentUser(parsed);
              try {
                localStorage.setItem("brnsic_user_profile", JSON.stringify(parsed));
              } catch (e) {}
            }
          } catch (e) {}
        }
        checkAuthSession(token);
        setIsAuthModalOpen(false);
        showToast("Berhasil masuk dengan Google!");
      }
    };

    // Native Android Hardware Back & Web Browser PopState Handler
    // Prevents ever navigating backward into Google OAuth login URL!
    (window as any).__handleNativeBack = () => {
      if (isAuthModalOpenRef.current) {
        setIsAuthModalOpen(false);
        return true;
      }
      if (isZoomedRef.current) {
        setIsZoomed(false);
        return true;
      }
      if (isMobilePlayerOpenRef.current) {
        setIsMobilePlayerOpen(false);
        return true;
      }
      if (currentViewRef.current !== "home") {
        setCurrentView("home");
        setSearchQuery("");
        return true;
      }
      if (isOnboardingModalOpenRef.current) {
        setIsOnboardingModalOpen(false);
        return true;
      }
      return false;
    };

    // Bulletproof History Shield: Keep browser trapped inside Brnsic
    // Never allow pressing Android Back button to navigate to external OAuth / Google Account Chooser!
    const lockHistory = () => {
      try {
        window.history.pushState({ brnsic: "app" }, "", window.location.pathname);
      } catch (e) {}
    };

    lockHistory();

    const handlePopState = () => {
      // Re-push barrier immediately so user can never pop out to Google OAuth!
      lockHistory();

      if (isAuthModalOpenRef.current) {
        setIsAuthModalOpen(false);
        return;
      }
      if (isZoomedRef.current) {
        setIsZoomed(false);
        return;
      }
      if (isMobilePlayerOpenRef.current) {
        setIsMobilePlayerOpen(false);
        return;
      }
      if (currentViewRef.current !== "home") {
        setCurrentView("home");
        setSearchQuery("");
        return;
      }
      if (isOnboardingModalOpenRef.current) {
        setIsOnboardingModalOpen(false);
        return;
      }
    };

    window.addEventListener("popstate", handlePopState);

    // Popup OAuth Cross-Window Listener
    const handlePopupAuthMessage = (event: MessageEvent) => {
      if (event.data && event.data.type === "BRNSIC_AUTH_SUCCESS") {
        const { token, user } = event.data;
        if (token) {
          try {
            localStorage.setItem("brnsic_auth_token", token);
          } catch (e) {}
        }
        if (user) {
          setCurrentUser(user);
          try {
            localStorage.setItem("brnsic_user_profile", JSON.stringify(user));
          } catch (e) {}
          if (user.taste) {
            setUserTaste(user.taste);
            const dbVector = buildUserTasteVector(
              user.taste.likedArtists || [],
              user.selectedGenres || Object.keys(user.taste.genreWeights || {})
            );
            setUserTasteVector(dbVector);
          }
          if (Array.isArray(user.likedSongs)) {
            setLikedSongIds(user.likedSongs);
            try {
              localStorage.setItem("brnsic_liked_songs", JSON.stringify(user.likedSongs));
            } catch (e) {}
          }
          if (Array.isArray(user.playlists)) {
            setUserPlaylists(user.playlists);
            try {
              localStorage.setItem("brnsic_user_playlists", JSON.stringify(user.playlists));
            } catch (e) {}
          }
        }
        setIsAuthModalOpen(false);
        setIsAuthSubmitting(false);
        showToast("Login Google Berhasil! Selamat datang di Brnsic.");
      }
    };

    window.addEventListener("message", handlePopupAuthMessage);

    (window as any).__handleNativeTrackCompleted = () => {
      handleTrackEnded("native-android-completed");
    };

    (window as any).__handleNativeNext = () => {
      if (playNextSongRef.current) {
        playNextSongRef.current(true);
      }
    };

    (window as any).__handleNativePrev = () => {
      playPrevSong();
    };

    (window as any).__handleNativeSeekTo = (positionSeconds: number) => {
      if (handleSeekSecondsRef.current) {
        handleSeekSecondsRef.current(positionSeconds);
      }
    };

    (window as any).__handleNativeLike = () => {
      if (currentTrackRef.current?.id && toggleLikeRef.current) {
        toggleLikeRef.current(currentTrackRef.current.id);
      }
    };

    (window as any).__handleNativePlaybackState = (playing: boolean) => {
      if (playing) resumeCurrentPlayback();
      else if (!isUserExplicitlyPausedRef.current) pauseCurrentPlayback(true);
    };

    let pendingNativeToken: string | undefined;
    try {
      const rawPending = (window as any).BrnsicNative?.consumePendingAuth?.();
      if (rawPending && typeof rawPending === "string") {
        const parsedPending = JSON.parse(rawPending);
        if (parsedPending?.token) {
          pendingNativeToken = parsedPending.token;
          localStorage.setItem("brnsic_auth_token", parsedPending.token);
          if (parsedPending.user) {
            const parsedUser =
              typeof parsedPending.user === "string"
                ? JSON.parse(decodeURIComponent(parsedPending.user))
                : parsedPending.user;
            if (parsedUser?.id) {
              setCurrentUser(parsedUser);
              localStorage.setItem("brnsic_user_profile", JSON.stringify(parsedUser));
            }
          }
        }
      }
    } catch (e) {}

    checkAuthSession(pendingNativeToken);

    return () => {
      window.removeEventListener("popstate", handlePopState);
      window.removeEventListener("message", handlePopupAuthMessage);
      if (scrollTimeoutRef.current) clearTimeout(scrollTimeoutRef.current);
    };
  }, []);

  // 3b. Real-time Caching of Active Queue and Playback Time to LocalStorage
  useEffect(() => {
    if (activeQueue && activeQueue.length > 0 && typeof window !== "undefined") {
      try {
        localStorage.setItem("brnsic_cached_queue", JSON.stringify(activeQueue.slice(0, 40)));
      } catch (e) {}
    }
  }, [activeQueue]);

  useEffect(() => {
    const timer = setInterval(() => {
      if (currentTimeRef.current > 0 && typeof window !== "undefined") {
        try {
          localStorage.setItem("brnsic_cached_time", Math.round(currentTimeRef.current).toString());
        } catch (e) {}
      }
    }, 4000);

    const handleBeforeUnload = () => {
      try {
        if (currentTimeRef.current > 0) {
          localStorage.setItem("brnsic_cached_time", Math.round(currentTimeRef.current).toString());
        }
        if (currentTrackRef.current) {
          localStorage.setItem("brnsic_cached_track", JSON.stringify(currentTrackRef.current));
        }
      } catch (e) {}
    };
    window.addEventListener("beforeunload", handleBeforeUnload);

    return () => {
      clearInterval(timer);
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, []);

  // Continuous Background Audio Keepalive & Anti-Throttle Shield
  const isUserExplicitlyPausedRef = useRef<boolean>(false);
  const audioContextRef = useRef<any>(null);
  const silentNodeRef = useRef<any>(null);
  const mediaStreamAudioRef = useRef<HTMLAudioElement | null>(null);
  const mediaStreamDestRef = useRef<any>(null);

  // WebAudio MediaStream keepalive disabled: native <audio> playback handles iOS/PWA backgrounding directly without audio stutter.
  const startWebAudioKeepalive = () => {};

  const stopWebAudioKeepalive = () => {
    try {
      if (mediaStreamAudioRef.current) {
        mediaStreamAudioRef.current.pause();
      }
    } catch (e) {}
  };

  useEffect(() => {
    const handleBackgroundKeepalive = () => {
      if (isUserExplicitlyPausedRef.current || !isPlayingRef.current) return;
      const audio = nativeAudioRef.current;
      if (playbackModeRef.current === "audio") {
        if (audio?.ended) {
          handleTrackEnded("native-audio-ended-on-background");
        } else if (audio?.paused && audio.src) {
          audio.play().catch(() => {});
        }
        return;
      }
      const player = ytPlayerRef.current;
      if (!activeVideoIdRef.current || !player) return;
      const state = player.getPlayerState?.();
      if (state === 0) handleTrackEnded("youtube-ended-on-background");
      else if (state === 2) player.playVideo?.();
    };
    window.addEventListener("blur", handleBackgroundKeepalive);
    window.addEventListener("pagehide", handleBackgroundKeepalive);
    return () => {
      window.removeEventListener("blur", handleBackgroundKeepalive);
      window.removeEventListener("pagehide", handleBackgroundKeepalive);
    };
  }, []);

  const startBackgroundKeepalive = (forceTrackSync = false) => {
    startWebAudioKeepalive();
    if (typeof window !== "undefined") {
      try {
        const track = currentTrackRef.current;
        const durMs = Math.round((track?.duration || 210) * 1000);
        const posMs = Math.round((currentTimeRef.current || 0) * 1000);
        const title = track?.title || "Brnsic Music";
        const artist = track?.artist || "Memutar di latar belakang";
        const cover = track?.cover || "";
        const trackKey = `${track?.id || ""}::${title}::${artist}::${cover}::${durMs}`;

        if (
          !forceTrackSync &&
          lastKeepaliveTrackKeyRef.current === trackKey &&
          (window as any).BrnsicNative?.updateNativePlaybackState
        ) {
          (window as any).BrnsicNative.updateNativePlaybackState(true, posMs, durMs);
        } else if ((window as any).BrnsicNative?.playAudioWithDuration) {
          lastKeepaliveTrackKeyRef.current = trackKey;
          (window as any).BrnsicNative.playAudioWithDuration(
            "",
            title,
            artist,
            posMs,
            cover,
            durMs
          );
        } else if ((window as any).BrnsicNative?.startPlayback) {
          lastKeepaliveTrackKeyRef.current = trackKey;
          (window as any).BrnsicNative.startPlayback(title, artist, cover);
        }
        lastNativeSyncAtRef.current = Date.now();
      } catch (e) {}
    }
    if (typeof window !== "undefined" && "wakeLock" in navigator) {
      try {
        (navigator as any).wakeLock?.request("screen").catch(() => {});
      } catch (e) {}
    }
  };

  const stopBackgroundKeepalive = (explicitUserPause = false) => {
    stopWebAudioKeepalive();
    if (!explicitUserPause) return;
    if (typeof window !== "undefined") {
      try {
        if ((window as any).BrnsicNative?.pauseAudio) {
          (window as any).BrnsicNative.pauseAudio();
        }
      } catch (e) {}
    }
  };

  // Record User Taste Interaction (Play, Like, Playlist, Skip, Replay, Complete)
  const recordTasteInteraction = (
    song: any,
    action: "play" | "like" | "playlist" | "skip" | "replay" | "complete"
  ) => {
    if (!song || !song.artist) return;
    const artist = song.artist.trim();
    const songId = song.id || song.title;

    setUserTaste((prev) => {
      const nextWeights = { ...prev.artistWeights };
      const nextCounts = { ...prev.playCounts };
      const boost =
        action === "like"
          ? 5
          : action === "playlist"
          ? 4
          : action === "replay"
          ? 4
          : action === "complete"
          ? 3
          : action === "play"
          ? 1
          : -1;
      nextWeights[artist] = Math.max(0, (nextWeights[artist] || 0) + boost);
      if (action === "play") {
        nextCounts[songId] = (nextCounts[songId] || 0) + 1;
      }
      const nextLikedArtists =
        action === "like" && !prev.likedArtists.includes(artist)
          ? [...prev.likedArtists, artist]
          : prev.likedArtists;

      const updated: TasteProfile = {
        ...prev,
        artistWeights: nextWeights,
        playCounts: nextCounts,
        likedArtists: nextLikedArtists,
        persona: derivePersona(nextWeights),
        totalPlays: prev.totalPlays + (action === "play" ? 1 : 0)
      };

      try {
        localStorage.setItem("brnsic_user_taste_v1", JSON.stringify(updated));
      } catch (e) {}
      return updated;
    });

    if (action === "play" || action === "replay") {
      const cleanTitle = (song.title || song.trackName || "").trim();
      if (cleanTitle) {
        setUserMostPlayedTracks((prev) => {
          const key = `${cleanTitle.toLowerCase()}::${artist.toLowerCase()}`;
          const existingIdx = prev.findIndex(
            (item: any) =>
              `${(item.title || "").toLowerCase().trim()}::${(item.artist || "").toLowerCase().trim()}` === key
          );
          const next = [...prev];
          if (existingIdx >= 0) {
            const existing = next[existingIdx];
            const count = Number(existing.playCount || 1) + 1;
            next[existingIdx] = {
              ...existing,
              id: song.id || existing.id,
              cover: song.cover || song.artworkUrl100 || existing.cover || "",
              album: song.album || existing.album || "Single",
              duration: song.duration || existing.duration || 210,
              youtubeId: song.youtubeId || existing.youtubeId,
              playCount: count,
              plays: `${count}x diputar`,
              lastPlayedAt: Date.now()
            };
          } else {
            next.push({
              id: song.id || `played-${Date.now().toString(36)}`,
              title: cleanTitle,
              artist,
              album: song.album || "Single",
              cover: song.cover || song.artworkUrl100 || "",
              duration: song.duration || 210,
              youtubeId: song.youtubeId,
              playCount: 1,
              plays: "1x diputar",
              lastPlayedAt: Date.now()
            });
          }
          next.sort(
            (a: any, b: any) =>
              (b.playCount || 0) - (a.playCount || 0) || (b.lastPlayedAt || 0) - (a.lastPlayedAt || 0)
          );
          const trimmed = next.slice(0, 40);
          try {
            localStorage.setItem("brnsic_user_most_played_v1", JSON.stringify(trimmed));
          } catch {}
          return trimmed;
        });
      }
    }

    // Deep Learning Online Weight Gradient Update
    setUserTasteVector((prevVec) =>
      trainUserVectorOnInteraction(
        prevVec,
        song,
        action === "replay" ? "complete" : (action as any)
      )
    );

    // Also persist interaction to Supabase / Backend Activity Log & Online AI Learning
    try {
      const token = typeof window !== "undefined" ? localStorage.getItem("brnsic_auth_token") : null;
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) {
        headers["Authorization"] = `Bearer ${token}`;
      }

      let devId = "";
      if (typeof window !== "undefined") {
        try {
          devId = localStorage.getItem("brnsic_device_id") || "";
          if (!devId) {
            devId = `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
            localStorage.setItem("brnsic_device_id", devId);
          }
        } catch (e) {}
      }

      fetch("/api/user/activity", {
        method: "POST",
        headers,
        credentials: "include",
        body: JSON.stringify({
          deviceId: devId,
          songId,
          title: song.title || song.trackName,
          artist,
          album: song.album || "",
          genre: song.genre,
          cover: song.cover || currentTrack?.cover || "",
          action,
          duration: song.duration || currentTrack?.duration || 210,
          listenSeconds: Math.floor(currentTimeRef.current)
        })
      })
        .then((res) => res.json())
        .then((data) => {
          if (data?.taste) {
            setUserTaste(data.taste);
            try {
              localStorage.setItem("brnsic_user_taste_v1", JSON.stringify(data.taste));
            } catch (e) {}
          }
          // ONLY update currentUser if there is an active authenticated token!
          // Unauthenticated guest activity must never overwrite currentUser with a dummy "Pengguna" profile.
          if (data?.user && token) {
            setCurrentUser(data.user);
          }
        })
        .catch(() => {});
    } catch (e) {}
  };

  const handleToggleDynamicIsland = (enabled: boolean) => {
    setIsDynamicIslandEnabled(enabled);
    try {
      localStorage.setItem("brnsic_island_enabled", enabled ? "true" : "false");
      if ((window as any).BrnsicNative?.setDynamicIslandEnabled) {
        (window as any).BrnsicNative.setDynamicIslandEnabled(enabled);
      }
      if ((window as any).BrnsicDesktop?.setDynamicIslandEnabled) {
        (window as any).BrnsicDesktop.setDynamicIslandEnabled(enabled);
      }
    } catch (e) {}
    showToast(enabled ? "Dynamic Island diaktifkan" : "Dynamic Island dinonaktifkan");
  };

  const handleRestoreDynamicIsland = () => {
    try {
      if ((window as any).BrnsicNative?.restoreDynamicIsland) {
        (window as any).BrnsicNative.restoreDynamicIsland();
      }
      if ((window as any).BrnsicDesktop?.restoreDynamicIsland) {
        (window as any).BrnsicDesktop.restoreDynamicIsland();
      }
    } catch (e) {}
    showToast("Dynamic Island ditampilkan kembali di layar utama");
  };

  const handleChangeIslandPosition = (pos: "center" | "left" | "right") => {
    setIslandPosition(pos);
    try {
      localStorage.setItem("brnsic_island_pos", pos);
      if ((window as any).BrnsicNative?.setDynamicIslandPosition) {
        (window as any).BrnsicNative.setDynamicIslandPosition(pos, 0);
      }
      if ((window as any).BrnsicDesktop?.setDynamicIslandPosition) {
        (window as any).BrnsicDesktop.setDynamicIslandPosition(pos);
      }
    } catch (e) {}
    showToast(`Posisi Dynamic Island: ${pos === "center" ? "Tengah" : pos === "left" ? "Kiri Atas" : "Kanan Atas"}`);
  };

  function resolveEffectiveAudioQuality(pref: "auto" | "low" | "normal" | "high"): "low" | "normal" | "high" {
    if (pref === "low" || pref === "normal" || pref === "high") return pref;
    if (typeof navigator !== "undefined") {
      const conn = (navigator as any).connection || (navigator as any).mozConnection || (navigator as any).webkitConnection;
      if (conn?.saveData) return "low";
      const eff = String(conn?.effectiveType || "").toLowerCase();
      if (eff === "slow-2g" || eff === "2g") return "low";
      if (eff === "3g") return "normal";
      if (eff === "4g") return "high";
    }
    return "normal";
  }

  function getTargetYouTubeQuality(): string {
    const pref = audioQualityRef.current;
    const effective = resolveEffectiveAudioQuality(pref);
    if (pref === "low" || effective === "low") return "tiny";
    if (pref === "high") return isVideoHiddenRef.current ? "medium" : "hd720";
    // For "auto" and "normal": keep hidden video at low-bandwidth "small" (YouTube DASH still streams full audio cleanly without 720p video stutter)
    return isVideoHiddenRef.current ? "small" : "medium";
  }

  const handleToggleVideoHidden = (hidden: boolean) => {
    setIsVideoHidden(hidden);
    isVideoHiddenRef.current = hidden;
    try {
      localStorage.setItem("brnsic_hide_video", hidden ? "true" : "false");
    } catch (e) {}
    try {
      ytPlayerRef.current?.setPlaybackQuality?.(getTargetYouTubeQuality());
    } catch (e) {}
    showToast(
      hidden
        ? "Video disembunyikan (Mode hemat kuota & audio lebih lancar)"
        : "Video ditampilkan kembali"
    );
  };

  const handleChangeAudioQuality = (quality: "auto" | "low" | "normal" | "high") => {
    setAudioQuality(quality);
    audioQualityRef.current = quality;
    prefetchedStreamIdsRef.current.clear();
    try {
      localStorage.setItem("brnsic_audio_quality", quality);
    } catch (e) {}

    const labelMap: Record<"auto" | "low" | "normal" | "high", string> = {
      auto: "Otomatis (Adaptif jaringan)",
      low: "Hemat Data (~64 kbps)",
      normal: "Normal (~128 kbps)",
      high: "Tinggi / HD (~256 kbps)"
    };

    // Apply immediately to active playback without losing timestamp
    if (playbackModeRef.current === "youtube" && ytPlayerRef.current) {
      try {
        ytPlayerRef.current.setPlaybackQuality?.(getTargetYouTubeQuality());
      } catch {}
    } else if (
      playbackModeRef.current === "audio" &&
      nativeAudioRef.current &&
      !packagedPlaybackRef.current &&
      activeVideoIdRef.current &&
      hasSessionPlaybackStartedRef.current
    ) {
      const audioEl = nativeAudioRef.current;
      const vid = activeVideoIdRef.current;
      const resumePos = audioEl.currentTime || currentTimeRef.current || 0;
      const wasPlaying = isPlayingRef.current && !isUserExplicitlyPausedRef.current;
      const resolvedQ = resolveEffectiveAudioQuality(quality);
      const reqId = playRequestIdRef.current;

      if (resumePos > 1) audioEl.muted = true;
      let restored = false;
      const onReadyRestore = () => {
        if (restored || reqId !== playRequestIdRef.current) return;
        restored = true;
        try {
          if (resumePos > 1 && Number.isFinite(audioEl.duration) && resumePos < audioEl.duration - 1) {
            audioEl.currentTime = resumePos;
          }
        } catch {}
        audioEl.muted = isMutedRef.current;
      };
      audioEl.addEventListener("loadedmetadata", onReadyRestore, { once: true });
      audioEl.addEventListener("canplay", onReadyRestore, { once: true });
      audioEl.src = `/api/stream?id=${encodeURIComponent(vid)}&quality=${resolvedQ}&r=${Date.now()}`;
      audioEl.load();
      if (wasPlaying) {
        audioEl.play().catch(() => {});
      }
    }

    showToast(`Kualitas audio: ${labelMap[quality]}`);
  };

  const saveRecentSearch = (entry: {
    id: string;
    type: "query" | "song" | "artist" | "album";
    label: string;
    subtitle?: string;
    cover?: string;
    payload?: any;
  }) => {
    const cleanLabel = (entry.label || "").trim();
    if (!cleanLabel) return;
    setRecentSearches((prev) => {
      const dedupeKey = `${entry.type}::${cleanLabel.toLowerCase()}`;
      const filtered = prev.filter((item) => `${item.type}::${item.label.toLowerCase()}` !== dedupeKey);
      const next = [{ ...entry, label: cleanLabel }, ...filtered].slice(0, 12);
      try {
        localStorage.setItem("brnsic_recent_searches", JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const removeRecentSearch = (id: string) => {
    setRecentSearches((prev) => {
      const next = prev.filter((item) => item.id !== id);
      try {
        localStorage.setItem("brnsic_recent_searches", JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const clearRecentSearches = () => {
    setRecentSearches([]);
    try {
      localStorage.removeItem("brnsic_recent_searches");
    } catch {}
  };

  const formatPlayCount = (count?: number): string => {
    if (!count || count < 1000) return "";
    if (count >= 1_000_000_000) return `${(count / 1_000_000_000).toFixed(1).replace(/\.0$/, "").replace(".", ",")} M diputar`;
    if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1).replace(/\.0$/, "").replace(".", ",")} jt diputar`;
    return `${Math.round(count / 1_000)} rb diputar`;
  };

  const startVoiceSearch = () => {
    if (typeof window === "undefined") return;
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      showToast("Browser ini belum mendukung pencarian suara");
      return;
    }
    if (isVoiceListening && voiceRecognitionRef.current) {
      try {
        voiceRecognitionRef.current.stop();
      } catch {}
      setIsVoiceListening(false);
      return;
    }
    try {
      const rec = new SpeechRec();
      rec.lang = "id-ID";
      rec.interimResults = true;
      rec.maxAlternatives = 1;
      voiceRecognitionRef.current = rec;
      setIsVoiceListening(true);
      showToast("Mendengarkan... ucapkan judul lagu, artis, atau lirik");
      rec.onresult = (event: any) => {
        const transcript = Array.from(event.results || [])
          .map((r: any) => r?.[0]?.transcript || "")
          .join(" ")
          .trim();
        if (transcript) {
          setSearchQuery(transcript);
          setCurrentView("search");
          const isFinal = Boolean(event.results?.[event.results.length - 1]?.isFinal);
          if (isFinal) {
            setIsSearchDropdownOpen(false);
            saveRecentSearch({ id: `q-${transcript.toLowerCase()}`, type: "query", label: transcript });
            performSearch(transcript);
          }
        }
      };
      rec.onerror = () => {
        setIsVoiceListening(false);
      };
      rec.onend = () => {
        setIsVoiceListening(false);
      };
      rec.start();
    } catch {
      setIsVoiceListening(false);
    }
  };

  useEffect(() => {
    if (!isSearchDropdownOpen) return;
    const onDocDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      const inDesktop = desktopSearchBoxRef.current?.contains(target);
      const inMobile = mobileSearchBoxRef.current?.contains(target);
      if (!inDesktop && !inMobile) {
        setIsSearchDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocDown);
    document.addEventListener("touchstart", onDocDown, { passive: true });
    return () => {
      document.removeEventListener("mousedown", onDocDown);
      document.removeEventListener("touchstart", onDocDown);
    };
  }, [isSearchDropdownOpen]);

  const handleOpenApkWithSession = () => {
    if (typeof window === "undefined") return;
    try {
      const token = localStorage.getItem("brnsic_auth_token") || "";
      if (token && currentUser) {
        const compactUser = {
          id: currentUser.id,
          email: currentUser.email,
          name: currentUser.name,
          avatar: currentUser.avatar?.startsWith("data:") ? "" : currentUser.avatar || "",
          createdAt: currentUser.createdAt,
          onboardingCompleted: Boolean(currentUser.onboardingCompleted)
        };
        const deepLink = `brnsic://auth?login_success=true&token=${encodeURIComponent(token)}&user=${encodeURIComponent(
          JSON.stringify(compactUser)
        )}`;
        window.location.href = deepLink;
        showToast("Membuka APK Brnsic & menyambungkan akun otomatis...");
        return;
      }
      window.location.href = `${window.location.origin}/api/auth/bridge`;
    } catch (e) {}
  };

  const toggleLike = (songId: string) => {
    if (!currentUser) {
      setIsAuthModalOpen(true);
      showToast("Masuk dengan akun Google untuk menyimpan lagu ke favorit");
      return;
    }
    setLikedSongIds((prev) => {
      const isLiking = !prev.includes(songId);
      const next = isLiking ? [...prev, songId] : prev.filter((id) => id !== songId);
      try {
        localStorage.setItem("brnsic_liked_songs", JSON.stringify(next));
      } catch (e) {}
      if (isLiking && currentTrack && currentTrack.id === songId) {
        recordTasteInteraction(currentTrack, "like");
      }
      if (currentUser) {
        const token = typeof window !== "undefined" ? localStorage.getItem("brnsic_auth_token") : null;
        const headers: Record<string, string> = { "Content-Type": "application/json" };
        if (token) {
          headers["Authorization"] = `Bearer ${token}`;
        }
        fetch("/api/user/sync", {
          method: "POST",
          headers,
          credentials: "include",
          body: JSON.stringify({ likedSongs: next, replaceLikes: true })
        }).catch(() => {});
      }
      return next;
    });
  };
  toggleLikeRef.current = toggleLike;

  const toggleDislike = (song: Track) => {
    if (!song) return;
    const songId = song.id || song.title;
    const cleanTitle = (song.title || "").toLowerCase().trim();
    const isDisliked = dislikedSongIds.includes(songId) || dislikedSongIds.includes(cleanTitle);

    if (isDisliked) {
      const nextIds = dislikedSongIds.filter((id) => id !== songId && id !== cleanTitle);
      const nextTracks = dislikedTracks.filter(
        (t) => (t.id || t.title) !== songId && (t.title || "").toLowerCase().trim() !== cleanTitle
      );
      setDislikedSongIds(nextIds);
      setDislikedTracks(nextTracks);
      try {
        localStorage.setItem("brnsic_disliked_songs", JSON.stringify(nextIds));
        localStorage.setItem("brnsic_disliked_tracks_list", JSON.stringify(nextTracks));
      } catch (e) {}
      showToast(`Lagu "${song.title}" dipulihkan (batal disembunyikan)`);
    } else {
      const nextIds = [...dislikedSongIds, songId, cleanTitle];
      const nextTracks = [
        song,
        ...dislikedTracks.filter(
          (t) => (t.id || t.title) !== songId && (t.title || "").toLowerCase().trim() !== cleanTitle
        )
      ];
      setDislikedSongIds(nextIds);
      setDislikedTracks(nextTracks);
      try {
        localStorage.setItem("brnsic_disliked_songs", JSON.stringify(nextIds));
        localStorage.setItem("brnsic_disliked_tracks_list", JSON.stringify(nextTracks));
      } catch (e) {}

      // Heavily penalize artist in user taste
      setUserTaste((prev) => {
        const nextWeights = { ...prev.artistWeights };
        if (song.artist) {
          nextWeights[song.artist] = Math.max(0, (nextWeights[song.artist] || 0) - 12);
        }
        return { ...prev, artistWeights: nextWeights };
      });

      // Train User Taste Vector with harsh negative reinforcement
      setUserTasteVector((prevVec) =>
        trainUserVectorOnInteraction(prevVec, song, "dislike")
      );

      // Remove from upcoming queue immediately
      const prevQueueSnapshot = [...activeQueue];
      const prevIdxSnapshot = activeQueueIndex;
      setActiveQueue((prev) =>
        prev.filter((t) => {
          const tId = t.id || t.title;
          const tTitle = (t.title || t.trackName || "").toLowerCase().trim();
          return tId !== songId && tTitle !== cleanTitle;
        })
      );

      showToast(`Lagu disembunyikan: "${song.title}"`, {
        label: "Urungkan",
        action: () => {
          const restoredIds = nextIds.filter((id) => id !== songId && id !== cleanTitle);
          const restoredTracks = nextTracks.filter(
            (t) => (t.id || t.title) !== songId && (t.title || "").toLowerCase().trim() !== cleanTitle
          );
          setDislikedSongIds(restoredIds);
          setDislikedTracks(restoredTracks);
          setActiveQueue(prevQueueSnapshot);
          setActiveQueueIndex(prevIdxSnapshot);
          try {
            localStorage.setItem("brnsic_disliked_songs", JSON.stringify(restoredIds));
            localStorage.setItem("brnsic_disliked_tracks_list", JSON.stringify(restoredTracks));
          } catch (e) {}
          showToast(`"${song.title}" dipulihkan.`);
        }
      });

      // If currently playing this song, skip immediately!
      if (currentTrack.id === song.id || (currentTrack.title || "").toLowerCase().trim() === cleanTitle) {
        if (playNextSongRef.current) {
          playNextSongRef.current(true);
        }
      }
    }
  };

  // Queue Reordering Handlers (Drag & Drop + Up/Down Buttons + Remove)
  const reorderQueueItem = (fromIdx: number, toIdx: number) => {
    if (
      fromIdx === toIdx ||
      fromIdx < 0 ||
      toIdx < 0 ||
      fromIdx >= activeQueue.length ||
      toIdx >= activeQueue.length
    ) {
      return;
    }
    const updated = [...activeQueue];
    const [moved] = updated.splice(fromIdx, 1);
    updated.splice(toIdx, 0, moved);

    let newActiveIdx = activeQueueIndex;
    if (fromIdx === activeQueueIndex) {
      newActiveIdx = toIdx;
    } else if (fromIdx < activeQueueIndex && toIdx >= activeQueueIndex) {
      newActiveIdx--;
    } else if (fromIdx > activeQueueIndex && toIdx <= activeQueueIndex) {
      newActiveIdx++;
    }

    setActiveQueue(updated);
    setActiveQueueIndex(newActiveIdx);
  };

  const moveQueueItem = (index: number, direction: "up" | "down") => {
    const targetIdx = direction === "up" ? index - 1 : index + 1;
    if (targetIdx < 0 || targetIdx >= activeQueue.length) return;
    reorderQueueItem(index, targetIdx);
  };

  const removeQueueItem = (index: number) => {
    if (index < 0 || index >= activeQueue.length) return;
    if (index === activeQueueIndex) {
      playNextSong(true);
      return;
    }
    const removedTrack = activeQueue[index];
    const prevQueue = [...activeQueue];
    const prevIdx = activeQueueIndex;
    const updated = activeQueue.filter((_, i) => i !== index);
    setActiveQueue(updated);
    if (index < activeQueueIndex) {
      setActiveQueueIndex(activeQueueIndex - 1);
    }
    if (removedTrack?.title) {
      showToast(`"${removedTrack.title}" dihapus dari antrean`, {
        label: "Urungkan",
        action: () => {
          setActiveQueue(prevQueue);
          setActiveQueueIndex(prevIdx);
        }
      });
    }
  };

  const showToast = (msg: string, undo?: { label: string; action: () => void }) => {
    setShuffleToast(msg);
    setToastUndo(undo || null);
    if (shuffleToastTimeoutRef.current) clearTimeout(shuffleToastTimeoutRef.current);
    shuffleToastTimeoutRef.current = setTimeout(() => {
      setShuffleToast(null);
      setToastUndo(null);
    }, undo ? 4500 : 2800);
  };

  const loadFriendsAndShares = async (searchQ = "") => {
    if (!currentUser) return;
    setIsFriendsLoading(true);
    try {
      const [friendsRes, sharesRes] = await Promise.all([
        fetch(`/api/friends${searchQ.trim().length >= 2 ? `?q=${encodeURIComponent(searchQ.trim())}` : ""}`),
        fetch("/api/friends/share")
      ]);
      if (friendsRes.ok) {
        const fd = await friendsRes.json();
        setFriendsList(fd.friends || []);
        setIncomingFriendRequests(fd.incomingRequests || []);
        setOutgoingFriendRequests(fd.outgoingRequests || []);
        if (searchQ.trim().length >= 2) {
          setFriendSearchResults(fd.searchResults || []);
        } else {
          setFriendSearchResults([]);
        }
      }
      if (sharesRes.ok) {
        const sd = await sharesRes.json();
        setReceivedShares(sd.receivedShares || []);
      }
    } catch (e) {}
    setIsFriendsLoading(false);
  };

  useEffect(() => {
    if (currentUser) {
      loadFriendsAndShares();
    }
  }, [currentUser?.id]);

  const handleFriendAction = async (
    action: "request" | "accept" | "reject" | "remove",
    payload: { targetUserId?: string; friendshipId?: string; email?: string }
  ) => {
    try {
      const res = await fetch("/api/friends", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...payload })
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Gagal memproses permintaan teman");
        return;
      }
      if (action === "request") showToast("Permintaan pertemanan terkirim");
      else if (action === "accept") showToast("Sekarang kalian berteman!");
      else if (action === "reject") showToast("Permintaan ditolak");
      else if (action === "remove") showToast("Teman dihapus");
      await loadFriendsAndShares(friendSearchQuery);
    } catch (e) {
      showToast("Gagal menghubungi server");
    }
  };

  const handleSendPlaylistToFriend = async (receiverId: string, playlist: UserPlaylist) => {
    try {
      const res = await fetch("/api/friends/share", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "send",
          receiverId,
          playlistId: playlist.id,
          playlistName: playlist.name,
          playlistCover: playlist.cover,
          songs: playlist.songs
        })
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Gagal mengirim playlist");
        return;
      }
      setSharePlaylistTarget(null);
      showToast(`Playlist "${playlist.name}" dikirim ke teman!`);
    } catch (e) {
      showToast("Gagal mengirim playlist");
    }
  };

  const handleRespondShare = async (action: "accept" | "decline", shareId: string) => {
    try {
      const res = await fetch("/api/friends/share", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, shareId })
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Gagal memproses playlist");
        return;
      }
      if (action === "accept" && data.playlist) {
        const nextPlaylists = [data.playlist, ...userPlaylists];
        setUserPlaylists(nextPlaylists);
        try {
          localStorage.setItem("brnsic_user_playlists", JSON.stringify(nextPlaylists));
        } catch (e) {}
        showToast(`Playlist "${data.playlist.name}" disimpan ke koleksimu!`);
      } else {
        showToast("Kiriman playlist dihapus");
      }
      await loadFriendsAndShares(friendSearchQuery);
    } catch (e) {
      showToast("Gagal menghubungi server");
    }
  };

  // Spotify-grade Tri-State Shuffle Controller ("off" -> "standard" -> "smart" -> "off")
  const toggleShuffleMode = () => {
    const nextMode: "off" | "standard" | "smart" =
      shuffleMode === "off" ? "standard" : shuffleMode === "standard" ? "smart" : "off";
    setShuffleMode(nextMode);
    shuffleModeRef.current = nextMode;
    try {
      localStorage.setItem("brnsic_shuffle_mode", nextMode);
    } catch (e) {}

    const curQ = activeQueueRef.current && activeQueueRef.current.length > 0 ? activeQueueRef.current : activeQueue;
    const curIdx = activeQueueIndexRef.current >= 0 && activeQueueIndexRef.current < curQ.length ? activeQueueIndexRef.current : 0;

    if (nextMode === "standard") {
      if (originalQueueRef.current.length === 0) {
        originalQueueRef.current = [...curQ];
      }
      const played = curQ.slice(0, curIdx + 1);
      const upcoming = curQ
        .slice(curIdx + 1)
        .filter((t) => !t.isSmartRecommendation);
      const shuffledUpcoming = balancedShuffle(upcoming, playedSongTitlesRef.current);
      const newQ = [...played, ...shuffledUpcoming];
      activeQueueRef.current = newQ;
      setActiveQueue(newQ);
      try {
        localStorage.setItem("brnsic_cached_queue", JSON.stringify(newQ.slice(0, 40)));
      } catch (e) {}
      showToast("Shuffle Aktif: Lagu di antrean berikutnya diacak variatif!");
    } else if (nextMode === "smart") {
      if (originalQueueRef.current.length === 0) {
        originalQueueRef.current = [...curQ];
      }
      const played = curQ.slice(0, curIdx + 1);
      const upcoming = curQ
        .slice(curIdx + 1)
        .filter((t) => !t.isSmartRecommendation);
      const shuffledUpcoming = balancedShuffle(upcoming, playedSongTitlesRef.current);

      const discovery = getSmartShuffleCandidates(
        currentTrack,
        curQ,
        playedSongTitlesRef.current,
        userTaste,
        {
          related: relatedQueue,
          topIndo: indonesiaTop50,
          mostPlayed: mostPlayedIndonesia,
          globalTrending: globalTrending
        },
        Math.max(3, Math.ceil(shuffledUpcoming.length / 2)),
        dislikedSongIds,
        userTasteVector
      );

      const woven: any[] = [];
      let cIdx = 0;
      shuffledUpcoming.forEach((t, i) => {
        woven.push(t);
        if ((i + 1) % 2 === 0 && cIdx < discovery.length) {
          woven.push(discovery[cIdx++]);
        }
      });
      while (cIdx < discovery.length && woven.length < 25) {
        woven.push(discovery[cIdx++]);
      }

      const newQ = [...played, ...woven];
      activeQueueRef.current = newQ;
      setActiveQueue(newQ);
      try {
        localStorage.setItem("brnsic_cached_queue", JSON.stringify(newQ.slice(0, 40)));
      } catch (e) {}
      showToast("Smart Shuffle Aktif: Mengacak & menyisipkan rekomendasi sesuai selera!");
    } else {
      // Off: Restore original queue
      if (originalQueueRef.current.length > 0) {
        const curTitle = (currentTrack.title || "").toLowerCase().trim();
        const cleanedOriginal = originalQueueRef.current.filter((t) => !t.isSmartRecommendation);
        const matchIdx = cleanedOriginal.findIndex(
          (t) => (t.title || "").toLowerCase().trim() === curTitle
        );
        if (matchIdx !== -1) {
          activeQueueRef.current = cleanedOriginal;
          activeQueueIndexRef.current = matchIdx;
          setActiveQueue(cleanedOriginal);
          setActiveQueueIndex(matchIdx);
        } else {
          const played = curQ.slice(0, curIdx + 1).filter((t) => !t.isSmartRecommendation);
          const upcoming = cleanedOriginal.filter(
            (t) => !played.some((p) => p.title?.toLowerCase() === t.title?.toLowerCase())
          );
          const restored = [...played, ...upcoming];
          activeQueueRef.current = restored;
          setActiveQueue(restored);
        }
      } else {
        const curTitle = (currentTrack?.title || "").toLowerCase().trim();
        const filtered = curQ.filter((t) => !t.isSmartRecommendation);
        const matchIdx = curTitle
          ? filtered.findIndex((t) => (t.title || "").toLowerCase().trim() === curTitle)
          : -1;
        const safeIdx = matchIdx !== -1 ? matchIdx : Math.min(curIdx, Math.max(0, filtered.length - 1));
        activeQueueRef.current = filtered;
        activeQueueIndexRef.current = safeIdx;
        setActiveQueue(filtered);
        setActiveQueueIndex(safeIdx);
      }
      showToast("Shuffle Dimatikan: Memutar urut sesuai daftar asli.");
    }
  };

  const isCurrentTrackLiked = likedSongIds.includes(currentTrack.id);

  const savePlaylists = (playlists: UserPlaylist[]) => {
    setUserPlaylists(playlists);
    try {
      localStorage.setItem("brnsic_user_playlists", JSON.stringify(playlists));
    } catch (e) {}
    if (currentUser) {
      const userId = currentUser.id;
      const token = typeof window !== "undefined" ? localStorage.getItem("brnsic_auth_token") : null;
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) {
        headers["Authorization"] = `Bearer ${token}`;
      }
      playlistWritesRef.current = playlistWritesRef.current.then(async () => {
        const syncedPlaylists = playlists.map((playlist) => {
          const cover = uploadedPlaylistCoversRef.current.get(`${userId}/${playlist.id}`);
          return cover ? { ...playlist, cover } : playlist;
        });
        await fetch("/api/user/sync", {
          method: "POST",
          headers,
          credentials: "include",
          body: JSON.stringify({ playlists: syncedPlaylists, replacePlaylists: true })
        });
      }).catch(() => {});
    }
  };

  const uploadPhoto = async (photo: Blob, playlistId?: string) => {
    if (!currentUser) throw new Error("Masuk kembali untuk menyimpan foto.");
    const userId = currentUser.id;
    const headers: Record<string, string> = { "Content-Type": "image/jpeg", "X-Brnsic-User": userId };
    try {
      const token = localStorage.getItem("brnsic_auth_token");
      if (token) headers.Authorization = `Bearer ${token}`;
    } catch {}

    const save = async () => {
      const path = playlistId ? `/api/playlist/cover?id=${encodeURIComponent(playlistId)}` : "/api/user/avatar";
      const response = await fetch(path, { method: "PUT", headers, credentials: "include", body: photo })
        .catch(() => { throw new Error("Gagal menghubungi server. Coba lagi."); });
      const data = await response.json().catch(() => null);
      const image = playlistId ? data?.cover : data?.avatar;
      if (!response.ok || data?.userId !== userId || typeof image !== "string") {
        throw new Error(data?.error || "Foto gagal disimpan. Coba lagi.");
      }

      if (playlistId) {
        uploadedPlaylistCoversRef.current.set(`${userId}/${playlistId}`, image);
        const update = (playlists: UserPlaylist[]) => playlists.map((playlist) =>
          playlist.id === playlistId ? { ...playlist, cover: image } : playlist
        );
        setUserPlaylists(update);
        setActiveCustomPlaylist((playlist) => playlist?.id === playlistId ? { ...playlist, cover: image } : playlist);
        try {
          const cached = JSON.parse(localStorage.getItem("brnsic_user_profile") || "null");
          const playlists = JSON.parse(localStorage.getItem("brnsic_user_playlists") || "[]");
          if (cached?.id === userId && Array.isArray(playlists)) {
            localStorage.setItem("brnsic_user_playlists", JSON.stringify(update(playlists)));
          }
        } catch {}
        showToast("Sampul playlist diperbarui.");
      } else {
        setCurrentUser((user) => user?.id === userId ? { ...user, avatar: image } : user);
        try {
          const cached = JSON.parse(localStorage.getItem("brnsic_user_profile") || "null");
          if (cached?.id === userId) {
            localStorage.setItem("brnsic_user_profile", JSON.stringify({ ...cached, avatar: image }));
          }
        } catch {}
        showToast("Foto profil diperbarui.");
      }
    };

    if (!playlistId) return save();
    const pending = playlistWritesRef.current.then(save);
    playlistWritesRef.current = pending.catch(() => {});
    return pending;
  };

  // Google Auth Handler (Supports Native Supabase Google OAuth SSO + Email Fallback)
  const handleGoogleSignIn = async (customEmail?: string) => {
    setAuthError(null);
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setAuthError("Koneksi internet terputus. Sambungkan ke WiFi atau kuota data seluler untuk masuk dengan Google.");
      showToast("Koneksi internet terputus.");
      return;
    }
    setIsAuthSubmitting(true);

    try {
      // 1. Check if Supabase Google OAuth SSO is enabled (opens accounts.google.com account picker)
      const isNative =
        isInsideNativeApk ||
        (typeof window !== "undefined" && Boolean((window as any).BrnsicNative)) ||
        (typeof navigator !== "undefined" && navigator.userAgent.includes("BrnsicNative")) ||
        (window as any).Capacitor?.getPlatform?.() === "android";

      const externalAuthOpener =
        typeof window !== "undefined"
          ? ((isNative && (window as any).BrnsicNative?.openExternalAuth) ||
              ((isInsideDesktopApp || Boolean((window as any).BrnsicDesktop?.isDesktop)) &&
                (window as any).BrnsicDesktop?.openExternalAuth))
          : null;

      if (externalAuthOpener) {
        const bridgeOrigin =
          window.location.origin && !window.location.origin.includes("localhost") && window.location.origin.startsWith("http")
            ? window.location.origin
            : "https://brnsic.vercel.app";
        externalAuthOpener(`${bridgeOrigin}/api/auth/bridge`);
        setIsAuthSubmitting(false);
        return;
      }

      const oauthRes = await fetch(`/api/auth/google/oauth?platform=${isNative ? "native_apk" : "web"}`).catch(() => null);
      if (oauthRes && oauthRes.ok) {
        const oauthData = await oauthRes.json();
        if (oauthData.url && oauthData.enabled) {
          if (typeof window !== "undefined" && (window as any).BrnsicNative?.openExternalAuth) {
            (window as any).BrnsicNative.openExternalAuth(oauthData.url);
            setIsAuthSubmitting(false);
            return;
          }

          // Open Google OAuth in a popup window so accounts.google.com NEVER enters this tab's history!
          const width = 500;
          const height = 650;
          const left = window.screenX + (window.outerWidth - width) / 2;
          const top = window.screenY + (window.outerHeight - height) / 2;
          const popup = window.open(
            oauthData.url,
            "BrnsicGoogleLogin",
            `width=${width},height=${height},left=${left},top=${top},status=0,toolbar=0,menubar=0,location=1`
          );

          if (popup) {
            // Popup opened! postMessage listener handles the rest
            return;
          }

          // Fallback if popup is blocked
          window.location.replace(oauthData.url);
          return;
        }
      }

      // 2. If Google OAuth toggle is not enabled in Supabase yet, prompt for Gmail input
      const targetEmail = (customEmail || googleEmail).trim().toLowerCase();
      if (!targetEmail || !targetEmail.includes("@")) {
        setAuthError("Masukkan alamat email Gmail kamu, atau aktifkan Google Provider di Supabase.");
        setIsAuthSubmitting(false);
        return;
      }

      // 3. Direct Google Sign In with the user's REAL email (no password needed)
      const targetName = targetEmail.split("@")[0].replace(/[._-]/g, " ");

      const res = await fetch("/api/auth/google", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: targetEmail,
          name: targetName,
          avatar: `https://api.dicebear.com/7.x/identicon/svg?seed=${encodeURIComponent(targetEmail)}`
        })
      });

      const data = await res.json();
      if (!res.ok || data.error) {
        setAuthError(data.error || "Gagal masuk dengan Google");
        return;
      }

      setCurrentUser(data.user);
      try {
        localStorage.setItem("brnsic_user_profile", JSON.stringify(data.user));
      } catch (e) {}
      setIsAuthModalOpen(false);
      setGoogleEmail("");

      if (data.token) {
        try {
          localStorage.setItem("brnsic_auth_token", data.token);
        } catch (e) {}
      }

      try {
        localStorage.setItem("brnsic_last_gmail", targetEmail);
      } catch (e) {}

      if (data.user?.taste) {
        setUserTaste(data.user.taste);
        const dbVector = buildUserTasteVector(
          data.user.taste.likedArtists || [],
          data.user.selectedGenres || Object.keys(data.user.taste.genreWeights || {})
        );
        setUserTasteVector(dbVector);
        try {
          localStorage.setItem("brnsic_user_taste_v1", JSON.stringify(data.user.taste));
        } catch (e) {}
      }

      if (Array.isArray(data.user?.playlists) && data.user.playlists.length > 0) {
        setUserPlaylists(data.user.playlists);
        try {
          localStorage.setItem("brnsic_user_playlists", JSON.stringify(data.user.playlists));
        } catch (e) {}
      } else if (userPlaylists.length > 0) {
        try {
          fetch("/api/user/sync", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              ...(data.token ? { Authorization: `Bearer ${data.token}` } : {})
            },
            credentials: "include",
            body: JSON.stringify({
              likedSongs: likedSongIds.length > 0 ? likedSongIds : undefined,
              playlists: userPlaylists,
              taste: userTaste
            })
          }).catch(() => {});
        } catch (e) {}
      }

      if (Array.isArray(data.user?.likedSongs) && data.user.likedSongs.length > 0) {
        setLikedSongIds(data.user.likedSongs);
        try {
          localStorage.setItem("brnsic_liked_songs", JSON.stringify(data.user.likedSongs));
        } catch (e) {}
      }

      showToast(`Selamat datang, ${data.user.name}! Akun Google terhubung`);

      if (!data.user?.onboardingCompleted && !localStorage.getItem("brnsic_onboarding_done")) {
        setIsOnboardingModalOpen(true);
      }
    } catch (err: any) {
      setAuthError("Koneksi gagal. Coba beberapa saat lagi.");
    } finally {
      setIsAuthSubmitting(false);
    }
  };

  // Email & Password Auth Handler (Login & Register)
  const handleEmailAuthSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setAuthError(null);
    if (!authEmail || !authEmail.includes("@")) {
      setAuthError("Masukkan alamat email yang valid");
      return;
    }
    if (!authPassword || authPassword.length < 6) {
      setAuthError("Kata sandi minimal 6 karakter");
      return;
    }
    if (authMode === "register" && !authName.trim()) {
      setAuthError("Nama lengkap wajib diisi");
      return;
    }

    setIsAuthSubmitting(true);
    try {
      const endpoint = authMode === "register" ? "/api/auth/register" : "/api/auth/login";
      const payload: any = {
        email: authEmail.trim().toLowerCase(),
        password: authPassword
      };
      if (authMode === "register") {
        payload.name = authName.trim();
      }

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        setAuthError(data.error || "Gagal masuk");
        return;
      }

      if (data.token) {
        try {
          localStorage.setItem("brnsic_auth_token", data.token);
        } catch (e) {}
      }

      if (data.user) {
        setCurrentUser(data.user);
        try {
          localStorage.setItem("brnsic_user_profile", JSON.stringify(data.user));
        } catch (e) {}
        if (data.user.taste) {
          setUserTaste(data.user.taste);
          const dbVector = buildUserTasteVector(
            data.user.taste.likedArtists || [],
            data.user.selectedGenres || Object.keys(data.user.taste.genreWeights || {})
          );
          setUserTasteVector(dbVector);
        }
        if (Array.isArray(data.user.likedSongs)) {
          setLikedSongIds(data.user.likedSongs);
          try {
            localStorage.setItem("brnsic_liked_songs", JSON.stringify(data.user.likedSongs));
          } catch (e) {}
        }
        if (Array.isArray(data.user.playlists)) {
          setUserPlaylists(data.user.playlists);
          try {
            localStorage.setItem("brnsic_user_playlists", JSON.stringify(data.user.playlists));
          } catch (e) {}
        }
        if (!data.user.onboardingCompleted && !localStorage.getItem("brnsic_onboarding_done")) {
          setIsOnboardingModalOpen(true);
        }
        showToast(`Selamat datang, ${data.user.name}!`);
      }
    } catch (err) {
      setAuthError("Gagal menghubungi server. Periksa koneksi internet.");
    } finally {
      setIsAuthSubmitting(false);
    }
  };

  // Logout Handler (Stops audio, purges auth token & cached data, locks to Welcome Gate)
  const handleLogout = async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch (e) {}
    try {
      localStorage.removeItem("brnsic_auth_token");
      localStorage.removeItem("brnsic_user_profile");
      localStorage.removeItem("brnsic_liked_songs");
      localStorage.removeItem("brnsic_user_playlists");
      localStorage.removeItem("brnsic_user_taste_v1");
      localStorage.removeItem("brnsic_user_most_played_v1");
      localStorage.removeItem("brnsic_cached_track");
      localStorage.removeItem("brnsic_cached_queue");
      localStorage.removeItem("brnsic_cached_time");
      localStorage.removeItem("brnsic_recent_history");
      localStorage.removeItem("brnsic_selected_artists");
      localStorage.removeItem("brnsic_onboarding_done");
      localStorage.removeItem("brnsic_cached_top_artist_tracks");
      localStorage.removeItem("brnsic_last_user_id");
      localStorage.removeItem("brnsic_has_user_played");
    } catch (e) {}
    try {
      if (nativeAudioRef.current) {
        nativeAudioRef.current.pause();
        nativeAudioRef.current.removeAttribute("src");
        nativeAudioRef.current.load();
      }
      if (ytPlayerRef.current?.stopVideo) {
        ytPlayerRef.current.stopVideo();
      }
      if ((window as any).BrnsicNative?.pauseAudio) {
        (window as any).BrnsicNative.pauseAudio();
      }
    } catch (e) {}
    setIsPlaying(false);
    isPlayingRef.current = false;
    hasUserStartedPlaybackRef.current = false;
    setHasUserStartedPlayback(false);
    playedSongTitlesRef.current.clear();
    recentHistoryRef.current = [];
    setRelatedQueue([]);
    setActiveQueue([]);
    activeQueueRef.current = [];
    activeQueueIndexRef.current = 0;
    setActiveQueueIndex(0);
    setUserMostPlayedTracks([]);
    setUserTaste(DEFAULT_INITIAL_TASTE);
    setUserTasteVector(buildUserTasteVector([], []));
    setCurrentUser(null);
    setLikedSongIds([]);
    setUserPlaylists([]);
    setIsProfileDropdownOpen(false);
    setIsProfileModalOpen(false);
    showToast("Berhasil keluar dari akun.");
  };

  // Cold-Start Onboarding Submit Handler (Saves to state, LocalStorage & Supabase DB)
  const handleOnboardingSubmit = async () => {
    if (selectedOnboardingArtists.length + selectedOnboardingGenres.length < 3) {
      showToast("Pilih minimal 3 artis atau genre favorit untuk melanjutkan");
      return;
    }
    setIsOnboardingSubmitting(true);
    try {
      const hasRealPlayHistory = (userTaste.totalPlays || 0) > 0;
      const nextArtistWeights: Record<string, number> = hasRealPlayHistory
        ? { ...userTaste.artistWeights }
        : {};
      selectedOnboardingArtists.forEach((a) => {
        nextArtistWeights[a] = (nextArtistWeights[a] || 0) + 6;
      });

      const nextGenreWeights: Record<string, number> = hasRealPlayHistory
        ? { ...(userTaste.genreWeights || {}) }
        : {};
      selectedOnboardingGenres.forEach((g) => {
        nextGenreWeights[g] = (nextGenreWeights[g] || 0) + 6;
      });

      const nextLikedArtists = hasRealPlayHistory
        ? Array.from(new Set([...userTaste.likedArtists, ...selectedOnboardingArtists]))
        : Array.from(new Set(selectedOnboardingArtists));

      const persona = derivePersona(nextArtistWeights, selectedOnboardingGenres);
      const updatedTaste: TasteProfile = {
        ...userTaste,
        persona,
        artistWeights: nextArtistWeights,
        genreWeights: nextGenreWeights,
        likedArtists: nextLikedArtists,
        selectedGenres: selectedOnboardingGenres
      };

      setUserTaste(updatedTaste);
      const nextVector = buildUserTasteVector(
        nextLikedArtists,
        selectedOnboardingGenres
      );
      setUserTasteVector(nextVector);

      localStorage.setItem("brnsic_user_taste_v1", JSON.stringify(updatedTaste));
      localStorage.setItem("brnsic_onboarding_done", "true");
      localStorage.setItem("brnsic_selected_artists", JSON.stringify(selectedOnboardingArtists));

      if (currentUser) {
        setCurrentUser((prev) => (prev ? { ...prev, selectedArtists: selectedOnboardingArtists } : null));
        await fetch("/api/user/onboarding", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            selectedArtists: selectedOnboardingArtists,
            selectedGenres: selectedOnboardingGenres
          })
        }).catch(() => {});
      }

      // Preload chosen artist tracks immediately so home shelf is populated in 0ms
      const primaryArtist = selectedOnboardingArtists[0];
      if (primaryArtist) {
        if (!hasUserStartedPlayback) {
          const match = POPULAR_SEARCH_CATALOG.find((s) =>
            s.artist.toLowerCase().includes(primaryArtist.toLowerCase())
          );
          if (match) {
            const norm = normalizeSong(match);
            setCurrentTrack(norm);
            try {
              localStorage.setItem("brnsic_cached_track", JSON.stringify(norm));
            } catch (e) {}
          }
        }

        fetch(`/api/search?q=${encodeURIComponent(primaryArtist)}`)
          .then((r) => r.json())
          .then((sData) => {
            const list = sData.songs || sData.results || [];
            if (list.length > 0) {
              const formatted = list.map((s: any) => ({
                id: s.trackId || `track-${s.id}`,
                title: s.trackName || s.title,
                artist: s.artistName || s.artist,
                album: s.album || "Single",
                cover: s.artworkUrl100 || s.cover,
                duration: s.duration || 210,
                genre: "Pop"
              }));
              setTopArtistShelfTracks(formatted);
              if (!hasUserStartedPlayback && formatted[0]) {
                const norm = normalizeSong(formatted[0]);
                setCurrentTrack(norm);
                try {
                  localStorage.setItem("brnsic_cached_track", JSON.stringify(norm));
                } catch (e) {}
              }
              try {
                localStorage.removeItem("brnsic_cached_top_artist_tracks");
              } catch (e) {}
            }
          })
          .catch(() => {});
      }

      setIsOnboardingModalOpen(false);
      showToast(`Preferensi tersimpan! Selera: ${persona}`);

      // Re-order queue with Deep Learning Latent Factor scoring so current session immediately matches their taste!
      setActiveQueue((prev) => {
        if (prev.length <= 1) return prev;
        const current = prev[activeQueueIndex] || prev[0];
        const rest = prev.filter((_, idx) => idx !== activeQueueIndex);

        const ranked = rankTracksByDeepLearning(
          nextVector,
          rest,
          recentHistoryRef.current,
          dislikedSongIds,
          rest.length,
          false,
          selectedOnboardingArtists
        );

        return [current, ...ranked];
      });
    } catch (e) {
      localStorage.setItem("brnsic_onboarding_done", "true");
      setIsOnboardingModalOpen(false);
    } finally {
      setIsOnboardingSubmitting(false);
    }
  };

  const handleDismissOnboarding = () => {
    setIsOnboardingModalOpen(false);
    try {
      localStorage.setItem("brnsic_onboarding_done", "true");
    } catch (e) {}
    if (currentUser) {
      fetch("/api/user/onboarding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          selectedArtists: selectedOnboardingArtists,
          selectedGenres: selectedOnboardingGenres
        })
      }).catch(() => {});
    }
  };

  const handleCreatePlaylist = () => {
    if (!currentUser) {
      setIsAuthModalOpen(true);
      showToast("Masuk dengan akun Google untuk membuat playlist");
      return;
    }
    if (!newPlaylistName.trim()) return;
    const newPl: UserPlaylist = {
      id: `pl-${Date.now()}`,
      name: newPlaylistName.trim(),
      description: "Playlist Pribadi",
      songs: [],
      createdAt: Date.now()
    };
    const updated = [...userPlaylists, newPl];
    savePlaylists(updated);
    setNewPlaylistName("");
    setIsCreatePlaylistModalOpen(false);
    setActiveCustomPlaylist(newPl);
    setCurrentView("custom-playlist");
  };

  const openCustomPlaylist = (pl: any) => {
    setActiveCustomPlaylist(pl);
    setCurrentView("custom-playlist");
  };

  const handleSharePlaylist = () => {
    if (!activeCustomPlaylist) return;
    const shareUrl = `${window.location.origin}/?playlist=${encodeURIComponent(activeCustomPlaylist.id)}`;

    if (navigator.share) {
      navigator.share({
        title: activeCustomPlaylist.name,
        text: `Dengarkan playlist "${activeCustomPlaylist.name}" di Brnsic!`,
        url: shareUrl
      }).catch(() => {
        try {
          navigator.clipboard?.writeText(shareUrl);
          showToast("Tautan playlist berhasil disalin ke clipboard!");
        } catch (e) {}
      });
    } else {
      try {
        navigator.clipboard.writeText(shareUrl);
        showToast("Tautan playlist berhasil disalin ke clipboard! Kirimkan ke temanmu.");
      } catch (e) {
        showToast(`Tautan: ${shareUrl}`);
      }
    }
  };

  const handleSaveSharedPlaylist = () => {
    if (!activeCustomPlaylist) return;
    if (userPlaylists.some((p) => p.id === activeCustomPlaylist.id)) {
      showToast("Playlist ini sudah ada di koleksimu");
      return;
    }
    const clonedPl: UserPlaylist = {
      ...activeCustomPlaylist,
      id: `pl-${Date.now()}`
    };
    const nextList = [...userPlaylists, clonedPl];
    savePlaylists(nextList);
    setActiveCustomPlaylist(clonedPl);
    showToast(`Playlist "${clonedPl.name}" berhasil disimpan ke koleksimu!`);
  };

  const handleAddSongToPlaylist = (playlistId: string) => {
    if (!currentUser) {
      setIsAuthModalOpen(true);
      showToast("Masuk dengan akun Google untuk menambahkan lagu ke playlist");
      return;
    }
    if (!songToAddToPlaylist) return;
    const updated = userPlaylists.map((pl) => {
      if (pl.id === playlistId) {
        const exists = pl.songs.some((s) => s.title.toLowerCase() === songToAddToPlaylist.title.toLowerCase());
        if (!exists) {
          return {
            ...pl,
            cover: pl.cover || songToAddToPlaylist.cover,
            songs: [...pl.songs, songToAddToPlaylist]
          };
        }
      }
      return pl;
    });
    savePlaylists(updated);
    setSongToAddToPlaylist(null);
  };

  const handleRemoveSongFromPlaylist = (playlistId: string, songId: string) => {
    const updated = userPlaylists.map((pl) => {
      if (pl.id === playlistId) {
        return {
          ...pl,
          songs: pl.songs.filter((s) => s.id !== songId)
        };
      }
      return pl;
    });
    savePlaylists(updated);
    if (activeCustomPlaylist && activeCustomPlaylist.id === playlistId) {
      setActiveCustomPlaylist(updated.find((p) => p.id === playlistId) || null);
    }
  };

  const handleDeletePlaylist = (playlistId: string) => {
    const updated = userPlaylists.filter((pl) => pl.id !== playlistId);
    savePlaylists(updated);
    if (activeCustomPlaylist?.id === playlistId) {
      setActiveCustomPlaylist(null);
      setCurrentView("home");
    }
  };

  // 4. Fetch Real-Time Charts on Mount (with Offline Cache Support)
  const loadTrendingData = async () => {
    // If device is offline, restore from cache immediately
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      try {
        const cached = localStorage.getItem("brnsic_cached_trending");
        if (cached) {
          const data = JSON.parse(cached);
          if (data.indonesiaTop50 && data.indonesiaTop50.length > 0) {
            setIndonesiaTop50(data.indonesiaTop50);
            setActiveQueue((prev) => (prev.length === 0 && !hasUserStartedPlaybackRef.current ? data.indonesiaTop50 : prev));
          }
          if (data.mostPlayedIndonesia && data.mostPlayedIndonesia.length > 0) setMostPlayedIndonesia(data.mostPlayedIndonesia);
          if (data.viralIndonesia && data.viralIndonesia.length > 0) setViralIndonesia(data.viralIndonesia);
          if (data.globalTrending && data.globalTrending.length > 0) setGlobalTrending(data.globalTrending);
          if (data.popularArtists && data.popularArtists.length > 0) setPopularArtists(data.popularArtists);
        }
      } catch (e) {}
      return;
    }

    try {
      const res = await fetch("/api/trending");
      if (res.ok) {
        const data = await res.json();
        if (data.indonesiaTop50 && data.indonesiaTop50.length > 0) {
          setIndonesiaTop50(data.indonesiaTop50);
          // Initialize activeQueue to Top 50 only if completely empty and playback hasn't started
          setActiveQueue((prev) => (prev.length === 0 && !hasUserStartedPlaybackRef.current ? data.indonesiaTop50 : prev));
        }
        if (data.mostPlayedIndonesia && data.mostPlayedIndonesia.length > 0)
          setMostPlayedIndonesia(data.mostPlayedIndonesia);
        if (data.viralIndonesia && data.viralIndonesia.length > 0) setViralIndonesia(data.viralIndonesia);
        if (data.globalTrending && data.globalTrending.length > 0) setGlobalTrending(data.globalTrending);
        if (data.popularArtists && data.popularArtists.length > 0) setPopularArtists(data.popularArtists);
        const now = new Date();
        setLastChartUpdated(`${now.getHours()}:${now.getMinutes() < 10 ? "0" : ""}${now.getMinutes()}`);
        try {
          localStorage.setItem("brnsic_cached_trending", JSON.stringify(data));
        } catch (e) {}
      }
    } catch (err) {
      // Graceful offline fallback from local cache
      try {
        const cached = localStorage.getItem("brnsic_cached_trending");
        if (cached) {
          const data = JSON.parse(cached);
          if (data.indonesiaTop50 && data.indonesiaTop50.length > 0) setIndonesiaTop50(data.indonesiaTop50);
          if (data.mostPlayedIndonesia && data.mostPlayedIndonesia.length > 0) setMostPlayedIndonesia(data.mostPlayedIndonesia);
          if (data.viralIndonesia && data.viralIndonesia.length > 0) setViralIndonesia(data.viralIndonesia);
          if (data.globalTrending && data.globalTrending.length > 0) setGlobalTrending(data.globalTrending);
          if (data.popularArtists && data.popularArtists.length > 0) setPopularArtists(data.popularArtists);
        }
      } catch (e) {}
    }
  };

  useEffect(() => {
    loadTrendingData();
  }, []);

  function clearYouTubeStartTimer() {
    window.clearTimeout(youtubeStartTimerRef.current);
    youtubeStartTimerRef.current = undefined;
  }

  function reportPlaybackFailure(message: string, waitForUser = true) {
    clearYouTubeStartTimer();
    isUserExplicitlyPausedRef.current = waitForUser;
    isPlayingRef.current = false;
    setIsPlaying(false);
    setIsLoadingSong(false);
    if ("mediaSession" in navigator) navigator.mediaSession.playbackState = "paused";
    showToast(message);
  }

  function waitForYouTubeStart() {
    clearYouTubeStartTimer();
    const request = playRequestIdRef.current;
    youtubeStartTimerRef.current = window.setTimeout(() => {
      if (request !== playRequestIdRef.current || isPlayingRef.current || isUserExplicitlyPausedRef.current) return;
      pendingYouTubeRef.current = null;
      // Try next YouTube candidate or safely advance instead of stopping dead!
      if (availableCandidatesRef.current.length > candidateIndexRef.current + 1) {
        candidateIndexRef.current += 1;
        const nextVid = availableCandidatesRef.current[candidateIndexRef.current];
        if (nextVid && ytPlayerRef.current?.loadVideoById) {
          lastTrackChangeTimeRef.current = Date.now();
          waitForYouTubeStart();
          loadYouTubeSource(ytPlayerRef.current, nextVid, 0);
          return;
        }
      }
      if (consecutiveErrorsRef.current < 3 && activeQueueRef.current.length > 1) {
        consecutiveErrorsRef.current += 1;
        showToast("Lagu gagal dimuat, lanjut ke lagu berikutnya...");
        playNextSongRef.current(false);
        return;
      }
      reportPlaybackFailure("Audio belum bisa dimulai. Coba putar dari pemutar YouTube.");
    }, 11000);
  }

  function loadYouTubeSource(player: any, id: string, position: number) {
    setReadyYoutubeVideoId((ready) => ready === id ? ready : null);
    activeVideoIdRef.current = id;
    pendingYouTubeRef.current = null;
    if (isMutedRef.current) player.mute?.();
    else player.unMute?.();
    if (!isIOSClient()) player.setVolume?.(Math.round(volumeRef.current * 100));
    const quality = getTargetYouTubeQuality();
    player.loadVideoById({
      videoId: id,
      startSeconds: Math.max(0, position),
      suggestedQuality: quality
    });
    try {
      player.setPlaybackQuality?.(quality);
    } catch {}
  }

  function fallbackToYouTube(id: string, position = 0) {
    const request = playRequestIdRef.current;
    if (fallbackTriggeredReqIdRef.current === request || isUserExplicitlyPausedRef.current) return;
    fallbackTriggeredReqIdRef.current = request;
    playbackModeRef.current = "youtube";
    nativeAudioRef.current?.pause();
    pendingFadeInRef.current = false;
    setShowYouTubeFallback(true);
    isPlayingRef.current = false;
    setIsPlaying(false);
    setIsLoadingSong(true);
    waitForYouTubeStart();
    if (youtubeReadyRef.current && ytPlayerRef.current) {
      try {
        loadYouTubeSource(ytPlayerRef.current, id, position);
      } catch {
        reportPlaybackFailure("Audio belum bisa dimulai. Coba putar dari pemutar YouTube.");
      }
    } else {
      pendingYouTubeRef.current = { id, position };
    }
  }

  const canInitializeYouTube = Boolean(currentUser) && !isAuthChecking;
  useEffect(() => {
    if (!canInitializeYouTube) return;
    if (!window.YT && !document.getElementById("brnsic-youtube-api")) {
      const tag = document.createElement("script");
      tag.id = "brnsic-youtube-api";
      tag.src = "https://www.youtube.com/iframe_api";
      tag.onerror = () => {
        // Suppress unhandled network error if offline on initial page load
      };
      const firstScriptTag = document.getElementsByTagName("script")[0];
      firstScriptTag?.parentNode?.insertBefore(tag, firstScriptTag);
    }

    let bufferTimer: number | undefined;
    let retriedRequest = -1;
    let ytRetryStage = 0;
    const clearYouTubeBuffer = () => {
      window.clearTimeout(bufferTimer);
      bufferTimer = undefined;
    };
    const waitForYouTubeBuffer = (player: any) => {
      if (bufferTimer !== undefined || isUserExplicitlyPausedRef.current) return;
      const request = playRequestIdRef.current;
      const videoId = player.getVideoData?.()?.video_id || activeVideoIdRef.current;
      if (!videoId) return;
      if (retriedRequest !== request) {
        retriedRequest = request;
        ytRetryStage = 0;
      }
      bufferTimer = window.setTimeout(() => {
        bufferTimer = undefined;
        if (request !== playRequestIdRef.current || isUserExplicitlyPausedRef.current ||
            playbackModeRef.current !== "youtube" || player.getPlayerState?.() !== 3) return;
        const currentVideoId = player.getVideoData?.()?.video_id || activeVideoIdRef.current;
        if (currentVideoId !== videoId) return;
        if (navigator.onLine === false) {
          waitForYouTubeBuffer(player);
          return;
        }
        const position = player.getCurrentTime?.() || currentTimeRef.current;
        if (ytRetryStage === 0) {
          // Stage 1: Gently drop video quality & nudge playback without wiping buffer
          ytRetryStage = 1;
          try {
            player.setPlaybackQuality?.("small");
            player.playVideo?.();
          } catch {}
          waitForYouTubeBuffer(player);
          return;
        }
        if (ytRetryStage === 1) {
          // Stage 2: Gentle seek nudge to unstick decoder without reloading the whole player
          ytRetryStage = 2;
          try {
            player.setPlaybackQuality?.("small");
            player.seekTo?.(Math.max(0, position), true);
            player.playVideo?.();
          } catch {}
          waitForYouTubeBuffer(player);
          return;
        }
        if (ytRetryStage === 2) {
          // Stage 3: Clean reload at exact timestamp with low-bandwidth video
          ytRetryStage = 3;
          setIsLoadingSong(true);
          player.loadVideoById({
            videoId,
            startSeconds: Math.max(0, position),
            suggestedQuality: "small"
          });
          waitForYouTubeBuffer(player);
          return;
        }
        if (consecutiveErrorsRef.current < 3 && activeQueueRef.current.length > 1) {
          consecutiveErrorsRef.current += 1;
          showToast("Koneksi lagu terputus, lanjut ke lagu berikutnya...");
          playNextSongRef.current(false);
          return;
        }
        isUserExplicitlyPausedRef.current = true;
        player.pauseVideo?.();
        setIsLoadingSong(false);
        setIsPlaying(false);
        isPlayingRef.current = false;
        showToast("Koneksi audio terputus. Ketuk Putar untuk melanjutkan.");
      }, ytRetryStage === 0 ? 9000 : 11000);
    };

    const initPlayer = () => {
      if (window.YT && window.YT.Player && !ytPlayerRef.current) {
        const targetNode = document.getElementById("master-yt-player");
        if (!targetNode) return;

        const initialVid =
          getVerifiedVideoId(currentTrack.title, currentTrack.artist) ||
          currentTrackRef.current?.youtubeId ||
          pendingYouTubeRef.current?.id ||
          "";

        ytPlayerRef.current = new window.YT.Player("master-yt-player", {
          host: "https://www.youtube.com",
          videoId: initialVid,
          playerVars: {
            autoplay: 0, // Starts PAUSED! No sudden blast of sound!
            controls: 1,
            fs: 0,
            modestbranding: 1,
            rel: 0,
            playsinline: 1,
            enablejsapi: 1,
            origin:
              typeof window !== "undefined" && window.location.origin
                ? window.location.origin
                : "https://brnsic.vercel.app"
          },
          events: {
            onReady: (event: any) => {
              youtubeReadyRef.current = true;
              const pending = pendingYouTubeRef.current;
              const iframe = event.target.getIframe?.();
              if (iframe) iframe.title = "Pemutar YouTube";
              if (!pending || playbackModeRef.current !== "youtube" || isUserExplicitlyPausedRef.current) return;
              try {
                loadYouTubeSource(event.target, pending.id, pending.position);
              } catch {
                reportPlaybackFailure("Pemutar YouTube tidak dapat memuat lagu ini.");
              }
            },
            onAutoplayBlocked: () => {
              if (playbackModeRef.current !== "youtube" || isPlayingRef.current) return;
              if (isVideoHiddenRef.current) {
                setIsVideoHidden(false);
                isVideoHiddenRef.current = false;
              }
              reportPlaybackFailure("Ketuk tombol putar di pemutar YouTube.", false);
              setIsMobilePlayerOpen(false);
              setIsZoomed(false);
              requestAnimationFrame(() => {
                document.getElementById("brnsic-youtube-fallback")?.scrollIntoView({ block: "nearest" });
              });
            },
            onError: (event: any) => {
              if (playbackModeRef.current !== "youtube") return;
              setReadyYoutubeVideoId(null);
              if (isUserExplicitlyPausedRef.current) return;
              clearYouTubeBuffer();
              console.warn("YouTube player event error:", event.data);
              // CRITICAL: NEVER automatically advance on initial page load before user has pressed play!
              if (!hasUserStartedPlaybackRef.current) {
                return;
              }

              if (availableCandidatesRef.current.length > candidateIndexRef.current + 1) {
                candidateIndexRef.current += 1;
                const nextVid = availableCandidatesRef.current[candidateIndexRef.current];
                if (nextVid && ytPlayerRef.current?.loadVideoById) {
                  lastTrackChangeTimeRef.current = Date.now();
                  waitForYouTubeStart();
                  loadYouTubeSource(ytPlayerRef.current, nextVid, 0);
                  return;
                }
              }
              // If the direct videoId couldn't be embedded (e.g. error 101/150), try fetching alternate candidates for the same track once
              const failedTrack = currentTrackRef.current;
              const failedReq = playRequestIdRef.current;
              if (failedTrack && availableCandidatesRef.current.length <= 1) {
                const q = new URLSearchParams({
                  artist: failedTrack.artist || "",
                  title: failedTrack.title || "",
                  q: `${failedTrack.artist || ""} ${failedTrack.title || ""}`.trim(),
                  duration: String(failedTrack.duration || 210)
                });
                fetch("/api/youtube?" + q)
                  .then((r) => (r.ok ? r.json() : null))
                  .then((res) => {
                    if (failedReq !== playRequestIdRef.current || isUserExplicitlyPausedRef.current) return;
                    const failedId = activeVideoIdRef.current;
                    const alts = [res?.videoId, ...(Array.isArray(res?.candidates) ? res.candidates : [])]
                      .filter((id): id is string => Boolean(id) && id !== failedId);
                    if (alts.length > 0 && ytPlayerRef.current?.loadVideoById) {
                      availableCandidatesRef.current = [failedId || "", ...alts];
                      candidateIndexRef.current = 1;
                      lastTrackChangeTimeRef.current = Date.now();
                      waitForYouTubeStart();
                      loadYouTubeSource(ytPlayerRef.current, alts[0], 0);
                      return;
                    }
                    if (consecutiveErrorsRef.current < 3) {
                      consecutiveErrorsRef.current += 1;
                      showToast("Lagu tidak tersedia, lanjut ke lagu berikutnya...");
                      playNextSongRef.current(false);
                    } else {
                      reportPlaybackFailure("Lagu ini tidak bisa diputar di Brnsic. Coba buka di YouTube.");
                    }
                  })
                  .catch(() => {
                    if (failedReq !== playRequestIdRef.current || isUserExplicitlyPausedRef.current) return;
                    if (consecutiveErrorsRef.current < 3) {
                      consecutiveErrorsRef.current += 1;
                      playNextSongRef.current(false);
                    } else {
                      reportPlaybackFailure("Lagu ini tidak bisa diputar di Brnsic. Coba buka di YouTube.");
                    }
                  });
                return;
              }
              if (consecutiveErrorsRef.current < 3) {
                consecutiveErrorsRef.current += 1;
                showToast("Lagu tidak bisa diputar, lanjut ke lagu berikutnya...");
                playNextSongRef.current(false);
                return;
              }
              reportPlaybackFailure("Lagu ini tidak bisa diputar di Brnsic. Coba buka di YouTube.");
            },
            onStateChange: (event: any) => {
              if (playbackModeRef.current !== "youtube") {
                clearYouTubeBuffer();
                return;
              }
              if (event.data === 3) {
                if (!isUserExplicitlyPausedRef.current) setIsLoadingSong(true);
                waitForYouTubeBuffer(event.target);
                return;
              }
              clearYouTubeBuffer();
              if (event.data === 1) {
                const videoId = event.target.getVideoData?.()?.video_id;
                if (videoId && activeVideoIdRef.current && videoId !== activeVideoIdRef.current) return;
                if (isUserExplicitlyPausedRef.current) {
                  event.target.pauseVideo?.();
                  return;
                }
                setReadyYoutubeVideoId(videoId || activeVideoIdRef.current);
                clearYouTubeStartTimer();
                ytRetryStage = 0;
                isUserExplicitlyPausedRef.current = false;
                setIsLoadingSong(false);
                // Playing: Audio has successfully started
                setIsPlaying(true);
                isPlayingRef.current = true;
                hasTriggeredEndRef.current = false; // Safely unlock end trigger now that track is actively playing
                consecutiveErrorsRef.current = 0; // Reset error streak on successful playback
                startBackgroundKeepalive();
                // Guarantee audio is unmuted cleanly & apply user's preferred audio quality
                try {
                  event.target.setPlaybackQuality?.(getTargetYouTubeQuality());
                  if (!isMutedRef.current) {
                    event.target.unMute?.();
                    pendingFadeInRef.current = false;
                    const targetVol = Math.max(10, Math.round(volumeRef.current * 100));
                    event.target.setVolume?.(targetVol);
                  }
                } catch (e) {}

                // CLIENT-SIDE RUNTIME AUDIO WATCHDOG:
                // Instantly detect and abort non-music videos (> 20 minutes news podcasts / streams)
                try {
                  const actualDur = ytPlayerRef.current?.getDuration?.();
                  if (
                    Date.now() - lastTrackChangeTimeRef.current > 4000 &&
                    typeof actualDur === "number" &&
                    actualDur > 1200
                  ) {
                    console.warn("Disallowed long-form non-music video (>20m) detected on player:", actualDur);
                    ytPlayerRef.current?.stopVideo?.();
                    showToast("Audio tidak sesuai terdeteksi, memulihkan ke versi resmi...");
                    if (availableCandidatesRef.current.length > candidateIndexRef.current + 1) {
                      candidateIndexRef.current += 1;
                      const nextVid = availableCandidatesRef.current[candidateIndexRef.current];
                      if (nextVid && ytPlayerRef.current?.loadVideoById) {
                        lastTrackChangeTimeRef.current = Date.now();
                        ytPlayerRef.current.loadVideoById({ videoId: nextVid, startSeconds: 0 });
                        ytPlayerRef.current.playVideo();
                        return;
                      }
                    }
                    setTimeout(() => {
                      if (playNextSongRef.current) playNextSongRef.current(false);
                    }, 2000);
                    return;
                  }
                } catch (e) {}
              } else if (event.data === 2) {
                // Ignore transient PAUSED event fired by YouTube while switching to a new track
                if (Date.now() - lastTrackChangeTimeRef.current < 1600 && !isUserExplicitlyPausedRef.current) {
                  return;
                }
                // CRITICAL SHIELD: If pause was NOT triggered by the user clicking pause
                // (e.g. Chromium / Android OS background keepalive):
                const isNative =
                  (typeof window !== "undefined" && Boolean((window as any).BrnsicNative)) ||
                  (typeof navigator !== "undefined" && navigator.userAgent.includes("BrnsicNative")) ||
                  (window as any).Capacitor?.getPlatform?.() === "android";

                if (isNative && !isUserExplicitlyPausedRef.current && isPlayingRef.current) {
                  // Do NOT kill the native background service! Immediately resume playback!
                  try {
                    if (activeVideoIdRef.current) {
                      ytPlayerRef.current?.playVideo?.();
                    }
                  } catch (e) {}
                  return;
                }

                // For Web & iOS Safari: update state cleanly so Lock Screen widget shows the ▶ Play button properly!
                setIsPlaying(false);
                isPlayingRef.current = false;
                if (typeof window !== "undefined" && "mediaSession" in navigator) {
                  try {
                    navigator.mediaSession.playbackState = "paused";
                  } catch (e) {}
                }
                stopBackgroundKeepalive();
              } else if (event.data === 0) {
                clearYouTubeStartTimer();
                setIsLoadingSong(false);
                // Ended naturally by YouTube engine
                if (
                  hasUserStartedPlaybackRef.current &&
                  Date.now() - lastTrackChangeTimeRef.current > 6000
                ) {
                  handleTrackEnded("youtube-ended-event");
                }
              }
            }
          }
        });
      }
    };

    if (window.YT && window.YT.Player) {
      initPlayer();
    } else {
      window.onYouTubeIframeAPIReady = initPlayer;
    }

    return () => {
      clearYouTubeBuffer();
      clearYouTubeStartTimer();
      if (window.onYouTubeIframeAPIReady === initPlayer) {
        window.onYouTubeIframeAPIReady = () => {};
      }
      ytPlayerRef.current?.destroy?.();
      ytPlayerRef.current = null;
      youtubeReadyRef.current = false;
      if (scrollTimeoutRef.current) clearTimeout(scrollTimeoutRef.current);
    };
  }, [canInitializeYouTube]);

  function syncPackagedClock(seconds: number) {
    const playback = packagedPlaybackRef.current;
    if (!playback || !Number.isFinite(seconds)) return;
    const { index, position } = locateAudioTrack(playback.entries, seconds);
    if (index !== playback.index) {
      playback.index = index;
      const track = playback.entries[index].track;
      currentTrackRef.current = track;
      setCurrentTrack(track);
      const queueIndex = activeQueueRef.current.findIndex((item) => item.id === track.id);
      if (queueIndex >= 0) {
        activeQueueIndexRef.current = queueIndex;
        setActiveQueueIndex(queueIndex);
      }
      try {
        localStorage.setItem("brnsic_cached_track", JSON.stringify(track));
      } catch {}
    }
    currentTimeRef.current = position;
    if (!document.hidden) playbackClock.set(position);
  }

  function getPackagedRepeatMode() {
    if (sleepTimerEndOfTrackRef.current) return "off";
    return repeatModeRef.current === "off" && isAlbumLoopModeRef.current
      ? "all"
      : repeatModeRef.current;
  }

  function canUseHls(audio: HTMLAudioElement) {
    return isIOSClient() && !hlsFailedRef.current && !sleepTimerEndOfTrackRef.current &&
      Boolean(audio.canPlayType("application/vnd.apple.mpegurl"));
  }

  function configurePackagedAudioSession() {
    if (!packagedPlaybackRef.current) return;
    const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
    try {
      if (session) session.type = "playback";
    } catch {}
  }

  function playPackagedSource(track: Track, position: number, shouldPlay: boolean) {
    const media = getPackagedAudio(track.id);
    const audio = nativeAudioRef.current;
    if (!media || !audio) return;
    const hls = canUseHls(audio);
    const plan = planAudioQueue(track, activeQueueRef.current, activeQueueIndexRef.current, getPackagedRepeatMode(), hls);
    const playback = { ...plan, hls, index: 0, resumePosition: position };
    packagedPlaybackRef.current = playback;
    activeVideoIdRef.current = null;
    pendingYouTubeRef.current = null;
    pendingFadeInRef.current = false;
    isUnlockingAudioRef.current = false;
    hasSessionPlaybackStartedRef.current = true;
    playbackModeRef.current = "audio";
    hasTriggeredEndRef.current = false;
    audio.muted = isMutedRef.current;
    if (!isIOSClient()) audio.volume = isMutedRef.current ? 0 : volumeRef.current;
    audio.loop = plan.loop;
    audio.src = hls ? hlsQueueUrl(plan.entries.map((entry) => entry.track.id)) : media.url;
    audio.load();
    if (position > 0) {
      audio.currentTime = Math.min(position, Math.max(0, plan.entries[0].duration - 0.05));
    }
    setIsLoadingSong(shouldPlay);
    if (!shouldPlay) return;

    configurePackagedAudioSession();
    audio.play().catch((error) => {
      if (packagedPlaybackRef.current !== playback || error.name === "AbortError" || audio.error) return;
      reportPlaybackFailure("Ketuk Putar untuk melanjutkan audio.");
    });
  }

  // Queue edits and repeat changes affect the remainder of the current stream.
  useEffect(() => {
    const playback = packagedPlaybackRef.current;
    const audio = nativeAudioRef.current;
    const track = currentTrackRef.current;
    if (!playback || !audio || !track) return;
    const trackIndex = activeQueue.findIndex((item) => item.id === track.id);
    const next = planAudioQueue(track, activeQueue, trackIndex, getPackagedRepeatMode(), canUseHls(audio));
    const previous = playback.entries.slice(playback.index);
    if (playback.loop) previous.push(...playback.entries.slice(0, playback.index));
    if (next.loop === playback.loop && playback.hls === canUseHls(audio) &&
        next.entries.length === previous.length && next.entries.every((entry, index) => entry.track.id === previous[index].track.id)) return;
    if (audio.ended) return;
    const position = audio.readyState >= HTMLMediaElement.HAVE_METADATA
      ? Math.max(0, audio.currentTime - playback.entries[playback.index].start)
      : playback.resumePosition;
    const shouldPlay = !audio.paused && !isUserExplicitlyPausedRef.current;
    activeQueueIndexRef.current = Math.max(0, trackIndex);
    playPackagedSource(track, position, shouldPlay);
  }, [activeQueue, repeatMode, isAlbumLoopMode, sleepTimerEndOfTrack]);

  // 6. Native <audio> Event Listeners & Optimized Time Polling
  useEffect(() => {
    const element = nativeAudioRef.current;
    if (!element) return;
    const audioEl: HTMLAudioElement = element;

    const isSilencePulse = () =>
      isUnlockingAudioRef.current || (audioEl.src || "").includes("silence.wav");

    let bufferTimer: number | undefined;
    const canRecover = () => !isSilencePulse() && playbackModeRef.current === "audio" &&
      !isUserExplicitlyPausedRef.current && hasSessionPlaybackStartedRef.current;
    const clearBufferTimer = () => {
      window.clearTimeout(bufferTimer);
      bufferTimer = undefined;
    };
    const pauseAfterBuffering = () => {
      isUserExplicitlyPausedRef.current = true;
      reconnectingRequestRef.current = -1;
      audioEl.pause();
      setIsLoadingSong(false);
      setIsPlaying(false);
      isPlayingRef.current = false;
      showToast("Koneksi audio terputus. Ketuk Putar untuk melanjutkan.");
    };
    const retryCurrentStream = (forceRefresh = false) => {
      const request = playRequestIdRef.current;
      if (reconnectingRequestRef.current === request) return true;
      if (retriedRequestRef.current !== request) {
        retriedRequestRef.current = request;
        retryCountForRequestRef.current = 0;
      }
      if (retryCountForRequestRef.current >= 3) return false;
      retryCountForRequestRef.current += 1;
      reconnectingRequestRef.current = request;
      const seekTarget = audioEl.currentTime || currentTimeRef.current || 0;
      reconnectPositionRef.current = seekTarget;
      setIsLoadingSong(true);

      // Force a fresh stream connection (refresh=1 bypasses stale server URL; cache-buster bypasses broken Range cache)
      const vid = activeVideoIdRef.current;
      if (!packagedPlaybackRef.current && vid) {
        const refreshFlag = forceRefresh || retryCountForRequestRef.current >= 2 ? "&refresh=1" : "";
        const resolvedQ = resolveEffectiveAudioQuality(audioQualityRef.current);
        audioEl.src = `/api/stream?id=${encodeURIComponent(vid)}&quality=${resolvedQ}${refreshFlag}&r=${Date.now()}`;
      }

      // Mute momentarily during seek restore so user never hears a 0:00 audio blip before jumping back
      let restored = false;
      if (seekTarget > 1) {
        audioEl.muted = true;
      }
      const restorePos = () => {
        if (restored || request !== playRequestIdRef.current) return;
        try {
          if (seekTarget > 1 && Number.isFinite(audioEl.duration) && seekTarget < audioEl.duration - 1) {
            if (Math.abs(audioEl.currentTime - seekTarget) > 0.75) {
              audioEl.currentTime = seekTarget;
            }
          }
          restored = true;
        } catch {}
        audioEl.muted = isMutedRef.current;
      };
      audioEl.addEventListener("loadedmetadata", restorePos, { once: true });
      audioEl.addEventListener("canplay", restorePos, { once: true });
      audioEl.load();
      audioEl.play().catch((error) => {
        audioEl.muted = isMutedRef.current;
        if (request !== playRequestIdRef.current || !canRecover() || error.name === "AbortError") return;
        reconnectingRequestRef.current = -1;
        if (!audioEl.error) {
          if (!packagedPlaybackRef.current && vid) fallbackToYouTube(vid, seekTarget);
          else pauseAfterBuffering();
        }
      });
      return true;
    };
    retryCurrentStreamRef.current = retryCurrentStream;

    function waitForBuffer() {
      if (!canRecover() || audioEl.ended || bufferTimer !== undefined) return;
      const request = playRequestIdRef.current;
      bufferTimer = window.setTimeout(() => {
        bufferTimer = undefined;
        // NOTE: Do NOT skip recovery when document.hidden is true — users listen in background tabs!
        if (request !== playRequestIdRef.current || !canRecover() ||
            audioEl.ended || audioEl.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) return;
        if (navigator.onLine === false) {
          waitForBuffer();
          return;
        }
        // Clear in-progress reconnect flag if this recovery attempt itself stalled
        if (reconnectingRequestRef.current === request) {
          reconnectingRequestRef.current = -1;
        }
        const id = activeVideoIdRef.current;
        if (!retryCurrentStream(true)) {
          if (!packagedPlaybackRef.current && id) fallbackToYouTube(id, currentTimeRef.current);
          else pauseAfterBuffering();
        }
      }, isPlayingRef.current ? 13000 : 10000);
    }

    const updateAudioClock = () => {
      if (isSilencePulse() || playbackModeRef.current !== "audio" || audioEl.seeking ||
          !hasSessionPlaybackStartedRef.current || audioEl.readyState < HTMLMediaElement.HAVE_METADATA) return;
      if (packagedPlaybackRef.current) {
        syncPackagedClock(audioEl.currentTime);
      } else if (Number.isFinite(audioEl.currentTime)) {
        currentTimeRef.current = audioEl.currentTime;
        if (!document.hidden) playbackClock.set(audioEl.currentTime);
      }
    };

    const onPlay = () => {
      if (isSilencePulse() || playbackModeRef.current !== "audio") return;
      clearBufferTimer();
      reconnectingRequestRef.current = -1;
      audioEl.muted = isMutedRef.current;
      if (isUserExplicitlyPausedRef.current) {
        audioEl.pause();
        return;
      }
      isAudioUnlockedRef.current = true;
      setIsLoadingSong(false);
      isUserExplicitlyPausedRef.current = false;
      setIsPlaying(true);
      isPlayingRef.current = true;
      updateAudioClock();
      startBackgroundKeepalive();
      hasTriggeredEndRef.current = false;
      consecutiveErrorsRef.current = 0;
      if (typeof window !== "undefined" && "mediaSession" in navigator) {
        try {
          navigator.mediaSession.playbackState = "playing";
          const packaged = packagedPlaybackRef.current;
          const entry = packaged?.entries[packaged.index];
          const duration = entry?.duration ?? audioEl.duration;
          if (
            "setPositionState" in navigator.mediaSession &&
            isFinite(duration) &&
            duration > 5
          ) {
            navigator.mediaSession.setPositionState({
              duration,
              playbackRate: 1,
              position: Math.min(duration, Math.max(0, (audioEl.currentTime || 0) - (entry?.start ?? 0)))
            });
          }
        } catch (e) {}
      }
      if (pendingFadeInRef.current && !isMutedRef.current) {
        pendingFadeInRef.current = false;
        if (!isIOSClient()) {
          const targetVol = Math.max(10, Math.round(volumeRef.current * 100));
          audioEl.volume = 0;
          fadePlayerVolume(targetVol, 220);
        }
      }
    };

    const onPause = () => {
      if (isSilencePulse() || playbackModeRef.current !== "audio") return;
      if (Date.now() - lastTrackChangeTimeRef.current < 1600 && !isUserExplicitlyPausedRef.current) {
        return;
      }
      if (reconnectingRequestRef.current === playRequestIdRef.current && !isUserExplicitlyPausedRef.current) return;
      clearBufferTimer();
      if (!audioEl.ended) {
        // Shield against involuntary OS/WebView pauses inside Android APK when the user did NOT tap pause
        const isNative =
          (typeof window !== "undefined" && Boolean((window as any).BrnsicNative)) ||
          (typeof navigator !== "undefined" && navigator.userAgent.includes("BrnsicNative"));
        if (
          isNative &&
          !isUserExplicitlyPausedRef.current &&
          isPlayingRef.current &&
          audioEl.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA &&
          !audioEl.error
        ) {
          audioEl.play().catch(() => {});
          return;
        }
        setIsPlaying(false);
        isPlayingRef.current = false;
        if (typeof window !== "undefined" && "mediaSession" in navigator) {
          try {
            navigator.mediaSession.playbackState = "paused";
          } catch (e) {}
        }
      }
    };

    const onEnded = () => {
      if (isSilencePulse() || playbackModeRef.current !== "audio") return;
      clearBufferTimer();
      reconnectingRequestRef.current = -1;
      if (audioEl.ended && hasUserStartedPlaybackRef.current && !isUserExplicitlyPausedRef.current) {
        handleTrackEnded("native-audio-ended");
      }
    };

    const onError = () => {
      if (!canRecover() || !audioEl.error || audioEl.error.code === MediaError.MEDIA_ERR_ABORTED) return;
      clearBufferTimer();
      const wasReconnecting = reconnectingRequestRef.current === playRequestIdRef.current;
      reconnectingRequestRef.current = -1;
      const packaged = packagedPlaybackRef.current;
      const vid = activeVideoIdRef.current;

      // Fast circuit-breaker: if /api/stream returns 404/502 on initial load (e.g. YouTube blocks serverless IP),
      // switch immediately to YouTube with 0 wasted retries and skip doomed /api/stream fetches for 5 minutes!
      if (
        !packaged &&
        vid &&
        currentTimeRef.current < 1 &&
        (audioEl.error.code === MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED ||
          audioEl.error.code === MediaError.MEDIA_ERR_NETWORK)
      ) {
        streamProxyUnavailableUntilRef.current = Date.now() + 5 * 60 * 1000;
        fallbackToYouTube(vid, 0);
        return;
      }

      // Retry stream only for mid-song transient network/decode drops or packaged audio
      if (
        (audioEl.error.code === MediaError.MEDIA_ERR_NETWORK ||
          (currentTimeRef.current >= 1 && audioEl.error.code === MediaError.MEDIA_ERR_DECODE)) &&
        retryCurrentStream(true)
      ) {
        return;
      }
      if (packaged) {
        if (packaged.hls) {
          hlsFailedRef.current = true;
          const { index, position } = locateAudioTrack(packaged.entries,
            audioEl.readyState >= HTMLMediaElement.HAVE_METADATA
              ? audioEl.currentTime
              : packaged.entries[packaged.index].start + currentTimeRef.current);
          syncPackagedClock(packaged.entries[index].start + position);
          playPackagedSource(packaged.entries[index].track, position, true);
        } else {
          pauseAfterBuffering();
        }
        return;
      }
      if (vid) fallbackToYouTube(vid, audioEl.currentTime || currentTimeRef.current ||
        (wasReconnecting ? reconnectPositionRef.current : 0));
      else reportPlaybackFailure("Audio tidak tersedia untuk lagu ini.");
    };

    const onStalled = () => {
      if (audioEl.readyState < HTMLMediaElement.HAVE_FUTURE_DATA) waitForBuffer();
    };
    audioEl.addEventListener("playing", onPlay);
    audioEl.addEventListener("timeupdate", updateAudioClock);
    audioEl.addEventListener("seeked", updateAudioClock);
    audioEl.addEventListener("loadstart", waitForBuffer);
    audioEl.addEventListener("waiting", waitForBuffer);
    audioEl.addEventListener("stalled", onStalled);
    audioEl.addEventListener("emptied", clearBufferTimer);
    audioEl.addEventListener("pause", onPause);
    audioEl.addEventListener("ended", onEnded);
    audioEl.addEventListener("error", onError);

    return () => {
      clearBufferTimer();
      retryCurrentStreamRef.current = null;
      audioEl.removeEventListener("playing", onPlay);
      audioEl.removeEventListener("timeupdate", updateAudioClock);
      audioEl.removeEventListener("seeked", updateAudioClock);
      audioEl.removeEventListener("loadstart", waitForBuffer);
      audioEl.removeEventListener("waiting", waitForBuffer);
      audioEl.removeEventListener("stalled", onStalled);
      audioEl.removeEventListener("emptied", clearBufferTimer);
      audioEl.removeEventListener("pause", onPause);
      audioEl.removeEventListener("ended", onEnded);
      audioEl.removeEventListener("error", onError);
    };
  }, []);

  useEffect(() => {
    const isDesktop = typeof window !== "undefined" && window.innerWidth >= 1024;
    const pollInterval = (isMobilePlayerOpen || isZoomed || isDesktop) ? 200 : 750;
    let lastProgressPos = -1;
    let lastProgressAt = Date.now();
    let smoothPlaybackSince = Date.now();
    let lastProgressReq = playRequestIdRef.current;

    const timer = setInterval(() => {
      const track = currentTrackRef.current;
      if (!track || !hasSessionPlaybackStartedRef.current) return;
      const activeReq = playRequestIdRef.current;
      if (activeReq !== lastProgressReq) {
        lastProgressReq = activeReq;
        lastProgressPos = -1;
        lastProgressAt = Date.now();
        smoothPlaybackSince = Date.now();
      }
      if (playbackModeRef.current === "audio" && nativeAudioRef.current) {
        const audioEl = nativeAudioRef.current;
        if (packagedPlaybackRef.current) {
          if (audioEl.readyState >= HTMLMediaElement.HAVE_METADATA && !audioEl.seeking) {
            syncPackagedClock(audioEl.currentTime);
          }
          return;
        }
        // Missed-end safety net: if <audio> reached EOF while backgrounded or event was missed, advance!
        if (
          audioEl.ended &&
          !hasTriggeredEndRef.current &&
          !isUserExplicitlyPausedRef.current &&
          !audioEl.src.includes("/audio/silence.wav")
        ) {
          handleTrackEnded("audio-poll-ended");
          return;
        }
        if ((isPlayingRef.current || audioEl.readyState >= HTMLMediaElement.HAVE_METADATA) &&
            !audioEl.seeking && !audioEl.src.includes("/audio/silence.wav")) {
          const exactSeconds = audioEl.currentTime;
          if (typeof exactSeconds === "number" && !isNaN(exactSeconds)) {
            currentTimeRef.current = exactSeconds;
            if (!document.hidden) playbackClock.set(exactSeconds);
          }

          const liveDur = audioEl.duration;
          if (
            typeof liveDur === "number" &&
            !isNaN(liveDur) &&
            isFinite(liveDur) &&
            liveDur > 5 &&
            liveDur <= 720 &&
            Math.abs(liveDur - (track.duration || 0)) > 1
          ) {
            const roundedDur = Math.round(liveDur);
            setCurrentTrack((prev) => ({ ...prev, duration: roundedDur }));
            if (typeof window !== "undefined" && (window as any).BrnsicNative?.updateNativePlaybackState) {
              try {
                (window as any).BrnsicNative.updateNativePlaybackState(
                  !audioEl.paused,
                  Math.round(currentTimeRef.current * 1000),
                  roundedDur * 1000
                );
                lastNativeSyncAtRef.current = Date.now();
              } catch (e) {}
            }
            setIndonesiaTop50((prev) =>
              prev.map((t) => (t.title === track.title ? { ...t, duration: roundedDur } : t))
            );
            setActiveQueue((prev) =>
              prev.map((t) => (t.title === track.title ? { ...t, duration: roundedDur } : t))
            );
          }

          const effectiveDur =
            (typeof liveDur === "number" && isFinite(liveDur) && liveDur > 5 ? liveDur : null) ||
            track.duration ||
            210;

          // Keep Android Dynamic Island & MediaSession progress smoothly synced (~every 2s)
          if (
            typeof window !== "undefined" &&
            (window as any).BrnsicNative?.updateNativePlaybackState &&
            isPlayingRef.current &&
            Date.now() - lastNativeSyncAtRef.current >= 2000
          ) {
            lastNativeSyncAtRef.current = Date.now();
            try {
              (window as any).BrnsicNative.updateNativePlaybackState(
                !audioEl.paused,
                Math.round(exactSeconds * 1000),
                Math.round(effectiveDur * 1000)
              );
            } catch (e) {}
          }

          // Catch near-EOF silent stop (some browsers stop 0.2s before duration without firing ended)
          if (
            typeof liveDur === "number" &&
            isFinite(liveDur) &&
            liveDur > 10 &&
            exactSeconds >= liveDur - 0.35 &&
            audioEl.paused &&
            !hasTriggeredEndRef.current &&
            !isUserExplicitlyPausedRef.current
          ) {
            handleTrackEnded("audio-poll-eof");
            return;
          }

          // Unified silent mid-song freeze watchdog: coordinates with retryCurrentStream so two recoveries never race
          if (!isUserExplicitlyPausedRef.current && isPlayingRef.current && !audioEl.ended) {
            if (Math.abs(exactSeconds - lastProgressPos) >= 0.15) {
              lastProgressPos = exactSeconds;
              lastProgressAt = Date.now();
              // Reset retry budget after 8s of uninterrupted smooth playback so later network dips can recover too
              if (
                retryCountForRequestRef.current > 0 &&
                Date.now() - smoothPlaybackSince >= 8000
              ) {
                retryCountForRequestRef.current = 0;
              }
            } else if (
              reconnectingRequestRef.current !== activeReq &&
              Date.now() - lastProgressAt >= 13000 &&
              Date.now() - lastTrackChangeTimeRef.current > 6000 &&
              navigator.onLine !== false
            ) {
              lastProgressAt = Date.now();
              smoothPlaybackSince = Date.now();
              const vid = activeVideoIdRef.current;
              const retried = retryCurrentStreamRef.current?.(true) ?? false;
              if (!retried && vid) {
                fallbackToYouTube(vid, exactSeconds);
              }
            }
          }

          if (!hasLoggedCompletionRef.current && effectiveDur > 25 && exactSeconds / effectiveDur >= 0.8) {
            hasLoggedCompletionRef.current = true;
            recordTasteInteraction(track, "complete");
          }

        }
        return;
      }

      if (ytPlayerRef.current && typeof ytPlayerRef.current.getCurrentTime === "function") {
        try {
          const state = ytPlayerRef.current.getPlayerState ? ytPlayerRef.current.getPlayerState() : -1;
          const videoId = ytPlayerRef.current.getVideoData?.()?.video_id;
          // Missed-end safety net for YouTube player
          if (
            state === 0 &&
            (!videoId || videoId === activeVideoIdRef.current) &&
            !hasTriggeredEndRef.current &&
            !isUserExplicitlyPausedRef.current &&
            Date.now() - lastTrackChangeTimeRef.current > 6000
          ) {
            handleTrackEnded("youtube-poll-ended");
            return;
          }
          if (state === 1 && (!videoId || videoId === activeVideoIdRef.current)) {
            const exactSeconds = ytPlayerRef.current.getCurrentTime();
            if (typeof exactSeconds === "number" && !isNaN(exactSeconds)) {
              currentTimeRef.current = exactSeconds;
              // Only trigger React state re-render if user actually sees the time/seekbar AND time moved meaningfully!
              if (!document.hidden) playbackClock.set(exactSeconds);
            }

            // Sync true live duration directly from active audio player
            if (typeof ytPlayerRef.current.getDuration === "function") {
              const liveDur = ytPlayerRef.current.getDuration();
              if (
                typeof liveDur === "number" &&
                liveDur > 5 &&
                liveDur <= 720 &&
                Math.abs(liveDur - (track.duration || 0)) > 1
              ) {
                const roundedDur = Math.round(liveDur);
                setCurrentTrack((prev) => ({
                  ...prev,
                  duration: roundedDur
                }));
                if (typeof window !== "undefined" && (window as any).BrnsicNative?.updateNativePlaybackState) {
                  try {
                    (window as any).BrnsicNative.updateNativePlaybackState(
                      true,
                      Math.round(currentTimeRef.current * 1000),
                      roundedDur * 1000
                    );
                  } catch (e) {}
                }
                // Real-time sync to playlists/charts so the list UI duration also updates immediately!
                setIndonesiaTop50((prev) =>
                  prev.map((t) => (t.title === track.title ? { ...t, duration: roundedDur } : t))
                );
                setActiveQueue((prev) =>
                  prev.map((t) => (t.title === track.title ? { ...t, duration: roundedDur } : t))
                );
              }
            }

            const effectiveDur =
              (typeof ytPlayerRef.current.getDuration === "function" && ytPlayerRef.current.getDuration()) ||
              track.duration ||
              210;

            if (
              typeof window !== "undefined" &&
              (window as any).BrnsicNative?.updateNativePlaybackState &&
              Date.now() - lastNativeSyncAtRef.current >= 2000
            ) {
              lastNativeSyncAtRef.current = Date.now();
              try {
                (window as any).BrnsicNative.updateNativePlaybackState(
                  true,
                  Math.round(exactSeconds * 1000),
                  Math.round(effectiveDur * 1000)
                );
              } catch (e) {}
            }

            // Automatically log "complete" (+3 taste boost) when listened past 80% duration
            if (
              !hasLoggedCompletionRef.current &&
              effectiveDur > 25 &&
              exactSeconds / effectiveDur >= 0.8
            ) {
              hasLoggedCompletionRef.current = true;
              recordTasteInteraction(track, "complete");
            }

          }
        } catch (e) {}
      }
    }, pollInterval);

    return () => clearInterval(timer);
  }, [currentTrack.id, isMobilePlayerOpen, isZoomed]);

  useEffect(() => {
    const refreshPosition = () => {
      if (document.hidden) return;
      const audio = nativeAudioRef.current;
      if (packagedPlaybackRef.current && audio && audio.readyState >= HTMLMediaElement.HAVE_METADATA) {
        syncPackagedClock(audio.currentTime);
      } else {
        playbackClock.set(currentTimeRef.current);
      }
      // Recover immediately if a song ended or stalled while the tab was hidden
      if (hasSessionPlaybackStartedRef.current && !isUserExplicitlyPausedRef.current) {
        if (playbackModeRef.current === "audio" && audio) {
          if (audio.ended && !hasTriggeredEndRef.current) {
            handleTrackEnded("audio-visible-ended");
          } else if (isPlayingRef.current && audio.paused && audio.src && !audio.src.includes("silence.wav")) {
            audio.play().catch(() => {});
          }
        } else if (playbackModeRef.current === "youtube" && ytPlayerRef.current) {
          const ytState = ytPlayerRef.current.getPlayerState?.();
          if (ytState === 0 && !hasTriggeredEndRef.current && Date.now() - lastTrackChangeTimeRef.current > 6000) {
            handleTrackEnded("youtube-visible-ended");
          }
        }
      }
    };
    document.addEventListener("visibilitychange", refreshPosition);
    window.addEventListener("pageshow", refreshPosition);
    return () => {
      document.removeEventListener("visibilitychange", refreshPosition);
      window.removeEventListener("pageshow", refreshPosition);
    };
  }, [playbackClock]);

  // Keep isPlayingRef in sync
  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  // 8. System MediaSession Integration (Lock screen, notifications, headsets)
  useEffect(() => {
    if (typeof window === "undefined" || !("mediaSession" in navigator)) return;

    try {
      const coverUrl = currentTrack.cover?.startsWith("http")
        ? currentTrack.cover
        : `https://brnsic.vercel.app${currentTrack.cover || "/app-icon.png"}`;
      const lowerCover = coverUrl.toLowerCase();
      const artworkType = lowerCover.includes(".png")
        ? "image/png"
        : lowerCover.includes(".webp")
        ? "image/webp"
        : "image/jpeg";

      navigator.mediaSession.metadata = new MediaMetadata({
        title: currentTrack.title,
        artist: currentTrack.artist,
        album: currentTrack.album || "Brnsic",
        artwork: [
          { src: coverUrl, sizes: "96x96", type: artworkType },
          { src: coverUrl, sizes: "128x128", type: artworkType },
          { src: coverUrl, sizes: "192x192", type: artworkType },
          { src: coverUrl, sizes: "256x256", type: artworkType },
          { src: coverUrl, sizes: "512x512", type: artworkType }
        ]
      });

      navigator.mediaSession.setActionHandler("play", resumeCurrentPlayback);
      navigator.mediaSession.setActionHandler("pause", () => pauseCurrentPlayback());
      navigator.mediaSession.setActionHandler("previoustrack", () => playPrevSong());
      navigator.mediaSession.setActionHandler("nexttrack", () => playNextSongRef.current(true));
      navigator.mediaSession.setActionHandler("seekto", (details) => {
        if (details.seekTime !== undefined && details.seekTime !== null) {
          handleSeekSecondsRef.current(details.seekTime);
        }
      });
      navigator.mediaSession.setActionHandler("seekbackward", () => {
        handleSeekSecondsRef.current(Math.max(0, currentTimeRef.current - 10));
      });
      navigator.mediaSession.setActionHandler("seekforward", () => {
        const dur = currentTrackRef.current?.duration || currentTrack.duration || 210;
        handleSeekSecondsRef.current(Math.min(dur, currentTimeRef.current + 10));
      });
    } catch (e) {}
  }, [currentTrack]);

  useEffect(() => {
    if (typeof window !== "undefined" && "mediaSession" in navigator) {
      try {
        navigator.mediaSession.playbackState = isPlaying ? "playing" : "paused";
      } catch (e) {}
    }
    if (isPlaying) {
      startBackgroundKeepalive();
    } else if (isUserExplicitlyPausedRef.current) {
      stopBackgroundKeepalive(true);
    }
  }, [isPlaying]);

  useEffect(() => {
    if (
      typeof window !== "undefined" &&
      "mediaSession" in navigator &&
      "setPositionState" in navigator.mediaSession &&
      currentTrack.duration > 0
    ) {
      try {
        navigator.mediaSession.setPositionState({
          duration: Math.max(1, currentTrack.duration),
          playbackRate: isPlaying ? 1 : 0,
          position: Math.min(currentTrack.duration, Math.max(0, currentTimeRef.current))
        });
      } catch (e) {}
    }
  }, [isPlaying, currentTrack.title, currentTrack.duration]);

  // 8b. Native Windows Desktop App (Electron) Frameless Dynamic Island Bridge
  const desktopIslandActivatedRef = useRef<boolean>(false);
  useEffect(() => {
    if (!currentUser) {
      desktopIslandActivatedRef.current = false;
    } else if (isPlaying || isLoadingSong) {
      desktopIslandActivatedRef.current = true;
    }
  }, [currentUser, isPlaying, isLoadingSong]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const desktop = (window as any).BrnsicDesktop;
    if (!desktop?.isDesktop) return;

    const pushState = () => {
      const isActive =
        Boolean(currentUser) &&
        isDynamicIslandEnabled &&
        (desktopIslandActivatedRef.current || isPlayingRef.current || isLoadingSong);

      if (!isActive) {
        desktop.updateState({
          active: false,
          title: "",
          artist: "",
          isPlaying: false,
          isLoading: false
        });
        return;
      }

      const track = currentTrackRef.current;
      const coverUrl = track?.cover?.startsWith("http")
        ? track.cover
        : track?.cover
        ? `${window.location.origin}${track.cover}`
        : `${window.location.origin}/icon-512.png`;
      desktop.updateState({
        active: true,
        id: track?.id || "",
        title: track?.title || "",
        artist: track?.artist || "",
        cover: coverUrl,
        isPlaying,
        isLoading: isLoadingSong,
        isLiked: likedSongIds.includes(track?.id || ""),
        currentTime: playbackClock.read(),
        duration: Math.max(1, getActiveDuration() || track?.duration || 210)
      });
    };

    pushState();
    const timer = window.setInterval(() => {
      if (isPlayingRef.current) pushState();
    }, 1000);
    return () => window.clearInterval(timer);
  }, [currentUser, isDynamicIslandEnabled, currentTrack, isPlaying, isLoadingSong, likedSongIds, playbackClock]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const desktop = (window as any).BrnsicDesktop;
    if (!desktop?.isDesktop || typeof desktop.onAction !== "function") return;

    const unsubscribe = desktop.onAction((action: string, payload: any) => {
      if (action === "togglePlay") {
        if (isPlayingRef.current) pauseCurrentPlayback();
        else resumeCurrentPlayback();
      } else if (action === "prev") {
        playPrevSong();
      } else if (action === "next") {
        playNextSongRef.current(true);
      } else if (action === "toggleLike") {
        const id = currentTrackRef.current?.id;
        if (id) toggleLike(id);
      } else if (action === "seek") {
        const sec = Number(payload);
        if (Number.isFinite(sec)) handleSeekSecondsRef.current(sec);
      } else if (action === "changePosition") {
        if (payload === "left" || payload === "center" || payload === "right") {
          setIslandPosition(payload);
          try {
            localStorage.setItem("brnsic_island_pos", payload);
          } catch {}
        }
      }
    });
    return () => {
      if (typeof unsubscribe === "function") unsubscribe();
    };
  }, []);

  // Universal Player: Plays ANY song with Stale Race-Condition Guard, Smooth Fade & Taste Intelligence
  const playAnySong = async (
    rawSong: any,
    userInitiated = true,
    skipRelatedFetch = false
  ) => {
    if (!rawSong) {
      playNextSong();
      return;
    }

    hasLoggedCompletionRef.current = false;
    hasTriggeredEndRef.current = true; // Locked until new song actively reaches PLAYING state
    lastTrackChangeTimeRef.current = Date.now();
    reconnectingRequestRef.current = -1;
    retryCountForRequestRef.current = 0;
    const currentRequestId = ++playRequestIdRef.current;

    const song = normalizeSong(rawSong);
    const packaged = getPackagedAudio(song.id);
    packagedPlaybackRef.current = null;
    pendingYouTubeRef.current = null;
    activeVideoIdRef.current = null;
    clearYouTubeStartTimer();
    if (volumeFadeIntervalRef.current) clearInterval(volumeFadeIntervalRef.current);
    volumeFadeIntervalRef.current = null;
    playbackModeRef.current = "audio";
    isUserExplicitlyPausedRef.current = false;
    isPlayingRef.current = false;
    hasSessionPlaybackStartedRef.current = false;
    setIsPlaying(false);
    setShowYouTubeFallback(false);
    setReadyYoutubeVideoId(null);
    if (nativeAudioRef.current) nativeAudioRef.current.loop = false;

    if (userInitiated) {
      hasUserStartedPlaybackRef.current = true;
      setHasUserStartedPlayback(true);
      // CRITICAL FOR iOS SAFARI / iPHONE PWA: Unlock <audio> synchronously BEFORE any async fetch('/api/youtube')!
      if (!packaged) unlockAudioInGesture();
    }

    // Smoothly silence previous track on manual switch; on background auto-next avoid pausing before async lookup so mobile OS retains audio focus
    if (userInitiated) {
      try {
        if (
          nativeAudioRef.current &&
          !nativeAudioRef.current.paused &&
          !isUnlockingAudioRef.current &&
          !(nativeAudioRef.current.src || "").includes("silence.wav")
        ) {
          nativeAudioRef.current.pause();
        }
        if (youtubeReadyRef.current) ytPlayerRef.current?.pauseVideo?.();
      } catch (e) {}
    }

    // Dynamic Learning: Record play in user's on-device taste profile
    recordTasteInteraction(song, "play");

    setIsLoadingSong(true);
    playbackClock.set(0);
    currentTimeRef.current = 0;
    if (song.title) {
      const normPlayedTitle = song.title.toLowerCase().trim();
      playedSongTitlesRef.current.add(normPlayedTitle);
      if (recentHistoryRef.current[recentHistoryRef.current.length - 1] !== normPlayedTitle) {
        recentHistoryRef.current.push(normPlayedTitle);
        if (recentHistoryRef.current.length > 60) {
          recentHistoryRef.current.shift();
        }
        try {
          localStorage.setItem("brnsic_recent_history", JSON.stringify(recentHistoryRef.current.slice(-40)));
        } catch (e) {}
      }
    }

    const optimisticTrack: Track = { ...song };
    setCurrentTrack(optimisticTrack);
    currentTrackRef.current = optimisticTrack;
    try {
      localStorage.setItem("brnsic_cached_track", JSON.stringify(optimisticTrack));
      localStorage.setItem("brnsic_has_user_played", "true");
    } catch (e) {}

    if (packaged) {
      setRelatedQueue([]);
      isUserExplicitlyPausedRef.current = false;
      playPackagedSource(optimisticTrack, 0, true);
      return;
    }

    // Fetch related songs asynchronously (skipped when handlePlaySingleSongWithRadio handles it directly)
    const initialRelatedVid = song.youtubeId || getVerifiedVideoId(song.title, song.artist) || "";
    if (!skipRelatedFetch) {
      fetch(
        `/api/related?artist=${encodeURIComponent(song.artist)}&title=${encodeURIComponent(
          song.title
        )}&genre=${encodeURIComponent(song.genre || "")}&videoId=${encodeURIComponent(initialRelatedVid)}`
      )
        .then((r) => r.json())
        .then((d) => {
          if (currentRequestId !== playRequestIdRef.current) return;
          if (d.related && d.related.length > 0) {
            const normalizedRelated = d.related.map((item: any) => ({
              ...normalizeSong(item),
              tier: item.tier,
              reason: item.reason
            }));
            const freshRelated = normalizedRelated.filter((item: any) => {
              const title = (item.title || "").toLowerCase().trim();
              const id = item.id;
              const isPlayed = playedSongTitlesRef.current.has(title);
              const isDisliked = dislikedSongIds.includes(id) || dislikedSongIds.includes(title);
              return title && !isPlayed && !isDisliked;
            });
            const safeRelated = freshRelated.length > 0 ? freshRelated : normalizedRelated.filter((item: any) => {
              const title = (item.title || "").toLowerCase().trim();
              const id = item.id;
              return title && !dislikedSongIds.includes(id) && !dislikedSongIds.includes(title);
            });
            relatedQueueRef.current = safeRelated;
            setRelatedQueue(safeRelated);
          }
        })
        .catch(() => {});
    }

    // Instant Audio Playback: Verified studio master priority over stale video IDs & prefetched cache!
    const prefetchKey = `${(song.artist || "").toLowerCase().trim()}::${(song.title || "").toLowerCase().trim()}`;
    const directVid =
      getVerifiedVideoId(song.title, song.artist) ||
      song.youtubeId ||
      prefetchedVideoIdsRef.current.get(prefetchKey);
    const startAudio = (vid: string) => {
      if (currentRequestId !== playRequestIdRef.current || isUserExplicitlyPausedRef.current) return;
      prefetchedVideoIdsRef.current.set(prefetchKey, vid);
      lastTrackChangeTimeRef.current = Date.now();
      hasTriggeredEndRef.current = true; // Kept locked until player fires PLAYING (1) event
      hasSessionPlaybackStartedRef.current = true;
      isUserExplicitlyPausedRef.current = false;
      const updatedTrack: Track = { ...currentTrackRef.current, youtubeId: vid };
      setCurrentTrack((prev) => prev.id === song.id ? { ...prev, youtubeId: vid } : prev);
      currentTrackRef.current = updatedTrack;
      try {
        localStorage.setItem("brnsic_cached_track", JSON.stringify(updatedTrack));
        localStorage.setItem("brnsic_has_user_played", "true");
      } catch (e) {}
      if (song.id === `youtube-beat-${vid}` && getYoutubeBeatTrack(vid)) {
        activeVideoIdRef.current = vid;
        fallbackToYouTube(vid);
        return;
      }

      const isNative = typeof window !== "undefined" && Boolean((window as any).BrnsicNative?.playAudio);

      // 1. Android Native Service MediaSession + Dynamic Island Sync
      if (isNative) {
        try {
          if ((window as any).BrnsicNative?.isPermissionGranted && !(window as any).BrnsicNative.isPermissionGranted()) {
            (window as any).BrnsicNative.requestPermissions();
          }
          if ((window as any).BrnsicNative?.isOverlayPermissionGranted && !(window as any).BrnsicNative.isOverlayPermissionGranted()) {
            (window as any).BrnsicNative.requestOverlayPermission();
            showToast("Aktifkan izin 'Tampilkan di atas aplikasi lain' agar Dynamic Island muncul di Home Screen");
          } else if (
            (window as any).BrnsicNative?.isAccessibilityOverlayEnabled &&
            !(window as any).BrnsicNative.isAccessibilityOverlayEnabled()
          ) {
            try {
              if (!sessionStorage.getItem("brnsic_acc_prompted")) {
                sessionStorage.setItem("brnsic_acc_prompted", "1");
                (window as any).BrnsicNative.requestAccessibilityOverlayPermission?.();
                showToast("Aktifkan Aksesibilitas 'Brnsic' agar Dynamic Island bisa dipencet di atas status bar & notifikasi");
              }
            } catch (e) {}
          }
        } catch (e) {}
      }

      activeVideoIdRef.current = vid;
      if (nativeAudioRef.current && Date.now() >= streamProxyUnavailableUntilRef.current) {
        playbackModeRef.current = "audio";
        isUnlockingAudioRef.current = false;
        try {
          if (ytPlayerRef.current?.pauseVideo) {
            ytPlayerRef.current.pauseVideo();
          }
        } catch (e) {}

        const audioEl = nativeAudioRef.current;
        pendingFadeInRef.current = !isMutedRef.current && !isIOSClient();
        audioEl.muted = isMutedRef.current;
        if (!isIOSClient()) {
          audioEl.volume = isMutedRef.current ? 0 : Math.max(0.1, volumeRef.current);
        }
        const resolvedQ = resolveEffectiveAudioQuality(audioQualityRef.current);
        audioEl.src = `/api/stream?id=${encodeURIComponent(vid)}&quality=${resolvedQ}`;
        audioEl.load();
        audioEl
          .play()
          .catch((error) => {
            if (currentRequestId !== playRequestIdRef.current || error.name === "AbortError" || audioEl.error) return;
            fallbackToYouTube(vid);
          });
      } else {
        fallbackToYouTube(vid);
      }
    };

    if (directVid) {
      availableCandidatesRef.current = [directVid];
      candidateIndexRef.current = 0;
      startAudio(directVid);
      return;
    }

    const lookup = new AbortController();
    const timeout = window.setTimeout(() => lookup.abort(), 12000);
    const failLookup = () => {
      if (currentRequestId === playRequestIdRef.current && !isUserExplicitlyPausedRef.current) {
        if (consecutiveErrorsRef.current < 3 && activeQueueRef.current.length > 1) {
          consecutiveErrorsRef.current += 1;
          showToast(`Audio “${song.title}” belum tersedia, lanjut lagu berikutnya...`);
          playNextSongRef.current(false);
          return;
        }
        reportPlaybackFailure(`Audio “${song.title}” belum tersedia. Coba pilih lagu lain.`);
      }
    };
    const query = new URLSearchParams({
      artist: song.artist,
      title: song.title,
      q: `${song.artist} ${song.title}`,
      duration: String(song.duration)
    });
    fetch("/api/youtube?" + query, { signal: lookup.signal })
      .then((response) => response.ok ? response.json() : null)
      .then((result) => {
        if (currentRequestId !== playRequestIdRef.current || isUserExplicitlyPausedRef.current) return;
        if (!result?.videoId) {
          failLookup();
          return;
        }
        availableCandidatesRef.current = [result.videoId, ...(Array.isArray(result.candidates)
          ? result.candidates.filter((id: string) => id !== result.videoId)
          : [])];
        candidateIndexRef.current = 0;
        startAudio(result.videoId);
      })
      .catch(failLookup)
      .finally(() => window.clearTimeout(timeout));
  };

  useEffect(() => {
    const { id, artist, title, duration } = currentTrack;
    if (!hasUserStartedPlaybackRef.current || getPackagedAudio(id)) return;
    const controller = new AbortController();
    const query = new URLSearchParams({ artist, title, duration: String(duration) });
    fetch("/api/lyrics?" + query, { signal: controller.signal })
      .then((response) => response.ok ? response.json() : null)
      .then((data) => {
        if (controller.signal.aborted || !Array.isArray(data?.lyrics) || data.lyrics.length === 0) return;
        setCurrentTrack((track) => track.id === id
          ? { ...track, lyrics: data.lyrics, lyricsSynced: data.synced === true || hasTimestampedLyrics(data.lyrics) }
          : track);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [currentTrack.id, currentTrack.artist, currentTrack.title, currentTrack.duration, hasUserStartedPlayback]);

  // Play a song from a specific list (Album, Playlist, Chart) setting activeQueue context
  const handlePlayFromList = (song: any, list: any[], index: number, isAlbum = false) => {
    hasUserStartedPlaybackRef.current = true;
    setHasUserStartedPlayback(true);
    const normalizedList = (list || []).map((item) => normalizeSong(item));
    originalQueueRef.current = [...normalizedList];
    const safeIndex = index >= 0 && index < normalizedList.length ? index : 0;
    const targetSong = normalizedList[safeIndex] || normalizeSong(song);

    if (shuffleMode === "off") {
      activeQueueRef.current = normalizedList;
      activeQueueIndexRef.current = safeIndex;
      setActiveQueue(normalizedList);
      setActiveQueueIndex(safeIndex);
    } else if (shuffleMode === "standard") {
      const others = normalizedList.filter((_, i) => i !== safeIndex);
      const shuffledOthers = balancedShuffle(others, playedSongTitlesRef.current);
      const nextQ = [targetSong, ...shuffledOthers];
      activeQueueRef.current = nextQ;
      activeQueueIndexRef.current = 0;
      setActiveQueue(nextQ);
      setActiveQueueIndex(0);
    } else if (shuffleMode === "smart") {
      const others = normalizedList.filter((_, i) => i !== safeIndex);
      const shuffledOthers = balancedShuffle(others, playedSongTitlesRef.current);
      const discovery = getSmartShuffleCandidates(
        targetSong,
        [targetSong, ...shuffledOthers],
        playedSongTitlesRef.current,
        userTaste,
        {
          related: relatedQueue,
          topIndo: indonesiaTop50,
          mostPlayed: mostPlayedIndonesia,
          globalTrending: globalTrending
        },
        Math.max(3, Math.ceil(shuffledOthers.length / 2)),
        dislikedSongIds
      );
      const woven: any[] = [];
      let cIdx = 0;
      shuffledOthers.forEach((t, i) => {
        woven.push(t);
        if ((i + 1) % 2 === 0 && cIdx < discovery.length) {
          woven.push(discovery[cIdx++]);
        }
      });
      while (cIdx < discovery.length) {
        woven.push(discovery[cIdx++]);
      }
      const nextQ = [targetSong, ...woven];
      activeQueueRef.current = nextQ;
      activeQueueIndexRef.current = 0;
      setActiveQueue(nextQ);
      setActiveQueueIndex(0);
    }

    if (!isAlbum) {
      isAlbumLoopModeRef.current = false;
      setIsAlbumLoopMode(false);
    }
    playAnySong(targetSong, true);
  };

  // Play a single song (e.g. from Home or Search) and immediately build an expansive smart radio queue
  const handlePlaySingleSongWithRadio = async (rawSong: any) => {
    const song = normalizeSong(rawSong);
    hasUserStartedPlaybackRef.current = true;
    setHasUserStartedPlayback(true);
    isAlbumLoopModeRef.current = false;
    setIsAlbumLoopMode(false);
    repeatModeRef.current = "off";
    setRepeatMode("off");
    playAnySong(song, true, true);
    const radioRequestId = playRequestIdRef.current;

    // Initial queue starting with this normalized song
    activeQueueRef.current = [song];
    activeQueueIndexRef.current = 0;
    setActiveQueue([song]);
    setActiveQueueIndex(0);

    try {
      const seedVid = song.youtubeId || getVerifiedVideoId(song.title, song.artist) || "";
      const res = await fetch(
        `/api/related?artist=${encodeURIComponent(song.artist)}&title=${encodeURIComponent(
          song.title
        )}&genre=${encodeURIComponent(song.genre || "")}&videoId=${encodeURIComponent(seedVid)}`
      );
      if (radioRequestId !== playRequestIdRef.current) return;
      if (res.ok) {
        const data = await res.json();
        if (radioRequestId !== playRequestIdRef.current) return;
        const rawRelated = Array.isArray(data.related) ? data.related : [];
        const incomingRelated = rawRelated
          .map((item: any) => ({
            ...normalizeSong(item),
            tier: item.tier,
            reason: item.reason
          }))
          .filter((item: any) => {
            const title = (item.title || "").toLowerCase().trim();
            const id = item.id;
            return title && !dislikedSongIds.includes(id) && !dislikedSongIds.includes(title);
          });
        relatedQueueRef.current = incomingRelated;
        setRelatedQueue(incomingRelated);

        // Preserve official YouTube Music Radio flow directly — never scramble or flatten it with DEFAULT_VECTOR!
        originalQueueRef.current = [song, ...incomingRelated];

        const cleanSongTitle = (song.title || "").toLowerCase().trim();
        const radioCooldownSet = new Set<string>([
          ...(cleanSongTitle ? [cleanSongTitle] : []),
          ...recentHistoryRef.current,
          ...Array.from(playedSongTitlesRef.current)
        ]);

        const isYtmRadio = data.source === "ytm_radio" || incomingRelated.some((t: any) => t.tier === "ytm_radio");

        let finalDiscovery: any[] = [];
        if (isYtmRadio && incomingRelated.length > 0) {
          const seenTitles = new Set<string>(cleanSongTitle ? [cleanSongTitle] : []);
          const freshRadio: any[] = [];
          const recycledRadio: any[] = [];
          for (const item of incomingRelated) {
            const tKey = (item.title || "").toLowerCase().trim();
            if (!tKey || seenTitles.has(tKey)) continue;
            seenTitles.add(tKey);
            if (!radioCooldownSet.has(tKey)) {
              freshRadio.push(item);
            } else {
              recycledRadio.push(item);
            }
          }
          // Keep natural YouTube Music Radio order (top tracks are strongest vibe matches!)
          finalDiscovery = (freshRadio.length >= 3 ? freshRadio : [...freshRadio, ...recycledRadio]).slice(0, 24);
        } else {
          const seedVec = extractTrackFeatureVector(song);
          const isIndoSeed = seedVec[4] >= 0.7 || seedVec[7] >= 0.5;
          const regionalFallback = isIndoSeed
            ? [...(indonesiaTop50 || []), ...(globalTrending || [])]
            : [...(globalTrending || []), ...(indonesiaTop50 || [])];
          const genreFilteredFallback = regionalFallback.filter((t) => {
            const tVec = extractTrackFeatureVector(t);
            if (!isIndoSeed && tVec[4] >= 0.85 && tVec[9] <= 0.25) return false;
            if (seedVec[6] < 0.2 && tVec[6] > 0.5) return false;
            return computeCosineSimilarity(seedVec, tVec) >= 0.82;
          });

          const candidatePool =
            incomingRelated.length >= 1
              ? incomingRelated
              : genreFilteredFallback.length >= 2
              ? genreFilteredFallback
              : regionalFallback;

          const rankedDiscovery = rankTracksByDeepLearning(
            userTasteVector,
            candidatePool,
            Array.from(radioCooldownSet),
            dislikedSongIds,
            24,
            false,
            [],
            {
              seedTrack: song,
              seedWeight: 0.94,
              artistWeights: userTaste.artistWeights,
              playCounts: userTaste.playCounts,
              maxPerArtist: 2,
              diversityWeight: 0.45,
              recentArtists: song.artist ? [song.artist] : []
            }
          );

          finalDiscovery = rankedDiscovery;
        }

        const radioQueue = [song, ...finalDiscovery];

        activeQueueRef.current = radioQueue;
        activeQueueIndexRef.current = 0;
        setActiveQueue(radioQueue);
        setActiveQueueIndex(0);
        try {
          localStorage.setItem("brnsic_cached_queue", JSON.stringify(radioQueue.slice(0, 40)));
        } catch (e) {}
      }
    } catch (e) {}
  };

  // Feature: Add to Queue as Next Song (Putar Berikutnya)
  const addToNextQueue = (rawTrack: any) => {
    const song = normalizeSong(rawTrack);
    const currentQ = activeQueueRef.current && activeQueueRef.current.length > 0 ? [...activeQueueRef.current] : [...activeQueue];
    const currentIdx = activeQueueIndexRef.current;
    const nextQ = [
      ...currentQ.slice(0, currentIdx + 1),
      song,
      ...currentQ.slice(currentIdx + 1)
    ];
    activeQueueRef.current = nextQ;
    setActiveQueue(nextQ);
    try {
      localStorage.setItem("brnsic_cached_queue", JSON.stringify(nextQ.slice(0, 40)));
    } catch (e) {}
    showToast(`"${song.title}" akan diputar berikutnya`);
  };

  // Feature: Add to Queue at End (Tambahkan ke Antrean)
  const addToQueueEnd = (rawTrack: any) => {
    const song = normalizeSong(rawTrack);
    const currentQ = activeQueueRef.current && activeQueueRef.current.length > 0 ? [...activeQueueRef.current] : [...activeQueue];
    const nextQ = [...currentQ, song];
    activeQueueRef.current = nextQ;
    setActiveQueue(nextQ);
    try {
      localStorage.setItem("brnsic_cached_queue", JSON.stringify(nextQ.slice(0, 40)));
    } catch (e) {}
    showToast(`"${song.title}" ditambahkan ke antrean`);
  };

  // Feature: Shuffle Play Entire Playlist (Acak Lagu di Playlist)
  const handleShufflePlayPlaylist = (songs: any[]) => {
    if (!songs || songs.length === 0) return;
    const normalized = songs.map((s) => normalizeSong(s));
    const shuffled = balancedShuffle(normalized, playedSongTitlesRef.current);
    originalQueueRef.current = [...normalized];
    activeQueueRef.current = shuffled;
    activeQueueIndexRef.current = 0;
    setActiveQueue(shuffled);
    setActiveQueueIndex(0);
    setShuffleMode("standard");
    playAnySong(shuffled[0], true);
    showToast(`Mengacak ${songs.length} lagu di playlist`);
  };

  // Open Album View & Fetch Tracklist (supports instant 1-tap full album playback)
  const openAlbumView = async (albumName: string, artistName: string, collectionId?: number | string, autoPlay = false) => {
    setIsLoadingSong(true);
    try {
      const hasValidCollectionId =
        collectionId &&
        (String(collectionId).startsWith("dz-") || Number(collectionId) > 0);
      const url = hasValidCollectionId
        ? `/api/album?collectionId=${encodeURIComponent(String(collectionId))}&album=${encodeURIComponent(albumName)}&artist=${encodeURIComponent(artistName)}`
        : `/api/album?album=${encodeURIComponent(albumName)}&artist=${encodeURIComponent(artistName)}`;
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        setAlbumData(data);
        setCurrentView("album");
        if (autoPlay && Array.isArray(data.tracks) && data.tracks.length > 0) {
          playAlbumFull(data.album, data.tracks, false);
          showToast(`Memutar album "${data.album?.title || albumName}" (${data.tracks.length} lagu)`);
        }
      }
    } catch (err) {
      console.error("Failed to load album", err);
    } finally {
      setIsLoadingSong(false);
    }
  };

  // Play Album with options
  const playAlbumFull = (albumInfo: any, tracks: any[], loop = false) => {
    if (!tracks || tracks.length === 0) return;
    const normalized = tracks.map((t) => normalizeSong(t));
    originalQueueRef.current = [...normalized];
    setActiveAlbumTracks(normalized);
    isAlbumLoopModeRef.current = loop;
    setIsAlbumLoopMode(loop);
    repeatModeRef.current = loop ? "all" : "off";
    setRepeatMode(loop ? "all" : "off");

    if (shuffleMode === "off") {
      activeQueueRef.current = normalized;
      activeQueueIndexRef.current = 0;
      setActiveQueue(normalized);
      setActiveQueueIndex(0);
      playAnySong(normalized[0]);
    } else if (shuffleMode === "standard") {
      const first = normalized[0];
      const others = normalized.slice(1);
      const shuffled = balancedShuffle(others, playedSongTitlesRef.current);
      const albumQ = [first, ...shuffled];
      activeQueueRef.current = albumQ;
      activeQueueIndexRef.current = 0;
      setActiveQueue(albumQ);
      setActiveQueueIndex(0);
      playAnySong(first);
    } else {
      const first = normalized[0];
      const others = normalized.slice(1);
      const shuffled = balancedShuffle(others, playedSongTitlesRef.current);
      const discovery = getSmartShuffleCandidates(
        first,
        [first, ...shuffled],
        playedSongTitlesRef.current,
        userTaste,
        {
          related: relatedQueue,
          topIndo: indonesiaTop50,
          mostPlayed: mostPlayedIndonesia,
          globalTrending: globalTrending
        },
        Math.max(2, Math.ceil(shuffled.length / 2)),
        dislikedSongIds
      );
      const woven: any[] = [];
      let cIdx = 0;
      shuffled.forEach((t, i) => {
        woven.push(t);
        if ((i + 1) % 2 === 0 && cIdx < discovery.length) {
          woven.push(discovery[cIdx++]);
        }
      });
      while (cIdx < discovery.length) woven.push(discovery[cIdx++]);
      const albumQ = [first, ...woven];
      activeQueueRef.current = albumQ;
      activeQueueIndexRef.current = 0;
      setActiveQueue(albumQ);
      setActiveQueueIndex(0);
      playAnySong(first);
    }
  };

  // INFINITE NEXT SONG ENGINE WITH TASTE PREFERENCE SCORING
  const playNextSong = async (userTriggered = true) => {
    // 0A. Sleep Timer "End of Current Track" check
    if (!userTriggered && sleepTimerEndOfTrackRef.current) {
      setSleepTimerEndOfTrack(false);
      sleepTimerEndOfTrackRef.current = false;
      isUserExplicitlyPausedRef.current = true;
      isPlayingRef.current = false;
      setIsPlaying(false);
      stopBackgroundKeepalive(true);
      try {
        ytPlayerRef.current?.pauseVideo?.();
        if (typeof window !== "undefined" && (window as any).BrnsicNative?.pauseAudio) {
          (window as any).BrnsicNative.pauseAudio();
        }
      } catch (e) {}
      showToast("Sleep Timer selesai: Berhenti di akhir lagu.");
      return;
    }

    // 0. User early-skip behavioral penalty (if user intentionally skipped in first 15 seconds)
    if (userTriggered && currentTrack && currentTimeRef.current < 15 && currentTimeRef.current >= 1) {
      recordTasteInteraction(currentTrack, "skip");
    }

    const currentMode = repeatModeRef.current;
    const currentShuffleMode = shuffleModeRef.current;
    const currentQ = activeQueueRef.current && activeQueueRef.current.length > 0 ? activeQueueRef.current : activeQueue;
    const currentIdx = activeQueueIndexRef.current;
    const isLoopAlbum = isAlbumLoopModeRef.current;

    // 1. If Repeat 1 (Single Track) is active and track ended naturally, replay current song from 0
    if (currentMode === "one" && !userTriggered) {
      if (currentTrack) {
        recordTasteInteraction(currentTrack, "replay");
      }
      currentTimeRef.current = 0;
      playbackClock.set(0);
      hasTriggeredEndRef.current = false;
      if (playbackModeRef.current === "audio" && nativeAudioRef.current) {
        try {
          nativeAudioRef.current.currentTime = packagedPlaybackRef.current?.entries[packagedPlaybackRef.current.index].start ?? 0;
          nativeAudioRef.current.play().catch(() => {});
        } catch (e) {}
      } else if (ytPlayerRef.current && typeof ytPlayerRef.current.seekTo === "function") {
        ytPlayerRef.current.seekTo(0, true);
        ytPlayerRef.current.playVideo();
      }
      return;
    }

    // 2. If inside active queue and not at the last track
    if (currentQ && currentQ.length > 0) {
      let nextIdx = currentIdx + 1;
      const curTrackTitleLower = (currentTrack?.title || "").toLowerCase().trim();
      // Skip any candidate in upcoming queue that the user has disliked or is an immediate duplicate title!
      while (nextIdx < currentQ.length) {
        const item = currentQ[nextIdx];
        const itemTitleLower = (item?.title || item?.trackName || "").toLowerCase().trim();
        const isDisliked = item && (
          dislikedSongIds.includes(item.id) ||
          dislikedSongIds.includes(itemTitleLower)
        );
        const isImmediateDuplicate = currentQ.length > 1 && itemTitleLower && itemTitleLower === curTrackTitleLower;
        if (!isDisliked && !isImmediateDuplicate) break;
        nextIdx++;
      }

      if (nextIdx < currentQ.length) {
        const candidate = currentQ[nextIdx];
        if (candidate) {
          activeQueueIndexRef.current = nextIdx;
          setActiveQueueIndex(nextIdx);
          playAnySong(candidate, userTriggered);

          // Proactively replenish upcoming queue when <= 2 tracks remain (Repeat OFF & not album loop)
          // so post-song autoplay stays locked to the current song's YouTube Music Radio vibe!
          if (currentMode === "off" && !isLoopAlbum && currentQ.length - nextIdx <= 2) {
            const seedVid = candidate.youtubeId || getVerifiedVideoId(candidate.title, candidate.artist) || "";
            const reqSnapshot = playRequestIdRef.current;
            fetch(
              `/api/related?artist=${encodeURIComponent(candidate.artist || "")}&title=${encodeURIComponent(
                candidate.title || ""
              )}&genre=${encodeURIComponent(candidate.genre || "")}&videoId=${encodeURIComponent(seedVid)}`
            )
              .then((r) => (r.ok ? r.json() : null))
              .then((relData) => {
                if (!relData?.related?.length || reqSnapshot !== playRequestIdRef.current) return;
                const latestQ = activeQueueRef.current;
                const existingTitles = new Set(
                  latestQ.map((s: any) => (s?.title || s?.trackName || "").toLowerCase().trim())
                );
                const toAppend = relData.related
                  .map((item: any) => ({ ...normalizeSong(item), tier: item.tier, reason: item.reason }))
                  .filter((item: any) => {
                    const t = (item.title || "").toLowerCase().trim();
                    return (
                      t &&
                      !existingTitles.has(t) &&
                      !playedSongTitlesRef.current.has(t) &&
                      !dislikedSongIds.includes(item.id) &&
                      !dislikedSongIds.includes(t)
                    );
                  })
                  .slice(0, 8);
                if (toAppend.length > 0) {
                  const updated = [...latestQ, ...toAppend];
                  activeQueueRef.current = updated;
                  setActiveQueue(updated);
                }
              })
              .catch(() => {});
          }
          return;
        }
      } else {
        // Reached the end of activeQueue!
        if ((currentMode === "all" || isLoopAlbum) && currentQ.length > 1) {
          let targetQ = currentQ;
          if (currentShuffleMode !== "off" && currentQ.length > 2) {
            const reshuffled = balancedShuffle(currentQ, playedSongTitlesRef.current);
            const curTitle = (currentTrack?.title || "").toLowerCase().trim();
            if (curTitle && (reshuffled[0]?.title || "").toLowerCase().trim() === curTitle) {
              const firstOtherIdx = reshuffled.findIndex(
                (t) => (t.title || "").toLowerCase().trim() !== curTitle
              );
              if (firstOtherIdx > 0) {
                [reshuffled[0], reshuffled[firstOtherIdx]] = [reshuffled[firstOtherIdx], reshuffled[0]];
              }
            }
            targetQ = reshuffled;
            activeQueueRef.current = targetQ;
            setActiveQueue(targetQ);
          }

          let loopIdx = 0;
          while (loopIdx < targetQ.length) {
            const item = targetQ[loopIdx];
            const isDisliked = item && (
              dislikedSongIds.includes(item.id) ||
              dislikedSongIds.includes((item.title || item.trackName || "").toLowerCase().trim())
            );
            if (!isDisliked) break;
            loopIdx++;
          }
          if (loopIdx < targetQ.length) {
            activeQueueIndexRef.current = loopIdx;
            setActiveQueueIndex(loopIdx);
            playAnySong(targetQ[loopIdx], userTriggered);
            return;
          }
        }
      }
    }

    // 3. Repeat is OFF: Continue seamlessly to a BRAND NEW, UNPLAYED song weighted by Deep Learning vector taste!
    const markPlayed = (track: any) => {
      const title = (track.title || track.trackName || "").toLowerCase().trim();
      if (title) {
        recentHistoryRef.current.push(title);
        if (recentHistoryRef.current.length > 40) {
          recentHistoryRef.current.shift();
        }
      }
    };

    const currentTitle = (currentTrack?.title || "").toLowerCase().trim();
    const sessionCooldownSet = new Set<string>([
      ...(currentTitle ? [currentTitle] : []),
      ...recentHistoryRef.current,
      ...Array.from(playedSongTitlesRef.current)
    ]);
    const sessionCooldownList = Array.from(sessionCooldownSet);

    // A. Pick next unplayed from related recommendations first (stay strictly in the current song's vibe!)
    let activeRelatedPool = relatedQueueRef.current || relatedQueue || [];
    const filterUnplayed = (list: any[]) =>
      list.filter((t: any) => {
        const title = (t?.title || t?.trackName || "").toLowerCase().trim();
        const id = (t?.id || t?.trackId || "").toString().toLowerCase().trim();
        return (
          title &&
          !sessionCooldownSet.has(title) &&
          !dislikedSongIds.includes(id) &&
          !dislikedSongIds.includes(title)
        );
      });

    let unplayedRelated = filterUnplayed(activeRelatedPool);
    if (unplayedRelated.length < 2 && (currentTrack?.artist || currentTrack?.youtubeId)) {
      try {
        const curVid = currentTrack?.youtubeId || getVerifiedVideoId(currentTrack?.title || "", currentTrack?.artist || "") || "";
        const relRes = await fetch(
          `/api/related?artist=${encodeURIComponent(currentTrack?.artist || "")}&title=${encodeURIComponent(
            currentTrack?.title || ""
          )}&genre=${encodeURIComponent(currentTrack?.genre || "")}&videoId=${encodeURIComponent(curVid)}`
        );
        if (relRes.ok) {
          const relData = await relRes.json();
          if (Array.isArray(relData?.related) && relData.related.length > 0) {
            activeRelatedPool = relData.related.map((item: any) => ({
              ...normalizeSong(item),
              tier: item.tier,
              reason: item.reason
            }));
            relatedQueueRef.current = activeRelatedPool;
            setRelatedQueue(activeRelatedPool);
            unplayedRelated = filterUnplayed(activeRelatedPool);
          }
        }
      } catch (e) {}
    }

    // If we have fresh related / YouTube Music Radio tracks, follow their vibe order directly!
    if (unplayedRelated.length > 0) {
      const currentArtistLower = (currentTrack?.artist || "").toLowerCase().trim();
      const nonSameArtist = unplayedRelated.filter(
        (c) => (c.artist || "").toLowerCase().trim() !== currentArtistLower
      );
      const orderedPool = nonSameArtist.length > 0 ? nonSameArtist : unplayedRelated;
      const nextSong = normalizeSong(orderedPool[0]);
      markPlayed(nextSong);
      // Append nextSong plus up to 6 following vibe-matched radio tracks so the queue stays rich
      const trailingRadio = orderedPool
        .slice(1, 7)
        .map((item: any) => normalizeSong(item))
        .filter((item: Track) => (item.title || "").toLowerCase().trim() !== (nextSong.title || "").toLowerCase().trim());
      const nextQ = [...currentQ, nextSong, ...trailingRadio];
      const nextIdx = currentQ.length;
      activeQueueRef.current = nextQ;
      activeQueueIndexRef.current = nextIdx;
      setActiveQueue(nextQ);
      setActiveQueueIndex(nextIdx);
      playAnySong(nextSong, userTriggered);
      return;
    }

    const seedVec = currentTrack ? extractTrackFeatureVector(currentTrack) : null;
    const isIndoSeed = seedVec ? seedVec[4] >= 0.7 || seedVec[7] >= 0.5 : false;
    const rawFallbackPool = isIndoSeed
      ? [
          ...activeRelatedPool,
          ...(indonesiaTop50 || []),
          ...(globalTrending || []),
          ...(viralIndonesia || [])
        ]
      : [
          ...activeRelatedPool,
          ...(globalTrending || []),
          ...(indonesiaTop50 || [])
        ];
    const genreMatchedFallback = seedVec
      ? rawFallbackPool.filter((t) => {
          const tVec = extractTrackFeatureVector(t);
          if (!isIndoSeed && tVec[4] >= 0.85 && tVec[9] <= 0.25) return false;
          if (seedVec[6] < 0.2 && tVec[6] > 0.5) return false;
          return computeCosineSimilarity(seedVec, tVec) >= 0.82;
        })
      : rawFallbackPool;

    const candidatePool =
      genreMatchedFallback.length >= 2
        ? genreMatchedFallback
        : rawFallbackPool;

    const recentArtists = [
      currentTrack?.artist,
      ...currentQ.slice(-2).map((s: any) => s?.artist)
    ].filter(Boolean) as string[];

    const rankedCandidates = rankTracksByDeepLearning(
      userTasteVector,
      candidatePool,
      sessionCooldownList,
      dislikedSongIds,
      12,
      false,
      [],
      {
        seedTrack: currentTrack,
        seedWeight: 0.88,
        artistWeights: userTaste.artistWeights,
        playCounts: userTaste.playCounts,
        maxPerArtist: 2,
        diversityWeight: 0.45,
        recentArtists
      }
    );

    if (rankedCandidates.length > 0) {
      // Pick from top 5 diverse candidates (preferring artists different from currentTrack)
      const currentArtistLower = (currentTrack?.artist || "").toLowerCase().trim();
      const nonSameArtist = rankedCandidates.filter(
        (c) => (c.artist || "").toLowerCase().trim() !== currentArtistLower
      );
      const poolToPick = nonSameArtist.length > 0 ? nonSameArtist : rankedCandidates;
      const topChoices = poolToPick.slice(0, Math.min(5, poolToPick.length));
      const nextSong = topChoices[Math.floor(Math.random() * topChoices.length)];
      markPlayed(nextSong);
      const nextQ = [...currentQ, nextSong];
      const nextIdx = nextQ.length - 1;
      activeQueueRef.current = nextQ;
      activeQueueIndexRef.current = nextIdx;
      setActiveQueue(nextQ);
      setActiveQueueIndex(nextIdx);
      playAnySong(nextSong, userTriggered);
      return;
    }

    // B. If all tracks played, reset session history and pick a track matching the current vibe/region
    playedSongTitlesRef.current = new Set([currentTitle]);
    const fallbackPool =
      activeRelatedPool.length > 0
        ? activeRelatedPool
        : isIndoSeed
        ? (indonesiaTop50.length > 0 ? indonesiaTop50 : globalTrending)
        : (globalTrending.length > 0 ? globalTrending : indonesiaTop50);
    const fallbackList = (fallbackPool.length > 0 ? fallbackPool : [currentTrack]).filter(
      (t) => !dislikedSongIds.includes(t.id) && !dislikedSongIds.includes((t.title || "").toLowerCase().trim())
    );
    const unvisited = fallbackList.filter((t) => !recentHistoryRef.current.includes((t.title || "").toLowerCase().trim()));
    const validChoices = unvisited.length > 0 ? unvisited : fallbackList;
    const fallbackNext =
      validChoices[Math.floor(Math.random() * validChoices.length)] || currentTrack;

    markPlayed(fallbackNext);
    const fallbackQ = [...currentQ, fallbackNext];
    const fallbackIdx = fallbackQ.length - 1;
    activeQueueRef.current = fallbackQ;
    activeQueueIndexRef.current = fallbackIdx;
    setActiveQueue(fallbackQ);
    setActiveQueueIndex(fallbackIdx);
    playAnySong(fallbackNext, userTriggered);
  };

  // Keep playNextSongRef up to date across all renders
  playNextSongRef.current = playNextSong;

  const playPrevSong = () => {
    if (currentTimeRef.current > 4) {
      currentTimeRef.current = 0;
      playbackClock.set(0);
      hasTriggeredEndRef.current = false;
      if (playbackModeRef.current === "audio" && nativeAudioRef.current) {
        try {
          nativeAudioRef.current.currentTime = packagedPlaybackRef.current?.entries[packagedPlaybackRef.current.index].start ?? 0;
          if (!isPlayingRef.current) nativeAudioRef.current.play().catch(() => {});
        } catch (e) {}
      } else if (ytPlayerRef.current && typeof ytPlayerRef.current.seekTo === "function") {
        ytPlayerRef.current.seekTo(0, true);
      }
      return;
    }

    const currentQ = activeQueueRef.current && activeQueueRef.current.length > 0 ? activeQueueRef.current : activeQueue;
    const currentIdx = activeQueueIndexRef.current;
    if (currentQ && currentQ.length > 0) {
      let prevIdx = currentIdx - 1;
      while (prevIdx >= 0) {
        const item = currentQ[prevIdx];
        const isDisliked = item && (
          dislikedSongIds.includes(item.id) ||
          dislikedSongIds.includes((item.title || item.trackName || "").toLowerCase().trim())
        );
        if (!isDisliked) break;
        prevIdx--;
      }
      if (prevIdx < 0) {
        prevIdx = 0;
      }
      activeQueueIndexRef.current = prevIdx;
      setActiveQueueIndex(prevIdx);
      playAnySong(currentQ[prevIdx], false);
    }
  };

  const handleClearSearch = () => {
    latestSearchQueryRef.current = "";
    setSearchQuery("");
    setSearchResults([]);
    setSearchTopResult(null);
    setSearchArtists([]);
    setSearchAlbums([]);
    setSearchSuggestions([]);
    setLiveSuggestQueries([]);
    setLiveSuggestEntities([]);
    setIsSearchDropdownOpen(false);
    setActiveSuggestIndex(-1);
    setSearchFilterTab("all");
    setSearchCorrectedQuery(null);
    setIsSearching(false);
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    if (suggestDebounceRef.current) clearTimeout(suggestDebounceRef.current);
    if (searchAbortRef.current) {
      searchAbortRef.current.abort();
      searchAbortRef.current = null;
    }
    if (suggestAbortRef.current) {
      suggestAbortRef.current.abort();
      suggestAbortRef.current = null;
    }
  };

  // Ultra-fast YouTube Music + Deezer as-you-type autocomplete (~110ms debounce)
  const fetchLiveSuggestions = async (query: string) => {
    const trimmed = query.trim();
    if (!trimmed) {
      setLiveSuggestQueries([]);
      setLiveSuggestEntities([]);
      return;
    }
    if (suggestAbortRef.current) {
      suggestAbortRef.current.abort();
    }
    const controller = new AbortController();
    suggestAbortRef.current = controller;
    try {
      const res = await fetch(`/api/search/suggest?q=${encodeURIComponent(trimmed)}`, {
        signal: controller.signal
      });
      if (controller.signal.aborted || latestSearchQueryRef.current !== trimmed) return;
      const data = await res.json();
      if (latestSearchQueryRef.current === trimmed) {
        setLiveSuggestQueries(Array.isArray(data.queries) ? data.queries : []);
        setLiveSuggestEntities(Array.isArray(data.entities) ? data.entities : []);
      }
    } catch (err: any) {
      if (err?.name === "AbortError") return;
    }
  };

  // SPOTIFY + YOUTUBE MUSIC INSTANT SEARCH WITH LIVE AUTOCOMPLETE, CACHE & FUZZY MATCHING
  const handleSearchInput = (query: string) => {
    setSearchQuery(query);
    setActiveSuggestIndex(-1);
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    if (suggestDebounceRef.current) clearTimeout(suggestDebounceRef.current);

    const trimmed = query.trim();
    if (!trimmed) {
      handleClearSearch();
      return;
    }

    setIsSearchDropdownOpen(true);
    setCurrentView("search");
    if (typeof window !== "undefined" && window.innerWidth < 768) {
      setMobileNavTab("search");
    }

    latestSearchQueryRef.current = trimmed;

    // 0. Fast as-you-type autocomplete suggestions (YTM + Deezer direct entities)
    suggestDebounceRef.current = setTimeout(() => {
      fetchLiveSuggestions(trimmed);
    }, 110);

    const packaged = searchPackagedAudio(trimmed);
    if (packaged.length) {
      setSearchResults(packaged);
      setSearchTopResult(packaged[0]);
      setSearchArtists([]);
      setSearchAlbums([]);
      setSearchSuggestions([]);
      setSearchCorrectedQuery(null);
      setIsSearching(false);
      return;
    }

    // Check 3-minute LRU client search cache for 0ms repeat searches
    const cacheKey = `${trimmed.toLowerCase()}::0`;
    const cached = searchCacheRef.current.get(cacheKey);
    if (cached && Date.now() - cached.ts < 180_000) {
      const d = cached.data;
      setSearchCorrectedQuery(d.correctedQuery || null);
      setSearchResults(d.songs || d.results || []);
      setSearchTopResult(d.topResult || null);
      setSearchArtists(d.artists || []);
      setSearchAlbums(d.albums || []);
      setSearchSuggestions(d.suggestions || []);
      setIsSearching(false);
      return;
    }

    // 1. Instant 0ms Client-Side Fuzzy Matching (No waiting for network!)
    const cleanQ = trimmed.toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
    const qTokens = cleanQ.split(" ").filter(Boolean);

    const clientPool = [
      ...POPULAR_SEARCH_CATALOG,
      ...topArtistShelfTracks.map((s) => ({
        title: s.title,
        artist: s.artist,
        album: s.album,
        cover: s.cover,
        duration: s.duration,
        youtubeId: s.youtubeId,
        tags: [s.title.toLowerCase(), s.artist.toLowerCase()]
      })),
      ...globalTrending.map((s) => ({
        title: s.title,
        artist: s.artist,
        album: s.album,
        cover: s.cover,
        duration: s.duration,
        youtubeId: s.youtubeId,
        tags: [s.title.toLowerCase(), s.artist.toLowerCase()]
      })),
      ...indonesiaTop50.map((s) => ({
        title: s.title,
        artist: s.artist,
        album: s.album,
        cover: s.cover,
        duration: s.duration,
        youtubeId: s.youtubeId,
        tags: [s.title.toLowerCase(), s.artist.toLowerCase()]
      })),
      ...mostPlayedIndonesia.map((s) => ({
        title: s.title,
        artist: s.artist,
        album: s.album,
        cover: s.cover,
        duration: s.duration,
        youtubeId: s.youtubeId,
        tags: [s.title.toLowerCase(), s.artist.toLowerCase()]
      }))
    ];

    const matchesToken = (item: any, tok: string) => {
      if (tok.length < 2) return false;
      const t = item.title.toLowerCase();
      const a = item.artist.toLowerCase();
      const tags = (item as any).tags || [];
      if (t.includes(tok) || a.includes(tok) || tags.some((tag: string) => tag.includes(tok))) return true;
      return tags.some((tag: string) => {
        if (Math.abs(tag.length - tok.length) > 2) return false;
        return tag.startsWith(tok.slice(0, 3)) || tok.startsWith(tag.slice(0, 3));
      });
    };

    const strictMatches = clientPool.filter((item) => {
      const t = item.title.toLowerCase();
      const a = item.artist.toLowerCase();
      if (t.includes(cleanQ) || a.includes(cleanQ)) return true;
      const meaningful = qTokens.filter((tok) => tok.length >= 2);
      if (meaningful.length >= 2) {
        return meaningful.every((tok) => matchesToken(item, tok));
      }
      return meaningful.some((tok) => matchesToken(item, tok));
    });

    const filteredPool =
      strictMatches.length > 0
        ? strictMatches
        : qTokens.length <= 1
        ? clientPool.filter((item) => qTokens.some((tok) => tok.length >= 3 && matchesToken(item, tok)))
        : [];

    const instantMatches = filteredPool.map((item, idx) => ({
      trackId: `instant-${item.youtubeId || idx}`,
      trackName: item.title,
      artistName: item.artist,
      album: item.album || "Single",
      artworkUrl100: item.cover,
      duration: item.duration,
      youtubeId: item.youtubeId,
      source: "instant-popular"
    }));

    // Balanced Relevance Scorer: prioritizes exact song title & artist+title matches
    const scoreTitleFirst = (item: any, qStr: string, tokens: string[]) => {
      const t = (item.trackName || item.title || "").toLowerCase().trim();
      const a = (item.artistName || item.artist || "").toLowerCase().trim();

      if (t === qStr) return 4000;
      if (`${a} ${t}` === qStr || `${t} ${a}` === qStr) return 3800;
      if (a === qStr) return 3000;
      if (t.startsWith(qStr)) return 2600;
      if (a.startsWith(qStr)) return 1900;
      if (t.includes(qStr)) return 1600;
      if (a.includes(qStr)) return 1100;

      const matchedTokensInTitle = tokens.filter((w) => t.includes(w));
      const matchedTokensInArtist = tokens.filter((w) => a.includes(w));
      const allMatched = tokens.length >= 2 && tokens.every((w) => t.includes(w) || a.includes(w));
      return (allMatched ? 2200 : 0) + matchedTokensInTitle.length * 450 + matchedTokensInArtist.length * 300;
    };

    // Deduplicate instant matches
    const seen = new Set<string>();
    const uniqueInstant: any[] = [];
    for (const m of instantMatches) {
      const key = `${m.artistName.toLowerCase()} ${m.trackName.toLowerCase()}`.replace(/[^a-z0-9]/g, "");
      if (!seen.has(key)) {
        seen.add(key);
        uniqueInstant.push(m);
      }
    }

    uniqueInstant.sort((x, y) => scoreTitleFirst(y, cleanQ, qTokens) - scoreTitleFirst(x, cleanQ, qTokens));

    setSearchResults(uniqueInstant);
    setSearchTopResult(uniqueInstant[0] ? { type: "song", ...uniqueInstant[0] } : null);
    setIsSearching(true);

    // 2. Debounce background network search for expanded discovery & neural spell-check
    searchDebounceRef.current = setTimeout(() => {
      performSearch(trimmed, uniqueInstant, false);
    }, 240);
  };

  const performSearch = async (query: string, existingInstant: any[] = [], exactOnly = false) => {
    const q = query.trim();
    if (!q) {
      setSearchResults([]);
      setSearchTopResult(null);
      setSearchArtists([]);
      setSearchAlbums([]);
      setSearchSuggestions([]);
      setSearchCorrectedQuery(null);
      setIsSearching(false);
      return;
    }
    latestSearchQueryRef.current = q;

    const cacheKey = `${q.toLowerCase()}::${exactOnly ? "1" : "0"}`;
    const cached = searchCacheRef.current.get(cacheKey);
    if (cached && Date.now() - cached.ts < 180_000) {
      const data = cached.data;
      setSearchCorrectedQuery(data.correctedQuery || null);
      const fetchedSongs = data.songs || data.results || [];
      setSearchResults(fetchedSongs.length > 0 ? fetchedSongs : existingInstant);
      setSearchTopResult(data.topResult || null);
      setSearchArtists(data.artists || []);
      setSearchAlbums(data.albums || []);
      setSearchSuggestions(data.suggestions || []);
      setIsSearching(false);
      return;
    }

    if (searchAbortRef.current) {
      searchAbortRef.current.abort();
    }
    const controller = new AbortController();
    searchAbortRef.current = controller;
    setIsSearching(true);
    try {
      const url = `/api/search?q=${encodeURIComponent(q)}${exactOnly ? "&exact=1" : ""}`;
      const res = await fetch(url, { signal: controller.signal });
      if (controller.signal.aborted || latestSearchQueryRef.current !== q) return; // Stale keystroke response! Discard!
      const data = await res.json();
      if (latestSearchQueryRef.current === q) {
        if (searchCacheRef.current.size > 40) {
          const oldest = searchCacheRef.current.keys().next().value;
          if (oldest) searchCacheRef.current.delete(oldest);
        }
        searchCacheRef.current.set(cacheKey, { data, ts: Date.now() });

        if (data.correctedQuery) {
          setSearchCorrectedQuery(data.correctedQuery);
        } else {
          setSearchCorrectedQuery(null);
        }

        const fetchedSongs = data.songs || data.results || [];
        if (fetchedSongs.length > 0) {
          setSearchResults(fetchedSongs);
        } else if (existingInstant.length > 0) {
          setSearchResults(existingInstant);
        } else {
          setSearchResults([]);
        }

        setSearchTopResult(data.topResult || null);
        setSearchArtists(data.artists || []);
        setSearchAlbums(data.albums || []);
        setSearchSuggestions(data.suggestions || []);
      }
    } catch (err: any) {
      if (err?.name === "AbortError") return;
      if (latestSearchQueryRef.current === q) {
        setSearchResults(existingInstant);
      }
    } finally {
      if (latestSearchQueryRef.current === q) {
        setIsSearching(false);
      }
    }
  };

  const playSearchedSong = (song: any, index: number) => {
    hasUserStartedPlaybackRef.current = true;
    setHasUserStartedPlayback(true);
    setIsSearchDropdownOpen(false);
    if (song?.trackName || song?.title) {
      saveRecentSearch({
        id: `song-${song.trackId || song.id || `${song.artistName}-${song.trackName}`}`,
        type: "song",
        label: song.trackName || song.title,
        subtitle: song.artistName || song.artist || "",
        cover: song.artworkUrl100 || song.cover || "",
        payload: song
      });
    }
    const packaged = getPackagedAudio(song.id ?? song.trackId);
    if (packaged) {
      const library = audioTracks.map((track) => ({ ...track, cover: "/app-icon.png" }));
      handlePlayFromList(packaged, library, library.findIndex((track) => track.id === packaged.id));
      return;
    }
    // Build an intelligent radio queue of related songs by this artist & recommendations,
    // instead of playing only other songs matching the raw search query keyword!
    handlePlaySingleSongWithRadio(song);
  };

  const handlePlayArtistTopResult = (artistItem: any) => {
    hasUserStartedPlaybackRef.current = true;
    setHasUserStartedPlayback(true);
    setIsSearchDropdownOpen(false);
    if (artistItem?.title || artistItem?.name) {
      saveRecentSearch({
        id: `artist-${artistItem.id || artistItem.title || artistItem.name}`,
        type: "artist",
        label: artistItem.title || artistItem.name,
        subtitle: "Artis",
        cover: artistItem.avatar || ""
      });
    }
    if (artistItem.topTracks && artistItem.topTracks.length > 0) {
      handlePlayFromList(artistItem.topTracks[0], artistItem.topTracks, 0);
    } else {
      const matchingSong = searchResults.find(
        (s) => (s.artistName || "").toLowerCase().includes((artistItem.title || artistItem.name || "").toLowerCase())
      ) || searchResults[0];
      if (matchingSong) {
        handlePlaySingleSongWithRadio(matchingSong);
      }
    }
  };

  function pauseCurrentPlayback(fromNative = false) {
    isUserExplicitlyPausedRef.current = true;
    isPlayingRef.current = false;
    pendingYouTubeRef.current = null;
    clearYouTubeStartTimer();
    setIsPlaying(false);
    setIsLoadingSong(false);
    nativeAudioRef.current?.pause();
    if (youtubeReadyRef.current) ytPlayerRef.current?.pauseVideo?.();
    if (fromNative) stopWebAudioKeepalive();
    else stopBackgroundKeepalive(true);
    if ("mediaSession" in navigator) navigator.mediaSession.playbackState = "paused";
  }

  function resumeCurrentPlayback() {
    if (isPlayingRef.current) return;
    const track = currentTrackRef.current;
    const audio = nativeAudioRef.current;
    const videoId = activeVideoIdRef.current;
    isUserExplicitlyPausedRef.current = false;
    if (!hasSessionPlaybackStartedRef.current || (!videoId && !packagedPlaybackRef.current) ||
        (playbackModeRef.current === "audio" && (!audio || audio.error || audio.ended))) {
      playAnySong(track, true);
      return;
    }

    setIsLoadingSong(true);
    if (playbackModeRef.current === "audio" && audio) {
      audio.muted = isMutedRef.current;
      if (!isIOSClient()) audio.volume = isMutedRef.current ? 0 : volumeRef.current;
      configurePackagedAudioSession();
      const request = playRequestIdRef.current;
      audio.play().catch((error) => {
        if (request !== playRequestIdRef.current || error.name === "AbortError") return;
        if (videoId) fallbackToYouTube(videoId, currentTimeRef.current);
        else reportPlaybackFailure("Ketuk Putar untuk melanjutkan audio.");
      });
    } else if (videoId) {
      waitForYouTubeStart();
      if (!youtubeReadyRef.current || !ytPlayerRef.current) {
        pendingYouTubeRef.current = { id: videoId, position: currentTimeRef.current };
        return;
      }
      try {
        const player = ytPlayerRef.current;
        if (player.getVideoData?.()?.video_id !== videoId) {
          loadYouTubeSource(player, videoId, currentTimeRef.current);
        } else {
          if (isMutedRef.current) player.mute?.();
          else player.unMute?.();
          if (!isIOSClient()) player.setVolume?.(Math.round(volumeRef.current * 100));
          player.playVideo();
        }
      } catch {
        reportPlaybackFailure("Pemutar YouTube tidak dapat memulai lagu ini.");
      }
    }
  }

  const togglePlay = () => {
    if (isPlayingRef.current || isLoadingSong) pauseCurrentPlayback();
    else resumeCurrentPlayback();
  };

  const getActiveDuration = () => {
    const packaged = packagedPlaybackRef.current;
    if (packaged) return packaged.entries[packaged.index].duration;
    if (playbackModeRef.current === "audio" && nativeAudioRef.current) {
      const d = nativeAudioRef.current.duration;
      if (typeof d === "number" && !isNaN(d) && isFinite(d) && d > 5) return Math.round(d);
    }
    try {
      if (ytPlayerRef.current && typeof ytPlayerRef.current.getDuration === "function") {
        const d = ytPlayerRef.current.getDuration();
        if (typeof d === "number" && d > 5) return Math.round(d);
      }
    } catch (e) {}
    return Math.max(1, currentTrack.duration || 215);
  };

  const handleSeekSeconds = (targetSeconds: number) => {
    const totalDuration = getActiveDuration();
    const safeSec = Math.max(0, Math.min(totalDuration, targetSeconds));
    currentTimeRef.current = safeSec;
    playbackClock.set(safeSec);
    if (typeof window !== "undefined" && (window as any).BrnsicNative?.seekAudio) {
      try {
        (window as any).BrnsicNative.seekAudio(Math.round(safeSec * 1000));
      } catch (e) {}
    }
    if (playbackModeRef.current === "audio" && nativeAudioRef.current) {
      try {
        const packaged = packagedPlaybackRef.current;
        nativeAudioRef.current.currentTime = safeSec + (packaged?.entries[packaged.index].start ?? 0);
      } catch (e) {}
    } else if (ytPlayerRef.current && typeof ytPlayerRef.current.seekTo === "function") {
      ytPlayerRef.current.seekTo(safeSec, true);
    }
    if (typeof window !== "undefined" && "mediaSession" in navigator && "setPositionState" in navigator.mediaSession) {
      try {
        navigator.mediaSession.setPositionState({
          duration: totalDuration,
          playbackRate: isPlaying ? 1 : 0,
          position: safeSec
        });
      } catch (e) {}
    }
  };
  handleSeekSecondsRef.current = handleSeekSeconds;

  const handleSeekFromClientX = (clientX: number, rect: DOMRect) => {
    if (rect.width <= 0) return;
    const clickX = Math.max(0, Math.min(rect.width, clientX - rect.left));
    handleSeekSeconds(Math.round((clickX / rect.width) * getActiveDuration()));
  };

  const handleSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    handleSeekFromClientX(e.clientX, e.currentTarget.getBoundingClientRect());
  };

  const handleTouchSeek = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches && e.touches[0]) {
      handleSeekFromClientX(e.touches[0].clientX, e.currentTarget.getBoundingClientRect());
    }
  };

  const handleVolume = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const pct = Math.max(0, Math.min(1, clickX / rect.width));
    setVolume(pct);
    setIsMuted(false);
    if (typeof window !== "undefined" && (window as any).BrnsicNative?.setVolume) {
      try {
        (window as any).BrnsicNative.setVolume(pct);
      } catch (err) {}
    }
    if (nativeAudioRef.current) {
      nativeAudioRef.current.volume = pct;
      nativeAudioRef.current.muted = false;
    }
    if (ytPlayerRef.current && typeof ytPlayerRef.current.setVolume === "function") {
      ytPlayerRef.current.unMute();
      ytPlayerRef.current.setVolume(pct * 100);
    }
  };

  const toggleMute = () => {
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    if (typeof window !== "undefined" && (window as any).BrnsicNative?.setVolume) {
      try {
        (window as any).BrnsicNative.setVolume(nextMuted ? 0 : volume);
      } catch (err) {}
    }
    if (nativeAudioRef.current) {
      nativeAudioRef.current.muted = nextMuted;
      nativeAudioRef.current.volume = nextMuted ? 0 : volume;
    }
    if (ytPlayerRef.current) {
      if (nextMuted) ytPlayerRef.current.mute();
      else ytPlayerRef.current.unMute();
    }
  };

  const formatTime = (seconds: number) => {
    if (!seconds || isNaN(seconds) || seconds <= 0) return "--:--";
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return `${m}:${s < 10 ? "0" : ""}${s}`;
  };

  const isLyricsSynced = Boolean(currentTrack.lyricsSynced) || hasTimestampedLyrics(currentTrack.lyrics);

  const activeLyricIdx = useSyncExternalStore(playbackClock.subscribe, () => {
    if (!isLyricsSynced) return -1;
    // Skip re-rendering the entire page on mobile/compact screens when lyrics view is not open
    if (!isZoomed && typeof window !== "undefined" && window.innerWidth < 1024) return -1;
    const time = playbackClock.read();
    for (let index = currentTrack.lyrics.length - 1; index >= 0; index--) {
      if (time >= currentTrack.lyrics[index].time) return index;
    }
    return -1;
  }, () => -1);

  useEffect(() => {
    if (!isZoomed) return;
    const previousFocus = document.activeElement;
    zoomedCloseRef.current?.focus({ preventScroll: true });
    return () => {
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) {
        previousFocus.focus({ preventScroll: true });
      }
    };
  }, [isZoomed]);

  // Smoothly center active lyric line WITHOUT rapid 100ms jitter/glitching
  useEffect(() => {
    if (userIsScrollingLyrics) return;

    const smoothCenter = (container: HTMLElement | null, el: HTMLElement | null) => {
      if (!container || !el) return;
      const containerRect = container.getBoundingClientRect();
      const elRect = el.getBoundingClientRect();
      const currentScroll = container.scrollTop;
      const targetTop =
        currentScroll + (elRect.top - containerRect.top) - containerRect.height / 2 + elRect.height / 2;
      const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      container.scrollTo({ top: Math.max(0, targetTop), behavior: reducedMotion ? "instant" : "smooth" });
    };

    if (isZoomed && zoomedActiveLyricRef.current && zoomedLyricsScrollRef.current) {
      smoothCenter(zoomedLyricsScrollRef.current, zoomedActiveLyricRef.current);
    }
  }, [currentTrack.id, currentTrack.lyrics, activeLyricIdx, isZoomed, zoomMode, readyYoutubeVideoId, userIsScrollingLyrics]);

  const handleUserScroll = () => {
    setUserIsScrollingLyrics(true);
    if (scrollTimeoutRef.current) clearTimeout(scrollTimeoutRef.current);
    scrollTimeoutRef.current = setTimeout(() => {
      setUserIsScrollingLyrics(false);
    }, 4000);
  };

  const hasYouTubeVideoReady =
    showYouTubeFallback &&
    readyYoutubeVideoId !== null &&
    readyYoutubeVideoId === activeVideoIdRef.current;
  const hasCinemaVideo = hasYouTubeVideoReady && !isVideoHidden;
  const cinemaMode = zoomMode === "video-only" && !hasCinemaVideo ? "both" : zoomMode;
  const showCinemaVideo = isZoomed && hasCinemaVideo && cinemaMode !== "lyrics-only";

  const openCinema = (mode: "both" | "lyrics-only" = "both") => {
    setUserIsScrollingLyrics(false);
    setZoomMode(mode);
    setIsZoomed(true);
  };

  // Keep the same YouTube iframe mounted when the fullscreen layout changes.
  const cinema = (
    <div
      className={isZoomed ? "brnsic-cinema" : "contents"}
      data-mode={isZoomed ? cinemaMode : undefined}
      data-video={showCinemaVideo || undefined}
      role={isZoomed ? "dialog" : undefined}
      aria-modal={isZoomed || undefined}
      aria-labelledby={isZoomed ? "cinema-track-title" : undefined}
      onKeyDown={isZoomed ? (event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          setIsZoomed(false);
        } else if (event.key === "Tab") {
          const controls = event.currentTarget.querySelectorAll<HTMLElement>("button:not(:disabled), input:not(:disabled), iframe");
          const first = controls[0];
          const last = controls[controls.length - 1];
          if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last?.focus();
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first?.focus();
          }
        }
      } : undefined}
    >
      {isZoomed && (
        <>
          <div className="brnsic-cinema-backdrop" aria-hidden="true">
            <img
              key={currentTrack.id}
              src={currentTrack.cover}
              alt=""
              onError={handleImgError}
            />
            <CinemaConstellations
              audio={nativeAudioRef.current}
              getPackagedTrackPosition={getPackagedTrackPosition}
              getYoutubeBeatPosition={getYoutubeBeatPosition}
            />
          </div>

          <header className="brnsic-cinema-header">
            <div className="brnsic-cinema-track">
              <img src={currentTrack.cover} alt="" onError={handleImgError} width={44} height={44} />
              <div className="min-w-0">
                <h2 id="cinema-track-title" className="truncate font-extrabold tracking-tight">{currentTrack.title}</h2>
                <p className="truncate text-xs text-[#c2c5c4]">{currentTrack.artist}</p>
              </div>
            </div>

            <div className="brnsic-cinema-modes" role="group" aria-label="Mode layar penuh">
              <button type="button" onClick={() => setZoomMode("both")} aria-pressed={cinemaMode === "both"}>
                {hasCinemaVideo ? "Lirik & Video" : "Sampul & Lirik"}
              </button>
              <button type="button" onClick={() => setZoomMode("lyrics-only")} aria-pressed={cinemaMode === "lyrics-only"}>
                Fokus Lirik
              </button>
              {hasCinemaVideo && (
                <button type="button" onClick={() => setZoomMode("video-only")} aria-pressed={cinemaMode === "video-only"}>
                  Fokus Video
                </button>
              )}
              {hasYouTubeVideoReady && (
                <button
                  type="button"
                  onClick={() => handleToggleVideoHidden(!isVideoHidden)}
                  aria-pressed={!isVideoHidden}
                  title={isVideoHidden ? "Tampilkan video YouTube" : "Sembunyikan video (audio tetap berjalan)"}
                >
                  {isVideoHidden ? "Tampilkan Video" : "Sembunyikan Video"}
                </button>
              )}
            </div>

            <button
              type="button"
              ref={zoomedCloseRef}
              onClick={() => setIsZoomed(false)}
              className="brnsic-cinema-icon brnsic-cinema-close"
              aria-label="Tutup layar penuh"
              title="Tutup layar penuh (Esc)"
            >
              <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="m6 6 12 12M18 6 6 18" />
              </svg>
            </button>
          </header>
        </>
      )}

      <div className={isZoomed ? "brnsic-cinema-stage" : "contents"}>
        {isZoomed && cinemaMode === "both" && !hasCinemaVideo && (
          <figure className="brnsic-cinema-visual">
            <img
              key={currentTrack.id}
              className="brnsic-cinema-cover"
              src={currentTrack.canvasImg || currentTrack.cover}
              alt={`Sampul ${currentTrack.album || currentTrack.title}`}
              onError={handleImgError}
            />
          </figure>
        )}

        <section
          id="brnsic-youtube-fallback"
          aria-hidden={!showYouTubeFallback || isVideoHidden || (isZoomed && !showCinemaVideo)}
          aria-label="Pemutar YouTube"
          className={
            !showYouTubeFallback || isVideoHidden || (isZoomed && !showCinemaVideo)
              ? "fixed -left-[9999px] top-0 w-[300px] h-[200px] opacity-0 pointer-events-none overflow-hidden"
              : showCinemaVideo
              ? "brnsic-cinema-video"
              : "mx-4 mt-4 max-w-md shrink-0 rounded-xl border border-white/15 bg-[#121212] p-3"
          }
        >
          {!showCinemaVideo && !isVideoHidden && (
            <div className="mb-2 flex items-center justify-between gap-2 text-sm">
              <span className="font-semibold">Pemutar YouTube</span>
              <div className="flex items-center gap-2.5">
                {activeVideoIdRef.current && (
                  <a
                    href={`https://www.youtube.com/watch?v=${encodeURIComponent(activeVideoIdRef.current)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs text-white/75 hover:text-white underline underline-offset-2"
                  >
                    Buka di YouTube
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => handleToggleVideoHidden(true)}
                  className="px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/20 text-[11px] font-bold text-white transition cursor-pointer"
                  title="Sembunyikan video, audio tetap memutar lancar"
                >
                  Sembunyikan Video
                </button>
              </div>
            </div>
          )}
          <div className={showCinemaVideo ? "brnsic-cinema-video-frame" : "[&_iframe]:block [&_iframe]:h-[200px] [&_iframe]:w-full"}>
            <div id="master-yt-player" />
          </div>
        </section>

        {isZoomed && cinemaMode !== "video-only" && (
          <section className="brnsic-cinema-lyric-pane" aria-label="Lirik lagu">
            {currentTrack.lyrics.length > 0 && !isLyricsSynced && (
              <p className="brnsic-cinema-lyric-status">Lirik tanpa sinkronisasi</p>
            )}
            <div
              ref={zoomedLyricsScrollRef}
              onWheel={handleUserScroll}
              onTouchMove={handleUserScroll}
              className="brnsic-cinema-lyrics custom-scrollbar"
            >
              {currentTrack.lyrics.length === 0 && (
                <p className="brnsic-cinema-lyric-empty">Lirik belum tersedia untuk lagu ini.</p>
              )}
              {currentTrack.lyrics.map((line, index) => {
                const isActive = index === activeLyricIdx;
                const key = `${index}-${line.time}`;
                if (!isLyricsSynced) {
                  return <p key={key} className="brnsic-cinema-line">{line.text}</p>;
                }
                return (
                  <button
                    type="button"
                    key={key}
                    ref={isActive ? zoomedActiveLyricRef : null}
                    className="brnsic-cinema-line"
                    data-active-lyric={isActive ? "true" : undefined}
                    aria-current={isActive ? "true" : undefined}
                    onClick={() => {
                      handleSeekSeconds(line.time);
                      setUserIsScrollingLyrics(false);
                    }}
                  >
                    {line.text}
                  </button>
                );
              })}
            </div>
          </section>
        )}
      </div>

      {isZoomed && (
        <footer className="brnsic-cinema-transport" aria-label="Kontrol pemutaran layar penuh">
          <div className="brnsic-cinema-transport-buttons">
            <button type="button" className="brnsic-cinema-icon" onClick={playPrevSong} aria-label="Lagu sebelumnya" title="Lagu sebelumnya">
              <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
                <path d="M6 6h2v12H6zm3.5 6l8.5 6V6z" />
              </svg>
            </button>
            <button
              type="button"
              className="brnsic-cinema-icon brnsic-cinema-play"
              onClick={togglePlay}
              aria-label={isLoadingSong ? "Batalkan pemuatan audio" : isPlaying ? "Jeda" : "Putar"}
              title={isLoadingSong ? "Menyiapkan audio" : isPlaying ? "Jeda" : "Putar"}
            >
              {isLoadingSong ? (
                <span className="brnsic-cinema-spinner" aria-hidden="true" />
              ) : (
                <svg aria-hidden="true" width="23" height="23" viewBox="0 0 24 24" fill="currentColor">
                  <path d={isPlaying ? "M6 19h4V5H6v14zm8-14v14h4V5h-4z" : "M8 5v14l11-7z"} />
                </svg>
              )}
            </button>
            <button type="button" className="brnsic-cinema-icon" onClick={() => playNextSong(true)} aria-label="Lagu berikutnya" title="Lagu berikutnya">
              <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
                <path d="M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z" />
              </svg>
            </button>
          </div>

          <PlaybackTime clock={playbackClock}>
            {(time) => {
              const duration = getActiveDuration();
              const position = Math.min(time, duration);
              return (
                <div className="brnsic-cinema-timeline">
                  <span>{position === 0 ? "0:00" : formatTime(position)}</span>
                  <input
                    type="range"
                    min={0}
                    max={duration}
                    step={0.1}
                    value={position}
                    aria-label="Posisi lagu"
                    aria-valuetext={`${Math.floor(position)} dari ${Math.floor(duration)} detik`}
                    onChange={(event) => handleSeekSeconds(Number(event.currentTarget.value))}
                    style={{ "--cinema-progress": `${(position / duration) * 100}%` } as React.CSSProperties}
                  />
                  <span>{formatTime(duration)}</span>
                </div>
              );
            }}
          </PlaybackTime>
          <span className="sr-only" role="status">{isLoadingSong ? "Menyiapkan audio" : ""}</span>
        </footer>
      )}
    </div>
  );

  const relatedSearchResults = searchTopResult?.type === "song" && searchTopResult.trackId
    ? searchResults.filter((song) => song.trackId !== searchTopResult.trackId)
    : searchResults;

  return (
    <div className="w-full max-w-[100vw] h-screen bg-black text-white flex flex-col p-0 md:p-2 gap-2 overflow-x-hidden overflow-y-hidden font-sans select-none relative">
      <audio
        ref={nativeAudioRef}
        playsInline
        preload="auto"
        style={{ position: "fixed", width: 0, height: 0, opacity: 0, pointerEvents: "none" }}
      />
      
      {/* Automatic Calendar-Aware Seasonal Atmosphere (Zero layout shift, AMOLED preserved) */}
      {seasonalTheme.ambientGradient !== "none" && (
        <div
          className="fixed inset-0 pointer-events-none z-0 transition-opacity duration-1000 ease-in-out"
          style={{ background: seasonalTheme.ambientGradient }}
        />
      )}
      {seasonalTheme.isSpecialEvent && seasonalTheme.topAccentLine !== "transparent" && (
        <div
          className="fixed top-0 left-0 right-0 h-[1.5px] pointer-events-none z-[60]"
          style={{ background: seasonalTheme.topAccentLine }}
        />
      )}
      
      {/* ====================================================================
          O. MANDATORY AUTHENTICATION: FULLSCREEN WELCOME GATE (OPSI A)
          ==================================================================== */}
      {isAuthChecking ? (
        <div className="fixed inset-0 z-[120] grid place-items-center bg-black" role="status">
          <span className="sr-only">Memuat Brnsic</span>
          <div aria-hidden="true" className="flex flex-col items-center gap-4">
            <div className="flex items-center gap-1.5">
              <img
                src="/app-icon.png"
                alt=""
                width={48}
                height={48}
                fetchPriority="high"
                onError={(event) => { event.currentTarget.src = BRNSIC_APP_ICON_B64; }}
                className="brnsic-loading-logo block size-12 object-contain"
              />
              <span className="text-[2rem] font-extrabold leading-none tracking-[-0.055em]">Brnsic</span>
            </div>
            <div className="brnsic-loading-beat flex h-4 items-end gap-1">
              <span className="h-2 w-[3px] rounded-full bg-white/75" />
              <span className="h-3.5 w-[3px] rounded-full bg-white" />
              <span className="h-2.5 w-[3px] rounded-full bg-white/75" />
            </div>
          </div>
        </div>
      ) : !currentUser ? (
        <div className="fixed inset-0 z-[110] bg-black text-white flex flex-col justify-between p-6 sm:p-12 overflow-y-auto no-scrollbar font-sans select-none animate-fadeIn">
          {/* Top Brand Bar */}
          <div className="flex items-center w-full max-w-md mx-auto">
            <div className="flex items-center gap-2.5 flex-shrink-0">
              <img
                src="/app-icon.png"
                alt="Brnsic"
                onError={(e) => { (e.currentTarget as HTMLImageElement).src = BRNSIC_APP_ICON_B64; }}
                className="w-8 h-8 rounded-lg object-contain shadow flex-shrink-0"
              />
              <span className="font-black text-lg text-white whitespace-nowrap">Brnsic</span>
            </div>
          </div>

          {/* Center Hero Content */}
          <div className="relative flex flex-col items-center text-center max-w-sm w-full mx-auto my-auto py-8">
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-80 h-80 bg-[#1ed760]/10 rounded-full blur-[100px] pointer-events-none" />

            <img
              src="/brand-wordmark.png"
              alt="Brnsic"
              className="w-64 sm:w-72 h-auto max-h-24 object-contain relative z-10 drop-shadow-[0_0_38px_rgba(30,215,96,0.45)] mb-4"
            />

            <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight relative z-10">
              Musikmu. Tanpa Batas.
            </h1>
            <p className="text-xs text-[#b3b3b3] mt-2 max-w-xs leading-relaxed relative z-10">
              Masuk ke akun untuk menikmati jutaan lagu resmi, lirik tersinkronisasi, dan playlist cerdas.
            </p>

            {!isOnline && (
              <div className="w-full mt-4 p-3 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-300 text-xs font-semibold text-center animate-fadeIn relative z-10 flex items-center justify-center gap-2">
                <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
                <span>Koneksi internet terputus. Sambungkan WiFi atau kuota data untuk masuk.</span>
              </div>
            )}

            {authError && (
              <div className="w-full mt-4 p-3 rounded-2xl bg-red-500/10 border border-red-500/20 text-red-400 text-xs font-semibold text-center animate-fadeIn relative z-10">
                {authError}
              </div>
            )}

            {/* Auth Actions Container */}
            <div className="w-full flex flex-col gap-3 mt-6 relative z-10">
              {isInsideNativeApk && (
                <button
                  type="button"
                  onClick={() => handleGoogleSignIn()}
                  disabled={isAuthSubmitting}
                  className="w-full py-3.5 px-5 rounded-full bg-[#1ed760] hover:bg-[#1fdf64] active:scale-95 text-black font-extrabold text-sm flex items-center justify-center gap-2.5 transition shadow-[0_0_28px_rgba(30,215,96,0.35)] cursor-pointer disabled:opacity-50"
                >
                  <svg className="w-4 h-4 flex-shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" />
                    <polyline points="10 17 15 12 10 7" />
                    <line x1="15" y1="12" x2="3" y2="12" />
                  </svg>
                  <span>{isAuthSubmitting ? "Menyambungkan sesi..." : "Lanjutkan Sesi dari Browser"}</span>
                </button>
              )}

              {/* Primary 1-Click Google Sign In */}
              <button
                type="button"
                onClick={() => handleGoogleSignIn()}
                disabled={isAuthSubmitting}
                className="w-full py-3.5 px-6 rounded-full bg-white hover:bg-neutral-100 active:scale-95 text-black font-extrabold text-sm flex items-center justify-center gap-3 transition shadow-[0_0_30px_rgba(255,255,255,0.25)] cursor-pointer disabled:opacity-50"
              >
                <svg className="w-5 h-5 flex-shrink-0" viewBox="0 0 24 24">
                  <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                  <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                  <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                  <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                </svg>
                <span>{isAuthSubmitting ? "Membuka Google..." : "Lanjutkan dengan Google"}</span>
              </button>

              {/* Subtle Divider */}
              <div className="flex items-center gap-3 my-1">
                <div className="flex-1 h-px bg-white/10" />
                <span className="text-[10px] font-bold text-white/40 uppercase tracking-widest">atau email</span>
                <div className="flex-1 h-px bg-white/10" />
              </div>

              {/* Email Form Switcher */}
              <div className="flex bg-[#121212] p-1 rounded-full border border-white/10">
                <button
                  type="button"
                  onClick={() => { setAuthMode("login"); setAuthError(null); }}
                  className={`flex-1 py-1.5 rounded-full text-xs font-bold transition cursor-pointer ${authMode === "login" ? "bg-white text-black shadow" : "text-white/60 hover:text-white"}`}
                >
                  Masuk
                </button>
                <button
                  type="button"
                  onClick={() => { setAuthMode("register"); setAuthError(null); }}
                  className={`flex-1 py-1.5 rounded-full text-xs font-bold transition cursor-pointer ${authMode === "register" ? "bg-white text-black shadow" : "text-white/60 hover:text-white"}`}
                >
                  Daftar Baru
                </button>
              </div>

              {/* Email Form Inputs */}
              <form onSubmit={handleEmailAuthSubmit} className="flex flex-col gap-2.5 mt-1">
                {authMode === "register" && (
                  <input
                    type="text"
                    placeholder="Nama Lengkap"
                    value={authName}
                    onChange={(e) => setAuthName(e.target.value)}
                    className="w-full h-11 rounded-xl bg-white/5 border border-white/10 px-4 text-xs text-white placeholder-white/40 outline-none focus:border-[#1ed760] transition"
                  />
                )}
                <input
                  type="email"
                  placeholder="Alamat Email"
                  value={authEmail}
                  onChange={(e) => setAuthEmail(e.target.value)}
                  className="w-full h-11 rounded-xl bg-white/5 border border-white/10 px-4 text-xs text-white placeholder-white/40 outline-none focus:border-[#1ed760] transition"
                  required
                />
                <input
                  type="password"
                  placeholder="Kata Sandi (min. 6 karakter)"
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                  className="w-full h-11 rounded-xl bg-white/5 border border-white/10 px-4 text-xs text-white placeholder-white/40 outline-none focus:border-[#1ed760] transition"
                  required
                />
                <button
                  type="submit"
                  disabled={isAuthSubmitting}
                  className="w-full py-3 rounded-full bg-[#1ed760] hover:bg-[#1fdf64] active:scale-95 text-black font-extrabold text-xs transition shadow-[0_0_20px_rgba(30,215,96,0.3)] mt-1 cursor-pointer disabled:opacity-50"
                >
                  {isAuthSubmitting
                    ? "Memproses..."
                    : authMode === "register"
                    ? "Buat Akun Baru"
                    : "Masuk ke Akun"}
                </button>
              </form>
            </div>
          </div>

          {/* Bottom Footer Note */}
          <div className="w-full max-w-sm mx-auto text-center">
            <p className="text-[11px] text-[#666] leading-relaxed">
              Dengan masuk, preferensi playlist, lagu disukai, dan riwayat akan otomatis tersinkronisasi aman di cloud Brnsic.
            </p>
          </div>
        </div>
      ) : (
        <>
      {/* ====================================================================
          0. ADAPTIVE WEB DYNAMIC ISLAND (DESKTOP WEB BROWSER ONLY)
          ==================================================================== */}
      {!isInsideNativeApk &&
        !isInsideDesktopApp &&
        isDynamicIslandEnabled &&
        currentUser &&
        !isZoomed &&
        !isAuthModalOpen &&
        !isMobilePlayerOpen &&
        Boolean(currentTrack?.title) && (
          <WebDynamicIsland
            track={currentTrack}
            isPlaying={isPlaying}
            isLoading={isLoadingSong}
            isLiked={likedSongIds.includes(currentTrack.id)}
            position={islandPosition}
            playbackClock={playbackClock}
            duration={getActiveDuration()}
            fallbackIcon={BRNSIC_APP_ICON_B64}
            onTogglePlay={togglePlay}
            onPrev={playPrevSong}
            onNext={() => playNextSong(true)}
            onToggleLike={() => toggleLike(currentTrack.id)}
            onSeek={handleSeekSeconds}
            onOpenFullscreen={() => setIsZoomed(true)}
          />
        )}

      {/* ====================================================================
          1. TOP HEADER (DESKTOP & IPAD)
          ==================================================================== */}
      <header className="hidden md:flex h-14 items-center justify-between px-3 flex-shrink-0 z-40 bg-black">
        <div
          className={`flex items-center gap-3.5 flex-1 transition-[max-width] duration-300 ${
            !isInsideNativeApk && !isInsideDesktopApp && isDynamicIslandEnabled && islandPosition === "center"
              ? "max-w-[720px] xl:max-w-[430px] 2xl:max-w-[520px]"
              : "max-w-[720px]"
          }`}
        >
          {/* Brnsic Logo & Wordmark (Image 2 & 3 Clean Fix) */}
          <div
            onClick={() => {
              setCurrentView("home");
              setSearchQuery("");
            }}
            className="flex items-center gap-2 cursor-pointer hover:opacity-90 transition flex-shrink-0 pr-1"
            title="Brnsic Home"
          >
            <img
              src="/app-icon.png"
              alt="Brnsic Icon"
              onError={(e) => { (e.currentTarget as HTMLImageElement).src = BRNSIC_APP_ICON_B64; }}
              className="w-8 h-8 rounded-lg object-contain shadow-md"
            />
            <span className="font-black text-xl tracking-tight text-white select-none hidden sm:inline-block">
              Brnsic
            </span>
          </div>

          <button
            onClick={() => {
              setCurrentView("home");
              setSearchQuery("");
            }}
            className="w-10 h-10 rounded-full bg-[#1f1f1f] hover:bg-[#2a2a2a] hover:scale-105 transition flex items-center justify-center flex-shrink-0"
            title="Beranda"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
              <path d="M12.5 3.247a1 1 0 0 0-1 0L4 7.577V20h4.5v-6a1 1 0 0 1 1-1h5a1 1 0 0 1 1 1v6H20V7.577l-7.5-4.33z" />
            </svg>
          </button>

          {/* Instant Live Search Input (Spotify + YouTube Music Autocomplete & Voice Search) */}
          <div ref={desktopSearchBoxRef} className="flex-1 relative flex items-center">
            <svg
              className="absolute left-4 text-[#b3b3b3] pointer-events-none"
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <circle cx="11" cy="11" r="8"></circle>
              <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
            </svg>
            <input
              type="text"
              inputMode="search"
              autoComplete="off"
              autoCorrect="off"
              spellCheck="false"
              placeholder="Cari lagu, artis, album, atau potongan lirik..."
              value={searchQuery}
              onFocus={() => {
                if (currentView !== "search") setCurrentView("search");
                if (searchQuery.trim().length > 0) setIsSearchDropdownOpen(true);
              }}
              onChange={(e) => handleSearchInput(e.target.value)}
              onKeyDown={(e) => {
                const totalSuggest = liveSuggestQueries.length;
                if (e.key === "ArrowDown" && isSearchDropdownOpen && totalSuggest > 0) {
                  e.preventDefault();
                  setActiveSuggestIndex((prev) => (prev + 1) % totalSuggest);
                } else if (e.key === "ArrowUp" && isSearchDropdownOpen && totalSuggest > 0) {
                  e.preventDefault();
                  setActiveSuggestIndex((prev) => (prev <= 0 ? totalSuggest - 1 : prev - 1));
                } else if (e.key === "Escape") {
                  setIsSearchDropdownOpen(false);
                  setActiveSuggestIndex(-1);
                } else if (e.key === "Enter") {
                  e.preventDefault();
                  if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
                  const chosen =
                    activeSuggestIndex >= 0 && liveSuggestQueries[activeSuggestIndex]
                      ? liveSuggestQueries[activeSuggestIndex]
                      : searchQuery;
                  const cleanChosen = chosen.trim();
                  setIsSearchDropdownOpen(false);
                  setActiveSuggestIndex(-1);
                  if (cleanChosen) {
                    setSearchQuery(cleanChosen);
                    saveRecentSearch({ id: `q-${cleanChosen.toLowerCase()}`, type: "query", label: cleanChosen });
                    performSearch(cleanChosen);
                  }
                }
              }}
              className="w-full h-11 rounded-full bg-[#1f1f1f] hover:bg-[#2a2a2a] focus:bg-[#1f1f1f] border border-transparent focus:border-white pl-11 pr-20 text-sm text-white placeholder-[#b3b3b3] outline-none transition"
            />
            <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
              {searchQuery && (
                <button
                  type="button"
                  onClick={handleClearSearch}
                  className="text-[#b3b3b3] hover:text-white p-1.5 flex items-center justify-center transition cursor-pointer"
                  title="Hapus pencarian"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <line x1="18" y1="6" x2="6" y2="18"></line>
                    <line x1="6" y1="6" x2="18" y2="18"></line>
                  </svg>
                </button>
              )}
              {voiceSearchSupported && (
                <button
                  type="button"
                  onClick={startVoiceSearch}
                  className={`p-1.5 rounded-full flex items-center justify-center transition cursor-pointer ${
                    isVoiceListening
                      ? "bg-[#1ed760] text-black animate-pulse"
                      : "text-[#b3b3b3] hover:text-white hover:bg-white/10"
                  }`}
                  title={isVoiceListening ? "Hentikan pencarian suara" : "Cari dengan suara"}
                  aria-label="Cari dengan suara"
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
                    <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                    <line x1="12" y1="19" x2="12" y2="23" />
                    <line x1="8" y1="23" x2="16" y2="23" />
                  </svg>
                </button>
              )}
            </div>

            {/* Live YouTube Music + Spotify Autocomplete Dropdown */}
            {isSearchDropdownOpen &&
              searchQuery.trim().length > 0 &&
              (liveSuggestQueries.length > 0 || liveSuggestEntities.length > 0) && (
                <div className="absolute left-0 right-0 top-[48px] bg-[#121212] border border-white/15 rounded-2xl shadow-[0_20px_56px_rgba(0,0,0,0.92)] overflow-hidden z-[60] py-1.5">
                  {liveSuggestQueries.length > 0 && (
                    <div className="flex flex-col">
                      {liveSuggestQueries.slice(0, 5).map((sugg, idx) => (
                        <div
                          key={`${sugg}-${idx}`}
                          className={`flex items-center justify-between gap-2 px-3.5 py-2 text-xs transition cursor-pointer ${
                            activeSuggestIndex === idx ? "bg-white/15 text-white" : "text-white/85 hover:bg-white/10"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setSearchQuery(sugg);
                              setIsSearchDropdownOpen(false);
                              setActiveSuggestIndex(-1);
                              saveRecentSearch({ id: `q-${sugg.toLowerCase()}`, type: "query", label: sugg });
                              performSearch(sugg);
                            }}
                            className="flex items-center gap-2.5 flex-1 min-w-0 text-left cursor-pointer"
                          >
                            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className="text-white/45 flex-shrink-0">
                              <circle cx="11" cy="11" r="8" />
                              <line x1="21" y1="21" x2="16.65" y2="16.65" />
                            </svg>
                            <span className="truncate font-medium">{sugg}</span>
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSearchInput(sugg);
                            }}
                            title="Isi ke kotak pencarian"
                            className="p-1 text-white/40 hover:text-white transition cursor-pointer flex-shrink-0"
                          >
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
                              <line x1="17" y1="17" x2="7" y2="7" />
                              <polyline points="7 17 7 7 17 7" />
                            </svg>
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {liveSuggestEntities.length > 0 && (
                    <div className={liveSuggestQueries.length > 0 ? "border-t border-white/10 mt-1 pt-1" : ""}>
                      {liveSuggestEntities.slice(0, 4).map((ent, idx) =>
                        ent.type === "artist" ? (
                          <button
                            key={ent.id || idx}
                            type="button"
                            onClick={() => {
                              setSearchQuery(ent.name);
                              setIsSearchDropdownOpen(false);
                              saveRecentSearch({
                                id: `artist-${ent.id || ent.name}`,
                                type: "artist",
                                label: ent.name,
                                subtitle: "Artis",
                                cover: ent.avatar
                              });
                              performSearch(ent.name);
                            }}
                            className="w-full flex items-center gap-3 px-3.5 py-2 hover:bg-white/10 text-left transition cursor-pointer"
                          >
                            <img
                              src={ent.avatar || BRNSIC_APP_ICON_B64}
                              alt={ent.name}
                              onError={handleImgError}
                              className="w-8 h-8 rounded-full object-cover flex-shrink-0"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-bold text-white truncate">{ent.name}</div>
                              <div className="text-[10.5px] text-white/50">Artis</div>
                            </div>
                          </button>
                        ) : (
                          <button
                            key={ent.trackId || idx}
                            type="button"
                            onClick={() => {
                              setIsSearchDropdownOpen(false);
                              playSearchedSong(ent, 0);
                            }}
                            className="w-full flex items-center gap-3 px-3.5 py-2 hover:bg-white/10 text-left transition cursor-pointer group"
                          >
                            <img
                              src={ent.artworkUrl100 || BRNSIC_APP_ICON_B64}
                              alt={ent.trackName}
                              onError={handleImgError}
                              className="w-8 h-8 rounded-md object-cover flex-shrink-0"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-bold text-white group-hover:text-[#1ed760] truncate transition">
                                {ent.trackName}
                              </div>
                              <div className="text-[10.5px] text-white/55 truncate">
                                Lagu &bull; {ent.artistName}
                              </div>
                            </div>
                            <span className="w-6 h-6 rounded-full bg-[#1ed760]/15 text-[#1ed760] group-hover:bg-[#1ed760] group-hover:text-black flex items-center justify-center flex-shrink-0 transition">
                              <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor">
                                <path d="M8 5v14l11-7z" />
                              </svg>
                            </span>
                          </button>
                        )
                      )}
                    </div>
                  )}
                </div>
              )}
          </div>
        </div>

        <div className="flex items-center gap-3">
          {!isOnline && (
            <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/10 text-amber-400 border border-amber-500/20 text-xs font-semibold">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse"></span>
              <span>Mode Offline</span>
            </div>
          )}
          <button
            onClick={loadTrendingData}
            className="text-xs text-[#b3b3b3] hover:text-white px-2 py-1 rounded-full transition flex items-center gap-1"
            title="Chart Diperbarui Otomatis setiap 15 menit via ISR Background Job"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-[#1ed760]"></span>
            <span>Update: {lastChartUpdated}</span>
          </button>
          {!isInsideNativeApk && (
            <button
              onClick={handleInstallClick}
              className="w-9 h-9 rounded-full bg-[#1ed760] hover:bg-[#1fdf64] text-black transition flex items-center justify-center shadow-[0_0_15px_rgba(30,215,96,0.3)] hover:scale-105 active:scale-95 cursor-pointer flex-shrink-0"
              title="Download APK Resmi Brnsic (Android)"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                <polyline points="7 10 12 15 17 10"></polyline>
                <line x1="12" y1="15" x2="12" y2="3"></line>
              </svg>
            </button>
          )}
          <button
            onClick={() => setIsCreatePlaylistModalOpen(true)}
            className="bg-white text-black font-bold text-xs px-4 py-2 rounded-full hover:scale-105 transition flex items-center gap-1.5 shadow"
          >
            <span>+ Buat Playlist</span>
          </button>

          {/* Account Profile Button (Pure Black & White, perfectly matching download button size) */}
          {currentUser ? (
            <div className="relative">
              <button
                onClick={() => setIsProfileDropdownOpen(!isProfileDropdownOpen)}
                className="w-9 h-9 rounded-full bg-[#1ed760] text-black hover:bg-[#1fdf64] flex items-center justify-center transition active:scale-95 shadow cursor-pointer flex-shrink-0 overflow-hidden"
                title={`Profil: ${currentUser.name}`}
              >
                <ProfileAvatar user={currentUser} />
              </button>

              {isProfileDropdownOpen && (
                <div className="absolute right-0 top-12 w-48 bg-[#282828] rounded-md p-1 border border-white/10 shadow-2xl z-50 flex flex-col text-left animate-fadeIn">
                  <button
                    onClick={() => {
                      setIsProfileDropdownOpen(false);
                      setIsProfileModalOpen(true);
                    }}
                    className="w-full text-left px-3 py-2.5 rounded text-sm font-semibold text-white hover:bg-white/10 transition"
                  >
                    Profil
                  </button>
                  <div className="h-[1px] bg-white/10 my-1"></div>
                  <button
                    onClick={handleLogout}
                    className="w-full text-left px-3 py-2.5 rounded text-sm font-semibold text-white hover:bg-white/10 transition"
                  >
                    Keluar
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <button
                onClick={() => {
                  setAuthError(null);
                  setIsAuthModalOpen(true);
                }}
                className="flex items-center gap-2 text-xs font-bold text-white bg-white/10 hover:bg-white/20 border border-white/15 px-3.5 py-1.5 rounded-full hover:scale-105 active:scale-95 transition shadow"
                title="Masuk via Google untuk simpan preferensi di Supabase cloud"
              >
                <svg className="w-3.5 h-3.5 flex-shrink-0" viewBox="0 0 24 24">
                  <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                  <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                  <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                  <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                </svg>
                <span>Login</span>
              </button>
            </div>
          )}
        </div>
      </header>

      {/* ====================================================================
          2. MAIN WORKSPACE (SEAMLESS PITCH BLACK)
          ==================================================================== */}
      <div className={`flex-1 grid grid-cols-1 md:grid-cols-[240px_1fr] lg:grid-cols-[280px_1fr_340px] gap-2 overflow-hidden relative px-0 md:px-0 ${isZoomed ? "" : "z-10"}`}>
        
        {/* --- LEFT SIDEBAR (IPAD & DESKTOP) --- */}
        <aside className="hidden md:flex bg-black border border-white/10 rounded-lg p-3 flex-col overflow-hidden">
          <div className="flex items-center justify-between mb-3 px-1">
            <span className="text-[#b3b3b3] hover:text-white font-bold text-sm transition flex items-center gap-2.5">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
                <path d="M3 22a1 1 0 0 1-1-1V3a1 1 0 0 1 2 0v18a1 1 0 0 1-1 1zM15.5 2.134A1 1 0 0 0 14 3v18a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1V3a1 1 0 0 0-1.5-.866zM20 20h-4V4h4v16zm-10.5.134A1 1 0 0 0 8 19V5a1 1 0 0 0-1-1H3a1 1 0 0 0-1 1v14a1 1 0 0 0 1.5.866zM7 18H3V6h4v12z" />
              </svg>
              Koleksi Kamu
            </span>
            <button
              onClick={() => setIsCreatePlaylistModalOpen(true)}
              className="w-7 h-7 rounded-full hover:bg-white/10 flex items-center justify-center text-white/70 hover:text-white transition"
              title="Buat Playlist Baru"
            >
              +
            </button>
          </div>

          <div className="flex flex-col gap-1 overflow-y-auto no-scrollbar flex-1">
            {/* Liked Songs Entry */}
            <div
              onClick={() => setCurrentView("liked")}
              className={`flex items-center gap-3 p-2 rounded-xl cursor-pointer transition ${
                currentView === "liked" ? "bg-[#282828]" : "hover:bg-[#1a1a1a]"
              }`}
            >
              <div className="w-11 h-11 rounded-lg bg-gradient-to-br from-[#1ed760] via-[#0f8b3c] to-[#053617] flex items-center justify-center text-black font-black text-xs flex-shrink-0 shadow-md">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M12 21.35 l -1.45 -1.32 C 5.4 15.36 2 12.28 2 8.5 C 2 5.42 4.42 3 7.5 3 c 1.74 0 3.41 0.81 4.5 2.09 C 13.09 3.81 14.76 3 16.5 3 C 19.58 3 22 5.42 22 8.5 c 0 3.78 -3.4 6.86 -8.55 11.54 L 12 21.35 Z" />
                </svg>
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold text-white truncate">Lagu yang Disukai</div>
                <div className="text-xs text-[#b3b3b3]">{likedSongIds.length} lagu • Favorit</div>
              </div>
            </div>

            {/* Disliked / Hidden Songs Entry */}
            <div
              onClick={() => setCurrentView("disliked")}
              className={`flex items-center gap-3 p-2 rounded-xl cursor-pointer transition ${
                currentView === "disliked" ? "bg-[#282828]" : "hover:bg-[#1a1a1a]"
              }`}
            >
              <div className="w-11 h-11 rounded-lg bg-[#161618] border border-white/10 flex items-center justify-center text-white/75 flex-shrink-0">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
                  <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
                  <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" />
                  <line x1="1" y1="1" x2="23" y2="23" />
                </svg>
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold text-white truncate">Lagu Disembunyikan</div>
                <div className="text-xs text-[#b3b3b3]">{dislikedTracks.length} lagu • Tidak Disukai</div>
              </div>
            </div>

            {/* Friends & Playlist Exchange Entry */}
            <div
              onClick={() => {
                setFriendsTab(
                  receivedShares.some((s) => s.status === "pending") && incomingFriendRequests.length === 0
                    ? "inbox"
                    : "friends"
                );
                setIsFriendsModalOpen(true);
                loadFriendsAndShares();
              }}
              className="flex items-center gap-3 p-2 rounded-xl cursor-pointer transition hover:bg-[#1a1a1a]"
            >
              <div className="w-11 h-11 rounded-lg bg-[#161618] border border-white/10 flex items-center justify-center text-[#1ed760] flex-shrink-0 relative">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                  <circle cx="9" cy="7" r="4" />
                  <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
                  <path d="M16 3.13a4 4 0 0 1 0 7.75" />
                </svg>
                {(incomingFriendRequests.length > 0 || receivedShares.some((s) => s.status === "pending")) && (
                  <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-[#1ed760] border-2 border-black" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold text-white truncate">Teman &amp; Tukar Playlist</div>
                <div className="text-xs text-[#b3b3b3]">
                  {friendsList.length} teman • {receivedShares.filter((s) => s.status === "pending").length} kiriman
                </div>
              </div>
            </div>

            <div className="h-[1px] bg-white/10 my-1"></div>

            {/* User Custom Playlists */}
            {userPlaylists.map((pl) => (
              <div
                key={pl.id}
                onClick={() => {
                  setActiveCustomPlaylist(pl);
                  setCurrentView("custom-playlist");
                }}
                className={`flex items-center gap-3 p-2 rounded-xl cursor-pointer transition ${
                  currentView === "custom-playlist" && activeCustomPlaylist?.id === pl.id
                    ? "bg-[#282828]"
                    : "hover:bg-[#1a1a1a]"
                }`}
              >
                <div className="w-11 h-11 rounded-lg bg-gradient-to-br from-[#1ed760] to-[#004724] flex items-center justify-center text-black font-black text-xs flex-shrink-0">
                  {pl.cover ? (
                    <img src={pl.cover} alt="cover" className="w-full h-full object-cover rounded-lg" />
                  ) : (
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 14.5v-9l6 4.5-6 4.5z" />
                    </svg>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold text-white truncate">{pl.name}</div>
                  <div className="text-xs text-[#b3b3b3]">{pl.songs.length} lagu • Playlist Kamu</div>
                </div>
              </div>
            ))}
          </div>
        </aside>

        {/* --- CENTER MAIN CONTENT --- */}
        <main className={`bg-black md:bg-black md:rounded-lg overflow-y-auto custom-scrollbar flex flex-col relative pb-40 md:pb-6 overflow-x-hidden ${isZoomed ? "brnsic-cinema-host" : ""}`}>
          
          {/* MOBILE HEADER (BRNSIC MOBILE BRANDING) */}
          <div className="md:hidden flex flex-col gap-3 p-4 sticky top-0 z-30 bg-black border-0">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 flex-shrink-0">
                <img
                  src="/app-icon.png"
                  alt="Brnsic"
                  onError={(e) => { (e.currentTarget as HTMLImageElement).src = BRNSIC_APP_ICON_B64; }}
                  className="w-8 h-8 rounded-lg object-contain shadow flex-shrink-0"
                />
                <span className="font-black text-lg text-white whitespace-nowrap">Brnsic</span>
                {!isOnline && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-400 border border-amber-500/20">
                    Offline
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                {!isInsideNativeApk && (
                  <button
                    onClick={handleInstallClick}
                    className="w-8 h-8 rounded-full bg-[#1ed760] text-black hover:bg-[#1fdf64] shadow-[0_0_15px_rgba(30,215,96,0.4)] hover:scale-105 active:scale-95 transition flex items-center justify-center cursor-pointer flex-shrink-0"
                    title="Download APK Android"
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                      <polyline points="7 10 12 15 17 10"></polyline>
                      <line x1="12" y1="15" x2="12" y2="3"></line>
                    </svg>
                  </button>
                )}
                {currentUser ? (
                  <button
                    onClick={() => setIsProfileModalOpen(true)}
                    className="w-8 h-8 rounded-full bg-[#1ed760] text-black hover:bg-[#1fdf64] flex items-center justify-center transition active:scale-95 shadow cursor-pointer flex-shrink-0 overflow-hidden"
                    title={currentUser.name}
                  >
                    <ProfileAvatar user={currentUser} />
                  </button>
                ) : (
                  <button
                    onClick={() => {
                      setAuthError(null);
                      setIsAuthModalOpen(true);
                    }}
                    className="flex items-center gap-1.5 text-[11px] font-black bg-white text-black px-2.5 py-1 rounded-full shadow active:scale-95 transition"
                  >
                    <svg className="w-3 h-3 flex-shrink-0" viewBox="0 0 24 24">
                      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                    </svg>
                    <span>Login</span>
                  </button>
                )}
              </div>
            </div>

            {/* Mobile Filter Chips: HANYA DI BERANDA (HOME) */}
            {currentView === "home" && (
              <div
                className="flex items-center gap-2 w-full max-w-full overflow-x-auto no-scrollbar py-1 touch-pan-x flex-nowrap overscroll-x-contain select-none"
                style={{ WebkitOverflowScrolling: "touch" }}
              >
                <button
                  onClick={() => {
                    setHomeFilter((prev) => (prev === "most-played" ? "all" : "most-played"));
                    setSelectedMood("all");
                  }}
                  className={`px-4 py-1.5 rounded-full text-xs font-bold whitespace-nowrap flex-shrink-0 transition cursor-pointer ${
                    homeFilter === "most-played"
                      ? "bg-white text-black shadow-md"
                      : "bg-black border border-white/20 text-white/90 hover:text-white hover:border-white/40"
                  }`}
                >
                  Sering Diputar
                </button>
                <button
                  onClick={() => {
                    setHomeFilter((prev) => (prev === "viral" ? "all" : "viral"));
                    setSelectedMood("all");
                  }}
                  className={`px-4 py-1.5 rounded-full text-xs font-bold whitespace-nowrap flex-shrink-0 transition cursor-pointer ${
                    homeFilter === "viral"
                      ? "bg-white text-black shadow-md"
                      : "bg-black border border-white/20 text-white/90 hover:text-white hover:border-white/40"
                  }`}
                >
                  Viral
                </button>
              </div>
            )}
          </div>

          {cinema}


          {/* VIEW: DEDICATED ALBUM VIEW (ROUNDED ROWS FIX) */}
          {currentView === "album" && albumData && (
            <div>
              <div className="p-6 sm:p-8 bg-gradient-to-b from-black via-black to-black md:to-black flex flex-col sm:flex-row items-center sm:items-end gap-6 min-h-[260px]">
                <img
                  src={albumData.album?.cover}
                  alt="album cover"
                  onError={handleImgError}
                  className="w-44 h-44 sm:w-52 sm:h-52 rounded-2xl shadow-2xl object-cover flex-shrink-0"
                />
                <div className="min-w-0 flex-1 text-center sm:text-left">
                  <span className="text-xs font-bold uppercase tracking-wider text-white/80">
                    Album Resmi
                  </span>
                  <h1 className="text-3xl sm:text-5xl font-black text-white my-2 tracking-tight">
                    {albumData.album?.title}
                  </h1>
                  <p className="text-sm font-semibold text-white/90">
                    {albumData.album?.artist} • {albumData.album?.releaseDate} • {albumData.tracks?.length} lagu
                  </p>
                  <p className="text-xs text-[#b3b3b3] mt-1">{albumData.album?.genre} • Brnsic Audio</p>
                </div>
              </div>

              {/* Action Bar */}
              <div className="px-6 py-4 flex flex-wrap items-center gap-4">
                <button
                  onClick={() => playAlbumFull(albumData.album, albumData.tracks, false)}
                  className="px-6 py-3.5 rounded-full bg-[#1ed760] text-black font-extrabold text-sm flex items-center gap-2.5 hover:scale-105 active:scale-95 transition shadow-xl cursor-pointer"
                  title="Putar Album Ini"
                >
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M8 5v14l11-7z" />
                  </svg>
                  <span>Putar Album Ini</span>
                </button>

                {/* Acak Album Button */}
                <button
                  onClick={() => handleShufflePlayPlaylist(albumData.tracks)}
                  className="px-5 py-3.5 rounded-full bg-white/10 hover:bg-white/20 text-[#1ed760] hover:text-white font-extrabold text-sm flex items-center gap-2 border border-white/15 hover:scale-105 active:scale-95 transition shadow-xl cursor-pointer"
                  title="Acak Lagu di Album Ini (Shuffle Play)"
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <polyline points="16 3 21 3 21 8"></polyline>
                    <line x1="4" y1="20" x2="21" y2="3"></line>
                    <polyline points="21 16 21 21 16 21"></polyline>
                    <line x1="15" y1="15" x2="21" y2="21"></line>
                    <line x1="4" y1="4" x2="9" y2="9"></line>
                  </svg>
                  <span>Acak Album</span>
                </button>

                <button
                  onClick={() => {
                    const nextLoop = !isAlbumLoopMode;
                    setIsAlbumLoopMode(nextLoop);
                    setRepeatMode(nextLoop ? "all" : "off");
                  }}
                  className={`px-4 py-2 rounded-full text-xs font-bold transition border flex items-center gap-2 ${
                    isAlbumLoopMode
                      ? "bg-[#1ed760]/20 text-[#1ed760] border-[#1ed760]"
                      : "bg-white/5 text-white/70 border-white/10 hover:text-white"
                  }`}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <polyline points="17 1 21 5 17 9"></polyline>
                    <path d="M3 11V9a4 4 0 0 1 4-4h14"></path>
                    <polyline points="7 23 3 19 7 15"></polyline>
                    <path d="M21 13v2a4 4 0 0 1-4 4H3"></path>
                  </svg>
                  <span>{isAlbumLoopMode ? "Mode Loop: Aktif (Berulang)" : "Mode Loop: Mati (Lanjut Lagu Lain)"}</span>
                </button>

                <button
                  onClick={() => setCurrentView("home")}
                  className="text-xs font-bold text-[#b3b3b3] hover:text-white flex items-center gap-1.5 transition ml-auto"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <polyline points="15 18 9 12 15 6"></polyline>
                  </svg>
                  <span>Kembali</span>
                </button>
              </div>

              {/* Tracklist - ROUNDED ROWS (USER IMAGE 1 REQUEST FIX) */}
              <div className="px-6 pb-6 flex flex-col gap-1">
                {albumData.tracks?.map((track: any, i: number) => {
                  const isCurrent = track.title === currentTrack.title;
                  return (
                    <div
                      key={track.id || i}
                      onClick={() => handlePlayFromList(track, albumData.tracks, i, isAlbumLoopMode)}
                      className={`grid grid-cols-[36px_1fr_auto_50px] sm:grid-cols-[40px_1fr_160px_auto_60px] items-center gap-3 px-3.5 py-2.5 rounded-xl cursor-pointer transition group ${
                        isCurrent
                          ? "bg-white/15 text-white shadow-sm"
                          : "hover:bg-white/10 text-[#b3b3b3] hover:text-white"
                      }`}
                    >
                      <div className="font-semibold text-xs text-center">
                        {isCurrent && isPlaying ? (
                          <div className="flex items-end justify-center gap-0.5 h-3">
                            <span className="w-0.5 bg-[#1ed760] bar-1 rounded-full"></span>
                            <span className="w-0.5 bg-[#1ed760] bar-2 rounded-full"></span>
                            <span className="w-0.5 bg-[#1ed760] bar-3 rounded-full"></span>
                          </div>
                        ) : (
                          <span>{track.trackNumber || i + 1}</span>
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div
                          className={`font-semibold text-sm truncate ${
                            isCurrent ? "text-[#1ed760]" : "text-white group-hover:text-[#1ed760]"
                          }`}
                        >
                          {track.title}
                        </div>
                        <div className="text-xs text-[#b3b3b3] sm:hidden truncate">{track.artist}</div>
                      </div>

                      <div className="hidden sm:block text-xs truncate text-[#b3b3b3]">{track.artist}</div>

                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            addToQueueEnd(track);
                          }}
                          className="hidden sm:inline-flex text-[11px] px-2 py-0.5 rounded-full bg-white/10 hover:bg-[#1ed760] hover:text-black text-white font-medium transition cursor-pointer"
                          title="Tambahkan ke antrean"
                        >
                          + Antrean
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setSongActionMenu({ song: track });
                          }}
                          className="p-1.5 text-white/50 hover:text-white hover:bg-white/10 rounded-full transition cursor-pointer"
                          title="Opsi lagu"
                        >
                          <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
                            <circle cx="5" cy="12" r="2" />
                            <circle cx="12" cy="12" r="2" />
                            <circle cx="19" cy="12" r="2" />
                          </svg>
                        </button>
                      </div>

                      <div className="text-right text-xs font-medium text-[#b3b3b3]">
                        {formatTime(track.duration)}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* VIEW: USER CUSTOM PLAYLIST (ROUNDED ROWS FIX) */}
          {currentView === "custom-playlist" && activeCustomPlaylist && (
            <div>
              <div className="p-6 sm:p-8 bg-gradient-to-b from-[#148a08] to-black md:to-black flex flex-col sm:flex-row items-center sm:items-end gap-6 min-h-[260px]">
                <div className="w-44 h-44 sm:w-52 sm:h-52 rounded-2xl shadow-2xl bg-gradient-to-br from-[#1ed760] to-[#004724] flex items-center justify-center text-white flex-shrink-0">
                  {activeCustomPlaylist.cover ? (
                    <img src={activeCustomPlaylist.cover} alt="cover" className="w-full h-full object-cover rounded-2xl" />
                  ) : (
                    <span className="text-5xl font-black">B</span>
                  )}
                </div>
                <div className="min-w-0 flex-1 text-center sm:text-left">
                  <span className="text-xs font-bold uppercase tracking-wider text-white/80">
                    Playlist
                  </span>
                  <h1 className="text-3xl sm:text-5xl font-black text-white my-2 tracking-tight">
                    {activeCustomPlaylist.name}
                  </h1>
                  <p className="text-sm text-white/80">
                    Dibuat oleh {activeCustomPlaylist.creator?.name || "Kamu"} • {activeCustomPlaylist.songs.length} lagu
                  </p>
                  {currentUser && userPlaylists.some((playlist) => playlist.id === activeCustomPlaylist.id) && (
                    <PhotoUploadButton
                      key={activeCustomPlaylist.id}
                      label={activeCustomPlaylist.cover ? "Ganti sampul playlist" : "Tambah sampul playlist"}
                      onUpload={(photo) => uploadPhoto(photo, activeCustomPlaylist.id)}
                    />
                  )}
                </div>
              </div>

              {/* Action Bar */}
              <div className="px-6 py-4 flex items-center gap-3.5 flex-wrap">
                <button
                  onClick={() => {
                    if (activeCustomPlaylist.songs.length > 0) {
                      handlePlayFromList(activeCustomPlaylist.songs[0], activeCustomPlaylist.songs, 0);
                    }
                  }}
                  disabled={activeCustomPlaylist.songs.length === 0}
                  className="w-14 h-14 rounded-full bg-[#1ed760] text-black flex items-center justify-center hover:scale-105 active:scale-95 transition shadow-xl disabled:opacity-40 cursor-pointer"
                  title="Putar Berurutan"
                >
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M8 5v14l11-7z" />
                  </svg>
                </button>

                {/* Button Acak Lagu di Playlist (Shuffle Play) */}
                <button
                  onClick={() => handleShufflePlayPlaylist(activeCustomPlaylist.songs)}
                  disabled={activeCustomPlaylist.songs.length === 0}
                  className="w-14 h-14 rounded-full bg-white/10 hover:bg-white/20 text-[#1ed760] hover:text-white flex items-center justify-center hover:scale-105 active:scale-95 transition shadow-xl border border-white/15 disabled:opacity-40 cursor-pointer"
                  title="Acak Lagu di Playlist (Shuffle Play)"
                >
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <polyline points="16 3 21 3 21 8"></polyline>
                    <line x1="4" y1="20" x2="21" y2="3"></line>
                    <polyline points="21 16 21 21 16 21"></polyline>
                    <line x1="15" y1="15" x2="21" y2="21"></line>
                    <line x1="4" y1="4" x2="9" y2="9"></line>
                  </svg>
                </button>

                {/* Bagikan Playlist Button */}
                <button
                  onClick={handleSharePlaylist}
                  className="text-xs font-bold text-white hover:bg-white/20 px-4 py-2.5 rounded-full bg-white/10 border border-white/15 flex items-center gap-2 transition cursor-pointer hover:scale-105 active:scale-95"
                  title="Bagikan Tautan Playlist"
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <circle cx="18" cy="5" r="3" />
                    <circle cx="6" cy="12" r="3" />
                    <circle cx="18" cy="19" r="3" />
                    <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
                    <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
                  </svg>
                  <span>Bagikan</span>
                </button>

                {/* If user is NOT the owner of this playlist, show "Simpan ke Koleksi Saya" */}
                {!userPlaylists.some((p) => p.id === activeCustomPlaylist.id) ? (
                  <button
                    onClick={handleSaveSharedPlaylist}
                    className="text-xs font-bold text-black bg-[#1ed760] hover:bg-[#1fdf64] px-4 py-2.5 rounded-full transition flex items-center gap-1.5 shadow cursor-pointer hover:scale-105 active:scale-95"
                  >
                    <span>+ Simpan ke Koleksi Saya</span>
                  </button>
                ) : (
                  <button
                    onClick={() => handleDeletePlaylist(activeCustomPlaylist.id)}
                    className="text-xs font-bold text-red-400 hover:text-red-300 px-3.5 py-2 rounded-full bg-red-500/10 hover:bg-red-500/20 transition cursor-pointer"
                  >
                    Hapus Playlist
                  </button>
                )}

                {activeCustomPlaylist.songs.length > 0 && (
                  <button
                    onClick={() => {
                      setSharePlaylistTarget(activeCustomPlaylist);
                      setFriendsTab("friends");
                      setIsFriendsModalOpen(true);
                      loadFriendsAndShares();
                    }}
                    className="text-xs font-bold text-[#1ed760] hover:text-white px-3.5 py-2 rounded-full bg-[#1ed760]/15 hover:bg-[#1ed760]/25 transition cursor-pointer flex items-center gap-1.5"
                  >
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                      <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                      <circle cx="9" cy="7" r="4" />
                      <line x1="19" y1="8" x2="19" y2="14" />
                      <line x1="22" y1="11" x2="16" y2="11" />
                    </svg>
                    <span>Kirim ke Teman</span>
                  </button>
                )}

                <button
                  onClick={() => setCurrentView("home")}
                  className="text-xs font-bold text-[#b3b3b3] hover:text-white flex items-center gap-1.5 transition ml-auto cursor-pointer"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <polyline points="15 18 9 12 15 6"></polyline>
                  </svg>
                  <span>Kembali</span>
                </button>
              </div>

              {/* Track List */}
              <div className="px-6 pb-6 flex flex-col gap-1">
                {activeCustomPlaylist.songs.length === 0 ? (
                  <div className="text-center py-16 text-[#b3b3b3]">
                    <p className="text-base font-bold text-white mb-1">Playlist ini masih kosong</p>
                    <p className="text-xs max-w-sm mx-auto">
                      Cari lagu apa saja atau pilih dari chart lalu klik &quot;+ Playlist&quot; untuk menambahkan lagu favoritmu ke sini.
                    </p>
                  </div>
                ) : (
                  activeCustomPlaylist.songs.map((track: any, i: number) => {
                    const isCurrent = track.title === currentTrack.title;
                    return (
                      <div
                        key={track.id || i}
                        onClick={() => handlePlayFromList(track, activeCustomPlaylist.songs, i)}
                        className={`grid grid-cols-[36px_1fr_auto_40px_50px] sm:grid-cols-[40px_1fr_160px_auto_60px] items-center gap-3 px-3.5 py-2.5 rounded-xl cursor-pointer transition group ${
                          isCurrent
                            ? "bg-white/15 text-white shadow-sm"
                            : "hover:bg-white/10 text-[#b3b3b3] hover:text-white"
                        }`}
                      >
                        <div className="font-semibold text-xs text-center">{i + 1}</div>
                        <div className="flex items-center gap-3 min-w-0">
                          <img
                            src={track.cover}
                            alt="thumb"
                            onError={handleImgError}
                            className="w-10 h-10 rounded-lg object-cover flex-shrink-0"
                          />
                          <div className="min-w-0">
                            <div
                              className={`font-semibold text-sm truncate ${
                                isCurrent ? "text-[#1ed760]" : "text-white group-hover:text-[#1ed760]"
                              }`}
                            >
                              {track.title}
                            </div>
                            <div className="text-xs text-[#b3b3b3] truncate">{track.artist}</div>
                          </div>
                        </div>

                        <div className="hidden sm:block text-xs truncate text-[#b3b3b3]">{track.album}</div>

                        <div className="flex items-center justify-end gap-1">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setSongActionMenu({
                                song: track,
                                playlistId: activeCustomPlaylist.id
                              });
                            }}
                            className="p-1.5 text-white/50 hover:text-white hover:bg-white/10 rounded-full transition cursor-pointer"
                            title="Opsi lagu"
                          >
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
                              <circle cx="5" cy="12" r="2" />
                              <circle cx="12" cy="12" r="2" />
                              <circle cx="19" cy="12" r="2" />
                            </svg>
                          </button>
                        </div>

                        <div className="text-right text-xs font-medium text-[#b3b3b3]">
                          {formatTime(track.duration)}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* VIEW: LIKED SONGS (LAGU YANG DISUKAI) */}
          {currentView === "liked" && (
            <div>
              <div className="p-6 sm:p-8 bg-gradient-to-b from-[#1ed760]/30 to-black md:to-black flex flex-col sm:flex-row items-center sm:items-end gap-6 min-h-[260px] relative overflow-hidden">
                <div className="absolute top-0 right-0 w-96 h-96 bg-[#1ed760]/10 rounded-full blur-3xl pointer-events-none"></div>
                <div className="w-40 h-40 sm:w-48 sm:h-48 rounded-2xl shadow-2xl bg-gradient-to-br from-[#1ed760] via-[#0f8b3c] to-[#053617] flex items-center justify-center text-black flex-shrink-0 relative z-10 shadow-[0_15px_40px_rgba(30,215,96,0.3)]">
                  <svg width="68" height="68" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M12 21.35 l -1.45 -1.32 C 5.4 15.36 2 12.28 2 8.5 C 2 5.42 4.42 3 7.5 3 c 1.74 0 3.41 0.81 4.5 2.09 C 13.09 3.81 14.76 3 16.5 3 C 19.58 3 22 5.42 22 8.5 c 0 3.78 -3.4 6.86 -8.55 11.54 L 12 21.35 Z" />
                  </svg>
                </div>
                <div className="min-w-0 flex-1 text-center sm:text-left relative z-10">
                  <span className="text-xs font-bold uppercase tracking-wider text-white/80">
                    Playlist Favorit
                  </span>
                  <h1 className="text-3xl sm:text-5xl font-black text-white my-2 tracking-tight">
                    Lagu yang Disukai
                  </h1>
                  <p className="text-sm text-white/80">
                    {currentUser ? currentUser.name : "Koleksi Pribadi"} • {likedSongIds.length} lagu
                  </p>
                </div>
              </div>

              {/* Action Bar */}
              <div className="px-6 py-4 flex items-center gap-3.5 flex-wrap">
                {(() => {
                  const allLikedPool = [
                    currentTrack,
                    ...activeQueue,
                    ...relatedQueue,
                    ...topArtistShelfTracks,
                    ...mostPlayedIndonesia,
                    ...indonesiaTop50,
                    ...viralIndonesia,
                    ...globalTrending
                  ];
                  const seen = new Set<string>();
                  const likedList = allLikedPool.filter((s) => {
                    const songId = s.id || s.trackId;
                    if (songId && likedSongIds.includes(songId) && !seen.has(songId)) {
                      seen.add(songId);
                      return true;
                    }
                    return false;
                  });
                  return (
                    <>
                      <button
                        onClick={() => {
                          if (likedList.length > 0) {
                            handlePlayFromList(likedList[0], likedList, 0);
                          }
                        }}
                        disabled={likedList.length === 0}
                        className="w-14 h-14 rounded-full bg-[#1ed760] text-black flex items-center justify-center hover:scale-105 active:scale-95 transition shadow-xl cursor-pointer disabled:opacity-40"
                        title="Putar Lagu yang Disukai"
                      >
                        <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
                          <path d="M8 5v14l11-7z" />
                        </svg>
                      </button>

                      {/* Button Acak Lagu yang Disukai */}
                      <button
                        onClick={() => handleShufflePlayPlaylist(likedList)}
                        disabled={likedList.length === 0}
                        className="w-14 h-14 rounded-full bg-white/10 hover:bg-white/20 text-[#1ed760] hover:text-white flex items-center justify-center hover:scale-105 active:scale-95 transition shadow-xl border border-white/15 disabled:opacity-40 cursor-pointer"
                        title="Acak Lagu yang Disukai (Shuffle Play)"
                      >
                        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                          <polyline points="16 3 21 3 21 8"></polyline>
                          <line x1="4" y1="20" x2="21" y2="3"></line>
                          <polyline points="21 16 21 21 16 21"></polyline>
                          <line x1="15" y1="15" x2="21" y2="21"></line>
                          <line x1="4" y1="4" x2="9" y2="9"></line>
                        </svg>
                      </button>
                    </>
                  );
                })()}

                <button
                  onClick={() => setCurrentView("home")}
                  className="text-xs font-bold text-[#b3b3b3] hover:text-white flex items-center gap-1.5 transition ml-auto"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <polyline points="15 18 9 12 15 6"></polyline>
                  </svg>
                  <span>Kembali</span>
                </button>
              </div>

              {/* Liked Tracks List */}
              <div className="px-6 pb-28 flex flex-col gap-1">
                {(() => {
                  const allLikedPool = [
                    currentTrack,
                    ...activeQueue,
                    ...relatedQueue,
                    ...topArtistShelfTracks,
                    ...mostPlayedIndonesia,
                    ...indonesiaTop50,
                    ...viralIndonesia,
                    ...globalTrending
                  ];
                  const seen = new Set<string>();
                  const likedList = allLikedPool.filter((s) => {
                    const songId = s.id || s.trackId;
                    if (songId && likedSongIds.includes(songId) && !seen.has(songId)) {
                      seen.add(songId);
                      return true;
                    }
                    return false;
                  });

                  if (likedList.length === 0) {
                    return (
                      <div className="text-center py-20 text-[#b3b3b3]">
                        <div className="w-16 h-16 rounded-full bg-white/5 border border-white/10 flex items-center justify-center mx-auto mb-4 text-[#1ed760]">
                          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <path d="M12 21.35 l -1.45 -1.32 C 5.4 15.36 2 12.28 2 8.5 C 2 5.42 4.42 3 7.5 3 c 1.74 0 3.41 0.81 4.5 2.09 C 13.09 3.81 14.76 3 16.5 3 C 19.58 3 22 5.42 22 8.5 c 0 3.78 -3.4 6.86 -8.55 11.54 L 12 21.35 Z" />
                          </svg>
                        </div>
                        <p className="text-base font-bold text-white mb-1">Belum ada lagu yang kamu sukai</p>
                        <p className="text-xs max-w-sm mx-auto">
                          Klik ikon hati pada lagu apa saja saat mendengarkan untuk menyimpannya ke koleksi favoritmu di sini.
                        </p>
                      </div>
                    );
                  }

                  return likedList.map((t: any, i: number) => {
                    const isCur = currentTrack?.id === t.id;
                    return (
                      <div
                        key={t.id || i}
                        onClick={() => handlePlayFromList(t, likedList, i)}
                        className={`group px-3 py-2.5 rounded-xl flex items-center justify-between cursor-pointer transition ${
                          isCur ? "bg-white/10 text-[#1ed760]" : "hover:bg-white/5 text-white"
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <span className="text-xs text-[#b3b3b3] w-5 text-right font-semibold">
                            {i + 1}
                          </span>
                          <img
                            src={t.cover}
                            alt={t.title}
                            onError={handleImgError}
                            className="w-10 h-10 rounded-lg object-cover flex-shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <div className={`text-xs sm:text-sm font-bold truncate ${isCur ? "text-[#1ed760]" : "text-white"}`}>
                              {t.title}
                            </div>
                            <div className="text-[11px] text-[#b3b3b3] truncate">
                              {t.artist}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 flex-shrink-0">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setSongActionMenu({ song: t });
                            }}
                            className="p-1.5 text-white/50 hover:text-white hover:bg-white/10 rounded-full transition cursor-pointer"
                            title="Opsi lagu"
                          >
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
                              <circle cx="5" cy="12" r="2" />
                              <circle cx="12" cy="12" r="2" />
                              <circle cx="19" cy="12" r="2" />
                            </svg>
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleLike(t.id);
                            }}
                            className="p-1.5 text-[#1ed760] hover:scale-110 transition cursor-pointer"
                            title="Hapus dari Lagu Disukai"
                          >
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                              <path d="M12 21.35 l -1.45 -1.32 C 5.4 15.36 2 12.28 2 8.5 C 2 5.42 4.42 3 7.5 3 c 1.74 0 3.41 0.81 4.5 2.09 C 13.09 3.81 14.76 3 16.5 3 C 19.58 3 22 5.42 22 8.5 c 0 3.78 -3.4 6.86 -8.55 11.54 L 12 21.35 Z" />
                            </svg>
                          </button>
                          <span className="text-xs text-[#b3b3b3] ml-1 hidden sm:inline">
                            {formatTime(t.duration)}
                          </span>
                        </div>
                      </div>
                    );
                  });
                })()}
              </div>
            </div>
          )}

          {/* VIEW: DISLIKED / HIDDEN SONGS (LAGU YANG DISEMBUNYIKAN) */}
          {currentView === "disliked" && (
            <div>
              <div className="p-6 sm:p-8 bg-gradient-to-b from-white/[0.06] to-black md:to-black flex flex-col sm:flex-row items-center sm:items-end gap-6 min-h-[260px] relative overflow-hidden">
                <div className="w-40 h-40 sm:w-48 sm:h-48 rounded-2xl bg-[#141416] border border-white/10 shadow-2xl flex items-center justify-center text-white/80 flex-shrink-0 relative z-10">
                  <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
                    <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
                    <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" />
                    <line x1="1" y1="1" x2="23" y2="23" />
                  </svg>
                </div>
                <div className="min-w-0 flex-1 text-center sm:text-left relative z-10">
                  <span className="text-xs font-bold uppercase tracking-wider text-white/80">
                    Filter & Privasi
                  </span>
                  <h1 className="text-3xl sm:text-5xl font-black text-white my-2 tracking-tight">
                    Lagu yang Disembunyikan
                  </h1>
                  <p className="text-sm text-white/80">
                    {dislikedTracks.length} lagu • Brnsic menyembunyikan lagu-lagu ini agar tidak pernah diputar otomatis di rekomendasi, radio, atau autoplay
                  </p>
                </div>
              </div>

              {/* Action Bar */}
              <div className="px-6 py-4 flex items-center justify-between">
                <div className="text-xs text-[#b3b3b3]">
                  Klik tombol <strong>Pulihkan</strong> pada lagu untuk membatalkan sembunyikan.
                </div>
                <button
                  onClick={() => setCurrentView("home")}
                  className="text-xs font-bold text-[#b3b3b3] hover:text-white flex items-center gap-1.5 transition ml-auto"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <polyline points="15 18 9 12 15 6"></polyline>
                  </svg>
                  <span>Kembali</span>
                </button>
              </div>

              {/* Disliked Tracks List */}
              <div className="px-6 pb-28 flex flex-col gap-1">
                {dislikedTracks.length === 0 ? (
                  <div className="text-center py-20 text-[#b3b3b3]">
                    <div className="w-16 h-16 rounded-full bg-white/5 border border-white/10 flex items-center justify-center mx-auto mb-4 text-[#e91429]">
                      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <circle cx="12" cy="12" r="10" />
                        <line x1="4.93" y1="4.93" x2="19.07" y2="19.07" />
                      </svg>
                    </div>
                    <p className="text-base font-bold text-white mb-1">Belum ada lagu yang disembunyikan</p>
                    <p className="text-xs max-w-sm mx-auto">
                      Saat kamu menekan ikon tidak suka (dislike) pada lagu, lagu tersebut akan tersimpan di sini dan algoritma Brnsic tidak akan pernah memutarnya kembali.
                    </p>
                  </div>
                ) : (
                  dislikedTracks.map((t: Track, i: number) => (
                    <div
                      key={t.id || `${t.title}-${i}`}
                      className="group px-3 py-2.5 rounded-xl flex items-center justify-between transition hover:bg-white/5 text-white border border-transparent hover:border-white/5"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <span className="text-xs text-[#b3b3b3] w-5 text-right font-semibold">
                          {i + 1}
                        </span>
                        <img
                          src={t.cover || "/app-icon.png"}
                          alt={t.title}
                          onError={handleImgError}
                          className="w-10 h-10 rounded-lg object-cover flex-shrink-0 grayscale opacity-80 group-hover:grayscale-0 group-hover:opacity-100 transition"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-xs sm:text-sm font-bold truncate text-white">
                            {t.title}
                          </div>
                          <div className="text-[11px] text-[#b3b3b3] truncate">
                            {t.artist}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 flex-shrink-0">
                        <button
                          onClick={() => toggleDislike(t)}
                          className="px-3 py-1.5 rounded-full text-xs font-semibold bg-white/10 hover:bg-white/20 text-white transition flex items-center gap-1.5 active:scale-95 border border-white/10"
                          title="Batal sembunyikan lagu ini"
                        >
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <polyline points="1 4 1 10 7 10"></polyline>
                            <path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"></path>
                          </svg>
                          <span>Pulihkan</span>
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* VIEW: MY PLAYLIST (KOLEKSI PLAYLIST PRIBADI) */}
          {currentView === "playlists" && (
            <div>
              <div className="p-6 sm:p-8 bg-gradient-to-b from-[#1ed760]/20 to-black md:to-black flex flex-col sm:flex-row items-center sm:items-end justify-between gap-6 min-h-[220px] relative overflow-hidden">
                <div className="absolute top-0 right-0 w-96 h-96 bg-[#1ed760]/10 rounded-full blur-3xl pointer-events-none"></div>
                <div className="flex flex-col sm:flex-row items-center sm:items-end gap-5 relative z-10 w-full sm:w-auto text-center sm:text-left">
                  <div className="w-32 h-32 sm:w-40 sm:h-40 rounded-2xl shadow-2xl bg-gradient-to-br from-[#1ed760] via-[#0f8b3c] to-[#053617] flex items-center justify-center text-black flex-shrink-0 shadow-[0_15px_35px_rgba(30,215,96,0.3)]">
                    <svg width="56" height="56" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M9 18V5l12-2v13" />
                      <circle cx="6" cy="18" r="3" fill="currentColor" />
                      <circle cx="18" cy="16" r="3" fill="currentColor" />
                    </svg>
                  </div>
                  <div>
                    <span className="text-xs font-bold uppercase tracking-wider text-[#1ed760]">
                      Koleksi Musik
                    </span>
                    <h1 className="text-3xl sm:text-5xl font-black text-white my-1.5 tracking-tight">
                      My Playlist
                    </h1>
                    <p className="text-xs sm:text-sm text-white/70">
                      {userPlaylists.length} Playlist • {currentUser ? currentUser.name : "Koleksi Kamu"}
                    </p>
                  </div>
                </div>

                <button
                  onClick={() => setIsCreatePlaylistModalOpen(true)}
                  className="bg-white hover:bg-neutral-100 text-black font-bold text-xs px-5 py-3 rounded-full hover:scale-105 active:scale-95 transition shadow flex items-center gap-2 relative z-10"
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <line x1="12" y1="5" x2="12" y2="19"></line>
                    <line x1="5" y1="12" x2="19" y2="12"></line>
                  </svg>
                  <span>Buat Playlist Baru</span>
                </button>
              </div>

              {/* Quick Collection Cards: Liked & Disliked Songs */}
              <div className="px-4 sm:px-6 pt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div
                  onClick={() => setCurrentView("liked")}
                  className="bg-gradient-to-r from-[#1ed760]/20 to-white/5 border border-[#1ed760]/20 hover:border-[#1ed760]/40 p-4 rounded-2xl flex items-center gap-4 cursor-pointer transition hover:scale-[1.01] active:scale-[0.99] shadow"
                >
                  <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-[#1ed760] via-[#0f8b3c] to-[#053617] flex items-center justify-center text-black flex-shrink-0 shadow-lg shadow-[#1ed760]/20">
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M12 21.35 l -1.45 -1.32 C 5.4 15.36 2 12.28 2 8.5 C 2 5.42 4.42 3 7.5 3 c 1.74 0 3.41 0.81 4.5 2.09 C 13.09 3.81 14.76 3 16.5 3 C 19.58 3 22 5.42 22 8.5 c 0 3.78 -3.4 6.86 -8.55 11.54 L 12 21.35 Z" />
                    </svg>
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="text-sm font-bold text-white truncate">Lagu yang Disukai</h3>
                    <p className="text-xs text-[#b3b3b3]">{likedSongIds.length} lagu favorit</p>
                  </div>
                </div>

                <div
                  onClick={() => setCurrentView("disliked")}
                  className="bg-white/5 border border-white/10 hover:border-white/20 p-4 rounded-2xl flex items-center gap-4 cursor-pointer transition hover:scale-[1.01] active:scale-[0.99] shadow"
                >
                  <div className="w-12 h-12 rounded-xl bg-[#161618] border border-white/10 flex items-center justify-center text-white/75 flex-shrink-0">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
                      <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
                      <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" />
                      <line x1="1" y1="1" x2="23" y2="23" />
                    </svg>
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="text-sm font-bold text-white truncate">Lagu yang Disembunyikan</h3>
                    <p className="text-xs text-[#b3b3b3]">{dislikedTracks.length} lagu di-blacklist</p>
                  </div>
                </div>

                {/* Teman & Tukar Playlist Card (Mobile) */}
                <div
                  onClick={() => {
                    setFriendsTab(
                      receivedShares.some((s) => s.status === "pending") && incomingFriendRequests.length === 0
                        ? "inbox"
                        : "friends"
                    );
                    setIsFriendsModalOpen(true);
                    loadFriendsAndShares();
                  }}
                  className="bg-white/5 border border-white/10 hover:border-white/20 p-4 rounded-2xl flex items-center gap-4 cursor-pointer transition hover:scale-[1.01] active:scale-[0.99] shadow mt-2"
                >
                  <div className="w-12 h-12 rounded-xl bg-[#161618] border border-white/10 flex items-center justify-center text-[#1ed760] flex-shrink-0 relative">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                      <circle cx="9" cy="7" r="4" />
                      <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
                      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
                    </svg>
                    {(incomingFriendRequests.length > 0 || receivedShares.some((s) => s.status === "pending")) && (
                      <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-[#1ed760] border-2 border-black" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="text-sm font-bold text-white truncate">Teman &amp; Tukar Playlist</h3>
                    <p className="text-xs text-[#b3b3b3]">
                      {friendsList.length} teman • {receivedShares.filter((s) => s.status === "pending").length} kiriman masuk
                    </p>
                  </div>
                </div>
              </div>

              {/* Playlists Grid */}
              <div className="p-4 sm:p-6 flex flex-col gap-6">
                {userPlaylists.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-16 text-center gap-3">
                    <div className="w-16 h-16 rounded-full bg-white/5 border border-white/10 flex items-center justify-center text-white/40 mb-2">
                      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M9 18V5l12-2v13" />
                        <circle cx="6" cy="18" r="3" />
                        <circle cx="18" cy="16" r="3" />
                      </svg>
                    </div>
                    <div className="text-base font-bold text-white">Belum Ada Playlist Pribadi</div>
                    <p className="text-xs text-[#b3b3b3] max-w-sm">
                      Kumpulkan lagu-lagu favoritmu dalam playlist khusus untuk didengarkan kapan saja.
                    </p>
                    <button
                      onClick={() => setIsCreatePlaylistModalOpen(true)}
                      className="mt-2 bg-[#1ed760] hover:bg-[#1fdf64] text-black font-bold text-xs px-5 py-2.5 rounded-full hover:scale-105 active:scale-95 transition shadow-[0_0_15px_rgba(30,215,96,0.3)]"
                    >
                      + Buat Playlist Pertama
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                    {userPlaylists.map((pl) => (
                      <div
                        key={pl.id}
                        onClick={() => openCustomPlaylist(pl)}
                        className="group bg-[#181818] hover:bg-[#282828] p-3.5 rounded-2xl cursor-pointer transition-all duration-300 flex flex-col gap-3 relative border border-white/5 hover:border-white/10"
                      >
                        <div className="relative aspect-square w-full rounded-xl overflow-hidden bg-[#242424] shadow-md">
                          <img
                            src={pl.cover || "/app-icon.png"}
                            alt={pl.name}
                            onError={handleImgError}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              if (pl.songs && pl.songs.length > 0) {
                                handlePlayFromList(pl.songs[0], pl.songs, 0);
                              } else {
                                openCustomPlaylist(pl);
                              }
                            }}
                            className="absolute bottom-2.5 right-2.5 w-10 h-10 rounded-full bg-[#1ed760] text-black flex items-center justify-center opacity-0 group-hover:opacity-100 hover:scale-110 active:scale-95 transition-all shadow-xl"
                            title="Putar Playlist"
                          >
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                              <polygon points="5 3 19 12 5 21 5 3"></polygon>
                            </svg>
                          </button>
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-white truncate group-hover:text-[#1ed760] transition-colors">
                            {pl.name}
                          </div>
                          <div className="text-xs text-[#b3b3b3] mt-0.5 truncate">
                            Playlist • {pl.songs?.length || 0} lagu
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Quick Access to System Playlists */}
                <div className="mt-4 pt-6 border-t border-white/10">
                  <h3 className="text-sm font-bold text-white mb-3">Koleksi Populer</h3>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <button
                      onClick={() => setCurrentView("liked")}
                      className="p-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/5 text-left flex items-center gap-3 transition"
                    >
                      <div className="w-10 h-10 rounded-lg bg-[#1ed760]/20 text-[#1ed760] flex items-center justify-center flex-shrink-0">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                          <path d="M12 21.35 l -1.45 -1.32 C 5.4 15.36 2 12.28 2 8.5 C 2 5.42 4.42 3 7.5 3 c 1.74 0 3.41 0.81 4.5 2.09 C 13.09 3.81 14.76 3 16.5 3 C 19.58 3 22 5.42 22 8.5 c 0 3.78 -3.4 6.86 -8.55 11.54 L 12 21.35 Z" />
                        </svg>
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white truncate">Lagu yang Disukai</div>
                        <div className="text-[10px] text-[#b3b3b3]">{likedSongIds.length} lagu</div>
                      </div>
                    </button>

                    <button
                      onClick={() => setCurrentView("top50-indo")}
                      className="p-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/5 text-left flex items-center gap-3 transition"
                    >
                      <div className="w-10 h-10 rounded-lg bg-[#bc5900]/20 text-[#bc5900] flex items-center justify-center font-black text-xs flex-shrink-0">
                        TOP
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white truncate">Top 50 Indonesia</div>
                        <div className="text-[10px] text-[#b3b3b3]">Chart harian</div>
                      </div>
                    </button>

                    <button
                      onClick={() => setCurrentView("most-played-indo")}
                      className="p-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/5 text-left flex items-center gap-3 transition"
                    >
                      <div className="w-10 h-10 rounded-lg bg-[#006450]/20 text-[#006450] flex items-center justify-center font-black text-xs flex-shrink-0">
                        HITS
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white truncate">Sering Diputar</div>
                        <div className="text-[10px] text-[#b3b3b3] truncate">
                          {effectiveMostPlayed.length > 0
                            ? effectiveMostPlayed
                                .slice(0, 2)
                                .map((s: any) => s.artist)
                                .filter(Boolean)
                                .join(", ")
                            : "Dari album pilihanmu"}
                        </div>
                      </div>
                    </button>

                    <button
                      onClick={() => setCurrentView("viral-indo")}
                      className="p-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/5 text-left flex items-center gap-3 transition"
                    >
                      <div className="w-10 h-10 rounded-lg bg-[#e8115b]/20 text-[#e8115b] flex items-center justify-center font-black text-xs flex-shrink-0">
                        VIRAL
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white truncate">Viral 50</div>
                        <div className="text-[10px] text-[#b3b3b3]">TikTok &amp; Reels</div>
                      </div>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {(currentView === "top50-indo" ||
            currentView === "most-played-indo" ||
            currentView === "viral-indo" ||
            currentView === "top50-global") && (
            <div>
              <div
                className={`p-6 sm:p-8 bg-gradient-to-b ${
                  currentView === "top50-indo"
                    ? "from-[#bc5900] to-black md:to-black"
                    : currentView === "most-played-indo"
                    ? "from-[#006450] to-black md:to-black"
                    : currentView === "viral-indo"
                    ? "from-[#e8115b] to-black md:to-black"
                    : "from-[#1e3264] to-black md:to-black"
                } flex flex-col sm:flex-row items-center sm:items-end gap-6 min-h-[260px]`}
              >
                <div
                  className={`w-40 h-40 sm:w-48 sm:h-48 rounded-2xl shadow-2xl flex flex-col items-center justify-center text-white flex-shrink-0 ${
                    currentView === "top50-indo"
                      ? "bg-gradient-to-br from-[#e91429] to-[#bc5900]"
                      : currentView === "most-played-indo"
                      ? "bg-gradient-to-br from-[#1ed760] to-[#006450]"
                      : currentView === "viral-indo"
                      ? "bg-gradient-to-br from-[#e8115b] to-[#ba5d07]"
                      : "bg-gradient-to-br from-[#1e3264] to-[#8400e7]"
                  }`}
                >
                  <span className="text-2xl font-black uppercase tracking-wider">
                    {currentView === "top50-indo"
                      ? "TOP 50"
                      : currentView === "most-played-indo"
                      ? "HEAVY"
                      : currentView === "viral-indo"
                      ? "VIRAL"
                      : "GLOBAL"}
                  </span>
                  <span className="text-xs font-bold uppercase tracking-widest text-white/80 mt-1">
                    BRNSIC
                  </span>
                </div>

                <div className="min-w-0 flex-1 text-center sm:text-left">
                  <span className="text-xs font-bold uppercase tracking-wider text-white">
                    {currentView === "most-played-indo" ? "Pilihan Kamu" : "Playlist Publik"}
                  </span>
                  <h1 className="text-3xl sm:text-5xl font-black text-white my-2 tracking-tight">
                    {currentView === "top50-indo"
                      ? "Top 50 - Indonesia"
                      : currentView === "most-played-indo"
                      ? "Sering Kamu Putar"
                      : currentView === "viral-indo"
                      ? "Viral 50 - Indonesia"
                      : "Top 50 - Global"}
                  </h1>
                  <p className="text-xs sm:text-sm text-[#b3b3b3] max-w-xl">
                    {currentView === "top50-indo"
                      ? "Peringkat harian lagu yang paling banyak diputar di Indonesia. Diperbarui otomatis setiap 15 menit."
                      : currentView === "most-played-indo"
                      ? "Lagu dari album dan artis yang paling sering kamu pilih dan putar sendiri di Brnsic."
                      : "Lagu viral media sosial dan trending chart."}
                  </p>
                  <div className="text-xs text-[#b3b3b3] mt-2 flex items-center justify-center sm:justify-start gap-2">
                    <span>Brnsic</span> • <span>Diperbarui otomatis ({lastChartUpdated})</span> •{" "}
                    <span>
                      {currentView === "top50-indo"
                        ? `${indonesiaTop50.length || 50} lagu`
                        : currentView === "most-played-indo"
                        ? `${effectiveMostPlayed.length} lagu`
                        : `${viralIndonesia.length || 15} lagu`}
                    </span>
                  </div>
                </div>
              </div>

              {/* Action Bar */}
              <div className="px-6 py-4 flex items-center gap-3.5 flex-wrap">
                <button
                  onClick={() => {
                    const list =
                      currentView === "top50-indo"
                        ? indonesiaTop50
                        : currentView === "most-played-indo"
                        ? effectiveMostPlayed
                        : currentView === "viral-indo"
                        ? viralIndonesia
                        : globalTrending;
                    if (list.length > 0) handlePlayFromList(list[0], list, 0);
                  }}
                  className="w-14 h-14 rounded-full bg-[#1ed760] text-black flex items-center justify-center hover:scale-105 active:scale-95 transition shadow-xl cursor-pointer"
                  title="Putar Semua"
                >
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M8 5v14l11-7z" />
                  </svg>
                </button>

                {/* Button Acak Lagu di Playlist Chart */}
                <button
                  onClick={() => {
                    const list =
                      currentView === "top50-indo"
                        ? indonesiaTop50
                        : currentView === "most-played-indo"
                        ? effectiveMostPlayed
                        : currentView === "viral-indo"
                        ? viralIndonesia
                        : globalTrending;
                    if (list.length > 0) handleShufflePlayPlaylist(list);
                  }}
                  className="w-14 h-14 rounded-full bg-white/10 hover:bg-white/20 text-[#1ed760] hover:text-white flex items-center justify-center hover:scale-105 active:scale-95 transition shadow-xl border border-white/15 cursor-pointer"
                  title="Acak Lagu (Shuffle Play)"
                >
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <polyline points="16 3 21 3 21 8"></polyline>
                    <line x1="4" y1="20" x2="21" y2="3"></line>
                    <polyline points="21 16 21 21 16 21"></polyline>
                    <line x1="15" y1="15" x2="21" y2="21"></line>
                    <line x1="4" y1="4" x2="9" y2="9"></line>
                  </svg>
                </button>

                <button
                  onClick={() => setCurrentView("home")}
                  className="text-xs font-bold text-[#b3b3b3] hover:text-white flex items-center gap-1.5 transition ml-auto cursor-pointer"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <polyline points="15 18 9 12 15 6"></polyline>
                  </svg>
                  <span>Kembali ke Beranda</span>
                </button>
              </div>

              {/* Numbered Song List - ROUNDED ROWS */}
              <div className="px-6 pb-6 flex flex-col gap-1">
                {(() => {
                  const targetList =
                    currentView === "top50-indo"
                      ? indonesiaTop50
                      : currentView === "most-played-indo"
                      ? effectiveMostPlayed
                      : currentView === "viral-indo"
                      ? viralIndonesia
                      : globalTrending;

                  if (targetList.length === 0) {
                    return (
                      <div className="text-center py-20 text-[#b3b3b3]">
                        <div className="w-16 h-16 rounded-full bg-white/5 border border-white/10 flex items-center justify-center mx-auto mb-4 text-[#1ed760]">
                          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <polygon points="5 3 19 12 5 21 5 3"></polygon>
                          </svg>
                        </div>
                        <p className="text-base font-bold text-white mb-1">Belum Ada Lagu yang Sering Kamu Putar</p>
                        <p className="text-xs max-w-sm mx-auto text-white/60">
                          Pilih dan putar lagu dari album atau artis favoritmu! Setiap lagu yang kamu putar akan langsung tampil otomatis di daftar ini.
                        </p>
                      </div>
                    );
                  }

                  return targetList.map((track: any, i) => {
                    const isCurrent = track.title === currentTrack.title;
                    return (
                      <div
                        key={track.id || i}
                        onClick={() => handlePlayFromList(track, targetList, i)}
                        className={`grid grid-cols-[36px_1fr_auto_50px] sm:grid-cols-[40px_1fr_180px_auto_60px] items-center gap-3 px-3.5 py-2.5 rounded-xl cursor-pointer transition group ${
                          isCurrent
                            ? "bg-white/15 text-white shadow-sm"
                            : "hover:bg-white/10 text-[#b3b3b3] hover:text-white"
                        }`}
                      >
                        <div className="font-semibold text-xs text-center">{i + 1}</div>
                        <div className="flex items-center gap-3 min-w-0">
                          <img
                            src={track.cover}
                            alt="thumb"
                            onError={handleImgError}
                            className="w-10 h-10 rounded-lg object-cover flex-shrink-0"
                          />
                          <div className="min-w-0">
                            <div
                              className={`font-semibold text-sm truncate ${
                                isCurrent ? "text-[#1ed760]" : "text-white group-hover:text-[#1ed760]"
                              }`}
                            >
                              {track.title}
                            </div>
                            <div className="text-xs text-[#b3b3b3] truncate">{track.artist}</div>
                          </div>
                        </div>

                        <div
                          onClick={(e) => {
                            e.stopPropagation();
                            openAlbumView(track.album, track.artist, track.collectionId);
                          }}
                          className="hidden sm:block text-xs truncate text-[#b3b3b3] hover:text-white hover:underline cursor-pointer"
                        >
                          {track.album}
                        </div>

                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              addToQueueEnd(track);
                            }}
                            className="hidden sm:inline-flex text-[11px] px-2 py-0.5 rounded-full bg-white/10 hover:bg-[#1ed760] hover:text-black text-white font-medium transition cursor-pointer"
                            title="Tambahkan ke antrean"
                          >
                            + Antrean
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setSongActionMenu({ song: track });
                            }}
                            className="p-1.5 text-white/50 hover:text-white hover:bg-white/10 rounded-full transition cursor-pointer"
                            title="Opsi lagu"
                          >
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
                              <circle cx="5" cy="12" r="2" />
                              <circle cx="12" cy="12" r="2" />
                              <circle cx="19" cy="12" r="2" />
                            </svg>
                          </button>
                        </div>

                        <div className="text-right text-xs font-medium text-[#b3b3b3]">
                          {formatTime(track.duration)}
                        </div>
                      </div>
                    );
                  });
                })()}
              </div>
            </div>
          )}

          {/* VIEW: HOME VIEW */}
          {currentView === "home" && (
            <div className="p-4 sm:p-6 flex flex-col gap-8">
              {homeMix.length > 0 && (
                <section className="brnsic-home-mix" aria-labelledby="brnsic-mix-title">
                  <div className="min-w-0">
                    <h1 id="brnsic-mix-title" className="text-[1.65rem] sm:text-4xl font-extrabold leading-tight tracking-tight">
                      {homeMlRanked.length ? "Mix untukmu" : "Pilihan Brnsic"}
                    </h1>
                    <p className="mt-1.5 text-sm text-[#b3b3b3] line-clamp-2">
                      {Array.from(new Set(homeMix.slice(0, 3).map((track) => track.artist))).join(" · ")}
                    </p>
                    <button
                      type="button"
                      onClick={() => handlePlayFromList(homeMix[0], homeMix, 0)}
                      className="brnsic-mix-play mt-4 inline-flex min-h-11 items-center gap-2 rounded-full bg-white px-4 text-sm font-extrabold text-black hover:bg-[#e6e6e6] active:bg-[#cccccc] transition-colors"
                    >
                      <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M8 5v14l11-7z" />
                      </svg>
                      Putar mix
                    </button>
                  </div>
                  <div className="brnsic-mix-art" aria-hidden="true">
                    {homeMix.slice(0, 2).map((track) => (
                      <img
                        key={track.id}
                        src={track.cover}
                        alt=""
                        onError={handleImgError}
                        width={128}
                        height={128}
                        className="object-cover"
                      />
                    ))}
                  </div>
                </section>
              )}

              {/* DESKTOP FILTER CHIPS: HANYA DI BERANDA */}
              <div
                className="hidden md:flex items-center gap-2 w-full max-w-full overflow-x-auto no-scrollbar py-1 touch-pan-x flex-nowrap select-none"
              >
                <button
                  onClick={() => {
                    setHomeFilter((prev) => (prev === "most-played" ? "all" : "most-played"));
                    setSelectedMood("all");
                  }}
                  className={`px-4 py-1.5 rounded-full text-xs font-bold whitespace-nowrap flex-shrink-0 transition cursor-pointer ${
                    homeFilter === "most-played"
                      ? "bg-white text-black shadow-md"
                      : "bg-black border border-white/20 text-white/90 hover:text-white hover:border-white/40"
                  }`}
                >
                  Sering Diputar
                </button>
                <button
                  onClick={() => {
                    setHomeFilter((prev) => (prev === "viral" ? "all" : "viral"));
                    setSelectedMood("all");
                  }}
                  className={`px-4 py-1.5 rounded-full text-xs font-bold whitespace-nowrap flex-shrink-0 transition cursor-pointer ${
                    homeFilter === "viral"
                      ? "bg-white text-black shadow-md"
                      : "bg-black border border-white/20 text-white/90 hover:text-white hover:border-white/40"
                  }`}
                >
                  Viral
                </button>
              </div>

              {/* NATIVE APK BACKGROUND PERMISSION BANNER */}
              {showPermissionBanner && (
                <div className="liquid-glass-card border border-white/10 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-xl">
                  <div className="flex items-start gap-3">
                    <div className="w-8 h-8 rounded-full bg-[#1ed760]/10 border border-[#1ed760]/30 flex items-center justify-center text-[#1ed760] flex-shrink-0 mt-0.5">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                        <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>
                        <path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path>
                        <path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path>
                      </svg>
                    </div>
                    <div className="flex flex-col gap-0.5">
                      <span className="text-white font-bold text-xs tracking-wide">
                        Aktifkan Izin Latar Belakang & Notifikasi
                      </span>
                      <span className="text-[#b3b3b3] text-[11px] leading-relaxed max-w-xl">
                        Agar audio terus menyala saat layar HP terkunci atau membuka aplikasi lain, izinkan notifikasi pemutar dan kecualikan Brnsic dari penghemat baterai sistem.
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 self-end sm:self-auto flex-shrink-0">
                    <button
                      onClick={() => {
                        try {
                          (window as any).BrnsicNative?.requestPermissions?.();
                        } catch (e) {}
                        setShowPermissionBanner(false);
                      }}
                      className="bg-[#1ed760] hover:bg-[#1fdf64] text-black font-bold text-xs px-4 py-2 rounded-full transition shadow hover:scale-105 active:scale-95 cursor-pointer"
                    >
                      Izinkan Sekarang
                    </button>
                    <button
                      onClick={() => setShowPermissionBanner(false)}
                      className="text-[#b3b3b3] hover:text-white text-xs px-2.5 py-2 transition cursor-pointer font-medium"
                    >
                      Nanti
                    </button>
                  </div>
                </div>
              )}
              
              {/* SMART RECOMMENDATION BANNER */}
              {hasUserStartedPlayback && relatedQueue.length > 0 && (
                <div className="liquid-glass-card rounded-2xl p-4 sm:p-5 flex flex-col gap-3 border border-white/10">
                  <div className="flex items-center justify-between gap-3 min-w-0">
                    <div className="flex items-center gap-2 flex-shrink-0">
                      <span className="w-2 h-2 rounded-full bg-[#1ed760] animate-pulse"></span>
                      <span className="text-xs font-black uppercase tracking-wider text-[#1ed760] whitespace-nowrap">
                        Rekomendasi
                      </span>
                    </div>
                    <span
                      className="text-xs text-[#b3b3b3] truncate min-w-0 max-w-[55%] sm:max-w-[70%] text-right select-none"
                      title={`Berdasarkan: ${currentTrack.artist}`}
                    >
                      Berdasarkan:{" "}
                      <strong className="text-white font-bold">{currentTrack.artist}</strong>
                    </span>
                  </div>
                  <div
                    className="flex items-center gap-3 w-full min-w-0 max-w-full overflow-x-auto no-scrollbar py-1 touch-pan-x flex-nowrap overscroll-x-contain select-none cursor-grab active:cursor-grabbing"
                    style={{ WebkitOverflowScrolling: "touch" }}
                  >
                    {relatedQueue.slice(0, 18).map((item, i) => (
                      <div
                        key={item.id || i}
                        onClick={() => handlePlaySingleSongWithRadio(item)}
                        className="flex-shrink-0 w-36 sm:w-40 bg-white/5 hover:bg-white/10 p-2.5 rounded-xl cursor-pointer transition group select-none"
                      >
                        <img
                          src={item.cover}
                          alt={item.title}
                          onError={handleImgError}
                          draggable={false}
                          className="w-full aspect-square rounded-lg object-cover mb-2 shadow pointer-events-none select-none"
                        />
                        <div className="font-bold text-xs text-white truncate select-none">{item.title}</div>
                        <div className="text-[11px] text-[#b3b3b3] truncate mt-0.5 select-none">{item.artist}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <section aria-label="Akses cepat" className="grid grid-cols-2 gap-2.5 sm:gap-3">
                {[
                  {
                    title: "Lagu yang Disukai",
                    subtitle: `${likedSongIds.length} lagu`,
                    icon: (
                      <div aria-hidden="true" className="size-9 bg-white/10 rounded-lg flex items-center justify-center text-white flex-shrink-0">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                          <path d="M12 21.35 l -1.45 -1.32 C 5.4 15.36 2 12.28 2 8.5 C 2 5.42 4.42 3 7.5 3 c 1.74 0 3.41 0.81 4.5 2.09 C 13.09 3.81 14.76 3 16.5 3 C 19.58 3 22 5.42 22 8.5 c 0 3.78 -3.4 6.86 -8.55 11.54 L 12 21.35 Z" />
                        </svg>
                      </div>
                    ),
                    action: () => setCurrentView("liked")
                  },
                  {
                    title: "Top 50 Indonesia",
                    subtitle: "Chart harian",
                    icon: (
                      <div aria-hidden="true" className="size-9 bg-white/10 rounded-lg flex items-center justify-center text-white font-extrabold text-xs flex-shrink-0">
                        50
                      </div>
                    ),
                    action: () => setCurrentView("top50-indo")
                  },
                  {
                    title: "Sering Diputar",
                    subtitle:
                      effectiveMostPlayed.length > 0
                        ? effectiveMostPlayed
                            .slice(0, 2)
                            .map((s: any) => s.artist)
                            .filter(Boolean)
                            .join(", ")
                        : "Dari album pilihanmu",
                    icon: (
                      <div aria-hidden="true" className="size-9 bg-white/10 rounded-lg flex items-center justify-center text-white flex-shrink-0">
                        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                          <circle cx="12" cy="12" r="9" />
                          <path d="M12 7v5l3 2" />
                        </svg>
                      </div>
                    ),
                    action: () => setCurrentView("most-played-indo")
                  },
                  {
                    title: "Viral 50",
                    subtitle: "TikTok & Reels",
                    icon: (
                      <div aria-hidden="true" className="size-9 bg-white/10 rounded-lg flex items-center justify-center text-white flex-shrink-0">
                        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M3 17l6-6 4 4 7-8m-6 0h6v6" />
                        </svg>
                      </div>
                    ),
                    action: () => setCurrentView("viral-indo")
                  }
                ].map((item, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={item.action}
                    className="brnsic-home-shortcut min-h-16 bg-[#101010] border border-white/10 hover:bg-white/10 rounded-xl p-2 flex items-center gap-2 text-left cursor-pointer transition-colors min-w-0"
                  >
                    {item.icon}
                    <div className="min-w-0 flex-1 pr-1">
                      <span className="font-bold text-xs sm:text-sm text-white block leading-snug">
                        {item.title}
                      </span>
                      <span className="text-[10px] sm:text-[11px] text-[#b3b3b3] truncate block mt-0.5 font-medium">
                        {item.subtitle}
                      </span>
                    </div>
                  </button>
                ))}
              </section>

              {/* SHELF 0: DIBUAT KHUSUS UNTUK KAMU */}
              {homeMlRanked.length > 0 && <section>
                <div className="flex items-end justify-between mb-4">
                  <div>
                    <h2 className="text-xl sm:text-2xl font-bold text-white mt-0.5">
                      {activeMoodInfo.title}
                    </h2>
                    {activeMoodInfo.description ? (
                      <p className="text-xs text-[#b3b3b3] mt-1">
                        {activeMoodInfo.description}
                      </p>
                    ) : null}
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3 sm:gap-4">
                  {homeMlRanked.map((t: any, i: number) => (
                    <div
                      key={t.id || `${t.title}-${i}`}
                      onClick={() => handlePlaySingleSongWithRadio(t)}
                      className="liquid-glass-card rounded-2xl p-3 flex flex-col group cursor-pointer transition hover:bg-white/10"
                    >
                      <div className="relative aspect-square w-full rounded-xl overflow-hidden mb-3 shadow-md">
                        <img
                          src={t.cover}
                          alt={t.title}
                          loading="lazy"
                          decoding="async"
                          onError={handleImgError}
                          className="w-full h-full object-cover group-hover:scale-105 transition duration-500"
                        />
                        <button className="absolute bottom-2 right-2 w-10 h-10 rounded-full bg-[#1ed760] text-black shadow-xl opacity-0 group-hover:opacity-100 translate-y-2 group-hover:translate-y-0 transition duration-300 flex items-center justify-center">
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                            <path d="M8 5v14l11-7z" />
                          </svg>
                        </button>
                      </div>
                      <div className="font-bold text-sm text-white truncate">{t.title}</div>
                      <div className="text-xs text-[#b3b3b3] truncate mt-1 flex items-center justify-between">
                        <span className="truncate">{t.artist}</span>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setSongActionMenu({ song: t });
                          }}
                          className="p-1 text-white/40 hover:text-white transition flex-shrink-0"
                          title="Opsi lagu"
                        >
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                            <circle cx="5" cy="12" r="2" />
                            <circle cx="12" cy="12" r="2" />
                            <circle cx="19" cy="12" r="2" />
                          </svg>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>}

              {/* SHELF 1: TOP 50 INDONESIA */}
              <section>
                <div className="flex items-start sm:items-end justify-between gap-3 mb-4">
                  <div className="min-w-0 flex-1">
                    <h2
                      onClick={() => setCurrentView("top50-indo")}
                      className="text-xl sm:text-2xl font-bold text-white hover:underline cursor-pointer leading-tight"
                    >
                      Top 50 - Indonesia
                    </h2>
                    <p className="text-xs text-[#b3b3b3] mt-1 line-clamp-2 sm:line-clamp-none">
                      Diperbarui setiap 15 menit otomatis • Lagu paling banyak diputar hari ini
                    </p>
                  </div>
                  <span
                    onClick={() => setCurrentView("top50-indo")}
                    className="text-xs font-bold text-[#b3b3b3] hover:text-white hover:underline cursor-pointer whitespace-nowrap flex-shrink-0 pt-1 sm:pt-0"
                  >
                    Lihat semua
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3 sm:gap-4">
                  {indonesiaTop50.length > 0 ? (
                    indonesiaTop50.slice(0, 6).map((t: any, i) => (
                      <div
                        key={t.id || i}
                        onClick={() => handlePlaySingleSongWithRadio(t)}
                        className="liquid-glass-card rounded-2xl p-3 flex flex-col group cursor-pointer transition hover:bg-white/10 border border-white/10 min-w-0"
                      >
                        <div className="w-full aspect-square rounded-lg overflow-hidden mb-3 relative shadow-md bg-[#242424]">
                          <img
                            src={t.cover}
                            alt={t.title}
                            loading="lazy"
                            decoding="async"
                            onError={handleImgError}
                            className="w-full h-full object-cover"
                          />
                          <span className="absolute top-2 left-2 bg-black/80 text-white text-[10px] font-black px-1.5 py-0.5 rounded">
                            #{i + 1}
                          </span>
                          <button className="absolute bottom-2 right-2 w-10 h-10 rounded-full bg-[#1ed760] text-black hidden sm:group-hover:flex items-center justify-center transition shadow-lg hover:scale-105">
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                              <path d="M8 5v14l11-7z" />
                            </svg>
                          </button>
                        </div>
                        <div className="font-bold text-sm text-white truncate w-full">{t.title}</div>
                        <div className="text-xs text-[#b3b3b3] truncate w-full mt-1 flex items-center justify-between">
                          <span className="truncate">{t.artist}</span>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setSongActionMenu({ song: t });
                            }}
                            className="p-1 text-white/40 hover:text-white transition flex-shrink-0"
                            title="Opsi lagu"
                          >
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                              <circle cx="5" cy="12" r="2" />
                              <circle cx="12" cy="12" r="2" />
                              <circle cx="19" cy="12" r="2" />
                            </svg>
                          </button>
                        </div>
                      </div>
                    ))
                  ) : (
                    [...Array(6)].map((_, i) => (
                      <div key={i} className="bg-[#181818] p-3 rounded-xl animate-pulse flex flex-col gap-2">
                        <div className="w-full aspect-square rounded-lg bg-white/10"></div>
                        <div className="h-4 bg-white/10 rounded w-3/4"></div>
                        <div className="h-3 bg-white/5 rounded w-1/2"></div>
                      </div>
                    ))
                  )}
                </div>
              </section>

              {/* SHELF 2: SERING KAMU PUTAR (Dari album & lagu yang benar-benar dipilih pengguna) */}
              {effectiveMostPlayed.length > 0 && (
              <section>
                <div className="flex items-start sm:items-end justify-between gap-3 mb-4">
                  <div className="min-w-0 flex-1">
                    <h2
                      onClick={() => setCurrentView("most-played-indo")}
                      className="text-xl sm:text-2xl font-bold text-white hover:underline cursor-pointer leading-tight"
                    >
                      Sering Kamu Putar
                    </h2>
                    <p className="text-xs text-[#b3b3b3] mt-1 line-clamp-2 sm:line-clamp-none">
                      Lagu dari album &amp; artis pilihanmu yang paling sering diputar
                    </p>
                  </div>
                  <span
                    onClick={() => setCurrentView("most-played-indo")}
                    className="text-xs font-bold text-[#b3b3b3] hover:text-white hover:underline cursor-pointer whitespace-nowrap flex-shrink-0 pt-1 sm:pt-0"
                  >
                    Lihat semua
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3 sm:gap-4">
                  {effectiveMostPlayed.slice(0, 6).map(
                    (t: any, i) => (
                      <div
                        key={t.id || i}
                        onClick={() => handlePlaySingleSongWithRadio(t)}
                        className="liquid-glass-card rounded-2xl p-3 flex flex-col group cursor-pointer transition hover:bg-white/10 border border-white/10 min-w-0"
                      >
                        <div className="w-full aspect-square rounded-lg overflow-hidden mb-3 relative shadow-md bg-[#242424]">
                          <img
                            src={t.cover}
                            alt={t.title}
                            loading="lazy"
                            decoding="async"
                            onError={handleImgError}
                            className="w-full h-full object-cover"
                          />
                          <button className="absolute bottom-2 right-2 w-10 h-10 rounded-full bg-[#1ed760] text-black hidden sm:group-hover:flex items-center justify-center transition shadow-lg hover:scale-105">
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                              <path d="M8 5v14l11-7z" />
                            </svg>
                          </button>
                        </div>
                        <div className="font-bold text-sm text-white truncate w-full">{t.title}</div>
                        <div className="text-xs text-[#b3b3b3] truncate w-full mt-1 flex items-center justify-between">
                          <span className="truncate">{t.artist}</span>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setSongActionMenu({ song: t });
                            }}
                            className="p-1 text-white/40 hover:text-white transition flex-shrink-0"
                            title="Opsi lagu"
                          >
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                              <circle cx="5" cy="12" r="2" />
                              <circle cx="12" cy="12" r="2" />
                              <circle cx="19" cy="12" r="2" />
                            </svg>
                          </button>
                        </div>
                      </div>
                    )
                  )}
                </div>
              </section>
              )}

              {/* SHELF 3: TOP GLOBAL DUNIA */}
              <section>
                <div className="flex items-start sm:items-end justify-between gap-3 mb-4">
                  <div className="min-w-0 flex-1">
                    <h2
                      onClick={() => setCurrentView("top50-global")}
                      className="text-xl sm:text-2xl font-bold text-white hover:underline cursor-pointer leading-tight"
                    >
                      Top 50 - Global (Dunia)
                    </h2>
                    <p className="text-xs text-[#b3b3b3] mt-1 line-clamp-2 sm:line-clamp-none">Lagu paling banyak diputar di seluruh dunia</p>
                  </div>
                  <span
                    onClick={() => setCurrentView("top50-global")}
                    className="text-xs font-bold text-[#b3b3b3] hover:text-white hover:underline cursor-pointer whitespace-nowrap flex-shrink-0 pt-1 sm:pt-0"
                  >
                    Lihat semua
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3 sm:gap-4">
                  {globalTrending.length > 0 ? (
                    globalTrending.slice(0, 6).map((t: any, i) => (
                      <div
                        key={t.id || i}
                        onClick={() => handlePlaySingleSongWithRadio(t)}
                        className="liquid-glass-card rounded-2xl p-3 flex flex-col group cursor-pointer transition hover:bg-white/10 border border-white/10 min-w-0"
                      >
                        <div className="w-full aspect-square rounded-lg overflow-hidden mb-3 relative shadow-md bg-[#242424]">
                          <img
                            src={t.cover}
                            alt={t.title}
                            loading="lazy"
                            decoding="async"
                            onError={handleImgError}
                            className="w-full h-full object-cover"
                          />
                          <span className="absolute top-2 left-2 bg-black/80 text-white text-[10px] font-black px-1.5 py-0.5 rounded">
                            #{i + 1}
                          </span>
                          <button className="absolute bottom-2 right-2 w-10 h-10 rounded-full bg-[#1ed760] text-black hidden sm:group-hover:flex items-center justify-center transition shadow-lg hover:scale-105">
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                              <path d="M8 5v14l11-7z" />
                            </svg>
                          </button>
                        </div>
                        <div className="font-bold text-sm text-white truncate w-full">{t.title}</div>
                        <div className="text-xs text-[#b3b3b3] truncate w-full mt-1 flex items-center justify-between">
                          <span className="truncate">{t.artist}</span>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setSongActionMenu({ song: t });
                            }}
                            className="p-1 text-white/40 hover:text-white transition flex-shrink-0"
                            title="Opsi lagu"
                          >
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                              <circle cx="5" cy="12" r="2" />
                              <circle cx="12" cy="12" r="2" />
                              <circle cx="19" cy="12" r="2" />
                            </svg>
                          </button>
                        </div>
                      </div>
                    ))
                  ) : (
                    [...Array(6)].map((_, i) => (
                      <div key={i} className="bg-[#181818] p-3 rounded-xl animate-pulse flex flex-col gap-2">
                        <div className="w-full aspect-square rounded-lg bg-white/10"></div>
                        <div className="h-4 bg-white/10 rounded w-3/4"></div>
                        <div className="h-3 bg-white/5 rounded w-1/2"></div>
                      </div>
                    ))
                  )}
                </div>
              </section>
            </div>
          )}

          {/* VIEW: SEARCH RESULTS (UNIVERSAL ITUNES + YOUTUBE INDIE RESULTS) */}
          {currentView === "search" && (
            <div className="p-4 sm:p-6 flex flex-col gap-6">
              <div ref={mobileSearchBoxRef} className="md:hidden relative">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
                    const cleanQ = searchQuery.trim();
                    setIsSearchDropdownOpen(false);
                    if (cleanQ) {
                      saveRecentSearch({ id: `q-${cleanQ.toLowerCase()}`, type: "query", label: cleanQ });
                      performSearch(cleanQ);
                    }
                  }}
                  className="relative flex items-center w-full"
                >
                  <svg
                    className="absolute left-4 text-[#b3b3b3] pointer-events-none"
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <circle cx="11" cy="11" r="8"></circle>
                    <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
                  </svg>
                  <input
                    type="text"
                    inputMode="search"
                    enterKeyHint="search"
                    autoComplete="off"
                    autoCorrect="off"
                    spellCheck="false"
                    placeholder="Cari lagu, artis, album, atau lirik..."
                    aria-label="Cari lagu, artis, album, atau lirik"
                    value={searchQuery}
                    onFocus={() => {
                      if (searchQuery.trim().length > 0) setIsSearchDropdownOpen(true);
                    }}
                    onChange={(e) => handleSearchInput(e.target.value)}
                    className="w-full h-12 rounded-xl bg-[#181818] pl-11 pr-20 text-base text-white placeholder-[#b3b3b3] outline-none border border-white/15 focus:border-white/70 transition-colors"
                  />
                  <div className="absolute right-1 top-1/2 -translate-y-1/2 flex items-center">
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={handleClearSearch}
                        className="size-10 rounded-lg text-[#b3b3b3] hover:text-white flex items-center justify-center transition-colors"
                        title="Hapus pencarian"
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                          <line x1="18" y1="6" x2="6" y2="18"></line>
                          <line x1="6" y1="6" x2="18" y2="18"></line>
                        </svg>
                      </button>
                    )}
                    {voiceSearchSupported && (
                      <button
                        type="button"
                        onClick={startVoiceSearch}
                        className={`size-10 rounded-lg flex items-center justify-center transition-colors ${
                          isVoiceListening ? "text-[#1ed760] animate-pulse" : "text-[#b3b3b3] hover:text-white"
                        }`}
                        title="Cari dengan suara"
                        aria-label="Cari dengan suara"
                      >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
                          <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                          <line x1="12" y1="19" x2="12" y2="23" />
                          <line x1="8" y1="23" x2="16" y2="23" />
                        </svg>
                      </button>
                    )}
                  </div>
                </form>

                {/* Mobile Live Autocomplete Suggestions */}
                {isSearchDropdownOpen &&
                  searchQuery.trim().length > 0 &&
                  (liveSuggestQueries.length > 0 || liveSuggestEntities.length > 0) && (
                    <div className="mt-2 bg-[#121212] border border-white/15 rounded-2xl shadow-2xl overflow-hidden py-1">
                      {liveSuggestQueries.slice(0, 4).map((sugg, idx) => (
                        <div key={`${sugg}-${idx}`} className="flex items-center justify-between gap-2 px-3.5 py-2.5 active:bg-white/10">
                          <button
                            type="button"
                            onClick={() => {
                              setSearchQuery(sugg);
                              setIsSearchDropdownOpen(false);
                              saveRecentSearch({ id: `q-${sugg.toLowerCase()}`, type: "query", label: sugg });
                              performSearch(sugg);
                            }}
                            className="flex items-center gap-2.5 flex-1 min-w-0 text-left"
                          >
                            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className="text-white/45 flex-shrink-0">
                              <circle cx="11" cy="11" r="8" />
                              <line x1="21" y1="21" x2="16.65" y2="16.65" />
                            </svg>
                            <span className="text-xs font-medium text-white/90 truncate">{sugg}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSearchInput(sugg)}
                            className="p-1 text-white/40 hover:text-white flex-shrink-0"
                            aria-label="Isi saran ke pencarian"
                          >
                            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
                              <line x1="17" y1="17" x2="7" y2="7" />
                              <polyline points="7 17 7 7 17 7" />
                            </svg>
                          </button>
                        </div>
                      ))}
                      {liveSuggestEntities.slice(0, 3).map((ent, idx) =>
                        ent.type === "artist" ? (
                          <button
                            key={ent.id || idx}
                            type="button"
                            onClick={() => {
                              setSearchQuery(ent.name);
                              setIsSearchDropdownOpen(false);
                              saveRecentSearch({
                                id: `artist-${ent.id || ent.name}`,
                                type: "artist",
                                label: ent.name,
                                subtitle: "Artis",
                                cover: ent.avatar
                              });
                              performSearch(ent.name);
                            }}
                            className="w-full flex items-center gap-3 px-3.5 py-2 border-t border-white/5 active:bg-white/10 text-left"
                          >
                            <img src={ent.avatar || BRNSIC_APP_ICON_B64} alt={ent.name} onError={handleImgError} className="w-8 h-8 rounded-full object-cover flex-shrink-0" />
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-bold text-white truncate">{ent.name}</div>
                              <div className="text-[10px] text-white/50">Artis</div>
                            </div>
                          </button>
                        ) : (
                          <button
                            key={ent.trackId || idx}
                            type="button"
                            onClick={() => {
                              setIsSearchDropdownOpen(false);
                              playSearchedSong(ent, 0);
                            }}
                            className="w-full flex items-center gap-3 px-3.5 py-2 border-t border-white/5 active:bg-white/10 text-left"
                          >
                            <img src={ent.artworkUrl100 || BRNSIC_APP_ICON_B64} alt={ent.trackName} onError={handleImgError} className="w-8 h-8 rounded-md object-cover flex-shrink-0" />
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-bold text-white truncate">{ent.trackName}</div>
                              <div className="text-[10px] text-white/55 truncate">Lagu &bull; {ent.artistName}</div>
                            </div>
                          </button>
                        )
                      )}
                    </div>
                  )}
              </div>

              {/* SEARCH TABS & LIVE SUGGESTIONS BAR */}
              {searchQuery && (
                <div className="flex flex-col gap-2.5 -mt-2">
                  {/* Category Filter Tabs (Spotify Style) */}
                  <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-1">
                    {[
                      { id: "all", label: "Semua" },
                      { id: "songs", label: "Lagu" },
                      { id: "artists", label: "Artis" },
                      { id: "albums", label: "Album" }
                    ].map((tab) => (
                      <button
                        key={tab.id}
                        onClick={() => setSearchFilterTab(tab.id as any)}
                        className={`px-4 py-1.5 rounded-full text-xs font-bold transition cursor-pointer flex-shrink-0 ${
                          searchFilterTab === tab.id
                            ? "bg-white text-black shadow"
                            : "bg-white/10 hover:bg-white/15 text-white/80"
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  {/* Live Trending Query Suggestions as user types */}
                  {searchSuggestions.length > 0 && (
                    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar text-xs pt-1">
                      <span className="text-white/40 text-[11px] font-bold flex-shrink-0">
                        Sering dicari:
                      </span>
                      {searchSuggestions.slice(0, 5).map((sugg, idx) => (
                        <button
                          key={idx}
                          onClick={() => {
                            setSearchQuery(sugg);
                            setIsSearchDropdownOpen(false);
                            saveRecentSearch({ id: `q-${sugg.toLowerCase()}`, type: "query", label: sugg });
                            performSearch(sugg);
                          }}
                          className="px-3 py-1 rounded-full bg-white/5 hover:bg-white/15 text-white/80 hover:text-white border border-white/5 text-[11px] font-medium transition cursor-pointer flex-shrink-0 flex items-center gap-1"
                        >
                          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="text-[#1ed760]">
                            <circle cx="11" cy="11" r="8"></circle>
                            <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
                          </svg>
                          <span>{sugg}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {searchQuery ? (
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                    <div className="min-w-0 max-w-full">
                      <h1 className="text-xl font-extrabold tracking-tight text-white break-words">
                        Hasil untuk “{searchQuery}”
                      </h1>
                      {searchCorrectedQuery && (
                        <div className="text-xs text-[#1ed760] font-semibold mt-1 flex flex-wrap items-center gap-1.5">
                          <span>Menampilkan hasil untuk</span>
                          <button
                            type="button"
                            onClick={() => {
                              setSearchQuery(searchCorrectedQuery);
                              setIsSearchDropdownOpen(false);
                              saveRecentSearch({ id: `q-${searchCorrectedQuery.toLowerCase()}`, type: "query", label: searchCorrectedQuery });
                              performSearch(searchCorrectedQuery);
                            }}
                            className="font-bold underline italic cursor-pointer hover:text-white transition"
                          >
                            &quot;{searchCorrectedQuery}&quot;
                          </button>
                          <span className="text-white/35">&bull;</span>
                          <button
                            type="button"
                            onClick={() => {
                              setIsSearchDropdownOpen(false);
                              performSearch(searchQuery, [], true);
                            }}
                            className="text-white/60 hover:text-white underline text-[11px] cursor-pointer transition"
                          >
                            Tetap cari &quot;{searchQuery}&quot;
                          </button>
                        </div>
                      )}
                    </div>
                    {isSearching && searchResults.length > 0 && (
                      <p role="status" className="text-xs text-[#b3b3b3]">Memperbarui hasil…</p>
                    )}
                  </div>

                  {isSearching && searchResults.length === 0 ? (
                    <div role="status" className="py-20 flex items-center justify-center">
                      <BrnsicLoader size="lg" text="Mencari lagu, artis, album, atau lirik…" />
                    </div>
                  ) : searchResults.length > 0 || searchArtists.length > 0 || searchAlbums.length > 0 ? (
                    <>
                      {/* ============================================================== */}
                      {/* VIEW: ALL (TAB "SEMUA") - SPOTIFY SPLIT & RICH MULTI-SHELF */}
                      {/* ============================================================== */}
                      {searchFilterTab === "all" && (
                        <div className="flex flex-col gap-8">
                          {/* 1. TOP RESULT & TOP SONGS SPLIT */}
                          <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
                            {/* TOP RESULT CARD */}
                            {getPackagedAudio(searchTopResult?.trackId) && (
                              <p className="col-span-12 text-xs text-[#b3b3b3]">
                                Rekaman oleh Kevin MacLeod dari{" "}
                                <a className="underline" href="https://incompetech.com/music/royalty-free/" target="_blank" rel="noreferrer">Incompetech</a>
                                {" · "}<a className="underline" href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>
                                {" · Dikemas ulang untuk streaming."}
                              </p>
                            )}
                            {searchTopResult && (
                              <div className="col-span-12 md:col-span-5 flex flex-col gap-2">
                                <span className="text-xs font-black uppercase tracking-wider text-white/50">
                                  Hasil Teratas
                                </span>

                                {searchTopResult.type === "artist" ? (
                                  /* TOP RESULT: ARTIST CARD */
                                  <div
                                    onClick={() => handlePlayArtistTopResult(searchTopResult)}
                                    className="bg-white/5 hover:bg-white/10 p-6 rounded-3xl flex flex-col justify-between group cursor-pointer transition relative border border-white/5 h-full min-h-[240px]"
                                  >
                                    <div className="w-28 h-28 sm:w-32 sm:h-32 rounded-full overflow-hidden shadow-2xl relative mb-4 ring-2 ring-transparent group-hover:ring-[#1ed760] transition duration-500">
                                      <img
                                        src={searchTopResult.avatar}
                                        alt={searchTopResult.title}
                                        onError={handleImgError}
                                        className="w-full h-full object-cover group-hover:scale-105 transition duration-500"
                                      />
                                    </div>
                                    <div className="pr-16 min-w-0 max-w-full">
                                      <h3 className="text-2xl sm:text-3xl font-black text-white tracking-tight group-hover:text-[#1ed760] transition truncate">
                                        {searchTopResult.title}
                                      </h3>
                                      <div className="flex items-center gap-2 mt-1.5">
                                        <span className="text-[11px] bg-[#1ed760] text-black font-extrabold px-2.5 py-0.5 rounded-full flex-shrink-0">
                                          Artis
                                        </span>
                                        {searchTopResult.artist &&
                                          !/^(artis|artist)$/i.test(String(searchTopResult.artist).trim()) && (
                                            <span className="text-xs text-[#b3b3b3] font-semibold truncate">
                                              {searchTopResult.artist}
                                            </span>
                                          )}
                                      </div>
                                    </div>
                                    {/* Play Artist Discography Button */}
                                    <button
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handlePlayArtistTopResult(searchTopResult);
                                      }}
                                      className="absolute bottom-6 right-6 w-14 h-14 rounded-full bg-[#1ed760] text-black shadow-2xl flex items-center justify-center hover:scale-110 active:scale-95 transition cursor-pointer"
                                      title={`Putar semua lagu ${searchTopResult.title}`}
                                    >
                                      <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
                                        <path d="M8 5v14l11-7z" />
                                      </svg>
                                    </button>
                                  </div>
                                ) : (
                                  <div className="brnsic-search-match rounded-2xl border border-white/10 bg-[#141414] p-3">
                                    <button
                                      type="button"
                                      onClick={() => playSearchedSong(searchTopResult, 0)}
                                      className="group flex w-full items-center gap-3 rounded-xl text-left"
                                      aria-label={`Putar ${searchTopResult.trackName}`}
                                      title="Putar Lagu Ini"
                                    >
                                      <img
                                        src={searchTopResult.artworkUrl100}
                                        alt=""
                                        width={56}
                                        height={56}
                                        onError={handleImgError}
                                        className="size-14 shrink-0 rounded-lg object-cover"
                                      />
                                      <span className="min-w-0 flex-1">
                                        <span className="block line-clamp-2 text-base font-extrabold leading-tight">{searchTopResult.trackName}</span>
                                        <span className="mt-1 block truncate text-sm text-[#b3b3b3]">
                                          {searchTopResult.artistName}
                                          {formatPlayCount(searchTopResult.playCount) ? ` • ${formatPlayCount(searchTopResult.playCount)}` : ""}
                                        </span>
                                        {searchTopResult.matchedLyric && (
                                          <span className="mt-1 inline-block max-w-full truncate rounded-md bg-[#1ed760]/12 px-1.5 py-0.5 text-[10.5px] font-medium text-[#1ed760]">
                                            Lirik: &ldquo;{searchTopResult.matchedLyric}&rdquo;
                                          </span>
                                        )}
                                      </span>
                                      <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-full bg-[#1ed760] text-black transition-colors group-hover:bg-[#44e17a] group-active:bg-[#18ba51]">
                                        <svg width="19" height="19" viewBox="0 0 24 24" fill="currentColor">
                                          <path d="M8 5v14l11-7z" />
                                        </svg>
                                      </span>
                                    </button>
                                    <div className="mt-3 flex flex-wrap gap-x-1 border-t border-white/10 pt-1">
                                      <button
                                        type="button"
                                        onClick={() => addToNextQueue(searchTopResult)}
                                        className="min-h-11 rounded-lg px-2.5 text-xs font-semibold text-[#d0d0d0] hover:bg-white/10 hover:text-white"
                                      >
                                        Putar berikutnya
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => addToQueueEnd(searchTopResult)}
                                        className="min-h-11 rounded-lg px-2.5 text-xs font-semibold text-[#d0d0d0] hover:bg-white/10 hover:text-white"
                                      >
                                        Tambah ke antrean
                                      </button>
                                    </div>
                                  </div>
                                )}
                              </div>
                            )}

                            {/* MATCHING SONGS LIST (TOP 4 TRACKS) */}
                            {relatedSearchResults.length > 0 && <div className={`col-span-12 ${searchTopResult ? "md:col-span-7" : "md:col-span-12"} flex flex-col gap-2`}>
                              <span className="text-xs font-black uppercase tracking-wider text-white/50">
                                {searchTopResult?.type === "artist" ? `Lagu Terpopuler ${searchTopResult.title}` : "Lagu Terkait"}
                              </span>
                              <div className="flex flex-col gap-1">
                                {relatedSearchResults.slice(0, 4).map((song, i) => (
                                  <div
                                    key={song.trackId || i}
                                    onClick={() => playSearchedSong(song, i)}
                                    className="grid grid-cols-[32px_1fr_auto_45px] items-center gap-3 p-2 rounded-xl hover:bg-white/10 cursor-pointer transition group"
                                  >
                                    <span className="text-[#b3b3b3] text-xs text-center font-medium">{i + 1}</span>
                                    <div className="flex items-center gap-3 min-w-0">
                                      <img
                                        src={song.artworkUrl100}
                                        alt="thumb"
                                        onError={handleImgError}
                                        className="w-10 h-10 rounded-lg object-cover flex-shrink-0"
                                      />
                                      <div className="min-w-0">
                                        <div className="text-sm font-semibold text-white truncate group-hover:text-[#1ed760]">
                                          {song.trackName}
                                        </div>
                                        <div className="text-xs text-[#b3b3b3] truncate">
                                          {song.artistName}
                                          {formatPlayCount(song.playCount) ? ` • ${formatPlayCount(song.playCount)}` : ""}
                                        </div>
                                        {song.matchedLyric && (
                                          <div className="text-[10.5px] text-[#1ed760]/90 truncate mt-0.5">
                                            Lirik: &ldquo;{song.matchedLyric}&rdquo;
                                          </div>
                                        )}
                                      </div>
                                    </div>
                                    <div className="flex items-center gap-1.5 flex-shrink-0">
                                      <button
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          addToQueueEnd({
                                            id: song.trackId,
                                            title: song.trackName,
                                            artist: song.artistName,
                                            album: song.album || "Single",
                                            cover: song.artworkUrl100,
                                            duration: song.duration
                                          });
                                        }}
                                        className="hidden sm:inline-flex text-[11px] px-2 py-0.5 rounded-full bg-white/10 hover:bg-[#1ed760] hover:text-black text-white font-medium transition cursor-pointer"
                                        title="Tambahkan ke antrean"
                                      >
                                        + Antrean
                                      </button>
                                      <button
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setSongActionMenu({
                                            song: {
                                              id: song.trackId,
                                              title: song.trackName,
                                              artist: song.artistName,
                                              album: song.album || "Single",
                                              cover: song.artworkUrl100,
                                              duration: song.duration
                                            }
                                          });
                                        }}
                                        className="p-1.5 text-white/60 hover:text-white hover:bg-white/10 rounded-full transition cursor-pointer"
                                        title="Opsi lagu lainnya"
                                      >
                                        <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
                                          <circle cx="5" cy="12" r="2" />
                                          <circle cx="12" cy="12" r="2" />
                                          <circle cx="19" cy="12" r="2" />
                                        </svg>
                                      </button>
                                    </div>
                                    <span className="text-xs text-[#b3b3b3] text-right">
                                      {formatTime(song.duration)}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>}
                          </div>

                          {/* 2. ARTISTS SECTION (PROFIL ARTIS SPOTIFY) */}
                          {searchArtists.length > 0 && (
                            <section className="flex flex-col gap-3 pt-2 border-t border-white/5">
                              <div className="flex items-center justify-between">
                                <h2 className="text-lg font-black text-white tracking-tight">Artis Terkait</h2>
                                <button
                                  onClick={() => setSearchFilterTab("artists")}
                                  className="text-xs text-white/50 hover:text-white font-bold transition cursor-pointer"
                                >
                                  Lihat semua
                                </button>
                              </div>
                              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3 sm:gap-4">
                                {searchArtists.slice(0, 6).map((artist) => (
                                  <div
                                    key={artist.id}
                                    onClick={() => {
                                      setSearchQuery(artist.name);
                                      performSearch(artist.name);
                                    }}
                                    className="bg-white/5 hover:bg-white/10 p-4 rounded-2xl flex flex-col items-center text-center group cursor-pointer transition border border-white/5"
                                  >
                                    <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full overflow-hidden shadow-xl mb-3 relative ring-2 ring-transparent group-hover:ring-[#1ed760] transition duration-300">
                                      <img
                                        src={artist.avatar}
                                        alt={artist.name}
                                        onError={handleImgError}
                                        className="w-full h-full object-cover group-hover:scale-105 transition duration-500"
                                      />
                                    </div>
                                    <span className="text-xs sm:text-sm font-bold text-white group-hover:text-[#1ed760] transition truncate max-w-full">
                                      {artist.name}
                                    </span>
                                    <span className="text-[10px] text-white/50 capitalize mt-0.5">
                                      Artis
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </section>
                          )}

                          {/* 3. ALBUMS SECTION (ALBUM RESMI SPOTIFY) */}
                          {searchAlbums.length > 0 && (
                            <section className="flex flex-col gap-3 pt-2 border-t border-white/5">
                              <div className="flex items-center justify-between">
                                <h2 className="text-lg font-black text-white tracking-tight">Album &amp; Single</h2>
                                <button
                                  onClick={() => setSearchFilterTab("albums")}
                                  className="text-xs text-white/50 hover:text-white font-bold transition cursor-pointer"
                                >
                                  Lihat semua
                                </button>
                              </div>
                              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-4 gap-3 sm:gap-4">
                                {searchAlbums.slice(0, 4).map((album) => (
                                  <div
                                    key={album.id}
                                    onClick={() => openAlbumView(album.name, album.artist, album.collectionId)}
                                    className="bg-white/5 hover:bg-white/10 p-3.5 rounded-2xl flex flex-col group cursor-pointer transition border border-white/5 relative"
                                  >
                                    <div className="w-full aspect-square rounded-xl overflow-hidden shadow-lg mb-3 relative">
                                      <img
                                        src={album.cover}
                                        alt={album.name}
                                        onError={handleImgError}
                                        className="w-full h-full object-cover group-hover:scale-105 transition duration-500"
                                      />
                                      <button
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          openAlbumView(album.name, album.artist, album.collectionId, true);
                                        }}
                                        className="absolute bottom-2 right-2 w-10 h-10 rounded-full bg-[#1ed760] text-black shadow-xl flex items-center justify-center opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-hover:translate-y-0 sm:translate-y-2 transition duration-300 hover:scale-105 active:scale-95 cursor-pointer"
                                        title="Putar Satu Album"
                                      >
                                        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                                          <path d="M8 5v14l11-7z" />
                                        </svg>
                                      </button>
                                    </div>
                                    <span className="text-xs sm:text-sm font-bold text-white group-hover:text-[#1ed760] transition truncate max-w-full">
                                      {album.name}
                                    </span>
                                    <span className="text-[11px] text-white/50 truncate max-w-full mt-0.5">
                                      {album.year ? `${album.year} • ` : ""}{album.artist}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </section>
                          )}

                          {/* 4. REMAINING SONGS FULL LIST */}
                          {relatedSearchResults.length > 4 && (
                            <section className="flex flex-col gap-2 pt-2 border-t border-white/5">
                              <span className="text-xs font-black uppercase tracking-wider text-white/50 mb-1">
                                Semua Lagu Lainnya
                              </span>
                              <div className="flex flex-col gap-1">
                                {relatedSearchResults.slice(4).map((song, i) => (
                                  <div
                                    key={song.trackId || i + 4}
                                    onClick={() => playSearchedSong(song, i + 4)}
                                    className="grid grid-cols-[32px_1fr_auto_45px] items-center gap-3 p-2 rounded-xl hover:bg-white/10 cursor-pointer transition group"
                                  >
                                    <span className="text-[#b3b3b3] text-xs text-center font-medium">{i + 5}</span>
                                    <div className="flex items-center gap-3 min-w-0">
                                      <img
                                        src={song.artworkUrl100}
                                        alt="thumb"
                                        onError={handleImgError}
                                        className="w-10 h-10 rounded-lg object-cover flex-shrink-0"
                                      />
                                      <div className="min-w-0">
                                        <div className="text-sm font-semibold text-white truncate group-hover:text-[#1ed760]">
                                          {song.trackName}
                                        </div>
                                        <div className="text-xs text-[#b3b3b3] truncate">
                                          {song.artistName}
                                        </div>
                                      </div>
                                    </div>
                                    <div className="flex items-center gap-1.5 flex-shrink-0">
                                      <button
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          addToQueueEnd({
                                            id: song.trackId,
                                            title: song.trackName,
                                            artist: song.artistName,
                                            album: song.album || "Single",
                                            cover: song.artworkUrl100,
                                            duration: song.duration
                                          });
                                        }}
                                        className="hidden sm:inline-flex text-xs px-2.5 py-1 rounded-full bg-white/10 hover:bg-[#1ed760] hover:text-black text-white font-medium transition cursor-pointer"
                                        title="Tambahkan ke antrean"
                                      >
                                        + Antrean
                                      </button>
                                      <button
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setSongActionMenu({
                                            song: {
                                              id: song.trackId,
                                              title: song.trackName,
                                              artist: song.artistName,
                                              album: song.album || "Single",
                                              cover: song.artworkUrl100,
                                              duration: song.duration
                                            }
                                          });
                                        }}
                                        className="p-1.5 text-white/60 hover:text-white hover:bg-white/10 rounded-full transition cursor-pointer"
                                        title="Opsi lagu lainnya"
                                      >
                                        <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
                                          <circle cx="5" cy="12" r="2" />
                                          <circle cx="12" cy="12" r="2" />
                                          <circle cx="19" cy="12" r="2" />
                                        </svg>
                                      </button>
                                    </div>
                                    <span className="text-xs text-[#b3b3b3] text-right">
                                      {formatTime(song.duration)}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </section>
                          )}
                        </div>
                      )}

                      {/* ============================================================== */}
                      {/* VIEW: ONLY SONGS (TAB "LAGU") */}
                      {/* ============================================================== */}
                      {searchFilterTab === "songs" && (
                        <div className="flex flex-col gap-2">
                          <span className="text-xs font-black uppercase tracking-wider text-white/50 mb-1">
                            Daftar Semua Lagu ({searchResults.length})
                          </span>
                          <div className="flex flex-col gap-1">
                            {searchResults.map((song, i) => (
                              <div
                                key={song.trackId || i}
                                onClick={() => playSearchedSong(song, i)}
                                className="grid grid-cols-[32px_1fr_auto_45px] items-center gap-3 p-2.5 rounded-xl hover:bg-white/10 cursor-pointer transition group"
                              >
                                <span className="text-[#b3b3b3] text-xs text-center font-medium">{i + 1}</span>
                                <div className="flex items-center gap-3 min-w-0">
                                  <img
                                    src={song.artworkUrl100}
                                    alt="thumb"
                                    onError={handleImgError}
                                    className="w-11 h-11 rounded-lg object-cover flex-shrink-0 shadow"
                                  />
                                  <div className="min-w-0">
                                    <div className="text-sm font-semibold text-white truncate group-hover:text-[#1ed760]">
                                      {song.trackName}
                                    </div>
                                    <div className="text-xs text-[#b3b3b3] truncate">
                                      {song.artistName} {song.album ? `• ${song.album}` : ""}
                                    </div>
                                  </div>
                                </div>
                                <div className="flex items-center gap-1.5 flex-shrink-0">
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      addToQueueEnd({
                                        id: song.trackId,
                                        title: song.trackName,
                                        artist: song.artistName,
                                        album: song.album || "Single",
                                        cover: song.artworkUrl100,
                                        duration: song.duration
                                      });
                                    }}
                                    className="hidden sm:inline-flex text-xs px-2.5 py-1 rounded-full bg-white/10 hover:bg-[#1ed760] hover:text-black text-white font-medium transition cursor-pointer"
                                    title="Tambahkan ke antrean"
                                  >
                                    + Antrean
                                  </button>
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setSongActionMenu({
                                        song: {
                                          id: song.trackId,
                                          title: song.trackName,
                                          artist: song.artistName,
                                          album: song.album || "Single",
                                          cover: song.artworkUrl100,
                                          duration: song.duration
                                        }
                                      });
                                    }}
                                    className="p-1.5 text-white/60 hover:text-white hover:bg-white/10 rounded-full transition cursor-pointer"
                                    title="Opsi lagu lainnya"
                                  >
                                    <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
                                      <circle cx="5" cy="12" r="2" />
                                      <circle cx="12" cy="12" r="2" />
                                      <circle cx="19" cy="12" r="2" />
                                    </svg>
                                  </button>
                                </div>
                                <span className="text-xs text-[#b3b3b3] text-right">
                                  {formatTime(song.duration)}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* ============================================================== */}
                      {/* VIEW: ONLY ARTISTS (TAB "ARTIS") */}
                      {/* ============================================================== */}
                      {searchFilterTab === "artists" && (
                        <div className="flex flex-col gap-4">
                          <span className="text-xs font-black uppercase tracking-wider text-white/50">
                            Semua Artis Terkait ({searchArtists.length})
                          </span>
                          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                            {searchArtists.map((artist) => (
                              <div
                                key={artist.id}
                                onClick={() => {
                                  setSearchQuery(artist.name);
                                  performSearch(artist.name);
                                  setSearchFilterTab("all");
                                }}
                                className="bg-white/5 hover:bg-white/10 p-5 rounded-3xl flex flex-col items-center text-center group cursor-pointer transition border border-white/5 relative"
                              >
                                <div className="w-28 h-28 sm:w-32 sm:h-32 rounded-full overflow-hidden shadow-2xl mb-4 relative ring-2 ring-transparent group-hover:ring-[#1ed760] transition duration-300">
                                  <img
                                    src={artist.avatar}
                                    alt={artist.name}
                                    onError={handleImgError}
                                    className="w-full h-full object-cover group-hover:scale-105 transition duration-500"
                                  />
                                </div>
                                <span className="text-sm sm:text-base font-bold text-white group-hover:text-[#1ed760] transition truncate max-w-full">
                                  {artist.name}
                                </span>
                                <span className="text-xs text-white/50 capitalize mt-1">
                                  {artist.genre || "Artis"}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* ============================================================== */}
                      {/* VIEW: ONLY ALBUMS (TAB "ALBUM") */}
                      {/* ============================================================== */}
                      {searchFilterTab === "albums" && (
                        <div className="flex flex-col gap-4">
                          <span className="text-xs font-black uppercase tracking-wider text-white/50">
                            Semua Album &amp; Single ({searchAlbums.length})
                          </span>
                          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                            {searchAlbums.map((album) => (
                              <div
                                key={album.id}
                                onClick={() => openAlbumView(album.name, album.artist, album.collectionId)}
                                className="bg-white/5 hover:bg-white/10 p-4 rounded-2xl flex flex-col group cursor-pointer transition border border-white/5 relative"
                              >
                                <div className="w-full aspect-square rounded-xl overflow-hidden shadow-lg mb-3 relative">
                                  <img
                                    src={album.cover}
                                    alt={album.name}
                                    onError={handleImgError}
                                    className="w-full h-full object-cover group-hover:scale-105 transition duration-500"
                                  />
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      openAlbumView(album.name, album.artist, album.collectionId, true);
                                    }}
                                    className="absolute bottom-2 right-2 w-11 h-11 rounded-full bg-[#1ed760] text-black shadow-xl flex items-center justify-center opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-hover:translate-y-0 sm:translate-y-2 transition duration-300 hover:scale-105 active:scale-95 cursor-pointer"
                                    title="Putar Satu Album"
                                  >
                                    <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                                      <path d="M8 5v14l11-7z" />
                                    </svg>
                                  </button>
                                </div>
                                <span className="text-sm font-bold text-white group-hover:text-[#1ed760] transition truncate max-w-full">
                                  {album.name}
                                </span>
                                <span className="text-xs text-white/50 truncate max-w-full mt-1">
                                  {album.year ? `${album.year} • ` : ""}{album.artist}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </>
                  ) : (
                    !isSearching && (
                      <div className="text-center py-12 text-[#b3b3b3]">
                        <p className="text-base font-bold text-white mb-1">Lagu tidak ditemukan</p>
                        <p className="text-xs max-w-sm mx-auto">
                          Coba ketik kata kunci pendek seperti &quot;bunga&quot;, &quot;berna&quot;, &quot;eval&quot;, atau nama artis favoritmu.
                        </p>
                      </div>
                    )
                  )}
                </div>
              ) : (
                <div className="flex flex-col gap-6">
                  {/* RECENT SEARCHES (SPOTIFY & YOUTUBE MUSIC STYLE) */}
                  {recentSearches.length > 0 && (
                    <div>
                      <div className="flex items-center justify-between mb-3">
                        <h2 className="text-xs font-black uppercase tracking-wider text-white/50">
                          Pencarian Terakhir
                        </h2>
                        <button
                          type="button"
                          onClick={clearRecentSearches}
                          className="text-[11px] font-bold text-white/45 hover:text-white transition cursor-pointer"
                        >
                          Hapus semua
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                        {recentSearches.slice(0, 9).map((item) => (
                          <div
                            key={item.id}
                            className="flex items-center justify-between gap-2 p-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/5 transition group"
                          >
                            <button
                              type="button"
                              onClick={() => {
                                if (item.type === "song" && item.payload) {
                                  playSearchedSong(item.payload, 0);
                                } else {
                                  setSearchQuery(item.label);
                                  setIsSearchDropdownOpen(false);
                                  performSearch(item.label);
                                }
                              }}
                              className="flex items-center gap-2.5 flex-1 min-w-0 text-left cursor-pointer"
                            >
                              {item.cover ? (
                                <img
                                  src={item.cover}
                                  alt={item.label}
                                  onError={handleImgError}
                                  className={`w-9 h-9 object-cover flex-shrink-0 ${
                                    item.type === "artist" ? "rounded-full" : "rounded-lg"
                                  }`}
                                />
                              ) : (
                                <div className="w-9 h-9 rounded-lg bg-white/10 flex items-center justify-center text-white/60 flex-shrink-0">
                                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                                    <circle cx="12" cy="12" r="9" />
                                    <polyline points="12 7 12 12 15 15" />
                                  </svg>
                                </div>
                              )}
                              <div className="min-w-0 flex-1">
                                <div className="text-xs font-bold text-white group-hover:text-[#1ed760] truncate transition">
                                  {item.label}
                                </div>
                                <div className="text-[10.5px] text-white/50 truncate">
                                  {item.subtitle || (item.type === "query" ? "Pencarian" : item.type === "artist" ? "Artis" : "Lagu")}
                                </div>
                              </div>
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                removeRecentSearch(item.id);
                              }}
                              aria-label={`Hapus ${item.label} dari pencarian terakhir`}
                              className="p-1.5 rounded-full text-white/35 hover:text-white hover:bg-white/10 transition cursor-pointer flex-shrink-0"
                            >
                              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                                <line x1="18" y1="6" x2="6" y2="18" />
                                <line x1="6" y1="6" x2="18" y2="18" />
                              </svg>
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* TRENDING QUICK SEARCH CHIPS */}
                  <div>
                    <h2 className="text-xs font-black uppercase tracking-wider text-white/50 mb-3">
                      Paling Sering Dicari Pengguna
                    </h2>
                    <div className="flex flex-wrap gap-2">
                      {[
                        "Justin Bieber",
                        "Bernadya",
                        "Helena",
                        "Welcome to the Black Parade",
                        "Sal Priadi",
                        "Coldplay",
                        "Taylor Swift",
                        "Billie Eilish",
                        "Satu Bulan",
                        "Gala Bunga Matahari",
                        "Evaluasi",
                        "Tampar",
                        "Dan...",
                        "Die With A Smile",
                        "Birds of a Feather",
                        "Queen",
                        "Oasis"
                      ].map((chip, idx) => (
                        <button
                          key={idx}
                          onClick={() => {
                            setSearchQuery(chip);
                            performSearch(chip);
                          }}
                          className="px-4 py-2 rounded-full bg-white/10 hover:bg-white/20 text-white font-bold text-xs transition border border-white/5 flex items-center gap-1.5 hover:scale-105 active:scale-95 cursor-pointer"
                        >
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                            <circle cx="11" cy="11" r="8"></circle>
                            <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
                          </svg>
                          <span>{chip}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <h1 className="text-xl font-bold text-white mb-4">Jelajahi Semua Genre</h1>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                      {GENRES.map((g, idx) => (
                        <div
                          key={idx}
                          onClick={() => {
                            if (g.name.includes("Top 50 Indonesia")) setCurrentView("top50-indo");
                            else if (g.name.includes("Paling Sering Diputar")) setCurrentView("most-played-indo");
                            else if (g.name.includes("Viral Indonesia")) setCurrentView("viral-indo");
                            else if (g.name.includes("Top Global")) setCurrentView("top50-global");
                            else handleSearchInput(g.name);
                          }}
                          className={`${g.color} h-32 rounded-xl p-4 font-black text-lg text-white relative overflow-hidden cursor-pointer shadow-lg`}
                        >
                          <span>{g.name}</span>
                          <div className="w-16 h-16 rounded-md bg-white/20 absolute -bottom-2 -right-2 rotate-25 shadow" />
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* VIEW: DEDICATED QUEUE & PLAYBACK REORDER VIEW */}
          {currentView === "queue" && (
            <div className="p-4 sm:p-6 flex flex-col gap-6 max-w-4xl mx-auto w-full">
              {/* Header */}
              <div className="flex items-center justify-between border-b border-white/10 pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-[#1ed760] animate-pulse"></span>
                    <span className="text-[10px] font-black uppercase tracking-widest text-[#1ed760]">
                      ANTREAN AKTIF &bull; GESER URUTAN
                    </span>
                  </div>
                  <h1 className="text-2xl sm:text-3xl font-black text-white mt-1">Antrean Pemutaran</h1>
                  <p className="text-xs text-[#b3b3b3] mt-0.5">
                    Tahan &amp; geser ikon titik enam atau klik tombol panah naik/turun untuk mengatur urutan lagu
                  </p>
                </div>

                <button
                  onClick={() => setCurrentView("home")}
                  className="text-xs font-bold text-[#b3b3b3] hover:text-white flex items-center gap-1.5 transition px-3 py-1.5 rounded-full bg-white/5 hover:bg-white/10"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <polyline points="15 18 9 12 15 6"></polyline>
                  </svg>
                  <span>Kembali ke Beranda</span>
                </button>
              </div>

              {/* Tab Selector: Antrean Pemutaran vs Riwayat Baru Diputar */}
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setQueueTab("queue")}
                  className={`px-4 py-2 rounded-full text-xs font-bold transition ${
                    queueTab === "queue"
                      ? "bg-white text-black shadow"
                      : "bg-white/10 text-white hover:bg-white/15"
                  }`}
                >
                  Antrean Pemutaran
                </button>
                <button
                  onClick={() => setQueueTab("history")}
                  className={`px-4 py-2 rounded-full text-xs font-bold transition flex items-center gap-2 ${
                    queueTab === "history"
                      ? "bg-white text-black shadow"
                      : "bg-white/10 text-white hover:bg-white/15"
                  }`}
                >
                  <span>Riwayat Baru Diputar (Database)</span>
                  {currentUser?.history && currentUser.history.length > 0 && (
                    <span
                      className={`text-[10px] px-2 py-0.5 rounded-full font-black ${
                        queueTab === "history" ? "bg-black/20 text-black" : "bg-[#1ed760]/20 text-[#1ed760]"
                      }`}
                    >
                      {currentUser.history.length}
                    </span>
                  )}
                </button>
              </div>

              {queueTab === "history" ? (
                <div className="flex flex-col gap-4">
                  {!currentUser ? (
                    <div className="liquid-glass rounded-3xl p-8 text-center flex flex-col items-center gap-3 border border-white/10">
                      <div className="w-12 h-12 rounded-full bg-white/10 flex items-center justify-center text-white">
                        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <circle cx="12" cy="12" r="10"></circle>
                          <polyline points="12 6 12 12 16 14"></polyline>
                        </svg>
                      </div>
                      <h3 className="text-base font-black text-white">Riwayat Tersimpan di Database</h3>
                      <p className="text-xs text-[#b3b3b3] max-w-sm">
                        Masuk dengan akun Google agar setiap lagu yang kamu dengarkan otomatis tercatat dan tersimpan rapi di database Supabase PostgreSQL.
                      </p>
                      <button
                        onClick={() => {
                          setAuthError(null);
                          setIsAuthModalOpen(true);
                        }}
                        className="py-2.5 px-6 rounded-full bg-white hover:bg-neutral-100 text-black font-extrabold text-xs transition"
                      >
                        Masuk dengan Akun Google
                      </button>
                    </div>
                  ) : currentUser.history && currentUser.history.length > 0 ? (
                    <div className="flex flex-col gap-2">
                      <div className="flex items-center justify-between text-xs text-white/50 px-2 pb-1 border-b border-white/10">
                        <span>Lagu &amp; Artis</span>
                        <span>Aktivitas</span>
                      </div>
                      {currentUser.history.map((item, idx) => (
                        <div
                          key={item.id || idx}
                          onClick={() => handlePlaySingleSongWithRadio({ title: item.title, artist: item.artist, id: item.songId })}
                          className="liquid-glass rounded-2xl p-3 flex items-center justify-between hover:bg-white/10 cursor-pointer transition group"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center text-white/60 group-hover:text-[#1ed760] group-hover:bg-[#1ed760]/10 flex-shrink-0 transition">
                              <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
                                <path d="M8 5v14l11-7z" />
                              </svg>
                            </div>
                            <div className="min-w-0">
                              <div className="text-sm font-bold text-white truncate group-hover:text-[#1ed760] transition">
                                {item.title}
                              </div>
                              <div className="text-xs text-[#b3b3b3] truncate">{item.artist}</div>
                            </div>
                          </div>
                          <div className="text-right flex flex-col items-end flex-shrink-0">
                            <span className="text-[10px] uppercase font-bold text-[#1ed760] bg-[#1ed760]/10 px-2 py-0.5 rounded-full">
                              {item.action === "like" ? "Disukai" : item.action === "complete" ? "Selesai" : "Diputar"}
                            </span>
                            <span className="text-[10px] text-white/40 mt-1">
                              {new Date(item.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="liquid-glass rounded-3xl p-8 text-center text-[#b3b3b3] text-xs border border-white/10">
                      Belum ada riwayat lagu yang tercatat. Putar lagu apa saja untuk mulai mencatat riwayat ke database Supabase!
                    </div>
                  )}
                </div>
              ) : (
                <>
                  {/* Now Playing Card */}
              <div>
                <span className="text-xs font-black uppercase tracking-wider text-white/50 block mb-2">
                  Sedang Diputar
                </span>
                <div className="liquid-glass rounded-2xl p-4 flex items-center justify-between shadow-xl border border-white/10">
                  <div className="flex items-center gap-4 min-w-0">
                    <div className="relative w-14 h-14 rounded-xl overflow-hidden flex-shrink-0 shadow-md">
                      <img
                        src={currentTrack.cover}
                        alt="thumb"
                        onError={handleImgError}
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-0 bg-black/40 flex items-center justify-center gap-0.5">
                        <span className="w-1 bg-[#1ed760] bar-1 rounded-full"></span>
                        <span className="w-1 bg-[#1ed760] bar-2 rounded-full"></span>
                        <span className="w-1 bg-[#1ed760] bar-3 rounded-full"></span>
                      </div>
                    </div>
                    <div className="min-w-0">
                      <div className="text-base font-black text-white truncate">{currentTrack.title}</div>
                      <div className="text-xs text-[#b3b3b3] truncate mt-0.5">{currentTrack.artist} • {currentTrack.album}</div>
                    </div>
                  </div>

                  <button
                    onClick={togglePlay}
                    className="w-12 h-12 rounded-full bg-[#1ed760] text-black flex items-center justify-center shadow-lg hover:scale-105 active:scale-95 transition flex-shrink-0"
                    title={isPlaying ? "Jeda" : "Putar"}
                  >
                    {isPlaying ? (
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z" />
                      </svg>
                    ) : (
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M8 5v14l11-7z" />
                      </svg>
                    )}
                  </button>
                </div>
              </div>

              {/* Upcoming Reorderable Queue */}
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black uppercase tracking-wider text-[#1ed760]">
                    Berikutnya Dalam Antrean ({Math.max(0, activeQueue.length - activeQueueIndex - 1)} lagu)
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => {
                        const pool = [...relatedQueue, ...mostPlayedIndonesia, ...indonesiaTop50];
                        const fresh = pool.filter((s) => !activeQueue.some((a) => a.title.toLowerCase() === s.title.toLowerCase()));
                        setActiveQueue((prev) => [...prev, ...fresh.slice(0, 10)]);
                      }}
                      className="text-xs font-bold text-white/70 hover:text-white px-3 py-1 rounded-full bg-white/5 hover:bg-white/10 transition"
                    >
                      + Tambah 10 Rekomendasi
                    </button>
                  </div>
                </div>

                {activeQueue.length <= activeQueueIndex + 1 ? (
                  <div className="liquid-glass rounded-2xl p-8 text-center text-[#b3b3b3]">
                    <p className="text-sm font-bold text-white mb-1">Antrean berikutnya kosong</p>
                    <p className="text-xs mb-4">
                      Lagu berikutnya akan dipilihkan secara otomatis sesuai selera musikmu ({userTaste.persona}).
                    </p>
                    <button
                      onClick={() => {
                        const pool = relatedQueue.length > 0 ? relatedQueue : (globalTrending.length > 0 ? globalTrending : (indonesiaTop50.length > 0 ? indonesiaTop50 : mostPlayedIndonesia));
                        setActiveQueue((prev) => [...prev, ...pool.slice(0, 8)]);
                      }}
                      className="px-4 py-2 rounded-full bg-[#1ed760] text-black font-black text-xs hover:scale-105 transition"
                    >
                      Isi Antrean Sekarang
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-col gap-2">
                    {activeQueue.slice(activeQueueIndex + 1).map((song, relativeIdx) => {
                      const actualIdx = activeQueueIndex + 1 + relativeIdx;
                      return (
                        <div
                          key={`${song.id || song.title}-${actualIdx}`}
                          draggable
                          onDragStart={() => setDraggedQueueIndex(actualIdx)}
                          onDragOver={(e) => {
                            e.preventDefault();
                            setDragOverQueueIndex(actualIdx);
                          }}
                          onDragEnd={() => {
                            if (
                              draggedQueueIndex !== null &&
                              dragOverQueueIndex !== null &&
                              draggedQueueIndex !== dragOverQueueIndex
                            ) {
                              reorderQueueItem(draggedQueueIndex, dragOverQueueIndex);
                            }
                            setDraggedQueueIndex(null);
                            setDragOverQueueIndex(null);
                          }}
                          className={`liquid-glass rounded-xl p-3 flex items-center justify-between transition group border border-white/5 ${
                            draggedQueueIndex === actualIdx
                              ? "opacity-30 border-[#1ed760]"
                              : dragOverQueueIndex === actualIdx
                              ? "border-[#1ed760] bg-white/10"
                              : "hover:bg-white/10"
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            {/* Drag Handle 6-dots */}
                            <div
                              className="cursor-grab active:cursor-grabbing text-white/30 hover:text-white p-1"
                              title="Tahan &amp; geser untuk ubah urutan"
                            >
                              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                                <circle cx="9" cy="6" r="2" />
                                <circle cx="15" cy="6" r="2" />
                                <circle cx="9" cy="12" r="2" />
                                <circle cx="15" cy="12" r="2" />
                                <circle cx="9" cy="18" r="2" />
                                <circle cx="15" cy="18" r="2" />
                              </svg>
                            </div>

                            <span className="text-[#b3b3b3] text-xs font-medium w-4 text-center">
                              {relativeIdx + 1}
                            </span>

                            <img
                              src={song.cover || song.artworkUrl100 || FALLBACK_COVER}
                              alt="thumb"
                              onError={handleImgError}
                              className="w-11 h-11 rounded-lg object-cover flex-shrink-0 cursor-pointer"
                              onClick={() => handlePlayFromList(song, activeQueue, actualIdx)}
                            />

                            <div
                              className="min-w-0 flex-1 cursor-pointer"
                              onClick={() => handlePlayFromList(song, activeQueue, actualIdx)}
                            >
                              <div className="flex items-center gap-2">
                                <div className="text-sm font-bold text-white truncate group-hover:text-[#1ed760] transition">
                                  {song.title || song.trackName}
                                </div>
                                {song.isSmartRecommendation && (
                                  <span className="flex-shrink-0 text-[10px] font-black px-2 py-0.5 rounded-full bg-[#1ed760]/20 text-[#1ed760] border border-[#1ed760]/40 flex items-center gap-1 shadow-sm">
                                    <span className="w-1.5 h-1.5 rounded-full bg-[#1ed760]"></span>
                                    <span>Smart Shuffle</span>
                                  </span>
                                )}
                              </div>
                              <div className="text-xs text-[#b3b3b3] truncate">{song.artist || song.artistName}</div>
                            </div>
                          </div>

                          {/* Tactile Reordering Actions (Up / Down / Remove) */}
                          <div className="flex items-center gap-1 flex-shrink-0">
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                moveQueueItem(actualIdx, "up");
                              }}
                              disabled={actualIdx <= activeQueueIndex + 1}
                              className="p-1.5 text-white/40 hover:text-white disabled:opacity-20 disabled:pointer-events-none rounded hover:bg-white/10 transition"
                              title="Geser Naik"
                            >
                              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                                <polyline points="18 15 12 9 6 15"></polyline>
                              </svg>
                            </button>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                moveQueueItem(actualIdx, "down");
                              }}
                              disabled={actualIdx >= activeQueue.length - 1}
                              className="p-1.5 text-white/40 hover:text-white disabled:opacity-20 disabled:pointer-events-none rounded hover:bg-white/10 transition"
                              title="Geser Turun"
                            >
                              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                                <polyline points="6 9 12 15 18 9"></polyline>
                              </svg>
                            </button>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                removeQueueItem(actualIdx);
                              }}
                              className="p-1.5 text-white/30 hover:text-red-400 rounded hover:bg-white/10 transition ml-1"
                              title="Hapus dari antrean"
                            >
                              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                <line x1="18" y1="6" x2="6" y2="18"></line>
                                <line x1="6" y1="6" x2="18" y2="18"></line>
                              </svg>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

          {/* VIEW: NOW PLAYING FOCUS */}
          {currentView === "now-playing" && (
            <div className="p-6">
              <div className="bg-gradient-to-b from-[#4a1219] to-black md:to-black p-6 rounded-2xl flex items-center gap-4 mb-6">
                <button
                  onClick={togglePlay}
                  className="w-14 h-14 rounded-full bg-[#1ed760] text-black flex items-center justify-center shadow-lg hover:scale-105 transition"
                >
                  {isPlaying ? (
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z" />
                    </svg>
                  ) : (
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M8 5v14l11-7z" />
                    </svg>
                  )}
                </button>
                <div className="min-w-0">
                  <span className="text-xs font-bold uppercase tracking-wider text-white/70">Sedang Diputar</span>
                  <h1 className="text-2xl sm:text-3xl font-black text-white truncate">{currentTrack.title}</h1>
                  <p className="text-sm text-[#b3b3b3]">{currentTrack.artist}</p>
                </div>
              </div>
            </div>
          )}
        </main>

        {/* --- RIGHT SIDEBAR: DESKTOP ONLY BRNSIC NOW PLAYING PANEL --- */}
        <aside
          className="hidden lg:flex bg-black border border-white/10 rounded-lg p-4 flex-col overflow-y-auto custom-scrollbar"
          ref={lyricsScrollContainerRef}
        >
          <div className="flex items-center justify-between mb-3 flex-shrink-0">
            <span className="font-bold text-sm text-white truncate">{currentTrack.title}</span>
            <button
              onClick={() => openCinema()}
              className="text-[#b3b3b3] hover:text-white p-1 transition"
              title="Layar Penuh"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <polyline points="15 3 21 3 21 9"></polyline>
                <polyline points="9 21 3 21 3 15"></polyline>
                <line x1="21" y1="3" x2="14" y2="10"></line>
                <line x1="3" y1="21" x2="10" y2="14"></line>
              </svg>
            </button>
          </div>

          {/* Brnsic Native Now Playing Artwork Card */}
          <div className="w-full aspect-square rounded-2xl overflow-hidden relative bg-[#181818] mb-4 shadow-2xl flex-shrink-0 border border-white/5 group">
            <img
              src={currentTrack.canvasImg || currentTrack.cover}
              alt={currentTrack.title}
              onError={handleImgError}
              className="w-full h-full object-cover group-hover:scale-105 transition duration-700"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />
            
            {/* Live Playing Waveform Indicator */}
            {isPlaying && (
              <div className="absolute bottom-3 right-3 bg-black/60 backdrop-blur-md px-2.5 py-1.5 rounded-full flex items-center gap-1.5 border border-white/10">
                <span className="text-[10px] font-bold text-white uppercase tracking-wider">Playing</span>
                <div className="flex items-end gap-0.5 h-3">
                  <span className="w-0.5 bg-[#1ed760] bar-1 rounded-full"></span>
                  <span className="w-0.5 bg-[#1ed760] bar-2 rounded-full"></span>
                  <span className="w-0.5 bg-[#1ed760] bar-3 rounded-full"></span>
                </div>
              </div>
            )}

            {isLoadingSong && (
              <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 px-3 py-1 rounded-full bg-black/60 backdrop-blur-md border border-white/10 flex items-center gap-2 shadow-xl animate-fadeIn">
                <span className="w-2 h-2 rounded-full bg-[#1ed760] animate-pulse"></span>
                <span className="text-white text-[11px] font-semibold">Menyiapkan audio...</span>
              </div>
            )}
          </div>

          {/* Song Info Row */}
          <div className="flex items-center justify-between mb-2 px-1">
            <div className="min-w-0 flex-1 pr-2">
              <h2
                className="font-black text-lg text-white truncate hover:underline cursor-pointer"
                onClick={() => openCinema()}
              >
                {currentTrack.title}
              </h2>
              <p className="text-xs text-[#b3b3b3] truncate mt-0.5">{currentTrack.artist}</p>
              {currentTrack.album && (
                <p
                  onClick={() => openAlbumView(currentTrack.album, currentTrack.artist, currentTrack.collectionId)}
                  className="text-[11px] text-[#1ed760] hover:underline cursor-pointer truncate mt-0.5"
                  title="Lihat & Putar Satu Album Ini"
                >
                  Album: {currentTrack.album} ↗
                </p>
              )}
            </div>
            <button
              onClick={() => toggleLike(currentTrack.id)}
              className={`p-1.5 transition ${isCurrentTrackLiked ? "text-[#1ed760]" : "text-[#b3b3b3] hover:text-white"}`}
              title={isCurrentTrackLiked ? "Hapus dari Favorit" : "Suka Lagu Ini"}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill={isCurrentTrackLiked ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2">
                <path d="M12 21.35 l -1.45 -1.32 C 5.4 15.36 2 12.28 2 8.5 C 2 5.42 4.42 3 7.5 3 c 1.74 0 3.41 0.81 4.5 2.09 C 13.09 3.81 14.76 3 16.5 3 C 19.58 3 22 5.42 22 8.5 c 0 3.78 -3.4 6.86 -8.55 11.54 L 12 21.35 Z" />
              </svg>
            </button>
          </div>

          {/* Burgundy Lyrics Preview Box */}
          <div
            onClick={() => openCinema("lyrics-only")}
            className="bg-gradient-to-br from-[#781926] to-[#450c14] rounded-2xl p-4 flex flex-col gap-2.5 cursor-pointer hover:brightness-105 transition mb-4 shadow"
          >
            <div className="flex items-center justify-between mb-1">
              <span className="text-sm font-bold text-white">
                {currentTrack.lyrics.length && !isLyricsSynced ? "Lirik tanpa sinkronisasi" : "Lirik"}
              </span>
              <span className="text-xs bg-black/40 px-2.5 py-0.5 rounded-full text-white/90 font-bold flex items-center gap-1">
                <span>Layar Penuh</span>
                <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <polyline points="15 3 21 3 21 9"></polyline>
                  <line x1="21" y1="3" x2="14" y2="10"></line>
                </svg>
              </span>
            </div>
            {(() => {
              const total = currentTrack.lyrics.length;
              if (total === 0) return <p className="text-sm text-white/75">Lirik belum tersedia.</p>;
              // Sliding window of 4 lines that dynamically follows the song's playback progress
              const startIdx = Math.max(0, Math.min(total - 4, activeLyricIdx - 1));
              const sliceCount = Math.min(4, total);
              const visible = currentTrack.lyrics.slice(startIdx, startIdx + sliceCount);

              return visible.map((l, relIdx) => {
                const actualIdx = startIdx + relIdx;
                const isActive = actualIdx === activeLyricIdx;
                return (
                  <div
                    key={`${actualIdx}-${l.time}`}
                    data-active-lyric={isActive ? "true" : undefined}
                    className={`leading-snug transition-all duration-300 ${
                      isActive
                        ? "text-white font-extrabold text-base scale-[1.02] origin-left"
                        : isLyricsSynced ? "text-white/60 font-medium text-sm" : "text-white/85 font-medium text-sm"
                    }`}
                  >
                    {l.text}
                  </div>
                );
              });
            })()}
          </div>

          {/* Smart Next Up Recommendation Preview */}
          {relatedQueue.length > 0 && (
            <div className="flex flex-col gap-2 p-3 bg-white/5 rounded-2xl border border-white/5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-white/80">Berikutnya dari Rekomendasi</span>
                <span className="text-[10px] text-[#1ed760] font-bold">Autoplay</span>
              </div>
              <div
                onClick={() => handlePlaySingleSongWithRadio(relatedQueue[0])}
                className="flex items-center gap-3 p-1.5 rounded-xl hover:bg-white/10 cursor-pointer transition"
              >
                <img
                  src={relatedQueue[0].cover}
                  alt="next"
                  onError={handleImgError}
                  className="w-9 h-9 rounded-lg object-cover flex-shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-white truncate">{relatedQueue[0].title}</div>
                  <div className="text-[10px] text-[#b3b3b3] truncate">{relatedQueue[0].artist}</div>
                </div>
              </div>
            </div>
          )}
        </aside>
      </div>

      {/* ====================================================================
          3. MASTER BOTTOM DOCK (BRNSIC STANDARD WEB LAYOUT)
          ==================================================================== */}
      <footer className="hidden md:flex h-20 items-center justify-between px-4 bg-black z-40 flex-shrink-0">
        {/* Left Column: Track Info */}
        <div className="flex items-center gap-3.5 w-[30%] min-w-[180px]">
          {hasUserStartedPlayback ? (
            <>
              <img
                src={currentTrack.cover}
                alt="thumb"
                onError={handleImgError}
                className="w-14 h-14 rounded-xl object-cover flex-shrink-0"
              />
              <div className="min-w-0 max-w-[200px] lg:max-w-[280px]">
                <div
                  onClick={() => openCinema()}
                  className="hover:underline cursor-pointer"
                >
                  <MarqueeText
                    text={currentTrack.title}
                    className="text-sm font-semibold text-white"
                  />
                </div>
                <div className="text-xs text-[#b3b3b3] truncate mt-0.5">{currentTrack.artist}</div>
                {currentTrack.album && (
                  <div
                    onClick={() => openAlbumView(currentTrack.album, currentTrack.artist, currentTrack.collectionId)}
                    className="text-[10px] text-white/50 hover:text-[#1ed760] hover:underline cursor-pointer truncate"
                  >
                    {currentTrack.album}
                  </div>
                )}
              </div>
              <button
                onClick={() => toggleLike(currentTrack.id)}
                className={`p-1.5 transition ${isCurrentTrackLiked ? "text-[#1ed760]" : "text-[#b3b3b3] hover:text-white"}`}
                title={isCurrentTrackLiked ? "Hapus dari Favorit" : "Suka Lagu Ini"}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill={isCurrentTrackLiked ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2">
                  <path d="M12 21.35 l -1.45 -1.32 C 5.4 15.36 2 12.28 2 8.5 C 2 5.42 4.42 3 7.5 3 c 1.74 0 3.41 0.81 4.5 2.09 C 13.09 3.81 14.76 3 16.5 3 C 19.58 3 22 5.42 22 8.5 c 0 3.78 -3.4 6.86 -8.55 11.54 L 12 21.35 Z" />
                </svg>
              </button>
              <button
                onClick={() => toggleDislike(currentTrack)}
                className="p-1.5 transition text-[#b3b3b3] hover:text-red-400"
                title="Tidak Suka / Sembunyikan Lagu Ini (Dislike)"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="12" cy="12" r="10"></circle>
                  <line x1="4.93" y1="4.93" x2="19.07" y2="19.07"></line>
                </svg>
              </button>
            </>
          ) : (
            <div className="flex items-center gap-3 text-white/40 text-xs">
              <div className="w-10 h-10 rounded-xl bg-white/5 flex items-center justify-center">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M12 3v10.55c-.59-.34-1.27-.55-2-.55-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4V7h4V3h-6z" />
                </svg>
              </div>
              <span className="font-semibold text-white/50">Pilih lagu untuk memutar musik</span>
            </div>
          )}
        </div>

        {/* Center Column: Official Playback Controls & Scrubber */}
        <div className="flex flex-col items-center gap-1.5 w-[40%] max-w-[720px]">
          <div className="flex items-center gap-5">
            {/* Spotify Tri-State Shuffle: Off / Standard / Smart */}
            <button
              onClick={toggleShuffleMode}
              className={`p-1.5 transition relative ${
                shuffleMode !== "off" ? "text-[#1ed760]" : "text-[#b3b3b3] hover:text-white"
              }`}
              title={
                shuffleMode === "off"
                  ? "Aktifkan Shuffle (Acak lagu)"
                  : shuffleMode === "standard"
                  ? "Shuffle Biasa Aktif: Mengacak seimbang & Fewer Repeats (Klik untuk Smart Shuffle)"
                  : "Smart Shuffle Aktif: Rekomendasi lagu disisipkan otomatis sesuai seleramu (Klik untuk Matikan)"
              }
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="16 3 21 3 21 8"></polyline>
                <line x1="4" y1="20" x2="21" y2="3"></line>
                <polyline points="21 16 21 21 16 21"></polyline>
                <line x1="15" y1="15" x2="21" y2="21"></line>
                <line x1="4" y1="4" x2="9" y2="9"></line>
              </svg>
              {shuffleMode === "standard" && (
                <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-1 h-1 bg-[#1ed760] rounded-full"></span>
              )}
              {shuffleMode === "smart" && (
                <span className="absolute -top-1 -right-1 leading-none text-[#1ed760]">
                  <svg width="8" height="8" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M12 0L14.59 9.41L24 12L14.59 14.59L12 24L9.41 14.59L0 12L9.41 9.41L12 0Z" />
                  </svg>
                </span>
              )}
            </button>

            <button onClick={playPrevSong} className="text-[#b3b3b3] hover:text-white" title="Lagu sebelumnya">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                <path d="M6 6h2v12H6zm3.5 6l8.5 6V6z" />
              </svg>
            </button>

            <button
              onClick={togglePlay}
              className="w-8 h-8 rounded-full bg-[#1ed760] hover:bg-[#1fdf64] text-black hover:scale-105 transition flex items-center justify-center shadow-md"
            >
              {isPlaying ? (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z" />
                </svg>
              ) : (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M8 5v14l11-7z" />
                </svg>
              )}
            </button>

            <button onClick={() => playNextSong(true)} className="text-[#b3b3b3] hover:text-white" title="Lagu berikutnya">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                <path d="M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z" />
              </svg>
            </button>

            {/* 3-State Repeat Button: Off / All / One */}
            <button
              onClick={() => {
                const nextMode = repeatMode === "off" ? "all" : repeatMode === "all" ? "one" : "off";
                repeatModeRef.current = nextMode;
                isAlbumLoopModeRef.current = nextMode === "all";
                setRepeatMode(nextMode);
                setIsAlbumLoopMode(nextMode === "all");
              }}
              className={`p-1 transition relative ${
                repeatMode !== "off" ? "text-[#1ed760]" : "text-[#b3b3b3] hover:text-white"
              }`}
              title={
                repeatMode === "off"
                  ? "Ulangi: Mati (Lanjut memutar lagu lain)"
                  : repeatMode === "all"
                  ? "Ulangi: Semua Lagu / Album"
                  : "Ulangi: 1 Lagu Ini"
              }
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <polyline points="17 1 21 5 17 9"></polyline>
                <path d="M3 11V9a4 4 0 0 1 4-4h14"></path>
                <polyline points="7 23 3 19 7 15"></polyline>
                <path d="M21 13v2a4 4 0 0 1-4 4H3"></path>
              </svg>
              {repeatMode === "one" && (
                <span className="absolute -top-1 -right-1 bg-[#1ed760] text-black text-[9px] font-black w-3.5 h-3.5 rounded-full flex items-center justify-center">
                  1
                </span>
              )}
              {repeatMode === "all" && (
                <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-1 h-1 bg-[#1ed760] rounded-full"></span>
              )}
            </button>
          </div>

          <PlaybackTime clock={playbackClock}>
            {(currentTime) => (
              <div className="flex items-center gap-2 w-full text-[11px] text-[#b3b3b3]">
                <span className="w-8 text-right font-medium">{formatTime(Math.floor(currentTime))}</span>
                <div
                  onClick={handleSeek}
                  onTouchStart={handleTouchSeek}
                  onTouchMove={handleTouchSeek}
                  className="flex-1 h-3 flex items-center cursor-pointer group"
                >
                  <div className="w-full h-1 bg-[#4d4d4d] rounded-full overflow-hidden relative">
                    <div
                      className="h-full bg-white transition-colors"
                      style={{ width: `${Math.min(100, (currentTime / getActiveDuration()) * 100)}%` }}
                    />
                  </div>
                </div>
                <span className="w-8 font-medium">{formatTime(getActiveDuration())}</span>
              </div>
            )}
          </PlaybackTime>
        </div>

        {/* Right Column: Brnsic Action Icons */}
        <div className="flex items-center justify-end gap-3 w-[30%] min-w-[180px]">
          {currentTrack.album && (
            <button
              onClick={() => {
                if (currentTrack.collectionId || currentTrack.album) {
                  openAlbumView(currentTrack.album, currentTrack.artist, currentTrack.collectionId);
                }
              }}
              className="text-[#b3b3b3] hover:text-white text-xs font-bold px-2 py-0.5 rounded-full border border-white/20 transition truncate max-w-[100px]"
              title="Buka Halaman Album Lagu Ini"
            >
              Album
            </button>
          )}
          <button
            onClick={() => setSongToAddToPlaylist(currentTrack)}
            title="Tambah ke Playlist"
            className="text-[#b3b3b3] hover:text-white p-1 text-xs font-bold"
          >
            + Playlist
          </button>

          <button
            onClick={() => openCinema("lyrics-only")}
            title="Lirik Lagu"
            className="text-[#1ed760] hover:scale-110 transition p-1"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"></path>
              <path d="M19 10v2a7 7 0 0 1-14 0v-2"></path>
              <line x1="12" y1="19" x2="12" y2="22"></line>
            </svg>
          </button>

          <button
            onClick={() => setCurrentView(currentView === "queue" ? "home" : "queue")}
            className={`p-1 transition ${currentView === "queue" ? "text-[#1ed760]" : "text-[#b3b3b3] hover:text-white"}`}
            title="Antrean Pemutaran (Queue)"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="8" y1="6" x2="21" y2="6"></line>
              <line x1="8" y1="12" x2="21" y2="12"></line>
              <line x1="8" y1="18" x2="21" y2="18"></line>
            </svg>
          </button>

          <button
            onClick={() => setSongActionMenu({ song: currentTrack })}
            className="p-1 text-[#b3b3b3] hover:text-white transition cursor-pointer"
            title="Opsi Lagu Saat Ini"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
              <circle cx="5" cy="12" r="2" />
              <circle cx="12" cy="12" r="2" />
              <circle cx="19" cy="12" r="2" />
            </svg>
          </button>

          <div className="flex items-center gap-2 w-28">
            <button onClick={toggleMute} className="text-[#b3b3b3] hover:text-white">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>
                <path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07"></path>
              </svg>
            </button>
            <div onClick={handleVolume} className="flex-1 h-3 flex items-center cursor-pointer group">
              <div className="w-full h-1 bg-[#4d4d4d] rounded-full overflow-hidden">
                <div
                  className="h-full bg-white group-hover:bg-[#1ed760] transition-colors"
                  style={{ width: `${isMuted ? 0 : volume * 100}%` }}
                />
              </div>
            </div>
          </div>

          <button
            onClick={() => openCinema()}
            title="Layar Penuh"
            className="text-[#b3b3b3] hover:text-white hover:scale-110 transition p-1"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <polyline points="15 3 21 3 21 9"></polyline>
              <polyline points="9 21 3 21 3 15"></polyline>
              <line x1="21" y1="3" x2="14" y2="10"></line>
              <line x1="3" y1="21" x2="10" y2="14"></line>
            </svg>
          </button>
        </div>
      </footer>

      {/* ====================================================================
          4. MOBILE & TABLET FLOATING MINI-PLAYER + LIQUID GLASS TAB BAR (IMAGE 1)
          ==================================================================== */}
      <div
        className="md:hidden fixed bottom-0 left-0 right-0 z-[45] flex flex-col pointer-events-none"
        style={{ paddingBottom: "max(14px, env(safe-area-inset-bottom))" }}
      >
        {!isMobilePlayerOpen && hasUserStartedPlayback && (
          <div
            onClick={() => setIsMobilePlayerOpen(true)}
            onTouchStart={(e) => {
              const t = e.touches[0];
              if (t) miniPlayerTouchStartRef.current = { x: t.clientX, y: t.clientY };
            }}
            onTouchEnd={(e) => {
              const start = miniPlayerTouchStartRef.current;
              miniPlayerTouchStartRef.current = null;
              if (!start) return;
              const t = e.changedTouches[0];
              if (!t) return;
              const dx = t.clientX - start.x;
              const dy = t.clientY - start.y;
              if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.5) {
                e.stopPropagation();
                if (dx < 0) playNextSong(true);
                else playPrevSong();
              }
            }}
            className="pointer-events-auto mx-3 mb-2.5 max-w-lg w-[calc(100%-24px)] self-center bg-black/95 rounded-2xl p-2.5 flex items-center justify-between shadow-2xl cursor-pointer active:scale-[0.99] transition border border-white/10"
          >
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <img
                src={currentTrack.cover}
                alt="thumb"
                onError={handleImgError}
                className="w-10 h-10 rounded-xl object-cover flex-shrink-0"
              />
              <div className="min-w-0 flex-1">
                <MarqueeText
                  text={currentTrack.title}
                  className="text-xs font-bold text-white"
                />
                <div className="text-[11px] text-[#b3b3b3] truncate flex items-center gap-1.5">
                  <span>{currentTrack.artist}</span>
                  {isPlaying && (
                    <div className="flex items-end gap-0.5 h-2">
                      <span className="w-0.5 bg-white bar-1 rounded-full"></span>
                      <span className="w-0.5 bg-white bar-2 rounded-full"></span>
                      <span className="w-0.5 bg-white bar-3 rounded-full"></span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 flex-shrink-0">
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  toggleLike(currentTrack.id);
                }}
                className={`p-1 ${isCurrentTrackLiked ? "text-[#1ed760]" : "text-[#b3b3b3]"}`}
                title="Suka Lagu Ini"
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill={isCurrentTrackLiked ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2">
                  <path d="M12 21.35 l -1.45 -1.32 C 5.4 15.36 2 12.28 2 8.5 C 2 5.42 4.42 3 7.5 3 c 1.74 0 3.41 0.81 4.5 2.09 C 13.09 3.81 14.76 3 16.5 3 C 19.58 3 22 5.42 22 8.5 c 0 3.78 -3.4 6.86 -8.55 11.54 L 12 21.35 Z" />
                </svg>
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  toggleDislike(currentTrack);
                }}
                className="p-1 text-[#b3b3b3] hover:text-red-400 active:scale-90 transition"
                title="Sembunyikan / Tidak Suka Lagu Ini (Dislike)"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="12" cy="12" r="10"></circle>
                  <line x1="4.93" y1="4.93" x2="19.07" y2="19.07"></line>
                </svg>
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  toggleShuffleMode();
                }}
                className={`p-1 transition relative ${
                  shuffleMode !== "off" ? "text-[#1ed760]" : "text-[#b3b3b3] hover:text-white"
                }`}
                title={
                  shuffleMode === "off"
                    ? "Aktifkan Shuffle (Acak)"
                    : shuffleMode === "standard"
                    ? "Shuffle Biasa Aktif: Fewer Repeats (Klik untuk Smart Shuffle)"
                    : "Smart Shuffle Aktif: Rekomendasi otomatis sesuai selera (Klik untuk Matikan)"
                }
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="16 3 21 3 21 8"></polyline>
                  <line x1="4" y1="20" x2="21" y2="3"></line>
                  <polyline points="21 16 21 21 16 21"></polyline>
                  <line x1="15" y1="15" x2="21" y2="21"></line>
                  <line x1="4" y1="4" x2="9" y2="9"></line>
                </svg>
                {shuffleMode === "standard" && (
                  <span className="absolute -bottom-0.5 left-1/2 -translate-x-1/2 w-1 h-1 bg-[#1ed760] rounded-full"></span>
                )}
                {shuffleMode === "smart" && (
                  <span className="absolute -top-0.5 -right-0.5 leading-none text-[#1ed760]">
                    <svg width="7" height="7" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M12 0L14.59 9.41L24 12L14.59 14.59L12 24L9.41 14.59L0 12L9.41 9.41L12 0Z" />
                    </svg>
                  </span>
                )}
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  togglePlay();
                }}
                className="w-9 h-9 rounded-full bg-[#1ed760] hover:bg-[#1fdf64] text-black flex items-center justify-center shadow-md active:scale-95 transition"
              >
                {isPlaying ? (
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z" />
                  </svg>
                ) : (
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M8 5v14l11-7z" />
                  </svg>
                )}
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  playNextSong();
                }}
                className="w-8 h-8 rounded-full flex items-center justify-center text-white/80 hover:text-white active:scale-95 transition"
                title="Lagu Berikutnya"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z" />
                </svg>
              </button>
            </div>
          </div>
        )}

        {/* Floating Liquid Glass Tab Bar (Mobile & iPad - Image 1) */}
        {!isMobilePlayerOpen && (
          <div className="flex justify-center px-4 w-full">
            <nav aria-label="Navigasi utama" className="pointer-events-auto bg-spotify-dark rounded-full p-1 flex items-center gap-1 shadow-[0_8px_26px_rgba(0,0,0,0.75)] border border-white/15 max-w-[340px] w-full">
              {/* Tab 1: Home */}
              <button
                onClick={() => {
                  setMobileNavTab("home");
                  setCurrentView("home");
                }}
                type="button"
                className="brnsic-nav-tab"
                aria-current={currentView === "home" ? "page" : undefined}
              >
                <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill={currentView === "home" ? "currentColor" : "none"} stroke="currentColor" strokeWidth={currentView === "home" ? "0" : "2"}>
                  <path d="M12.5 3.247a1 1 0 0 0-1 0L4 7.577V20h4.5v-6a1 1 0 0 1 1-1h5a1 1 0 0 1 1 1v6H20V7.577l-7.5-4.33z" fill={currentView === "home" ? "currentColor" : "none"} />
                </svg>
                <span>Beranda</span>
              </button>

              {/* Tab 2: Liked Songs (Heart) */}
              <button
                onClick={() => {
                  setMobileNavTab("liked");
                  setCurrentView("liked");
                }}
                type="button"
                className="brnsic-nav-tab"
                aria-current={currentView === "liked" ? "page" : undefined}
              >
                <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill={currentView === "liked" ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2">
                  <path d="M12 21.35 l -1.45 -1.32 C 5.4 15.36 2 12.28 2 8.5 C 2 5.42 4.42 3 7.5 3 c 1.74 0 3.41 0.81 4.5 2.09 C 13.09 3.81 14.76 3 16.5 3 C 19.58 3 22 5.42 22 8.5 c 0 3.78 -3.4 6.86 -8.55 11.54 L 12 21.35 Z" />
                </svg>
                <span>Disukai</span>
              </button>

              {/* Tab 3: Search (Cari) */}
              <button
                onClick={() => {
                  setMobileNavTab("search");
                  setCurrentView("search");
                }}
                type="button"
                className="brnsic-nav-tab"
                aria-current={currentView === "search" ? "page" : undefined}
              >
                <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={currentView === "search" ? "2.8" : "2"}>
                  <circle cx="11" cy="11" r="8"></circle>
                  <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
                </svg>
                <span>Cari</span>
              </button>

              {/* Tab 4: My Playlist */}
              <button
                onClick={() => {
                  setMobileNavTab("library");
                  setCurrentView("playlists");
                }}
                type="button"
                className="brnsic-nav-tab"
                aria-current={currentView === "playlists" || currentView === "custom-playlist" ? "page" : undefined}
              >
                <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={currentView === "playlists" || currentView === "custom-playlist" ? "2.5" : "2"}>
                  <path d="M9 18V5l12-2v13" />
                  <circle cx="6" cy="18" r="3" fill={currentView === "playlists" || currentView === "custom-playlist" ? "currentColor" : "none"} />
                  <circle cx="18" cy="16" r="3" fill={currentView === "playlists" || currentView === "custom-playlist" ? "currentColor" : "none"} />
                </svg>
                <span>Playlist</span>
              </button>
            </nav>
          </div>
        )}
      </div>

      {/* ====================================================================
          5. THE EXACT "LIQUID AUDIO" FULLSCREEN EXPERIENCE
          ==================================================================== */}
      {isMobilePlayerOpen && (
        <div
          onTouchStart={(e) => {
            const t = e.touches[0];
            if (t) fullPlayerTouchStartRef.current = { x: t.clientX, y: t.clientY };
          }}
          onTouchEnd={(e) => {
            const start = fullPlayerTouchStartRef.current;
            fullPlayerTouchStartRef.current = null;
            if (!start) return;
            const t = e.changedTouches[0];
            if (!t) return;
            const dx = t.clientX - start.x;
            const dy = t.clientY - start.y;
            if (dy > 90 && dy > Math.abs(dx) * 1.5 && start.y < 240) {
              setIsMobilePlayerOpen(false);
            }
          }}
          className="fixed inset-0 z-50 bg-black flex flex-col p-4 md:p-6 overflow-hidden animate-fadeIn border-0"
        >
          {/* DYNAMIC AMBIENT BLURRED ALBUM ARTWORK BACKDROP */}
          <div className="absolute inset-0 overflow-hidden pointer-events-none z-0">
            <img
              src={currentTrack.canvasImg || currentTrack.cover}
              alt="ambient-bg"
              onError={handleImgError}
              className="w-full h-full object-cover scale-150 blur-3xl opacity-45 brightness-75 contrast-125 transform transition-all duration-1000"
            />
            <div className="absolute inset-0 bg-black/70 backdrop-blur-2xl" />
            <div className="absolute inset-0 bg-gradient-to-b from-black/60 via-black/20 to-black/90" />
          </div>

          <div className="absolute top-1/4 left-1/2 -translate-x-1/2 w-[340px] md:w-[600px] h-[340px] md:h-[600px] bg-white/[0.04] rounded-full blur-[120px] pointer-events-none z-0" />

          {/* Top Bar matching Brnsic Mobile */}
          <header className="relative z-10 flex items-center justify-between pb-2 flex-shrink-0">
            <button
              onClick={() => setIsMobilePlayerOpen(false)}
              className="w-10 h-10 rounded-full liquid-glass-pill flex items-center justify-center text-white/80 hover:text-white"
              title="Tutup Player"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <polyline points="6 9 12 15 18 9"></polyline>
              </svg>
            </button>

            <div className="text-center min-w-0 px-2">
              <span className="text-[10px] font-bold text-white/50 uppercase tracking-widest block truncate">
                {repeatMode === "all" ? "MODE ULANGI (LOOP)" : "BRNSIC AUDIO PLAYER"}
              </span>
              <span className="text-xs font-black text-white truncate max-w-[200px] block">
                {currentTrack.album || currentTrack.artist}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => setIsSleepTimerModalOpen(true)}
                title="Sleep Timer (Timer Tidur)"
                className={`w-10 h-10 rounded-full liquid-glass-pill flex items-center justify-center transition relative ${
                  sleepTimerRemainingSec !== null || sleepTimerEndOfTrack
                    ? "text-[#1ed760]"
                    : "text-white/80 hover:text-white"
                }`}
              >
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path>
                </svg>
                {(sleepTimerRemainingSec !== null || sleepTimerEndOfTrack) && (
                  <span className="absolute -bottom-0.5 left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full bg-[#1ed760]"></span>
                )}
              </button>
              <button
                onClick={() => {
                  setIsMobilePlayerOpen(false);
                  setCurrentView("search");
                }}
                className="w-10 h-10 rounded-full liquid-glass-pill flex items-center justify-center text-white/80 hover:text-white"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="11" cy="11" r="8"></circle>
                  <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
                </svg>
              </button>
              <button
                type="button"
                onClick={() => openCinema()}
                className="grid size-11 shrink-0 place-items-center rounded-full liquid-glass-pill text-white/80 hover:text-white"
                aria-label="Buka mode layar penuh"
                title="Buka mode layar penuh"
              >
                <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <path d="M14 4h6v6M20 4l-6 6M10 20H4v-6m0 6 6-6" />
                </svg>
              </button>
            </div>
          </header>

          {/* Body Content by Tab */}
          <div className="relative z-10 flex-1 overflow-hidden flex flex-col pb-20">
            
            {/* TAB 1: QUEUE */}
            {mobileTab === "queue" && (
              <div className="flex-1 overflow-y-auto no-scrollbar flex flex-col gap-4 pt-2">
                <div className="flex items-center justify-between px-1">
                  <div>
                    <span className="text-[10px] font-black uppercase tracking-widest text-white/50">
                      ANTREAN AKTIF
                    </span>
                    <h2 className="text-xl font-black text-white">
                      {isAlbumLoopMode ? `Album: ${currentTrack.album}` : "Antrean & Rekomendasi"}
                    </h2>
                  </div>
                  {isAlbumLoopMode && (
                    <button
                      onClick={() => {
                        setIsAlbumLoopMode(false);
                        setRepeatMode("off");
                      }}
                      className="text-xs font-bold text-red-400 hover:text-red-300"
                    >
                      Matikan Loop Album
                    </button>
                  )}
                </div>

                {/* Now Playing Card */}
                <div className="liquid-glass-borderless rounded-2xl p-3 flex items-center justify-between shadow-lg">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="relative w-12 h-12 rounded-xl overflow-hidden flex-shrink-0">
                      <img
                        src={currentTrack.cover}
                        alt="thumb"
                        onError={handleImgError}
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-0 bg-black/40 flex items-center justify-center gap-0.5">
                        <span className="w-1 bg-white bar-1 rounded-full"></span>
                        <span className="w-1 bg-white bar-2 rounded-full"></span>
                        <span className="w-1 bg-white bar-3 rounded-full"></span>
                      </div>
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-black text-white truncate">{currentTrack.title}</div>
                      <div className="text-xs text-white/60 truncate">{currentTrack.artist}</div>
                    </div>
                  </div>
                  <button
                    onClick={togglePlay}
                    className="w-10 h-10 rounded-full bg-[#1ed760] hover:bg-[#1fdf64] text-black flex items-center justify-center shadow-md flex-shrink-0"
                  >
                    {isPlaying ? (
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z" />
                      </svg>
                    ) : (
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M8 5v14l11-7z" />
                      </svg>
                    )}
                  </button>
                </div>

                {/* Reorderable Upcoming Queue */}
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between px-1">
                    <span className="text-xs font-black uppercase tracking-wider text-[#1ed760]">
                      Berikutnya dalam Antrean ({Math.max(0, activeQueue.length - activeQueueIndex - 1)})
                    </span>
                    <span className="text-[10px] text-white/40">Geser / Panah untuk urutan</span>
                  </div>

                  {activeQueue.length <= activeQueueIndex + 1 ? (
                    <div className="liquid-glass-card rounded-xl p-6 text-center text-[#b3b3b3]">
                      <p className="text-xs font-bold text-white mb-1">Antrean berikutnya kosong</p>
                      <p className="text-[11px] mb-3">Lagu berikutnya akan otomatis menyesuaikan seleramu ({userTaste.persona})</p>
                      <button
                        onClick={() => {
                          const pool = relatedQueue.length > 0 ? relatedQueue : (globalTrending.length > 0 ? globalTrending : (indonesiaTop50.length > 0 ? indonesiaTop50 : mostPlayedIndonesia));
                          setActiveQueue((prev) => [...prev, ...pool.slice(0, 6)]);
                        }}
                        className="px-3 py-1.5 rounded-full bg-[#1ed760] text-black font-black text-xs"
                      >
                        + Isi Antrean
                      </button>
                    </div>
                  ) : (
                    activeQueue.slice(activeQueueIndex + 1).map((song, relativeIdx) => {
                      const actualIdx = activeQueueIndex + 1 + relativeIdx;
                      return (
                        <div
                          key={`${song.id || song.title}-${actualIdx}`}
                          draggable
                          onDragStart={() => setDraggedQueueIndex(actualIdx)}
                          onDragOver={(e) => {
                            e.preventDefault();
                            setDragOverQueueIndex(actualIdx);
                          }}
                          onDragEnd={() => {
                            if (
                              draggedQueueIndex !== null &&
                              dragOverQueueIndex !== null &&
                              draggedQueueIndex !== dragOverQueueIndex
                            ) {
                              reorderQueueItem(draggedQueueIndex, dragOverQueueIndex);
                            }
                            setDraggedQueueIndex(null);
                            setDragOverQueueIndex(null);
                          }}
                          className={`liquid-glass-card rounded-xl p-2.5 flex items-center justify-between transition group ${
                            draggedQueueIndex === actualIdx
                              ? "opacity-30 border border-[#1ed760]"
                              : dragOverQueueIndex === actualIdx
                              ? "border border-[#1ed760] bg-white/10"
                              : "hover:bg-white/10"
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            {/* Drag Handle 6-dots */}
                            <div
                              className="cursor-grab active:cursor-grabbing text-white/30 hover:text-white p-1"
                              title="Tahan &amp; geser urutan"
                            >
                              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                                <circle cx="9" cy="6" r="2" />
                                <circle cx="15" cy="6" r="2" />
                                <circle cx="9" cy="12" r="2" />
                                <circle cx="15" cy="12" r="2" />
                                <circle cx="9" cy="18" r="2" />
                                <circle cx="15" cy="18" r="2" />
                              </svg>
                            </div>

                            <img
                              src={song.cover || song.artworkUrl100 || FALLBACK_COVER}
                              alt="thumb"
                              onError={handleImgError}
                              className="w-10 h-10 rounded-lg object-cover flex-shrink-0 cursor-pointer"
                              onClick={() => handlePlayFromList(song, activeQueue, actualIdx)}
                            />

                            <div
                              className="min-w-0 flex-1 cursor-pointer"
                              onClick={() => handlePlayFromList(song, activeQueue, actualIdx)}
                            >
                              <div className="flex items-center gap-1.5">
                                <div className="text-xs font-bold text-white truncate">{song.title || song.trackName}</div>
                                {song.isSmartRecommendation && (
                                  <span className="flex-shrink-0 text-[9px] font-black px-1.5 py-0.5 rounded-full bg-[#1ed760]/20 text-[#1ed760] border border-[#1ed760]/40 flex items-center gap-1 shadow-sm">
                                    <span className="w-1.5 h-1.5 rounded-full bg-[#1ed760]"></span>
                                    <span>Smart</span>
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-white/50 truncate">
                                {song.artist || song.artistName}
                              </div>
                            </div>
                          </div>

                          {/* Tactile Reordering Buttons */}
                          <div className="flex items-center gap-1 flex-shrink-0">
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                moveQueueItem(actualIdx, "up");
                              }}
                              disabled={actualIdx <= activeQueueIndex + 1}
                              className="p-1 text-white/40 hover:text-white disabled:opacity-20 rounded"
                              title="Geser Naik"
                            >
                              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                                <polyline points="18 15 12 9 6 15"></polyline>
                              </svg>
                            </button>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                moveQueueItem(actualIdx, "down");
                              }}
                              disabled={actualIdx >= activeQueue.length - 1}
                              className="p-1 text-white/40 hover:text-white disabled:opacity-20 rounded"
                              title="Geser Turun"
                            >
                              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                                <polyline points="6 9 12 15 18 9"></polyline>
                              </svg>
                            </button>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                removeQueueItem(actualIdx);
                              }}
                              className="p-1 text-white/30 hover:text-red-400 rounded ml-1"
                              title="Hapus"
                            >
                              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                <line x1="18" y1="6" x2="6" y2="18"></line>
                                <line x1="6" y1="6" x2="18" y2="18"></line>
                              </svg>
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {/* TAB 2: NOW PLAYING */}
            {mobileTab === "now-playing" && (
              <div className="flex-1 flex flex-col items-center justify-between max-w-sm mx-auto w-full pt-1">
                {/* Artwork Canvas */}
                <div className="w-full aspect-square max-h-[44vh] rounded-3xl overflow-hidden relative shadow-[0_20px_50px_rgba(0,0,0,0.8)] my-auto group">
                  <img
                    src={currentTrack.canvasImg || currentTrack.cover}
                    alt={currentTrack.title}
                    onError={handleImgError}
                    className="w-full h-full object-cover transform scale-105 group-hover:scale-110 transition duration-700"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />
                  {isLoadingSong && (
                    <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 px-3.5 py-1.5 rounded-full bg-black/60 backdrop-blur-xl border border-white/15 flex items-center gap-2 shadow-2xl animate-fadeIn">
                      <span className="w-2 h-2 rounded-full bg-[#1ed760] animate-pulse"></span>
                      <span className="text-white text-[11px] font-bold tracking-wide">Menyiapkan audio...</span>
                    </div>
                  )}
                </div>

                {/* Title, Artist, & Like Button Row */}
                <div className="w-full flex items-center justify-between mt-3 px-1">
                  <div className="min-w-0 flex-1 pr-3">
                    <MarqueeText
                      text={currentTrack.title}
                      className="text-xl md:text-2xl font-black text-white tracking-tight"
                    />
                    <p className="text-xs md:text-sm text-white/60 font-medium truncate mt-0.5">{currentTrack.artist}</p>
                    {currentTrack.album && (
                      <button
                        onClick={() => {
                          setIsMobilePlayerOpen(false);
                          openAlbumView(currentTrack.album, currentTrack.artist, currentTrack.collectionId);
                        }}
                        className="text-[11px] text-[#1ed760] font-bold hover:underline truncate block mt-0.5"
                      >
                        Album: {currentTrack.album} ↗
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => toggleLike(currentTrack.id)}
                      className={`p-2 transition ${isCurrentTrackLiked ? "text-[#1ed760]" : "text-white/60 hover:text-white"}`}
                      title={isCurrentTrackLiked ? "Hapus dari Favorit" : "Suka Lagu Ini"}
                    >
                      <svg width="24" height="24" viewBox="0 0 24 24" fill={isCurrentTrackLiked ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2">
                        <path d="M12 21.35 l -1.45 -1.32 C 5.4 15.36 2 12.28 2 8.5 C 2 5.42 4.42 3 7.5 3 c 1.74 0 3.41 0.81 4.5 2.09 C 13.09 3.81 14.76 3 16.5 3 C 19.58 3 22 5.42 22 8.5 c 0 3.78 -3.4 6.86 -8.55 11.54 L 12 21.35 Z" />
                      </svg>
                    </button>
                    <button
                      onClick={() => toggleDislike(currentTrack)}
                      className="p-2 transition text-white/50 hover:text-red-400 active:scale-95"
                      title="Sembunyikan / Tidak Suka Lagu Ini (Dislike)"
                    >
                      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <circle cx="12" cy="12" r="10"></circle>
                        <line x1="4.93" y1="4.93" x2="19.07" y2="19.07"></line>
                      </svg>
                    </button>
                  </div>
                </div>

                {/* Timeline & Scrubber */}
                <PlaybackTime clock={playbackClock}>
                  {(currentTime) => (
                    <div className="w-full flex flex-col gap-1 mt-3">
                      <div
                        onClick={handleSeek}
                        onTouchStart={handleTouchSeek}
                        onTouchMove={handleTouchSeek}
                        className="w-full h-4 flex items-center cursor-pointer group"
                      >
                        <div className="w-full h-1 bg-white/20 rounded-full relative">
                          <div
                            className="h-full bg-white rounded-full transition-all"
                            style={{ width: `${Math.min(100, (currentTime / getActiveDuration()) * 100)}%` }}
                          />
                          <div
                            className="w-3.5 h-3.5 rounded-full bg-white shadow-[0_0_12px_rgba(255,255,255,0.9)] absolute top-1/2 -translate-y-1/2 -ml-1.5"
                            style={{ left: `${Math.min(100, (currentTime / getActiveDuration()) * 100)}%` }}
                          />
                        </div>
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-white/50 font-medium px-0.5">
                        <span>{formatTime(Math.floor(currentTime))}</span>
                        <span>{formatTime(getActiveDuration())}</span>
                      </div>
                    </div>
                  )}
                </PlaybackTime>

                {/* Playback Controls Bar (Spotify Standard 5 Controls) */}
                <div className="w-full flex items-center justify-between mt-2 px-2">
                  {/* Spotify Tri-State Shuffle: Off / Standard / Smart */}
                  <button
                    onClick={toggleShuffleMode}
                    className={`p-1 relative transition ${
                      shuffleMode !== "off" ? "text-[#1ed760]" : "text-white/50 hover:text-white"
                    }`}
                    title={
                      shuffleMode === "off"
                        ? "Aktifkan Shuffle (Acak)"
                        : shuffleMode === "standard"
                        ? "Shuffle Biasa Aktif: Fewer Repeats (Klik untuk Smart Shuffle)"
                        : "Smart Shuffle Aktif: Rekomendasi otomatis sesuai selera (Klik untuk Matikan)"
                    }
                  >
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="16 3 21 3 21 8"></polyline>
                      <line x1="4" y1="20" x2="21" y2="3"></line>
                      <polyline points="21 16 21 21 16 21"></polyline>
                      <line x1="15" y1="15" x2="21" y2="21"></line>
                      <line x1="4" y1="4" x2="9" y2="9"></line>
                    </svg>
                    {shuffleMode === "standard" && (
                      <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-1 h-1 bg-[#1ed760] rounded-full"></span>
                    )}
                    {shuffleMode === "smart" && (
                      <span className="absolute -top-1 -right-1 leading-none text-[#1ed760]">
                        <svg width="8" height="8" viewBox="0 0 24 24" fill="currentColor">
                          <path d="M12 0L14.59 9.41L24 12L14.59 14.59L12 24L9.41 14.59L0 12L9.41 9.41L12 0Z" />
                        </svg>
                      </span>
                    )}
                  </button>

                  <button onClick={playPrevSong} className="text-white hover:scale-110 transition p-1">
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M6 6h2v12H6zm3.5 6l8.5 6V6z" />
                    </svg>
                  </button>

                  <button
                    onClick={togglePlay}
                    className="w-16 h-16 rounded-full bg-[#1ed760] hover:bg-[#1fdf64] text-black flex items-center justify-center shadow-[0_0_35px_rgba(30,215,96,0.45)] hover:scale-105 active:scale-95 transition"
                  >
                    {isPlaying ? (
                      <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z" />
                      </svg>
                    ) : (
                      <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M8 5v14l11-7z" />
                      </svg>
                    )}
                  </button>

                  <button onClick={() => playNextSong(true)} className="text-white hover:scale-110 transition p-1">
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z" />
                    </svg>
                  </button>

                  {/* 3-State Repeat Button: Off / All / One */}
                  <button
                    onClick={() => {
                      const nextMode = repeatMode === "off" ? "all" : repeatMode === "all" ? "one" : "off";
                      repeatModeRef.current = nextMode;
                      isAlbumLoopModeRef.current = nextMode === "all";
                      setRepeatMode(nextMode);
                      setIsAlbumLoopMode(nextMode === "all");
                    }}
                    className={`p-1 relative transition ${repeatMode !== "off" ? "text-[#1ed760]" : "text-white/50 hover:text-white"}`}
                    title={
                      repeatMode === "off"
                        ? "Ulangi: Mati (Lanjut lagu lain)"
                        : repeatMode === "all"
                        ? "Ulangi: Semua Lagu"
                        : "Ulangi: 1 Lagu Ini"
                    }
                  >
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <polyline points="17 1 21 5 17 9"></polyline>
                      <path d="M3 11V9a4 4 0 0 1 4-4h14"></path>
                      <polyline points="7 23 3 19 7 15"></polyline>
                      <path d="M21 13v2a4 4 0 0 1-4 4H3"></path>
                    </svg>
                    {repeatMode === "one" && (
                      <span className="absolute -top-1 -right-1 bg-[#1ed760] text-black text-[9px] font-black w-3.5 h-3.5 rounded-full flex items-center justify-center">
                        1
                      </span>
                    )}
                    {repeatMode === "all" && (
                      <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-1 h-1 bg-[#1ed760] rounded-full"></span>
                    )}
                  </button>
                </div>

                {/* Bottom Utility Row */}
                <div className="w-full flex items-center justify-between mt-3 px-1 text-white/60">
                  <button className="flex items-center gap-2 text-xs font-semibold hover:text-white transition">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <rect x="2" y="3" width="20" height="14" rx="2" ry="2"></rect>
                      <line x1="8" y1="21" x2="16" y2="21"></line>
                      <line x1="12" y1="17" x2="12" y2="21"></line>
                    </svg>
                    <span>Brnsic Audio Engine</span>
                  </button>

                  <div className="flex items-center gap-3">
                    <button
                      onClick={() => setSongActionMenu({ song: currentTrack })}
                      className="p-1 hover:text-white transition flex items-center gap-1.5 text-xs font-semibold text-white/70 cursor-pointer"
                      title="Opsi Lagu & Antrean"
                    >
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                        <circle cx="5" cy="12" r="2" />
                        <circle cx="12" cy="12" r="2" />
                        <circle cx="19" cy="12" r="2" />
                      </svg>
                      <span>Opsi</span>
                    </button>

                    <button
                      onClick={() => setSongToAddToPlaylist(currentTrack)}
                      className="p-1 hover:text-white transition flex items-center gap-1.5 text-xs font-semibold text-white/70 cursor-pointer"
                      title="Tambah ke Playlist"
                    >
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <line x1="12" y1="5" x2="12" y2="19"></line>
                        <line x1="5" y1="12" x2="19" y2="12"></line>
                      </svg>
                      <span>Playlist</span>
                    </button>

                    <button
                      onClick={() => {
                        if (navigator.share) {
                          navigator.share({
                            title: currentTrack.title,
                            text: `Dengarkan lagu ${currentTrack.title} oleh ${currentTrack.artist} di Brnsic!`,
                            url: window.location.href
                          });
                        }
                      }}
                      className="p-1 hover:text-white transition"
                      title="Bagikan"
                    >
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <circle cx="18" cy="5" r="3"></circle>
                        <circle cx="6" cy="12" r="3"></circle>
                        <circle cx="18" cy="19" r="3"></circle>
                        <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"></line>
                        <line x1="15.41" y1="6.51" x2="8.59" y2="10.49"></line>
                      </svg>
                    </button>
                  </div>
                </div>
              </div>
            )}

          </div>

          {/* Master 3-Tab Floating Pill */}
          <footer className="fixed bottom-4 left-4 right-4 max-w-sm mx-auto h-12 bg-black/95 border border-white/10 rounded-full p-1.5 flex items-center justify-between z-30 shadow-2xl">
            <button
              onClick={() => setMobileTab("queue")}
              className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-full text-xs font-bold transition ${
                mobileTab === "queue"
                  ? "bg-white text-black shadow-md"
                  : "text-white/60 hover:text-white"
              }`}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                <path d="M3 6h18v2H3zm0 5h18v2H3zm0 5h18v2H3z" />
              </svg>
              <span>Antrean</span>
            </button>

            <button
              onClick={() => setMobileTab("now-playing")}
              className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-full text-xs font-bold transition ${
                mobileTab === "now-playing"
                  ? "bg-white text-black shadow-md"
                  : "text-white/60 hover:text-white"
              }`}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 14.5v-9l6 4.5-6 4.5z" />
              </svg>
              <span>Lagu</span>
            </button>

            <button
              onClick={() => openCinema("lyrics-only")}
              aria-haspopup="dialog"
              className="flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-full text-xs font-bold text-white/60 transition hover:text-white"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"></path>
                <path d="M19 10v2a7 7 0 0 1-14 0v-2"></path>
                <line x1="12" y1="19" x2="12" y2="22"></line>
              </svg>
              <span>Lirik</span>
            </button>
          </footer>

        </div>
      )}


      {/* ====================================================================
          7. MODAL: BUAT PLAYLIST BARU
          ==================================================================== */}
      {isCreatePlaylistModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-md liquid-glass rounded-2xl p-6 flex flex-col gap-4 border border-white/10 shadow-2xl animate-fadeIn">
            <h2 className="text-xl font-black text-white">Buat Playlist Baru</h2>
            <input
              type="text"
              placeholder="Beri nama playlist kamu (misal: Hindia & Indie)"
              value={newPlaylistName}
              onChange={(e) => setNewPlaylistName(e.target.value)}
              className="w-full h-12 rounded-xl bg-white/10 px-4 text-white text-sm outline-none border border-white/10 focus:border-[#1ed760] transition"
              autoFocus
            />
            <div className="flex items-center justify-end gap-3 mt-2">
              <button
                onClick={() => setIsCreatePlaylistModalOpen(false)}
                className="px-4 py-2 rounded-full text-xs font-bold text-white/70 hover:text-white transition"
              >
                Batal
              </button>
              <button
                onClick={handleCreatePlaylist}
                className="px-5 py-2.5 rounded-full bg-[#1ed760] text-black font-extrabold text-xs hover:scale-105 transition shadow-lg"
              >
                Simpan Playlist
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
          7.5. MODAL: OPSI & KELOLA ANTREAN LAGU (SPOTIFY-GRADE ACTION SHEET)
          ==================================================================== */}
      {songActionMenu && (
        <div
          onClick={() => setSongActionMenu(null)}
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fadeIn"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md bg-[#181818] border border-white/10 rounded-t-3xl sm:rounded-2xl p-5 sm:p-6 flex flex-col gap-3 shadow-2xl animate-slideUp sm:animate-fadeIn"
          >
            {/* Header: Track Info */}
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <div className="flex items-center gap-3.5 min-w-0 flex-1 pr-2">
                <img
                  src={songActionMenu.song.cover || songActionMenu.song.artworkUrl100 || FALLBACK_COVER}
                  alt="cover"
                  onError={handleImgError}
                  className="w-13 h-13 rounded-xl object-cover flex-shrink-0 shadow-md"
                />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-bold text-white truncate">{songActionMenu.song.title}</div>
                  <div className="text-xs text-[#b3b3b3] truncate mt-0.5">{songActionMenu.song.artist}</div>
                </div>
              </div>
              <button
                onClick={() => setSongActionMenu(null)}
                className="w-8 h-8 rounded-full bg-white/5 hover:bg-white/10 flex items-center justify-center text-white/60 hover:text-white text-lg font-bold transition cursor-pointer"
              >
                &times;
              </button>
            </div>

            {/* Menu List */}
            <div className="flex flex-col gap-1 pt-1">
              {/* Option 1: Putar Berikutnya */}
              <button
                onClick={() => {
                  addToNextQueue(songActionMenu.song);
                  setSongActionMenu(null);
                }}
                className="w-full px-4 py-3 rounded-xl hover:bg-white/10 flex items-center gap-3.5 text-left transition group cursor-pointer"
              >
                <div className="w-9 h-9 rounded-full bg-white/5 group-hover:bg-[#1ed760] group-hover:text-black text-white flex items-center justify-center transition flex-shrink-0">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <polygon points="5 4 15 12 5 20 5 4"></polygon>
                    <line x1="19" y1="5" x2="19" y2="19"></line>
                  </svg>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-bold text-white group-hover:text-[#1ed760] transition">
                    Putar Berikutnya
                  </div>
                  <div className="text-[11px] text-[#b3b3b3]">
                    Akan diputar tepat setelah lagu yang sedang berjalan saat ini
                  </div>
                </div>
              </button>

              {/* Option 2: Tambahkan ke Antrean */}
              <button
                onClick={() => {
                  addToQueueEnd(songActionMenu.song);
                  setSongActionMenu(null);
                }}
                className="w-full px-4 py-3 rounded-xl hover:bg-white/10 flex items-center gap-3.5 text-left transition group cursor-pointer"
              >
                <div className="w-9 h-9 rounded-full bg-white/5 group-hover:bg-[#1ed760] group-hover:text-black text-white flex items-center justify-center transition flex-shrink-0">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <line x1="8" y1="6" x2="21" y2="6"></line>
                    <line x1="8" y1="12" x2="21" y2="12"></line>
                    <line x1="8" y1="18" x2="21" y2="18"></line>
                    <line x1="3" y1="6" x2="3.01" y2="6"></line>
                    <line x1="3" y1="12" x2="3.01" y2="12"></line>
                    <line x1="3" y1="18" x2="3.01" y2="18"></line>
                  </svg>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-bold text-white group-hover:text-[#1ed760] transition">
                    Tambahkan ke Antrean
                  </div>
                  <div className="text-[11px] text-[#b3b3b3]">
                    Masukkan ke daftar antrean paling akhir
                  </div>
                </div>
              </button>

              {/* Option 3: Tambahkan ke Playlist */}
              <button
                onClick={() => {
                  const targetSong = songActionMenu.song;
                  setSongActionMenu(null);
                  setSongToAddToPlaylist(targetSong);
                }}
                className="w-full px-4 py-3 rounded-xl hover:bg-white/10 flex items-center gap-3.5 text-left transition group cursor-pointer"
              >
                <div className="w-9 h-9 rounded-full bg-white/5 group-hover:bg-white/20 text-white flex items-center justify-center transition flex-shrink-0">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"></path>
                    <polyline points="17 21 17 13 7 13 7 21"></polyline>
                    <polyline points="7 3 7 8 15 8"></polyline>
                  </svg>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-bold text-white">Tambahkan ke Playlist</div>
                  <div className="text-[11px] text-[#b3b3b3]">Simpan ke koleksi playlist pribadimu</div>
                </div>
              </button>

              {/* Option 4: Suka / Batal Suka */}
              <button
                onClick={() => {
                  toggleLike(songActionMenu.song.id);
                  setSongActionMenu(null);
                }}
                className="w-full px-4 py-3 rounded-xl hover:bg-white/10 flex items-center gap-3.5 text-left transition group cursor-pointer"
              >
                <div className="w-9 h-9 rounded-full bg-white/5 group-hover:bg-white/20 text-[#1ed760] flex items-center justify-center transition flex-shrink-0">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill={likedSongIds.includes(songActionMenu.song.id) ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2">
                    <path d="M12 21.35 l -1.45 -1.32 C 5.4 15.36 2 12.28 2 8.5 C 2 5.42 4.42 3 7.5 3 c 1.74 0 3.41 0.81 4.5 2.09 C 13.09 3.81 14.76 3 16.5 3 C 19.58 3 22 5.42 22 8.5 c 0 3.78 -3.4 6.86 -8.55 11.54 L 12 21.35 Z" />
                  </svg>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-bold text-white">
                    {likedSongIds.includes(songActionMenu.song.id) ? "Hapus dari Lagu Disukai" : "Sukai Lagu Ini"}
                  </div>
                  <div className="text-[11px] text-[#b3b3b3]">
                    {likedSongIds.includes(songActionMenu.song.id) ? "Dihapus dari koleksi favorit" : "Simpan ke daftar lagu favoritmu"}
                  </div>
                </div>
              </button>

              {/* Option 5: Buka Album (if album info available) */}
              {songActionMenu.song.album && songActionMenu.song.album !== "Single" && (
                <button
                  onClick={() => {
                    const s = songActionMenu.song;
                    setSongActionMenu(null);
                    openAlbumView(s.album, s.artist, s.collectionId);
                  }}
                  className="w-full px-4 py-3 rounded-xl hover:bg-white/10 flex items-center gap-3.5 text-left transition group cursor-pointer"
                >
                  <div className="w-9 h-9 rounded-full bg-white/5 group-hover:bg-white/20 text-white flex items-center justify-center transition flex-shrink-0">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <circle cx="12" cy="12" r="10"></circle>
                      <circle cx="12" cy="12" r="3"></circle>
                    </svg>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-bold text-white">Buka Album Lengkap</div>
                    <div className="text-[11px] text-[#b3b3b3] truncate">{songActionMenu.song.album}</div>
                  </div>
                </button>
              )}

              {/* Option 6: Hapus dari Playlist (if inside custom playlist) */}
              {songActionMenu.playlistId && (
                <button
                  onClick={() => {
                    handleRemoveSongFromPlaylist(songActionMenu.playlistId!, songActionMenu.song.id);
                    setSongActionMenu(null);
                  }}
                  className="w-full px-4 py-3 rounded-xl hover:bg-red-500/10 flex items-center gap-3.5 text-left transition group cursor-pointer text-red-400"
                >
                  <div className="w-9 h-9 rounded-full bg-red-500/10 group-hover:bg-red-500/20 text-red-400 flex items-center justify-center transition flex-shrink-0">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <polyline points="3 6 5 6 21 6"></polyline>
                      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                    </svg>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-bold text-red-400">Hapus dari Playlist Ini</div>
                    <div className="text-[11px] text-red-400/70">Keluarkan lagu dari playlist</div>
                  </div>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
          8. MODAL: TAMBAH KE PLAYLIST
          ==================================================================== */}
      {songToAddToPlaylist && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-md liquid-glass rounded-2xl p-6 flex flex-col gap-4 border border-white/10 shadow-2xl animate-fadeIn">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-black text-white">Tambahkan ke Playlist</h2>
              <button
                onClick={() => setSongToAddToPlaylist(null)}
                className="text-white/60 hover:text-white text-lg font-bold"
              >
                &times;
              </button>
            </div>

            <div className="flex items-center gap-3 p-2 bg-white/5 rounded-xl">
              <img
                src={songToAddToPlaylist.cover}
                alt="cover"
                onError={handleImgError}
                className="w-12 h-12 rounded-lg object-cover"
              />
              <div className="min-w-0">
                <div className="text-sm font-bold text-white truncate">{songToAddToPlaylist.title}</div>
                <div className="text-xs text-[#b3b3b3] truncate">{songToAddToPlaylist.artist}</div>
              </div>
            </div>

            <div className="flex flex-col gap-2 max-h-60 overflow-y-auto no-scrollbar">
              {userPlaylists.length === 0 ? (
                <div className="text-center py-6 text-xs text-[#b3b3b3]">
                  Belum ada playlist yang dibuat. Buat playlist baru terlebih dahulu.
                </div>
              ) : (
                userPlaylists.map((pl) => (
                  <div
                    key={pl.id}
                    onClick={() => handleAddSongToPlaylist(pl.id)}
                    className="flex items-center justify-between p-3 rounded-xl bg-white/5 hover:bg-white/10 cursor-pointer transition"
                  >
                    <span className="font-bold text-sm text-white truncate">{pl.name}</span>
                    <span className="text-xs text-[#1ed760] font-semibold">+ Tambahkan</span>
                  </div>
                ))
              )}
            </div>

            <button
              onClick={() => {
                setSongToAddToPlaylist(null);
                setIsCreatePlaylistModalOpen(true);
              }}
              className="w-full py-2.5 rounded-xl border border-dashed border-white/20 hover:border-white/40 text-xs font-bold text-white/80 hover:text-white transition"
            >
              + Buat Playlist Baru Sekarang
            </button>
          </div>
        </div>
      )}

      {/* ====================================================================
          9. MODAL: PROFIL PENGGUNA RESMI (SPOTIFY DESIGN)
          ==================================================================== */}
      {isProfileModalOpen && (
        <div
          onClick={() => setIsProfileModalOpen(false)}
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 animate-fadeIn"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-black rounded-3xl p-6 border border-white/10 shadow-2xl relative max-h-[90vh] overflow-y-auto custom-scrollbar flex flex-col gap-5"
          >
            <button
              onClick={() => setIsProfileModalOpen(false)}
              className="absolute top-4 right-4 text-white/50 hover:text-white text-xl font-bold w-9 h-9 rounded-full flex items-center justify-center hover:bg-white/10 transition z-10"
              title="Tutup"
            >
              &times;
            </button>

            {/* Spotify Hero Header */}
            <div className="flex items-center gap-4 pt-1">
              <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-[#1ed760] text-black shadow-2xl flex items-center justify-center overflow-hidden flex-shrink-0 border-2 border-[#1ed760]/40">
                <div className="grid h-full w-full place-items-center text-2xl sm:text-3xl">
                  <ProfileAvatar user={currentUser} />
                </div>
              </div>

              <div className="min-w-0 flex-1">
                <span className="text-[10px] font-black uppercase tracking-widest text-[#1ed760] block">
                  PROFIL RESMI
                </span>
                <h1 className="text-xl sm:text-2xl font-black text-white tracking-tight truncate mt-0.5">
                  {currentUser?.name || "Tamu (Belum Masuk)"}
                </h1>
                <p className="text-xs text-[#b3b3b3] truncate mt-0.5 font-medium">
                  {currentUser?.email || "Masuk dengan Google untuk simpan & sinkronkan riwayat"}
                </p>
                {currentUser && <PhotoUploadButton label="Ganti foto profil" onUpload={uploadPhoto} />}
              </div>
            </div>

            {/* Clean Bento Stats Grid (Never awkwardly line-breaks) */}
            <div className="grid grid-cols-4 gap-1 p-2.5 bg-white/5 border border-white/10 rounded-2xl text-center">
              <div className="flex flex-col py-1">
                <span className="text-base font-black text-white leading-tight">{userPlaylists.length}</span>
                <span className="text-[10px] text-[#b3b3b3] font-medium mt-0.5">Playlist</span>
              </div>
              <div className="flex flex-col py-1 border-l border-white/10">
                <span className="text-base font-black text-white leading-tight">{likedSongIds.length}</span>
                <span className="text-[10px] text-[#b3b3b3] font-medium mt-0.5">Disukai</span>
              </div>
              <div className="flex flex-col py-1 border-l border-white/10">
                <span className="text-base font-black text-white leading-tight">{dislikedTracks.length}</span>
                <span className="text-[10px] text-[#b3b3b3] font-medium mt-0.5 truncate px-0.5">Disembunyikan</span>
              </div>
              <div className="flex flex-col py-1 border-l border-white/10">
                <span className="text-base font-black text-[#1ed760] leading-tight">{userTaste.totalPlays}</span>
                <span className="text-[10px] text-[#b3b3b3] font-medium mt-0.5">Diputar</span>
              </div>
            </div>

            {/* Section: Artis Teratas */}
            <div>
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-xs font-black uppercase tracking-wider text-white/70">Artis Teratas</h3>
                <span className="text-[10px] font-semibold text-white/40">Bulan ini</span>
              </div>

              <div className="grid grid-cols-4 gap-2">
                {(() => {
                  const isInvalid = (name: string) => {
                    const l = (name || "").toLowerCase().trim();
                    return !l || l === "undefined" || l === "null" || l === "english" || l === "indonesia" || l === "unknown" || l === "various artists";
                  };

                  const weighted = Object.entries(userTaste.artistWeights)
                    .filter(([name, w]) => w > 0 && !isInvalid(name))
                    .sort((a, b) => b[1] - a[1])
                    .map(([name]) => name);

                  const preferred = userPreferredArtists.filter((a) => !isInvalid(a));
                  const combinedList = Array.from(new Set([...weighted, ...preferred]));
                  if (combinedList.length === 0) {
                    return (
                      <div className="col-span-4 text-center py-3 text-[11px] text-white/45 bg-white/5 rounded-xl border border-white/5">
                        Putar lagu dari album favoritmu untuk menampilkan artis teratasmu.
                      </div>
                    );
                  }
                  const displayArtists = combinedList.slice(0, 4);

                  return displayArtists.map((artistName) => {
                    const matchOnboarding = ONBOARDING_ARTISTS.find(
                      (a) => a.name.toLowerCase() === artistName.toLowerCase() ||
                             a.name.toLowerCase().includes(artistName.toLowerCase()) ||
                             artistName.toLowerCase().includes(a.name.toLowerCase())
                    );
                    const matchCatalog = POPULAR_SEARCH_CATALOG.find(
                      (s) => s.artist.toLowerCase().includes(artistName.toLowerCase()) ||
                             artistName.toLowerCase().includes(s.artist.toLowerCase())
                    );
                    const matchShelf = topArtistShelfTracks.find(
                      (s) => (s.artist || "").toLowerCase().includes(artistName.toLowerCase()) ||
                             artistName.toLowerCase().includes((s.artist || "").toLowerCase())
                    );

                    const photo =
                      matchOnboarding?.img ||
                      matchCatalog?.cover ||
                      matchShelf?.cover ||
                      `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(artistName)}&backgroundColor=181818&textColor=1ed760&fontWeight=900`;

                    return (
                      <div
                        key={artistName}
                        onClick={() => {
                          setIsProfileModalOpen(false);
                          setSearchQuery(artistName);
                          setCurrentView("search");
                        }}
                        className="flex flex-col items-center text-center group cursor-pointer"
                        title={`Buka artis: ${artistName}`}
                      >
                        <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-full overflow-hidden shadow-lg border border-white/10 mb-1.5 group-hover:scale-105 transition bg-[#181818]">
                          <img
                            src={photo}
                            alt={artistName}
                            onError={handleImgError}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <span className="text-[11px] font-bold text-white/90 truncate max-w-[76px] block">
                          {artistName}
                        </span>
                        <span className="text-[9px] text-[#1ed760] font-semibold">Artis</span>
                      </div>
                    );
                  });
                })()}
              </div>
            </div>

            {/* Section: Pengaturan Akun */}
            <div className="flex flex-col gap-2.5 pt-2 border-t border-white/10">
              <button
                onClick={() => {
                  setIsProfileModalOpen(false);
                  setCurrentView("disliked");
                }}
                className="w-full py-3 px-4 rounded-2xl bg-white/5 hover:bg-white/10 text-white font-bold text-xs transition flex items-center justify-between cursor-pointer border border-white/5"
              >
                <div className="flex items-center gap-2.5">
                  <div className="w-7 h-7 rounded-full bg-white/10 flex items-center justify-center text-white/80">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <circle cx="12" cy="12" r="10" />
                      <line x1="4.93" y1="4.93" x2="19.07" y2="19.07" />
                    </svg>
                  </div>
                  <span>Lagu yang Disembunyikan</span>
                </div>
                <span className="text-white/40 text-[11px] font-semibold">{dislikedTracks.length} lagu &rsaquo;</span>
              </button>

              {/* Dynamic Island Settings Card - Android APK, Windows Desktop App, & Web Desktop (>= 1024px) */}
              <div
                className={`bg-white/5 border border-white/10 rounded-2xl p-3.5 flex-col gap-2.5 ${
                  isInsideNativeApk || isInsideDesktopApp ? "flex" : "hidden lg:flex"
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#1ed760] animate-pulse"></span>
                    <span className="text-xs font-bold text-white">
                      {isInsideNativeApk
                        ? "Dynamic Island (Layar Utama)"
                        : isInsideDesktopApp
                        ? "Dynamic Island (Desktop Windows)"
                        : "Dynamic Island (Desktop & Laptop)"}
                    </span>
                  </div>
                  <button
                    onClick={() => handleToggleDynamicIsland(!isDynamicIslandEnabled)}
                    className={`w-11 h-6 rounded-full p-0.5 transition-colors duration-200 ease-in-out cursor-pointer ${
                      isDynamicIslandEnabled ? "bg-[#1ed760]" : "bg-white/20"
                    }`}
                  >
                    <div
                      className={`w-5 h-5 rounded-full transition-transform duration-200 ease-in-out ${
                        isDynamicIslandEnabled ? "translate-x-5 bg-black" : "translate-x-0 bg-white"
                      }`}
                    />
                  </button>
                </div>

                <p className="text-[11px] text-[#b3b3b3] leading-relaxed">
                  {isInsideNativeApk
                    ? "Kapsul mengambang simetris yang menyesuaikan ukuran inci & rasio layar HP kamu. Matikan jika HP sudah memiliki kapsul bawaan."
                    : isInsideDesktopApp
                    ? "Kapsul hitam pekat tanpa bingkai yang melayang langsung di tengah atas layar Windows saat lagu diputar."
                    : "Kapsul kontrol musik di halaman web. Untuk Dynamic Island 100% kapsul tanpa bingkai yang melayang di atas semua aplikasi Windows seperti di HP, pasang Brnsic Desktop."}
                </p>

                {isDynamicIslandEnabled && (
                  <div className="flex flex-col gap-2.5 pt-2 border-t border-white/10">
                    {!isInsideNativeApk && !isInsideDesktopApp && (
                      <div className="flex flex-col gap-2 pb-2.5 border-b border-white/10">
                        <a
                          href="/api/download/desktop"
                          className="w-full py-2 px-3 rounded-xl text-[11px] font-bold bg-[#1ed760] hover:bg-[#1fdf64] text-black transition flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                            <polyline points="7 10 12 15 17 10" />
                            <line x1="12" y1="15" x2="12" y2="3" />
                          </svg>
                          Unduh Brnsic Desktop Windows (.exe)
                        </a>
                        <a
                          href="/api/download/desktop?type=portable"
                          className="w-full py-1.5 px-3 rounded-xl text-[10.5px] font-semibold bg-white/8 hover:bg-white/15 text-white/85 transition text-center cursor-pointer"
                        >
                          Atau Unduh Versi Portable (.exe tanpa install)
                        </a>
                      </div>
                    )}

                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-white/70">Posisi Kapsul:</span>
                      {(isInsideNativeApk || isInsideDesktopApp) && (
                        <button
                          onClick={handleRestoreDynamicIsland}
                          className="text-[10px] font-bold text-[#1ed760] hover:underline cursor-pointer"
                        >
                          + Tampilkan Kembali
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-3 gap-1.5">
                      <button
                        onClick={() => handleChangeIslandPosition("left")}
                        className={`py-1.5 px-2 rounded-lg text-[10px] font-bold transition text-center cursor-pointer ${
                          islandPosition === "left"
                            ? "bg-[#1ed760] text-black shadow-sm"
                            : "bg-white/10 text-white/80 hover:bg-white/20"
                        }`}
                        title="Posisi kiri atas layar"
                      >
                        Kiri Atas
                      </button>
                      <button
                        onClick={() => handleChangeIslandPosition("center")}
                        className={`py-1.5 px-2 rounded-lg text-[10px] font-bold transition text-center cursor-pointer ${
                          islandPosition === "center"
                            ? "bg-[#1ed760] text-black shadow-sm"
                            : "bg-white/10 text-white/80 hover:bg-white/20"
                        }`}
                        title="Posisi tengah atas (menyesuaikan layar)"
                      >
                        Tengah
                      </button>
                      <button
                        onClick={() => handleChangeIslandPosition("right")}
                        className={`py-1.5 px-2 rounded-lg text-[10px] font-bold transition text-center cursor-pointer ${
                          islandPosition === "right"
                            ? "bg-[#1ed760] text-black shadow-sm"
                            : "bg-white/10 text-white/80 hover:bg-white/20"
                        }`}
                        title="Posisi kanan atas layar"
                      >
                        Kanan Atas
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Audio Quality Settings Card (Spotify / YouTube Music Style) */}
              <div className="bg-white/5 border border-white/10 rounded-2xl p-3.5 flex flex-col gap-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#1ed760]"></span>
                    <span className="text-xs font-bold text-white">Kualitas Audio</span>
                  </div>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#1ed760]/15 text-[#1ed760] border border-[#1ed760]/25">
                    {audioQuality === "auto"
                      ? "Otomatis"
                      : audioQuality === "low"
                      ? "Hemat ~64k"
                      : audioQuality === "normal"
                      ? "Normal ~128k"
                      : "Tinggi HD"}
                  </span>
                </div>

                <div className="grid grid-cols-4 gap-1.5">
                  {(
                    [
                      { id: "auto", label: "Otomatis" },
                      { id: "low", label: "Hemat" },
                      { id: "normal", label: "Normal" },
                      { id: "high", label: "Tinggi" }
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleChangeAudioQuality(opt.id)}
                      className={`py-1.5 px-1.5 rounded-lg text-[10px] font-bold transition text-center cursor-pointer ${
                        audioQuality === opt.id
                          ? "bg-[#1ed760] text-black shadow-sm"
                          : "bg-white/10 text-white/80 hover:bg-white/20"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <p className="text-[11px] text-[#b3b3b3] leading-relaxed">
                  {audioQuality === "auto"
                    ? "Menyesuaikan kualitas suara secara otomatis berdasarkan kecepatan internet agar tetap jernih & bebas patah-patah."
                    : audioQuality === "low"
                    ? "Hemat kuota (~64 kbps). Paling ringan & stabil saat sinyal seluler lemah."
                    : audioQuality === "normal"
                    ? "Seimbang (~128 kbps AAC). Kejernihan standar harian dengan konsumsi data ringan."
                    : "Kualitas tertinggi (~256 kbps / HD). Detail vokal & bass maksimal, cocok untuk Wi-Fi atau 4G/5G stabil."}
                </p>
              </div>

              {/* Video Visibility Toggle Card (Audio-First / Hide Video) */}
              <div className="bg-white/5 border border-white/10 rounded-2xl p-3.5 flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className={`w-2.5 h-2.5 rounded-full ${isVideoHidden ? "bg-[#1ed760]" : "bg-white/40"}`}></span>
                    <span className="text-xs font-bold text-white">Sembunyikan Video (Mode Audio)</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggleVideoHidden(!isVideoHidden)}
                    className={`w-11 h-6 rounded-full p-0.5 transition-colors duration-200 ease-in-out cursor-pointer ${
                      isVideoHidden ? "bg-[#1ed760]" : "bg-white/20"
                    }`}
                  >
                    <div
                      className={`w-5 h-5 rounded-full transition-transform duration-200 ease-in-out ${
                        isVideoHidden ? "translate-x-5 bg-black" : "translate-x-0 bg-white"
                      }`}
                    />
                  </button>
                </div>
                <p className="text-[11px] text-[#b3b3b3] leading-relaxed">
                  Menyembunyikan kotak video YouTube agar fokus mendengarkan musik &amp; audio tetap lancar tanpa patah-patah.
                </p>
              </div>

              {!isInsideNativeApk && currentUser && (
                <button
                  type="button"
                  onClick={() => {
                    setIsProfileModalOpen(false);
                    handleOpenApkWithSession();
                  }}
                  className="w-full py-3 px-4 rounded-2xl bg-[#1ed760]/12 hover:bg-[#1ed760]/20 text-[#1ed760] font-bold text-xs transition flex items-center justify-between cursor-pointer border border-[#1ed760]/25"
                >
                  <div className="flex items-center gap-2.5">
                    <div className="w-7 h-7 rounded-full bg-[#1ed760] text-black flex items-center justify-center">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" />
                        <polyline points="10 17 15 12 10 7" />
                        <line x1="15" y1="12" x2="3" y2="12" />
                      </svg>
                    </div>
                    <span>Buka APK &amp; Langsung Masuk</span>
                  </div>
                  <span className="text-[#1ed760]/80 text-[11px] font-semibold">Otomatis &rsaquo;</span>
                </button>
              )}

              {!isInsideNativeApk && (
                <button
                  onClick={() => {
                    setIsProfileModalOpen(false);
                    handleInstallClick();
                  }}
                  className="w-full py-3 px-4 rounded-2xl bg-white/5 hover:bg-white/10 text-white font-bold text-xs transition flex items-center justify-between cursor-pointer border border-white/10 hover:border-white/20"
                >
                  <div className="flex items-center gap-2.5">
                    <div className="w-7 h-7 rounded-full bg-[#1ed760]/20 text-[#1ed760] flex items-center justify-center">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                        <polyline points="7 10 12 15 17 10"></polyline>
                        <line x1="12" y1="15" x2="12" y2="3"></line>
                      </svg>
                    </div>
                    <span>Download APK Android</span>
                  </div>
                  <span className="text-[#1ed760] text-[11px] font-bold">APK Gratis &rsaquo;</span>
                </button>
              )}

              {!currentUser ? (
                <button
                  onClick={() => {
                    setIsProfileModalOpen(false);
                    setAuthError(null);
                    setIsAuthModalOpen(true);
                  }}
                  className="w-full py-3 px-4 rounded-2xl bg-white hover:bg-neutral-100 text-black font-extrabold text-xs transition flex items-center justify-center gap-2 mt-1 shadow"
                >
                  <svg className="w-4 h-4 flex-shrink-0" viewBox="0 0 24 24">
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                  </svg>
                  <span>Masuk dengan Akun Google</span>
                </button>
              ) : (
                <button
                  onClick={handleLogout}
                  className="w-full py-3 px-4 rounded-2xl bg-red-500/10 hover:bg-red-500/20 text-red-400 font-bold text-xs transition text-center cursor-pointer border border-red-500/20 active:scale-95 mt-1"
                >
                  Keluar dari Akun (Logout)
                </button>
              )}
            </div>

            <button
              onClick={() => setIsProfileModalOpen(false)}
              className="w-full py-3 rounded-full bg-white text-black font-extrabold text-xs hover:scale-105 active:scale-95 transition shadow-lg"
            >
              Tutup
            </button>
          </div>
        </div>
      )}

      {/* ====================================================================
          9B. MODAL: AUTENTIKASI GOOGLE ONLY (LOGIN VIA GOOGLE SAJA)
          ==================================================================== */}
      {isAuthModalOpen && (
        <div
          onClick={() => setIsAuthModalOpen(false)}
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 animate-fadeIn"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm liquid-glass rounded-3xl p-6 flex flex-col gap-5 border border-white/10 shadow-2xl relative"
          >
            <button
              onClick={() => setIsAuthModalOpen(false)}
              className="absolute top-4 right-4 text-white/60 hover:text-white text-lg font-bold w-8 h-8 rounded-full flex items-center justify-center hover:bg-white/10 transition"
            >
              &times;
            </button>

            {/* Header with Larger Transparent Brnsic Wordmark Logo (No Background Box) */}
            <div className="flex flex-col items-center text-center gap-2">
              <div className="relative flex items-center justify-center my-3 w-full max-w-[260px]">
                <div className="absolute inset-0 bg-[#1ed760]/20 blur-2xl rounded-full scale-110 pointer-events-none"></div>
                <img
                  src="/brand-wordmark.png"
                  alt="Brnsic"
                  className="w-full h-auto max-h-20 object-contain relative z-10 drop-shadow-[0_0_24px_rgba(30,215,96,0.45)]"
                />
              </div>
              <h2 className="text-xl sm:text-2xl font-black text-white">Masuk ke Brnsic</h2>
              <p className="text-xs text-[#b3b3b3] max-w-[260px] leading-relaxed">
                Simpan lagu favorit dan sinkronkan playlist musikmu.
              </p>
            </div>

            {/* Official Google Cloud 1-Click SSO Action */}
            <div className="flex flex-col gap-3 my-2">
              <button
                type="button"
                onClick={() => handleGoogleSignIn()}
                disabled={isAuthSubmitting}
                className="w-full py-4 px-6 rounded-full bg-white hover:bg-neutral-100 text-neutral-900 font-black text-sm flex items-center justify-center gap-3 transition shadow-[0_0_25px_rgba(255,255,255,0.25)] hover:scale-105 active:scale-95 disabled:opacity-50 cursor-pointer"
              >
                <svg className="w-5 h-5 flex-shrink-0" viewBox="0 0 24 24">
                  <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                  <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                  <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                  <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                </svg>
                <span>{isAuthSubmitting ? "Membuka Akun Google..." : "Lanjutkan dengan Google"}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
          9C. MODAL: SPOTIFY-GRADE ONBOARDING (PILIH ARTIS & GENRE FAVORIT)
          ==================================================================== */}
      {isOnboardingModalOpen && (
        <div
          onClick={handleDismissOnboarding}
          className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 animate-fadeIn"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl bg-black/95 backdrop-blur-2xl rounded-3xl p-5 sm:p-7 border border-white/10 shadow-2xl relative max-h-[92vh] flex flex-col"
          >
            <button
              onClick={handleDismissOnboarding}
              className="absolute top-4 right-4 text-white/50 hover:text-white text-xl font-bold w-9 h-9 rounded-full flex items-center justify-center hover:bg-white/10 transition z-10 cursor-pointer"
              title="Tutup"
            >
              &times;
            </button>

            {/* Header */}
            <div className="flex flex-col gap-1.5 flex-shrink-0 pr-8">
              <h2 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
                Artis apa saja yang kamu sukai?
              </h2>

              {/* Spotify Live Artist Search Bar */}
              <div className="relative mt-2">
                <input
                  type="text"
                  placeholder="Cari artis favoritmu..."
                  value={onboardingSearch}
                  onChange={(e) => setOnboardingSearch(e.target.value)}
                  className="w-full bg-[#242424] hover:bg-[#2a2a2a] focus:bg-[#242424] text-white text-xs sm:text-sm px-10 py-2.5 rounded-full border border-transparent focus:border-white outline-none placeholder-[#727272] transition"
                />
                <svg
                  className="w-4 h-4 text-[#b3b3b3] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                >
                  <circle cx="11" cy="11" r="8"></circle>
                  <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
                </svg>
                {onboardingSearch && (
                  <button
                    onClick={() => setOnboardingSearch("")}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-white/50 hover:text-white font-bold text-sm"
                  >
                    &times;
                  </button>
                )}
              </div>
            </div>

            {/* Scrollable Artists & Genres Area */}
            <div className="flex-1 overflow-y-auto custom-scrollbar my-3 pr-1">
              {/* Circular Artists Grid (Spotify UI) */}
              <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-3 sm:gap-4 pt-1">
                {ONBOARDING_ARTISTS.filter(
                  (a) =>
                    a.name.toLowerCase().includes(onboardingSearch.toLowerCase()) ||
                    a.sub.toLowerCase().includes(onboardingSearch.toLowerCase())
                ).map((artist) => {
                  const isSelected = selectedOnboardingArtists.includes(artist.name);
                  return (
                    <button
                      key={artist.name}
                      type="button"
                      onClick={() => {
                        setSelectedOnboardingArtists((prev) =>
                          isSelected ? prev.filter((a) => a !== artist.name) : [...prev, artist.name]
                        );
                      }}
                      className="flex flex-col items-center text-center group cursor-pointer transition transform active:scale-95"
                    >
                      <div className="relative w-20 h-20 sm:w-24 sm:h-24 mb-1.5">
                        <img
                          src={artist.img || `https://api.dicebear.com/7.x/identicon/svg?seed=${encodeURIComponent(artist.name)}`}
                          alt={artist.name}
                          onError={handleImgError}
                          className={`w-full h-full rounded-full object-cover transition-all duration-300 shadow-lg ${
                            isSelected
                              ? "ring-4 ring-[#1ed760] scale-95 brightness-110"
                              : "group-hover:scale-105 opacity-85 group-hover:opacity-100"
                          }`}
                        />
                        {isSelected && (
                          <div className="absolute top-0 right-0 w-6 h-6 rounded-full bg-[#1ed760] text-black font-black text-xs flex items-center justify-center shadow-lg animate-scaleIn">
                            ✓
                          </div>
                        )}
                      </div>
                      <span
                        className={`text-xs font-bold leading-tight truncate max-w-[95px] transition ${
                          isSelected ? "text-white font-extrabold" : "text-[#b3b3b3] group-hover:text-white"
                        }`}
                      >
                        {artist.name}
                      </span>
                      <span className="text-[10px] text-white/40 truncate max-w-[90px] mt-0.5">
                        {artist.sub}
                      </span>
                    </button>
                  );
                })}

                {ONBOARDING_ARTISTS.filter(
                  (a) =>
                    a.name.toLowerCase().includes(onboardingSearch.toLowerCase()) ||
                    a.sub.toLowerCase().includes(onboardingSearch.toLowerCase())
                ).length === 0 && onboardingSearch.trim() && (
                  <div className="col-span-full py-8 flex flex-col items-center justify-center text-center gap-2.5">
                    <p className="text-xs text-[#b3b3b3]">
                      Artis &ldquo;{onboardingSearch.trim()}&rdquo; belum ada di daftar pilihan cepat.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        const customName = onboardingSearch.trim();
                        if (!selectedOnboardingArtists.includes(customName)) {
                          setSelectedOnboardingArtists((prev) => [...prev, customName]);
                        }
                        setOnboardingSearch("");
                      }}
                      className="py-2 px-5 rounded-full bg-[#1ed760] hover:bg-[#1fdf64] text-black font-extrabold text-xs transition shadow cursor-pointer active:scale-95"
                    >
                      + Tambahkan &ldquo;{onboardingSearch.trim()}&rdquo; ke Artis Favorit
                    </button>
                  </div>
                )}
              </div>

              {/* Section 2: Spotify Genre Pills */}
              <div className="flex flex-wrap gap-2 mt-5 pt-4 border-t border-white/10">
                <div className="w-full text-xs font-black uppercase tracking-wider text-white/50 mb-1">
                  Genre &amp; Suasana Musik Favorit
                </div>
                {ONBOARDING_GENRES.map((genre) => {
                  const isSelected = selectedOnboardingGenres.includes(genre);
                  return (
                    <button
                      key={genre}
                      type="button"
                      onClick={() => {
                        setSelectedOnboardingGenres((prev) =>
                          isSelected ? prev.filter((g) => g !== genre) : [...prev, genre]
                        );
                      }}
                      className={`px-3.5 py-1.5 rounded-full text-xs font-bold border transition ${
                        isSelected
                          ? "bg-[#1ed760] text-black border-[#1ed760] shadow"
                          : "bg-[#242424] text-white/80 border-white/10 hover:text-white hover:bg-[#2a2a2a]"
                      }`}
                    >
                      {genre} {isSelected ? "✓" : "+"}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Actions & Sticky Bottom Bar (Spotify Clean Pill Button) */}
            <div className="flex items-center justify-center pt-3 border-t border-white/10 flex-shrink-0">
              <button
                onClick={handleOnboardingSubmit}
                disabled={
                  isOnboardingSubmitting ||
                  selectedOnboardingArtists.length + selectedOnboardingGenres.length < 3
                }
                className="py-3 px-12 rounded-full bg-white hover:bg-neutral-100 disabled:opacity-25 disabled:pointer-events-none text-black font-extrabold text-sm hover:scale-105 active:scale-95 transition shadow-2xl"
              >
                {isOnboardingSubmitting ? "Menyimpan..." : "Lanjutkan"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
          10. MODAL: DOWNLOAD APK RESMI (CLEAN, MINIMALIST & CONCISE)
          ==================================================================== */}
      {isInstallModalOpen && (
        <div
          onClick={() => setIsInstallModalOpen(false)}
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 animate-fadeIn"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xs sm:max-w-sm bg-[#181818] border border-white/10 rounded-3xl p-6 flex flex-col items-center gap-4 shadow-2xl relative text-center"
          >
            <button
              onClick={() => setIsInstallModalOpen(false)}
              className="absolute top-4 right-4 text-white/50 hover:text-white text-lg font-bold w-8 h-8 rounded-full flex items-center justify-center hover:bg-white/10 transition"
              aria-label="Tutup"
            >
              &times;
            </button>

            {/* Ambient Logo Header */}
            <div className="relative flex items-center justify-center pt-3 pb-1 w-full">
              <div className="absolute inset-0 rounded-full bg-[#1ed760]/25 blur-2xl scale-110"></div>
              <img
                src="/brand-wordmark.png"
                alt="Brnsic"
                className="w-56 sm:w-64 h-auto max-h-20 object-contain relative z-10 drop-shadow-[0_4px_24px_rgba(0,0,0,0.5)]"
              />
            </div>

            {/* ANDROID APK DOWNLOAD */}
            {installStep === "ready" && (
              <div className="w-full flex flex-col gap-4">
                <div>
                  <h2 className="text-xl font-bold text-white">Download Brnsic</h2>
                  <p className="text-xs text-[#b3b3b3] mt-1.5 leading-relaxed">
                    Putar musik di latar belakang dan kontrol dari layar kunci.
                  </p>
                </div>

                <div className="flex items-center justify-center gap-2 text-[11px] text-[#b3b3b3] font-medium">
                  <span>Android</span>
                  <span>•</span>
                  <span>{updateInfo?.apkSize || "8.9 MB"}</span>
                  <span>•</span>
                  <span>Gratis</span>
                </div>

                <div className="flex flex-col gap-2 w-full pt-1">
                  <a
                    href="/Brnsic.apk"
                    download="Brnsic.apk"
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => {
                      showToast("Mengunduh Brnsic.apk...");
                    }}
                    className="w-full py-3.5 px-5 rounded-full bg-[#1ed760] hover:bg-[#1fdf64] text-black font-extrabold text-sm hover:scale-[1.02] active:scale-[0.98] transition flex items-center justify-center gap-2 shadow-lg shadow-[#1ed760]/20 cursor-pointer"
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                      <polyline points="7 10 12 15 17 10"></polyline>
                      <line x1="12" y1="15" x2="12" y2="3"></line>
                    </svg>
                    <span>Download APK</span>
                  </a>

                  {currentUser && !isInsideNativeApk && (
                    <div className="pt-1 flex flex-col gap-1.5">
                      <button
                        type="button"
                        onClick={handleOpenApkWithSession}
                        className="w-full py-3 px-4 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 text-white font-bold text-xs transition flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" />
                          <polyline points="10 17 15 12 10 7" />
                          <line x1="15" y1="12" x2="3" y2="12" />
                        </svg>
                        <span>Sudah Terpasang? Buka &amp; Masuk Otomatis</span>
                      </button>
                      <p className="text-[10.5px] text-white/45 leading-snug">
                        Akun <span className="text-white/75">{currentUser.email}</span> langsung tersambung ke APK tanpa login ulang.
                      </p>
                    </div>
                  )}

                  <button
                    onClick={() => setIsInstallModalOpen(false)}
                    className="w-full py-2 text-xs text-[#b3b3b3] hover:text-white font-medium transition"
                  >
                    Nanti saja
                  </button>
                </div>
              </div>
            )}

            {/* STEP 4: INSTALLED SUCCESS */}
            {installStep === "installed" && (
              <div className="w-full flex flex-col gap-4 py-2">
                <div className="w-12 h-12 rounded-full bg-[#1ed760]/20 text-[#1ed760] text-xl font-black flex items-center justify-center mx-auto">
                  ✓
                </div>
                <div>
                  <h2 className="text-lg font-bold text-white">Aplikasi Terpasang</h2>
                  <p className="text-xs text-[#b3b3b3] mt-1 leading-relaxed">
                    Brnsic siap digunakan di HP kamu.
                  </p>
                </div>

                <button
                  onClick={() => setIsInstallModalOpen(false)}
                  className="w-full py-3 rounded-full bg-[#1ed760] hover:bg-[#1fdf64] text-black font-bold text-xs hover:scale-[1.02] active:scale-[0.98] transition shadow"
                >
                  Mulai Mendengarkan
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ====================================================================
          11. MODAL: NOTIFIKASI UPDATE WAJIB / FORCE UPDATE (UNCLOSABLE)
          ==================================================================== */}
      {isUpdateModalOpen && updateInfo && (
        <div
          className="fixed inset-0 z-[9999] bg-black/95 backdrop-blur-2xl flex items-center justify-center p-4 select-none animate-fadeIn"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm liquid-glass rounded-3xl p-6 sm:p-7 flex flex-col items-center gap-4 border border-[#1ed760]/30 shadow-[0_0_50px_rgba(30,215,96,0.2)] relative text-center"
          >
            {/* Ambient Logo Glow */}
            <div className="relative flex items-center justify-center my-3 w-full">
              <div className="absolute inset-0 rounded-full bg-[#1ed760]/20 blur-3xl scale-150"></div>
              <img
                src="/brand-wordmark.png"
                alt="Brnsic"
                className="w-60 sm:w-64 h-auto max-h-20 object-contain relative z-10 drop-shadow-[0_4px_25px_rgba(255,255,255,0.4)]"
              />
            </div>

            <div>
              <h2 className="text-xl font-extrabold text-white">{updateInfo.title || "Pembaruan Aplikasi Diperlukan"}</h2>
              <div className="mt-2.5 flex items-center justify-center gap-2 text-[11px] text-[#888] font-semibold">
                <span>Android</span>
                <span>•</span>
                <span>{updateInfo.apkSize || "9.1 MB"}</span>
                <span>•</span>
                <span>Wajib Diperbarui</span>
              </div>
            </div>

            <div className="w-full flex flex-col gap-2 mt-2">
              {isInsideNativeApk ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const apkUrl = `https://brnsic.vercel.app/Brnsic.apk?t=${Date.now()}`;
                      showToast("Mengunduh Brnsic.apk... Buka notifikasi untuk memasang setelah selesai");

                      // 1. Try native downloadAndInstallUpdate (v3.4+)
                      if (typeof window !== "undefined" && (window as any).BrnsicNative?.downloadAndInstallUpdate) {
                        try {
                          (window as any).BrnsicNative.downloadAndInstallUpdate(apkUrl);
                          return;
                        } catch (e) {}
                      }

                      // 2. Try native openExternalAuth (available in all installed versions v3.0+)
                      if (typeof window !== "undefined" && (window as any).BrnsicNative?.openExternalAuth) {
                        try {
                          (window as any).BrnsicNative.openExternalAuth(apkUrl);
                          return;
                        } catch (e) {}
                      }

                      // 3. Fallback: window.open or location.href
                      try {
                        window.open(apkUrl, "_system");
                      } catch (e) {}
                      window.location.href = apkUrl;
                    }}
                    className="w-full py-3.5 px-5 rounded-full bg-[#1ed760] hover:bg-[#1fdf64] text-black font-black text-sm hover:scale-[1.02] active:scale-[0.98] transition flex items-center justify-center gap-2.5 shadow-[0_0_25px_rgba(30,215,96,0.4)] cursor-pointer"
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                      <polyline points="23 4 23 10 17 10"></polyline>
                      <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path>
                    </svg>
                    <span>Perbarui Aplikasi Sekarang</span>
                  </button>
                  <p className="text-[11px] text-[#b3b3b3] mt-1.5 leading-relaxed">
                    Setelah unduhan selesai, penginstal paket akan terbuka otomatis. Jika belum terbuka, tarik notifikasi atas HP atau buka folder <span className="text-white font-bold">Download</span> lalu ketuk <span className="text-white font-bold">Brnsic.apk</span> untuk memasang pembaruan.
                  </p>
                </>
              ) : (
                <button
                  onClick={async () => {
                    try {
                      localStorage.setItem("brnsic_app_version", updateInfo.version);
                      if ("caches" in window) {
                        const keys = await caches.keys();
                        await Promise.all(keys.map((k) => caches.delete(k)));
                      }
                      if ("serviceWorker" in navigator) {
                        const regs = await navigator.serviceWorker.getRegistrations();
                        for (const reg of regs) {
                          await reg.update().catch(() => {});
                        }
                      }
                    } catch (e) {}
                    window.location.reload();
                  }}
                  className="w-full py-3.5 px-5 rounded-full bg-[#1ed760] hover:bg-[#1fdf64] text-black font-black text-sm hover:scale-[1.02] active:scale-[0.98] transition flex items-center justify-center gap-2.5 shadow-[0_0_25px_rgba(30,215,96,0.4)] cursor-pointer"
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <polyline points="23 4 23 10 17 10"></polyline>
                    <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path>
                  </svg>
                  <span>Perbarui Aplikasi Sekarang</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
          11C. MODAL: TEMAN & TUKAR PLAYLIST
          ==================================================================== */}
      {isFriendsModalOpen && (
        <div
          onClick={() => {
            setIsFriendsModalOpen(false);
            setSharePlaylistTarget(null);
          }}
          className="fixed inset-0 z-[997] bg-black/85 backdrop-blur-md flex items-end sm:items-center justify-center p-3 sm:p-4 animate-fadeIn"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-[#0d0d0f] border border-white/15 rounded-3xl p-5 shadow-2xl flex flex-col gap-4 max-h-[85vh] overflow-hidden"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-black text-white">
                  {sharePlaylistTarget ? `Kirim "${sharePlaylistTarget.name}"` : "Teman & Tukar Playlist"}
                </h3>
                <p className="text-xs text-[#b3b3b3]">
                  {sharePlaylistTarget
                    ? "Pilih teman untuk menerima playlist ini"
                    : "Berteman dan saling bertukar playlist musik"}
                </p>
              </div>
              <button
                onClick={() => {
                  setIsFriendsModalOpen(false);
                  setSharePlaylistTarget(null);
                }}
                className="w-8 h-8 rounded-full bg-white/10 text-white/70 hover:text-white flex items-center justify-center text-sm font-bold"
              >
                ✕
              </button>
            </div>

            {!sharePlaylistTarget && (
              <div className="flex bg-[#161618] p-1 rounded-full border border-white/10">
                <button
                  type="button"
                  onClick={() => setFriendsTab("friends")}
                  className={`flex-1 py-2 rounded-full text-xs font-bold transition ${
                    friendsTab === "friends" ? "bg-[#1ed760] text-black" : "text-white/70 hover:text-white"
                  }`}
                >
                  Teman ({friendsList.length})
                  {incomingFriendRequests.length > 0 ? ` • +${incomingFriendRequests.length}` : ""}
                </button>
                <button
                  type="button"
                  onClick={() => setFriendsTab("inbox")}
                  className={`flex-1 py-2 rounded-full text-xs font-bold transition ${
                    friendsTab === "inbox" ? "bg-[#1ed760] text-black" : "text-white/70 hover:text-white"
                  }`}
                >
                  Playlist Masuk ({receivedShares.filter((s) => s.status === "pending").length})
                </button>
              </div>
            )}

            <div className="flex-1 overflow-y-auto custom-scrollbar flex flex-col gap-3 pr-1">
              {friendsTab === "friends" || sharePlaylistTarget ? (
                <>
                  {!sharePlaylistTarget && (
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={friendSearchQuery}
                        onChange={(e) => {
                          const val = e.target.value;
                          setFriendSearchQuery(val);
                          if (val.trim().length >= 2) {
                            loadFriendsAndShares(val);
                          } else {
                            setFriendSearchResults([]);
                          }
                        }}
                        placeholder="Cari nama atau email pengguna..."
                        className="flex-1 bg-[#161618] border border-white/10 focus:border-[#1ed760] rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-white/40 outline-none"
                      />
                    </div>
                  )}

                  {/* Search Results */}
                  {!sharePlaylistTarget && friendSearchQuery.trim().length >= 2 && (
                    <div className="flex flex-col gap-1.5">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-white/45">
                        Hasil Pencarian
                      </span>
                      {friendSearchResults.length === 0 ? (
                        <p className="text-xs text-white/40 py-2">Pengguna tidak ditemukan.</p>
                      ) : (
                        friendSearchResults.map((u) => (
                          <div
                            key={u.id}
                            className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-white/5 border border-white/10"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div className="w-8 h-8 rounded-full bg-[#1ed760] text-black font-bold text-xs flex items-center justify-center flex-shrink-0">
                                {(u.name?.[0] || u.email?.[0] || "U").toUpperCase()}
                              </div>
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-white truncate">{u.name}</div>
                                <div className="text-[10px] text-white/45 truncate">{u.email}</div>
                              </div>
                            </div>
                            {u.relation === "friend" ? (
                              <span className="text-[10px] font-bold text-[#1ed760] px-2.5 py-1 rounded-full bg-[#1ed760]/15">
                                Teman
                              </span>
                            ) : u.relation === "outgoing" ? (
                              <span className="text-[10px] font-bold text-white/50 px-2.5 py-1 rounded-full bg-white/10">
                                Terkirim
                              </span>
                            ) : u.relation === "incoming" ? (
                              <button
                                onClick={() => handleFriendAction("accept", { friendshipId: u.friendshipId })}
                                className="text-[10px] font-bold text-black bg-[#1ed760] px-3 py-1 rounded-full cursor-pointer"
                              >
                                Terima
                              </button>
                            ) : (
                              <button
                                onClick={() => handleFriendAction("request", { targetUserId: u.id })}
                                className="text-[10px] font-bold text-black bg-white hover:bg-[#1ed760] px-3 py-1 rounded-full transition cursor-pointer"
                              >
                                + Tambah
                              </button>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  )}

                  {/* Incoming Friend Requests */}
                  {!sharePlaylistTarget && incomingFriendRequests.length > 0 && (
                    <div className="flex flex-col gap-1.5">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[#1ed760]">
                        Permintaan Pertemanan ({incomingFriendRequests.length})
                      </span>
                      {incomingFriendRequests.map((reqUser) => (
                        <div
                          key={reqUser.friendshipId}
                          className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#1ed760]/10 border border-[#1ed760]/25"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-8 h-8 rounded-full bg-[#1ed760] text-black font-bold text-xs flex items-center justify-center flex-shrink-0">
                              {(reqUser.name?.[0] || "U").toUpperCase()}
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-white truncate">{reqUser.name}</div>
                              <div className="text-[10px] text-white/50 truncate">{reqUser.email}</div>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 flex-shrink-0">
                            <button
                              onClick={() => handleFriendAction("accept", { friendshipId: reqUser.friendshipId })}
                              className="text-[10px] font-bold bg-[#1ed760] text-black px-2.5 py-1 rounded-full cursor-pointer"
                            >
                              Terima
                            </button>
                            <button
                              onClick={() => handleFriendAction("reject", { friendshipId: reqUser.friendshipId })}
                              className="text-[10px] font-bold bg-white/10 text-white/70 px-2.5 py-1 rounded-full cursor-pointer"
                            >
                              Tolak
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Friends List */}
                  <div className="flex flex-col gap-1.5">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-white/45">
                      Daftar Teman
                    </span>
                    {isFriendsLoading && friendsList.length === 0 ? (
                      <p className="text-xs text-white/40 py-4 text-center">Memuat...</p>
                    ) : friendsList.length === 0 ? (
                      <p className="text-xs text-white/40 py-4 text-center">
                        Belum ada teman. Cari nama atau email pengguna di atas untuk berteman.
                      </p>
                    ) : (
                      friendsList.map((f) => (
                        <div
                          key={f.id}
                          className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-white/5 border border-white/10"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-8 h-8 rounded-full bg-[#1ed760] text-black font-bold text-xs flex items-center justify-center flex-shrink-0">
                              {(f.name?.[0] || f.email?.[0] || "U").toUpperCase()}
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-white truncate">{f.name}</div>
                              <div className="text-[10px] text-white/45 truncate">{f.email}</div>
                            </div>
                          </div>
                          {sharePlaylistTarget ? (
                            <button
                              onClick={() => handleSendPlaylistToFriend(f.id, sharePlaylistTarget)}
                              className="text-[11px] font-bold bg-[#1ed760] text-black px-3 py-1.5 rounded-full hover:bg-[#1fdf64] transition cursor-pointer flex-shrink-0"
                            >
                              Kirim
                            </button>
                          ) : (
                            <div className="flex items-center gap-1.5 flex-shrink-0">
                              {userPlaylists.length > 0 && (
                                <button
                                  onClick={() => {
                                    setSharePlaylistTarget(userPlaylists[0]);
                                  }}
                                  className="text-[10px] font-bold bg-[#1ed760]/15 text-[#1ed760] hover:bg-[#1ed760]/25 px-2.5 py-1 rounded-full transition cursor-pointer"
                                  title="Kirim playlist ke teman ini"
                                >
                                  Kirim Playlist
                                </button>
                              )}
                              <button
                                onClick={() => handleFriendAction("remove", { friendshipId: f.friendshipId })}
                                className="text-[10px] font-bold bg-white/10 text-white/60 hover:text-red-400 px-2 py-1 rounded-full transition cursor-pointer"
                                title="Hapus teman"
                              >
                                ✕
                              </button>
                            </div>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </>
              ) : (
                /* Tab 2: Received Playlist Shares */
                <div className="flex flex-col gap-2">
                  {receivedShares.length === 0 ? (
                    <p className="text-xs text-white/40 py-6 text-center">
                      Belum ada playlist yang dikirim temanmu.
                    </p>
                  ) : (
                    receivedShares.map((sh) => {
                      const songsArr = Array.isArray(sh.songs) ? sh.songs : [];
                      return (
                        <div
                          key={sh.id}
                          className="p-3 rounded-2xl bg-white/5 border border-white/10 flex flex-col gap-2.5"
                        >
                          <div className="flex items-center gap-3">
                            <div className="w-11 h-11 rounded-xl bg-[#161618] border border-white/10 overflow-hidden flex-shrink-0 flex items-center justify-center text-[#1ed760] font-black">
                              {sh.playlistCover ? (
                                <img src={sh.playlistCover} alt="" className="w-full h-full object-cover" />
                              ) : (
                                "B"
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-bold text-white truncate">{sh.playlistName}</div>
                              <div className="text-[11px] text-white/50 truncate">
                                Dari {sh.sender?.name || "Teman"} • {songsArr.length} lagu
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            {songsArr.length > 0 && (
                              <button
                                onClick={() => {
                                  handlePlayFromList(songsArr[0], songsArr, 0);
                                  setIsFriendsModalOpen(false);
                                }}
                                className="flex-1 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-white text-[11px] font-bold transition cursor-pointer"
                              >
                                Putar
                              </button>
                            )}
                            {sh.status === "pending" ? (
                              <>
                                <button
                                  onClick={() => handleRespondShare("accept", sh.id)}
                                  className="flex-1 py-1.5 rounded-full bg-[#1ed760] hover:bg-[#1fdf64] text-black text-[11px] font-bold transition cursor-pointer"
                                >
                                  Simpan Playlist
                                </button>
                                <button
                                  onClick={() => handleRespondShare("decline", sh.id)}
                                  className="px-3 py-1.5 rounded-full bg-white/10 text-white/60 hover:text-red-400 text-[11px] font-bold transition cursor-pointer"
                                >
                                  Hapus
                                </button>
                              </>
                            ) : (
                              <span className="text-[10px] font-bold text-[#1ed760] px-2.5">Tersimpan ✓</span>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
          11B. MODAL: SLEEP TIMER (PENGATUR WAKTU TIDUR)
          ==================================================================== */}
      {isSleepTimerModalOpen && (
        <div
          onClick={() => setIsSleepTimerModalOpen(false)}
          className="fixed inset-0 z-[998] bg-black/80 backdrop-blur-md flex items-end sm:items-center justify-center p-4 animate-fadeIn"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-[#121212] border border-white/15 rounded-3xl p-5 shadow-2xl flex flex-col gap-3"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-black text-white">Sleep Timer</h3>
                <p className="text-xs text-[#b3b3b3]">
                  {sleepTimerEndOfTrack
                    ? "Berhenti otomatis di akhir lagu ini"
                    : sleepTimerRemainingSec !== null
                      ? `Berhenti dalam ${Math.floor(sleepTimerRemainingSec / 60)}m ${String(sleepTimerRemainingSec % 60).padStart(2, "0")}d`
                      : "Hentikan musik otomatis saat kamu tertidur"}
                </p>
              </div>
              <button
                onClick={() => setIsSleepTimerModalOpen(false)}
                className="w-8 h-8 rounded-full bg-white/10 text-white/70 hover:text-white flex items-center justify-center text-sm font-bold"
              >
                ✕
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              {[15, 30, 45, 60].map((mins) => (
                <button
                  key={mins}
                  onClick={() => {
                    setSleepTimerEndOfTrack(false);
                    setSleepTimerRemainingSec(mins * 60);
                    setIsSleepTimerModalOpen(false);
                    showToast(`Sleep Timer diatur: ${mins} menit`);
                  }}
                  className="py-2.5 px-3 rounded-xl bg-white/10 hover:bg-[#1ed760] hover:text-black text-white text-xs font-bold transition"
                >
                  {mins} Menit
                </button>
              ))}
            </div>

            <button
              onClick={() => {
                setSleepTimerRemainingSec(null);
                setSleepTimerEndOfTrack(true);
                setIsSleepTimerModalOpen(false);
                showToast("Sleep Timer diatur: Akhir lagu ini");
              }}
              className={`w-full py-2.5 px-3 rounded-xl text-xs font-bold transition ${
                sleepTimerEndOfTrack
                  ? "bg-[#1ed760] text-black"
                  : "bg-white/10 hover:bg-white/20 text-white"
              }`}
            >
              Akhir Lagu Ini
            </button>

            {(sleepTimerRemainingSec !== null || sleepTimerEndOfTrack) && (
              <button
                onClick={() => {
                  setSleepTimerRemainingSec(null);
                  setSleepTimerEndOfTrack(false);
                  setIsSleepTimerModalOpen(false);
                  showToast("Sleep Timer dimatikan");
                }}
                className="w-full py-2.5 px-3 rounded-xl bg-red-500/20 hover:bg-red-500/30 text-red-400 text-xs font-bold transition"
              >
                Matikan Timer
              </button>
            )}
          </div>
        </div>
      )}

      {/* ====================================================================
          12. TOAST: NOTIFIKASI INTERAKTIF SHUFFLE, TASTE MODE & UNDO
          ==================================================================== */}
      {shuffleToast && (
        <div
          className={`fixed top-5 sm:top-6 left-1/2 -translate-x-1/2 z-[999] animate-fadeIn max-w-[92vw] ${
            toastUndo ? "pointer-events-auto" : "pointer-events-none"
          }`}
        >
          <div className="bg-black/95 border border-white/20 px-4 py-2.5 rounded-full shadow-[0_10px_35px_rgba(0,0,0,0.85)] backdrop-blur-xl flex items-center gap-2.5 text-xs font-bold text-white max-w-md text-center">
            <span className="w-2 h-2 rounded-full bg-[#1ed760] animate-pulse flex-shrink-0"></span>
            <span className="truncate">{shuffleToast}</span>
            {toastUndo && (
              <button
                onClick={() => {
                  const fn = toastUndo.action;
                  setShuffleToast(null);
                  setToastUndo(null);
                  if (shuffleToastTimeoutRef.current) clearTimeout(shuffleToastTimeoutRef.current);
                  fn();
                }}
                className="ml-1 px-2.5 py-0.5 rounded-full bg-[#1ed760] text-black font-black text-[11px] hover:bg-[#1fdf64] active:scale-95 transition flex-shrink-0 cursor-pointer"
              >
                {toastUndo.label}
              </button>
            )}
          </div>
        </div>
      )}

        </>
      )}

    </div>
  );
}
