import { CoreMod } from "./engine.js";

export const {
  LAYERS,
  LEVELS,
  POLARITIES,
  WEEK_ZONES,
  PATCH_OPS,
  deepClone,
} = CoreMod;

export function createSeedState2027() {
  return deepClone({
    schema_version: "2.1.0",
    mode: "alert_only",
    meta: {
      active_year: 2027,
      updated_at: "2027-01-01T00:00:00Z",
    },
    disabled_ids: [],
    glossary_overrides: [],
    l1_base: [
      {
        id: "L1-01-NISA",
        month: 1,
        week_zone: "W1_OPEN_NFP",
        polarity: "PLUS",
        level: "WARN",
        tags: ["NISA"],
        note: "年初需給・資金流入警戒",
      },
      {
        id: "L1-01-SQ",
        month: 1,
        week_zone: "W2_SQ_CPI",
        polarity: "BOTH",
        level: "ALERT",
        tags: ["SQ"],
        note: "メジャーSQ警戒",
      },
    ],
    l2_calendar: [
      {
        id: "CAL-2027-01-SQ",
        date: "2027-01-08",
        month: 1,
        week_zone: "W2_SQ_CPI",
        polarity: "BOTH",
        level: "ALERT",
        tags: ["メジャーSQ"],
        window: [-1, 2],
        note: "SQ前後ウィンドウ",
      },
    ],
    l3_overlays: [
      {
        id: "OVR-SAMPLE-EXP",
        action: "ADD",
        date: "2027-01-05",
        month: 1,
        week_zone: "W1_OPEN_NFP",
        polarity: "MINUS",
        level: "INFO",
        tags: ["期限切れサンプル"],
        expires_on: "2027-01-10",
        reason: "期限切れ除外動作確認用",
      },
    ],
  });
}

export default createSeedState2027;
