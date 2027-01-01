import { useEffect, useState } from 'react'
import { Image, Linking, Pressable, ScrollView, TextInput, View } from 'react-native'
import { useNavigation, usePreventRemove } from '@react-navigation/native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Svg, { Path } from 'react-native-svg'
import { toBody, CATEGORIES, cap, dayShort, first, list, minor, money, nextDate, dayLong, press, today } from './logic'
import { useDraft, useTotals } from './draft'
import { Ask, Avatar, Button, Calendar, Card, Choices, Dock, Empty, Field, Find, H, Head, Icon, Link, Num, Page, Pick, Round, Row, Say, Seg, Sheet, State, T, Tile, cat, face, kindIcon, useAction, useApp } from './ui'
import { take } from './photo'
import { useHome } from './home'
import type { Expense } from './types'

export const CURRENCIES: [string, string][] = [['INR', 'Indian rupee'], ['USD', 'US dollar'], ['EUR', 'Euro'], ['GBP', 'British pound'], ['AED', 'UAE dirham'], ['SGD', 'Singapore dollar'], ['MYR', 'Malaysian ringgit'], ['THB', 'Thai baht'], ['AUD', 'Australian dollar'], ['CAD', 'Canadian dollar']]
const KEYS = ['7', '8', '9', '÷', '4', '5', '6', '×', '1', '2', '3', '−', '.', '0', 'del', '+']

export function CategorySheet({ open, onClose, value, onPick }: { open: boolean; onClose: () => void; value: string; onPick: (v: string) => void }) {
  return <Sheet open={open} onClose={onClose} icon={cat(value)} title="Pick a category"><Choices cols={3} value={value} onChange={v => { onPick(v); onClose() }} options={CATEGORIES.map(k => ({ k, label: cap(k), icon: cat(k) }))} /></Sheet>
}

