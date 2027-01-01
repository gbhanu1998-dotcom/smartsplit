import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Linking, Pressable, View } from 'react-native'
import { StatusBar } from 'expo-status-bar'
import * as SecureStore from 'expo-secure-store'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { useFonts } from 'expo-font'
import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular'
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold'
import { Inter_700Bold } from '@expo-google-fonts/inter/700Bold'
import { createNavigationContainerRef, DarkTheme, DefaultTheme, NavigationContainer } from '@react-navigation/native'
import { createNativeStackNavigator } from '@react-navigation/native-stack'
import { BottomTabBarProps, createBottomTabNavigator } from '@react-navigation/bottom-tabs'
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context'
import { client } from './src/api'
import { Login } from './src/auth'
import { AddFriend, Friend, Friends, Home } from './src/home'
import { AddPeople, Balances, Group, GroupEdit, Groups, GroupSearch, GroupSettings, JoinGroup, NewGroup, Totals, UsualSplit } from './src/groups'
import { Amount, Details, Payers, PickPeople, Split } from './src/add'
import { Expense, Photo, Shared } from './src/expense'
import { Done, Payment, Record } from './src/settle'
import { Activity } from './src/activity'
import { Alerts, Help, Privacy, Profile, Repeating, Spending } from './src/profile'
import { DraftProvider, useDraft } from './src/draft'
import { register, useTaps } from './src/push'
import { App as Ctx, Button, Empty, Icon, Page, T, Toast, User, dark, forgetCache, light, useApp } from './src/ui'

// 10.0.2.2 is the emulator's name for this computer; release builds set the real address
const BASE = process.env.EXPO_PUBLIC_API_URL || 'http://10.0.2.2:3000'
const Stack = createNativeStackNavigator(), Tab = createBottomTabNavigator(), nav = createNavigationContainerRef<any>()
const TABS = { Home: 'home', Groups: 'people', Activity: 'clock', Profile: 'person' } as const

function Bar({ state, navigation }: BottomTabBarProps) {
  const { c } = useApp(), i = useSafeAreaInsets(), { start } = useDraft()
  const tab = (r: typeof state.routes[0], k: number) => { const on = state.index === k; return <Pressable key={r.key} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => navigation.navigate(r.name)} style={{ flex: 1, alignItems: 'center', gap: 4, paddingTop: 12, minHeight: 60 }}><Icon n={TABS[r.name as keyof typeof TABS]} s={24} color={on ? c.link : c.off} /><T w={on ? 'bold' : 'semi'} size={13} tone={on ? 'link' : 'off'}>{r.name}</T></Pressable> }
  return <View style={{ flexDirection: 'row', backgroundColor: c.card, borderTopWidth: 1, borderTopColor: c.line, paddingBottom: Math.max(i.bottom, 8), paddingHorizontal: 8 }}>{state.routes.slice(0, 2).map(tab)}
    <Pressable accessibilityRole="button" accessibilityLabel="Add an expense" onPress={() => { start(); navigation.navigate('Amount') }} style={({ pressed }) => ({ width: 62, height: 62, marginTop: -18, marginHorizontal: 6, borderRadius: 22, backgroundColor: c.act, alignItems: 'center', justifyContent: 'center', transform: [{ scale: pressed ? 0.95 : 1 }] })}><Icon n="plus" s={30} w={2.5} color="#ffffff" /></Pressable>
    {state.routes.slice(2).map((r, k) => tab(r, k + 2))}</View>
}
const Tabs = () => <Tab.Navigator tabBar={p => <Bar {...p} />} screenOptions={{ headerShown: false }}><Tab.Screen name="Home" component={Home} /><Tab.Screen name="Groups" component={Groups} /><Tab.Screen name="Activity" component={Activity} /><Tab.Screen name="Profile" component={Profile} /></Tab.Navigator>
const PAGES = { Friends, Friend, AddFriend, NewGroup, JoinGroup, Group, Balances, Totals, GroupSearch, GroupSettings, GroupEdit, AddPeople, UsualSplit, Amount, PickPeople, Details, Payers, Split, Expense, Photo, Shared, Record, Done, Payment, Alerts, Spending, Repeating, Help, Privacy }

// smartsplit://b/<token>, https://.../b/<token>, or a path from a notification such as /expense/12
// these pages are blue at the top, so the clock and battery must be white
const BLUE = ['Home', 'Group', 'Amount', 'Record', 'Done']
export function goTo(url: string) {
  const t = /\/b\/([\w-]{22})/.exec(url)?.[1], [, kind, id] = /^\/(expense|payment|group|friend)\/(\d+)$/.exec(url) || []
  if (t) nav.navigate('Shared', { token: t }); else if (kind) nav.navigate({ expense: 'Expense', payment: 'Payment', group: 'Group', friend: 'Friend' }[kind]!, { id: Number(id), name: '' })
}

