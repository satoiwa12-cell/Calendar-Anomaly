// ============================================================================
// engine.js - Domain Engine (GlossaryMod, CoreMod, PatchIOMod, StorageMod)
// ============================================================================

export const GlossaryMod = (() => {
  const GLOSSARY_DATE = "2026-12-19";

  function cloneEntry(v) {
    if (typeof structuredClone === "function") {
      try { return structuredClone(v); } catch {}
    }
    return JSON.parse(JSON.stringify(v));
  }

  const DEFAULT_GLOSSARY = Object.freeze([
    { id: "layer_l1_base", term: "L1（l1_base：基礎暦・恒常季節性）", aliases: ["L1", "l1_base", "基礎暦", "恒常季節性", "requires_l1_confirm"], category: "layer_reference", category_label: "レイヤ・警戒度リファレンス", default_level_hint: "WARN", summary: "年をまたいで繰り返す需給・季節性のベースライン。", alert_reason: "誤上書きや削除で全年カレンダーの環境認識が歪むため。", watch_point: "L1変更時は単年イベント（L2/L3）との切り分けを確認。", schema_ref: "l1_base", updated_at: GLOSSARY_DATE },
    { id: "layer_l2_calendar", term: "L2（l2_calendar：年次確定暦・定例イベント）", aliases: ["L2", "l2_calendar", "年次確定暦", "anchor_date"], category: "layer_reference", category_label: "レイヤ・警戒度リファレンス", default_level_hint: "WARN", summary: "当該年の確定日程やウィンドウを持つイベント。", alert_reason: "日程ズレや欠落で前後ウィンドウの警戒帯ごと抜けるため。", watch_point: "前年データの持ち越しや祝日ズレを点検。", schema_ref: "l2_calendar", updated_at: GLOSSARY_DATE },
    { id: "layer_l3_overlays", term: "L3（l3_overlays：一時オーバーレイ・突発要因）", aliases: ["L3", "l3_overlays", "オーバーレイ", "expires_on"], category: "layer_reference", category_label: "レイヤ・警戒度リファレンス", default_level_hint: "INFO", summary: "期間限定で差し込む追加警戒レイヤ。", alert_reason: "期限切れ残存で判断が鈍るため。", watch_point: "expires_on を必須とし、終了後は DISABLE を使う。", schema_ref: "l3_overlays", updated_at: GLOSSARY_DATE },
    { id: "fomc", term: "FOMC（米連邦公開市場委員会）", aliases: ["FOMC", "FRB", "ドットチャート"], category: "macro_policy", category_label: "マクロ指標・金融政策 (L2)", default_level_hint: "ALERT", summary: "FRBが政策金利や経済見通しを決定する会合。", alert_reason: "ドル円・米金利・先物の急変動リスクが高いため。", watch_point: "夏時間/冬時間のJST変換と持ち越しギャップを確認。", schema_ref: "l2_calendar", updated_at: GLOSSARY_DATE },
    { id: "boj", term: "日銀金融政策決定会合（BOJ）", aliases: ["BOJ", "日銀", "展望レポート"], category: "macro_policy", category_label: "マクロ指標・金融政策 (L2)", default_level_hint: "ALERT", summary: "日銀が政策金利や国債買入方針を決定する会合。", alert_reason: "国内金利と為替が急変し指数間乖離が起きやすいため。", watch_point: "発表時間帯の確定前発注とETF乖離に注意。", schema_ref: "l2_calendar", updated_at: GLOSSARY_DATE },
    { id: "cpi", term: "米CPI（消費者物価指数）", aliases: ["CPI", "消費者物価指数", "fred_r10", "W2_SQ_CPI"], category: "macro_policy", category_label: "マクロ指標・金融政策 (L2)", default_level_hint: "ALERT", summary: "米国のインフレ動向を示す重要指標。", alert_reason: "予想乖離で金利観測が急変するため。", watch_point: "ヘッドラインとコアのねじれ、初期スパイク剥落に注意。", schema_ref: "l2_calendar", updated_at: GLOSSARY_DATE },
    { id: "nfp", term: "雇用統計（NFP）", aliases: ["NFP", "雇用統計", "fred_r50", "W1_OPEN_NFP"], category: "macro_policy", category_label: "マクロ指標・金融政策 (L2)", default_level_hint: "ALERT", summary: "米国の非農業部門雇用者数・賃金・失業率。", alert_reason: "月初帯の相場基調と巻き戻しを招きやすいため。", watch_point: "平均時給の改定と週末前の持ち高調整に注意。", schema_ref: "l2_calendar", updated_at: GLOSSARY_DATE },
    { id: "ism", term: "ISM景況指数（製造業・非製造業）", aliases: ["ISM", "PMI", "fred_fallback"], category: "macro_policy", category_label: "マクロ指標・金融政策 (L2)", default_level_hint: "ALERT", summary: "静的マスタで補完する米景況感指標。", alert_reason: "50割れや新規受注・価格項目の急変で振れるため。", watch_point: "製造業・サービス業の連続性を確認。", schema_ref: "l2_calendar", updated_at: GLOSSARY_DATE },
    { id: "sq", term: "SQ（特別清算指数）", aliases: ["SQ", "特別清算指数", "メジャーSQ", "major_sq"], category: "derivatives_structure", category_label: "先物・オプション・市場構造", default_level_hint: "ALERT", summary: "先物・オプション決済基準価格の算出日。", alert_reason: "裁定解消や精算フローで値幅が出やすいため。", watch_point: "SQ通過後の需給剥落と出来高減に注意。", schema_ref: "l2_calendar", updated_at: GLOSSARY_DATE },
    { id: "ex_div", term: "配当権利付最終日・権利落ち日（ex-div）", aliases: ["権利落ち", "権利付き最終日", "dividend", "rights", "DIVEX", "期末需給", "中間需給"], category: "flow_seasonality", category_label: "需給・季節性・商品 (L1/L2)", default_level_hint: "WARN", summary: "配当権利確定最終日と翌営業日。", alert_reason: "理論値下落で指数・先物スプレッドにズレが出るため。", watch_point: "見かけの下落率と実質トレンドを混同しない。", schema_ref: "l2_calendar", updated_at: GLOSSARY_DATE },
  ]);

  function normalizeStringArray(arr) {
    if (!Array.isArray(arr)) return [];
    const seen = new Set();
    const out = [];
    for (const v of arr) {
      const s = String(v ?? "").trim();
      if (!s) continue;
      const k = s.toLowerCase();
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(s);
    }
    return out;
  }

  function normalizeGlossaryEntry(entry, fallback = null) {
    const base = fallback && typeof fallback === "object" ? fallback : {};
    const raw = entry && typeof entry === "object" ? entry : {};
    const id = String(raw.id ?? base.id ?? "").trim();
    const term = String(raw.term ?? base.term ?? "").trim();
    const aliases = normalizeStringArray([...(Array.isArray(raw.aliases) ? raw.aliases : []), term, id]);
    const levelHint = String(raw.default_level_hint ?? base.default_level_hint ?? "INFO").toUpperCase();
    return {
      id,
      term,
      aliases,
      category: String(raw.category ?? base.category ?? "custom").trim() || "custom",
      category_label: String(raw.category_label ?? base.category_label ?? "カスタム用語").trim() || "カスタム用語",
      default_level_hint: ["ALERT", "WARN", "INFO"].includes(levelHint) ? levelHint : "INFO",
      summary: String(raw.summary ?? base.summary ?? "").trim(),
      alert_reason: String(raw.alert_reason ?? base.alert_reason ?? "").trim(),
      watch_point: String(raw.watch_point ?? base.watch_point ?? "").trim(),
      schema_ref: String(raw.schema_ref ?? base.schema_ref ?? "").trim(),
      updated_at: String(raw.updated_at ?? GLOSSARY_DATE).trim() || GLOSSARY_DATE,
      deleted: Boolean(raw.deleted),
    };
  }

  function validateGlossaryEntry(entry) {
    const errors = [];
    const norm = normalizeGlossaryEntry(entry);
    if (!norm.id) errors.push("id は必須です。");
    if (!norm.term) errors.push("term は必須です。");
    if (!norm.deleted) {
      if (!norm.summary) errors.push("summary は必須です。");
      if (!norm.alert_reason) errors.push("alert_reason は必須です。");
    }
    return { ok: errors.length === 0, errors, entry: norm };
  }

  function extractGlossaryOverrides(state) {
    return Array.isArray(state?.glossary_overrides)
      ? state.glossary_overrides.map((x) => normalizeGlossaryEntry(x)).filter((x) => Boolean(x.id))
      : [];
  }

  function mergeGlossary(baseItems = DEFAULT_GLOSSARY, overrides = []) {
    const map = new Map();
    for (const item of baseItems || []) {
      const norm = normalizeGlossaryEntry(item);
      if (norm.id && !norm.deleted) map.set(norm.id, norm);
    }
    for (const ov of overrides || []) {
      const norm = normalizeGlossaryEntry(ov, map.get(ov?.id) || null);
      if (!norm.id) continue;
      if (norm.deleted) map.delete(norm.id);
      else map.set(norm.id, norm);
    }
    return Array.from(map.values());
  }

  function upsertGlossaryOverride(overrides = [], entry) {
    const list = Array.isArray(overrides) ? overrides.map((x) => cloneEntry(x)) : [];
    const norm = normalizeGlossaryEntry(entry, list.find((x) => x?.id === entry?.id) || null);
    if (!norm.id) return { ok: false, error: "id は必須です。", overrides: list };
    const idx = list.findIndex((x) => String(x?.id) === norm.id);
    if (idx >= 0) list[idx] = norm;
    else list.push(norm);
    return { ok: true, overrides: list, entry: norm };
  }

  function findGlossaryMatch(glossaryItems, text) {
    const src = String(text || "").toLowerCase();
    if (!src) return null;
    let best = null;
    let bestScore = 0;
    for (const g of glossaryItems || DEFAULT_GLOSSARY) {
      if (!g || g.deleted) continue;
      let score = 0;
      const termLower = String(g.term || "").toLowerCase();
      if (termLower && src.includes(termLower)) score = Math.max(score, termLower.length + 10);
      for (const alias of g.aliases || []) {
        const a = String(alias || "").trim().toLowerCase();
        if (a.length >= 2 && src.includes(a)) score = Math.max(score, a.length + 4);
      }
      if (score > bestScore) { bestScore = score; best = g; }
    }
    return best;
  }

  function findGlossaryMatches(glossaryItems, text) {
    const src = String(text || "").toLowerCase();
    if (!src) return [];
    const out = [];
    for (const g of glossaryItems || DEFAULT_GLOSSARY) {
      if (!g || g.deleted) continue;
      const candidates = [g.term, ...(g.aliases || [])];
      const hit = candidates.some((alias) => {
        const a = String(alias || "").trim().toLowerCase();
        return a.length >= 2 && src.includes(a);
      });
      if (hit) out.push(g);
    }
    return out;
  }

  return {
    DEFAULT_GLOSSARY,
    normalizeGlossaryEntry,
    validateGlossaryEntry,
    extractGlossaryOverrides,
    mergeGlossary,
    upsertGlossaryOverride,
    findGlossaryMatch,
    findGlossaryMatches,
  };
})();

