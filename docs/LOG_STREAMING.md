# Kafka, WebSockets, and job log history

The worker publishes job output to the Kafka topic `ci.job.logs`. Aiven is the managed Kafka deployment used in the demo. Log events include a job ID, sequence, stream, message, and timestamp. The producer uses the job ID as the Kafka key. The Kafka client settings configure the broker, topic, TLS, and SASL. See [the Kafka package](../packages/kafka/) and the [streamer entry point](../apps/streamer/src/server.ts).

## Partitions and consumer groups

Kafka appends messages to partitions. A keyed event goes through the producer's partitioner, which generally keeps events with the same job key together while the partition layout is stable. Ordering is per partition. Consumers in the same group divide partitions among themselves and track their group's offsets. The streamer uses `nimbus-streamer-group` and subscribes with `fromBeginning: false`. An existing group resumes from its committed offsets. The latest-offset setting applies when it has no usable offset. [Apache Kafka concepts](https://kafka.apache.org/documentation/#intro_concepts_and_terms)

Redis hands out work to execute. Kafka carries the output of that work. Keeping those paths separate allows a build to produce many log events without turning each line into a BullMQ job.

## Live and saved paths

On `/ws?jobId=<id>`, the streamer adds each open socket to an in-memory set for that job. When a Kafka record arrives, the streamer broadcasts to that set and queues the record for batch insertion through Prisma. The frontend loads saved logs through `GET /api/jobs/:jobId/logs` and connects to the WebSocket for live updates. Steps groups job output around execution markers, while Raw shows the same job stream chronologically. See [the WebSocket server](../apps/streamer/src/websocket.ts), [the log persister](../apps/streamer/src/persister.ts), and [the web stream hook](../apps/web/hooks/useWorkflowStream.ts).

The current cluster definition uses one streamer replica. Multiple replicas in the same Kafka group would each consume only assigned partitions, and their browser rooms are process-local. Adding replicas safely requires an explicit live fanout design. The current WebSocket room checks for a job ID and does not establish authorization to read that job. Kafka offsets and PostgreSQL batch writes are separate, so a received WebSocket frame does not prove a log row has been saved.

## Troubleshooting

### Some jobs have output and others have zero lines

On EC2 the legacy Compose container `nimbus-ci-worker` and the k3s Deployment `nimbus-worker` both consumed the host Redis queue. The Compose worker claimed job 14, then failed to publish to Kafka. A healthy k3s worker could only stream the jobs it claimed. Compare the queue IDs across the two worker logs before debugging the browser.

```bash
sudo docker ps --format '{{.Names}}'
sudo docker exec mini-git-redis redis-cli client list | grep -E 'cmd=bzpopmin|cmd=brpoplpush'
sudo k3s kubectl get pods -o wide
sudo k3s kubectl logs deploy/nimbus-worker -c worker | grep 'Processing job'
sudo docker logs nimbus-ci-worker 2>&1 | grep -aoE 'Processing job [0-9]+|Failed to stream log'
```

For this setup, keep the host Redis container running and let k3s own worker execution. After draining active jobs, stop only the legacy worker with `sudo docker stop -t 35 nimbus-ci-worker`. Starting the full Compose stack can recreate the conflict. Compare blocked queue consumers with the expected worker replicas when diagnosing a recurrence.

### Retry output disappears

BullMQ preserves the database job ID across attempts. The worker reserves a range of one million log events per attempt using `attemptsStarted`. With two attempts, the first starts at 1 and the second at 1000001. Gaps are expected. The viewer merges by sequence and the database enforces uniqueness per job and sequence. Verify both attempts by comparing WebSocket messages and saved entries after a reload. This convention assumes each attempt emits at most one million events.

| Symptom | Check |
| --- | --- |
| Job stuck at Queued | Compare Redis queue state with the database row and inspect the worker pod |
| Job executing but no logs in either view | Check worker Kafka producer, streamer consumer, and their topic and broker configuration |
| Saved logs exist but live logs reconnect | Check the browser's WebSocket upgrade to `/ws` and the nginx route |
| Live logs arrive but disappear on reload | Check streamer database connection and batch insert errors |
| One environment works and another has no events | Compare producer and consumer broker, topic, and SASL configuration |

Use the same job ID across the BullMQ entry, worker logs, Kafka event, WebSocket URL, and REST request when correlating the output.
