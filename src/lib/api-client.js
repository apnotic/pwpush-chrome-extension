import {t} from "./i18n.js";
import {sanitizeShareUrl} from "../popup/qr-utils.js";

const VERSION_PATH = "/api/v2/version";
const versionConfirmations = new Map();

export function looksLikePasswordPusher(payload) {
  if (!payload || typeof payload !== "object") {
    return false;
  }

  const edition = String(payload.edition || "").toLowerCase();
  const apiVersion = String(payload.api_version || "").trim();
  const applicationVersion = String(payload.application_version || "").trim();
  return (edition === "oss" || edition === "commercial") && Boolean(apiVersion) && Boolean(applicationVersion);
}

export function clearPasswordPusherConfirmationCache() {
  versionConfirmations.clear();
}

export function normalizeBaseUrl(rawValue) {
  if (!rawValue || typeof rawValue !== "string") {
    throw new Error(t("apiErrorServerUrlRequired", [], "A server URL is required."));
  }

  let parsed;
  try {
    parsed = new URL(rawValue.trim());
  } catch (error) {
    throw new Error(t("apiErrorEnterValidUrl", [], "Enter a valid URL, including https://."));
  }

  if (parsed.protocol !== "https:") {
    throw new Error(t("apiErrorOnlyHttps", [], "Only https:// URLs are supported."));
  }

  return parsed.origin;
}

export async function requestJson(pathname, options = {}) {
  const {
    baseUrl,
    token = "",
    method = "GET",
    body,
    workspaceId = "",
    timeoutMs = 8000
  } = options;

  const normalizedBaseUrl = normalizeBaseUrl(baseUrl);
  if (token && String(token).trim() && pathname !== VERSION_PATH) {
    const confirmation = await confirmPasswordPusher(normalizedBaseUrl);
    if (!confirmation.ok) {
      return {
        ok: false,
        status: confirmation.status || 0,
        data: null,
        errorType: confirmation.errorType || "untrusted_server",
        errorMessage: confirmation.errorMessage
      };
    }
  }

  const requestUrl = new URL(pathname, `${normalizedBaseUrl}/`);
  const normalizedWorkspaceId = normalizeWorkspaceId(workspaceId);
  if (normalizedWorkspaceId) {
    requestUrl.searchParams.set("workspace_id", normalizedWorkspaceId);
  }

  const controller = new AbortController();
  const timeoutHandle = setTimeout(() => controller.abort(), timeoutMs);
  const headers = {
    Accept: "application/json"
  };

  if (token && pathname !== VERSION_PATH) {
    headers.Authorization = `Bearer ${token}`;
  }

  if (body) {
    headers["Content-Type"] = "application/json";
  }

  try {
    const response = await fetch(requestUrl, {
      method,
      headers,
      body: body ? JSON.stringify(appendWorkspaceIdToBody(body, normalizedWorkspaceId)) : undefined,
      signal: controller.signal,
      redirect: "error"
    });

    let data = null;
    let parseError = null;
    try {
      data = await response.json();
    } catch (error) {
      parseError = error;
    }

    if (!response.ok) {
      return {
        ok: false,
        status: response.status,
        data,
        errorType: "http_error",
        errorMessage: parseApiError(response.status, data)
      };
    }

    if (parseError) {
      return {
        ok: false,
        status: response.status,
        data: null,
        errorType: "invalid_json",
        errorMessage: t("apiErrorInvalidJson", [], "The server response was not valid JSON.")
      };
    }

    return {
      ok: true,
      status: response.status,
      data
    };
  } catch (error) {
    return failedRequestFromFetch(error);
  } finally {
    clearTimeout(timeoutHandle);
  }
}

