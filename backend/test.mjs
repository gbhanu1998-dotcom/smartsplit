// needs a throwaway Postgres: DATABASE_URL=postgres://... node test.mjs
delete process.env.ANTHROPIC_API_KEY; process.env.CRON_SECRET = 'cron-secret'
const logs = []; console.error = e => { logs.push(String(e?.message || e)); process.stderr.write('ERR ' + (e?.stack || e) + '\n') }
const { app, mailer, init, close } = await import('./app.mjs')
const inbox = {}; mailer.send = async (to, code) => { inbox[to] = code }
await init()
const server = app.listen(0); await new Promise(r => server.on('listening', r))
const base = `http://127.0.0.1:${server.address().port}`
let pass = 0; const fails = []
const check = (name, ok, extra = '') => ok ? pass++ : fails.push(`${name} ${extra}`)
const hit = new Set()
async function call(t, method, path, b, raw) {
  hit.add(method + ' ' + path.split('?')[0].replace(/\/\d+/g, '/:id'))
  try {
    const r = await fetch(base + path, { method, headers: { authorization: `Bearer ${t}` }, body: raw ?? (b && JSON.stringify(b)) })
    return { s: r.status, j: await r.json() }
  } catch (e) { return { s: 0, j: { error: e.cause?.code || e.message } } }
}
const is = async (name, want, ...a) => { const r = await call(...a); check(name, r.s === want, `[got ${r.s} ${r.j.error || ''}, want ${want}]`); return r.j }
const login = async (email, name) => { await call('', 'POST', '/login/code', { email }); return (await call('', 'POST', '/login/verify', { email, name, code: inbox[email] })).j }
const user = n => login(`${n}@q.in`, n)
const [a, b, c, z] = [await user('a'), await user('b'), await user('c'), await user('z')]
const [A, B, C] = [a, b, c].map(u => u.user.id), T = a.token
const grp = async (name, ids = [B, C]) => { for (const e of ['b', 'c']) await call(T, 'POST', '/friends', { email: e + '@q.in' }); return (await call(T, 'POST', '/groups', { name, currency: 'INR', member_ids: ids })).j }
const P = (...ids) => ids.map(user_id => ({ user_id }))
const X = (g, o = {}) => ({ group_id: g?.id ?? null, description: 'x', amount: 3000, currency: 'INR', date: '2026-12-01', split_type: 'equal', people: P(A, B, C), ...o })
const g = await grp('Main')

// accounts
await is('health', 200, '', 'GET', '/health')
await is('bad email', 400, '', 'POST', '/login/code', { email: 'nope' })
await is('code sent', 200, '', 'POST', '/login/code', { email: 'n@q.in' })
check('code is 6 digits', /^\d{6}$/.test(inbox['n@q.in']))
await is('resend too soon', 429, '', 'POST', '/login/code', { email: 'n@q.in' })
const wrong = inbox['n@q.in'] === '000000' ? '111111' : '000000'
for (let i = 0; i < 5; i++) await is('wrong code ' + i, 401, '', 'POST', '/login/verify', { email: 'n@q.in', code: wrong })
await is('right code after 5 wrong tries is dead', 401, '', 'POST', '/login/verify', { email: 'n@q.in', code: inbox['n@q.in'] })
await call('', 'POST', '/login/code', { email: 'once@q.in' })
await is('code works', 200, '', 'POST', '/login/verify', { email: 'ONCE@q.in', code: inbox['once@q.in'] })
await is('code works once', 401, '', 'POST', '/login/verify', { email: 'once@q.in', code: inbox['once@q.in'] })
await is('password login is gone', 404, '', 'POST', '/login', { email: 'a@q.in', password: 'x' })
await is('me', 200, T, 'GET', '/me')
await is('bad upi', 400, T, 'PATCH', '/me', { upi: 'x' })
await is('bad currency', 400, T, 'PATCH', '/me', { currency: 'rupee' })
const tmp = await login('tmp@q.in', 'tmp')
await is('logout', 200, tmp.token, 'POST', '/logout'); await is('token dead after logout', 401, tmp.token, 'GET', '/me')
await is('set mobile', 200, b.token, 'PATCH', '/me', { phone: '+91 98765 43210' })
await is('bad mobile', 400, b.token, 'PATCH', '/me', { phone: '123' })
await call(b.token, 'PATCH', '/me', { upi: 'bee@okbank' })
const found = (await call(z.token, 'POST', '/friends', { phone: '9876543210' })).j
check('find by mobile', found.id === B, JSON.stringify(found))
check('UPI hidden from someone with nothing shared', found.upi === '', found.upi)
await call(z.token, 'DELETE', `/friends/${B}`)
await is('unknown mobile', 404, z.token, 'POST', '/friends', { phone: '9000000000' })

