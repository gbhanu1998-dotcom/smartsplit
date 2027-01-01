import { useEffect, useState } from 'react'
import { Pressable, Share, View } from 'react-native'
import * as Clipboard from 'expo-clipboard'
import { File, Paths } from 'expo-file-system'
import * as Sharing from 'expo-sharing'
import { useNavigation } from '@react-navigation/native'
import { addNets, cap, first, list, money, monthName } from './logic'
import { Ask, Avatar, Button, Card, Chip, Chips, Choices, Cover, Empty, Field, Find, Flip, Go, H, Head, Icon, Link, Num, Page, Pick, Round, Row, Say, Seg, Sheet, Stack, State, Swirl, T, Tile, cat, face, kindIcon, useAction, useApp, useLoad } from './ui'
import { CurrencySheet } from './add'
import { useDraft } from './draft'
import { Lines } from './lines'
import { sayOverall, useHome } from './home'
import type { Debt, Group as G, GroupLite, Kind, Line } from './types'

const KINDS = [{ k: 'trip', label: 'Trip', icon: 'plane' as const }, { k: 'home', label: 'Home', icon: 'home' as const }, { k: 'couple', label: 'Couple', icon: 'people' as const }, { k: 'other', label: 'Other', icon: 'dots' as const }]
const PAINT: Record<Kind, [string, string]> = { trip: ['#0b3f9f', '#59b2ff'], home: ['#0b6b5e', '#2fdcab'], couple: ['#7a2352', '#ff9cc4'], other: ['#4a3a92', '#b9a6ff'] }
const paint = (g: { kind: Kind }, quiet?: boolean) => quiet ? ['#3a4a68', '#8fa3c8'] : PAINT[g.kind]
const count = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`
export const mine = (me: number, people: { id: number; name: string }[], l: Debt[]) => l.filter(d => d.from === me || d.to === me).map(d => ({ d, owe: d.from === me, other: people.find(p => p.id === (d.from === me ? d.to : d.from)) || { id: 0, name: 'Someone' } }))

function GroupCard({ g }: { g: GroupLite }) {
  const { me } = useApp(), nav = useNavigation<any>(), here = g.members.filter(m => !m.left), quiet = g.settled && g.expenses > 0 || g.archived, [bg, line] = paint(g, quiet), l = mine(me.id, g.members, g.lines)
  const says = l.length ? l.slice(0, 3).map(x => [x.owe ? `You owe ${first(x.other.name)}` : `${first(x.other.name)} owes you`, money(x.d.amount, x.d.currency)]) : [[!g.expenses ? 'No expenses yet' : g.settled ? 'Everyone is settled up' : 'You are settled up', '']]
  return <Pressable accessibilityRole="button" accessibilityLabel={`${g.name}. ${says.map(s => s.join(' ')).join('. ')}`} onPress={() => nav.navigate('Group', { id: g.id, name: g.name })} style={({ pressed }) => ({ borderRadius: 26, backgroundColor: bg, overflow: 'hidden', minHeight: 160, transform: [{ scale: pressed ? 0.98 : 1 }] })}>
    <View style={{ position: 'absolute', right: -6, top: -34, left: 0, height: 170 }} pointerEvents="none"><Swirl color={line} /></View>
    <View style={{ padding: 18, gap: 10 }}><View><T w="bold" size={24} tone="white">{g.name}</T><T size={14} style={{ color: '#e6eeff' }}>{count(here.length, 'person', 'people')}, {g.archived ? 'archived' : count(g.expenses, 'expense')}</T></View><Stack people={here} />
      <View>{says.map(([a, b], i) => <View key={i} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}><T tone="white" style={{ flexShrink: 1 }}>{a}</T><T w="bold" tone="white">{b}</T></View>)}{l.length > 3 && <T size={14} tone="white">and {l.length - 3} more</T>}</View></View>
  </Pressable>
}
const FILTERS = ['All groups', 'Groups with something open', 'Groups where you owe', 'Groups where you are owed']
export function Groups() {
  const { me } = useApp(), nav = useNavigation<any>(), q = useHome(), [f, setF] = useState(0), [draft, setDraft] = useState(0), [open, setOpen] = useState(false), [old, setOld] = useState(false), d = q.data
  const quiet = (g: GroupLite) => g.archived || (g.settled && g.expenses > 0), pass = (g: GroupLite) => f === 0 || (f === 1 ? !g.settled : f === 2 ? g.lines.some(l => l.from === me.id) : g.lines.some(l => l.to === me.id))
  const live = d?.groups.filter(g => (f ? true : !quiet(g)) && pass(g)) || [], done = f ? [] : d?.groups.filter(quiet) || [], loose = (d?.people || []).map(p => ({ p, nets: addNets(p.parts.filter(x => !x.group_id)) })).filter(x => x.nets.length)
  return <Page tab refresh={{ busy: q.busy, go: q.reload }} head={<Head back={false} title="Groups" sub={d?.groups.length ? sayOverall(d) : ''} right={d?.groups.length ? <Round n="filter" label="Filter groups" onPress={() => { setDraft(f); setOpen(true) }} /> : undefined} />}>
    <State q={q} />
    {d && !d.groups.length && <Empty icon="people" title="No groups yet" text="Make one for a trip, a flat or an office lunch."><Button label="New group" onPress={() => nav.navigate('NewGroup')} /><Button kind="alt" label="Join with a code" onPress={() => nav.navigate('JoinGroup')} /></Empty>}
    {d && d.groups.length > 0 && <>
      {f > 0 && <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 44, paddingHorizontal: 4 }}><T w="semi" size={15}>{FILTERS[f]}</T><Link label="Clear" onPress={() => setF(0)} /></View>}
      {live.map(g => <GroupCard key={g.id} g={g} />)}{f > 0 && !live.length && <Empty icon="filter" title="None right now" text="No group matches this filter." />}
      {f === 0 && (loose.length > 0 || done.length > 0) && <Card>{loose.map(({ p, nets }, i) => <Row key={p.id} last={i === loose.length - 1 && !done.length} start={<Tile n="person" />} title="Not in a group" sub={nets.map(n => `${n.net > 0 ? `${first(p.name)} owes you` : `You owe ${first(p.name)}`}`)[0]} end={<View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><View>{nets.map(n => <T key={n.currency} w="bold" tone={n.net > 0 ? 'got' : 'link'}>{money(Math.abs(n.net), n.currency)}</T>)}</View><Go /></View>} onPress={() => nav.navigate('Friend', { id: p.id, name: p.name })} />)}
        {done.length > 0 && <Row last start={<Tile n="check" />} title={count(done.length, 'settled up group')} sub={done.map(g => g.name).join(', ')} onPress={() => setOld(!old)} end={<Icon n={old ? 'minus' : 'plus'} s={20} />} />}</Card>}
      {old && done.map(g => <GroupCard key={g.id} g={g} />)}
      <View style={{ flexDirection: 'row', gap: 10 }}><Button flex small kind="alt" icon="plus" label="New group" onPress={() => nav.navigate('NewGroup')} /><Button flex small kind="alt" label="Join with code" onPress={() => nav.navigate('JoinGroup')} /></View></>}
    <Sheet open={open} onClose={() => setOpen(false)} icon="filter" title="Show groups"><View>{FILTERS.map((l, i) => <Pick key={l} title={l} on={draft === i} last={i === 3} onPress={() => setDraft(i)} />)}</View><Button label="Show groups" onPress={() => { setF(draft); setOpen(false) }} /></Sheet>
  </Page>
}

export function NewGroup({ route }: any) {
  const { api, me } = useApp(), nav = useNavigation<any>(), q = useHome(), a = useAction(), { inGroup, d } = useDraft(), [name, setName] = useState(''), [kind, setKind] = useState('trip'), [on, setOn] = useState<number[]>(route.params?.ids || []), [bad, setBad] = useState('')
  const friends = (q.data?.people || []).filter(p => p.friend)
  const save = () => { if (!name.trim()) return setBad('Enter a group name.'); a.run(async () => { const g = await api<G>('/groups', 'POST', { name, kind, currency: me.currency, member_ids: on })
    // made from the middle of an expense: go back to it with the group filled in
    if (d.expr) { inGroup(g); nav.goBack() } else nav.replace('Group', { id: g.id, name: g.name }) }) }
  return <Page head={<Head title="New group" />} dock={<><Say kind="bad" text={a.error} /><Button label={a.busy ? 'Creating group' : 'Create group'} busy={a.busy} onPress={save} /></>}>
    <Field label="Group name" value={name} onChangeText={v => { setName(v); setBad('') }} error={bad} placeholder="Goa trip, Flat 302" maxLength={60} />
    <T w="semi" size={14} tone="mute">What is it for?</T><Choices cols={4} options={KINDS} value={kind} onChange={setKind} />
    <H end={`${on.length} picked`}>Who is in it?</H><State q={q} bones={2} />
    {friends.length > 0 && <Card>{friends.map((p, i) => <Pick many key={p.id} last={i === friends.length - 1} start={<Avatar p={p} s={38} />} title={p.name} on={on.includes(p.id)} onPress={() => setOn(on.includes(p.id) ? on.filter(x => x !== p.id) : [...on, p.id])} />)}</Card>}
    <Button kind="alt" icon="plus" label="Add someone new" onPress={() => nav.navigate('AddFriend')} /><T size={14} tone="mute">You can also invite people with a code after this.</T>
  </Page>
}
export function JoinGroup() {
  const { api, toast } = useApp(), nav = useNavigation<any>(), a = useAction(), [code, setCode] = useState(''), [inIt, setIn] = useState<{ id: number; name: string } | null>(null)
  const go = () => a.run(async () => { if (code.replace(/\s/g, '').length !== 10) throw new Error('A group code has 10 characters. Check it with your friend.'); const g = await api('/groups/join', 'POST', { code }); if (g.already) return setIn(g); nav.replace('Group', { id: g.id, name: g.name }); toast(`You joined ${g.name}`) })
  return <Page head={<Head title="Join a group" />} dock={inIt ? <Button label={`Open ${inIt.name}`} onPress={() => nav.replace('Group', inIt)} /> : <Button label="Join group" busy={a.busy} onPress={go} />}>
    <T tone="mute">Ask a friend in the group for its 10 character code.</T>
    <Field label="Group code" value={code} onChangeText={v => { setCode(v.toUpperCase()); a.setError(''); setIn(null) }} placeholder="68C2510F86" autoCapitalize="characters" autoCorrect={false} maxLength={14} autoFocus error={inIt ? `You are already in ${inIt.name}.` : a.error} onSubmitEditing={go} returnKeyType="go" />
  </Page>
}

const Act = ({ n, label, main, onPress }: { n: any; label: string; main?: boolean; onPress: () => void }) => { const { c } = useApp(); return <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => ({ flex: 1, height: 62, borderRadius: 16, backgroundColor: main ? c.act : c.card, borderWidth: 1, borderColor: main ? c.act : c.line, alignItems: 'center', justifyContent: 'center', gap: 3, opacity: pressed ? 0.7 : 1 })}><Icon n={n} s={20} color={main ? '#ffffff' : undefined} /><T w="semi" size={13} tone={main ? 'white' : undefined} lines={1}>{label}</T></Pressable> }
export function Group({ route }: any) {
  const { id, name } = route.params, { me } = useApp(), nav = useNavigation<any>(), q = useLoad<G>(`/groups/${id}`, true), g = q.data, draft = useDraft(), [panel, setPanel] = useState('')
  const here = g?.members.filter(m => !m.left) || [], l = g ? mine(me.id, g.members, g.debts) : [], quiet = !!g && (g.archived || (!g.debts.length && g.expenses > 0)), [bg, line] = g ? paint(g, quiet) : ['#0b3f9f', '#59b2ff']
  const pay = (x: typeof l[0]) => { setPanel(''); nav.navigate('Record', { from: x.owe ? me : x.other, to: x.owe ? x.other : me, amount: x.d.amount, currency: x.d.currency, group: { id, name: g!.name } }) }, rest = g?.debts.filter(d => d.from !== me.id && d.to !== me.id) || [], who = (x: number) => first(g!.members.find(m => m.id === x)?.name || 'Someone')
  return <><Cover color={bg} height={l.length > 1 ? 232 + (Math.min(l.length, 3) - 1) * 26 : 226} art={<Swirl color={line} />} refresh={q.reload} dock={g && <Button icon="plus" label="Add expense" onPress={() => { draft.inGroup(g, true); nav.navigate('Amount') }} />} top={<View style={{ gap: 8 }}>
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Round n="back" label="Back" white onPress={() => nav.canGoBack() ? nav.goBack() : nav.navigate('Tabs')} />{g && <View style={{ flexDirection: 'row', gap: 8 }}><Round n="search" label="Search expenses" white onPress={() => nav.navigate('GroupSearch', { id, name: g.name })} /><Round n="gear" label="Group settings" white onPress={() => nav.navigate('GroupSettings', { id })} /></View>}</View>
    <View><T w="bold" size={28} tone="white" lines={1}>{g?.name || name}</T>{g && <T size={14} style={{ color: '#e6eeff' }}>{count(here.length, 'person', 'people')}, {count(g.expenses, 'expense')}{g.archived ? ', archived' : ''}</T>}</View>
    {g && (l.length === 1 ? <View><T tone="white">{l[0].owe ? `You owe ${first(l[0].other.name)}` : `${first(l[0].other.name)} owes you`}</T><T w="bold" size={34} tone="white">{money(l[0].d.amount, l[0].d.currency)}</T></View> : l.length ? <View style={{ gap: 2 }}>{l.slice(0, 3).map((x, i) => <View key={i} style={{ flexDirection: 'row', justifyContent: 'space-between' }}><T size={17} tone="white">{x.owe ? `You owe ${first(x.other.name)}` : `${first(x.other.name)} owes you`}</T><T size={18} w="bold" tone="white">{money(x.d.amount, x.d.currency)}</T></View>)}{l.length > 3 && <T size={14} tone="white">and {l.length - 3} more in Balances</T>}</View> : <View><T tone="white">{!g.expenses ? 'No expenses yet' : g.debts.length ? 'You are' : 'Everyone is'}</T>{g.expenses > 0 && <T w="bold" size={34} tone="white">Settled up</T>}</View>)}
  </View>}>
    <State q={q} />
    {g && (!g.rows.length ? <><Empty icon="cash" title="Add your first expense" text="Everyone in the group sees it straight away." /><Button kind="alt" icon="share" label="Invite more people" onPress={() => setPanel('invite')} /></> : <>
      <View style={{ flexDirection: 'row', gap: 8 }}><Act main n="swap" label="Settle up" onPress={() => setPanel('settle')} /><Act n="scale" label="Balances" onPress={() => nav.navigate('Balances', { id })} /><Act n="bars" label="Totals" onPress={() => nav.navigate('Totals', { id, name: g.name })} /><Act n="share" label="Invite" onPress={() => setPanel('invite')} /></View>
      <Lines rows={g.rows} path={`/groups/${id}`} /></>)}
  </Cover>
  {g && <>
    <InviteSheet g={g} open={panel === 'invite'} onClose={() => setPanel('')} />
    <Sheet open={panel === 'settle'} onClose={() => setPanel('')} icon={l.length ? 'swap' : 'check'} title={l.length ? `Settle up in ${g.name}` : g.debts.length ? 'You are settled up' : 'Everyone is settled up'} text={l.length ? 'Pick a payment to record. SmartSplit does not move any money.' : `There is nothing for you to record in ${g.name}.`}>
      {l.length > 0 && <Card>{l.map((x, i) => <Row key={i} last={i === l.length - 1} start={<Avatar p={x.other} />} title={x.owe ? `You pay ${first(x.other.name)}` : `${first(x.other.name)} paid you`} sub={x.owe ? 'You owe' : 'Owes you'} end={<View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><T w="bold" size={17} tone={x.owe ? 'link' : 'got'}>{money(x.d.amount, x.d.currency)}</T><Go /></View>} onPress={() => pay(x)} />)}</Card>}
      {rest.length > 0 && <T size={15} tone="mute">{rest.slice(0, 3).map(d => `${who(d.from)} owes ${who(d.to)} ${money(d.amount, d.currency)}.`).join(' ')} Only they can record {rest.length === 1 ? 'that one' : 'those'}.</T>}
      {g.debts.length > 0 && <Button kind="alt" label="See all balances" onPress={() => { setPanel(''); nav.navigate('Balances', { id }) }} />}</Sheet></>}
  </>
}
function InviteSheet({ g, open, onClose }: { g: G; open: boolean; onClose: () => void }) {
  const { c } = useApp(), [done, setDone] = useState(false), message = `Join "${g.name}" on SmartSplit. Open the app, tap Groups, then Join with code: ${g.invite}\n\nGet the app: https://github.com/gbhanu1998-dotcom/smartsplit/releases/latest`
  return <Sheet open={open} onClose={() => { setDone(false); onClose() }} icon="share" title={`Invite to ${g.name}`} text="Anyone with this code can join and see every expense in the group.">
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderWidth: 2, borderStyle: 'dashed', borderColor: c.field, borderRadius: 20, padding: 12, paddingLeft: 18 }}><T w="bold" size={22} style={{ letterSpacing: 1 }}>{g.invite}</T><Button small kind="alt" label={done ? 'Copied' : 'Copy'} onPress={() => { Clipboard.setStringAsync(g.invite); setDone(true) }} /></View>
    <Button label="Share the code" onPress={() => Share.share({ message }).catch(() => {})} /></Sheet>
}

