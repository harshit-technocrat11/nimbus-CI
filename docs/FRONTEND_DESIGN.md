# Nimbus CI frontend design and integration

This guide covers the Next.js design, API integration, and local verification. It also records follow-up run history and log timestamp changes ahead of their release.

This design keeps the existing dark Nimbus theme and centers the workflow around four tasks. Connect a repository, find a run, identify the outcome, and inspect the relevant job logs. The ignored `nimbus-ui-demo.html` is the earlier standalone prototype. Review the implemented UI through the Next.js dev server.

## Navigation and responsive layout

| Route | Purpose | Data and interactions |
| --- | --- | --- |
| `/` | Public landing and GitHub sign-in | Show a supported workflow example and lead with GitHub sign-in. The OAuth callback returns to Repositories. |
| `/login` | Sign-in link | Redirect to the public landing, which holds the GitHub sign-in action. |
| `/dashboard` | Dashboard | Show connected repo count, queued or running runs, and failures in the latest run per workflow and branch. Offer one relevant next action. |
| `/repositories` | Repository inventory | List connected repositories. Open the GitHub connector to search and connect an available repo. |
| `/repositories/setup` | Setup guide | Explain repository access, the workflow file, and push webhook verification. Show the deployed HTTPS payload URL when configured. |
| `/repositories/[id]` | Repository overview | Show default branch, workflows, and repository run history. Keep the existing manual run entry point. |
| `/runs` | Run history across repositories | Filter by repository, branch, and status. Show each run's commit subject, author, result, and timing. |
| `/runs/[id]` | Run inspection | Show run metadata, selectable jobs, and the selected job terminal. Select the first failed job when available. |
| `/runs/[id]?job=<jobId>` | Job deep link | Open the shared run inspector with the requested job selected. The legacy nested job route redirects here. |
| `/connect/github`, `/settings` | Legacy links | Redirect to the repository setup guide. The deployment's endpoints stay in environment configuration. |

The sidebar shows Dashboard, Repositories, Run History, and Setup Guide. On desktop, the top-bar toggle can collapse it to give content more room. On narrow screens, the top bar opens the same navigation in a dialog and restores focus to the menu button when it closes. The signed-in profile uses the GitHub avatar with an initials fallback.

Use Inter for interface text and JetBrains Mono for commands, logs, and abbreviated SHAs. Keep charcoal surfaces, a blue interaction accent, and separate colors for passed, failed, running, and queued. The log area wraps long lines and owns its vertical scroll. Keep the job list compact so the terminal has most of the available width.

## Ownership and data model

```mermaid
erDiagram
  USER ||--o{ SESSION : has
  USER o|--o{ REPOSITORY : owns
  REPOSITORY ||--o{ WORKFLOW : defines
  WORKFLOW ||--o{ WORKFLOW_RUN : produces
  WORKFLOW_RUN ||--o{ JOB : contains
  JOB ||--o{ JOB_LOG : records
  RUNNER o|--o{ JOB : executes
```

Use the API's run and job records as the source of status, timestamps, and error details. A WebSocket connection badge reports transport state separately. Completed runs display saved logs from PostgreSQL, and the download action exports the selected job's log text. Artifact storage and downloads for generated files are a separate future integration. DAG scheduling stays outside this design pass.

## GitHub connection and run delivery

```mermaid
sequenceDiagram
  actor User
  participant Web as Next.js on Vercel
  participant API as Nimbus API
  participant GitHub
  participant Worker
  participant Stream as Nimbus streamer
  User->>Web: Open Connect repository
  Web->>API: GET /api/github/repos
  API->>GitHub: List accessible repositories
  User->>Web: Select a repository
  Web->>API: POST /api/github/repos/connect
  API->>GitHub: Attempt push webhook registration
  GitHub->>API: POST /api/webhooks/github
  API->>Worker: Enqueue job through BullMQ
  Worker->>Stream: Publish output through Kafka
  Stream-->>Web: Send job output over WebSocket
  Web->>API: Reload run state and persisted logs
```

The connector should distinguish a connected repository from a confirmed webhook delivery. The existing manually configured `test-ci` webhook can remain in use. During integration, check for an existing GitHub webhook and surface delivery or registration failures where the API can report them. Expired OAuth sessions should offer sign-in again. Never expose provider credentials or raw backend error details in the interface.

The setup guide describes the deployed backend's webhook URL rather than a localhost destination. The current handler does not verify GitHub delivery signatures. Add and verify server-side signature validation before opening push-triggered execution to broader production use. Keep the signing secret in server-side configuration. [GitHub delivery validation](https://docs.github.com/en/webhooks/using-webhooks/validating-webhook-deliveries)

## Pagination and run state

