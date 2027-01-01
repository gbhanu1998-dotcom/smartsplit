// Money is always an integer number of paise/cents, as on the server.
export const minor = (v: string) => Math.round(Number(v.replace(/,/g, '').trim()) * 100) || 0
export const money = (n: number, c = 'INR') =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: c }).format(n / 100)
// the phone's own date, not UTC
export const today = (d = new Date()) => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10)
