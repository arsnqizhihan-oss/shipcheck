import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Button,
  Heading,
  Inline,
  Lozenge,
  ProgressBar,
  SectionMessage,
  Spinner,
  Stack,
  Text,
  useProductContext,
} from '@forge/react';
import { invoke } from '@forge/bridge';

const toneToSectionMessage = (tone) => {
  if (tone === 'success') return 'success';
  if (tone === 'inprogress') return 'information';
  if (tone === 'moved') return 'warning';
  return 'error';
};

const toneToProgress = (tone) => {
  if (tone === 'success') return 'success';
  if (tone === 'removed') return 'danger';
  return 'default';
};

function IssueRow({ item, extra }) {
  return (
    <Inline space="space.100" alignBlock="center">
      <Text>
        <Text weight="bold">{item.key}</Text> — {item.summary}
      </Text>
      {item.status ? <Lozenge appearance="default">{item.status}</Lozenge> : null}
      {extra ? <Text>{extra}</Text> : null}
    </Inline>
  );
}

function IssueList({ title, items, emptyText, extraOf }) {
  return (
    <Stack space="space.100">
      <Heading size="small">{title}</Heading>
      {items.length === 0 ? (
        <Text>{emptyText}</Text>
      ) : (
        items.map((item) => (
          <IssueRow key={item.key} item={item} extra={extraOf ? extraOf(item) : null} />
        ))
      )}
    </Stack>
  );
}

function ProjectPage({ projectKey }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshCount, setRefreshCount] = useState(0);

  useEffect(() => {
    setLoading(true);
    setError(null);
    invoke('getProjectReadiness', { projectKey })
      .then((result) => {
        setData(result);
        setLoading(false);
      })
      .catch((e) => {
        setError(e.message || 'Failed to load readiness data.');
        setLoading(false);
      });
  }, [projectKey, refreshCount]);

  if (loading) return <Spinner size="large" label="Loading release readiness…" />;
  if (error) {
    return (
      <Stack space="space.200">
        <SectionMessage title="ShipCheck could not load" appearance="error">
          <Text>{error}</Text>
        </SectionMessage>
        <Button onClick={() => setRefreshCount((c) => c + 1)}>Try again</Button>
      </Stack>
    );
  }

  return (
    <Stack space="space.300">
      <Inline space="space.200" alignBlock="center">
        <Heading size="large">Release readiness: {data.score}/100</Heading>
        <Lozenge appearance={data.tone} isBold>
          {data.verdict}
        </Lozenge>
      </Inline>
      <Text>
        Project {data.projectKey} — {data.doneCount} of {data.total} issues done
        {data.issuesTotal > data.issuesScanned
          ? ` (scored from the ${data.issuesScanned} most recently updated of ${data.issuesTotal})`
          : ''}
        .
      </Text>
      <Stack space="space.100">
        <Text>
          <Text weight="bold">Completion: {data.completion}%</Text>
        </Text>
        <ProgressBar value={data.completion / 100} appearance={toneToProgress(data.tone)} />
      </Stack>
      <Inline space="space.300" shouldWrap>
        <Text>
          <Text weight="bold">{data.counts.blocked}</Text> blocked by open work
        </Text>
        <Text>
          <Text weight="bold">{data.counts.overdue}</Text> overdue
        </Text>
        <Text>
          <Text weight="bold">{data.counts.unassignedHigh}</Text> unassigned high priority
        </Text>
        <Text>
          <Text weight="bold">{data.counts.stale}</Text> stale (no update in 14+ days)
        </Text>
      </Inline>
      <SectionMessage title="How the score works" appearance="information">
        <Text>
          Score = 60% completion + 40% health. Health starts at 100 and loses points for open
          blockers (15 each, max 30), overdue issues (10 each, max 30), unassigned high-priority
          issues (5 each, max 15) and stale issues (5 each, max 15). Fix the lists below and the
          score moves.
        </Text>
      </SectionMessage>
      <IssueList
        title="Blocked by open work"
        items={data.lists.blocked}
        emptyText="Nothing is blocked. Nice work."
        extraOf={(item) =>
          item.flagged ? 'flagged as impediment' : `blocked by ${item.blockedBy.map((b) => b.key).join(', ')}`
        }
      />
      <IssueList
        title="Overdue"
        items={data.lists.overdue}
        emptyText="Nothing overdue."
        extraOf={(item) => `due ${item.duedate}`}
      />
      <IssueList
        title="Unassigned high priority"
        items={data.lists.unassignedHigh}
        emptyText="Every high-priority issue has an owner."
        extraOf={(item) => item.priority}
      />
      <IssueList
        title="Stale — no update in 14+ days"
        items={data.lists.stale}
        emptyText="Nothing stale."
        extraOf={(item) => `${item.daysStale} days since update`}
      />
      <Button onClick={() => setRefreshCount((c) => c + 1)}>Refresh</Button>
    </Stack>
  );
}

