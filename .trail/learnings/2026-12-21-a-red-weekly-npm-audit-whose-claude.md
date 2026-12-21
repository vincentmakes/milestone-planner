---
title: "A red weekly npm audit whose fix is inside the existing ranges needs only a lockfile refresh; Dependabot's own pull request cannot replace it (2.7.3)"
author: Claude
date: 2026-12-21
branch: claude/gifted-goodall-8q2mez
cost: { minutes: 1, tokens: 2230 }
id: l-567a256c
scope: repo
status: active
src: agent
touches:
  - frontend/package.json
  - frontend/package-lock.json
  - ".github/workflows/frontend.yml"
  - ".github/workflows/version-check.yml"
---

## Decided
- The weekly scheduled Frontend CI run went red on two advisories against unchanged pins: vite 7.0.0 - 7.3.7 (GHSA-p4f5-76q4-ffq7, critical, remote code execution through a network-exposed development server) and semver 6.0.0 - 6.3.1 / 7.0.0 - 7.8.5 (GHSA-rfgr-cjwv-66j6, moderate, ReDoS in range parsing). Both had a patched release inside the ranges already asked for (vite 7.3.8, semver 6.3.2 and 7.8.6), so `npm audit fix` moved the four lockfile entries and nothing else. No override was needed, unlike the minimatch case, where no consumer accepted the patched major.
- The floor of the direct dependency is raised with the lockfile (`"vite": "^7.3.8"`) so a fresh resolve cannot go back to the affected release. semver is transitive only (via @babel/core, make-dir, typescript-estree), so the lockfile is its pin.
- The vite advisory is not purely theoretical here: the development server listens on every interface (`host: true` in `frontend/vite.config.ts`, `--host 0.0.0.0` in `docker-compose.dev.yml`). The shipped application is pre-built static files and is not affected; the CHANGELOG entry says both, and tells developers to run `npm install`.
- Dependabot's pull request for the same alert is superseded, not merged: it bumps only the package its alert names (vite), so the Audit job stays red on the other advisory, and it changes `frontend/package*.json` without a VERSION bump or CHANGELOG entry, so Version Check fails on it by construction.

In the code: `frontend/package.json` (vite floor), `frontend/package-lock.json` (vite 7.3.8, semver 6.3.2 and 7.8.6 twice); the gate is `npm audit --audit-level=moderate` in `.github/workflows/frontend.yml` (job Audit, cron Mondays). VERSION 2.7.3 with a Security entry.

## Tried and ruled out
- Merging Dependabot's pull request and fixing semver separately: two version bumps for one red job, and the first would still fail Version Check.
- A `semver` override: with a patched release in every requested range it would only add a line to remove later.

## Watch out
- The scheduled run shows up under event `schedule` on `main`, with every job but Audit skipped; the job log names the advisories and whether `npm audit fix` can fix them, which tells in-range fix from override before anything is installed.
- `gh api advisories/<GHSA id>` is refused in a cloud session (repository-scoped access only); the job log's one-line summary and `npm view <pkg> versions` were enough.
- Proof is the same as for any dependency change: on Node 24 (`/opt/node24/bin` first in PATH), `npm audit --audit-level=moderate` clean, then `npm run build`, `npm run lint` (0 errors, 19 warnings before and after) and the full `npm test -- --run`.
