import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";
import {
  clearPasswordPusherConfirmationCache,
  createPush,
  getPushPreview,
  getVersionWithAuth,
  listWorkspaces,
  normalizeBaseUrl,
  requestJson
} from "../../src/lib/api-client.js";

function passwordPusherVersionResponse() {
  return {
    ok: true,
    status: 200,
    json: async () => ({
      edition: "commercial",
      api_version: "2.1",
      application_version: "1.0.0"
    })
  };
}

describe("normalizeBaseUrl", () => {
  it("returns the origin only", () => {
    expect(normalizeBaseUrl("https://example.com/path?foo=bar")).toBe("https://example.com");
  });

  it("rejects non-https URLs", () => {
    expect(() => normalizeBaseUrl("http://example.com")).toThrow("Only https:// URLs are supported.");
  });
});

describe("requestJson", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    clearPasswordPusherConfirmationCache();
    global.fetch = vi.fn();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it("sends auth header and workspace_id in query/body", async () => {
    global.fetch
      .mockResolvedValueOnce(passwordPusherVersionResponse())
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ok: true})
      });

    const result = await requestJson("/api/v2/pushes", {
      baseUrl: "https://example.com",
      token: "token-123",
      method: "POST",
      workspaceId: "acct_42",
      body: {
        push: {
          payload: "secret"
        }
      }
    });

    expect(result.ok).toBe(true);
    expect(global.fetch).toHaveBeenCalledTimes(2);

    const [versionUrl, versionOptions] = global.fetch.mock.calls[0];
    expect(String(versionUrl)).toContain("/api/v2/version");
    expect(versionOptions.headers.Authorization).toBeUndefined();

    const [requestUrl, requestOptions] = global.fetch.mock.calls[1];
    expect(String(requestUrl)).toContain("/api/v2/pushes");
    expect(String(requestUrl)).toContain("workspace_id=acct_42");
    expect(String(requestUrl)).not.toContain("account_id=");
    expect(requestOptions.headers.Authorization).toBe("Bearer token-123");
    expect(versionOptions.redirect).toBe("error");
    expect(requestOptions.redirect).toBe("error");
    expect(JSON.parse(requestOptions.body)).toEqual({
      push: {payload: "secret"},
      workspace_id: "acct_42"
    });
  });

  it("does not send the API token when version does not look like Password Pusher", async () => {
    global.fetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ok: true})
    });

    const result = await requestJson("/api/v2/pushes", {
      baseUrl: "https://example.com",
      token: "token-123",
      method: "POST",
      body: {
        push: {
          payload: "secret"
        }
      }
    });

    expect(result.ok).toBe(false);
    expect(result.errorType).toBe("untrusted_server");
    expect(result.errorMessage).toContain("API token was not sent");
    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(String(global.fetch.mock.calls[0][0])).toContain("/api/v2/version");
    expect(global.fetch.mock.calls[0][1].headers.Authorization).toBeUndefined();
  });

  it("omits workspace_id when no workspace is selected", async () => {
    global.fetch.mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => ({ok: true})
    });

    await requestJson("/api/v2/pushes", {
      baseUrl: "https://oss.example.com",
      method: "POST",
      body: {
        push: {
          payload: "secret"
        }
      }
    });

    const [requestUrl, requestOptions] = global.fetch.mock.calls[0];
    expect(String(requestUrl)).not.toContain("workspace_id");
    expect(String(requestUrl)).not.toContain("account_id");
    expect(JSON.parse(requestOptions.body)).toEqual({
      push: {payload: "secret"}
    });
  });

  it("returns timeout error when fetch aborts", async () => {
    global.fetch.mockRejectedValue({name: "AbortError"});

    const result = await requestJson("/api/v2/version", {
      baseUrl: "https://example.com",
      timeoutMs: 1
    });

    expect(result.ok).toBe(false);
    expect(result.errorType).toBe("timeout");
  });

  it("returns invalid_json for ok responses that cannot be parsed", async () => {
    global.fetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => {
        throw new Error("invalid json");
      }
    });

    const result = await requestJson("/api/v2/version", {
      baseUrl: "https://example.com"
    });

    expect(result.ok).toBe(false);
    expect(result.errorType).toBe("invalid_json");
  });

  it("maps 404 into a user-friendly API error", async () => {
    global.fetch.mockResolvedValue({
      ok: false,
      status: 404,
      json: async () => ({})
    });

    const result = await requestJson("/api/v2/version", {
      baseUrl: "https://example.com"
    });

    expect(result.ok).toBe(false);
    expect(result.errorType).toBe("http_error");
    expect(result.errorMessage).toContain("endpoint was not found");
  });

  it("returns a clean error when fetch refuses a redirect", async () => {
    global.fetch.mockRejectedValue(new TypeError("Failed to fetch: Redirect is not allowed for this request"));

    const result = await requestJson("/api/v2/pushes", {
      baseUrl: "https://example.com",
      token: "",
      method: "POST",
      body: {push: {payload: "secret"}}
    });

    expect(result.ok).toBe(false);
    expect(result.errorType).toBe("redirect_error");
    expect(result.errorMessage).toContain("redirected");
  });
});