Runs and repository lists display 10 items per page. The API returns arrays, so the client applies an offset after filtering. Search or status changes reset the offset. When the result shrinks, the offset is clamped to the last valid page. A future server-side implementation can move the filter and limit/offset to the API and return a total alongside each page.

The run inspector polls every five seconds while the run or one of its jobs is queued or running. Selecting a job updates the query string. The log viewer opens one WebSocket for that job and merges saved and live output by sequence. It also refreshes saved output while the job is active, including when the socket disconnects. The toolbar shows **Connecting** during the initial handshake, **Connected** once it opens, **Live** after the first message, and **Reconnecting** after a close. These are transport signals. The job's status badge comes from persisted execution state.

**Steps** and **Raw** display one log stream. Steps uses the worker's command start and completion markers to group records, with ungrouped messages placed under **Job output**. Raw shows the chronological records directly. Both show a single empty state before any output arrives.

Both log views show UTC timestamps with millisecond precision. The toolbar toggle applies to both views and to copied and downloaded logs. The worker sends the event time with each log record. The streamer uses it for newly stored logs when it is valid. Older records keep the timestamp already stored in PostgreSQL.

Run History filters by repository, branch, and status, or searches by workflow, repo, branch, run ID, or commit SHA. Visible rows and the run details look up public GitHub commit metadata by the recorded full SHA. Repeated lookups share a bounded browser cache. The profile picture belongs to the commit author. If GitHub has no author account, the UI can use the commit author's initials. If the commit lookup is unavailable, the existing workflow name, branch, and SHA stay visible.

**Re-run workflow** is available when a run has a full commit SHA. After confirmation, it submits the original workflow ID, branch, and commit SHA through the existing manual-run API and opens the new run. The backend tries to load the workflow file at that commit and can fall back to the stored workflow definition. This action re-runs the workflow and leaves its prior history intact.

Run History shows the workflow's configured name and a short run ID. Every execution of the same workflow shares its name. The progress label counts finished jobs, including failures and cancellations, and gives passed and failed counts separately. A clock means queued, a spinner means running, a check means passed, and a cross means failed. The worker writes those execution states to PostgreSQL independently of log delivery.

At viewport heights of at least 640px, the inspector fills the available height below the top bar. Jobs and logs own their scroll areas, so expanding a step or following live output keeps the run header in view. Steps share one scroll area, including their expanded output. Shorter viewports allow page scrolling while the log view stays independently scrollable.

## Integration and release checks

1. Run Next.js with `NEXT_PUBLIC_API_URL` and `NEXT_PUBLIC_STREAMER_URL` in the ignored `apps/web/.env.local`. The local UI reads from EC2 and the GitHub webhook can keep targeting EC2. To test local sign-in, enable the development return below.
2. Check API errors and empty results. Lists show real API responses and mutations report failed requests. There is no automatic mock fallback.
3. Push to a connected repository, check GitHub delivery, and match the commit SHA in Nimbus. Verify status transitions, live output, persisted logs after reload, and a downloaded log file. Inspect the worker lifecycle if a completed job still shows queued.
4. Check the mobile menu, repository connector, pagination, job deep links, and keyboard controls. Capture the README screenshot after a real passing and failing run.

## Local OAuth with the hosted backend

Set `NEXT_PUBLIC_DEV_FRONTEND_URL=http://localhost:3000` in the local frontend and set the optional `DEV_FRONTEND_URL` key to the same value in the EC2 API's `nimbus-secrets` Secret. Keep `FRONTEND_URL` on Vercel and leave the GitHub callback on EC2. The sign-in link can request the one allowlisted loopback origin. The API binds that decision to a short-lived, HTTP-only OAuth state cookie and checks the returned state before exchanging a code. Sign-ins without the development parameter continue to use `FRONTEND_URL`.

The session cookie belongs to the EC2 hostname. Browser settings that block third-party cookies can prevent the localhost page from seeing the session even after the redirect works. If that happens, allow cookies for the Nimbus API in your local testing browser. Keep the development variable out of Vercel.

The running EC2 API uses a temporary `nimbus-dev-oauth` ConfigMap with two source file mounts. The source changes and optional Secret reference are in the repo. When deploying an API image built from those changes, remove the temporary ConfigMap volume and both file mounts so k3s uses the image's source again. To disable the local redirect, remove the `DEV_FRONTEND_URL` key from `nimbus-secrets`, restart the API, and remove `NEXT_PUBLIC_DEV_FRONTEND_URL` from the local frontend.

## Related documentation

- [EC2 deployment walkthrough](EC2_DEPLOYMENT_GUIDE.md) covers k3s, ingress, TLS termination, GHCR, OAuth callbacks, and Vercel environment settings.
- [Prisma schema](../packages/db/prisma/schema.prisma) defines the persisted entities and statuses.
- [Frontend routes](../apps/web/app/) and [API routes](../apps/api/src/routes/) are the implementation references.
