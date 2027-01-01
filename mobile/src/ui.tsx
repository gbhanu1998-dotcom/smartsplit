import { createContext, ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Image, KeyboardAvoidingView, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Switch, Text, TextInput, TextInputProps, useWindowDimensions, View } from 'react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { useFocusEffect, useNavigation } from '@react-navigation/native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Svg, { Path, SvgXml } from 'react-native-svg'
import type { Api } from './api'
import { ICONS, IconName } from './icons'
import { brief, dayLong, money, monthCells, monthName, moveMonth, Net, time } from './logic'

export const light = { head: '#0b3f9f', bg: '#f3f6fb', card: '#ffffff', ink: '#0b1f44', mute: '#52607a', line: '#dfe6f1', field: '#b4c0d4', link: '#1d4ed8', tint: '#e6eefe', got: '#047857', gotbg: '#dbf6ec', off: '#5b6880', tile: '#e8eef8', bad: '#b4331f', badbg: '#ffe7e0', warn: '#7a4300', warnbg: '#fdeed2', act: '#2563eb', sheet: '#ffffff' }
export const dark: typeof light = { head: '#0a2f7a', bg: '#071230', card: '#0f1d3d', ink: '#eef2fa', mute: '#a9b4ca', line: '#243660', field: '#3d5288', link: '#82b4ff', tint: '#1a2d58', got: '#3fe0ad', gotbg: '#0e3b3c', off: '#a9b4ca', tile: '#1c2f5a', bad: '#ff9d8a', badbg: '#432335', warn: '#ffce85', warnbg: '#3d3020', act: '#2563eb', sheet: '#0f1d3d' }
const FONT = { regular: 'Inter_400Regular', semi: 'Inter_600SemiBold', bold: 'Inter_700Bold' }

export type User = { id: number; name: string; email: string; phone: string | null; currency: string; muted: string[] }
type Toast = { text: string; label?: string; go?: () => void }
export type Ctx = { api: Api; base: string; me: User; setMe: (u: User) => void; c: typeof light; isDark: boolean; setDark: (v: boolean) => void; signOut: () => void; toast: (text: string, label?: string, go?: () => void) => void }
export const App = createContext<Ctx>(null as any)
export const useApp = () => useContext(App)

// ---- loading: shows the last saved answer first, then the fresh one
const CACHE = 'cache:'
export const forgetCache = async () => AsyncStorage.multiRemove((await AsyncStorage.getAllKeys()).filter(k => k.startsWith(CACHE)))
export function useLoad<T = any>(path: string | null, keep = false) {
  const { api } = useApp(), [s, set] = useState<{ path?: string | null; data?: T; error: string; saved: string }>({ error: '', saved: '' }), [busy, setBusy] = useState(false), turn = useRef(0)
  const load = useCallback(async () => {
    if (!path) return
    const n = ++turn.current, mine = () => n === turn.current
    setBusy(true)
    if (keep) AsyncStorage.getItem(CACHE + path).then(j => { if (j && mine()) { const { at, data } = JSON.parse(j); set(o => o.data && o.path === path ? o : { path, data, error: '', saved: at }) } }).catch(() => {})
    try {
      const data = await api<T>(path); if (mine()) set({ path, data, error: '', saved: '' })
      if (keep) AsyncStorage.setItem(CACHE + path, JSON.stringify({ at: new Date().toISOString(), data })).catch(() => {})
    } catch (e: any) { if (mine()) set(o => ({ ...(o.path === path ? o : { path, saved: '' }), error: e.message, saved: o.path === path && o.data ? o.saved || new Date().toISOString() : '' })) } finally { if (mine()) setBusy(false) }
  }, [path])
  useFocusEffect(useCallback(() => { load(); return () => { turn.current++ } }, [load]))
  const ok = s.path === path
  return { data: ok ? s.data : undefined, error: ok ? s.error : '', saved: ok ? s.saved : '', busy, reload: load, put: (data: T) => set({ path, data, error: '', saved: '' }) }
}
// one place for "show it is working, stop a second tap, show the error"
export function useAction() {
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), lock = useRef(false)
  const run = async (fn: () => Promise<unknown>) => {
    if (lock.current) return
    lock.current = true; setBusy(true); setError('')
    try { await fn() } catch (e: any) { setError(e.message) } finally { lock.current = false; setBusy(false) }
  }
  return { busy, error, setError, run }
}

