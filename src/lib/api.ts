import { accountHeaders } from './storage'
export async function api<T>(path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const response = await fetch('/api/' + path, {
    method: body === undefined ? 'GET' : 'POST',
    signal,
    headers: {
      'X-Academy': '1',
      ...accountHeaders(),
      ...(body && !(body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body),
  })
  if (!response.ok) {
    const err = await response.json().catch(() => ({}))
    throw new Error(
      err.error ||
        (response.status === 413
          ? 'That upload is too large. Choose a shorter clip.'
          : 'The Academy server is unavailable.'),
    )
  }
  return response.json() as Promise<T>
}
