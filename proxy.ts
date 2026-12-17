import { NextResponse, type NextRequest } from 'next/server';
import { contentSecurityPolicy } from './lib/csp';
// Every page gets a fresh script nonce. Next.js reads it from the request's CSP header and adds it to its own scripts;
// the layout reads x-nonce for the inline theme bootstrap.
export function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');
  const policy = contentSecurityPolicy(nonce, { dev: process.env.NODE_ENV === 'development' });
  const headers = new Headers(request.headers);
  headers.set('x-nonce', nonce); headers.set('Content-Security-Policy', policy);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set('Content-Security-Policy', policy);
  return response;
}
// API routes return JSON and static assets carry no inline scripts, so only rendered pages need the policy.
export const config = {
  matcher: [{ source: '/((?!api|_next/static|_next/image|favicon.ico|favicon.svg).*)', missing: [{ type: 'header', key: 'next-router-prefetch' }, { type: 'header', key: 'purpose', value: 'prefetch' }] }],
};
