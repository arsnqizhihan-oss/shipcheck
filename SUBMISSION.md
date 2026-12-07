# Codegeist 2026 — Devpost submission draft for ShipCheck

> Status: DRAFT — app code complete and tested; installation link and
> demo video still need the browser steps in README.md. Do not submit
> until those two fields are filled in.

## Devpost form fields

- **Title:** ShipCheck — Release Confidence for Jira
- **Tagline:** Know in one glance whether your project is ready to ship.
- **Category:** Apps for Software Teams
- **Bonus prizes:** none entered
- **Installation link:** TODO — paste the link from the developer
  console (Distribution → Sharing → Jira). Judges install it on their
  own Jira Cloud site; no extra setup, no API keys, no config.
- **Demo video:** TODO — public YouTube link, under 5 minutes
  (script below).

## Description (paste into Devpost)

**Inspiration.** Release day should not be a guessing game. Teams stare
at a Jira board with hundreds of issues and still cannot answer the one
question that matters: are we ready to ship? ShipCheck turns the
project's own Jira data into a single, honest number — and shows exactly
what is dragging it down.

**What it does.** ShipCheck is a Forge app for Jira with two modules:

1. A project page that computes a live 0–100 release-readiness score:
   60% completion plus 40% health. Health loses points for issues
   blocked by open work, overdue issues, unassigned high-priority
   issues and stale issues (no update in 14+ days). Every point lost is
   traceable to a named issue in the lists below the score.
2. An issue panel that gives any single issue a health verdict —
   Healthy, Watch, At risk or Done — with its age, last update, due
   date, assignee, what blocks it and what it blocks.

**How we built it.** Forge UI Kit 2 (`@forge/react`) for both modules,
one shared frontend that branches on the product context, and a Forge
resolver backend (`@forge/resolver`, `@forge/api`) that queries Jira
with JQL as the app (`read:jira-work`). No external services, no LLM
calls, nothing stored — the score is always computed live from the
site's own data, so it works on any Jira project the moment it is
installed.

**Challenges.** The scoring formula had to stay explainable: every
penalty maps to a visible list of issues, so a team can argue with the
score and fix it. The other challenge was scope — we deliberately
shipped one thing well (readiness) instead of five half-built features.

**What's next.** Configurable thresholds per project (stale window,
penalty weights), a Confluence release-notes export, and a "what changed
since last week" trend view.

**How it meets the requirements.** Built on Atlassian Forge; integrates
with Jira through the `jira:projectPage` and `jira:issuePanel` modules
and the Jira REST API; submitted in the Apps for Software Teams
category.

## Demo video script (under 5 minutes)

1. (0:00–0:30) The problem: a Jira board full of issues, no answer to
   "are we ready to ship?"
2. (0:30–1:45) Install from the link, open the project page: the
   readiness score, completion bar, and the four metric counts.
3. (1:45–3:00) Drill into the lists: a blocked issue, an overdue
   issue, an unassigned high-priority issue. Fix one (assign it /
   close the blocker) and refresh — the score moves.
4. (3:00–4:00) Open an issue: the ShipCheck panel, verdict, risks,
   blocked-by / blocks.
5. (4:00–4:30) Close: the scoring formula on screen, one line on why
   it is honest (every point traces to a named issue).

## Checklist before submitting

- [ ] `forge register` + `forge deploy -e production` done
- [ ] Sharing enabled in developer console, installation link copied
      and tested on a second Jira site
- [ ] Demo video recorded, uploaded public to YouTube, link pasted
- [ ] Devpost form complete (title, tagline, category, description,
      install link, video) — submit before Dec 22, 12:00 PST
      (Dec 23, 04:00 Beijing)
