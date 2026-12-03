import { expect, it } from "vitest";
import { once } from "node:events";
import {
  mkdtemp,
  mkdir,
  readFile,
  readdir,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { createRequire } from "node:module";

type Report = { status: string; error?: string; [key: string]: unknown };
const {
  closeIntegrationApplication,
  filterGeneratedNativePrebuildStatus,
  finishIntegrationReport,
} = createRequire(import.meta.url)("../integration/reporting.js") as {
  filterGeneratedNativePrebuildStatus(
    status: string,
    binaryPath: string,
  ): string;
  closeIntegrationApplication(
    app: { close(): Promise<void> } | undefined,
    child: ChildProcess | undefined,
  ): Promise<void>;
  finishIntegrationReport(
    report: Report,
    operations: {
      root?: string;
      close(): Promise<void>;
      remove(root: string): Promise<void>;
      persist(report: Report): Promise<void>;
    },
  ): Promise<Report>;
};

it("filters only the native binary build output from clean-source status", () => {
  expect(
    filterGeneratedNativePrebuildStatus(
      "?? native/prebuilds/linux-x64/store_cleanup.node\n M src/extension.ts\n?? native/prebuilds/linux-x64/extra.txt\n?? tests/new.test.ts\n",
      "native/prebuilds/linux-x64/store_cleanup.node",
    ),
  ).toBe(
    " M src/extension.ts\n?? native/prebuilds/linux-x64/extra.txt\n?? tests/new.test.ts\n",
  );
});

async function neutralChild() {
  const child = spawn(
    process.execPath,
    [
      "-e",
      "process.on('message', code => process.exit(code)); process.send('ready');",
    ],
    { stdio: ["ignore", "ignore", "ignore", "ipc"], windowsHide: true },
  );
  await once(child, "message");
  return child;
}

async function exitChild(child: ChildProcess, code: number) {
  const exited = once(child, "exit");
  child.send(code);
  await exited;
}

async function stopChild(child: ChildProcess) {
  if (child.exitCode === null && child.signalCode === null) {
    const exited = once(child, "exit");
    child.kill();
    await exited;
  }
}

async function reportingFixture() {
  const temporary = await mkdtemp(join(tmpdir(), "selfreview-finalizer-test-"));
  const root = join(temporary, "owned-root");
  await mkdir(root);
  const output = join(temporary, "result.json");
  return {
    temporary,
    root,
    output,
    persist: async (report: Report) => {
      await writeFile(output, JSON.stringify(report));
    },
  };
}

it.each([0, 7, "SIGTERM"] as const)(
  "finalizes an exited child with termination %s after its application handle is disposed",
  async (termination) => {
    const child = await neutralChild();
    const { temporary, root, output, persist } = await reportingFixture();
    try {
      if (termination === "SIGTERM") await stopChild(child);
      else await exitChild(child, termination);
      const app = {
        process() {
          throw new Error("disposed application handle");
        },
        async close() {
          throw new Error("must not close an exited application");
        },
      };
      const report: Report =
        termination === 0
          ? { status: "passed" }
          : { status: "failed", error: "Real extension-host suite failed" };
      const result = await finishIntegrationReport(report, {
        root,
        close: () => closeIntegrationApplication(app, child),
        remove: (value) => rm(value, { recursive: true }),
        persist,
      });
      expect(result.status).toBe(termination === 0 ? "passed" : "failed");
      expect(result.cleanupErrors).toBeUndefined();
      if (termination === 0) {
        expect(result.fixtureCleanup).toBe("removed-test-owned-temp-root");
        await expect(stat(root)).rejects.toMatchObject({ code: "ENOENT" });
      } else {
        expect(result.error).toBe("Real extension-host suite failed");
        expect(result.retainedOwnedRoot).toBe(root);
        expect((await stat(root)).isDirectory()).toBe(true);
      }
      expect(JSON.parse(await readFile(output, "utf8"))).toEqual(result);
    } finally {
      await stopChild(child);
      await rm(temporary, { recursive: true, force: true });
    }
  },
);

it("closes a still-running owned child before removing its fixture", async () => {
  const child = await neutralChild();
  const { temporary, root, output, persist } = await reportingFixture();
  try {
    const result = await finishIntegrationReport(
      { status: "passed" },
      {
        root,
        close: () =>
          closeIntegrationApplication(
            { close: () => exitChild(child, 0) },
            child,
          ),
        remove: async (value) => {
          expect(child.exitCode).toBe(0);
          await rm(value, { recursive: true });
        },
        persist,
      },
    );
    expect(result.status).toBe("passed");
    expect(child.exitCode).toBe(0);
    await expect(stat(root)).rejects.toMatchObject({ code: "ENOENT" });
    expect(JSON.parse(await readFile(output, "utf8"))).toEqual(result);
  } finally {
    await stopChild(child);
    await rm(temporary, { recursive: true, force: true });
  }
});

it.each([false, true])(
  "retains genuine close failures when child exit during close is %s",
  async (exits) => {
    const child = await neutralChild();
    const { temporary, root, output, persist } = await reportingFixture();
    try {
      const app = {
        async close() {
          if (exits) await exitChild(child, 0);
          throw new Error("native process close failed");
        },
      };
      const result = await finishIntegrationReport(
        { status: "passed" },
        {
          root,
          close: () => closeIntegrationApplication(app, child),
          remove: (value) => rm(value, { recursive: true }),
          persist,
        },
      );
      expect(result.status).toBe("failed");
      expect(result.error).toBe("native process close failed");
      expect(result.cleanupErrors).toEqual([
        { phase: "close", error: "native process close failed" },
      ]);
      expect(result.retainedOwnedRoot).toBe(root);
      expect((await stat(root)).isDirectory()).toBe(true);
      expect(JSON.parse(await readFile(output, "utf8"))).toEqual(result);
    } finally {
      await stopChild(child);
      await rm(temporary, { recursive: true, force: true });
    }
  },
);

async function resultFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true }).catch(
    () => [],
  );
  const files: string[] = [];
  for (const entry of entries) {
    const name = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await resultFiles(name)));
    else if (entry.name === "result.json") files.push(name);
  }
  return files;
}