describe("createPush", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    clearPasswordPusherConfirmationCache();
    global.fetch = vi.fn();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it("uses html_url directly when provided by API", async () => {
    global.fetch.mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => ({
        url_token: "abc123",
        html_url: "https://example.com/p/abc123"
      })
    });

    const result = await createPush("secret", {
      baseUrl: "https://example.com",
      instanceType: "oss"
    });

    expect(result.ok).toBe(true);
    expect(result.data.shareUrl).toBe("https://example.com/p/abc123");
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it("uses html_url from a custom domain even when the configured host differs", async () => {
    global.fetch.mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => ({
        url_token: "abc123",
        html_url: "https://custom.example.com/p/abc123/r",
        json_url: "https://custom.example.com/p/abc123/r.json"
      })
    });

    const result = await createPush("secret", {
      baseUrl: "https://eu.example.com",
      instanceType: "oss"
    });

    expect(result.ok).toBe(true);
    expect(result.data.shareUrl).toBe("https://custom.example.com/p/abc123/r");
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it("falls back to the configured host when html_url token does not match url_token", async () => {
    global.fetch
      .mockResolvedValueOnce({
        ok: true,
        status: 201,
        json: async () => ({
          url_token: "abc123",
          html_url: "https://custom.example.com/p/other-token"
        })
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 404,
        json: async () => ({})
      });

    const result = await createPush("secret", {
      baseUrl: "https://eu.example.com",
      instanceType: "oss"
    });

    expect(result.ok).toBe(true);
    expect(result.data.shareUrl).toBe("https://eu.example.com/p/abc123");
    expect(global.fetch).toHaveBeenCalledTimes(2);
  });

  it("falls back to preview lookup when html_url is missing", async () => {
    global.fetch
      .mockResolvedValueOnce({
        ok: true,
        status: 201,
        json: async () => ({
          url_token: "abc123"
        })
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          url: "https://example.com/p/abc123"
        })
      });

    const result = await createPush("secret", {
      baseUrl: "https://example.com",
      instanceType: "oss"
    });

    expect(result.ok).toBe(true);
    expect(result.data.shareUrl).toBe("https://example.com/p/abc123");
    expect(global.fetch).toHaveBeenCalledTimes(2);
  });

  it("falls back to the configured host plus token when html_url and preview are missing", async () => {
    global.fetch
      .mockResolvedValueOnce({
        ok: true,
        status: 201,
        json: async () => ({
          url_token: "abc123"
        })
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 404,
        json: async () => ({})
      });

    const result = await createPush("secret", {
      baseUrl: "https://eu.example.com",
      instanceType: "oss"
    });

    expect(result.ok).toBe(true);
    expect(result.data.shareUrl).toBe("https://eu.example.com/p/abc123");
    expect(global.fetch).toHaveBeenCalledTimes(2);
  });

  it("returns invalid_response if no share URL can be resolved", async () => {
    global.fetch.mockResolvedValueOnce({
      ok: true,
      status: 201,
      json: async () => ({})
    });

    const result = await createPush("secret", {
      baseUrl: "https://example.com",
      instanceType: "oss"
    });

    expect(result.ok).toBe(false);
    expect(result.errorType).toBe("invalid_response");
  });
});

