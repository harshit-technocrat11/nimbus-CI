import { prisma } from "@nimbus-ci/db";
import { ciQueue, redisConnection, type ExecuteJobPayload } from "@nimbus-ci/queue";
import type { JobExecutionResult } from "@nimbus-ci/docker-utils";
import { recordJobStatus } from "./job-lifecycle.js";

const runId = process.argv[2] ?? "";

try {
  if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(runId)) {
    throw new Error("Usage: pnpm --filter worker reconcile:run <run-uuid>");
  }

  const run = await prisma.workflowRun.findUniqueOrThrow({
    where: { id: runId },
    select: { jobs: { select: { id: true, status: true } } },
  });
  const open = new Set(run.jobs.filter((job) => job.status === "QUEUED" || job.status === "RUNNING").map((job) => job.id));
  const pageSize = 100;

  for (const state of ["completed", "failed"] as const) {
    for (let offset = 0; open.size > 0; offset += pageSize) {
      const jobs = await ciQueue.getJobs(state, offset, offset + pageSize - 1);
      for (const job of jobs) {
        const data = job.data as ExecuteJobPayload;
        if (data.pipelineId !== runId || !open.has(data.jobId) || !job.finishedOn) continue;
        if (await job.getState() !== state) continue;

        const result = job.returnvalue as JobExecutionResult | null;
        await recordJobStatus(data, state === "completed" ? "SUCCESS" : "FAILED",
          new Date(job.processedOn ?? job.finishedOn), new Date(job.finishedOn),
          state === "completed" ? result?.steps?.at(-1)?.exitCode : undefined);
        open.delete(data.jobId);
      }
      if (jobs.length < pageSize) break;
    }
  }

  const updated = await prisma.workflowRun.findUniqueOrThrow({
    where: { id: runId },
    select: { status: true, jobs: { select: { name: true, status: true } } },
  });
  console.log(JSON.stringify(updated, null, 2));
} finally {
  await Promise.allSettled([prisma.$disconnect(), ciQueue.close()]);
  redisConnection.disconnect();
}