export function Amount() {
  const { c } = useApp(), i = useSafeAreaInsets(), nav = useNavigation<any>(), { d, set, start } = useDraft(), t = useTotals(), [panel, setPanel] = useState(''), [bad, setBad] = useState(''), [leave, setLeave] = useState<any>(null), q = useHome()
  usePreventRemove(!!(d.expr || d.what) && !leave?.go, ({ data }) => setLeave({ action: data.action }))
  useEffect(() => { if (leave?.go) { nav.dispatch(leave.action); start() } }, [leave])
  // only one place it could belong to: fill it in
  const { inGroup } = useDraft(), only = q.data && q.data.groups.filter(g => !g.archived).length === 1 && q.data.people.every(p => q.data!.groups[0].members.some(m => m.id === p.id)) ? q.data.groups[0] : null
  useEffect(() => { if (only && !d.group && !d.people.length) inGroup(only) }, [only?.id])
  const next = () => {
    if (!t.total) return setBad('Enter an amount above zero.'); if (!d.what.trim()) return setBad('Say what it was for.')
    if (!d.people.length) return setPanel('who'); nav.navigate('Details')
  }
  const go = (k: string) => { set({ expr: press(d.expr, k) }); setBad('') }, big = (t.total / 100).toLocaleString('en-IN', { minimumFractionDigits: t.total % 100 ? 2 : 0 }), sign = money(0, d.currency).replace(/[\d.,\s]/g, '')
  const others = d.people.slice(1).map(p => first(p.name)), who = d.group?.name || (others.length ? list(others.length > 2 ? [...others.slice(0, 1), `${others.length - 1} more`] : others) : 'Who with?')
  return <View style={{ flex: 1, backgroundColor: c.head }}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1 }} bounces={false}>
      <View style={{ paddingTop: i.top + 12, paddingHorizontal: 16, paddingBottom: 34, flexGrow: 1, minHeight: 230 }}>
        <View style={{ position: 'absolute', left: 0, right: 0, bottom: -60, height: 130 }} pointerEvents="none"><Svg width="100%" height={130} viewBox="0 0 390 130" preserveAspectRatio="none" fill="none"><Path d="M-50 50C60 130 150 50 230 40S350 70 440 0" stroke="#59b2ff" strokeWidth={34} /></Svg></View>
        <View style={{ flexDirection: 'row', gap: 8 }}><Round n="x" label="Close" white onPress={() => nav.goBack()} /><View style={{ flex: 1 }} /><Button small kind="white" label={d.currency} onPress={() => setPanel('currency')} /><View style={{ maxWidth: 190 }}><Button small kind="white" icon="people" label={who} onPress={() => setPanel('who')} /></View></View>
        <View style={{ alignItems: 'center', marginTop: 18 }}><T w="semi" style={{ color: '#dbe7ff' }}>How much was it?</T><T w="bold" size={big.length > 9 ? 46 : 62} tone="white" lines={1}>{sign}{big}</T><T size={18} style={{ color: '#dbe7ff' }}>{d.expr.replace(/([+−×÷])/g, ' $1 ') || 'Type an amount'}</T></View>
      </View>
      <View style={{ backgroundColor: c.sheet, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 16, paddingTop: 20, paddingBottom: Math.max(i.bottom, 16) + 4, gap: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 12 }}><View style={{ flex: 1 }}><T w="semi" size={14} tone="mute">What was it for?</T><TextInput accessibilityLabel="What was it for?" value={d.what} onChangeText={what => { set({ what }); setBad('') }} placeholder="Dinner, cab, rent" placeholderTextColor={c.mute} maxLength={120} returnKeyType="next" onSubmitEditing={next} style={{ height: 44, borderBottomWidth: 2, borderBottomColor: bad.startsWith('Say') ? c.bad : c.act, color: c.ink, fontFamily: 'Inter_600SemiBold', fontSize: 18, padding: 0 }} /></View>
          <Pressable accessibilityRole="button" accessibilityLabel={`Category ${t.category}. Change`} onPress={() => setPanel('category')} style={{ height: 46, borderRadius: 14, backgroundColor: c.tint, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 7 }}><Icon n={cat(t.category)} s={20} color={c.link} /><T w="semi" size={15} tone="link">{cap(t.category)}</T></Pressable></View>
        <T size={13} tone="mute">{d.mine ? 'You picked this category' : t.category === 'general' ? 'Tap the category to choose one' : 'Category filled in from your words'}</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -4, rowGap: 8 }}>{KEYS.map(k => { const op = '÷×−+'.includes(k); return <View key={k} style={{ width: '25%', paddingHorizontal: 4 }}><Pressable accessibilityRole="button" accessibilityLabel={({ del: 'Delete last', '÷': 'Divide', '×': 'Times', '−': 'Minus', '+': 'Plus', '.': 'Point' } as any)[k] || k} onPress={() => go(k)} onLongPress={k === 'del' ? () => set({ expr: '' }) : undefined} style={({ pressed }) => ({ height: 56, borderRadius: 18, backgroundColor: op ? c.tint : c.bg, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>{k === 'del' ? <Icon n="del" s={26} /> : <T w="semi" size={24} tone={op ? 'link' : undefined} style={{ letterSpacing: 0 }}>{k}</T>}</Pressable></View> })}</View>
        {bad ? <View accessibilityRole="alert"><T w="semi" size={15} tone="bad" center>{bad}</T></View> : <T size={15} tone="mute" center>{t.total && d.people.length > 1 && d.split === 'equal' ? `${money(Math.round(t.total / (d.on.length || 1)), d.currency)} each for ${d.on.length} people` : ' '}</T>}
        <Button label="Next" onPress={next} />
      </View>
    </ScrollView>
    <CategorySheet open={panel === 'category'} onClose={() => setPanel('')} value={t.category} onPick={mine => set({ mine })} />
    <WhoSheet open={panel === 'who'} onClose={() => setPanel('')} q={q} />
    <CurrencySheet open={panel === 'currency'} onClose={() => setPanel('')} value={d.currency} onPick={currency => set({ currency })} text="Each currency keeps its own balance. Nothing is converted." />
    <Ask open={!!leave && !leave.go} onClose={() => setLeave(null)} icon="warn" title="Leave without saving?" text={`${d.what || 'This expense'}${t.total ? ', ' + money(t.total, d.currency) : ''} will be lost.`} yes="Leave" no="Keep editing" bad go={() => setLeave({ ...leave, go: true })} />
  </View>
}

export function CurrencySheet({ open, onClose, value, onPick, text }: { open: boolean; onClose: () => void; value: string; onPick: (v: string) => void; text: string }) {
  return <Sheet open={open} onClose={onClose} icon="globe" title="Pick a currency" text={text}><View>{CURRENCIES.map(([k, n], i) => <Pick key={k} title={n} sub={k} on={k === value} last={i === CURRENCIES.length - 1} onPress={() => { onPick(k); onClose() }} />)}</View></Sheet>
}
function WhoSheet({ open, onClose, q }: { open: boolean; onClose: () => void; q: ReturnType<typeof useHome> }) {
  const { c } = useApp(), nav = useNavigation<any>(), { d, inGroup } = useDraft(), to = (s: string) => { onClose(); nav.navigate(s) }, groups = q.data?.groups.filter(g => !g.archived) || []
  return <Sheet open={open} onClose={onClose} icon="people" title="Who is this expense with?"><State q={q} bones={2} />
    {q.data && <Card>{groups.map(g => <Row key={g.id} start={<Tile n={kindIcon[g.kind]} />} title={g.name} sub={`${g.members.filter(m => !m.left).length} people`} end={d.group?.id === g.id ? <Icon n="check" color={c.link} w={3} /> : null} onPress={() => { inGroup(g); onClose() }} />)}<Row last start={<Tile n="person" />} title="Friends, no group" sub="Pick one or more people" onPress={() => to('PickPeople')} /></Card>}
    <Button kind="alt" icon="plus" label="New group" onPress={() => to('NewGroup')} /></Sheet>
}
export function PickPeople() {
  const nav = useNavigation<any>(), q = useHome(), { me } = useApp(), { d, withFriends } = useDraft(), [f, setF] = useState(''), [on, setOn] = useState<number[]>(d.group ? [] : d.people.filter(p => p.id !== me.id).map(p => p.id)), [bad, setBad] = useState('')
  const all = (q.data?.people || []).filter(p => p.friend), hit = all.filter(p => p.name.toLowerCase().includes(f.trim().toLowerCase()))
  return <Page head={<Head title="Who was with you?" />} dock={all.length ? <Button label={on.length ? `Use ${on.length} ${on.length === 1 ? 'person' : 'people'}` : 'Done'} onPress={() => { if (!on.length) return setBad('Pick at least one person to split with.'); withFriends(all.filter(p => on.includes(p.id))); nav.goBack() }} /> : undefined}>
    <State q={q} />{all.length > 5 && <Find value={f} onChange={setF} label="Search friends" />}<Say kind="bad" text={bad} />
    {hit.length > 0 ? <Card>{hit.map((p, i) => <Pick many key={p.id} title={p.name} start={<Avatar p={p} s={38} />} last={i === hit.length - 1} on={on.includes(p.id)} onPress={() => { setBad(''); setOn(on.includes(p.id) ? on.filter(x => x !== p.id) : [...on, p.id]) }} />)}</Card> : q.data && <Empty icon="person" title={f ? 'No friend with that name' : 'No friends yet'} text="Add someone to split with." />}
    <Button kind="alt" icon="plus" label="Add someone new" onPress={() => nav.navigate('AddFriend')} /></Page>
}

// who paid, who shares it, date, note, photo, repeat. Also the page for changing a saved expense
const EVERY: Record<string, string> = { weekly: 'Every week', monthly: 'Every month', yearly: 'Every year' }
export function Details() {
  const { api, me, c, toast } = useApp(), nav = useNavigation<any>(), { d, set, start } = useDraft(), t = useTotals(), a = useAction(), p = useAction(), [panel, setPanel] = useState(''), [note, setNote] = useState(d.note), [photo, setPhoto] = useState(d.photo), [lost, setLost] = useState<Expense | null>(null), edit = !!d.id
  const name = (id: number) => id === me.id ? 'You' : first(d.people.find(x => x.id === id)?.name || ''), payers = d.payers ? Object.entries(d.payers).filter(([, v]) => minor(v)).map(([id]) => Number(id)) : [d.payer]
  const mine = (d.payers ? minor(d.payers[me.id] || '') : d.payer === me.id ? t.total : 0) - (t.amounts[me.id] || 0), on = d.people.filter(x => t.amounts[x.id])
  const problem = !t.total ? 'Enter an amount above zero.' : !d.what.trim() ? 'Say what it was for.' : t.missing ? `Payments do not add up. ${money(Math.abs(t.missing), d.currency)} ${t.missing > 0 ? 'is missing' : 'too much'}.` : t.problem
  const done = (e: Expense, text: string) => { const g = d.group; start(); requestAnimationFrame(() => {
    if (edit) { nav.goBack(); toast('Saved. Everyone in it will see the change.'); return }
    nav.popToTop(); if (g) nav.navigate('Group', { id: g.id, name: g.name }); toast(text, 'Undo', async () => { try { await api(`/expenses/${e.id}`, 'DELETE'); toast(`${e.description} removed`); nav.popToTop() } catch (x: any) { toast(x.message) } }) }) }
  const save = () => a.run(async () => {
    if (problem) throw new Error(problem)
    const e = await api<Expense>(edit ? `/expenses/${d.id}` : '/expenses', edit ? 'PUT' : 'POST', toBody(d))
    if (d.photo) try { await api(`/expenses/${e.id}/photo`, 'PUT', { image: d.photo.data }) } catch { return setLost(e) }
    done(e, `${e.description} added`)
  })
  const get = (camera: boolean) => p.run(async () => { const r = await take(camera); if (r === 'denied') setPanel('denied'); else if (r) { setPhoto(r); setPanel('check') } })
  const extras = ([['cal', d.day === today() ? 'Today' : dayShort(d.day), 'day'], ...(edit ? [] : [['note', d.note ? '1 note' : 'Note', 'note'], ['cam', d.photo ? '1 photo' : 'Photo', d.photo ? 'check' : 'photo']])] as [any, string, string][])
  return <Page head={<Head title={edit ? 'Edit expense' : d.what} sub={[d.group?.name || 'No group', edit ? '' : cap(t.category)].filter(Boolean).join(', ')} />}
    dock={<><Say kind="bad" text={a.error} /><Button label={a.busy ? 'Saving' : a.error.startsWith('No internet') ? 'Try again' : edit ? 'Save changes' : 'Save expense'} busy={a.busy} onPress={save} />{a.error.includes('while you were editing') && <Button kind="text" label="See the latest version" onPress={() => nav.goBack()} />}</>}>
    {edit ? <><Field label={`Amount in ${d.currency}`} inputMode="decimal" value={d.expr} onChangeText={v => set({ expr: v.replace(/[^\d.]/g, '') })} /><Field label="What was it for?" value={d.what} onChangeText={what => set({ what })} maxLength={120} /><Card><Row last start={<Tile n={cat(t.category)} s={40} />} title="Category" sub={cap(t.category)} onPress={() => setPanel('category')} /></Card></> : <T w="bold" size={40}>{money(t.total, d.currency)}</T>}
    <H end={<Link label="More than one" onPress={() => nav.navigate('Payers')} />}>Who paid?</H>
    {d.payers ? <Card><Row last start={<Tile n="people" s={40} />} title={list(payers.map(name))} sub={payers.map(id => `${name(id)} ${money(minor(d.payers![id]), d.currency)}`).join(', ')} onPress={() => nav.navigate('Payers')} /></Card>
      : <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{d.people.map(x => { const yes = d.payer === x.id; return <Pressable key={x.id} accessibilityRole="radio" accessibilityState={{ checked: yes }} onPress={() => set({ payer: x.id })} style={{ minHeight: 54, flexGrow: 1, borderRadius: 16, borderWidth: 2, borderColor: yes ? c.act : c.line, backgroundColor: yes ? c.tint : c.card, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 12 }}><Avatar p={x} s={32} /><T w="semi">{name(x.id)}</T></Pressable> })}</View>}
    <H end={<Link label="Change split" onPress={() => nav.navigate('Split')} />}>Who shares it?</H>
    <Card style={{ padding: 14, gap: 10 }}>{t.problem ? <Say kind="bad" text={t.problem} /> : <View style={{ flexDirection: 'row', gap: 3, borderRadius: 14, overflow: 'hidden' }}>{on.map(x => <View key={x.id} style={{ flexGrow: t.amounts[x.id], flexBasis: 0, minWidth: 30, backgroundColor: face(x.id), paddingHorizontal: 10, paddingVertical: 8 }}><T size={14} tone="white" lines={1}>{on.length > 4 ? name(x.id)[0] : name(x.id)}</T>{on.length <= 4 && <T w="bold" size={15} tone="white" lines={1}>{money(t.amounts[x.id], d.currency).replace(/\.00$/, '')}</T>}</View>)}</View>}
      <T size={14} tone="mute">{{ equal: `Split equally between ${on.length} ${on.length === 1 ? 'person' : 'people'}`, exact: 'Split by amount', percent: 'Split by percent', shares: 'Split by shares', items: `Split by ${d.items.length} items` }[d.split]}</T></Card>
    <H>{edit ? 'Date' : 'Date and details'}</H>
    <View style={{ flexDirection: 'row', gap: 8 }}>{extras.map(([n, l, to]) => <Pressable key={to} accessibilityRole="button" onPress={() => { setNote(d.note); setPhoto(d.photo); setPanel(to) }} style={{ flex: 1, minHeight: 50, borderRadius: 16, borderWidth: 1.5, borderColor: c.field, backgroundColor: c.card, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 }}><Icon n={n} s={20} color={c.link} /><T w="semi" size={15}>{l}</T></Pressable>)}</View>
    {d.repeat ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}><Icon n="repeat" s={18} color={c.mute} /><T size={14} tone="mute">{EVERY[d.repeat]}, next on {dayLong(nextDate(d.day, d.repeat))}</T></View> : null}
    {!problem && mine !== 0 && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 20, padding: 14, backgroundColor: mine > 0 ? c.gotbg : c.tint }}><Icon n={mine > 0 ? 'in2' : 'out2'} s={26} w={2.5} color={mine > 0 ? c.got : c.link} /><View style={{ flex: 1 }}><T w="bold" tone={mine > 0 ? 'got' : 'link'}>{mine > 0 ? 'You lend' : 'You borrow'} {money(Math.abs(mine), d.currency)}</T><T size={14}>{mine > 0 ? 'The others owe you this' : `${list(payers.map(name))} paid`}</T></View></View>}

    <CategorySheet open={panel === 'category'} onClose={() => setPanel('')} value={t.category} onPick={v => set({ mine: v })} />
    <DaySheet open={panel === 'day'} onClose={() => setPanel('')} repeat={edit ? undefined : () => setPanel('repeat')} />
    <Sheet open={panel === 'repeat'} onClose={() => setPanel('')} icon="repeat" title="Repeat this expense?" text="We add it again by itself and tell everyone in it."><View>{['', 'weekly', 'monthly', 'yearly'].map((k, i) => <Pick key={k} last={i === 3} title={EVERY[k] || 'Never'} sub={k && `Next on ${dayLong(nextDate(d.day, k))}`} on={d.repeat === k} onPress={() => set({ repeat: k })} />)}</View><Button label="Done" onPress={() => setPanel('')} /></Sheet>
    <Sheet open={panel === 'note'} onClose={() => setPanel('')} icon="note" title="Add a note" text="Everyone in this expense can read it."><Field label="Note" multiline value={note} onChangeText={setNote} maxLength={500} autoFocus /><Button label="Save note" onPress={() => { set({ note }); setPanel('') }} /></Sheet>
    <Sheet open={panel === 'photo'} onClose={() => setPanel('')} icon="cam" title="Add a receipt photo" text="We make it smaller before sending, and keep it readable."><Say kind="bad" text={p.error} /><Card><Row start={<Tile n="cam" s={40} />} title="Take a photo" onPress={() => get(true)} /><Row last start={<Tile n="img" s={40} />} title="Choose from your photos" onPress={() => get(false)} /></Card></Sheet>
    <Sheet open={panel === 'denied'} onClose={() => setPanel('')} icon="cam" title="The camera is turned off" text="Turn it on for SmartSplit in your phone settings, or choose a photo you already have."><View style={{ gap: 8 }}><Button label="Open phone settings" onPress={() => Linking.openSettings()} /><Button kind="alt" label="Choose from your photos" onPress={() => get(false)} /></View></Sheet>
    <Sheet open={panel === 'check' && !!photo} onClose={() => setPanel('')} icon="cam" title="Is it readable?">{photo && <><Image source={{ uri: photo.uri }} accessibilityLabel="Receipt photo" resizeMode="contain" style={{ height: 320, borderRadius: 20, backgroundColor: c.tile }} /><T size={14} tone="mute" center>Made smaller: {photo.kb} KB</T></>}<View style={{ gap: 8 }}><Button label="Use this photo" onPress={() => { set({ photo }); setPanel('') }} /><Button kind="alt" label="Take it again" onPress={() => setPanel('photo')} />{d.photo && <Button kind="text" label="Remove photo" onPress={() => { set({ photo: null }); setPanel('') }} />}</View></Sheet>
    <Sheet open={!!lost} onClose={() => done(lost!, 'Added without the photo')} icon="cam" title="The photo did not upload" text="The expense is saved. You can add the photo again from the expense."><View style={{ gap: 6 }}><Say kind="bad" text={p.error} /><Button label="Try the photo again" busy={p.busy} onPress={() => p.run(async () => { await api(`/expenses/${lost!.id}/photo`, 'PUT', { image: d.photo!.data }); const e = lost!; setLost(null); done(e, `${e.description} added`) })} /><Button kind="text" label="Skip the photo" onPress={() => { const e = lost!; setLost(null); done(e, `${e.description} added`) }} /></View></Sheet>
  </Page>
}
function DaySheet({ open, onClose, repeat }: { open: boolean; onClose: () => void; repeat?: () => void }) {
  const { d, set } = useDraft(), [v, setV] = useState(d.day)
  useEffect(() => { if (open) setV(d.day) }, [open])
  return <Sheet open={open} onClose={onClose} icon="cal" title="When was it?"><Calendar value={v} onPick={setV} />{repeat && <Card><Row last start={<Tile n="repeat" s={40} />} title="Repeat" sub={EVERY[d.repeat] || 'Never'} onPress={() => { set({ day: v }); repeat() }} /></Card>}<Button label={`Use ${dayShort(v)}`} onPress={() => { set({ day: v }); onClose() }} /></Sheet>
}

