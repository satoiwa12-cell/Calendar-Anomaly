// seed-2027.js
import { LAYERS, LEVELS, POLARITIES, WEEK_ZONES, deepClone } from "./core.js";

export const SEED_2027_VERSION = "2027.1.0-seed";
export const SEED_2027_UPDATED_AT = "2026-12-19T00:00:00Z";

const ZONE_SET = new Set(WEEK_ZONES);
const LEVEL_SET = new Set(LEVELS);
const POLARITY_SET = new Set(POLARITIES);

function zoneFromDay(day) {
  if (day <= 7) return "W1_OPEN_NFP";
  if (day <= 14) return "W2_SQ_CPI";
  if (day <= 21) return "W3_CENTRAL";
  return "W4_CLOSE_DIV";
}

function normalizeDate(dateStr) {
  const s = String(dateStr || "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const [y, m, d] = s.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
    return null;
  }
  return s;
}

function normalizeTags(tags, fallback = []) {
  const list = Array.isArray(tags) && tags.length ? tags : fallback;
  const seen = new Set();
  const out = [];
  for (const t of list) {
    const v = String(t ?? "").trim();
    if (!v) continue;
    const k = v.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(v);
  }
  return out;
}

function normalizeWindow(win) {
  if (!Array.isArray(win) || win.length !== 2) return undefined;
  const a = Number(win[0]);
  const b = Number(win[1]);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return undefined;
  return a <= b ? [a, b] : [b, a];
}

function normalizeL1Item(raw) {
  const month = Number(raw?.month);
  if (!Number.isInteger(month) || month < 1 || month > 12) return null;
  const weekZone = ZONE_SET.has(raw?.week_zone) ? raw.week_zone : "W1_OPEN_NFP";
  const level = LEVEL_SET.has(raw?.level) ? raw.level : "WARN";
  const polarity = POLARITY_SET.has(raw?.polarity) ? raw.polarity : "BOTH";
  const item = {
    id: String(raw.id).trim(),
    month,
    week_zone: weekZone,
    polarity,
    level,
    tags: normalizeTags(raw.tags, [weekZone]),
    note: String(raw.note || "").trim(),
  };
  if (raw.disabled) item.disabled = true;
  return item;
}

function normalizeL2Item(raw) {
  const date = normalizeDate(raw?.date);
  if (!date) return null;
  const month = Number(date.slice(5, 7));
  const day = Number(date.slice(8, 10));
  const weekZone = ZONE_SET.has(raw?.week_zone) ? raw.week_zone : zoneFromDay(day);
  const level = LEVEL_SET.has(raw?.level) ? raw.level : "WARN";
  const polarity = POLARITY_SET.has(raw?.polarity) ? raw.polarity : "BOTH";
  const win = normalizeWindow(raw?.window);
  const item = {
    id: String(raw.id).trim(),
    date,
    month,
    week_zone: weekZone,
    polarity,
    level,
    tags: normalizeTags(raw.tags, [raw.id]),
    note: String(raw.note || "").trim(),
  };
  if (win) item.window = win;
  if (raw.disabled) item.disabled = true;
  return item;
}

function normalizeL3Item(raw) {
  const expiresOn = normalizeDate(raw?.expires_on);
  if (!expiresOn) return null;
  const date = raw?.date ? normalizeDate(raw.date) : null;
  const month = date ? Number(date.slice(5, 7)) : Number(raw?.month) || Number(expiresOn.slice(5, 7));
  const day = date ? Number(date.slice(8, 10)) : 1;
  const weekZone = ZONE_SET.has(raw?.week_zone) ? raw.week_zone : zoneFromDay(day);
  const level = LEVEL_SET.has(raw?.level) ? raw.level : "INFO";
  const polarity = POLARITY_SET.has(raw?.polarity) ? raw.polarity : "BOTH";
  const win = normalizeWindow(raw?.window);
  const item = {
    id: String(raw.id).trim(),
    action: raw?.action === "DISABLE" ? "DISABLE" : "ADD",
    month,
    week_zone: weekZone,
    polarity,
    level,
    tags: normalizeTags(raw.tags, ["オーバーレイ"]),
    expires_on: expiresOn,
    reason: String(raw.reason || raw.note || "").trim(),
  };
  if (date) item.date = date;
  if (win) item.window = win;
  if (raw.disabled) item.disabled = true;
  return item;
}

