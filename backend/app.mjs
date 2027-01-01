import express from 'express'
import pg from 'pg'
import nodemailer from 'nodemailer'
import { AsyncLocalStorage } from 'node:async_hooks'
import { randomBytes, randomInt, randomUUID, createHash, timingSafeEqual } from 'node:crypto'
import { Bad, need, googleClaims, split, settle, simplify, nextDate } from './logic.mjs'
import { homePage, linkPage, privacyPage } from './page.mjs'
import { push, wording, KINDS } from './push.mjs'

// bigint and SUM() come back as strings by default; every amount here is far below 2^53. Days stay "YYYY-MM-DD"
pg.types.setTypeParser(20, Number); pg.types.setTypeParser(1700, Number); pg.types.setTypeParser(1082, s => s)
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 3 })
pool.on('error', e => console.error(e)) // an idle connection dropped when the database went to sleep
const store = new AsyncLocalStorage()
// SQL is written with :name and turned into $1, $2
async function all(text, args = {}) {
  const vals = [], seen = {}
  text = text.replace(/(?<!:):([a-z]\w*)/g, (_, k) => { if (!(k in args)) throw new Error('no value for :' + k); return seen[k] ||= `$${vals.push(args[k])}` })
  return (await (store.getStore() || pool).query(text, vals)).rows
}
const one = async (s, a) => (await all(s, a))[0]
async function tx(fn) {
  if (store.getStore()) return fn()
  const c = await pool.connect()
  c.after = []
  try { await c.query('BEGIN'); const r = await store.run(c, fn); await c.query('COMMIT'); if (c.after.length) await notify(c.after); return r }
  catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e } finally { c.release() }
}
export const close = () => pool.end()

const MIN_APP = 4 // older app files cannot read these answers
const CATEGORIES = ['general', 'food', 'groceries', 'rent', 'utilities', 'travel', 'transport', 'fun', 'shopping', 'health', 'gifts']
const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD', 'MYR', 'THB', 'AUD', 'CAD'] // all have two decimals, which the money rules assume
const str = (v, what, max = 80) => { need(typeof v === 'string' && v.trim(), `Enter ${what}`); need(v.trim().length <= max, `Keep it under ${max} letters`); return v.trim() }
const cur = v => { need(CURRENCIES.includes(v), 'Pick a currency'); return v }
const day = v => { need(typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) && !isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v), 'Pick a date'); return v }
const uuid = v => { need(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v), 'Bad request'); return v }
const from = (v, options, m = 'Bad request') => { need(options.includes(v), m); return v }
// the server clock is UTC; the app's day is India's
const today = () => new Date(Date.now() + 5.5 * 36e5).toISOString().slice(0, 10)
const hash = t => createHash('sha256').update(t).digest('hex')
const email = v => { const e = str(v, 'an email', 120).toLowerCase(); need(/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e), 'That email does not look right'); return e }
const phone = v => { const p = String(v ?? '').replace(/[\s-]/g, '').replace(/^(\+91|0)/, ''); need(/^\d{10}$/.test(p), 'Enter a 10 digit mobile number'); return p }
const first = n => n.split(/\s+/)[0]
const rupees = (n, c) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: c }).format(n / 100)

// ---- people ----
const person = async id => { const u = await one('SELECT id, name, email, joined_at IS NOT NULL AS joined FROM users WHERE id=:id', { id }); need(u, 'Not found', 404); return u }
const befriend = (a, ids) => all('INSERT INTO friends SELECT x.* FROM unnest(CAST(:ids AS int[])) f, LATERAL (VALUES (:a::int, f), (f, :a::int)) x WHERE f <> :a ON CONFLICT DO NOTHING', { a, ids })
const areFriends = async (a, ids) => (await one('SELECT count(*) AS n FROM friends WHERE user_id=:a AND friend_id = ANY(:ids)', { a, ids })).n === ids.length
const members = g => all('SELECT u.id, u.name, u.email, u.joined_at IS NOT NULL AS joined, m.weight, m.left_at IS NOT NULL AS "left" FROM members m JOIN users u ON u.id=m.user_id WHERE group_id=:g ORDER BY lower(u.name), u.id', { g })
const activeIds = async g => (await all('SELECT user_id AS id FROM members WHERE group_id=:g AND left_at IS NULL', { g })).map(m => m.id)
async function myGroup(me, id, lock = false) {
  const g = await one(`SELECT g.* FROM groups g JOIN members m ON m.group_id=g.id WHERE g.id=:id AND m.user_id=:me AND m.left_at IS NULL${lock ? ' FOR NO KEY UPDATE OF g' : ''}`, { id, me })
  need(g, 'Group not found', 404); return g
}
// changes to one group, or between the same people, wait for each other; everything else runs side by side
const lock = (group_id, ids) => group_id ? all('SELECT 1 FROM groups WHERE id=:group_id FOR NO KEY UPDATE', { group_id }) : all('SELECT 1 FROM users WHERE id = ANY(:ids) ORDER BY id FOR NO KEY UPDATE', { ids })

// ---- what happened ----
// people: [{user_id, net}] ; names are never stored, only ids
async function event(kind, actor, people, { group_id = null, expense_id = null, payment_id = null, ...data } = {}) {
  const { id } = await one('INSERT INTO events(kind, actor, group_id, expense_id, payment_id, data) VALUES(:kind, :actor, :group_id, :expense_id, :payment_id, :data) RETURNING id', { kind, actor, group_id, expense_id, payment_id, data })
  const list = [...new Map([{ user_id: actor, net: null }, ...people].map(p => [p.user_id, p.net ?? null]))]
  await all('INSERT INTO event_people(user_id, event_id, net) SELECT u, :id, n FROM unnest(CAST(:ids AS int[]), CAST(:nets AS bigint[])) t(u, n)', { id, ids: list.map(p => p[0]), nets: list.map(p => p[1]) })
  store.getStore()?.after.push(id)
}
// runs after the save, so a failed notification never undoes an expense
async function notify(ids) {
  if (!process.env.FCM_SERVICE_ACCOUNT && !push.test) return
  try {
    const list = await all(`SELECT v.*, p.user_id AS to_id, p.net, a.name AS actor_name, g.name AS group_name, u.name AS user_name, t.muted, s.push_token FROM events v JOIN event_people p ON p.event_id=v.id AND p.user_id<>v.actor JOIN users a ON a.id=v.actor JOIN users t ON t.id=p.user_id
      JOIN sessions s ON s.user_id=p.user_id AND s.push_token IS NOT NULL AND s.expires_at>now() LEFT JOIN groups g ON g.id=v.group_id LEFT JOIN users u ON u.id=CAST(v.data->>'user' AS int) WHERE v.id = ANY(:ids)`, { ids })
    const dead = await push.send(list.filter(v => KINDS[v.kind] && !v.muted.includes(KINDS[v.kind])).map(v => ({ token: v.push_token, ...wording(v) })).filter(m => m.title))
    if (dead.length) await all('UPDATE sessions SET push_token=NULL WHERE push_token = ANY(:dead)', { dead })
  } catch (e) { await report('Notifications failed: ' + e.stack) }
}
const plain = ids => ids.map(user_id => ({ user_id }))
// everyone in the group sees it; those on the expense also see what they lent or borrowed
const audience = async (group_id, people) => [...plain(group_id ? await activeIds(group_id) : []), ...people.map(p => ({ user_id: p.user_id, net: p.paid - p.share }))]

// ---- expenses ----
const VISIBLE = `(e.group_id IN (SELECT group_id FROM members WHERE user_id=:me AND left_at IS NULL) OR (e.group_id IS NULL AND (e.created_by=:me OR EXISTS(SELECT 1 FROM expense_people v WHERE v.expense_id=e.id AND v.user_id=:me))))`
async function myExpense(me, id, lockRow = false) {
  const e = await one(`SELECT e.* FROM expenses e WHERE e.id=:id AND ${VISIBLE}${lockRow ? ' FOR UPDATE OF e' : ''}`, { id, me })
  need(e, 'Expense not found', 404); return e
}
const peopleOf = id => all('SELECT p.user_id, u.name, p.paid, p.share, p.typed FROM expense_people p JOIN users u ON u.id=p.user_id WHERE expense_id=:id ORDER BY lower(u.name), u.id', { id })
const stillHere = async (e, people) => { if (e.group_id) { const ok = await activeIds(e.group_id); need(people.every(p => ok.includes(p.user_id)), 'Someone on this expense has left the group. Add them back first.', 409) } }

