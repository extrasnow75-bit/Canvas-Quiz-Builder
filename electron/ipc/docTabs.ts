/**
 * Which tabs of a Doc step 1 reads. A Doc can hold one quiz per tab, and the person ticks the tabs
 * to upload together. The app's own "Reformatted questions" tab repeats the quizzes of the tab it
 * was made from, so a tab and its Reformatted questions tab are never both ticked: that would
 * upload the same quizzes twice.
 */
import type { TabInfo } from './docLines'
import { GEMINI_TAB_TITLE, TAB_BASE_TITLE } from './docsWrite'

/** The app's own tabs, as titled now and by earlier versions ("Reformatted questions 2", "Revised by Gemini"). */
export const APP_TAB_TITLE = new RegExp(`^(?:${TAB_BASE_TITLE}(?: \\d+)?|${GEMINI_TAB_TITLE})$`, 'i')

export const isAppTab = (t: { title: string }) => APP_TAB_TITLE.test(t.title.trim())

/**
 * The original tab an app tab was made from, or null for an original tab, or an app tab the app
 * cannot place. Since version 0.4 the app puts its tab inside the tab it came from. Before that it
 * was a tab of its own at the top level, which belongs to the Doc's only original tab, if it has one.
 */
export function originalOf(tabs: TabInfo[], tab: TabInfo): string | null {
  if (!isAppTab(tab)) return null
  const parent = tab.parentId ? tabs.find((t) => t.id === tab.parentId) : undefined
  if (parent && !isAppTab(parent)) return parent.id
  if (parent) return null
  // Top-level originals only: a sub-tab inside the original (an answer key, say) does not count.
  const originals = tabs.filter((t) => !isAppTab(t) && !t.parentId)
  return originals.length === 1 ? originals[0].id : null
}

/** A tab and the app tabs made from it: at most one of them is ticked. */
export function familyOf(tabs: TabInfo[], id: string): string {
  const tab = tabs.find((t) => t.id === id)
  return (tab && originalOf(tabs, tab)) ?? id
}

/**
 * The ticked tabs, cleaned up: only tabs the Doc has, each once, at most one per family (the one
 * ticked last wins), in the Doc's order.
 */
export function normalizeTabs(tabs: TabInfo[], ids: string[]): string[] {
  const byFamily = new Map<string, string>()
  for (const id of ids) if (tabs.some((t) => t.id === id)) byFamily.set(familyOf(tabs, id), id)
  const keep = new Set(byFamily.values())
  return tabs.filter((t) => keep.has(t.id)).map((t) => t.id)
}

/**
 * The tabs ticked when the person has not chosen: every tab with questions, with the newest app
 * tab in place of the original it was made from (the fixed questions, not the unfixed ones). App
 * tabs the app cannot place are left out, since their quizzes are probably in an original too.
 * With no questions anywhere, the first tab, so the person sees why.
 */
export function defaultTabs(
  tabs: TabInfo[],
  questionsIn: (id: string) => number,
  newest: (candidates: TabInfo[]) => { id: string } | null,
): string[] {
  const out: string[] = []
  for (const t of tabs) {
    if (isAppTab(t)) continue
    const apps = tabs.filter((a) => isAppTab(a) && originalOf(tabs, a) === t.id && questionsIn(a.id) > 0)
    const best = apps.length ? newest(apps) : null
    if (best) out.push(best.id)
    else if (questionsIn(t.id) > 0) out.push(t.id)
  }
  if (out.length === 0 && tabs[0]) out.push(tabs[0].id)
  return normalizeTabs(tabs, out)
}
