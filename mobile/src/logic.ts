import type { Draft } from './types'
// Money is always a whole number of paise/cents, as on the server.
export type Who = { id: number; name: string }
export type SplitKind = 'equal' | 'exact' | 'percent' | 'shares' | 'items'
export type Item = { name: string; amount: string; who: number[] }

export const minor = (v: string) => Math.round(Number(v.replace(/,/g, '').trim()) * 100) || 0
export const money = (n: number, c = 'INR') => new Intl.NumberFormat('en-IN', { style: 'currency', currency: c }).format(n / 100)
// shorter, for tight rows: no ".00" on whole amounts
export const brief = (n: number, c = 'INR') => money(n, c).replace(/\.00$/, '')
export const first = (n: string) => n.trim().split(/\s+/)[0]
export const list = (a: string[]) => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a.at(-1)

// ---- days: "YYYY-MM-DD" in the phone's own time zone
export const today = (d = new Date()) => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10)
const noon = (s: string) => new Date(s + 'T12:00:00')
export const dayShort = (s: string) => noon(s).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
export const dayLong = (s: string) => noon(s).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })
export const monthName = (ym: string) => noon(ym.slice(0, 7) + '-01').toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })
export const monthShort = (ym: string) => noon(ym.slice(0, 7) + '-01').toLocaleDateString('en-IN', { month: 'short' })
export const moveMonth = (ym: string, by: number) => { const [y, m] = ym.split('-').map(Number), d = new Date(Date.UTC(y, m - 1 + by, 1)); return d.toISOString().slice(0, 7) }
export const time = (iso: string) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }).toLowerCase()
export const dayLabel = (iso: string, now = new Date()) => {
  const d = new Date(iso), k = today(d)
  return k === today(now) ? 'Today' : k === today(new Date(now.getTime() - 864e5)) ? 'Yesterday' : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', ...(d.getFullYear() !== now.getFullYear() && { year: 'numeric' }) })
}
// weeks start on Monday; empty cells come first
export const monthCells = (ym: string) => {
  const [y, m] = ym.split('-').map(Number), blank = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7, n = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return [...Array(blank).fill(''), ...Array.from({ length: n }, (_, i) => `${ym}-${String(i + 1).padStart(2, '0')}`)] as string[]
}
// the same rule as the server: 31 January goes to 28 February, then back to 31 March
export const nextDate = (date: string, every: string) => {
  const [y, m, d] = date.split('-').map(Number)
  if (every === 'weekly') return new Date(Date.UTC(y, m - 1, d + 7)).toISOString().slice(0, 10)
  const by = every === 'yearly' ? 12 : 1, last = new Date(Date.UTC(y, m - 1 + by + 1, 0)).getUTCDate()
  return new Date(Date.UTC(y, m - 1 + by, Math.min(d, last))).toISOString().slice(0, 10)
}

// ---- the amount pad: 450+750, × and ÷ first
export function sum(e: string) {
  const n = (e.match(/[+−]?[^+−]+/g) || []).reduce((a, term) => {
    const neg = term[0] === '−', p = term.replace(/^[+−]/, '').split(/([×÷])/)
    let v = Number(p[0]) || 0
    for (let i = 1; i < p.length; i += 2) if (p[i + 1]) { const x = Number(p[i + 1]); v = p[i] === '×' ? v * x : x ? v / x : 0 }
    return a + (neg ? -v : v)
  }, 0)
  return Math.max(0, Math.round(n * 100))
}
export function press(e: string, k: string) {
  const op = /[+−×÷]/
  if (k === 'del') return e.slice(0, -1)
  if (op.test(k)) return !e ? '' : op.test(e.slice(-1)) ? e.slice(0, -1) + k : e + k
  if (k === '.') return /\.\d*$/.test(e) ? e : e + (/\d$/.test(e) ? '.' : '0.')
  return e.length < 18 && !/\.\d\d$/.test(e) ? (/(^|[+−×÷])0$/.test(e) ? e.slice(0, -1) : e) + k : e
}

export const CATEGORIES = ['general', 'food', 'groceries', 'rent', 'utilities', 'travel', 'transport', 'fun', 'shopping', 'health', 'gifts'] as const
export const cap = (s: string) => s[0].toUpperCase() + s.slice(1)
// shortcut: a word list in English only; learn from the person's own past expenses if guesses feel wrong
const WORDS: [string, RegExp][] = [
  ['transport', /\b(cab|taxi|uber|ola|rapido|auto|bus|metro|train|petrol|fuel|diesel|parking|toll|scooter|bike)\b/],
  ['rent', /\b(rent|deposit|maintenance)\b/],
  ['groceries', /\b(grocery|groceries|vegetables?|fruits?|milk|blinkit|zepto|bigbasket|instamart|dmart)\b/],
  ['utilities', /\b(wifi|internet|broadband|electricity|current bill|water bill|gas|recharge|phone bill)\b/],
  ['gifts', /\b(gifts?|birthday|bouquet)\b/],
  ['food', /\b(food|breakfast|lunch|dinner|snacks?|coffee|chai|tea|pizza|biryani|restaurant|cafe|swiggy|zomato|beer|drinks|shack)\b/],
  ['fun', /\b(movies?|cinema|concert|party|games?|netflix|bowling|club)\b/],
  ['health', /\b(doctor|medicines?|pharmacy|hospital|gym|apollo)\b/],
  ['shopping', /\b(shopping|clothes|shoes|amazon|flipkart|myntra|furniture)\b/],
  ['travel', /\b(hotel|flights?|airbnb|hostel|resort|stay|visa|trip|tickets?)\b/]]
