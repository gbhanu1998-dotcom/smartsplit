import { useState } from 'react'
import { Linking, Share, useWindowDimensions, View } from 'react-native'
import { useNavigation } from '@react-navigation/native'
import Svg, { Circle, Path } from 'react-native-svg'
import { addNets, first, money, overall, brief as short_ } from './logic'
import { Avatar, Button, Card, Cover, Empty, Field, Find, Go, H, Head, Icon, Nets, Page, Pick, Round, Row, Say, Sheet, State, T, Tile, kindIcon, useAction, useApp, useLoad } from './ui'
import type { HomeData, Waiting } from './types'
import { Lines } from './lines'
import { useDraft } from './draft'
import { AskPush } from './push'

export const useHome = () => useLoad<HomeData>('/home', true)
export const sayOverall = (d?: HomeData, only?: string) => {
  if (!d) return ''
  if (!d.totals.length) return 'You are all settled up'
  const t = only ? d.totals.filter(x => x.currency === only) : d.totals, o = overall(t)
  return o ? `Overall, ${[o.owe && `you owe ${o.owe}`, o.owed && `you are owed ${o.owed}`].filter(Boolean).join(', ')}` : t.length ? 'Overall, it evens out' : `Nothing open in ${only}`
}

function Ribbons({ owe, owed }: { owe: number; owed: number }) {
  const { width } = useWindowDimensions(), k = width / 390, cur = useApp().me.currency, w = (v: number, o: number) => v ? Math.max(42, 58 * Math.sqrt(v / Math.max(v, o))) : 42, wp = w(owe, owed), wg = w(owed, owe)
  return <View accessible accessibilityLabel={`You owe ${money(owe, cur)}. You are owed ${money(owed, cur)}.`} style={{ position: 'absolute', left: 0, top: 72, width, height: 220 * k }}>
    <Svg width={width} height={220 * k} viewBox="0 0 390 220" fill="none"><Path d="M-50 118C-20 118 -10 62 50 62H296" stroke="#7cc2ff" strokeWidth={wp} /><Path d={`M300 ${62 - wp / 2 - 10}L362 62L300 ${62 + wp / 2 + 10}Z`} fill="#7cc2ff" stroke="#7cc2ff" strokeWidth={10} strokeLinejoin="round" /><Path d="M440 104C410 104 400 156 340 156H94" stroke="#2fdcab" strokeWidth={wg} /><Path d={`M90 ${156 - wg / 2 - 10}L28 156L90 ${156 + wg / 2 + 10}Z`} fill="#2fdcab" stroke="#2fdcab" strokeWidth={10} strokeLinejoin="round" /></Svg>
    {([['You owe', owe, 62, 24, 66], ['You are owed', owed, 156, 84, 22]] as const).map(([l, v, y, a, b]) => <View key={l} style={{ position: 'absolute', left: a * k, right: b * k, top: y * k - 24, height: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}><T w="semi" style={{ color: '#0b1f44' }}>{l}</T><T w="bold" size={26} style={{ color: '#0b1f44' }}>{short_(v, cur)}</T></View>)}
  </View>
}
const Clear = () => <Svg width="100%" height={200} viewBox="0 0 390 200" preserveAspectRatio="xMidYMid slice" fill="none" style={{ marginTop: 76 }}><Path d="M-30 145C60 55 150 55 195 100S330 145 430 55" stroke="#7cc2ff" strokeWidth={30} /><Path d="M-30 55C60 145 150 145 195 100S330 55 430 145" stroke="#2fdcab" strokeWidth={30} /><Circle cx={195} cy={100} r={34} fill="#ffffff" /><Path d="M180 101l11 11l20-22" stroke="#0b3f9f" strokeWidth={7} strokeLinecap="round" strokeLinejoin="round" /></Svg>

export function Arrived({ w }: { w: Waiting }) {
  const nav = useNavigation<any>()
  return <Card style={{ paddingVertical: 8 }}><Row last start={<Avatar p={{ id: w.from_id, name: w.from_name }} />} title={`Did ${money(w.amount, w.currency)} arrive?`} sub={`${first(w.from_name)}${w.group_name ? ', ' + w.group_name : ''}`} end={<Button small label="Answer" onPress={() => nav.navigate('Payment', { id: w.id })} />} /></Card>
}

export function Home() {
  const { me, c } = useApp(), nav = useNavigation<any>(), q = useHome(), d = q.data, { width } = useWindowDimensions()
  const main = d?.totals.find(t => t.currency === me.currency) || { owe: 0, owed: 0 }, others = d?.totals.filter(t => t.currency !== me.currency) || []
  const people = (d?.people || []).map(p => ({ ...p, nets: addNets(p.parts) })), owe = people.filter(p => p.nets.some(n => n.net < 0)), owed = people.filter(p => p.nets.some(n => n.net > 0))
  const where = (p: typeof people[0], sign: number) => [...new Set(p.parts.filter(x => x.net * sign > 0).map(x => d!.groups.find(g => g.id === x.group_id)?.name || 'No group'))].join(', ')
  // one place to pay: straight to the payment. Several: choose which one first
  const pay = (p: typeof people[0]) => { const l = p.parts.filter(x => x.net < 0), g = d!.groups.find(x => x.id === l[0].group_id); if (l.length > 1) nav.navigate('Friend', { id: p.id, name: p.name, settle: true }); else nav.navigate('Record', { from: me, to: { id: p.id, name: p.name }, amount: -l[0].net, currency: l[0].currency, group: g ? { id: g.id, name: g.name } : null }) }
  const settled = d && !d.totals.length, blank = d && !d.people.length && !d.groups.length
  if (blank) return <Cover tab color={c.head} height={260} art={<Clear />} top={<View style={{ gap: 2 }}><T w="bold" size={24} tone="white">Hi {first(me.name)}, who are you splitting with?</T></View>} refresh={q.reload}>
    <Card><Row start={<Tile n="plane" />} title="A group" sub="Trip, flat, office lunch" onPress={() => nav.navigate('NewGroup')} /><Row start={<Tile n="addp" />} title="One person" sub="Just the two of you" onPress={() => nav.navigate('AddFriend')} /><Row last start={<Tile n="code" />} title="I have a code" sub="Join a group a friend made" onPress={() => nav.navigate('JoinGroup')} /></Card>
    <H>What the ribbons mean</H><View style={{ flexDirection: 'row', gap: 10 }}>{([['out2', 'Blue goes out', 'Money you owe', c.link, c.tint], ['in2', 'Green comes in', 'Money owed to you', c.got, c.gotbg]] as const).map(([i, a, b, fg, bg]) => <View key={a} style={{ flex: 1, borderRadius: 18, backgroundColor: bg, padding: 14, gap: 4 }}><Icon n={i} color={fg} w={2.5} /><T w="bold" style={{ color: fg }}>{a}</T><T size={14}>{b}</T></View>)}</View>
  </Cover>
  return <Cover tab color={c.head} height={290} refresh={q.reload} art={settled ? <Clear /> : d ? <Ribbons owe={main.owe} owed={main.owed} /> : null} top={<View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}><View style={{ flex: 1 }}><T w="bold" size={24} tone="white">Hi {first(me.name)}</T><T style={{ color: '#dbe7ff' }}>{d ? sayOverall(d, me.currency) : q.error ? 'Could not get your balances' : 'Getting your latest balances'}</T></View><Round n="addp" label="Add a friend" white onPress={() => nav.navigate('AddFriend')} /></View>}>
    <State q={q} />
    {d && <>
      {d.waiting.map(w => <Arrived key={w.id} w={w} />)}
      {others.length > 0 && <Card style={{ paddingVertical: 12, gap: 6 }}><T w="semi" size={14} tone="mute">In other currencies</T>{others.map(t => <View key={t.currency} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>{t.owe ? <T w="semi" tone="link">You owe {money(t.owe, t.currency)}</T> : <View />}{t.owed ? <T w="semi" tone="got">You are owed {money(t.owed, t.currency)}</T> : null}</View>)}</Card>}
      {owe.length > 0 && <><H end={owe.length === 1 ? '1 person' : owe.length + ' people'}>Who you owe</H><Card>{owe.map((p, i) => <Row key={p.id} last={i === owe.length - 1} start={<Avatar p={p} />} title={p.name} sub={<View><T size={13} tone="mute" lines={2}>{where(p, -1)}</T>{p.nets.filter(n => n.net < 0).map(n => <T key={n.currency} w="bold" size={17} fit tone="link">{money(-n.net, n.currency)}</T>)}</View>} onPress={() => nav.navigate('Friend', { id: p.id, name: p.name })} end={<Button small label={width < 385 ? 'Record' : 'Record payment'} onPress={() => pay(p)} />} />)}</Card></>}
      {owed.length > 0 && <><H end={owed.length === 1 ? '1 person' : owed.length + ' people'}>Who owes you</H><Card>{owed.map((p, i) => <Row key={p.id} last={i === owed.length - 1} start={<Avatar p={p} />} title={p.name} sub={where(p, 1)} onPress={() => nav.navigate('Friend', { id: p.id, name: p.name })} end={<View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><View>{p.nets.filter(n => n.net > 0).map(n => <T key={n.currency} w="bold" size={17} tone="got">{money(n.net, n.currency)}</T>)}</View><Go /></View>} />)}</Card></>}
      {settled && <T size={15} tone="mute">Tap + when you next pay for something together.</T>}
      <Card><Row last start={<Tile n="people" s={40} />} title="All friends" sub={`${d.people.length} ${d.people.length === 1 ? 'friend' : 'friends'}, ${people.filter(p => !p.nets.length).length} settled up`} onPress={() => nav.navigate('Friends')} /></Card>
      <AskPush />
    </>}
  </Cover>
}

