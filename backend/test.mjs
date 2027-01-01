// needs a throwaway Postgres: sh pgtest.sh
import assert from 'node:assert/strict'
import { randomUUID as id, generateKeyPairSync, createSign } from 'node:crypto'
import pg from 'pg'
process.env.CRON_SECRET = 'cron-secret'; delete process.env.SMTP_USER; delete process.env.FCM_SERVICE_ACCOUNT
const errors = []; console.error = e => errors.push(String(e?.stack || e))
const db = new pg.Client(process.env.DATABASE_URL); await db.connect()
const sql = async (s, a) => (await db.query(s, a)).rows
await sql("CREATE TABLE users(id int, name text); INSERT INTO users VALUES(1,'from the old version')"); await sql('CREATE TABLE settlements(id int)')
const { migrate } = await import('./migrate.mjs')
assert.deepEqual(await migrate(), ['001_clean_start.sql']); assert.deepEqual(await migrate(), [])
assert.equal((await sql('SELECT name FROM old_v1.users'))[0].name, 'from the old version') // moved aside, not lost
const { app, mailer, close, audit, certs } = await import('./app.mjs'), { push } = await import('./push.mjs'), { nextDate, settle } = await import('./logic.mjs')
const inbox = {}, phones = []; mailer.send = async (to, code) => { inbox[to] = code }; push.test = true; push.send = async m => { phones.push(...m); return m.filter(x => x.token === 'gone').map(x => x.token) }
const server = app.listen(0); await new Promise(r => server.on('listening', r))
const base = `http://127.0.0.1:${server.address().port}`; let pass = 0; const fails = [], hit = new Set(), net = { ip: '1.1.1.1' }
const check = (name, ok, extra = '') => ok ? pass++ : fails.push(`${name} ${extra}`)
async function call(u, method, path, b, h = {}) {
  hit.add(method + ' ' + path.split('?')[0].replace(/\/\d+/g, '/:id').replace(/\/[\w-]{22}$/, '/:token'))
  const r = await fetch(base + path, { method, headers: { authorization: `Bearer ${u?.token || ''}`, 'x-app': '4', 'x-real-ip': net.ip, ...h }, body: b && JSON.stringify(b) })
  const t = await r.text(); let j; try { j = JSON.parse(t) } catch { j = t } return { s: r.status, j }
}
const is = async (name, want, ...a) => { const r = await call(...a); check(name, r.s === want, `[got ${r.s} ${r.j.error || ''}, want ${want}]`); return r.j }
const says = async (name, want, ...a) => { const r = await call(...a); check(name, r.j.error?.includes(want), `[got "${r.j.error}"]`) }
const login = async (n, e = n + '@q.in') => { net.ip = n; const k = await call(null, 'POST', '/login/code', { email: e }); if (k.s !== 200) process.stderr.write(JSON.stringify(k) + '\n'); const r = await call(null, 'POST', '/login/verify', { email: e, code: inbox[e.toLowerCase()] }); if (r.s !== 200) { process.stderr.write(JSON.stringify(r) + errors.join('\n')); process.exit(1) } const j = r.j; await call(j, 'PATCH', '/me', { name: n }); return { ...j, id: j.user.id } }
const today = new Date(Date.now() + 5.5 * 36e5).toISOString().slice(0, 10)

