import { useRef, useState } from 'react'
import { Pressable, Switch, View } from 'react-native'
import { money, minor, today } from './money'
import { Button, Card, Chip, Field, Problem, Screen, T, User, useAction, useApp, useLoad } from './ui'

type Net = Record<string, number>
type Friend = { id: number; name: string; joined: number; net: Net }
type Group = { id: number; name: string; currency: string; archived: number; members: { id: number; name: string; left_at: number | null }[]; debts: { from: number; to: number; amount: number; currency: string }[] }

function Amounts({ net }: { net: Net }) {
  const { c } = useApp(), rows = Object.entries(net).filter(([, v]) => v)
  if (!rows.length) return <T size={13} mute>settled up</T>
  return <View style={{ alignItems: 'flex-end' }}>{rows.map(([cur, v]) =>
    <T key={cur} w="bold" size={15} style={{ color: v > 0 ? c.got : c.due }}>{v > 0 ? 'owes you ' : 'you owe '}{money(Math.abs(v), cur)}</T>)}</View>
}
function Row({ title, sub, end, onPress }: { title: string; sub?: string; end?: React.ReactNode; onPress?: () => void }) {
  return <Pressable onPress={onPress} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 8 }}>
    <View style={{ flex: 1 }}><T w="semi">{title}</T>{sub ? <T size={13} mute>{sub}</T> : null}</View>{end}
  </Pressable>
}

export function Friends({ navigation }: any) {
  const { api, me } = useApp()
  const { data, error, retry } = useLoad(() => api<{ friends: Friend[]; totals: Record<string, { owed: number; owe: number }> }>('/balances'))
  return <Screen>
    <T w="bold" size={24}>Hi {me.name}</T>
    <Problem text={error} retry={retry} />
    {data && <Card>{Object.entries(data.totals).map(([cur, t]) => <View key={cur} style={{ paddingVertical: 8 }}>
      <T size={13} mute>{t.owed >= t.owe ? 'Overall, you get back' : 'Overall, you owe'}</T>
      <T w="bold" size={36}>{money(Math.abs(t.owed - t.owe), cur)}</T></View>)}
      {!Object.keys(data.totals).length && <T w="bold" size={28} style={{ paddingVertical: 8 }}>All square</T>}</Card>}
    {data?.friends.length ? <Card>{data.friends.map(f => <Row key={f.id} title={f.name} sub={f.joined ? undefined : 'not signed up yet'} end={<Amounts net={f.net} />} />)}</Card>
      : data && <T mute>Add the people you share costs with, then add your first expense.</T>}
    <Button label="Add expense" onPress={() => navigation.navigate('AddExpense')} />
    <Button alt label="Add a friend" onPress={() => navigation.navigate('AddFriend')} />
  </Screen>
}

export function AddFriend({ navigation }: any) {
  const { api } = useApp(), act = useAction()
  const [name, setName] = useState(''), [email, setEmail] = useState('')
  return <Screen>
    <Field label="Their name" value={name} onChangeText={setName} />
    <Field label="Their email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" />
    <Problem text={act.error} />
    <Button label="Add friend" busy={act.busy} onPress={() => act.run(async () => { await api('/friends', 'POST', { name, email }); navigation.goBack() })} />
  </Screen>
}

export function Groups({ navigation }: any) {
  const { api, me } = useApp(), act = useAction()
  const { data, error, retry } = useLoad(() => api<Group[]>('/groups'))
  const [name, setName] = useState(''), [code, setCode] = useState('')
  const net = (g: Group) => g.debts.reduce<Net>((n, d) => {
    if (d.to === me.id) n[d.currency] = (n[d.currency] || 0) + d.amount
    if (d.from === me.id) n[d.currency] = (n[d.currency] || 0) - d.amount
    return n
  }, {})
  return <Screen>
    <Problem text={error} retry={retry} />
    {data?.length ? <Card>{data.filter(g => !g.archived).map(g => <Row key={g.id} title={g.name} sub={`${g.members.filter(m => !m.left_at).length} people`} end={<Amounts net={net(g)} />} />)}</Card>
      : data && <T mute>Start a group for a trip, a flat or an office lunch.</T>}
    <Field label="New group name" value={name} onChangeText={setName} />
    <Button label="Create group" busy={act.busy} onPress={() => act.run(async () => { await api('/groups', 'POST', { name, currency: me.currency }); setName(''); retry() })} />
    <Field label="Invite code" value={code} onChangeText={setCode} autoCapitalize="characters" autoCorrect={false} />
    <Button alt label="Join with a code" busy={act.busy} onPress={() => act.run(async () => { await api('/groups/join', 'POST', { code }); setCode(''); retry() })} />
    <Problem text={act.error} />
  </Screen>
}