export const CoreMod = (() => {
  const POLARITIES = Object.freeze(["PLUS", "MINUS", "BOTH"]);
  const LEVELS = Object.freeze(["INFO", "WARN", "ALERT"]);
  const WEEK_ZONES = Object.freeze(["W1_OPEN_NFP", "W2_SQ_CPI", "W3_CENTRAL", "W4_CLOSE_DIV"]);
  const PATCH_OPS = Object.freeze(["ADD", "MODIFY", "DISABLE"]);
  const LAYERS = Object.freeze(["L1", "L2", "L3"]);
  const LEVEL_RANK = Object.freeze({ INFO: 1, WARN: 2, ALERT: 3 });
  const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  const PROTECTED_FIELDS = new Set(["id", "source_layer"]);

  function deepClone(v) {
    if (typeof structuredClone === "function") {
      try { return structuredClone(v); } catch {}
    }
    return JSON.parse(JSON.stringify(v));
  }

  function maxLevel(levels) {
    let best = null;
    for (const lv of levels || []) {
      if (!LEVEL_RANK[lv]) continue;
      if (!best || LEVEL_RANK[lv] > LEVEL_RANK[best]) best = lv;
    }
    return best;
  }

  function parseIsoDateUtc(dateStr) {
    if (!DATE_RE.test(dateStr || "")) return null;
    const [y, m, d] = dateStr.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
    return dt;
  }

  function formatIsoDateUtc(dt) {
    return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
  }

  function addDaysIso(dateStr, offsetDays) {
    const dt = parseIsoDateUtc(dateStr);
    if (!dt) return null;
    dt.setUTCDate(dt.getUTCDate() + Number(offsetDays || 0));
    return formatIsoDateUtc(dt);
  }

  function getWeekKeyMonday(dateStr) {
    const dt = parseIsoDateUtc(dateStr);
    if (!dt) return null;
    const dow = dt.getUTCDay();
    dt.setUTCDate(dt.getUTCDate() + (dow === 0 ? -6 : 1 - dow));
    return formatIsoDateUtc(dt);
  }

  function isExpired(item, asOfDate) {
    if (!item?.expires_on || !asOfDate) return false;
    if (!DATE_RE.test(item.expires_on) || !DATE_RE.test(asOfDate)) return false;
    return item.expires_on < asOfDate;
  }

  function normalizeWindow(win) {
    if (!Array.isArray(win) || win.length !== 2) return [0, 0];
    const a = Number(win[0]), b = Number(win[1]);
    if (!Number.isFinite(a) || !Number.isFinite(b)) return [0, 0];
    return a <= b ? [a, b] : [b, a];
  }

  function isDateInWindow(targetDate, anchorDate, win) {
    const [s, e] = normalizeWindow(win);
    const startDate = addDaysIso(anchorDate, s);
    const endDate = addDaysIso(anchorDate, e);
    if (!startDate || !endDate) return targetDate === anchorDate;
    return targetDate >= startDate && targetDate <= endDate;
  }

  function sanitizeModifyData(data) {
    const src = deepClone(data || {});
    for (const k of PROTECTED_FIELDS) delete src[k];
    return src;
  }

  function collectDisabledIds(state) {
    const disabled = new Set(Array.isArray(state?.disabled_ids) ? state.disabled_ids : []);
    for (const key of ["l1_base", "l2_calendar", "l3_overlays"]) {
      for (const item of state?.[key] || []) {
        if (item?.disabled && item?.id) disabled.add(item.id);
      }
    }
    return disabled;
  }

  function indexStateItems(state) {
    const map = new Map();
    for (const [layer, list] of [["L1", state?.l1_base || []], ["L2", state?.l2_calendar || []], ["L3", state?.l3_overlays || []]]) {
      for (const item of list) {
        if (item?.id) map.set(item.id, { layer, item });
      }
    }
    return map;
  }

  function validateState(state) {
    const errors = [];
    if (!state || typeof state !== "object") return { ok: false, errors: ["state must be an object"] };
    if (state.mode !== "alert_only") errors.push("mode must be 'alert_only'");
    for (const key of ["l1_base", "l2_calendar", "l3_overlays"]) {
      if (!Array.isArray(state[key])) errors.push(`${key} must be an array`);
    }
    if (state.disabled_ids !== undefined && !Array.isArray(state.disabled_ids)) errors.push("disabled_ids must be an array");
    if (state.glossary_overrides !== undefined) {
      if (!Array.isArray(state.glossary_overrides)) {
        errors.push("glossary_overrides must be an array");
      } else {
        state.glossary_overrides.forEach((ov, idx) => {
          if (!ov || typeof ov !== "object") {
            errors.push(`glossary_overrides[${idx}]: must be an object`);
            return;
          }
          if (!ov.id || typeof ov.id !== "string" || !ov.id.trim()) errors.push(`glossary_overrides[${idx}]: missing id`);
          if (!ov.deleted && (!ov.term || typeof ov.term !== "string" || !ov.term.trim())) {
            errors.push(`glossary_overrides[${idx}]: term required when not deleted`);
          }
        });
      }
    }

    const seen = new Set();
    for (const key of ["l1_base", "l2_calendar", "l3_overlays"]) {
      for (const item of state[key] || []) {
        if (!item?.id) errors.push(`${key}: missing id`);
        else if (seen.has(item.id)) errors.push(`duplicate id: ${item.id}`);
        else seen.add(item.id);
        if (item?.polarity && !POLARITIES.includes(item.polarity)) errors.push(`${item.id}: invalid polarity ${item.polarity}`);
        if (item?.level && !LEVELS.includes(item.level)) errors.push(`${item.id}: invalid level ${item.level}`);
        if (item?.week_zone && !WEEK_ZONES.includes(item.week_zone)) errors.push(`${item.id}: invalid week_zone ${item.week_zone}`);
        if (item?.date && !parseIsoDateUtc(item.date)) errors.push(`${item.id}: invalid date ${item.date}`);
        if (item?.expires_on && !parseIsoDateUtc(item.expires_on)) errors.push(`${item.id}: invalid expires_on ${item.expires_on}`);
      }
    }
    return { ok: errors.length === 0, errors };
  }

  function validatePatch(patch, state) {
    const errors = [];
    const warnings = [];
    if (!patch || typeof patch !== "object") return { ok: false, errors: ["patch must be an object"], warnings };
    if (!Array.isArray(patch.operations) || patch.operations.length === 0) {
      return { ok: false, errors: ["operations must be a non-empty array"], warnings };
    }
    const index = indexStateItems(state);
    patch.operations.forEach((opItem, idx) => {
      const { op, layer, target_id, data, reason } = opItem || {};
      if (!PATCH_OPS.includes(op)) errors.push(`op[${idx}]: invalid op ${op}`);
      if (!LAYERS.includes(layer)) errors.push(`op[${idx}]: invalid layer ${layer}`);
      if (!reason || typeof reason !== "string" || !reason.trim()) errors.push(`op[${idx}]: reason required`);
      if (op === "MODIFY" || op === "DISABLE") {
        if (!target_id) errors.push(`op[${idx}]: target_id required for ${op}`);
        else if (!index.has(target_id)) warnings.push(`op[${idx}]: target_id not found (${target_id})`);
        else if (index.get(target_id).layer !== layer) {
          warnings.push(`op[${idx}]: layer mismatch for ${target_id} (actual ${index.get(target_id).layer})`);
        }
      }
      if (op === "ADD") {
        if (!data?.id) errors.push(`op[${idx}]: ADD requires data.id`);
        else if (index.has(data.id)) errors.push(`op[${idx}]: duplicate id ${data.id}`);
        if (layer === "L3" && (!data?.expires_on || !parseIsoDateUtc(data.expires_on))) {
          errors.push(`op[${idx}]: L3 ADD requires valid expires_on (YYYY-MM-DD)`);
        }
      }
      const cand = data || {};
      if (cand.polarity && !POLARITIES.includes(cand.polarity)) errors.push(`op[${idx}]: invalid polarity ${cand.polarity}`);
      if (cand.level && !LEVELS.includes(cand.level)) errors.push(`op[${idx}]: invalid level ${cand.level}`);
      if (cand.week_zone && !WEEK_ZONES.includes(cand.week_zone)) errors.push(`op[${idx}]: invalid week_zone ${cand.week_zone}`);
      if (cand.date && !parseIsoDateUtc(cand.date)) errors.push(`op[${idx}]: invalid date ${cand.date}`);
      if (cand.expires_on && !parseIsoDateUtc(cand.expires_on)) errors.push(`op[${idx}]: invalid expires_on ${cand.expires_on}`);
    });
    return { ok: errors.length === 0, errors, warnings };
  }

  function layerArrayKey(layer) {
    return layer === "L1" ? "l1_base" : layer === "L2" ? "l2_calendar" : "l3_overlays";
  }

  function applyPatch(state, patch, selectedIndices = null) {
    const next = deepClone(state);
    next.disabled_ids = Array.isArray(next.disabled_ids) ? next.disabled_ids : [];
    const disabledSet = new Set(next.disabled_ids);
    const selected = selectedIndices ? new Set(selectedIndices) : null;
    (patch?.operations || []).forEach((opItem, idx) => {
      if (selected && !selected.has(idx)) return;
      const { op, layer, target_id, data, reason } = opItem;
      const list = next[layerArrayKey(layer)];
      if (op === "ADD") {
        const added = deepClone(data || {});
        delete added.disabled;
        list.push(added);
        return;
      }
      const target = list.find((item) => item.id === target_id);
      if (!target) return;
      if (op === "DISABLE") {
        disabledSet.add(target_id);
        target.disabled = true;
        target.disabled_reason = reason || "";
      } else if (op === "MODIFY") {
        Object.assign(target, sanitizeModifyData(data));
      }
    });
    next.disabled_ids = [...disabledSet];
    next.meta = { ...(next.meta || {}), ...(patch?.patch_version ? { last_patch_version: patch.patch_version } : {}), updated_at: new Date().toISOString() };
    return next;
  }

  function defaultZoneByDay(day) {
    if (day <= 7) return "W1_OPEN_NFP";
    if (day <= 14) return "W2_SQ_CPI";
    if (day <= 21) return "W3_CENTRAL";
    return "W4_CLOSE_DIV";
  }

  function buildMonthView(state, year, month, options = {}) {
    const asOfDate = options.asOfDate || null;
    const includeExpired = Boolean(options.includeExpired);
    const daysInMonth = new Date(year, month, 0).getDate();
    const disabledIds = collectDisabledIds(state);

    const activeL1 = (state.l1_base || []).filter((x) => !disabledIds.has(x.id));
    const activeL2 = (state.l2_calendar || []).filter((x) => !disabledIds.has(x.id));
    const activeL3 = (state.l3_overlays || []).filter((x) => {
      if (x.action === "DISABLE" || disabledIds.has(x.id)) return false;
      if (!includeExpired && isExpired(x, asOfDate)) return false;
      return true;
    });

    const weekZoneByKey = new Map();
    for (const ev of [...activeL2, ...activeL3]) {
      if (!ev.date || !ev.week_zone) continue;
      const wk = getWeekKeyMonday(ev.date);
      if (wk && !weekZoneByKey.has(wk)) weekZoneByKey.set(wk, ev.week_zone);
    }

    const days = [];
    const warnings = [];
    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${year}-${String(month).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      const dow = new Date(year, month - 1, d).getDay();
      const wk = getWeekKeyMonday(dateStr);
      const weekZone = weekZoneByKey.get(wk) || defaultZoneByDay(d);
      const items = [];

      for (const ev of activeL1) {
        if (ev.month === month && ev.week_zone === weekZone) items.push({ ...deepClone(ev), source_layer: "L1", date: dateStr, is_window_hit: false });
      }
      for (const ev of activeL2) {
        if (!ev.date) continue;
        if (ev.date === dateStr) items.push({ ...deepClone(ev), source_layer: "L2", is_window_hit: false });
        else if (ev.window && isDateInWindow(dateStr, ev.date, ev.window)) items.push({ ...deepClone(ev), source_layer: "L2", anchor_date: ev.date, date: dateStr, is_window_hit: true });
      }
      for (const ev of activeL3) {
        if (ev.date) {
          if (ev.date === dateStr) items.push({ ...deepClone(ev), source_layer: "L3", is_window_hit: false });
          else if (ev.window && isDateInWindow(dateStr, ev.date, ev.window)) items.push({ ...deepClone(ev), source_layer: "L3", anchor_date: ev.date, date: dateStr, is_window_hit: true });
        } else if (ev.month === month && ev.week_zone === weekZone) {
          items.push({ ...deepClone(ev), source_layer: "L3", date: dateStr, is_window_hit: false });
        }
      }

      days.push({ date: dateStr, day: d, dow, week_key: wk, week_zone: weekZone, max_level: maxLevel(items.map((i) => i.level)), polarities: [...new Set(items.map((i) => i.polarity).filter(Boolean))], items, is_today: asOfDate === dateStr });
    }
    if (asOfDate) {
      const expiredCount = (state.l3_overlays || []).filter((x) => x.action !== "DISABLE" && isExpired(x, asOfDate)).length;
      if (expiredCount > 0) warnings.push(`expired L3 overlays excluded: ${expiredCount}`);
    }
    return { year, month, days, warnings };
  }

  return { POLARITIES, LEVELS, WEEK_ZONES, PATCH_OPS, LAYERS, deepClone, maxLevel, indexStateItems, validateState, validatePatch, applyPatch, buildMonthView };
})();

