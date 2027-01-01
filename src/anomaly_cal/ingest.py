"""Event calendar ingestion adapter for Alert-Only Market Calendar.

Produces normalized dry_run_patch-compatible JSON without mutating SSOT directly.
Supports:
- Static 2027 master files (central_banks / jp_macro / jp_market / us_macro)
- FRED API (fred/release/dates with include_release_dates_with_no_data=true)
- J-Quants API (calendar/earnings-date with free-tier 12-week delay handling)
- Optional auxiliary calendar API (opt-in only, non-blocking on failure)
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass, field
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

from anomaly_cal.engine import ALLOWED_LAYERS, dry_run_patch, validate_state

JST = ZoneInfo("Asia/Tokyo")
DEFAULT_FRED_RELEASES = {
    10: ("US CPI", "high"),
    50: ("US Employment Situation (NFP)", "high"),
    53: ("US GDP", "medium"),
}
DEFAULT_STATIC_MASTERS = [
    Path("data/central_banks_2027.json"),
    Path("data/jp_macro_2027.json"),
    Path("data/jp_market_2027.json"),
    Path("data/us_macro_2027.json"),
]

LEVEL_MAP = {
    "ALERT": "ALERT",
    "HIGH": "ALERT",
    "WARN": "WARN",
    "MEDIUM": "WARN",
    "INFO": "INFO",
    "LOW": "INFO",
}
POLARITY_MAP = {
    "PLUS": "PLUS",
    "MINUS": "MINUS",
    "BOTH": "BOTH",
}


@dataclass
class SourceReport:
    name: str
    status: str  # ok | degraded | skipped | error
    fetched: int = 0
    warnings: list[str] = field(default_factory=list)
    error: str | None = None


def _slug(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "_", text.lower()).strip("_") or "event"


def make_event_id(source: str, date_str: str, key: str) -> str:
    return f"ev_{_slug(source)}_{date_str}_{_slug(key)}"


def utc_to_jst_date(iso_or_date: str) -> str:
    raw = iso_or_date.strip()
    if len(raw) == 10:
        return raw
    normalized = raw.replace("Z", "+00:00")
    dt = datetime.fromisoformat(normalized)
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(JST).date().isoformat()


def _week_zone_from_date(date_str: str) -> str | None:
    if len(date_str) != 10:
        return None
    try:
        day = date.fromisoformat(date_str).day
    except ValueError:
        return None
    if day <= 7:
        return "W1_OPEN_NFP"
    if day <= 14:
        return "W2_SQ_CPI"
    if day <= 21:
        return "W3_CENTRAL"
    return "W4_CLOSE_DIV"


def normalize_event_record(
    row: dict[str, Any],
    *,
    default_source: str,
    default_layer: str = "l2_calendar",
    default_level: str = "INFO",
    default_polarity: str = "BOTH",
) -> dict[str, Any]:
    date_str = str(row["date"]).strip()
    title = str(row.get("title") or "").strip()
    ev_id = str(row.get("id") or make_event_id(default_source, date_str, title or "event"))

    raw_layer = row.get("source_layer") or row.get("layer") or default_layer
    layer = raw_layer if raw_layer in ALLOWED_LAYERS else "l2_calendar"

    raw_level = str(row.get("level") or default_level).strip().upper()
    level = LEVEL_MAP.get(raw_level, "INFO")

    raw_polarity = str(row.get("polarity") or default_polarity).strip().upper()
    polarity = POLARITY_MAP.get(raw_polarity, "BOTH")

    note = str(row.get("note") or "").strip()
    if title and not note:
        merged_note = title
    elif title and note and title not in note:
        merged_note = f"{title} / {note}"
    else:
        merged_note = note

    record: dict[str, Any] = {
        "id": ev_id,
        "source_layer": layer,
        "date": date_str,
        "title": title or ev_id,
        "level": level,
        "polarity": polarity,
        "tags": list(row.get("tags") or [default_source]),
        "source": str(row.get("source") or default_source),
        "note": merged_note,
    }
    if len(date_str) == 10:
        try:
            dt = date.fromisoformat(date_str)
            record["month"] = row.get("month") if row.get("month") is not None else dt.month
            record["week_zone"] = row.get("week_zone") or _week_zone_from_date(date_str)
        except ValueError:
            pass
    if "window" in row:
        record["window"] = row["window"]
    if "expires_on" in row:
        record["expires_on"] = row["expires_on"]
    return record


def _http_get_json(url: str, headers: dict[str, str] | None = None, timeout: int = 15) -> Any:
    req = urllib.request.Request(url, headers=headers or {"User-Agent": "anomaly-cal-ingest/1.0"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def load_central_banks(path: Path | None) -> tuple[list[dict[str, Any]], SourceReport]:
    if path is None or not path.exists():
        return [], SourceReport("central_banks", "skipped", warnings=["central banks master not found"])
    doc = json.loads(path.read_text(encoding="utf-8"))
    events: list[dict[str, Any]] = []
    warnings: list[str] = []
    for row in doc.get("events", []):
        if not isinstance(row, dict) or not row.get("date"):
            warnings.append(f"{path.name}: skipped malformed event row")
            continue
        events.append(
            normalize_event_record(
                row,
                default_source="central_banks_master",
                default_layer="l2_calendar",
                default_level="ALERT",
                default_polarity="BOTH",
            )
        )
    status = "degraded" if warnings else "ok"
    return events, SourceReport("central_banks", status, fetched=len(events), warnings=warnings)


def load_static_masters(paths: list[Path]) -> tuple[list[dict[str, Any]], SourceReport]:
    events: list[dict[str, Any]] = []
    warnings: list[str] = []
    loaded_files = 0

    for path in paths:
        if not path.exists():
            warnings.append(f"static master not found: {path}")
            continue
        doc = json.loads(path.read_text(encoding="utf-8"))
        loaded_files += 1
        stem = path.stem
        for row in doc.get("events", []):
            if not isinstance(row, dict) or not row.get("date"):
                warnings.append(f"{path.name}: skipped malformed event row")
                continue
            events.append(
                normalize_event_record(
                    row,
                    default_source=stem,
                    default_layer="l2_calendar",
                    default_level="INFO",
                    default_polarity="BOTH",
                )
            )

    if loaded_files == 0:
        return [], SourceReport("static_masters_2027", "skipped", warnings=warnings or ["no master files"])
    status = "degraded" if warnings else "ok"
    return events, SourceReport("static_masters_2027", status, fetched=len(events), warnings=warnings)


def fetch_fred_releases(
    api_key: str | None,
    releases: dict[int, tuple[str, str]] | None = None,
    include_past_diagnostics: bool = True,
    sort_order: str = "desc",
    limit: int = 10000,
    offset: int = 0,
) -> tuple[list[dict[str, Any]], SourceReport]:
    if not api_key:
        return [], SourceReport("fred", "skipped", warnings=["FRED_API_KEY not set"])

    target_releases = releases or DEFAULT_FRED_RELEASES
    events: list[dict[str, Any]] = []
    warnings: list[str] = []
    today_str = datetime.now(JST).date().isoformat()
    safe_limit = max(1, min(int(limit), 10000))
    safe_offset = max(0, int(offset))
    safe_sort = sort_order.lower() if sort_order.lower() in {"asc", "desc"} else "desc"

    for release_id, (label, level) in target_releases.items():
        params = urllib.parse.urlencode({
            "release_id": release_id,
            "api_key": api_key,
            "file_type": "json",
            "include_release_dates_with_no_data": "true",
            "sort_order": safe_sort,
            "limit": safe_limit,
            "offset": safe_offset,
        })
        url = f"https://api.stlouisfed.org/fred/release/dates?{params}"
        try:
            payload = _http_get_json(url)
        except urllib.error.HTTPError as exc:
            detail = ""
            try:
                detail = exc.read().decode("utf-8", errors="replace").strip()
            except Exception:
                pass
            msg = f"release_id={release_id} fetch failed: HTTP {exc.code} {exc.reason}"
            if detail:
                msg += f" ({detail})"
            warnings.append(msg)
            continue
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
            warnings.append(f"release_id={release_id} fetch failed: {exc}")
            continue

        raw_rows = payload.get("release_dates", [])
        raw_dates = [str(r.get("date", "")) for r in raw_rows if r.get("date")]
        max_date = max(raw_dates) if raw_dates else None
        min_date = min(raw_dates) if raw_dates else None
        future_count = 0

        for date_str in raw_dates:
            if date_str < today_str:
                continue
            future_count += 1
            ev_id = make_event_id("fred", date_str, f"r{release_id}")
            events.append(
                normalize_event_record(
                    {
                        "id": ev_id,
                        "source_layer": "l2_calendar",
                        "date": date_str,
                        "title": f"{label} Release",
                        "level": level,
                        "polarity": "BOTH",
                        "tags": ["fred", f"release_{release_id}", "us"],
                        "source": "fred_api",
                    },
                    default_source="fred_api",
                    default_layer="l2_calendar",
                    default_level=level,
                    default_polarity="BOTH",
                )
            )

        if future_count == 0 and include_past_diagnostics:
            warnings.append(
                f"release_id={release_id} ({label}): 0 upcoming dates >= {today_str} "
                f"(sort={safe_sort}, limit={safe_limit}, offset={safe_offset}, "
                f"raw_count={len(raw_dates)}, min_date={min_date}, max_date={max_date})"
            )

    if any("fetch failed:" in w for w in warnings):
        status = "degraded" if events else "error"
    elif warnings:
        status = "degraded"
    else:
        status = "ok"
    return events, SourceReport("fred", status, fetched=len(events), warnings=warnings)


def fetch_jquants_calendar(
    api_key: str | None,
    plan_tier: str = "free",
) -> tuple[list[dict[str, Any]], SourceReport]:
    if not api_key:
        return [], SourceReport("jquants", "skipped", warnings=["JQUANTS_API_KEY not set"])

    headers = {"x-api-key": api_key, "Accept": "application/json"}
    events: list[dict[str, Any]] = []
    warnings: list[str] = []

    try:
        cal_data = _http_get_json("https://api.jquants.com/v2/markets/calendar", headers=headers)
        for row in cal_data.get("calendar", []):
            if str(row.get("HolidayDivision", "")) == "0":
                continue
            date_str = str(row.get("Date", ""))
            if not date_str:
                continue
            events.append(
                normalize_event_record(
                    {
                        "id": make_event_id("jquants", date_str, "holiday"),
                        "source_layer": "l2_calendar",
                        "date": date_str,
                        "title": "JP Market Holiday",
                        "level": "INFO",
                        "polarity": "BOTH",
                        "tags": ["jquants", "holiday", "jp"],
                        "source": "jquants_api",
                    },
                    default_source="jquants_api",
                    default_layer="l2_calendar",
                    default_level="INFO",
                    default_polarity="BOTH",
                )
            )
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
        warnings.append(f"markets/calendar failed: {exc}")

    if plan_tier.lower() == "free":
        warnings.append("J-Quants free plan has 12-week earnings-date delay; skipped future earnings sync")
        status = "degraded" if events or warnings else "skipped"
        return events, SourceReport("jquants", status, fetched=len(events), warnings=warnings)

    status = "ok" if not warnings else "degraded"
    return events, SourceReport("jquants", status, fetched=len(events), warnings=warnings)


def fetch_aux_calendar(enabled: bool, api_url: str | None) -> tuple[list[dict[str, Any]], SourceReport]:
    if not enabled or not api_url:
        return [], SourceReport("aux_api", "skipped", warnings=["auxiliary API disabled"])
    try:
        data = _http_get_json(api_url)
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
        return [], SourceReport("aux_api", "degraded", warnings=[f"aux API failed: {exc}"])

    events: list[dict[str, Any]] = []
    rows = data if isinstance(data, list) else data.get("events", [])
    for row in rows if isinstance(rows, list) else []:
        raw_time = str(row.get("time_utc") or row.get("date") or "")
        if not raw_time:
            continue
        date_str = utc_to_jst_date(raw_time)
        title = str(row.get("title") or row.get("event") or "aux_event")
        events.append(
            normalize_event_record(
                {
                    "id": make_event_id("aux", date_str, title),
                    "source_layer": "l3_overlays",
                    "date": date_str,
                    "title": title,
                    "level": str(row.get("importance") or "WARN"),
                    "polarity": "BOTH",
                    "tags": ["aux", "unverified_feed"],
                    "source": "aux_calendar_api",
                    "expires_on": row.get("expires_on") or date_str,
                },
                default_source="aux_calendar_api",
                default_layer="l3_overlays",
                default_level="WARN",
                default_polarity="BOTH",
            )
        )
    return events, SourceReport("aux_api", "ok", fetched=len(events))


def build_patch_ops(state: dict[str, Any], events: list[dict[str, Any]]) -> list[dict[str, Any]]:
    existing_ids: set[str] = set()
    layers_obj = state.get("layers") if isinstance(state.get("layers"), dict) else {}
    for layer in ALLOWED_LAYERS:
        for container in (layers_obj.get(layer, []), state.get(layer, [])):
            if not isinstance(container, list):
                continue
            for item in container:
                if isinstance(item, dict) and isinstance(item.get("id"), str):
                    existing_ids.add(item["id"])

    ops: list[dict[str, Any]] = []
    seen_batch_ids: set[str] = set()
    for ev in events:
        ev_id = ev["id"]
        if ev_id in existing_ids or ev_id in seen_batch_ids:
            continue
        seen_batch_ids.add(ev_id)
        layer = ev.get("source_layer", "l2_calendar")
        if layer not in ALLOWED_LAYERS:
            layer = "l2_calendar"
        payload = {k: v for k, v in ev.items() if k != "source_layer"}
        ops.append({
            "op": "ADD",
            "id": ev_id,
            "layer": layer,
            "item": payload,
        })
    return ops


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Ingest market calendar events into dry-run patch JSON.")
    parser.add_argument("--state", required=True, type=Path)
    parser.add_argument("--central-banks", type=Path, default=Path("data/central_banks_2027.json"))
    parser.add_argument(
        "--static-masters",
        nargs="*",
        type=Path,
        default=DEFAULT_STATIC_MASTERS,
        help="Static 2027 master JSON files to merge as l2_calendar candidates",
    )
    parser.add_argument("--out-patch", required=True, type=Path)
    parser.add_argument("--report", required=True, type=Path)
    parser.add_argument("--jquants-plan", default=os.environ.get("JQUANTS_PLAN", "free"))
    parser.add_argument("--enable-aux", action="store_true", default=os.environ.get("ENABLE_AUX_CALENDAR_API") == "1")
    parser.add_argument("--fred-sort", default=os.environ.get("FRED_SORT_ORDER", "desc"))
    parser.add_argument("--fred-limit", type=int, default=int(os.environ.get("FRED_LIMIT", "10000")))
    parser.add_argument("--fred-offset", type=int, default=int(os.environ.get("FRED_OFFSET", "0")))
    args = parser.parse_args(argv)

    state = json.loads(args.state.read_text(encoding="utf-8"))
    state_errors = validate_state(state)
    if state_errors:
        report = {"status": "error", "errors": state_errors, "sources": []}
        args.report.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        return 1

    reports: list[SourceReport] = []
    all_events: list[dict[str, Any]] = []

    cb_events, cb_rep = load_central_banks(args.central_banks)
    reports.append(cb_rep)
    all_events.extend(cb_events)

    cb_resolved = args.central_banks.resolve() if args.central_banks else None
    extra_paths = [
        p for p in (args.static_masters or [])
        if cb_resolved is None or p.resolve() != cb_resolved
    ]
    master_events, master_rep = load_static_masters(extra_paths)
    reports.append(master_rep)
    all_events.extend(master_events)

    fred_events, fred_rep = fetch_fred_releases(
        os.environ.get("FRED_API_KEY"),
        sort_order=args.fred_sort,
        limit=args.fred_limit,
        offset=args.fred_offset,
    )
    reports.append(fred_rep)
    all_events.extend(fred_events)

    jq_events, jq_rep = fetch_jquants_calendar(os.environ.get("JQUANTS_API_KEY"), plan_tier=args.jquants_plan)
    reports.append(jq_rep)
    all_events.extend(jq_events)

    aux_events, aux_rep = fetch_aux_calendar(args.enable_aux, os.environ.get("AUX_CALENDAR_API_URL"))
    reports.append(aux_rep)
    all_events.extend(aux_events)

    ops = build_patch_ops(state, all_events)
    patch_doc = {
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "ops": ops,
    }
    dry = dry_run_patch(state, patch_doc)

    args.out_patch.parent.mkdir(parents=True, exist_ok=True)
    args.out_patch.write_text(json.dumps(patch_doc, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    statuses = {r.status for r in reports}
    if not dry.valid or "error" in statuses:
        overall = "error"
    elif "degraded" in statuses:
        overall = "degraded"
    else:
        overall = "ok"

    report_doc = {
        "status": overall,
        "ops_count": len(ops),
        "dry_run_valid": dry.valid,
        "dry_run_errors": dry.errors,
        "dry_run_warnings": dry.warnings,
        "sources": [r.__dict__ for r in reports],
    }
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(json.dumps(report_doc, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    if overall == "error":
        return 1
    if overall == "degraded":
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
