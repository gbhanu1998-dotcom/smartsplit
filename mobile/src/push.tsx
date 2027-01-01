// notifications on this phone. Built in only when the app was made with Firebase's settings (EXPO_PUBLIC_PUSH=1)
import { useEffect, useState } from 'react'
import { Linking, Platform, View } from 'react-native'
import * as Notifications from 'expo-notifications'
import AsyncStorage from '@react-native-async-storage/async-storage'
import type { Api } from './api'
import { Button, Sheet, useApp } from './ui'

export const PUSH = process.env.EXPO_PUBLIC_PUSH === '1' && Platform.OS === 'android'
if (PUSH) Notifications.setNotificationHandler({ handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }) })

export const allowed = async () => PUSH && (await Notifications.getPermissionsAsync()).granted
// gives the server this phone's address, so it knows where to send
export async function register(api: Api) {
  if (!await allowed()) return false
  await Notifications.setNotificationChannelAsync('default', { name: 'Expenses and payments', importance: Notifications.AndroidImportance.HIGH })
  await api('/me/phone', 'POST', { push_token: (await Notifications.getDevicePushTokenAsync()).data }); return true
}
export async function ask(api: Api) {
  const p = await Notifications.getPermissionsAsync()
  if (!p.granted && !p.canAskAgain) { Linking.openSettings(); return false }
  return (p.granted || (await Notifications.requestPermissionsAsync()).granted) && register(api)
}
// runs "go" with the page a tapped notification is about, also when the tap started the app
export function useTaps(go: (path: string) => void) {
  useEffect(() => {
    if (!PUSH) return
    const open = (r: Notifications.NotificationResponse | null) => { const d: any = r?.notification.request.content.data, p = d?.open; if (typeof p === 'string') { go(p); Notifications.clearLastNotificationResponse() } }
    open(Notifications.getLastNotificationResponse()); const s = Notifications.addNotificationResponseReceivedListener(open); return () => s.remove()
  }, [go])
}
// asked once, and only after there is someone to hear from
export function AskPush() {
  const { api, toast } = useApp(), [open, setOpen] = useState(false)
  useEffect(() => { if (PUSH) (async () => { if (!await AsyncStorage.getItem('asked-push') && !await allowed()) setOpen(true) })().catch(() => {}) }, [])
  const done = () => { AsyncStorage.setItem('asked-push', '1'); setOpen(false) }
  return <Sheet open={open} onClose={done} icon="bell" title="Know when a friend adds you?" text="We tell you about new expenses, changes and payments. No marketing."><View style={{ gap: 6 }}><Button label="Turn on notifications" onPress={() => { done(); ask(api).then(ok => ok && toast('Notifications are on')).catch(() => {}) }} /><Button kind="text" label="Not now" onPress={done} /></View></Sheet>
}
