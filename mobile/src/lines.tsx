// expenses and payments in one list, grouped by month: the group page, the friend page and search all use it
import { useEffect, useState } from 'react'
import { View } from 'react-native'
import { useNavigation } from '@react-navigation/native'
import { brief, dayShort, first, list, money, monthName } from './logic'
import { Button, Card, H, Lent, Row, Say, T, Tile, cat, useAction, useApp } from './ui'
import { Line, way } from './types'

export function Lines({ rows, title, path }: { rows: Line[]; title?: string; path?: string }) {
  const { api, me } = useApp(), nav = useNavigation<any>(), more = useAction(), [extra, setExtra] = useState<Line[]>([]), [end, setEnd] = useState(false)
  useEffect(() => { setExtra([]); setEnd(false) }, [rows])
  const all = [...rows, ...extra], months = [...new Set(all.map(r => r.day.slice(0, 7)))]
  const you = (id: number, n: string) => id === me.id ? 'you' : first(n)
  const load = () => more.run(async () => { const r = await api(`${path}${path!.includes('?') ? '&' : '?'}skip=${all.length}`), next: Line[] = Array.isArray(r) ? r : r.rows; setExtra([...extra, ...next]); setEnd(next.length < 50) })
  return <>
    {title ? <T w="bold" size={17} style={{ marginTop: 6 }}>{title}</T> : null}
    {months.map(m => { const l = all.filter(r => r.day.startsWith(m)); return <View key={m} style={{ gap: 12 }}><H>{monthName(m)}</H><Card>{l.map((r, i) => r.type === 'expense'
      ? <Row key={'e' + r.id} last={i === l.length - 1} start={<Tile n={cat(r.category!)} />} title={r.description!} sub={`${dayShort(r.day)}, ${list(r.payers.map(p => you(p.id, p.name)))} paid ${brief(r.amount, r.currency)}${r.repeats ? ', repeats' : ''}`} end={<Lent net={r.net} currency={r.currency} />} onPress={() => nav.navigate('Expense', { id: r.id })} />
      : <Row key={'p' + r.id} last={i === l.length - 1} start={<Tile n="cash" />} title={`${r.payers[0].id === me.id ? 'You' : first(r.payers[0].name)} paid ${you(r.to_id!, r.to_name!)}`} sub={`${dayShort(r.day)}, ${way(r.method)}${r.status === 'waiting' ? r.to_id === me.id ? '. Did it arrive?' : `. ${first(r.to_name!)} to confirm` : r.status === 'refused' ? '. Not received' : ''}`} end={<T w="bold" tone={r.status === 'refused' ? 'mute' : undefined} style={r.status === 'refused' ? { textDecorationLine: 'line-through' } : undefined}>{money(r.amount, r.currency)}</T>} onPress={() => nav.navigate('Payment', { id: r.id })} />)}</Card></View> })}
    <Say kind="bad" text={more.error} />
    {path && !end && all.length >= 50 && <Button kind="alt" label="Show older" busy={more.busy} onPress={load} />}
  </>
}
