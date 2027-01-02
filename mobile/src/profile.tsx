import { useEffect, useState } from 'react'
import { AppState, Linking, View } from 'react-native'
import { useNavigation } from '@react-navigation/native'
import { addNets, cap, dayLong, money, monthName, monthShort, moveMonth, today } from './logic'
import { Ask, Avatar, Button, Card, Chip, Chips, Empty, Field, Flip, H, Head, Icon, Page, Row, Say, Sheet, State, T, Tile, cat, useAction, useApp, useLoad, User } from './ui'
import { CurrencySheet } from './add'
import { useHome } from './home'
import { PUSH, allowed, ask } from './push'

const SHADE = ['#0b3f9f', '#2563eb', '#59b2ff', '#0e9f7e', '#7c3aed', '#be185d', '#b4480f']
type Spend = { currency: string; month: string; currencies: string[]; months: { month: string; amount: number; n: number }[]; categories: { category: string; amount: number }[] }
export function Profile() {
  const { api, me, setMe, isDark, setDark, signOut, toast } = useApp(), nav = useNavigation<any>(), q = useLoad<Spend>('/me/spending', true), home = useHome(), rep = useLoad<any[]>('/me/repeating', true), [panel, setPanel] = useState(''), a = useAction(), d = q.data, now = d?.months.find(m => m.month === d.month)
  const [name, setName] = useState(''), [phone, setPhone] = useState(''), [word, setWord] = useState(''), edit = () => { setName(me.name); setPhone(me.phone || ''); a.setError(''); setPanel('details') }
  const save = (b: object, text: string) => a.run(async () => { setMe(await api<User>('/me', 'PATCH', b)); setPanel(''); toast(text) }), open = home.data?.totals || []
  return <Page tab head={<Head back={false} title="Profile" />} refresh={{ busy: q.busy, go: q.reload }}>
    <Card><Row last start={<Avatar p={me} s={52} />} title={me.name} sub={me.email} end={<Icon n="edit" s={20} />} onPress={edit} /></Card>
    <Card style={{ paddingVertical: 8 }}><Row last title={<T size={15} tone="mute">Your share in {d ? monthName(d.month) : 'this month'}</T>} sub={<View style={{ gap: 8 }}><T w="bold" size={28}>{d ? money(now?.amount || 0, d.currency) : ' '}</T>{d && d.categories.length > 0 && <View style={{ flexDirection: 'row', gap: 3, height: 18 }}>{d.categories.slice(0, 7).map((x, i) => <View key={x.category} style={{ flexGrow: x.amount, flexBasis: 0, minWidth: 6, borderRadius: 6, backgroundColor: SHADE[i] }} />)}</View>}</View>} onPress={() => nav.navigate('Spending')} /></Card>
    <H>Settings</H>
    <Card>
      <Row start={<Tile n="bell" s={40} />} title="Notifications" sub={PUSH ? me.muted.length ? 'Some are off' : 'What you hear about' : 'Coming soon'} onPress={() => nav.navigate('Alerts')} />
      <Row start={<Tile n="globe" s={40} />} title="Usual currency" sub={me.currency} onPress={() => setPanel('currency')} />
      <Row start={<Tile n="repeat" s={40} />} title="Repeating expenses" sub={rep.data ? rep.data.length ? `${rep.data.length} running` : 'None' : undefined} onPress={() => nav.navigate('Repeating')} />
      <Row last start={<Tile n="moon" s={40} />} title="Dark theme" end={<Flip label="Dark theme" on={isDark} onChange={setDark} />} /></Card>
    <H>Help and account</H>
    <Card><Row start={<Tile n="note" s={40} />} title="Help" onPress={() => nav.navigate('Help')} /><Row start={<Tile n="lock" s={40} />} title="Privacy" sub="Who can see what" onPress={() => nav.navigate('Privacy')} /><Row start={<Tile n="out" s={40} />} title="Log out" onPress={() => setPanel('logout')} /><Row last start={<Tile n="bin" s={40} />} title="Delete account" onPress={() => { a.setError(''); setWord(''); setPanel('delete') }} /></Card>
    <T size={14} tone="mute" center>SmartSplit {process.env.EXPO_PUBLIC_VERSION ?? '3.0'}</T>
    <Sheet open={panel === 'details'} onClose={() => setPanel('')} start={<Avatar p={me} s={52} />} title="Your details" text="Friends see your name on every expense.">
      <Field label="Name" value={name} onChangeText={v => { setName(v); a.setError('') }} maxLength={60} error={a.error.includes('name') ? a.error : ''} /><Field label="Mobile number" value={phone} onChangeText={v => { setPhone(v); a.setError('') }} placeholder="98765 43210" keyboardType="phone-pad" error={a.error.includes('mobile') ? a.error : ''} />
      {a.error && !/name|mobile/.test(a.error) ? <Say kind="bad" text={a.error} /> : null}<T size={14} tone="mute">Email: {me.email}. It is your login, so it cannot be changed here.</T><Button label="Save details" busy={a.busy} onPress={() => save({ name, phone }, 'Your details are saved')} /></Sheet>
    <CurrencySheet open={panel === 'currency'} onClose={() => setPanel('')} value={me.currency} onPick={currency => save({ currency }, `New expenses start in ${currency}`)} text="New expenses start in this currency. Old ones do not change." />
    <Ask open={panel === 'logout'} onClose={() => setPanel('')} icon="out" title="Log out of SmartSplit?" text={`Your expenses stay safe. Log in again with ${me.email}.`} yes="Log out" no="Stay logged in" go={() => { setPanel(''); signOut() }} />
    {open.length ? <Ask open={panel === 'delete'} onClose={() => setPanel('')} icon="warn" title="Settle up with everyone first" text={`${open.map(t => [t.owe && `You owe ${money(t.owe, t.currency)}`, t.owed && `you are owed ${money(t.owed, t.currency)}`].filter(Boolean).join(' and ')).map(cap).join('. ')}. You can delete your account once nothing is open.`} yes="See what is open" no="Keep my account" go={() => { setPanel(''); nav.navigate('Tabs', { screen: 'Home' }) }} />
      : <Sheet open={panel === 'delete'} onClose={() => setPanel('')} icon="bin" title="Delete your account for good?" text={'Your name and email are removed. Friends keep the past expenses, shown as "Deleted user". This cannot be undone.'}><Field label="Type DELETE to confirm" value={word} onChangeText={setWord} autoCapitalize="characters" autoCorrect={false} /><Say kind="bad" text={a.error} /><View style={{ gap: 6 }}><Button kind="bad" label="Delete my account" busy={a.busy} onPress={() => a.run(async () => { if (word.trim().toUpperCase() !== 'DELETE') throw new Error('Type DELETE in the box first.'); await api('/me', 'DELETE'); setPanel(''); signOut() })} /><Button kind="text" label="Keep my account" onPress={() => setPanel('')} /></View></Sheet>}
  </Page>
}
const SWITCH = [['new', 'plus', 'New expenses', 'When someone adds you to one, or to a group'], ['changes', 'edit', 'Changes and deletes', 'On expenses you are part of'], ['payments', 'cash', 'Payments', 'Recorded, confirmed or not received'], ['reminders', 'bell', 'Reminders', 'When a friend nudges you'], ['notes', 'note', 'Notes', 'On your expenses']] as const
export function Alerts() {
  const { api, me, setMe } = useApp(), [ok, setOk] = useState<boolean | null>(null), a = useAction()
  // the answer can change in the phone's own settings while we are away
  useEffect(() => { const look = () => { allowed().then(setOk, () => setOk(false)) }; look(); const s = AppState.addEventListener('change', x => { if (x === 'active') look() }); return () => s.remove() }, [])
  return <Page head={<Head title="Notifications" />}>
    {!PUSH ? <Say icon="bell" text="Phone notifications arrive in a coming update. Until then, everything is in Activity." /> : ok === false && <><Say kind="bad" text="Your phone is not showing SmartSplit notifications." /><Button label="Turn on notifications" busy={a.busy} onPress={() => a.run(async () => setOk(await ask(api)))} /></>}<Say kind="bad" text={a.error} />
    <View style={{ opacity: PUSH && ok ? 1 : 0.55 }}><Card>{SWITCH.map(([k, n, t, s], i) => <Row key={k} last={i === SWITCH.length - 1} start={<Tile n={n} s={40} />} title={t} sub={s} end={<Flip label={t} on={!me.muted.includes(k)} onChange={v => a.run(async () => setMe(await api<User>('/me', 'PATCH', { muted: v ? me.muted.filter(x => x !== k) : [...me.muted, k] })))} />} />)}</Card></View>
    <T size={14} tone="mute">Everything also stays in Activity, even if you turn it off here.</T></Page>
}
export function Spending() {
  const { c } = useApp(), [m, setM] = useState(today().slice(0, 7)), [cur, setCur] = useState(''), q = useLoad<Spend>(`/me/spending?month=${m}${cur ? '&currency=' + cur : ''}`), d = q.data, bars = [5, 4, 3, 2, 1, 0].map(k => moveMonth(m, -k)).map(x => ({ x, v: d?.months.find(y => y.month === x)?.amount || 0 })), top = Math.max(1, ...bars.map(b => b.v)), now = d?.months.find(x => x.month === m)
  return <Page head={<Head title="Your spending" sub="Only your share, not the full amounts" />}><State q={q} />
    {d && (!d.currencies.length ? <Empty icon="bars" title="Nothing to show yet" text="Your share of each expense adds up here by month and category." /> : <>
      {d.currencies.length > 1 && <Chips>{d.currencies.map(x => <Chip key={x} label={x} on={x === d.currency} onPress={() => setCur(x)} />)}</Chips>}
      <Card style={{ padding: 16 }}><T size={15} tone="mute">{monthName(m)}, {now?.n || 0} {now?.n === 1 ? 'expense' : 'expenses'}</T><T w="bold" size={34}>{money(now?.amount || 0, d.currency)}</T>
        <View style={{ flexDirection: 'row', gap: 10, height: 170, marginTop: 8 }}>{bars.map(b => <View key={b.x} accessible accessibilityLabel={`${monthName(b.x)}, ${money(b.v, d.currency)}`} style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end', gap: 6 }}><T w="semi" size={12} lines={1}>{b.v ? (b.v >= 1e7 ? Math.round(b.v / 1e5) + 'k' : Math.round(b.v / 100).toLocaleString('en-IN')) : ''}</T><View style={{ width: '100%', height: Math.max(b.v ? 6 : 2, b.v / top * 112), borderRadius: 10, backgroundColor: b.x === m ? c.act : '#b9cdf5' }} /><T size={13}>{monthShort(b.x)}</T></View>)}</View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 12 }}><Button small kind="alt" label="Month before" onPress={() => setM(moveMonth(m, -1))} />{m < today().slice(0, 7) && <Button small kind="alt" label="Month after" onPress={() => setM(moveMonth(m, 1))} />}</View></Card>
      {d.categories.length > 0 && <><H end={monthName(m)}>By category</H><Card>{d.categories.map((x, i) => <Row key={x.category} last={i === d.categories.length - 1} start={<Tile n={cat(x.category)} s={40} />} title={cap(x.category)} sub={`${Math.round(x.amount / now!.amount * 100)}% of your month`} end={<T w="bold">{money(x.amount, d.currency)}</T>} />)}</Card></>}</>)}</Page>
}
export function Repeating() {
  const nav = useNavigation<any>(), q = useLoad<any[]>('/me/repeating', true)
  return <Page head={<Head title="Repeating expenses" />}><State q={q} bones={2} />{q.data && (q.data.length ? <><Card>{q.data.map((e, i) => <Row key={e.id} last={i === q.data!.length - 1} start={<Tile n={cat(e.category)} />} title={e.description} sub={`${e.group_name || 'No group'}, ${e.repeat_every}\nNext on ${dayLong(e.repeat_next)}`} end={<T w="bold">{money(e.amount, e.currency)}</T>} onPress={() => nav.navigate('Expense', { id: e.id })} />)}</Card><T size={14} tone="mute">Open one to stop it. To add one, turn on Repeat when you add an expense.</T></> : <Empty icon="repeat" title="Nothing repeats yet" text="Good for rent, WiFi and subscriptions. Turn on Repeat when you pick the date of an expense." />)}</Page>
}
const QA = ({ items }: { items: [string, string][] }) => <Card>{items.map(([a, b], i) => <Row key={a} last={i === items.length - 1} title={a} sub={<T size={15} tone="mute" style={{ marginTop: 3 }}>{b}</T>} />)}</Card>
export const Help = () => <Page head={<Head title="Help" />}><QA items={[['Does SmartSplit move money?', 'No. Pay your friend any way you like, then record it here.'], ['Why do I owe someone who did not pay?', 'Simplify debts joins payments so the group makes fewer of them. You can turn it off in group settings.'], ['I deleted something by mistake', 'Open Activity, tap it and choose Bring it back.'], ['My friend does not have the app', 'Add them by email. Their share is kept, and they can see shared expenses in a browser.']]} /><Button kind="alt" icon="mail" label="Email us" onPress={() => Linking.openURL('mailto:smartsplit.app.mail@gmail.com').catch(() => {})} /></Page>
export const Privacy = () => <Page head={<Head title="Privacy" />}><QA items={[['People in a group', 'See every expense, payment and note in that group, and your name and email.'], ['Friends outside groups', 'See only the expenses you share with them.'], ['People with an expense link', 'See that one expense, with first names only. Delete it or stop sharing and the link stops working.'], ['Ads and selling data', 'None. We do not show ads or sell your data.']]} /></Page>
