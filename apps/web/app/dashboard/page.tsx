'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, CircleAlert, FolderGit2, Activity } from 'lucide-react';
import { api } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/common/ErrorState';
import { TableSkeletonRows } from '@/components/common/LoadingSkeleton';
import type { Repository, WorkflowRun } from '@/types/ci';

export default function DashboardPage() {
  const [data, setData] = useState<{ repositories: Repository[]; runs: WorkflowRun[] }>();
  const [error, setError] = useState('');

  async function load() {
    setError('');
    try {
      const [repositories, runs] = await Promise.all([api.getRepositories(), api.getAllRuns()]);
      setData({ repositories, runs });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load dashboard.');
    }
  }

  useEffect(() => { void load(); }, []);

  const runs = data?.runs ?? [];
  const active = runs.filter((run) => run.status === 'QUEUED' || run.status === 'RUNNING');
  const latestByBranch = new Map<string, WorkflowRun>();
  for (const run of runs) {
    const key = JSON.stringify([run.workflowId, run.branch]);
    if (!latestByBranch.has(key)) latestByBranch.set(key, run);
  }
  const failures = [...latestByBranch.values()].filter((run) => run.status === 'FAILED');
  const failure = failures[0];
  const current = active.find((run) => run.status === 'RUNNING') ?? active[0];
  const nextAction = !data?.repositories.length
    ? { title: 'Connect your first repository', description: 'Add a GitHub repository to start running CI.', href: '/repositories', label: 'Open repositories' }
    : failure
      ? {
          title: 'A workflow needs attention',
          description: `${failure.workflow?.name || 'A workflow'} failed on ${failure.branch}.`,
          href: `/runs/${failure.id}`,
          label: 'Inspect failed run',
        }
      : current
        ? { title: 'A run is in progress', description: 'Open the run to check job status and output.', href: `/runs/${current.id}`, label: 'Open active run' }
        : runs.length
          ? { title: 'No active runs or current failures', description: 'Use run history to review earlier results and logs.', href: '/runs', label: 'Browse run history' }
          : { title: 'Ready for your first run', description: 'Push a commit to a connected repo, or trigger a workflow from its repository page.', href: '/repositories', label: 'Open repositories' };

  return (
    <div className="space-y-7">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b pb-5">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Dashboard</h1>
          <p className="mt-1 text-sm text-muted-foreground">CI activity across your connected repositories.</p>
        </div>
      </header>
      {error ? <ErrorState message={error} onRetry={load} /> : !data ? <TableSkeletonRows rows={4} /> : (
        <>
          <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {[
              { label: 'Connected repositories', value: data.repositories.length, icon: FolderGit2 },
              { label: 'Queued or running', value: active.length, icon: Activity },
              { label: 'Branches with a failed latest run', value: failures.length, icon: CircleAlert },
            ].map(({ label, value, icon: Icon }) => (
              <div key={label} className="rounded-xl border bg-card/50 p-4">
                <dt className="flex items-center gap-2 text-sm text-muted-foreground"><Icon size={16} />{label}</dt>
                <dd className="mt-2 text-2xl font-semibold tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
          <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-card/50 p-4 sm:p-5" aria-labelledby="dashboard-next">
            <div className="min-w-0">
              <h2 id="dashboard-next" className="break-words text-base font-semibold">{nextAction.title}</h2>
              <p className="mt-1 break-words text-sm text-muted-foreground">{nextAction.description}</p>
            </div>
            <Button asChild variant="outline" className="gap-2">
              <Link href={nextAction.href}>{nextAction.label} <ArrowRight size={14} /></Link>
            </Button>
          </section>
        </>
      )}
    </div>
  );
}
