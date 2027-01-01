name: Validate Calendar State

on:
  pull_request:
    paths:
      - "data/state.json"
      - "data/event_patch.json"
      - "data/ingest_report.json"
      - "data/glossary.json"
      - "data/us_macro_2027.json"
      - "data/jp_market_2027.json"
      - "data/jp_macro_2027.json"
      - "data/central_banks_2027.json"
      - "tests/validate_calendar_state.py"
  workflow_dispatch:

concurrency:
  group: validate-calendar-state-${{ github.ref }}
  cancel-in-progress: true

jobs:
  validate:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - uses: actions/setup-python@v5
        with:
          python-version: "3.12"

      - name: Validate state.json against source JSONs
        run: python tests/validate_calendar_state.py --base-dir data