// every protected route rejects anonymous
for (const [m, p] of [['GET','/me'],['PATCH','/me'],['POST','/logout'],['GET','/friends'],['POST','/friends'],['DELETE','/friends/1'],['GET','/groups'],['POST','/groups'],['POST','/groups/join'],['GET','/groups/1'],['PATCH','/groups/1'],['POST','/groups/1/members'],['DELETE','/groups/1/members/1'],['POST','/groups/1/convert'],['GET','/groups/1/export'],['GET','/expenses'],['POST','/expenses'],['GET','/expenses/1'],['PUT','/expenses/1'],['DELETE','/expenses/1'],['POST','/expenses/1/restore'],['POST','/expenses/1/comments'],['POST','/expenses/1/receipt'],['GET','/expenses/1/receipt'],['POST','/receipts/scan'],['GET','/balances'],['GET','/settlements'],['POST','/settlements'],['POST','/settlements/1/confirm'],['POST','/settlements/1/reject'],['POST','/remind'],['GET','/recurring'],['DELETE','/recurring/1'],['DELETE','/me'],['GET','/activity'],['GET','/charts'],['GET','/rates']]) await is('anon ' + m + ' ' + p, 401, 'junk', m, p)

// outsider cannot reach anything by id
const e1 = (await call(T, 'POST', '/expenses', X(g, { notes: 'secret' }))).j
for (const [m, p, body] of [['GET',`/groups/${g.id}`],['PATCH',`/groups/${g.id}`,{name:'p'}],['POST',`/groups/${g.id}/members`,{email:'z@q.in'}],['DELETE',`/groups/${g.id}/members/${A}`],['POST',`/groups/${g.id}/convert`,{to:'USD'}],['GET',`/groups/${g.id}/export`],['GET',`/settlements?group_id=${g.id}`],['GET',`/expenses/${e1.id}`],['PUT',`/expenses/${e1.id}`,X(g)],['DELETE',`/expenses/${e1.id}`],['POST',`/expenses/${e1.id}/restore`],['POST',`/expenses/${e1.id}/comments`,{text:'hi'}],['POST',`/expenses/${e1.id}/receipt`,{image:'data:image/png;base64,aGk='}],['GET',`/expenses/${e1.id}/receipt`]]) await is('outsider ' + m + ' ' + p, 404, z.token, m, p, body)
check('outsider charts empty', (await call(z.token, 'GET', `/charts?group_id=${g.id}`)).j.category.length === 0)
check('outsider list empty', (await call(z.token, 'GET', `/expenses?group_id=${g.id}`)).j.length === 0)
await is('outsider settle', 404, z.token, 'POST', '/settlements', { group_id: g.id, from_user: z.user.id, to_user: A, amount: 1, currency: 'INR' })
await is('outsider remind', 404, z.token, 'POST', '/remind', { user_id: A })

