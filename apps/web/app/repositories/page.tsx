'use client';

import React, { useEffect, useState } from 'react';
import { useAccount } from '@/components/layout/AppShell';
import { Button } from '@/components/ui/button';
import { GitHubIcon } from '@/components/common/GitHubIcon';
import Link from 'next/link';
import { Repository } from '@/types/ci';
import { api } from '@/lib/api';
import { RepositoryList } from '@/components/repositories/RepositoryList';
import { TableSkeletonRows } from '@/components/common/LoadingSkeleton';
import { ErrorState } from '@/components/common/ErrorState';
import { ConnectGitHubDialog } from '@/components/repositories/ConnectGitHubDialog';

export default function RepositoriesPage() {
  const user = useAccount();
  const [repositories, setRepositories] = useState<Repository[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [connectModalOpen, setConnectModalOpen] = useState<boolean>(false);

  const fetchRepos = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await api.getRepositories();
      setRepositories(data);
      setIsLoading(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load repositories');
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchRepos();
  }, []);

  if (isLoading) {
    return (
      <div className="py-3">
        <TableSkeletonRows rows={5} />
      </div>
    );
  }

  if (error) {
    return <ErrorState message={error} onRetry={fetchRepos} />;
  }

  return (
    <div className="space-y-4">
      {repositories.length === 0 ? (
        <section className="mx-auto mt-8 max-w-xl rounded-xl border bg-card p-6 sm:mt-16 sm:p-9">
          <div className="mb-6 flex items-center gap-3 text-sm text-muted-foreground">
            <GitHubIcon size={18} /> @{user?.githubUsername}
          </div>
          <h1 className="text-2xl font-semibold tracking-tight">Connect your first repository</h1>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            Choose a GitHub repository, add <code className="text-foreground">nimbus-ci.yml</code> at its root, then push a commit to watch your first build.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Button onClick={() => setConnectModalOpen(true)} className="gap-2"><GitHubIcon size={16} /> Choose repository</Button>
            <Button asChild variant="outline"><Link href="/repositories/setup">View setup guide</Link></Button>
          </div>
        </section>
      ) : <RepositoryList
        repositories={repositories}
        onOpenConnectModal={() => setConnectModalOpen(true)}
      />}

      <ConnectGitHubDialog
        open={connectModalOpen}
        onClose={() => setConnectModalOpen(false)}
        onConnected={() => fetchRepos()}
      />
    </div>
  );
}
