// web/glossary-match.js

export const FALLBACK_GLOSSARY = Object.freeze([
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

export function defaultFindGlossaryMatches(glossaryItems, text) {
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

export function defaultFindGlossaryMatch(glossaryItems, text) {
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

export function isItemActiveForGlossary(item, disabledIds) {
  if (!item || typeof item !== "object") return false;
  if (item.action === "DISABLE" || item.disabled) return false;
  if (item.id && disabledIds.has(item.id)) return false;
  return true;
}

export function collectActiveGlossaryIds(state, glossaryList, findGlossaryMatchesFn = defaultFindGlossaryMatches) {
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

export function resolveItemGlossaryMatch(glossaryList, item, findGlossaryMatchFn = defaultFindGlossaryMatch) {
  const list = Array.isArray(glossaryList)
    ? glossaryList.filter((g) => g && !g.deleted && g.category !== "layer_reference")
    : [];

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

  for (const rule of priorityOrder) {
    const hitByTag = tags.some((t) => rule.keys.some((k) => t === k || t.includes(k)));
    const hitById = rule.keys.some((k) => idLower.includes(k));
    if (hitByTag || hitById) {
      const found = list.find((g) => String(g.id || "").toLowerCase() === rule.id);
      return found || null;
    }
  }

  const hay = [
    item?.id,
    ...(Array.isArray(item?.tags) ? item.tags : []),
    item?.note,
    item?.reason,
  ].join(" ");
  return findGlossaryMatchFn(list, hay);
}