// ---- words and pictures
export function T({ children, style, w = 'regular', size = 16, tone, center, lines, fit }: { children: ReactNode; style?: any; w?: keyof typeof FONT; size?: number; tone?: keyof typeof light | 'white'; center?: boolean; lines?: number; fit?: boolean }) {
  const { c } = useApp()
  return <Text numberOfLines={fit ? 1 : lines} adjustsFontSizeToFit={fit} style={[{ color: tone === 'white' ? '#ffffff' : c[tone || 'ink'], fontFamily: FONT[w], fontSize: size, lineHeight: Math.round(size * (size > 24 ? 1.2 : 1.35)), letterSpacing: size > 24 ? -size * 0.025 : 0, ...(center && { textAlign: 'center' }) }, style]}>{children}</Text>
}
export const H = ({ children, end }: { children: ReactNode; end?: ReactNode }) => <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 6, marginHorizontal: 2, marginBottom: -2, gap: 12 }}><Text accessibilityRole="header" style={{ flexShrink: 1 }}><T w="bold" size={17}>{children}</T></Text>{typeof end === 'string' ? <T size={14} tone="mute">{end}</T> : end}</View>
export function Icon({ n, s = 22, color, w = 2 }: { n: IconName; s?: number; color?: string; w?: number }) {
  const { c } = useApp(), ink = color || c.ink
  return <SvgXml width={s} height={s} xml={`<svg viewBox="0 0 24 24" fill="none" stroke="${ink}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">${ICONS[n]}</svg>`} />
}
const FACES = ['#1d4ed8', '#7c3aed', '#b4480f', '#be185d', '#0e7490', '#4f46a5', '#047857', '#9d174d']
export const face = (id: number) => FACES[id % FACES.length]
export const Avatar = ({ p, s = 44, ring }: { p: { id: number; name: string }; s?: number; ring?: string }) => <View style={{ width: s, height: s, borderRadius: s / 2, backgroundColor: face(p.id), alignItems: 'center', justifyContent: 'center', borderWidth: ring ? 2.5 : 0, borderColor: ring }}><T w="bold" size={Math.round(s * 0.4)} tone="white">{(p.name.trim()[0] || '?').toUpperCase()}</T></View>
export const Stack = ({ people, s = 34 }: { people: { id: number; name: string }[]; s?: number }) => <View style={{ flexDirection: 'row', paddingLeft: 10 }}>{people.slice(0, 6).map(p => <View key={p.id} style={{ marginLeft: -10 }}><Avatar p={p} s={s} ring="#ffffff" /></View>)}{people.length > 6 && <View style={{ justifyContent: 'center', marginLeft: 6 }}><T size={14} tone="white" w="semi">+{people.length - 6}</T></View>}</View>
export const Tile = ({ n, s = 44, color, bg }: { n: IconName; s?: number; color?: string; bg?: string }) => { const { c } = useApp(); return <View style={{ width: s, height: s, borderRadius: Math.round(s * 0.34), backgroundColor: bg || c.tile, alignItems: 'center', justifyContent: 'center' }}><Icon n={n} s={Math.round(s * 0.52)} color={color || c.ink} /></View> }
export const cat = (k: string) => `c_${k}` as IconName
export const kindIcon = { trip: 'plane', home: 'home', couple: 'people', other: 'dots' } as const