it("persists a portable-runtime setup rejection and identifies its retained owned fixture", async () => {
  const temporary = await mkdtemp(join(tmpdir(), "selfreview-reporting-test-"));
  try {
    const application = join(temporary, "application");
    const executable =
      process.platform === "darwin"
        ? join(
            application,
            "Visual Studio Code.app",
            "Contents",
            "MacOS",
            "Electron",
          )
        : join(application, "Code.exe");
    await mkdir(dirname(executable), { recursive: true });
    await writeFile(executable, "neutral file that must never be executed");
    await mkdir(
      join(
        application,
        process.platform === "darwin" ? "code-portable-data" : "data",
      ),
    );
    const work = join(temporary, "work");
    await mkdir(work);
    const artifacts = join(temporary, "artifacts");
    const result = spawnSync(
      process.execPath,
      [fileURLToPath(new URL("../integration/run.js", import.meta.url))],
      {
        env: {
          ...process.env,
          TEMP: work,
          TMP: work,
          TMPDIR: work,
          CI: "0",
          VSCODE_VERSION: "1.90.0",
          VSCODE_EXECUTABLE_PATH: executable,
          SELFREVIEW_ARTIFACTS_DIR: artifacts,
        },
        encoding: "utf8",
        timeout: 15000,
        windowsHide: true,
      },
    );
    expect(result.status).toBe(1);
    const files = await resultFiles(artifacts);
    expect(files).toHaveLength(1);
    const report = JSON.parse(await readFile(files[0], "utf8"));
    expect(report.status).toBe("failed");
    expect(report.mechanism).toBe("native-extensionTestsPath-protocol");
    expect(report.error).toContain("Portable VS Code data");
    expect(report.fixtureCleanup).toBe("retained-for-failure-diagnosis");
    expect(report.retainedOwnedRoot).toBe(report.ownedRoot);
    expect(dirname(report.retainedOwnedRoot)).toBe(work);
    expect(
      (
        await stat(join(report.retainedOwnedRoot, "fixture", "sample.ts"))
      ).isFile(),
    ).toBe(true);
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}, 20000);

it("persists cleanup removal failure as failed and identifies the retained root", async () => {
  const { temporary, root, output, persist } = await reportingFixture();
  try {
    const result = await finishIntegrationReport(
      { status: "passed" },
      {
        root,
        close: async () => {},
        remove: async () => {
          throw new Error("owned-root removal failed");
        },
        persist,
      },
    );
    expect(result.status).toBe("failed");
    expect(result.error).toBe("owned-root removal failed");
    expect(result.retainedOwnedRoot).toBe(root);
    expect((await stat(root)).isDirectory()).toBe(true);
    expect(JSON.parse(await readFile(output, "utf8"))).toEqual(result);
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
});

it("preserves the primary failure when closing the owned process also fails", async () => {
  const { temporary, root, output, persist } = await reportingFixture();
  try {
    const result = await finishIntegrationReport(
      { status: "failed", error: "native assertion failed" },
      {
        root,
        close: async () => {
          throw new Error("process close failed");
        },
        remove: async (value: string) => {
          await rm(value, { recursive: true });
        },
        persist,
      },
    );
    expect(result.error).toBe("native assertion failed");
    expect(result.cleanupErrors).toEqual([
      { phase: "close", error: "process close failed" },
    ]);
    expect(result.retainedOwnedRoot).toBe(root);
    expect((await stat(root)).isDirectory()).toBe(true);
    expect(JSON.parse(await readFile(output, "utf8"))).toEqual(result);
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
});

it("preserves the primary failure and exposes a final report write failure", async () => {
  const { temporary, root } = await reportingFixture();
  try {
    const result = await finishIntegrationReport(
      { status: "failed", error: "fixture setup failed" },
      {
        root,
        close: async () => {},
        remove: async (value: string) => {
          await rm(value, { recursive: true });
        },
        persist: async () => {
          throw new Error("report disk full");
        },
      },
    );
    expect(result.status).toBe("failed");
    expect(result.error).toBe("fixture setup failed");
    expect(result.reportingError).toBe("report disk full");
    expect(result.retainedOwnedRoot).toBe(root);
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
});

it("records that setup failed before any temporary root was created", async () => {
  let saved: Report | undefined;
  const result = await finishIntegrationReport(
    { status: "failed", error: "metadata unavailable" },
    {
      close: async () => {},
      remove: async () => {
        throw new Error("must not remove an unallocated root");
      },
      persist: async (report: Report) => {
        saved = structuredClone(report);
      },
    },
  );
  expect(result.fixtureCleanup).toBe("not-created");
  expect(result.retainedOwnedRoot).toBeUndefined();
  expect(saved).toEqual(result);
});

it("removes a successfully completed owned root before persisting passed status", async () => {
  const { temporary, root, output, persist } = await reportingFixture();
  try {
    const result = await finishIntegrationReport(
      { status: "passed" },
      {
        root,
        close: async () => {},
        remove: async (value: string) => {
          await rm(value, { recursive: true });
        },
        persist,
      },
    );
    expect(result.status).toBe("passed");
    expect(result.fixtureCleanup).toBe("removed-test-owned-temp-root");
    expect(result.retainedOwnedRoot).toBeUndefined();
    await expect(stat(root)).rejects.toMatchObject({ code: "ENOENT" });
    expect(JSON.parse(await readFile(output, "utf8"))).toEqual(result);
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
});
