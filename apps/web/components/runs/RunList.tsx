'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ChevronRight, GitBranch, GitCommit, PlaySquare, Search, X } from 'lucide-react';
import type { WorkflowRun } from '@/types/ci';
import { EmptyState } from '@/components/common/EmptyState';
import { ListPagination, listPageSize } from '@/components/common/ListPagination';
import { StatusBadge } from '@/components/common/StatusBadge';
import { useCommitMetadata } from '@/hooks/useCommitMetadata';
import { formatDuration, formatFullDateTime, formatRelativeTime, formatShortSha } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { CommitAuthor } from '@/components/runs/CommitAuthor';
import { RunProgress } from '@/components/runs/RunProgress';

interface RunListProps {
  runs: WorkflowRun[];
  showRepoColumn?: boolean;
  title?: string;
  subtitle?: string;
}

const statuses = [
  ['QUEUED', 'Queued'],
  ['RUNNING', 'Running'],
  ['SUCCESS', 'Passed'],
  ['FAILED', 'Failed'],
  ['CANCELLED', 'Cancelled'],
];
const selectClass = 'h-9 max-w-full rounded-lg border bg-card/70 px-3 text-sm text-foreground';

function RunRow({ run, showRepository }: { run: WorkflowRun; showRepository: boolean }) {
  const commit = useCommitMetadata(run);
  const repository = run.workflow?.repository;
  const workflow = run.workflow?.name || 'Workflow run';

  return (
    <li>
      <Link href={'/runs/' + run.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-4 py-3.5 hover:bg-card/65 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring lg:grid-cols-[minmax(0,1fr)_auto_minmax(8rem,12rem)_auto] lg:gap-4">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold" title={commit?.title}>{commit?.title || `${run.branch} · ${formatShortSha(run.commitSha)}`}</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <span className="font-mono">#{run.id.replace(/^run-/, '').slice(0, 8)}</span>
            <span className="break-words">{workflow}</span>
            {showRepository && repository && <span className="break-all">{repository.name}</span>}
            <span className="inline-flex min-w-0 items-center gap-1 break-all"><GitBranch size={12} className="shrink-0" />{run.branch}</span>
            {run.commitSha && (
              <code className="inline-flex items-center gap-1" title={run.commitSha}><GitCommit size={12} />{formatShortSha(run.commitSha)}</code>
            )}
          </div>
        </div>
        <div className="flex flex-col items-end gap-1">
          <StatusBadge status={run.status} />
          <RunProgress jobs={run.jobs ?? []} />
        </div>
        <div className="col-span-2 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground lg:col-span-1 lg:justify-end lg:text-right">
          {commit?.authorName && <CommitAuthor authorName={commit.authorName} avatarUrl={commit.avatarUrl} />}
          <div className="flex items-center gap-2">
            <time dateTime={run.createdAt} title={formatFullDateTime(run.createdAt)}>{formatRelativeTime(run.createdAt)}</time>
            {run.startedAt && <span className="font-mono">{formatDuration(run.startedAt, run.completedAt)}</span>}
          </div>
        </div>
        <ChevronRight size={15} className="hidden text-muted-foreground lg:block" aria-hidden="true" />
      </Link>
    </li>
  );
}
export function RunList({ runs, showRepoColumn = true, title = 'Runs', subtitle }: RunListProps) {
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [branch, setBranch] = useState('');
  const [repositoryId, setRepositoryId] = useState('');
  const [offset, setOffset] = useState(0);
  const term = query.trim().toLowerCase();
  const branches = [...new Set(runs.map((run) => run.branch).filter(Boolean))].sort();
  const repositories = new Map(runs.flatMap((run) => {
    const repository = run.workflow?.repository;
    return repository ? [[repository.id, repository.owner + '/' + repository.name] as const] : [];
  }));

  const isFiltered = Boolean(term || status || branch || repositoryId);
  const filtered = runs.filter((run) => {
    const repo = run.workflow?.repository;
    return (!status || run.status === status) &&
      (!branch || run.branch === branch) &&
      (!repositoryId || repo?.id === repositoryId) &&
      (!term || [repo?.name, repo?.owner, run.workflow?.name, run.branch, run.commitSha, run.id]
        .some((value) => value?.toLowerCase().includes(term)));
  });
  const pageOffset = Math.min(offset, Math.floor(Math.max(0, filtered.length - 1) / listPageSize) * listPageSize);

  function clearFilters() {
    setQuery('');
    setStatus('');
    setBranch('');
    setRepositoryId('');
    setOffset(0);
  }

  return (
    <section className="space-y-4" aria-label={title}>
      <header>
        {showRepoColumn ? <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{title}</h1> : <h2 className="text-lg font-semibold">{title}</h2>}
        {subtitle && <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>}
      </header>
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Run filters">
        <div className="relative w-full sm:w-56">
          <Search size={15} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input type="search" aria-label="Search runs" placeholder="Search by repo, branch or SHA" value={query}
            onChange={(event) => { setQuery(event.target.value); setOffset(0); }} className="h-9 rounded-lg pl-8" />
        </div>
        {showRepoColumn && repositories.size > 0 && (
          <select aria-label="Repository" className={selectClass} value={repositoryId} onChange={(event) => {
            setRepositoryId(event.target.value);
            setOffset(0);
          }}>
            <option value="">All repositories</option>
            {[...repositories].sort((a, b) => a[1].localeCompare(b[1])).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        )}
        <select aria-label="Branch" className={selectClass} value={branch} onChange={(event) => {
          setBranch(event.target.value);
          setOffset(0);
        }}>
          <option value="">All branches</option>
          {branches.map((item) => <option key={item} value={item}>{item}</option>)}
        </select>
        <select aria-label="Run status" className={selectClass} value={status} onChange={(event) => {
          setStatus(event.target.value);
          setOffset(0);
        }}>
          <option value="">All statuses</option>
          {statuses.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        {isFiltered && <Button variant="ghost" size="sm" onClick={clearFilters} className="gap-1.5"><X size={14} /> Clear filters</Button>}
      </div>
      <div className="overflow-hidden rounded-xl border">
        <p className="border-b bg-card px-4 py-3 text-sm font-medium">{filtered.length} {filtered.length === 1 ? 'run' : 'runs'}</p>
        {!filtered.length ? (
          <div className="p-4">
            <EmptyState icon={<PlaySquare size={22} />} title={isFiltered ? 'No matching runs' : 'No runs yet'}
              description={isFiltered ? 'Try another search or clear your filters.' : 'Push a commit to a connected repository or start a workflow manually.'} />
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {filtered.slice(pageOffset, pageOffset + listPageSize).map((run) => (
              <RunRow key={run.id} run={run} showRepository={showRepoColumn} />
            ))}
          </ul>
        )}
        <ListPagination count={filtered.length} offset={pageOffset} onChange={setOffset} label="runs" />
      </div>
    </section>
  );
}