export function Friends() {
  const nav = useNavigation<any>(), q = useHome(), [f, setF] = useState(''), all = q.data?.people || [], hit = all.filter(p => (p.name + ' ' + p.email).toLowerCase().includes(f.trim().toLowerCase()))
  return <Page refresh={{ busy: q.busy, go: q.reload }} head={<Head title="Friends" sub={sayOverall(q.data)} right={<Round n="addp" label="Add a friend" onPress={() => nav.navigate('AddFriend')} />} />}>
    <State q={q} />
    {q.data && (all.length === 0 ? <Empty icon="people" title="No friends yet" text="Add the people you share costs with."><Button label="Add a friend" onPress={() => nav.navigate('AddFriend')} /></Empty> : <>
      <Find value={f} onChange={setF} label="Search friends" />
      {hit.length ? <Card>{hit.map((p, i) => <Row key={p.id} last={i === hit.length - 1} start={<Avatar p={p} />} title={p.name} sub={p.joined ? [...new Set(q.data!.groups.filter(g => g.members.some(m => m.id === p.id && !m.left)).map(g => g.name))].join(', ') || 'No group' : 'Not signed up yet'} end={<Nets nets={addNets(p.parts)} />} onPress={() => nav.navigate('Friend', { id: p.id, name: p.name })} />)}</Card>
        : <Empty icon="search" title={`No friend called ${f.trim()}`} text="Check the spelling, or add them."><Button label={`Add ${f.trim()} as a friend`} onPress={() => nav.navigate('AddFriend', { name: f.trim() })} /></Empty>}
      <Button kind="alt" icon="plus" label="Add a friend" onPress={() => nav.navigate('AddFriend')} /></>)}
  </Page>
}

