/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useCallback, useEffect } from 'react';
import { Upload, Search, BarChart3, Users, ChevronDown, ChevronUp, Filter, Info, FileJson, Sparkles, Cloud, Database, TrendingUp, ArrowUpDown, ArrowUp, ArrowDown, LogIn, LogOut, RefreshCw, CheckCircle2, AlertCircle } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import { auth, googleProvider, isAdminUser } from './firebase';
import {
  clearAllSeasonsFromCloud,
  clearCachedSeasons,
  deleteSeasonFromCloud,
  fetchAllSeasonsFromCloud,
  saveSeasonToCloud,
  SeasonCloudMeta,
} from './seasonStorage';

// --- Types ---

interface Pokemon {
  id: string;
  pokemon: string;
  form: string;
  type1: string;
  type2: string;
  category: string;
  terastal: string;
  item: string;
}

interface TeamRecord {
  rank: number;
  rating_value: number | null;
  team: Pokemon[];
}

interface SeasonData {
  season: string;
  season_number: number;
  rule: string;
  teams: TeamRecord[];
}

interface AnalysisResult {
  names: string[];
  count: number;
  percentage: number;
  bestRank: number;
}

// --- Type Effectiveness Data ---

const TYPES = [
  "ノーマル", "ほのお", "みず", "くさ", "でんき", "こおり", "かくとう", "どく", "じめん",
  "ひこう", "エスパー", "むし", "いわ", "ゴースト", "ドラゴン", "あく", "はがね", "フェアリー"
];

const typeColors: Record<string, string> = {
  "ノーマル": "bg-slate-400 text-white",
  "ほのお": "bg-red-500 text-white",
  "みず": "bg-blue-500 text-white",
  "くさ": "bg-green-500 text-white",
  "でんき": "bg-yellow-400 text-slate-900 border border-yellow-500/20",
  "こおり": "bg-cyan-400 text-slate-900 border border-cyan-500/20",
  "かくとう": "bg-orange-600 text-white",
  "どく": "bg-purple-500 text-white",
  "じめん": "bg-amber-600 text-white",
  "ひこう": "bg-indigo-400 text-white",
  "エスパー": "bg-pink-500 text-white",
  "むし": "bg-lime-500 text-white",
  "いわ": "bg-yellow-600 text-white",
  "ゴースト": "bg-violet-700 text-white",
  "ドラゴン": "bg-indigo-700 text-white",
  "あく": "bg-stone-700 text-white",
  "はがね": "bg-slate-500 text-white",
  "フェアリー": "bg-rose-400 text-white",
};

// typeRelations[攻撃][防御] = 倍率
const typeRelations: Record<string, Record<string, number>> = {
  "ノーマル": { "いわ": 0.5, "ゴースト": 0, "はがね": 0.5 },
  "ほのお": { "ほのお": 0.5, "みず": 0.5, "くさ": 2, "こおり": 2, "むし": 2, "いわ": 0.5, "ドラゴン": 0.5, "はがね": 2 },
  "みず": { "ほのお": 2, "みず": 0.5, "くさ": 0.5, "じめん": 2, "いわ": 2, "ドラゴン": 0.5 },
  "くさ": { "ほのお": 0.5, "みず": 2, "くさ": 0.5, "どく": 0.5, "じめん": 2, "ひこう": 0.5, "むし": 0.5, "いわ": 2, "ドラゴン": 0.5, "はがね": 0.5 },
  "でんき": { "みず": 2, "くさ": 0.5, "でんき": 0.5, "じめん": 0, "ひこう": 2, "ドラゴン": 0.5 },
  "こおり": { "ほのお": 0.5, "みず": 0.5, "くさ": 2, "こおり": 0.5, "じめん": 2, "ひこう": 2, "ドラゴン": 2, "はがね": 0.5 },
  "かくとう": { "ノーマル": 2, "こおり": 2, "どく": 0.5, "ひこう": 0.5, "エスパー": 0.5, "むし": 0.5, "いわ": 2, "ゴースト": 0, "あく": 2, "はがね": 2, "フェアリー": 0.5 },
  "どく": { "くさ": 2, "どく": 0.5, "じめん": 0.5, "いわ": 0.5, "ゴースト": 0.5, "はがね": 0, "フェアリー": 2 },
  "じめん": { "ほのお": 2, "くさ": 0.5, "でんき": 2, "どく": 2, "ひこう": 0, "むし": 0.5, "いわ": 2, "はがね": 2 },
  "ひこう": { "くさ": 2, "でんき": 0.5, "かくとう": 2, "むし": 2, "いわ": 0.5, "はがね": 0.5 },
  "エスパー": { "かくとう": 2, "どく": 2, "エスパー": 0.5, "あく": 0, "はがね": 0.5 },
  "むし": { "ほのお": 0.5, "くさ": 2, "かくとう": 0.5, "どく": 0.5, "ひこう": 0.5, "エスパー": 2, "ゴースト": 0.5, "あく": 2, "はがね": 0.5, "フェアリー": 0.5 },
  "いわ": { "ほのお": 2, "こおり": 2, "かくとう": 0.5, "じめん": 0.5, "ひこう": 2, "むし": 2, "はがね": 0.5 },
  "ゴースト": { "ノーマル": 0, "エスパー": 2, "ゴースト": 2, "あく": 0.5 },
  "ドラゴン": { "ドラゴン": 2, "はがね": 0.5, "フェアリー": 0 },
  "あく": { "かくとう": 0.5, "エスパー": 2, "ゴースト": 2, "あく": 0.5, "フェアリー": 0.5 },
  "はがね": { "ほのお": 0.5, "みず": 0.5, "でんき": 0.5, "こおり": 2, "いわ": 2, "はがね": 0.5, "フェアリー": 2 },
  "フェアリー": { "ほのお": 0.5, "かくとう": 2, "どく": 0.5, "ドラゴン": 2, "あく": 2, "はがね": 0.5 }
};

function hasDefiniteLevitate(pokemonName: string): boolean {
  if (!pokemonName) return false;
  const baseName = pokemonName.replace(/\s*[\(（]メガ[\)）]/g, "").trim();
  const levitateList = [
    "クレセリア", "サザンドラ", "フライゴン", "ラティアス", "ラティオス",
    "ユクシー", "エムリット", "アグノム", "ネンドール", "ヤジロン",
    "ルナトーン", "ソルロック", "フリージオ", "チリーン", "リーシャン",
    "ムウマ", "ムウマージ", "シビルドン", "シビビール", "シビシラス",
    "クワガノン", "ドガース", "マタドガス", "ジヘッド", "モノズ", "ビブラーバ",
    "ゴース", "ゴースト"
  ];
  
  if (levitateList.includes(baseName)) {
    return true;
  }
  
  if (baseName.includes("ロトム")) {
    return true;
  }
  
  if (baseName.includes("ギラティナ") && (baseName.includes("オリジン") || pokemonName.includes("オリジン"))) {
    return true;
  }

  if (baseName === "マフォクシー" && pokemonName.includes("メガ")) {
    return true;
  }
  
  return false;
}

function normalizeSearchText(str: string): string {
  if (!str) return "";
  return str
    .toLowerCase()
    .replace(/[（）\(\)\s　・_\-]/g, '')
    .replace(/ｚ/g, 'z')
    .replace(/megaz/gi, 'メガz')
    .replace(/mega/gi, 'メガ');
}