function buildL1Base2027() {
  return [
    { id: "L1-01-NISA", month: 1, week_zone: "W1_OPEN_NFP", polarity: "PLUS", level: "WARN", tags: ["NISA", "年初需給"], note: "年初需給・資金流入警戒。通過後の利確や需給一巡にも注意" },
    { id: "L1-01-FLOW", month: 1, week_zone: "W3_CENTRAL", polarity: "BOTH", level: "WARN", tags: ["需給", "為替", "暫定"], note: "年初資金フローの変化と海外イベント重なり帯。トレンド反転・寄り付きギャップに注意" },
    { id: "L1-02-EARN", month: 2, week_zone: "W2_SQ_CPI", polarity: "BOTH", level: "WARN", tags: ["決算ピーク"], note: "第3四半期決算集中帯。個別ギャップと指数寄与度偏重に注意" },
    { id: "L1-03-DIV", month: 3, week_zone: "W4_CLOSE_DIV", polarity: "MINUS", level: "WARN", tags: ["権利落ち", "期末需給"], note: "3月期末配当権利落ち・配当再投資フロー警戒" },
    { id: "L1-04-FLOW", month: 4, week_zone: "W1_OPEN_NFP", polarity: "BOTH", level: "INFO", tags: ["新年度需給"], note: "新年度入り・機関投資家フロー立ち上がり確認" },
    { id: "L1-05-GW", month: 5, week_zone: "W1_OPEN_NFP", polarity: "BOTH", level: "WARN", tags: ["決算ピーク", "薄商い"], note: "本決算ピークと連休前後の流動性低下に注意" },
    { id: "L1-06-REBAL", month: 6, week_zone: "W2_SQ_CPI", polarity: "BOTH", level: "WARN", tags: ["リバランス", "MSQ"], note: "6月メジャーSQ・インデックス入替リバランス警戒" },
    { id: "L1-07-DIV", month: 7, week_zone: "W4_CLOSE_DIV", polarity: "INFO", level: "INFO", tags: ["ETF分配金"], note: "7月ETF/投信決算・分配落ち需給" },
    { id: "L1-08-OBON", month: 8, week_zone: "W3_CENTRAL", polarity: "BOTH", level: "WARN", tags: ["薄商い", "為替"], note: "夏枯れ・流動性低下時の為替急変・仕掛けダマシ警戒" },
    { id: "L1-09-DIV", month: 9, week_zone: "W4_CLOSE_DIV", polarity: "MINUS", level: "WARN", tags: ["権利落ち", "中間需給"], note: "9月中間配当権利落ち・MSQ重なり警戒" },
    { id: "L1-10-EARN", month: 10, week_zone: "W3_CENTRAL", polarity: "BOTH", level: "WARN", tags: ["決算ピーク"], note: "中間決算・ガイダンス修正に伴うセクター入れ替え警戒" },
    { id: "L1-11-FLOW", month: 11, week_zone: "W4_CLOSE_DIV", polarity: "BOTH", level: "INFO", tags: ["海外休場"], note: "米国サンクスギビング前後の流動性変化に注意" },
    { id: "L1-12-DIV", month: 12, week_zone: "W4_CLOSE_DIV", polarity: "BOTH", level: "ALERT", tags: ["年末需給", "MSQ"], note: "12月メジャーSQ・年末需給調整・受渡偏重警戒" },
  ];
}

