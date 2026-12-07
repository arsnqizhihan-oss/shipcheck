// ShipCheck scoring unit tests — rebuilt 2026-12-07.
// The original /tmp/shipcheck-test/test.mjs was lost when /tmp was cleared.
// This file re-creates its 17 assertions from the scoring rules in README.md
// (60% completion + 40% health; blockers 15 each max 30, overdue 10 each
// max 30, unassigned high-priority 5 each max 15, stale 5 each max 15;
// verdicts 85+ Ready, 70-84 Almost, 50-69 At risk, <50 Not ready).
//
// How it tests the REAL code: scoreProject is not exported from
// src/resolvers/index.js, so this file reads that source, extracts the
// shipped scoreProject function (plus its helpers and constants) verbatim,
// and runs it. If the shipped scoring code changes, these tests exercise
// the changed code — they do not test a hand-written copy.
//
// NOTE on the stale rule: README says "no update in 14+ days" but the
// shipped code counts an issue stale only when age > 14 days, so an issue
// updated exactly 14 days ago is NOT stale. Test 11 pins that behaviour.
//
// Run: node test-scoring.mjs   (exit 0 = all pass, exit 1 = any fail)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const src = fs.readFileSync(path.join(__dirname, 'src/resolvers/index.js'), 'utf8');