export default function App() {
  const [fonts, fontError] = useFonts({ Inter_400Regular, Inter_600SemiBold, Inter_700Bold })
  const [ready, setReady] = useState(false), [me, setMe] = useState<User | null>(null), [isDark, setIsDark] = useState(false), [notice, setNotice] = useState(''), [old, setOld] = useState(false), [t, setToast] = useState<{ text: string; label?: string; go?: () => void } | null>(null)
  const token = useRef<string | null>(null), waiting = useRef('')
  const forget = (why = '') => { token.current = null; setMe(null); setNotice(why); setToast(null); SecureStore.deleteItemAsync('session').catch(() => {}); forgetCache().catch(() => {}) }
  const api = useMemo(() => client(BASE, () => token.current, () => forget('Please log in again. You were logged out.'), () => setOld(true)), [])
  // ends the session on the server too, which stops its notifications; offline still logs out here
  const signOut = () => { api('/logout', 'POST').catch(() => {}); forget() }
  const store = (u: User) => SecureStore.setItemAsync('session', JSON.stringify({ token: token.current, user: u }))
  useEffect(() => { (async () => {
    setIsDark(await AsyncStorage.getItem('theme') === 'dark')
    const saved = await SecureStore.getItemAsync('session')
    if (saved) { const s = JSON.parse(saved); token.current = s.token; setMe({ muted: [], ...s.user }); register(api).catch(() => {}) }
  })().catch(() => {}).finally(() => setReady(true)) }, [])
  // a link or a tapped notification can arrive before the pages are up, or before login: it waits
  const [page, setPage] = useState('Home')
  const go = useCallback((u: string) => { if (nav.isReady()) goTo(u); else waiting.current = u }, [])
  useEffect(() => { Linking.getInitialURL().then(u => u && go(u)).catch(() => {}); const s = Linking.addEventListener('url', e => go(e.url)); return () => s.remove() }, [go])
  useTaps(go)
  if ((!fonts && !fontError) || !ready) return <View style={{ flex: 1, backgroundColor: '#0b3f9f' }} />
  const c = isDark ? dark : light, base = isDark ? DarkTheme : DefaultTheme
  const value = { api, base: BASE, me: me!, c, isDark, signOut, setMe: (u: User) => { setMe(u); store(u) }, setDark: (v: boolean) => { setIsDark(v); AsyncStorage.setItem('theme', v ? 'dark' : 'light') }, toast: (text: string, label?: string, run?: () => void) => setToast({ text, label, go: run }) }
  const signedIn = async (tk: string, user: User) => { token.current = tk; setNotice(''); await store(user); setMe(user); register(api).catch(() => {}) }
  return <SafeAreaProvider><Ctx.Provider value={value}>
    <StatusBar style={isDark || (!old && (!me || BLUE.includes(page))) ? 'light' : 'dark'} />
    {old ? <Page head={null}><View style={{ height: 120 }} /><Empty icon="down" title="Update SmartSplit" text="This version no longer works. The update takes about a minute."><Button label="Update now" onPress={() => Linking.openURL('https://github.com/gbhanu1998-dotcom/smartsplit/releases/latest')} /></Empty></Page>
      : !me ? <Login onDone={signedIn} notice={waiting.current.includes('/b/') ? 'Log in to open the shared expense. We take you straight there.' : notice} />
      : <DraftProvider key={me.id}><NavigationContainer ref={nav} onStateChange={() => setPage(nav.getCurrentRoute()?.name || 'Home')} onReady={() => { if (waiting.current) { const u = waiting.current; waiting.current = ''; goTo(u) } }} theme={{ ...base, colors: { ...base.colors, primary: c.link, background: c.bg, card: c.card, text: c.ink, border: c.line } }}>
        <Stack.Navigator screenOptions={{ headerShown: false, animation: 'slide_from_right' }}><Stack.Screen name="Tabs" component={Tabs} />{Object.entries(PAGES).map(([name, C]) => <Stack.Screen key={name} name={name} component={C as any} options={name === 'Amount' || name === 'Done' ? { animation: 'slide_from_bottom' } : undefined} />)}</Stack.Navigator>
      </NavigationContainer></DraftProvider>}
    {t && <Toast t={t} onDone={() => setToast(null)} />}
  </Ctx.Provider></SafeAreaProvider>
}