function buildL2Calendar2027() {
  return [
    // 1月（基準確認・衝突帯）
    { id: "CAL-2027-01-SQ", date: "2027-01-08", week_zone: "W2_SQ_CPI", polarity: "BOTH", level: "ALERT", tags: ["メジャーSQ"], window: [-1, 2], note: "SQ前後ウィンドウ" },
    { id: "CAL-2027-01-NFP", date: "2027-01-08", week_zone: "W1_OPEN_NFP", polarity: "BOTH", level: "WARN", tags: ["NFP", "雇用統計", "基準日"], window: [0, 1], note: "米雇用統計ウィンドウ（[0, 1]）。SQと同日のためイベント衝突・逆行・スプレッド拡大に注意" },
    { id: "CAL-2027-01-CPI", date: "2027-01-13", week_zone: "W2_SQ_CPI", polarity: "BOTH", level: "ALERT", tags: ["CPI", "米CPI", "インフレ", "暫定"], window: [0, 1], note: "米CPI定例枠（暫定）。SQ・NFP直後の金利再評価と指数ギャップに注意" },
    { id: "CAL-2027-01-BOJ", date: "2027-01-22", week_zone: "W3_CENTRAL", polarity: "BOTH", level: "ALERT", tags: ["BOJ", "日銀", "金融政策", "暫定"], window: [-1, 1], note: "日銀金融政策決定会合の定例枠（暫定）。国内金利・為替・TOPIX乖離に注意" },
    { id: "CAL-2027-01-FOMC", date: "2027-01-28", week_zone: "W4_CLOSE_DIV", polarity: "BOTH", level: "ALERT", tags: ["FOMC", "金利"], window: [-1, 1], note: "FOMC前後ウィンドウ（[-1, 1]）。米金利・ドル円急変と翌朝寄り付きギャップに注意" },
    { id: "CAL-2027-01-PCE", date: "2027-01-29", week_zone: "W4_CLOSE_DIV", polarity: "BOTH", level: "WARN", tags: ["PCE", "米PCE", "暫定"], window: [0, 1], note: "米PCE定例枠（暫定）。FOMC直後・月末需給と重なるドル円振れに注意" },

    // 2月〜12月（主要SQ・FOMC・BOJ・CPI/NFP定例枠）
    { id: "CAL-2027-02-NFP", date: "2027-02-05", week_zone: "W1_OPEN_NFP", polarity: "BOTH", level: "WARN", tags: ["NFP", "雇用統計", "暫定"], window: [0, 1], note: "米雇用統計定例枠（暫定）" },
    { id: "CAL-2027-02-CPI", date: "2027-02-10", week_zone: "W2_SQ_CPI", polarity: "BOTH", level: "ALERT", tags: ["CPI", "米CPI", "暫定"], window: [0, 1], note: "米CPI定例枠（暫定）" },
    { id: "CAL-2027-03-MSQ", date: "2027-03-12", week_zone: "W2_SQ_CPI", polarity: "BOTH", level: "ALERT", tags: ["メジャーSQ", "MSQ"], window: [-1, 1], note: "3月メジャーSQ前後ウィンドウ" },
    { id: "CAL-2027-03-FOMC", date: "2027-03-17", week_zone: "W3_CENTRAL", polarity: "BOTH", level: "ALERT", tags: ["FOMC", "ドットチャート", "暫定"], window: [-1, 1], note: "FOMC定例枠（SEP/ドットチャート公表回・暫定）" },
    { id: "CAL-2027-03-BOJ", date: "2027-03-19", week_zone: "W3_CENTRAL", polarity: "BOTH", level: "ALERT", tags: ["BOJ", "日銀", "暫定"], window: [-1, 0], note: "日銀金融政策決定会合（暫定）" },
    { id: "CAL-2027-04-NFP", date: "2027-04-02", week_zone: "W1_OPEN_NFP", polarity: "BOTH", level: "WARN", tags: ["NFP", "雇用統計", "暫定"], window: [0, 1], note: "米雇用統計定例枠（暫定）" },
    { id: "CAL-2027-04-CPI", date: "2027-04-14", week_zone: "W2_SQ_CPI", polarity: "BOTH", level: "ALERT", tags: ["CPI", "米CPI", "暫定"], window: [0, 1], note: "米CPI定例枠（暫定）" },
    { id: "CAL-2027-04-BOJ", date: "2027-04-28", week_zone: "W4_CLOSE_DIV", polarity: "BOTH", level: "ALERT", tags: ["BOJ", "日銀", "暫定"], window: [-1, 0], note: "日銀金融政策決定会合（暫定）" },
    { id: "CAL-2027-05-FOMC", date: "2027-05-05", week_zone: "W1_OPEN_NFP", polarity: "BOTH", level: "ALERT", tags: ["FOMC", "金利", "暫定"], window: [-1, 1], note: "FOMC定例枠（暫定）" },
    { id: "CAL-2027-05-CPI", date: "2027-05-12", week_zone: "W2_SQ_CPI", polarity: "BOTH", level: "ALERT", tags: ["CPI", "米CPI", "暫定"], window: [0, 1], note: "米CPI定例枠（暫定）" },
    { id: "CAL-2027-06-MSQ", date: "2027-06-11", week_zone: "W2_SQ_CPI", polarity: "BOTH", level: "ALERT", tags: ["メジャーSQ", "MSQ"], window: [-1, 1], note: "6月メジャーSQ前後ウィンドウ" },
    { id: "CAL-2027-06-FOMC", date: "2027-06-16", week_zone: "W3_CENTRAL", polarity: "BOTH", level: "ALERT", tags: ["FOMC", "ドットチャート", "暫定"], window: [-1, 1], note: "FOMC定例枠（SEP/ドットチャート公表回・暫定）" },
    { id: "CAL-2027-06-BOJ", date: "2027-06-18", week_zone: "W3_CENTRAL", polarity: "BOTH", level: "ALERT", tags: ["BOJ", "日銀", "暫定"], window: [-1, 0], note: "日銀金融政策決定会合（暫定）" },
    { id: "CAL-2027-07-CPI", date: "2027-07-14", week_zone: "W2_SQ_CPI", polarity: "BOTH", level: "ALERT", tags: ["CPI", "米CPI", "暫定"], window: [0, 1], note: "米CPI定例枠（暫定）" },
    { id: "CAL-2027-07-FOMC", date: "2027-07-28", week_zone: "W4_CLOSE_DIV", polarity: "BOTH", level: "ALERT", tags: ["FOMC", "金利", "暫定"], window: [-1, 1], note: "FOMC定例枠（暫定）" },
    { id: "CAL-2027-07-BOJ", date: "2027-07-30", week_zone: "W4_CLOSE_DIV", polarity: "BOTH", level: "ALERT", tags: ["BOJ", "日銀", "暫定"], window: [-1, 0], note: "日銀金融政策決定会合（暫定）" },
    { id: "CAL-2027-08-CPI", date: "2027-08-11", week_zone: "W2_SQ_CPI", polarity: "BOTH", level: "ALERT", tags: ["CPI", "米CPI", "暫定"], window: [0, 1], note: "米CPI定例枠（暫定）" },
    { id: "CAL-2027-09-MSQ", date: "2027-09-10", week_zone: "W2_SQ_CPI", polarity: "BOTH", level: "ALERT", tags: ["メジャーSQ", "MSQ"], window: [-1, 1], note: "9月メジャーSQ前後ウィンドウ" },
    { id: "CAL-2027-09-FOMC", date: "2027-09-22", week_zone: "W4_CLOSE_DIV", polarity: "BOTH", level: "ALERT", tags: ["FOMC", "ドットチャート", "暫定"], window: [-1, 1], note: "FOMC定例枠（SEP/ドットチャート公表回・暫定）" },
    { id: "CAL-2027-10-CPI", date: "2027-10-13", week_zone: "W2_SQ_CPI", polarity: "BOTH", level: "ALERT", tags: ["CPI", "米CPI", "暫定"], window: [0, 1], note: "米CPI定例枠（暫定）" },
    { id: "CAL-2027-10-BOJ", date: "2027-10-29", week_zone: "W4_CLOSE_DIV", polarity: "BOTH", level: "ALERT", tags: ["BOJ", "日銀", "暫定"], window: [-1, 0], note: "日銀金融政策決定会合（暫定）" },
    { id: "CAL-2027-11-FOMC", date: "2027-11-03", week_zone: "W1_OPEN_NFP", polarity: "BOTH", level: "ALERT", tags: ["FOMC", "金利", "暫定"], window: [-1, 1], note: "FOMC定例枠（暫定）" },
    { id: "CAL-2027-11-CPI", date: "2027-11-10", week_zone: "W2_SQ_CPI", polarity: "BOTH", level: "ALERT", tags: ["CPI", "米CPI", "暫定"], window: [0, 1], note: "米CPI定例枠（暫定）" },
    { id: "CAL-2027-12-MSQ", date: "2027-12-10", week_zone: "W2_SQ_CPI", polarity: "BOTH", level: "ALERT", tags: ["メジャーSQ", "MSQ"], window: [-1, 1], note: "12月メジャーSQ前後ウィンドウ" },
    { id: "CAL-2027-12-FOMC", date: "2027-12-15", week_zone: "W3_CENTRAL", polarity: "BOTH", level: "ALERT", tags: ["FOMC", "ドットチャート", "暫定"], window: [-1, 1], note: "FOMC定例枠（SEP/ドットチャート公表回・暫定）" },
    { id: "CAL-2027-12-BOJ", date: "2027-12-20", week_zone: "W3_CENTRAL", polarity: "BOTH", level: "ALERT", tags: ["BOJ", "日銀", "暫定"], window: [-1, 0], note: "日銀金融政策決定会合（暫定）" },
  ];
}