describe("getPushPreview", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    clearPasswordPusherConfirmationCache();
    global.fetch = vi.fn();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it("returns invalid_request when token is missing", async () => {
    const result = await getPushPreview("", {
      baseUrl: "https://example.com"
    });

    expect(result.ok).toBe(false);
    expect(result.errorType).toBe("invalid_request");
  });

  it("maps preview url field to shareUrl", async () => {
    global.fetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        url: "https://example.com/p/abc123"
      })
    });

    const result = await getPushPreview("abc123", {
      baseUrl: "https://example.com"
    });

    expect(result.ok).toBe(true);
    expect(result.data.shareUrl).toBe("https://example.com/p/abc123");
  });
});

describe("listWorkspaces", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    clearPasswordPusherConfirmationCache();
    global.fetch = vi.fn();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it("requires an API token", async () => {
    const result = await listWorkspaces({
      baseUrl: "https://example.com",
      token: ""
    });

    expect(result.ok).toBe(false);
    expect(result.errorType).toBe("missing_token");
  });

  it("loads Pro workspaces from /api/v2/workspaces and normalizes names", async () => {
    global.fetch
      .mockResolvedValueOnce(passwordPusherVersionResponse())
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ([
          {id: "acct_1", name: "Primary"},
          {id: "acct_2"},
          {name: "No ID"}
        ])
      });

    const result = await listWorkspaces({
      baseUrl: "https://example.com",
      token: "token-123"
    });

    expect(result.ok).toBe(true);
    const [versionUrl, versionOptions] = global.fetch.mock.calls[0];
    expect(String(versionUrl)).toContain("/api/v2/version");
    expect(versionOptions.headers.Authorization).toBeUndefined();
    const [requestUrl, requestOptions] = global.fetch.mock.calls[1];
    expect(String(requestUrl)).toContain("/api/v2/workspaces");
    expect(requestOptions.headers.Authorization).toBe("Bearer token-123");
    expect(String(requestUrl)).not.toContain("/api/v2/accounts");
    expect(result.data.workspaces).toEqual([
      {id: "acct_1", name: "Primary"},
      {id: "acct_2", name: "Workspace acct_2"}
    ]);
  });
});

describe("getVersionWithAuth", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    global.fetch = vi.fn();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it("sends the bearer token and workspace_id query", async () => {
    global.fetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        edition: "commercial",
        subscription: {workspace_id: 456, workspace_name: "Acme", subscribed: true, plan_name: "Pro"}
      })
    });

    const result = await getVersionWithAuth({
      baseUrl: "https://eu.pwpush.com",
      token: "dummy-token",
      workspaceId: "456"
    });

    expect(result.ok).toBe(true);
    expect(result.data.subscription.workspace_name).toBe("Acme");
    const [url, options] = global.fetch.mock.calls[0];
    expect(String(url)).toContain("/api/v2/version");
    expect(String(url)).toContain("workspace_id=456");
    expect(options.headers.Authorization).toBe("Bearer dummy-token");
    expect(options.redirect).toBe("error");
  });

  it("returns a clean error when an authenticated version request is redirected", async () => {
    global.fetch.mockRejectedValue(new TypeError("Failed to fetch: Redirect is not allowed"));

    const result = await getVersionWithAuth({
      baseUrl: "https://eu.pwpush.com",
      token: "dummy-token"
    });

    expect(result.ok).toBe(false);
    expect(result.errorType).toBe("redirect_error");
    expect(result.needsRetryWithoutWorkspace).toBe(false);
  });

  it("marks a 401 that included workspace_id for one retry", async () => {
    global.fetch.mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({error: "unauthorized"})
    });

    const withWorkspace = await getVersionWithAuth({
      baseUrl: "https://eu.pwpush.com",
      token: "dummy-token",
      workspaceId: "999"
    });
    const withoutWorkspace = await getVersionWithAuth({
      baseUrl: "https://eu.pwpush.com",
      token: "dummy-token"
    });

    expect(withWorkspace.needsRetryWithoutWorkspace).toBe(true);
    expect(withoutWorkspace.needsRetryWithoutWorkspace).toBe(false);
  });

  it("omits the Authorization header when no token is set", async () => {
    global.fetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({edition: "oss"})
    });

    await getVersionWithAuth({baseUrl: "https://oss.pwpush.com", token: ""});

    expect(global.fetch.mock.calls[0][1].headers.Authorization).toBeUndefined();
    expect(String(global.fetch.mock.calls[0][0])).not.toContain("workspace_id");
  });
});