// friends and groups happy paths
await is('add self', 400, T, 'POST', '/friends', { email: 'a@q.in' })
await is('friends list', 200, T, 'GET', '/friends'); await is('groups list', 200, T, 'GET', '/groups')
await is('join bad code', 404, z.token, 'POST', '/groups/join', { code: 'NOPE' })
await is('remove friend with debt', 409, T, 'DELETE', `/friends/${B}`)
await is('leave with debt', 409, b.token, 'DELETE', `/groups/${g.id}/members/${B}`)
await is('rename group', 200, T, 'PATCH', `/groups/${g.id}`, { name: 'Main2', simplify: false, archived: true })
await is('add member by email', 200, T, 'POST', `/groups/${g.id}/members`, { email: 'new@q.in', name: 'New' })

// split types and validation
const amounts = async o => (await call(T, 'POST', '/expenses', X(g, o))).j.shares?.map(s => s.amount)
check('equal', String(await amounts({ amount: 10000 })) === '3334,3333,3333')
check('1 paisa 3 ways', String(await amounts({ amount: 1 })) === '1,0,0')
check('exact', String(await amounts({ split_type: 'exact', people: [{ user_id: A, value: 1000 }, { user_id: B, value: 2000 }] })) === '1000,2000')
check('percent thirds', (await amounts({ split_type: 'percent', people: [{ user_id: A, value: 33.33 }, { user_id: B, value: 33.33 }, { user_id: C, value: 33.34 }] }))?.reduce((x, y) => x + y) === 3000)
check('shares', String(await amounts({ split_type: 'shares', people: [{ user_id: A, value: 2 }, { user_id: B, value: 1 }] })) === '2000,1000')
check('items', String(await amounts({ split_type: 'items', items: [{ name: 'k', amount: 1000, user_ids: [A, B] }] })) === '1500,1500')
for (const [name, o] of Object.entries({ zero: { amount: 0 }, negative: { amount: -5 }, fraction: { amount: 10.5 }, huge: { amount: 1e13 }, string: { amount: '100' }, 'exact mismatch': { split_type: 'exact', people: [{ user_id: A, value: 1 }] }, 'percent 99': { split_type: 'percent', people: [{ user_id: A, value: 99 }] }, 'shares all zero': { split_type: 'shares', people: [{ user_id: A, value: 0 }] }, 'negative share': { split_type: 'shares', people: [{ user_id: A, value: -1 }, { user_id: B, value: 2 }] }, 'twice': { people: P(A, A) }, 'nobody': { people: [] }, 'stranger': { people: P(A, z.user.id) }, 'payers short': { payers: [{ user_id: A, amount: 1 }] }, 'payer twice': { payers: [{ user_id: A, amount: 1500 }, { user_id: A, amount: 1500 }] }, 'no description': { description: '  ' }, 'long description': { description: 'x'.repeat(121) }, 'bad type': { split_type: 'magic' }, 'items over total': { split_type: 'items', items: [{ amount: 4000, user_ids: [A] }] }, 'bad date': { date: '12/01/2026' }, 'month 13': { date: '2026-13-01' }, '31 February': { date: '2026-02-31' } })) await is('reject ' + name, 400, T, 'POST', '/expenses', X(g, o))
// malformed payloads must be 4xx, never 500 or a dropped connection
for (const [name, path, body, raw] of [['not json', '/expenses', null, '{'], ['people null entry', '/expenses', X(g, { people: [null] })], ['people not array', '/expenses', X(g, { people: 'all' })], ['payers not array', '/expenses', X(g, { payers: 'me', people: P(A) })], ['payers object', '/expenses', X(g, { payers: { length: 1 } })], ['items not array', '/expenses', X(g, { split_type: 'items', items: 'x' })], ['member_ids not array', '/groups', { name: 'n', currency: 'INR', member_ids: 5 }], ['group_id string junk', '/expenses', X({ id: 'abc' })], ['object group_id', '/expenses', X({ id: {} })], ['array body', '/login/code', []], ['huge id', '/groups/99999999999/convert', { to: 'USD' }], ['9MB body', '/expenses', null, 'a'.repeat(9e6)]]) {
  const r = await call(T, 'POST', path, body, raw); check('malformed ' + name, r.s >= 400 && r.s < 500, `[got ${r.s} ${r.j.error}]`)
}
await is('sql-ish search', 200, T, 'GET', `/expenses?q=${encodeURIComponent("' OR 1=1 --")}`)
await is('search filters', 200, T, 'GET', `/expenses?q=x&category=general&from=2026-01-01&to=2026-12-31&friend_id=${B}`)