// ---- buttons
const press = ({ pressed }: { pressed: boolean }) => ({ transform: [{ scale: pressed ? 0.97 : 1 }], opacity: pressed ? 0.92 : 1 })
export function Button({ label, onPress, kind = 'main', busy, icon, small, flex }: { label: string; onPress: () => void; kind?: 'main' | 'alt' | 'text' | 'bad' | 'white'; busy?: boolean; icon?: IconName; small?: boolean; flex?: boolean }) {
  const { c } = useApp(), fg = kind === 'main' || kind === 'bad' ? '#ffffff' : kind === 'white' ? '#0b3f9f' : c.link
  const bg = { main: c.act, bad: '#b4331f', alt: c.card, white: '#ffffff', text: 'transparent' }[kind]
  return <Pressable accessibilityRole="button" accessibilityState={{ busy: !!busy, disabled: !!busy }} disabled={busy} onPress={onPress} style={s => [{ minHeight: small ? 44 : kind === 'text' ? 48 : 54, borderRadius: small ? 14 : 16, paddingHorizontal: small ? 14 : 18, paddingVertical: 6, backgroundColor: bg, borderWidth: kind === 'alt' ? 1.5 : 0, borderColor: c.field, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }, flex && { flex: 1 }, press(s)]}>
    {busy ? <ActivityIndicator color={fg} /> : icon ? <Icon n={icon} s={20} color={fg} /> : null}
    <T w="semi" size={small ? 15 : 16} center style={{ color: fg, flexShrink: 1 }}>{label}</T>
  </Pressable>
}
export const Round = ({ n, label, onPress, color, white }: { n: IconName; label: string; onPress: () => void; color?: string; white?: boolean }) => { const { c } = useApp(); return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={2} style={s => [{ width: 44, height: 44, borderRadius: 14, backgroundColor: white ? '#ffffff' : c.card, borderWidth: white ? 0 : 1, borderColor: c.line, alignItems: 'center', justifyContent: 'center' }, press(s)]}><Icon n={n} color={white ? '#0b3f9f' : color} /></Pressable> }
export const Link = ({ label, onPress, tone = 'link' }: { label: string; onPress: () => void; tone?: 'link' | 'white' }) => <Pressable accessibilityRole="button" onPress={onPress} hitSlop={12} style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}><T w="semi" size={15} tone={tone}>{label}</T></Pressable>

// ---- layout
export const Card = ({ children, style }: { children: ReactNode; style?: any }) => { const { c } = useApp(); return <View style={[{ backgroundColor: c.card, borderRadius: 20, borderWidth: 1, borderColor: c.line, paddingHorizontal: 16, paddingVertical: 4 }, style]}>{children}</View> }
export function Row({ start, title, sub, end, onPress, last, label }: { start?: ReactNode; title: ReactNode; sub?: ReactNode; end?: ReactNode; onPress?: () => void; last?: boolean; label?: string }) {
  const { c } = useApp()
  const box = { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, paddingVertical: 10, borderBottomWidth: last ? 0 : 1, borderBottomColor: c.line } as const
  const body = <>{start}<View style={{ flex: 1, minWidth: 0 }}>{typeof title === 'string' ? <T w="semi" lines={2}>{title}</T> : title}{sub ? typeof sub === 'string' ? <T size={13} tone="mute" lines={3} style={{ marginTop: 2 }}>{sub}</T> : sub : null}</View>{end === undefined && onPress ? <Icon n="go" s={20} color={c.off} /> : end}</>
  // a row with nothing to open is a plain box: as an off button it would mark the fields inside it as off too
  if (!onPress) return <View style={box}>{body}</View>
  return <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => ({ ...box, opacity: pressed ? 0.6 : 1 })}>{body}</Pressable>
}
export const Go = () => { const { c } = useApp(); return <Icon n="go" s={20} color={c.off} /> }
export function Head({ title, sub, back = true, right, onBack, white }: { title: string; sub?: string; back?: boolean; right?: ReactNode; onBack?: () => void; white?: boolean }) {
  const nav = useNavigation<any>(), tone = white ? 'white' as const : undefined
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 }}>
    {back && <Round n="back" label="Back" white={white} onPress={onBack || (() => nav.canGoBack() ? nav.goBack() : nav.navigate('Tabs'))} />}
    <View style={{ flex: 1 }}><Text accessibilityRole="header" numberOfLines={2}><T w="bold" size={back ? 20 : 30} tone={tone}>{title}</T></Text>{sub ? <T size={14} tone={tone || 'mute'} lines={2}>{sub}</T> : null}</View>{right}
  </View>
}
// a plain page: header, scrolling body, and a dock for the one main action
export function Page({ head, children, dock, refresh, tab }: { head: ReactNode; children: ReactNode; dock?: ReactNode; refresh?: { busy: boolean; go: () => void }; tab?: boolean }) {
  const { c } = useApp(), i = useSafeAreaInsets()
  return <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: c.bg }}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: i.top + 12, paddingHorizontal: 16, paddingBottom: (dock || tab ? 24 : i.bottom + 24), gap: 12 }} refreshControl={refresh && <RefreshControl refreshing={false} onRefresh={refresh.go} tintColor={c.link} />}>
      {head}{children}
    </ScrollView>
    <View style={{ position: 'absolute', left: 0, right: 0, top: 0, height: i.top, backgroundColor: c.bg }} pointerEvents="none" />
    {dock && <Dock>{dock}</Dock>}
  </KeyboardAvoidingView>
}
export const Dock = ({ children }: { children: ReactNode }) => { const { c } = useApp(), i = useSafeAreaInsets(); return <View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: Math.max(i.bottom, 12) + 4, backgroundColor: c.card, borderTopWidth: 1, borderTopColor: c.line, gap: 10 }}>{children}</View> }
// a coloured page top with the white body sliding over it
export function Cover({ color, height, art, top, children, dock, tab, refresh }: { color: string; height: number; art?: ReactNode; top: ReactNode; children: ReactNode; dock?: ReactNode; tab?: boolean; refresh?: () => void }) {
  const { c } = useApp(), i = useSafeAreaInsets()
  return <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: c.bg }}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, backgroundColor: color }} refreshControl={refresh && <RefreshControl refreshing={false} onRefresh={refresh} tintColor="#ffffff" />}>
      <View style={{ height: height + i.top, overflow: 'hidden' }}><View style={[StyleSheet.absoluteFill, { top: i.top }]} pointerEvents="none">{art}</View><View style={{ paddingTop: i.top + 12, paddingHorizontal: 16 }}>{top}</View></View>
      <View style={{ flexGrow: 1, backgroundColor: c.bg, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 16, paddingTop: 20, paddingBottom: dock || tab ? 24 : i.bottom + 24, gap: 12 }}>{children}</View>
    </ScrollView>
    <View style={{ position: 'absolute', left: 0, right: 0, top: 0, height: i.top, backgroundColor: color }} pointerEvents="none" />
    {dock && <Dock>{dock}</Dock>}
  </KeyboardAvoidingView>
}
export const Ribbon = ({ blue = '#59b2ff', green = '#27d9a7' }) => <Svg width="100%" height={340} viewBox="0 0 390 340" preserveAspectRatio="xMaxYMin slice" fill="none"><Path d="M440 -30C350 -40 288 10 318 70S420 130 430 190" stroke={blue} strokeWidth={40} strokeLinecap="round" /><Path d="M262 -40C250 40 300 110 352 146S420 200 440 270" stroke={green} strokeWidth={40} strokeLinecap="round" /></Svg>
export const Swirl = ({ color }: { color: string }) => <Svg width="100%" height={260} viewBox="0 0 390 260" preserveAspectRatio="xMaxYMin slice" fill="none"><Path d="M430 40C330 0 262 40 298 90S390 120 410 190" stroke={color} strokeWidth={28} /></Svg>
export const Logo = ({ s = 74 }) => <Image source={require('../assets/icon.png')} accessibilityLabel="SmartSplit" style={{ width: s, height: s, borderRadius: s * 0.27, borderWidth: 3, borderColor: '#ffffff' }} />

