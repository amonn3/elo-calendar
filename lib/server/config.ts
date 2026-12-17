import { DEFAULT_LOCALE, requestLocale } from '../i18n.ts';
import { translateServerMessage } from '../messages/server.ts';
export class AppError extends Error {
  status: number;
  constructor(message: string, status = 400) { super(message); this.status = status; }
}
export function appOrigin() {
  const raw = process.env.APP_URL || (process.env.NODE_ENV === 'production' ? '' : 'http://127.0.0.1:5173');
  if (!raw) throw new AppError('O endereço do app ainda não foi configurado no servidor.', 503);
  return new URL(raw).origin;
}
export function assertSameOrigin(request: Request) {
  const origin = request.headers.get('origin');
  const allowed = new Set([appOrigin()]);
  if (process.env.NODE_ENV !== 'production') { allowed.add('http://localhost:5173'); allowed.add('http://127.0.0.1:5173'); }
  if (!origin || !allowed.has(origin)) throw new AppError('Origem da solicitação inválida.', 403);
}
export function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
}
// The request picks the language of the error message: the saved elo-locale cookie, otherwise English.
export function failure(error: unknown, request?: Request) {
  const locale = request ? requestLocale(request) : DEFAULT_LOCALE;
  if (error instanceof AppError) return json({ error: translateServerMessage(error.message, locale) }, error.status);
  // Do not log database URLs, OAuth responses, passwords, or provider tokens.
  console.error('elo_request_failed', error instanceof Error ? error.name : 'UnknownError');
  return json({ error: translateServerMessage('Não foi possível concluir. Tente novamente em instantes.', locale) }, 500);
}
// Reads the body as a stream and stops at the byte limit, so a body without (or lying about) its size is never buffered whole.
async function readText(request: Request, limit: number) {
  const reader = request.body?.getReader(); if (!reader) return '';
  const chunks: Uint8Array[] = []; let size = 0;
  for (;;) {
    const { done, value } = await reader.read(); if (done) break;
    size += value.byteLength;
    if (size > limit) { await reader.cancel(); throw new AppError('Solicitação muito grande.', 413); }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size); let offset = 0; for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return new TextDecoder().decode(bytes);
}
export async function body(request: Request, limit = 16_384): Promise<Record<string, unknown>> {
  if (!request.headers.get('content-type')?.includes('application/json')) throw new AppError('Envie os dados como JSON.', 415);
  // A declared size above the limit is refused before anything is read.
  const declared = Number(request.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > limit) throw new AppError('Solicitação muito grande.', 413);
  const text = await readText(request, limit);
  try { const value = JSON.parse(text); if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(); return value; }
  catch { throw new AppError('Dados inválidos.'); }
}
