import { once } from "node:events";
import { PassThrough } from "node:stream";
import { docker } from "./client.js";

type LogOutput = (log: string, stream: "STDOUT" | "STDERR") => void | Promise<void>;

export type ExecuteJobOptions = {
  image: string;
  steps: string[];
  env?: Record<string, string>;
  workspacePath: string;
  onLog?: LogOutput;
};

export type StepResult = {
  step: string;
  exitCode: number;
};

export type JobExecutionResult = {
  success: boolean;
  steps: StepResult[];
};

// if image doesnt exist locally , pull it
async function ensureImage(image: string): Promise<void> {
  try {
    await docker.getImage(image).inspect();

    console.log(`📦Image already available: ${image}`);
  } catch {
    console.log(`📥Pulling Docker image: ${image}`);

    const stream = await docker.pull(image);

    await new Promise<void>((resolve, reject) => {
      docker.modem.followProgress(
        stream,
        (error) => {
          if (error) {
            reject(error);
            return;
          }

          resolve();
        },
      );
    });

    console.log(`✅ Image pulled: ${image}`);
  }
}


// create container instance

async function createContainer(
  image: string,
  workspacePath: string,
  env?: Record<string, string>
) {
  // passing the env variables in string format
  const envArray = env
    ? Object.entries(env).map(([key, val]) => `${key}=${val}`)
    : [];

  return docker.createContainer({
    Image: image,

    Cmd: ["tail", "-f", "/dev/null"],

    Tty: false,
    OpenStdin: false,

    WorkingDir: "/workspace",

    Env: envArray,

    HostConfig: {
      Binds: [
        `${workspacePath}:/workspace`,
      ],
    },
  });
}


async function executeStep(
  container: Awaited<ReturnType<typeof createContainer>>,
  step: string,
  onLog?: LogOutput,
): Promise<number> {

  const stepHeader = `\n▶️ Step: ${step}\n`;
  console.log(stepHeader);
  await onLog?.(stepHeader, "STDOUT");

  const exec = await container.exec({
    Cmd: ["sh", "-c", step],
    AttachStdout: true,
    AttachStderr: true,
  });

  const stream = await exec.start({
    hijack: true,
    stdin: false,
  });

  const stdout = new PassThrough().setEncoding("utf8");
  const stderr = new PassThrough().setEncoding("utf8");
  let pending = Promise.resolve();
  let logError: unknown;
  function forward(text: string, channel: "STDOUT" | "STDERR") {
    (channel === "STDOUT" ? process.stdout : process.stderr).write(text);
    pending = pending.then(() => onLog?.(text, channel)).catch((error: unknown) => {
      logError ??= error;
    });
  }

  stdout.on("data", (text: string) => forward(text, "STDOUT"));
  stderr.on("data", (text: string) => forward(text, "STDERR"));
  const finished = once(stream, "end");
  docker.modem.demuxStream(stream, stdout, stderr);
  await finished;
  const outputFinished = Promise.all([once(stdout, "end"), once(stderr, "end")]);
  stdout.end();
  stderr.end();
  await outputFinished;
  await pending;
  if (logError) throw logError;

  const inspection = await exec.inspect();

  return inspection.ExitCode ?? 1;
}

// execute and clean up

export async function executeJob({
  image,
  steps,
  env,
  workspacePath,
  onLog,
}: ExecuteJobOptions): Promise<JobExecutionResult> {

  // ensure image is available locally 
  await ensureImage(image);

  console.log(
    `Starting container with image: ${image}`
  );

  const container = await createContainer(
    image,
    workspacePath,
    env
  );

  const results: StepResult[] = [];

  try {
    await container.start();

    for (const step of steps) {
      const exitCode = await executeStep(container, step, onLog);

      results.push({ step, exitCode });
      if (exitCode !== 0) {
        const failMsg = `\n❌ Step failed with exit code ${exitCode}\n`;
        console.log(failMsg);
        await onLog?.(failMsg, "STDERR");
        return { success: false, steps: results };
      }
      const successMsg = `✅ Step completed\n`;
      console.log(successMsg);
      await onLog?.(successMsg, "STDOUT");
    }
    return { success: true, steps: results };
  } finally {
    console.log("\nRemoving container...");

    try {
      await container.remove({
        force: true,
      });
    } catch (error) {
      console.error(
        "Failed to remove container:",
        error
      );
    }
  }
}