export const guess = (t: string) => WORDS.find(([, r]) => r.test(t.toLowerCase()))?.[0] || 'general'

// largest remainder, the same as the server, so the preview and the saved shares never differ
export function apportion(total: number, weights: number[]) {
  const s = weights.reduce((a, b) => a + b, 0); if (!s) return weights.map(() => 0)
  const raw = weights.map(w => total * w / s), out = raw.map(Math.floor)
  let left = total - out.reduce((a, b) => a + b, 0)
  const order = raw.map((r, i) => [r - out[i], i]).filter(([, i]) => weights[i] > 0).sort((a, b) => b[0] - a[0] || a[1] - b[1])
  for (let k = 0; left > 0; k++, left--) out[order[k % order.length][1]]++
  return out
}
// what each person pays for, and what is wrong with the split, if anything
export function shares(total: number, kind: SplitKind, people: Who[], on: number[], values: Record<number, string>, items: Item[], currency = 'INR'): { amounts: Record<number, number>; problem: string; left?: string } {
  const out = (a: number[], ids = people.map(p => p.id)) => Object.fromEntries(ids.map((id, i) => [id, a[i]])) as Record<number, number>
  const zero = out(people.map(() => 0)), num = people.map(p => Math.max(0, Number(values[p.id]) || 0))
  if (kind === 'equal') {
    const ids = people.filter(p => on.includes(p.id)).map(p => p.id)
    return ids.length ? { amounts: { ...zero, ...out(apportion(total, ids.map(() => 1)), ids) }, problem: '' } : { amounts: zero, problem: 'Pick at least one person' }
  }
  if (kind === 'exact') {
    const a = people.map(p => minor(values[p.id] || '')), d = total - a.reduce((x, y) => x + y, 0)
    return { amounts: out(a), problem: d > 0 ? `${money(d, currency)} left to split` : d < 0 ? `${money(-d, currency)} too much` : '' }
  }
  if (kind === 'percent') {
    const d = Math.round((100 - num.reduce((x, y) => x + y, 0)) * 1000) / 1000
    return { amounts: d ? out(num.map(v => Math.round(total * v / 100))) : out(apportion(total, num)), problem: d > 0 ? `${d}% left to split` : d < 0 ? `${-d}% too much` : '' }
  }
  if (kind === 'shares') return num.some(Boolean) ? { amounts: out(apportion(total, num)), problem: '' } : { amounts: zero, problem: 'Give at least one person a share' }
  const acc = new Map<number, number>(); let sub = 0
  for (const it of items) {
    const a = minor(it.amount), who = it.who.filter(id => people.some(p => p.id === id))
    if (!a) return { amounts: zero, problem: `Enter an amount for ${it.name || 'each item'}` }
    if (!who.length) return { amounts: zero, problem: `Pick who had "${it.name || 'the item'}"` }
    sub += a; apportion(a, who.map(() => 1)).forEach((v, i) => acc.set(who[i], (acc.get(who[i]) || 0) + v))
  }
  if (!items.length) return { amounts: zero, problem: 'Add at least one item' }
  if (sub > total) return { amounts: zero, problem: `Items add up to ${money(sub - total, currency)} more than the total` }
  const ids = [...acc.keys()], extra = apportion(total - sub, ids.map(i => acc.get(i)!))
  return { amounts: { ...zero, ...out(ids.map((id, i) => acc.get(id)! + extra[i]), ids) }, problem: '' }
}

// only stops the same save from counting twice, so Math.random is random enough
export const uuid = () => 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => (Math.random() * 16 | 0).toString(16))

export type Net = { currency: string; net: number }
export const addNets = (parts: Net[]) => [...parts.reduce((m, p) => m.set(p.currency, (m.get(p.currency) || 0) + p.net), new Map<string, number>())].map(([currency, net]) => ({ currency, net })).filter(n => n.net)
// "you owe ₹280.00 and $5.00"
export const overall = (t: { currency: string; owe: number; owed: number }[]) => {
  const say = (sign: number) => t.map(x => ({ c: x.currency, n: x.owed - x.owe })).filter(x => x.n * sign > 0).map(x => money(Math.abs(x.n), x.c))
  const owe = say(-1), owed = say(1)
  return owe.length || owed.length ? { owe: owe.length ? list(owe) : '', owed: owed.length ? list(owed) : '' } : null
}

// what the server is sent for a draft
export function toBody(d: Draft) {
  const total = sum(d.expr), num = (id: number) => d.split === 'exact' ? minor(d.values[id] || '') : Number(d.values[id]) || 0
  const people = d.split === 'equal' ? d.people.filter(p => d.on.includes(p.id)).map(p => ({ user_id: p.id })) : d.people.filter(p => num(p.id) > 0).map(p => ({ user_id: p.id, value: num(p.id) }))
  return { request_id: d.request_id, version: d.version, group_id: d.group?.id ?? null, description: d.what.trim(), category: d.mine || guess(d.what), amount: total, currency: d.currency, spent_on: d.day, split: d.split, ...(d.split === 'items' ? { items: d.items.map(i => ({ name: i.name.trim(), amount: minor(i.amount), user_ids: i.who })) } : { people }),
    payers: d.payers ? Object.entries(d.payers).filter(([, v]) => minor(v)).map(([id, v]) => ({ user_id: Number(id), amount: minor(v) })) : [{ user_id: d.payer, amount: total }], ...(d.note.trim() && { note: d.note.trim() }), ...(d.repeat && { repeat: d.repeat }) }
}
