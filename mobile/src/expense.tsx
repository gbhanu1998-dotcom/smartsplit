import { useEffect, useRef, useState } from 'react'
import { Image, Linking, Share, TextInput, View } from 'react-native'
import * as Clipboard from 'expo-clipboard'
import { useNavigation } from '@react-navigation/native'
import { cap, dayLabel, dayLong, first, list, money, time, uuid } from './logic'
import { Ask, Avatar, Button, Card, Dock, Empty, H, Head, Icon, Link, Page, Round, Row, Say, Sheet, State, T, Tile, cat, useAction, useApp, useLoad } from './ui'
import { take } from './photo'
import { useDraft } from './draft'
import type { Expense as E, Group, Happening } from './types'

const ZIG = 'M0 0H360V2' + Array.from({ length: 20 }, (_, k) => `L${360 - k * 18 - 9} 13L${360 - (k + 1) * 18} 2`).join('') + 'Z'
import Svg, { Path } from 'react-native-svg'
const Zig = () => { const { c } = useApp(); return <Svg width="100%" height={14} viewBox="0 0 360 14" preserveAspectRatio="none"><Path d={ZIG} fill={c.card} /></Svg> }
const Dots = () => { const { c } = useApp(); return <View style={{ flex: 1, borderBottomWidth: 2, borderStyle: 'dotted', borderColor: c.field, marginTop: 6, marginHorizontal: 2 }} /> }
type Line = { key: string | number; who: { id: number; name: string }; label: string; amount: number }
function Slip({ icon, title, sub, total, paid, lines, end }: { icon: any; title: string; sub: string; total: string; paid: string; lines: (Line & { text: string })[]; end?: any }) {
  const { c } = useApp()
  return <View><View style={{ backgroundColor: c.card, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 18, paddingBottom: 12 }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}><Tile n={icon} s={50} /><View style={{ flex: 1 }}><T w="bold" size={20}>{title}</T><T size={14} tone="mute">{sub}</T></View>{end}</View>
    <T w="bold" size={40} style={{ marginTop: 10 }}>{total}</T><T style={{ marginBottom: 12 }}>{paid}</T><View style={{ borderTopWidth: 2, borderStyle: 'dashed', borderColor: c.field, marginBottom: 6 }} />
    {lines.map(l => <View key={l.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 7 }}><Avatar p={l.who} s={34} /><T w="semi" style={{ flexShrink: 1 }}>{l.label}</T><Dots /><T w="bold">{l.text}</T></View>)}</View><Zig /></View>
}
const told = (h: Happening, me: number) => { const n = h.actor === me ? 'You' : first(h.name), d = h.data
  return ({ expense_added: `${n} added this expense`, expense_edited: d.was ? `${n} changed the amount from ${money(d.was, d.was_currency)} to ${money(d.amount, d.currency)}` : d.was_description ? `${n} renamed it from ${d.was_description}` : `${n} changed who pays or shares it`, expense_deleted: `${n} deleted it`, expense_restored: `${n} brought it back`, photo_added: `${n} added a receipt photo`, repeat_stopped: 'It stopped repeating because someone left' } as Record<string, string>)[h.kind] || `${n} changed something` }
const EVERY: Record<string, string> = { weekly: 'Repeats every week', monthly: 'Repeats every month', yearly: 'Repeats every year' }

