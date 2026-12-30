const REDIRECT_BASE = new URL("https://brewtracker.invalid");

function hasControlCharacters(value: string): boolean {
  return Array.from(value).some((character) => {
    const code = character.charCodeAt(0);

    return code < 32 || code === 127;
  });
}

export function safeInternalRedirect(
  value: unknown,
  fallback: "/" | "/dashboard" = "/dashboard",
): string {
  if (
    typeof value !== "string" ||
    value !== value.trim() ||
    !value.startsWith("/") ||
    value.startsWith("//") ||
    value.includes("\\") ||
    hasControlCharacters(value)
  ) {
    return fallback;
  }

  try {
    const url = new URL(value, REDIRECT_BASE);
    const pathname = url.pathname;

    if (
      url.origin !== REDIRECT_BASE.origin ||
      pathname.startsWith("//") ||
      /%(?:2f|5c|25)/i.test(pathname) ||
      hasControlCharacters(decodeURIComponent(pathname))
    ) {
      return fallback;
    }

    return pathname + url.search + url.hash;
  } catch {
    return fallback;
  }
}