// ---- login
const ravi = await login('Ravi'), asha = await login('Asha'), me = await login('Bhanu'), out = await login('Outsider')
check('first login is fresh', ravi.fresh === true); net.ip = 'z'
await says('bad email', 'does not look right', null, 'POST', '/login/code', { email: 'x@y' })
await is('code sent', 200, null, 'POST', '/login/code', { email: 'n@q.in' }); await says('too soon', 'Wait a minute', null, 'POST', '/login/code', { email: 'n@q.in' })
const bad = inbox['n@q.in'] === '000000' ? '111111' : '000000'
await says('wrong code counts down', '4 tries left', null, 'POST', '/login/verify', { email: 'n@q.in', code: bad })
for (let i = 0; i < 4; i++) await is('wrong ' + i, 401, null, 'POST', '/login/verify', { email: 'n@q.in', code: bad })
await says('right code is dead after 5 tries', 'expired', null, 'POST', '/login/verify', { email: 'n@q.in', code: inbox['n@q.in'] })
await sql("UPDATE login_codes SET sent_at = now() - interval '11 minutes' WHERE email='n@q.in'")
await is('new code', 200, null, 'POST', '/login/code', { email: 'n@q.in' }); await is('capital letters fine', 200, null, 'POST', '/login/verify', { email: ' N@Q.in ', code: inbox['n@q.in'] }); await is('once only', 401, null, 'POST', '/login/verify', { email: 'n@q.in', code: inbox['n@q.in'] })
net.ip = 'flood'; let got = 0; for (let i = 0; i < 33; i++) got += (await call(null, 'POST', '/login/code', { email: `f${i}@q.in` })).s === 200
check('one network stops at 30 a day', got === 30, got); net.ip = 'other'; await is('others still get codes', 200, null, 'POST', '/login/code', { email: 'ok@q.in' })
check('no plain codes or sessions stored', !(await sql('SELECT code_hash h FROM login_codes UNION SELECT token_hash FROM sessions')).some(r => r.h.length !== 64))
await is('google off until set up', 400, null, 'POST', '/login/google', {}); await is('old app is told to update', 426, me, 'GET', '/home', null, { 'x-app': '3' }); await is('no login', 401, { token: 'x' }, 'GET', '/home')
// Google: our own key stands in for Google's
{ const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 }), b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url'); certs.at = Date.now() + 1e9; certs.keys = [{ ...publicKey.export({ format: 'jwk' }), kid: 'k' }]
  const sign = (c, alg = 'RS256') => { const t = b64({ alg, kid: 'k' }) + '.' + b64({ iss: 'https://accounts.google.com', aud: 'our-app', exp: Date.now() / 1000 + 600, sub: 'g1', email: 'gita@gmail.com', email_verified: true, name: 'Gita', ...c }); return t + '.' + createSign('RSA-SHA256').update(t).sign(privateKey, 'base64url') }
  await is('google start off until set up', 400, null, 'POST', '/login/google/start'); process.env.GOOGLE_CLIENT_ID = 'our-app'
  const s = await is('google start', 200, null, 'POST', '/login/google/start'), u = new URL(s.url), nonce = u.searchParams.get('nonce'), go = (c, secret = s.secret) => call(null, 'POST', '/login/google', { credential: sign({ nonce, ...c }), secret })
  check('google comes back to us', u.host === 'accounts.google.com' && u.searchParams.get('redirect_uri') === base + '/google/back' && !s.url.includes(s.secret))
  const back = async body => (await fetch(base + '/google/back', { method: 'POST', redirect: 'manual', body: new URLSearchParams(body) })).headers.get('location')
  check('answer goes to the app', await back({ id_token: 'a.b.c' }) === 'smartsplit://google?token=a.b.c'); check('cancelled goes to the app', await back({ error: 'access_denied' }) === 'smartsplit://google')
  const g = await go({}); check('google login', g.s === 200 && g.j.fresh && g.j.user.name === 'Gita'); check('google again', (await go({ email: 'new@gmail.com' })).j.user.id === g.j.user.id)
  for (const [n, c, x] of [['other phone', {}, 'guess'], ['no secret', {}, null], ['another app', { aud: 'x' }], ['expired', { exp: 1 }], ['not google', { iss: 'x' }], ['unverified mail', { email_verified: false }], ['no nonce', { nonce: undefined }]]) check('google refuses ' + n, (await go(c, x === undefined ? s.secret : x)).s === 401)
  check('google joins a gmail account', (await go({ sub: 'g2', email: (await login('Hari', 'hari@gmail.com')).user.email })).s === 200); await login('Ina', 'ina@work.in'); check('google does not take over other mail', (await go({ sub: 'g3', email: 'ina@work.in' })).s === 409)
  delete process.env.GOOGLE_CLIENT_ID }
