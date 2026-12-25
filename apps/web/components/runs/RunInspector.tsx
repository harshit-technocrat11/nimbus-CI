'use client';

import { useEffect, useState } from 'react';
import { Clock, GitBranch, GitCommit, RefreshCw, RotateCcw } from 'lucide-react';
import { api } from '@/lib/api';
import { cn, formatDuration, formatRelativeTime, formatShortSha } from '@/lib/utils';
import type { WorkflowRun } from '@/types/ci';
import { ErrorState } from '@/components/common/ErrorState';
import { CardSkeletonList } from '@/components/common/LoadingSkeleton';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Breadcrumbs } from '@/components/layout/Breadcrumbs';
import { LogViewer } from '@/components/logs/LogViewer';
import { Button } from '@/components/ui/button';
import { RunCIDialog } from '@/components/runs/RunCIDialog';
import { RunProgress } from '@/components/runs/RunProgress';
import { CommitAuthor } from '@/components/runs/CommitAuthor';
import { useCommitMetadata } from '@/hooks/useCommitMetadata';

function isActive(status?: string) {
  return status === 'RUNNING' || status === 'QUEUED';
}

export function RunInspector({ runId, initialJobId }: { runId: string; initialJobId?: string }) {
  const [run, setRun] = useState<WorkflowRun | null>(null);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [selectedId, setSelectedId] = useState(initialJobId);
  const [rerunOpen, setRerunOpen] = useState(false);
  const commit = useCommitMetadata(run);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        const data = await api.getWorkflowRun(runId);
        if (cancelled) return;
        if (!data) throw new Error('Workflow run not found.');
        setRun(data);
        setSelectedId((selection) => {
          const available = data.jobs ?? [];
          if (selection && available.some((job) => job.id === selection)) return selection;
          return (available.find((job) => job.status === 'FAILED') ??
            available.find((job) => job.status === 'RUNNING') ?? available[0])?.id;
        });
        setError('');
        if (isActive(data.status) || data.jobs?.some((job) => isActive(job.status))) {
          timer = setTimeout(load, 5000);
        }
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load run.');
      }
    }
    void load();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [runId, refresh]);

  function retry() {
    setError('');
    setRefresh((value) => value + 1);
  }

  if (!run) return error ? <ErrorState message={error} onRetry={retry} /> : <CardSkeletonList count={2} />;

  const jobs = run.jobs ?? [];
  const selectedJob = jobs.find((job) => job.id === selectedId) ?? jobs[0];
  const repository = run.workflow?.repository;
  const shortId = run.id.replace(/^run-/, '').slice(0, 8);
  const canRerun = Boolean(run.workflowId && /^[a-f0-9]{40}$/i.test(run.commitSha ?? ''));

  function selectJob(id: string) {
    setSelectedId(id);
    const url = new URL(window.location.href);
    url.searchParams.set('job', id);
    window.history.replaceState(null, '', url);
  }

  return (
    <div className="run-inspector flex min-h-0 flex-col gap-4">
      <Breadcrumbs items={[{ label: 'Run History', href: '/runs' }, { label: 'Run ' + shortId }]} />
      <header className="shrink-0 space-y-3 border-b pb-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-wrap items-center gap-3">
            <h1 className="break-words text-2xl font-semibold tracking-tight sm:text-3xl">{run.workflow?.name || 'Workflow run'}</h1>
            <StatusBadge status={run.status} />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={retry} className="gap-2"><RefreshCw size={14} /> Refresh</Button>
            {canRerun && (
              <Button size="sm" className="gap-2" onClick={() => setRerunOpen(true)}><RotateCcw size={14} /> Re-run workflow</Button>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted-foreground">
          {repository && <span className="break-all">{repository.owner}/{repository.name}</span>}
          <span className="inline-flex items-center gap-1.5 break-all"><GitBranch size={14} />{run.branch}</span>
          {run.commitSha && <code className="inline-flex items-center gap-1.5"><GitCommit size={14} />{formatShortSha(run.commitSha)}</code>}
          <span className="inline-flex items-center gap-1.5"><Clock size={14} />{formatRelativeTime(run.queuedAt)}</span>
          {commit?.authorName && <CommitAuthor authorName={commit.authorName} avatarUrl={commit.avatarUrl} />}
        </div>
        {commit?.title && <p className="truncate text-sm text-foreground" title={commit.title}>{commit.title}</p>}
        {run.errorMessage && <p className="max-h-20 overflow-y-auto break-words text-sm text-destructive">{run.errorMessage}</p>}
      </header>
      {error && (
        <div role="alert" className="flex shrink-0 items-center justify-between gap-2 rounded-md border border-destructive/30 px-3 py-2 text-xs text-destructive">
          <span>{error}</span>
          <Button variant="ghost" size="sm" onClick={retry}>Retry</Button>
        </div>
      )}
      <div className="run-inspector-panes flex min-h-0 min-w-0 flex-col gap-4 lg:grid lg:grid-cols-[minmax(12rem,15rem)_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)]">
        <section aria-labelledby="run-jobs" className="flex min-h-0 min-w-0 shrink-0 flex-col rounded-lg border bg-card/35 lg:self-start lg:max-h-full">
          <div className="flex shrink-0 items-center justify-between border-b px-3 py-2.5">
            <h2 id="run-jobs" className="text-sm font-semibold">Jobs</h2>
            <RunProgress jobs={jobs} />
          </div>
          {jobs.length === 0 ? <p className="p-3 text-sm text-muted-foreground">No jobs recorded.</p> : (
            <ul className="grid min-h-0 max-h-28 content-start gap-1 overflow-y-auto overscroll-contain p-2 sm:grid-cols-2 lg:max-h-none lg:grid-cols-1">
              {jobs.map((job) => (
                <li key={job.id} className="min-w-0">
                  <button type="button" aria-pressed={selectedJob?.id === job.id} onClick={() => selectJob(job.id)}
                    className={cn('flex min-h-11 w-full items-center gap-2 rounded-md border border-transparent px-2.5 py-2 text-left text-sm focus-visible:ring-2 focus-visible:ring-ring',
                      selectedJob?.id === job.id ? 'border-primary/25 bg-primary/10 text-foreground' : 'text-muted-foreground hover:bg-card hover:text-foreground')}>
                    <StatusBadge status={job.status} showLabel={false} className="shrink-0 border-0 bg-transparent px-0" />
                    <span className="sr-only">{job.status}: </span>
                    <span className="min-w-0 flex-1 break-words">{job.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
        {selectedJob && (
          <section aria-label={selectedJob.name + ' output'} className="run-output flex min-h-0 min-w-0 flex-col gap-3">
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <h2 className="break-all text-base font-semibold">{selectedJob.name}</h2>
              <StatusBadge status={selectedJob.status} />
              {selectedJob.startedAt && <span className="font-mono text-xs text-muted-foreground">{formatDuration(selectedJob.startedAt, selectedJob.completedAt)}</span>}
            </div>
            <LogViewer key={selectedJob.id} job={selectedJob} initialLogs={selectedJob.logs} jobStatus={selectedJob.status} isLive={isActive(selectedJob.status)} />
          </section>
        )}
      </div>
      {rerunOpen && canRerun && (
        <RunCIDialog open onClose={() => setRerunOpen(false)} repository={repository} rerun={run} />
      )}
    </div>
  );
}
