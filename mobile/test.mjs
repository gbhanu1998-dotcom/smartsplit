// the app's money and API code against the real backend: npm test
import assert from 'node:assert/strict'
const { minor, money, today } = await import('./src/money.ts')
const { client } = await import('./src/api.ts')
const { app, mailer, init, close } = await import('../backend/app.mjs')

assert.equal(minor('1,234.50'), 123450); assert.equal(minor('0.1'), 10); assert.equal(minor('abc'), 0); assert.equal(minor(''), 0)
assert.match(money(123450), /1,234\.50/); assert.match(today(), /^\d{4}-\d\d-\d\d$/)

const inbox = {}; mailer.send = async (to, code) => { inbox[to] = code }
await init()
const server = app.listen(0); await new Promise(r => server.on('listening', r))
let token = null, out = 0
const api = client(`http://127.0.0.1:${server.address().port}`, () => token, () => out++)
await api('/login/code', 'POST', { email: 'me@t.in' })
const s = await api('/login/verify', 'POST', { email: 'me@t.in', code: inbox['me@t.in'] }); token = s.token
await api('/friends', 'POST', { name: 'Asha', email: 'asha@t.in' })
const [f] = await api('/friends')
const g = await api('/groups', 'POST', { name: 'Trip', currency: s.user.currency })
await api('/groups/join', 'POST', { code: g.invite })
const add = { group_id: null, description: 'Tea', amount: minor('100'), currency: 'INR', date: today(), split_type: 'equal', people: [{ user_id: s.user.id }, { user_id: f.id }], client_id: 'one' }
await api('/expenses', 'POST', add); await api('/expenses', 'POST', add) // a retry must not double it
const b = await api('/balances')
assert.equal(b.totals.INR.owed, 5000); assert.equal(b.friends[0].net.INR, 5000)
assert.ok((await api('/activity'))[0].text); assert.equal((await api('/groups'))[0].members.length, 1)
token = 'wrong'; await assert.rejects(api('/me'), { status: 401 }); assert.equal(out, 1)
server.close(); await close(); console.log('app flow ok')
