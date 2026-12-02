import {describe, expect, it} from "vitest";
import {
  buildPreviewUrl,
  buildPreviewUrlFromToken,
  extractFirstSvg,
  resolveDisplayedShareUrl,
  sanitizeShareUrl,
  toConfiguredShareUrl
} from "../../src/popup/qr-utils.js";

describe("buildPreviewUrl", () => {
  it("appends /preview for absolute share URLs", () => {
    expect(buildPreviewUrl("https://pwpush.example/p/abc123")).toBe("https://pwpush.example/p/abc123/preview");
  });

  it("does not duplicate /preview when already present", () => {
    expect(buildPreviewUrl("https://pwpush.example/p/abc123/preview")).toBe("https://pwpush.example/p/abc123/preview");
  });

  it("resolves relative share URL with configured base URL", () => {
    expect(buildPreviewUrl("/p/abc123", "https://pwpush.example")).toBe("https://pwpush.example/p/abc123/preview");
  });

  it("throws when a relative share URL has no base URL", () => {
    expect(() => buildPreviewUrl("/p/abc123")).toThrow("Push URL is invalid for QR generation.");
  });

  it("pins preview fetches to the configured server", () => {
    expect(buildPreviewUrl("https://evil.example/p/abc123", "https://pwpush.example"))
      .toBe("https://pwpush.example/p/abc123/preview");
  });

  it("rejects preview URLs that are not push links", () => {
    expect(() => buildPreviewUrl("https://evil.example/account/steal", "https://pwpush.example"))
      .toThrow("Push URL is not a Password Pusher link on the configured server.");
  });
});

describe("sanitizeShareUrl", () => {
  it("keeps a custom-domain html_url including the retrieval-step /r suffix", () => {
    expect(sanitizeShareUrl("https://custom.example.com/p/abc123/r", "https://eu.example.com"))
      .toBe("https://custom.example.com/p/abc123/r");
  });

  it("strips query, hash, and trailing slash while keeping the original host", () => {
    expect(sanitizeShareUrl("https://custom.example.com/p/abc123/r/?next=https://phish.example.com#x", "https://eu.example.com"))
      .toBe("https://custom.example.com/p/abc123/r");
  });

  it("rejects javascript URLs", () => {
    expect(() => sanitizeShareUrl("javascript:alert(1)", "https://eu.example.com"))
      .toThrow("Push URL is not a Password Pusher link.");
  });

  it("rejects credentialed URLs", () => {
    expect(() => sanitizeShareUrl("https://user:pass@custom.example.com/p/abc123", "https://eu.example.com"))
      .toThrow("Push URL is not a Password Pusher link.");
  });

  it("rejects html_url when the path token does not match url_token", () => {
    expect(() => sanitizeShareUrl(
      "https://custom.example.com/p/other-token/r",
      "https://eu.example.com",
      "abc123"
    )).toThrow("Push URL is not a Password Pusher link.");
  });

  it("keeps a custom-domain html_url when the token matches", () => {
    expect(sanitizeShareUrl(
      "https://custom.example.com/p/abc123/r",
      "https://eu.example.com",
      "abc123"
    )).toBe("https://custom.example.com/p/abc123/r");
  });
});

describe("resolveDisplayedShareUrl", () => {
  it("prefers html_url on a different domain than the configured instance", () => {
    expect(resolveDisplayedShareUrl(
      "https://custom.example.com/p/abc123/r",
      "abc123",
      "https://eu.example.com"
    )).toBe("https://custom.example.com/p/abc123/r");
  });

  it("falls back to the configured host plus token when html_url is missing", () => {
    expect(resolveDisplayedShareUrl("", "abc123", "https://eu.example.com"))
      .toBe("https://eu.example.com/p/abc123");
  });

  it("falls back to the configured host when html_url is not a push link", () => {
    expect(resolveDisplayedShareUrl("https://custom.example.com/account/steal", "abc123", "https://eu.example.com"))
      .toBe("https://eu.example.com/p/abc123");
  });

  it("falls back to the configured host when html_url token does not match", () => {
    expect(resolveDisplayedShareUrl(
      "https://custom.example.com/p/other-token/r",
      "abc123",
      "https://eu.example.com"
    )).toBe("https://eu.example.com/p/abc123");
  });
});

describe("toConfiguredShareUrl", () => {
  it("keeps a push link that is already on the configured server", () => {
    expect(toConfiguredShareUrl("https://pwpush.example/p/abc123/r", "https://pwpush.example"))
      .toBe("https://pwpush.example/p/abc123/r");
  });

  it("rewrites a foreign host onto the configured server and drops query data", () => {
    expect(toConfiguredShareUrl("https://user:pass@evil.example/p/abc123/r?next=https://phish.example", "https://pwpush.example/settings"))
      .toBe("https://pwpush.example/p/abc123/r");
  });

  it("rejects javascript URLs", () => {
    expect(() => toConfiguredShareUrl("javascript:alert(1)", "https://pwpush.example"))
      .toThrow("Push URL is not a Password Pusher link on the configured server.");
  });
});

describe("buildPreviewUrlFromToken", () => {
  it("builds preview URL from token and configured base URL", () => {
    expect(buildPreviewUrlFromToken("tnxljg8ihwq2lsldxq", "https://eu.pwpush.com"))
      .toBe("https://eu.pwpush.com/p/tnxljg8ihwq2lsldxq/preview");
  });

  it("encodes token path segments safely", () => {
    expect(buildPreviewUrlFromToken("a/b c", "https://eu.pwpush.com"))
      .toBe("https://eu.pwpush.com/p/a%2Fb%20c/preview");
  });

  it("throws without token", () => {
    expect(() => buildPreviewUrlFromToken("", "https://eu.pwpush.com"))
      .toThrow("Push token is required for QR generation.");
  });

  it("throws without configured base URL", () => {
    expect(() => buildPreviewUrlFromToken("abc123", ""))
      .toThrow("Configured server URL is required for token preview lookup.");
  });
});

describe("extractFirstSvg", () => {
  it("prefers QR-like svg over decorative svg", () => {
    const html = `
      <html>
        <body>
          <svg id="menu-icon"><rect /><rect /><rect /></svg>
          <svg id="qrcode">
            <rect /><rect /><rect /><rect /><rect /><rect /><rect /><rect /><rect /><rect />
          </svg>
        </body>
      </html>
    `;
    expect(extractFirstSvg(html)).toContain('id="qrcode"');
  });

  it("falls back to first svg when no qr hints exist", () => {
    const html = "<html><body><svg id='one'></svg><svg id='two'></svg></body></html>";
    expect(extractFirstSvg(html)).toBe("<svg id='one'></svg>");
  });

  it("returns empty string when no svg is present", () => {
    expect(extractFirstSvg("<html><body>No SVG here</body></html>")).toBe("");
  });
});
