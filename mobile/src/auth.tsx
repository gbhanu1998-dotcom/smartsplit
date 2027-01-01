import { useEffect, useRef, useState } from 'react'
import { ScrollView, TextInput, View, KeyboardAvoidingView, Pressable } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Svg, { Path } from 'react-native-svg'
import { openAuthSessionAsync } from 'expo-web-browser'
import { Button, Cover, Field, Icon, Link, Logo, Ribbon, Round, Say, T, useAction, useApp, User } from './ui'

type Done = (token: string, user: User) => Promise<void>
const Hero = () => <Svg width="100%" height="100%" viewBox="0 0 390 420" preserveAspectRatio="xMidYMin slice" fill="none"><Path d="M420 20C300 -20 190 10 200 90S360 190 380 270S470 330 420 380" stroke="#59b2ff" strokeWidth={58} /><Path d="M-30 210C60 170 140 200 190 280S300 370 430 330" stroke="#27d9a7" strokeWidth={54} /></Svg>

export function Login({ onDone, notice }: { onDone: Done; notice: string }) {
  const { api, c } = useApp(), i = useSafeAreaInsets(), a = useAction()
  const [email, setEmail] = useState(''), [step, setStep] = useState<'email' | 'code' | 'name'>('email'), [fresh, setFresh] = useState<{ token: string; user: User } | null>(null)
  // the button shows by itself once the server has Google's ID
  const [google, setGoogle] = useState(false)
  useEffect(() => { api('/health').then(h => setGoogle(!!h.google)).catch(() => {}) }, [api])
  const withGoogle = () => a.run(async () => {
    const s = await api('/login/google/start', 'POST'), back = await openAuthSessionAsync(s.url, 'smartsplit://google'), token = back.type === 'success' && /[?&]token=([^&]+)/.exec(back.url)?.[1]
    if (!token) throw new Error('Google sign-in was not finished. Try again, or use your email.')
    const u = await api('/login/google', 'POST', { credential: decodeURIComponent(token), secret: s.secret }); await onDone(u.token, u.user)
  })
  const send = () => a.run(async () => { await api('/login/code', 'POST', { email }); setStep('code') })
  if (step === 'name' && fresh) return <Name onDone={onDone} s={fresh} />
  if (step === 'code') return <Code email={email.trim()} back={() => { a.setError(''); setStep('email') }} onDone={async r => { if (r.fresh) { setFresh(r); setStep('name') } else await onDone(r.token, r.user) }} />
  const typed = a.error.includes('email does not') || a.error.startsWith('Enter')
  return <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: c.head }}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, justifyContent: 'flex-end' }}>
      <View style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 420 }} pointerEvents="none"><Hero /></View>
      <View style={{ paddingTop: i.top + 56, paddingHorizontal: 24, paddingBottom: 190, flex: 1 }}><Logo /></View>
      <View style={{ backgroundColor: c.sheet, borderTopLeftRadius: 30, borderTopRightRadius: 30, padding: 24, paddingTop: 30, paddingBottom: i.bottom + 28, gap: 14 }}>
        <T w="bold" size={34}>Spend together.{'\n'}Settle smarter.</T>
        {!typed && (a.error || notice) ? <Say kind={a.error ? 'bad' : 'warn'} icon={a.error ? undefined : 'lock'} text={a.error || notice} /> : <T tone="mute">Split trips, rent and dinners with friends. No ads, no daily limit.</T>}
        {google && <><Pressable accessibilityRole="button" disabled={a.busy} onPress={withGoogle} style={({ pressed }) => ({ height: 54, borderRadius: 16, borderWidth: 1.5, borderColor: c.field, backgroundColor: c.card, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, opacity: pressed || a.busy ? 0.6 : 1 })}><View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: c.tint, alignItems: 'center', justifyContent: 'center' }}><T w="bold" size={14} tone="link">G</T></View><T w="semi">Continue with Google</T></Pressable>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}><View style={{ flex: 1, height: 1, backgroundColor: c.line }} /><T size={14} tone="mute">or use your email</T><View style={{ flex: 1, height: 1, backgroundColor: c.line }} /></View></>}
        <Field label="Email" value={email} onChangeText={v => { setEmail(v); if (a.error) a.setError('') }} error={typed ? a.error + (a.error.includes('does not') ? '. Check for a typo.' : '') : ''} placeholder="you@gmail.com" autoCapitalize="none" autoCorrect={false} autoComplete="email" keyboardType="email-address" returnKeyType="go" onSubmitEditing={send} />
        <Button label={a.busy ? 'One moment' : a.error && !typed ? 'Try again' : 'Continue'} busy={a.busy} onPress={send} />
        <T size={14} tone="mute" center>New here? The same button creates your account.</T>
      </View>
    </ScrollView>
  </KeyboardAvoidingView>
}

