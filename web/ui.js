// web/ui.js
import { CoreMod } from "./engine.js";

const { deepClone, maxLevel } = CoreMod;

const FALLBACK_GLOSSARY = Object.freeze([
  {
    id: "layer_l1_base",
    term: "L1（l1_base：基礎暦・恒常季節性）",
    aliases: ["L1", "l1_base", "基礎暦", "恒常季節性"],
    category: "layer_reference",
    category_label: "レイヤ・警戒度リファレンス",
    default_level_hint: "WARN",
    summary: "年をまたいで繰り返す需給・季節性のベースライン。",
    alert_reason: "誤上書きや削除で全年カレンダーの環境認識が歪むため。",
    watch_point: "L1変更時は単年イベント（L2/L3）との切り分けを確認。",
    schema_ref: "l1_base",
  },
  {
    id: "layer_l2_calendar",
    term: "L2（l2_calendar：年次確定暦・定例イベント）",
    aliases: ["L2", "l2_calendar", "年次確定暦"],
    category: "layer_reference",
    category_label: "レイヤ・警戒度リファレンス",
    default_level_hint: "WARN",
    summary: "当該年の確定日程やウィンドウを持つイベント。",
    alert_reason: "日程ズレや欠落で前後ウィンドウの警戒帯ごと抜けるため。",
    watch_point: "前年データの持ち越しや祝日ズレを点検。",
    schema_ref: "l2_calendar",
  },
  {
    id: "layer_l3_overlays",
    term: "L3（l3_overlays：一時オーバーレイ・突発要因）",
    aliases: ["L3", "l3_overlays", "オーバーレイ"],
    category: "layer_reference",
    category_label: "レイヤ・警戒度リファレンス",
    default_level_hint: "INFO",
    summary: "期間限定で差し込む追加警戒レイヤ。",
    alert_reason: "期限切れ残存で判断が鈍るため。",
    watch_point: "expires_on を必須とし、終了後は DISABLE を使う。",
    schema_ref: "l3_overlays",
  },
]);

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function levelBadgeClass(level) {
  const k = String(level || "").toUpperCase();
  if (k === "ALERT") return "badge badge-alert";
  if (k === "WARN") return "badge badge-warn";
  return "badge badge-info";
}

function levelRank(level) {
  const k = String(level || "").toUpperCase();
  if (k === "ALERT") return 3;
  if (k === "WARN") return 2;
  if (k === "INFO") return 1;
  return 0;
}

function defaultFindGlossaryMatches(glossaryItems, text) {
  const src = String(text || "").toLowerCase();
  if (!src || !Array.isArray(glossaryItems)) return [];
  const hits = [];
  for (const g of glossaryItems) {
    if (!g || g.deleted) continue;
    const terms = [g.term, ...(Array.isArray(g.aliases) ? g.aliases : [])];
    const matched = terms.some((t) => {
      const k = String(t || "").trim().toLowerCase();
      return k.length >= 2 && src.includes(k);
    });
    if (matched) hits.push(g);
  }
  return hits;
}

function defaultFindGlossaryMatch(glossaryItems, text) {
  const src = String(text || "").toLowerCase();
  if (!src || !Array.isArray(glossaryItems)) return null;
  let best = null;
  let bestScore = 0;
  for (const g of glossaryItems) {
    if (!g || g.deleted) continue;
    let score = 0;
    const termLower = String(g.term || "").toLowerCase();
    if (termLower && src.includes(termLower)) score = Math.max(score, termLower.length + 10);
    for (const alias of g.aliases || []) {
      const a = String(alias || "").trim().toLowerCase();
      if (!a || a.length < 2) continue;
      if (src.includes(a)) score = Math.max(score, a.length + 4);
    }
    if (score > bestScore) {
      bestScore = score;
      best = g;
    }
  }
  return best;
}

function eventLabel(item) {
  if (Array.isArray(item?.tags) && item.tags.length > 0 && item.tags[0]) {
    return String(item.tags[0]);
  }
  const note = String(item?.note || item?.reason || "").trim();
  if (note) return note.slice(0, 14);
  return String(item?.id || "");
}

function eventDetailLine(item) {
  const layer = item?.source_layer ? `[${item.source_layer}] ` : "";
  const label = eventLabel(item);
  const desc = String(item?.note || item?.reason || "").trim();
  const win = item?.is_window_hit && item?.anchor_date ? ` (WIN←${item.anchor_date.slice(5)})` : "";
  return desc ? `${layer}${label}${win}: ${desc}` : `${layer}${label}${win}`;
}

function createEmptyGlossaryDraft() {
  return {
    id: "",
    term: "",
    aliasesText: "",
    category: "custom",
    category_label: "カスタム用語",
    default_level_hint: "WARN",
    summary: "",
    alert_reason: "",
    watch_point: "",
    schema_ref: "",
    isEditing: false,
  };
}

