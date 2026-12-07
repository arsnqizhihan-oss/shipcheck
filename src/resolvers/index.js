import Resolver from '@forge/resolver';
import api, { route } from '@forge/api';

const resolver = new Resolver();

const ISSUE_FIELDS = 'key,summary,status,priority,assignee,duedate,updated,created,issuelinks,issuetype';
const PAGE_SIZE = 100;
const STALE_DAYS = 14;
const MAX_LIST_ITEMS = 10;

const daysBetween = (fromIso, toDate = new Date()) => {
  if (!fromIso) return null;
  const ms = toDate.getTime() - new Date(fromIso).getTime();
  return Math.max(0, Math.floor(ms / (1000 * 60 * 60 * 24)));
};

const isDone = (issue) => issue?.fields?.status?.statusCategory?.key === 'done';

const linkedIssueStatus = (linked) => linked?.fields?.status?.statusCategory?.key;

// An issue is "blocked" when another non-done issue blocks it.
// Jira link type "Blocks": outward = "blocks", inward = "is blocked by".
// On issue X, an entry with inwardIssue under a "Blocks" link means
// inwardIssue blocks X. We also match any link type mentioning "block".
function blockingLinks(issue) {
  const links = issue?.fields?.issuelinks || [];
  const blockedBy = [];
  const blocks = [];
  for (const link of links) {
    const typeName = (link?.type?.name || '').toLowerCase();
    const inward = (link?.type?.inward || '').toLowerCase();
    const outward = (link?.type?.outward || '').toLowerCase();
    const isBlockLink =
      typeName.includes('block') || inward.includes('block') || outward.includes('block');
    if (!isBlockLink) continue;
    if (link.inwardIssue) {
      // inwardIssue sits on the "is blocked by" side: it blocks this issue.
      blockedBy.push({
        key: link.inwardIssue.key,
        summary: link.inwardIssue.fields?.summary || '',
        status: link.inwardIssue.fields?.status?.name || '',
        done: linkedIssueStatus(link.inwardIssue) === 'done',
      });
    }
    if (link.outwardIssue) {
      // outwardIssue sits on the "blocks" side: this issue blocks it.
      blocks.push({
        key: link.outwardIssue.key,
        summary: link.outwardIssue.fields?.summary || '',
        status: link.outwardIssue.fields?.status?.name || '',
        done: linkedIssueStatus(link.outwardIssue) === 'done',
      });
    }
  }
  return { blockedBy, blocks };
}

// Jira's "Flagged" (impediment) state lives in a site-specific custom field
// (usually customfield_10021, but the id varies). Look it up once per
// invocation via /rest/api/3/field; null when the field is absent.
async function getFlaggedFieldId() {
  try {
    const res = await api.asApp().requestJira(route`/rest/api/3/field`, { method: 'GET' });
    if (!res.ok) return null;
    const fields = await res.json();
    const flagged = (fields || []).find(
      (f) => f?.name === 'Flagged' || f?.untranslatedName === 'Flagged'
    );
    return flagged?.id || null;
  } catch {
    return null;
  }
}

// The Flagged field's value is an array like [{ value: 'Impediment' }].
function isFlagged(issue, flaggedFieldId) {
  if (!flaggedFieldId) return false;
  const value = issue?.fields?.[flaggedFieldId];
  if (Array.isArray(value)) return value.length > 0;
  return !!value;
}

