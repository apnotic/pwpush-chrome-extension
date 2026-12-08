/**
 * Remember the last non-empty custom server URL while the Hosted tab is shown.
 * The Settings field is cleared for Hosted presets; this value is restored on Self-Hosted.
 */
export function rememberCustomUrl(currentValue, lastCustomUrl = "") {
  const current = String(currentValue ?? "").trim();
  if (current) {
    return current;
  }

  return String(lastCustomUrl ?? "").trim();
}
