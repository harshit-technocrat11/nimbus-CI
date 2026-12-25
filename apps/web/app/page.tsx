'use client';

import { useAccount } from '@/components/layout/AppShell';
import { GitHubIcon } from '@/components/common/GitHubIcon';
import { ArrowDown, Box, GitBranch, ListOrdered, Terminal } from 'lucide-react';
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
];

export default function LandingPage() {
  const user = useAccount();
  return (
    <div className="nimbus-landing">
      <section className="mx-auto grid min-h-[min(40rem,75svh)] max-w-6xl items-center gap-9 px-4 py-14 sm:px-8 sm:py-20 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.85fr)] lg:gap-14">
        <div className="landing-intro">
          <p className="mb-4 flex items-center gap-2 text-sm font-medium text-primary"><GitBranch size={16} /> Self-hosted continuous integration</p>
          <h1 className="max-w-xl text-4xl font-semibold leading-[1.08] tracking-tight sm:text-6xl">
            Run CI on your infrastructure.
          </h1>
          <p className="mt-5 max-w-lg text-base leading-relaxed text-muted-foreground sm:text-lg">
            Connect a GitHub repository, run Docker jobs on every push, and follow their output live.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Button asChild size="lg" className="h-10 gap-2">
              <a href={user ? '/dashboard' : api.getLoginUrl()}>
                <GitHubIcon size={16} /> {user ? 'Open dashboard' : user === undefined ? 'Checking session…' : 'Sign in with GitHub'}
              </a>
            </Button>
          </div>
          <a href="#pipeline" className="mt-6 inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
            <ArrowDown size={16} /> See how a build runs
          </a>
        </div>
        <figure className="landing-workflow min-w-0 overflow-hidden rounded-xl border bg-background/95 shadow-2xl shadow-black/30">
          <figcaption className="flex items-center gap-2 border-b bg-card px-4 py-3 text-xs text-muted-foreground sm:px-5">
            <Terminal size={15} className="text-primary" /><code>nimbus-ci.yml</code>
          </figcaption>
          <pre className="overflow-x-auto px-4 py-5 font-mono text-sm leading-7 sm:px-5" aria-label="Example Nimbus workflow">
            <code>{workflow.map((line, index) => (
              <span key={line} className="block"><span aria-hidden="true" className="mr-4 inline-block w-4 select-none text-right text-muted-foreground">{index + 1}</span><span className={line.includes('run:') ? 'text-primary' : ''}>{line}</span></span>
            ))}</code>
          </pre>
          <p className="border-t px-4 py-3 text-xs text-muted-foreground sm:px-5">Example workflow for a Node.js repository</p>
        </figure>
      </section>
      <section id="pipeline" aria-labelledby="pipeline-heading" className="scroll-mt-20 border-t bg-background">
        <div className="mx-auto max-w-6xl px-4 py-12 sm:px-8 sm:py-16">
          <h2 id="pipeline-heading" className="text-2xl font-semibold tracking-tight sm:text-3xl">From push to job output</h2>
          <ol className="landing-pipeline mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { icon: GitHubIcon, title: 'GitHub push', text: 'The repository webhook gives Nimbus the branch and commit.' },
              { icon: ListOrdered, title: 'Job queue', text: 'Nimbus reads the YAML and queues jobs with BullMQ.' },
              { icon: Box, title: 'Docker worker', text: 'A runner checks out the commit and runs its commands.' },
              { icon: Terminal, title: 'Run logs', text: 'Follow live output and reopen saved logs from run history.' },
            ].map(({ icon: Icon, title, text }) => (
              <li key={title} className="landing-stage relative rounded-xl border bg-card/70 p-4">
                <span className="grid size-9 place-items-center rounded-md border border-primary/20 bg-primary/10 text-primary"><Icon size={17} /></span>
                <h3 className="mt-3 text-sm font-semibold">{title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>
    </div>
  );
}
