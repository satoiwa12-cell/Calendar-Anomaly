import json
import shutil
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
STATE_PATH = BASE_DIR / "state.json"

DISABLED_TARGETS = [
    "STATIC-2027-01-BOJ",
    "STATIC-2027-01-FOMC",
    "STATIC-2027-02-NFP",
    "STATIC-2027-02-CPI",
    "STATIC-2027-03-MSQ",
]

WINDOW_HANDOFFS = {
    "STATIC-2027-01-BOJ": "ev_cb_2027-01-22_boj_mpm",
    "STATIC-2027-01-FOMC": "ev_cb_2027-01-28_fomc",
    "STATIC-2027-03-MSQ": "ev_jp_2027-03-12_major_sq",
}


def main() -> None:
    if not STATE_PATH.exists():
        raise FileNotFoundError(f"{STATE_PATH} が見つかりません")

    backup_path = BASE_DIR / "state.json.bak"
    shutil.copy2(STATE_PATH, backup_path)

    state = json.loads(STATE_PATH.read_text(encoding="utf-8"))
    disabled = list(dict.fromkeys(state.get("disabled_ids") or []))

    layers = state.setdefault("layers", {})
    l2 = layers.setdefault("l2_calendar", [])
    by_id = {ev.get("id"): ev for ev in l2 if isinstance(ev, dict) and ev.get("id")}

    # window の引き継ぎ（対象 ev_* に window が未設定の場合のみ）
    for src_id, dst_id in WINDOW_HANDOFFS.items():
        src_ev = by_id.get(src_id)
        dst_ev = by_id.get(dst_id)
        if src_ev and dst_ev and "window" in src_ev and "window" not in dst_ev:
            dst_ev["window"] = src_ev["window"]

    # disabled_ids 追加
    for target_id in DISABLED_TARGETS:
        if target_id not in disabled:
            disabled.append(target_id)
    state["disabled_ids"] = disabled

    STATE_PATH.write_text(
        json.dumps(state, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(f"バックアップ作成: {backup_path}")
    print(f"disabled_ids 件数: {len(disabled)}")


if __name__ == "__main__":
    main()

