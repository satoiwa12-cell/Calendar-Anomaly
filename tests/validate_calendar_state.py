import argparse
import json
import re
import sys
from collections import defaultdict
from pathlib import Path

STATE_FILE = "state.json"
PATCH_FILE = "event_patch.json"
REPORT_FILE = "ingest_report.json"
GLOSSARY_FILE = "glossary.json"
QUARANTINE_FILE = "calendar-state.json"

SOURCE_FILES = [
    "us_macro_2027.json",
    "jp_market_2027.json",
    "jp_macro_2027.json",
    "central_banks_2027.json",
]

LAYER_NAMES = ("l1_base", "l2_calendar", "l3_overlays")

HANDOFF_TARGETS = {
    "ev_cb_2027-01-22_boj_mpm": "STATIC-2027-01-BOJ",
    "ev_cb_2027-01-28_fomc": "STATIC-2027-01-FOMC",
    "ev_jp_2027-03-12_major_sq": "STATIC-2027-03-MSQ",
}


def resolve_base_dir(explicit_dir: str | None) -> Path:
    if explicit_dir:
        return Path(explicit_dir).expanduser().resolve()

    script_dir = Path(__file__).resolve().parent
    repo_root = script_dir.parent

    candidates = [
        script_dir,
        repo_root,
        repo_root / "data",
        repo_root / "state",
        repo_root / "public",
        repo_root / "docs",
        Path.cwd().resolve(),
    ]
    for candidate in candidates:
        if (candidate / STATE_FILE).exists():
            return candidate
    return repo_root


def load_json(base_dir: Path, name: str):
    path = base_dir / name
    if not path.exists():
        return None
    return json.loads(path.read_text(encoding="utf-8"))


def collect_events(state: dict) -> list[dict]:
    layers = state.get("layers", {})
    events = []
    for layer_name in LAYER_NAMES:
        raw_list = layers.get(layer_name, [])
        if not isinstance(raw_list, list):
            continue
        for ev in raw_list:
            if isinstance(ev, dict):
                item = dict(ev)
                item["_layer"] = layer_name
                events.append(item)
    return events


def infer_event_kind(ev: dict) -> str:
    ev_id = str(ev.get("id") or "").lower()
    tags = {str(t).lower() for t in (ev.get("tags") or [])}
    title = str(ev.get("title") or "").lower()

    if "boj" in ev_id or "boj" in tags or "日銀" in title:
        return "boj"
    if "fomc" in ev_id or "fomc" in tags or "frb" in tags:
        return "fomc"
    if "cpi" in ev_id or "cpi" in tags:
        return "cpi"
    if "nfp" in ev_id or "nfp" in tags or "雇用統計" in title:
        return "nfp"
    if "ppi" in ev_id or "ppi" in tags:
        return "ppi"
    if "gdp" in ev_id or "gdp" in tags:
        return "gdp"
    if "jolts" in ev_id or "jolts" in tags:
        return "jolts"
    if "ism_mfg" in ev_id or "manufacturing" in tags:
        return "ism_mfg"
    if "ism_svc" in ev_id or "services" in tags:
        return "ism_svc"
    if "major_sq" in ev_id or "major_sq" in tags or "メジャーsq" in title:
        return "major_sq"
    if "sq" in ev_id or "sq" in tags:
        return "sq"
    if "ex_rights" in ev_id or "rights" in tags or "権利付き" in title:
        return "ex_rights"

    explicit = ev.get("category") or ev.get("type") or ev.get("kind")
    if explicit:
        return str(explicit).lower()
    return re.sub(r"[^a-z0-9_]+", "_", str(ev.get("source") or "misc").lower())


def extract_dated_records(data, file_name: str, out: dict[str, tuple[str, str]]) -> None:
    if isinstance(data, list):
        for item in data:
            if isinstance(item, dict) and item.get("id") and item.get("date"):
                out[str(item["id"])] = (file_name, str(item["date"]))
    elif isinstance(data, dict):
        for _, value in data.items():
            if isinstance(value, list):
                for item in value:
                    if isinstance(item, dict) and item.get("id") and item.get("date"):
                        out.setdefault(str(item["id"]), (file_name, str(item["date"])))
            elif isinstance(value, dict):
                extract_dated_records(value, file_name, out)


def extract_patch_ids(patch_data) -> list[str]:
    if not isinstance(patch_data, dict):
        return []
    ops = patch_data.get("ops", [])
    if not isinstance(ops, list):
        return []
    ids = []
    for op in ops:
        if isinstance(op, dict):
            ev_id = (
                op.get("id")
                or (op.get("item", {}) or {}).get("id")
                or (op.get("event", {}) or {}).get("id")
            )
            if ev_id:
                ids.append(str(ev_id))
    return ids


