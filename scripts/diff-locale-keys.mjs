#!/usr/bin/env node
/**
 * Diff each _locales/<locale>/messages.json key set against English.
 * Reports missing and extra keys per locale. Exit code 1 if any mismatch.
 */
import {readdirSync, readFileSync} from "node:fs";
import {dirname, join} from "node:path";
import {fileURLToPath} from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const localesDir = join(__dirname, "../_locales");

function readMessages(locale) {
  return JSON.parse(readFileSync(join(localesDir, locale, "messages.json"), "utf8"));
}

const locales = readdirSync(localesDir).filter((name) => {
  try {
    return Boolean(readFileSync(join(localesDir, name, "messages.json"), "utf8"));
  } catch {
    return false;
  }
}).sort();

if (!locales.includes("en")) {
  console.error("No English locale catalog found.");
  process.exit(1);
}

const enKeys = Object.keys(readMessages("en"));
const enSet = new Set(enKeys);
let mismatches = 0;

console.log(`English keys: ${enKeys.length}`);
console.log(`Locales: ${locales.join(", ")}\n`);

for (const locale of locales) {
  if (locale === "en") {
    continue;
  }

  const keys = Object.keys(readMessages(locale));
  const set = new Set(keys);
  const missing = enKeys.filter((key) => !set.has(key));
  const extra = keys.filter((key) => !enSet.has(key));

  console.log(`== ${locale} ==`);
  console.log(`  total: ${keys.length}`);
  console.log(`  missing (${missing.length}): ${missing.length ? missing.join(", ") : "(none)"}`);
  console.log(`  extra   (${extra.length}): ${extra.length ? extra.join(", ") : "(none)"}`);
  console.log("");

  if (missing.length || extra.length) {
    mismatches += 1;
  }
}

if (mismatches) {
  process.exit(1);
}

console.log("All locales match the English key set.");