export function AddFriend({ route }: any) {
  const { api, toast } = useApp(), nav = useNavigation<any>(), a = useAction(), draft = useDraft(), [name, setName] = useState(route.params?.name || ''), [to, setTo] = useState(''), [tell, setTell] = useState(true), [bad, setBad] = useState('')
  const save = () => {
    const mobile = /^[+\d\s-]{6,}$/.test(to.trim())
    if (!to.trim()) return setBad('Enter their email or mobile number.')
    if (!mobile && !name.trim()) return setBad('Enter their name too.')
    setBad(''); a.run(async () => {
      const p = await api('/friends', 'POST', mobile ? { phone: to } : { name, email: to })
      nav.goBack(); toast(`${first(p.name)} is now your friend`, 'Add expense', () => { draft.start({ people: [{ id: p.id, name: p.name }] }); nav.navigate('Amount') })
      if (tell) { const message = `Hi ${first(p.name)}, I added you on SmartSplit to split our costs. ${mobile ? '' : `Sign in with ${p.email}: `}https://github.com/gbhanu1998-dotcom/smartsplit/releases/latest`; Linking.openURL('whatsapp://send?text=' + encodeURIComponent(message)).catch(() => Share.share({ message }).catch(() => {})) }
    })
  }
  return <Page head={<Head title="Add a friend" />} dock={<Button label="Add friend" busy={a.busy} onPress={save} />}>
    <Field label="Their name" value={name} onChangeText={setName} placeholder="Priya Shah" maxLength={60} returnKeyType="next" />
    <Field label="Their email or mobile number" value={to} onChangeText={v => { setTo(v); setBad(''); a.setError('') }} placeholder="priya@gmail.com" autoCapitalize="none" autoCorrect={false} keyboardType="email-address" error={bad || a.error} returnKeyType="done" onSubmitEditing={save} />
    <Card style={{ paddingVertical: 6 }}><Pick many last start={<Tile n="wa" />} title="Tell them on WhatsApp" sub="You see the message first" on={tell} onPress={() => setTell(!tell)} /></Card>
    <T size={14} tone="mute">You can split with them right away, even before they join.</T>
  </Page>
}