function defaultStyles() {
  return `
    .ca-app {
      --bg-canvas: #0b101b;
      --bg-surface: #121a2a;
      --bg-elevated: #182235;
      --bg-muted: #0f1624;
      --border-subtle: #24324a;
      --border-strong: #3b4f72;
      --text-primary: #f1f5f9;
      --text-secondary: #94a3b8;
      --accent: #38bdf8;
      --alert-fg: #fda4af;
      --alert-bg: rgba(244, 63, 94, 0.16);
      --alert-border: #fb7185;
      --warn-fg: #fde68a;
      --warn-bg: rgba(245, 158, 11, 0.16);
      --warn-border: #fbbf24;
      --info-fg: #93c5fd;
      --info-bg: rgba(59, 130, 246, 0.16);
      --win-fg: #86efac;
      --win-bg: rgba(34, 197, 94, 0.16);
      --win-border: #4ade80;

      font-family: "Inter", "Noto Sans JP", system-ui, -apple-system, sans-serif;
      color: var(--text-primary);
      background: radial-gradient(circle at top, #152036 0%, var(--bg-canvas) 58%);
      max-width: 960px;
      margin: 0 auto;
      padding: 12px;
      line-height: 1.45;
      font-variant-numeric: tabular-nums;
      border-radius: 16px;
    }

    .ca-card {
      background: linear-gradient(180deg, var(--bg-surface) 0%, var(--bg-muted) 100%);
      border: 1px solid var(--border-subtle);
      border-radius: 14px;
      padding: 14px;
      margin-bottom: 12px;
      box-shadow: 0 10px 24px rgba(0, 0, 0, 0.28);
    }

    .ca-sticky-detail {
      position: sticky;
      top: 8px;
      z-index: 25;
      background: linear-gradient(180deg, rgba(24, 34, 53, 0.98) 0%, rgba(15, 22, 36, 0.98) 100%);
      border-color: var(--border-strong);
      box-shadow: 0 14px 30px rgba(0, 0, 0, 0.45);
    }
    .ca-sticky-hdr {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
      cursor: pointer;
    }
    .ca-sticky-summary {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
      min-width: 0;
    }
    .ca-sticky-body {
      margin-top: 10px;
      padding-top: 8px;
      border-top: 1px solid var(--border-subtle);
      max-height: 44dvh;
      overflow-y: auto;
    }

    .ca-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    .ca-tabs { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; margin-bottom: 10px; }
    @media (min-width: 640px) { .ca-tabs { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
    .ca-tab {
      border: 1px solid var(--border-subtle);
      background: var(--bg-muted);
      color: var(--text-secondary);
      border-radius: 10px;
      padding: 9px 8px;
      font-size: 12px;
      font-weight: 800;
      cursor: pointer;
    }
    .ca-tab.is-active {
      background: var(--bg-elevated);
      color: var(--text-primary);
      border-color: var(--accent);
      box-shadow: inset 0 -2px 0 var(--accent);
    }

    .ca-title {
      font-size: 17px;
      font-weight: 800;
      letter-spacing: 0.02em;
      margin: 0 0 10px;
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .ca-title::before {
      content: "";
      width: 4px;
      height: 18px;
      border-radius: 999px;
      background: linear-gradient(180deg, var(--accent), #818cf8);
    }
    .ca-sub { font-size: 12px; color: var(--text-secondary); }

    .ca-btn {
      border: 1px solid var(--border-strong);
      background: var(--bg-elevated);
      color: var(--text-primary);
      border-radius: 9px;
      padding: 8px 12px;
      font-size: 12px;
      font-weight: 700;
      cursor: pointer;
    }
    .ca-btn:hover { border-color: var(--accent); }
    .ca-btn-primary { background: linear-gradient(135deg, #0284c7, #2563eb); border-color: #38bdf8; color: #fff; }
    .ca-btn-danger { background: rgba(190, 18, 60, 0.25); border-color: var(--alert-border); color: var(--alert-fg); }

    .ca-app input[type="date"],
    .ca-app input[type="checkbox"],
    .ca-app input[type="file"],
    .ca-app input[type="search"],
    .ca-app input[type="text"],
    .ca-app select {
      accent-color: var(--accent);
      color: var(--text-primary);
      font-size: 12px;
    }
    .ca-app input[type="date"],
    .ca-app input[type="search"],
    .ca-app input[type="text"],
    .ca-app select {
      background: var(--bg-canvas);
      border: 1px solid var(--border-strong);
      border-radius: 8px;
      padding: 6px 9px;
    }

    .ca-form-grid { display: grid; grid-template-columns: 1fr; gap: 8px; }
    @media (min-width: 640px) { .ca-form-grid-2 { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
    .ca-field { display: flex; flex-direction: column; gap: 4px; font-size: 11px; color: var(--text-secondary); }

    .ca-warn, .ca-err, .ca-ok { border-radius: 10px; padding: 9px 12px; font-size: 12px; margin-bottom: 10px; border-left: 4px solid; }
    .ca-warn { background: var(--warn-bg); border-color: var(--warn-border); color: var(--warn-fg); }
    .ca-err { background: var(--alert-bg); border-color: var(--alert-border); color: var(--alert-fg); }
    .ca-ok { background: var(--win-bg); border-color: var(--win-border); color: var(--win-fg); }

    .ca-year-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
    @media (min-width: 640px) { .ca-year-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
    @media (min-width: 860px) { .ca-year-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
    .ca-month-card {
      border: 1px solid var(--border-subtle);
      background: var(--bg-elevated);
      color: var(--text-primary);
      border-radius: 12px;
      padding: 10px;
      text-align: left;
      cursor: pointer;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .ca-month-card.has-alert { border-left: 4px solid var(--alert-border); }
    .ca-month-card.has-warn:not(.has-alert) { border-left: 4px solid var(--warn-border); }
    .ca-month-top { display: flex; justify-content: space-between; align-items: center; font-weight: 800; font-size: 13px; }
    .ca-month-ev { font-size: 11px; color: var(--text-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

    .ca-week { border: 1px solid var(--border-subtle); border-left: 4px solid var(--accent); border-radius: 12px; margin-bottom: 10px; overflow: hidden; background: rgba(11, 16, 27, 0.55); }
    .ca-week-hdr { display: flex; justify-content: space-between; align-items: center; gap: 8px; background: rgba(30, 41, 59, 0.72); padding: 8px 12px; font-size: 12px; font-weight: 700; border-bottom: 1px solid var(--border-subtle); }
    .ca-days { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 7px; padding: 9px; }
    @media (min-width: 640px) { .ca-days { grid-template-columns: repeat(4, minmax(0, 1fr)); } }

    .ca-day {
      border: 1px solid var(--border-subtle);
      border-radius: 10px;
      padding: 8px;
      text-align: left;
      background: var(--bg-elevated);
      color: var(--text-primary);
      cursor: pointer;
      min-height: 86px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 4px;
    }
    .ca-day[data-count="0"] { opacity: 0.62; background: rgba(15, 22, 36, 0.65); }
    .ca-day.is-today { border-color: var(--accent); box-shadow: inset 0 0 0 1px rgba(56, 189, 248, 0.45); }
    .ca-day.is-selected { outline: 2px solid #f8fafc; outline-offset: 1px; border-color: #ffffff; opacity: 1; }
    .ca-day.has-alert { border-left: 4px solid var(--alert-border); background: linear-gradient(180deg, rgba(244, 63, 94, 0.16), var(--bg-elevated)); opacity: 1; }
    .ca-day.has-warn:not(.has-alert) { border-left: 4px solid var(--warn-border); background: linear-gradient(180deg, rgba(245, 158, 11, 0.14), var(--bg-elevated)); opacity: 1; }
    .ca-day.has-window { box-shadow: 0 0 0 1px rgba(74, 222, 128, 0.6); opacity: 1; }
    .ca-day-top { display: flex; justify-content: space-between; align-items: center; font-size: 12px; font-weight: 800; }

    .ca-day-ev-list { display: flex; flex-direction: column; gap: 4px; }
    .ca-day-ev {
      font-size: 10px;
      line-height: 1.35;
      color: var(--text-primary);
      background: rgba(15, 23, 42, 0.62);
      border-radius: 6px;
      padding: 4px 6px;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
      white-space: normal;
      overflow-wrap: anywhere;
    }

    .badge { display: inline-block; font-size: 10px; font-weight: 800; padding: 2px 6px; border-radius: 999px; margin: 1px 3px 1px 0; }
    .badge-alert { background: var(--alert-bg); color: var(--alert-fg); border: 1px solid rgba(251, 113, 133, 0.45); }
    .badge-warn { background: var(--warn-bg); color: var(--warn-fg); border: 1px solid rgba(251, 191, 36, 0.45); }
    .badge-info { background: var(--info-bg); color: var(--info-fg); border: 1px solid rgba(96, 165, 250, 0.4); }
    .badge-win { background: var(--win-bg); color: var(--win-fg); border: 1px solid rgba(74, 222, 128, 0.5); }

    .ca-tags { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 6px; }
    .ca-tag {
      font-size: 10px;
      padding: 1px 6px;
      border-radius: 999px;
      border: 1px solid var(--border-subtle);
      color: var(--text-secondary);
      background: var(--bg-muted);
    }
    .ca-tag-link { cursor: pointer; border-color: rgba(56, 189, 248, 0.45); color: var(--accent); }

    .ca-ev-row {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 8px;
      padding: 8px 0;
      border-bottom: 1px solid var(--border-subtle);
      font-size: 12px;
    }
    .ca-ev-row:last-child { border-bottom: none; }
    .ca-ev-jump {
      border: 1px solid var(--border-subtle);
      background: rgba(15, 23, 42, 0.45);
      border-radius: 10px;
      color: inherit;
      width: 100%;
      text-align: left;
      padding: 10px 12px;
      margin-bottom: 8px;
      cursor: pointer;
    }
    .ca-ev-jump:hover .ca-ev-title { color: var(--accent); }
    .ca-ev-title { font-weight: 700; }
    .ca-ev-body { font-size: 12px; line-height: 1.55; color: var(--text-primary); white-space: pre-line; margin-top: 4px; }

    .ca-glossary-item {
      border: 1px solid var(--border-subtle);
      background: var(--bg-elevated);
      border-radius: 12px;
      padding: 12px;
      margin-bottom: 8px;
    }
    .ca-glossary-item.is-highlighted { border-color: var(--accent); box-shadow: 0 0 0 1px rgba(56, 189, 248, 0.45); }

    .ca-textarea { width: 100%; min-height: 92px; box-sizing: border-box; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; padding: 10px; color: var(--text-primary); background: var(--bg-canvas); border: 1px solid var(--border-strong); border-radius: 10px; }
    .ca-table { width: 100%; border-collapse: collapse; font-size: 12px; }
    .ca-table th, .ca-table td { border-bottom: 1px solid var(--border-subtle); padding: 7px 6px; text-align: left; vertical-align: top; }
    .ca-snap-item { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 9px 0; border-bottom: 1px solid var(--border-subtle); font-size: 12px; }
  `;
}

