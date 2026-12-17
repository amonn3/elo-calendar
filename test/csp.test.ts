import { test } from 'node:test';
import assert from 'node:assert/strict';
import { contentSecurityPolicy } from '../lib/csp.ts';
test('pages only run scripts that carry the request nonce', () => {
  const policy = contentSecurityPolicy('abc123');
  assert.match(policy, /script-src 'self' 'nonce-abc123' 'strict-dynamic'(;|$)/);
  assert.doesNotMatch(policy, /unsafe-eval/); assert.doesNotMatch(policy, /script-src[^;]*unsafe-inline/);
  assert.match(policy, /object-src 'none'/); assert.match(policy, /frame-ancestors 'none'/); assert.match(policy, /upgrade-insecure-requests/);
});
test('development allows eval for React debugging and keeps plain http working', () => {
  const policy = contentSecurityPolicy('n', { dev: true });
  assert.match(policy, /'unsafe-eval'/); assert.doesNotMatch(policy, /upgrade-insecure-requests/);
});
