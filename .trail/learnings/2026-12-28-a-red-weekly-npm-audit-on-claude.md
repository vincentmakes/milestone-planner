---
title: "A red weekly npm audit on parse5 under jsdom has no in-range fix: jsdom goes to 31, and three of its stricter behaviours need small adaptations (2.7.4)"
author: Claude
date: 2026-12-28
branch: claude/admiring-maxwell-e8c9q6
cost: { minutes: 40, tokens: 14805 }
id: l-61e70fc8
scope: repo
status: active
src: agent
touches:
  - frontend/package.json
  - frontend/package-lock.json
  - frontend/src/components/common/RoleChecklist/RoleChecklist.tsx
  - frontend/src/components/common/TeamChecklist/TeamChecklist.tsx
  - frontend/src/components/settings/panels/DefaultsPanel.tsx
  - frontend/src/components/views/DashboardsView/__tests__/DashboardGrid.test.tsx
  - frontend/src/components/layout/ResourcePanel/__tests__/ResourcePanel.test.tsx
---

## Decided
- The weekly scheduled Frontend CI run went red on parse5 7.0.0 - 8.1.0 (GHSA-wp8c-jm64-5g84, high, denial of service through incorrect low-surrogate pairing). parse5 comes only from jsdom, and jsdom 25 asks for `^7.1.2`, so there is no patched release inside the range: `npm audit fix` does nothing, the fix is a jsdom major. `"jsdom": "^31.3.0"` asks for `parse5 ^8.1.1` itself, so no override is needed and none was added.
- jsdom 31 was chosen over the lowest fixed major (27.0.1 already accepts parse5 8.1.1) because it is the maintained line and the one a later advisory would force anyway. It needs Node `^22.22.2 || ^24.15.0`; CI, the Dockerfile and the devcontainer all take the latest Node 24.
- 14 of 5 008 tests failed on jsdom 31, for three reasons, none of them a product bug:
  1. **Accessible names lose a space that sits at the start of an inline `<span>`.** jsdom now reports `display: inline` for a span (jsdom 25 reported an empty string), and dom-accessibility-api 0.5.16 trims each element's text and joins inline children with no separator, so `<span>Admin</span><span> (always)</span>` is named "Admin(always)". The space moved out of the span into its own text node (`{' '}` before the span) in `RoleChecklist`, `TeamChecklist` and `DefaultsPanel`'s `OptionChecklist`. Nothing changes on screen: the labels are `inline-flex` with a `gap`, where a whitespace-only text node is not rendered and a leading space inside a flex item collapsed anyway. The tests keep asserting the name a person hears ("Admin (always)", "Retired (inactive)", "Skill #9 (no longer exists)").
  2. **`element.style.transform` is serialised canonically**: `translate(606px, 12px)`, with a space after the comma, whatever react-grid-layout wrote. The eight expectations in `DashboardGrid.test.tsx` follow.
  3. **`getComputedStyle` resolves `var()`**: an inline `color: var(--text-muted)` with no stylesheet defining the token computes to `rgb(0, 0, 0)`, so `toHaveStyle({ color: 'var(--text-muted)' })` fails. Assert the declared value instead: `element.style.color`.

In the code: `frontend/package.json` (jsdom floor), `frontend/package-lock.json` (jsdom 31.3.0, parse5 8.1.1; cssstyle, nwsapi, rrweb-cssom, form-data and ws leave the tree). VERSION 2.7.4 with a Security entry.

## Tried and ruled out
- A `parse5` override on jsdom 25: it would force a major jsdom 25 never declared support for, to avoid a test-only upgrade.
- Changing the eight name assertions to "Admin(always)" or to a loose pattern: it would pin a quirk of the name computation instead of what is announced.

## Watch out
- A new suffix in a label ("(…)" in its own span) must keep the space outside the span, or `getByRole(…, { name })` will not find it under jsdom 31.
- `toHaveStyle` with a `var(--token)` value cannot pass in a component test; read `element.style.<property>`.
- The `form-data` and `ws` overrides in `frontend/package.json` no longer match any package in the tree (jsdom 31 uses undici). They are harmless floors and were left in place.
- Proof is the same as for any dependency change: on Node 24 (`/opt/node24/bin` first in PATH), `npm audit --audit-level=moderate` clean, `npm run build`, `npm run lint` (0 errors, 19 warnings before and after) and the full `npm run test:coverage` (330 files, 5 008 tests, floors met).
