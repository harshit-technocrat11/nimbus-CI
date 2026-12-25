'use client';

import { useEffect, useState } from 'react';
import type { WorkflowRun } from '@/types/ci';

export interface CommitMetadata {
  title: string;
  authorName?: string;
  avatarUrl?: string;
}

const commits = new Map<string, { result: Promise<CommitMetadata | null>; expiresAt: number }>();

function commitEndpoint(run?: WorkflowRun | null) {
  const repository = run?.workflow?.repository;
  const sha = run?.commitSha;
  if (!repository || !sha || !/^[a-f0-9]{40}$/i.test(sha)) return null;

  try {
    const url = new URL(repository.url);
    if (url.origin !== 'https://github.com') return null;
    const match = url.pathname.match(/^\/([a-z0-9-]+)\/([a-z0-9_.-]+?)\/?$/i);
    if (!match) return null;
    const name = match[2]!.replace(/\.git$/i, '');
    return `https://api.github.com/repos/${match[1]}/${name}/commits/${sha}`;
  } catch {
    return null;
  }
}

function loadCommit(endpoint: string) {
  const cached = commits.get(endpoint);
  if (cached && cached.expiresAt > Date.now()) return cached.result;

  const entry = { expiresAt: Date.now() + 60_000, result: fetch(endpoint, { signal: AbortSignal.timeout(8000) })
    .then(async (response): Promise<CommitMetadata | null> => {
      if (!response.ok) return null;
      const data = (await response.json()) as {
        commit?: { message?: string; author?: { name?: string } };
        author?: { login?: string; avatar_url?: string } | null;
      };
      const title = data.commit?.message?.trim().split(/\r?\n/, 1)[0];
      if (!title) return null;

      const authorName = data.author?.login || data.commit?.author?.name;
      const avatar = data.author?.avatar_url;
      const avatarUrl = avatar?.startsWith('https://avatars.githubusercontent.com/') ? avatar : undefined;
      entry.expiresAt = Date.now() + 30 * 60_000;
      return { title, authorName, avatarUrl };
    })
    .catch(() => null) };
  if (commits.size >= 100 && !commits.has(endpoint)) {
    const oldest = commits.keys().next().value;
    if (oldest) commits.delete(oldest);
  }
  commits.set(endpoint, entry);
  return entry.result;
}

export function useCommitMetadata(run?: WorkflowRun | null) {
  const endpoint = commitEndpoint(run);
  const [loaded, setLoaded] = useState<{ endpoint: string; commit: CommitMetadata | null }>();

  useEffect(() => {
    if (!endpoint) return;
    let current = true;
    void loadCommit(endpoint).then((commit) => {
      if (current) setLoaded({ endpoint, commit });
    });
    return () => { current = false; };
  }, [endpoint]);

  return loaded?.endpoint === endpoint ? loaded?.commit ?? null : null;
}
