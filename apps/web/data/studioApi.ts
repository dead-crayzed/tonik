export async function studioApi<T>(path: string, method = 'GET', data?: unknown): Promise<T> {
  const response = await fetch(`/api/studio${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-Studio-Request': '1' },
    body: data === undefined ? undefined : JSON.stringify(data),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Сервис временно недоступен.');
  return result as T;
}
