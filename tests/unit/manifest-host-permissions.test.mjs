import {readFileSync} from "node:fs";
import {dirname, join} from "node:path";
import {fileURLToPath} from "node:url";
import {describe, expect, it} from "vitest";

const __dirname = dirname(fileURLToPath(import.meta.url));
const manifest = JSON.parse(readFileSync(join(__dirname, "../../manifest.json"), "utf8"));

describe("manifest host permissions", () => {
  it("declares AU as a required host alongside OSS, EU, and US", () => {
    expect(manifest.host_permissions).toEqual([
      "https://oss.pwpush.com/*",
      "https://eu.pwpush.com/*",
      "https://us.pwpush.com/*",
      "https://au.pwpush.com/*"
    ]);
  });

  it("keeps optional host permission for self-hosted URLs only", () => {
    expect(manifest.optional_host_permissions).toEqual(["https://*/*"]);
  });
});
