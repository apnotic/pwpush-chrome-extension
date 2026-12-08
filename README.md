<div align="center">

[![Password Pusher](https://pwpush.fra1.cdn.digitaloceanspaces.com/branding/logos/horizontal-logo-small.png)](https://pwpush.com/)

**Create secure Password Pusher links from your browser in seconds.**

[![Try it free](https://img.shields.io/badge/Try_it_free-pwpush.com-0ea5e9?style=for-the-badge)](https://pwpush.com)
[![Chrome Web Store](https://img.shields.io/badge/Chrome_Web_Store-Install-4285F4?style=for-the-badge)](https://chromewebstore.google.com/detail/password-pusher/djdnbhbnimfpfmnocchfhjahinieaacg)
[![Documentation](https://img.shields.io/badge/Docs-docs.pwpush.com-64748b?style=for-the-badge)](https://docs.pwpush.com)

</div>

---

## What is this extension?

The **Password Pusher Chrome Extension** connects your browser to Password Pusher APIv2 instances so you can create expiring, self-destructing links without leaving the page you're on.

Use it with:

- `https://oss.pwpush.com` (open source edition, run by Apnotic. Free.)
- `https://eu.pwpush.com` (European Union. Free to use anonymously or with an account. Pro features available.)
- `https://us.pwpush.com` (United States. Free to use anonymously or with an account. Pro features available.)
- `https://au.pwpush.com` (Australia. Free to use anonymously or with an account. Pro features available.)
- any private/self-hosted `https://` Password Pusher instance

---

## Why use it?

| | |
|---|---|
| **⚡ Fast sharing workflow** | Push the current tab URL, right-click selected text or a link, or add highlighted text from the popup. |
| **🔒 Security-first defaults** | Password Pusher expiry controls, optional retrieval step, and optional passphrase support. |
| **🌍 Works across editions** | Connect to OSS, hosted Pro, or self-hosted instances with runtime host permissions. |
| **🧭 Instance-aware UX** | Automatically detects edition/version and surfaces API capability status in settings. |

---

## Features

### Create pushes and requests from browser context

- **Push text** typed into the popup. **Add selected text** copies the page selection only when you click it.
- **Right-click selected text** to prefill the popup (**Push selected text…**). Multi-line selections keep their line breaks. An optional Settings toggle can create the push immediately with saved expiry defaults and no passphrase, then copy the share URL.
- **Right-click a link** to prefill the popup with that URL (**Push this link…**). Link pushes always wait for confirmation in the popup.
- **Push Current URL** from the active tab.
- **Create secure requests** to ask others to securely send you sensitive information (Pro/Commercial instances only).
- **Advanced options** for expiry (days/views), retrieval step, and passphrase.
- **Tabbed interface** to switch between Push and Request creation modes.

### Request support (Pro/Commercial instances)

- **Pull-model security**: Request sensitive data from others instead of having them push it insecurely.
- **Automatic detection**: Extension detects Request capability via `/api/v2/version` endpoint.
- **Request options**: Name, message, note, expiry, passphrase protection, email notifications.
- **Response file attachments**: Allow recipients to upload files (when supported by instance tier).
- **Graceful degradation**: Request tab is disabled with clear explanation on OSS instances that don't support Requests.

### Connection and workspace awareness

- Detects instance metadata via `GET /api/v2/version`.
- Distinguishes OSS vs commercial editions.
- Probes API capabilities (Workspaces, Requests) and displays them in settings.
- Supports hosted Pro workspace selection when using an API token.

### Result handling

- Shows the latest generated share URL (for both Pushes and Requests).
- Authenticated accounts with a custom domain use the share URL returned by the API (`html_url`) when the URL token matches the created push.
- Successful Push actions copy the share URL to the clipboard and show **Copied to clipboard**. The Copy button remains as a manual fallback.
- Instant selected-text push copies the share URL through a short-lived offscreen document, then shows a brief toolbar badge on success.
- QR generation and PNG download from the popup.

### Interface

- **Dark mode** follows the system color scheme (`src/theme.css`).
- **Seven languages**: English, German, Spanish, French, Italian, Japanese, and Dutch (`en`, `de`, `es`, `fr`, `it`, `ja`, `nl`).

---

## Requirements

- Chrome 109 or later (needed for the offscreen API used to copy share URLs).
- Password Pusher OSS 2.5.0 or later, or a Pro instance.

---

## Quick Start

### 1) Install from the Chrome Web Store

Install [Password Pusher](https://chromewebstore.google.com/detail/password-pusher/djdnbhbnimfpfmnocchfhjahinieaacg) from the Chrome Web Store.

### 2) Load unpacked (development)

For local development, build first, then load the unpacked output:

1. Run `npm ci` and `npm run build`.
2. Open `chrome://extensions`.
3. Enable **Developer mode**.
4. Click **Load unpacked** and select `dist/chrome-extension/`.

### 3) Configure a server

1. Open extension **Settings**.
2. Choose a server on one of the two tabs:
   - **Hosted by Apnotic** (default): `oss.pwpush.com`, United States (`us.pwpush.com`), European Union (`eu.pwpush.com`), or Australia (`au.pwpush.com`).
   - **Self-Hosted**: enter an `https://` URL for your own instance (OSS 2.5.0+ or Pro).
3. Add an **API Bearer token (optional)** if you use one.
4. Click **Test connection** (this also loads workspaces on hosted Pro instances), then **Save configuration**.

### 4) Create a push or request

#### To create a Push:

1. Click the extension icon.
2. Stay on the **Push** tab (default).
3. Enter text, click **Add selected text** to copy a highlight from the page, or right-click selected text / a link and choose **Push selected text…** or **Push this link…**.
4. Set expiry options if needed, then click **Push**. Use **Push Current URL** to share the page address instead.
5. Copy/open the link or generate/download a QR PNG.

Right-click is confirm-first by default: the popup opens (or the toolbar badge asks you to click the icon) so you can review the payload and expiry options before creating a push. Enable **Push selected text immediately** in Settings only if you want selected text pushed with saved defaults and no passphrase. Right-clicking a link always confirms first.

#### To create a Request (Pro/Commercial instances only):

1. Click the extension icon.
2. Switch to the **Request** tab.
3. Enter a request name and message describing what you need.
4. Optionally add a note, set expiry, enable file attachments, or add notification emails.
5. Click **Create Request**.
6. Share the generated URL with the person you're requesting information from.

**Note**: The Request tab is automatically disabled on OSS instances that don't support Requests. Configure a Pro/Commercial instance to use this feature.

---

## Development

### Prerequisites

- Node.js 20
- The `zip` command-line tool (used when packaging)
- Install dependencies: `npm ci`

### Scripts

| Script | What it runs |
|---|---|
| `npm run build` | Copy `manifest.json`, `src/`, and `_locales/` into `dist/chrome-extension/`, then zip that directory |
| `npm run package` | Same as `build` |
| `npm run validate:manifest` | Check Manifest V3 basics and default locale messages |
| `npm test` | Unit tests (Vitest) |
| `npm run test:watch` | Vitest in watch mode |
| `npm run test:e2e` | Playwright tests |
| `npm run test:ci` | `validate:manifest` then `test` |

### Validate and test

```bash
npm run validate:manifest
npm test
```

### Run smoke E2E (Playwright)

Install Playwright's Chromium once, and again after Playwright upgrades:

```bash
npx playwright install chromium
```

Then:

```bash
npm run test:e2e
```

The smoke test launches headed Chromium, so a display is required. On Linux without a GUI:

```bash
xvfb-run -a npm run test:e2e
```

### Build

```bash
npm run package
```

Build outputs:

- Unpacked extension: `dist/chrome-extension/`
- Chrome Web Store zip: `dist/password-pusher-chrome-extension.zip`

Load unpacked from `dist/chrome-extension/` after building (`chrome://extensions` → **Developer mode** → **Load unpacked**).

### Project layout

- `src/background/` - service worker
- `src/popup/` - popup UI
- `src/options/` - Settings
- `src/offscreen/` - short-lived clipboard document
- `src/lib/` - shared libraries
- `tests/unit/` - Vitest
- `tests/e2e/` - Playwright
- `scripts/` - build, package, and validation

CI workflow: `.github/workflows/chrome-extension-tests.yml`

---

## Translations

Locale catalogs live in `_locales/<code>/messages.json`. A parity test (`tests/unit/locale-parity.test.mjs`) keeps non-English keys in sync with English. Non-English strings were machine-translated; native-speaker review is welcome via [issues](https://github.com/apnotic/pwpush-chrome-extension/issues) or pull requests.

---

## Security Notes

- Required extension permissions:
  - `storage` - persist extension configuration (server URL, optional API token, workspace, and non-sensitive defaults).
  - `activeTab` - read the active tab URL when you use the popup, and open created links. After a right-click menu action, temporarily access that tab for the context-menu flow.
  - `scripting` - when the popup opens, ask only whether the page has a selection. Read that text only when you click **Add selected text**.
  - `contextMenus` - add **Push selected text…** and **Push this link…** to the browser right-click menu.
  - `offscreen` - after **Push selected text immediately**, write the created share URL to the clipboard from a short-lived offscreen document, then close it. This permission has no Chrome install warning ([permissions list](https://developer.chrome.com/docs/extensions/reference/permissions-list)). `clipboardWrite` is not requested.
- Host permissions for `oss.pwpush.com`, `us.pwpush.com`, and `eu.pwpush.com` are declared in the manifest and granted at install.
- `au.pwpush.com` and self-hosted hosts are requested at runtime through the optional host permission (`https://*/*`), only after the user approves.
- Selected-text capture is on-demand only (no persistent all-pages content script). Right-click payloads are held briefly in session storage until the popup reads them or they expire; they are never written to local storage and are not logged.
- Created share URLs may be written to the system clipboard after a successful push. Clipboard contents are not stored by the extension and are not sent anywhere else.
- Push/Request payloads and selected text are not persisted by the extension.
- The popup does not keep a historical trail of past pushes/requests across sessions.
- Passphrases entered in advanced options are not stored as persistent settings.
- Remote executable code is not loaded.
- **Request security**: Email addresses entered for notifications are sent to the configured Password Pusher instance and are not stored locally by the extension.
- **Input sanitization**: All user inputs are trimmed and validated before being sent to the API.
- **Capability detection**: The extension detects instance capabilities via the official `/api/v2/version` endpoint and disables unsupported features gracefully.
- For Password Pusher platform encryption and security architecture, see [The Security & Encryption of Password Pusher](https://docs.pwpush.com/docs/security/).

---

## Documentation

- Product docs: [docs.pwpush.com](https://docs.pwpush.com)
- API v2 docs: [docs.pwpush.com/docs/api-v2](https://docs.pwpush.com/docs/api-v2/)
- Editions and feature migration: [docs.pwpush.com/docs/editions](https://docs.pwpush.com/docs/editions/)

---

## Credits

This extension uses the [Inter Variable font](https://rsms.me/inter/) by Rasmus Andersson, licensed under the [SIL Open Font License 1.1](src/fonts/OFL.txt). The font is redistributed in subset form (Latin + Latin-Extended) for optimal file size while supporting all localized versions of the extension.

---

## Open Source

This extension is licensed under the [Apache License 2.0](LICENSE). See the [changelog](CHANGELOG.md), [privacy policy](PRIVACY_POLICY.md), and [Issues](https://github.com/apnotic/pwpush-chrome-extension/issues).
