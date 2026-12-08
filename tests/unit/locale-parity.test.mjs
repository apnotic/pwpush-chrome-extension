import {readdirSync, readFileSync} from "node:fs";
import {dirname, join} from "node:path";
import {fileURLToPath} from "node:url";
import {describe, expect, it} from "vitest";

const __dirname = dirname(fileURLToPath(import.meta.url));
const localesDir = join(__dirname, "../../_locales");

function readMessages(locale) {
  return JSON.parse(readFileSync(join(localesDir, locale, "messages.json"), "utf8"));
}

function placeholderTokens(message) {
  return [...String(message).matchAll(/\$[A-Z0-9_]+\$|\$\d+/g)].map((match) => match[0]);
}

function hrefValues(message) {
  return [...String(message).matchAll(/<a\s[^>]*href="([^"]*)"/gi)].map((match) => match[1]);
}

const locales = readdirSync(localesDir).filter((name) => {
  try {
    readMessages(name);
    return true;
  } catch {
    return false;
  }
}).sort();

const en = readMessages("en");
const enKeys = Object.keys(en);

describe("locale parity with English", () => {
  it("discovers every packaged locale", () => {
    expect(locales).toContain("en");
    expect(locales.length).toBeGreaterThan(1);
  });

  for (const locale of locales.filter((name) => name !== "en")) {
    describe(locale, () => {
      const messages = readMessages(locale);
      const keys = Object.keys(messages);
      const missing = enKeys.filter((key) => !Object.hasOwn(messages, key));
      const extra = keys.filter((key) => !Object.hasOwn(en, key));

      it("has exactly the English key set", () => {
        expect({missing, extra}, `${locale} key mismatch`).toEqual({missing: [], extra: []});
        expect(keys).toEqual(enKeys);
      });

      it("uses the same placeholders as English", () => {
        for (const key of enKeys) {
          expect(placeholderTokens(messages[key]?.message), `${locale} ${key}`).toEqual(
            placeholderTokens(en[key].message)
          );
          expect(messages[key]?.placeholders ?? null, `${locale} ${key} placeholders`).toEqual(
            en[key].placeholders ?? null
          );
        }
      });

      it("keeps the same <a href> values in HTML messages", () => {
        for (const key of enKeys) {
          const englishHrefs = hrefValues(en[key].message);
          if (!englishHrefs.length) {
            continue;
          }
          expect(hrefValues(messages[key]?.message), `${locale} ${key}`).toEqual(englishHrefs);
        }
      });
    });
  }
});
