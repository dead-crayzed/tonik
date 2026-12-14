import type { IncomingMessage, ServerResponse } from 'node:http';
import { z } from 'zod';
import { RequestError } from '../catalog/query.ts';
import type { User } from '../../../packages/contracts/index.ts';
import type { Database } from '../db/application.ts';

export interface Context {
  db: Database;
  request: IncomingMessage;
  response: ServerResponse;
  url: URL;
  path: string;
  method: string;
  user: User | null;
  mediaRoot: string;
  secure: boolean;
  sessionName: 'sb_session' | 'tonik_sandbox';
  send(data: unknown, status?: number): void;
}
export function fail(message: string, status = 400): never {
  throw new RequestError(message, status);
}
export function authorize(ctx: Context): User {
  return ctx.user ?? fail('Войди в свой аккаунт.', 401);
}
export function artist(ctx: Context) {
  return authorize(ctx).artistId ?? fail('Сначала создай профиль артиста.', 403);
}
export function found<T>(item: T | undefined | null): T {
  return item ?? fail('Запись не найдена.', 404);
}
export function methodNotAllowed(): never {
  fail('Метод не поддерживается.', 405);
}
export function text(max: number) {
  return z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine((s) => !s.includes('\0'));
}
export const id = z.string().regex(/^[a-z0-9-]{1,100}$/);
export async function input<S extends z.ZodType>(ctx: Context, schema: S): Promise<z.output<S>> {
  const maxBytes = 48 * 1024;
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of ctx.request) {
    total += chunk.length;
    if (total > maxBytes) fail('Слишком много данных.', 413);
    chunks.push(Buffer.from(chunk));
  }
  let data;
  try {
    data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    fail('Нужен корректный JSON.');
  }
  const result = schema.safeParse(data);
  if (!result.success) fail('Проверь заполнение полей и допустимую длину.');
  return result.data;
}
export function limiter(max: number) {
  const entries = new Map<string, { until: number; requests: number }>();
  let cleanup = 0;
  return (key: string, response: ServerResponse) => {
    const now = Date.now();
    if (now >= cleanup) {
      for (const [k, v] of entries) if (v.until <= now) entries.delete(k);
      cleanup = now + 60000;
    }
    const previous = entries.get(key);
    const entry = previous && previous.until > now ? previous : { until: now + 60000, requests: 0 };
    if (++entry.requests > max || (!previous && entries.size >= 20000)) {
      response.setHeader('Retry-After', Math.max(1, Math.ceil((entry.until - now) / 1000)));
      fail('Слишком много запросов. Попробуй через минуту.', 429);
    }
    entries.set(key, entry);
  };
}
