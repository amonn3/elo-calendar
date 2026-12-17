// Content-Security-Policy for rendered pages. Scripts run only with the request's nonce ('strict-dynamic' lets those
// scripts load Next.js chunks), so an injected <script> or inline handler is refused even if some markup slips through.
// Styles stay inline-friendly because React style attributes and the Google Fonts stylesheet need it.
export function contentSecurityPolicy(nonce: string, { dev = false } = {}) {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    "img-src 'self' data: blob:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    // Upgrading would break the plain-http local dev server.
    ...(dev ? [] : ['upgrade-insecure-requests']),
  ].join('; ');
}