function Code({ email, back, onDone }: { email: string; back: () => void; onDone: (r: any) => Promise<void> }) {
  const { api, c } = useApp(), a = useAction(), again = useAction(), [code, setCode] = useState(''), [left, setLeft] = useState(60), box = useRef<any>(null)
  useEffect(() => { if (!left) return; const t = setTimeout(() => setLeft(left - 1), 1000); return () => clearTimeout(t) }, [left])
  const check = (v = code) => a.run(async () => { try { await onDone(await api('/login/verify', 'POST', { email, code: v })) } catch (e) { setCode(''); throw e } })
  const type = (v: string) => { const d = v.replace(/\D/g, '').slice(0, 6); setCode(d); a.setError(''); if (d.length === 6) check(d) }
  const resend = () => again.run(async () => { await api('/login/code', 'POST', { email }); setLeft(60); setCode(''); a.setError(''); box.current?.focus() })
  const dead = a.error.includes('new one')
  return <Cover color={c.head} height={230} art={<Ribbon />} top={<View style={{ gap: 30, alignItems: 'flex-start' }}><Round n="back" label="Back" white onPress={back} /><View style={{ width: 76, height: 76, borderRadius: 24, backgroundColor: '#ffffff', alignItems: 'center', justifyContent: 'center' }}><Icon n="mail" s={36} color="#0b3f9f" /></View></View>}>
    <T w="bold" size={28}>Check your email</T>
    <View><T tone="mute">We sent a 6 digit code to <T w="semi">{email}</T></T><View style={{ alignSelf: 'flex-start', marginTop: 4 }}><Link label="Change email" onPress={back} /></View></View>
    <Pressable accessible={false} onPress={() => box.current?.focus()}>
      <View style={{ flexDirection: 'row', gap: 8 }}>{[0, 1, 2, 3, 4, 5].map(k => <View key={k} style={{ flex: 1, height: 62, borderRadius: 16, borderWidth: 2, borderColor: a.error ? c.bad : k === code.length ? c.act : c.field, backgroundColor: c.card, alignItems: 'center', justifyContent: 'center' }}><T w="bold" size={26} style={{ letterSpacing: 0 }}>{code[k] || ''}</T></View>)}</View>
      <TextInput ref={box} accessibilityLabel="6 digit code" value={code} onChangeText={type} inputMode="numeric" autoComplete="one-time-code" textContentType="oneTimeCode" autoFocus caretHidden style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 62, opacity: 0.02, color: 'transparent' }} />
    </Pressable>
    {a.error ? <View accessibilityRole="alert"><T w="semi" size={14} tone="bad">{a.error}</T></View> : null}
    <Say kind="bad" text={again.error} />
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 44 }}><T size={14} tone="mute">Nothing yet? Check spam.</T>{left ? <T w="semi" size={14}>New code in 0:{String(left).padStart(2, '0')}</T> : !dead && <Link label="Send a new code" onPress={resend} />}</View>
    {dead && !left ? <Button label="Send a new code" busy={again.busy} onPress={resend} /> : <Button label="Log in" busy={a.busy} onPress={() => code.length === 6 ? check() : a.setError('Enter all 6 digits')} />}
  </Cover>
}

function Name({ onDone, s }: { onDone: Done; s: { token: string; user: User } }) {
  const { base, c } = useApp(), a = useAction(), [name, setName] = useState(''), [bad, setBad] = useState('')
  const save = () => { if (!name.trim()) return setBad('Enter your name so friends know it is you.'); a.run(async () => {
    const { client } = await import('./api'); await onDone(s.token, await client(base, () => s.token, () => {})('/me', 'PATCH', { name })) }) }
  return <Cover color={c.head} height={230} art={<Ribbon />} top={<View style={{ paddingTop: 74 }}><View style={{ width: 84, height: 84, borderRadius: 42, borderWidth: 3, borderColor: '#ffffff', backgroundColor: '#1d4ed8', alignItems: 'center', justifyContent: 'center' }}><T w="bold" size={34} tone="white">{(name.trim()[0] || '?').toUpperCase()}</T></View></View>}>
    <T w="bold" size={28}>What should friends call you?</T><T tone="mute">This is the name on every expense you share.</T>
    <Field label="Your name" value={name} onChangeText={v => { setName(v); setBad('') }} error={bad} autoFocus autoComplete="name" maxLength={60} returnKeyType="go" onSubmitEditing={save} />
    <Say kind="bad" text={a.error} /><Button label="Start splitting" busy={a.busy} onPress={save} />
  </Cover>
}
