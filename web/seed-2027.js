// ============================================================================
// seed-2027.js - 2027 Master Data, Seed Builder & Non-Destructive Migration
// ============================================================================
import { CoreMod } from "./engine.js";

export const SEED_VERSION_2027 = "2027.1";

function zoneFromDate(dateStr) {
  const day = Number(dateStr.slice(8, 10));
  if (day <= 7) return "W1_OPEN_NFP";
  if (day <= 14) return "W2_SQ_CPI";
  if (day <= 21) return "W3_CENTRAL";
  return "W4_CLOSE_DIV";
}

export function build2027MasterL2Events() {
  const raw = [
    // BOJ 8回
    { id: "ev_cb_2027-01-22_boj_mpm", date: "2027-01-22", title: "BOJ 金融政策決定会合（展望レポート）", level: "ALERT", polarity: "BOTH", tags: ["central_bank", "boj", "jp", "outlook"], note: "会合日: 2027-01-21〜22" },
    { id: "ev_cb_2027-03-18_boj_mpm", date: "2027-03-18", title: "BOJ 金融政策決定会合", level: "ALERT", polarity: "BOTH", tags: ["central_bank", "boj", "jp"], note: "会合日: 2027-03-17〜18" },
    { id: "ev_cb_2027-04-28_boj_mpm", date: "2027-04-28", title: "BOJ 金融政策決定会合（展望レポート）", level: "ALERT", polarity: "BOTH", tags: ["central_bank", "boj", "jp", "outlook"], note: "会合日: 2027-04-27〜28" },
    { id: "ev_cb_2027-06-11_boj_mpm", date: "2027-06-11", title: "BOJ 金融政策決定会合", level: "ALERT", polarity: "BOTH", tags: ["central_bank", "boj", "jp"], note: "会合日: 2027-06-10〜11" },
    { id: "ev_cb_2027-07-22_boj_mpm", date: "2027-07-22", title: "BOJ 金融政策決定会合（展望レポート）", level: "ALERT", polarity: "BOTH", tags: ["central_bank", "boj", "jp", "outlook"], note: "会合日: 2027-07-21〜22" },
    { id: "ev_cb_2027-09-22_boj_mpm", date: "2027-09-22", title: "BOJ 金融政策決定会合", level: "ALERT", polarity: "BOTH", tags: ["central_bank", "boj", "jp"], note: "会合日: 2027-09-21〜22" },
    { id: "ev_cb_2027-10-29_boj_mpm", date: "2027-10-29", title: "BOJ 金融政策決定会合（展望レポート）", level: "ALERT", polarity: "BOTH", tags: ["central_bank", "boj", "jp", "outlook"], note: "会合日: 2027-10-28〜29" },
    { id: "ev_cb_2027-12-17_boj_mpm", date: "2027-12-17", title: "BOJ 金融政策決定会合", level: "ALERT", polarity: "BOTH", tags: ["central_bank", "boj", "jp"], note: "会合日: 2027-12-16〜17" },
    // FOMC 8回
    { id: "ev_cb_2027-01-28_fomc", date: "2027-01-28", title: "FOMC 政策金利発表 (04:00 JST)", level: "ALERT", polarity: "BOTH", tags: ["central_bank", "fomc", "us"], note: "冬時間・米会合1/26〜27" },
    { id: "ev_cb_2027-03-18_fomc", date: "2027-03-18", title: "FOMC 政策金利発表 (03:00 JST)", level: "ALERT", polarity: "BOTH", tags: ["central_bank", "fomc", "us"], note: "夏時間・米会合3/16〜17" },
    { id: "ev_cb_2027-04-29_fomc", date: "2027-04-29", title: "FOMC 政策金利発表 (03:00 JST)", level: "ALERT", polarity: "BOTH", tags: ["central_bank", "fomc", "us"], note: "夏時間・米会合4/27〜28" },
    { id: "ev_cb_2027-06-10_fomc", date: "2027-06-10", title: "FOMC 政策金利発表 (03:00 JST)", level: "ALERT", polarity: "BOTH", tags: ["central_bank", "fomc", "us"], note: "夏時間・米会合6/8〜9" },
    { id: "ev_cb_2027-07-29_fomc", date: "2027-07-29", title: "FOMC 政策金利発表 (03:00 JST)", level: "ALERT", polarity: "BOTH", tags: ["central_bank", "fomc", "us"], note: "夏時間・米会合7/27〜28" },
    { id: "ev_cb_2027-09-16_fomc", date: "2027-09-16", title: "FOMC 政策金利発表 (03:00 JST)", level: "ALERT", polarity: "BOTH", tags: ["central_bank", "fomc", "us"], note: "夏時間・米会合9/14〜15" },
    { id: "ev_cb_2027-10-27_fomc_strategy", date: "2027-10-27", title: "FOMC 戦略議論会合（政策決定なし）", level: "WARN", polarity: "BOTH", tags: ["central_bank", "fomc", "us", "strategy"], note: "2026-11-12改定反映" },
    { id: "ev_cb_2027-11-18_fomc", date: "2027-11-18", title: "FOMC 政策金利発表 (04:00 JST / 年内最終)", level: "ALERT", polarity: "BOTH", tags: ["central_bank", "fomc", "us"], note: "冬時間・12月会合なし" },
    // JP SQ 12回
    { id: "ev_jp_2027-01-08_sq", date: "2027-01-08", title: "JP ミニSQ", level: "WARN", polarity: "BOTH", tags: ["jp", "sq"], note: "第2金曜" },
    { id: "ev_jp_2027-02-12_sq", date: "2027-02-12", title: "JP ミニSQ", level: "WARN", polarity: "BOTH", tags: ["jp", "sq"], note: "第2金曜" },
    { id: "ev_jp_2027-03-12_major_sq", date: "2027-03-12", title: "JP メジャーSQ", level: "ALERT", polarity: "BOTH", tags: ["jp", "sq", "major_sq"], note: "同時清算" },
    { id: "ev_jp_2027-04-09_sq", date: "2027-04-09", title: "JP ミニSQ", level: "WARN", polarity: "BOTH", tags: ["jp", "sq"], note: "第2金曜" },
    { id: "ev_jp_2027-05-14_sq", date: "2027-05-14", title: "JP ミニSQ", level: "WARN", polarity: "BOTH", tags: ["jp", "sq"], note: "第2金曜" },
    { id: "ev_jp_2027-06-11_major_sq", date: "2027-06-11", title: "JP メジャーSQ", level: "ALERT", polarity: "BOTH", tags: ["jp", "sq", "major_sq"], note: "同時清算" },
    { id: "ev_jp_2027-07-09_sq", date: "2027-07-09", title: "JP ミニSQ", level: "WARN", polarity: "BOTH", tags: ["jp", "sq"], note: "第2金曜" },
    { id: "ev_jp_2027-08-13_sq", date: "2027-08-13", title: "JP ミニSQ", level: "WARN", polarity: "BOTH", tags: ["jp", "sq"], note: "第2金曜" },
    { id: "ev_jp_2027-09-10_major_sq", date: "2027-09-10", title: "JP メジャーSQ", level: "ALERT", polarity: "BOTH", tags: ["jp", "sq", "major_sq"], note: "同時清算" },
    { id: "ev_jp_2027-10-08_sq", date: "2027-10-08", title: "JP ミニSQ", level: "WARN", polarity: "BOTH", tags: ["jp", "sq"], note: "第2金曜" },
    { id: "ev_jp_2027-11-12_sq", date: "2027-11-12", title: "JP ミニSQ", level: "WARN", polarity: "BOTH", tags: ["jp", "sq"], note: "第2金曜" },
    { id: "ev_jp_2027-12-10_major_sq", date: "2027-12-10", title: "JP メジャーSQ", level: "ALERT", polarity: "BOTH", tags: ["jp", "sq", "major_sq"], note: "同時清算" },
    // JP 権利付き最終日 12回
    { id: "ev_jp_2027-01-27_ex_rights_last", date: "2027-01-27", title: "JP 権利付き最終日（1月末）", level: "INFO", polarity: "BOTH", tags: ["jp", "dividend", "rights"], note: "monex_2027" },
    { id: "ev_jp_2027-02-24_ex_rights_last", date: "2027-02-24", title: "JP 権利付き最終日（2月末）", level: "INFO", polarity: "BOTH", tags: ["jp", "dividend", "rights"], note: "monex_2027" },
    { id: "ev_jp_2027-03-29_ex_rights_last", date: "2027-03-29", title: "JP 権利付き最終日（3月末本決算集中）", level: "ALERT", polarity: "BOTH", tags: ["jp", "dividend", "rights"], note: "monex_2027" },
    { id: "ev_jp_2027-04-27_ex_rights_last", date: "2027-04-27", title: "JP 権利付き最終日（4月末）", level: "INFO", polarity: "BOTH", tags: ["jp", "dividend", "rights"], note: "monex_2027" },
    { id: "ev_jp_2027-05-27_ex_rights_last", date: "2027-05-27", title: "JP 権利付き最終日（5月末）", level: "INFO", polarity: "BOTH", tags: ["jp", "dividend", "rights"], note: "monex_2027" },
    { id: "ev_jp_2027-06-28_ex_rights_last", date: "2027-06-28", title: "JP 権利付き最終日（6月末）", level: "INFO", polarity: "BOTH", tags: ["jp", "dividend", "rights"], note: "monex_2027" },
    { id: "ev_jp_2027-07-28_ex_rights_last", date: "2027-07-28", title: "JP 権利付き最終日（7月末）", level: "INFO", polarity: "BOTH", tags: ["jp", "dividend", "rights"], note: "monex_2027" },
    { id: "ev_jp_2027-08-27_ex_rights_last", date: "2027-08-27", title: "JP 権利付き最終日（8月末）", level: "INFO", polarity: "BOTH", tags: ["jp", "dividend", "rights"], note: "monex_2027" },
    { id: "ev_jp_2027-09-28_ex_rights_last", date: "2027-09-28", title: "JP 権利付き最終日（9月末中間決算集中）", level: "ALERT", polarity: "BOTH", tags: ["jp", "dividend", "rights"], note: "monex_2027" },
    { id: "ev_jp_2027-10-27_ex_rights_last", date: "2027-10-27", title: "JP 権利付き最終日（10月末）", level: "INFO", polarity: "BOTH", tags: ["jp", "dividend", "rights"], note: "monex_2027" },
    { id: "ev_jp_2027-11-26_ex_rights_last", date: "2027-11-26", title: "JP 権利付き最終日（11月末）", level: "INFO", polarity: "BOTH", tags: ["jp", "dividend", "rights"], note: "monex_2027" },
    { id: "ev_jp_2027-12-28_ex_rights_last", date: "2027-12-28", title: "JP 権利付き最終日（12月末）", level: "WARN", polarity: "BOTH", tags: ["jp", "dividend", "rights"], note: "monex_2027" },
    // US 主要指標
    { id: "ev_us_2027-01-05_ism_mfg", date: "2027-01-05", title: "US ISM Manufacturing PMI", level: "ALERT", polarity: "BOTH", tags: ["us", "ism", "fred_fallback"], note: "ism_2027" },
    { id: "ev_us_2027-01-07_ism_svc", date: "2027-01-07", title: "US ISM Services PMI", level: "ALERT", polarity: "BOTH", tags: ["us", "ism", "fred_fallback"], note: "ism_2027" },
    { id: "ev_us_2027-01-13_cpi_r10", date: "2027-01-13", title: "US CPI Release", level: "ALERT", polarity: "BOTH", tags: ["us", "cpi", "fred_r10"], note: "bls_2027" },
    { id: "ev_us_2027-01-28_gdp_r53", date: "2027-01-28", title: "US GDP Release (Q4 2026 Adv)", level: "WARN", polarity: "BOTH", tags: ["us", "gdp", "fred_r53"], note: "bea_2027" },
    { id: "ev_us_2027-02-05_nfp_r50", date: "2027-02-05", title: "US Employment Situation (NFP)", level: "ALERT", polarity: "BOTH", tags: ["us", "nfp", "fred_r50"], note: "bls_2027" },
    { id: "ev_us_2027-02-11_cpi_r10", date: "2027-02-11", title: "US CPI Release", level: "ALERT", polarity: "BOTH", tags: ["us", "cpi", "fred_r10"], note: "bls_2027" },
    { id: "ev_us_2027-03-10_cpi_r10", date: "2027-03-10", title: "US CPI Release", level: "ALERT", polarity: "BOTH", tags: ["us", "cpi", "fred_r10"], note: "bls_2027" },
    { id: "ev_us_2027-04-13_cpi_r10", date: "2027-04-13", title: "US CPI Release", level: "ALERT", polarity: "BOTH", tags: ["us", "cpi", "fred_r10"], note: "bls_2027" },
    { id: "ev_us_2027-05-07_nfp_r50", date: "2027-05-07", title: "US Employment Situation (NFP)", level: "ALERT", polarity: "BOTH", tags: ["us", "nfp", "fred_r50"], note: "bls_2027" },
    { id: "ev_us_2027-05-12_cpi_r10", date: "2027-05-12", title: "US CPI Release", level: "ALERT", polarity: "BOTH", tags: ["us", "cpi", "fred_r10"], note: "bls_2027" },
    { id: "ev_us_2027-06-04_nfp_r50", date: "2027-06-04", title: "US Employment Situation (NFP)", level: "ALERT", polarity: "BOTH", tags: ["us", "nfp", "fred_r50"], note: "bls_2027" },
    { id: "ev_us_2027-06-10_cpi_r10", date: "2027-06-10", title: "US CPI Release", level: "ALERT", polarity: "BOTH", tags: ["us", "cpi", "fred_r10"], note: "bls_2027" },
    { id: "ev_us_2027-07-14_cpi_r10", date: "2027-07-14", title: "US CPI Release", level: "ALERT", polarity: "BOTH", tags: ["us", "cpi", "fred_r10"], note: "bls_2027" },
    { id: "ev_us_2027-08-11_cpi_r10", date: "2027-08-11", title: "US CPI Release", level: "ALERT", polarity: "BOTH", tags: ["us", "cpi", "fred_r10"], note: "bls_2027" },
    { id: "ev_us_2027-09-03_nfp_r50", date: "2027-09-03", title: "US Employment Situation (NFP)", level: "ALERT", polarity: "BOTH", tags: ["us", "nfp", "fred_r50"], note: "bls_2027" },
    { id: "ev_us_2027-09-14_cpi_r10", date: "2027-09-14", title: "US CPI Release", level: "ALERT", polarity: "BOTH", tags: ["us", "cpi", "fred_r10"], note: "bls_2027" },
    { id: "ev_us_2027-10-14_cpi_r10", date: "2027-10-14", title: "US CPI Release", level: "ALERT", polarity: "BOTH", tags: ["us", "cpi", "fred_r10"], note: "bls_2027" },
    { id: "ev_us_2027-11-10_cpi_r10", date: "2027-11-10", title: "US CPI Release", level: "ALERT", polarity: "BOTH", tags: ["us", "cpi", "fred_r10"], note: "bls_2027" },
    { id: "ev_us_2027-12-10_cpi_r10", date: "2027-12-10", title: "US CPI Release", level: "ALERT", polarity: "BOTH", tags: ["us", "cpi", "fred_r10"], note: "bls_2027" },
    // JP 実質GDP
    { id: "ev_jp_2027-02-15_gdp_1qe", date: "2027-02-15", title: "JP 実質GDP 1次速報 (08:50 JST)", level: "ALERT", polarity: "BOTH", tags: ["jp", "gdp", "cao"], note: "cao_2027" },
    { id: "ev_jp_2027-03-09_gdp_2qe", date: "2027-03-09", title: "JP 実質GDP 2次速報 (08:50 JST)", level: "WARN", polarity: "BOTH", tags: ["jp", "gdp", "cao"], note: "cao_2027" },
    { id: "ev_jp_2027-06-08_gdp_2qe", date: "2027-06-08", title: "JP 実質GDP 2次速報 (08:50 JST)", level: "WARN", polarity: "BOTH", tags: ["jp", "gdp", "cao"], note: "cao_2027" },
  ];

  const seen = new Set();
  return raw
    .filter((ev) => {
      if (!ev?.id || seen.has(ev.id)) return false;
      seen.add(ev.id);
      return true;
    })
    .map((ev) => ({ ...ev, month: Number(ev.date.slice(5, 7)), week_zone: zoneFromDate(ev.date) }));
}