async function parseExpense(me, b) {
  const group_id = b.group_id ?? null, currency = cur(b.currency), type = b.split
  const list = split(b.amount, type, b.people, type === 'items' ? b.items : [])
  need(b.payers === undefined || (Array.isArray(b.payers) && b.payers.every(p => p && typeof p === 'object')), 'Bad request')
  const payers = b.payers?.length ? b.payers : [{ user_id: me, amount: b.amount }]
  need(payers.every(p => Number.isSafeInteger(p.amount) && p.amount > 0) && payers.reduce((a, p) => a + p.amount, 0) === b.amount, 'Paid amounts must add up to the total')
  need(new Set(payers.map(p => p.user_id)).size === payers.length, 'A payer is listed twice')
  const by = new Map(), of = id => { if (!by.has(id)) by.set(id, { user_id: id, paid: 0, share: 0, typed: null }); return by.get(id) }
  for (const s of list) Object.assign(of(s.user_id), { share: s.amount, typed: type === 'percent' || type === 'shares' ? s.value : null })
  for (const p of payers) of(p.user_id).paid = p.amount
  const people = [...by.values()].filter(p => p.paid || p.share).sort((a, c) => a.user_id - c.user_id), ids = people.map(p => p.user_id)
  need(ids.every(Number.isSafeInteger), 'Bad request')
  if (group_id) {
    await myGroup(me, group_id)
    const ok = await activeIds(group_id)
    need(ids.every(i => ok.includes(i)), 'Everyone must be in the group')
  } else {
    need(ids.includes(me), 'You must be part of this expense')
    need(ids.length > 1, 'Pick at least one person to split with')
    need(await areFriends(me, ids.filter(i => i !== me)), 'Add them as a friend first')
  }
  const items = type === 'items' ? JSON.stringify(b.items.map(i => ({ name: String(i.name ?? '').slice(0, 60), amount: i.amount, user_ids: i.user_ids }))) : null
  return { people, row: { group_id, description: str(b.description, 'what it was for', 120), category: CATEGORIES.includes(b.category) ? b.category : 'general', amount: b.amount, currency, spent_on: day(b.spent_on), split: type, items } }
}
// who owes whom because of this expense. The only place, with payments below, that writes debts
async function writeDebts(key, id, group_id, currency, lines) {
  await all(`DELETE FROM debts WHERE ${key}=:id`, { id })
  if (lines.length) await all(`INSERT INTO debts(${key}, group_id, debtor, creditor, amount, currency) SELECT :id, :group_id, f, t, a, :currency FROM unnest(CAST(:f AS int[]), CAST(:t AS int[]), CAST(:a AS bigint[])) x(f, t, a)`,
    { id, group_id, currency, f: lines.map(l => l.from), t: lines.map(l => l.to), a: lines.map(l => l.amount) })
}
const expenseDebts = (id, row, people) => writeDebts('expense_id', id, row.group_id, row.currency, simplify(new Map(people.map(p => [p.user_id, p.paid - p.share]))))
async function writePeople(id, row, people) {
  await all('DELETE FROM expense_people WHERE expense_id=:id', { id })
  await all('INSERT INTO expense_people SELECT :id, * FROM unnest(CAST(:u AS int[]), CAST(:p AS bigint[]), CAST(:s AS bigint[]), CAST(:t AS numeric[]))', { id, u: people.map(p => p.user_id), p: people.map(p => p.paid), s: people.map(p => p.share), t: people.map(p => p.typed) })
  await expenseDebts(id, row, people)
}
const print = (row, people) => JSON.stringify([row.group_id, row.description, row.category, row.amount, row.currency, row.spent_on, row.split, people.map(p => [p.user_id, p.paid, p.share]).sort((a, b) => a[0] - b[0])])

async function changeExpense(me, e, b) {
  need(!e.deleted_at, 'Restore this expense before editing it', 409)
  const before = await peopleOf(e.id); await stillHere(e, before)
  const { row, people } = await parseExpense(me, { ...b, group_id: e.group_id })
  if (print(row, people) === print(e, before)) return
  const { group_id, ...set } = row
  await all(`UPDATE expenses SET ${Object.keys(set).map(k => `${k}=:${k}`).join(', ')}, version=version+1 WHERE id=:id`, { ...set, id: e.id })
  await writePeople(e.id, row, people)
  const gone = before.filter(p => !people.some(x => x.user_id === p.user_id)).map(p => ({ user_id: p.user_id, net: 0 }))
  await event('expense_edited', me, [...await audience(group_id, people), ...gone], { group_id, expense_id: e.id, description: row.description, amount: row.amount, currency: row.currency, ...(e.amount !== row.amount || e.currency !== row.currency ? { was: e.amount, was_currency: e.currency } : {}), ...(e.description !== row.description ? { was_description: e.description } : {}) })
}
async function insertExpense(me, request_id, row, people, repeat = {}) {
  const r = { request_id, me, repeat_every: null, repeat_next: null, repeat_day: null, ...repeat }
  const { id } = await one('INSERT INTO expenses(group_id, description, category, amount, currency, spent_on, split, items, request_id, created_by, repeat_every, repeat_next, repeat_day) VALUES(:group_id, :description, :category, :amount, :currency, :spent_on, :split, :items, :request_id, :me, :repeat_every, :repeat_next, :repeat_day) RETURNING id', { ...row, ...r })
  await writePeople(id, row, people)
  await event('expense_added', me, await audience(row.group_id, people), { group_id: row.group_id, expense_id: id, description: row.description, amount: row.amount, currency: row.currency, ...(repeat.repeat_every && { repeat: repeat.repeat_every }) })
  return id
}
// copies a repeating expense to every date it has reached; the newest copy carries the repeat on
async function runRepeat(id) {
  for (let n = 0; n < 60; n++) {
    const e = await one('SELECT * FROM expenses WHERE id=:id AND deleted_at IS NULL AND repeat_next<=:now FOR UPDATE SKIP LOCKED', { id, now: today() })
    if (!e) return
    const people = await peopleOf(e.id), stop = { repeat_every: null, repeat_next: null, repeat_day: null }
    await all('UPDATE expenses SET repeat_every=NULL, repeat_next=NULL, repeat_day=NULL WHERE id=:id', { id })
    const here = e.group_id ? await activeIds(e.group_id) : (await all('SELECT id FROM users WHERE id = ANY(:ids) AND deleted_at IS NULL', { ids: people.map(p => p.user_id) })).map(u => u.id)
    if (!people.every(p => here.includes(p.user_id))) return event('repeat_stopped', e.created_by, await audience(e.group_id, people.filter(p => here.includes(p.user_id))), { group_id: e.group_id, expense_id: e.id, description: e.description })
    const row = { group_id: e.group_id, description: e.description, category: e.category, amount: e.amount, currency: e.currency, spent_on: e.repeat_next, split: e.split, items: e.items && JSON.stringify(e.items) }
    id = await insertExpense(e.created_by, randomUUID(), row, people, { ...stop, repeat_every: e.repeat_every, repeat_day: e.repeat_day, repeat_next: nextDate(e.repeat_next, e.repeat_every, e.repeat_day) })
  }
}
async function expenseView(me, id) {
  const e = await myExpense(me, id), people = await peopleOf(id)
  const notes = await all('SELECT n.id, n.user_id, u.name, n.body, n.created_at AS at FROM notes n JOIN users u ON u.id=n.user_id WHERE expense_id=:id ORDER BY n.id', { id })
  const history = await all("SELECT v.id, v.kind, v.actor, u.name, v.data, v.created_at AS at FROM events v JOIN users u ON u.id=v.actor WHERE v.expense_id=:id AND v.kind NOT IN ('note_added') ORDER BY v.id DESC", { id })
  const more = await one('SELECT u.name AS creator, (SELECT name FROM groups WHERE id=:g) AS group_name, EXISTS(SELECT 1 FROM photos WHERE expense_id=:id) AS photo FROM users u WHERE u.id=:by', { g: e.group_id, id, by: e.created_by })
  const { request_id, ...rest } = e
  return { ...rest, ...more, people, notes, history }
}

