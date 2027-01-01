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
    const op = String(row.op || "").trim().toUpperCase();
    const rawLayer = row.layer == null ? "" : String(row.layer).trim().toUpperCase();
    const invalidOp = !VALID_OPS.has(op);
    const invalidLayer = !VALID_LAYERS.has(rawLayer);
    const willSkip = Boolean(row.will_skip) || invalidOp || invalidLayer;
    const requiresL1Confirm = rawLayer === "L1" && L1_PROTECTED_OPS.has(op) && !willSkip;
    return {
      ...row,
      op,
      layer: rawLayer || "(empty)",
      requires_l1_confirm: requiresL1Confirm,
      will_skip: willSkip,
      skip_reason: invalidOp
        ? `未対応のop: ${op || "(empty)"}`
        : invalidLayer
          ? `未対応のlayer: ${rawLayer || "(empty)"}`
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
  const srcPatch = patch && typeof patch === "object" ? patch : {};
  const baseRevision = srcPatch.base_revision || state?.meta?.repo_revision || "unknown";
  const rawOps = Array.isArray(srcPatch.operations) ? srcPatch.operations : [];
  const operations = CoreMod.deepClone(rawOps).map((opItem) => {
    if (!opItem || typeof opItem !== "object") return opItem;
    return {
      ...opItem,
      op: String(opItem.op || "").trim().toUpperCase(),
      layer: String(opItem.layer || "").trim().toUpperCase(),
    };
  });
  const normalized = {
    patch_version: srcPatch.patch_version || `draft-${new Date().toISOString().slice(0, 10)}`,
    base_revision: baseRevision,
    reason: srcPatch.reason || "Calendar patch",
    operations,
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
