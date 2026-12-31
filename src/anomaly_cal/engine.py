"""Minimal core engine for Alert-Only Market Calendar (GitHub SSOT)."""

from __future__ import annotations

import copy
import json
from dataclasses import dataclass
from datetime import date
from pathlib import Path
from typing import Any

ALLOWED_LAYERS = ("l1_base", "l2_calendar", "l3_overlays")
ALLOWED_PATCH_OPS = ("ADD", "MODIFY", "DISABLE")
PROTECTED_FIELDS = ("id", "source_layer")


class ValidationError(ValueError):
    """Raised when state, glossary, or patch contracts are violated."""


@dataclass(frozen=True)
class DryRunResult:
    valid: bool
    adds: int
    modifies: int
    disables: int
    errors: list[str]
    warnings: list[str]
    next_state: dict[str, Any]


def _parse_iso_date(value: str | None) -> date | None:
    if not value:
        return None
    return date.fromisoformat(value)


def is_expired(expires_on: str | None, as_of_date: str) -> bool:
    """Boundary rule: expires_on < as_of_date is expired; exact match stays active."""
    exp = _parse_iso_date(expires_on)
    if exp is None:
        return False
    ref = _parse_iso_date(as_of_date)
    if ref is None:
        raise ValidationError(f"Invalid as_of_date: {as_of_date!r}")
    return exp < ref


def validate_state(state: dict[str, Any]) -> list[str]:
    errors: list[str] = []
    if not isinstance(state, dict):
        return ["state must be a dict"]

    if state.get("mode") != "alert_only":
        errors.append("mode must be 'alert_only'")

    disabled_ids = state.get("disabled_ids")
    if not isinstance(disabled_ids, list) or not all(isinstance(x, str) for x in disabled_ids):
        errors.append("disabled_ids must be a list of strings")

    layers = state.get("layers")
    if not isinstance(layers, dict):
        errors.append("layers must be a dict")
        return errors

    seen_ids: set[str] = set()
    for layer in ALLOWED_LAYERS:
        items = layers.get(layer)
        if not isinstance(items, list):
            errors.append(f"layers.{layer} must be a list")
            continue
        for idx, item in enumerate(items):
            if not isinstance(item, dict):
                errors.append(f"layers.{layer}[{idx}] must be a dict")
                continue
            item_id = item.get("id")
            if not isinstance(item_id, str) or not item_id:
                errors.append(f"layers.{layer}[{idx}].id is required")
            elif item_id in seen_ids:
                errors.append(f"duplicate item id: {item_id}")
            else:
                seen_ids.add(item_id)

            src_layer = item.get("source_layer")
            if src_layer is not None and src_layer != layer:
                errors.append(f"item {item_id} source_layer ({src_layer}) != {layer}")

    return errors


def merge_glossary(glossary_doc: dict[str, Any]) -> dict[str, dict[str, Any]]:
    """Merge base glossary with overrides (deleted=True excludes entry)."""
    base = glossary_doc.get("base", {})
    overrides = glossary_doc.get("overrides", {})
    if not isinstance(base, dict) or not isinstance(overrides, dict):
        raise ValidationError("glossary base and overrides must be dicts")

    merged: dict[str, dict[str, Any]] = {}
    for term_id, entry in base.items():
        if isinstance(entry, dict):
            merged[term_id] = copy.deepcopy(entry)

    for term_id, patch in overrides.items():
        if not isinstance(patch, dict):
            continue
        if patch.get("deleted") is True:
            merged.pop(term_id, None)
            continue
        current = merged.get(term_id, {"id": term_id})
        current.update(copy.deepcopy(patch))
        merged[term_id] = current

    return merged


def _index_items(layers: dict[str, list[dict[str, Any]]]) -> dict[str, tuple[str, int, dict[str, Any]]]:
    index: dict[str, tuple[str, int, dict[str, Any]]] = {}
    for layer in ALLOWED_LAYERS:
        for idx, item in enumerate(layers.get(layer, [])):
            item_id = item.get("id")
            if isinstance(item_id, str):
                index[item_id] = (layer, idx, item)
    return index