// ---- balances ----
const pairRows = (where, a) => all(`SELECT group_id, currency, debtor, creditor, sum(amount) AS amount FROM debts WHERE ${where} GROUP BY 1,2,3,4`, a)
// groups: [{id, simplify}]. Returns Map(group id -> [{from, to, amount, currency}])
async function groupDebts(groups) {
  const out = new Map(groups.map(g => [g.id, []])), by = new Map()
  for (const r of await pairRows('group_id = ANY(:ids)', { ids: groups.map(g => g.id) })) { const k = `${r.group_id}:${r.currency}`; by.set(k, [...(by.get(k) || []), r]) }
  for (const rows of by.values()) out.get(rows[0].group_id).push(...settle(rows, groups.find(g => g.id === rows[0].group_id).simplify).map(d => ({ ...d, currency: rows[0].currency })))
  return out
}
async function friendDebts(me) {
  const by = new Map()
  for (const r of await pairRows('group_id IS NULL AND (debtor=:me OR creditor=:me)', { me })) by.set(r.currency, [...(by.get(r.currency) || []), r])
  return [...by].flatMap(([currency, rows]) => settle(rows, false).map(d => ({ ...d, currency, group_id: null })))
}
const myGroups = me => all('SELECT g.* FROM groups g JOIN members m ON m.group_id=g.id WHERE m.user_id=:me AND m.left_at IS NULL ORDER BY g.id DESC', { me })
async function myDebts(me) {
  const g = await myGroups(me)
  return [...await friendDebts(me), ...[...await groupDebts(g)].flatMap(([group_id, l]) => l.map(d => ({ ...d, group_id })))].filter(d => d.from === me || d.to === me)
}
const open = async (me, group_id) => (group_id ? (await groupDebts([await one('SELECT id, simplify FROM groups WHERE id=:group_id', { group_id })])).get(group_id) : await friendDebts(me))
const waitingFor = me => all("SELECT p.id, p.amount, p.currency, p.method, p.paid_on, p.group_id, g.name AS group_name, u.id AS from_id, u.name AS from_name FROM payments p JOIN users u ON u.id=p.from_user LEFT JOIN groups g ON g.id=p.group_id WHERE p.to_user=:me AND p.status='waiting' AND p.deleted_at IS NULL ORDER BY p.id", { me })
const profile = id => one('SELECT id, name, email, phone, currency, muted FROM users WHERE id=:id', { id })
async function home(me) {
  const groups = await myGroups(me), ids = groups.map(g => g.id)
  const people = new Map((await all('SELECT u.id, u.name, u.email, u.joined_at IS NOT NULL AS joined, true AS friend FROM friends f JOIN users u ON u.id=f.friend_id WHERE f.user_id=:me', { me })).map(p => [p.id, { ...p, parts: [] }]))
  const all_ = await all('SELECT m.group_id, u.id, u.name, u.email, u.joined_at IS NOT NULL AS joined, m.weight, m.left_at IS NOT NULL AS "left" FROM members m JOIN users u ON u.id=m.user_id WHERE m.group_id = ANY(:ids) ORDER BY lower(u.name), u.id', { ids })
  const counts = new Map((await all('SELECT group_id, count(*) AS n FROM expenses WHERE group_id = ANY(:ids) AND deleted_at IS NULL GROUP BY 1', { ids })).map(r => [r.group_id, r.n]))
  const debts = await groupDebts(groups), totals = new Map()
   const mine = [...await friendDebts(me), ...[...debts].flatMap(([group_id, l]) => l.filter(d => d.from === me || d.to === me).map(d => ({ ...d, group_id })))]
  for (const d of mine) {
    const other = d.from === me ? d.to : d.from, net = d.from === me ? -d.amount : d.amount
    if (!people.has(other)) { const m = all_.find(x => x.id === other) || await person(other); people.set(other, { id: m.id, name: m.name, email: m.email, joined: m.joined, friend: false, parts: [] }) }
    people.get(other).parts.push({ group_id: d.group_id, currency: d.currency, net })
    const t = totals.get(d.currency) || { currency: d.currency, owe: 0, owed: 0 }; t[net < 0 ? 'owe' : 'owed'] += Math.abs(net); totals.set(d.currency, t)
  }
  return {
    me: await profile(me), totals: [...totals.values()], people: [...people.values()].sort((a, b) => a.name.localeCompare(b.name)), waiting: await waitingFor(me),
    groups: groups.map(g => ({ id: g.id, name: g.name, kind: g.kind, currency: g.currency, archived: !!g.archived_at, usual_split: g.usual_split, expenses: counts.get(g.id) || 0, settled: !debts.get(g.id).length,
      members: all_.filter(m => m.group_id === g.id).map(({ group_id, email, ...m }) => m), lines: debts.get(g.id).filter(d => d.from === me || d.to === me) })),
  }
}
// expenses and payments in one list, newest day first
const PAGE = 50
async function rows(me, where, payWhere, a, skip = 0) {
  return all(`SELECT * FROM (
    SELECT 'expense' AS type, e.id, e.description, e.category, e.amount, e.currency, e.spent_on AS day, COALESCE(p.paid-p.share, 0) AS net, e.repeat_every IS NOT NULL AS repeats, NULL AS status, NULL AS method,
      (SELECT json_agg(json_build_object('id', u.id, 'name', u.name, 'paid', x.paid) ORDER BY x.paid DESC) FROM expense_people x JOIN users u ON u.id=x.user_id WHERE x.expense_id=e.id AND x.paid>0) AS payers, NULL AS to_name, NULL::int AS to_id
    FROM expenses e LEFT JOIN expense_people p ON p.expense_id=e.id AND p.user_id=:me WHERE e.deleted_at IS NULL AND ${where}
    ${payWhere ? `UNION ALL SELECT 'payment', y.id, NULL, NULL, y.amount, y.currency, y.paid_on, 0, false, y.status, y.method, json_build_array(json_build_object('id', f.id, 'name', f.name, 'paid', y.amount)), t.name, t.id
    FROM payments y JOIN users f ON f.id=y.from_user JOIN users t ON t.id=y.to_user WHERE y.deleted_at IS NULL AND ${payWhere}` : ''}
  ) r ORDER BY day DESC, type DESC, id DESC LIMIT ${PAGE} OFFSET :skip`, { me, skip, ...a })
}
const count = v => { const n = Number(v ?? 0); need(Number.isSafeInteger(n) && n >= 0 && n < 1e6, 'Bad request'); return n }

// ---- mail ----
const smtp = () => nodemailer.createTransport({ service: 'gmail', auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } })
export const mailer = {
  async send(to, code) {
    need(process.env.SMTP_USER && process.env.SMTP_PASS, 'Email codes are not set up yet', 503)
    await smtp().sendMail({ from: `SmartSplit <${process.env.SMTP_USER}>`, to, subject: `Your SmartSplit security code: ${code}`,
        text: `Use this code to sign in to SmartSplit: ${code}\n\nThis code expires in 10 minutes. If you did not request it, you can safely ignore this email.`,
        html: `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:440px;border:1px solid #e3e8f1;border-radius:16px;border-collapse:separate;overflow:hidden;background:#ffffff;font-family:Inter,Arial,sans-serif;color:#0b1f44;font-size:15px;line-height:1.5">
<tr><td style="background:#0b1f44;color:#ffffff;padding:14px 20px;font-size:18px;font-weight:700">Smart<span style="color:#60a5fa">Split</span></td></tr>
<tr><td style="padding:20px 20px 0">Use this code to sign in:</td></tr>
<tr><td style="padding:12px 20px"><div style="background:#e6eefe;border-radius:12px;padding:14px;text-align:center;font-size:32px;font-weight:700;letter-spacing:8px">${code}</div></td></tr>
<tr><td style="padding:0 20px 18px;color:#52607a;font-size:13px">This code expires in <b>10 minutes</b>.</td></tr>
<tr><td style="border-top:1px solid #e3e8f1;background:#f5f7fb;padding:12px 20px;color:#52607a;font-size:12px">If you did not request it, you can safely ignore this email.</td></tr>
</table>` })
  },
  // tells the owner that something broke; the free host keeps logs for only an hour
  async alert(text) {
    if (process.env.SMTP_USER && process.env.SMTP_PASS) await smtp().sendMail({ from: `SmartSplit <${process.env.SMTP_USER}>`, to: process.env.SMTP_USER, subject: 'SmartSplit: something broke', text })
  },
}
let lastAlert = 0
// shortcut: at most one alert mail an hour from each running copy of the server; use a crash tool if that gets noisy
const report = async text => { console.error(text); if (Date.now() - lastAlert > 36e5) { lastAlert = Date.now(); await mailer.alert(text).catch(e => console.error(e.message)) } }