const tmp = await login('Tmp'); await is('logout', 200, tmp, 'POST', '/logout'); await is('dead after logout', 401, tmp, 'GET', '/me')
await says('mobile', '10 digit', me, 'PATCH', '/me', { phone: '12' }); await is('mobile ok', 200, ravi, 'PATCH', '/me', { phone: '+91 98765 43210' }); await is('empty name', 400, me, 'PATCH', '/me', { name: ' ' })

for (const [path, has] of [['/', 'Google account'], ['/privacy', 'Delete account']]) { const r = await fetch(base + path), t = await r.text(); check('web page ' + path, r.status === 200 && r.headers.get('content-type').includes('html') && t.includes(has)) }

// ---- friends and groups
await is('add by mobile', 200, me, 'POST', '/friends', { phone: '9876543210' }); await says('twice', 'already your friend', me, 'POST', '/friends', { email: 'ravi@q.in' }); await says('self', 'That is you', me, 'POST', '/friends', { email: 'bhanu@q.in' }); await is('unknown mobile', 404, me, 'POST', '/friends', { phone: '9000000000' })
await is('add Asha', 200, me, 'POST', '/friends', { email: 'asha@q.in' }); const meera = await is('add someone not here yet', 200, me, 'POST', '/friends', { name: 'Meera', email: 'meera@q.in' }); check('not joined', meera.joined === false)
await says('group name', 'Enter a group name', me, 'POST', '/groups', { name: '' }); await is('stranger into group', 400, me, 'POST', '/groups', { name: 'x', member_ids: [out.id] })
const g = await is('group', 200, me, 'POST', '/groups', { name: 'Goa trip', kind: 'trip', member_ids: [ravi.id] }); check('code', /^[0-9A-F]{10}$/.test(g.invite))
await is('bad code', 404, asha, 'POST', '/groups/join', { code: 'nope' }); check('joins', (await is('join', 200, asha, 'POST', '/groups/join', { code: g.invite.toLowerCase() })).already === false); check('already in', (await call(asha, 'POST', '/groups/join', { code: g.invite })).j.already === true)
const P = (...u) => u.map(x => ({ user_id: x.id ?? x })), X = (o = {}) => ({ request_id: id(), group_id: g.id, description: 'Hotel', category: 'travel', amount: 1245000, currency: 'INR', spent_on: '2026-12-30', split: 'equal', people: P(me, asha, ravi), ...o })
await call(ravi, 'POST', '/me/phone', { push_token: 'ravi-phone' }); await call(asha, 'POST', '/me/phone', { push_token: 'asha-phone' }); await call(me, 'POST', '/me/phone', { push_token: 'my-phone' })

// ---- the same numbers as the design
const hotel = await is('Ravi adds', 200, ravi, 'POST', '/expenses', X()); check('told on the phone', phones.some(p => p.token === 'my-phone' && p.body === 'Ravi added Hotel, ₹12,450.00. You borrowed ₹4,150.00.' && p.open === `/expense/${hotel.id}`), JSON.stringify(phones)); check('not told about your own', !phones.some(p => p.token === 'ravi-phone'))
await is('Asha adds', 200, asha, 'POST', '/expenses', X({ description: 'Scooter rental', category: 'transport', amount: 180000 })); const beach = await is('I add', 200, me, 'POST', '/expenses', X({ description: 'Beach dinner', category: 'food', amount: 486000, note: 'Best prawns' })); check('note kept', beach.notes[0].body === 'Best prawns')
let v = await is('group view', 200, me, 'GET', `/groups/${g.id}`); const debt = (v_, a, b) => v_.debts.find(d => d.from === a.id && d.to === b.id)?.amount
check('simplified', v.debts.length === 2 && debt(v, me, ravi) === 151000 && debt(v, asha, ravi) === 457000, JSON.stringify(v.debts)); check('rows', v.rows.length === 3 && v.rows.find(r => r.id === hotel.id).net === -415000 && v.rows[0].payers[0].name)
check('nets', v.members.find(m => m.id === ravi.id).nets[0].net === 608000)
v = await is('simplify off', 200, me, 'PATCH', `/groups/${g.id}`, { simplify: false }); check('plain debts', v.debts.length === 3 && debt(v, me, ravi) === 253000 && debt(v, asha, me) === 102000); await call(me, 'PATCH', `/groups/${g.id}`, { simplify: true })
let h = await is('home', 200, me, 'GET', '/home'); check('home', h.totals[0].owe === 151000 && h.totals[0].owed === 0 && h.groups[0].lines.length === 1 && h.groups[0].expenses === 3 && h.people.find(p => p.id === ravi.id).parts[0].net === -151000)
const tot = await is('totals', 200, me, 'GET', `/groups/${g.id}/totals`); check('totals', tot.spent[0].amount === 1911000 && tot.people.find(p => p.id === me.id).share === 637000 && tot.categories[0].category === 'travel' && tot.months[0] === '2026-12'); check('empty month', (await is('totals month', 200, me, 'GET', `/groups/${g.id}/totals?month=2026-11`)).spent.length === 0)
check('search', (await is('search', 200, me, 'GET', `/groups/${g.id}/search?q=hot`)).length === 1 && (await call(me, 'GET', `/groups/${g.id}/search?q=%25`)).j.length === 0 && (await call(me, 'GET', `/groups/${g.id}/search?q=&category=food`)).j.length === 1)

