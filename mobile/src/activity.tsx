import { useState } from 'react'
import { View } from 'react-native'
import { useNavigation } from '@react-navigation/native'
import { dayLabel, first, list, money, time } from './logic'
import { Avatar, Button, Card, Chip, Chips, Empty, H, Head, Page, Row, Say, State, T, useAction, useApp, useLoad } from './ui'
import { Arrived, useHome } from './home'
import type { Waiting } from './types'

type Ev = { id: number; kind: string; actor: number; actor_name: string; group_id: number | null; group_name: string | null; expense_id: number | null; payment_id: number | null; data: any; net: number | null; at: string; user_id: number | null; user_name: string | null; others: string | null }
// each line says what it was, where, who did it, how much, and what it meant for you
export function tell(v: Ev, me: number) {
  const d = v.data, by = v.actor === me ? 'you' : first(v.actor_name), By = v.actor === me ? 'You' : first(v.actor_name), target = v.user_id === me ? 'you' : first(v.user_name || 'someone'), where = v.group_name || (v.others ? `You and ${list(v.others.split(', ').slice(0, 2))}` : 'Just you')
  const amount = d.amount ? money(d.amount, d.currency) : '', part = v.net ? `you ${v.net > 0 ? 'lent' : 'borrowed'} ${money(Math.abs(v.net), d.currency)}` : ''
  const E = (title: string, sub: string, p = part) => ({ title, sub, part: p, amount, where })
  const paid = () => `${d.payer === me ? 'You' : first(v.actor === d.payer ? v.actor_name : v.user_id === d.payer ? v.user_name! : 'Someone')} paid ${target}`
  switch (v.kind) {
    case 'expense_added': return E(d.description, `Added by ${by}${d.repeat ? `, repeats ${d.repeat}` : ''}`)
    case 'expense_edited': return E(d.description, `Changed by ${by}${d.was ? `, was ${money(d.was, d.was_currency)}` : d.was_description ? `, was ${d.was_description}` : ''}`)
    case 'expense_deleted': return E(d.description, `Deleted by ${by}`, 'no longer counts')
    case 'expense_restored': return E(d.description, `Brought back by ${by}`)
    case 'repeat_stopped': return E(d.description, 'Stopped repeating, someone left', '')
    case 'note_added': return E(d.description, `${By}: ${d.body}`, '')
    case 'photo_added': return E(d.description, `${By} added a photo`, '')
    case 'payment_added': return E(v.actor === d.user ? `${v.actor === me ? 'You' : By} got a payment` : paid(), `Recorded by ${by}`, '')
    case 'payment_confirmed': return E('Payment confirmed', `${By} got the money`, '')
    case 'payment_refused': return E('Payment not received', `${By} said it has not arrived`, 'does not count')
    case 'payment_deleted': return E('Payment deleted', `By ${by}`, 'no longer counts')
    case 'group_created': return E(`${By} made ${v.group_name}`, 'New group', '')
    case 'group_joined': return E(`${By} joined ${v.group_name}`, 'With the invite code', '')
    case 'member_added': return E(`${By} added ${target}`, 'To the group', '')
    case 'member_removed': return E(`${By} removed ${target}`, 'From the group', '')
    case 'member_left': return E(`${By} left`, 'The group', '')
    case 'friend_added': return E(v.actor === me ? `You added ${target} as a friend` : `${By} added you as a friend`, 'New friend', '')
    case 'reminded': return E(v.actor === me ? `You reminded ${target}` : `${By} sent you a reminder`, `${v.actor === me ? 'Open' : 'You owe'}: ${list((d.amounts || []).map(([c, n]: [string, number]) => money(n, c)))}`, '')
  }
  return E('Something changed', `By ${by}`, '')
}
export function Activity() {
  const { api, me, c } = useApp(), nav = useNavigation<any>(), [f, setF] = useState(''), home = useHome(), q = useLoad<{ waiting: Waiting[]; events: Ev[] }>(`/activity${f ? '?group=' + f : ''}`, !f), more = useAction(), [old, setOld] = useState<{ of?: unknown; list: Ev[]; end: boolean }>({ list: [], end: false })
  const extra = old.of === q.data ? old : { list: [], end: false }, all = [...(q.data?.events || []), ...extra.list], days = [...new Set(all.map(v => dayLabel(v.at)))], groups = home.data?.groups || []
  const open = (v: Ev) => v.expense_id ? nav.navigate('Expense', { id: v.expense_id }) : v.payment_id ? nav.navigate('Payment', { id: v.payment_id }) : v.group_id ? groups.some(g => g.id === v.group_id) && nav.navigate('Group', { id: v.group_id, name: v.group_name }) : nav.navigate('Friend', v.actor === me.id ? { id: v.user_id, name: v.user_name } : { id: v.actor, name: v.actor_name })
  const load = () => more.run(async () => { const r = await api(`/activity?before=${all.at(-1)!.id}${f ? '&group=' + f : ''}`); setOld({ of: q.data, list: [...extra.list, ...r.events], end: r.events.length < 50 }) })
  return <Page tab refresh={{ busy: q.busy, go: q.reload }} head={<Head back={false} title="Activity" />}>
    {groups.length > 0 && <Chips><Chip label="All" on={!f} onPress={() => setF('')} />{groups.map(g => <Chip key={g.id} label={g.name} on={f === String(g.id)} onPress={() => setF(String(g.id))} />)}<Chip label="Friends" on={f === '0'} onPress={() => setF('0')} /></Chips>}
    <State q={q} bones={6} />
    {q.data && <>{!f && q.data.waiting.map(w => <Arrived key={w.id} w={w} />)}
      {!all.length && (f ? <Empty icon="pulse" title={`Nothing in ${groups.find(g => String(g.id) === f)?.name || 'Friends'} yet`} text="Add the first expense, or look at everything."><Button kind="alt" label="Show everything" onPress={() => setF('')} /></Empty> : <Empty icon="pulse" title="Nothing here yet" text="Expenses, payments and changes show up here, newest first." />)}
      {days.map(day => { const l = all.filter(v => dayLabel(v.at) === day); return <View key={day} style={{ gap: 8 }}><H>{day}</H><Card>{l.map((v, i) => { const t = tell(v, me.id); return <Row key={v.id} last={i === l.length - 1} label={`${t.title}, ${t.where}, ${t.sub}, ${t.amount} ${t.part}, ${time(v.at)}`} start={<Avatar p={{ id: v.actor, name: v.actor_name }} s={40} />} title={t.title} sub={<View style={{ marginTop: 1 }}><T size={14} w="semi" tone="link" lines={1}>{t.where}</T><T size={13} tone="mute" lines={2}>{t.sub}</T></View>} onPress={() => open(v)}
        end={<View style={{ alignItems: 'flex-end', maxWidth: '46%' }}>{t.amount ? <T w="bold">{t.amount}</T> : null}{t.part ? <T size={13} w="semi" tone={v.net && !t.part.includes('counts') ? v.net > 0 ? 'got' : 'link' : 'mute'} style={{ textAlign: 'right' }}>{t.part}</T> : null}<T size={13} tone="mute">{time(v.at)}</T></View>} /> })}</Card></View> })}
      <Say kind="bad" text={more.error} />{all.length >= 50 && !extra.end && <Button kind="alt" label="Show older" busy={more.busy} onPress={load} />}</>}
  </Page>
}