async function session(user_id) {
  const t = randomBytes(32).toString('hex')
  await all("INSERT INTO sessions(token_hash, user_id, expires_at) VALUES(:t, :user_id, now() + interval '90 days')", { t: hash(t), user_id })
  return { token: t, user: await profile(user_id) }
}
export let certs = { at: 0, keys: [] }
async function googleKeys() {
  if (Date.now() - certs.at > 36e5) {
    try { certs = { at: Date.now(), keys: (await (await fetch('https://www.googleapis.com/oauth2/v3/certs', { signal: AbortSignal.timeout(8000) })).json()).keys } }
    catch { throw new Bad('Could not reach Google. Try again.', 502) }
  }
  return certs.keys
}

const routes = []
// writes run inside one transaction; 'open' needs no login, 'raw' manages its own
const on = (method, path, fn, { open, raw } = {}) => routes.push({ method, path, fn, open, raw })

on('GET', '/health', () => ({ app: 'smartsplit', ok: true, version: 2, google: process.env.GOOGLE_CLIENT_ID || '' }), { open: true })
on('GET', '/', () => homePage, { open: true })
on('GET', '/privacy', () => privacyPage, { open: true })

// ---- sign in ----
on('POST', '/login/code', async ({ b, network }) => {
  const e = email(b.email), code = String(randomInt(1e6)).padStart(6, '0')
  await tx(async () => {
    await all("SELECT pg_advisory_xact_lock(7)") // two requests at once must not both pass the limits
    const n = await one("SELECT count(*) FILTER (WHERE email=:e) AS mine, count(*) FILTER (WHERE email=:e AND sent_at > now() - interval '1 minute') AS recent, count(*) FILTER (WHERE network=:network) AS near, count(*) AS total FROM login_codes WHERE sent_at > now() - interval '1 day'", { e, network })
    need(!n.recent, 'A code was just sent. Wait a minute.', 429)
    need(n.mine < 10 && n.near < 30 && n.total < 400, 'Too many codes today. Try again tomorrow.', 429)
    await all('INSERT INTO login_codes(email, network, code_hash) VALUES(:e, :network, :h)', { e, network, h: hash(`${e}:${code}`) })
  })
  await mailer.send(e, code)
  return { ok: true }
}, { open: true, raw: true })
on('POST', '/login/verify', async ({ b }) => {
  const e = email(b.email)
  // the try is counted before the code is compared, so parallel guesses cannot get extra ones
  const c = await one("UPDATE login_codes SET tries=tries+1 WHERE id=(SELECT id FROM login_codes WHERE email=:e ORDER BY id DESC LIMIT 1) AND used_at IS NULL AND tries<5 AND sent_at > now() - interval '10 minutes' RETURNING id, code_hash, tries", { e })
  need(c, 'That code has expired. Ask for a new one.', 401)
  need(timingSafeEqual(Buffer.from(c.code_hash), Buffer.from(hash(`${e}:${String(b.code)}`))), c.tries < 5 ? `That code is not right. You have ${5 - c.tries} ${c.tries === 4 ? 'try' : 'tries'} left.` : 'That code is not right. Ask for a new one.', 401)
  return tx(async () => {
    need(await one('UPDATE login_codes SET used_at=now() WHERE id=:id AND used_at IS NULL RETURNING id', { id: c.id }), 'That code was already used', 401)
    const u = await one('SELECT id, joined_at FROM users WHERE email=:e', { e })
    const fresh = !u?.joined_at
    const id = u?.id ?? (await one('INSERT INTO users(name, email) VALUES(:n, :e) RETURNING id', { n: e.split('@')[0].slice(0, 60), e })).id
    if (fresh) await all('UPDATE users SET joined_at=now() WHERE id=:id', { id })
    return { ...await session(id), fresh }
  })
}, { open: true, raw: true })
// The app opens Google in the browser. Google answers to /google/back, which hands the answer to the app.
// Only the phone that started has the secret, so an answer caught by another app or sent to another phone is useless.
on('POST', '/login/google/start', async ({ origin }) => {
  const client_id = process.env.GOOGLE_CLIENT_ID; need(client_id, 'Google sign-in is not set up yet')
  const secret = randomBytes(32).toString('base64url')
  return { secret, url: 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({ client_id, redirect_uri: origin + '/google/back', response_type: 'id_token', response_mode: 'form_post', scope: 'openid email profile', nonce: hash(secret), prompt: 'select_account' }) }
}, { open: true, raw: true })
on('POST', '/google/back', async ({ b }) => ({ redirect: 'smartsplit://google' + (b.id_token ? '?token=' + encodeURIComponent(b.id_token) : '') }), { open: true, raw: true })
on('POST', '/login/google', async ({ b }) => {
  const id = process.env.GOOGLE_CLIENT_ID; need(id, 'Google sign-in is not set up yet')
  const c = googleClaims(b.credential, id, await googleKeys())
  need(c.nonce === hash(String(b.secret)), 'Google sign-in could not be verified', 401)
  return tx(async () => {
    const known = await one('SELECT id FROM users WHERE google_sub=:s', { s: c.sub })
    if (known) return { ...await session(known.id), fresh: false }
    const e = email(c.email), name = String(c.name || e.split('@')[0]).slice(0, 60)
    const u = await one('SELECT id, google_sub, joined_at FROM users WHERE email=:e', { e })
    if (!u) return { ...await session((await one('INSERT INTO users(name, email, google_sub, joined_at) VALUES(:name, :e, :s, now()) RETURNING id', { name, e, s: c.sub })).id), fresh: true }
    // only Gmail and Workspace addresses prove the person owns the mailbox today
    need(!u.google_sub && (e.endsWith('@gmail.com') || c.hd), 'Sign in with an email code for this address.', 409)
    await all('UPDATE users SET google_sub=:s, joined_at=COALESCE(joined_at, now()) WHERE id=:id', { s: c.sub, id: u.id })
    return { ...await session(u.id), fresh: !u.joined_at }
  })
}, { open: true, raw: true })
on('POST', '/logout', async ({ token }) => { await all('DELETE FROM sessions WHERE token_hash=:token', { token }); return { ok: true } })