export function Balances({ route }: any) {
  const { id } = route.params, { api, me, c, toast } = useApp(), nav = useNavigation<any>(), q = useLoad<G>(`/groups/${id}`, true), g = q.data, [how, setHow] = useState(false), a = useAction()
  const nm = (x: number) => x === me.id ? 'you' : first(g!.members.find(m => m.id === x)?.name || 'Someone'), open = g ? g.members.filter(m => m.nets.length).sort((x, y) => y.nets[0].net - x.nets[0].net) : []
  const line = (d: Debt, i: number) => { const im = d.from === me.id || d.to === me.id, other = g!.members.find(m => m.id === (d.from === me.id ? d.to : d.from))!; return <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 58, marginLeft: 50, borderTopWidth: 1, borderTopColor: c.line, paddingVertical: 6 }}><View style={{ flex: 1 }}><T size={15}>{cap(nm(d.from))} {d.from === me.id ? 'owe' : 'owes'} {nm(d.to)}</T><T w="bold" size={15}>{money(d.amount, d.currency)}</T></View>{im && <Button small kind={d.from === me.id ? 'main' : 'alt'} label="Record" onPress={() => nav.navigate('Record', { from: d.from === me.id ? me : other, to: d.from === me.id ? other : me, amount: d.amount, currency: d.currency, group: { id, name: g!.name } })} />}{d.to === me.id && other.joined && <Round n="bell" label={`Remind ${first(other.name)}`} onPress={() => a.run(async () => { await api('/remind', 'POST', { user_id: other.id }); toast(`Reminder sent to ${first(other.name)}`) })} />}</View> }
  return <Page refresh={{ busy: q.busy, go: q.reload }} head={<Head title="Balances" sub={g?.name} />}><State q={q} /><Say kind="bad" text={a.error} />
    {g && (!g.debts.length ? <Empty icon="check" title="Everyone is settled up" text="Nobody owes anything in this group." /> : <>
      <Card style={{ paddingVertical: 2 }}>{open.map((m, i) => <View key={m.id} style={{ paddingVertical: 12, borderBottomWidth: i === open.length - 1 ? 0 : 1, borderBottomColor: c.line }}>{m.nets.map((n, k) => <View key={n.currency} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 6 }}>{k ? <View style={{ width: 38 }} /> : <Avatar p={m} s={38} />}<T w="semi" style={{ flex: 1 }}>{m.id === me.id ? n.net > 0 ? 'You are owed' : 'You owe' : `${first(m.name)} ${n.net > 0 ? 'is owed' : 'owes'}`}</T><T w="bold" size={17} tone={n.net > 0 ? 'got' : 'link'}>{money(Math.abs(n.net), n.currency)}</T></View>)}{g.debts.filter(d => m.nets[0].net > 0 ? d.to === m.id : d.from === m.id && !open.some(o => o.id === d.to && o.nets[0].net > 0)).map(line)}</View>)}</Card>
      <Say icon="swap" text={g.simplify ? `${count(g.debts.length, 'payment')} ${g.debts.length === 1 ? 'settles' : 'settle'} the whole group. Debts are simplified so nobody pays twice.` : `${count(g.debts.length, 'payment')} to settle the group. Turn on Simplify debts in group settings for fewer.`} /><View style={{ alignSelf: 'flex-start', paddingVertical: 8 }}><Link label="How this works" onPress={() => setHow(true)} /></View></>)}
    <Sheet open={how} onClose={() => setHow(false)} icon="swap" title="Fewer payments, same totals" text="Nobody owes more or less. We only cut out the extra payments."><View style={{ borderRadius: 20, backgroundColor: c.tile, padding: 16, gap: 2 }}><T w="semi" size={14} tone="mute">Without simplifying</T><T>You owe Ravi ₹500</T><T>Asha owes you ₹500</T></View><View style={{ borderRadius: 20, backgroundColor: c.gotbg, padding: 16, gap: 2 }}><T w="semi" size={14} tone="got">Simplified</T><T>Asha pays Ravi ₹500. You pay nothing.</T></View><Button label="Got it" onPress={() => setHow(false)} /></Sheet>
  </Page>
}

