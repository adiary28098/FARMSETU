function isLoopback(url: URL) {
  const hostname = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1";
}

function vercelOrigin() {
  const host = process.env.VERCEL_ENV === "production"
    ? process.env.VERCEL_PROJECT_PRODUCTION_URL ?? process.env.VERCEL_URL
    : process.env.VERCEL === "1" ? process.env.VERCEL_URL : undefined;
  return host ? `https://${host}` : undefined;
}

export function authRedirectUrl(request: Request, path: string) {
  const deploymentOrigin = vercelOrigin();
  if (deploymentOrigin) return new URL(path, deploymentOrigin).toString();

  const explicitOrigin = process.env.AUTH_EMAIL_REDIRECT_URL?.trim() || undefined;
  const configuredOrigin = explicitOrigin || process.env.NEXT_PUBLIC_APP_URL?.trim() || undefined;
  const requestOrigin = new URL(request.url);
  let base = configuredOrigin ?? requestOrigin.origin;

  if (explicitOrigin) {
    const explicitUrl = new URL(explicitOrigin);
    if (!["http:", "https:"].includes(explicitUrl.protocol)) {
      throw new Error("AUTH_EMAIL_REDIRECT_URL must use HTTP or HTTPS");
    }
    base = explicitUrl.origin;
  } else if (
    process.env.NODE_ENV !== "production"
    && configuredOrigin
    && isLoopback(new URL(configuredOrigin))
    && !isLoopback(requestOrigin)
  ) {
    base = requestOrigin.origin;
  }

  return new URL(path, base).toString();
}
