const TOKEN_KEY = 'cg_token'

export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (t: string) => localStorage.setItem(TOKEN_KEY, t),
  clear: () => localStorage.removeItem(TOKEN_KEY),
}

export class ApiError extends Error {
  status: number
  fields?: Record<string, string>
  constructor(message: string, status: number, fields?: Record<string, string>) {
    super(message)
    this.status = status
    this.fields = fields
  }
}

async function request<T>(path: string, options: RequestInit, json: boolean): Promise<T> {
  const token = tokenStore.get()
  const headers: Record<string, string> = {}
  if (json) headers['Content-Type'] = 'application/json' // multipart uploads must set their own boundary
  if (token) headers.Authorization = `Bearer ${token}`

  let res: Response
  try {
    res = await fetch(path, { ...options, headers: { ...headers, ...(options.headers as object) } })
  } catch {
    throw new ApiError('Cannot reach the server. Is the backend running?', 0)
  }

  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new ApiError(data.error || 'Something went wrong', res.status, data.fields)
  return data as T
}

export const api = <T,>(path: string, options: RequestInit = {}) => request<T>(path, options, true)

export const apiUpload = <T,>(path: string, form: FormData) =>
  request<T>(path, { method: 'POST', body: form }, false)