// ---- messages
export const Say = ({ text, kind = 'info', icon }: { text: ReactNode; kind?: 'info' | 'bad' | 'good' | 'warn'; icon?: IconName }) => {
  const { c } = useApp(), [fg, bg, n] = { info: [c.link, c.tint, icon], bad: [c.bad, c.badbg, icon || 'warn'], good: [c.got, c.gotbg, icon || 'check'], warn: [c.warn, c.warnbg, icon || 'clock'] }[kind] as [string, string, IconName | undefined]
  return text ? <View accessibilityRole={kind === 'bad' ? 'alert' : undefined} accessibilityLiveRegion={kind === 'bad' ? 'assertive' : 'none'} style={{ flexDirection: 'row', gap: 8, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 12, backgroundColor: bg }}>{n && <Icon n={n} s={20} color={fg} />}<T w="semi" size={15} style={{ color: fg, flex: 1 }}>{text}</T></View> : null
}
export function Empty({ icon, title, text, children }: { icon: IconName; title: string; text: string; children?: ReactNode }) {
  const { c } = useApp()
  return <><View style={{ alignItems: 'center', paddingTop: 26, paddingHorizontal: 12, paddingBottom: 8, gap: 6 }}><View style={{ width: 84, height: 84, borderRadius: 28, backgroundColor: c.tint, alignItems: 'center', justifyContent: 'center', marginBottom: 10 }}><Icon n={icon} s={40} color={c.link} /></View><T w="bold" size={21} center>{title}</T><T tone="mute" center>{text}</T></View>{children}</>
}
export const Bones = ({ n = 4 }) => { const { c } = useApp(); return <View accessibilityLabel="Loading" style={{ gap: 12 }}>{Array.from({ length: n }, (_, i) => <View key={i} style={{ height: 76, borderRadius: 20, backgroundColor: c.card, borderWidth: 1, borderColor: c.line, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16 }}><View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: c.tile }} /><View style={{ flex: 1, gap: 8 }}><View style={{ width: `${60 + i % 3 * 12}%`, height: 14, borderRadius: 7, backgroundColor: c.tile }} /><View style={{ width: '38%', height: 12, borderRadius: 6, backgroundColor: c.tile }} /></View></View>)}</View> }
// waiting, failed with nothing to show, or showing saved data: the same on every page
export function State({ q, bones = 4 }: { q: { data?: any; error: string; saved: string; busy: boolean; reload: () => void }; bones?: number }) {
  if (q.error && !q.data) return <Empty icon={q.error.startsWith('No internet') ? 'cloud' : 'warn'} title={q.error.startsWith('No internet') ? 'No internet' : 'This did not load'} text={q.error.replace('No internet. ', '')}><Button label="Try again" onPress={q.reload} busy={q.busy} /></Empty>
  if (!q.data) return <Bones n={bones} />
  return q.error ? <Say kind="warn" icon="cloud" text={`${q.error.startsWith('No internet') ? 'No internet.' : 'Could not refresh.'} Showing what was saved at ${time(q.saved)}.`} /> : null
}