export const PatchIOMod = (() => {
  function extractAndParsePatch(rawText) {
    if (typeof rawText !== "string" || !rawText.trim()) return { ok: false, patch: null, error: "empty input" };
    const fenced = rawText.match(/```(?:json)?\s*([\s\S]*?)```/i);
    let candidate = fenced ? fenced[1].trim() : rawText.trim();
    if (!candidate.startsWith("{")) {
      const start = candidate.indexOf("{"), end = candidate.lastIndexOf("}");
      if (start === -1 || end === -1 || end <= start) return { ok: false, patch: null, error: "JSON object not found" };
      candidate = candidate.slice(start, end + 1);
    }
    try { return { ok: true, patch: JSON.parse(candidate), error: null }; }
    catch (e) { return { ok: false, patch: null, error: `JSON parse error: ${e.message}` }; }
  }

  function buildDiffPreview(state, patch) {
    const validation = CoreMod.validatePatch(patch, state);
    const index = CoreMod.indexStateItems(state);
    const rows = (patch?.operations || []).map((opItem, idx) => {
      const op = opItem?.op, layer = opItem?.layer;
      const targetId = opItem?.target_id || opItem?.data?.id || "-";
      const requiresL1Confirm = layer === "L1" && op !== "ADD";
      let targetExists = true, layerMismatch = false, willSkip = false, skipReason = "";
      if (op === "MODIFY" || op === "DISABLE") {
        const hit = opItem?.target_id ? index.get(opItem.target_id) : null;
        targetExists = Boolean(hit);
        layerMismatch = Boolean(hit && hit.layer !== layer);
        if (!targetExists) { willSkip = true; skipReason = "target_id not found"; }
      } else if (op === "ADD" && opItem?.data?.id && index.has(opItem.data.id)) {
        willSkip = true; skipReason = "duplicate id";
      }
      return { index: idx, op, layer, target_id: targetId, reason: opItem?.reason || "", target_exists: targetExists, layer_mismatch: layerMismatch, requires_l1_confirm: requiresL1Confirm, will_skip: willSkip, skip_reason: skipReason, summary_data: opItem?.data || {} };
    });
    return { validation, rows };
  }

  return { extractAndParsePatch, buildDiffPreview };
})();

