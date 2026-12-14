import { useEffect, useId, useState } from 'react'
import { Loader2 } from 'lucide-react'
import type { DocTab } from '../types'

/**
 * Which Doc tabs to read, as a tick list. A Reformatted questions tab is listed under the tab it was
 * made from, and only one of that pair (or set) can be ticked, so the same quiz is never uploaded twice.
 * At least one tab stays ticked.
 */

/** The group a tab belongs to: an original tab and the Reformatted questions tabs made from it. */
export const familyKey = (t: DocTab) => (t.app ? (t.original ?? t.id) : t.id)

/** The tabs in the order they are listed: each original, then the app tabs made from it. */
export function tabRowsOf(tabs: DocTab[]): Array<{ tab: DocTab; child: boolean }> {
  const rows: Array<{ tab: DocTab; child: boolean }> = []
  const placed = new Set<string>()
  for (const t of tabs) {
    if (t.app && t.original && tabs.some((x) => x.id === t.original)) continue
    rows.push({ tab: t, child: false })
    placed.add(t.id)
    for (const c of tabs) {
      if (c.app && c.original === t.id && !placed.has(c.id)) {
        rows.push({ tab: c, child: true })
        placed.add(c.id)
      }
    }
  }
  return rows
}

/** Ticks or unticks one tab: ticking it unticks the rest of its group. */
export function toggleTab(tabs: DocTab[], ticked: string[], id: string, on: boolean): string[] {
  const tab = tabs.find((t) => t.id === id)
  if (!tab) return ticked
  if (!on) return ticked.filter((x) => x !== id)
  const fam = familyKey(tab)
  const kept = ticked.filter((x) => {
    const t = tabs.find((y) => y.id === x)
    return !t || familyKey(t) !== fam
  })
  return [...kept, id]
}

/** Every group with questions ticked once: the tab already ticked, else the newest app tab (as the app ticks by default), else the original. */
export function tickAll(tabs: DocTab[], ticked: string[]): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  for (const { tab } of tabRowsOf(tabs)) {
    const fam = familyKey(tab)
    if (seen.has(fam)) continue
    seen.add(fam)
    const members = tabs.filter((t) => familyKey(t) === fam && t.questions > 0)
    if (members.length === 0) continue
    const already = members.find((t) => ticked.includes(t.id))
    const apps = members.filter((t) => t.app)
    out.push((already ?? apps.find((t) => t.newest) ?? apps[apps.length - 1] ?? members[0]).id)
  }
  return out
}

/** How a tab is read out: a Reformatted questions tab says which tab it was made from. */
function nameOf(tabs: DocTab[], t: DocTab): string {
  const from = t.app && t.original ? tabs.find((x) => x.id === t.original)?.title : null
  return from ? `${t.title}, made from ${from}` : t.title
}

