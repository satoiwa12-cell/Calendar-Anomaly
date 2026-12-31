from anomaly_cal.engine import (
    build_bundle,
    dry_run_patch,
    is_expired,
    merge_glossary,
    validate_state,
)


def _sample_state():
    return {
        "schema_version": "2.1.0",
        "mode": "alert_only",
        "disabled_ids": [],
        "layers": {
            "l1_base": [
                {"id": "ev_l1", "source_layer": "l1_base", "title": "Base", "expires_on": "2027-01-01"}
            ],
            "l2_calendar": [],
            "l3_overlays": [],
        },
    }


def test_expiry_boundary_exact_date_stays_active():
    assert is_expired("2027-01-01", "2027-01-01") is False
    assert is_expired("2026-12-31", "2027-01-01") is True


def test_protected_fields_rejected_on_modify():
    state = _sample_state()
    res = dry_run_patch(
        state,
        {"ops": [{"op": "MODIFY", "id": "ev_l1", "changes": {"source_layer": "l3_overlays"}}]},
    )
    assert res.valid is False
    assert any("protected field" in e for e in res.errors)


def test_glossary_override_delete():
    merged = merge_glossary(
        {
            "base": {"ex_div": {"label": "Ex-Div"}, "fomc": {"label": "FOMC"}},
            "overrides": {"ex_div": {"deleted": True}},
        }
    )
    assert "ex_div" not in merged
    assert "fomc" in merged


def test_build_bundle_respects_disabled_and_expiry():
    state = _sample_state()
    state["disabled_ids"] = ["ev_l1"]
    bundle = build_bundle(state, {"base": {}, "overrides": {}}, as_of_date="2027-01-01")
    assert bundle["layers"]["l1_base"] == []
    assert validate_state(state) == []