// ---- me ----
on('GET', '/home', ({ me }) => home(me))
on('GET', '/me', ({ me }) => profile(me))
on('PATCH', '/me', async ({ me, b }) => {
  if (b.name !== undefined) await all('UPDATE users SET name=:v WHERE id=:me', { v: str(b.name, 'your name', 60), me })
  if (b.phone !== undefined) await all('UPDATE users SET phone=:v WHERE id=:me', { v: b.phone ? phone(b.phone) : null, me })
  if (b.currency !== undefined) await all('UPDATE users SET currency=:v WHERE id=:me', { v: cur(b.currency), me })
  if (b.muted !== undefined) { need(Array.isArray(b.muted) && b.muted.every(k => Object.values(KINDS).includes(k)), 'Bad request'); await all('UPDATE users SET muted=:v WHERE id=:me', { v: [...new Set(b.muted)], me }) }
  return profile(me)
})
// one phone, one account: the address moves to whoever logged in last
on('POST', '/me/phone', async ({ token, b }) => {
  const t = b.push_token ? str(b.push_token, 'a phone address', 400) : null
  if (t) await all('UPDATE sessions SET push_token=NULL WHERE push_token=:t AND token_hash<>:token', { t, token })
  await all('UPDATE sessions SET push_token=:t WHERE token_hash=:token', { t, token }); return { ok: true }
})
on('GET', '/me/spending', async ({ me, q }) => {
  const currency = q.currency ? cur(q.currency) : (await profile(me)).currency, month = q.month ? day(q.month + '-01') : today().slice(0, 7) + '-01'
  const mine = 'FROM expenses e JOIN expense_people p ON p.expense_id=e.id AND p.user_id=:me WHERE e.deleted_at IS NULL AND p.share>0'
  return {
    currency, month: month.slice(0, 7),
    currencies: (await all(`SELECT DISTINCT e.currency ${mine} ORDER BY 1`, { me })).map(r => r.currency),
    months: await all(`SELECT to_char(e.spent_on, 'YYYY-MM') AS month, sum(p.share) AS amount, count(*) AS n ${mine} AND e.currency=:currency AND e.spent_on >= CAST(:month AS date) - interval '5 months' AND e.spent_on < CAST(:month AS date) + interval '1 month' GROUP BY 1 ORDER BY 1`, { me, currency, month }),
    categories: await all(`SELECT e.category, sum(p.share) AS amount ${mine} AND e.currency=:currency AND e.spent_on >= CAST(:month AS date) AND e.spent_on < CAST(:month AS date) + interval '1 month' GROUP BY 1 ORDER BY 2 DESC`, { me, currency, month }),
  }
})
on('GET', '/me/repeating', ({ me }) => all(`SELECT e.id, e.description, e.category, e.amount, e.currency, e.repeat_every, e.repeat_next, e.group_id, g.name AS group_name FROM expenses e LEFT JOIN groups g ON g.id=e.group_id WHERE e.repeat_next IS NOT NULL AND e.deleted_at IS NULL AND ${VISIBLE} ORDER BY e.repeat_next`, { me }))
on('DELETE', '/me', async ({ me }) => {
  await lock(null, [me])
  need(!(await myDebts(me)).length, 'Settle up with everyone before deleting your account', 409)
  need(!await one("SELECT 1 FROM payments WHERE from_user=:me AND status='waiting' AND deleted_at IS NULL", { me }), 'A payment of yours is still waiting for an answer', 409)
  await all("UPDATE payments SET status='confirmed', decided_at=now() WHERE to_user=:me AND status='waiting'", { me })
  await all("UPDATE users SET name='Deleted user', email=NULL, phone=NULL, google_sub=NULL, joined_at=NULL, deleted_at=now() WHERE id=:me", { me })
  await all('DELETE FROM sessions WHERE user_id=:me', { me }); await all('DELETE FROM friends WHERE user_id=:me OR friend_id=:me', { me })
  await all('DELETE FROM event_people WHERE user_id=:me', { me }); await all('UPDATE members SET left_at=now() WHERE user_id=:me AND left_at IS NULL', { me })
  return { ok: true }
})

// ---- friends ----
on('POST', '/friends', async ({ me, b }) => {
  let id
  if (b.phone && !b.email) {
    // mobile numbers are not checked, so a number two people typed cannot pick one of them
    const hit = await all('SELECT id FROM users WHERE phone=:p AND joined_at IS NOT NULL LIMIT 2', { p: phone(b.phone) })
    need(hit.length === 1, 'No single account has that number. Use their email instead.', 404); id = hit[0].id
  } else {
    const e = email(b.email)
    id = (await one('SELECT id FROM users WHERE email=:e', { e }))?.id ?? (await one('INSERT INTO users(name, email) VALUES(:n, :e) RETURNING id', { n: str(b.name || e.split('@')[0], 'their name', 60), e })).id
  }
  need(id !== me, "That is you. Enter a friend's email.")
  const p = await person(id)
  need(!await areFriends(me, [id]), `${first(p.name)} is already your friend`, 409)
  await befriend(me, [id]); await event('friend_added', me, plain([id]), { user: id })
  return p
})
on('GET', '/friends/:id', async ({ me, p: [id], q }) => {
  const shared = await all('SELECT g.id, g.name, g.kind, g.simplify FROM groups g JOIN members a ON a.group_id=g.id AND a.user_id=:me AND a.left_at IS NULL JOIN members b ON b.group_id=g.id AND b.user_id=:id ORDER BY g.id DESC', { me, id })
  const friend = await areFriends(me, [id])
  need(id !== me && (friend || shared.length), 'Not in your friends', 404)
  const with_ = d => (d.from === me && d.to === id) || (d.from === id && d.to === me), net = d => ({ currency: d.currency, net: d.from === me ? -d.amount : d.amount })
  const debts = await groupDebts(shared)
  const a = { id }
  return { ...await person(id), friend, outside: (await friendDebts(me)).filter(with_).map(net), groups: shared.map(({ simplify, ...g }) => ({ ...g, nets: debts.get(g.id).filter(with_).map(net) })),
    rows: await rows(me, 'e.group_id IS NULL AND p.user_id IS NOT NULL AND EXISTS(SELECT 1 FROM expense_people z WHERE z.expense_id=e.id AND z.user_id=:id)', 'y.group_id IS NULL AND ((y.from_user=:me AND y.to_user=:id) OR (y.from_user=:id AND y.to_user=:me))', a, count(q.skip)) }
})
on('DELETE', '/friends/:id', async ({ me, p: [id] }) => {
  await lock(null, [me, id])
  need(!(await friendDebts(me)).some(d => d.from === id || d.to === id), 'Settle up before removing this friend', 409)
  await all('DELETE FROM friends WHERE (user_id=:me AND friend_id=:id) OR (user_id=:id AND friend_id=:me)', { me, id })
  return { ok: true }
})
on('POST', '/remind', async ({ me, b }) => {
  const id = b.user_id, d = (await myDebts(me)).filter(d => d.from === id && d.to === me)
  need(d.length, 'They do not owe you anything', 409)
  await lock(null, [me])
  need(!await one("SELECT 1 FROM events WHERE kind='reminded' AND actor=:me AND CAST(data->>'user' AS int)=:id AND created_at > now() - interval '20 hours'", { me, id }), `You already reminded ${first((await person(id)).name)} today`, 429)
  await event('reminded', me, plain([id]), { user: id, amounts: Object.entries(d.reduce((a, x) => ({ ...a, [x.currency]: (a[x.currency] || 0) + x.amount }), {})) })
  return { ok: true }
})

