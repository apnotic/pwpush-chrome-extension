import {readdirSync, readFileSync} from "node:fs";
import {dirname, join} from "node:path";
import {fileURLToPath} from "node:url";
import {describe, expect, it} from "vitest";

const __dirname = dirname(fileURLToPath(import.meta.url));
const localesDir = join(__dirname, "../../_locales");

function readLocale(locale) {
  const raw = readFileSync(join(localesDir, locale, "messages.json"), "utf8");
  return {raw, messages: JSON.parse(raw)};
}

/**
 * ASCII-stripped forms that are always wrong in this catalog.
 * Whole-token / phrase patterns only — no generic ae/oe/ue (that would flag
 * German zuerst, aktuell, Quellcode, neuer, Requests).
 */
const FORBIDDEN = {
  fr: [
    {re: /\bHeberge\b/, why: "Hébergé"},
    {re: /\bEtats-Unis\b/, why: "États-Unis"},
    {re: /\beuropeenne\b/i, why: "européenne"},
    {re: /\bFonctionnalites\b/, why: "Fonctionnalités"},
    {re: /\b[Pp]arametre/, why: "paramètre(s)"},
    {re: /\bmaniere\b/, why: "manière"},
    {re: /\bgeree\b/, why: "gérée"},
    {re: /\bedition\b/, why: "édition"}
  ],
  de: [
    {re: /\bfuer\b/, why: "für"},
    {re: /\bfur\b/, why: "für"},
    {re: /\bUeber\b/, why: "Über"},
    {re: /\bueber\b/, why: "über"},
    {re: /\bloeschen\b/, why: "löschen"},
    {re: /\bverfuegbar/, why: "verfügbar"},
    {re: /\bEuropaeische\b/, why: "Europäische"},
    {re: /\bwaehlen\b/i, why: "wählen"},
    {re: /\boeffnen\b/, why: "öffnen"},
    {re: /\boeffnet\b/, why: "öffnet"},
    {re: /\bkoennen\b/, why: "können"},
    {re: /\bpruefen\b/, why: "prüfen"},
    {re: /\bDateianhaenge\b/, why: "Dateianhänge"},
    {re: /\bGroesse\b/, why: "Größe"},
    {re: /\bgross\b/, why: "groß"},
    {re: /\bzuruecksetzen\b/, why: "zurücksetzen"},
    {re: /\bgueltig/, why: "gültig"},
    {re: /\bZeitueberschreitung\b/, why: "Zeitüberschreitung"},
    {re: /\bBestaetigung\b/, why: "Bestätigung"},
    {re: /\bStandardmaessig\b/, why: "Standardmäßig"},
    {re: /\bMenues\b/, why: "Menüs"},
    {re: /\bvollstaendigen\b/, why: "vollständigen"},
    {re: /\bZusaetzlicher\b/, why: "Zusätzlicher"},
    {re: /\bhinzufuegen\b/, why: "hinzufügen"},
    {re: /\beinfuegen\b/, why: "einfügen"},
    {re: /\bunterstuetzt\b/, why: "unterstützt"},
    {re: /\bausgewaehlt/, why: "ausgewählt"}
  ],
  es: [
    {re: /\bConfiguracion\b/, why: "Configuración"},
    {re: /\bpagina\b/, why: "página"},
    {re: /\bpestana\b/, why: "pestaña"},
    {re: /\btambien\b/, why: "también"},
    {re: /\binformacion\b/, why: "información"},
    {re: /\bAnadir\b/, why: "Añadir"},
    {re: /\bAnadido\b/, why: "Añadido"},
    {re: /\bcontrasena\b/, why: "contraseña"},
    {re: /\bUnion Europea\b/, why: "Unión Europea"},
    {re: /\bCodigo Abierto\b/, why: "Código Abierto"},
    {re: /\bsesion\b/, why: "sesión"},
    {re: /\bIntentalo\b/, why: "Inténtalo"}
  ],
  it: [
    {re: /\bFunzionalita\b/, why: "Funzionalità"},
    {re: /\bfunzionalita\b/, why: "funzionalità"},
    {re: /\bnon puo\b/, why: "non può"},
    {re: /\bverra\b/i, why: "verrà"},
    {re: /\brifiutera\b/, why: "rifiuterà"}
  ],
  nl: [
    {re: /\bkopieren\b/, why: "kopiëren"},
    {re: /\bofficiele\b/, why: "officiële"},
    {re: /\bAustralie\b/, why: "Australië"},
    {re: /\bgeidentificeerd\b/, why: "geïdentificeerd"}
  ]
};

describe("locale catalogs keep native diacritics", () => {
  const locales = readdirSync(localesDir).filter((name) => {
    try {
      readLocale(name);
      return true;
    } catch {
      return false;
    }
  }).sort();

  it("stores catalogs as UTF-8 text rather than \\u escapes", () => {
    for (const locale of locales) {
      const {raw} = readLocale(locale);
      expect(raw, locale).not.toMatch(/\\u[0-9a-fA-F]{4}/);
    }
  });

  for (const [locale, patterns] of Object.entries(FORBIDDEN)) {
    it(`rejects common ASCII-stripped forms in ${locale}`, () => {
      const {messages} = readLocale(locale);
      const hits = [];
      for (const [key, entry] of Object.entries(messages)) {
        const message = String(entry?.message ?? "");
        for (const {re, why} of patterns) {
          if (re.test(message)) {
            hits.push(`${key} matches ${re} (use ${why})`);
          }
          re.lastIndex = 0;
        }
      }
      expect(hits, hits.join("\n")).toEqual([]);
    });
  }
});
