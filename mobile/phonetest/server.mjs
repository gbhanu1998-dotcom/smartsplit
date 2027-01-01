// the real server with sample data, for walk.py: needs DATABASE_URL of an empty Postgres
import { randomUUID as id } from 'node:crypto'
import { createRequire } from 'node:module'
const B = new URL('../../backend/', import.meta.url).pathname, express = createRequire(B + 'app.mjs')('express')
const { migrate } = await import(B + 'migrate.mjs'); await migrate()
const { app, mailer } = await import(B + 'app.mjs')
export const inbox = {}; mailer.send = async (to, code) => { inbox[to] = code; console.log('CODE', to, code) }
process.env.GOOGLE_CLIENT_ID = 'test' // shows the button; Google itself says no
const web = express()
web.get('/_code/:e', (q, r) => r.json(inbox[q.params.e] || ''))
web.use(app)
const srv = web.listen(3222); await new Promise(r => srv.on('listening', r))
const call = async (t, m, p, b) => { const r = await fetch('http://127.0.0.1:3222' + p, { method: m, headers: { authorization: 'Bearer ' + t, 'x-app': '4', 'x-real-ip': 'seed' }, body: b && JSON.stringify(b) }), j = await r.json(); if (!r.ok) throw new Error(`${m} ${p} ${JSON.stringify(j)}`); return j }
const login = async name => { const e = name.split(' ')[0].toLowerCase() + '@gmail.com'; await call('', 'POST', '/login/code', { email: e }); const s = await call('', 'POST', '/login/verify', { email: e, code: inbox[e] }); await call(s.token, 'PATCH', '/me', { name }); return { t: s.token, id: s.user.id, e } }
const [me, asha, ravi, meera, kiran] = [await login('Bhanu Sekhar'), await login('Asha Reddy'), await login('Ravi Kumar'), await login('Meera Nair'), await login('Kiran Rao')]
for (const f of [asha, ravi, meera, kiran]) await call(me.t, 'POST', '/friends', { email: f.e })
const day = n => new Date(Date.now() + 5.5 * 36e5 - n * 864e5).toISOString().slice(0, 10), P = (...u) => u.map(x => ({ user_id: x.id }))
const grp = (name, kind, ...u) => call(me.t, 'POST', '/groups', { name, kind, member_ids: u.map(x => x.id) })
const add = (who, g, description, category, rupees, ago, people, extra = {}) => call(who.t, 'POST', '/expenses', { request_id: id(), group_id: g?.id ?? null, description, category, amount: rupees * 100, currency: 'INR', spent_on: day(ago), split: 'equal', people: P(...people), ...extra })
const old = await grp('Diwali party', 'other', asha, meera, kiran), flat = await grp('Flat 302', 'home', kiran), goa = await grp('Goa trip', 'trip', asha, ravi)
const sweets = await add(me, old, 'Sweets and snacks', 'food', 1200, 54, [me, meera]); const pay = await call(meera.t, 'POST', '/payments', { request_id: id(), group_id: old.id, from_user: meera.id, to_user: me.id, amount: 60000, currency: 'INR', method: 'upi', paid_on: day(0) })
await add(meera, null, 'Coffee', 'food', 320, 10, [me, meera]); await add(me, null, 'Movie tickets', 'fun', 760, 8, [me, meera]); await add(me, null, 'Dinner at home', 'food', 840, 4, [me, meera])
await add(me, flat, 'WiFi bill', 'utilities', 1180, 5, [me, kiran], { repeat: 'monthly' })
const hotel = await add(ravi, goa, 'Hotel, 2 nights', 'travel', 12450, 2, [me, asha, ravi]); await add(asha, goa, 'Scooter rental', 'transport', 1800, 2, [me, asha, ravi]); const beach = await add(me, goa, 'Beach dinner', 'food', 4680, 2, [me, asha, ravi])
await call(me.t, 'PUT', `/expenses/${beach.id}`, { version: 1, description: 'Beach dinner', category: 'food', amount: 486000, currency: 'INR', spent_on: day(2), split: 'equal', people: P(me, asha, ravi) })
const auto = await add(asha, goa, 'Auto to the beach', 'transport', 240, 3, [me, asha, ravi]); await call(asha.t, 'DELETE', `/expenses/${auto.id}`)
await call(asha.t, 'POST', `/expenses/${hotel.id}/notes`, { body: 'Does this include the extra bed?', request_id: id() })
const sh = await call(me.t, 'POST', `/expenses/${hotel.id}/share`)
// Bhanu signs in again on the phone, and codes are limited to one a minute
const db = new (createRequire(B + 'app.mjs')('pg').Client)(process.env.DATABASE_URL); await db.connect(); await db.query('DELETE FROM login_codes'); await db.end()
console.log('READY', JSON.stringify({ me, ravi, goa: goa.id, flat: flat.id, old: old.id, hotel: hotel.id, auto: auto.id, pay: pay.id, meera: meera.id, share: sh.path }))