// ---- saving: retries, clashes, bad input
const x = X({ description: 'Cab', amount: 120000 }), c1 = await is('save', 200, me, 'POST', '/expenses', x), c2 = await is('same again', 200, me, 'POST', '/expenses', x); check('counts once', c1.id === c2.id && c2.version === 1)
const c3 = await is('changed between tries', 200, me, 'POST', '/expenses', { ...x, amount: 130000 }); check('changes the first one', c3.id === c1.id && c3.amount === 130000)
const two = await Promise.all([1, 2, 3].map(() => call(me, 'POST', '/expenses', { ...x, request_id: 'aaaaaaaa-0000-4000-8000-000000000001' }))); check('three at once make one', new Set(two.map(r => r.j.id)).size === 1 && two.every(r => r.s === 200), JSON.stringify(two.map(r => r.s)))
await is('edit', 200, ravi, 'PUT', `/expenses/${c1.id}`, { ...x, amount: 120000, version: c3.version }); await says('second editor', 'while you were editing', me, 'PUT', `/expenses/${c1.id}`, { ...x, version: c3.version })
const hist = (await is('detail', 200, me, 'GET', `/expenses/${c1.id}`)).history; check('history', hist[0].kind === 'expense_edited' && hist[0].data.was === 130000 && hist[0].data.amount === 120000)
for (const [n, m, o] of [['zero', 'above zero', { amount: 0 }], ['no name', 'what it was for', { description: ' ' }], ['nobody', 'at least one', { people: [] }], ['outsider', 'in the group', { people: P(me, out) }], ['payers', 'add up', { payers: [{ user_id: me.id, amount: 5 }] }], ['exact', 'add up', { split: 'exact', people: [{ user_id: me.id, value: 5 }] }], ['percent', 'add up to 100', { split: 'percent', people: [{ user_id: me.id, value: 50 }] }], ['items', 'at least one item', { split: 'items', items: [] }], ['too many items', 'more than', { split: 'items', items: [{ name: 'a', amount: 9e9, user_ids: [me.id] }] }], ['date', 'Pick a date', { spent_on: '2026-02-30' }], ['currency', 'Pick a currency', { currency: 'JPY' }], ['request', 'Bad', { request_id: 'x' }]]) await says(n, m, me, 'POST', '/expenses', X(o))
await says('friend split needs two', 'at least one', me, 'POST', '/expenses', X({ group_id: null, people: P(me) })); await says('not a friend', 'friend first', me, 'POST', '/expenses', X({ group_id: null, people: P(me, out) }))
const it = await is('items', 200, me, 'POST', '/expenses', X({ description: 'Items', amount: 120000, split: 'items', people: undefined, items: [{ name: 'Fare', amount: 90000, user_ids: [me.id, asha.id, ravi.id] }, { name: 'Luggage', amount: 20000, user_ids: [asha.id] }] })); check('tax in proportion', it.people.find(p => p.user_id === asha.id).share === 54546, JSON.stringify(it.people))
const many = await is('two payers', 200, me, 'POST', '/expenses', X({ description: 'Two paid', amount: 10000, split: 'shares', people: [{ user_id: me.id, value: 1 }, { user_id: ravi.id, value: 2 }], payers: [{ user_id: me.id, amount: 4000 }, { user_id: asha.id, amount: 6000 }] })); check('typed shares kept', many.people.find(p => p.user_id === ravi.id).typed === 2)