// lifecycle
check('UPI visible in a shared group', (await call(T, 'GET', `/groups/${g.id}`)).j.members.find(m => m.id === B).upi === 'bee@okbank')
const g2 = await grp('Life'), e2 = (await call(T, 'POST', '/expenses', X(g2, { client_id: 'k1' }))).j
check('retry no duplicate', (await call(T, 'POST', '/expenses', X(g2, { client_id: 'k1' }))).j.id === e2.id)
await is('get expense', 200, T, 'GET', `/expenses/${e2.id}`); await is('edit', 200, T, 'PUT', `/expenses/${e2.id}`, X(g2, { amount: 6000 }))
await is('comment', 200, b.token, 'POST', `/expenses/${e2.id}/comments`, { text: 'ok' }); await is('empty comment', 400, b.token, 'POST', `/expenses/${e2.id}/comments`, { text: ' ' })
await is('receipt up', 200, T, 'POST', `/expenses/${e2.id}/receipt`, { image: 'data:image/png;base64,aGk=' }); await is('receipt down', 200, T, 'GET', `/expenses/${e2.id}/receipt`)
await is('receipt not image', 400, T, 'POST', `/expenses/${e2.id}/receipt`, { image: 'data:text/html;base64,aGk=' })
await is('scan without key', 503, T, 'POST', '/receipts/scan', { image: 'data:image/png;base64,aGk=' })
await is('delete', 200, T, 'DELETE', `/expenses/${e2.id}`); await is('restore', 200, T, 'POST', `/expenses/${e2.id}/restore`)
const s1 = (await call(b.token, 'POST', '/settlements', { group_id: g2.id, from_user: B, to_user: A, amount: 2000, currency: 'INR' })).j
check('payer record is pending', s1.status === 'pending')
await is('payer cannot self-confirm', 404, b.token, 'POST', `/settlements/${s1.id}/confirm`); await is('reject', 200, T, 'POST', `/settlements/${s1.id}/reject`); await is('decide twice', 409, T, 'POST', `/settlements/${s1.id}/confirm`)
await is('third party payment', 403, T, 'POST', '/settlements', { group_id: g2.id, from_user: B, to_user: C, amount: 1, currency: 'INR' })
await is('pay self', 403, T, 'POST', '/settlements', { from_user: A, to_user: A, amount: 1, currency: 'INR' })
await is('balances', 200, T, 'GET', '/balances'); await is('settlements', 200, T, 'GET', '/settlements'); await is('activity', 200, T, 'GET', '/activity'); await is('charts', 200, T, 'GET', '/charts'); await is('remind', 200, T, 'POST', '/remind', { user_id: B })
const csv0 = (await call(T, 'POST', '/expenses', X(g2, { description: '=HYPERLINK("x")' })), (await call(T, 'GET', `/groups/${g2.id}/export`)).j.csv)
check('csv formula neutralised', csv0.includes(`"'=HYPERLINK(""x"")"`))

// ex-member: history changes must not put a debt on someone who left
const g3 = await grp('Leaver', [B]), e3 = (await call(T, 'POST', '/expenses', X(g3, { people: P(A, B) }))).j
const s3 = (await call(T, 'POST', '/settlements', { group_id: g3.id, from_user: B, to_user: A, amount: 1500, currency: 'INR' })).j
await is('leave when settled', 200, b.token, 'DELETE', `/groups/${g3.id}/members/${B}`)
await call(T, 'DELETE', `/expenses/${e3.id}`)
const dv = (await call(T, 'GET', `/groups/${g3.id}`)).j.debts
check('deleting old expense creates no debt with an ex-member', !dv.length, JSON.stringify(dv.map(d => [d.from, d.to, d.amount])))