function buildL3Overlays2027() {
  return [
    {
      id: "OVR-SAMPLE-EXP",
      action: "ADD",
      date: "2027-01-05",
      month: 1,
      week_zone: "W1_OPEN_NFP",
      polarity: "MINUS",
      level: "INFO",
      tags: ["期限切れサンプル"],
      expires_on: "2027-01-10",
      reason: "期限切れ除外動作確認用",
    },
  ];
}

function dedupeById(items, normalizer) {
  const seen = new Set();
  const out = [];
  for (const raw of items || []) {
    if (!raw?.id) continue;
    const id = String(raw.id).trim();
    if (!id || seen.has(id)) continue;
    const norm = normalizer(raw);
    if (!norm) continue;
    seen.add(id);
    out.push(norm);
  }
  return out;
}

export function createSeedState2027() {
  return {
    schema_version: "2.1.0",
    mode: "alert_only",
    meta: {
      active_year: 2027,
      seed_version: SEED_2027_VERSION,
      updated_at: SEED_2027_UPDATED_AT,
    },
    disabled_ids: [],
    glossary_overrides: [],
    l1_base: dedupeById(buildL1Base2027(), normalizeL1Item),
    l2_calendar: dedupeById(buildL2Calendar2027(), normalizeL2Item),
    l3_overlays: dedupeById(buildL3Overlays2027(), normalizeL3Item),
  };
}

