# BullMQ workers and Docker execution

The API publishes `execute-job` tasks to the BullMQ queue `ci-jobs`. Redis stores waiting, active, delayed, completed, and failed queue states. [The enqueuer](../apps/api/src/services/workflow/job-enqueuer.service.ts) allows two attempts with exponential backoff starting at five seconds and retains finished queue entries. [The worker](../apps/worker/src/worker.ts) claims one job at a time per worker process.

1. Read the job ID, clone URL, branch, commit, image, environment, and steps from the queue payload.
2. Prepare a workspace for the job and clone the requested source. When supplied, the commit SHA pins the checkout.
3. Use Dockerode to call the Docker daemon. The worker creates a job container using the requested image and makes the checked-out workspace available to it.
4. Execute steps in order with the Docker execution API. Send output and step markers through the Kafka producer. A failed command makes the worker attempt fail.
5. Clean up the Docker container and temporary workspace on the execution path. Inspect worker logs and the sidecar for failures during setup or cleanup.

See [Docker client and executor](../packages/docker-utils/src/) and the worker's [Git](../apps/worker/src/git/) and [workspace](../apps/worker/src/workspace/) helpers.

## Docker-in-Docker and the pod

The [worker Deployment](../infra/k8s/worker-deployment.yaml) starts the Node worker and a privileged `docker:27-dind` daemon in the same pod. They use `tcp://localhost:2375` for Docker API calls and mount the same pod-local `emptyDir` at `/workspaces`. The daemon needs the shared path because it resolves bind mounts itself. Kubernetes schedules a worker pod. Docker starts its nested job containers. Scaling the Deployment creates more worker and daemon pairs, each with its own workspace volume.

The design gives each job its own container and gives each worker pod its own Docker daemon. Privileged DinD and a daemon listener without TLS make this a trusted-repository demonstration. Keep the Docker API off public ingress. A service operator must treat job commands as code execution on their infrastructure. [Dockerode](https://github.com/apocas/dockerode) · [Kubernetes pod networking and storage](https://kubernetes.io/docs/concepts/workloads/pods/)

## Execution outcomes and retries

A failing test is an expected CI outcome. Its command output belongs in the corresponding job's logs. A retry is another BullMQ attempt for the same queued task. A workflow rerun creates a separate run and job IDs. A dead-letter queue would be an extra mechanism for isolating unprocessable infrastructure messages. The current enqueuer retains failed entries in BullMQ.

For a permanently queued row, compare the database run and job IDs with BullMQ and the worker logs before concluding the worker never ran. If a fresh job fails early, look at Git checkout, image pull, Docker readiness, and workspace setup before debugging the log viewer. [Database status](DATABASE.md) · [Log troubleshooting](LOG_STREAMING.md#troubleshooting)
