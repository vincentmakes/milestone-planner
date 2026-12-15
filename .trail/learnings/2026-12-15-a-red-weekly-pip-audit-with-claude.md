---
title: "A red weekly pip-audit with no fixed release: check whether the dependency is used at all before ignoring it; the JSON library was dead and was removed (2.7.2)"
author: Claude
date: 2026-12-15
branch: claude/pensive-wozniak-qrvdg2
cost: { minutes: 1, tokens: 1648 }
id: l-2545e62e
scope: repo
status: active
src: agent
touches:
  - requirements.txt
  - ".github/workflows/backend.yml"
---

## Decided
- The weekly scheduled Backend CI run can go red with no code change: a new advisory lands on an unchanged pin. This one was three advisories against orjson (PYSEC-2026-4403, -4405, -4406) with no fixed release: the latest, 3.13.0, is affected by all three and one of them reaches back to 2.0.10, so no pin is safe.
- Before reaching for `--ignore-vuln`, check whether the package is used. orjson was not: no import in `app/`, `tests/` or `scripts/`, no installed package requires it (`pip show orjson` has an empty Required-by), and responses go through the standard `json` module in `CustomJSONResponse`. Removing the pin is the fix at the pin and takes the library out of the image.
- A dependency-only change still needs the VERSION bump and a CHANGELOG entry (`requirements*.txt` is in the version gate) and no new test, since it has no code lines.

In the code: `requirements.txt` no longer pins `orjson`; the gate is `pip-audit --strict --progress-spinner=off` in `.github/workflows/backend.yml` (job Audit, cron Tuesdays 06:17 UTC). The advisory details and affected ranges come from `https://api.osv.dev/v1/vulns/<PYSEC id>`; the job log only lists the ids, with an empty Fix Versions column when no release fixes them.

## Tried and ruled out
- Bumping the pin: no unaffected release exists.
- Three `--ignore-vuln` flags: the sanctioned escape hatch for a finding that cannot be fixed, but it would have kept an unused vulnerable library in the image and needed a follow-up to drop the flags.

## Watch out
- Two installed packages mention orjson without needing it: FastAPI's deprecated `ORJSONResponse` (unused here) and mypy, which uses it as an optional speed-up and falls back to `json`. A grep of site-packages finds both; neither is a reason to keep the pin.
- A repo-wide grep also hits the gitignored `.mypy_cache/`; use `git ls-files | xargs grep` to see only tracked files.
- Proof that removal is safe is a Python 3.11 environment built from the pins with the package uninstalled: `pip-audit --strict` clean, the full `pytest` suite (9 minutes unsharded) and `mypy app/` passing. The container's default `python3` is 3.13 and cannot install the backend pins.