export function createSeedState() {
  return {
    schema_version: "2.1.0",
    mode: "alert_only",
    meta: { active_year: 2027, seed_version: SEED_VERSION_2027, updated_at: "2027-01-01T00:00:00Z" },
    disabled_ids: [],
    glossary_overrides: [],
    l1_base: [
      { id: "L1-01-NISA", month: 1, week_zone: "W1_OPEN_NFP", polarity: "PLUS", level: "WARN", tags: ["NISA"], note: "年初需給・資金流入警戒" },
      { id: "L1-01-SQ", month: 1, week_zone: "W2_SQ_CPI", polarity: "BOTH", level: "ALERT", tags: ["SQ"], note: "メジャーSQ警戒" },
    ],
    l2_calendar: build2027MasterL2Events(),
    l3_overlays: [
      { id: "OVR-SAMPLE-EXP", action: "ADD", date: "2027-01-05", month: 1, week_zone: "W1_OPEN_NFP", polarity: "MINUS", level: "INFO", tags: ["期限切れサンプル"], expires_on: "2027-01-10", reason: "期限切れ除外動作確認用" },
    ],
  };
}

export function migrateLoadedState(loadedState, seedState) {
  if (loadedState?.meta?.seed_version === SEED_VERSION_2027) return loadedState;
  const merged = CoreMod.deepClone(loadedState);
  merged.meta = { ...(merged.meta || {}), active_year: 2027, seed_version: SEED_VERSION_2027 };
  const existingIds = new Set((merged.l2_calendar || []).map((x) => x.id));
  merged.l2_calendar = [...(merged.l2_calendar || []), ...seedState.l2_calendar.filter((ev) => !existingIds.has(ev.id))];
  return merged;
}