function isMegaPokemon(name: string): boolean {
  if (!name) return false;
  if (/[\(（]メガ/i.test(name)) return true;
  if (/^メガ(?!ニウム)/i.test(name)) return true;
  return false;
}

function getPokemonDisplayName(p: Pokemon): string {
  if (!p.pokemon) return "";
  let name = p.pokemon;
  if (p.form && p.form !== "" && p.form !== "通常" && p.form !== "通常のすがた" && p.form !== "原種" && p.form !== "ノーマル") {
    if (p.form.includes(p.pokemon)) {
      name = p.form;
    } else {
      name = `${p.pokemon} (${p.form})`;
    }
  }
  const isMegaZ = p.item && (p.item.includes('ナイトZ') || p.item.includes('ナイトＺ'));
  const isMega = p.item && p.item.includes('ナイト');
  if (isMegaZ) {
    if (!name.includes('メガZ') && !name.includes('メガＺ')) {
      name = `${name} (メガZ)`;
    }
  } else if (isMega) {
    if (!name.includes('メガ')) {
      name = `${name} (メガ)`;
    }
  }
  return name;
}

function getEffectiveness(attacker: string, def1: string, def2: string, pokemonName?: string): number {
  if (attacker === "じめん" && pokemonName && hasDefiniteLevitate(pokemonName)) {
    return 0;
  }
  const mult1 = typeRelations[attacker]?.[def1] ?? 1.0;
  const mult2 = (def2 && def2 !== "") ? (typeRelations[attacker]?.[def2] ?? 1.0) : 1.0;
  return mult1 * mult2;
}

function getFullDefensiveProfile(pokemonName: string, type1: string, type2: string): Record<string, number> {
  const profile: Record<string, number> = {};
  TYPES.forEach(t => {
    profile[t] = getEffectiveness(t, type1, type2, pokemonName);
  });
  return profile;
}

function getPokemonTypes(p: Pokemon): { type1: string; type2: string } {
  let t1 = p.type1;
  let t2 = p.type2;
  
  const hasMegaZItem = p.item && (p.item.includes("ナイトZ") || p.item.includes("ナイトＺ"));
  const hasMegaItem = p.item && p.item.includes("ナイト");
  const isMegaZName = p.pokemon && (p.pokemon.includes("メガZ") || p.pokemon.includes("メガＺ") || p.pokemon.includes("MEGA Z"));
  const isMegaName = p.pokemon && (p.pokemon.includes("メガ") || p.pokemon.includes("MEGA"));
  const isMegaZ = hasMegaZItem || isMegaZName;
  const isMega = hasMegaItem || isMegaName || isMegaZ;

  if (p.pokemon) {
    if (p.pokemon.includes("ガブリアス") || p.pokemon.includes("Garchomp")) {
      if (isMegaZ) {
        return { type1: "ドラゴン", type2: "" };
      }
    }
    if (p.pokemon.includes("アブソル") || p.pokemon.includes("Absol")) {
      if (isMegaZ) {
        return { type1: "あく", type2: "ゴースト" };
      }
    }
    if (p.pokemon.includes("グソクムシャ") || p.pokemon.includes("Golisopod")) {
      if (isMega) {
        return { type1: "むし", type2: "はがね" };
      }
    }
    if (p.pokemon.includes("ペルシアン") && (p.pokemon.includes("アローラ") || (p.form && p.form.includes("アローラ")))) {
      return { type1: "あく", type2: "" };
    }
    if (p.pokemon.includes("チリーン") || p.pokemon.includes("Chimecho")) {
      if (isMega) {
        return { type1: "エスパー", type2: "はがね" };
      }
    }
    if (p.pokemon.includes("ジュカイン") || p.pokemon.includes("Sceptile")) {
      if (isMega) {
        return { type1: "くさ", type2: "ドラゴン" };
      }
    }
    if (p.pokemon.includes("ムクホーク") || p.pokemon.includes("Staraptor")) {
      if (isMega) {
        return { type1: "かくとう", type2: "ひこう" };
      }
    }
    if (p.pokemon.includes("ガメノデス") || p.pokemon.includes("Barbaracle")) {
      if (isMega) {
        return { type1: "いわ", type2: "かくとう" };
      }
    }
  }

  if (p.item) {
    if (p.item.includes("ガブリアスナイトZ") || p.item.includes("ガブリアスナイトＺ")) {
      return { type1: "ドラゴン", type2: "" };
    }
    if (p.item.includes("アブソルナイトZ") || p.item.includes("アブソルナイトＺ")) {
      return { type1: "あく", type2: "ゴースト" };
    }
    if (p.item.includes("グソクムシャナイト")) {
      return { type1: "むし", type2: "はがね" };
    }
    if (p.pokemon === "リザードン" && p.item.includes("リザードナイトX")) {
      t1 = "ほのお";
      t2 = "ドラゴン";
    } else if (p.pokemon === "ギャラドス" && p.item.includes("ギャラドスナイト")) {
      t1 = "みず";
      t2 = "あく";
    } else if (p.pokemon === "チルタリス" && p.item.includes("チルタリスナイト")) {
      t1 = "ドラゴン";
      t2 = "フェアリー";
    } else if (p.pokemon === "ミミロップ" && p.item.includes("ミミロップナイト")) {
      t1 = "ノーマル";
      t2 = "かくとう";
    } else if (p.pokemon === "ボスゴドラ" && p.item.includes("ボスゴドラナイト")) {
      t1 = "はがね";
      t2 = "";
    } else if (p.pokemon === "カイロス" && p.item.includes("カイロスナイト")) {
      t1 = "むし";
      t2 = "ひこう";
    }
  }
  return { type1: t1, type2: t2 };
}

function getEffectivenessStyle(val: number): string {
  if (val === 4.0) return "bg-red-500/15 text-red-700 font-black border-red-200/60";
  if (val === 2.0) return "bg-orange-500/10 text-orange-600 font-bold border-orange-200/50";
  if (val === 1.0) return "bg-slate-50/40 text-slate-400 border-slate-100/30";
  if (val === 0.5) return "bg-emerald-50 text-emerald-600 font-semibold border-emerald-100/50";
  if (val === 0.25) return "bg-teal-100/50 text-teal-800 font-bold border-teal-200/50";
  if (val === 0) return "bg-slate-900/10 text-slate-700 font-bold border-slate-200";
  return "bg-white text-slate-700";
}

// --- Utils ---

/**
 * Generates all k-combinations from an array.
 */
function getCombinations<T>(array: T[], k: number): T[][] {
  const result: T[][] = [];
  function fork(i: number, combo: T[]) {
    if (combo.length === k) {
      result.push(combo);
      return;
    }
    if (i === array.length) return;
    fork(i + 1, combo.concat([array[i]]));
    fork(i + 1, combo);
  }
  fork(0, []);
  return result;
}

const formatPokemonNames = (names: string[]) => names.sort().join(' / ');

// --- Components ---

export default function App() {
  const [seasons, setSeasons] = useState<Record<string, SeasonData>>({});
  const [seasonMetaMap, setSeasonMetaMap] = useState<Record<string, SeasonCloudMeta>>({});
  const [legacyLocalSeasons, setLegacyLocalSeasons] = useState<Record<string, SeasonData>>({});

  const [selectedSeasons, setSelectedSeasons] = useState<string[]>(() => {
    try {
      const lastSelected = localStorage.getItem('selected_seasons_ids');
      if (lastSelected) {
        const parsed = JSON.parse(lastSelected);
        if (Array.isArray(parsed)) return parsed;
      }
      const singleSelected = localStorage.getItem('selected_season_id');
      if (singleSelected) {
        return [singleSelected];
      }
    } catch (e) {
      console.error('Failed to set initial selected seasons', e);
    }
    return [];
  });

  const [authReady, setAuthReady] = useState(false);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const isAdmin = useMemo(() => isAdminUser(authUser), [authUser]);

  const [syncStatus, setSyncStatus] = useState<'idle' | 'syncing' | 'synced' | 'error'>('idle');
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);
  const [isConfirmingClear, setIsConfirmingClear] = useState(false);
  const [isMigrating, setIsMigrating] = useState(false);

  // Track Firebase authentication state
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setAuthUser(user);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  const loadSeasonsFromCloud = useCallback(async () => {
    setSyncStatus('syncing');
    setError(null);
    try {
      const { seasons: cloudSeasons, metaBySeason } = await fetchAllSeasonsFromCloud();
      const cloudKeys = Object.keys(cloudSeasons);

      setSeasonMetaMap(metaBySeason);

      if (cloudKeys.length > 0) {
        setSeasons(cloudSeasons);
        setLegacyLocalSeasons({});
        setSelectedSeasons((prev) => {
          const valid = prev.filter((k) => cloudKeys.includes(k));
          const next = valid.length > 0 ? valid : [cloudKeys.sort((a, b) => b.localeCompare(a, undefined, { numeric: true, sensitivity: 'base' }))[0]];
          try {
            localStorage.setItem('selected_seasons_ids', JSON.stringify(next));
          } catch (e) {
            console.error(e);
          }
          return next;
        });
      } else {
        // Cloud has no data yet; keep any legacy localStorage data for one-click migration
        let foundLegacy: Record<string, SeasonData> = {};
        try {
          const localSaved = localStorage.getItem('saved_seasons_data');
          if (localSaved) {
            const parsed = JSON.parse(localSaved);
            if (parsed && typeof parsed === 'object' && Object.keys(parsed).length > 0) {
              foundLegacy = parsed;
            }
          }
        } catch (e) {
          console.error('Failed to read legacy localStorage seasons', e);
        }

        if (Object.keys(foundLegacy).length > 0) {
          setLegacyLocalSeasons(foundLegacy);
          setSeasons(foundLegacy);
        } else {
          setLegacyLocalSeasons({});
          setSeasons({});
          setSelectedSeasons([]);
        }
      }
      setSyncStatus('synced');
    } catch (err) {
      console.error('Error loading seasons from Firestore:', err);
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('Quota exceeded')) {
        setError('クラウドDBの1日あたりの無料枠上限に達しました。翌日のリセット後に再試行してください。');
      } else {
        setError('クラウドからのデータ読み込みに失敗しました。');
      }
      setSyncStatus('error');
    }
  }, []);

  // Load persisted seasons from Firestore only after verified owner signs in
  useEffect(() => {
    if (!authReady) return;
    if (isAdmin) {
      loadSeasonsFromCloud();
    } else {
      setSeasons({});
      setSeasonMetaMap({});
      setLegacyLocalSeasons({});
      setSyncStatus('idle');
    }
  }, [authReady, isAdmin, loadSeasonsFromCloud]);

  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'mega_usage' | 'mega' | 'selection' | 'type_coverage' | 'synergy_complement' | 'usage_trend'>('mega_usage');
  const [expandedRow, setExpandedRow] = useState<string | null>(null);
  const [selectedSynergyPokemon, setSelectedSynergyPokemon] = useState<string>('');
  const [synergySearchText, setSynergySearchText] = useState<string>('');
  const [isSynergyFocused, setIsSynergyFocused] = useState<boolean>(false);
  const [selectedDiagnosePokemon, setSelectedDiagnosePokemon] = useState<string>('');
  const [diagnoseSearchText, setDiagnoseSearchText] = useState<string>('');
  const [isDiagnoseFocused, setIsDiagnoseFocused] = useState<boolean>(false);
  const [synergyMegaFilter, setSynergyMegaFilter] = useState<'all' | 'mega_only' | 'no_mega'>('all');
  const [synergyScoreMode, setSynergyScoreMode] = useState<'raw' | 'normalized'>('raw');

  // Usage Trend Table Controls
  const [trendSortKey, setTrendSortKey] = useState<string>('total');
  const [trendSortOrder, setTrendSortOrder] = useState<'desc' | 'asc'>('desc');
  const [trendValueType, setTrendValueType] = useState<'count' | 'percentage'>('count');
  
  // Filters
  const [rankRange, setRankRange] = useState({ min: 1, max: 10000 });
  const [searchQuery, setSearchQuery] = useState('');

  // Type Coverage Matrix Sort
  const [matrixSortKey, setMatrixSortKey] = useState<'no' | string>('no');
  const [matrixSortDesc, setMatrixSortDesc] = useState<boolean>(false);
  const [coverageMode, setCoverageMode] = useState<'weighted' | 'simple'>('weighted');
  const [coverageLimit, setCoverageLimit] = useState<number | null>(null);

  const hasData = useMemo(() => Object.keys(seasons).length > 0, [seasons]);

  // Sync selectedSeasons if empty but we have seasons
  useEffect(() => {
    if (selectedSeasons.length === 0 && Object.keys(seasons).length > 0) {
      const keys = Object.keys(seasons).sort((a, b) => b.localeCompare(a));
      setSelectedSeasons([keys[0]]);
      try {
        localStorage.setItem('selected_seasons_ids', JSON.stringify([keys[0]]));
      } catch (e) {
        console.error(e);
      }
    }
  }, [seasons, selectedSeasons]);

  // --- Handlers ---

  const handleSignIn = useCallback(async () => {
    setError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: any) {
      if (err?.code === 'auth/popup-closed-by-user' || err?.code === 'auth/cancelled-popup-request') {
        return;
      }
      console.error('Google sign-in failed:', err);
      setError('Googleログインに失敗しました。ポップアップがブロックされていないか確認してください。');
    }
  }, []);

  const handleSignOut = useCallback(async () => {
    try {
      await clearCachedSeasons();
      setSeasons({});
      setSeasonMetaMap({});
      setLegacyLocalSeasons({});
      setSelectedSeasons([]);
      setUploadNotice(null);
      setError(null);
      setIsConfirmingClear(false);
      await signOut(auth);
    } catch (err) {
      console.error('Sign-out failed:', err);
    }
  }, []);

  const handleMigrateLegacyData = useCallback(async () => {
    const keys = Object.keys(legacyLocalSeasons);
    if (!authUser || !isAdmin || keys.length === 0) return;

    setIsMigrating(true);
    setError(null);
    setUploadNotice(null);
    setSyncStatus('syncing');
    try {
      const savedSeasons: Record<string, SeasonData> = {};
      const savedMetas: Record<string, SeasonCloudMeta> = {};

      for (const key of keys) {
        const raw = legacyLocalSeasons[key];
        const res = await saveSeasonToCloud(
          {
            season: raw.season || key,
            season_number: raw.season_number || 0,
            rule: raw.rule || '',
            teams: raw.teams || [],
          },
          authUser.uid
        );
        savedSeasons[res.seasonData.season] = res.seasonData;
        savedMetas[res.seasonData.season] = res.meta;
      }

      setSeasons(savedSeasons);
      setSeasonMetaMap(savedMetas);
      setLegacyLocalSeasons({});
      try {
        localStorage.removeItem('saved_seasons_data');
        localStorage.removeItem('saved_season_data');
      } catch (e) {
        console.error(e);
      }
      setSyncStatus('synced');
      setUploadNotice(`${keys.length}シーズンをクラウドへ移行しました`);
    } catch (err) {
      console.error('Failed to migrate legacy data:', err);
      setError('クラウドへの移行に失敗しました。');
      setSyncStatus('error');
    } finally {
      setIsMigrating(false);
    }
  }, [authUser, isAdmin, legacyLocalSeasons]);

  const handleFileUpload = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const inputEl = e.target;
    const file = inputEl.files?.[0];
    if (!file) return;

    if (!authUser || !isAdmin) {
      setError('JSONのアップロード・更新には管理者アカウントでのログインが必要です。');
      inputEl.value = '';
      return;
    }

    setIsUploading(true);
    setError(null);
    setUploadNotice(null);
    setSyncStatus('syncing');
    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const json = JSON.parse(event.target?.result as string);
        if (!json || !Array.isArray(json.teams)) {
          throw new Error('Invalid JSON format: teams array not found');
        }

        const { seasonData, meta, wasUpdate } = await saveSeasonToCloud(json, authUser.uid);
        const seasonKey = seasonData.season;

        setSeasons((prev) => ({
          ...prev,
          [seasonKey]: seasonData,
        }));
        setSeasonMetaMap((prev) => ({
          ...prev,
          [seasonKey]: meta,
        }));
        setLegacyLocalSeasons((prev) => {
          if (!prev[seasonKey]) return prev;
          const next = { ...prev };
          delete next[seasonKey];
          return next;
        });

        setSelectedSeasons([seasonKey]);
        try {
          localStorage.setItem('selected_seasons_ids', JSON.stringify([seasonKey]));
        } catch (storageErr) {
          console.warn('Failed to save selected_seasons_ids', storageErr);
        }

        setSyncStatus('synced');
        setUploadNotice(
          wasUpdate
            ? `${seasonKey} を上書き更新しました（v${meta.version}・${seasonData.teams.length.toLocaleString()}件）`
            : `${seasonKey} をクラウドに保存しました（${seasonData.teams.length.toLocaleString()}件）`
        );
      } catch (err) {
        console.error('Failed to upload JSON season:', err);
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('Quota exceeded')) {
          setError('クラウドDBの1日あたりの無料枠上限に達しました。翌日のリセット後に再試行してください。');
        } else if (msg.includes('Invalid JSON')) {
          setError('JSONファイルの読み込みに失敗しました。teams配列を含む正しい形式のファイルを選択してください。');
        } else {
          setError('クラウドへの保存に失敗しました。ログイン状態やファイル形式を確認してください。');
        }
        setSyncStatus('error');
      } finally {
        setIsUploading(false);
        inputEl.value = '';
      }
    };
    reader.readAsText(file);
  }, [authUser, isAdmin]);

  const handleClearCachedData = useCallback(async () => {
    if (!authUser || !isAdmin) {
      setError('データ削除には管理者アカウントでのログインが必要です。');
      return;
    }

    setSyncStatus('syncing');
    setError(null);
    setUploadNotice(null);
    setIsConfirmingClear(false);

    try {
      await clearAllSeasonsFromCloud(Object.values(seasonMetaMap));
      setSeasons({});
      setSeasonMetaMap({});
      setLegacyLocalSeasons({});
      setSelectedSeasons([]);
      try {
        localStorage.removeItem('saved_seasons_data');
        localStorage.removeItem('saved_season_data');
        localStorage.removeItem('selected_season_id');
        localStorage.removeItem('selected_seasons_ids');
      } catch (e) {
        console.error('Failed to remove saved data', e);
      }
      setSyncStatus('synced');
      setUploadNotice('全シーズンデータをクラウドから削除しました');
    } catch (e) {
      console.error('Failed to clear seasons in cloud:', e);
      setError('クラウドデータの削除に失敗しました。');
      setSyncStatus('error');
    }
  }, [authUser, isAdmin, seasonMetaMap]);

  const handleDeleteSeason = useCallback(async (seasonId: string) => {
    if (!seasonId) return;
    if (!authUser || !isAdmin) {
      setError('シーズン削除には管理者アカウントでのログインが必要です。');
      return;
    }

    setSyncStatus('syncing');
    setError(null);
    setUploadNotice(null);

    try {
      const knownMeta = seasonMetaMap[seasonId];
      if (knownMeta) {
        await deleteSeasonFromCloud(seasonId, knownMeta.docId);
      }
      setSeasons((prev) => {
        const updated = { ...prev };
        delete updated[seasonId];
        return updated;
      });
      setSeasonMetaMap((prev) => {
        const updated = { ...prev };
        delete updated[seasonId];
        return updated;
      });
      setLegacyLocalSeasons((prev) => {
        if (!prev[seasonId]) return prev;
        const updated = { ...prev };
        delete updated[seasonId];
        return updated;
      });
      setSelectedSeasons((prev) => {
        const updated = prev.filter((id) => id !== seasonId);
        try {
          localStorage.setItem('selected_seasons_ids', JSON.stringify(updated));
        } catch (e) {
          console.error(e);
        }
        return updated;
      });
      setSyncStatus('synced');
      setUploadNotice(`${seasonId} をクラウドから削除しました`);
    } catch (err) {
      console.error('Failed to delete season in cloud:', err);
      setError(`${seasonId} の削除に失敗しました。`);
      setSyncStatus('error');
    }
  }, [authUser, isAdmin, seasonMetaMap]);

  const handleToggleSeason = useCallback((seasonId: string) => {
    setSelectedSeasons(prev => {
      const isSelected = prev.includes(seasonId);
      const updated = isSelected 
        ? prev.filter(id => id !== seasonId) 
        : [...prev, seasonId];
      try {
        localStorage.setItem('selected_seasons_ids', JSON.stringify(updated));
      } catch (e) {
        console.error(e);
      }
      return updated;
    });
  }, []);

  const handleSelectAllSeasons = useCallback(() => {
    const keys = Object.keys(seasons);
    setSelectedSeasons(keys);
    try {
      localStorage.setItem('selected_seasons_ids', JSON.stringify(keys));
    } catch (e) {
      console.error(e);
    }
  }, [seasons]);

  const handleSelectNoneSeasons = useCallback(() => {
    setSelectedSeasons([]);
    try {
      localStorage.setItem('selected_seasons_ids', JSON.stringify([]));
    } catch (e) {
      console.error(e);
    }
  }, []);

  // --- Analysis Logic ---

  const filteredTeams = useMemo(() => {
    if (selectedSeasons.length === 0) return [];
    
    const combinedTeams: TeamRecord[] = [];
    selectedSeasons.forEach(sKey => {
      const seasonData = seasons[sKey];
      if (seasonData && seasonData.teams) {
        combinedTeams.push(...seasonData.teams);
      }
    });

    return combinedTeams.filter(t => t.rank >= rankRange.min && t.rank <= rankRange.max);
  }, [seasons, selectedSeasons, rankRange]);

  const totalSelectedRecords = useMemo(() => {
    let total = 0;
    selectedSeasons.forEach(sKey => {
      const sData = seasons[sKey];
      if (sData && sData.teams) {
        total += sData.teams.length;
      }
    });
    return total;
  }, [seasons, selectedSeasons]);

  const individualMegaRanking = useMemo(() => {
    if (filteredTeams.length === 0) return [];

    const stats: Record<string, { count: number; bestRank: number }> = {};
    filteredTeams.forEach(record => {
      record.team.forEach(p => {
        if (p.item.includes('ナイト') && p.pokemon !== "") {
          const displayName = getPokemonDisplayName(p);
          if (!stats[displayName]) {
            stats[displayName] = { count: 0, bestRank: Infinity };
          }
          stats[displayName].count++;
          if (record.rank < stats[displayName].bestRank) {
            stats[displayName].bestRank = record.rank;
          }
        }
      });
    });

    return Object.entries(stats)
      .map(([name, { count, bestRank }]) => ({
        names: [name],
        count,
        percentage: (count / filteredTeams.length) * 100,
        bestRank
      }))
      .filter(item => {
        if (!searchQuery) return true;
        return item.names[0].includes(searchQuery);
      })
      .sort((a, b) => b.count - a.count);
  }, [filteredTeams, searchQuery]);

  const megaRanking = useMemo(() => {
    if (filteredTeams.length === 0) return [];

    const stats: Record<string, { count: number; bestRank: number }> = {};
    filteredTeams.forEach(record => {
      const megaPokemons = record.team
        .filter(p => p.item.includes('ナイト'))
        .map(p => getPokemonDisplayName(p))
        .filter(p => p !== ""); // Empty names happen in sample
      
      if (megaPokemons.length > 0) {
        const key = formatPokemonNames(megaPokemons);
        if (!stats[key]) {
          stats[key] = { count: 0, bestRank: Infinity };
        }
        stats[key].count++;
        if (record.rank < stats[key].bestRank) {
          stats[key].bestRank = record.rank;
        }
      }
    });

    return Object.entries(stats)
      .map(([key, { count, bestRank }]) => ({
        names: key.split(' / '),
        count,
        percentage: (count / filteredTeams.length) * 100,
        bestRank
      }))
      .filter(item => {
        if (!searchQuery) return true;
        return item.names.some(name => name.includes(searchQuery));
      })
      .sort((a, b) => b.count - a.count);
  }, [filteredTeams, searchQuery]);

  const selectionRanking = useMemo(() => {
    if (filteredTeams.length === 0) return [];

    const stats: Record<string, { count: number; bestRank: number }> = {};
    filteredTeams.forEach(record => {
      const pokemonNames = record.team.map(p => getPokemonDisplayName(p)).filter(p => p !== "");
      if (pokemonNames.length >= 3) {
        const combos = getCombinations<string>(pokemonNames, 3);
        combos.forEach(combo => {
          const key = formatPokemonNames(combo);
          if (!stats[key]) {
            stats[key] = { count: 0, bestRank: Infinity };
          }
          stats[key].count++;
          if (record.rank < stats[key].bestRank) {
            stats[key].bestRank = record.rank;
          }
        });
      }
    });

    return Object.entries(stats)
      .map(([key, { count, bestRank }]) => ({
        names: key.split(' / '),
        count,
        percentage: (count / filteredTeams.length) * 100, // Out of total teams, how many HAVE this combo
        bestRank
      }))
      .filter(item => {
        if (!searchQuery) return true;
        return item.names.some(name => name.includes(searchQuery));
      })
      .sort((a, b) => b.count - a.count)
      .slice(0, 200); // Only top 200 for performance
  }, [filteredTeams, searchQuery]);

  const environmentPokemonList = useMemo(() => {
    const stats: Record<string, { count: number; type1: string; type2: string; bestRank: number }> = {};
    const totalTeams = filteredTeams.length || 1;

    filteredTeams.forEach(record => {
      record.team.forEach(p => {
        if (p.pokemon && p.pokemon !== "") {
          const types = getPokemonTypes(p);
          const displayName = getPokemonDisplayName(p);

          if (!stats[displayName]) {
            stats[displayName] = { count: 0, type1: types.type1, type2: types.type2, bestRank: Infinity };
          }
          stats[displayName].count++;
          if (record.rank < stats[displayName].bestRank) {
            stats[displayName].bestRank = record.rank;
          }
        }
      });
    });

    const list = Object.entries(stats)
      .map(([name, info]) => ({
        name,
        ...info,
        percentage: (info.count / totalTeams) * 100
      }))
      .sort((a, b) => b.count - a.count);

    const additionalPokemons = [
      { name: "ラフレシア", type1: "くさ", type2: "どく" },
      { name: "ハリーセン", type1: "みず", type2: "どく" },
      { name: "ジュカイン", type1: "くさ", type2: "" },
      { name: "バシャーモ", type1: "ほのお", type2: "かくとう" },
      { name: "ラグラージ", type1: "みず", type2: "じめん" },
      { name: "クチート", type1: "はがね", type2: "フェアリー" },
      { name: "メタグロス", type1: "はがね", type2: "エスパー" },
      { name: "ムクホーク", type1: "ノーマル", type2: "ひこう" },
      { name: "ムシャーナ", type1: "エスパー", type2: "" },
      { name: "ペンドラー", type1: "むし", type2: "どく" },
      { name: "ズルズキン", type1: "あく", type2: "かくとう" },
      { name: "シビルドン", type1: "でんき", type2: "" },
      { name: "カエンジシ", type1: "ノーマル", type2: "ほのお" },
      { name: "カラマネロ", type1: "あく", type2: "エスパー" },
      { name: "ガメノデス", type1: "いわ", type2: "みず" },
      { name: "ドラミドロ", type1: "どく", type2: "ドラゴン" },
      { name: "オーロンゲ", type1: "あく", type2: "フェアリー" },
      { name: "タイレーツ", type1: "かくとう", type2: "" },
      { name: "ハリーマン", type1: "あく", type2: "どく" },
      { name: "ハカドッグ", type1: "ゴースト", type2: "" },
      { name: "コノヨザル", type1: "かくとう", type2: "ゴースト" },
      { name: "サーフゴー", type1: "はがね", type2: "ゴースト" },
      { name: "ライチュウX (メガ)", type1: "でんき", type2: "" },
      { name: "ライチュウY (メガ)", type1: "でんき", type2: "" },
      { name: "ジュカイン (メガ)", type1: "くさ", type2: "ドラゴン" },
      { name: "バシャーモ (メガ)", type1: "ほのお", type2: "かくとう" },
      { name: "ラグラージ (メガ)", type1: "みず", type2: "じめん" },
      { name: "クチート (メガ)", type1: "はがね", type2: "フェアリー" },
      { name: "メタグロス (メガ)", type1: "はがね", type2: "エスパー" },
      { name: "ムクホーク (メガ)", type1: "かくとう", type2: "ひこう" },
      { name: "ペンドラー (メガ)", type1: "むし", type2: "どく" },
      { name: "ズルズキン (メガ)", type1: "あく", type2: "かくとう" },
      { name: "シビルドン (メガ)", type1: "でんき", type2: "" },
      { name: "カエンジシ (メガ)", type1: "ノーマル", type2: "ほのお" },
      { name: "カラマネロ (メガ)", type1: "あく", type2: "エスパー" },
      { name: "ガメノデス (メガ)", type1: "いわ", type2: "かくとう" },
      { name: "ドラミドロ (メガ)", type1: "どく", type2: "ドラゴン" },
      { name: "ユキノオー (メガ)", type1: "こおり", type2: "くさ" },
      { name: "チリーン (メガ)", type1: "エスパー", type2: "はがね" },
      // M-6 追加ポケモン & メガシンカ (メガZ含む)
      { name: "ガブリアス (メガZ)", type1: "ドラゴン", type2: "" },
      { name: "ルカリオ (メガZ)", type1: "かくとう", type2: "はがね" },
      { name: "アブソル (メガZ)", type1: "あく", type2: "ゴースト" },
      { name: "ボーマンダ", type1: "ドラゴン", type2: "ひこう" },
      { name: "ボーマンダ (メガ)", type1: "ドラゴン", type2: "ひこう" },
      { name: "グソクムシャ", type1: "むし", type2: "みず" },
      { name: "グソクムシャ (メガ)", type1: "むし", type2: "はがね" },
      { name: "セグレイブ", type1: "ドラゴン", type2: "こおり" },
      { name: "セグレイブ (メガ)", type1: "ドラゴン", type2: "こおり" },
      { name: "ゴリランダー", type1: "くさ", type2: "" },
      { name: "オリーヴァ", type1: "くさ", type2: "ノーマル" },
      { name: "パーモット", type1: "でんき", type2: "かくとう" },
      { name: "イエッサン", type1: "エスパー", type2: "ノーマル" },
      { name: "オトスパス", type1: "かくとう", type2: "" },
      { name: "ストリンダー", type1: "でんき", type2: "どく" },
      { name: "バチンウニ", type1: "でんき", type2: "" },
      { name: "フォクスライ", type1: "あく", type2: "" },
      { name: "バリヤード", type1: "エスパー", type2: "フェアリー" },
      { name: "ペルシアン", type1: "ノーマル", type2: "" },
      { name: "アローラペルシアン", type1: "あく", type2: "" },
      { name: "カモネギ", type1: "ノーマル", type2: "ひこう" },
      { name: "マルノーム", type1: "どく", type2: "" },
      { name: "ドサイドン", type1: "じめん", type2: "いわ" },
      { name: "イキリンコ", type1: "ノーマル", type2: "ひこう" },
      { name: "マフィティフ", type1: "あく", type2: "" },
      // M-9 追加ポケモン & メガシンカ
      { name: "ブーピッグ", type1: "エスパー", type2: "" },
      { name: "フライゴン", type1: "じめん", type2: "ドラゴン" },
      { name: "ザングース", type1: "ノーマル", type2: "" },
      { name: "ハブネーク", type1: "どく", type2: "" },
      { name: "カクレオン", type1: "ノーマル", type2: "" },
      { name: "ポリゴンZ", type1: "ノーマル", type2: "" },
      { name: "フリージオ", type1: "こおり", type2: "" },
      { name: "タギングル", type1: "どく", type2: "ノーマル" },
      { name: "カラミンゴ", type1: "ひこう", type2: "かくとう" },
      { name: "ヘイラッシャ", type1: "みず", type2: "" },
      { name: "レジロック", type1: "いわ", type2: "" },
      { name: "レジアイス", type1: "こおり", type2: "" },
      { name: "レジスチル", type1: "はがね", type2: "" },
      { name: "ラティアス", type1: "ドラゴン", type2: "エスパー" },
      { name: "ラティオス", type1: "ドラゴン", type2: "エスパー" },
      { name: "ヒードラン", type1: "ほのお", type2: "はがね" },
      { name: "レジギガス", type1: "ノーマル", type2: "" },
      { name: "コバルオン", type1: "はがね", type2: "かくとう" },
      { name: "テラキオン", type1: "いわ", type2: "かくとう" },
      { name: "ビリジオン", type1: "くさ", type2: "かくとう" },
      { name: "レジエレキ", type1: "でんき", type2: "" },
      { name: "レジドラゴ", type1: "ドラゴン", type2: "" },
      { name: "ゲッコウガ (きずなへんげ)", type1: "みず", type2: "あく" },
      { name: "シャリタツ", type1: "ドラゴン", type2: "みず" },
      { name: "ヒードラン (メガ)", type1: "ほのお", type2: "はがね" },
      { name: "シャリタツ (メガ)", type1: "ドラゴン", type2: "みず" },
      { name: "ラティアス (メガ)", type1: "ドラゴン", type2: "エスパー" },
      { name: "ラティオス (メガ)", type1: "ドラゴン", type2: "エスパー" }
    ];

    additionalPokemons.forEach(p => {
      if (!stats[p.name]) {
        list.push({
          name: p.name,
          count: 0,
          type1: p.type1,
          type2: p.type2,
          bestRank: Infinity,
          percentage: 0
        });
      }
    });

    return list;
  }, [filteredTeams]);

  const topPokemonList = useMemo(() => {
    const sorted = environmentPokemonList.filter(item => {
      if (!searchQuery) return true;
      return item.name.includes(searchQuery);
    });

    const sliced = coverageLimit !== null && coverageLimit > 0
      ? sorted.slice(0, coverageLimit)
      : sorted;

    return sliced.map((item, index) => ({ ...item, rankIndex: index + 1 }));
  }, [environmentPokemonList, searchQuery, coverageLimit]);

  // Usage Trend Data Computation
  const usageTrendData = useMemo(() => {
    // 全読み込み済みシーズンキー (S1, S2, ...) を降順ソート
    const targetSeasonKeys = (selectedSeasons.length > 0 ? selectedSeasons : Object.keys(seasons))
      .sort((a, b) => b.localeCompare(a, undefined, { numeric: true, sensitivity: 'base' }));

    if (targetSeasonKeys.length === 0) return { seasonsList: [], pokemons: [], seasonTotals: {} };

    const seasonTotals: Record<string, number> = {};
    const pokemonMap = new Map<string, {
      name: string;
      type1: string;
      type2?: string;
      counts: Record<string, number>;
      percentages: Record<string, number>;
      totalCount: number;
    }>();

    targetSeasonKeys.forEach(sKey => {
      const seasonData = seasons[sKey];
      if (!seasonData || !seasonData.teams) {
        seasonTotals[sKey] = 0;
        return;
      }

      const filteredInSeason = seasonData.teams.filter((t: TeamRecord) => {
        return t.rank >= rankRange.min && t.rank <= rankRange.max;
      });

      const totalInSeason = filteredInSeason.length;
      seasonTotals[sKey] = totalInSeason;

      filteredInSeason.forEach((t: TeamRecord) => {
        const pList = t.team || (t as any).pokemons || [];
        if (!Array.isArray(pList)) return;

        // 1チーム内の重複除外
        const uniqueNames = Array.from(new Set(pList.map((p: any) => p.pokemon || p.name)));
        uniqueNames.forEach(pName => {
          if (!pName) return;
          const pokeObj = pList.find((p: any) => (p.pokemon || p.name) === pName);
          if (!pokeObj) return;

          if (!pokemonMap.has(pName)) {
            pokemonMap.set(pName, {
              name: pName,
              type1: pokeObj.type1 || 'ノーマル',
              type2: pokeObj.type2,
              counts: {},
              percentages: {},
              totalCount: 0
            });
          }

          const entry = pokemonMap.get(pName)!;
          entry.counts[sKey] = (entry.counts[sKey] || 0) + 1;
          entry.totalCount += 1;
        });
      });

      // パーセンテージ算出
      pokemonMap.forEach(entry => {
        const cnt = entry.counts[sKey] || 0;
        entry.percentages[sKey] = totalInSeason > 0 ? (cnt / totalInSeason) * 100 : 0;
      });
    });

    let list = Array.from(pokemonMap.values());

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter(p => 
        p.name.toLowerCase().includes(q) ||
        p.type1.toLowerCase().includes(q) ||
        (p.type2 && p.type2.toLowerCase().includes(q))
      );
    }

    return {
      seasonsList: targetSeasonKeys,
      pokemons: list,
      seasonTotals
    };
  }, [seasons, selectedSeasons, rankRange, searchQuery]);

  const sortedUsageTrendPokemons = useMemo(() => {
    const list = [...usageTrendData.pokemons];
    const activeSortKey = trendSortKey || usageTrendData.seasonsList[0] || 'total';

    list.sort((a, b) => {
      let valA = 0;
      let valB = 0;

      if (activeSortKey === 'name') {
        return trendSortOrder === 'asc' 
          ? a.name.localeCompare(b.name, 'ja') 
          : b.name.localeCompare(a.name, 'ja');
      } else if (activeSortKey === 'total') {
        valA = a.totalCount;
        valB = b.totalCount;
      } else {
        valA = trendValueType === 'percentage' 
          ? (a.percentages[activeSortKey] || 0) 
          : (a.counts[activeSortKey] || 0);
        valB = trendValueType === 'percentage' 
          ? (b.percentages[activeSortKey] || 0) 
          : (b.counts[activeSortKey] || 0);
      }

      if (valA === valB) {
        return b.totalCount - a.totalCount;
      }

      return trendSortOrder === 'desc' ? valB - valA : valA - valB;
    });

    return list;
  }, [usageTrendData.pokemons, usageTrendData.seasonsList, trendSortKey, trendSortOrder, trendValueType]);

  const activeSynergyPokemonName = selectedSynergyPokemon || (environmentPokemonList[0]?.name || '');

  useEffect(() => {
    if (activeSynergyPokemonName) {
      setSynergySearchText(activeSynergyPokemonName);
    }
  }, [activeSynergyPokemonName]);

  const filteredSuggestions = useMemo(() => {
    const rawQuery = synergySearchText.trim();
    if (!rawQuery) {
      return environmentPokemonList.slice(0, 10);
    }
    const query = rawQuery.toLowerCase();
    const normQuery = normalizeSearchText(rawQuery);
    return environmentPokemonList.filter(p => {
      const matchDirect = p.name.toLowerCase().includes(query) || 
        p.type1.toLowerCase().includes(query) || 
        (p.type2 && p.type2.toLowerCase().includes(query));
      if (matchDirect) return true;
      return normalizeSearchText(p.name).includes(normQuery);
    }).slice(0, 15);
  }, [environmentPokemonList, synergySearchText]);

  const synergyComplementRankings = useMemo(() => {
    if (!activeSynergyPokemonName || environmentPokemonList.length === 0) return [];

    const basePokemon = environmentPokemonList.find(p => 
      p.name === activeSynergyPokemonName ||
      normalizeSearchText(p.name) === normalizeSearchText(activeSynergyPokemonName)
    );
    if (!basePokemon) return [];

    const baseProfile = getFullDefensiveProfile(basePokemon.name, basePokemon.type1, basePokemon.type2);

    // Identify weak types for basePokemon (> 1.0)
    const baseWeaknesses = TYPES.filter(t => baseProfile[t] > 1.0);
    const baseWeaknessCount = baseWeaknesses.reduce((sum, t) => sum + (baseProfile[t] === 4.0 ? 2 : 1), 0);

    const list = environmentPokemonList
      .filter(p => p.name !== activeSynergyPokemonName && normalizeSearchText(p.name) !== normalizeSearchText(activeSynergyPokemonName))
      .map(candidate => {
        const condProfile = getFullDefensiveProfile(candidate.name, candidate.type1, candidate.type2);
        const condWeaknesses = TYPES.filter(t => condProfile[t] > 1.0);
        const condWeaknessCount = condWeaknesses.reduce((sum, t) => sum + (condProfile[t] === 4.0 ? 2 : 1), 0);

        let supportScoreA_by_B = 0;
        let supportScoreB_by_A = 0;
        let sharedWeaknessPenalty = 0;

        const weaknessCoverageDetailsA: Array<{ type: string; mult: number; candidateMult: number; score: number }> = [];
        const weaknessCoverageDetailsB: Array<{ type: string; mult: number; baseMult: number; score: number }> = [];

        // How Candidate B covers Base A's weaknesses
        baseWeaknesses.forEach(t => {
          const multB = condProfile[t];
          const weaknessMult = baseProfile[t]; // 2.0 or 4.0
          let score = 0;
          if (multB === 0) score = 4;
          else if (multB === 0.25) score = 3;
          else if (multB === 0.5) score = 2;
          else if (multB === 1.0) score = 0;
          else if (multB === 2.0) score = -2;
          else if (multB === 4.0) score = -4;

          supportScoreA_by_B += score;
          weaknessCoverageDetailsA.push({
            type: t,
            mult: weaknessMult,
            candidateMult: multB,
            score
          });
        });

        // How Base A covers Candidate B's weaknesses
        condWeaknesses.forEach(t => {
          const multA = baseProfile[t];
          const weaknessMult = condProfile[t]; // 2.0 or 4.0
          let score = 0;
          if (multA === 0) score = 4;
          else if (multA === 0.25) score = 3;
          else if (multA === 0.5) score = 2;
          else if (multA === 1.0) score = 0;
          else if (multA === 2.0) score = -2;
          else if (multA === 4.0) score = -4;

          supportScoreB_by_A += score;
          weaknessCoverageDetailsB.push({
            type: t,
            mult: weaknessMult,
            baseMult: multA,
            score
          });
        });

        // Shared weaknesses (No penalty applied to score as requested)
        const sharedWeaknesses: string[] = [];
        TYPES.forEach(t => {
          if (baseProfile[t] > 1.0 && condProfile[t] > 1.0) {
            sharedWeaknesses.push(t);
          }
        });

        const rawScore = supportScoreA_by_B + supportScoreB_by_A;
        const totalWeaknessCount = baseWeaknessCount + condWeaknessCount;
        const normalizedScore = totalWeaknessCount > 0 ? rawScore / totalWeaknessCount : 0;
        const activeScore = synergyScoreMode === 'normalized' ? normalizedScore : rawScore;

        return {
          pokemon: candidate,
          score: activeScore,
          rawScore,
          normalizedScore,
          baseWeaknessCount,
          condWeaknessCount,
          totalWeaknessCount,
          supportScoreA_by_B,
          supportScoreB_by_A,
          sharedWeaknessPenalty,
          weaknessCoverageDetailsA,
          weaknessCoverageDetailsB,
          sharedWeaknesses
        };
      })
      .sort((a, b) => {
        if (Math.abs(b.score - a.score) > 1e-9) {
          return b.score - a.score;
        }
        if (synergyScoreMode === 'normalized' && b.rawScore !== a.rawScore) {
          return b.rawScore - a.rawScore;
        }
        return b.pokemon.count - a.pokemon.count;
      });

    return list;
  }, [environmentPokemonList, activeSynergyPokemonName, synergyScoreMode]);

  const filteredSynergyComplementRankings = useMemo(() => {
    if (synergyMegaFilter === 'mega_only') {
      return synergyComplementRankings.filter(item => isMegaPokemon(item.pokemon.name));
    }
    if (synergyMegaFilter === 'no_mega') {
      return synergyComplementRankings.filter(item => !isMegaPokemon(item.pokemon.name));
    }
    return synergyComplementRankings;
  }, [synergyComplementRankings, synergyMegaFilter]);

  const filteredDiagnoseSuggestions = useMemo(() => {
    const rawQuery = diagnoseSearchText.trim();
    if (!rawQuery) {
      return environmentPokemonList.filter(p => p.name !== activeSynergyPokemonName && normalizeSearchText(p.name) !== normalizeSearchText(activeSynergyPokemonName)).slice(0, 10);
    }
    const query = rawQuery.toLowerCase();
    const normQuery = normalizeSearchText(rawQuery);
    return environmentPokemonList.filter(p => {
      if (p.name === activeSynergyPokemonName || normalizeSearchText(p.name) === normalizeSearchText(activeSynergyPokemonName)) {
        return false;
      }
      const matchDirect = p.name.toLowerCase().includes(query) || 
        p.type1.toLowerCase().includes(query) || 
        (p.type2 && p.type2.toLowerCase().includes(query));
      if (matchDirect) return true;
      return normalizeSearchText(p.name).includes(normQuery);
    }).slice(0, 15);
  }, [environmentPokemonList, diagnoseSearchText, activeSynergyPokemonName]);

  const diagnoseSynergyResult = useMemo(() => {
    if (!activeSynergyPokemonName || !selectedDiagnosePokemon) return null;
    return synergyComplementRankings.find(item => 
      item.pokemon.name === selectedDiagnosePokemon ||
      normalizeSearchText(item.pokemon.name) === normalizeSearchText(selectedDiagnosePokemon)
    ) || null;
  }, [synergyComplementRankings, activeSynergyPokemonName, selectedDiagnosePokemon]);

  useEffect(() => {
    if (selectedDiagnosePokemon === activeSynergyPokemonName) {
      setSelectedDiagnosePokemon('');
      setDiagnoseSearchText('');
    }
  }, [activeSynergyPokemonName, selectedDiagnosePokemon]);

  const sortedTopPokemonList = useMemo(() => {
    const list = [...topPokemonList];
    if (matrixSortKey === 'no') {
      return list.sort((a, b) => {
        return matrixSortDesc ? b.rankIndex - a.rankIndex : a.rankIndex - b.rankIndex;
      });
    } else {
      // Sort by targeted Type effectiveness value
      return list.sort((a, b) => {
        const effA = getEffectiveness(matrixSortKey, a.type1, a.type2, a.name);
        const effB = getEffectiveness(matrixSortKey, b.type1, b.type2, b.name);
        if (effA !== effB) {
          return matrixSortDesc ? effB - effA : effA - effB;
        }
        // Tie-breaker: sort ascending by original rank index
        return a.rankIndex - b.rankIndex;
      });
    }
  }, [topPokemonList, matrixSortKey, matrixSortDesc]);

  const typeCoverageStats = useMemo(() => {
    if (topPokemonList.length === 0) return [];

    const totalWeight = topPokemonList.reduce((sum, p) => sum + p.count, 0);
    if (totalWeight === 0) return [];

    const N = topPokemonList.length;

    return TYPES.map(atkType => {
      let sumWeightedEffectiveness = 0;
      let sumSimpleEffectiveness = 0;
      let superEffectiveCount = 0;
      let superEffectiveWeightedSum = 0;
      let resistantCount = 0;
      let resistantWeightedSum = 0;

      topPokemonList.forEach(p => {
          const effectiveness = getEffectiveness(atkType, p.type1, p.type2, p.name);
          sumWeightedEffectiveness += effectiveness * p.count;
        sumSimpleEffectiveness += effectiveness;

        if (effectiveness >= 2.0) {
          superEffectiveCount++;
          superEffectiveWeightedSum += p.count;
        } else if (effectiveness <= 0.5) {
          resistantCount++;
          resistantWeightedSum += p.count;
        }
      });
      const weightedScore = sumWeightedEffectiveness / totalWeight;
      const simpleScore = sumSimpleEffectiveness / N;
      const superEffectiveRate = (superEffectiveWeightedSum / totalWeight) * 100;
      const resistantRate = (resistantWeightedSum / totalWeight) * 100;
      const superEffectiveSimpleRate = (superEffectiveCount / N) * 100;
      const resistantSimpleRate = (resistantCount / N) * 100;

      const activeScore = coverageMode === 'weighted' ? weightedScore : simpleScore;

      return {
        type: atkType,
        score: activeScore,
        weightedScore,
        simpleScore,
        superEffectiveCount,
        superEffectiveRate,
        superEffectiveSimpleRate,
        resistantCount,
        resistantRate,
        resistantSimpleRate
      };
    }).sort((a, b) => b.score - a.score);
  }, [topPokemonList, coverageMode]);

  const currentRanking = useMemo(() => {
    switch (activeTab) {
      case 'mega_usage': return individualMegaRanking;
      case 'mega': return megaRanking;
      case 'selection': return selectionRanking;
      default: return [];
    }
  }, [activeTab, individualMegaRanking, megaRanking, selectionRanking]);

  // --- Handlers ---

  const toggleExpand = (key: string) => {
    setExpandedRow(expandedRow === key ? null : key);
  };

  const handleMatrixSort = useCallback((key: 'no' | string) => {
    setMatrixSortKey(currentKey => {
      if (currentKey === key) {
        setMatrixSortDesc(prev => !prev);
        return currentKey;
      } else {
        setMatrixSortDesc(key !== 'no');
        return key;
      }
    });
  }, []);

  const getTeamsUsingCombination = useCallback((names: string[]) => {
    return filteredTeams.filter(record => 
      names.every(name => record.team.some(p => getPokemonDisplayName(p) === name))
    );
  }, [filteredTeams]);

  // --- Render ---

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="flex items-center gap-3 text-slate-500 text-sm font-semibold">
          <RefreshCw size={18} className="animate-spin text-blue-600" />
          <span>認証状態を確認中...</span>
        </div>
      </div>
    );
  }

  if (!authUser || !isAdmin) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="max-w-md w-full bg-white border border-slate-200 rounded-3xl p-8 md:p-10 shadow-sm text-center space-y-6"
        >
          <div className="flex items-center justify-center gap-3">
            <div className="w-11 h-11 bg-red-600 rounded-xl flex items-center justify-center shadow-md">
              <div className="w-5 h-5 bg-white rounded-full border-2 border-slate-900"></div>
            </div>
            <div className="text-left">
              <h1 className="font-bold text-xl leading-tight tracking-tight uppercase text-slate-900">
                PokeBuild <span className="text-blue-600">Analyst</span>
              </h1>
            </div>
          </div>

          {!authUser ? (
            <>
              <p className="text-xs md:text-sm text-slate-500 leading-relaxed">
                このツールは個人専用です。保存済みの構築データへのアクセス・アップロードには、管理者アカウントでGoogleログインしてください。
              </p>
              <button
                type="button"
                onClick={handleSignIn}
                className="w-full flex items-center justify-center gap-2 bg-slate-900 hover:bg-slate-800 text-white font-bold text-sm py-3 px-6 rounded-xl shadow-md transition-all cursor-pointer"
              >
                <LogIn size={16} /> Googleでログイン
              </button>
            </>
          ) : (
            <>
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-xs text-amber-800 leading-relaxed font-medium">
                現在のアカウント（<span className="font-bold break-all">{authUser.email}</span>）にはアクセス権限がありません。管理者アカウントでログインし直してください。
              </div>
              <button
                type="button"
                onClick={handleSignOut}
                className="w-full flex items-center justify-center gap-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 font-bold text-sm py-3 px-6 rounded-xl transition-all cursor-pointer"
              >
                <LogOut size={16} /> ログアウトして切り替え
              </button>
            </>
          )}

          {error && (
            <p className="text-[11px] text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2 font-medium flex items-start justify-center gap-1.5 text-left">
              <AlertCircle size={13} className="shrink-0 mt-0.5 text-red-500" />
              <span>{error}</span>
            </p>
          )}
        </motion.div>
      </div>
    );
  }

  return (
    <div id="app-root" className="min-h-screen bg-slate-50 text-slate-900 font-sans flex flex-col md:flex-row overflow-hidden">
      {/* Sidebar */}
      <aside className="w-full md:w-80 flex-shrink-0 border-r border-slate-200 bg-white p-6 flex flex-col h-auto md:h-screen overflow-y-auto">
        <div className="flex items-center gap-3 mb-10">
          <div className="w-10 h-10 bg-red-600 rounded-lg flex items-center justify-center shadow-lg">
            <div className="w-5 h-5 bg-white rounded-full border-2 border-slate-900"></div>
          </div>
          <div>
            <h1 id="title" className="font-bold text-lg leading-tight tracking-tight uppercase">PokeBuild<br/><span className="text-blue-600">Analyst</span></h1>
          </div>
        </div>

        <div className="space-y-8 flex-grow">
          <section>
            <div className="flex items-center justify-between mb-3">
              <label id="upload-label" htmlFor="file-upload" className="block text-[10px] font-bold uppercase tracking-widest text-slate-400">Data Source</label>
              {hasData && isAdmin && !isConfirmingClear && (
                <button
                  type="button"
                  onClick={() => setIsConfirmingClear(true)}
                  className="text-[10px] font-bold text-red-500 hover:text-red-600 transition-colors cursor-pointer bg-red-50 hover:bg-red-100/50 px-2.5 py-1 rounded-lg border border-red-200/40"
                  title="クラウドに保存された全シーズンデータを削除します"
                >
                  データをクリア
                </button>
              )}
            </div>

            {isConfirmingClear && isAdmin && (
              <div className="mb-3 p-2.5 rounded-xl bg-red-50 border border-red-200 text-[10px] space-y-2">
                <p className="font-bold text-red-700 leading-snug">クラウドの全シーズンデータを削除しますか？</p>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleClearCachedData}
                    className="flex-1 bg-red-600 hover:bg-red-700 text-white font-bold py-1.5 rounded-lg cursor-pointer transition-colors"
                  >
                    削除する
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsConfirmingClear(false)}
                    className="flex-1 bg-white hover:bg-slate-50 text-slate-600 border border-slate-200 font-bold py-1.5 rounded-lg cursor-pointer transition-colors"
                  >
                    キャンセル
                  </button>
                </div>
              </div>
            )}

            {/* Upload dropzone (admin uploads overwrite matching season in cloud) */}
            {isAdmin ? (
              <div
                onClick={() => !isUploading && document.getElementById('file-upload')?.click()}
                className={`border-2 border-dashed border-slate-200 rounded-xl p-5 text-center transition-colors bg-slate-50 group ${
                  isUploading ? 'opacity-60 cursor-wait' : 'hover:border-blue-400 cursor-pointer'
                }`}
              >
                <Upload size={20} className="mx-auto text-slate-400 group-hover:text-blue-500 mb-2 transition-colors" />
                <p className="text-xs text-slate-600 font-semibold">{isUploading ? 'クラウド保存中...' : 'JSONをアップロード / 更新'}</p>
                <span className="text-[10px] text-blue-500 font-medium mt-1 inline-block">同シーズンは該当分のみ上書き</span>
                <input
                  id="file-upload"
                  type="file"
                  accept=".json"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </div>
            ) : (
              <div className="border border-slate-200 rounded-xl p-4 bg-slate-50 space-y-2.5">
                <p className="text-[11px] text-slate-600 font-medium leading-relaxed">
                  {authUser
                    ? 'このアカウントは閲覧専用です。JSONの追加・更新には管理者アカウントでログインしてください。'
                    : '保存済みデータはどの端末からでも閲覧できます。アップロード・更新には管理者ログインが必要です。'}
                </p>
                {authReady && !authUser && (
                  <button
                    type="button"
                    onClick={handleSignIn}
                    className="w-full flex items-center justify-center gap-1.5 bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold py-2 px-3 rounded-lg transition-colors cursor-pointer"
                  >
                    <LogIn size={13} /> 管理者ログイン（Google）
                  </button>
                )}
              </div>
            )}

            {/* One-click migration if cloud is empty and browser has legacy local data */}
            {isAdmin && Object.keys(legacyLocalSeasons).length > 0 && Object.keys(seasonMetaMap).length === 0 && (
              <div className="mt-2.5 p-3 rounded-xl bg-amber-50 border border-amber-200 space-y-2">
                <p className="text-[10px] font-bold text-amber-800 leading-relaxed">
                  このブラウザ内の既存データ（{Object.keys(legacyLocalSeasons).length}シーズン）をクラウドへ移行できます。
                </p>
                <button
                  type="button"
                  disabled={isMigrating}
                  onClick={handleMigrateLegacyData}
                  className="w-full bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white text-[10px] font-bold py-1.5 px-3 rounded-lg transition-colors cursor-pointer"
                >
                  {isMigrating ? '移行中...' : 'クラウドへ保存する'}
                </button>
              </div>
            )}

            {uploadNotice && (
              <p className="mt-2 text-[10px] text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5 leading-relaxed font-semibold flex items-start gap-1.5">
                <CheckCircle2 size={12} className="shrink-0 mt-0.5 text-emerald-600" />
                <span>{uploadNotice}</span>
              </p>
            )}
            {error && (
              <p className="mt-2 text-[10px] text-red-600 bg-red-50 border border-red-200 rounded-lg px-2.5 py-1.5 leading-relaxed font-medium flex items-start gap-1.5">
                <AlertCircle size={12} className="shrink-0 mt-0.5 text-red-500" />
                <span>{error}</span>
              </p>
            )}

            {/* Cloud Sync Bar */}
            <div className="mt-3 flex items-center justify-between text-[10px] text-slate-400 bg-slate-50/50 border border-slate-100 p-2.5 rounded-xl font-semibold select-none">
              <span className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-slate-500">
                <Cloud size={11} className="text-blue-500" /> Cloud Data
              </span>
              <div className="flex items-center gap-2">
                <span className="flex items-center gap-1">
                  {syncStatus === 'syncing' && (
                    <>
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse"></span>
                      <span className="text-amber-600 font-bold">同期中...</span>
                    </>
                  )}
                  {syncStatus === 'synced' && (
                    <>
                      <span className="w-1.5 h-1.5 rounded-full bg-green-500"></span>
                      <span className="text-green-600 font-bold">同期済</span>
                    </>
                  )}
                  {syncStatus === 'error' && (
                    <>
                      <span className="w-1.5 h-1.5 rounded-full bg-red-500"></span>
                      <span className="text-red-500 font-bold">同期エラー</span>
                    </>
                  )}
                  {syncStatus === 'idle' && (
                    <>
                      <span className="w-1.5 h-1.5 rounded-full bg-slate-300"></span>
                      <span className="text-slate-500 font-bold">待機中</span>
                    </>
                  )}
                </span>
                <button
                  type="button"
                  onClick={loadSeasonsFromCloud}
                  disabled={syncStatus === 'syncing'}
                  title="クラウドから最新データを再取得"
                  className="p-1 rounded hover:bg-slate-200/70 text-slate-400 hover:text-blue-600 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw size={11} className={syncStatus === 'syncing' ? 'animate-spin' : ''} />
                </button>
              </div>
            </div>

            {authUser && (
              <div className="mt-2 flex items-center justify-between text-[10px] text-slate-500 px-1">
                <span className="truncate font-medium max-w-[175px]" title={authUser.email || ''}>
                  {isAdmin ? '管理者: ' : ''}{authUser.email}
                </span>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="flex items-center gap-1 text-slate-400 hover:text-slate-700 font-bold transition-colors cursor-pointer shrink-0"
                >
                  <LogOut size={11} /> ログアウト
                </button>
              </div>
            )}
          </section>

          {Object.keys(seasons).length > 0 && (
            <section className="bg-slate-50 p-4 rounded-xl border border-slate-200/60 animate-fadeIn space-y-3">
              <div className="flex items-center justify-between">
                <label className="block text-[10px] font-bold uppercase tracking-widest text-slate-400 flex items-center gap-1.5">
                  <Sparkles size={12} className="text-blue-500 fill-blue-500/10" /> Select Seasons
                </label>
                <div className="flex gap-2 text-[9px] font-bold">
                  <button
                    onClick={handleSelectAllSeasons}
                    className="text-blue-500 hover:text-blue-600 transition-colors cursor-pointer bg-transparent border-none p-0 outline-none"
                  >
                    すべて選択
                  </button>
                  <span className="text-slate-300 select-none">|</span>
                  <button
                    onClick={handleSelectNoneSeasons}
                    className="text-slate-500 hover:text-slate-600 transition-colors cursor-pointer bg-transparent border-none p-0 outline-none"
                  >
                    解除
                  </button>
                </div>
              </div>
              <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                {Object.keys(seasons)
                  .sort((a, b) => b.localeCompare(a, undefined, { numeric: true, sensitivity: 'base' }))
                  .map((sKey) => {
                    const sData = seasons[sKey];
                    const meta = seasonMetaMap[sKey];
                    const isSelected = selectedSeasons.includes(sKey);
                    return (
                      <div
                        key={sKey}
                        className={`flex items-center justify-between p-2 rounded-lg border transition-all text-xs cursor-pointer ${
                          isSelected
                            ? 'bg-blue-50/70 border-blue-200 text-blue-800 font-semibold shadow-xs'
                            : 'bg-white border-slate-200/80 text-slate-600 hover:bg-slate-50'
                        }`}
                        onClick={() => handleToggleSeason(sKey)}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            readOnly
                            className="rounded border-slate-300 text-blue-600 focus:ring-blue-500/30 w-3.5 h-3.5 cursor-pointer shrink-0"
                          />
                          <span className="truncate">シーズン: {sKey}</span>
                          <span className="text-[10px] text-slate-400 font-mono font-normal shrink-0">
                            ({sData.teams?.length || 0}件{meta && meta.version > 1 ? ` · v${meta.version}` : ''})
                          </span>
                        </div>

                        {isAdmin && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteSeason(sKey);
                            }}
                            className="text-slate-400 hover:text-red-500 transition-colors p-1 rounded hover:bg-slate-100 cursor-pointer shrink-0"
                            title="このシーズンのデータをクラウドから削除します"
                          >
                            ✕
                          </button>
                        )}
                      </div>
                    );
                  })}
              </div>
            </section>
          )}

          <section>
            <label className="block text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-3 flex items-center gap-2">
              <Filter size={12} /> Rank Filter
            </label>
            <div className="flex items-center gap-2">
              <input 
                type="number" 
                placeholder="1"
                value={rankRange.min}
                onChange={e => setRankRange(prev => ({ ...prev, min: parseInt(e.target.value) || 1 }))}
                className="w-full text-sm bg-white border border-slate-200 rounded-lg px-3 py-2 outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
              />
              <span className="text-slate-300">-</span>
              <input 
                type="number" 
                placeholder="1000"
                value={rankRange.max}
                onChange={e => setRankRange(prev => ({ ...prev, max: parseInt(e.target.value) || 1 }))}
                className="w-full text-sm bg-white border border-slate-200 rounded-lg px-3 py-2 outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
              />
            </div>
          </section>

          <section>
            <label className="block text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-3 flex items-center gap-2">
              <Search size={12} /> Pokemon Search
            </label>
            <input 
              type="text" 
              placeholder="e.g. ガルーラ"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="w-full text-sm bg-white border border-slate-200 rounded-lg px-3 py-2 outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
            />
          </section>

          <nav className="space-y-1 pt-4 border-t border-slate-100">
            <label className="block text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-3">Analysis View</label>
            <button 
              onClick={() => { setActiveTab('mega_usage'); setExpandedRow(null); }}
              className={`w-full text-left px-4 py-2 rounded-lg text-sm font-semibold transition-all ${activeTab === 'mega_usage' ? 'bg-blue-50 text-blue-700 shadow-sm border border-blue-100' : 'text-slate-500 hover:bg-slate-50'}`}
            >
              Mega Usage Ranking
            </button>
            <button 
              onClick={() => { setActiveTab('mega'); setExpandedRow(null); }}
              className={`w-full text-left px-4 py-2 rounded-lg text-sm font-semibold transition-all ${activeTab === 'mega' ? 'bg-blue-50 text-blue-700 shadow-sm border border-blue-100' : 'text-slate-500 hover:bg-slate-50'}`}
            >
              Mega Synergy Ranking
            </button>
            <button 
              onClick={() => { setActiveTab('selection'); setExpandedRow(null); }}
              className={`w-full text-left px-4 py-2 rounded-lg text-sm font-semibold transition-all ${activeTab === 'selection' ? 'bg-blue-50 text-blue-700 shadow-sm border border-blue-100' : 'text-slate-500 hover:bg-slate-50'}`}
            >
              Triple Synergy (6C3)
            </button>
            <button 
              onClick={() => { setActiveTab('type_coverage'); setExpandedRow(null); }}
              className={`w-full text-left px-4 py-2 rounded-lg text-sm font-semibold transition-all ${activeTab === 'type_coverage' ? 'bg-blue-50 text-blue-700 shadow-sm border border-blue-100' : 'text-slate-500 hover:bg-slate-50'}`}
            >
              Type Coverage Mat.
            </button>
            <button 
              onClick={() => { setActiveTab('synergy_complement'); setExpandedRow(null); }}
              className={`w-full text-left px-4 py-2 rounded-lg text-sm font-semibold transition-all ${activeTab === 'synergy_complement' ? 'bg-blue-50 text-blue-700 shadow-sm border border-blue-100' : 'text-slate-500 hover:bg-slate-50'}`}
            >
              Synergy Complement (相性補完)
            </button>
            <button 
              onClick={() => { setActiveTab('usage_trend'); setExpandedRow(null); }}
              className={`w-full text-left px-4 py-2 rounded-lg text-sm font-semibold transition-all flex items-center justify-between ${activeTab === 'usage_trend' ? 'bg-blue-50 text-blue-700 shadow-sm border border-blue-100' : 'text-slate-500 hover:bg-slate-50'}`}
            >
              <span>Usage Trend (使用数変遷)</span>
              <TrendingUp size={14} className={activeTab === 'usage_trend' ? 'text-blue-600' : 'text-slate-400'} />
            </button>
          </nav>
        </div>

        <div className="mt-8 pt-6 border-t border-slate-100">
          <div className="flex justify-between items-center mb-1">
            <span className="text-[10px] text-slate-400 font-bold uppercase tracking-tight">Records</span>
            <span className="text-xs font-mono font-bold text-slate-600">{totalSelectedRecords.toLocaleString()}</span>
          </div>
          <div className="flex justify-between items-center">
            <span className="text-[10px] text-slate-400 font-bold uppercase tracking-tight">Filtered</span>
            <span className="text-xs font-mono font-bold text-blue-600">{filteredTeams.length.toLocaleString()}</span>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-grow flex flex-col h-screen overflow-hidden">
        {/* Header */}
        <header className="h-16 bg-white border-b border-slate-200 flex items-center justify-between px-8 flex-shrink-0">
          <div className="flex items-center gap-4">
            <h2 className="font-bold text-slate-800 text-sm md:text-base">
              {activeTab === 'mega_usage' ? 'Individual Mega Evolution Usage' : 
               activeTab === 'mega' ? 'Mega Evolution Combinations' : 
               activeTab === 'selection' ? 'Selection Patterns (3 Pokemon)' :
               activeTab === 'synergy_complement' ? 'Type Synergy Complement (相性補完ビュー)' :
               activeTab === 'usage_trend' ? 'Pokemon Usage Trend Across Seasons (各ポケモンの使用数変遷)' :
               'Environmental Type Coverage (Top 50)'}
            </h2>
            {selectedSeasons.length > 0 && (
              <div className="flex flex-wrap gap-1.5 items-center">
                {selectedSeasons
                  .sort((a, b) => b.localeCompare(a))
                  .map(sKey => (
                    <span key={sKey} className="px-2 py-0.5 rounded bg-amber-100 text-amber-700 text-[10px] font-bold uppercase border border-amber-200 shadow-sm animate-fadeIn">
                      {sKey}
                    </span>
                  ))}
              </div>
            )}
          </div>
          <div className="hidden md:flex items-center gap-3">
            <div className="text-right">
              <p className="text-[9px] text-slate-400 font-bold uppercase tracking-tighter leading-none">Status</p>
              <p className="text-[11px] font-mono font-semibold text-green-500">Analysis Active</p>
            </div>
            <div className="w-8 h-8 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center">
              <Users size={16} className="text-slate-400" />
            </div>
          </div>
        </header>

        {/* Scrollable Area */}
        <div className="flex-grow overflow-y-auto p-4 md:p-8">
          {!hasData ? (
            <motion.div 
              id="empty-state"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              className="h-full flex flex-col items-center justify-center text-center bg-white border border-slate-200 rounded-3xl p-12 shadow-sm"
            >
              <div className="bg-blue-50 w-20 h-20 rounded-full flex items-center justify-center mb-6">
                <FileJson size={32} className="text-blue-500" />
              </div>
              <h2 className="text-2xl font-bold text-slate-800 mb-2">
                {syncStatus === 'syncing' ? 'データを読み込み中...' : 'データを読み込んでください'}
              </h2>
              <p className="text-slate-500 max-w-sm mx-auto mb-8 text-sm leading-relaxed">
                {isAdmin
                  ? '左側のパネルまたは下のボタンから構築データを含むJSONファイルをアップロードすると、クラウドに保存され別端末からも閲覧できます。'
                  : 'まだクラウドにシーズンデータが保存されていません。管理者アカウントでログインするとJSONファイルをアップロードできます。'}
              </p>
              {isAdmin ? (
                <button
                  onClick={() => document.getElementById('file-upload')?.click()}
                  className="bg-slate-900 hover:bg-slate-800 text-white px-8 py-3 rounded-xl font-bold text-sm shadow-xl shadow-slate-200 transition-all transform hover:-translate-y-0.5 active:scale-95 cursor-pointer"
                >
                  ファイルを選択する
                </button>
              ) : (
                <button
                  onClick={handleSignIn}
                  disabled={!authReady}
                  className="bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white px-8 py-3 rounded-xl font-bold text-sm shadow-xl shadow-slate-200 transition-all transform hover:-translate-y-0.5 active:scale-95 flex items-center gap-2 cursor-pointer"
                >
                  <LogIn size={16} /> 管理者ログイン（Google）
                </button>
              )}
            </motion.div>
          ) : selectedSeasons.length === 0 ? (
            <motion.div 
              id="no-selection-state"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              className="h-full flex flex-col items-center justify-center text-center bg-white border border-slate-200 rounded-3xl p-12 shadow-sm"
            >
              <div className="bg-amber-50 w-20 h-20 rounded-full flex items-center justify-center mb-6 animate-pulse">
                <Sparkles size={32} className="text-amber-500 fill-amber-500/10" />
              </div>
              <h2 className="text-xl font-bold text-slate-800 mb-2">シーズンを選択してください</h2>
              <p className="text-slate-500 max-w-sm mx-auto mb-4 text-xs leading-relaxed">
                分析を実行するには、左側パネルの「Select Seasons」から、表示したいシーズンにチェックを入れてください。
              </p>
              <p className="text-slate-400 max-w-xs mx-auto text-[11px] leading-relaxed">
                ※ 複数のシーズンを同時に選択し、合算した相性補完や採用傾向の分析を行うことも可能です。
              </p>
            </motion.div>
          ) : (
            <div id="main-content" className="max-w-5xl mx-auto space-y-6 pb-12">
              {/* Quick Summary Stats */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm transition-all hover:shadow-md">
                  <p className="text-[10px] text-slate-400 font-bold uppercase mb-1 flex items-center gap-1.5"><Users size={12} /> Total Records</p>
                  <p className="text-xl font-bold text-slate-900">{filteredTeams.length.toLocaleString()}</p>
                </div>
                <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm transition-all hover:shadow-md">
                  <p className="text-[10px] text-slate-400 font-bold uppercase mb-1 flex items-center gap-1.5"><BarChart3 size={12} /> {activeTab === 'type_coverage' ? 'Analyzed Pokemons' : activeTab === 'synergy_complement' ? 'Partner Candidates' : activeTab === 'usage_trend' ? 'Unique Pokemons' : 'Uni. Patterns'}</p>
                  <p className="text-xl font-bold text-slate-900">
                    {activeTab === 'type_coverage' ? topPokemonList.length : 
                     activeTab === 'synergy_complement' ? filteredSynergyComplementRankings.length : 
                     activeTab === 'usage_trend' ? usageTrendData.pokemons.length.toLocaleString() :
                     currentRanking.length.toLocaleString()}
                  </p>
                </div>
                <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm transition-all hover:shadow-md">
                  <p className="text-[10px] text-slate-400 font-bold uppercase mb-1 flex items-center gap-1.5"><ChevronDown size={12} /> Rank Range</p>
                  <p className="text-xl font-bold text-blue-600">#{rankRange.min}-#{rankRange.max}</p>
                </div>
                <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm transition-all hover:shadow-md">
                  <p className="text-[10px] text-slate-400 font-bold uppercase mb-1 flex items-center gap-1.5"><Search size={12} /> Filtering</p>
                  <p className="text-xl font-bold text-slate-900 truncate">{searchQuery || 'None'}</p>
                </div>
              </div>

              {activeTab === 'type_coverage' ? (
                /* Type Coverage Analysis View */
                <div className="space-y-6">
                  {/* index / chart bar card */}
                  <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
                    <div className="flex flex-col md:flex-row md:items-center justify-between border-b border-slate-100 pb-4 mb-4 gap-2">
                      <div>
                        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-2">
                          <BarChart3 size={14} className="text-blue-500" />
                          Environmental Type Offensive Effectiveness Index (環境通りやすさ指数)
                        </h3>
                        <p className="text-[10px] text-slate-400 font-medium normal-case mt-1 leading-relaxed">
                          上位 {topPokemonList.length} 件のポケモンに対して各タイプの攻撃がどれくらい有効であるかを示す指数です。値が1.0より高いほど、現在の環境において攻撃の通りが良い（一貫性がある）ことを意味します。
                        </p>
                      </div>
                      <div className="flex items-center gap-1 bg-slate-50 p-1.5 rounded-lg border border-slate-200 shrink-0">
                        <span className="text-[9px] font-bold text-slate-400 uppercase font-mono px-1">Top Type:</span>
                        <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${typeColors[typeCoverageStats[0]?.type] || 'bg-slate-500 text-white'}`}>
                          {typeCoverageStats[0]?.type} ({typeCoverageStats[0]?.score.toFixed(2)})
                        </span>
                      </div>
                    </div>

                    {/* Mode Toggle & Limit Controls */}
                    <div className="flex flex-col lg:flex-row gap-4 justify-between items-start lg:items-center mb-5 bg-slate-50 p-4 rounded-xl border border-slate-200">
                      {/* Left: Mode Toggle & Limit Controls */}
                      <div className="space-y-3 w-full lg:w-auto">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">集計方法:</span>
                          <div className="flex items-center gap-1 bg-slate-200/60 p-1 rounded-xl border border-slate-200/30 shrink-0">
                            <button
                              onClick={() => setCoverageMode('weighted')}
                              className={`px-3 py-1.5 rounded-lg text-[10px] md:text-xs font-bold transition-all duration-150 ${
                                coverageMode === 'weighted'
                                  ? 'bg-white text-blue-700 shadow-sm border border-slate-200/30'
                                  : 'text-slate-500 hover:text-slate-700'
                              }`}
                            >
                              加重平均 (出現数考慮)
                            </button>
                            <button
                              onClick={() => setCoverageMode('simple')}
                              className={`px-3 py-1.5 rounded-lg text-[10px] md:text-xs font-bold transition-all duration-150 ${
                                coverageMode === 'simple'
                                  ? 'bg-white text-blue-700 shadow-sm border border-slate-200/30'
                                  : 'text-slate-500 hover:text-slate-700'
                              }`}
                            >
                              単純平均 (一律)
                            </button>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">対象とする上位ポケモン数:</span>
                          <div className="flex flex-wrap items-center gap-1 bg-slate-200/60 p-1 rounded-xl border border-slate-200/30 shrink-0">
                            {[50, 100, 150, 200].map(val => (
                              <button
                                key={val}
                                onClick={() => setCoverageLimit(val)}
                                className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition-all duration-150 ${
                                  coverageLimit === val
                                    ? 'bg-white text-blue-700 shadow-sm border border-slate-200/30'
                                    : 'text-slate-500 hover:text-slate-700'
                                }`}
                              >
                                {val}種
                              </button>
                            ))}
                            <button
                              onClick={() => setCoverageLimit(null)}
                              className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition-all duration-150 ${
                                coverageLimit === null
                                  ? 'bg-white text-blue-700 shadow-sm border border-slate-200/30'
                                  : 'text-slate-500 hover:text-slate-700'
                              }`}
                            >
                              すべて
                            </button>
                          </div>
                          
                          {/* Custom input */}
                          <div className="flex items-center gap-1 ml-1">
                            <input
                              type="number"
                              min={1}
                              max={1000}
                              placeholder="カスタム"
                              value={coverageLimit || ''}
                              onChange={(e) => {
                                const val = parseInt(e.target.value);
                                if (isNaN(val) || val <= 0) {
                                  setCoverageLimit(null);
                                } else {
                                  setCoverageLimit(val);
                                }
                              }}
                              className="w-16 px-1.5 py-1 text-[10px] font-bold rounded-lg border border-slate-300 bg-white text-slate-700 focus:outline-none focus:border-blue-500 text-center"
                            />
                            <span className="text-[10px] font-bold text-slate-400">種</span>
                          </div>
                        </div>
                      </div>

                      {/* Right: Info description */}
                      <p className="text-[9.5px] md:text-[10px] text-slate-400 font-medium leading-relaxed max-w-sm lg:max-w-md xl:max-w-lg mt-2 lg:mt-0 lg:border-l lg:border-slate-200 lg:pl-4">
                        {coverageMode === 'weighted' 
                          ? `【加重平均】対象 ${topPokemonList.length} 件のポケモンの「構築内出現数」を重みとして集計しています。実際の対戦環境に近い一貫性を示す、実戦的な指標です。` 
                          : `【単純平均】対象 ${topPokemonList.length} 件に入る各ポケモンへの相性を一律（1匹=1票）として集計しています。遭遇頻度に関わらず広く満遍なく対応できているかを示す指標です。`}
                      </p>
                    </div>
                    
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3 pt-1">
                      {typeCoverageStats.map((item, index) => {
                        const isHigh = item.score > 1.0;
                        const isVeryHigh = item.score >= 1.15;
                        const activeSuperRate = coverageMode === 'weighted' ? item.superEffectiveRate : item.superEffectiveSimpleRate;
                        const activeResistantRate = coverageMode === 'weighted' ? item.resistantRate : item.resistantSimpleRate;
                        return (
                          <div 
                            key={item.type} 
                            className={`p-3 rounded-xl border flex flex-col justify-between transition-all hover:translate-y-[-2px] hover:shadow-sm duration-200 ${
                              isVeryHigh ? 'bg-blue-50/40 border-blue-200/80 shadow-tiny' :
                              isHigh ? 'bg-slate-50/60 border-slate-200' : 'bg-slate-100/30 border-slate-200/50'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1 mb-2">
                              <span className={`px-2 py-0.5 rounded text-[9px] font-bold ${typeColors[item.type] || 'bg-slate-500 text-white'}`}>
                                {item.type}
                              </span>
                              <span className="text-[9px] font-semibold text-slate-400 font-mono">#{index + 1}</span>
                            </div>
                            <div>
                              <p className={`text-base font-bold font-mono ${isVeryHigh ? 'text-blue-600' : isHigh ? 'text-slate-800' : 'text-slate-500'}`}>
                                {item.score.toFixed(3)}
                              </p>
                              <div className="flex justify-between items-center text-[9px] text-slate-400/80 font-medium mt-1">
                                <span>{coverageMode === 'weighted' ? '単純平均:' : '加重平均:'}</span>
                                <span className="font-mono font-bold text-slate-500">
                                  {(coverageMode === 'weighted' ? item.simpleScore : item.weightedScore).toFixed(3)}
                                </span>
                              </div>
                              {/* micro bar */}
                              <div className="w-full bg-slate-100 h-1 rounded-full mt-2 overflow-hidden">
                                <div 
                                  className={`h-full rounded-full transition-all duration-500 ${isVeryHigh ? 'bg-blue-500' : isHigh ? 'bg-indigo-400' : 'bg-slate-300'}`}
                                  style={{ width: `${Math.min((item.score / 2.0) * 100, 100)}%` }}
                                ></div>
                              </div>
                            </div>
                            <div className="mt-3 pt-2.5 border-t border-slate-100 text-[10px] space-y-1.5 text-slate-500">
                              <div className="flex justify-between items-center">
                                <span className="text-slate-400 font-semibold">抜群 (≥2.0x)</span>
                                <span className="font-mono font-bold text-red-500" title={`${coverageMode === 'weighted' ? '加重' : '単純'}環境シェア: ${activeSuperRate.toFixed(1)}%`}>
                                  {item.superEffectiveCount} <span className="text-[9px] text-slate-400 font-normal">/{topPokemonList.length}</span> <span className="text-[8px] font-normal text-slate-400">({activeSuperRate.toFixed(0)}%)</span>
                                </span>
                              </div>
                              <div className="flex justify-between items-center">
                                <span className="text-slate-400 font-semibold">半減 (≤0.5x)</span>
                                <span className="font-mono font-bold text-emerald-600" title={`${coverageMode === 'weighted' ? '加重' : '単純'}環境シェア: ${activeResistantRate.toFixed(1)}%`}>
                                  {item.resistantCount} <span className="text-[9px] text-slate-400 font-normal">/{topPokemonList.length}</span> <span className="text-[8px] font-normal text-slate-400">({activeResistantRate.toFixed(0)}%)</span>
                                </span>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Legend card */}
                  <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                    <span className="font-bold text-slate-700 text-[10px] uppercase tracking-wider flex items-center gap-1.5"><Info size={12} /> Damage Multipliers Legend (耐性・相性凡例)</span>
                    <div className="flex flex-wrap gap-2">
                      <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-red-500/25 border border-red-200/80 inline-block"></span><span className="text-[9px] font-bold text-slate-600">4.0x (4倍)</span></span>
                      <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-orange-500/15 border border-orange-200/50 inline-block"></span><span className="text-[9px] font-bold text-slate-600">2.0x (2倍)</span></span>
                      <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-slate-50/60 border border-slate-150 inline-block"></span><span className="text-[9px] font-bold text-slate-600">1.0x (等倍)</span></span>
                      <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-emerald-50 border border-emerald-100 inline-block"></span><span className="text-[9px] font-bold text-slate-600">0.5x (半減)</span></span>
                      <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-teal-100/50 border border-teal-200/50 inline-block"></span><span className="text-[9px] font-bold text-slate-600">0.25x (1/4)</span></span>
                      <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-slate-900/10 border border-slate-200 inline-block"></span><span className="text-[9px] font-bold text-slate-600">0.0x (無効)</span></span>
                    </div>
                  </div>

                  {/* Heatmap Matrix Table Card */}
                  <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
                    <div className="overflow-x-auto">
                      <div className="min-w-[1250px]">
                        {/* Table Header */}
                        <div 
                          className="bg-slate-100/70 border-b border-slate-200 py-3 px-4 md:px-5 font-bold uppercase text-[9px] md:text-[10px] text-slate-500 tracking-wider items-center"
                          style={{ display: 'grid', gridTemplateColumns: '50px 180px 70px repeat(18, minmax(0, 1fr))' }}
                        >
                          <div className="flex items-center">
                            <button
                              onClick={() => handleMatrixSort('no')}
                              className={`px-1.5 py-1 rounded text-[9px] font-bold flex items-center justify-start gap-0.5 transition-all outline-none ${
                                matrixSortKey === 'no' 
                                  ? 'text-blue-700 bg-blue-100/60 border border-blue-200 shadow-tiny font-black' 
                                  : 'text-slate-500 hover:bg-slate-200/50 hover:text-slate-700'
                              }`}
                              title="使用数順（オリジナル順位）でソート（クリックで昇順・降順切替え）"
                            >
                              <span>No.</span>
                              {matrixSortKey === 'no' && (
                                matrixSortDesc ? <ChevronDown size={11} className="stroke-[2.5px]" /> : <ChevronUp size={11} className="stroke-[2.5px]" />
                              )}
                            </button>
                          </div>
                          <div className="pl-1">Pokemon</div>
                          <div className="text-center">Types</div>
                          {/* 18 Types columns */}
                          {TYPES.map(type => {
                            const isSorted = matrixSortKey === type;
                            return (
                              <div key={type} className="text-center">
                                <button
                                  onClick={() => handleMatrixSort(type)}
                                  className={`w-full py-1 rounded flex flex-col items-center justify-center gap-0.5 transition-all outline-none ${
                                    isSorted
                                      ? 'bg-blue-100/80 border border-blue-200/50 ring-1 ring-blue-100 shadow-tiny scale-[1.03]'
                                      : 'hover:bg-slate-200/50'
                                  }`}
                                  title={`${type}耐性順でソート（クリックで降順/昇順切替え）`}
                                >
                                  <span className={`px-1.5 py-0.5 rounded text-[8px] font-black leading-none ${typeColors[type] || 'bg-slate-400 text-white'}`}>
                                    {type.substring(0, 2)}
                                  </span>
                                  {isSorted ? (
                                    matrixSortDesc ? <ChevronDown size={10} className="text-blue-600 stroke-[3px]" /> : <ChevronUp size={10} className="text-blue-600 stroke-[3px]" />
                                  ) : (
                                    <span className="w-2.5 h-2.5 block text-slate-300 leading-none text-[8px]">-</span>
                                  )}
                                </button>
                              </div>
                            );
                          })}
                        </div>

                        {/* Table Body */}
                        <div className="divide-y divide-slate-150">
                          {sortedTopPokemonList.length === 0 ? (
                            <div className="py-20 text-center text-slate-400">
                              <Search size={32} className="mx-auto mb-3 opacity-20" />
                              <p className="text-xs md:text-sm font-medium">該当するポケモンが見つかりません</p>
                            </div>
                          ) : (
                            sortedTopPokemonList.map((p) => (
                              <div 
                                key={p.name} 
                                className="py-3 px-4 md:px-5 items-center hover:bg-slate-50/80 transition-colors"
                                style={{ display: 'grid', gridTemplateColumns: '50px 180px 70px repeat(18, minmax(0, 1fr))' }}
                              >
                                {/* 順位 */}
                                <div className="font-mono text-[10px] md:text-sm font-bold text-slate-400 tabular-nums">
                                  {p.rankIndex.toString().padStart(2, '0')}
                                </div>

                                {/* ポケモン名 */}
                                <div className="flex flex-col pr-2 overflow-hidden">
                                  <span className="text-xs md:text-sm font-bold text-slate-800 truncate" title={p.name}>
                                    {p.name}
                                  </span>
                                  <span className="text-[9px] text-slate-400 font-mono font-bold mt-0.5 leading-none">
                                    {p.count.toLocaleString()}件 ({p.percentage.toFixed(1)}%)
                                  </span>
                                </div>

                                {/* タイプ属性 */}
                                <div className="flex gap-1 justify-center items-center">
                                  <span className={`px-1.5 py-0.5 rounded-[4px] text-[8px] font-extrabold text-center ${typeColors[p.type1] || 'bg-slate-500'}`}>
                                    {p.type1}
                                  </span>
                                  {p.type2 && p.type2 !== "" ? (
                                    <span className={`px-1.5 py-0.5 rounded-[4px] text-[8px] font-extrabold text-center ${typeColors[p.type2] || 'bg-slate-500'}`}>
                                      {p.type2}
                                    </span>
                                  ) : null}
                                </div>

                                {/* 18 Types values */}
                                {TYPES.map(atkType => {
                                  const mult = getEffectiveness(atkType, p.type1, p.type2, p.name);
                                  const isSortingTypeColumn = matrixSortKey === atkType;
                                  const isLevitateGroundImmune = atkType === "じめん" && hasDefiniteLevitate(p.name);
                                  return (
                                    <div 
                                      key={atkType} 
                                      className={`mx-1 text-center py-1.5 border border-dashed rounded-md text-[9px] font-bold font-mono transition-colors hover:border-slate-400/50 ${getEffectivenessStyle(mult)} ${
                                        isSortingTypeColumn ? 'ring-2 ring-blue-400 bg-blue-50/30' : ''
                                      }`}
                                      title={`${atkType}攻撃を受ける際の倍率: ${mult}x${isLevitateGroundImmune ? ' (特性ふゆう)' : ''}`}
                                    >
                                      {mult === 0.25 ? '¼' : mult === 0.5 ? '½' : mult === 1 ? '1' : mult}
                                    </div>
                                  );
                                })}
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              ) : activeTab === 'synergy_complement' ? (
                /* Type Synergy Complementarity View */
                <div className="space-y-6">
                  {/* Selector Card */}
                  <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm animate-fadeIn">
                    <div className="flex flex-col md:flex-row md:items-center justify-between border-b border-slate-100 pb-4 mb-6 gap-4">
                      <div>
                        <h3 className="text-sm font-bold uppercase tracking-wider text-slate-800 flex items-center gap-2">
                          <Sparkles size={16} className="text-amber-500 fill-amber-500/20" />
                          相性補完アナライザー (Mutual Type Coverage Analyzer)
                        </h3>
                        <p className="text-[10px] text-slate-400 font-medium normal-case mt-1 leading-relaxed">
                          {synergyScoreMode === 'raw'
                            ? '現在の計算式：互いの弱点に対する補完点（無効+4 / ¼+3 / ½+2 / ×2−2 / ×4−4）の合計スコアで評価します。'
                            : '弱点数割り計算式：互いの合計補完スコアを2匹の弱点合計数（×4弱点は2個分として換算）で割った平均値で評価します。'}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider hidden sm:inline">指数計算式:</span>
                        <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200">
                          <button
                            type="button"
                            onClick={() => setSynergyScoreMode('raw')}
                            className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                              synergyScoreMode === 'raw'
                                ? 'bg-white text-blue-700 shadow-sm border border-slate-200/60'
                                : 'text-slate-500 hover:text-slate-700'
                            }`}
                          >
                            合計スコア (通常)
                          </button>
                          <button
                            type="button"
                            onClick={() => setSynergyScoreMode('normalized')}
                            className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                              synergyScoreMode === 'normalized'
                                ? 'bg-white text-blue-700 shadow-sm border border-slate-200/60'
                                : 'text-slate-500 hover:text-slate-700'
                            }`}
                          >
                            弱点数割り (平均)
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      {/* Left: Input Selection */}
                      <div className="space-y-4">
                        <div>
                          <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">
                            基準ポケモンを選択 (Base Pokémon A)
                          </label>
                          <div className="relative">
                            <div className="relative">
                              <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
                              <input
                                type="text"
                                value={synergySearchText}
                                onFocus={() => setIsSynergyFocused(true)}
                                onBlur={() => {
                                  setTimeout(() => {
                                    setIsSynergyFocused(false);
                                    if (synergySearchText !== activeSynergyPokemonName) {
                                      const exactMatch = environmentPokemonList.find(p => 
                                        p.name.toLowerCase() === synergySearchText.toLowerCase().trim() ||
                                        normalizeSearchText(p.name) === normalizeSearchText(synergySearchText)
                                      );
                                      if (exactMatch) {
                                        setSelectedSynergyPokemon(exactMatch.name);
                                        setSynergySearchText(exactMatch.name);
                                      } else {
                                        setSynergySearchText(activeSynergyPokemonName);
                                      }
                                    }
                                  }, 200);
                                }}
                                onChange={(e) => setSynergySearchText(e.target.value)}
                                placeholder="ポケモン名やタイプを入力..."
                                className="w-full text-sm bg-white border border-slate-200 rounded-xl pl-11 pr-10 py-3 outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all font-bold text-slate-800 shadow-sm"
                              />
                              {synergySearchText && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSynergySearchText('');
                                    setSelectedSynergyPokemon('');
                                  }}
                                  className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 font-bold p-1 hover:bg-slate-100 rounded-full transition-all text-xs"
                                  title="クリア"
                                >
                                  ✕
                                </button>
                              )}
                            </div>

                            {/* Suggestions Dropdown */}
                            {isSynergyFocused && (
                              <div className="absolute left-0 right-0 mt-1.5 bg-white border border-slate-200 rounded-xl shadow-xl z-50 max-h-60 overflow-y-auto divide-y divide-slate-100/60 animate-fadeIn">
                                {filteredSuggestions.length === 0 ? (
                                  <div className="p-4 text-center text-xs text-slate-400">
                                    該当するポケモンが見つかりません
                                  </div>
                                ) : (
                                  filteredSuggestions.map((p) => {
                                    const isSelected = p.name === activeSynergyPokemonName;
                                    return (
                                      <div
                                        key={p.name}
                                        onMouseDown={() => {
                                          setSelectedSynergyPokemon(p.name);
                                          setSynergySearchText(p.name);
                                          setIsSynergyFocused(false);
                                        }}
                                        className={`flex items-center justify-between px-4 py-2.5 cursor-pointer text-xs md:text-sm transition-all hover:bg-slate-50 ${
                                          isSelected ? 'bg-blue-50/60 font-bold text-blue-600' : 'text-slate-700'
                                        }`}
                                      >
                                        <div className="flex items-center gap-2">
                                          <span className="font-bold">{p.name}</span>
                                          <span className="text-[10px] text-slate-400 font-mono">({p.count}件)</span>
                                        </div>
                                        <div className="flex gap-1">
                                          <span className={`text-[8px] px-1.5 py-0.5 rounded font-bold ${typeColors[p.type1] || 'bg-slate-500 text-white'}`}>{p.type1}</span>
                                          {p.type2 && (
                                            <span className={`text-[8px] px-1.5 py-0.5 rounded font-bold ${typeColors[p.type2] || 'bg-slate-500 text-white'}`}>{p.type2}</span>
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

                        {/* Diagnose Partner B Search Input */}
                        <div>
                          <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">
                            特定の相棒との相性を診断 - 任意 (Diagnose Partner B)
                          </label>
                          <div className="relative">
                            <div className="relative">
                              <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
                              <input
                                type="text"
                                value={diagnoseSearchText}
                                onFocus={() => setIsDiagnoseFocused(true)}
                                onBlur={() => {
                                  setTimeout(() => {
                                    setIsDiagnoseFocused(false);
                                    if (diagnoseSearchText !== selectedDiagnosePokemon) {
                                      const exactMatch = environmentPokemonList.find(p => 
                                        (p.name.toLowerCase() === diagnoseSearchText.toLowerCase().trim() ||
                                         normalizeSearchText(p.name) === normalizeSearchText(diagnoseSearchText)) &&
                                        p.name !== activeSynergyPokemonName &&
                                        normalizeSearchText(p.name) !== normalizeSearchText(activeSynergyPokemonName)
                                      );
                                      if (exactMatch) {
                                        setSelectedDiagnosePokemon(exactMatch.name);
                                        setDiagnoseSearchText(exactMatch.name);
                                      } else {
                                        setDiagnoseSearchText(selectedDiagnosePokemon);
                                      }
                                    }
                                  }, 200);
                                }}
                                onChange={(e) => setDiagnoseSearchText(e.target.value)}
                                placeholder="ポケモンの名前やタイプを入力..."
                                className="w-full text-sm bg-white border border-slate-200 rounded-xl pl-11 pr-10 py-3 outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all font-bold text-slate-800 shadow-sm"
                              />
                              {diagnoseSearchText && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setDiagnoseSearchText('');
                                    setSelectedDiagnosePokemon('');
                                  }}
                                  className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 font-bold p-1 hover:bg-slate-100 rounded-full transition-all text-xs"
                                  title="クリア"
                                >
                                  ✕
                                </button>
                              )}
                            </div>

                            {/* Suggestions Dropdown for Diagnose B */}
                            {isDiagnoseFocused && (
                              <div className="absolute left-0 right-0 mt-1.5 bg-white border border-slate-200 rounded-xl shadow-xl z-50 max-h-60 overflow-y-auto divide-y divide-slate-100/60 animate-fadeIn font-sans">
                                {filteredDiagnoseSuggestions.length === 0 ? (
                                  <div className="p-4 text-center text-xs text-slate-400">
                                    該当するポケモンが見つかりません（基準ポケモン以外）
                                  </div>
                                ) : (
                                  filteredDiagnoseSuggestions.map((p) => {
                                    const isSelected = p.name === selectedDiagnosePokemon;
                                    return (
                                      <div
                                        key={p.name}
                                        onMouseDown={() => {
                                          setSelectedDiagnosePokemon(p.name);
                                          setDiagnoseSearchText(p.name);
                                          setIsDiagnoseFocused(false);
                                        }}
                                        className={`flex items-center justify-between px-4 py-2.5 cursor-pointer text-xs md:text-sm transition-all hover:bg-slate-50 ${
                                          isSelected ? 'bg-blue-50 font-bold text-blue-600' : 'text-slate-700'
                                        }`}
                                      >
                                        <div className="flex items-center gap-2">
                                          <span className="font-bold">{p.name}</span>
                                          <span className="text-[10px] text-slate-400 font-mono">({p.count}件)</span>
                                        </div>
                                        <div className="flex gap-1">
                                          <span className={`text-[8px] px-1.5 py-0.5 rounded font-bold ${typeColors[p.type1] || 'bg-slate-500 text-white'}`}>{p.type1}</span>
                                          {p.type2 && (
                                            <span className={`text-[8px] px-1.5 py-0.5 rounded font-bold ${typeColors[p.type2] || 'bg-slate-500 text-white'}`}>{p.type2}</span>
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

                        {/* Quick selectors matching the top environment Pokemon */}
                        {environmentPokemonList.length > 0 && (
                          <div>
                            <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest mb-1.5">環境の人気ポケモンから選択：</p>
                            <div className="flex flex-wrap gap-1.5">
                              {environmentPokemonList.slice(0, 8).map((p) => {
                                const isActive = p.name === activeSynergyPokemonName;
                                return (
                                  <button
                                    key={p.name}
                                    onClick={() => setSelectedSynergyPokemon(p.name)}
                                    className={`text-[10px] px-2.5 py-1 rounded-lg font-bold border transition-all ${
                                      isActive 
                                        ? 'bg-blue-600 text-white border-blue-600 shadow-md transform -translate-y-0.5' 
                                        : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100 hover:border-slate-300'
                                    }`}
                                  >
                                    {p.name}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Right: Selected Pokemon Defensive Status */}
                      {(() => {
                        const basePoke = environmentPokemonList.find(p => p.name === activeSynergyPokemonName);
                        if (!basePoke) return null;
                        const baseProf = getFullDefensiveProfile(basePoke.name, basePoke.type1, basePoke.type2);
                        const weakTypes = TYPES.filter(t => baseProf[t] > 1.0);
                        const immuneTypes = TYPES.filter(t => baseProf[t] === 0);
                        const resistTypes = TYPES.filter(t => baseProf[t] > 0 && baseProf[t] < 1.0);

                        return (
                          <div className="bg-slate-50 p-4 rounded-xl border border-slate-200/60 flex flex-col justify-between">
                            <div>
                              <div className="flex items-center gap-2 mb-2">
                                <span className="text-xs font-bold text-slate-400">基準ポケモンA:</span>
                                <p className="text-base font-extrabold text-slate-800">{basePoke.name}</p>
                                <div className="flex gap-1.5 ml-1">
                                  <span className={`text-[9px] px-2 py-0.5 rounded-full font-bold ${typeColors[basePoke.type1] || 'bg-slate-500'}`}>{basePoke.type1}</span>
                                  {basePoke.type2 && (
                                    <span className={`text-[9px] px-2 py-0.5 rounded-full font-bold ${typeColors[basePoke.type2] || 'bg-slate-500'}`}>{basePoke.type2}</span>
                                  )}
                                </div>
                              </div>

                              <div className="space-y-2 mt-3">
                                <div>
                                  <div className="flex items-center justify-between mb-1">
                                    <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">弱点タイプ (Weaknesses):</span>
                                    {weakTypes.length > 0 && (() => {
                                      const weakWeight = weakTypes.reduce((sum, t) => sum + (baseProf[t] === 4.0 ? 2 : 1), 0);
                                      return (
                                        <span className="text-[9px] font-bold font-mono text-slate-500 bg-white px-1.5 py-0.5 rounded border border-slate-200">
                                          換算 {weakWeight}個{weakWeight !== weakTypes.length ? ` (x4は2換算)` : ''}
                                        </span>
                                      );
                                    })()}
                                  </div>
                                  <div className="flex flex-wrap gap-1">
                                    {weakTypes.length === 0 ? (
                                      <span className="text-[10px] font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-100">なし (無弱点)</span>
                                    ) : (
                                      weakTypes.map(t => (
                                        <span key={t} className={`text-[10px] font-bold px-1.5 py-0.5 rounded border flex items-center gap-1 ${
                                          baseProf[t] === 4.0 ? 'bg-red-50 text-red-600 border-red-200' : 'bg-orange-50 text-orange-600 border-orange-200'
                                        }`}>
                                          {t} <span className="text-[8px] font-mono opacity-80">{baseProf[t]}x</span>
                                        </span>
                                      ))
                                    )}
                                  </div>
                                </div>

                                <div className="grid grid-cols-2 gap-2 pt-2">
                                  <div>
                                    <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest block mb-1">耐性あり (Resists):</span>
                                    <div className="flex flex-wrap gap-0.5 max-h-[50px] overflow-y-auto">
                                      {resistTypes.length === 0 ? (
                                        <span className="text-[8px] text-slate-400">なし</span>
                                      ) : (
                                        resistTypes.map(t => (
                                          <span key={t} className="text-[8px] font-bold bg-white text-slate-500 border border-slate-200 px-1 py-0.2 rounded" title={`${t}: ${baseProf[t]}x`}>
                                            {t}
                                          </span>
                                        ))
                                      )}
                                    </div>
                                  </div>
                                  <div>
                                    <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest block mb-1">無効タイプ (Immune):</span>
                                    <div className="flex flex-wrap gap-0.5 max-h-[50px] overflow-y-auto">
                                      {immuneTypes.length === 0 ? (
                                        <span className="text-[8px] text-slate-400">なし</span>
                                      ) : (
                                        immuneTypes.map(t => (
                                          <span key={t} className="text-[8px] font-bold bg-slate-800 text-white px-1 py-0.2 rounded">
                                            {t}
                                          </span>
                                        ))
                                      )}
                                    </div>
                                  </div>
                                </div>
                              </div>
                            </div>

                            <div className="mt-4 pt-3 border-t border-slate-200/50 text-[10px] text-slate-500 font-medium">
                              構築データ内での出現数: <span className="font-bold text-slate-700 font-mono">{basePoke.count}件 ({basePoke.percentage.toFixed(2)}%)</span>
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  </div>

                  {/* Individual Diagnosis Result if selected */}
                  {diagnoseSynergyResult && (
                    <div className="space-y-4 bg-indigo-50/10 p-5 rounded-2xl border border-dashed border-indigo-200 animate-fadeIn">
                      <div className="flex items-center justify-between">
                        <h4 className="text-xs font-bold uppercase tracking-wider text-indigo-600 flex items-center gap-1.5 font-sans">
                          <Search size={14} className="animate-pulse" /> 個別相性診断結果 (Selected Partner Diagnosis)
                        </h4>
                        <button
                          onClick={() => {
                            setSelectedDiagnosePokemon('');
                            setDiagnoseSearchText('');
                          }}
                          className="text-[10px] text-slate-400 hover:text-slate-600 font-bold bg-white px-2.5 py-1 rounded-lg border border-slate-200 shadow-sm transition-all"
                        >
                          診断を閉じる
                        </button>
                      </div>

                      {(() => {
                        const item = diagnoseSynergyResult;
                        const partner = item.pokemon;
                        const isNormalized = synergyScoreMode === 'normalized';
                        const scoreColor = isNormalized
                          ? (item.normalizedScore > 1.5 ? 'text-emerald-700 bg-emerald-50 border-emerald-200' :
                             item.normalizedScore > 0.75 ? 'text-blue-700 bg-blue-50 border-blue-200' :
                             item.normalizedScore >= 0 ? 'text-slate-700 bg-slate-50 border-slate-200' :
                             'text-red-700 bg-red-50 border-red-200')
                          : (item.rawScore > 10 ? 'text-emerald-700 bg-emerald-50 border-emerald-200' :
                             item.rawScore > 5 ? 'text-blue-700 bg-blue-50 border-blue-200' :
                             item.rawScore >= 0 ? 'text-slate-700 bg-slate-50 border-slate-200' :
                             'text-red-700 bg-red-50 border-red-200');
                        const formattedMainScore = isNormalized
                          ? `${item.normalizedScore > 0 ? '+' : ''}${item.normalizedScore.toFixed(2)}`
                          : `${item.rawScore > 0 ? '+' : ''}${item.rawScore}`;
                        const formattedSubScore = isNormalized
                          ? `合計 ${item.rawScore > 0 ? '+' : ''}${item.rawScore} ÷ 弱点${item.totalWeaknessCount}`
                          : `平均 ${item.normalizedScore > 0 ? '+' : ''}${item.normalizedScore.toFixed(2)} (弱点${item.totalWeaknessCount})`;

                        return (
                          <div className="bg-white rounded-2xl border border-indigo-200 p-5 md:p-6 shadow-md hover:shadow-lg transition-all border-l-4 border-l-indigo-500 relative overflow-hidden">
                            {/* Score badge at top-right */}
                            <div className="absolute right-5 top-5 md:right-6 md:top-6 flex items-center gap-4">
                              <div className="text-right hidden sm:block">
                                <p className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">環境データ</p>
                                <p className="text-[11px] font-bold text-slate-600 font-mono">
                                  登場数: {partner.count}件 ({partner.percentage.toFixed(1)}%)
                                </p>
                              </div>
                              <div className={`px-4 py-2 rounded-xl border flex flex-col items-center justify-center ${scoreColor} shadow-sm min-w-[136px]`}>
                                <span className="text-[8px] font-bold uppercase tracking-wider opacity-80 leading-none mb-1">
                                  {isNormalized ? '弱点数割り指数' : '相性補完指数'}
                                </span>
                                <span className="text-xl font-extrabold font-mono tracking-tight">{formattedMainScore} pt</span>
                                <span className="text-[9px] font-bold font-mono opacity-75 mt-0.5 leading-none">{formattedSubScore}</span>
                              </div>
                            </div>

                            {/* Left side: basic details */}
                            <div className="max-w-[70%]">
                              <div className="flex items-center gap-2.5 mb-2.5">
                                <span className="text-xs font-bold text-indigo-600 font-mono bg-indigo-50 rounded-lg px-2 py-0.5 border border-indigo-100 italic">DIAGNOSIS</span>
                                <p className="text-lg font-extrabold text-slate-800">{partner.name}</p>
                                <div className="flex gap-1">
                                  <span className={`text-[8px] px-1.5 py-0.5 rounded font-bold ${typeColors[partner.type1] || 'bg-slate-500'}`}>{partner.type1}</span>
                                  {partner.type2 && (
                                    <span className={`text-[8px] px-1.5 py-0.5 rounded font-bold ${typeColors[partner.type2] || 'bg-slate-500'}`}>{partner.type2}</span>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div className="h-px bg-slate-100 my-4"></div>

                            {/* Breakdown details */}
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-1">
                              {/* Base A weaknesses covered by Candidate B */}
                              <div className="bg-slate-50/50 p-3 rounded-xl border border-slate-100">
                                <p className="text-[10px] font-bold text-slate-600 uppercase tracking-wider mb-2 flex items-center justify-between gap-1">
                                  <span className="flex items-center gap-1">
                                    <span className="w-1.5 h-1.5 rounded-full bg-blue-500"></span>
                                    {activeSynergyPokemonName}の弱点を{partner.name}がカバー
                                  </span>
                                  <span className="text-[9px] font-mono text-slate-400 shrink-0">弱点{item.baseWeaknessCount}</span>
                                </p>
                                {item.weaknessCoverageDetailsA.length === 0 ? (
                                  <p className="text-[10px] text-slate-400 italic">カバー対象の弱点がありません</p>
                                ) : (
                                  <div className="flex flex-col gap-1.5">
                                    {item.weaknessCoverageDetailsA.map((cov, cIdx) => (
                                      <div key={cIdx} className="flex items-center justify-between text-[11px] gap-2">
                                        <span className="text-slate-600 font-semibold">{cov.type}弱点 ({cov.mult}x)</span>
                                        <div className="flex items-center gap-2">
                                          <span className="text-slate-400">➔</span>
                                          <span className={`font-mono font-bold px-1.5 py-0.5 rounded ${
                                            cov.candidateMult === 0 ? 'bg-slate-800 text-white' :
                                            cov.candidateMult <= 0.25 ? 'bg-teal-100 text-teal-800' :
                                            cov.candidateMult <= 0.5 ? 'bg-emerald-50 text-emerald-700' :
                                            cov.candidateMult >= 2.0 ? 'bg-red-50 text-red-600' :
                                            'bg-white text-slate-600 border border-slate-200'
                                          }`}>
                                            {cov.candidateMult === 0 ? '無効 (0x)' : `${cov.candidateMult}x`}
                                          </span>
                                          <span className={`font-mono text-[9px] font-bold ${cov.score > 0 ? 'text-green-600' : cov.score === 0 ? 'text-slate-400' : 'text-red-500'}`}>
                                            {cov.score > 0 ? `+${cov.score}` : cov.score}
                                          </span>
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>

                              {/* Candidate B weaknesses covered by Base A */}
                              <div className="bg-slate-50/50 p-3 rounded-xl border border-slate-100">
                                <p className="text-[10px] font-bold text-slate-600 uppercase tracking-wider mb-2 flex items-center justify-between gap-1">
                                  <span className="flex items-center gap-1">
                                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500"></span>
                                    {partner.name}の弱点を{activeSynergyPokemonName}がカバー
                                  </span>
                                  <span className="text-[9px] font-mono text-slate-400 shrink-0">弱点{item.condWeaknessCount}</span>
                                </p>
                                {item.weaknessCoverageDetailsB.length === 0 ? (
                                  <p className="text-[10px] text-slate-400 italic">カバー対象の弱点がありません</p>
                                ) : (
                                  <div className="flex flex-col gap-1.5">
                                    {item.weaknessCoverageDetailsB.map((cov, cIdx) => (
                                      <div key={cIdx} className="flex items-center justify-between text-[11px] gap-2">
                                        <span className="text-slate-600 font-semibold">{cov.type}弱点 ({cov.mult}x)</span>
                                        <div className="flex items-center gap-2">
                                          <span className="text-slate-400">➔</span>
                                          <span className={`font-mono font-bold px-1.5 py-0.5 rounded ${
                                            cov.baseMult === 0 ? 'bg-slate-800 text-white' :
                                            cov.baseMult <= 0.25 ? 'bg-teal-100 text-teal-800' :
                                            cov.baseMult <= 0.5 ? 'bg-emerald-50 text-emerald-700' :
                                            cov.baseMult >= 2.0 ? 'bg-red-50 text-red-600' :
                                            'bg-white text-slate-600 border border-slate-200'
                                          }`}>
                                            {cov.baseMult === 0 ? '無効 (0x)' : `${cov.baseMult}x`}
                                          </span>
                                          <span className={`font-mono text-[9px] font-bold ${cov.score > 0 ? 'text-green-600' : cov.score === 0 ? 'text-slate-400' : 'text-red-500'}`}>
                                            {cov.score > 0 ? `+${cov.score}` : cov.score}
                                          </span>
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </div>

                             {/* Shared Weaknesses warning if any */}
                             {item.sharedWeaknesses.length > 0 && (
                               <div className="bg-red-50 text-red-700 border border-red-100 p-2.5 rounded-xl text-[10px] mt-3 flex items-center gap-2 font-semibold">
                                 <span className="px-1.5 py-0.5 bg-red-100 rounded text-red-800 font-extrabold uppercase">Shared Weaknesses</span>
                                 <span>
                                   共通弱点：{item.sharedWeaknesses.join(', ')}。同じタイプの攻撃に一貫性をとられる危険性があります。
                                 </span>
                               </div>
                             )}
                          </div>
                        );
                      })()}
                    </div>
                  )}

                  {/* Recommendations list */}
                  <div className="space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
                      <div className="flex items-center gap-2">
                        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                          <ChevronDown size={14} className="text-blue-500" /> 相性補完に優れた推奨ポケモン (Top 10 Support Partners)
                        </h4>
                        <span className="text-[10px] font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full font-mono">
                          {filteredSynergyComplementRankings.length}匹
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {/* メガ切り替えボタン: 全部あり / メガのみ / メガなし */}
                        <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200">
                          <button
                            type="button"
                            onClick={() => setSynergyMegaFilter('all')}
                            className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                              synergyMegaFilter === 'all'
                                ? 'bg-white text-blue-700 shadow-sm border border-slate-200/60'
                                : 'text-slate-500 hover:text-slate-700'
                            }`}
                          >
                            全部あり
                          </button>
                          <button
                            type="button"
                            onClick={() => setSynergyMegaFilter('mega_only')}
                            className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                              synergyMegaFilter === 'mega_only'
                                ? 'bg-white text-blue-700 shadow-sm border border-slate-200/60'
                                : 'text-slate-500 hover:text-slate-700'
                            }`}
                          >
                            メガのみ
                          </button>
                          <button
                            type="button"
                            onClick={() => setSynergyMegaFilter('no_mega')}
                            className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                              synergyMegaFilter === 'no_mega'
                                ? 'bg-white text-blue-700 shadow-sm border border-slate-200/60'
                                : 'text-slate-500 hover:text-slate-700'
                            }`}
                          >
                            メガなし
                          </button>
                        </div>

                        {/* 計算式切り替えボタン: 合計 / 弱点数割 */}
                        <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200">
                          <button
                            type="button"
                            onClick={() => setSynergyScoreMode('raw')}
                            className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                              synergyScoreMode === 'raw'
                                ? 'bg-white text-blue-700 shadow-sm border border-slate-200/60'
                                : 'text-slate-500 hover:text-slate-700'
                            }`}
                          >
                            合計
                          </button>
                          <button
                            type="button"
                            onClick={() => setSynergyScoreMode('normalized')}
                            className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                              synergyScoreMode === 'normalized'
                                ? 'bg-white text-blue-700 shadow-sm border border-slate-200/60'
                                : 'text-slate-500 hover:text-slate-700'
                            }`}
                          >
                            弱点数割
                          </button>
                        </div>
                      </div>
                    </div>

                    {filteredSynergyComplementRankings.length === 0 ? (
                      <div className="bg-white rounded-2xl border border-slate-200 p-16 text-center text-slate-400 animate-fadeIn">
                        <p className="text-xs md:text-sm font-medium">
                          {synergyMegaFilter === 'mega_only' ? '条件に一致するメガシンカの相棒候補が見つかりません' :
                           synergyMegaFilter === 'no_mega' ? '条件に一致するメガなしの相棒候補が見つかりません' :
                           '相棒候補のポケモンが見つかりません'}
                        </p>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 gap-4">
                        {filteredSynergyComplementRankings.slice(0, 10).map((item, idx) => {
                          const partner = item.pokemon;
                          const isNormalized = synergyScoreMode === 'normalized';
                          const scoreColor = isNormalized
                            ? (item.normalizedScore > 1.5 ? 'text-emerald-700 bg-emerald-50 border-emerald-200' :
                               item.normalizedScore > 0.75 ? 'text-blue-700 bg-blue-50 border-blue-200' :
                               item.normalizedScore >= 0 ? 'text-slate-700 bg-slate-50 border-slate-200' :
                               'text-red-700 bg-red-50 border-red-200')
                            : (item.rawScore > 10 ? 'text-emerald-700 bg-emerald-50 border-emerald-200' :
                               item.rawScore > 5 ? 'text-blue-700 bg-blue-50 border-blue-200' :
                               item.rawScore >= 0 ? 'text-slate-700 bg-slate-50 border-slate-200' :
                               'text-red-700 bg-red-50 border-red-200');
                          const formattedMainScore = isNormalized
                            ? `${item.normalizedScore > 0 ? '+' : ''}${item.normalizedScore.toFixed(2)}`
                            : `${item.rawScore > 0 ? '+' : ''}${item.rawScore}`;
                          const formattedSubScore = isNormalized
                            ? `合計 ${item.rawScore > 0 ? '+' : ''}${item.rawScore} ÷ 弱点${item.totalWeaknessCount}`
                            : `平均 ${item.normalizedScore > 0 ? '+' : ''}${item.normalizedScore.toFixed(2)} (弱点${item.totalWeaknessCount})`;

                          return (
                            <motion.div
                              key={partner.name}
                              initial={{ opacity: 0, y: 10 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{ duration: 0.2, delay: idx * 0.04 }}
                              className="bg-white rounded-2xl border border-slate-200 p-5 md:p-6 shadow-sm hover:shadow-md transition-all border-l-4 border-l-blue-500 relative overflow-hidden"
                            >
                              {/* Score badge at top-right */}
                              <div className="absolute right-5 top-5 md:right-6 md:top-6 flex items-center gap-4">
                                <div className="text-right hidden sm:block">
                                  <p className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">環境データ</p>
                                  <p className="text-[11px] font-bold text-slate-600 font-mono">
                                    登場数: {partner.count}件 ({partner.percentage.toFixed(1)}%)
                                  </p>
                                </div>
                                <div className={`px-4 py-2 rounded-xl border flex flex-col items-center justify-center ${scoreColor} shadow-sm min-w-[136px]`}>
                                  <span className="text-[8px] font-bold uppercase tracking-wider opacity-80 leading-none mb-1">
                                    {isNormalized ? '弱点数割り指数' : '相性補完指数'}
                                  </span>
                                  <span className="text-xl font-extrabold font-mono tracking-tight">{formattedMainScore} pt</span>
                                  <span className="text-[9px] font-bold font-mono opacity-75 mt-0.5 leading-none">{formattedSubScore}</span>
                                </div>
                              </div>

                              {/* Left side: basic details */}
                              <div className="max-w-[70%]">
                                <div className="flex items-center gap-2.5 mb-2.5">
                                  <span className="text-xs font-bold text-slate-400 font-mono bg-slate-100 rounded-lg px-2 py-0.5 border border-slate-200/80 italic">RECOM: {String(idx + 1).padStart(2, '0')}</span>
                                  <p className="text-lg font-extrabold text-slate-800">{partner.name}</p>
                                  <div className="flex gap-1">
                                    <span className={`text-[8px] px-1.5 py-0.5 rounded font-bold ${typeColors[partner.type1] || 'bg-slate-500'}`}>{partner.type1}</span>
                                    {partner.type2 && (
                                      <span className={`text-[8px] px-1.5 py-0.5 rounded font-bold ${typeColors[partner.type2] || 'bg-slate-500'}`}>{partner.type2}</span>
                                    )}
                                  </div>
                                </div>
                              </div>

                              <div className="h-px bg-slate-100 my-4"></div>

                              {/* Breakdown details */}
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-1">
                                {/* Base A weaknesses covered by Candidate B */}
                                <div className="bg-slate-50/50 p-3 rounded-xl border border-slate-100">
                                  <p className="text-[10px] font-bold text-slate-600 uppercase tracking-wider mb-2 flex items-center justify-between gap-1">
                                    <span className="flex items-center gap-1">
                                      <span className="w-1.5 h-1.5 rounded-full bg-blue-500"></span>
                                      {activeSynergyPokemonName}の弱点を{partner.name}がカバー
                                    </span>
                                    <span className="text-[9px] font-mono text-slate-400 shrink-0">弱点{item.baseWeaknessCount}</span>
                                  </p>
                                  {item.weaknessCoverageDetailsA.length === 0 ? (
                                    <p className="text-[10px] text-slate-400 italic">カバー対象の弱点がありません</p>
                                  ) : (
                                    <div className="flex flex-col gap-1.5">
                                      {item.weaknessCoverageDetailsA.map((cov, cIdx) => (
                                        <div key={cIdx} className="flex items-center justify-between text-[11px] gap-2">
                                          <span className="text-slate-600 font-semibold">{cov.type}弱点 ({cov.mult}x)</span>
                                          <div className="flex items-center gap-2">
                                            <span className="text-slate-400">➔</span>
                                            <span className={`font-mono font-bold px-1.5 py-0.5 rounded ${
                                              cov.candidateMult === 0 ? 'bg-slate-800 text-white' :
                                              cov.candidateMult <= 0.25 ? 'bg-teal-100 text-teal-800' :
                                              cov.candidateMult <= 0.5 ? 'bg-emerald-50 text-emerald-700' :
                                              cov.candidateMult >= 2.0 ? 'bg-red-50 text-red-600' :
                                              'bg-white text-slate-600 border border-slate-200'
                                            }`}>
                                              {cov.candidateMult === 0 ? '無効 (0x)' : `${cov.candidateMult}x`}
                                            </span>
                                            <span className={`font-mono text-[9px] font-bold ${cov.score > 0 ? 'text-green-600' : cov.score === 0 ? 'text-slate-400' : 'text-red-500'}`}>
                                              {cov.score > 0 ? `+${cov.score}` : cov.score}
                                            </span>
                                          </div>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </div>

                                {/* Candidate B weaknesses covered by Base A */}
                                <div className="bg-slate-50/50 p-3 rounded-xl border border-slate-100">
                                  <p className="text-[10px] font-bold text-slate-600 uppercase tracking-wider mb-2 flex items-center justify-between gap-1">
                                    <span className="flex items-center gap-1">
                                      <span className="w-1.5 h-1.5 rounded-full bg-amber-500"></span>
                                      {partner.name}の弱点を{activeSynergyPokemonName}がカバー
                                    </span>
                                    <span className="text-[9px] font-mono text-slate-400 shrink-0">弱点{item.condWeaknessCount}</span>
                                  </p>
                                  {item.weaknessCoverageDetailsB.length === 0 ? (
                                    <p className="text-[10px] text-slate-400 italic">カバー対象の弱点がありません</p>
                                  ) : (
                                    <div className="flex flex-col gap-1.5">
                                      {item.weaknessCoverageDetailsB.map((cov, cIdx) => (
                                        <div key={cIdx} className="flex items-center justify-between text-[11px] gap-2">
                                          <span className="text-slate-600 font-semibold">{cov.type}弱点 ({cov.mult}x)</span>
                                          <div className="flex items-center gap-2">
                                            <span className="text-slate-400">➔</span>
                                            <span className={`font-mono font-bold px-1.5 py-0.5 rounded ${
                                              cov.baseMult === 0 ? 'bg-slate-800 text-white' :
                                              cov.baseMult <= 0.25 ? 'bg-teal-100 text-teal-800' :
                                              cov.baseMult <= 0.5 ? 'bg-emerald-50 text-emerald-700' :
                                              cov.baseMult >= 2.0 ? 'bg-red-50 text-red-600' :
                                              'bg-white text-slate-600 border border-slate-200'
                                            }`}>
                                              {cov.baseMult === 0 ? '無効 (0x)' : `${cov.baseMult}x`}
                                            </span>
                                            <span className={`font-mono text-[9px] font-bold ${cov.score > 0 ? 'text-green-600' : cov.score === 0 ? 'text-slate-400' : 'text-red-500'}`}>
                                              {cov.score > 0 ? `+${cov.score}` : cov.score}
                                            </span>
                                          </div>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              </div>

                              {/* Shared Weaknesses warning if any */}
                              {item.sharedWeaknesses.length > 0 && (
                                <div className="bg-red-50 text-red-700 border border-red-100 p-2.5 rounded-xl text-[10px] mt-3 flex items-center gap-2 font-semibold">
                                  <span className="px-1.5 py-0.5 bg-red-100 rounded text-red-800 font-extrabold uppercase">Shared Weaknesses</span>
                                  <span>
                                    共通弱点：{item.sharedWeaknesses.join(', ')}。同じタイプの攻撃に一貫性をとられる危険性があります。
                                  </span>
                                </div>
                              )}
                            </motion.div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              ) : activeTab === 'usage_trend' ? (
                /* Pokemon Usage Trend View Across Seasons */
                <div className="space-y-6 animate-fadeIn">
                  <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
                    {/* Header Description & Controls */}
                    <div className="flex flex-col md:flex-row md:items-center justify-between border-b border-slate-100 pb-4 gap-3">
                      <div>
                        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-2">
                          <TrendingUp size={16} className="text-blue-500" />
                          各ポケモンのシーズン別使用数・使用率の変遷
                        </h3>
                        <p className="text-[10px] text-slate-400 font-medium normal-case mt-1 leading-relaxed">
                          全シーズン（または選択中のシーズン）における各ポケモンの採用実績です。列ヘッダーをクリックすると、特定のシーズンでの使用数（使用率）で降順・昇順ソートができます。
                        </p>
                      </div>

                      {/* Value Display Mode Switch & Summary Badge */}
                      <div className="flex flex-wrap items-center gap-3">
                        <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200">
                          <button
                            onClick={() => setTrendValueType('count')}
                            className={`px-3 py-1.5 rounded-lg text-[10px] font-bold transition-all cursor-pointer ${
                              trendValueType === 'count'
                                ? 'bg-white text-blue-700 shadow-sm border border-slate-200/50'
                                : 'text-slate-500 hover:text-slate-700'
                            }`}
                          >
                            使用数 (チーム数)
                          </button>
                          <button
                            onClick={() => setTrendValueType('percentage')}
                            className={`px-3 py-1.5 rounded-lg text-[10px] font-bold transition-all cursor-pointer ${
                              trendValueType === 'percentage'
                                ? 'bg-white text-blue-700 shadow-sm border border-slate-200/50'
                                : 'text-slate-500 hover:text-slate-700'
                            }`}
                          >
                            使用率 (%)
                          </button>
                        </div>

                        <div className="bg-slate-50 border border-slate-200 px-3 py-1.5 rounded-xl text-[10px] text-slate-500 font-mono font-bold">
                          対象シーズン: <span className="text-blue-600">{usageTrendData.seasonsList.length}</span> / 総登録数: <span className="text-slate-800">{usageTrendData.pokemons.length}</span>匹
                        </div>
                      </div>
                    </div>

                    {/* Table Container */}
                    <div className="overflow-x-auto rounded-xl border border-slate-200/80 shadow-xs max-h-[600px] overflow-y-auto">
                      <table className="w-full text-left border-collapse min-w-[700px]">
                        <thead className="bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-slate-400 sticky top-0 z-20 shadow-xs">
                          <tr className="border-b border-slate-200">
                            <th className="py-3 px-3 w-12 text-center bg-slate-50 sticky left-0 z-30 border-r border-slate-200/80">
                              #
                            </th>
                            <th 
                              className="py-3 px-4 bg-slate-50 sticky left-12 z-30 border-r border-slate-200/80 cursor-pointer hover:bg-slate-100 transition-colors select-none min-w-[140px]"
                              onClick={() => {
                                if (trendSortKey === 'name') {
                                  setTrendSortOrder(prev => prev === 'asc' ? 'desc' : 'asc');
                                } else {
                                  setTrendSortKey('name');
                                  setTrendSortOrder('asc');
                                }
                              }}
                            >
                              <div className="flex items-center gap-1.5">
                                <span>ポケモン</span>
                                {trendSortKey === 'name' ? (
                                  trendSortOrder === 'asc' ? <ArrowUp size={12} className="text-blue-600" /> : <ArrowDown size={12} className="text-blue-600" />
                                ) : (
                                  <ArrowUpDown size={12} className="text-slate-300" />
                                )}
                              </div>
                            </th>
                            <th className="py-3 px-3 min-w-[110px]">
                              タイプ
                            </th>
                            <th 
                              className="py-3 px-4 text-right cursor-pointer hover:bg-slate-100 transition-colors select-none border-r border-slate-200/80 min-w-[100px]"
                              onClick={() => {
                                if (trendSortKey === 'total') {
                                  setTrendSortOrder(prev => prev === 'desc' ? 'asc' : 'desc');
                                } else {
                                  setTrendSortKey('total');
                                  setTrendSortOrder('desc');
                                }
                              }}
                            >
                              <div className="flex items-center justify-end gap-1">
                                <span>合計使用数</span>
                                {trendSortKey === 'total' ? (
                                  trendSortOrder === 'desc' ? <ArrowDown size={12} className="text-blue-600" /> : <ArrowUp size={12} className="text-blue-600" />
                                ) : (
                                  <ArrowUpDown size={12} className="text-slate-300" />
                                )}
                              </div>
                            </th>
                            {usageTrendData.seasonsList.map(sKey => {
                              const isCurrentSort = trendSortKey === sKey;
                              const totInSeason = usageTrendData.seasonTotals[sKey] || 0;
                              return (
                                <th 
                                  key={sKey}
                                  className={`py-3 px-3 text-right cursor-pointer transition-colors select-none min-w-[95px] ${
                                    isCurrentSort ? 'bg-blue-50/90 text-blue-800 font-extrabold' : 'hover:bg-slate-100'
                                  }`}
                                  onClick={() => {
                                    if (trendSortKey === sKey) {
                                      setTrendSortOrder(prev => prev === 'desc' ? 'asc' : 'desc');
                                    } else {
                                      setTrendSortKey(sKey);
                                      setTrendSortOrder('desc');
                                    }
                                  }}
                                >
                                  <div className="flex flex-col items-end">
                                    <div className="flex items-center gap-1">
                                      <span>{sKey}</span>
                                      {isCurrentSort ? (
                                        trendSortOrder === 'desc' ? <ArrowDown size={12} className="text-blue-600" /> : <ArrowUp size={12} className="text-blue-600" />
                                      ) : (
                                        <ArrowUpDown size={11} className="text-slate-300" />
                                      )}
                                    </div>
                                    <span className="text-[8px] font-normal font-mono text-slate-400 normal-case">
                                      ({totInSeason}件)
                                    </span>
                                  </div>
                                </th>
                              );
                            })}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-xs font-medium text-slate-700 bg-white">
                          {sortedUsageTrendPokemons.length === 0 ? (
                            <tr>
                              <td colSpan={4 + usageTrendData.seasonsList.length} className="py-12 text-center text-slate-400 font-normal">
                                データが存在しません
                              </td>
                            </tr>
                          ) : (
                            sortedUsageTrendPokemons.map((item, idx) => {
                              return (
                                <tr key={item.name} className="hover:bg-slate-50/80 transition-colors group">
                                  <td className="py-2.5 px-3 text-center text-[10px] font-mono text-slate-400 bg-white group-hover:bg-slate-50 sticky left-0 z-10 border-r border-slate-100">
                                    {idx + 1}
                                  </td>
                                  <td className="py-2.5 px-4 font-bold text-slate-800 bg-white group-hover:bg-slate-50 sticky left-12 z-10 border-r border-slate-100 truncate">
                                    {item.name}
                                  </td>
                                  <td className="py-2.5 px-3">
                                    <div className="flex gap-1">
                                      <span className={`text-[8px] px-1.5 py-0.5 rounded font-bold ${typeColors[item.type1] || 'bg-slate-500 text-white'}`}>
                                        {item.type1}
                                      </span>
                                      {item.type2 && (
                                        <span className={`text-[8px] px-1.5 py-0.5 rounded font-bold ${typeColors[item.type2] || 'bg-slate-500 text-white'}`}>
                                          {item.type2}
                                        </span>
                                      )}
                                    </div>
                                  </td>
                                  <td className="py-2.5 px-4 text-right font-mono font-bold text-slate-900 border-r border-slate-100 bg-slate-50/30">
                                    {item.totalCount.toLocaleString()}
                                  </td>
                                  {usageTrendData.seasonsList.map(sKey => {
                                    const count = item.counts[sKey] || 0;
                                    const pct = item.percentages[sKey] || 0;
                                    const isCurrentSort = trendSortKey === sKey;
                                    const totalInSeason = usageTrendData.seasonTotals[sKey] || 1;
                                    
                                    const ratio = Math.min(count / (totalInSeason * 0.3 || 1), 1);
                                    const bgAlpha = count > 0 ? Math.max(0.04, ratio * 0.25) : 0;

                                    return (
                                      <td 
                                        key={sKey}
                                        style={{
                                          backgroundColor: count > 0 ? `rgba(59, 130, 246, ${bgAlpha})` : undefined
                                        }}
                                        className={`py-2.5 px-3 text-right font-mono transition-colors ${
                                          isCurrentSort ? 'font-bold text-blue-900' : ''
                                        }`}
                                      >
                                        {count > 0 ? (
                                          <div className="flex flex-col items-end">
                                            <span className={`text-xs ${pct > 15 ? 'font-extrabold text-blue-700' : count > 0 ? 'text-slate-800 font-bold' : 'text-slate-400'}`}>
                                              {trendValueType === 'percentage' ? `${pct.toFixed(1)}%` : count.toLocaleString()}
                                            </span>
                                            {trendValueType === 'count' && (
                                              <span className="text-[8px] text-slate-400 font-normal">
                                                {pct.toFixed(1)}%
                                              </span>
                                            )}
                                          </div>
                                        ) : (
                                          <span className="text-slate-300 text-[10px] font-normal">-</span>
                                        )}
                                      </td>
                                    );
                                  })}
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              ) : (
                /* Ranking Table Card */
                <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
                  <div className="grid grid-cols-12 bg-slate-50 border-b border-slate-200 py-3 px-4 md:px-6 text-[9px] md:text-[10px] font-bold uppercase text-slate-400 tracking-wider items-center">
                    <div className="col-span-1">No.</div>
                    <div className="col-span-5 md:col-span-5">Combination</div>
                    <div className="col-span-2 text-right whitespace-nowrap">Best Rank</div>
                    <div className="col-span-2 text-right">Occur.</div>
                    <div className="col-span-2 text-right">Rate</div>
                  </div>
                  
                  <div className="divide-y divide-slate-100">
                    <AnimatePresence mode="popLayout">
                      {currentRanking.length === 0 ? (
                        <div className="py-20 text-center text-slate-400">
                          <Search size={32} className="mx-auto mb-3 opacity-20" />
                          <p className="text-xs md:text-sm font-medium">該当するデータが見つかりません</p>
                        </div>
                      ) : (
                        currentRanking.map((item, idx) => {
                          const key = item.names.join('-');
                          const isExpanded = expandedRow === key;
                          return (
                            <div key={key} id={`row-${idx}`}>
                              <div 
                                onClick={() => toggleExpand(key)}
                                className={`grid grid-cols-12 py-4 px-4 md:px-6 items-center cursor-pointer transition-all hover:bg-slate-50 group border-l-4 border-transparent ${isExpanded ? 'bg-blue-50/50 border-l-blue-500' : ''}`}
                              >
                                {/* 順位 */}
                                <div className="col-span-1 font-mono text-[10px] md:text-sm font-bold text-slate-400 group-hover:text-blue-500 transition-colors">
                                  {(idx + 1).toString().padStart(2, '0')}
                                </div>
                                
                                {/* ポケモン名 */}
                                <div className="col-span-5 md:col-span-5 flex items-center gap-1 flex-wrap pr-1 md:pr-4 overflow-hidden">
                                  {item.names.map((name, nIdx) => (
                                    <React.Fragment key={name}>
                                      <span className="px-1.5 py-0.5 md:px-2.5 md:py-1 rounded-md md:rounded-lg bg-white border border-slate-200 text-slate-700 text-[9px] md:text-xs font-bold shadow-sm group-hover:border-blue-200 transition-colors whitespace-nowrap">
                                        {name}
                                      </span>
                                      {nIdx < item.names.length - 1 && <span className="text-slate-300 text-[8px] font-bold">+</span>}
                                    </React.Fragment>
                                  ))}
                                </div>

                                {/* 最高順位 */}
                                <div className="col-span-2 text-right pr-1">
                                  <p className="font-mono text-[10px] md:text-sm font-bold text-blue-600 tabular-nums italic">#{item.bestRank}</p>
                                </div>

                                {/* 件数 */}
                                <div className="col-span-2 text-right">
                                  <p className="font-mono text-[10px] md:text-sm font-bold text-slate-600">{item.count.toLocaleString()}</p>
                                </div>

                                {/* 採用率 */}
                                <div className="col-span-2 text-right">
                                  <span className={`text-[9px] md:text-[10px] font-bold px-1.5 py-0.5 rounded-full ${idx < 3 ? 'bg-blue-100 text-blue-700' : 'bg-slate-100 text-slate-500'}`}>
                                    {item.percentage.toFixed(1)}%
                                  </span>
                                </div>
                              </div>

                              <AnimatePresence>
                                {isExpanded && (
                                  <motion.div 
                                    initial={{ height: 0, opacity: 0 }}
                                    animate={{ height: 'auto', opacity: 1 }}
                                    exit={{ height: 0, opacity: 0 }}
                                    className="overflow-hidden border-t border-slate-100 bg-slate-50/50"
                                  >
                                    <div className="p-6">
                                      <div className="flex items-center justify-between mb-4 border-b border-slate-200 pb-4">
                                        <h4 className="text-[10px] font-bold uppercase tracking-widest text-slate-500 flex items-center gap-2">
                                          <FileJson size={12} /> Individual Team Details (Ranked High to Low)
                                        </h4>
                                        <span className="text-[10px] font-mono text-slate-400 bg-white px-2 py-1 rounded border border-slate-200 shadow-tiny">SHOWN: TOP 20</span>
                                      </div>
                                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                        {getTeamsUsingCombination(item.names).slice(0, 20).map((record, rIdx) => (
                                          <div key={rIdx} className="bg-white p-3 rounded-xl border border-slate-200 flex items-center justify-between gap-4 shadow-sm hover:border-blue-300 transition-colors">
                                            <div className="flex items-center gap-2.5">
                                              <span className="text-[10px] font-bold text-slate-900 bg-slate-100 w-10 h-7 flex items-center justify-center rounded-lg border border-slate-200 italic shadow-inner">
                                                #{record.rank}
                                              </span>
                                            </div>
                                            <div className="flex-grow flex flex-wrap gap-1 md:gap-1.5 justify-end">
                                              {record.team.map((p, pIdx) => {
                                                const dispName = getPokemonDisplayName(p);
                                                return (
                                                  <span 
                                                    key={pIdx} 
                                                    className={`text-[9px] px-1.5 py-0.5 rounded-md border transition-all ${
                                                      p.item.includes('ナイト') 
                                                        ? 'bg-red-50 text-red-700 border-red-200 font-bold' 
                                                        : item.names.includes(dispName)
                                                          ? 'bg-blue-50 text-blue-700 border-blue-200 font-bold ring-1 ring-blue-100'
                                                          : 'bg-slate-50 text-slate-400 border-slate-100'
                                                    }`}
                                                  >
                                                    {dispName || "---"}
                                                  </span>
                                                );
                                              })}
                                            </div>
                                          </div>
                                        ))}
                                        {item.count > 20 && (
                                          <div className="col-span-full text-center py-4 bg-white/50 rounded-xl border border-slate-100 border-dashed">
                                            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                                              And {item.count - 20} more teams in current filtered set
                                            </p>
                                          </div>
                                        )}
                                      </div>
                                    </div>
                                  </motion.div>
                                )}
                              </AnimatePresence>
                            </div>
                          );
                        })
                      )}
                    </AnimatePresence>
                  </div>
                </div>
              )}
              
              {((activeTab !== 'type_coverage' && activeTab !== 'synergy_complement' && currentRanking.length > 0) || 
                (activeTab === 'type_coverage' && topPokemonList.length > 0) || 
                (activeTab === 'synergy_complement' && synergyComplementRankings.length > 0)) && (
                <div className="flex items-center justify-center gap-4 py-8 border-t border-slate-200 border-dashed mt-8">
                  <div className="h-px bg-slate-200 flex-grow"></div>
                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-[0.2em] whitespace-nowrap">End of Analysis Report</p>
                  <div className="h-px bg-slate-200 flex-grow"></div>
                </div>
              )}
            </div>
          )}
        </div>
        
        {/* Footer info/status bar */}
        <footer className="h-8 bg-slate-900 flex items-center justify-between px-6 text-[10px] font-bold text-slate-500 uppercase tracking-widest flex-shrink-0">
          <div className="flex items-center gap-4">
            <span className="flex items-center gap-1.5 text-green-500"><div className="w-1.5 h-1.5 rounded-full bg-green-500 shadow-sm shadow-green-500"></div> System Ready</span>
            <span className="hidden sm:inline">Engine: v1.1.2-Stable</span>
          </div>
          <div className="flex items-center gap-4">
            <span>© 2026 PokeBuild Analyst</span>
          </div>
        </footer>
      </main>
    </div>

  );
}