// ---- groups ----
const code = () => randomBytes(5).toString('hex').toUpperCase()
async function groupView(me, id, skip = 0) {
  const g = await myGroup(me, id), debts = (await groupDebts([g])).get(id)
  const nets = await all('SELECT currency, u, sum(v) AS net FROM (SELECT currency, creditor AS u, amount AS v FROM debts WHERE group_id=:id UNION ALL SELECT currency, debtor, -amount FROM debts WHERE group_id=:id) x GROUP BY 1,2 HAVING sum(v)<>0', { id })
  return { ...g, archived: !!g.archived_at, expenses: (await one('SELECT count(*) AS n FROM expenses WHERE group_id=:id AND deleted_at IS NULL', { id })).n,
    members: (await members(id)).map(m => ({ ...m, nets: nets.filter(n => n.u === m.id).map(({ currency, net }) => ({ currency, net })) })), debts, rows: await rows(me, 'e.group_id=:id', 'y.group_id=:id', { id }, skip) }
}
on('POST', '/groups', async ({ me, b }) => {
  need(b.member_ids === undefined || (Array.isArray(b.member_ids) && b.member_ids.every(Number.isSafeInteger)), 'Bad request')
  const ids = [...new Set(b.member_ids || [])].filter(i => i !== me)
  need(await areFriends(me, ids), 'Add them as a friend first')
  const { id } = await one('INSERT INTO groups(name, kind, currency, invite, created_by) VALUES(:name, :kind, :currency, :invite, :me) RETURNING id', { name: str(b.name, 'a group name', 60), kind: from(b.kind || 'other', ['trip', 'home', 'couple', 'other']), currency: cur(b.currency || (await profile(me)).currency), invite: code(), me })
  await all('INSERT INTO members(group_id, user_id) SELECT :id, unnest(CAST(:ids AS int[]))', { id, ids: [me, ...ids] })
  await event('group_created', me, plain(ids), { group_id: id })
  return groupView(me, id)
})
const rejoin = (id, ids) => all('INSERT INTO members(group_id, user_id) SELECT :id, unnest(CAST(:ids AS int[])) ON CONFLICT (group_id, user_id) DO UPDATE SET left_at=NULL', { id, ids })
on('POST', '/groups/join', async ({ me, b }) => {
  const g = await one('SELECT id, name FROM groups WHERE invite=:c FOR NO KEY UPDATE', { c: String(b.code ?? '').replace(/\s/g, '').toUpperCase().slice(0, 20) })
  need(g, 'No group has that code. Check it with your friend.', 404)
  const ids = await activeIds(g.id)
  if (ids.includes(me)) return { id: g.id, name: g.name, already: true }
  await befriend(me, ids); await rejoin(g.id, [me])
  await event('group_joined', me, plain(ids), { group_id: g.id })
  return { id: g.id, name: g.name, already: false }
})
on('GET', '/groups/:id', ({ me, p: [id], q }) => groupView(me, id, count(q.skip)))
on('PATCH', '/groups/:id', async ({ me, p: [id], b }) => {
  await myGroup(me, id, true)
  const set = {}
  if (b.name !== undefined) set.name = str(b.name, 'a group name', 60)
  if (b.kind !== undefined) set.kind = from(b.kind, ['trip', 'home', 'couple', 'other'])
  if (b.currency !== undefined) set.currency = cur(b.currency)
  if (b.simplify !== undefined) set.simplify = !!b.simplify
  if (b.archived !== undefined) set.archived_at = b.archived ? new Date() : null
  if (b.usual_split !== undefined) {
    set.usual_split = from(b.usual_split, ['equal', 'percent', 'shares'])
    const ids = await activeIds(id), w = b.weights || {}, vals = ids.map(i => Number(w[i] ?? 0))
    if (set.usual_split !== 'equal') {
      need(vals.every(v => Number.isFinite(v) && v >= 0 && v <= 1000) && vals.some(Boolean), 'Enter a number for each person')
      need(set.usual_split !== 'percent' || Math.abs(vals.reduce((a, v) => a + v, 0) - 100) < 0.001, 'Percentages must add up to 100')
    }
    await all('UPDATE members m SET weight=t.w FROM unnest(CAST(:ids AS int[]), CAST(:vals AS numeric[])) t(u, w) WHERE m.group_id=:id AND m.user_id=t.u', { id, ids, vals: set.usual_split === 'equal' ? ids.map(() => null) : vals })
  }
  if (Object.keys(set).length) await all(`UPDATE groups SET ${Object.keys(set).map(k => `${k}=:${k}`).join(', ')} WHERE id=:id`, { ...set, id })
  return groupView(me, id)
})
on('POST', '/groups/:id/members', async ({ me, p: [id], b }) => {
  await myGroup(me, id, true)
  need(Array.isArray(b.user_ids) && b.user_ids.length && b.user_ids.every(Number.isSafeInteger), 'Pick at least one person')
  const ids = [...new Set(b.user_ids)]; need(await areFriends(me, ids), 'Add them as a friend first')
  const now = await activeIds(id), add = ids.filter(i => !now.includes(i))
  if (add.length) await rejoin(id, add)
  for (const i of add) { await befriend(i, now); await event('member_added', me, plain([...now, ...add]), { group_id: id, user: i }) }
  return groupView(me, id)
})
on('DELETE', '/groups/:id/members/:uid', async ({ me, p: [id, who] }) => {
  const g = await myGroup(me, id, true), ids = await activeIds(id)
  need(who === me || g.created_by === me || !ids.includes(g.created_by), 'Only the person who made this group can remove others', 403)
  need(ids.includes(who), 'Not in this group', 404)
  need(!(await groupDebts([g])).get(id).some(d => d.from === who || d.to === who), who === me ? 'Settle up before you leave' : `${first((await person(who)).name)} has to settle up first`, 409)
  need(!await one("SELECT 1 FROM payments WHERE group_id=:id AND status='waiting' AND deleted_at IS NULL AND (from_user=:who OR to_user=:who)", { id, who }), 'A payment is still waiting for an answer. Settle that first.', 409)
  // a removed person must not walk back in with the old code
  await all('UPDATE members SET left_at=now() WHERE group_id=:id AND user_id=:who', { id, who }); if (who !== me) await all('UPDATE groups SET invite=:c WHERE id=:id', { c: code(), id })
  await event(who === me ? 'member_left' : 'member_removed', me, plain(ids), { group_id: id, user: who })
  return { ok: true }
})
on('GET', '/groups/:id/totals', async ({ me, p: [id], q }) => {
  const g = await myGroup(me, id), month = q.month ? day(q.month + '-01') : null
  const w = "e.group_id=:id AND e.deleted_at IS NULL AND (CAST(:month AS date) IS NULL OR (e.spent_on >= CAST(:month AS date) AND e.spent_on < CAST(:month AS date) + interval '1 month'))", a = { id, month }
  return { currency: g.currency, month: q.month || null,
    months: (await all("SELECT DISTINCT to_char(spent_on, 'YYYY-MM') AS m FROM expenses WHERE group_id=:id AND deleted_at IS NULL ORDER BY 1 DESC LIMIT 12", { id })).map(r => r.m),
    spent: await all(`SELECT currency, sum(amount) AS amount, count(*) AS n FROM expenses e WHERE ${w} GROUP BY 1 ORDER BY 2 DESC`, a),
    people: await all(`SELECT e.currency, u.id, u.name, sum(p.paid) AS paid, sum(p.share) AS share FROM expenses e JOIN expense_people p ON p.expense_id=e.id JOIN users u ON u.id=p.user_id WHERE ${w} GROUP BY 1,2,3 ORDER BY 4 DESC, 2`, a),
    categories: await all(`SELECT e.currency, e.category, sum(e.amount) AS amount FROM expenses e WHERE ${w} GROUP BY 1,2 ORDER BY 3 DESC`, a) }
})
on('GET', '/groups/:id/search', async ({ me, p: [id], q }) => {
  await myGroup(me, id)
  const text = String(q.q ?? '').slice(0, 60).replace(/[\\%_]/g, '\\$&'), category = CATEGORIES.includes(q.category) ? q.category : null
  return rows(me, "e.group_id=:id AND e.description ILIKE '%'||:text||'%' AND (CAST(:category AS text) IS NULL OR e.category=:category)", '', { id, text, category }, count(q.skip))
})
on('GET', '/groups/:id/export', async ({ me, p: [id] }) => {
  await myGroup(me, id); const ms = await members(id)
  const cell = v => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s) && isNaN(s)) s = "'" + s; return `"${s.replaceAll('"', '""')}"` }, dec = n => (n / 100).toFixed(2)
  const out = [['Date', 'Description', 'Category', 'Currency', 'Amount', ...ms.map(m => m.name)]]
  const nets = await all("SELECT e.id, e.spent_on, e.description, e.category, e.currency, e.amount, json_object_agg(p.user_id, p.paid-p.share) AS net FROM expenses e JOIN expense_people p ON p.expense_id=e.id WHERE e.group_id=:id AND e.deleted_at IS NULL GROUP BY e.id ORDER BY e.spent_on, e.id", { id })
  for (const e of nets) out.push([e.spent_on, e.description, e.category, e.currency, dec(e.amount), ...ms.map(m => dec(e.net[m.id] || 0))])
  for (const p of await all("SELECT p.*, f.name AS f, t.name AS t FROM payments p JOIN users f ON f.id=p.from_user JOIN users t ON t.id=p.to_user WHERE p.group_id=:id AND p.deleted_at IS NULL AND p.status<>'refused' ORDER BY p.paid_on, p.id", { id }))
    out.push([p.paid_on, `${p.f} paid ${p.t}`, 'payment', p.currency, dec(p.amount), ...ms.map(m => dec(m.id === p.from_user ? p.amount : m.id === p.to_user ? -p.amount : 0))])
  return { csv: out.map(r => r.map(cell).join(',')).join('\r\n') }
})

