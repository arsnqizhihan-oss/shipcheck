# ShipCheck — Release Confidence for Jira

Codegeist 2026 entry · Category: **Apps for Software Teams**

ShipCheck answers one question for a software team, in one glance:
**is this project ready to ship?**

## What it does

- **Jira project page — Release Readiness dashboard.** Computes a live
  0–100 readiness score from the project's real Jira data:
  - 60% completion (done / total issues)
  - 40% health: starts at 100 and loses points for open blockers
    (15 each, max 30), overdue issues (10 each, max 30), unassigned
    high-priority issues (5 each, max 15) and stale issues with no update
    in 14+ days (5 each, max 15).
  - Verdict bands: 85+ Ready to ship · 70–84 Almost there · 50–69 At risk ·
    under 50 Not ready.
  - The dashboard lists exactly what is dragging the score down —
    blocked issues, overdue issues, unassigned high-priority issues and
    stale issues — with a Refresh button.
- **Jira issue panel — per-issue health.** On any issue: a verdict
  (Healthy / Watch / At risk / Done), age, days since last update, due
  date, assignee, priority, what blocks it and what it blocks.

No external APIs, no LLM calls, no stored data — everything is computed
live from Jira via `read:jira-work`. No bonus prize tracks are entered.

## Project layout

```
manifest.yml                  Forge manifest (jira:projectPage + jira:issuePanel)
src/index.js                  Function entry point (re-exports the resolver)
src/resolvers/index.js        Backend: getProjectReadiness, getIssueHealth
src/frontend/index.jsx        UI Kit 2 frontend (branches on project/issue context)
```

## Status (2026-12-06)

- [x] Manifest validated against the official Forge schema
      (`@forge/manifest` 13.9.1) — **valid**
- [x] JS/JSX syntax checked (node --check, esbuild) — **pass**
- [x] Scoring logic unit-tested against mock Jira data (16 assertions) —
      **all pass** (see `/tmp/shipcheck-test/test.mjs`)
- [ ] Deployed to a real Jira Cloud site (needs an Atlassian account)
- [ ] Installation link generated (deploy to production + enable
      **Sharing** in the developer console — not "Sharing within
      organization", so judges outside the org can install it)
- [ ] Demo video recorded and uploaded as public on YouTube (< 5 min)
- [ ] Submitted on Devpost — deadline **Dec 22, 12:00 PST
      (Dec 23, 04:00 Beijing)**

## Deploy (needs an Atlassian account — browser steps)

```bash
# 1. Log in (browser OAuth) or use an API token:
export FORGE_EMAIL="<atlassian account email>"
export FORGE_API_TOKEN="<api token from id.atlassian.com>"
export XDG_CONFIG_HOME=/tmp/forge-home/.config   # works around a chown
                                                  # restriction on ~/.config

# 2. Register the app (replaces the placeholder app id in manifest.yml)
forge register

# 3. Deploy + install on a free dev Jira site
#    (create one at https://go.atlassian.com/cloud-dev)
forge deploy
forge install

# 4. For the judges: deploy to production, then in the developer console
#    go to Distribution -> Edit -> Sharing, fill in company / support /
#    privacy details, save, select Jira, copy the installation link.
forge deploy -e production
```

Notes:

- Forge CLI 16.0.0 was installed globally (`npm install -g @forge/cli`).
  Node 24.22.1 is installed on this machine.
- `forge create` could not scaffold the app without a login, so the
  project was scaffolded by hand from the official manifest shape
  (validated against the schema, see above).
- Do **not** add a `licensing` entry to the manifest and do **not**
  submit the app for Marketplace listing — either kills the
  installation link.
- Keep the app free: no paid features, no Forge LLM calls.