// pending duplicates, and history edits after deletion or a member leaving
const g7 = await grp('Guards', [B]), e7 = (await call(T, 'POST', '/expenses', X(g7, { people: P(A, B) }))).j
const pay = { group_id: g7.id, from_user: B, to_user: A, amount: 1500, currency: 'INR' }
const p7 = (await call(b.token, 'POST', '/settlements', pay)).j
await is('second pending payment refused', 409, b.token, 'POST', '/settlements', pay)
await call(T, 'POST', `/settlements/${p7.id}/confirm`)
await call(T, 'DELETE', `/expenses/${e7.id}`)
await is('edit deleted expense refused', 409, T, 'PUT', `/expenses/${e7.id}`, X(g7, { people: P(A, B) }))

// big saved default split must not break the group
const g4 = await grp('Default')
await call(T, 'PATCH', `/groups/${g4.id}`, { default_split: { type: 'shares', values: Object.fromEntries(Array.from({ length: 300 }, (_, i) => [i, 1234567])) } })
await is('group opens after oversized default split', 200, T, 'GET', `/groups/${g4.id}`); await is('group list after oversized default split', 200, b.token, 'GET', '/groups')
await call(T, 'PATCH', `/groups/${g4.id}`, { default_split: null })

// currency conversion
const g5 = await grp('Fx')
await call(T, 'POST', '/expenses', X(g5, { amount: 10001 }))
await call(T, 'POST', '/settlements', { group_id: g5.id, from_user: B, to_user: A, amount: 3334, currency: 'INR' }); await call(T, 'POST', '/settlements', { group_id: g5.id, from_user: C, to_user: A, amount: 3333, currency: 'INR' })
check('settled before convert', !(await call(T, 'GET', `/groups/${g5.id}`)).j.debts.length)
await call(T, 'POST', `/groups/${g5.id}/convert`, { to: 'USD', rates: { INR: 0.0119 } })
const left = (await call(T, 'GET', `/groups/${g5.id}`)).j.debts
check('settled group stays settled after convert', !left.length, JSON.stringify(left.map(d => [d.from, d.to, d.amount])))
const r = await call(T, 'POST', `/groups/${g5.id}/convert`, { to: 'EUR', rates: { USD: 'Infinity' } })
check('infinite rate rejected', r.s >= 400, `[got ${r.s}]`)
await is('group still readable after bad rate', 200, T, 'GET', `/groups/${g5.id}`)
const ex = (await call(T, 'GET', `/expenses?group_id=${g5.id}`)).j[0]
check('amount still a number after bad rate', Number.isFinite(ex?.amount) && ex.amount > 0, `[amount=${ex?.amount} ${ex?.currency}]`)
await is('rates endpoint bad code', 400, T, 'GET', '/rates?from=x&to=y')

// recurring
const ist = new Date(Date.now() + 5.5 * 36e5), twoMonthsAgo = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth() - 2, 1)).toISOString().slice(0, 10)
const rec = async (desc) => (await call(T, 'POST', '/expenses', X(null, { description: desc, people: P(A, B), date: twoMonthsAgo, repeat: 'monthly', client_id: desc }))).j
const count = async q => (await call(T, 'GET', '/expenses?q=' + q)).j.length
await rec('rentone'); check('recurring backfills 3 months', await count('rentone') === 3, `[${await count('rentone')}]`)
const list = (await call(T, 'GET', '/recurring')).j; await is('stop recurring', 200, T, 'DELETE', `/recurring/${list[0].id}`)
await rec('renttwo'); check('new repeat after stopping one still backfills', await count('renttwo') === 3, `[got ${await count('renttwo')} of 3]`)

