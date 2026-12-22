# PostgreSQL and Prisma

[The Prisma schema](../packages/db/prisma/schema.prisma) defines Nimbus's relational model. The API writes repository, workflow, run, and job metadata. The streamer writes job output in batches. Queue state lives in Redis. The database is the source for what the API and frontend can display after a refresh.

```mermaid
erDiagram
    USER ||--o{ SESSION : has
    USER |o--o{ REPOSITORY : owns
    REPOSITORY ||--o{ WORKFLOW : contains
    WORKFLOW ||--o{ WORKFLOW_RUN : executes_as
    WORKFLOW_RUN ||--o{ JOB : contains
    RUNNER |o--o{ JOB : assigned_to
    JOB ||--o{ JOB_LOG : emits

    USER {
        uuid id PK
        string githubUserId UK
        string githubUsername
        string avatarUrl "optional"
    }
    SESSION {
        uuid id PK
        uuid userId FK
        string token UK
        datetime expiresAt
    }
    REPOSITORY {
        uuid id PK
        uuid userId FK "optional"
        string url UK
        string owner
        string name
        string defaultBranch
    }
    WORKFLOW {
        uuid id PK
        uuid repositoryId FK
        string name
        int configVersion
        json definition
    }
    WORKFLOW_RUN {
        uuid id PK
        uuid workflowId FK
        string branch
        string commitSha "optional"
        string status
        string triggerType
        datetime queuedAt
        datetime startedAt "optional"
        datetime completedAt "optional"
        string errorMessage "optional"
    }
    JOB {
        uuid id PK
        uuid workflowRunId FK
        uuid runnerId FK "optional"
        string name
        json commands
        string status
        int exitCode "optional"
        datetime startedAt "optional"
        datetime completedAt "optional"
    }
    RUNNER {
        uuid id PK
        string name UK
        string status
        int capacity
        int activeJobs
        datetime lastHeartbeat "optional"
    }
    JOB_LOG {
        uuid id PK
        uuid jobId FK
        int sequence "unique per job"
        string stream
        string message
        datetime createdAt
    }
```

- **Identity.** A GitHub account maps to a unique `githubUserId`. The schema also defines sessions and optional repository ownership. The account-to-repository relationship does not add a workspace entity.
- **Definition and execution.** `Workflow.definition` holds parsed YAML as JSON. A `WorkflowRun` points to the workflow and records branch and optional commit SHA. Its jobs store their commands as JSON. The configured workflow name belongs to the definition and can be shared by many runs.
- **Output.** `JobLog` stores stdout or stderr with a sequence number and timestamp. The composite unique key `(jobId, sequence)` lets the streamer skip duplicate inserts for the same job and sequence.
- **Deletion.** Repository deletion cascades to workflows, runs, jobs, and logs. Deleting a runner clears the optional `runnerId` on its jobs. The runner schema does not assign worker pods or drive KEDA.
- **Lifecycle.** Job and run statuses default to `QUEUED`. The recorded release can retain that value after BullMQ finishes a job. The lifecycle persistence and reconciliation changes need deployment for historical status repair. The current trigger enum contains `MANUAL`, which the webhook path also uses.
- **Cross-store consistency.** An accepted run has database rows and a separate job publish to Redis. There is no cross-store transaction. If enqueue fails after row creation, inspect both stores before rerunning.

Shared Prisma client code lives in [`packages/db`](../packages/db/) and migrations live under [`packages/db/prisma/migrations`](../packages/db/prisma/migrations/). Generate the client with `pnpm db:generate`. Review schema changes and provision them separately from the backend image rollout. See the [EC2 guide](EC2_DEPLOYMENT_GUIDE.md) for the recorded Supabase deployment.
