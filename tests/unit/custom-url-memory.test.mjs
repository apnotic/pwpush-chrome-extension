import {describe, expect, it} from "vitest";
import {rememberCustomUrl} from "../../src/lib/custom-url-memory.js";

describe("rememberCustomUrl", () => {
  it("stores a typed custom URL", () => {
    expect(rememberCustomUrl("https://pwpush.example.invalid", "")).toBe(
      "https://pwpush.example.invalid"
    );
  });

  it("trims whitespace from a typed URL", () => {
    expect(rememberCustomUrl("  https://pwpush.example.invalid  ", "")).toBe(
      "https://pwpush.example.invalid"
    );
  });

  it("keeps the previous value when the field is empty", () => {
    expect(rememberCustomUrl("", "https://pwpush.example.invalid")).toBe(
      "https://pwpush.example.invalid"
    );
  });

  it("keeps the previous value when the field is only whitespace", () => {
    expect(rememberCustomUrl("   ", "https://saved.example.invalid")).toBe(
      "https://saved.example.invalid"
    );
  });

  it("replaces the previous value with a newly typed URL", () => {
    expect(rememberCustomUrl("https://new.example.invalid", "https://old.example.invalid")).toBe(
      "https://new.example.invalid"
    );
  });

  it("resets to empty when hydrating without a saved custom URL", () => {
    expect(rememberCustomUrl("", "")).toBe("");
  });

  it("treats nullish current values as empty", () => {
    expect(rememberCustomUrl(null, "https://pwpush.example.invalid")).toBe(
      "https://pwpush.example.invalid"
    );
    expect(rememberCustomUrl(undefined, "")).toBe("");
  });
});