function IssuePanel({ issueKey }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    invoke('getIssueHealth', { issueKey })
      .then((result) => {
        setData(result);
        setLoading(false);
      })
      .catch((e) => {
        setError(e.message || 'Failed to load issue health.');
        setLoading(false);
      });
  }, [issueKey]);

  if (loading) return <Spinner size="medium" label="Checking issue health…" />;
  if (error) {
    return (
      <SectionMessage title="ShipCheck could not load" appearance="error">
        <Text>{error}</Text>
      </SectionMessage>
    );
  }

  return (
    <Stack space="space.200">
      <SectionMessage title={data.verdict} appearance={toneToSectionMessage(data.tone)}>
        <Text>
          {data.key} — {data.summary}
        </Text>
      </SectionMessage>
      <Stack space="space.050">
        <Text>
          Status: <Text weight="bold">{data.status}</Text> · Type: {data.issueType} · Priority:{' '}
          <Text weight="bold">{data.priority}</Text>
        </Text>
        <Text>Assignee: {data.assignee || 'Unassigned'}</Text>
        <Text>
          Open for {data.ageDays} days · Last updated{' '}
          {data.daysSinceUpdate === 0 ? 'today' : `${data.daysSinceUpdate} days ago`}
          {data.duedate ? ` · Due ${data.duedate}` : ''}
        </Text>
      </Stack>
      {data.problems.length > 0 ? (
        <Stack space="space.050">
          <Heading size="small">Risks</Heading>
          {data.problems.map((p, i) => (
            <Text key={i}>• {p}</Text>
          ))}
        </Stack>
      ) : null}
      {data.blockedBy.length > 0 ? (
        <Stack space="space.050">
          <Heading size="small">Blocked by</Heading>
          {data.blockedBy.map((b) => (
            <Inline key={b.key} space="space.100" alignBlock="center">
              <Text>
                <Text weight="bold">{b.key}</Text> — {b.summary}
              </Text>
              <Lozenge appearance={b.done ? 'success' : 'removed'}>
                {b.done ? 'Done' : b.status}
              </Lozenge>
            </Inline>
          ))}
        </Stack>
      ) : null}
      {data.blocks.length > 0 ? (
        <Stack space="space.050">
          <Heading size="small">Blocks</Heading>
          {data.blocks.map((b) => (
            <Inline key={b.key} space="space.100" alignBlock="center">
              <Text>
                <Text weight="bold">{b.key}</Text> — {b.summary}
              </Text>
              <Lozenge appearance={b.done ? 'success' : 'default'}>
                {b.done ? 'Done' : b.status}
              </Lozenge>
            </Inline>
          ))}
        </Stack>
      ) : null}
    </Stack>
  );
}

const App = () => {
  const context = useProductContext();
  const issueKey = context?.extension?.issue?.key;
  const projectKey = context?.extension?.project?.key;

  if (issueKey) return <IssuePanel issueKey={issueKey} />;
  if (projectKey) return <ProjectPage projectKey={projectKey} />;
  return (
    <SectionMessage title="ShipCheck" appearance="information">
      <Text>Open a Jira project or issue to see release readiness.</Text>
    </SectionMessage>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