export function createCalendarUI(container, deps) {
  if (!container) throw new Error("container is required");
  const {
    buildMonthView,
    validatePatch,
    applyPatch,
    extractAndParsePatch,
    buildDiffPreview,
    storage,
    initialState,
    onStateChange,
    glossary: glossaryDeps = {},
  } = deps;

  const baseGlossary = Array.isArray(glossaryDeps.DEFAULT_GLOSSARY)
    ? glossaryDeps.DEFAULT_GLOSSARY
    : FALLBACK_GLOSSARY;
  const mergeGlossary =
    typeof glossaryDeps.mergeGlossary === "function"
      ? glossaryDeps.mergeGlossary
      : (base, ov) => [...(base || []), ...(ov || [])];
  const extractGlossaryOverrides =
    typeof glossaryDeps.extractGlossaryOverrides === "function"
      ? glossaryDeps.extractGlossaryOverrides
      : (s) => (Array.isArray(s?.glossary_overrides) ? s.glossary_overrides : []);
  const upsertGlossaryOverride =
    typeof glossaryDeps.upsertGlossaryOverride === "function"
      ? glossaryDeps.upsertGlossaryOverride
      : null;
  const validateGlossaryEntry =
    typeof glossaryDeps.validateGlossaryEntry === "function"
      ? glossaryDeps.validateGlossaryEntry
      : (e) => ({
          ok: Boolean(e?.id && e?.term && e?.summary && e?.alert_reason),
          errors: [],
          entry: e,
        });
  const findGlossaryMatch =
    typeof glossaryDeps.findGlossaryMatch === "function"
      ? glossaryDeps.findGlossaryMatch
      : defaultFindGlossaryMatch;
  const findGlossaryMatchesFn =
    typeof glossaryDeps.findGlossaryMatches === "function"
      ? glossaryDeps.findGlossaryMatches
      : defaultFindGlossaryMatches;

  let state = deepClone(initialState);
  let activeTab = "summary";
  let year = Number(state?.meta?.active_year) || new Date().getFullYear();
  let month = new Date().getMonth() + 1;
  let asOfDate = new Date().toISOString().slice(0, 10);
  let includeExpired = false;
  let selectedDate = null;
  let dailyDetailCollapsed = true;
  let showMonthEvents = true;
  let glossaryQuery = "";
  let glossaryFocusId = null;
  let glossaryFormOpen = false;
  let glossaryDraft = createEmptyGlossaryDraft();
  let patchRaw = "";
  let dryRunResult = null;
  let confirmL1 = false;
  let statusBanner = null;
  let jsonTransferText = "";

  const styleId = "ca-ui-styles";
  if (typeof document !== "undefined" && !document.getElementById(styleId)) {
    const style = document.createElement("style");
    style.id = styleId;
    style.textContent = defaultStyles();
    document.head.appendChild(style);
  }

  function setStatus(type, message) {
    statusBanner = { type, message };
  }

  function syncYearFromState(nextState) {
    const metaYear = Number(nextState?.meta?.active_year);
    if (Number.isInteger(metaYear) && metaYear >= 1970 && metaYear <= 2100) {
      year = metaYear;
    }
  }

  function getActiveGlossary() {
    const overrides = extractGlossaryOverrides(state);
    return mergeGlossary(baseGlossary, overrides);
  }

  function isItemActiveForGlossary(item, disabledIds) {
    if (!item || typeof item !== "object") return false;
    if (item.action === "DISABLE" || item.disabled) return false;
    if (item.id && disabledIds.has(item.id)) return false;
    return true;
  }

  function collectActiveGlossaryIds(glossaryList) {
    const matched = new Set();
    const disabledIds = new Set(Array.isArray(state?.disabled_ids) ? state.disabled_ids : []);
    const pools = [
      { layer: "L1", items: state?.l1_base || [] },
      { layer: "L2", items: state?.l2_calendar || [] },
      { layer: "L3", items: state?.l3_overlays || [] },
    ];
    let hasActiveL1 = false;
    let hasActiveL2 = false;
    let hasActiveL3 = false;

    for (const pool of pools) {
      for (const item of pool.items) {
        if (!isItemActiveForGlossary(item, disabledIds)) continue;
        if (pool.layer === "L1") hasActiveL1 = true;
        if (pool.layer === "L2") hasActiveL2 = true;
        if (pool.layer === "L3") hasActiveL3 = true;

        const hay = [
          item?.id,
          item?.week_zone,
          ...(Array.isArray(item?.tags) ? item.tags : []),
          item?.note,
          item?.reason,
        ].join(" ");
        const hits = findGlossaryMatchesFn(glossaryList, hay);
        for (const hit of hits) matched.add(hit.id);
      }
    }

    if (hasActiveL1) matched.add("layer_l1_base");
    if (hasActiveL2) matched.add("layer_l2_calendar");
    if (hasActiveL3) matched.add("layer_l3_overlays");
    return matched;
  }

  function resolveItemGlossaryMatch(glossaryList, item) {
    const list = Array.isArray(glossaryList) ? glossaryList.filter((g) => g && !g.deleted) : [];
    const explicitId = String(item?.glossary_id || item?.term_id || "").trim().toLowerCase();
    if (explicitId) {
      const direct = list.find((g) => String(g.id || "").toLowerCase() === explicitId);
      if (direct) return direct;
    }

    const tags = Array.isArray(item?.tags) ? item.tags.map((t) => String(t).toLowerCase()) : [];
    const idLower = String(item?.id || "").toLowerCase();
    const priorityOrder = [
      { id: "msq", keys: ["メジャーsq", "msq"] },
      { id: "nisa", keys: ["nisa", "新nisa", "nisa_flow"] },
      { id: "fomc", keys: ["fomc"] },
      { id: "nfp", keys: ["nfp", "雇用統計"] },
      { id: "ex_div", keys: ["権利落ち", "divex", "期末需給", "中間需給"] },
      { id: "sq", keys: ["sq"] },
    ];

    let matchedRuleId = null;
    for (const rule of priorityOrder) {
      const hitByTag = tags.some((t) => rule.keys.some((k) => t === k || t.includes(k)));
      const hitById = rule.keys.some((k) => idLower.includes(k));
      if (hitByTag || hitById) {
        matchedRuleId = rule.id;
        const found = list.find((g) => g.id === rule.id);
        if (found) return found;
        break;
      }
    }

    // 明示タグ/IDで特定できたのに用語集に未定義の場合は、week_zone による誤爆を避ける
    if (matchedRuleId) return null;

    const hay = [
      item?.id,
      ...(Array.isArray(item?.tags) ? item.tags : []),
      item?.note,
      item?.reason,
    ].join(" ");
    return findGlossaryMatch(list, hay);
  }

  function resolveDailyDetailDay(monthView) {
    const days = monthView?.days || [];
    if (!days.length) return null;
    if (selectedDate) {
      const hit = days.find((d) => d.date === selectedDate);
      if (hit) return hit;
    }
    const todayHit = days.find((d) => d.date === asOfDate);
    if (todayHit) return todayHit;
    return days[0];
  }

  function renderStickyDailyDetailCard(dayObj, glossaryList) {
    if (!dayObj) return "";
    const items = dayObj.items || [];
    const topLevel = maxLevel(items.map((i) => i.level));
    const hasWindow = items.some((i) => Boolean(i.is_window_hit));
    const isExplicitSelection = Boolean(selectedDate && selectedDate === dayObj.date);

    const bodyRowsHtml = items.length === 0
      ? '<div class="ca-sub">該当イベントなし</div>'
      : items.map((it) => {
        const tags = Array.isArray(it.tags) ? it.tags : [];
        const matchedGlossary = resolveItemGlossaryMatch(glossaryList, it);
        const metaParts = [
          it.source_layer ? `Layer: ${it.source_layer}` : "",
          it.id ? `ID: ${it.id}` : "",
          it.anchor_date ? `基準日: ${it.anchor_date}` : "",
          Array.isArray(it.window) ? `Window: [${it.window.join(", ")}]` : "",
          it.expires_on ? `期限: ${it.expires_on}` : "",
        ].filter(Boolean);
        return `
          <div class="ca-ev-row">
            <div>
              <span class="${levelBadgeClass(it.level)}">${escapeHtml(it.level)}</span>
              ${it.is_window_hit ? '<span class="badge badge-win">WINDOW</span>' : ""}
              <strong>${escapeHtml(eventLabel(it))}</strong>
              <div class="ca-ev-body">${escapeHtml(it.note || it.reason || "根拠メモなし")}</div>
              ${matchedGlossary?.watch_point ? `<div class="ca-sub" style="margin-top:4px;">警戒ポイント: ${escapeHtml(matchedGlossary.watch_point)}</div>` : ""}
              <div class="ca-sub" style="margin-top:3px;">${escapeHtml(metaParts.join(" / "))}</div>
              <div class="ca-tags">
                ${tags.map((t) => `<span class="ca-tag">#${escapeHtml(t)}</span>`).join("")}
                ${matchedGlossary ? `<button type="button" class="ca-tag ca-tag-link" data-glossary-id="${escapeHtml(matchedGlossary.id)}">定義: ${escapeHtml(matchedGlossary.term)}</button>` : ""}
              </div>
            </div>
            <span class="ca-sub">${escapeHtml(it.polarity || "")}</span>
          </div>
        `;
      }).join("");

    return `
      <div class="ca-card ca-sticky-detail" id="ca-daily-detail-card" data-collapsed="${dailyDetailCollapsed ? "true" : "false"}">
        <div class="ca-sticky-hdr" id="ca-daily-detail-toggle" role="button" tabindex="0" aria-expanded="${dailyDetailCollapsed ? "false" : "true"}">
          <div class="ca-sticky-summary">
            <strong>日次詳細: ${escapeHtml(dayObj.date)}</strong>
            <span class="ca-sub">(${escapeHtml(dayObj.week_zone || "-")})</span>
            ${topLevel ? `<span class="${levelBadgeClass(topLevel)}">${escapeHtml(topLevel)}</span>` : ""}
            ${hasWindow ? '<span class="badge badge-win">WINDOW</span>' : ""}
            <span class="ca-sub">${items.length}件${isExplicitSelection ? "" : " / 基準日・先頭"}</span>
          </div>
          <button type="button" class="ca-btn" id="ca-daily-detail-btn">${dailyDetailCollapsed ? "展開" : "折りたたむ"}</button>
        </div>
        ${dailyDetailCollapsed ? "" : `<div class="ca-sticky-body">${bodyRowsHtml}</div>`}
      </div>
    `;
  }

  function commitGlossaryChange(nextOverrides, label, reason) {
    const nextState = deepClone(state);
    nextState.glossary_overrides = nextOverrides;
    nextState.meta = { ...(nextState.meta || {}), updated_at: new Date().toISOString() };
    const committed = storage.commitStateWithSnapshot(state, nextState, { label, reason });
    if (!committed.ok) {
      setStatus("err", `ドラフト保存/退避失敗: ${committed.error}`);
      render();
      return false;
    }
    state = committed.state;
    jsonTransferText = committed.artifactJson || JSON.stringify(state, null, 2);
    if (typeof onStateChange === "function") onStateChange(state);
    return true;
  }

  function saveGlossaryDraft() {
    const aliases = String(glossaryDraft.aliasesText || "").split(",").map((s) => s.trim()).filter(Boolean);
    const candidate = {
      id: String(glossaryDraft.id || "").trim(),
      term: String(glossaryDraft.term || "").trim(),
      aliases,
      category: String(glossaryDraft.category || "custom").trim() || "custom",
      category_label: String(glossaryDraft.category_label || "カスタム用語").trim() || "カスタム用語",
      default_level_hint: glossaryDraft.default_level_hint || "WARN",
      summary: String(glossaryDraft.summary || "").trim(),
      alert_reason: String(glossaryDraft.alert_reason || "").trim(),
      watch_point: String(glossaryDraft.watch_point || "").trim(),
      schema_ref: String(glossaryDraft.schema_ref || "").trim(),
      updated_at: asOfDate,
      deleted: false,
    };
    const check = validateGlossaryEntry(candidate);
    if (!check.ok) {
      setStatus("err", `用語検証エラー: ${(check.errors || []).join(" / ")}`);
      render();
      return;
    }
    const currentOverrides = extractGlossaryOverrides(state);
    let nextOverrides;
    if (upsertGlossaryOverride) {
      const up = upsertGlossaryOverride(currentOverrides, check.entry);
      if (!up.ok) {
        setStatus("err", `用語更新エラー: ${up.error}`);
        render();
        return;
      }
      nextOverrides = up.overrides;
    } else {
      const idx = currentOverrides.findIndex((x) => x.id === check.entry.id);
      nextOverrides = [...currentOverrides];
      if (idx >= 0) nextOverrides[idx] = check.entry;
      else nextOverrides.push(check.entry);
    }
    if (commitGlossaryChange(nextOverrides, "glossary_upsert", `glossary:${check.entry.id}`)) {
      glossaryFocusId = check.entry.id;
      glossaryFormOpen = false;
      glossaryDraft = createEmptyGlossaryDraft();
      setStatus("ok", `用語「${check.entry.term}」をドラフト保存しました。Gitへ反映するには設定・JSONからJSONを保存してください。`);
      render();
    }
  }

  function removeOrResetGlossary(entryId) {
    const isDefault = baseGlossary.some((g) => g.id === entryId);
    const currentOverrides = extractGlossaryOverrides(state);
    const nextOverrides = isDefault
      ? (() => {
        const entry = { id: entryId, term: entryId, deleted: true, updated_at: asOfDate };
        if (upsertGlossaryOverride) return upsertGlossaryOverride(currentOverrides, entry).overrides;
        const idx = currentOverrides.findIndex((x) => x.id === entryId);
        const copy = [...currentOverrides];
        if (idx >= 0) copy[idx] = entry;
        else copy.push(entry);
        return copy;
      })()
      : currentOverrides.filter((x) => x.id !== entryId);
    if (commitGlossaryChange(nextOverrides, "glossary_delete", `glossary_delete:${entryId}`)) {
      if (glossaryFocusId === entryId) glossaryFocusId = null;
      setStatus("ok", `${entryId} をドラフトで${isDefault ? "除外" : "削除"}しました。Gitへ反映するにはJSONを保存してください。`);
      render();
    }
  }

  function restoreDefaultGlossaryEntry(entryId) {
    const currentOverrides = extractGlossaryOverrides(state).filter((x) => x.id !== entryId);
    if (commitGlossaryChange(currentOverrides, "glossary_restore", `glossary_restore:${entryId}`)) {
      glossaryFocusId = entryId;
      setStatus("ok", `${entryId} を既定定義へ戻しました（ドラフト保存済み）`);
      render();
    }
  }

  function groupDaysByWeek(days) {
    const map = new Map();
    for (const day of days) {
      const key = day.week_key || day.date;
      if (!map.has(key)) map.set(key, { week_key: key, week_zone: day.week_zone || "-", days: [] });
      map.get(key).days.push(day);
    }
    return Array.from(map.values());
  }

  function collectMonthEventIndex(days) {
    const map = new Map();
    for (const d of days || []) {
      for (const it of d.items || []) {
        const key = `${it.source_layer || ""}:${it.id}`;
        if (!map.has(key)) map.set(key, { key, item: it, dates: [d.date], anchorDate: it.anchor_date || null });
        else if (!map.get(key).dates.includes(d.date)) map.get(key).dates.push(d.date);
      }
    }
    return Array.from(map.values()).sort((a, b) => {
      const rDiff = levelRank(b.item.level) - levelRank(a.item.level);
      return rDiff !== 0 ? rDiff : String(a.dates[0] || "").localeCompare(String(b.dates[0] || ""));
    });
  }

  function buildYearSummaryCards() {
    const cards = [];
    for (let m = 1; m <= 12; m += 1) {
      const mv = buildMonthView(state, year, m, { asOfDate, includeExpired });
      const uniqueEntries = collectMonthEventIndex(mv.days);
      let maxLv = null;
      for (const entry of uniqueEntries) {
        if (levelRank(entry.item.level) > levelRank(maxLv)) maxLv = entry.item.level;
      }
      cards.push({
        month: m,
        maxLevel: maxLv,
        totalUnique: uniqueEntries.length,
        topLabels: uniqueEntries.slice(0, 3).map((e) => eventLabel(e.item)),
        extraCount: Math.max(0, uniqueEntries.length - 3),
        hasExpiredWarning: (mv.warnings || []).some((w) => w.includes("expired")),
      });
    }
    return cards;
  }

  function runDryRun() {
    confirmL1 = false;
    const parsed = extractAndParsePatch(patchRaw);
    if (!parsed.ok) {
      dryRunResult = { ok: false, error: parsed.error, warnings: [], rows: [], patch: null };
      setStatus("err", `JSON抽出/解析エラー: ${parsed.error}`);
      render();
      return;
    }
    const validation = validatePatch(parsed.patch, state);
    const diff = buildDiffPreview(state, parsed.patch);
    dryRunResult = {
      ok: Boolean(validation.ok),
      error: validation.ok ? "" : (validation.errors || []).join(" / "),
      warnings: validation.warnings || [],
      rows: diff.rows || [],
      requires_l1_confirm: Boolean(diff.rows?.some((r) => r.requires_l1_confirm)),
      patch: parsed.patch,
    };
    setStatus(validation.ok ? "ok" : "warn", validation.ok ? `Dry-Run完了: ${dryRunResult.rows.length}件` : `検証警告/エラー: ${dryRunResult.error}`);
    render();
  }

  function applyDryRunPatch() {
    if (!dryRunResult?.patch) return;
    if (dryRunResult.requires_l1_confirm && !confirmL1) {
      setStatus("warn", "L1変更が含まれるため、確認チェックを入れてから適用してください。");
      render();
      return;
    }
    let nextState;
    try {
      nextState = applyPatch(state, dryRunResult.patch);
    } catch (err) {
      setStatus("err", `パッチ適用失敗: ${err?.message || err}`);
      render();
      return;
    }
    const committed = storage.commitStateWithSnapshot(state, nextState, {
      label: "ai_patch",
      patch_version: dryRunResult.patch.patch_version || null,
      reason: dryRunResult.patch.reason || "UI patch apply",
    });
    if (!committed.ok) {
      setStatus("err", `ドラフト保存/退避失敗: ${committed.error}`);
      render();
      return;
    }
    state = committed.state;
    jsonTransferText = committed.artifactJson || JSON.stringify(state, null, 2);
    syncYearFromState(state);
    dryRunResult = null;
    confirmL1 = false;
    setStatus("ok", `ドラフト適用完了（退避ID: ${committed.snapshot.id}）。Gitへ反映するにはJSONを保存してください。`);
    if (typeof onStateChange === "function") onStateChange(state);
    render();
  }

  function handleRollback(snapshotId) {
    const res = storage.rollbackToSnapshot(snapshotId, state);
    if (!res.ok) {
      setStatus("err", `ドラフト復元失敗: ${res.error}`);
      render();
      return;
    }
    state = res.state;
    jsonTransferText = JSON.stringify(state, null, 2);
    syncYearFromState(state);
    dryRunResult = null;
    setStatus("ok", `ドラフト履歴へ復元しました: ${res.restored_snapshot.id}`);
    if (typeof onStateChange === "function") onStateChange(state);
    render();
  }

  function handleExportJson() {
    const res = storage.exportStateJson({ state, includeSnapshots: false });
    if (!res.ok) {
      setStatus("err", `エクスポート失敗: ${res.error}`);
      render();
      return;
    }
    jsonTransferText = res.json;
    try {
      const blob = new Blob([res.json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `calendar-state_${asOfDate}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      // Fallback to textarea
    }
    setStatus("ok", "Repo反映用 JSON（data/calendar-state.json）を生成しました");
    render();
  }

  function applyImportedJsonText(rawText) {
    const res = storage.importStateJson(rawText, { restoreSnapshots: false });
    if (!res.ok) {
      setStatus("err", `JSON検証/取込失敗: ${res.error}`);
      render();
      return;
    }
    const committed = storage.commitStateWithSnapshot(state, res.state, {
      label: "import_json",
      reason: "Manual JSON import into draft",
    });
    if (!committed.ok) {
      setStatus("err", `ドラフト保存失敗: ${committed.error}`);
      render();
      return;
    }
    state = committed.state;
    jsonTransferText = committed.artifactJson || JSON.stringify(state, null, 2);
    syncYearFromState(state);
    dryRunResult = null;
    setStatus("ok", `JSONをドラフトへ取り込みました（${year}年へ同期）。Gitへ反映するにはJSONを保存してください。`);
    if (typeof onStateChange === "function") onStateChange(state);
    render();
  }

  async function handleDiscardDraftAndReload() {
    if (typeof storage.discardDraft === "function") storage.discardDraft();
    if (typeof storage.reloadFromRepo === "function") {
      const reloaded = await storage.reloadFromRepo();
      if (reloaded.ok && reloaded.state) {
        state = reloaded.state;
        jsonTransferText = JSON.stringify(state, null, 2);
        syncYearFromState(state);
        dryRunResult = null;
        setStatus("ok", "ドラフトを破棄し、GitHub Repo 正データへ戻しました。");
        if (typeof onStateChange === "function") onStateChange(state);
        render();
        return;
      }
    }
    setStatus("ok", "ドラフトを破棄しました。再読み込みして Repo 正データを取得してください。");
    render();
  }

  function renderSourceBadge() {
    const info = typeof storage.getSourceInfo === "function" ? storage.getSourceInfo() : null;
    if (!info) return "";
    const src = String(info.source || "repo").toUpperCase();
    const cls = src === "REPO" ? "badge badge-win" : src === "DRAFT" ? "badge badge-warn" : "badge badge-alert";
    const rev = info.repoRevision ? `rev: ${info.repoRevision}` : "";
    return `<span class="${cls}">出典: ${escapeHtml(src)}</span>${rev ? `<span class="ca-sub">${escapeHtml(rev)}</span>` : ""}`;
  }

  function render() {
    const glossaryList = getActiveGlossary();
    const activeMonthView = buildMonthView(state, year, month, { asOfDate, includeExpired });
    const stickyDetailHtml = renderStickyDailyDetailCard(resolveDailyDetailDay(activeMonthView), glossaryList);

    const bannerHtml = statusBanner
      ? `<div class="ca-${statusBanner.type === "err" ? "err" : statusBanner.type === "warn" ? "warn" : "ok"}">${escapeHtml(statusBanner.message)}</div>`
      : "";

    let tabBodyHtml = "";

    if (activeTab === "summary") {
      const cards = buildYearSummaryCards();
      tabBodyHtml = `
        <div class="ca-card">
          <div class="ca-title">${year}年 12ヶ月サマリ</div>
          <div class="ca-year-grid">
            ${cards.map((c) => {
              const lvCls = c.maxLevel === "ALERT" ? "has-alert" : c.maxLevel === "WARN" ? "has-warn" : "";
              return `
                <button type="button" class="ca-month-card ${lvCls}" data-jump-month="${c.month}">
                  <div class="ca-month-top">
                    <span>${c.month}月</span>
                    <span>${c.maxLevel ? `<span class="${levelBadgeClass(c.maxLevel)}">${escapeHtml(c.maxLevel)}</span>` : '<span class="ca-sub">-</span>'}</span>
                  </div>
                  <div class="ca-sub">${c.totalUnique}件${c.hasExpiredWarning ? " / 期限切れ除外あり" : ""}</div>
                  ${c.topLabels.map((lbl) => `<div class="ca-month-ev">・${escapeHtml(lbl)}</div>`).join("")}
                  ${c.extraCount > 0 ? `<div class="ca-sub">他${c.extraCount}件</div>` : ""}
                </button>
              `;
            }).join("")}
          </div>
        </div>
      `;
    } else if (activeTab === "month") {
      const view = activeMonthView;
      const weeks = groupDaysByWeek(view.days);
      const monthEvents = collectMonthEventIndex(view.days);

      const warningsHtml = (view.warnings || []).length
        ? `<div class="ca-warn">${view.warnings.map((w) => `<div>${escapeHtml(w)}</div>`).join("")}</div>`
        : "";

      const weeksHtml = weeks.map((wk) => {
        const dayCards = wk.days.map((d) => {
          const items = d.items || [];
          const hasAlert = items.some((i) => String(i.level).toUpperCase() === "ALERT");
          const hasWarn = items.some((i) => String(i.level).toUpperCase() === "WARN");
          const hasWindow = items.some((i) => Boolean(i.is_window_hit));
          const cls = [
            "ca-day",
            d.date === selectedDate ? "is-selected" : "",
            d.date === asOfDate ? "is-today" : "",
            hasAlert ? "has-alert" : "",
            hasWarn ? "has-warn" : "",
            hasWindow ? "has-window" : "",
          ].filter(Boolean).join(" ");

          const detailLines = items.slice(0, 3).map((item) => {
            const winMark = item.is_window_hit ? "WIN " : "";
            return `<div class="ca-day-ev"><span class="${levelBadgeClass(item.level)}">${escapeHtml(item.level)}</span>${escapeHtml(winMark + eventDetailLine(item))}</div>`;
          }).join("");

          const overflowHtml = items.length > 3 ? `<div class="ca-sub" style="font-size:10px;">他${items.length - 3}件</div>` : "";
          return `
            <button type="button" class="${cls}" data-date="${escapeHtml(d.date)}" data-count="${items.length}">
              <div class="ca-day-top"><span>${escapeHtml(d.date.slice(5))}</span><span class="ca-sub">${items.length}件</span></div>
              <div class="ca-day-ev-list">${detailLines || '<span class="ca-sub">-</span>'}${overflowHtml}</div>
            </button>
          `;
        }).join("");

        return `
          <div class="ca-week">
            <div class="ca-week-hdr"><span>週開始: ${escapeHtml(wk.week_key)}</span><span>Zone: ${escapeHtml(wk.week_zone)}</span></div>
            <div class="ca-days">${dayCards}</div>
          </div>
        `;
      }).join("");

      const monthListHtml = `
        <div class="ca-card">
          <div class="ca-row" style="justify-content:space-between;margin-bottom:6px;">
            <div class="ca-title" style="margin:0;">${year}年 ${month}月 イベント一覧（${monthEvents.length}件）</div>
            <button type="button" class="ca-btn" id="ca-toggle-month-events">${showMonthEvents ? "折りたたむ" : "開く"}</button>
          </div>
          ${!showMonthEvents
            ? '<div class="ca-sub">非表示中</div>'
            : monthEvents.length === 0
              ? '<div class="ca-sub">この月に該当するイベントはありません。</div>'
              : monthEvents.map((entry) => {
                const it = entry.item;
                const firstDate = entry.dates[0] || "";
                const rangeText = entry.dates.length > 1
                  ? `${entry.dates[0].slice(5)}〜${entry.dates[entry.dates.length - 1].slice(5)} (${entry.dates.length}日)`
                  : (firstDate ? firstDate.slice(5) : `${month}月ゾーン`);
                const tags = Array.isArray(it.tags) ? it.tags : [];
                const matched = resolveItemGlossaryMatch(glossaryList, it);
                return `
                  <button type="button" class="ca-ev-jump" data-jump-date="${escapeHtml(firstDate)}">
                    <div class="ca-row" style="justify-content:space-between;">
                      <div class="ca-ev-title">
                        <span class="${levelBadgeClass(it.level)}">${escapeHtml(it.level)}</span>
                        ${it.source_layer ? `<span class="ca-sub">[${escapeHtml(it.source_layer)}]</span> ` : ""}
                        ${escapeHtml(eventLabel(it))}
                      </div>
                      <span class="ca-sub">${escapeHtml(rangeText)}</span>
                    </div>
                    <div class="ca-ev-body">${escapeHtml(it.note || it.reason || it.id || "")}</div>
                    ${matched?.watch_point ? `<div class="ca-sub" style="margin-top:4px;">警戒ポイント: ${escapeHtml(matched.watch_point)}</div>` : ""}
                    ${tags.length ? `<div class="ca-tags">${tags.map((t) => `<span class="ca-tag">#${escapeHtml(t)}</span>`).join("")}</div>` : ""}
                  </button>
                `;
              }).join("")}
        </div>
      `;

      const dryRunHtml = dryRunResult ? `
        <div class="ca-warn">
          <div><strong>Dry-Run:</strong> ${dryRunResult.ok ? "適用可能" : escapeHtml(dryRunResult.error)}</div>
          ${(dryRunResult.warnings || []).map((w) => `<div>・${escapeHtml(w)}</div>`).join("")}
        </div>
        <table class="ca-table">
          <thead><tr><th>Op</th><th>Layer</th><th>Target</th><th>判定</th></tr></thead>
          <tbody>
            ${(dryRunResult.rows || []).map((r) => `
              <tr>
                <td>${escapeHtml(r.op)}</td>
                <td>${escapeHtml(r.layer)}</td>
                <td>${escapeHtml(r.summary_data?.id || r.target_id || "-")}</td>
                <td>${r.will_skip ? `SKIP (${escapeHtml(r.skip_reason || "")})` : "APPLY"}</td>
              </tr>
            `).join("")}
          </tbody>
        </table>
        ${dryRunResult.requires_l1_confirm ? `<label class="ca-row" style="margin-top:8px;font-size:12px;"><input type="checkbox" id="ca-confirm-l1" ${confirmL1 ? "checked" : ""} /> L1変更を確認して適用</label>` : ""}
        <div class="ca-row" style="margin-top:8px;">
          <button type="button" class="ca-btn ca-btn-primary" id="ca-apply-patch">ドラフト退避して適用</button>
        </div>
      ` : "";

      tabBodyHtml = `
        <div class="ca-card">
          <div class="ca-row" style="margin-bottom:8px;">
            <button type="button" class="ca-btn" id="ca-prev-month">前月</button>
            <strong>${year}年 ${month}月</strong>
            <button type="button" class="ca-btn" id="ca-next-month">翌月</button>
          </div>
          ${warningsHtml}
          ${weeksHtml}
        </div>
        ${monthListHtml}
        <div class="ca-card">
          <div class="ca-title">AIパッチ Dry-Run 適用（ドラフト生成）</div>
          <textarea class="ca-textarea" id="ca-patch-input" placeholder='\`\`\`json ... \`\`\` またはパッチJSON'>${escapeHtml(patchRaw)}</textarea>
          <div class="ca-row" style="margin-top:8px;"><button type="button" class="ca-btn" id="ca-run-dryrun">Dry-Run 検証</button></div>
          <div style="margin-top:10px;">${dryRunHtml}</div>
        </div>
      `;
    } else if (activeTab === "glossary") {
      const activeIds = collectActiveGlossaryIds(glossaryList);
      const overrides = extractGlossaryOverrides(state);
      const overrideMap = new Map(overrides.map((o) => [o.id, o]));
      const deletedDefaultIds = overrides.filter((o) => o.deleted && baseGlossary.some((d) => d.id === o.id)).map((o) => o.id);
      const q = glossaryQuery.trim().toLowerCase();
      const filtered = glossaryList.filter((g) => {
        if (!q) return true;
        return [g.term, g.category, g.category_label, g.summary, g.alert_reason, g.watch_point, g.schema_ref, ...(g.aliases || [])].join(" ").toLowerCase().includes(q);
      });

      const formHtml = glossaryFormOpen ? `
        <div class="ca-glossary-item is-highlighted" style="margin-bottom:12px;">
          <div class="ca-row" style="justify-content:space-between;margin-bottom:8px;">
            <strong>${glossaryDraft.isEditing ? `用語を編集: ${escapeHtml(glossaryDraft.id)}` : "新規用語を追加"}</strong>
            <button type="button" class="ca-btn" id="ca-glossary-cancel">閉じる</button>
          </div>
          <div class="ca-form-grid ca-form-grid-2">
            <label class="ca-field">ID（英数字・一意）<input type="text" id="ca-gf-id" value="${escapeHtml(glossaryDraft.id)}" ${glossaryDraft.isEditing ? "readonly" : ""} /></label>
            <label class="ca-field">表示名（term）<input type="text" id="ca-gf-term" value="${escapeHtml(glossaryDraft.term)}" /></label>
            <label class="ca-field">カテゴリラベル<input type="text" id="ca-gf-cat-label" value="${escapeHtml(glossaryDraft.category_label)}" /></label>
            <label class="ca-field">警戒度ヒント
              <select id="ca-gf-level">
                <option value="ALERT" ${glossaryDraft.default_level_hint === "ALERT" ? "selected" : ""}>ALERT</option>
                <option value="WARN" ${glossaryDraft.default_level_hint === "WARN" ? "selected" : ""}>WARN</option>
                <option value="INFO" ${glossaryDraft.default_level_hint === "INFO" ? "selected" : ""}>INFO</option>
              </select>
            </label>
          </div>
          <label class="ca-field" style="margin-top:8px;">エイリアス（カンマ区切り）<input type="text" id="ca-gf-aliases" value="${escapeHtml(glossaryDraft.aliasesText)}" /></label>
          <label class="ca-field" style="margin-top:8px;">概要（summary）<input type="text" id="ca-gf-summary" value="${escapeHtml(glossaryDraft.summary)}" /></label>
          <label class="ca-field" style="margin-top:8px;">警戒・アラート理由（alert_reason）<textarea class="ca-textarea" id="ca-gf-reason" style="min-height:68px;">${escapeHtml(glossaryDraft.alert_reason)}</textarea></label>
          <div class="ca-form-grid ca-form-grid-2" style="margin-top:8px;">
            <label class="ca-field">警戒ポイント（watch_point）<input type="text" id="ca-gf-watch" value="${escapeHtml(glossaryDraft.watch_point)}" /></label>
            <label class="ca-field">スキーマ参照（schema_ref）<input type="text" id="ca-gf-ref" value="${escapeHtml(glossaryDraft.schema_ref)}" /></label>
          </div>
          <div class="ca-row" style="margin-top:10px;"><button type="button" class="ca-btn ca-btn-primary" id="ca-glossary-save">ドラフト保存</button></div>
        </div>
      ` : "";

      const deletedRestoreHtml = deletedDefaultIds.length ? `
        <div class="ca-warn" style="margin-bottom:10px;">
          <div><strong>既定から除外中の用語:</strong></div>
          <div class="ca-row" style="margin-top:6px;">${deletedDefaultIds.map((id) => `<button type="button" class="ca-btn" data-glossary-restore="${escapeHtml(id)}">復元: ${escapeHtml(id)}</button>`).join("")}</div>
        </div>
      ` : "";

      tabBodyHtml = `
        <div class="ca-card">
          <div class="ca-row" style="justify-content:space-between;margin-bottom:8px;">
            <div class="ca-title" style="margin:0;">用語・定義一覧（${glossaryList.length}語）</div>
            <button type="button" class="ca-btn ca-btn-primary" id="ca-glossary-new">+ 新規追加</button>
          </div>
          <div class="ca-row" style="margin-bottom:10px;">
            <input type="search" id="ca-glossary-search" value="${escapeHtml(glossaryQuery)}" placeholder="金融政策・NISA・SQ・Dry-Run などで検索" style="flex:1;min-width:180px;" />
            ${glossaryFocusId ? '<button type="button" class="ca-btn" id="ca-glossary-clear">強調解除</button>' : ""}
          </div>
          <div class="ca-sub" style="margin-bottom:10px;">※売買判断ではなく、流動性・値幅・需給が偏りやすい背景の整理です。変更はローカルドラフトに退避され、GitHub Repo へコミットして確定します。</div>
          ${formHtml}
          ${deletedRestoreHtml}
          ${filtered.length === 0 ? '<div class="ca-sub">該当する用語がありません。</div>' : filtered.map((g) => {
            const isActive = activeIds.has(g.id);
            const isFocus = glossaryFocusId === g.id;
            const ov = overrideMap.get(g.id);
            const isCustomOverride = Boolean(ov && !ov.deleted);
            const isDefault = baseGlossary.some((d) => d.id === g.id);
            return `
              <div class="ca-glossary-item ${isFocus ? "is-highlighted" : ""}">
                <div class="ca-row" style="justify-content:space-between;margin-bottom:4px;">
                  <strong>${escapeHtml(g.term)}</strong>
                  <div>
                    <span class="ca-tag">${escapeHtml(g.category_label || g.category || "用語")}</span>
                    ${isActive ? '<span class="badge badge-win">表示中</span>' : ""}
                    ${isCustomOverride ? '<span class="badge badge-warn">上書き/追加</span>' : ""}
                  </div>
                </div>
                <div class="ca-ev-body" style="margin-bottom:4px;">${escapeHtml(g.summary)}</div>
                <div class="ca-ev-body" style="margin-bottom:4px;"><strong>警戒理由:</strong> ${escapeHtml(g.alert_reason)}</div>
                ${g.watch_point ? `<div class="ca-ev-body" style="color:var(--text-secondary);"><strong>警戒ポイント:</strong> ${escapeHtml(g.watch_point)}</div>` : ""}
                <div class="ca-row" style="justify-content:space-between;margin-top:8px;">
                  <span class="ca-sub">ID: ${escapeHtml(g.id)}${g.schema_ref ? ` / ${escapeHtml(g.schema_ref)}` : ""}</span>
                  <div class="ca-row">
                    <button type="button" class="ca-btn" data-glossary-edit="${escapeHtml(g.id)}">編集</button>
                    ${isDefault && isCustomOverride ? `<button type="button" class="ca-btn" data-glossary-restore="${escapeHtml(g.id)}">既定に戻す</button>` : ""}
                    <button type="button" class="ca-btn ca-btn-danger" data-glossary-delete="${escapeHtml(g.id)}">${isDefault ? "除外" : "削除"}</button>
                  </div>
                </div>
              </div>
            `;
          }).join("")}
        </div>
      `;
    } else {
      const snapRes = storage.listSnapshots();
      const snapshots = snapRes.ok ? snapRes.snapshots : [];
      tabBodyHtml = `
        <div class="ca-card">
          <div class="ca-title">GitHub Repo 反映用 JSON / ドラフト管理</div>
          <div class="ca-sub" style="margin-bottom:8px;">正データは GitHub の <code>data/calendar-state.json</code> です。ブラウザの保存領域は未コミットドラフトとオフラインキャッシュのみに使用します。</div>
          <div class="ca-row" style="margin-bottom:8px;">
            <input type="file" id="ca-file-input" accept=".json,application/json" />
            <button type="button" class="ca-btn ca-btn-primary" id="ca-export-json">Repo用JSON保存</button>
            <button type="button" class="ca-btn" id="ca-import-json">テキストをドラフト取込</button>
            <button type="button" class="ca-btn ca-btn-danger" id="ca-discard-draft">ドラフト破棄（Repo再読込）</button>
          </div>
          <textarea class="ca-textarea" id="ca-json-transfer" placeholder="data/calendar-state.json 出力／取込欄">${escapeHtml(jsonTransferText)}</textarea>
        </div>
        <div class="ca-card">
          <div class="ca-title">ローカルドラフト履歴（直前${storage.maxSnapshots}件・補助）</div>
          ${snapshots.length === 0 ? '<div class="ca-sub">ドラフト履歴なし</div>' : snapshots.map((s) => `
            <div class="ca-snap-item">
              <div>
                <strong>${escapeHtml(s.label)}</strong> <span class="ca-sub">(${escapeHtml(s.id)})</span>
                <div class="ca-sub">${escapeHtml(s.created_at)}${s.base_revision ? ` / base: ${escapeHtml(s.base_revision)}` : ""}</div>
              </div>
              <button type="button" class="ca-btn" data-rollback-id="${escapeHtml(s.id)}">復元</button>
            </div>
          `).join("")}
        </div>
      `;
    }

    container.innerHTML = `
      <div class="ca-app">
        <div class="ca-card">
          <div class="ca-title">Alert-Only マーケットカレンダー</div>
          <div class="ca-tabs">
            <button type="button" class="ca-tab ${activeTab === "summary" ? "is-active" : ""}" data-tab="summary">サマリ（12ヶ月）</button>
            <button type="button" class="ca-tab ${activeTab === "month" ? "is-active" : ""}" data-tab="month">月別（${year}/${month}）</button>
            <button type="button" class="ca-tab ${activeTab === "glossary" ? "is-active" : ""}" data-tab="glossary">用語・定義</button>
            <button type="button" class="ca-tab ${activeTab === "settings" ? "is-active" : ""}" data-tab="settings">設定・JSON</button>
          </div>
          <div class="ca-row" style="justify-content:space-between;">
            <div class="ca-row">
              <label class="ca-sub">基準日: <input type="date" id="ca-as-of" value="${escapeHtml(asOfDate)}" /></label>
              <label class="ca-sub"><input type="checkbox" id="ca-inc-exp" ${includeExpired ? "checked" : ""} /> 期限切れ表示</label>
            </div>
            <div class="ca-row">${renderSourceBadge()}</div>
          </div>
          ${bannerHtml ? `<div style="margin-top:8px;">${bannerHtml}</div>` : ""}
        </div>
        ${stickyDetailHtml}
        ${tabBodyHtml}
      </div>
    `;

    const toggleDailyDetail = (e) => {
      if (e) e.stopPropagation();
      dailyDetailCollapsed = !dailyDetailCollapsed;
      render();
    };
    container.querySelector("#ca-daily-detail-btn")?.addEventListener("click", toggleDailyDetail);
    container.querySelector("#ca-daily-detail-toggle")?.addEventListener("click", (e) => {
      if (e.target.closest("button")) return;
      toggleDailyDetail(e);
    });
    container.querySelector("#ca-daily-detail-toggle")?.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        toggleDailyDetail(e);
      }
    });

    container.querySelectorAll("[data-tab]").forEach((btn) => btn.addEventListener("click", () => { activeTab = btn.dataset.tab; render(); }));
    container.querySelectorAll("[data-jump-month]").forEach((btn) => btn.addEventListener("click", () => { month = Number(btn.dataset.jumpMonth) || 1; selectedDate = null; activeTab = "month"; render(); }));
    container.querySelectorAll("[data-glossary-id]").forEach((btn) => btn.addEventListener("click", () => { glossaryFocusId = btn.dataset.glossaryId || null; glossaryQuery = ""; activeTab = "glossary"; render(); }));
    container.querySelector("#ca-glossary-new")?.addEventListener("click", () => { glossaryDraft = createEmptyGlossaryDraft(); glossaryFormOpen = true; render(); });
    container.querySelector("#ca-glossary-cancel")?.addEventListener("click", () => { glossaryFormOpen = false; glossaryDraft = createEmptyGlossaryDraft(); render(); });
    container.querySelectorAll("[data-glossary-edit]").forEach((btn) => btn.addEventListener("click", () => {
      const target = glossaryList.find((g) => g.id === btn.dataset.glossaryEdit);
      if (!target) return;
      glossaryDraft = {
        id: target.id, term: target.term || "", aliasesText: (target.aliases || []).join(", "),
        category: target.category || "custom", category_label: target.category_label || "カスタム用語",
        default_level_hint: target.default_level_hint || "WARN", summary: target.summary || "",
        alert_reason: target.alert_reason || "", watch_point: target.watch_point || "",
        schema_ref: target.schema_ref || "", isEditing: true,
      };
      glossaryFormOpen = true;
      render();
    }));
    container.querySelectorAll("[data-glossary-delete]").forEach((btn) => btn.addEventListener("click", () => removeOrResetGlossary(btn.dataset.glossaryDelete)));
    container.querySelectorAll("[data-glossary-restore]").forEach((btn) => btn.addEventListener("click", () => restoreDefaultGlossaryEntry(btn.dataset.glossaryRestore)));
    container.querySelector("#ca-gf-id")?.addEventListener("input", (e) => { glossaryDraft.id = e.target.value; });
    container.querySelector("#ca-gf-term")?.addEventListener("input", (e) => { glossaryDraft.term = e.target.value; });
    container.querySelector("#ca-gf-cat-label")?.addEventListener("input", (e) => { glossaryDraft.category_label = e.target.value; });
    container.querySelector("#ca-gf-level")?.addEventListener("change", (e) => { glossaryDraft.default_level_hint = e.target.value; });
    container.querySelector("#ca-gf-aliases")?.addEventListener("input", (e) => { glossaryDraft.aliasesText = e.target.value; });
    container.querySelector("#ca-gf-summary")?.addEventListener("input", (e) => { glossaryDraft.summary = e.target.value; });
    container.querySelector("#ca-gf-reason")?.addEventListener("input", (e) => { glossaryDraft.alert_reason = e.target.value; });
    container.querySelector("#ca-gf-watch")?.addEventListener("input", (e) => { glossaryDraft.watch_point = e.target.value; });
    container.querySelector("#ca-gf-ref")?.addEventListener("input", (e) => { glossaryDraft.schema_ref = e.target.value; });
    container.querySelector("#ca-glossary-save")?.addEventListener("click", saveGlossaryDraft);
    container.querySelector("#ca-glossary-search")?.addEventListener("input", (e) => { glossaryQuery = e.target.value; render(); });
    container.querySelector("#ca-glossary-clear")?.addEventListener("click", () => { glossaryFocusId = null; render(); });
    container.querySelector("#ca-as-of")?.addEventListener("change", (e) => { asOfDate = e.target.value || asOfDate; render(); });
    container.querySelector("#ca-inc-exp")?.addEventListener("change", (e) => { includeExpired = Boolean(e.target.checked); render(); });
    container.querySelector("#ca-prev-month")?.addEventListener("click", () => { if (month === 1) { month = 12; year -= 1; } else month -= 1; render(); });
    container.querySelector("#ca-next-month")?.addEventListener("click", () => { if (month === 12) { month = 1; year += 1; } else month += 1; render(); });
    container.querySelectorAll(".ca-day").forEach((btn) => btn.addEventListener("click", () => { selectedDate = btn.dataset.date || null; render(); }));
    container.querySelector("#ca-toggle-month-events")?.addEventListener("click", () => { showMonthEvents = !showMonthEvents; render(); });
    container.querySelectorAll("[data-jump-date]").forEach((btn) => btn.addEventListener("click", () => {
      const target = btn.dataset.jumpDate;
      if (!target) return;
      selectedDate = target;
      render();
      container.querySelector(`.ca-day[data-date="${CSS.escape(target)}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    }));
    container.querySelector("#ca-patch-input")?.addEventListener("input", (e) => { patchRaw = e.target.value; });
    container.querySelector("#ca-run-dryrun")?.addEventListener("click", runDryRun);
    container.querySelector("#ca-confirm-l1")?.addEventListener("change", (e) => { confirmL1 = Boolean(e.target.checked); });
    container.querySelector("#ca-apply-patch")?.addEventListener("click", applyDryRunPatch);
    container.querySelectorAll("[data-rollback-id]").forEach((btn) => btn.addEventListener("click", () => handleRollback(btn.dataset.rollbackId)));
    container.querySelector("#ca-export-json")?.addEventListener("click", handleExportJson);
    container.querySelector("#ca-json-transfer")?.addEventListener("input", (e) => { jsonTransferText = e.target.value; });
    container.querySelector("#ca-import-json")?.addEventListener("click", () => applyImportedJsonText(jsonTransferText));
    container.querySelector("#ca-discard-draft")?.addEventListener("click", handleDiscardDraftAndReload);
    container.querySelector("#ca-file-input")?.addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const text = await file.text();
      e.target.value = "";
      jsonTransferText = text;
      applyImportedJsonText(text);
    });
  }

  render();

  return {
    render,
    setStatus(type, message) {
      setStatus(type, message);
    },
    getState: () => deepClone(state),
    setState(nextState, opts = {}) {
      state = deepClone(nextState);
      if (opts.syncYear !== false) syncYearFromState(state);
      render();
    },
  };
}
