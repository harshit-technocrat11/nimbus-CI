'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ChevronRight, GitBranch, PlaySquare, Search } from 'lucide-react';
import type { WorkflowRun } from '@/types/ci';
import { EmptyState } from '@/components/common/EmptyState';
import { ListPagination, listPageSize } from '@/components/common/ListPagination';
import { StatusBadge } from '@/components/common/StatusBadge';
import { formatDuration, formatRelativeTime, formatShortSha } from '@/lib/utils';
import { Input } from '@/components/ui/input';

interface RunListProps {
  runs: WorkflowRun[];
  showRepoColumn?: boolean;
  title?: string;
  subtitle?: string;
}

export function RunList({ runs, showRepoColumn = true, title = 'Runs', subtitle }: RunListProps) {
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [offset, setOffset] = useState(0);
  const term = query.trim().toLowerCase();
  const filtered = runs.filter((run) => {
    const repo = run.workflow?.repository;
    return (!status || run.status === status) &&
      [repo?.name, repo?.owner, run.workflow?.name, run.branch, run.commitSha, run.id]
        .some((value) => value?.toLowerCase().includes(term));
  });
  const pageOffset = Math.min(offset, Math.floor(Math.max(0, filtered.length - 1) / listPageSize) * listPageSize);

  return (
    <section className="space-y-4" aria-label={title}>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          {showRepoColumn ? <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{title}</h1> : <h2 className="text-lg font-semibold">{title}</h2>}
          {subtitle && <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>}
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <div className="relative min-w-0 flex-1 sm:w-56">
            <Search size={15} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input aria-label="Search runs" placeholder="Search runs" value={query} onChange={(event) => {
              setQuery(event.target.value);
              setOffset(0);
            }} className="h-9 pl-8" />
          </div>
          <select aria-label="Run status" className="h-9 rounded-md border bg-card px-2 text-sm" value={status} onChange={(event) => {
            setStatus(event.target.value);
            setOffset(0);
          }}>
            <option value="">All statuses</option>
            <option value="QUEUED">Queued</option>
            <option value="RUNNING">Running</option>
            <option value="SUCCESS">Passed</option>
            <option value="FAILED">Failed</option>
            <option value="CANCELLED">Cancelled</option>
          </select>
        </div>
      </header>
      <div className="overflow-hidden rounded-xl border">
        <p className="border-b bg-card px-4 py-3 text-sm font-medium">{filtered.length} {filtered.length === 1 ? 'run' : 'runs'}</p>
        {!filtered.length ? (
          <div className="p-4">
            <EmptyState icon={<PlaySquare size={22} />} title={query || status ? 'No matching runs' : 'No runs yet'}
              description={query || status ? 'Try another search or status.' : 'Push a commit to a connected repository or start a workflow manually.'} />
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {filtered.slice(pageOffset, pageOffset + listPageSize).map((run) => (
              <li key={run.id}>
                <Link href={'/runs/' + run.id} className="grid min-h-20 grid-cols-[minmax(0,1fr)_auto] items-center gap-2 px-4 py-3 hover:bg-card/65 sm:grid-cols-[minmax(0,1fr)_auto_6rem_auto] sm:gap-4">
                  <div className="min-w-0">
                    <p className="break-words text-sm font-semibold">{run.workflow?.name || 'Workflow run'}</p>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                      {showRepoColumn && run.workflow?.repository && <span className="break-all">{run.workflow.repository.name}</span>}
                      <span className="inline-flex min-w-0 items-center gap-1 break-all"><GitBranch size={12} className="shrink-0" />{run.branch}</span>
                      {run.commitSha && <code>{formatShortSha(run.commitSha)}</code>}
                    </div>
                  </div>
                  <div className="text-right"><StatusBadge status={run.status} /></div>
                  <div className="col-span-2 flex gap-2 text-xs text-muted-foreground sm:col-span-1 sm:block sm:text-right">
                    <p>{formatRelativeTime(run.createdAt)}</p>
                    <p className="font-mono">{formatDuration(run.startedAt, run.completedAt)}</p>
                  </div>
                  <ChevronRight size={15} className="hidden text-muted-foreground sm:block" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        )}
        <ListPagination count={filtered.length} offset={pageOffset} onChange={setOffset} label="runs" />
      </div>
    </section>
  );
}