// ---- input
export function Field({ label, error, ...p }: { label: string; error?: string } & TextInputProps) {
  const { c } = useApp()
  return <View style={{ gap: 6 }}><T w="semi" size={14} tone="mute">{label}</T>
    <TextInput accessibilityLabel={label} placeholderTextColor={c.mute} {...p} style={[{ minHeight: 54, borderWidth: error ? 2 : 1.5, borderColor: error ? c.bad : c.field, borderRadius: 16, paddingHorizontal: 16, backgroundColor: c.card, color: c.ink, fontFamily: FONT.regular, fontSize: 16 }, p.multiline && { minHeight: 120, paddingTop: 14, textAlignVertical: 'top' }]} />
    {error ? <Text accessibilityRole="alert"><T w="semi" size={14} tone="bad">{error}</T></Text> : null}</View>
}
export const Find = (p: { value: string; onChange: (v: string) => void; label: string; focus?: boolean }) => { const { c } = useApp(); return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, height: 50, borderRadius: 16, backgroundColor: c.card, borderWidth: 1.5, borderColor: c.field, paddingHorizontal: 14 }}><Icon n="search" s={20} color={c.mute} /><TextInput accessibilityLabel={p.label} autoFocus={p.focus} placeholder={p.label} placeholderTextColor={c.mute} value={p.value} onChangeText={p.onChange} autoCorrect={false} style={{ flex: 1, minWidth: 0, height: 46, color: c.ink, fontFamily: FONT.regular, fontSize: 16 }} />{p.value ? <Pressable accessibilityRole="button" accessibilityLabel="Clear" hitSlop={12} onPress={() => p.onChange('')}><Icon n="x" s={18} color={c.mute} /></Pressable> : null}</View> }
export function Num({ value, onChange, label, w = 104, mode = 'decimal' }: { value: string; onChange: (v: string) => void; label: string; w?: number; mode?: 'decimal' | 'numeric' }) {
  const { c } = useApp()
  return <TextInput accessibilityLabel={label} inputMode={mode} value={value} onChangeText={v => onChange(v.replace(/[^\d.]/g, ''))} selectTextOnFocus placeholder="0" placeholderTextColor={c.mute} style={{ width: w, height: 48, borderRadius: 14, borderWidth: 1.5, borderColor: c.field, textAlign: 'right', paddingHorizontal: 12, color: c.ink, backgroundColor: c.card, fontFamily: FONT.semi, fontSize: 17 }} />
}
export const Tick = ({ on, round }: { on: boolean; round?: boolean }) => { const { c } = useApp(); return <View style={{ width: 26, height: 26, borderRadius: round ? 13 : 8, borderWidth: on ? 0 : 2, borderColor: c.field, backgroundColor: on ? c.act : 'transparent', alignItems: 'center', justifyContent: 'center' }}>{on && (round ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: '#ffffff' }} /> : <Icon n="check" s={18} color="#ffffff" w={3} />)}</View> }
export function Pick({ title, sub, on, onPress, start, last, many }: { title: string; sub?: string; on: boolean; onPress: () => void; start?: ReactNode; last?: boolean; many?: boolean }) {
  const { c } = useApp()
  return <Pressable accessibilityRole={many ? 'checkbox' : 'radio'} accessibilityState={{ checked: on }} accessibilityLabel={title} onPress={onPress} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingVertical: 8, borderBottomWidth: last ? 0 : 1, borderBottomColor: c.line }}>{start}<View style={{ flex: 1 }}><T w="semi">{title}</T>{sub ? <T size={14} tone="mute">{sub}</T> : null}</View><Tick on={on} round={!many} /></Pressable>
}
export const Flip = ({ label, on, onChange }: { label: string; on: boolean; onChange: (v: boolean) => void }) => { const { c } = useApp(); return <Switch accessibilityLabel={label} value={on} onValueChange={onChange} trackColor={{ true: c.act, false: '#8894aa' }} thumbColor="#ffffff" ios_backgroundColor="#8894aa" /> }
export const Chip = ({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) => { const { c, isDark } = useApp(), bg = isDark ? c.act : c.ink; return <Pressable accessibilityRole="button" accessibilityState={{ selected: on }} onPress={onPress} style={{ height: 44, borderRadius: 14, borderWidth: 1.5, borderColor: on ? bg : c.field, backgroundColor: on ? bg : c.card, paddingHorizontal: 14, justifyContent: 'center' }}><T w="semi" size={15} tone={on ? 'white' : undefined}>{label}</T></Pressable> }
export const Chips = ({ children }: { children: ReactNode }) => <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ marginHorizontal: -16 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}>{children}</ScrollView>
export const Seg = ({ options, value, onChange }: { options: [string, string][]; value: string; onChange: (v: any) => void }) => { const { c } = useApp(); return <View style={{ flexDirection: 'row', backgroundColor: c.tile, borderRadius: 16, padding: 4 }}>{options.map(([k, l]) => <Pressable key={k} accessibilityRole="button" accessibilityState={{ selected: k === value }} onPress={() => onChange(k)} style={{ flex: 1, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: k === value ? c.act : 'transparent' }}><T w="semi" size={14} tone={k === value ? 'white' : undefined} lines={1}>{l}</T></Pressable>)}</View> }
// small choices that fill the width, two or four to a line
export const Choices = ({ options, value, onChange, cols = 2 }: { options: { k: string; label: string; icon?: IconName }[]; value: string; onChange: (v: string) => void; cols?: number }) => {
  const { c } = useApp()
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -4, rowGap: 8 }}>{options.map(o => <View key={o.k} style={{ width: `${100 / cols}%`, paddingHorizontal: 4 }}><Pressable accessibilityRole="button" accessibilityState={{ selected: o.k === value }} onPress={() => onChange(o.k)} style={{ minHeight: o.icon ? 74 : 50, borderRadius: 16, borderWidth: 2, borderColor: o.k === value ? c.act : c.line, backgroundColor: o.k === value ? c.tint : c.card, alignItems: 'center', justifyContent: 'center', gap: 6 }}>{o.icon && <Icon n={o.icon} color={c.link} />}<T w="semi" size={o.icon ? 14 : 15} tone={o.k === value ? 'link' : undefined}>{o.label}</T></Pressable></View>)}</View>
}