type Tot = { currency: string; months: string[]; spent: { currency: string; amount: number; n: number }[]; people: { currency: string; id: number; name: string; paid: number; share: number }[]; categories: { currency: string; category: string; amount: number }[] }
export function Totals({ route }: any) {
  const { id, name } = route.params, { me, c } = useApp(), [m, setM] = useState(''), [cur, setCur] = useState(''), q = useLoad<Tot>(`/groups/${id}/totals${m ? '?month=' + m : ''}`), d = q.data
  const [months, setMonths] = useState<string[]>([]); useEffect(() => { if (d) setMonths(d.months) }, [d])
  const on = d ? d.spent.find(s => s.currency === (cur || d.currency)) || d.spent[0] : undefined, people = d?.people.filter(p => p.currency === on?.currency) || [], my = people.find(p => p.id === me.id), top = Math.max(1, ...people.map(p => p.paid))
  return <Page head={<Head title="Totals" sub={name} />}>
    <Chips><Chip label="All time" on={!m} onPress={() => setM('')} />{months.map(x => <Chip key={x} label={monthName(x)} on={m === x} onPress={() => setM(x)} />)}</Chips>
    <State q={q} />
    {d && !on && <Empty icon="bars" title="Nothing spent here" text="Totals appear once the group has an expense." />}
    {d && on && <>{d.spent.length > 1 && <Chips>{d.spent.map(s => <Chip key={s.currency} label={s.currency} on={s === on} onPress={() => setCur(s.currency)} />)}</Chips>}
      <Card style={{ padding: 16 }}><T size={15} tone="mute">The group spent</T><T w="bold" size={34}>{money(on.amount, on.currency)}</T><View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>{([['You paid', my?.paid], ['Your share', my?.share]] as const).map(([l, v]) => <View key={l} style={{ flex: 1 }}><T size={14} tone="mute">{l}</T><T w="bold" size={18}>{money(v || 0, on.currency)}</T></View>)}</View></Card>
      <H>Who paid</H><Card style={{ paddingVertical: 8 }}>{people.map(p => <View key={p.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 54 }}><Avatar p={p} s={36} /><View style={{ flex: 1, gap: 5 }}><View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><T size={15}>{p.id === me.id ? 'You' : first(p.name)}</T><T size={15} w="bold">{money(p.paid, on.currency)}</T></View><View style={{ height: 12, borderRadius: 6, backgroundColor: c.tile }}><View style={{ width: `${Math.max(p.paid ? 3 : 0, p.paid / top * 100)}%`, height: 12, borderRadius: 6, backgroundColor: face(p.id) }} /><View style={{ position: 'absolute', left: `${Math.min(100, p.share / top * 100)}%`, top: -3, width: 2, height: 18, backgroundColor: c.ink }} /></View></View></View>)}<T size={14} tone="mute" style={{ paddingVertical: 6 }}>The line marks each person's own share</T></Card>
      <H>By category</H><Card>{d.categories.filter(x => x.currency === on.currency).map((x, i, l) => <Row key={x.category} last={i === l.length - 1} start={<Tile n={cat(x.category)} s={40} />} title={cap(x.category)} sub={`${Math.round(x.amount / on.amount * 100)}%`} end={<T w="bold">{money(x.amount, on.currency)}</T>} />)}</Card></>}
  </Page>
}

