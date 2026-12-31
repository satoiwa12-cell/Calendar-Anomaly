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