// ---- expense routes ----
on('POST', '/expenses', async ({ me, b }) => {
  const request_id = uuid(b.request_id)
  await all('SELECT pg_advisory_xact_lock(hashtext(:k))', { k: `${me}:${request_id}` })
  const had = await one('SELECT * FROM expenses WHERE created_by=:me AND request_id=:request_id', { me, request_id })
  // the first try did arrive: same details means nothing to do, changed details means change that one
  if (had) { if (!had.deleted_at) await changeExpense(me, had, b); return expenseView(me, had.id) }
  if (b.group_id) await myGroup(me, b.group_id, true) // nobody can leave between the check and the save
  const { row, people } = await parseExpense(me, b); if (!row.group_id) await lock(null, people.map(p => p.user_id))
  const every = b.repeat ? from(b.repeat, ['weekly', 'monthly', 'yearly']) : null, d = Number(row.spent_on.slice(8))
  const id = await insertExpense(me, request_id, row, people, every ? { repeat_every: every, repeat_day: d, repeat_next: nextDate(row.spent_on, every, d) } : {})
  if (b.note) await all('INSERT INTO notes(expense_id, user_id, body, request_id) VALUES(:id, :me, :body, :r)', { id, me, body: str(b.note, 'a note', 500), r: request_id })
  if (every) await runRepeat(id)
  return expenseView(me, id)
})
on('GET', '/expenses/:id', ({ me, p: [id] }) => expenseView(me, id))
on('PUT', '/expenses/:id', async ({ me, p: [id], b }) => {
  const e = await myExpense(me, id, true)
  need(e.version === b.version, 'Someone changed this expense while you were editing. Check the latest version first.', 409)
  await lock(e.group_id, (await peopleOf(id)).map(p => p.user_id)); await changeExpense(me, e, b)
  return expenseView(me, id)
})
const setDeleted = del => async ({ me, p: [id] }) => {
  const e = await myExpense(me, id, true), people = await peopleOf(id)
  if (!!e.deleted_at === del) return { ok: true }
  await stillHere(e, people); await lock(e.group_id, people.map(p => p.user_id))
  await all(`UPDATE expenses SET deleted_at=${del ? 'now()' : 'NULL'}, version=version+1 WHERE id=:id`, { id })
  if (del) await writeDebts('expense_id', id, null, null, []); else await expenseDebts(id, e, people)
  await event(del ? 'expense_deleted' : 'expense_restored', me, await audience(e.group_id, people), { group_id: e.group_id, expense_id: id, description: e.description, amount: e.amount, currency: e.currency })
  return { ok: true }
}
on('DELETE', '/expenses/:id', setDeleted(true))
on('POST', '/expenses/:id/restore', setDeleted(false))
on('POST', '/expenses/:id/notes', async ({ me, p: [id], b }) => {
  const e = await myExpense(me, id), body = str(b.body, 'a note', 500)
  const made = await one('INSERT INTO notes(expense_id, user_id, body, request_id) VALUES(:id, :me, :body, :r) ON CONFLICT DO NOTHING RETURNING id', { id, me, body, r: uuid(b.request_id) })
  if (made) await event('note_added', me, await audience(e.group_id, (await peopleOf(id)).map(p => ({ ...p, paid: 0, share: 0 }))), { group_id: e.group_id, expense_id: id, description: e.description, body: body.slice(0, 80) })
  return expenseView(me, id)
})
on('PUT', '/expenses/:id/photo', async ({ me, p: [id], b }) => {
  const e = await myExpense(me, id), m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(typeof b.image === 'string' ? b.image : '')
  const image = m && Buffer.from(m[1], 'base64'); need(image?.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])), 'Send a photo')
  need(image.length <= 400000, 'That photo is too large', 413)
  await all('INSERT INTO photos VALUES(:id, :image, :me) ON CONFLICT (expense_id) DO UPDATE SET image=excluded.image, added_by=excluded.added_by', { id, image, me })
  await event('photo_added', me, [], { group_id: e.group_id, expense_id: id, description: e.description })
  return { ok: true }
})
on('GET', '/expenses/:id/photo', async ({ me, p: [id] }) => {
  await myExpense(me, id); const r = await one('SELECT image FROM photos WHERE expense_id=:id', { id }); need(r, 'No photo', 404)
  return { image: 'data:image/jpeg;base64,' + r.image.toString('base64') }
})
on('DELETE', '/expenses/:id/photo', async ({ me, p: [id] }) => { await myExpense(me, id); await all('DELETE FROM photos WHERE expense_id=:id', { id }); return { ok: true } })
on('DELETE', '/expenses/:id/repeat', async ({ me, p: [id] }) => { await myExpense(me, id); await all('UPDATE expenses SET repeat_every=NULL, repeat_next=NULL, repeat_day=NULL WHERE id=:id', { id }); return { ok: true } })

// ---- sharing one expense ----
on('POST', '/expenses/:id/share', async ({ me, p: [id] }) => {
  const e = await myExpense(me, id); need(!e.deleted_at, 'This expense was deleted', 409)
  const { share_token } = await one('UPDATE expenses SET share_token=COALESCE(share_token, :t) WHERE id=:id RETURNING share_token', { id, t: randomBytes(16).toString('base64url') })
  return { path: '/b/' + share_token }
})
on('DELETE', '/expenses/:id/share', async ({ me, p: [id] }) => { await myExpense(me, id); await all('UPDATE expenses SET share_token=NULL WHERE id=:id', { id }); return { ok: true } })
async function shared(t) {
  const e = /^[\w-]{22}$/.test(t) && await one('SELECT e.id, e.description, e.category, e.amount, e.currency, e.spent_on, g.name AS group_name FROM expenses e LEFT JOIN groups g ON g.id=e.group_id WHERE e.share_token=:t AND e.deleted_at IS NULL', { t })
  return e ? { ...e, people: (await peopleOf(e.id)).map(p => ({ name: first(p.name), paid: p.paid, share: p.share })) } : null
}
// the app opens a link: someone who may see the expense gets its id, anyone else gets the same view as the web page
on('GET', '/shared/:token', async ({ me, p: [t] }) => {
  const e = await shared(t); need(e, 'This expense was removed', 404)
  const mine = await one(`SELECT e.id FROM expenses e WHERE e.id=:id AND ${VISIBLE}`, { id: e.id, me }), { id, ...view } = e
  return mine ? { id } : { view }
})
on('GET', '/b/:token', async ({ p: [t] }) => linkPage(await shared(t), t), { open: true })

// ---- payments: a record of money paid elsewhere ----
const PAY = "SELECT p.*, f.name AS from_name, t.name AS to_name, g.name AS group_name FROM payments p JOIN users f ON f.id=p.from_user JOIN users t ON t.id=p.to_user LEFT JOIN groups g ON g.id=p.group_id"
async function myPayment(me, id, lockRow) { const s = await one(`${PAY} WHERE p.id=:id AND p.deleted_at IS NULL AND (p.from_user=:me OR p.to_user=:me OR p.group_id IN (SELECT group_id FROM members WHERE user_id=:me AND left_at IS NULL))${lockRow ? ' FOR UPDATE OF p' : ''}`, { id, me }); need(s, 'Payment not found', 404); return s }
const payView = async (me, id) => { const { request_id, ...p } = await myPayment(me, id); return p }
// paying is the receiver owing it back: it cancels the same amount of the payer's debt
const paymentDebts = (s, live) => writeDebts('payment_id', s.id, s.group_id, s.currency, live ? [{ from: s.to_user, to: s.from_user, amount: s.amount }] : [])
const payEvent = async (kind, me, s) => event(kind, me, plain(s.group_id ? [...await activeIds(s.group_id), s.from_user, s.to_user] : [s.from_user, s.to_user]), { group_id: s.group_id, payment_id: s.id, amount: s.amount, currency: s.currency, method: s.method, user: s.to_user, payer: s.from_user })
on('POST', '/payments', async ({ me, b }) => {
  const f = b.from_user, t = b.to_user, group_id = b.group_id ?? null, currency = cur(b.currency), request_id = uuid(b.request_id)
  need(Number.isSafeInteger(f) && Number.isSafeInteger(t) && f !== t && (f === me || t === me), 'You can only record your own payments', 403)
  need(Number.isSafeInteger(b.amount) && b.amount > 0 && b.amount <= 1e12, 'Enter an amount above zero')
  if (group_id) await myGroup(me, group_id, true); else await lock(null, [f, t])
  const had = await one('SELECT id FROM payments WHERE created_by=:me AND request_id=:request_id', { me, request_id }); if (had) return payView(me, had.id)
  const owed = (await open(me, group_id)).find(d => d.from === f && d.to === t && d.currency === currency)?.amount || 0
  need(b.amount <= owed, owed ? `Enter an amount up to ${rupees(owed, currency)}` : 'There is nothing to settle here', 409)
  const paid_on = day(b.paid_on); need(paid_on <= new Date(Date.now() + 14 * 36e5).toISOString().slice(0, 10), 'Pick a day that has already happened') // +14h: the earliest "today" on Earth
  // the receiver confirms; no account to confirm from means nobody to ask
  const status = t === me || !(await person(t)).joined ? 'confirmed' : 'waiting'
  const s = await one('INSERT INTO payments(group_id, from_user, to_user, amount, currency, method, paid_on, status, request_id, created_by) VALUES(:group_id, :f, :t, :amount, :currency, :method, :paid_on, :status, :request_id, :me) RETURNING *', { group_id, f, t, amount: b.amount, currency, method: from(b.method, ['upi', 'cash', 'bank', 'other'], 'Pick how it was paid'), paid_on, status, request_id, me })
  await paymentDebts(s, true); await payEvent('payment_added', me, s)
  return payView(me, s.id)
})
on('GET', '/payments/:id', ({ me, p: [id] }) => payView(me, id))
const decide = status => async ({ me, p: [id] }) => {
  const s = await myPayment(me, id, true); need(s.to_user === me, 'Only the person who was paid can answer', 403)
  if (s.status === status) return payView(me, id)
  need(s.status === 'waiting' || status === 'confirmed', 'You already answered this', 409) // "it arrived after all" is allowed, taking back a yes is a delete
  await lock(s.group_id, [s.from_user, s.to_user])
  await all('UPDATE payments SET status=:status, decided_at=now() WHERE id=:id', { status, id })
  await paymentDebts(s, status === 'confirmed'); await payEvent('payment_' + status, me, s)
  return payView(me, id)
}
on('POST', '/payments/:id/confirm', decide('confirmed'))
on('POST', '/payments/:id/refuse', decide('refused'))
on('DELETE', '/payments/:id', async ({ me, p: [id] }) => {
  const s = await myPayment(me, id, true); need(s.from_user === me || s.to_user === me, 'You can only delete your own payments', 403)
  await lock(s.group_id, [s.from_user, s.to_user])
  await all('UPDATE payments SET deleted_at=now() WHERE id=:id', { id }); await paymentDebts(s, false); await payEvent('payment_deleted', me, s)
  return { ok: true }
})