export function Expense({ route }: any) {
  const { id } = route.params, { api, me, c, toast } = useApp(), nav = useNavigation<any>(), draft = useDraft(), q = useLoad<E>(`/expenses/${id}`), e = q.data, [panel, setPanel] = useState(''), [note, setNote] = useState(''), noteId = useRef(uuid()), n = useAction(), a = useAction()
  const mine = e?.people.find(p => p.user_id === me.id), net = mine ? mine.paid - mine.share : 0, payers = e?.people.filter(p => p.paid) || [], name = (p: { user_id: number; name: string }) => p.user_id === me.id ? 'You' : first(p.name), ev = e?.history.find(h => h.kind !== 'photo_added'), cur = e?.currency || 'INR'
  const send = () => { if (!note.trim()) return; n.run(async () => { q.put(await api(`/expenses/${id}/notes`, 'POST', { body: note, request_id: noteId.current })); noteId.current = uuid(); setNote('') }) }
  const edit = () => a.run(async () => { let members: { id: number; name: string }[] = e!.people.map(p => ({ id: p.user_id, name: p.name })); if (e!.group_id) { const g = await api<Group>(`/groups/${e!.group_id}`); members = g.members.filter(m => !m.left); const left = e!.people.find(p => !members.some(m => m.id === p.user_id)); if (left) throw new Error(`${first(left.name)} has left the group. Add them back before changing this expense.`) } draft.edit(e!, members); nav.navigate('Details') })
  const photo = (camera: boolean) => a.run(async () => { const r = await take(camera); if (r === 'denied') throw new Error('The camera is turned off for SmartSplit. Turn it on in your phone settings.'); if (!r) return; await api(`/expenses/${id}/photo`, 'PUT', { image: r.data }); setPanel(''); q.reload(); toast('Photo added') })
  const back = () => a.run(async () => { await api(`/expenses/${id}/restore`, 'POST'); q.reload(); toast(`${e!.description} is back`) })
  return <Page refresh={{ busy: q.busy, go: q.reload }} head={<Head title="Expense" sub={e ? e.group_name || `You and ${list(e.people.filter(p => p.user_id !== me.id).map(p => first(p.name)))}` : ''} right={e && !e.deleted_at ? <><Round n="share" label="Share expense" onPress={() => setPanel('share')} /><Round n="edit" label="Edit expense" onPress={edit} /><Round n="bin" label="Delete expense" color={c.bad} onPress={() => setPanel('delete')} /></> : undefined} />}
    dock={!e ? undefined : e.deleted_at ? <><Say kind="bad" text={a.error} /><Button icon="undo" label="Bring it back" busy={a.busy} onPress={back} /></> : <><Say kind="bad" text={n.error && `The note was not sent. ${n.error}`} /><View style={{ flexDirection: 'row', gap: 8 }}><View style={{ justifyContent: 'center' }}><Round n="cam" label="Add receipt photo" onPress={() => { a.setError(''); setPanel('photo') }} /></View><TextInput accessibilityLabel="Write a note" placeholder="Write a note" placeholderTextColor={c.mute} value={note} onChangeText={setNote} maxLength={500} returnKeyType="send" onSubmitEditing={send} style={{ flex: 1, minWidth: 0, height: 52, borderRadius: 16, borderWidth: 1.5, borderColor: c.field, backgroundColor: c.bg, color: c.ink, paddingHorizontal: 16, fontFamily: 'Inter_400Regular', fontSize: 16 }} /><Button label={n.error ? 'Try again' : 'Send'} busy={n.busy} onPress={send} /></View></>}>
    {q.error && !e && /not found/i.test(q.error) ? <Empty icon="bin" title="This is not here any more" text="It may have been deleted, or you left the group."><Button label="See Activity" onPress={() => nav.navigate('Tabs', { screen: 'Activity' })} /></Empty> : <State q={q} />}
    {!panel && !e?.deleted_at && <Say kind="bad" text={a.error} />}
    {e && <>
      {e.deleted_at && <Say kind="warn" icon="bin" text={`${ev?.actor === me.id ? 'You' : first(ev?.name || 'Someone')} deleted this ${dayLabel(e.deleted_at).toLowerCase()} at ${time(e.deleted_at)}. It no longer counts.`} />}
      <View style={{ opacity: e.deleted_at ? 0.7 : 1 }}><Slip icon={cat(e.category)} title={e.description} sub={`${dayLong(e.spent_on)}, ${cap(e.category)}`} total={money(e.amount, cur)} paid={payers.length > 1 ? payers.map(p => `${name(p)} paid ${money(p.paid, cur)}`).join(', ') : `${name(payers[0])} paid ${money(e.amount, cur)}`}
        end={e.photo && <Round n="img" label="See receipt photo" onPress={() => nav.navigate('Photo', { id, name: e.description })} />}
        lines={e.people.filter(p => p.share).map(p => ({ key: p.user_id, who: { id: p.user_id, name: p.name }, label: p.paid >= p.share ? `${name(p)}, own share` : `${name(p)} ${p.user_id === me.id ? 'owe' : 'owes'}`, amount: p.share, text: money(p.paid >= p.share ? p.share : p.share - p.paid, cur) }))} /></View>
      {e.repeat_every && <Card><Row last start={<Tile n="repeat" s={40} />} title={EVERY[e.repeat_every]} sub={`Next on ${dayLong(e.repeat_next!)}`} onPress={() => setPanel('repeat')} /></Card>}
      {!e.deleted_at && (net ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 20, padding: 14, backgroundColor: net > 0 ? c.gotbg : c.tint }}><Icon n={net > 0 ? 'in2' : 'out2'} s={26} w={2.5} color={net > 0 ? c.got : c.link} /><T w="bold" tone={net > 0 ? 'got' : 'link'}>{net > 0 ? 'You lent' : 'You borrowed'} {money(Math.abs(net), cur)}</T></View> : <Say icon="person" text={mine ? 'You paid exactly your own share.' : 'You are not part of this expense.'} />)}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12, minHeight: 32 }}><T size={14} tone="mute" style={{ flex: 1 }}>{ev && ev.kind !== 'expense_added' ? `Changed by ${ev.actor === me.id ? 'you' : first(ev.name)}, ${dayLabel(ev.at).toLowerCase()} ${time(ev.at)}` : `Added by ${e.created_by === me.id ? 'you' : first(e.creator)}, ${dayLabel(e.created_at).toLowerCase()} ${time(e.created_at)}`}</T>{e.history.length > 1 && <Link label="See changes" onPress={() => setPanel('history')} />}</View>
      {e.notes.length > 0 && <><H>Notes</H>{e.notes.map(x => x.user_id === me.id ? <View key={x.id} style={{ alignSelf: 'flex-end', maxWidth: '82%', backgroundColor: c.tint, borderRadius: 18, borderBottomRightRadius: 6, paddingHorizontal: 14, paddingVertical: 10 }}><T size={13} tone="mute">{dayLabel(x.at)}, {time(x.at)}</T><T size={15}>{x.body}</T></View> : <View key={x.id} style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-end', maxWidth: '90%' }}><Avatar p={{ id: x.user_id, name: x.name }} s={34} /><View style={{ flexShrink: 1, backgroundColor: c.card, borderWidth: 1, borderColor: c.line, borderRadius: 18, borderBottomLeftRadius: 6, paddingHorizontal: 14, paddingVertical: 10 }}><T size={13} tone="mute">{first(x.name)}, {dayLabel(x.at).toLowerCase()} {time(x.at)}</T><T size={15}>{x.body}</T></View></View>)}</>}
      <ShareSheet e={e} open={panel === 'share'} onClose={() => setPanel('')} />
      <Ask open={panel === 'delete'} onClose={() => setPanel('')} icon="bin" bad title={`Delete ${e.description}?`} text={`${money(e.amount, cur)} comes out of ${e.group_name || 'your balance'}${e.group_name ? " and everyone's balance changes" : ''}. You can bring it back later.`} yes="Delete expense" no="Keep it" go={async () => { await api(`/expenses/${id}`, 'DELETE'); setPanel(''); nav.goBack(); toast(`${e.description} deleted`, 'Undo', async () => { try { await api(`/expenses/${id}/restore`, 'POST'); nav.navigate('Expense', { id }) } catch (x: any) { toast(x.message) } }) }} />
      <Ask open={panel === 'repeat'} onClose={() => setPanel('')} icon="repeat" bad title={`Stop repeating ${e.description}?`} text="No new ones after this. Past ones stay." yes="Stop repeating" no="Keep repeating" go={async () => { await api(`/expenses/${id}/repeat`, 'DELETE'); setPanel(''); q.reload(); toast('It will not repeat') }} />
      <Sheet open={panel === 'history'} onClose={() => setPanel('')} icon="pulse" title="What changed"><Card>{e.history.map((h, i) => <Row key={h.id} last={i === e.history.length - 1} start={<Avatar p={{ id: h.actor, name: h.name }} s={38} />} title={<T>{told(h, me.id)}</T>} sub={`${dayLabel(h.at)}, ${time(h.at)}`} />)}</Card></Sheet>
      <Sheet open={panel === 'photo'} onClose={() => setPanel('')} icon="cam" title={e.photo ? 'Replace the receipt photo' : 'Add a receipt photo'} text="We make it smaller before sending, and keep it readable."><Say kind="bad" text={a.error} />{a.busy ? <T center tone="mute">Sending the photo</T> : <Card><Row start={<Tile n="cam" s={40} />} title="Take a photo" onPress={() => photo(true)} /><Row last start={<Tile n="img" s={40} />} title="Choose from your photos" onPress={() => photo(false)} /></Card>}{a.error.includes('camera') && <Button kind="alt" label="Open phone settings" onPress={() => Linking.openSettings()} />}</Sheet>
    </>}
  </Page>
}

function ShareSheet({ e, open, onClose }: { e: E; open: boolean; onClose: () => void }) {
  const { api, base, c, toast } = useApp(), a = useAction(), [link, setLink] = useState(e.share_token ? `${base}/b/${e.share_token}` : ''), [no, setNo] = useState(false), cur = e.currency, sh = e.people.filter(p => p.share), same = sh.every(p => Math.abs(p.share - sh[0].share) <= 1)
  const words = `*${e.description}*${e.group_name ? ` (${e.group_name})` : ''}\n${money(e.amount, cur)}, paid by ${list(e.people.filter(p => p.paid).map(p => first(p.name)))}\n${same ? `${list(sh.map(p => first(p.name)))}: ${money(sh[0].share, cur)} each` : sh.map(p => `${first(p.name)}: ${money(p.share, cur)}`).join('\n')}`
  // the link is made only when the person really shares
  const withLink = (go: (text: string, url: string) => Promise<unknown>) => a.run(async () => { let url = link; if (!url) { url = base + (await api('/expenses/' + e.id + '/share', 'POST')).path; setLink(url) } await go(`${words}\n\nSee the expense:\n${url}`, url) })
  const other = () => withLink(t => Share.share({ message: t }))
  return <Sheet open={open} onClose={() => { setNo(false); onClose() }} icon="share" title="Share this expense" text="Anyone with the link can see this one expense, with first names only. Not the rest of the group.">
    <View style={{ backgroundColor: c.tile, borderRadius: 20, padding: 16, gap: 6 }}><T w="semi" size={13} tone="mute">They will get</T><T size={15}>{words.replace(/\*/g, '')}{'\n\n'}See the expense: a link</T></View>
    {no && <Say kind="warn" icon="wa" text="WhatsApp is not on this phone. Pick another app, or copy the link." />}<Say kind="bad" text={a.error} />
    <Button label="Share on WhatsApp" busy={a.busy} onPress={() => withLink(async t => { try { await Linking.openURL('whatsapp://send?text=' + encodeURIComponent(t)) } catch { setNo(true) } })} />
    <View style={{ flexDirection: 'row', gap: 8 }}><Button flex small kind="alt" label="Other apps" onPress={other} /><Button flex small kind="alt" label="Copy link" onPress={() => withLink(async (_, u) => { await Clipboard.setStringAsync(u); onClose(); toast('Link copied') })} /></View>
    {link ? <Button kind="text" label="Stop sharing this link" onPress={() => a.run(async () => { await api(`/expenses/${e.id}/share`, 'DELETE'); setLink(''); onClose(); toast('The old link no longer works') })} /> : null}
  </Sheet>
}

export function Photo({ route }: any) {
  const { id, name } = route.params, { api, toast } = useApp(), nav = useNavigation<any>(), [src, setSrc] = useState(''), a = useAction(), [ask, setAsk] = useState(false)
  const load = () => a.run(async () => setSrc((await api(`/expenses/${id}/photo`)).image)); useEffect(() => { load() }, [])
  return <View style={{ flex: 1, backgroundColor: '#0b1f44' }}><View style={{ paddingTop: 52, paddingHorizontal: 16 }}><Head white title={name} right={src ? <Round n="bin" label="Remove photo" white onPress={() => setAsk(true)} /> : undefined} /></View>
    {src ? <Image source={{ uri: src }} accessibilityLabel={`Receipt for ${name}`} resizeMode="contain" style={{ flex: 1, margin: 16 }} /> : <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 12 }}>{a.error ? <><T tone="white" center>{a.error}</T><Button kind="white" label="Try again" onPress={load} /></> : <T tone="white" center>Loading the photo</T>}</View>}
    <Ask open={ask} onClose={() => setAsk(false)} icon="bin" bad title="Remove this photo?" text="It is removed for everyone. The expense stays." yes="Remove photo" no="Keep it" go={async () => { await api(`/expenses/${id}/photo`, 'DELETE'); setAsk(false); nav.goBack(); toast('Photo removed') }} /></View>
}