export function GroupSearch({ route }: any) {
  const { id, name } = route.params, [v, setV] = useState(''), [f, setF] = useState(''), [k, setK] = useState(''), group = useLoad<G>(`/groups/${id}`, true)
  useEffect(() => { const t = setTimeout(() => setF(v.trim()), 300); return () => clearTimeout(t) }, [v])
  const path = `/groups/${id}/search?q=${encodeURIComponent(f)}${k ? '&category=' + k : ''}`, q = useLoad<Line[]>(path), cats = [...new Set((group.data?.rows || []).flatMap(r => r.category ? [r.category] : []))]
  return <Page head={<Head title="Search" sub={name} />}><Find focus value={v} onChange={setV} label="Search expenses" />
    <Chips><Chip label="All" on={!k} onPress={() => setK('')} />{cats.map(x => <Chip key={x} label={cap(x)} on={k === x} onPress={() => setK(x)} />)}</Chips><State q={q} />
    {q.data && (q.data.length ? <><T size={14} tone="mute">{q.data.length === 50 ? 'First 50 expenses' : count(q.data.length, 'expense')}</T><Lines rows={q.data} path={path} /></> : <Empty icon="search" title={f ? `No expense matches "${f}"` : 'No expenses here'} text="Try a shorter word, or clear the search."><Button kind="alt" label="Clear search" onPress={() => { setV(''); setK('') }} /></Empty>)}</Page>
}

