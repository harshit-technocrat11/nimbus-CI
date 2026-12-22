# Nimbus CI architecture

Nimbus separates workflow admission, job execution, log delivery, and metrics collection into independently deployable processes. The demo runs a single Ubuntu EC2 host with k3s. Supabase and Aiven provide external stateful services, and Vercel hosts the Next.js frontend.

```mermaid
flowchart LR
    Browser["Browser"] -->|"Load Next.js"| Vercel["Vercel"]
    Browser -.->|"Resolve backend host"| DNS["DuckDNS A record"]
    Browser -->|"HTTPS and WSS, port 443"| Edge
    GitHub["GitHub repositories"] -->|"HTTPS push webhook"| Edge
    GitHub -.->|"Build and publish via Actions"| GHCR["GHCR"]
    GitHub -.->|"SSH deployment via Actions"| Host

    subgraph EC2["Ubuntu EC2"]
      Host["EC2 host network"]
      Redis["Host Redis, TCP 6379"]
      subgraph K3s["k3s cluster network"]
        Edge["ingress-nginx, TLS termination"]
        ApiSvc["nimbus-api Service, 8000"]
        StreamSvc["nimbus-streamer Service, 8001"]
        Edge -->|"/api and /health"| ApiSvc --> API["API pod"]
        Edge -->|"/ws WebSocket upgrade"| StreamSvc --> Stream["Streamer pod"]
        TLS["Kubernetes TLS Secret"] -.-> Edge
        subgraph WorkerPod["Each worker pod"]
          Worker["BullMQ worker"] -->|"Dockerode via localhost:2375"| Docker["Docker daemon sidecar"]
          Docker --> Job["Job container"]
          Worker --- Workspace["Shared emptyDir workspace"]
          Docker --- Workspace
        end
        Metrics["nimbus-metrics Service and exporter"]
        Prom["Prometheus"]
        KEDA["KEDA and HPA"]
        Prom -->|"Scrape"| Metrics
        KEDA -->|"PromQL"| Prom
        KEDA -.->|"Replica count"| WorkerPod
      end
      API -->|"Enqueue via node IP"| Redis
      Worker -->|"Consume via node IP"| Redis
      Metrics -->|"Read queue counts via node IP"| Redis
    end

    GHCR -->|"k3s pulls image tags"| Host
    API -->|"Fetch YAML at SHA"| GitHub
    Worker -->|"Clone and check out source"| GitHub
    API --> PG[("Supabase PostgreSQL")]
    Worker -->|"Publish job output"| Kafka[("Aiven Kafka")]
    Kafka -->|"Consumer group"| Stream
    Stream -->|"Batch insert job logs"| PG
```

The DNS lookup returns the EC2 address. The client connects to nginx, which presents the certificate in the Kubernetes TLS Secret and routes the decrypted traffic to internal Services. Kubernetes Services give the API, streamer, metrics exporter, and Prometheus stable addresses as pods change. The manifests reach Redis by EC2 node IP. In the worker pod, the worker and the Docker sidecar share a network namespace and a workspace volume. The sidecar runs the nested job containers, while k3s manages the worker pods. [EC2 and TLS walkthrough](EC2_DEPLOYMENT_GUIDE.md) · [Kubernetes Services](https://kubernetes.io/docs/concepts/services-networking/service/)

## A push from start to finish

```mermaid
sequenceDiagram
    participant G as GitHub
    participant A as Nimbus API
    participant D as PostgreSQL
    participant R as BullMQ and Redis
    participant W as Worker and Docker
    participant K as Kafka
    participant S as Streamer
    participant B as Browser
    G->>A: Push webhook with repository, branch, and SHA
    A->>G: Fetch Nimbus YAML at that SHA
    A->>D: Create workflow run and jobs
    A->>R: Enqueue executable job payloads
    A-->>G: 202 with run ID
    B->>A: Load run details and saved logs
    B->>S: Connect to job WebSocket
    R-->>W: Deliver a queued job
    W->>G: Clone and check out the source
    loop While the job produces output
        W->>K: Publish log events keyed by job ID
        K->>S: Deliver log events
        S-->>B: Broadcast to connections for that job
        S->>D: Insert pending logs in batches
    end
    B->>A: Fetch stored logs after refresh
    A->>D: Read logs for the job
```

Redis holds execution queue state. Kafka carries output events and gives the streamer independent consumption offsets. PostgreSQL holds the records that back run history. An accepted webhook, a completed BullMQ job, and an open browser WebSocket are different milestones. [Worker lifecycle](WORKERS_AND_DOCKER.md) · [Database lifecycle](DATABASE.md) · [Log delivery](LOG_STREAMING.md)

A single EC2 instance shares CPU, memory, and a failure domain across k3s workloads and host Redis. KEDA can add worker pods up to the configured limit if the node has resources. A separate ingress controller, control-plane node, or managed broker does not by itself add worker capacity to this cluster. [K3s architecture](https://docs.k3s.io/architecture)
