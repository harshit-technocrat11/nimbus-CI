# Prometheus, KEDA, and Grafana

[The metrics service](../apps/metrics/src/server.ts) listens on port 9090. At each request to `/metrics`, it reads counts from BullMQ and exposes Prometheus gauges. The service also exposes process metrics. Its `/health` route establishes that the process can respond. A successful metrics scrape also checks the queue read.

```mermaid
flowchart LR
    P["Prometheus"] -->|"Scrape every 5 s"| M["nimbus-metrics:9090"]
    M -->|"Read ci-jobs counts"| R["Redis"]
    K["KEDA Prometheus scaler"] -->|"Query nimbus_ci_queue_waiting"| P
    K -->|"Expose external metric"| H["Horizontal Pod Autoscaler"]
    H -->|"Adjust replicas"| W["nimbus-worker Deployment"]
    W -->|"Consume waiting jobs"| R
    G["Grafana, optional"] -.->|"Read time series"| P
```

## Configuration in this repository

| Gauge | What it measures |
| --- | --- |
| `nimbus_ci_queue_waiting` | Jobs waiting in the queue and the metric used by KEDA |
| `nimbus_ci_queue_active` | Currently active BullMQ jobs |
| `nimbus_ci_queue_delayed` | Delayed jobs, including delayed retries |
| `nimbus_ci_queue_failed` | Failed jobs currently retained in BullMQ |
| `nimbus_ci_queue_completed` | Completed jobs currently retained in BullMQ |

The [Prometheus manifest](../infra/k8s/prometheus-deploy.yaml) scrapes `nimbus-metrics:9090` every five seconds and uses an `emptyDir` for its time-series database, so replacing the pod can discard the stored series. The [ScaledObject](../infra/k8s/keda/nimbus-worker-scaledobject.yaml) targets `nimbus-worker`. It uses `nimbus_ci_queue_waiting` with threshold `1`, polls every five seconds, and bounds the Deployment at one to four replicas. Scale-down stabilization is configured for 60 seconds. The HPA operates within those limits, and worker pods still need available EC2 capacity. KEDA must already be installed and the nested ScaledObject is applied separately from the top-level manifests. [KEDA Prometheus scaler](https://keda.sh/docs/latest/scalers/prometheus/)

## Verify from EC2

```bash
sudo k3s kubectl -n default get pods,svc
sudo k3s kubectl -n default get scaledobject,hpa
sudo k3s kubectl -n default describe scaledobject nimbus-worker-scaler
sudo k3s kubectl -n default get deployment nimbus-worker --watch
```

For a Prometheus query from another terminal on EC2, forward the service to an unused local port.

```bash
sudo k3s kubectl -n default port-forward svc/prometheus 9090:9090
```

```bash
curl -fsSG http://127.0.0.1:9090/api/v1/query \
  --data-urlencode 'query=nimbus_ci_queue_waiting'
```

Use a burst of known demo jobs to verify that waiting depth rises, the HPA requests more replicas, pods become ready, and waiting depth drops as jobs are claimed. If replicas stay flat, check the Prometheus scrape, ScaledObject and HPA events, then pod scheduling. If there is no backlog, the scaler may never need extra replicas.

## Grafana dashboards

Grafana can read Prometheus as a data source. Within the cluster, configure it against the Prometheus Service URL. Start with time series for waiting, active, and delayed jobs. Show failed and completed counts as retained queue gauges since cleanup can reduce them. Application-level success rate or duration requires separate run lifecycle data, and Aiven consumer lag requires its own metric source. The repository includes the exporter, Prometheus, and KEDA manifests. Grafana deployment and dashboard provisioning are separate rollout work. [Grafana Prometheus data source](https://grafana.com/docs/grafana/latest/datasources/prometheus/)