export const StorageMod = (() => {
  const STORAGE_KEYS = Object.freeze({
    STATE: "calendar_anomaly.state.v2",
    SNAPSHOTS: "calendar_anomaly.snapshots.v2",
    META: "calendar_anomaly.meta.v2",
  });
  const MAX_SNAPSHOTS = 10;

  function nowIso() { return new Date().toISOString(); }
  function makeSnapshotId() { return `snap-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`; }
  function readJsonSafe(storage, key, fallback) {
    const raw = storage.getItem(key);
    if (!raw) return { ok: true, value: fallback, missing: true };
    try { return { ok: true, value: JSON.parse(raw), missing: false }; }
    catch (err) { return { ok: false, error: `JSON parse failed for ${key}: ${err?.message || err}` }; }
  }
  function writeJsonSafe(storage, key, value) {
    try { storage.setItem(key, JSON.stringify(value)); return { ok: true }; }
    catch (err) { return { ok: false, error: `storage write failed for ${key}: ${err?.message || err}` }; }
  }

  function createStorageClient(options = {}) {
    const storage = options.storage || globalThis.localStorage;
    const maxSnapshots = Math.max(1, Number(options.maxSnapshots) || MAX_SNAPSHOTS);
    const validateStateFn = options.validateState || null;

    function runValidator(st) {
      if (typeof validateStateFn !== "function") return { ok: true, errors: [] };
      const r = validateStateFn(st);
      return { ok: Boolean(r?.ok), errors: r?.errors || [] };
    }

    function loadState() {
      const res = readJsonSafe(storage, STORAGE_KEYS.STATE, null);
      if (!res.ok) return { ok: false, state: null, error: res.error };
      if (res.missing || !res.value) return { ok: true, state: null, missing: true };
      const v = runValidator(res.value);
      if (!v.ok) return { ok: false, state: null, error: `stored state invalid: ${v.errors.join(", ")}` };
      return { ok: true, state: CoreMod.deepClone(res.value), missing: false };
    }

    function saveState(nextState, metaExtra = {}) {
      const v = runValidator(nextState);
      if (!v.ok) return { ok: false, error: `state validation failed: ${v.errors.join(", ")}` };
      const cloned = CoreMod.deepClone(nextState);
      const savedAt = nowIso();
      cloned.meta = { ...(cloned.meta || {}), updated_at: savedAt };
      const w1 = writeJsonSafe(storage, STORAGE_KEYS.STATE, cloned);
      if (!w1.ok) return w1;
      const w2 = writeJsonSafe(storage, STORAGE_KEYS.META, { saved_at: savedAt, ...metaExtra });
      if (!w2.ok) return w2;
      return { ok: true, state: cloned, saved_at: savedAt };
    }

    function listSnapshots() {
      const res = readJsonSafe(storage, STORAGE_KEYS.SNAPSHOTS, []);
      return res.ok ? { ok: true, snapshots: CoreMod.deepClone(Array.isArray(res.value) ? res.value : []) } : { ok: false, snapshots: [], error: res.error };
    }

    function saveSnapshot(state, label = "manual", extra = {}) {
      const cur = listSnapshots();
      if (!cur.ok) return cur;
      const snap = { id: makeSnapshotId(), created_at: nowIso(), label, patch_version: extra.patch_version || null, reason: extra.reason || "", state: CoreMod.deepClone(state) };
      const next = [snap, ...cur.snapshots].slice(0, maxSnapshots);
      const w = writeJsonSafe(storage, STORAGE_KEYS.SNAPSHOTS, next);
      return w.ok ? { ok: true, snapshot: snap } : w;
    }

    function commitStateWithSnapshot(currentState, nextState, opts = {}) {
      const snap = saveSnapshot(currentState, opts.label || "pre_patch", opts);
      if (!snap.ok) return snap;
      const saved = saveState(nextState, { last_snapshot_id: snap.snapshot.id });
      return saved.ok ? { ok: true, state: saved.state, snapshot: snap.snapshot } : saved;
    }

    function rollbackToSnapshot(snapshotId, fallback = null) {
      const list = listSnapshots();
      if (!list.ok) return list;
      const target = list.snapshots.find((s) => s.id === snapshotId);
      if (!target?.state) return { ok: false, error: `snapshot not found: ${snapshotId}` };
      const cur = loadState();
      const curState = cur.ok && cur.state ? cur.state : fallback;
      if (curState) saveSnapshot(curState, "pre_rollback", { reason: `rollback to ${snapshotId}` });
      const saved = saveState(target.state, { restored_from_snapshot_id: target.id });
      return saved.ok ? { ok: true, state: saved.state, restored_snapshot: target } : saved;
    }

    function exportStateJson(opts = {}) {
      const loaded = loadState();
      if (!loaded.ok) return loaded;
      const payload = { exported_at: nowIso(), state: loaded.state };
      if (opts.includeSnapshots) payload.snapshots = listSnapshots().snapshots || [];
      return { ok: true, json: JSON.stringify(payload, null, 2), payload };
    }

    function importStateJson(rawJson, opts = {}) {
      let parsed;
      try { parsed = typeof rawJson === "string" ? JSON.parse(rawJson) : rawJson; }
      catch (err) { return { ok: false, error: `invalid JSON: ${err?.message || err}` }; }
      const candidate = parsed?.state && typeof parsed.state === "object" ? parsed.state : parsed;
      const v = runValidator(candidate);
      if (!v.ok) return { ok: false, error: `imported state invalid: ${v.errors.join(", ")}` };
      const cur = loadState();
      if (cur.ok && cur.state) saveSnapshot(cur.state, "pre_import", { reason: "JSON backup import" });
      const saved = saveState(candidate, { last_action: "import_json" });
      let importedSnapshots = 0;
      if (opts.restoreSnapshots && Array.isArray(parsed?.snapshots)) {
        const valid = parsed.snapshots.filter((s) => s?.state && runValidator(s.state).ok).slice(0, maxSnapshots);
        writeJsonSafe(storage, STORAGE_KEYS.SNAPSHOTS, CoreMod.deepClone(valid));
        importedSnapshots = valid.length;
      }
      return saved.ok ? { ok: true, state: saved.state, imported_snapshots: importedSnapshots } : saved;
    }

    function clearAll(opts = {}) {
      storage.removeItem(STORAGE_KEYS.STATE);
      storage.removeItem(STORAGE_KEYS.META);
      if (opts.includeSnapshots) storage.removeItem(STORAGE_KEYS.SNAPSHOTS);
      return { ok: true };
    }

    return { maxSnapshots, loadState, saveState, listSnapshots, saveSnapshot, commitStateWithSnapshot, rollbackToSnapshot, exportStateJson, importStateJson, clearAll };
  }

  return { STORAGE_KEYS, MAX_SNAPSHOTS, createStorageClient };
})();