// ---- delete, bring back, notes, photo, link
await is('delete', 200, asha, 'DELETE', `/expenses/${it.id}`); check('gone from balances', (await audit()).length === 0); await says('edit deleted', 'Restore', me, 'PUT', `/expenses/${it.id}`, X({ version: 2 })); await is('restore', 200, me, 'POST', `/expenses/${it.id}/restore`); await is('delete again', 200, me, 'DELETE', `/expenses/${it.id}`); await is('and again', 200, me, 'DELETE', `/expenses/${it.id}`)
await call(me, 'DELETE', `/expenses/${many.id}`); await call(me, 'DELETE', `/expenses/${c1.id}`); await call(me, 'DELETE', `/expenses/${two[0].j.id}`)
const nid = id(); await is('note', 200, asha, 'POST', `/expenses/${hotel.id}/notes`, { body: 'Extra bed?', request_id: nid }); check('note once', (await call(asha, 'POST', `/expenses/${hotel.id}/notes`, { body: 'Extra bed?', request_id: nid })).j.notes.length === 1)
const jpg = 'data:image/jpeg;base64,' + Buffer.concat([Buffer.from([255, 216, 255]), Buffer.alloc(500)]).toString('base64')
await is('photo', 200, me, 'PUT', `/expenses/${hotel.id}/photo`, { image: jpg }); check('same photo back', (await call(asha, 'GET', `/expenses/${hotel.id}/photo`)).j.image === jpg); await is('not a photo', 400, me, 'PUT', `/expenses/${hotel.id}/photo`, { image: 'data:image/jpeg;base64,AAAA' }); await is('too big', 413, me, 'PUT', `/expenses/${hotel.id}/photo`, { image: 'data:image/jpeg;base64,' + Buffer.concat([Buffer.from([255, 216, 255]), Buffer.alloc(4e5)]).toString('base64') }); await is('photo off', 200, me, 'DELETE', `/expenses/${hotel.id}/photo`); await is('no photo', 404, me, 'GET', `/expenses/${hotel.id}/photo`)
const evil = await is('evil name', 200, me, 'POST', '/expenses', X({ description: '<script>x</script>', amount: 300 })); const link = (await is('share', 200, me, 'POST', `/expenses/${evil.id}/share`)).path; check('same link again', (await call(ravi, 'POST', `/expenses/${evil.id}/share`)).j.path === link)
let page = (await is('web page', 200, null, 'GET', link, null, { 'x-app': '' })); check('page is safe and has no emails', !page.includes('<script') && page.includes('&#60;script') && !page.includes('@q.in') && page.includes('₹1.00') && page.includes('og:title'))
check('link in the app', (await is('shared', 200, ravi, 'GET', link.replace('/b/', '/shared/'))).id === evil.id); const ov = (await is('shared, not in it', 200, out, 'GET', link.replace('/b/', '/shared/'))); check('outsider view', !ov.id && !ov.view.id && ov.view.people.length === 3)
await is('stop sharing', 200, me, 'DELETE', `/expenses/${evil.id}/share`); await is('link dead', 404, null, 'GET', link); const l2 = (await call(me, 'POST', `/expenses/${evil.id}/share`)).j.path; check('new link differs', l2 !== link); await call(me, 'DELETE', `/expenses/${evil.id}`); await is('deleted expense, dead link', 404, null, 'GET', l2); await is('guess', 404, null, 'GET', '/b/aaaaaaaaaaaaaaaaaaaaaa')