export function TabPicker({ tabs, ticked, locked, reading, onChange }: {
  tabs: DocTab[]
  ticked: string[]
  /** Something else is running (fixing, uploading): the ticks wait. */
  locked: boolean
  /** The Doc is being read for the last change of ticks. */
  reading: boolean
  onChange: (ids: string[]) => void
}) {
  const id = useId()
  // The ticks change as soon as they are clicked; the Doc is read again behind them.
  const [pending, setPending] = useState<string[] | null>(null)
  const [said, setSaid] = useState('')
  const [onlyOne, setOnlyOne] = useState(false)
  useEffect(() => {
    if (!reading) setPending(null)
  }, [reading, ticked.join(',')])
  const shown = pending ?? ticked
  const rows = tabRowsOf(tabs)
  const all = tickAll(tabs, shown)
  const allTicked = all.length > 0 && all.every((t) => shown.includes(t)) && shown.length === all.length
  const set = (ids: string[], message: string) => {
    if (locked || ids.length === 0) return
    setPending(ids)
    setOnlyOne(false)
    setSaid(message)
    onChange(ids)
  }
  const toggle = (tab: DocTab, on: boolean) => {
    if (locked) return
    if (!on && shown.length === 1 && shown[0] === tab.id) {
      setOnlyOne(true)
      setSaid('At least one tab stays ticked.')
      return
    }
    const next = toggleTab(tabs, shown, tab.id, on)
    const dropped = shown.filter((x) => !next.includes(x) && x !== tab.id).map((x) => tabs.find((t) => t.id === x)).filter((t): t is DocTab => !!t)
    const message = on
      ? `Ticked ${nameOf(tabs, tab)}.${dropped.length ? ` Unticked ${dropped.map((t) => nameOf(tabs, t)).join(' and ')}, so its quizzes are not uploaded twice.` : ''}`
      : `Unticked ${nameOf(tabs, tab)}.`
    set(next, message)
  }
  return (
    <fieldset className="m-0 p-0 border-0 min-w-0 w-full" aria-describedby={`${id}-hint`}>
      <legend className="p-0 text-[13px] font-bold text-gray-800">
        Tabs
        {reading && (
          <span className="ml-2 inline-flex items-center gap-1 text-[12px] font-normal text-gray-700">
            <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" /> Reading the Doc…
          </span>
        )}
      </legend>
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1 mt-0.5">
        <p id={`${id}-hint`} className="m-0 flex-1 min-w-[14rem] text-[12px] text-gray-600">
          The quizzes in every ticked tab are listed in step 2 and upload together. A Reformatted questions tab is listed under the tab it was made from; tick one or the other. At least one tab stays ticked.
        </p>
        {all.length > 1 && (
          <button type="button" aria-disabled={locked || allTicked || undefined}
            onClick={() => { if (!allTicked) set(all, `Ticked every tab with questions (${all.length}).`) }}
            className="text-[12.5px] font-bold text-brand underline aria-disabled:no-underline aria-disabled:text-gray-500 aria-disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-brand rounded">
            Tick every tab with questions ({all.length})
          </button>
        )}
      </div>
      <p role="status" className="sr-only">{said}</p>
      {onlyOne && <p className="m-0 mt-1 text-[12px] font-bold text-amber-800">At least one tab stays ticked. Tick another tab first.</p>}
      <ul className={`list-none m-0 mt-1.5 p-0 border border-gray-200 rounded-lg divide-y divide-gray-100 max-h-56 overflow-y-auto ${locked ? 'opacity-60' : ''}`}>
        {rows.map(({ tab, child }) => {
          const on = shown.includes(tab.id)
          const counts = tab.tooLong
            ? 'Too long for the app to read'
            : tab.questions > 0
              ? `${tab.quizzes} ${tab.quizzes === 1 ? 'quiz' : 'quizzes'} · ${tab.questions} ${tab.questions === 1 ? 'question' : 'questions'}`
              : 'No questions found'
          const from = child ? tabs.find((t) => t.id === tab.original)?.title : null
          const indent = child ? 2 + tab.depth : tab.depth
          return (
            <li key={tab.id} style={{ paddingLeft: `${0.625 + indent * 0.9}rem` }} className={`flex items-center gap-2 pr-2.5 py-1.5 ${on ? 'bg-brand/5' : ''}`}>
              <input id={`${id}-${tab.id}`} type="checkbox" checked={on} aria-disabled={locked || undefined}
                onChange={(e) => toggle(tab, e.target.checked)}
                className="w-4 h-4 accent-brand flex-shrink-0 aria-disabled:cursor-not-allowed" />
              <label htmlFor={`${id}-${tab.id}`} className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0 text-[13px] cursor-pointer">
                {child && <span aria-hidden="true" className="text-gray-400">↳</span>}
                <span className={`${on ? 'font-bold' : ''} text-gray-900 break-words`}>{tab.title}</span>
                {from && <span className="sr-only">, made from {from}</span>}
                {tab.app && <span className="text-[10px] font-black tracking-wide px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-900">REFORMATTED</span>}
                <span className={`text-[12px] ${tab.questions > 0 && !tab.tooLong ? 'text-gray-600' : 'text-gray-500 italic'}`}>{counts}</span>
                {tab.problems > 0 && <span className="text-[12px] text-amber-800">· {tab.problems} to fix</span>}
              </label>
            </li>
          )
        })}
      </ul>
    </fieldset>
  )
}
