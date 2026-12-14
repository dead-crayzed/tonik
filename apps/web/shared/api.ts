import { limits, type Filters } from '../../../packages/contracts/index.ts';

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
export const message = (e: unknown) =>
  e instanceof ApiError ? e.message : 'Не удалось связаться с сервером. Проверь подключение.';
export async function api<T>(path: string, method = 'GET', data?: unknown, signal?: AbortSignal): Promise<T> {
  const response = await fetch('/api' + path, {
    method,
    signal,
    headers: method === 'GET' ? {} : { 'Content-Type': 'application/json', 'X-Studio-Request': '1' },
    body: data === undefined ? undefined : JSON.stringify(data),
  });
  const result = await response.json();
  if (!response.ok) {
    if (response.status === 401 && path !== '/login') window.dispatchEvent(new Event('tonik:expired'));
    throw new ApiError(response.status, result.error || 'Сервис недоступен');
  }
  return result as T;
}
export function upload<T>(path: string, file: File, progress?: (value: number) => void) {
  return new Promise<T>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', '/api' + path);
    xhr.setRequestHeader('X-Studio-Request', '1');
    xhr.timeout = 240000;
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) progress?.(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onerror = () => reject(new ApiError(0, 'Загрузка прервана. Повтори попытку.'));
    xhr.ontimeout = () => reject(new ApiError(0, 'Время ожидания истекло. Обнови данные перед повтором.'));
    xhr.onload = () => {
      if (xhr.status === 401) window.dispatchEvent(new Event('tonik:expired'));
      try {
        const result = JSON.parse(xhr.responseText);
        if (xhr.status >= 200 && xhr.status < 300) resolve(result);
        else reject(new ApiError(xhr.status, result.error));
      } catch {
        reject(new ApiError(0, 'Не удалось прочитать ответ сервера.'));
      }
    };
    xhr.send(file);
  });
}
export function catalogUrl(filters: Filters = {}) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(filters)) {
    if (value !== undefined && value !== 'Все' && value !== '') params.set(name, String(value));
  }
  return '/tracks?' + params;
}
export function imagePath(url: string, size: 96 | 400 | 800 | 1200) {
  if (!url) return '/covers/side-b.svg';
  return url.startsWith('/api/') ? url + (url.includes('?') ? '&' : '?') + 'size=' + size : url;
}
export function checkImage(file: File) {
  if (file.size > limits.coverBytes || !['image/png', 'image/jpeg', 'image/webp'].includes(file.type))
    throw new ApiError(400, 'Выбери JPEG, PNG или WebP до 5 МБ.');
}