// ---- settle up
const pay = (o = {}) => ({ request_id: id(), group_id: g.id, from_user: me.id, to_user: ravi.id, amount: 100000, currency: 'INR', method: 'cash', paid_on: today, ...o })
await says('too much', 'up to ₹1,510.00', me, 'POST', '/payments', pay({ amount: 200000 })); await says('zero payment', 'above zero', me, 'POST', '/payments', pay({ amount: 0 })); await says('others', 'your own', me, 'POST', '/payments', pay({ from_user: asha.id })); await says('method', 'how it was paid', me, 'POST', '/payments', pay({ method: 'gold' })); await says('future', 'already happened', me, 'POST', '/payments', pay({ paid_on: '2099-01-01' }))
phones.length = 0; const b1 = pay(), p1 = await is('pay part', 200, me, 'POST', '/payments', b1); await is('pay part again', 200, me, 'POST', '/payments', b1); check('waiting, once', p1.status === 'waiting' && debt((await call(me, 'GET', `/groups/${g.id}`)).j, me, ravi) === 51000); check('asks Ravi', phones.length === 1 && phones[0].title === 'Did ₹1,000.00 arrive?', JSON.stringify(phones))
check('Ravi is asked at home and in activity', (await call(ravi, 'GET', '/home')).j.waiting[0].id === p1.id && (await call(ravi, 'GET', '/activity')).j.waiting.length === 1)
await is('payer cannot confirm', 403, me, 'POST', `/payments/${p1.id}/confirm`); await is('refuse', 200, ravi, 'POST', `/payments/${p1.id}/refuse`); check('debt is back', debt((await call(me, 'GET', `/groups/${g.id}`)).j, me, ravi) === 151000); await is('arrived after all', 200, ravi, 'POST', `/payments/${p1.id}/confirm`); await says('cannot refuse a yes', 'already answered', ravi, 'POST', `/payments/${p1.id}/refuse`)
const race = await Promise.all([1, 2].map(() => call(me, 'POST', '/payments', pay({ amount: 51000 })))); check('two at once cannot overpay', race.filter(r => r.s === 200).length === 1, race.map(r => r.s)); await is('nothing left', 409, me, 'POST', '/payments', pay())
const p2 = race.find(r => r.s === 200).j; await is('take back', 200, me, 'DELETE', `/payments/${p2.id}`); await is('gone', 404, me, 'GET', `/payments/${p2.id}`); check('owed again', debt((await call(me, 'GET', `/groups/${g.id}`)).j, me, ravi) === 51000)
check('receiver records, no question', (await is('Ravi records Asha', 200, ravi, 'POST', '/payments', pay({ from_user: asha.id, amount: 457000, method: 'upi' }))).status === 'confirmed'); await is('outsider sees no payment', 404, out, 'GET', `/payments/${p1.id}`)
const dinner = await is('outside a group', 200, me, 'POST', '/expenses', X({ group_id: null, description: 'Coffee', amount: 64000, people: P(me, meera) })); const fr = await is('friend page', 200, me, 'GET', `/friends/${meera.id}`); check('friend page', fr.outside[0].net === 32000 && fr.rows[0].id === dinner.id)
await says('open balance keeps a friend', 'Settle up', me, 'DELETE', `/friends/${meera.id}`); await is('remind', 200, me, 'POST', '/remind', { user_id: meera.id }); await says('once a day', 'already reminded', me, 'POST', '/remind', { user_id: meera.id }); await is('nothing owed', 409, me, 'POST', '/remind', { user_id: ravi.id })
check('no account, counts at once', (await is('collect', 200, me, 'POST', '/payments', pay({ group_id: null, from_user: meera.id, to_user: me.id, amount: 32000 }))).status === 'confirmed'); await is('remove friend', 200, me, 'DELETE', `/friends/${meera.id}`)

