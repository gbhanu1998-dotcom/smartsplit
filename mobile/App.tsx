import { useEffect, useMemo, useRef, useState } from 'react'
import { StatusBar } from 'expo-status-bar'
import * as SecureStore from 'expo-secure-store'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { Ionicons } from '@expo/vector-icons'
import { useFonts, Inter_400Regular, Inter_600SemiBold, Inter_700Bold } from '@expo-google-fonts/inter'
import { DarkTheme, DefaultTheme, NavigationContainer } from '@react-navigation/native'
import { createNativeStackNavigator } from '@react-navigation/native-stack'
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs'
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context'
import { client } from './src/api'
import { Account, Activity, AddExpense, AddFriend, Friends, Groups, Login } from './src/screens'
import { App as Ctx, User, dark, light, font } from './src/ui'

// 10.0.2.2 is the emulator's name for this computer; release builds set the real address
const URL = process.env.EXPO_PUBLIC_API_URL || 'http://10.0.2.2:3000'
const Stack = createNativeStackNavigator(), Tab = createBottomTabNavigator()
const ICONS = { Friends: 'person', Groups: 'people', Activity: 'pulse', Account: 'settings' } as const

function Tabs() {
  return <Tab.Navigator screenOptions={({ route }) => ({ tabBarIcon: ({ color, size }) => <Ionicons name={ICONS[route.name as keyof typeof ICONS]} color={color} size={size} />, tabBarLabelStyle: { fontFamily: font.semi } })}>
    <Tab.Screen name="Friends" component={Friends} options={{ title: 'Friends' }} />
    <Tab.Screen name="Groups" component={Groups} />
    <Tab.Screen name="Activity" component={Activity} />
    <Tab.Screen name="Account" component={Account} />
  </Tab.Navigator>
}

export default function App() {
  const [fonts] = useFonts({ Inter_400Regular, Inter_600SemiBold, Inter_700Bold })
  const [ready, setReady] = useState(false), [me, setMe] = useState<User | null>(null), [isDark, setIsDark] = useState(false)
  const token = useRef<string | null>(null)
  const signOut = () => { token.current = null; setMe(null); SecureStore.deleteItemAsync('session') }
  const api = useMemo(() => client(URL, () => token.current, signOut), [])
  useEffect(() => { (async () => {
    setIsDark(await AsyncStorage.getItem('theme') === 'dark')
    const saved = await SecureStore.getItemAsync('session')
    if (saved) { const s = JSON.parse(saved); token.current = s.token; setMe(s.user) }
  })().catch(() => {}).finally(() => setReady(true)) }, [])
  if (!fonts || !ready) return null
  const c = isDark ? dark : light, base = isDark ? DarkTheme : DefaultTheme
  const setDark = (v: boolean) => { setIsDark(v); AsyncStorage.setItem('theme', v ? 'dark' : 'light') }
  const signedIn = async (t: string, user: User) => { await SecureStore.setItemAsync('session', JSON.stringify({ token: t, user })); token.current = t; setMe(user) }
  return <SafeAreaProvider>
    <Ctx.Provider value={{ api, me: me!, c, isDark, setDark, signOut }}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      {!me ? <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }}><Login onSignedIn={signedIn} /></SafeAreaView>
        : <NavigationContainer theme={{ ...base, colors: { ...base.colors, primary: c.link, background: c.bg, card: c.paper, text: c.ink, border: c.line } }}>
          <Stack.Navigator>
            <Stack.Screen name="Home" component={Tabs} options={{ headerShown: false }} />
            <Stack.Screen name="AddExpense" component={AddExpense} options={{ title: 'Add expense' }} />
            <Stack.Screen name="AddFriend" component={AddFriend} options={{ title: 'Add a friend' }} />
          </Stack.Navigator>
        </NavigationContainer>}
    </Ctx.Provider>
  </SafeAreaProvider>
}