export function Payers() {
  const { me } = useApp(), nav = useNavigation<any>(), { d, set } = useDraft(), t = useTotals(), [v, setV] = useState<Record<number, string>>(d.payers || { [d.payer]: String(t.total / 100) }), [bad, setBad] = useState(false)
  const paid = d.people.reduce((a, p) => a + minor(v[p.id] || ''), 0), left = t.total - paid
  return <Page head={<Head title="Who paid how much?" sub={`${d.what || 'Expense'}, ${money(t.total, d.currency)}`} />} dock={<Button label="Use these amounts" onPress={() => { if (left) return setBad(true); const who = d.people.filter(p => minor(v[p.id] || '')); set(who.length === 1 ? { payer: who[0].id, payers: null } : { payers: v }); nav.goBack() }} />}>
    <Card>{d.people.map((p, i) => <Row key={p.id} last={i === d.people.length - 1} start={<Avatar p={p} s={42} />} title={p.id === me.id ? 'You' : p.name} end={<Num label={`${p.name} paid`} value={v[p.id] || ''} onChange={x => { setV({ ...v, [p.id]: x }); setBad(false) }} />} />)}</Card>
    {left ? <Say kind={bad ? 'bad' : 'info'} text={left > 0 ? `${money(left, d.currency)} is missing. Paid amounts must add up to ${money(t.total, d.currency)}.` : `${money(-left, d.currency)} too much. Paid amounts must add up to ${money(t.total, d.currency)}.`} /> : <Say kind="good" text={`Adds up to ${money(t.total, d.currency)}`} />}
  </Page>
}