// ---- group rules
const last = await is('Bhanu pays the rest', 200, me, 'POST', '/payments', pay({ amount: 51000 })); await says('cannot leave while a payment waits', 'still waiting', me, 'DELETE', `/groups/${g.id}/members/${me.id}`); await call(me, 'DELETE', `/payments/${last.id}`)
await says('cannot leave owing', 'Settle up before', me, 'DELETE', `/groups/${g.id}/members/${me.id}`); await says('not the maker', 'Only the person', ravi, 'DELETE', `/groups/${g.id}/members/${asha.id}`); await is('remove', 200, me, 'DELETE', `/groups/${g.id}/members/${asha.id}`)
await is('old code is dead', 404, asha, 'POST', '/groups/join', { code: g.invite }); await is('removed sees nothing', 404, asha, 'GET', `/groups/${g.id}`); await says('someone left', 'has left', me, 'PUT', `/expenses/${hotel.id}`, X({ version: 1, people: P(me, ravi) })); await is('add back', 200, me, 'POST', `/groups/${g.id}/members`, { user_ids: [asha.id] })
await says('percent weights', 'up to 100', me, 'PATCH', `/groups/${g.id}`, { usual_split: 'percent', weights: { [me.id]: 50 } }); check('weights', (await is('usual split', 200, me, 'PATCH', `/groups/${g.id}`, { usual_split: 'percent', weights: { [me.id]: 50, [asha.id]: 25, [ravi.id]: 25 } })).members.find(m => m.id === me.id).weight === 50)
check('archive', (await is('archive', 200, me, 'PATCH', `/groups/${g.id}`, { archived: true })).archived === true); const csv = (await is('export', 200, me, 'GET', `/groups/${g.id}/export`)).csv; check('csv', csv.includes('"Hotel"') && csv.includes('"Bhanu paid Ravi"'))

// ---- repeats
await is('repeat from the past', 200, me, 'POST', '/expenses', X({ description: 'WiFi bill', spent_on: nextDate(nextDate(today, 'weekly').replace(/^/, ''), 'weekly') && new Date(Date.parse(today) - 15 * 864e5).toISOString().slice(0, 10), repeat: 'weekly' }))
const wifi = await sql("SELECT id, spent_on::text d, repeat_next::text n FROM expenses WHERE description='WiFi bill' ORDER BY id"); check('catches up', wifi.length === 3 && wifi.filter(w => w.n).length === 1 && wifi[2].n > today, JSON.stringify(wifi))
await sql('UPDATE expenses SET repeat_next=$1 WHERE id=$2', [today, wifi[2].id]); await is('nightly needs its key', 404, null, 'GET', '/cron'); const night = await is('nightly', 200, null, 'GET', '/cron', null, { authorization: 'Bearer cron-secret' }); check('one more, balances right', night.repeated === 1 && night.wrong === 0 && (await is('repeating', 200, me, 'GET', '/me/repeating')).length === 1, JSON.stringify(night))
const live = (await call(me, 'GET', '/me/repeating')).j[0]; await is('stop', 200, me, 'DELETE', `/expenses/${live.id}/repeat`); check('stopped', (await call(me, 'GET', '/me/repeating')).j.length === 0)
check('month ends', nextDate('2026-01-31', 'monthly') === '2026-02-28' && nextDate('2026-02-28', 'monthly', 31) === '2026-03-31' && nextDate('2028-02-29', 'yearly') === '2029-02-28')