def dry_run_patch(state: dict[str, Any], patch: dict[str, Any]) -> DryRunResult:
    """Validate and simulate a patch without mutating the input state."""
    errors = validate_state(state)
    warnings: list[str] = []
    next_state = copy.deepcopy(state)

    ops = patch.get("ops") if isinstance(patch, dict) else None
    if not isinstance(ops, list):
        errors.append("patch.ops must be a list")
        return DryRunResult(False, 0, 0, 0, errors, warnings, next_state)

    index = _index_items(next_state["layers"])
    disabled_set = set(next_state["disabled_ids"])
    adds = modifies = disables = 0

    for i, op_item in enumerate(ops):
        if not isinstance(op_item, dict):
            errors.append(f"ops[{i}] must be a dict")
            continue
        op = op_item.get("op")
        if op not in ALLOWED_PATCH_OPS:
            errors.append(f"ops[{i}].op invalid: {op!r}")
            continue

        target_id = op_item.get("id")
        if not isinstance(target_id, str) or not target_id:
            errors.append(f"ops[{i}].id is required")
            continue

        if op == "ADD":
            if target_id in index:
                errors.append(f"ADD conflict: {target_id} already exists")
                continue
            layer = op_item.get("layer", "l3_overlays")
            if layer not in ALLOWED_LAYERS:
                errors.append(f"ADD invalid layer: {layer!r}")
                continue
            payload = copy.deepcopy(op_item.get("item") or {})
            payload["id"] = target_id
            payload["source_layer"] = layer
            next_state["layers"][layer].append(payload)
            index[target_id] = (layer, len(next_state["layers"][layer]) - 1, payload)
            adds += 1

        elif op == "MODIFY":
            if target_id not in index:
                errors.append(f"MODIFY target not found: {target_id}")
                continue
            changes = op_item.get("changes") or {}
            if not isinstance(changes, dict):
                errors.append(f"ops[{i}].changes must be a dict")
                continue
            for field in PROTECTED_FIELDS:
                if field in changes:
                    errors.append(f"MODIFY protected field forbidden: {target_id}.{field}")
            if errors:
                continue
            layer, idx, current = index[target_id]
            updated = copy.deepcopy(current)
            updated.update(copy.deepcopy(changes))
            next_state["layers"][layer][idx] = updated
            modifies += 1

        elif op == "DISABLE":
            if target_id not in index:
                warnings.append(f"DISABLE target not found in layers: {target_id}")
            disabled_set.add(target_id)
            disables += 1

    next_state["disabled_ids"] = sorted(disabled_set)
    post_errors = validate_state(next_state)
    errors.extend(post_errors)

    return DryRunResult(
        valid=len(errors) == 0,
        adds=adds,
        modifies=modifies,
        disables=disables,
        errors=errors,
        warnings=warnings,
        next_state=next_state,
    )


def build_bundle(
    state: dict[str, Any],
    glossary_doc: dict[str, Any],
    as_of_date: str,
    source_commit: str = "HEAD",
) -> dict[str, Any]:
    """Build Pages-ready read-only bundle while filtering expired items."""
    errors = validate_state(state)
    if errors:
        raise ValidationError("Invalid state: " + "; ".join(errors))

    disabled = set(state["disabled_ids"])
    merged_glossary = merge_glossary(glossary_doc)
    filtered_layers: dict[str, list[dict[str, Any]]] = {}

    for layer in ALLOWED_LAYERS:
        kept: list[dict[str, Any]] = []
        for item in state["layers"][layer]:
            if item.get("id") in disabled:
                continue
            if is_expired(item.get("expires_on"), as_of_date):
                continue
            kept.append(copy.deepcopy(item))
        filtered_layers[layer] = kept

    return {
        "schema_version": state.get("schema_version", "2.1.0"),
        "mode": "alert_only",
        "as_of_date": as_of_date,
        "source_commit": source_commit,
        "layers": filtered_layers,
        "glossary": merged_glossary,
    }


def load_json(path: Path) -> dict[str, Any]:
    raw = path.read_text(encoding="utf-8")
    return json.loads(raw)
