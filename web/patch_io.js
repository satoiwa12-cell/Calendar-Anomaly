// web/patch_io.js
import { CoreMod, PatchIOMod } from "./engine.js";

const VALID_OPS = new Set(CoreMod.PATCH_OPS || ["ADD", "MODIFY", "DISABLE"]);
const VALID_LAYERS = new Set(CoreMod.LAYERS || ["L1", "L2", "L3"]);
const L1_PROTECTED_OPS = new Set(["MODIFY", "DISABLE"]);

export function extractAndParsePatch(rawInput) {
  return PatchIOMod.extractAndParsePatch(rawInput);
}

export function validatePatch(patch, state) {
  return CoreMod.validatePatch(patch, state);
}

export function buildDiffPreview(currentState, patch) {
  const base = PatchIOMod.buildDiffPreview(currentState, patch);
  const rows = (base.rows || []).map((row) => {
    const op = String(row.op || "").toUpperCase();
    const layer = String(row.layer || "L3").toUpperCase();
    const invalidOp = !VALID_OPS.has(op);
    const invalidLayer = !VALID_LAYERS.has(layer);
    const requiresL1Confirm = layer === "L1" && L1_PROTECTED_OPS.has(op) && !row.will_skip;
    return {
      ...row,
      op,
      layer,
      requires_l1_confirm: requiresL1Confirm,
      will_skip: Boolean(row.will_skip) || invalidOp || invalidLayer,
      skip_reason: invalidOp
        ? `未対応のop: ${op || "(empty)"}`
        : invalidLayer
          ? `未対応のlayer: ${layer}`
          : row.skip_reason || "",
    };
  });

  return {
    validation: base.validation,
    patch_version: patch?.patch_version || null,
    base_revision: patch?.base_revision || currentState?.meta?.repo_revision || null,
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
    operations: CoreMod.deepClone(Array.isArray(patch?.operations) ? patch.operations : []),
  };
  return JSON.stringify(normalized, null, 2);
}

export function buildPatchPrompt(state, instruction) {
  const rev = state?.meta?.repo_revision || "unknown";
  const year = state?.meta?.active_year || 2027;
  return [
    "以下の制約を守り、Alert-Only マーケットカレンダー用のパッチJSONのみを出力してください。",
    `- 対象年: ${year} / 基準リビジョン: ${rev}`,
    "- 許可 op: ADD, MODIFY, DISABLE / 許可 layer: L1, L2, L3",
    "- L1 の変更・無効化は極力避け、単年イベントや注記は L2/L3 を優先",
    `指示: ${String(instruction || "").trim()}`,
  ].join("\n");
}