export function AddExpense({ navigation }: any) {
  const { api, me } = useApp(), act = useAction()
  const { data, error, retry } = useLoad(() => Promise.all([api<Group[]>('/groups'), api<{ id: number; name: string }[]>('/friends')]))
  const [groupId, setGroup] = useState<number | null>(null), [what, setWhat] = useState(''), [amount, setAmount] = useState(''), [picked, setPicked] = useState<number[]>([])
  // the same id on a retry, so a lost reply cannot save the expense twice
  const clientId = useRef(Date.now().toString(36) + Math.random().toString(36).slice(2))
  const [groups = [], friends = []] = data || []
  const group = groups.find(g => g.id === groupId)
  const people = group ? group.members.filter(m => !m.left_at) : [{ id: me.id, name: me.name }, ...friends]
  const chosen = people.filter(p => p.id === me.id && !group || picked.includes(p.id))
  const total = minor(amount), currency = group?.currency || me.currency
  const toggle = (id: number) => setPicked(picked.includes(id) ? picked.filter(x => x !== id) : [...picked, id])
  const choose = (g?: Group) => { setGroup(g?.id ?? null); setPicked(g ? g.members.filter(m => !m.left_at).map(m => m.id) : []) }
  const row = { flexDirection: 'row', flexWrap: 'wrap', gap: 8 } as const
  return <Screen>
    <Problem text={error} retry={retry} />
    <T w="semi" size={14} mute>With</T>
    <View style={row}><Chip label="Friends" on={!group} onPress={() => choose()} />{groups.filter(g => !g.archived).map(g => <Chip key={g.id} label={g.name} on={g.id === groupId} onPress={() => choose(g)} />)}</View>
    <Field label="What was it for?" value={what} onChangeText={setWhat} />
    <Field label={`Amount (${currency})`} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="0.00" />
    <T w="semi" size={14} mute>Split equally between</T>
    <View style={row}>{people.map(p => <Chip key={p.id} label={p.id === me.id ? 'You' : p.name} on={chosen.some(x => x.id === p.id)} onPress={() => (group || p.id !== me.id) && toggle(p.id)} />)}</View>
    {total > 0 && chosen.length > 0 && <T mute>{money(Math.floor(total / chosen.length), currency)} each</T>}
    <Problem text={act.error} />
    <Button label="Save expense" busy={act.busy} onPress={() => act.run(async () => {
      await api('/expenses', 'POST', { group_id: groupId, description: what, amount: total, currency, date: today(), split_type: 'equal', people: chosen.map(p => ({ user_id: p.id })), client_id: clientId.current })
      navigation.goBack()
    })} />
  </Screen>
}

export function Activity() {
  const { api } = useApp()
  const { data, error, retry } = useLoad(() => api<{ id: number; name: string; text: string; at: number }[]>('/activity'))
  return <Screen>
    <Problem text={error} retry={retry} />
    {data?.length ? <Card>{data.map(a => <Row key={a.id} title={`${a.name} ${a.text}`} sub={new Date(Number(a.at)).toLocaleDateString('en-IN')} />)}</Card> : data && <T mute>Nothing yet.</T>}
  </Screen>
}

export function Account() {
  const { me, isDark, setDark, signOut } = useApp()
  return <Screen>
    <Card><Row title={me.name} sub={me.email} /><Row title="Dark theme" end={<Switch accessibilityLabel="Dark theme" value={isDark} onValueChange={setDark} />} /></Card>
    <Button alt label="Log out" onPress={signOut} />
  </Screen>
}

export function Login({ onSignedIn }: { onSignedIn: (token: string, user: User) => Promise<void> }) {
  const { api } = useApp(), act = useAction()
  const [email, setEmail] = useState(''), [code, setCode] = useState(''), [sent, setSent] = useState(false)
  return <Screen>
    <View style={{ paddingTop: 64, gap: 4 }}><T w="bold" size={30}>SmartSplit</T><T mute>Spend together. Settle smarter.</T></View>
    <Field label="Email" value={email} onChangeText={v => { setEmail(v); setSent(false) }} autoCapitalize="none" autoComplete="email" keyboardType="email-address" />
    {sent && <Field label="6 digit code from your email" value={code} onChangeText={setCode} keyboardType="number-pad" maxLength={6} />}
    <Problem text={act.error} />
    <Button label={sent ? 'Log in' : 'Email me a code'} busy={act.busy} onPress={() => act.run(async () => {
      if (!sent) { await api('/login/code', 'POST', { email }); setCode(''); setSent(true); return }
      const r = await api<{ token: string; user: User }>('/login/verify', 'POST', { email, code })
      await onSignedIn(r.token, r.user)
    })} />
    {sent && <Button alt label="Send a new code" busy={act.busy} onPress={() => act.run(() => api('/login/code', 'POST', { email }))} />}
  </Screen>
}
