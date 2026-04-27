export type ExpectSpec = {
  exitCode?: number;
  stdoutIncludes?: string[];
  stderrIncludes?: string[];
  stdoutRegex?: string;
};

export function verifyOutput(opts: {
  exitCode: number | null;
  stdout: string;
  stderr: string;
  expect?: ExpectSpec;
}): { verified: boolean; failures: string[] } {
  const failures: string[] = [];
  const { exitCode, stdout, stderr, expect } = opts;
  if (!expect || Object.keys(expect).length === 0) {
    return { verified: true, failures: [] };
  }
  if (expect.exitCode !== undefined) {
    if (exitCode !== expect.exitCode) {
      failures.push(
        `exitCode: wanted ${expect.exitCode}, got ${exitCode === null ? "null" : exitCode}`,
      );
    }
  }
  for (const s of expect.stdoutIncludes ?? []) {
    if (!stdout.includes(s)) {
      failures.push(`stdout missing substring: ${JSON.stringify(s)}`);
    }
  }
  for (const s of expect.stderrIncludes ?? []) {
    if (!stderr.includes(s)) {
      failures.push(`stderr missing substring: ${JSON.stringify(s)}`);
    }
  }
  if (expect.stdoutRegex !== undefined) {
    let re: RegExp;
    try {
      re = new RegExp(expect.stdoutRegex);
    } catch {
      failures.push(`invalid stdoutRegex: ${expect.stdoutRegex}`);
      return { verified: false, failures };
    }
    if (!re.test(stdout)) {
      failures.push(`stdout did not match regex: ${expect.stdoutRegex}`);
    }
  }
  return { verified: failures.length === 0, failures };
}
