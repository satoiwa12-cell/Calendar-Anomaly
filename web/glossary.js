// web/glossary.js
import { GlossaryMod } from "./engine.js";

function fallbackFindGlossaryMatches(glossaryItems, text) {
  if (typeof GlossaryMod.findGlossaryMatches === "function") {
    return GlossaryMod.findGlossaryMatches(glossaryItems, text);
  }
  const src = String(text || "").toLowerCase();
  if (!src) return [];
  const items = Array.isArray(glossaryItems)
    ? glossaryItems
    : GlossaryMod.DEFAULT_GLOSSARY || [];
  const out = [];
  for (const entry of items) {
    if (!entry || entry.deleted) continue;
    const candidates = [entry.term, ...(Array.isArray(entry.aliases) ? entry.aliases : [])];
    const matched = candidates.some((alias) => {
      const normalized = String(alias || "").trim().toLowerCase();
      return normalized.length >= 2 && src.includes(normalized);
    });
    if (matched) out.push(entry);
  }
  return out;
}

const {
  DEFAULT_GLOSSARY,
  normalizeGlossaryEntry,
  validateGlossaryEntry,
  extractGlossaryOverrides,
  mergeGlossary,
  upsertGlossaryOverride,
  findGlossaryMatch,
} = GlossaryMod;

const findGlossaryMatches = fallbackFindGlossaryMatches;

export {
  GlossaryMod,
  DEFAULT_GLOSSARY,
  normalizeGlossaryEntry,
  validateGlossaryEntry,
  extractGlossaryOverrides,
  mergeGlossary,
  upsertGlossaryOverride,
  findGlossaryMatch,
  findGlossaryMatches,
};

export default GlossaryMod;
