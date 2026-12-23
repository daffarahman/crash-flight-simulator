export const api =
  typeof window !== 'undefined' ? import.meta.env.VITE_GAME_API_ORIGIN?.replace(/\/$/, '') : undefined

// Session cookies stay on the API host. Background checkpoints can finish on page hide.
export async function request(path: string, method: 'GET' | 'POST', signal?: AbortSignal, body?: object) {
  const timeout = AbortSignal.timeout(12000)
  const response = await fetch(api + '/v1/' + path, {
    method,
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    credentials: 'include',
    cache: 'no-store',
    redirect: 'error',
    headers: {
      ...(method === 'POST' && { 'X-Game-Request': '1' }),
      ...(body && { 'Content-Type': 'application/json' }),
    },
    body: body && JSON.stringify(body),
    keepalive: !!body,
  })
  if (!response.ok) throw new Error('Account service unavailable')
  return response
}
