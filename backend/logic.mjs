import { createPublicKey, verify } from 'node:crypto'
// Money is always an integer number of paise/cents.
export class Bad extends Error { constructor(m, status = 400) { super(m); this.status = status } }
export const need = (c, m, s) => { if (!c) throw new Bad(m, s) }
const isMoney = n => Number.isSafeInteger(n) && n >= 0 && n <= 1e12

// largest-remainder: parts follow weights and always add up to total
export function apportion(total, weights) {
  const sum = weights.reduce((a, b) => a + b, 0)
  need(sum > 0, 'Nothing to split between')
  const raw = weights.map(w => total * w / sum), out = raw.map(Math.floor)
  let left = total - out.reduce((a, b) => a + b, 0)
  const order = raw.map((r, i) => [r - out[i], i]).filter(([, i]) => weights[i] > 0).sort((a, b) => b[0] - a[0] || a[1] - b[1])
  for (let k = 0; left > 0; k++, left--) out[order[k % order.length][1]]++
  return out
}

// people: [{user_id, value}] ; items: [{name, amount, user_ids}]
const list = a => Array.isArray(a) && a.every(x => x && typeof x === 'object')

export function split(total, type, people = [], items = []) {
  need(list(people) && list(items) && items.every(i => i.user_ids === undefined || Array.isArray(i.user_ids)), 'Bad request')
  need(isMoney(total) && total > 0, 'Enter an amount above zero')
  if (type === 'items') {
    need(items.length, 'Add at least one item')
    const acc = new Map()
    for (const it of items) {
      need(isMoney(it.amount) && it.user_ids?.length, `Pick who had "${it.name || 'item'}"`)
      apportion(it.amount, it.user_ids.map(() => 1)).forEach((v, i) => acc.set(it.user_ids[i], (acc.get(it.user_ids[i]) || 0) + v))
    }
    const sub = items.reduce((a, i) => a + i.amount, 0)
    need(sub <= total, 'Items add up to more than the total')
    const ids = [...acc.keys()], extra = apportion(total - sub, ids.map(i => acc.get(i))) // tax and tip in proportion
    return ids.map((user_id, i) => ({ user_id, amount: acc.get(user_id) + extra[i], value: null }))
  }
  need(people.length, 'Pick at least one person')
  need(new Set(people.map(p => p.user_id)).size === people.length, 'A person is listed twice')
  const vals = people.map(p => Number(p.value))
  if (type !== 'equal') need(vals.every(v => Number.isFinite(v) && v >= 0), 'Enter a number for each person')
  let amounts
  if (type === 'equal') amounts = apportion(total, people.map(() => 1))
  else if (type === 'exact') {
    need(vals.every(isMoney) && vals.reduce((a, b) => a + b, 0) === total, 'Amounts must add up to the total')
    amounts = vals
  } else if (type === 'percent') {
    need(Math.abs(vals.reduce((a, b) => a + b, 0) - 100) < 0.001, 'Percentages must add up to 100')
    amounts = apportion(total, vals)
  } else if (type === 'shares') amounts = apportion(total, vals)
  else throw new Bad('Unknown split type')
  return people.map((p, i) => ({ user_id: p.user_id, amount: amounts[i], value: type === 'equal' ? null : vals[i] }))
}

// nets: Map(user -> paid minus owed). Returns [{from, to, amount}], at most n-1 payments.
export function simplify(nets) {
  const pos = [], neg = []
  for (const [u, v] of nets) if (v > 0) pos.push([u, v]); else if (v < 0) neg.push([u, -v])
  const out = [], big = a => a.sort((x, y) => y[1] - x[1] || x[0] - y[0])
  while (pos.length && neg.length) {
    big(pos); big(neg)
    const amount = Math.min(pos[0][1], neg[0][1])
    out.push({ from: neg[0][0], to: pos[0][0], amount })
    if (!(pos[0][1] -= amount)) pos.shift()
    if (!(neg[0][1] -= amount)) neg.shift()
  }
  return out
}

// entries: [{payers:[{user_id,amount}], shares:[{user_id,amount}]}] ; returns debts for one currency
export function debts(entries, simplified) {
  const net = e => {
    const m = new Map()
    for (const p of e.payers) m.set(p.user_id, (m.get(p.user_id) || 0) + p.amount)
    for (const s of e.shares) m.set(s.user_id, (m.get(s.user_id) || 0) - s.amount)
    return m
  }
  if (simplified) {
    const all = new Map()
    for (const e of entries) for (const [u, v] of net(e)) all.set(u, (all.get(u) || 0) + v)
    return simplify(all)
  }
  const pair = new Map() // "low:high" -> what low owes high
  for (const e of entries) for (const d of simplify(net(e))) {
    const flip = d.from > d.to, k = flip ? `${d.to}:${d.from}` : `${d.from}:${d.to}`
    pair.set(k, (pair.get(k) || 0) + (flip ? -d.amount : d.amount))
  }
  return [...pair].filter(([, v]) => v).map(([k, v]) => {
    const [a, b] = k.split(':').map(Number)
    return v > 0 ? { from: a, to: b, amount: v } : { from: b, to: a, amount: -v }
  })
}

export function nextDate(date, every) {
  const [y, m, d] = date.split('-').map(Number)
  if (every === 'weekly') return new Date(Date.UTC(y, m - 1, d + 7)).toISOString().slice(0, 10)
  const months = every === 'yearly' ? 12 : 1
  const last = new Date(Date.UTC(y, m - 1 + months + 1, 0)).getUTCDate()
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, last))).toISOString().slice(0, 10)
}

// Google ID token: RS256 signature, audience, issuer, expiry and a verified email
export function googleClaims(token, clientId, keys, now = Date.now()) {
  const [h, p, sig] = String(token).split('.')
  const json = s => { try { return JSON.parse(Buffer.from(s, 'base64url')) || {} } catch { return {} } }
  const head = json(h), c = json(p), jwk = keys.find(k => k.kid === head.kid)
  need(head.alg === 'RS256' && jwk && sig && verify('RSA-SHA256', Buffer.from(`${h}.${p}`), createPublicKey({ key: jwk, format: 'jwk' }), Buffer.from(sig, 'base64url'))
    && c.aud === clientId && ['accounts.google.com', 'https://accounts.google.com'].includes(c.iss) && c.exp * 1000 > now && c.sub && c.email && c.email_verified === true,
  'Google sign-in could not be verified', 401)
  return c
}
