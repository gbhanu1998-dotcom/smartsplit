import { createContext, useCallback, useContext, useState, ReactNode } from 'react'
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, TextInputProps, View } from 'react-native'
import { useFocusEffect } from '@react-navigation/native'
import type { Api } from './api'

export const light = { bg: '#f5f7fb', paper: '#ffffff', ink: '#0b1f44', mute: '#52607a', line: '#e3e8f1', field: '#d0d8e6', cobalt: '#2563eb', link: '#1d4ed8', tint: '#e6eefe', got: '#047857', due: '#bf3522', head: '#0b1f44' }
export const dark: typeof light = { bg: '#071230', paper: '#0f1d3d', ink: '#eef2fa', mute: '#a3aec4', line: '#22335c', field: '#34487a', cobalt: '#2563eb', link: '#60a5fa', tint: '#1a2d58', got: '#34d399', due: '#ff907c', head: '#0b1f44' }
export const font = { regular: 'Inter_400Regular', semi: 'Inter_600SemiBold', bold: 'Inter_700Bold' }

export type User = { id: number; name: string; email: string; currency: string }
export const App = createContext<{ api: Api; me: User; c: typeof light; isDark: boolean; setDark: (v: boolean) => void; signOut: () => void }>(null as any)
export const useApp = () => useContext(App)

// loads again each time the screen comes back into view
export function useLoad<T>(load: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T>(), [error, setError] = useState(''), [n, setN] = useState(0)
  useFocusEffect(useCallback(() => {
    let live = true
    load().then(d => { if (live) { setData(d); setError('') } }, e => { if (live) setError(e.message) })
    return () => { live = false }
  }, [n, ...deps]))
  return { data, error, retry: () => setN(n + 1) }
}

export function T({ children, style, w = 'regular', mute, size = 16 }: { children: ReactNode; style?: any; w?: keyof typeof font; mute?: boolean; size?: number }) {
  const { c } = useApp()
  return <Text style={[{ color: mute ? c.mute : c.ink, fontFamily: font[w], fontSize: size }, style]}>{children}</Text>
}
export const Screen = ({ children }: { children: ReactNode }) => {
  const { c } = useApp()
  return <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">{children}</ScrollView>
}
export const Card = ({ children }: { children: ReactNode }) => {
  const { c } = useApp()
  return <View style={{ backgroundColor: c.paper, borderRadius: 16, paddingHorizontal: 16, paddingVertical: 8 }}>{children}</View>
}
export function Button({ label, onPress, alt, busy }: { label: string; onPress: () => void; alt?: boolean; busy?: boolean }) {
  const { c } = useApp()
  return <Pressable accessibilityRole="button" disabled={busy} onPress={onPress}
    style={({ pressed }) => ({ minHeight: 52, borderRadius: 14, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18,
      borderColor: alt ? c.field : c.cobalt, backgroundColor: alt ? c.paper : c.cobalt, opacity: busy ? 0.6 : 1, transform: [{ scale: pressed ? 0.97 : 1 }] })}>
    {busy ? <ActivityIndicator color={alt ? c.link : '#fff'} /> : <T w="semi" style={{ color: alt ? c.link : '#fff' }}>{label}</T>}
  </Pressable>
}
export function Field({ label, ...p }: { label: string } & TextInputProps) {
  const { c } = useApp()
  return <View style={{ gap: 6 }}>
    <T w="semi" size={14} mute>{label}</T>
    <TextInput accessibilityLabel={label} placeholderTextColor={c.mute} {...p}
      style={{ minHeight: 52, borderWidth: 1.5, borderColor: c.field, borderRadius: 14, paddingHorizontal: 14, backgroundColor: c.paper, color: c.ink, fontFamily: font.regular, fontSize: 16 }} />
  </View>
}
export function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  const { c } = useApp()
  return <Pressable accessibilityRole="button" accessibilityState={{ selected: on }} onPress={onPress}
    style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 22, borderWidth: 1.5, borderColor: on ? c.cobalt : c.field, backgroundColor: on ? c.cobalt : c.paper }}>
    <T size={14} style={on && { color: '#fff' }}>{label}</T>
  </Pressable>
}
export function Problem({ text, retry }: { text: string; retry?: () => void }) {
  const { c } = useApp()
  return text ? <View style={{ gap: 8 }}><T size={14} style={{ color: c.due }}>{text}</T>{retry && <Button alt label="Try again" onPress={retry} />}</View> : null
}
// one place for "disable the button, show the error"
export function useAction() {
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true); setError('')
    try { await fn() } catch (e: any) { setError(e.message) } finally { setBusy(false) }
  }
  return { busy, error, run }
}
