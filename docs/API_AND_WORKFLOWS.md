# API, GitHub, and workflow definitions

The [Express API](../apps/api/src/app.ts) handles authentication, repositories, workflow admission, run history, and saved logs. The browser talks to the API on `/api`. GitHub sends webhooks directly to EC2 at `/api/webhooks/github`. The web app can run locally while the backend still handles GitHub delivery.

## Sign-in and repository setup

GitHub sign-in returns to the API's `/api/auth/github/callback`. The API exchanges the code, records the GitHub identity, issues the application cookie, and redirects to the configured frontend. GitHub's Homepage URL is an app listing field. The callback and backend frontend setting control the two redirect steps. [Auth implementation](../apps/api/src/routes/auth.routes.ts) · [Deployment settings](EC2_DEPLOYMENT_GUIDE.md#7-update-vercel-and-github)

Connect a repository in Nimbus before testing push delivery. The connector attempts to register a push webhook with the signed-in GitHub token when available. If registration fails, verify repository permissions and check the repository's webhook list. The demo webhook sends JSON with SSL verification enabled. The receiver currently lacks signature verification, so the documented demo assumes trusted repositories and operators. [GitHub routes](../apps/api/src/routes/github.routes.ts)

## Supported YAML

```yaml
name: Example CI
jobs:
  node:
    image: node:22
    env:
      CI: true
    steps:
      - run: node --version
      - run: npm ci
      - run: npm test
```

The YAML package parses syntax. Nimbus's [workflow parser](../apps/api/src/services/workflow/workflow.parser.ts) normalizes that document into jobs with an image, string-valued environment, and commands. It accepts string steps or objects with `run` or `command`, also accepts `commands` as the step array, and defaults the image to `node:22`. Jobs are enqueued independently. The parser implements Nimbus's format and has no job dependency graph, GitHub Actions `uses` execution, or expression engine.

The [webhook handler](../apps/api/src/controllers/github-webhook.controller.ts) extracts repository, branch, and head SHA and tries the [lookup paths](../apps/api/src/services/github/github-fetcher.service.ts) in order: `.nimbus/workflows/nimbus-ci.yml`, `.nimbus/ci.yml`, `nimbus-ci.yml`, and `.nimbus.yml`. The lookup uses raw GitHub content at the commit SHA and falls back to the stored definition if none is fetched. The raw content lookup is unauthenticated, so connecting with OAuth alone is insufficient to guarantee private repository execution.

## Run and rerun

The workflow service resolves the definition, creates a run and job rows, then bulk-enqueues jobs. The web app starts manual runs through `POST /api/workflows/:workflowId/runs`; opening a run reads `GET /api/runs/:id`. Rerun creates a new run with the original branch and SHA. It does not modify the original. The stored workflow fallback can still affect rerun reproducibility when GitHub content is unavailable. See [workflow service](../apps/api/src/services/workflow/workflow.service.ts) and [run routes](../apps/api/src/routes/workflow-run.routes.ts).