// ledger invariant under random load, then settle everything
const g6 = await grp('Random'); let seed = 7; const rnd = n => (seed = (seed * 48271) % 2147483647) % n
for (let i = 0; i < 300; i++) {
  const ids = [A, B, C].filter(() => rnd(3)); if (!ids.length) ids.push(A)
  const type = ['equal', 'percent', 'shares'][rnd(3)], amt = 1 + rnd(1e6)
  const vals = type === 'percent' ? ids.map((_, k) => k ? 0 : 100) : ids.map(() => 1 + rnd(5))
  await call(T, 'POST', '/expenses', X(g6, { amount: amt, split_type: type, payers: [{ user_id: [A, B, C][rnd(3)], amount: amt }], people: ids.map((user_id, k) => ({ user_id, value: vals[k] })) }))
}
for (const simplify of [true, false]) {
  await call(T, 'PATCH', `/groups/${g6.id}`, { simplify })
  const net = {}; for (const d of (await call(T, 'GET', `/groups/${g6.id}`)).j.debts) { net[d.from] = (net[d.from] || 0) - d.amount; net[d.to] = (net[d.to] || 0) + d.amount }
  const truth = {}; for (const e of (await call(T, 'GET', `/expenses?group_id=${g6.id}`)).j) { for (const p of e.payers) truth[p.user_id] = (truth[p.user_id] || 0) + p.amount; for (const s of e.shares) truth[s.user_id] = (truth[s.user_id] || 0) - s.amount }
  check(`balances match raw ledger (simplify=${simplify})`, [A, B, C].every(u => (net[u] || 0) === (truth[u] || 0)), JSON.stringify([net, truth]))
}

// invited person keeps their history when they first sign in
const invited = (await call(T, 'POST', '/friends', { email: 'later@q.in', name: 'Later' })).j
const later = await login('later@q.in')
check('invited account is claimed', later.user.id === invited.id && later.user.name === 'Later', JSON.stringify(later.user))

// account deletion
await is('delete refused while money is owed', 409, T, 'DELETE', '/me')
const d = await login('d@q.in', 'Dee'), gd = (await call(d.token, 'POST', '/groups', { name: 'D', currency: 'INR' })).j
await call(z.token, 'POST', '/groups/join', { code: gd.invite })
await is('delete account', 200, d.token, 'DELETE', '/me')
await is('deleted account is signed out', 401, d.token, 'GET', '/me')
const seen = (await call(z.token, 'GET', `/groups/${gd.id}`)).j.members.find(m => m.id === d.user.id)
check('name and email removed', seen.name === 'Deleted user' && !seen.email.includes('d@q.in'), JSON.stringify(seen))
check('email can start fresh', (await call('', 'POST', '/login/code', { email: 'x@q.in' })).s === 200)

// simultaneous requests must not double up
const g8 = await grp('Race', [B]); await call(T, 'POST', '/expenses', X(g8, { people: P(A, B) }))
const twice = await Promise.all([1, 2, 3, 4].map(() => call(b.token, 'POST', '/settlements', { group_id: g8.id, from_user: B, to_user: A, amount: 1500, currency: 'INR' })))
check('one pending payment from 4 taps', twice.filter(r => r.s === 200).length === 1, String(twice.map(r => r.s)))
const same = await Promise.all([1, 2, 3, 4].map(() => call(T, 'POST', '/expenses', X(g8, { client_id: 'tap', people: P(A, B) }))))
check('one expense from 4 retries', new Set(same.map(r => r.j.id)).size === 1, String(same.map(r => r.s)))
await is('cron needs its secret', 404, 'nope', 'GET', '/cron')
await is('cron runs', 200, 'cron-secret', 'GET', '/cron')
await is('privacy note', 200, '', 'GET', '/privacy')
console.log(`endpoints hit: ${[...hit].length}\npassed ${pass}, failed ${fails.length}`); fails.forEach(f => console.log('FAIL', f))
console.log('server errors:', [...new Set(logs)]); server.close(); await close(); process.exit(fails.length ? 1 : 0)