type FriendData = { id: number; name: string; email: string; joined: boolean; friend: boolean; outside: { currency: string; net: number }[]; groups: { id: number; name: string; kind: keyof typeof kindIcon; nets: { currency: string; net: number }[] }[]; rows: any[] }
export function Friend({ route }: any) {
  const { id, name } = route.params, { api, me, c, toast } = useApp(), nav = useNavigation<any>(), draft = useDraft(), q = useLoad<FriendData>(`/friends/${id}`, true), d = q.data, who = first(d?.name || name)
  const [panel, setPanel] = useState(route.params.settle ? 'settle' : ''), r = useAction(), del = useAction()
  const scopes = d ? [...d.outside.map(n => ({ ...n, group: null as null | { id: number; name: string } })), ...d.groups.flatMap(g => g.nets.map(n => ({ ...n, group: { id: g.id, name: g.name } })))] : [], nets = addNets(scopes)
  const record = (s: typeof scopes[0]) => { setPanel(''); nav.navigate('Record', { from: s.net < 0 ? me : { id, name: d!.name }, to: s.net < 0 ? { id, name: d!.name } : me, amount: Math.abs(s.net), currency: s.currency, group: s.group }) }
  const settle = () => scopes.length === 1 ? record(scopes[0]) : setPanel('settle')
  const owes = nets.filter(n => n.net > 0), message = `Hi ${who}, ${owes.map(n => money(n.net, n.currency)).join(' and ')} is open between us on SmartSplit. Could you send it when you get a minute?`
  return <Page refresh={{ busy: q.busy, go: q.reload }} head={<Head title={d?.name || name} sub={d ? d.joined ? d.email : 'Not signed up yet' : ''} right={d && <Round n="gear" label="Friend settings" onPress={() => setPanel('more')} />} />}
    dock={d?.friend ? <Button icon="plus" label={`Add expense with ${who}`} onPress={() => { draft.start({ people: [{ id, name: d.name }] }); nav.navigate('Amount') }} /> : undefined}>
    <State q={q} />
    {d && <>
      <View style={{ borderRadius: 24, backgroundColor: !nets.length ? c.tile : nets[0].net > 0 ? c.gotbg : c.tint, padding: 16, gap: 14 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}><Avatar p={d} s={52} /><View style={{ flex: 1 }}>{nets.length ? nets.map(n => <View key={n.currency}><T size={15}>{n.net > 0 ? `${who} owes you` : `You owe ${who}`}</T><T w="bold" size={32} tone={n.net > 0 ? 'got' : 'link'}>{money(Math.abs(n.net), n.currency)}</T></View>) : <><T size={15}>You and {who} are</T><T w="bold" size={32}>Settled up</T></>}</View></View>
        {nets.length > 0 && <View style={{ flexDirection: 'row', gap: 8 }}>{owes.length > 0 && <Button small icon="bell" label="Remind" onPress={() => setPanel('remind')} />}<Button small kind={owes.length ? 'alt' : 'main'} label="Record payment" onPress={settle} /></View>}
      </View>
      {d.groups.length > 0 && <><H>Groups together</H><Card>{d.groups.map((g, i) => <Row key={g.id} last={i === d.groups.length - 1} start={<Tile n={kindIcon[g.kind]} />} title={g.name} end={<Nets nets={g.nets} />} onPress={() => nav.navigate('Group', { id: g.id, name: g.name })} />)}</Card></>}
      {d.rows.length ? <Lines rows={d.rows} title="Just you two" path={`/friends/${id}`} /> : <T size={15} tone="mute">You and {who} have no expenses outside groups.</T>}
    </>}
    {d && <>
      <Sheet open={panel === 'settle' && scopes.length > 0} onClose={() => setPanel('')} icon="swap" title={`Settle up with ${who}`} text="Pick a payment to record. SmartSplit does not move any money."><Card>{scopes.map((s, i) => <Row key={i} last={i === scopes.length - 1} start={<Tile n={s.group ? 'people' : 'person'} />} title={s.group?.name || 'No group'} sub={s.net < 0 ? `You pay ${who}` : `${who} paid you`} end={<T w="bold" size={17} tone={s.net < 0 ? 'link' : 'got'}>{money(Math.abs(s.net), s.currency)}</T>} onPress={() => record(s)} />)}</Card></Sheet>
      <Sheet open={panel === 'remind'} onClose={() => setPanel('')} start={<Avatar p={d} s={52} />} title={`Remind ${who}`} text={d.joined ? `${who} gets this in SmartSplit.` : `${who} has not signed up yet, so send it on WhatsApp.`}>
        <View style={{ borderRadius: 20, borderBottomLeftRadius: 6, backgroundColor: c.tile, padding: 16 }}><T>{message}</T></View><Say kind="bad" text={r.error} />
        <View style={{ gap: 6 }}>{d.joined && <Button label="Send reminder" busy={r.busy} onPress={() => r.run(async () => { await api('/remind', 'POST', { user_id: id }); setPanel(''); toast(`Reminder sent to ${who}`) })} />}<Button kind={d.joined ? 'text' : 'main'} label="Share on WhatsApp instead" onPress={() => { setPanel(''); Linking.openURL('whatsapp://send?text=' + encodeURIComponent(message)).catch(() => Share.share({ message })) }} /></View></Sheet>
      <Sheet open={panel === 'more'} onClose={() => { setPanel(''); del.setError('') }} start={<Avatar p={d} s={52} />} title={d.name} text={d.email}>
        <Card><Row start={<Tile n="people" s={40} />} title="Groups together" sub={d.groups.map(g => g.name).join(', ') || 'None yet'} /><Row last start={<Tile n="plus" s={40} />} title="Make a group together" onPress={() => { setPanel(''); nav.navigate('NewGroup', { ids: [id] }) }} /></Card>
        <Say kind="bad" text={del.error} />
        {d.friend && (d.outside.length ? <T size={14} tone="mute">Settle up with {who} to remove them from your friends.</T> : <Button kind="text" label="Remove friend" onPress={() => setPanel('remove')} />)}</Sheet>
      <Sheet open={panel === 'remove'} onClose={() => setPanel('')} start={<Avatar p={d} s={52} />} title={`Remove ${who}?`} text={`${who} leaves your friends list. Groups you share stay as they are.`}><Say kind="bad" text={del.error} /><View style={{ gap: 6 }}><Button kind="bad" label="Remove friend" busy={del.busy} onPress={() => del.run(async () => { await api(`/friends/${id}`, 'DELETE'); setPanel(''); nav.goBack(); toast(`${who} removed`) })} /><Button kind="text" label={`Keep ${who}`} onPress={() => setPanel('')} /></View></Sheet>
    </>}
  </Page>
}
