// web/repo_client.js
import { CoreMod } from "./engine.js";

export const REPO_KEYS = Object.freeze({
  CACHE: "calendar_anomaly.repo_cache.v1",
  DRAFT: "calendar_anomaly.draft.v1",
  DRAFTS: "calendar_anomaly.draft_history.v1",
});

export const MAX_DRAFT_HISTORY = 10;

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

export function getRevision(state) {
  return String(state?.meta?.repo_revision || state?.meta?.updated_at || "unknown");
}

export function createRepoClient(options = {}) {
  const repoUrl = options.repoUrl || "./data/calendar-state.json";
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

  async function fetchRepoState() {
    const res = await fetch(repoUrl, { cache: "no-store" });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} (${repoUrl})`);
    }
    const parsed = await res.json();
    const v = validateFn(parsed);
    if (!v.ok) {
      throw new Error(`repo state invalid: ${(v.errors || []).join(", ")}`);
    }
    return cloneFn(parsed);
  }

  function loadCache() {
    const rec = readJson(storage, REPO_KEYS.CACHE);
    if (!rec?.state) return null;
    const v = validateFn(rec.state);
    return v.ok ? rec : null;
  }

  function saveCache(state) {
    writeJson(storage, REPO_KEYS.CACHE, {
      fetched_at: new Date().toISOString(),
      repo_revision: getRevision(state),
      state: cloneFn(state),
    });
  }

  function loadDraftRecord() {
    const rec = readJson(storage, REPO_KEYS.DRAFT);
    if (!rec?.state) return null;
    const v = validateFn(rec.state);
    return v.ok ? rec : null;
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
    const v = validateFn(nextState);
    if (!v.ok) {
      return { ok: false, error: `state validation failed: ${(v.errors || []).join(", ")}` };
    }
    const entry = pushDraftHistory(currentState, meta.label || "draft_edit", meta.reason || "");
    const baseRev = sourceInfo.repoRevision || getRevision(currentState);
    const savedAt = new Date().toISOString();
    writeJson(storage, REPO_KEYS.DRAFT, {
      base_revision: baseRev,
      saved_at: savedAt,
      state: cloneFn(nextState),
    });
    sourceInfo = { ...sourceInfo, source: "draft", draftSavedAt: savedAt };
    return {
      ok: true,
      state: cloneFn(nextState),
      snapshot: entry,
      artifactJson: JSON.stringify(nextState, null, 2),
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
    if (currentState) pushDraftHistory(currentState, "pre_rollback", `to ${snapshotId}`);
    const savedAt = new Date().toISOString();
    writeJson(storage, REPO_KEYS.DRAFT, {
      base_revision: sourceInfo.repoRevision || target.base_revision || "unknown",
      saved_at: savedAt,
      state: cloneFn(target.state),
    });
    sourceInfo = { ...sourceInfo, source: "draft", draftSavedAt: savedAt };
    return { ok: true, state: cloneFn(target.state), restored_snapshot: target };
  }

  function exportStateJson(stateOrOpts) {
    const stateObj = stateOrOpts && Array.isArray(stateOrOpts.l1_base)
      ? stateOrOpts
      : loadDraftRecord()?.state || loadCache()?.state;
    if (!stateObj) return { ok: false, error: "no state available" };
    return { ok: true, json: JSON.stringify(stateObj, null, 2) };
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