/**
 * 既存状態（localStorage復元など）へ2027年シードを安全に補完する。
 * 既に存在するID・disabled_ids・glossary_overridesは上書きせず保持する。
 */
export function mergeSeedState2027(existingState) {
  const seed = createSeedState2027();
  if (!existingState || typeof existingState !== "object") return seed;

  const base = deepClone(existingState);
  const mergeLayer = (existingList, seedList, normalizer) => {
    const map = new Map();
    for (const s of seedList) {
      const n = normalizer(s);
      if (n) map.set(n.id, n);
    }
    for (const ex of existingList || []) {
      if (!ex?.id) continue;
      const n = normalizer(ex);
      if (n) map.set(n.id, n);
    }
    return Array.from(map.values());
  };

  const disabledSet = new Set([
    ...(Array.isArray(seed.disabled_ids) ? seed.disabled_ids : []),
    ...(Array.isArray(base.disabled_ids) ? base.disabled_ids : []),
  ]);

  return {
    schema_version: base.schema_version || seed.schema_version,
    mode: "alert_only",
    meta: {
      ...seed.meta,
      ...(base.meta || {}),
      active_year: Number(base?.meta?.active_year) || 2027,
      seed_version: SEED_2027_VERSION,
    },
    disabled_ids: Array.from(disabledSet),
    glossary_overrides: Array.isArray(base.glossary_overrides) ? deepClone(base.glossary_overrides) : [],
    l1_base: mergeLayer(base.l1_base, seed.l1_base, normalizeL1Item),
    l2_calendar: mergeLayer(base.l2_calendar, seed.l2_calendar, normalizeL2Item),
    l3_overlays: mergeLayer(base.l3_overlays, seed.l3_overlays, normalizeL3Item),
  };
}

export const SEED_LAYERS = Object.freeze(LAYERS);