// opened from a link someone sent
export function Shared({ route }: any) {
  const nav = useNavigation<any>(), q = useLoad<{ id?: number; view?: any }>(`/shared/${route.params.token}`), v = q.data?.view
  useEffect(() => { if (q.data?.id) nav.replace('Expense', { id: q.data.id }) }, [q.data])
  return <Page head={<Head title="Expense" sub={v?.group_name} />} dock={v && <Button kind="alt" label="Go home" onPress={() => nav.navigate('Tabs')} />}>
    {/removed|not found/i.test(q.error) ? <Empty icon="bin" title="This expense was removed" text="Ask the person who sent the link for a new one."><Button label="Go home" onPress={() => nav.navigate('Tabs')} /></Empty> : <State q={q} bones={3} />}
    {v && <><Slip icon={cat(v.category)} title={v.description} sub={`${dayLong(v.spent_on)}, ${cap(v.category)}`} total={money(v.amount, v.currency)} paid={`${list(v.people.filter((p: any) => p.paid).map((p: any) => p.name))} paid`} lines={v.people.filter((p: any) => p.share).map((p: any, i: number) => ({ key: i, who: { id: i, name: p.name }, label: p.name, amount: p.share, text: money(p.share, v.currency) }))} /><Say icon="person" text="You are not part of this expense, so it does not change your balance." /></>}
  </Page>
}
