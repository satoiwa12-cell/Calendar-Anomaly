import { GlossaryMod } from "./engine.js";

const {
  DEFAULT_GLOSSARY,
  normalizeGlossaryEntry,
  validateGlossaryEntry,
  extractGlossaryOverrides,
  mergeGlossary,
  upsertGlossaryOverride,
  findGlossaryMatch,
  findGlossaryMatches,
} = GlossaryMod;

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

