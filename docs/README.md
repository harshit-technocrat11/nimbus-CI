# Nimbus CI engineering guide

Nimbus CI is a self-hosted CI project for learning distributed systems. Start with the architecture and follow one GitHub push through scheduling, container execution, and log delivery.

| Guide | What it covers |
| --- | --- |
| [Architecture](ARCHITECTURE.md) | The EC2 and k3s topology, network paths, and an end-to-end sequence diagram |
| [API and workflows](API_AND_WORKFLOWS.md) | GitHub OAuth, repository registration, push events, YAML parsing, manual runs, and reruns |
| [Workers and Docker](WORKERS_AND_DOCKER.md) | BullMQ, Redis, Dockerode, Docker-in-Docker, and the lifecycle of a job |
| [Kafka and live logs](LOG_STREAMING.md) | Kafka partitions and consumer groups, browser WebSockets, saved history, and troubleshooting |
| [Database and ER diagram](DATABASE.md) | PostgreSQL, Prisma, relationships, keys, lifecycle fields, and migration ownership |
| [KEDA and observability](OBSERVABILITY.md) | Metrics exporter, Prometheus, worker autoscaling, verification, and Grafana |
| [Monorepo](MONOREPO.md) | App boundaries, reusable packages, pnpm workspaces, and Turborepo |
| [EC2 deployment](EC2_DEPLOYMENT_GUIDE.md) | SSH, k3s, nginx ingress, DuckDNS, Let's Encrypt, GHCR, and recovery after a stop/start |
| [Frontend design](FRONTEND_DESIGN.md) | Routes, repository setup, run history, and log inspection |

The architecture describes the repository and the recorded demo topology. Release state can vary by service. The deployment guide identifies temporary live configuration and unreleased worker changes where relevant.