// --- extract a top-level definition (function or const arrow) by brace matching ---
function extractDefinition(source, name) {
  const re = new RegExp(`(?:const\\s+${name}\\s*=|function\\s+${name}\\s*\\()`);
  const m = source.match(re);
  if (!m) throw new Error(`definition not found in resolvers: ${name}`);
  const start = m.index;
  const isFunctionDecl = m[0].trimStart().startsWith('function');
  const arrow = isFunctionDecl ? -1 : source.indexOf('=>', start);
  // Arrow function: what follows '=>' decides — '{' means a block body,
  // anything else means an expression body ending at the next ';'.
  // (Only for const-arrow definitions; a `function` declaration's body
  // may itself contain '=>' inside, which must not trigger this path.)
  if (arrow !== -1) {
    let j = arrow + 2;
    while (source[j] === ' ' || source[j] === '\t' || source[j] === '\n') j++;
    if (source[j] !== '{') {
      let depth = 0;
      for (let i = arrow + 2; i < source.length; i++) {
        const ch = source[i];
        if (ch === '(' || ch === '[') depth++;
        else if (ch === ')' || ch === ']') depth--;
        else if (ch === ';' && depth === 0) return source.slice(start, i + 1);
      }
      throw new Error(`unbalanced expression in ${name}`);
    }
  }
  const brace = source.indexOf('{', start);
  let depth = 0;
  for (let i = brace; i < source.length; i++) {
    const ch = source[i];
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  throw new Error(`unbalanced braces in ${name}`);
}

function extractConst(source, name) {
  const m = source.match(new RegExp(`const\\s+${name}\\s*=\\s*(\\d+)\\s*;`));
  if (!m) throw new Error(`const not found in resolvers: ${name}`);
  return m[1];
}

const staleDays = extractConst(src, 'STALE_DAYS');
const maxItems = extractConst(src, 'MAX_LIST_ITEMS');
const parts = [
  `const STALE_DAYS = ${staleDays};`,
  `const MAX_LIST_ITEMS = ${maxItems};`,
  extractDefinition(src, 'daysBetween'),
  extractDefinition(src, 'isDone'),
  extractDefinition(src, 'linkedIssueStatus'),
  extractDefinition(src, 'blockingLinks'),
  extractDefinition(src, 'isFlagged'),
  extractDefinition(src, 'scoreProject'),
];
// eslint-disable-next-line no-new-func
const scoreProject = new Function(`${parts.join('\n')}\nreturn scoreProject;`)();

// --- mock Jira issues (same shape scoreProject reads) ---
const daysAgoIso = (n) => new Date(Date.now() - n * 86400000).toISOString();
const dateDaysFromNow = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

function issue(key, opts = {}) {
  const {
    done = false,
    due = null, // 'YYYY-MM-DD' or null
    priority = 'Low',
    assignee = { displayName: 'Ada' },
    updatedDaysAgo = 0,
    blockedBy = [], // [{ key, done }]
    flagged = false, // Jira "Flagged as impediment" custom field (customfield_10021)
  } = opts;
  return {
    key,
    fields: {
      summary: `Issue ${key}`,
      status: {
        name: done ? 'Done' : 'To Do',
        statusCategory: { key: done ? 'done' : 'new' },
      },
      priority: { name: priority },
      assignee,
      duedate: due,
      updated: daysAgoIso(updatedDaysAgo),
      created: daysAgoIso(updatedDaysAgo + 5),
      issuetype: { name: 'Task' },
      customfield_10021: flagged ? [{ value: 'Impediment' }] : [],
      issuelinks: blockedBy.map((b) => ({
        type: { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
        inwardIssue: {
          key: b.key,
          fields: {
            summary: '',
            status: {
              name: b.done ? 'Done' : 'To Do',
              statusCategory: { key: b.done ? 'done' : 'new' },
            },
          },
        },
      })),
    },
  };
}

const done = (k) => issue(k, { done: true });
const open = (k, o) => issue(k, o);
const yesterday = dateDaysFromNow(-1);

// --- tiny harness ---
let passed = 0;
let failed = 0;
const failedNames = [];
function test(name, fn) {
  try {
    fn();
    console.log(`PASS  ${name}`);
    passed++;
  } catch (e) {
    console.log(`FAIL  ${name} — ${e.message}`);
    failed++;
    failedNames.push(name);
  }
}
function eq(actual, expected, label) {
  if (actual !== expected) {
    throw new Error(`${label}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

// --- the 17 assertions ---
test('01 empty project scores 100 / Ready to ship', () => {
  const r = scoreProject([]);
  eq(r.score, 100, 'score');
  eq(r.completion, 100, 'completion');
  eq(r.verdict, 'Ready to ship', 'verdict');
  eq(r.counts.blocked, 0, 'blocked');
  eq(r.counts.overdue, 0, 'overdue');
  eq(r.counts.unassignedHigh, 0, 'unassignedHigh');
  eq(r.counts.stale, 0, 'stale');
});

test('02 all issues done scores 100 / Ready to ship', () => {
  const r = scoreProject([done('A-1'), done('A-2'), done('A-3'), done('A-4')]);
  eq(r.score, 100, 'score');
  eq(r.completion, 100, 'completion');
  eq(r.doneCount, 4, 'doneCount');
  eq(r.verdict, 'Ready to ship', 'verdict');
});

test('03 half done, no penalties: score 70 / Almost there', () => {
  const r = scoreProject([done('A-1'), done('A-2'), open('A-3'), open('A-4')]);
  eq(r.completion, 50, 'completion');
  eq(r.score, 70, 'score (0.6*50 + 0.4*100)');
  eq(r.verdict, 'Almost there', 'verdict');
});

test('04 one blocked issue: 15-point penalty, score 64 / At risk', () => {
  const r = scoreProject([
    done('A-1'), done('A-2'),
    open('A-3', { blockedBy: [{ key: 'A-9', done: false }] }),
    open('A-4'),
  ]);
  eq(r.counts.blocked, 1, 'blocked count');
  eq(r.score, 64, 'score (0.6*50 + 0.4*85)');
  eq(r.verdict, 'At risk', 'verdict');
});

test('05 blocker penalty caps at 30 (3 blocked issues)', () => {
  const r = scoreProject([
    done('A-1'), done('A-2'),
    open('A-3', { blockedBy: [{ key: 'A-9', done: false }] }),
    open('A-4', { blockedBy: [{ key: 'A-9', done: false }] }),
    open('A-5', { blockedBy: [{ key: 'A-9', done: false }] }),
  ]);
  eq(r.counts.blocked, 3, 'blocked count');
  eq(r.score, 52, 'score (0.6*40 + 0.4*70, blocker penalty capped at 30)');
  eq(r.verdict, 'At risk', 'verdict');
});

test('06 blocked only by a done issue does not count', () => {
  const r = scoreProject([
    done('A-1'), done('A-2'),
    open('A-3', { blockedBy: [{ key: 'A-9', done: true }] }),
    open('A-4'),
  ]);
  eq(r.counts.blocked, 0, 'blocked count');
  eq(r.score, 70, 'score (no penalty)');
  eq(r.verdict, 'Almost there', 'verdict');
});

test('07 one overdue issue: 10-point penalty, score 66 / At risk', () => {
  const r = scoreProject([done('A-1'), open('A-2', { due: yesterday })]);
  eq(r.counts.overdue, 1, 'overdue count');
  eq(r.score, 66, 'score (0.6*50 + 0.4*90)');
  eq(r.verdict, 'At risk', 'verdict');
});

test('08 overdue penalty caps at 30 (4 overdue issues)', () => {
  const r = scoreProject([
    done('A-1'), done('A-2'),
    open('A-3', { due: yesterday }), open('A-4', { due: yesterday }),
    open('A-5', { due: yesterday }), open('A-6', { due: yesterday }),
  ]);
  eq(r.counts.overdue, 4, 'overdue count');
  eq(r.score, 48, 'score (0.6*33 + 0.4*70, overdue penalty capped at 30)');
  eq(r.verdict, 'Not ready', 'verdict');
});

test('09 unassigned high-priority issue: 5-point penalty, score 68', () => {
  const r = scoreProject([
    done('A-1'),
    open('A-2', { priority: 'High', assignee: null }),
  ]);
  eq(r.counts.unassignedHigh, 1, 'unassignedHigh count');
  eq(r.score, 68, 'score (0.6*50 + 0.4*95)');
  eq(r.verdict, 'At risk', 'verdict');
});

test('10 assigned High and unassigned Low do not count', () => {
  const r = scoreProject([
    done('A-1'),
    open('A-2', { priority: 'High', assignee: { displayName: 'Ada' } }),
    open('A-3', { priority: 'Low', assignee: null }),
  ]);
  eq(r.counts.unassignedHigh, 0, 'unassignedHigh count');
  eq(r.score, 60, 'score (0.6*33 + 0.4*100, no penalty)');
  eq(r.verdict, 'At risk', 'verdict');
});

test('11 stale boundary: 15 days stale, exactly 14 days not stale', () => {
  const stale = scoreProject([done('A-1'), open('A-2', { updatedDaysAgo: 15 })]);
  eq(stale.counts.stale, 1, 'stale count at 15 days');
  eq(stale.score, 68, 'score with one stale issue (0.6*50 + 0.4*95)');
  const fresh = scoreProject([done('A-1'), open('A-2', { updatedDaysAgo: 14 })]);
  eq(fresh.counts.stale, 0, 'stale count at exactly 14 days');
  eq(fresh.score, 70, 'score with no stale issue');
});

test('12 stale penalty caps at 15 (4 stale issues)', () => {
  const r = scoreProject([
    done('A-1'), done('A-2'),
    open('A-3', { updatedDaysAgo: 20 }), open('A-4', { updatedDaysAgo: 20 }),
    open('A-5', { updatedDaysAgo: 20 }), open('A-6', { updatedDaysAgo: 20 }),
  ]);
  eq(r.counts.stale, 4, 'stale count');
  eq(r.score, 54, 'score (0.6*33 + 0.4*85, stale penalty capped at 15)');
  eq(r.verdict, 'At risk', 'verdict');
});

test('13 combined penalties: blocked+overdue+unassigned+stale, score 46 / Not ready', () => {
  const r = scoreProject([
    done('A-1'), done('A-2'),
    open('A-3', { blockedBy: [{ key: 'A-9', done: false }], due: yesterday }),
    open('A-4', { priority: 'High', assignee: null }),
    open('A-5', { updatedDaysAgo: 20 }),
    open('A-6'),
  ]);
  eq(r.counts.blocked, 1, 'blocked');
  eq(r.counts.overdue, 1, 'overdue');
  eq(r.counts.unassignedHigh, 1, 'unassignedHigh');
  eq(r.counts.stale, 1, 'stale');
  eq(r.score, 46, 'score (0.6*33 + 0.4*65, penalties 15+10+5+5=35)');
  eq(r.verdict, 'Not ready', 'verdict');
});

test('14 verdict boundary: score exactly 85 is Ready to ship', () => {
  const r = scoreProject([done('A-1'), done('A-2'), done('A-3'), open('A-4')]);
  eq(r.completion, 75, 'completion');
  eq(r.score, 85, 'score (0.6*75 + 0.4*100)');
  eq(r.verdict, 'Ready to ship', 'verdict');
});

test('15 verdict boundary: score 84 is Almost there', () => {
  const issues = [done('A-1'), done('A-2'), done('A-3'), done('A-4'), done('A-5'),
    done('A-6'), done('A-7'), done('A-8'), done('A-9'),
    open('A-10', { blockedBy: [{ key: 'A-99', done: false }], due: yesterday })];
  const r = scoreProject(issues);
  eq(r.completion, 90, 'completion');
  eq(r.score, 84, 'score (0.6*90 + 0.4*75, penalties 15+10=25)');
  eq(r.verdict, 'Almost there', 'verdict');
});

test('16 verdict boundary: score exactly 50 is At risk', () => {
  const r = scoreProject([
    done('A-1'), done('A-2'), done('A-3'),
    open('A-4', { blockedBy: [{ key: 'A-9', done: false }], due: yesterday }),
    open('A-5', { blockedBy: [{ key: 'A-9', done: false }] }),
    open('A-6', { priority: 'High', assignee: null, updatedDaysAgo: 20 }),
  ]);
  eq(r.completion, 50, 'completion');
  eq(r.score, 50, 'score (0.6*50 + 0.4*50, penalties 30+10+5+5=50)');
  eq(r.verdict, 'At risk', 'verdict');
});

test('17 flagged issue counts as blocked: 15-point penalty, score 64 / At risk', () => {
  const r = scoreProject([
    done('A-1'), done('A-2'),
    open('A-3', { flagged: true }),
    open('A-4'),
  ], 'customfield_10021');
  eq(r.counts.blocked, 1, 'blocked count');
  eq(r.lists.blocked[0].flagged, true, 'blocked item flagged');
  eq(r.score, 64, 'score (0.6*50 + 0.4*85)');
  eq(r.verdict, 'At risk', 'verdict');
});

console.log(`\n${passed} passed, ${failed} failed (17 tests)`);
if (failed > 0) {
  console.log(`Failed: ${failedNames.join(', ')}`);
  process.exit(1);
}