export function Split() {
  const { me, c } = useApp(), nav = useNavigation<any>(), { d, set } = useDraft(), t = useTotals(), [bad, setBad] = useState(false), items = d.split === 'items'
  const to = (split: any) => { setBad(false)
    // start from what is already on screen, so nobody types it all again
    const values = split === 'exact' ? Object.fromEntries(d.people.map(p => [p.id, String((t.amounts[p.id] || 0) / 100)])) : split === 'percent' ? (() => { const on = d.people.filter(p => t.amounts[p.id]), k = Math.floor(100 / (on.length || 1)); return Object.fromEntries(d.people.map(p => [p.id, String(!on.includes(p) ? 0 : p === on[0] ? 100 - k * (on.length - 1) : k)])) })() : split === 'shares' ? Object.fromEntries(d.people.map(p => [p.id, t.amounts[p.id] ? '1' : '0'])) : d.values
    set({ split, values, ...(split === 'items' && !d.items.length && { items: [{ name: '', amount: '', who: d.people.map(p => p.id) }] }) }) }
  const val = (id: number, v: string) => set({ values: { ...d.values, [id]: v } }), ok = !t.problem
  return <Page head={<Head title={items ? 'Split item by item' : `Split ${money(t.total, d.currency)}`} sub={d.what} onBack={() => ok ? nav.goBack() : setBad(true)} />} dock={<Button label="Use this split" onPress={() => ok ? nav.goBack() : setBad(true)} />}>
    {!items && <Seg value={d.split} onChange={to} options={[['equal', 'Equally'], ['exact', 'Amounts'], ['percent', 'Percent'], ['shares', 'Shares']]} />}
    {!items && <><View style={{ flexDirection: 'row', height: 52, borderRadius: 16, overflow: 'hidden', backgroundColor: c.tile }}>{d.people.filter(p => t.amounts[p.id]).map(p => <View key={p.id} style={{ flexGrow: t.amounts[p.id], flexBasis: 0, backgroundColor: face(p.id), alignItems: 'center', justifyContent: 'center' }}><T w="bold" tone="white">{p.name[0].toUpperCase()}</T></View>)}</View>
      <Card>{d.people.map((p, i) => { const on = d.on.includes(p.id), n = Number(d.values[p.id]) || 0, nm = p.id === me.id ? 'You' : p.name, pays = `pays for ${money(t.amounts[p.id] || 0, d.currency)}`, last = i === d.people.length - 1
        if (d.split === 'equal') return <Pick many key={p.id} last={last} start={<Avatar p={p} s={42} />} title={nm} sub={pays} on={on} onPress={() => set({ on: on ? d.on.filter(x => x !== p.id) : [...d.on, p.id] })} />
        return <Row key={p.id} last={last} start={<Avatar p={p} s={42} />} title={nm} sub={pays} end={d.split === 'shares' ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><Round n="minus" label={`One share less for ${nm}`} onPress={() => val(p.id, String(Math.max(0, n - 1)))} /><T w="bold" size={18} style={{ minWidth: 24, textAlign: 'center' }}>{n}</T><Round n="plus" label={`One share more for ${nm}`} onPress={() => val(p.id, String(n + 1))} /></View> : <Num w={96} label={`${d.split === 'percent' ? 'Percent' : 'Amount'} for ${nm}`} value={d.values[p.id] || ''} onChange={v => val(p.id, v)} />} /> })}</Card>
      <Card><Row last start={<Tile n="cash" s={40} />} title="Split item by item" sub="For a restaurant or shopping receipt" onPress={() => to('items')} /></Card></>}
    {items && <>{d.items.map((it, k) => { const put = (x: Partial<typeof it>) => set({ items: d.items.map((o, j) => j === k ? { ...o, ...x } : o) }); return <Card key={k} style={{ padding: 14, gap: 10 }}>
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}><TextInput accessibilityLabel={`Item ${k + 1}`} placeholder={`Item ${k + 1}`} placeholderTextColor={c.mute} value={it.name} onChangeText={name => put({ name })} maxLength={60} style={{ flex: 1, minWidth: 0, height: 48, color: c.ink, fontFamily: 'Inter_600SemiBold', fontSize: 16, borderBottomWidth: 1.5, borderBottomColor: c.field }} /><Num w={92} label={`Price of item ${k + 1}`} value={it.amount} onChange={amount => put({ amount })} /><Round n="bin" label={`Remove item ${k + 1}`} color={c.bad} onPress={() => set({ items: d.items.filter((_, j) => j !== k) })} /></View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{d.people.map(p => { const on = it.who.includes(p.id); return <Pressable key={p.id} accessibilityRole="checkbox" accessibilityState={{ checked: on }} onPress={() => put({ who: on ? it.who.filter(x => x !== p.id) : [...it.who, p.id] })} style={{ height: 44, borderRadius: 14, borderWidth: 2, borderColor: on ? c.act : c.line, backgroundColor: on ? c.tint : c.card, flexDirection: 'row', alignItems: 'center', gap: 7, paddingLeft: 7, paddingRight: 12 }}><Avatar p={p} s={28} /><T w="semi" size={14}>{p.id === me.id ? 'You' : first(p.name)}</T></Pressable> })}</View></Card> })}
      <Button kind="alt" icon="plus" label="Add an item" onPress={() => set({ items: [...d.items, { name: '', amount: '', who: d.people.map(p => p.id) }] })} />
      {ok && <Card style={{ paddingVertical: 12, gap: 4 }}>{d.people.filter(p => t.amounts[p.id]).map(p => <View key={p.id} style={{ flexDirection: 'row', justifyContent: 'space-between' }}><T>{p.id === me.id ? 'You' : first(p.name)}</T><T w="bold">{money(t.amounts[p.id], d.currency)}</T></View>)}<T size={14} tone="mute">Tax and tip are shared in proportion</T></Card>}
      <Button kind="text" label="Split another way" onPress={() => to('equal')} /></>}
    {ok ? <Say kind="good" text={`Adds up to ${money(t.total, d.currency)}. Nothing left over.`} /> : <Say kind={bad ? 'bad' : 'info'} text={t.problem} />}
  </Page>
}
