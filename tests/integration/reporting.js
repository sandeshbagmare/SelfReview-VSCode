function failureMessage(error) {
  return error instanceof Error ? error.message : String(error);
}

function filterGeneratedNativePrebuildStatus(status, binaryPath) {
  return status
    .split(/\r?\n/)
    .filter((entry) => entry !== `?? ${binaryPath}`)
    .join("\n");
}

/** Uses retained process state after Playwright disposes the application handle. */
async function closeIntegrationApplication(app, child) {
  if (app && (!child || (child.exitCode === null && child.signalCode === null)))
    await app.close();
}

/** Finalizes only test-owned resources and preserves the first failure. */
async function finishIntegrationReport(
  report,
  { root, close, remove, persist, requiredHostChecks = [] },
) {
  function cleanupFailure(phase, error) {
    const message = failureMessage(error);
    report.status = "failed";
    report.error ??= message;
    (report.cleanupErrors ??= []).push({ phase, error: message });
  }
  try {
    await close();
  } catch (error) {
    cleanupFailure("close", error);
  }
  if (report.status === "passed" && requiredHostChecks.length > 0) {
    const checks = report.host?.checks;
    const missing = Array.isArray(checks)
      ? requiredHostChecks.filter((check) => !checks.includes(check))
      : [...requiredHostChecks];
    if (missing.length > 0) {
      report.status = "failed";
      report.error ??= `Missing required host checks: ${missing.join(", ")}`;
    }
  }
  if (root) {
    report.fixtureCleanup = "retained-for-failure-diagnosis";
    report.retainedOwnedRoot = root;
    if (report.status === "passed") {
      try {
        await remove(root);
        report.fixtureCleanup = "removed-test-owned-temp-root";
        delete report.retainedOwnedRoot;
      } catch (error) {
        cleanupFailure("remove", error);
      }
    }
  } else report.fixtureCleanup = "not-created";
  try {
    await persist(report);
  } catch (error) {
    report.status = "failed";
    report.reportingError = failureMessage(error);
    report.error ??= report.reportingError;
  }
  return report;
}
module.exports = {
  closeIntegrationApplication,
  filterGeneratedNativePrebuildStatus,
  finishIntegrationReport,
};
