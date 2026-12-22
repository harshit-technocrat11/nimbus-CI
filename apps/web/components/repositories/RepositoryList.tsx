'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ChevronRight, FolderGit2, GitBranch, GitFork, Search } from 'lucide-react';
import type { Repository } from '@/types/ci';
import { StatusBadge } from '@/components/common/StatusBadge';
import { EmptyState } from '@/components/common/EmptyState';
import { ListPagination, listPageSize } from '@/components/common/ListPagination';
import { formatRelativeTime, formatShortSha } from '@/lib/utils';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';

export function RepositoryList({ repositories, onOpenConnectModal }: {
  repositories: Repository[];
  onOpenConnectModal: () => void;
}) {
  const [search, setSearch] = useState('');
  const [offset, setOffset] = useState(0);
  const filtered = repositories.filter((repo) =>
    (repo.owner + '/' + repo.name).toLowerCase().includes(search.trim().toLowerCase())
  );
  const pageOffset = Math.min(offset, Math.floor(Math.max(0, filtered.length - 1) / listPageSize) * listPageSize);

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Repositories</h1>
          <p className="mt-1 text-sm text-muted-foreground">Manage connected GitHub repositories and their workflows.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="outline" className="h-9"><Link href="/repositories/setup">Setup guide</Link></Button>
          <Button onClick={onOpenConnectModal} className="h-9 gap-2"><GitFork size={15} /> Connect repository</Button>
        </div>
      </header>
      <div className="overflow-hidden rounded-xl border">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-card px-4 py-3">
          <p className="text-sm font-medium">{filtered.length} {filtered.length === 1 ? 'repository' : 'repositories'}</p>
          <div className="relative w-full sm:w-60">
            <Search size={15} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input aria-label="Search repositories" placeholder="Search repositories" value={search}
              onChange={(event) => { setSearch(event.target.value); setOffset(0); }} className="pl-8" />
          </div>
        </div>
        {filtered.length === 0 ? (
          <div className="p-4">
            <EmptyState icon={<FolderGit2 size={24} />} title={search ? 'No matching repositories' : 'No connected repositories'}
              description={search ? 'Try searching by owner or repository name.' : 'Connect a GitHub repository to view its workflows and runs.'} />
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {filtered.slice(pageOffset, pageOffset + listPageSize).map((repo) => {
              const latestRun = repo.latestRun ?? repo.workflows?.flatMap((workflow) => workflow.runs ?? [])
                .sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt))[0];
              return (
              <li key={repo.id}>
                <Link href={'/repositories/' + repo.id} className="grid min-h-20 grid-cols-[minmax(0,1fr)_auto] items-center gap-2 px-4 py-3 hover:bg-card/65 sm:grid-cols-[minmax(0,1fr)_auto_7rem_auto] sm:gap-4">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="hidden size-9 shrink-0 place-items-center rounded-md border bg-card text-primary sm:grid"><FolderGit2 size={16} /></span>
                    <div className="min-w-0">
                      <p className="break-all text-sm font-semibold"><span className="font-normal text-muted-foreground">{repo.owner}/</span>{repo.name}</p>
                      <p className="mt-1 flex flex-wrap items-center gap-1.5 break-all font-mono text-xs text-muted-foreground">
                        <GitBranch size={12} />{repo.defaultBranch}
                        {latestRun?.commitSha && <span>· {formatShortSha(latestRun.commitSha)}</span>}
                      </p>
                    </div>
                  </div>
                  <div className="text-right">{latestRun ? <StatusBadge status={latestRun.status} /> : <span className="text-xs text-muted-foreground">No runs</span>}</div>
                  <p className="col-span-2 text-xs text-muted-foreground sm:col-span-1 sm:text-right">
                    {latestRun ? formatRelativeTime(latestRun.createdAt) : ''}
                  </p>
                  <ChevronRight size={15} className="hidden text-muted-foreground sm:block" aria-hidden="true" />
                </Link>
              </li>
              );
            })}
          </ul>
        )}
        <ListPagination count={filtered.length} offset={pageOffset} onChange={setOffset} label="repositories" />
      </div>
    </div>
  );
}