// ---- activity, settings, spending, privacy
const act = (await is('activity', 200, me, 'GET', '/activity')).events; check('newest first, with who and where', act.every((e, i) => !i || e.id < act[i - 1].id) && act.find(e => e.expense_id === hotel.id && e.kind === 'expense_added').net === -415000 && act.some(e => e.group_name === 'Goa trip' && e.actor_name === 'Ravi'))
check('older page', (await call(me, 'GET', `/activity?before=${act.at(-1).id}`)).j.events.every(e => e.id < act.at(-1).id)); check('one group', (await call(me, 'GET', `/activity?group=${g.id}`)).j.events.every(e => e.group_id === g.id)); check('no group', (await call(me, 'GET', '/activity?group=0')).j.events.every(e => !e.group_id)); check('outsider sees nothing', (await call(out, 'GET', '/activity')).j.events.length === 0)
await is('mute', 200, me, 'PATCH', '/me', { muted: ['new'] }); await is('mute nonsense', 400, me, 'PATCH', '/me', { muted: ['x'] }); phones.length = 0; await call(ravi, 'POST', '/expenses', X({ amount: 300 })); check('muted stays quiet, others told', !phones.some(p => p.token === 'my-phone') && phones.some(p => p.token === 'asha-phone'))
await call(asha, 'POST', '/me/phone', { push_token: 'gone' }); await call(ravi, 'POST', '/expenses', X({ amount: 300 })); await new Promise(r => setTimeout(r, 50)); check('dead phone forgotten', !(await sql("SELECT 1 FROM sessions WHERE push_token='gone'")).length)
const sp = await is('spending', 200, me, 'GET', '/me/spending?month=2026-12'); check('spending', sp.months.at(-1).month === '2026-12' && sp.categories.length > 1)
for (const [m, p] of [['GET', `/groups/${g.id}`], ['PATCH', `/groups/${g.id}`], ['GET', `/groups/${g.id}/totals`], ['GET', `/groups/${g.id}/search`], ['GET', `/groups/${g.id}/export`], ['POST', `/groups/${g.id}/members`], ['GET', `/expenses/${hotel.id}`], ['PUT', `/expenses/${hotel.id}`], ['DELETE', `/expenses/${hotel.id}`], ['POST', `/expenses/${hotel.id}/restore`], ['POST', `/expenses/${hotel.id}/share`], ['DELETE', `/expenses/${hotel.id}/share`], ['DELETE', `/expenses/${hotel.id}/repeat`], ['POST', `/payments/${p1.id}/confirm`], ['DELETE', `/payments/${p1.id}`], ['GET', `/friends/${me.id}`]]) await is('outsider ' + m + ' ' + p, 404, out, m, p, m === 'GET' || m === 'DELETE' ? undefined : {})
await says('outsider note', 'not found', out, 'POST', `/expenses/${hotel.id}/notes`, { body: 'x', request_id: id() }); await is('odd id', 404, me, 'GET', '/expenses/abc'); await is('odd body', 400, me, 'POST', '/expenses', [1]); await is('nowhere', 404, me, 'GET', '/nowhere'); await is('privacy', 200, null, 'GET', '/privacy'); await is('health', 200, null, 'GET', '/health')
await says('delete account owing', 'Settle up', ravi, 'DELETE', '/me'); const solo = await login('Solo'); await is('delete account', 200, solo, 'DELETE', '/me'); await is('logged out', 401, solo, 'GET', '/me'); await sql('DELETE FROM login_codes'); const back = await login('Solo'); check('can come back as new', back.id !== solo.id && back.fresh)
check('the database refuses wrong sums', await sql("UPDATE expenses SET amount=amount+1 WHERE id=" + hotel.id).then(() => false, e => e.code === '23514')); check('balances match everything', (await audit()).length === 0, JSON.stringify(await audit()))

// random groups: money never appears or disappears
let seed = 11; const rnd = n => (seed = seed * 16807 % 2147483647) % n
for (let k = 0; k < 300; k++) { const rows = Array.from({ length: 1 + rnd(12) }, () => { const a = 1 + rnd(6); return { debtor: a, creditor: 1 + (a + rnd(5)) % 6, amount: 1 + rnd(99999) } }).filter(r => r.debtor !== r.creditor); const sum = (l, f, t, u) => l.reduce((s, r) => s + (r[t] === u ? r.amount : 0) - (r[f] === u ? r.amount : 0), 0); for (const s of [true, false]) { const o = settle(rows, s); for (let u = 1; u <= 6; u++) if (sum(rows, 'debtor', 'creditor', u) !== sum(o, 'from', 'to', u)) { check('settle', false, JSON.stringify(rows)); k = 999 } if (s && o.length > 5) check('too many payments', false) } }
console.log(`calls covered: ${hit.size}\npassed ${pass}, failed ${fails.length}`); fails.forEach(f => console.log('FAIL', f)); if (errors.length) console.log('server errors:', errors.slice(0, 5))
server.close(); await close(); await db.end(); process.exit(fails.length || errors.length ? 1 : 0)
