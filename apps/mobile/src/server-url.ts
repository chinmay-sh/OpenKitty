/** Adds the scheme people usually leave off: http for local addresses, https for the rest. */
export function normalizeServerUrl(url: string) {
  const trimmed = url.trim().replace(/\/+$/, "");
  if (!trimmed || /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)) return trimmed;
  const local = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[?::1)/i.test(
    trimmed,
  );
  return `${local ? "http" : "https"}://${trimmed}`;
}