// ---- a panel from the bottom, for one question at a time
export function Sheet({ open, onClose, icon, start, title, text, children }: { open: boolean; onClose: () => void; icon?: IconName; start?: ReactNode; title: string; text?: string; children?: ReactNode }) {
  const { c } = useApp(), i = useSafeAreaInsets(), { height } = useWindowDimensions()
  return <Modal visible={open} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, justifyContent: 'flex-end' }}>
      <Pressable accessibilityLabel="Close" onPress={onClose} style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(5,16,42,0.62)' }]} />
      <View accessibilityViewIsModal style={{ backgroundColor: c.sheet, borderTopLeftRadius: 30, borderTopRightRadius: 30, maxHeight: height - i.top - 24 }}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, paddingBottom: Math.max(i.bottom, 16) + 8, gap: 14 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>{start || <Tile n={icon || 'note'} s={52} />}<Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: c.tile, alignItems: 'center', justifyContent: 'center' }}><Icon n="x" /></Pressable></View>
          <View style={{ gap: 6 }}><Text accessibilityRole="header"><T w="bold" size={25}>{title}</T></Text>{text ? <T tone="mute">{text}</T> : null}</View>
          {children}
        </ScrollView>
      </View>
    </KeyboardAvoidingView>
  </Modal>
}
// "are you sure": says what will change, then one button for it
export function Ask({ open, onClose, icon, start, title, text, yes, no = 'Not now', bad, go }: { open: boolean; onClose: () => void; icon?: IconName; start?: ReactNode; title: string; text: string; yes: string; no?: string; bad?: boolean; go: () => Promise<unknown> | void }) {
  const a = useAction()
  return <Sheet open={open} onClose={onClose} icon={icon} start={start} title={title} text={text}><Say kind="bad" text={a.error} /><View style={{ gap: 6 }}><Button label={yes} kind={bad ? 'bad' : 'main'} busy={a.busy} onPress={() => a.run(async () => { await go() })} /><Button label={no} kind="text" onPress={onClose} /></View></Sheet>
}
export function Calendar({ value, onPick, max }: { value: string; onPick: (d: string) => void; max?: string }) {
  const { c } = useApp(), [m, setM] = useState(value.slice(0, 7))
  return <View><View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}><Round n="left" label="Month before" onPress={() => setM(moveMonth(m, -1))} /><T w="bold" size={18}>{monthName(m)}</T><Round n="go" label="Month after" onPress={() => setM(moveMonth(m, 1))} /></View>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => <View key={d} style={{ width: '14.28%', height: 32, alignItems: 'center', justifyContent: 'center' }}><T w="semi" size={13} tone="mute">{d}</T></View>)}
      {monthCells(m).map((d, i) => d ? <Pressable key={d} disabled={!!max && d > max} accessibilityRole="button" accessibilityLabel={dayLong(d)} accessibilityState={{ selected: d === value, disabled: !!max && d > max }} onPress={() => onPick(d)} style={{ width: '14.28%', height: 46, alignItems: 'center', justifyContent: 'center' }}><View style={{ width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: d === value ? c.act : 'transparent' }}><T w="semi" tone={d === value ? 'white' : max && d > max ? 'off' : undefined} style={max && d > max ? { opacity: 0.5 } : undefined}>{Number(d.slice(8))}</T></View></Pressable> : <View key={'b' + i} style={{ width: '14.28%', height: 46 }} />)}</View></View>
}

