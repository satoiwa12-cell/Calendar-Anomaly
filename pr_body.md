- Status: `degraded`
- Ops count: `102`

### Source Reports
- `central_banks`: status=`ok`, fetched=`16`
- `static_masters_2027`: status=`ok`, fetched=`86`
- `fred`: status=`degraded`, fetched=`0`
  - warning: release_id=10 (US CPI): 0 upcoming dates >= 2027-01-01 (sort=desc, limit=10000, offset=0, raw_count=953, min_date=1949-03-24, max_date=2026-12-10)
  - warning: release_id=50 (US Employment Situation (NFP)): 0 upcoming dates >= 2027-01-01 (sort=desc, limit=10000, offset=0, raw_count=867, min_date=1955-05-06, max_date=2026-12-04)
  - warning: release_id=53 (US GDP): 0 upcoming dates >= 2027-01-01 (sort=desc, limit=10000, offset=0, raw_count=867, min_date=1947-07-20, max_date=2026-12-23)
- `jquants`: status=`degraded`, fetched=`0`
  - warning: J-Quants free plan has 12-week earnings-date delay; skipped future earnings sync
- `aux_api`: status=`skipped`, fetched=`0`
  - warning: auxiliary API disabled