def main() -> int:
    parser = argparse.ArgumentParser(description="Validate state.json calendar consistency.")
    parser.add_argument(
        "--base-dir",
        default=None,
        help="Directory containing state.json and source JSON files (auto-detected if omitted).",
    )
    parser.add_argument(
        "--strict",
        action="store_true",
        help="Exit with code 1 if duplicate IDs, true same-day conflicts, or date mismatches are found.",
    )
    args = parser.parse_args()

    base_dir = resolve_base_dir(args.base_dir)
    state = load_json(base_dir, STATE_FILE)
    if state is None:
        print(f"[ERROR] {STATE_FILE} が見つかりません: {base_dir / STATE_FILE}")
        return 2

    candidate_files = [
        STATE_FILE,
        PATCH_FILE,
        REPORT_FILE,
        GLOSSARY_FILE,
        QUARANTINE_FILE,
        *SOURCE_FILES,
    ]
    loaded_files = [name for name in candidate_files if (base_dir / name).exists()]

    disabled_ids = [str(x) for x in (state.get("disabled_ids") or [])]
    disabled_set = set(disabled_ids)

    events = collect_events(state)
    events_by_id = {str(e.get("id")): e for e in events if e.get("id")}
    active_events = [e for e in events if str(e.get("id")) not in disabled_set]

    # 1. state.json 内の重複ID
    id_layers = defaultdict(list)
    for e in events:
        eid = e.get("id")
        if eid:
            id_layers[str(eid)].append(e["_layer"])
    dup_ids = {k: v for k, v in id_layers.items() if len(v) > 1}

    # 2. event_patch.json とのID重複
    patch_data = load_json(base_dir, PATCH_FILE)
    patch_ids = extract_patch_ids(patch_data)
    existing_ids = set(events_by_id.keys())
    patch_overlap_ids = sorted({pid for pid in patch_ids if pid in existing_ids})

    # 3. 同日衝突（有効分）:
    #    - 同一 kind（例: 同日に boj が2件、cpi が2件、sq が2件）
    #    - STATIC-* が有効のまま残っている同日衝突
    by_date_kind = defaultdict(list)
    for e in active_events:
        date_val = e.get("date")
        if not date_val:
            continue
        kind = infer_event_kind(e)
        by_date_kind[(str(date_val), kind)].append(str(e.get("id")))

    same_day_kind_conflicts = {
        f"{d} | {k}": ids for (d, k), ids in by_date_kind.items() if len(ids) > 1
    }

    active_static_same_day = {}
    by_date_all_active = defaultdict(list)
    for e in active_events:
        if e.get("date"):
            by_date_all_active[str(e["date"])].append(str(e.get("id")))
    for d, ids in by_date_all_active.items():
        if any(i.startswith("STATIC-") for i in ids) and len(ids) > 1:
            active_static_same_day[d] = ids

    # 4. STATIC無効化済みだが、引き継ぎ先 ev_* に window が無いチェック
    missing_handoff_windows = []
    for dst_id, src_id in HANDOFF_TARGETS.items():
        src_ev = events_by_id.get(src_id)
        dst_ev = events_by_id.get(dst_id)
        if src_ev and "window" in src_ev and dst_ev and "window" not in dst_ev:
            missing_handoff_windows.append((src_id, dst_id))

    # 5. 外部ソースとの日付照合
    source_dates: dict[str, tuple[str, str]] = {}
    for sf in SOURCE_FILES:
        data = load_json(base_dir, sf)
        if data is not None:
            extract_dated_records(data, sf, source_dates)

    date_mismatches = []
    for e in active_events:
        eid = e.get("id")
        edate = e.get("date")
        if eid and edate and str(eid) in source_dates:
            sf, sdate = source_dates[str(eid)]
            if str(edate) != sdate:
                date_mismatches.append((str(eid), sf, str(edate), sdate))

    # 6. 監視メタ・隔離確認
    report = load_json(base_dir, REPORT_FILE) or {}
    calendar_state_present = (base_dir / QUARANTINE_FILE).exists()

    print(f"=== 検証レポート ({STATE_FILE} 基準) ===")
    print(f"基準フォルダ: {base_dir}")
    print(f"検出ファイル数: {len(loaded_files)} -> {', '.join(loaded_files)}")
    print(f"schema_version: {state.get('schema_version')} / mode: {state.get('mode')}")
    print(f"総イベント数: {len(events)} / disabled_ids数: {len(disabled_set)} / 有効数: {len(active_events)}")
    print(f"ingest_report status: {report.get('status', 'missing')}")
    print(f"{QUARANTINE_FILE} 残留警告: {calendar_state_present}")
    print(f"重複ID (state内): {dup_ids}")
    print(f"{PATCH_FILE} 既存ID重複件数: {len(patch_overlap_ids)}")
    print(f"同日・同種別衝突 (有効): {same_day_kind_conflicts}")
    print(f"有効STATIC同日衝突: {active_static_same_day}")
    print(f"window引き継ぎ漏れ: {missing_handoff_windows}")
    print(f"外部ソース日付不一致: {date_mismatches}")

    has_issues = bool(
        dup_ids
        or same_day_kind_conflicts
        or active_static_same_day
        or missing_handoff_windows
        or date_mismatches
    )
    if args.strict and has_issues:
        print("[FAIL] --strict モードで不整合を検出しました。")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