// ---- money, said in words as well as colour
export const Lent = ({ net, currency, word }: { net: number; currency: string; word?: string }) => <View style={{ alignItems: 'flex-end' }}><T size={13} tone={net > 0 ? 'got' : net < 0 ? 'link' : 'mute'}>{word || (net > 0 ? 'you lent' : net < 0 ? 'you borrowed' : 'not involved')}</T>{net ? <T w="bold" tone={net > 0 ? 'got' : 'link'}>{money(Math.abs(net), currency)}</T> : null}</View>
export const Nets = ({ nets, them = true }: { nets: Net[]; them?: boolean }) => nets.length ? <View style={{ alignItems: 'flex-end', gap: 4 }}>{nets.map(n => <Lent key={n.currency} net={n.net} currency={n.currency} word={n.net > 0 ? them ? 'owes you' : 'you are owed' : 'you owe'} />)}</View> : <T size={14} tone="mute">settled up</T>
export const short = brief

export function Toast({ t, onDone }: { t: Toast; onDone: () => void }) {
  const i = useSafeAreaInsets()
  useEffect(() => { const k = setTimeout(onDone, t.label ? 7000 : 3500); return () => clearTimeout(k) }, [t])
  return <View accessibilityLiveRegion="polite" style={{ position: 'absolute', left: 16, right: 16, bottom: Math.max(i.bottom, 12) + 92, minHeight: 52, borderRadius: 16, backgroundColor: '#0b1f44', borderWidth: 1, borderColor: '#3d5288', paddingVertical: 8, paddingLeft: 16, paddingRight: 8, flexDirection: 'row', alignItems: 'center', gap: 10, elevation: 6 }}><Icon n="check" s={20} color="#2fdcab" w={3} /><T w="semi" size={15} tone="white" style={{ flex: 1 }}>{t.text}</T>{t.label && <Button small kind="white" label={t.label} onPress={() => { onDone(); t.go?.() }} />}</View>
}
