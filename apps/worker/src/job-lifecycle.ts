import { prisma, type JobStatus } from "@nimbus-ci/db";
import type { ExecuteJobPayload } from "@nimbus-ci/queue";
import { logger } from "@nimbus-ci/logger";

type RunningOrFinal = Extract<JobStatus, "RUNNING" | "SUCCESS" | "FAILED">;
const openStatuses: JobStatus[] = ["QUEUED", "RUNNING"];
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

export async function recordJobStatus(
  { jobId, pipelineId }: ExecuteJobPayload,
  status: RunningOrFinal,
  startedAt: Date,
  completedAt?: Date,
  exitCode?: number,
) {
  // The CLI test job can have no database record.
  if (!uuid.test(jobId) || !uuid.test(pipelineId)) return;

  try {
    await prisma.$transaction(async (tx) => {
      // Serialize aggregation for jobs from the same run across workers.
      const locked = await tx.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "WorkflowRun" WHERE "id" = ${pipelineId}::uuid FOR UPDATE
      `;
      if (!locked.length) return;

      const job = await tx.job.findFirst({
        where: { id: jobId, workflowRunId: pipelineId, status: { in: openStatuses } },
        select: { startedAt: true },
      });
      if (!job) return;

      await tx.job.update({
        where: { id: jobId },
        data: {
          status,
          startedAt: job.startedAt ?? startedAt,
          completedAt: completedAt ?? null,
          exitCode: exitCode ?? null,
          errorMessage: status === "FAILED" ? "Job failed. See job logs." : null,
        },
      });

      const [run, jobs] = await Promise.all([
        tx.workflowRun.findUniqueOrThrow({
          where: { id: pipelineId },
          select: { startedAt: true, status: true },
        }),
        tx.job.findMany({
          where: { workflowRunId: pipelineId },
          select: { status: true, startedAt: true, completedAt: true },
        }),
      ]);
      if (run.status === "CANCELLED") return;

      const ongoing = jobs.some((item) => openStatuses.includes(item.status));
      const failed = jobs.some((item) => item.status === "FAILED");
      const cancelled = jobs.some((item) => item.status === "CANCELLED");
      const startTimes = jobs.flatMap((item) => item.startedAt ? [item.startedAt.getTime()] : []);
      const endTimes = jobs.flatMap((item) => item.completedAt ? [item.completedAt.getTime()] : []);
      await tx.workflowRun.update({
        where: { id: pipelineId },
        data: {
          status: ongoing ? "RUNNING" : failed ? "FAILED" : cancelled ? "CANCELLED" : "SUCCESS",
          startedAt: startTimes.length ? new Date(Math.min(...startTimes)) : run.startedAt,
          completedAt: !ongoing && endTimes.length ? new Date(Math.max(...endTimes)) : null,
        },
      });
    });
  } catch (error) {
    logger.error("Failed to save job status", { jobId, pipelineId, status, error });
  }
}