async function searchJira(jql, fields, startAt = 0) {
  // NOTE: `route` URL-encodes interpolated values itself — do NOT call
  // encodeURIComponent here, or the JQL arrives double-encoded and Jira
  // rejects the literal '%' characters (400).
  const url = route`/rest/api/3/search/jql?jql=${jql}&fields=${fields}&maxResults=${PAGE_SIZE}&startAt=${startAt}`;
  const res = await api.asApp().requestJira(url, { method: 'GET' });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Jira search failed (${res.status}): ${body.slice(0, 300)}`);
  }
  return res.json();
}

async function fetchAllProjectIssues(projectKey) {
  const flaggedFieldId = await getFlaggedFieldId();
  const fields = flaggedFieldId ? `${ISSUE_FIELDS},${flaggedFieldId}` : ISSUE_FIELDS;
  const jql = `project = ${projectKey} ORDER BY updated DESC`;
  const first = await searchJira(jql, fields, 0);
  let issues = first.issues || [];
  const total = first.total || issues.length;
  // One extra page max — keeps the invocation well inside Forge time limits.
  if (total > issues.length && issues.length >= PAGE_SIZE) {
    const second = await searchJira(jql, fields, PAGE_SIZE);
    issues = issues.concat(second.issues || []);
  }
  return { issues, total, flaggedFieldId };
}

function scoreProject(issues, flaggedFieldId = null) {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const total = issues.length;
  const done = issues.filter(isDone);
  const open = issues.filter((i) => !isDone(i));

  const blocked = [];
  const overdue = [];
  const unassignedHigh = [];
  const stale = [];

  for (const issue of open) {
    const f = issue.fields || {};
    const { blockedBy } = blockingLinks(issue);
    const openBlockers = blockedBy.filter((b) => !b.done);
    const flagged = isFlagged(issue, flaggedFieldId);
    if (openBlockers.length > 0 || flagged) {
      blocked.push({ key: issue.key, summary: f.summary || '', status: f.status?.name || '', blockedBy: openBlockers, flagged });
    }
    if (f.duedate) {
      const due = new Date(`${f.duedate}T00:00:00`);
      if (due < today) {
        overdue.push({ key: issue.key, summary: f.summary || '', status: f.status?.name || '', duedate: f.duedate });
      }
    }
    const priority = (f.priority?.name || '').toLowerCase();
    if (!f.assignee && (priority === 'highest' || priority === 'high')) {
      unassignedHigh.push({ key: issue.key, summary: f.summary || '', status: f.status?.name || '', priority: f.priority?.name || '' });
    }
    const age = daysBetween(f.updated);
    if (age !== null && age > STALE_DAYS) {
      stale.push({ key: issue.key, summary: f.summary || '', status: f.status?.name || '', daysStale: age });
    }
  }

  const completion = total === 0 ? 100 : Math.round((done.length / total) * 100);
  const penalties =
    Math.min(30, blocked.length * 15) +
    Math.min(30, overdue.length * 10) +
    Math.min(15, unassignedHigh.length * 5) +
    Math.min(15, stale.length * 5);
  const health = Math.max(0, 100 - penalties);
  const score = Math.round(0.6 * completion + 0.4 * health);

  let verdict;
  let tone;
  if (score >= 85) { verdict = 'Ready to ship'; tone = 'success'; }
  else if (score >= 70) { verdict = 'Almost there'; tone = 'inprogress'; }
  else if (score >= 50) { verdict = 'At risk'; tone = 'moved'; }
  else { verdict = 'Not ready'; tone = 'removed'; }

  const top = (arr) => arr.slice(0, MAX_LIST_ITEMS);
  return {
    score,
    verdict,
    tone,
    completion,
    total,
    doneCount: done.length,
    openCount: open.length,
    counts: {
      blocked: blocked.length,
      overdue: overdue.length,
      unassignedHigh: unassignedHigh.length,
      stale: stale.length,
    },
    lists: {
      blocked: top(blocked),
      overdue: top(overdue),
      unassignedHigh: top(unassignedHigh),
      stale: top(stale),
    },
  };
}

resolver.define('getProjectReadiness', async ({ payload }) => {
  const projectKey = (payload?.projectKey || '').trim();
  if (!projectKey) throw new Error('Missing projectKey');
  const { issues, total, flaggedFieldId } = await fetchAllProjectIssues(projectKey);
  const result = scoreProject(issues, flaggedFieldId);
  result.projectKey = projectKey;
  result.issuesScanned = issues.length;
  result.issuesTotal = total;
  return result;
});

resolver.define('getIssueHealth', async ({ payload }) => {
  const issueKey = (payload?.issueKey || '').trim();
  if (!issueKey) throw new Error('Missing issueKey');
  const flaggedFieldId = await getFlaggedFieldId();
  const fields = flaggedFieldId ? `${ISSUE_FIELDS},${flaggedFieldId}` : ISSUE_FIELDS;
  const res = await api.asApp().requestJira(
    route`/rest/api/3/issue/${issueKey}?fields=${fields}`,
    { method: 'GET' }
  );
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Jira issue fetch failed (${res.status}): ${body.slice(0, 300)}`);
  }
  const issue = await res.json();
  const f = issue.fields || {};
  const { blockedBy, blocks } = blockingLinks(issue);
  const openBlockers = blockedBy.filter((b) => !b.done);
  const openBlocked = blocks.filter((b) => !b.done);
  const flagged = isFlagged(issue, flaggedFieldId);
  const ageDays = daysBetween(f.created);
  const daysSinceUpdate = daysBetween(f.updated);
  const done = isDone(issue);
  const overdue = !done && !!f.duedate && new Date(`${f.duedate}T00:00:00`) < new Date(new Date().toDateString());
  const stale = !done && daysSinceUpdate !== null && daysSinceUpdate > STALE_DAYS;
  const priority = f.priority?.name || 'None';

  const problems = [];
  if (openBlockers.length > 0) problems.push(`Blocked by ${openBlockers.map((b) => b.key).join(', ')}`);
  if (flagged) problems.push('Flagged as impediment');
  if (overdue) problems.push(`Overdue since ${f.duedate}`);
  if (!done && !f.assignee && (priority === 'Highest' || priority === 'High')) problems.push('High priority but unassigned');
  if (stale) problems.push(`No update for ${daysSinceUpdate} days`);
  if (openBlocked.length > 0) problems.push(`Blocking ${openBlocked.map((b) => b.key).join(', ')}`);

  let verdict;
  let tone;
  if (done) { verdict = 'Done — nothing to worry about'; tone = 'success'; }
  else if (problems.length === 0) { verdict = 'Healthy — no risks detected'; tone = 'success'; }
  else if (openBlockers.length > 0 || overdue || flagged) { verdict = 'At risk — needs attention'; tone = 'removed'; }
  else { verdict = 'Watch — minor risks'; tone = 'moved'; }

  return {
    key: issue.key,
    summary: f.summary || '',
    status: f.status?.name || '',
    statusCategory: f.status?.statusCategory?.key || '',
    issueType: f.issuetype?.name || '',
    priority,
    assignee: f.assignee?.displayName || null,
    duedate: f.duedate || null,
    ageDays,
    daysSinceUpdate,
    done,
    overdue,
    stale,
    flagged,
    blockedBy,
    blocks,
    problems,
    verdict,
    tone,
  };
});

export const handler = resolver.getDefinitions();