// ---- activity ----
on('GET', '/activity', async ({ me, q }) => ({
  waiting: q.before ? [] : await waitingFor(me),
  events: await all(`SELECT v.id, v.kind, v.actor, a.name AS actor_name, v.group_id, g.name AS group_name, v.expense_id, v.payment_id, v.data, p.net, v.created_at AS at, CAST(v.data->>'user' AS int) AS user_id, u.name AS user_name,
      CASE WHEN v.group_id IS NULL THEN (SELECT string_agg(split_part(o.name, ' ', 1), ', ' ORDER BY o.id) FROM event_people x JOIN users o ON o.id=x.user_id WHERE x.event_id=v.id AND x.user_id<>:me) END AS others
    FROM event_people p JOIN events v ON v.id=p.event_id JOIN users a ON a.id=v.actor LEFT JOIN groups g ON g.id=v.group_id LEFT JOIN users u ON u.id=CAST(v.data->>'user' AS int)
    WHERE p.user_id=:me AND p.event_id < :before AND (CAST(:g AS int) IS NULL OR v.group_id=:g OR (:g=0 AND v.group_id IS NULL)) ORDER BY p.event_id DESC LIMIT ${PAGE}`, { me, before: q.before ? count(q.before) : 2 ** 31, g: q.group === undefined ? null : count(q.group) }),
}))

// ---- nightly ----
// every balance must equal what the expenses and payments say; anything else is a bug worth waking up for
export const audit = () => all(`SELECT COALESCE(a.g, b.g) AS group_id, COALESCE(a.c, b.c) AS currency, COALESCE(a.u, b.u) AS user_id, COALESCE(a.v, 0) AS should_be, COALESCE(b.v, 0) AS is_now FROM
  (SELECT g, c, u, sum(v) v FROM (SELECT COALESCE(e.group_id, 0) g, e.currency c, p.user_id u, p.paid-p.share v FROM expenses e JOIN expense_people p ON p.expense_id=e.id WHERE e.deleted_at IS NULL
    UNION ALL SELECT COALESCE(group_id, 0), currency, from_user, amount FROM payments WHERE deleted_at IS NULL AND status<>'refused' UNION ALL SELECT COALESCE(group_id, 0), currency, to_user, -amount FROM payments WHERE deleted_at IS NULL AND status<>'refused') x GROUP BY 1,2,3) a
  FULL JOIN (SELECT g, c, u, sum(v) v FROM (SELECT COALESCE(group_id, 0) g, currency c, creditor u, amount v FROM debts UNION ALL SELECT COALESCE(group_id, 0), currency, debtor, -amount FROM debts) y GROUP BY 1,2,3) b ON a.g=b.g AND a.c=b.c AND a.u=b.u
  WHERE COALESCE(a.v, 0) <> COALESCE(b.v, 0)`)
on('GET', '/cron', async ({ bearer }) => {
  need(process.env.CRON_SECRET && bearer === process.env.CRON_SECRET, 'Not found', 404)
  const due = await all('SELECT id, description FROM expenses WHERE repeat_next<=:now AND deleted_at IS NULL', { now: today() })
  for (const e of due) await tx(() => runRepeat(e.id)).catch(x => report(`Repeating expense ${e.id} failed: ${x.stack}`))
  await all('DELETE FROM sessions WHERE expires_at<now()'); await all("DELETE FROM login_codes WHERE sent_at < now() - interval '2 days'")
  const wrong = await audit(); if (wrong.length) await report(`Balances do not match the expenses: ${JSON.stringify(wrong.slice(0, 20))}`)
  return { ok: true, repeated: due.length, wrong: wrong.length }
}, { open: true, raw: true })

export const app = express()
app.disable('x-powered-by')
app.use('/google/back', express.urlencoded({ extended: false, limit: '20kb' }))
app.use(express.json({ limit: '1mb', type: () => true }))
for (const r of routes) app[r.method.toLowerCase()](r.path, async (req, res) => {
  const p = Object.entries(req.params).map(([k, v]) => k === 'token' ? v : /^\d{1,9}$/.test(v) ? Number(v) : NaN)
  need(p.every(v => typeof v === 'string' || Number.isFinite(v)), 'Not found', 404)
  const bearer = (req.headers.authorization || '').replace('Bearer ', ''), token = hash(bearer)
  need(r.open || Number(req.headers['x-app']) >= MIN_APP, 'This version no longer works. Update SmartSplit.', 426)
  const me = r.open ? null : (await one('SELECT user_id FROM sessions WHERE token_hash=:token AND expires_at>now()', { token }))?.user_id
  need(r.open || me, 'Please log in again', 401)
  const b = req.body ?? {}; need(typeof b === 'object' && !Array.isArray(b), 'Bad request')
  // Vercel sets x-real-ip itself, so a caller cannot fake it there
  const go = () => r.fn({ me, token, bearer, p, q: req.query, b, origin: `${req.headers['x-forwarded-proto'] || req.protocol}://${req.headers.host}`, network: hash(String(req.headers['x-real-ip'] || req.socket.remoteAddress)) })
  const out = await (r.raw || r.method === 'GET' ? go() : tx(go))
  res.set('cache-control', 'no-store')
  if (out?.redirect) res.redirect(303, out.redirect)
  else if (out?.html) res.status(out.status).set({ 'x-robots-tag': 'noindex', 'referrer-policy': 'no-referrer', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:" }).type('html').send(out.html)
  else res.json(out)
})
app.use((req, res) => res.status(404).json({ error: 'Not found' }))
app.use(async (e, req, res, next) => {
  const status = e instanceof Bad ? e.status : e.status || (/^22|^23/.test(e.code || '') ? 400 : 500) // Postgres rejected the value itself
  if (status >= 500 && !(e instanceof Bad)) await report(`${req.method} ${req.path}\n${e.stack}`)
  res.status(status).json({ error: e instanceof Bad ? e.message : e.type === 'entity.too.large' ? 'That photo is too large' : status < 500 ? 'Bad request' : 'Something broke on our side. Try again in a few minutes.' })
})

// Vercel's Express preset loads this file and needs a default export
export default app
