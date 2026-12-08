import {mkdtempSync} from "node:fs";
import os from "node:os";
import path from "node:path";
import {afterEach, describe, expect, it} from "vitest";
import {artifactsDir, isOptionsPageUrl, optionsPageUrl} from "../e2e/fixtures.mjs";

const previousArtifactsDir = process.env.ARTIFACTS_DIR;

afterEach(() => {
  if (previousArtifactsDir === undefined) {
    delete process.env.ARTIFACTS_DIR;
  } else {
    process.env.ARTIFACTS_DIR = previousArtifactsDir;
  }
});

describe("e2e fixtures artifactsDir", () => {
  it("uses ARTIFACTS_DIR when set", () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "pwpush-artifacts-"));
    process.env.ARTIFACTS_DIR = dir;
    expect(artifactsDir({outputPath: () => "/should-not-use"})).toBe(dir);
  });

  it("falls back to testInfo.outputPath", () => {
    delete process.env.ARTIFACTS_DIR;
    const dir = mkdtempSync(path.join(os.tmpdir(), "pwpush-output-"));
    expect(artifactsDir({outputPath: () => dir})).toBe(dir);
  });

  it("falls back to test-results when testInfo is missing", () => {
    delete process.env.ARTIFACTS_DIR;
    expect(artifactsDir()).toBe(path.resolve("test-results"));
  });
});

describe("e2e fixtures options URLs", () => {
  it("matches the extension options page", () => {
    const extensionId = "abcdefghijklmnopqrstuvwxyzabcdef";
    const url = optionsPageUrl(extensionId);
    expect(url).toBe(`chrome-extension://${extensionId}/src/options/options.html`);
    expect(isOptionsPageUrl(url, extensionId)).toBe(true);
    expect(isOptionsPageUrl(`${url}#hosted`, extensionId)).toBe(true);
    expect(isOptionsPageUrl(url, "otheridotheridotheridotheridothe")).toBe(false);
    expect(isOptionsPageUrl("chrome-extension://x/src/popup/popup.html", extensionId)).toBe(false);
  });
});
