// phone notifications, sent straight to Google's delivery service (FCM). Needs FCM_SERVICE_ACCOUNT: the key file's text
import { createSign } from 'node:crypto'
// which switch in Profile covers which event
export const KINDS = { expense_added: 'new', member_added: 'new', friend_added: 'new', group_joined: 'new', expense_edited: 'changes', expense_deleted: 'changes', expense_restored: 'changes', repeat_stopped: 'changes', payment_added: 'payments', payment_confirmed: 'payments', payment_refused: 'payments', payment_deleted: 'payments', reminded: 'reminders', note_added: 'notes' }
const money = (n, c) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: c }).format(Math.abs(n) / 100)
const first = n => n.split(/\s+/)[0]

export function wording(v) {
  const d = v.data, who = first(v.actor_name), amt = d.amount && money(d.amount, d.currency), title = v.group_name || who, me = v.to_id
  const part = v.net ? ` You ${v.net > 0 ? 'lent' : 'borrowed'} ${money(v.net, d.currency)}.` : ''
  const open = v.expense_id ? `/expense/${v.expense_id}` : v.payment_id ? `/payment/${v.payment_id}` : v.group_id ? `/group/${v.group_id}` : `/friend/${v.actor}`
  const say = {
    expense_added: () => [title, `${who} added ${d.description}, ${amt}.${part}`],
    expense_edited: () => [title, `${who} changed ${d.description}${d.was ? ` from ${money(d.was, d.was_currency)} to ${amt}` : ''}.${part}`],
    expense_deleted: () => [title, `${who} deleted ${d.description}, ${amt}.`],
    expense_restored: () => [title, `${who} brought back ${d.description}, ${amt}.${part}`],
    repeat_stopped: () => [title, `${d.description} stopped repeating because someone left.`],
    note_added: () => [d.description, `${who}: ${d.body}`],
    payment_added: () => me === d.user && d.payer === v.actor ? [`Did ${amt} arrive?`, `${who} recorded a payment to you${v.group_name ? ` for ${v.group_name}` : ''}.`] : me === d.payer ? [title, `${who} recorded your payment of ${amt}.`] : [],
    payment_confirmed: () => me === d.payer ? ['Payment confirmed', `${who} got your ${amt}.`] : [],
    payment_refused: () => me === d.payer ? ['Payment not received', `${who} says your ${amt} has not arrived.`] : [],
    payment_deleted: () => me === d.payer || me === d.user ? [title, `${who} deleted the payment of ${amt}.`] : [],
    reminded: () => [`Reminder from ${who}`, `You owe ${(d.amounts || []).map(([c, n]) => money(n, c)).join(' and ')}.`],
    friend_added: () => ['SmartSplit', `${who} added you as a friend.`],
    member_added: () => me === d.user ? [title, `${who} added you to this group.`] : [],
    group_joined: () => [title, `${who} joined the group.`],
  }[v.kind]?.() || []
  return { title: say[0], body: say[1], open: v.kind === 'reminded' ? `/friend/${v.actor}` : open }
}

let auth = { until: 0 }
async function token(key) {
  if (Date.now() < auth.until) return auth.token
  const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url'), now = Math.floor(Date.now() / 1000)
  const body = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ iss: key.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 })}`
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', signal: AbortSignal.timeout(8000), body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${body}.${createSign('RSA-SHA256').update(body).sign(key.private_key, 'base64url')}` }) })
  if (!r.ok) throw new Error('Google refused the notification key: ' + r.status)
  auth = { token: (await r.json()).access_token, until: Date.now() + 50 * 6e4 }; return auth.token
}
export const push = {
  // messages: [{token, title, body, open}]. Returns the phone addresses that no longer exist
  async send(messages) {
    if (!messages.length) return []
    const key = JSON.parse(process.env.FCM_SERVICE_ACCOUNT), t = await token(key)
    const out = await Promise.allSettled(messages.map(async m => {
      const r = await fetch(`https://fcm.googleapis.com/v1/projects/${key.project_id}/messages:send`, { method: 'POST', signal: AbortSignal.timeout(5000), headers: { authorization: 'Bearer ' + t, 'content-type': 'application/json' },
        body: JSON.stringify({ message: { token: m.token, notification: { title: m.title, body: m.body }, data: { open: m.open }, android: { priority: 'HIGH', notification: { channel_id: 'default' } } } }) })
      if (r.status === 404) return m.token
      if (!r.ok) console.error('notification refused', r.status, (await r.text()).slice(0, 300))
    }))
    return out.flatMap(r => r.value || [])
  },
}
