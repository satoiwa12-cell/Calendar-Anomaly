// ============================================================================
// ui.js - View Layer & Bootstrap Entrypoint
// ============================================================================
import { GlossaryMod, CoreMod, PatchIOMod, StorageMod } from "./engine.js";
import { createSeedState, migrateLoadedState } from "./seed-2027.js";

export const UIMod = (() => {
  function escapeHtml(v) {
    return String(v ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
  }
  function levelBadgeClass(level) {
    const k = String(level || "").toUpperCase();
    return k === "ALERT" ? "badge badge-alert" : k === "WARN" ? "badge badge-warn" : "badge badge-info";
  }
  function levelRank(level) {
    const k = String(level || "").toUpperCase();
    return k === "ALERT" ? 3 : k === "WARN" ? 2 : k === "INFO" ? 1 : 0;
  }
  function eventLabel(item) {
    if (item?.title) return String(item.title);
    if (Array.isArray(item?.tags) && item.tags[0]) return String(item.tags[0]);
    return String(item?.id || "");
  }
  function eventDetailLine(item) {
    const layer = item?.source_layer ? `[${item.source_layer}] ` : "";
    const win = item?.is_window_hit && item?.anchor_date ? ` (WIN←${item.anchor_date.slice(5)})` : "";
    return `${layer}${eventLabel(item)}${win}`;
  }

  function defaultStyles() {
    return `
      .ca-app{--bg-canvas:#0b101b;--bg-surface:#121a2a;--bg-elevated:#182235;--bg-muted:#0f1624;--border-subtle:#24324a;--border-strong:#3b4f72;--text-primary:#f1f5f9;--text-secondary:#94a3b8;--accent:#38bdf8;--alert-fg:#fda4af;--alert-bg:rgba(244,63,94,.16);--alert-border:#fb7185;--warn-fg:#fde68a;--warn-bg:rgba(245,158,11,.16);--warn-border:#fbbf24;--info-fg:#93c5fd;--info-bg:rgba(59,130,246,.16);--win-fg:#86efac;--win-bg:rgba(34,197,94,.16);--win-border:#4ade80;font-family:"Inter","Noto Sans JP",system-ui,sans-serif;color:var(--text-primary);background:radial-gradient(circle at top,#152036 0%,var(--bg-canvas) 58%);max-width:960px;margin:0 auto;padding:12px;line-height:1.45;font-variant-numeric:tabular-nums;border-radius:16px}
      .ca-card{background:linear-gradient(180deg,var(--bg-surface) 0%,var(--bg-muted) 100%);border:1px solid var(--border-subtle);border-radius:14px;padding:14px;margin-bottom:12px;box-shadow:0 10px 24px rgba(0,0,0,.28)}
      .ca-sticky-detail{position:sticky;top:8px;z-index:25;background:linear-gradient(180deg,rgba(24,34,53,.98) 0%,rgba(15,22,36,.98) 100%);border-color:var(--border-strong)}
      .ca-sticky-hdr{display:flex;justify-content:space-between;align-items:center;gap:8px;cursor:pointer}
      .ca-sticky-summary{display:flex;flex-wrap:wrap;align-items:center;gap:6px;min-width:0}
      .ca-sticky-body{margin-top:10px;padding-top:8px;border-top:1px solid var(--border-subtle);max-height:42dvh;overflow-y:auto}
      .ca-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
      .ca-tabs{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;margin-bottom:10px}
      @media (min-width:640px){.ca-tabs{grid-template-columns:repeat(4,minmax(0,1fr))}}
      .ca-tab{border:1px solid var(--border-subtle);background:var(--bg-muted);color:var(--text-secondary);border-radius:10px;padding:9px 8px;font-size:12px;font-weight:800;cursor:pointer}
      .ca-tab.is-active{background:var(--bg-elevated);color:var(--text-primary);border-color:var(--accent);box-shadow:inset 0 -2px 0 var(--accent)}
      .ca-title{font-size:17px;font-weight:800;margin:0 0 10px;display:flex;align-items:center;gap:8px}
      .ca-title::before{content:"";width:4px;height:18px;border-radius:999px;background:linear-gradient(180deg,var(--accent),#818cf8)}
      .ca-sub{font-size:12px;color:var(--text-secondary)}
      .ca-btn{border:1px solid var(--border-strong);background:var(--bg-elevated);color:var(--text-primary);border-radius:9px;padding:8px 12px;font-size:12px;font-weight:700;cursor:pointer}
      .ca-btn-primary{background:linear-gradient(135deg,#0284c7,#2563eb);border-color:#38bdf8;color:#fff}
      .ca-btn-danger{background:rgba(190,18,60,.25);border-color:var(--alert-border);color:var(--alert-fg)}
      .ca-app input[type="date"],.ca-app input[type="search"],.ca-app input[type="text"],.ca-app select{background:var(--bg-canvas);color:var(--text-primary);border:1px solid var(--border-strong);border-radius:8px;padding:6px 9px;font-size:12px}
      .ca-warn,.ca-err,.ca-ok{border-radius:10px;padding:9px 12px;font-size:12px;margin-bottom:10px;border-left:4px solid}
      .ca-warn{background:var(--warn-bg);border-color:var(--warn-border);color:var(--warn-fg)}
      .ca-err{background:var(--alert-bg);border-color:var(--alert-border);color:var(--alert-fg)}
      .ca-ok{background:var(--win-bg);border-color:var(--win-border);color:var(--win-fg)}
      .ca-year-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
      @media (min-width:640px){.ca-year-grid{grid-template-columns:repeat(3,minmax(0,1fr))}}
      @media (min-width:860px){.ca-year-grid{grid-template-columns:repeat(4,minmax(0,1fr))}}
      .ca-month-card{border:1px solid var(--border-subtle);background:var(--bg-elevated);color:var(--text-primary);border-radius:12px;padding:10px;text-align:left;cursor:pointer;display:flex;flex-direction:column;gap:6px}
      .ca-month-card.has-alert{border-left:4px solid var(--alert-border)}
      .ca-month-card.has-warn:not(.has-alert){border-left:4px solid var(--warn-border)}
      .ca-month-top{display:flex;justify-content:space-between;align-items:center;font-weight:800;font-size:13px}
      .ca-month-ev{font-size:11px;color:var(--text-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .ca-week{border:1px solid var(--border-subtle);border-left:4px solid var(--accent);border-radius:12px;margin-bottom:10px;overflow:hidden;background:rgba(11,16,27,.55)}
      .ca-week-hdr{display:flex;justify-content:space-between;align-items:center;gap:8px;background:rgba(30,41,59,.72);padding:8px 12px;font-size:12px;font-weight:700;border-bottom:1px solid var(--border-subtle)}
      .ca-days{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px;padding:9px}
      @media (min-width:640px){.ca-days{grid-template-columns:repeat(4,minmax(0,1fr))}}
      .ca-day{border:1px solid var(--border-subtle);border-radius:10px;padding:8px;text-align:left;background:var(--bg-elevated);color:var(--text-primary);cursor:pointer;min-height:86px;display:flex;flex-direction:column;justify-content:space-between;gap:4px}
      .ca-day[data-count="0"]{opacity:.62;background:rgba(15,22,36,.65)}
      .ca-day.is-today{border-color:var(--accent);box-shadow:inset 0 0 0 1px rgba(56,189,248,.45)}
      .ca-day.is-selected{outline:2px solid #f8fafc;outline-offset:1px;border-color:#fff;opacity:1}
      .ca-day.has-alert{border-left:4px solid var(--alert-border);background:linear-gradient(180deg,rgba(244,63,94,.16),var(--bg-elevated));opacity:1}
      .ca-day.has-warn:not(.has-alert){border-left:4px solid var(--warn-border);background:linear-gradient(180deg,rgba(245,158,11,.14),var(--bg-elevated));opacity:1}
      .ca-day.has-window{box-shadow:0 0 0 1px rgba(74,222,128,.6);opacity:1}
      .ca-day-top{display:flex;justify-content:space-between;align-items:center;font-size:12px;font-weight:800}
      .ca-day-ev-list{display:flex;flex-direction:column;gap:4px}
      .ca-day-ev{font-size:10px;line-height:1.35;color:var(--text-primary);background:rgba(15,23,42,.62);border-radius:6px;padding:4px 6px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere}
      .badge{display:inline-block;font-size:10px;font-weight:800;padding:2px 6px;border-radius:999px;margin:1px 3px 1px 0}
      .badge-alert{background:var(--alert-bg);color:var(--alert-fg);border:1px solid rgba(251,113,133,.45)}
      .badge-warn{background:var(--warn-bg);color:var(--warn-fg);border:1px solid rgba(251,191,36,.45)}
      .badge-info{background:var(--info-bg);color:var(--info-fg);border:1px solid rgba(96,165,250,.4)}
      .badge-win{background:var(--win-bg);color:var(--win-fg);border:1px solid rgba(74,222,128,.5)}
      .ca-tags{display:flex;flex-wrap:wrap;gap:4px;margin-top:5px}
      .ca-tag{font-size:10px;padding:1px 6px;border-radius:999px;border:1px solid var(--border-subtle);color:var(--text-secondary);background:var(--bg-muted)}
      .ca-tag-link{cursor:pointer;border-color:rgba(56,189,248,.45);color:var(--accent)}
      .ca-ev-row{display:flex;justify-content:space-between;align-items:flex-start;gap:8px;padding:8px 0;border-bottom:1px solid var(--border-subtle);font-size:12px}
      .ca-ev-jump{border:1px solid var(--border-subtle);background:transparent;color:inherit;width:100%;text-align:left;padding:8px 0;cursor:pointer}
      .ca-glossary-item{border:1px solid var(--border-subtle);background:var(--bg-elevated);border-radius:12px;padding:12px;margin-bottom:8px}
      .ca-glossary-item.is-highlighted{border-color:var(--accent);box-shadow:0 0 0 1px rgba(56,189,248,.45)}
      .ca-textarea{width:100%;min-height:92px;box-sizing:border-box;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px;padding:10px;color:var(--text-primary);background:var(--bg-canvas);border:1px solid var(--border-strong);border-radius:10px}
      .ca-table{width:100%;border-collapse:collapse;font-size:12px}
      .ca-table th,.ca-table td{border-bottom:1px solid var(--border-subtle);padding:7px 6px;text-align:left}
      .ca-snap-item{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:9px 0;border-bottom:1px solid var(--border-subtle);font-size:12px}
    `;
  }

  function createCalendarUI(container, deps) {
    const { buildMonthView, validatePatch, applyPatch, extractAndParsePatch, buildDiffPreview, storage, initialState, onStateChange, glossary = {} } = deps;
    const DEFAULT_GLOSSARY = glossary.DEFAULT_GLOSSARY || GlossaryMod.DEFAULT_GLOSSARY;
    const mergeGlossary = glossary.mergeGlossary || GlossaryMod.mergeGlossary;
    const extractGlossaryOverrides = glossary.extractGlossaryOverrides || GlossaryMod.extractGlossaryOverrides;
    const findGlossaryMatch = glossary.findGlossaryMatch || GlossaryMod.findGlossaryMatch;

    let state = CoreMod.deepClone(initialState);
    let activeTab = "summary";
    let year = Number(state?.meta?.active_year) || 2027;
    let month = new Date().getMonth() + 1;
    let asOfDate = "2027-01-01";
    let includeExpired = false;
    let selectedDate = null;
    let dailyDetailCollapsed = true;
    let showMonthEvents = true;
    let glossaryQuery = "";
    let glossaryFocusId = null;
    let patchRaw = "";
    let dryRunResult = null;
    let confirmL1 = false;
    let statusBanner = null;
    let jsonTransferText = "";

    if (typeof document !== "undefined" && !document.getElementById("ca-ui-styles")) {
      const style = document.createElement("style");
      style.id = "ca-ui-styles";
      style.textContent = defaultStyles();
      document.head.appendChild(style);
    }

    function setStatus(type, message) { statusBanner = { type, message }; }

    function resolveItemGlossaryMatch(glossaryList, item) {
      const tags = Array.isArray(item?.tags) ? item.tags.map((t) => String(t).toLowerCase()) : [];
      const rules = [
        { id: "sq", keys: ["sq", "major_sq"] },
        { id: "fomc", keys: ["fomc"] },
        { id: "boj", keys: ["boj"] },
        { id: "cpi", keys: ["cpi"] },
        { id: "nfp", keys: ["nfp"] },
        { id: "ism", keys: ["ism"] },
        { id: "ex_div", keys: ["dividend", "rights"] },
      ];
      for (const r of rules) {
        if (tags.some((t) => r.keys.some((k) => t.includes(k)))) {
          const found = glossaryList.find((g) => g.id === r.id);
          if (found) return found;
        }
      }
      return findGlossaryMatch(glossaryList, [item?.id, item?.title, item?.note, ...(item?.tags || [])].join(" "));
    }

    function groupDaysByWeek(days) {
      const map = new Map();
      for (const d of days) {
        const k = d.week_key || d.date;
        if (!map.has(k)) map.set(k, { week_key: k, week_zone: d.week_zone || "-", days: [] });
        map.get(k).days.push(d);
      }
      return Array.from(map.values());
    }

    function collectMonthEventIndex(days) {
      const map = new Map();
      for (const d of days || []) {
        for (const it of d.items || []) {
          const key = `${it.source_layer || ""}:${it.id}`;
          if (!map.has(key)) map.set(key, { key, item: it, dates: [d.date] });
          else if (!map.get(key).dates.includes(d.date)) map.get(key).dates.push(d.date);
        }
      }
      return Array.from(map.values()).sort((a, b) => levelRank(b.item.level) - levelRank(a.item.level) || String(a.dates[0]).localeCompare(String(b.dates[0])));
    }

    function renderStickyDailyDetailCard(dayObj, glossaryList) {
      if (!dayObj) return "";
      const items = dayObj.items || [];
      const topLevel = CoreMod.maxLevel(items.map((i) => i.level));
      const bodyRowsHtml = items.length === 0
        ? '<div class="ca-sub">該当イベントなし</div>'
        : items.map((it) => {
          const g = resolveItemGlossaryMatch(glossaryList, it);
          return `<div class="ca-ev-row"><div><span class="${levelBadgeClass(it.level)}">${escapeHtml(it.level)}</span>${it.is_window_hit ? '<span class="badge badge-win">WINDOW</span>' : ""}<strong>${escapeHtml(eventLabel(it))}</strong><div style="margin-top:4px;">${escapeHtml(it.note || it.reason || "")}</div><div class="ca-tags">${(it.tags || []).map((t) => `<span class="ca-tag">#${escapeHtml(t)}</span>`).join("")}${g ? `<button type="button" class="ca-tag ca-tag-link" data-glossary-id="${escapeHtml(g.id)}">定義: ${escapeHtml(g.term)}</button>` : ""}</div></div><span class="ca-sub">${escapeHtml(it.source_layer || "")}</span></div>`;
        }).join("");
      return `<div class="ca-card ca-sticky-detail" id="ca-daily-detail-card"><div class="ca-sticky-hdr" id="ca-daily-detail-toggle"><div class="ca-sticky-summary"><strong>日次詳細: ${escapeHtml(dayObj.date)}</strong><span class="ca-sub">(${escapeHtml(dayObj.week_zone || "-")})</span>${topLevel ? `<span class="${levelBadgeClass(topLevel)}">${escapeHtml(topLevel)}</span>` : ""}<span class="ca-sub">${items.length}件</span></div><button type="button" class="ca-btn" id="ca-daily-detail-btn">${dailyDetailCollapsed ? "展開" : "折りたたむ"}</button></div>${dailyDetailCollapsed ? "" : `<div class="ca-sticky-body">${bodyRowsHtml}</div>`}</div>`;
    }

    function render() {
      const glossaryList = mergeGlossary(DEFAULT_GLOSSARY, extractGlossaryOverrides(state));
      const mv = buildMonthView(state, year, month, { asOfDate, includeExpired });
      const dayObj = (selectedDate && mv.days.find((d) => d.date === selectedDate)) || mv.days.find((d) => d.date === asOfDate) || mv.days[0];
      const bannerHtml = statusBanner ? `<div class="ca-${statusBanner.type === "err" ? "err" : statusBanner.type === "warn" ? "warn" : "ok"}">${escapeHtml(statusBanner.message)}</div>` : "";

      let tabBodyHtml = "";
      if (activeTab === "summary") {
        const cards = Array.from({ length: 12 }, (_, i) => {
          const m = i + 1;
          const mView = buildMonthView(state, year, m, { asOfDate, includeExpired });
          const entries = collectMonthEventIndex(mView.days);
          const maxLv = CoreMod.maxLevel(entries.map((e) => e.item.level));
          return { m, maxLv, count: entries.length, top: entries.slice(0, 3).map((e) => eventLabel(e.item)) };
        });
        tabBodyHtml = `<div class="ca-card"><div class="ca-title">${year}年 12ヶ月サマリ（L2確定: ${state.l2_calendar.length}件）</div><div class="ca-year-grid">${cards.map((c) => `<button type="button" class="ca-month-card ${c.maxLv === "ALERT" ? "has-alert" : c.maxLv === "WARN" ? "has-warn" : ""}" data-jump-month="${c.m}"><div class="ca-month-top"><span>${c.m}月</span>${c.maxLv ? `<span class="${levelBadgeClass(c.maxLv)}">${c.maxLv}</span>` : '<span class="ca-sub">-</span>'}</div><div class="ca-sub">${c.count}件</div>${c.top.map((t) => `<div class="ca-month-ev">・${escapeHtml(t)}</div>`).join("")}</button>`).join("")}</div></div>`;
      } else if (activeTab === "month") {
        const weeks = groupDaysByWeek(mv.days);
        const entries = collectMonthEventIndex(mv.days);
        const dryRunHtml = dryRunResult ? `<div class="ca-warn"><strong>Dry-Run:</strong> ${dryRunResult.ok ? "適用可能" : escapeHtml(dryRunResult.error)}</div><table class="ca-table"><thead><tr><th>Op</th><th>Layer</th><th>Target</th><th>判定</th></tr></thead><tbody>${(dryRunResult.rows || []).map((r) => `<tr><td>${escapeHtml(r.op)}</td><td>${escapeHtml(r.layer)}</td><td>${escapeHtml(r.summary_data?.id || r.target_id)}</td><td>${r.will_skip ? `SKIP (${escapeHtml(r.skip_reason)})` : "APPLY"}</td></tr>`).join("")}</tbody></table>${dryRunResult.requires_l1_confirm ? `<label class="ca-row" style="margin-top:8px;font-size:12px;"><input type="checkbox" id="ca-confirm-l1" ${confirmL1 ? "checked" : ""} /> L1変更を確認</label>` : ""}<div class="ca-row" style="margin-top:8px;"><button type="button" class="ca-btn ca-btn-primary" id="ca-apply-patch">スナップショット退避して適用</button></div>` : "";
        tabBodyHtml = `<div class="ca-card"><div class="ca-row" style="margin-bottom:8px;"><button type="button" class="ca-btn" id="ca-prev-month">前月</button><strong>${year}年 ${month}月</strong><button type="button" class="ca-btn" id="ca-next-month">翌月</button></div>${weeks.map((wk) => `<div class="ca-week"><div class="ca-week-hdr"><span>週開始: ${escapeHtml(wk.week_key)}</span><span>Zone: ${escapeHtml(wk.week_zone)}</span></div><div class="ca-days">${wk.days.map((d) => { const items = d.items || []; const hasAlert = items.some((i) => i.level === "ALERT"); const hasWarn = items.some((i) => i.level === "WARN"); const hasWindow = items.some((i) => i.is_window_hit); return `<button type="button" class="ca-day ${d.date === selectedDate ? "is-selected" : ""} ${d.date === asOfDate ? "is-today" : ""} ${hasAlert ? "has-alert" : hasWarn ? "has-warn" : ""} ${hasWindow ? "has-window" : ""}" data-date="${escapeHtml(d.date)}" data-count="${items.length}"><div class="ca-day-top"><span>${escapeHtml(d.date.slice(5))}</span><span class="ca-sub">${items.length}件</span></div><div class="ca-day-ev-list">${items.slice(0, 3).map((it) => `<div class="ca-day-ev"><span class="${levelBadgeClass(it.level)}">${escapeHtml(it.level)}</span>${escapeHtml(eventDetailLine(it))}</div>`).join("") || '<span class="ca-sub">-</span>'}</div></button>`; }).join("")}</div></div>`).join("")}</div><div class="ca-card"><div class="ca-row" style="justify-content:space-between;margin-bottom:6px;"><div class="ca-title" style="margin:0;">${year}年 ${month}月 イベント一覧（${entries.length}件）</div><button type="button" class="ca-btn" id="ca-toggle-month-events">${showMonthEvents ? "折りたたむ" : "開く"}</button></div>${showMonthEvents ? entries.map((e) => `<button type="button" class="ca-ev-jump" data-jump-date="${escapeHtml(e.dates[0])}"><div class="ca-row" style="justify-content:space-between;"><div><span class="${levelBadgeClass(e.item.level)}">${escapeHtml(e.item.level)}</span> <strong>${escapeHtml(eventLabel(e.item))}</strong></div><span class="ca-sub">${escapeHtml(e.dates[0].slice(5))}</span></div><div class="ca-sub">${escapeHtml(e.item.note || "")}</div></button>`).join("") : '<div class="ca-sub">非表示中</div>'}</div><div class="ca-card"><div class="ca-title">AIパッチ Dry-Run 適用</div><textarea class="ca-textarea" id="ca-patch-input">${escapeHtml(patchRaw)}</textarea><div class="ca-row" style="margin-top:8px;"><button type="button" class="ca-btn" id="ca-run-dryrun">Dry-Run 検証</button></div><div style="margin-top:10px;">${dryRunHtml}</div></div>`;
      } else if (activeTab === "glossary") {
        const q = glossaryQuery.trim().toLowerCase();
        const list = glossaryList.filter((g) => !q || [g.term, g.summary, g.alert_reason, ...(g.aliases || [])].join(" ").toLowerCase().includes(q));
        tabBodyHtml = `<div class="ca-card"><div class="ca-title">用語・定義一覧（${list.length}語）</div><input type="search" id="ca-glossary-search" value="${escapeHtml(glossaryQuery)}" placeholder="FOMC / BOJ / SQ / CPI / ISM で検索" style="width:100%;margin-bottom:10px;" />${list.map((g) => `<div class="ca-glossary-item ${glossaryFocusId === g.id ? "is-highlighted" : ""}"><strong>${escapeHtml(g.term)}</strong> <span class="ca-tag">${escapeHtml(g.category_label)}</span><div style="font-size:12px;margin-top:4px;">${escapeHtml(g.summary)}</div><div class="ca-sub" style="margin-top:4px;">警戒理由: ${escapeHtml(g.alert_reason)}</div></div>`).join("")}</div>`;
      } else {
        const snaps = storage.listSnapshots().snapshots || [];
        tabBodyHtml = `<div class="ca-card"><div class="ca-title">JSONファイル取込・バックアップ</div><div class="ca-row" style="margin-bottom:8px;"><input type="file" id="ca-file-input" accept=".json,application/json" /><button type="button" class="ca-btn" id="ca-export-json">JSONバックアップ保存</button><button type="button" class="ca-btn ca-btn-danger" id="ca-import-json">テキストから復元</button></div><textarea class="ca-textarea" id="ca-json-transfer">${escapeHtml(jsonTransferText)}</textarea></div><div class="ca-card"><div class="ca-title">世代スナップショット（直前${storage.maxSnapshots}世代）</div>${snaps.map((s) => `<div class="ca-snap-item"><div><strong>${escapeHtml(s.label)}</strong> <span class="ca-sub">(${escapeHtml(s.id)})</span><div class="ca-sub">${escapeHtml(s.created_at)}</div></div><button type="button" class="ca-btn" data-rollback-id="${escapeHtml(s.id)}">復元</button></div>`).join("") || '<div class="ca-sub">スナップショットなし</div>'}</div>`;
      }

      container.innerHTML = `<div class="ca-app"><div class="ca-card"><div class="ca-title">Alert-Only マーケットカレンダー</div><div class="ca-tabs"><button type="button" class="ca-tab ${activeTab === "summary" ? "is-active" : ""}" data-tab="summary">サマリ（12ヶ月）</button><button type="button" class="ca-tab ${activeTab === "month" ? "is-active" : ""}" data-tab="month">月別（${year}/${month}）</button><button type="button" class="ca-tab ${activeTab === "glossary" ? "is-active" : ""}" data-tab="glossary">用語・定義</button><button type="button" class="ca-tab ${activeTab === "settings" ? "is-active" : ""}" data-tab="settings">設定・JSON</button></div><div class="ca-row"><label class="ca-sub">基準日: <input type="date" id="ca-as-of" value="${escapeHtml(asOfDate)}" /></label><label class="ca-sub"><input type="checkbox" id="ca-inc-exp" ${includeExpired ? "checked" : ""} /> 期限切れ表示</label></div>${bannerHtml ? `<div style="margin-top:8px;">${bannerHtml}</div>` : ""}</div>${renderStickyDailyDetailCard(dayObj, glossaryList)}${tabBodyHtml}</div>`;

      container.querySelector("#ca-daily-detail-btn")?.addEventListener("click", (e) => { e.stopPropagation(); dailyDetailCollapsed = !dailyDetailCollapsed; render(); });
      container.querySelector("#ca-daily-detail-toggle")?.addEventListener("click", (e) => { if (!e.target.closest("button")) { dailyDetailCollapsed = !dailyDetailCollapsed; render(); } });
      container.querySelectorAll("[data-tab]").forEach((b) => b.addEventListener("click", () => { activeTab = b.dataset.tab; render(); }));
      container.querySelectorAll("[data-jump-month]").forEach((b) => b.addEventListener("click", () => { month = Number(b.dataset.jumpMonth) || 1; selectedDate = null; activeTab = "month"; render(); }));
      container.querySelectorAll("[data-glossary-id]").forEach((b) => b.addEventListener("click", () => { glossaryFocusId = b.dataset.glossaryId; activeTab = "glossary"; render(); }));
      container.querySelector("#ca-glossary-search")?.addEventListener("input", (e) => { glossaryQuery = e.target.value; render(); });
      container.querySelector("#ca-as-of")?.addEventListener("change", (e) => { asOfDate = e.target.value || asOfDate; render(); });
      container.querySelector("#ca-inc-exp")?.addEventListener("change", (e) => { includeExpired = Boolean(e.target.checked); render(); });
      container.querySelector("#ca-prev-month")?.addEventListener("click", () => { if (month === 1) { month = 12; year -= 1; } else month -= 1; render(); });
      container.querySelector("#ca-next-month")?.addEventListener("click", () => { if (month === 12) { month = 1; year += 1; } else month += 1; render(); });
      container.querySelectorAll(".ca-day").forEach((b) => b.addEventListener("click", () => { selectedDate = b.dataset.date; render(); }));
      container.querySelector("#ca-toggle-month-events")?.addEventListener("click", () => { showMonthEvents = !showMonthEvents; render(); });
      container.querySelectorAll("[data-jump-date]").forEach((b) => b.addEventListener("click", () => { selectedDate = b.dataset.jumpDate; render(); }));
      container.querySelector("#ca-patch-input")?.addEventListener("input", (e) => { patchRaw = e.target.value; });
      container.querySelector("#ca-run-dryrun")?.addEventListener("click", () => {
        confirmL1 = false;
        const parsed = PatchIOMod.extractAndParsePatch(patchRaw);
        if (!parsed.ok) { dryRunResult = { ok: false, error: parsed.error, rows: [] }; setStatus("err", parsed.error); render(); return; }
        const v = validatePatch(parsed.patch, state);
        const diff = buildDiffPreview(state, parsed.patch);
        dryRunResult = { ok: v.ok, error: v.errors.join(" / "), rows: diff.rows, requires_l1_confirm: diff.rows.some((r) => r.requires_l1_confirm), patch: parsed.patch };
        setStatus(v.ok ? "ok" : "warn", v.ok ? `Dry-Run完了: ${diff.rows.length}件` : dryRunResult.error);
        render();
      });
      container.querySelector("#ca-confirm-l1")?.addEventListener("change", (e) => { confirmL1 = Boolean(e.target.checked); });
      container.querySelector("#ca-apply-patch")?.addEventListener("click", () => {
        if (!dryRunResult?.patch) return;
        if (dryRunResult.requires_l1_confirm && !confirmL1) { setStatus("warn", "L1変更を確認してください。"); render(); return; }
        const next = applyPatch(state, dryRunResult.patch);
        const committed = storage.commitStateWithSnapshot(state, next, { label: "ai_patch" });
        if (!committed.ok) { setStatus("err", committed.error); render(); return; }
        state = committed.state; dryRunResult = null;
        setStatus("ok", `適用完了（退避ID: ${committed.snapshot.id}）`);
        if (typeof onStateChange === "function") onStateChange(state);
        render();
      });
      container.querySelectorAll("[data-rollback-id]").forEach((b) => b.addEventListener("click", () => {
        const r = storage.rollbackToSnapshot(b.dataset.rollbackId, state);
        if (!r.ok) { setStatus("err", r.error); render(); return; }
        state = r.state; setStatus("ok", `ロールバック完了: ${r.restored_snapshot.id}`); render();
      }));
      container.querySelector("#ca-export-json")?.addEventListener("click", () => {
        const r = storage.exportStateJson({ includeSnapshots: true });
        if (r.ok) { jsonTransferText = r.json; setStatus("ok", "JSONバックアップを生成しました"); render(); }
      });
      container.querySelector("#ca-json-transfer")?.addEventListener("input", (e) => { jsonTransferText = e.target.value; });
      container.querySelector("#ca-import-json")?.addEventListener("click", () => {
        const r = storage.importStateJson(jsonTransferText, { restoreSnapshots: true });
        if (!r.ok) { setStatus("err", r.error); render(); return; }
        state = r.state; setStatus("ok", `復元完了（引き継ぎ世代: ${r.imported_snapshots}件）`); render();
      });
      container.querySelector("#ca-file-input")?.addEventListener("change", async (e) => {
        const f = e.target.files?.[0]; if (!f) return;
        const text = await f.text(); jsonTransferText = text;
        const r = storage.importStateJson(text, { restoreSnapshots: true });
        if (!r.ok) { setStatus("err", r.error); render(); return; }
        state = r.state; setStatus("ok", `読込完了: ${f.name}`); render();
      });
    }
    render();
    return { render, getState: () => CoreMod.deepClone(state) };
  }
  return { createCalendarUI };
})();

const appEl = document.getElementById("app");
const errEl = document.getElementById("boot-error");

function showBootError(label, err) {
  if (!errEl) return;
  errEl.style.display = "block";
  errEl.textContent = `[${label}]\n${err?.stack || err?.message || String(err)}`;
}

window.addEventListener("error", (e) => showBootError("window.error", e.error || e.message));
window.addEventListener("unhandledrejection", (e) => showBootError("unhandledrejection", e.reason));

function boot() {
  const storage = StorageMod.createStorageClient({ validateState: CoreMod.validateState, maxSnapshots: StorageMod.MAX_SNAPSHOTS });
  const seedState = createSeedState();
  const loaded = storage.loadState();

  let initialState;
  if (loaded.ok && loaded.state) {
    const migrated = migrateLoadedState(loaded.state, seedState);
    if (migrated !== loaded.state) {
      const committed = storage.commitStateWithSnapshot(loaded.state, migrated, { label: "seed_2027_migration", reason: "2027 master merge" });
      initialState = committed.ok ? committed.state : migrated;
    } else {
      initialState = loaded.state;
    }
  } else {
    const saved = storage.saveState(seedState, { last_action: "seed_2027_init" });
    if (!saved.ok) throw new Error(`初期シード保存失敗: ${saved.error}`);
    initialState = saved.state;
  }

  UIMod.createCalendarUI(appEl, {
    buildMonthView: CoreMod.buildMonthView,
    validatePatch: CoreMod.validatePatch,
    applyPatch: CoreMod.applyPatch,
    extractAndParsePatch: PatchIOMod.extractAndParsePatch,
    buildDiffPreview: PatchIOMod.buildDiffPreview,
    storage,
    initialState,
    onStateChange(nextState) {
      const v = CoreMod.validateState(nextState);
      if (!v.ok) showBootError("state validation", new Error(v.errors.join(", ")));
    },
    glossary: GlossaryMod,
  });
}

try { boot(); } catch (err) { showBootError("boot", err); }