export async function requestMultipart(pathname, options = {}) {
  const {
    baseUrl,
    token = "",
    formData,
    workspaceId = "",
    timeoutMs = 30000
  } = options;

  const normalizedBaseUrl = normalizeBaseUrl(baseUrl);
  if (token && String(token).trim()) {
    const confirmation = await confirmPasswordPusher(normalizedBaseUrl);
    if (!confirmation.ok) {
      return {
        ok: false,
        status: confirmation.status || 0,
        data: null,
        errorType: confirmation.errorType || "untrusted_server",
        errorMessage: confirmation.errorMessage
      };
    }
  }

  const requestUrl = new URL(pathname, `${normalizedBaseUrl}/`);
  const normalizedWorkspaceId = normalizeWorkspaceId(workspaceId);
  if (normalizedWorkspaceId) {
    requestUrl.searchParams.set("workspace_id", normalizedWorkspaceId);
    formData.append("workspace_id", normalizedWorkspaceId);
  }

  const controller = new AbortController();
  const timeoutHandle = setTimeout(() => controller.abort(), timeoutMs);
  const headers = {
    Accept: "application/json"
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  try {
    const response = await fetch(requestUrl, {
      method: "POST",
      headers,
      body: formData,
      signal: controller.signal,
      redirect: "error"
    });

    let data = null;
    let parseError = null;
    try {
      data = await response.json();
    } catch (error) {
      parseError = error;
    }

    if (!response.ok) {
      return {
        ok: false,
        status: response.status,
        data,
        errorType: "http_error",
        errorMessage: parseApiError(response.status, data)
      };
    }

    if (parseError) {
      return {
        ok: false,
        status: response.status,
        data: null,
        errorType: "invalid_json",
        errorMessage: t("apiErrorInvalidJson", [], "The server response was not valid JSON.")
      };
    }

    return {
      ok: true,
      status: response.status,
      data
    };
  } catch (error) {
    return failedRequestFromFetch(error);
  } finally {
    clearTimeout(timeoutHandle);
  }
}

export async function createPush(payload, options = {}) {
  const {
    baseUrl,
    token = "",
    workspaceId = "",
    instanceType = "unknown",
    expireAfterDays = 7,
    expireAfterViews = 5,
    retrievalStep = true,
    passphrase = "",
    name = "",
    note = "",
    files = []
  } = options;

  const pushPayload = buildPushPayload(payload, {
    instanceType,
    expireAfterDays,
    expireAfterViews,
    retrievalStep,
    passphrase,
    name,
    note
  });

  let createResult;

  if (files && files.length > 0) {
    const formData = new FormData();
    Object.keys(pushPayload).forEach((key) => {
      formData.append(`push[${key}]`, pushPayload[key]);
    });
    files.forEach((file) => {
      formData.append("push[files][]", file);
    });

    createResult = await requestMultipart("/api/v2/pushes", {
      baseUrl,
      token,
      workspaceId,
      formData
    });
  } else {
    createResult = await requestJson("/api/v2/pushes", {
      baseUrl,
      token,
      workspaceId,
      method: "POST",
      body: {
        push: pushPayload
      }
    });
  }

  if (!createResult.ok) {
    return createResult;
  }

  const createData = createResult.data || {};
  const urlToken = createData.url_token || "";
  const shareUrl = readHtmlUrl(createData) || await resolvePreviewUrl({
    baseUrl,
    token,
    workspaceId,
    urlToken
  }) || buildShareUrlFromToken(baseUrl, urlToken);

  if (!shareUrl) {
    return {
      ok: false,
      status: createResult.status,
      data: createData,
      errorType: "invalid_response",
      errorMessage: t("apiErrorPushNoShareUrl", [], "Push created but no share URL was returned.")
    };
  }

  return {
    ok: true,
    status: createResult.status,
    data: {
      ...createData,
      urlToken,
      shareUrl
    }
  };
}

export async function getPushPreview(urlToken, options = {}) {
  const {baseUrl, token = "", workspaceId = ""} = options;

  if (!urlToken) {
    return {
      ok: false,
      status: 0,
      data: null,
      errorType: "invalid_request",
      errorMessage: t("apiErrorMissingPushToken", [], "Missing push token for preview lookup.")
    };
  }

  const tokenPath = encodeURIComponent(urlToken);
  const result = await requestJson(`/api/v2/pushes/${tokenPath}/preview`, {
    baseUrl,
    token,
    workspaceId
  });

  if (!result.ok) {
    return result;
  }

  return {
    ok: true,
    status: result.status,
    data: {
      ...result.data,
      shareUrl: (result.data || {}).url || ""
    }
  };
}

export async function createRequest(payload, options = {}) {
  const {
    baseUrl,
    token = "",
    workspaceId = "",
    instanceType = "unknown",
    name = "",
    note = "",
    closeAfterDuration = 12,
    retrievalStep = true,
    passphrase = "",
    notifyEmailsTo = "",
    authenticatedRecipients = false,
    notifyRecipients = false,
    includeRequestor = false,
    responseFileAttachments = false,
    files = []
  } = options;

  const requestPayload = buildRequestPayload(payload, {
    instanceType,
    name,
    note,
    closeAfterDuration,
    retrievalStep,
    passphrase,
    notifyEmailsTo,
    authenticatedRecipients,
    notifyRecipients,
    includeRequestor,
    responseFileAttachments
  });

  let createResult;

  if (files && files.length > 0) {
    const formData = new FormData();
    Object.keys(requestPayload).forEach((key) => {
      formData.append(`request[${key}]`, requestPayload[key]);
    });
    files.forEach((file) => {
      formData.append("request[files][]", file);
    });

    createResult = await requestMultipart("/api/v2/requests", {
      baseUrl,
      token,
      workspaceId,
      formData
    });
  } else {
    createResult = await requestJson("/api/v2/requests", {
      baseUrl,
      token,
      workspaceId,
      method: "POST",
      body: {
        request: requestPayload
      }
    });
  }

  if (!createResult.ok) {
    return createResult;
  }

  const createData = createResult.data || {};
  const urlToken = createData.url_token || "";
  const shareUrl = readHtmlUrl(createData) || await resolveRequestPreviewUrl({
    baseUrl,
    token,
    workspaceId,
    urlToken
  }) || buildShareUrlFromToken(baseUrl, urlToken);

  if (!shareUrl) {
    return {
      ok: false,
      status: createResult.status,
      data: createData,
      errorType: "invalid_response",
      errorMessage: t("apiErrorRequestNoShareUrl", [], "Request created but no share URL was returned.")
    };
  }

  return {
    ok: true,
    status: createResult.status,
    data: {
      ...createData,
      urlToken,
      shareUrl
    }
  };
}

export async function getRequestPreview(urlToken, options = {}) {
  const {baseUrl, token = "", workspaceId = ""} = options;

  if (!urlToken) {
    return {
      ok: false,
      status: 0,
      data: null,
      errorType: "invalid_request",
      errorMessage: t("apiErrorMissingRequestToken", [], "Missing request token for preview lookup.")
    };
  }

  const tokenPath = encodeURIComponent(urlToken);
  const result = await requestJson(`/api/v2/requests/${tokenPath}/preview`, {
    baseUrl,
    token,
    workspaceId
  });

  if (!result.ok) {
    return result;
  }

  return {
    ok: true,
    status: result.status,
    data: {
      ...result.data,
      shareUrl: (result.data || {}).url || ""
    }
  };
}

export async function listWorkspaces(options = {}) {
  const {baseUrl, token = ""} = options;

  if (!token || !token.trim()) {
    return {
      ok: false,
      status: 0,
      data: null,
      errorType: "missing_token",
      errorMessage: t("optionsWorkspaceHelpAddToken", [], "Add an API token to load available workspaces.")
    };
  }

  const result = await requestJson("/api/v2/workspaces", {
    baseUrl,
    token
  });

  if (!result.ok) {
    return result;
  }

  const rawWorkspaces = Array.isArray(result.data) ? result.data : [];
  const workspaces = rawWorkspaces
    .filter((workspace) => workspace && workspace.id)
    .map((workspace) => ({
      id: String(workspace.id),
      name: String(workspace.name || `Workspace ${workspace.id}`)
    }));

  return {
    ok: true,
    status: result.status,
    data: {
      workspaces
    }
  };
}

function buildPushPayload(payload, options = {}) {
  const {
    instanceType = "unknown",
    expireAfterDays = 7,
    expireAfterViews = 5,
    retrievalStep = true,
    passphrase = "",
    name = "",
    note = ""
  } = options;

  const sanitizedPayload = String(payload || "").trim();
  const push = {
    payload: sanitizedPayload,
    expire_after_views: clampToRange(expireAfterViews, 1, 100),
    retrieval_step: Boolean(retrievalStep)
  };

  if (passphrase) {
    push.passphrase = passphrase;
  }

  if (name) {
    push.name = String(name).trim();
  }

  if (note) {
    push.note = String(note).trim();
  }

  if (instanceType === "pro") {
    push.expire_after_duration = mapDaysToDurationEnum(expireAfterDays);
  } else {
    push.expire_after_days = clampToRange(expireAfterDays, 1, 90);
  }

  return push;
}

function buildRequestPayload(payload, options = {}) {
  const {
    instanceType = "unknown",
    name = "",
    note = "",
    closeAfterDuration = 12,
    retrievalStep = true,
    passphrase = "",
    notifyEmailsTo = "",
    authenticatedRecipients = false,
    notifyRecipients = false,
    includeRequestor = false,
    responseFileAttachments = false
  } = options;

  const sanitizedPayload = String(payload || "").trim();
  const sanitizedName = String(name || "").trim();
  const sanitizedNote = String(note || "").trim();
  const sanitizedEmails = String(notifyEmailsTo || "").trim();

  const request = {
    request: sanitizedPayload,
    retrieval_step: Boolean(retrievalStep),
    authenticated_recipients: Boolean(authenticatedRecipients),
    notify_recipients: Boolean(notifyRecipients),
    include_requestor: Boolean(includeRequestor),
    response_file_attachments: Boolean(responseFileAttachments)
  };

  if (sanitizedName) {
    request.name = sanitizedName;
  }

  if (sanitizedNote) {
    request.note = sanitizedNote;
  }

  if (passphrase) {
    request.passphrase = passphrase;
  }

  if (sanitizedEmails) {
    request.notify_emails_to = sanitizedEmails;
  }

  if (instanceType === "pro") {
    request.close_after_duration = clampToRange(closeAfterDuration, 6, 17);
  } else {
    request.close_after_duration = clampToRange(closeAfterDuration, 6, 17);
  }

  return request;
}

function readHtmlUrl(createData) {
  if (!createData || typeof createData.html_url !== "string") {
    return "";
  }

  const htmlUrl = createData.html_url.trim();
  const urlToken = String(createData.url_token || "").trim();
  if (!htmlUrl || !urlToken) {
    return "";
  }

  try {
    return sanitizeShareUrl(htmlUrl, "", urlToken);
  } catch (_error) {
    return "";
  }
}

function buildShareUrlFromToken(baseUrl, urlToken) {
  const token = String(urlToken || "").trim();
  if (!token) {
    return "";
  }

  try {
    const trusted = new URL(`${normalizeBaseUrl(baseUrl)}/`);
    trusted.pathname = `/p/${encodeURIComponent(token)}`;
    trusted.search = "";
    trusted.hash = "";
    return trusted.toString();
  } catch (_error) {
    return "";
  }
}

async function resolvePreviewUrl({baseUrl, token, workspaceId, urlToken}) {
  if (!urlToken) {
    return "";
  }

  const previewResult = await getPushPreview(urlToken, {baseUrl, token, workspaceId});
  if (!previewResult.ok) {
    return "";
  }

  return (previewResult.data || {}).shareUrl || "";
}

async function resolveRequestPreviewUrl({baseUrl, token, workspaceId, urlToken}) {
  if (!urlToken) {
    return "";
  }

  const previewResult = await getRequestPreview(urlToken, {baseUrl, token, workspaceId});
  if (!previewResult.ok) {
    return "";
  }

  return (previewResult.data || {}).shareUrl || "";
}

export async function confirmPasswordPusher(baseUrl) {
  const origin = normalizeBaseUrl(baseUrl);
  if (versionConfirmations.has(origin)) {
    return versionConfirmations.get(origin);
  }

  const versionResult = await requestJson(VERSION_PATH, {
    baseUrl: origin,
    token: ""
  });

  let confirmation;
  if (!versionResult.ok) {
    confirmation = {
      ok: false,
      status: versionResult.status,
      version: null,
      errorType: versionResult.errorType,
      errorMessage: versionResult.errorMessage
    };
  } else if (!looksLikePasswordPusher(versionResult.data)) {
    confirmation = {
      ok: false,
      status: versionResult.status,
      version: versionResult.data,
      errorType: "untrusted_server",
      errorMessage: t(
        "apiErrorNotPasswordPusher",
        [],
        "This server did not identify itself as Password Pusher. The API token was not sent."
      )
    };
  } else {
    confirmation = {
      ok: true,
      status: versionResult.status,
      version: versionResult.data,
      errorType: null,
      errorMessage: ""
    };
  }

  if (versionResult.errorType !== "timeout" && versionResult.errorType !== "network_error") {
    versionConfirmations.set(origin, confirmation);
  }

  return confirmation;
}

export async function getVersionWithAuth(options = {}) {
  const {baseUrl, token = "", workspaceId = ""} = options;
  const origin = normalizeBaseUrl(baseUrl);

  const headers = {
    Accept: "application/json"
  };

  if (token && token.trim()) {
    headers.Authorization = `Bearer ${token}`;
  }

  const requestUrl = new URL(VERSION_PATH, `${origin}/`);
  const normalizedWorkspaceId = normalizeWorkspaceId(workspaceId);
  if (normalizedWorkspaceId) {
    requestUrl.searchParams.set("workspace_id", normalizedWorkspaceId);
  }

  try {
    const response = await fetch(requestUrl, {
      method: "GET",
      headers,
      signal: AbortSignal.timeout(8000),
      redirect: "error"
    });

    let data = null;
    try {
      data = await response.json();
    } catch (_error) {
      // Ignore parse errors
    }

    if (!response.ok) {
      return {
        ok: false,
        status: response.status,
        data,
        needsRetryWithoutWorkspace: response.status === 401 && Boolean(normalizedWorkspaceId)
      };
    }

    return {
      ok: true,
      status: response.status,
      data,
      needsRetryWithoutWorkspace: false
    };
  } catch (error) {
    const failed = failedRequestFromFetch(error);
    return {
      ...failed,
      needsRetryWithoutWorkspace: false
    };
  }
}

function failedRequestFromFetch(error) {
  if (error?.name === "AbortError") {
    return {
      ok: false,
      status: 0,
      data: null,
      errorType: "timeout",
      errorMessage: t("apiErrorTimeout", [], "Request timed out. Please try again.")
    };
  }

  if (isRedirectBlockedError(error)) {
    return {
      ok: false,
      status: 0,
      data: null,
      errorType: "redirect_error",
      errorMessage: t(
        "apiErrorRedirect",
        [],
        "The server redirected this request. Nothing was sent."
      )
    };
  }

  return {
    ok: false,
    status: 0,
    data: null,
    errorType: "network_error",
    errorMessage: t("apiErrorNetwork", [], "Unable to reach this server. Check URL, network, or CORS settings.")
  };
}

function isRedirectBlockedError(error) {
  return /redirect/i.test(String(error?.message || ""));
}

function normalizeWorkspaceId(workspaceId) {
  if (!workspaceId || !workspaceId.toString().trim()) {
    return "";
  }

  return workspaceId.toString().trim();
}

function appendWorkspaceIdToBody(body, workspaceId) {
  if (!body || typeof body !== "object" || !workspaceId) {
    return body;
  }

  return {
    ...body,
    workspace_id: workspaceId
  };
}

function mapDaysToDurationEnum(daysValue) {
  const days = clampToRange(daysValue, 1, 90);
  if (days === 1) return 6;
  if (days === 2) return 7;
  if (days === 3) return 8;
  if (days === 4) return 9;
  if (days === 5) return 10;
  if (days === 6) return 11;
  if (days === 7) return 12;
  if (days <= 14) return 13;
  if (days <= 21) return 14;
  if (days <= 30) return 15;
  if (days <= 60) return 16;
  return 17;
}

function clampToRange(value, min, max) {
  const numeric = Number.parseInt(value, 10);
  if (Number.isNaN(numeric)) {
    return min;
  }

  return Math.min(max, Math.max(min, numeric));
}

function parseApiError(status, data) {
  if (data && typeof data === "object") {
    if (typeof data.error === "string" && data.error.trim()) {
      return data.error;
    }

    if (typeof data.message === "string" && data.message.trim()) {
      return data.message;
    }
  }

  switch (status) {
    case 401:
      return t("apiErrorAuthRequired", [], "Authentication is required for this request.");
    case 403:
      return t("apiErrorAccessForbidden", [], "Access is forbidden for this request.");
    case 404:
      return t("apiErrorEndpointNotFound", [], "This endpoint was not found on the selected server. You may need to upgrade your instance to the latest version.");
    default:
      return t("apiErrorRequestFailedStatus", [String(status)], `Request failed with status ${status}.`);
  }
}
