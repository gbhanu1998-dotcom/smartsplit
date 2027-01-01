// the expense being typed: shared by the amount, details, split and payer pages until it is saved
import { createContext, ReactNode, useContext, useMemo, useState } from 'react'
import { guess, minor, shares, sum, today, uuid } from './logic'
import type { Draft, Expense, GroupLite } from './types'
import { useApp } from './ui'

const blank = (me: number, currency: string): Draft => ({ request_id: uuid(), group: null, people: [], expr: '', what: '', mine: '', currency, payer: me, payers: null, split: 'equal', on: [], values: {}, items: [], day: today(), note: '', photo: null, repeat: '' })
type Api = { d: Draft; set: (p: Partial<Draft>) => void; start: (p?: Partial<Draft>) => void; inGroup: (g: Pick<GroupLite, 'id' | 'name' | 'currency' | 'usual_split' | 'members'>, fresh?: boolean) => void; withFriends: (p: { id: number; name: string }[]) => void; edit: (e: Expense, members: { id: number; name: string }[]) => void }
const Ctx = createContext<Api>(null as any)
export const useDraft = () => useContext(Ctx)
export function DraftProvider({ children }: { children: ReactNode }) {
  const { me } = useApp(), [d, setD] = useState(() => blank(me.id, me.currency)), I = { id: me.id, name: me.name }
  const people = (p: { id: number; name: string }[]) => [I, ...p.filter(x => x.id !== me.id).map(({ id, name }) => ({ id, name }))]
  const withPeople = (p: { id: number; name: string }[]): Partial<Draft> => ({ people: people(p), on: people(p).map(x => x.id), payer: me.id, payers: null, split: 'equal', values: {}, items: [] })
  const groupPart = (g: any): Partial<Draft> => { const m = g.members.filter((x: any) => !x.left); return { ...withPeople(m), group: { id: g.id, name: g.name }, currency: g.currency, split: g.usual_split, values: g.usual_split === 'equal' ? {} : Object.fromEntries(m.map((x: any) => [x.id, String(x.weight ?? 0)])) } }
  const v: Api = {
    d, set: p => setD(o => ({ ...o, ...p })),
    start: (p = {}) => setD({ ...blank(me.id, me.currency), ...(p.people ? withPeople(p.people) : {}), ...Object.fromEntries(Object.entries(p).filter(([k]) => k !== 'people')) }),
    inGroup: (g, fresh) => setD(o => ({ ...(fresh ? blank(me.id, me.currency) : o), ...groupPart(g) })),
    withFriends: p => setD(o => ({ ...o, ...withPeople(p), group: null })),
    edit: (e, members) => { const paid = e.people.filter(p => p.paid), all = people([...members, ...e.people.map(p => ({ id: p.user_id, name: p.name }))].filter((p, i, a) => a.findIndex(x => x.id === p.id) === i))
      // someone else's expense between friends may not include me
      setD({ ...blank(me.id, me.currency), id: e.id, version: e.version, group: e.group_id ? { id: e.group_id, name: e.group_name! } : null, people: all, expr: String(e.amount / 100), what: e.description, mine: e.category, currency: e.currency, day: e.spent_on, payer: paid[0].user_id,
        payers: paid.length > 1 ? Object.fromEntries(paid.map(p => [p.user_id, String(p.paid / 100)])) : null, split: e.split, on: e.people.filter(p => p.share).map(p => p.user_id),
        values: Object.fromEntries(e.people.map(p => [p.user_id, e.split === 'exact' ? String(p.share / 100) : String(p.typed ?? 0)])), items: (e.items || []).map(i => ({ name: i.name, amount: String(i.amount / 100), who: i.user_ids })) }) },
  }
  return <Ctx.Provider value={v}>{children}</Ctx.Provider>
}
// everything the pages need to know about the draft, worked out in one place
export function useTotals() {
  const { d } = useDraft()
  return useMemo(() => {
    const total = sum(d.expr), category = d.mine || guess(d.what), s = shares(total, d.split, d.people, d.on, d.values, d.items, d.currency)
    const paid = d.payers ? Object.values(d.payers).reduce((a, v) => a + minor(v), 0) : total
    return { total, category, ...s, missing: total - paid }
  }, [d])
}
