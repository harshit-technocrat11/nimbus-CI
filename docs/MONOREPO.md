# Monorepo and development workflow

pnpm defines `apps/*` and `packages/*` as [workspaces](../pnpm-workspace.yaml). Workspace dependencies keep runtime code reusable across services and ensure the job payload and shared clients stay in one source tree. Turborepo uses that dependency graph to orchestrate tasks. k3s handles deployment and runtime scheduling.

| App | Responsibility |
| --- | --- |
| [web](../apps/web/) | Next.js pages, GitHub login entry point, repository setup, run navigation, and live log viewer |
| [api](../apps/api/) | Express API, GitHub integration, workflow parsing, persisted run creation, and queue producer |
| [worker](../apps/worker/) | BullMQ consumer, Git checkout, Docker execution, and log event production |
| [streamer](../apps/streamer/) | Kafka consumer, WebSocket fanout, and PostgreSQL log persistence |
| [metrics](../apps/metrics/) | Prometheus exporter backed by BullMQ queue counts |

| Shared package | Responsibility |
| --- | --- |
| [db](../packages/db/) | Prisma schema, generated client, and migrations |
| [queue](../packages/queue/) | Redis connection, BullMQ queue name, job payload types, and counts |
| [docker-utils](../packages/docker-utils/) | Dockerode API connection, job container lifecycle, and execution output |
| [kafka](../packages/kafka/) | Kafka client configuration, producer and consumer wrappers |
| [logger](../packages/logger/) | Shared application and HTTP logging |
| [typescript-config](../packages/typescript-config/), [eslint-config](../packages/eslint-config/), [ui](../packages/ui/) | Shared tool configuration and UI primitives |

## Build and operate

Use the pnpm version pinned in [package.json](../package.json) and the runtime expected by the [CI workflow](../.github/workflows/ci.yml).

```bash
pnpm install --frozen-lockfile
pnpm db:generate
pnpm check-types
pnpm --filter web dev
```

Starting the web app alone is useful when connecting it to an existing API and streamer. An end-to-end local deployment also requires PostgreSQL, Redis, Kafka, and Docker. Inspect [the Docker Compose file](../infra/docker-compose.yaml) and use the [deployment guide](DEPLOYMENT_GUIDE.md) to decide which dependencies to run locally.

[`turbo.json`](../turbo.json) gives build, lint, and type checking upstream task dependencies. The development task is persistent and uncached. Infrastructure stays in `infra/`, and GitHub Actions keeps conventional monorepo paths while building distinct backend images. A change to a shared package can affect multiple image consumers. [Turborepo package structure](https://turborepo.dev/docs/core-concepts/package-and-task-graph)

## Kubernetes environments

| Tool | Role in a project like Nimbus |
| --- | --- |
| k3s | Lightweight Kubernetes distribution used on the single EC2 instance. Manages Deployment replicas, service discovery, and pod networking. |
| kind | Local Kubernetes cluster with container-backed nodes. Useful for disposable manifest checks. EC2 DNS, ingress exposure, and privileged DinD behavior need their own environment validation. |
| kubeadm | Bootstraps a Kubernetes cluster on hosts where you manage the runtime, networking add-ons, and other installation choices. Nimbus's EC2 guide uses k3s instead. |

[K3s architecture](https://docs.k3s.io/architecture) · [kind overview](https://kind.sigs.k8s.io/) · [kubeadm overview](https://kubernetes.io/docs/setup/production-environment/tools/kubeadm/)
