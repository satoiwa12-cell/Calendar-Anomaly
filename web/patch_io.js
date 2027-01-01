// web/patch_io.js
import { deepClone, validatePatch } from "./core.js";

const VALID_OPS = new Set(["ADD", "MODIFY", "DELETE", "DISABLE"]);
const VALID_LAYERS = new Set(["L1", "L2", "L3"]);
const L1_PROTECTED_OPS = new Set(["MODIFY", "DELETE", "DISABLE"]);

function stripCodeFences(raw) {
  const text = String(raw ?? "").trim();
  if (!text) return "";
  const fenced = text.match(/^```(?:json|JSON)?\s*\n([\s\S]*?)\n```$/);
  if (fenced) return fenced[1].trim();
  return text;
}

function findBalancedJsonSlice(text) {
  const start = text.indexOf("{");
  if (start === -1) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = start; i < text.length; i += 1) {
    const ch = text[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === "\\") {
      escaped = true;
      continue;
    }
    if (ch === '"') {
      inString = !inString;
      continue;
    }
    if (inString) continue;
    if (ch === "{") depth += 1;
    if (ch === "}") {
      depth -= 1;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  return null;
}

export function extractAndParsePatch(rawInput) {
  const cleaned = stripCodeFences(rawInput);
  if (!cleaned) {
    return { ok: false, error: "パッチJSONが空です。" };
  }

  let candidate = cleaned;
  try {
    return { ok: true, patch: JSON.parse(candidate) };
  } catch {
    const extracted = findBalancedJsonSlice(cleaned);
    if (!extracted) {
      return { ok: false, error: "有効なJSONオブジェクトを抽出できませんでした。" };
    }
    candidate = extracted;
  }

  try {
    const parsed = JSON.parse(candidate);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { ok: false, error: "パッチのルートはJSONオブジェクトである必要があります。" };
    }
    return { ok: true, patch: parsed };
  } catch (err) {
    return { ok: false, error: `JSONパース失敗: ${err?.message || String(err)}` };
  }
}

function locateTargetItem(state, layer, targetId) {
  if (!targetId) return null;
  const pools =
    layer === "L1"
      ? state?.l1_base || []
      : layer === "L2"
        ? state?.l2_calendar || []
        : state?.l3_overlays || [];
  return pools.find((item) => item && item.id === targetId) || null;
}

export function buildDiffPreview(currentState, patch) {
  const state = currentState || {};
  const disabledSet = new Set(Array.isArray(state.disabled_ids) ? state.disabled_ids : []);
  const ops = Array.isArray(patch?.operations) ? patch.operations : [];
  const rows = [];

  for (const opEntry of ops) {
    const op = String(opEntry?.op || "").toUpperCase();
    const layer = String(opEntry?.layer || "L3").toUpperCase();
    const payload = opEntry?.data && typeof opEntry.data === "object" ? opEntry.data : opEntry || {};
    const targetId = opEntry?.target_id || payload?.id || "";
    const existing = locateTargetItem(state, layer, targetId);

    let willSkip = false;
    let skipReason = "";

    if (!VALID_OPS.has(op)) {
      willSkip = true;
      skipReason = `未対応のop: ${op || "(empty)"}`;
    } else if (!VALID_LAYERS.has(layer)) {
      willSkip = true;
      skipReason = `未対応のlayer: ${layer}`;
    } else if (op === "ADD" && existing) {
      willSkip = true;
      skipReason = `ID重複: ${targetId}`;
    } else if ((op === "MODIFY" || op === "DELETE") && !existing) {
      willSkip = true;
      skipReason = `対象未存在: ${targetId}`;
    } else if (op === "DISABLE" && disabledSet.has(targetId)) {
      willSkip = true;
      skipReason = "既に無効化済み";
    }

    const requiresL1Confirm = layer === "L1" && L1_PROTECTED_OPS.has(op) && !willSkip;
    rows.push({
      op,
      layer,
      target_id: targetId,
      requires_l1_confirm: requiresL1Confirm,
      will_skip: willSkip,
      skip_reason: skipReason,
      summary_data: {
        id: targetId,
        date: payload.date || existing?.date || null,
        level: payload.level || existing?.level || null,
      },
    });
  }

  return {
    patch_version: patch?.patch_version || null,
    base_revision: patch?.base_revision || state?.meta?.repo_revision || null,
    reason: patch?.reason || "",
    rows,
  };
}

export function formatCommitPatchArtifact(patch, state) {
  const baseRevision = patch?.base_revision || state?.meta?.repo_revision || "unknown";
  const normalized = {
    patch_version: patch?.patch_version || `draft-${new Date().toISOString().slice(0, 10)}`,
    base_revision: baseRevision,
    reason: patch?.reason || "Calendar patch",
    operations: deepClone(Array.isArray(patch?.operations) ? patch.operations : []),
  };
  return JSON.stringify(normalized, null, 2);
}

export function buildPatchPrompt(state, instruction) {
  const rev = state?.meta?.repo_revision || "unknown";
  const year = state?.meta?.active_year || 2027;
  return [
    "以下の制約を守り、Alert-Only マーケットカレンダー用のパッチJSONのみを出力してください。",
    `- 対象年: ${year} / 基準リビジョン: ${rev}`,
    "- 許可 op: ADD, MODIFY, DELETE, DISABLE / 許可 layer: L1, L2, L3",
    "- L1 の変更・削除・無効化は極力避け、単年イベントや注記は L2/L3 を優先",
    `指示: ${String(instruction || "").trim()}`,
  ].join("\n");
}

export { validatePatch };

