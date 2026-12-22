import Link from 'next/link';
import { ArrowRight, FileCode, GitFork, Radio } from 'lucide-react';
import { Breadcrumbs } from '@/components/layout/Breadcrumbs';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';

const workflow = [
  'name: Verify',
  'jobs:',
  '  test:',
  '    image: node:22',
  '    steps:',
  '      - run: npm ci',
  '      - run: npm test',
].join('\n');

export default function RepositorySetupPage() {
  const webhookUrl = api.getWebhookUrl();

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Breadcrumbs items={[{ label: 'Repositories', href: '/repositories' }, { label: 'Setup guide' }]} />
      <header>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Repository setup</h1>
        <p className="mt-2 text-sm text-muted-foreground">Connect a GitHub repository and verify your first push-triggered run.</p>
      </header>

      <ol className="divide-y divide-border overflow-hidden rounded-xl border bg-card/50">
        <li className="space-y-3 p-4 sm:p-5">
          <h2 className="flex items-center gap-2 font-semibold"><GitFork size={17} className="text-primary" /> Connect a repository</h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Sign in with GitHub, open Repositories, and select <strong className="text-foreground">Connect repository</strong>.
            Use a public repository the worker can clone. You need owner or admin access to manage that repository’s webhooks.
          </p>
          <Button asChild variant="outline" size="sm" className="gap-2">
            <Link href="/repositories">Open repositories <ArrowRight size={14} /></Link>
          </Button>
        </li>

        <li className="space-y-3 p-4 sm:p-5">
          <h2 className="flex items-center gap-2 font-semibold"><FileCode size={17} className="text-primary" /> Add a workflow file</h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Commit <code className="text-foreground">nimbus-ci.yml</code> at the repository root.
            This example assumes a Node.js project with a lockfile and a test script.
          </p>
          <pre className="overflow-x-auto rounded-md border bg-background p-3 font-mono text-xs leading-6"><code>{workflow}</code></pre>
        </li>

        <li className="space-y-3 p-4 sm:p-5">
          <h2 className="flex items-center gap-2 font-semibold"><Radio size={17} className="text-primary" /> Verify push deliveries</h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Nimbus tries to register the webhook when you connect through GitHub with sufficient permissions.
            In the GitHub repo, open <strong className="text-foreground">Settings → Webhooks</strong>.
            If a Nimbus webhook already points to the URL below, use it. If it points to an old URL, edit it.
            If no Nimbus webhook exists, choose <strong className="text-foreground">Add webhook</strong>.
          </p>
          {webhookUrl ? (
            <div className="space-y-1 rounded-md border bg-background p-3">
              <p className="text-xs font-medium text-muted-foreground">Payload URL</p>
              <code className="block break-all text-sm">{webhookUrl}</code>
            </div>
          ) : (
            <p className="rounded-md border bg-background p-3 text-sm text-muted-foreground">
              Use your deployment’s public HTTPS API URL ending in <code>/api/webhooks/github</code>.
              A localhost URL is reachable only from your machine.
            </p>
          )}
          <dl className="grid gap-3 text-sm sm:grid-cols-3">
            <div><dt className="text-muted-foreground">Content type</dt><dd className="mt-1 font-mono">application/json</dd></div>
            <div><dt className="text-muted-foreground">Events</dt><dd className="mt-1">Just the push event</dd></div>
            <div><dt className="text-muted-foreground">SSL verification</dt><dd className="mt-1">Enabled</dd></div>
          </dl>
          <p className="text-sm leading-relaxed text-muted-foreground">
            The payload URL is public. Keep the webhook signing secret private.
            The current Nimbus receiver needs signature verification before you enable push builds for broader production use.
          </p>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Push a commit, check <strong className="text-foreground">Recent Deliveries</strong> for a successful response,
            then match the commit in <Link href="/runs" className="text-primary hover:underline">Run History</Link>.
          </p>
          <a href="https://docs.github.com/en/webhooks/using-webhooks/creating-webhooks" className="inline-block text-sm text-primary hover:underline">GitHub webhook documentation</a>
        </li>
      </ol>
    </div>
  );
}
