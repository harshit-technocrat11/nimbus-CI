import type {
  Repository,
  Workflow,
  WorkflowRun,
  Job,
  JobLog,
  Runner,
  CreateRepositoryInput,
  CreateWorkflowInput,
  CreateWorkflowRunInput,
} from '@/types/ci';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api';

export interface AuthUser {
  id: string;
  githubUsername: string;
  avatarUrl?: string | null;
  email?: string | null;
}

export interface GitHubRepoItem {
  id: number;
  name: string;
  fullName: string;
  owner: string;
  defaultBranch: string;
  private: boolean;
  htmlUrl: string;
  cloneUrl: string;
  description?: string | null;
  updatedAt: string;
  isConnected?: boolean;
}

function request(path: string, body?: unknown) {
  return fetch(API_BASE_URL + path, {
    cache: 'no-store',
    credentials: 'include',
    ...(body === undefined ? {} : {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  });
}

async function read<T>(path: string, message: string): Promise<T> {
  const response = await request(path);
  if (response.status === 401) throw new Error('Sign in with GitHub to continue.');
  if (!response.ok) throw new Error(message);
  return response.json();
}

async function find<T>(path: string, message: string): Promise<T | null> {
  const response = await request(path);
  if (response.status === 404) return null;
  if (response.status === 401) throw new Error('Sign in with GitHub to continue.');
  if (!response.ok) throw new Error(message);
  return response.json();
}

async function create<T>(path: string, body: unknown, message: string): Promise<T> {
  const response = await request(path, body);
  if (response.status === 401) throw new Error('Sign in with GitHub to continue.');
  if (!response.ok) throw new Error(message);
  return response.json();
}

export const api = {
  getLoginUrl(): string {
    const url = new URL(API_BASE_URL + '/auth/github');
    const devOrigin = process.env.NEXT_PUBLIC_DEV_FRONTEND_URL;
    if (devOrigin) url.searchParams.set('return_origin', devOrigin);
    return url.toString();
  },

  getWebhookUrl(): string | null {
    const base = API_BASE_URL.replace(/\/api\/?$/, '').replace(/\/$/, '');
    return base.startsWith('https://') ? base + '/api/webhooks/github' : null;
  },

  async getCurrentUser(): Promise<AuthUser | null> {
    try {
      const response = await request('/auth/me');
      if (!response.ok) return null;
      const data = await response.json();
      return data.user || null;
    } catch {
      return null;
    }
  },

  async logout(): Promise<boolean> {
    try {
      const response = await fetch(API_BASE_URL + '/auth/logout', { method: 'POST', credentials: 'include' });
      return response.ok;
    } catch {
      return false;
    }
  },

  async getGitHubRepos(): Promise<{ repositories: GitHubRepoItem[]; needsReauth?: boolean }> {
    const response = await request('/github/repos');
    if (response.status === 401) return { repositories: [], needsReauth: true };
    if (!response.ok) throw new Error('Failed to load GitHub repositories.');
    return response.json();
  },

  connectGitHubRepo(input: { name: string; owner: string; defaultBranch: string; url: string }) {
    return create<Repository>('/github/repos/connect', input, 'Failed to connect GitHub repository.');
  },

  getRepositories() {
    return read<Repository[]>('/repositories', 'Failed to load repositories.');
  },

  getRepository(id: string) {
    return find<Repository>('/repositories/' + encodeURIComponent(id), 'Failed to load repository.');
  },

  createRepository(input: CreateRepositoryInput) {
    return create<Repository>('/repositories', input, 'Failed to add repository.');
  },

  getWorkflows(repositoryId: string) {
    return read<Workflow[]>('/repositories/' + encodeURIComponent(repositoryId) + '/workflows', 'Failed to load workflows.');
  },

  getWorkflow(id: string) {
    return find<Workflow>('/workflows/' + encodeURIComponent(id), 'Failed to load workflow.');
  },

  createWorkflow(repositoryId: string, input: CreateWorkflowInput) {
    return create<Workflow>('/repositories/' + encodeURIComponent(repositoryId) + '/workflows', input, 'Failed to create workflow.');
  },

  getAllRuns() {
    return read<WorkflowRun[]>('/runs', 'Failed to load runs.');
  },

  getWorkflowRuns(workflowId: string) {
    return read<WorkflowRun[]>('/workflows/' + encodeURIComponent(workflowId) + '/runs', 'Failed to load workflow runs.');
  },

  getWorkflowRun(id: string) {
    return find<WorkflowRun>('/runs/' + encodeURIComponent(id), 'Failed to load run.');
  },

  createWorkflowRun(workflowId: string, input: CreateWorkflowRunInput = {}) {
    return create<WorkflowRun>('/workflows/' + encodeURIComponent(workflowId) + '/runs', input, 'Failed to start workflow run.');
  },

  getJobs(runId: string) {
    return read<Job[]>('/runs/' + encodeURIComponent(runId) + '/jobs', 'Failed to load jobs.');
  },

  getJobLogs(jobId: string) {
    return read<JobLog[]>('/jobs/' + encodeURIComponent(jobId) + '/logs', 'Failed to load saved logs.');
  },

  getRunners() {
    return read<Runner[]>('/runners', 'Failed to load runners.');
  },
};