export function GroupSettings({ route }: any) {
  const { id } = route.params, { api, me, toast } = useApp(), nav = useNavigation<any>(), q = useLoad<G>(`/groups/${id}`, true), g = q.data, a = useAction(), [panel, setPanel] = useState(''), [who, setWho] = useState<G['members'][0] | null>(null)
  const here = g?.members.filter(m => !m.left) || [], patch = (b: object, after?: () => void) => a.run(async () => { q.put(await api(`/groups/${id}`, 'PATCH', b)); after?.() }), bal = (m: G['members'][0]) => m.nets.length ? m.nets.map(n => `${n.net > 0 ? 'is owed' : 'owes'} ${money(Math.abs(n.net), n.currency)}`).join(', ') : 'settled up'
  const save = () => a.run(async () => { const { csv } = await api(`/groups/${id}/export`), f = new File(Paths.cache, `${g!.name.replace(/[^\w ]/g, '').trim() || 'group'}.csv`); if (f.exists) f.delete(); f.create(); f.write('\ufeff' + csv); await Sharing.shareAsync(f.uri, { mimeType: 'text/csv', dialogTitle: 'Save or share the file' }); setPanel('') })
  const maker = g && (g.created_by === me.id || !here.some(m => m.id === g.created_by)), iOwe = here.find(m => m.id === me.id)?.nets.length
  return <Page head={<Head title="Group settings" />}><State q={q} />{!panel && <Say kind="bad" text={a.error} />}
    {g && <>
      <Card><Row last start={<Tile n={kindIcon[g.kind]} s={48} />} title={g.name} sub={`${cap(g.kind)}, in ${g.currency}`} end={<Icon n="edit" s={20} />} onPress={() => nav.navigate('GroupEdit', { id })} /></Card>
      <H end={String(here.length)}>People</H>
      <Card><Row start={<Tile n="addp" s={40} />} title="Add people" onPress={() => nav.navigate('AddPeople', { id })} /><Row start={<Tile n="share" s={40} />} title="Invite with a code" onPress={() => setPanel('invite')} />{here.map((m, i) => <Row key={m.id} last={i === here.length - 1} start={<Avatar p={m} s={40} />} title={m.id === me.id ? `${m.name} (you)` : m.name} sub={[bal(m), m.id === g.created_by && 'made this group', !m.joined && 'not signed up yet'].filter(Boolean).join(', ')} end={m.id !== me.id ? <Icon n="dots" s={20} /> : null} onPress={m.id !== me.id ? () => { a.setError(''); setWho(m) } : undefined} />)}</Card>
      <H>How it splits</H>
      <Card><Row start={<Tile n="swap" s={40} />} title="Simplify debts" sub="Fewest payments" end={<Flip label="Simplify debts" on={g.simplify} onChange={simplify => patch({ simplify })} />} /><Row last start={<Tile n="scale" s={40} />} title="Usual split" sub={{ equal: 'Equally', percent: 'By percent', shares: 'By shares' }[g.usual_split]} onPress={() => nav.navigate('UsualSplit', { id })} /></Card>
      <H>More</H>
      <Card><Row start={<Tile n="down" s={40} />} title="Export to a spreadsheet" onPress={() => setPanel('export')} /><Row start={<Tile n="box" s={40} />} title={g.archived ? 'Bring back from archive' : 'Archive group'} sub={g.archived ? undefined : 'Move it to the bottom of your list'} onPress={() => g.archived ? patch({ archived: false }, () => toast('Group is back in your list')) : setPanel('archive')} /><Row last start={<Tile n="out" s={40} />} title="Leave group" onPress={() => { a.setError(''); setPanel('leave') }} /></Card>
      <InviteSheet g={g} open={panel === 'invite'} onClose={() => setPanel('')} />
      <Sheet open={panel === 'export'} onClose={() => setPanel('')} icon="down" title={`Export ${g.name}`} text="A spreadsheet with every expense, who paid and each share."><Say kind="bad" text={a.error} /><View style={{ gap: 6 }}><Button label="Save or share the file" busy={a.busy} onPress={save} /><Button kind="text" label="Cancel" onPress={() => setPanel('')} /></View></Sheet>
      <Ask open={panel === 'archive'} onClose={() => setPanel('')} icon="box" title={`Archive ${g.name}?`} text="It moves to the bottom of your groups for everyone. Nothing is deleted and you can bring it back." yes="Archive group" no="Keep it" go={async () => { await api(`/groups/${id}`, 'PATCH', { archived: true }); setPanel(''); nav.navigate('Tabs', { screen: 'Groups' }); toast(`${g.name} archived`) }} />
      {iOwe ? <Ask open={panel === 'leave'} onClose={() => setPanel('')} icon="warn" title="Settle up before you leave" text={`You still have an open balance in ${g.name}.`} yes="See balances" go={() => { setPanel(''); nav.navigate('Balances', { id }) }} />
        : <Ask open={panel === 'leave'} onClose={() => setPanel('')} icon="out" bad title={`Leave ${g.name}?`} text="You stop seeing this group. Your past expenses stay for the others." yes="Leave group" no="Stay in the group" go={async () => { await api(`/groups/${id}/members/${me.id}`, 'DELETE'); setPanel(''); nav.navigate('Tabs', { screen: 'Groups' }); toast(`You left ${g.name}`) }} />}
      {who && (!maker ? <Ask open onClose={() => setWho(null)} icon="lock" title={`Only ${first(here.find(m => m.id === g.created_by)?.name || 'the maker')} can remove people`} text="They made this group. Ask them, or leave the group yourself." yes="OK" no="Close" go={() => setWho(null)} />
        : who.nets.length ? <Ask open onClose={() => setWho(null)} icon="warn" title={`${first(who.name)} has to settle up first`} text={`${first(who.name)} ${bal(who)} in ${g.name}. Remove them after that is paid.`} yes="See balances" go={() => { setWho(null); nav.navigate('Balances', { id }) }} />
        : <Ask open onClose={() => setWho(null)} start={<Avatar p={who} s={52} />} bad title={`Remove ${first(who.name)} from the group?`} text={`Past expenses stay. ${first(who.name)} will not see the group, and the invite code changes.`} yes="Remove from group" no={`Keep ${first(who.name)}`} go={async () => { await api(`/groups/${id}/members/${who.id}`, 'DELETE'); setWho(null); q.reload(); toast(`${first(who.name)} removed`) }} />)}
    </>}
  </Page>
}
export function GroupEdit({ route }: any) {
  const { id } = route.params, { api, toast } = useApp(), nav = useNavigation<any>(), q = useLoad<G>(`/groups/${id}`, true), g = q.data, a = useAction(), [e, setE] = useState<{ name?: string; kind?: string; currency?: string }>({}), [pick, setPick] = useState(false), cur = e.currency ?? g?.currency ?? 'INR', name = e.name ?? g?.name ?? ''
  return <Page head={<Head title="Edit group" />} dock={g && <Button label="Save changes" busy={a.busy} onPress={() => a.run(async () => { if (!name.trim()) throw new Error('Enter a group name.'); await api(`/groups/${id}`, 'PATCH', e); nav.goBack(); toast('Group saved') })} />}><State q={q} />
    {g && <><Field label="Group name" value={name} onChangeText={v => setE({ ...e, name: v })} error={a.error} maxLength={60} /><T w="semi" size={14} tone="mute">What is it for?</T><Choices cols={4} options={KINDS} value={e.kind ?? g.kind} onChange={kind => setE({ ...e, kind })} /><Card><Row last start={<Tile n="globe" s={40} />} title="Currency" sub={`${cur}, for new expenses`} onPress={() => setPick(true)} /></Card><CurrencySheet open={pick} onClose={() => setPick(false)} value={cur} onPick={currency => setE({ ...e, currency })} text="New expenses start in this currency. Old ones do not change." /></>}</Page>
}
export function AddPeople({ route }: any) {
  const { id } = route.params, { api, toast } = useApp(), nav = useNavigation<any>(), g = useLoad<G>(`/groups/${id}`, true), q = useHome(), a = useAction(), [on, setOn] = useState<number[]>([]), [f, setF] = useState('')
  const all = (q.data?.people || []).filter(p => p.friend && !g.data?.members.some(m => m.id === p.id && !m.left)), hit = all.filter(p => p.name.toLowerCase().includes(f.trim().toLowerCase()))
  return <Page head={<Head title="Add people" sub={g.data?.name} />} dock={on.length ? <><Say kind="bad" text={a.error} /><Button label={`Add ${count(on.length, 'person', 'people')}`} busy={a.busy} onPress={() => a.run(async () => { await api(`/groups/${id}/members`, 'POST', { user_ids: on }); nav.goBack(); toast(`${list(all.filter(p => on.includes(p.id)).map(p => first(p.name)))} added`) })} /></> : undefined}>
    <State q={q} />{all.length > 5 && <Find value={f} onChange={setF} label="Search friends" />}
    {hit.length > 0 ? <Card>{hit.map((p, i) => <Pick many key={p.id} last={i === hit.length - 1} start={<Avatar p={p} s={38} />} title={p.name} on={on.includes(p.id)} onPress={() => setOn(on.includes(p.id) ? on.filter(x => x !== p.id) : [...on, p.id])} />)}</Card> : q.data && <Say text={all.length ? 'No friend with that name.' : 'All your friends are already in this group.'} />}
    <Button kind="alt" icon="plus" label="Add someone new" onPress={() => nav.navigate('AddFriend')} /><T size={14} tone="mute">New people see all past expenses. They only owe for new ones they are part of.</T></Page>
}
export function UsualSplit({ route }: any) {
  const { id } = route.params, { api, me, toast } = useApp(), nav = useNavigation<any>(), q = useLoad<G>(`/groups/${id}`, true), g = q.data, a = useAction(), [e, setE] = useState<{ k?: string; w: Record<number, string> }>({ w: {} })
  const here = g?.members.filter(m => !m.left) || [], k = e.k ?? g?.usual_split ?? 'equal', w = (m: G['members'][0]) => e.w[m.id] ?? String(m.weight ?? ''), sum = here.reduce((s, m) => s + (Number(w(m)) || 0), 0)
  return <Page head={<Head title="Usual split" sub={g?.name} />} dock={g && <><Say kind="bad" text={a.error} /><Button label="Save" busy={a.busy} onPress={() => a.run(async () => { await api(`/groups/${id}`, 'PATCH', { usual_split: k, weights: Object.fromEntries(here.map(m => [m.id, Number(w(m)) || 0])) }); nav.goBack(); toast('Usual split saved') })} /></>}><State q={q} />
    {g && <><T tone="mute">New expenses start this way. You can still change any of them.</T><Seg value={k} onChange={v => { a.setError(''); setE({ k: v, w: v === g.usual_split ? {} : Object.fromEntries(here.map(m => [m.id, ''])) }) }} options={[['equal', 'Equally'], ['percent', 'By percent'], ['shares', 'By shares']]} />
      {k === 'equal' ? <Say icon="check" text="Everyone pays the same." /> : <><Card>{here.map((m, i) => <Row key={m.id} last={i === here.length - 1} start={<Avatar p={m} s={42} />} title={m.id === me.id ? 'You' : m.name} end={<Num w={92} label={`${k === 'percent' ? 'Percent' : 'Shares'} for ${m.name}`} value={w(m)} onChange={v => setE({ k, w: { ...e.w, [m.id]: v } })} />} />)}</Card>{k === 'percent' ? <Say kind={sum === 100 ? 'good' : 'info'} text={sum === 100 ? 'Adds up to 100%' : `${sum}% so far. It must add up to 100%.`} /> : <T size={14} tone="mute">For example, a couple can count as 2 and a single person as 1.</T>}</>}</>}</Page>
}
