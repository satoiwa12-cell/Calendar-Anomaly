// web/repo_client.js
import { CoreMod } from "./engine.js";

export const REPO_KEYS = Object.freeze({
  CACHE: "calendar_anomaly.repo_cache.v1",
  DRAFT: "calendar_anomaly.draft.v1",
  DRAFTS: "calendar_anomaly.draft_history.v1",
});

export const MAX_DRAFT_HISTORY = 10;

const LEVEL_MAP = Object.freeze({
  ALERT: "ALERT",
  HIGH: "ALERT",
  WARN: "WARN",
  MEDIUM: "WARN",
  INFO: "INFO",
  LOW: "INFO",
});

const POLARITY_SET = new Set(["PLUS", "MINUS", "BOTH"]);

function fallbackDeepClone(value) {
  if (typeof CoreMod?.deepClone === "function") {
    return CoreMod.deepClone(value);
  }
  if (typeof structuredClone === "function") {
    try {
      return structuredClone(value);
    } catch {}
  }
  return JSON.parse(JSON.stringify(value));
}

function getStorage(customStorage) {
  if (customStorage) return customStorage;
  if (typeof globalThis !== "undefined" && globalThis.localStorage) {
    return globalThis.localStorage;
  }
  return null;
}

function readJson(storage, key) {
  if (!storage) return null;
  try {
    const raw = storage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeJson(storage, key, value) {
  if (!storage) return false;
  try {
    storage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function normalizeLevel(level) {
  const key = String(level ?? "").trim().toUpperCase();
  return LEVEL_MAP[key] || "INFO";
}

function normalizePolarity(polarity) {
  const key = String(polarity ?? "").trim().toUpperCase();
  return POLARITY_SET.has(key) ? key : "BOTH";
}

function normalizeItem(item, fallbackLayer) {
  if (!item || typeof item !== "object") return item;
  const cloned = fallbackDeepClone(item);
  if (cloned.level !== undefined) {
    cloned.level = normalizeLevel(cloned.level);
  }
  if (cloned.polarity !== undefined) {
    cloned.polarity = normalizePolarity(cloned.polarity);
  }
  if (!cloned.source_layer && fallbackLayer) {
    cloned.source_layer = fallbackLayer;
  }
  return cloned;
}

export function normalizeIncomingState(parsed) {
  const raw =
    parsed && typeof parsed === "object" && parsed.state && typeof parsed.state === "object"
      ? parsed.state
      : parsed;
  if (!raw || typeof raw !== "object") return raw;

  const sourceLayers =
    raw.layers && typeof raw.layers === "object"
      ? raw.layers
      : raw;

  const asOf = String(raw.as_of_date || raw.meta?.as_of_date || new Date().toISOString().slice(0, 10));
  const year = Number(raw.meta?.active_year) || Number(asOf.slice(0, 4)) || 2027;
  const revision = String(
    raw.source_commit ||
    raw.meta?.repo_revision ||
    raw.meta?.updated_at ||
    asOf ||
    "bundle"
  );

  const l1Base = Array.isArray(sourceLayers.l1_base)
    ? sourceLayers.l1_base.map((x) => normalizeItem(x, "L1"))
    : [];
  const l2Calendar = Array.isArray(sourceLayers.l2_calendar)
    ? sourceLayers.l2_calendar.map((x) => normalizeItem(x, "L2"))
    : [];
  const l3Overlays = Array.isArray(sourceLayers.l3_overlays)
    ? sourceLayers.l3_overlays.map((x) => normalizeItem(x, "L3"))
    : [];

  const glossaryOverrides = Array.isArray(raw.glossary_overrides)
    ? fallbackDeepClone(raw.glossary_overrides)
    : [];

  return {
    schema_version: raw.schema_version || "2.1.0",
    mode: raw.mode || "alert_only",
    meta: {
      ...(raw.meta && typeof raw.meta === "object" ? fallbackDeepClone(raw.meta) : {}),
      active_year: year,
      as_of_date: asOf,
      repo_revision: revision,
      updated_at: raw.meta?.updated_at || asOf,
    },
    disabled_ids: Array.isArray(raw.disabled_ids) ? [...raw.disabled_ids] : [],
    glossary_overrides: glossaryOverrides,
    l1_base: l1Base,
    l2_calendar: l2Calendar,
    l3_overlays: l3Overlays,
  };
}

export function getRevision(state) {
  return String(state?.meta?.repo_revision || state?.meta?.updated_at || "unknown");
}

export function createRepoClient(options = {}) {
  const repoUrl = options.repoUrl || "./state.bundle.json";
  const storage = getStorage(options.storage);
  const validateFn =
    typeof options.validateState === "function"
      ? options.validateState
      : CoreMod.validateState;
  const cloneFn =
    typeof options.deepClone === "function"
      ? options.deepClone
      : fallbackDeepClone;
  const maxDrafts = Math.max(1, Number(options.maxDrafts) || MAX_DRAFT_HISTORY);

  let sourceInfo = {
    source: "repo",
    repoUrl,
    repoRevision: null,
    hasStaleDraft: false,
    draftSavedAt: null,
  };

  function validateNormalized(candidate) {
    const normalized = normalizeIncomingState(candidate);
    const v = validateFn(normalized);
    if (!v?.ok) {
      return {
        ok: false,
        state: null,
        error: (v?.errors || ["invalid state"]).join(", "),
      };
    }
    return { ok: true, state: cloneFn(normalized), error: null };
  }

  async function fetchRepoState() {
    const res = await fetch(repoUrl, { cache: "no-store" });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} (${repoUrl})`);
    }
    const parsed = await res.json();
    const checked = validateNormalized(parsed);
    if (!checked.ok || !checked.state) {
      throw new Error(`repo state invalid: ${checked.error}`);
    }
    return checked.state;
  }

  function loadCache() {
    const rec = readJson(storage, REPO_KEYS.CACHE);
    if (!rec?.state) return null;
    const checked = validateNormalized(rec.state);
    if (!checked.ok || !checked.state) return null;
    return {
      ...rec,
      repo_revision: rec.repo_revision || getRevision(checked.state),
      state: checked.state,
    };
  }

  function saveCache(state) {
    const checked = validateNormalized(state);
    if (!checked.ok || !checked.state) return;
    writeJson(storage, REPO_KEYS.CACHE, {
      fetched_at: new Date().toISOString(),
      repo_revision: getRevision(checked.state),
      state: checked.state,
    });
  }

  function loadDraftRecord() {
    const rec = readJson(storage, REPO_KEYS.DRAFT);
    if (!rec?.state) return null;
    const checked = validateNormalized(rec.state);
    if (!checked.ok || !checked.state) return null;
    return {
      ...rec,
      state: checked.state,
    };
  }

  function pushDraftHistory(state, label, reason) {
    const list = readJson(storage, REPO_KEYS.DRAFTS);
    const arr = Array.isArray(list) ? list : [];
    const entry = {
      id: `draft-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      created_at: new Date().toISOString(),
      label: label || "draft",
      reason: reason || "",
      base_revision: getRevision(state),
      state: cloneFn(state),
    };
    writeJson(storage, REPO_KEYS.DRAFTS, [entry, ...arr].slice(0, maxDrafts));
    return entry;
  }

  function cacheOrRepoSource() {
    return sourceInfo.repoRevision ? "repo" : "cache";
  }

  async function loadInitial({ acceptMatchingDraft = true } = {}) {
    let repoState = null;
    let fetchError = null;

    try {
      repoState = await fetchRepoState();
      saveCache(repoState);
    } catch (err) {
      fetchError = err?.message || String(err);
    }

    const draftRec = loadDraftRecord();
    const cacheRec = loadCache();

    if (repoState) {
      const repoRev = getRevision(repoState);
      const draftMatches = draftRec && draftRec.base_revision === repoRev;
      sourceInfo = {
        source: draftMatches && acceptMatchingDraft ? "draft" : "repo",
        repoUrl,
        repoRevision: repoRev,
        hasStaleDraft: Boolean(draftRec && !draftMatches),
        draftSavedAt: draftRec?.saved_at || null,
      };
      return {
        ok: true,
        state: draftMatches && acceptMatchingDraft ? cloneFn(draftRec.state) : repoState,
        sourceInfo,
        warning: sourceInfo.hasStaleDraft
          ? "Repo側が更新されたため、古いローカルドラフトは未適用です（設定・JSONから破棄/確認可能）。"
          : null,
      };
    }

    if (cacheRec) {
      sourceInfo = {
        source: "cache",
        repoUrl,
        repoRevision: cacheRec.repo_revision || null,
        hasStaleDraft: Boolean(draftRec),
        draftSavedAt: draftRec?.saved_at || null,
      };
      return {
        ok: true,
        state: cloneFn(cacheRec.state),
        sourceInfo,
        warning: `Repo取得失敗（${fetchError}）。ローカルキャッシュを表示中です。`,
      };
    }

    return {
      ok: false,
      state: null,
      sourceInfo: { ...sourceInfo, source: "error" },
      error: fetchError || "Repo state unavailable",
    };
  }

  function commitStateWithSnapshot(currentState, nextState, meta = {}) {
    const checked = validateNormalized(nextState);
    if (!checked.ok || !checked.state) {
      return { ok: false, error: `state validation failed: ${checked.error}` };
    }
    const entry = pushDraftHistory(currentState, meta.label || "draft_edit", meta.reason || "");
    const baseRev = sourceInfo.repoRevision || getRevision(currentState);
    const savedAt = new Date().toISOString();
    writeJson(storage, REPO_KEYS.DRAFT, {
      base_revision: baseRev,
      saved_at: savedAt,
      state: checked.state,
    });
    sourceInfo = { ...sourceInfo, source: "draft", draftSavedAt: savedAt };
    return {
      ok: true,
      state: cloneFn(checked.state),
      snapshot: entry,
      artifactJson: JSON.stringify(checked.state, null, 2),
    };
  }

  function discardDraft() {
    if (storage) storage.removeItem(REPO_KEYS.DRAFT);
    sourceInfo = {
      ...sourceInfo,
      source: cacheOrRepoSource(),
      hasStaleDraft: false,
      draftSavedAt: null,
    };
  }

  function listSnapshots() {
    const arr = readJson(storage, REPO_KEYS.DRAFTS);
    return { ok: true, snapshots: Array.isArray(arr) ? arr : [] };
  }

  function rollbackToSnapshot(snapshotId, currentState) {
    const listRes = listSnapshots();
    const target = listRes.snapshots.find((s) => s.id === snapshotId);
    if (!target?.state) return { ok: false, error: `draft snapshot not found: ${snapshotId}` };
    const checked = validateNormalized(target.state);
    if (!checked.ok || !checked.state) {
      return { ok: false, error: `snapshot state invalid: ${checked.error}` };
    }
    if (currentState) pushDraftHistory(currentState, "pre_rollback", `to ${snapshotId}`);
    const savedAt = new Date().toISOString();
    writeJson(storage, REPO_KEYS.DRAFT, {
      base_revision: sourceInfo.repoRevision || target.base_revision || "unknown",
      saved_at: savedAt,
      state: checked.state,
    });
    sourceInfo = { ...sourceInfo, source: "draft", draftSavedAt: savedAt };
    return { ok: true, state: cloneFn(checked.state), restored_snapshot: target };
  }

  function exportStateJson(stateOrOpts) {
    const candidate =
      stateOrOpts && typeof stateOrOpts === "object" && (Array.isArray(stateOrOpts.l1_base) || stateOrOpts.layers)
        ? stateOrOpts
        : loadDraftRecord()?.state || loadCache()?.state;
    const checked = candidate ? validateNormalized(candidate) : null;
    if (!checked?.ok || !checked.state) return { ok: false, error: "no state available" };
    return { ok: true, json: JSON.stringify(checked.state, null, 2) };
  }

  return {
    keys: REPO_KEYS,
    maxSnapshots: maxDrafts,
    getSourceInfo: () => ({ ...sourceInfo }),
    fetchRepoState,
    loadInitial,
    commitStateWithSnapshot,
    discardDraft,
    listSnapshots,
    rollbackToSnapshot,
    exportStateJson,
  };
}
