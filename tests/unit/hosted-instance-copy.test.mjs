import {readFileSync} from "node:fs";
import {dirname, join} from "node:path";
import {fileURLToPath} from "node:url";
import {describe, expect, it} from "vitest";

const __dirname = dirname(fileURLToPath(import.meta.url));
const projectRoot = join(__dirname, "../..");
const localesDir = join(projectRoot, "_locales");
const LOCALES = ["en", "de", "es", "fr", "it", "ja", "nl"];
const OTHER_LOCALES = LOCALES.filter((locale) => locale !== "en");

const NEW_DESCRIPTION_KEYS = {
  optionsUsHostedDescription: "United States. Free to use anonymously or with an account. Pro features available.",
  optionsEuHostedDescription: "European Union. Free to use anonymously or with an account. Pro features available.",
  optionsAuHostedDescription: "Australia (Sydney). Free to use anonymously or with an account. Pro features available.",
  optionsOssHostedDescription: "The open source edition, run by Apnotic. Free."
};
const OLD_HELP_KEYS = [
  "optionsUsHostedHelp",
  "optionsEuHostedHelp",
  "optionsAuHostedHelp",
  "optionsOssHostedHelp"
];

function readMessages(locale) {
  return JSON.parse(readFileSync(join(localesDir, locale, "messages.json"), "utf8"));
}

describe("hosted instance copy", () => {
  it("uses hostname-only titles in Settings HTML", () => {
    const html = readFileSync(join(projectRoot, "src/options/options.html"), "utf8");
    expect(html).toContain("<strong>us.pwpush.com</strong>");
    expect(html).toContain("<strong>eu.pwpush.com</strong>");
    expect(html).toContain("<strong>au.pwpush.com</strong>");
    expect(html).toContain("<strong>oss.pwpush.com</strong>");
    expect(html).not.toMatch(/pwpush\.com \(Pro\)/);
    expect(html).not.toMatch(/pwpush\.com \(OSS\)/);
  });

  it("defines new English description keys and drops the stale English keys", () => {
    const en = readMessages("en");
    for (const [key, message] of Object.entries(NEW_DESCRIPTION_KEYS)) {
      expect(en[key]?.message, key).toBe(message);
    }
    for (const key of OLD_HELP_KEYS) {
      expect(en[key], key).toBeUndefined();
    }
  });

  it("leaves other locales without the new keys so Chrome falls back to English", () => {
    for (const locale of OTHER_LOCALES) {
      const messages = readMessages(locale);
      for (const key of Object.keys(NEW_DESCRIPTION_KEYS)) {
        expect(messages[key], `${locale} ${key}`).toBeUndefined();
      }
      for (const key of OLD_HELP_KEYS) {
        expect(messages[key]?.message, `${locale} ${key}`).toBeTruthy();
      }
    }
  });
});
