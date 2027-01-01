export class ApiError extends Error { constructor(m: string, public status = 0) { super(m) } }

export function client(base: string, token: () => string | null, signedOut: () => void) {
  return async function api<T = any>(path: string, method = 'GET', body?: object): Promise<T> {
    const t = token(), stop = new AbortController(), timer = setTimeout(() => stop.abort(), 20000)
    let r: Response
    try {
      r = await fetch(base + path, { method, signal: stop.signal, headers: { 'content-type': 'application/json', ...(t && { authorization: 'Bearer ' + t }) }, body: body && JSON.stringify(body) })
    } catch {
      throw new ApiError('Cannot reach SmartSplit. Check your internet and try again.')
    } finally { clearTimeout(timer) }
    const j: any = await r.json().catch(() => ({}))
    if (r.status === 401 && t) signedOut()
    if (!r.ok) throw new ApiError(j.error || 'Something went wrong', r.status)
    return j
  }
}
export type Api = ReturnType<typeof client>