```[span_0](start_span)[span_0](end_span)

#### 3. `src/anomaly_cal/ingest.py`
```python
"""Event calendar ingestion adapter for Alert-Only Market Calendar.

Produces normalized dry_run_patch-compatible JSON without mutating SSOT directly.
Supports:
- Static central bank master (FOMC / BOJ)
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
from datetime import datetime, timezone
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


def _http_get_json(url: str, headers: dict[str, str] | None = None, timeout: int = 15) -> Any:
    req = urllib.request.Request(url, headers=headers or {"User-Agent": "anomaly-cal-ingest/1.0"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def load_central_banks(path: Path | None) -> tuple[list[dict[str, Any]], SourceReport]:
    if path is None or not path.exists():
        return [], SourceReport("central_banks", "skipped", warnings=["central banks master not found"])
    doc = json.loads(path.read_text(encoding="utf-8"))
    events: list[dict[str, Any]] = []
    for row in doc.get("events", []):
        date_str = str(row["date"])
        ev_id = str(row.get("id") or make_event_id("cb", date_str, row.get("title", "meeting")))
        layer = row.get("layer", "l2_calendar")
        if layer not in ALLOWED_LAYERS:
            layer = "l2_calendar"
        events.append({
            "id": ev_id,
            "source_layer": layer,
            "date": date_str,
            "title": row.get("title", ev_id),
            "level": row.get("level", "high"),
            "polarity": row.get("polarity", "macro"),
            "tags": row.get("tags", ["central_bank"]),
            "source": "central_banks_master",
            "note": row.get("note", ""),
        })
    return events, SourceReport("central_banks", "ok", fetched=len(events))


def fetch_fred_releases(
    api_key: str | None,
    releases: dict[int, tuple[str, str]] | None = None,
) -> tuple[list[dict[str, Any]], SourceReport]:
    if not api_key:
        return [], SourceReport("fred", "skipped", warnings=["FRED_API_KEY not set"])

    target_releases = releases or DEFAULT_FRED_RELEASES
    events: list[dict[str, Any]] = []
    warnings: list[str] = []
    today_str = datetime.now(JST).date().isoformat()

    for release_id, (label, level) in target_releases.items():
        params = urllib.parse.urlencode({
            "api_key": api_key,
            "file_type": "json",
            "include_release_dates_with_no_data": "true",
            "realtime_start": today_str,
        })
        url = f"https://api.stlouisfed.org/fred/release/dates?{params}"
        try:
            payload = _http_get_json(url)
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
            warnings.append(f"release_id={release_id} fetch failed: {exc}")
            continue

        for row in payload.get("release_dates", []):
            date_str = str(row.get("date", ""))
            if not date_str or date_str < today_str:
                continue
            ev_id = make_event_id("fred", date_str, f"r{release_id}")
            events.append({
                "id": ev_id,
                "source_layer": "l2_calendar",
                "date": date_str,
                "title": f"{label} Release",
                "level": level,
                "polarity": "macro",
                "tags": ["fred", f"release_{release_id}", "us"],
                "source": "fred_api",
            })

    status = "ok" if not warnings else ("degraded" if events else "error")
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
            events.append({
                "id": make_event_id("jquants", date_str, "holiday"),
                "source_layer": "l2_calendar",
                "date": date_str,
                "title": "JP Market Holiday",
                "level": "low",
                "polarity": "market_regime",
                "tags": ["jquants", "holiday", "jp"],
                "source": "jquants_api",
            })
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
        warnings.append(f"markets/calendar failed: {exc}")

    # Free tier has 12-week delay on earnings-date; degrade gracefully instead of failing PR.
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
        events.append({
            "id": make_event_id("aux", date_str, title),
            "source_layer": "l3_overlays",
            "date": date_str,
            "title": title,
            "level": str(row.get("importance") or "medium").lower(),
            "polarity": "macro",
            "tags": ["aux", "unverified_feed"],
            "source": "aux_calendar_api",
            "expires_on": row.get("expires_on") or date_str,
        })
    return events, SourceReport("aux_api", "ok", fetched=len(events))


def build_patch_ops(state: dict[str, Any], events: list[dict[str, Any]]) -> list[dict[str, Any]]:
    existing_ids: set[str] = set()
    for layer in ALLOWED_LAYERS:
        for item in state.get("layers", {}).get(layer, []):
            item_id = item.get("id")
            if isinstance(item_id, str):
                existing_ids.add(item_id)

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
    parser.add_argument("--out-patch", required=True, type=Path)
    parser.add_argument("--report", required=True, type=Path)
    parser.add_argument("--jquants-plan", default=os.environ.get("JQUANTS_PLAN", "free"))
    parser.add_argument("--enable-aux", action="store_true", default=os.environ.get("ENABLE_AUX_CALENDAR_API") == "1")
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

    fred_events, fred_rep = fetch_fred_releases(os.environ.get("FRED_API_KEY"))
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
```[span_1](start_span)[span_1](end_span)

#### 4. `data/state.json`
```json
{
  "schema_version": "2.1.0",
  "mode": "alert_only",
  "disabled_ids": [],
  "layers": {
    "l1_base": [],
    "l2_calendar": [],
    "l3_overlays": []
  }
}

