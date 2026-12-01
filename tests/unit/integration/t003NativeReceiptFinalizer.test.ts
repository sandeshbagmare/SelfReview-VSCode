import { expect, it } from "vitest";
import { createRequire } from "node:module";
import {
  mkdtemp,
  mkdir,
  readFile,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

type Report = {
  status: string;
  error?: string;
  host?: { checks?: string[] };
  [key: string]: unknown;
};

type FinalizerOperations = {
  root?: string;
  close(): Promise<void>;
  remove(root: string): Promise<void>;
  persist(report: Report): Promise<void>;
  requiredHostChecks?: readonly string[];
};

const { finishIntegrationReport } = createRequire(import.meta.url)(
  "../../integration/reporting.js",
) as {
  finishIntegrationReport(
    report: Report,
    operations: FinalizerOperations,
  ): Promise<Report>;
};

/** Exact T-003 launcher-owned receipts; unrelated host checks remain allowed. */
export const requiredT003HostChecks = [
  "T-003 native service discovers its own real repository and HEAD",
  "T-003 native staged scope uses HEAD to the actual index's canonical bytes",
  "T-003 native working scope, patch and context retain converted Unicode bytes without changing the index or raw file",
  "T-003 native commit scope uses the expected immutable endpoints",
  "T-003 native range scope uses the expected immutable endpoints",
  "T-003 native branch scope uses the expected immutable endpoints",
  "T-003 native service returns typed cancellation from the host's AbortSignal",
] as const;

const versions = ["1.90.0", "stable"] as const;
const missingReceiptCases = versions.flatMap((version) =>
  requiredT003HostChecks.map((missing) => ({ version, missing })),
);

async function fixture() {
  const temporary = await mkdtemp(
    join(tmpdir(), "selfreview-t003-receipt-test-"),
  );
  const root = join(temporary, "owned-root");
  const output = join(temporary, "result.json");
  await mkdir(root);
  return {
    temporary,
    root,
    output,
    persist: async (report: Report) => {
      await writeFile(output, JSON.stringify(report));
    },
  };
}

function operations(
  value: Awaited<ReturnType<typeof fixture>>,
): FinalizerOperations {
  return {
    root: value.root,
    close: async () => {},
    remove: (root) => rm(root, { recursive: true }),
    persist: value.persist,
    requiredHostChecks: requiredT003HostChecks,
  };
}

it.each(missingReceiptCases)(
  "fails and retains the owned fixture when $version omits required receipt $missing",
  async ({ version, missing }) => {
    const value = await fixture();
    try {
      const checks: string[] = requiredT003HostChecks.filter(
        (receipt) => receipt !== missing,
      );
      checks.push("unrelated host check");
      const result = await finishIntegrationReport(
        {
          status: "passed",
          requestedVersion: version,
          host: { checks },
        },
        operations(value),
      );

      expect(result.status).toBe("failed");
      expect(result.error).toContain(missing);
      expect(result.fixtureCleanup).toBe("retained-for-failure-diagnosis");
      expect(result.retainedOwnedRoot).toBe(value.root);
      expect((await stat(value.root)).isDirectory()).toBe(true);
      expect(JSON.parse(await readFile(value.output, "utf8"))).toEqual(result);
    } finally {
      await rm(value.temporary, { recursive: true, force: true });
    }
  },
);

it.each(versions)(
  "passes and removes the owned fixture when $version includes every required receipt plus an unrelated receipt",
  async (version) => {
    const value = await fixture();
    try {
      const result = await finishIntegrationReport(
        {
          status: "passed",
          requestedVersion: version,
          host: { checks: [...requiredT003HostChecks, "unrelated host check"] },
        },
        operations(value),
      );

      expect(result.status).toBe("passed");
      expect(result.fixtureCleanup).toBe("removed-test-owned-temp-root");
      expect(result.retainedOwnedRoot).toBeUndefined();
      await expect(stat(value.root)).rejects.toMatchObject({ code: "ENOENT" });
      expect(JSON.parse(await readFile(value.output, "utf8"))).toEqual(result);
    } finally {
      await rm(value.temporary, { recursive: true, force: true });
    }
  },
);
