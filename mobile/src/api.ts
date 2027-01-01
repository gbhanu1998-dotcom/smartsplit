// must match "versionCode" in app.config.js; the server turns away versions it no longer speaks to
export const VERSION = 4
export class ApiError extends Error { constructor(m: string, public status = 0) { super(m) } }

export function client(base: string, token: () => string | null, signedOut: () => void, tooOld: () => void = () => {}) {
  return async function api<T = any>(path: string, method = 'GET', body?: object): Promise<T> {
    const t = token(), stop = new AbortController(), timer = setTimeout(() => stop.abort(), 20000)
    let r: Response
    try {
      r = await fetch(base + path, { method, signal: stop.signal, headers: { 'content-type': 'application/json', 'x-app': String(VERSION), ...(t && { authorization: 'Bearer ' + t }) }, body: body && JSON.stringify(body) })
    } catch {
      throw new ApiError('No internet. Check your connection, then try again.')
    } finally { clearTimeout(timer) }
    const j: any = await r.json().catch(() => ({}))
    if (r.status === 401 && t) signedOut()
    if (r.status === 426) tooOld()
    if (!r.ok) throw new ApiError(j.error || 'Something broke on our side. Try again in a few minutes.', r.status)
    return j
  }
}
export type Api = ReturnType<typeof client>
