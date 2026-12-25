import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config();
dotenv.config({ path: path.resolve(__dirname, "../../../.env") });
import { Worker } from "bullmq";
import { redisConnection, CI_QUEUE_NAME, type ExecuteJobPayload } from "@nimbus-ci/queue";
import { executeJob, type JobExecutionResult } from "@nimbus-ci/docker-utils";
import { connectProducer, emitLog } from "@nimbus-ci/kafka";

import { logger } from "@nimbus-ci/logger";
import { gitManager } from "./git/git-manager.js";
import { workspaceManager } from "./workspace/workspace-manager.js";
import { recordJobStatus } from "./job-lifecycle.js";


// A worker that cannot publish output must not take jobs from healthy replicas.
try {
  await connectProducer();
  logger.info("Connected to Kafka producer");
} catch (error) {
  logger.error("Kafka startup failed. Leaving jobs in the queue.", { error });
  process.exit(1);
}

const worker = new Worker<ExecuteJobPayload, JobExecutionResult>(
  CI_QUEUE_NAME,
  async (job) => {
    logger.info(` Processing job ${job.id}`);
    await recordJobStatus(job.data, "RUNNING", new Date(job.processedOn ?? Date.now()));

    // extract job data
    const { image, steps, env, repositoryUrl, commitSha, jobId } = job.data;
    const targetJobId = jobId || job.id!;

    // Validate job data

    const jobSteps = steps ?? (job.data as ExecuteJobPayload & { commands?: string[] }).commands;

    if (!image) {
      throw new Error("Job must contain 'image'");
    }

    if (!jobSteps || !Array.isArray(jobSteps)) {
      throw new Error("Job must contain 'steps'");
    }

    if (!repositoryUrl) {
      throw new Error("Job must contain 'repositoryUrl'");
    }

    if (!commitSha) {
      throw new Error("Job must contain 'commitSha'");
    }

    let workspacePath: string | undefined;

    // A retry can publish before the streamer finishes saving the previous attempt.
    // Keep the sequence ranges separate so those rows don't replace each other.
    let sequence = Math.max(0, job.attemptsStarted - 1) * 1_000_000;
    
    // log emitter helper 

    const sendLog = async (text: string, stream: "STDOUT" | "STDERR" = "STDOUT") => {
          sequence++;
          try {
            await emitLog(
              targetJobId,
              JSON.stringify({
                jobId: targetJobId,
                sequence,
                stream,
                message: text,
                timestamp: Date.now(),
              })
            );
          } catch (err) {
            logger.error(`Failed to stream log to Kafka for job ${targetJobId}`, { err });
          }
        };


    try {
      await sendLog("Preparing job\n");
      //1. create workspace

      workspacePath = await workspaceManager.create(job.id!);

      logger.info(`Workspace created: ${workspacePath}`);

      await sendLog("Checking out the repository\n");
      // 2. clone+ checkout commit Sha
      await gitManager.checkout(repositoryUrl, commitSha, workspacePath);
      logger.info(`Repository checked out at commit ${commitSha}`);

      // 3. execute the docker job - with  live streaming
      const result = await executeJob({
        image,
        steps: jobSteps,
        ...(env ? { env } : {}),
        workspacePath,
        onLog: sendLog,
      });


      if (!result.success) {
        throw new Error("CI job failed");
      }

      logger.info(`Job ${job.id} completed successfully`);

      return result;
    } catch (error) {
      await sendLog("Job attempt failed. See preceding output for details.\n", "STDERR");
      throw error;
    }
    finally {
      // 5.  cleanup workspace
     
      if (workspacePath) {
        await workspaceManager.cleanup(job.id!);

        logger.info(`Workspace cleaned: ${workspacePath}`);
      }
    }
  },
  {
    connection: redisConnection,
    concurrency: 1,
  },
);

// LOGS
worker.on("completed", (job, result) => {
  logger.info(` Job ${job.id} completed`);
  void recordJobStatus(job.data, "SUCCESS", new Date(job.processedOn ?? Date.now()),
    new Date(job.finishedOn ?? Date.now()), result.steps.at(-1)?.exitCode);
});

worker.on("failed", async (job, error) => {
  logger.error(`❌ Job ${job?.id} failed: ${error.message}`, { error });
  if (!job) return;
  try {
    // A failed attempt may be delayed for retry. Only terminal failures count.
    if (await job.getState() === "failed") {
      await recordJobStatus(job.data, "FAILED", new Date(job.processedOn ?? Date.now()),
        new Date(job.finishedOn ?? Date.now()));
    }
  } catch (stateError) {
    logger.error("Could not read final queue status", { jobId: job.id, stateError });
  }
});

logger.info(" Worker is running...");
