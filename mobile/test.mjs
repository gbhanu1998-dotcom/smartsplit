// the app's money and API code against the real server: npm test
import assert from 'node:assert/strict'
const { minor, money, brief, sum, press, guess, shares, toBody, monthCells, nextDate, today, dayLabel, list, overall, uuid, CATEGORIES } = await import('./src/logic.ts')
const { client } = await import('./src/api.ts')
const { migrate } = await import('../backend/migrate.mjs')
await migrate()
const { app, mailer, close } = await import('../backend/app.mjs'), server_ = await import('../backend/logic.mjs')

// ---- money and dates
assert.equal(minor('1,234.50'), 123450); assert.equal(minor('0.1'), 10); assert.equal(minor('abc'), 0); assert.match(money(123450), /1,234\.50/); assert.match(brief(50000), /500$/)
const type = s => [...s].reduce(press, '')
assert.equal(sum(type('450+750')), 120000); assert.equal(sum(type('100+50×2')), 20000); assert.equal(sum(type('900÷4')), 22500); assert.equal(sum(type('5÷0')), 0); assert.equal(sum(type('10−25')), 0)
assert.equal(type('++5'), '5'); assert.equal(type('5+−3'), '5−3'); assert.equal(type('1.2.345'), '1.23'); assert.equal(type('007'), '7'); assert.equal(type('.5'), '0.5'); assert.equal(sum('12+'), 1200)
assert.equal(guess('Cab to the airport'), 'transport'); assert.equal(guess('Beach dinner'), 'food'); assert.equal(guess('Things'), 'general'); assert.equal(guess('Parent visit'), 'general')
assert.equal(monthCells('2027-02').filter(Boolean).length, 28); assert.equal(monthCells('2027-01').indexOf('2027-01-01'), 4) // a Friday
assert.equal(dayLabel(new Date().toISOString()), 'Today'); assert.equal(list(['A', 'B', 'C']), 'A, B and C'); assert.equal(overall([{ currency: 'INR', owe: 5, owed: 5 }]), null)
for (const d of ['2027-01-31', '2028-02-29', '2027-12-31', '2027-03-15']) for (const e of ['weekly', 'monthly', 'yearly']) assert.equal(nextDate(d, e), server_.nextDate(d, e, Number(d.slice(8))), `${d} ${e}`)

// ---- the app talking to the server
const inbox = {}; mailer.send = async (to, code) => { inbox[to] = code }
const server = app.listen(0); await new Promise(r => server.on('listening', r))
let token = null, out = 0
const api = client(`http://127.0.0.1:${server.address().port}`, () => token, () => out++)
await api('/login/code', 'POST', { email: 'me@t.in' })
const s = await api('/login/verify', 'POST', { email: 'me@t.in', code: inbox['me@t.in'] }); token = s.token
const me = { id: s.user.id, name: 'Me' }, asha = await api('/friends', 'POST', { name: 'Asha', email: 'asha@t.in' }), ravi = await api('/friends', 'POST', { name: 'Ravi', email: 'ravi@t.in' })
const people = [me, asha, ravi].map(p => ({ id: p.id, name: p.name }))
const draft = o => ({ request_id: uuid(), group: null, people, expr: '100', what: 'Tea', mine: '', currency: 'INR', payer: me.id, payers: null, split: 'equal', on: people.map(p => p.id), values: {}, items: [], day: today(), note: '', photo: null, repeat: '', ...o })

// a retry must not count twice
const one = draft({}); await api('/expenses', 'POST', toBody(one)); await api('/expenses', 'POST', toBody(one))
const home = await api('/home'); assert.equal(home.totals[0].owed, 6666); assert.equal(home.people.length, 2)

// what the split page shows is exactly what the server saves, for every kind of split and awkward amounts
const rnd = n => Math.floor(Math.random() * n), ids = people.map(p => p.id)
for (let i = 0; i < 120; i++) {
  const total = 1 + rnd(9999999), kind = ['equal', 'exact', 'percent', 'shares', 'items'][i % 5], a = rnd(total + 1), b = rnd(total - a + 1), p = rnd(101), q = rnd(101 - p), v = {}
  const set = (...x) => ids.forEach((id, k) => { v[id] = String(x[k]) })
  if (kind === 'exact') set(a / 100, b / 100, (total - a - b) / 100)
  if (kind === 'percent') set(p, q, 100 - p - q)
  if (kind === 'shares') set(1 + rnd(5), rnd(5), rnd(5))
  const d = draft({ expr: String(total / 100), split: kind, values: v, on: ids.slice(rnd(3)), items: kind === 'items' && total > 2 ? [{ name: 'x', amount: String(Math.max(1, a) / 100), who: ids }, { name: 'y', amount: '0.01', who: [ids[1]] }] : [] })
  const mine = shares(total, d.split, people, d.on, d.values, d.items); if (mine.problem || ids.every(x => x === me.id || !mine.amounts[x])) continue // only me is not a split; the server says so
  const { id } = await api('/expenses', 'POST', toBody(d)), e = await api('/expenses/' + id)
  for (const x of ids) assert.equal(e.people.find(y => y.user_id === x)?.share || 0, mine.amounts[x], `${kind} ${total} ${JSON.stringify(v)}`)
}
assert.match(shares(1000, 'exact', people, ids, { [me.id]: '4' }, []).problem, /6\.00 left/); assert.match(shares(1000, 'percent', people, ids, { [me.id]: '101' }, []).problem, /too much/)
for (const c of CATEGORIES) await api('/expenses', 'POST', toBody(draft({ mine: c }))) // the server knows every category the app offers

await api('/logout', 'POST'); await assert.rejects(api('/me'), { status: 401 }); assert.equal(out, 1)
server.close(); await close(); console.log('app flow ok')
