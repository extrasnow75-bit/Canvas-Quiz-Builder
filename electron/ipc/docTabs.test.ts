import { describe, expect, it } from 'vitest'
import { defaultTabs, familyOf, isAppTab, normalizeTabs, originalOf } from './docTabs'
import type { TabInfo } from './docLines'

const tab = (id: string, title: string, parentId?: string): TabInfo => ({ id, title, depth: parentId ? 1 : 0, parentId })

describe('Doc tabs', () => {
  const tabs = [
    tab('a', 'Quiz 1'),
    tab('a1', 'Reformatted questions', 'a'),
    tab('a2', 'Reformatted questions 2', 'a'),
    tab('b', 'Quiz 2'),
    tab('c', 'Notes'),
  ]
  const counts: Record<string, number> = { a: 5, a1: 5, a2: 5, b: 3, c: 0 }
  const q = (id: string) => counts[id] ?? 0
  const last = (c: TabInfo[]) => c[c.length - 1] ?? null

  it('knows the app’s own tabs, old names included', () => {
    expect(isAppTab({ title: 'Reformatted questions' })).toBe(true)
    expect(isAppTab({ title: 'Reformatted questions 3' })).toBe(true)
    expect(isAppTab({ title: 'Revised by Gemini' })).toBe(true)
    expect(isAppTab({ title: 'Quiz 1' })).toBe(false)
  })

  it('places an app tab under the tab it is inside', () => {
    expect(originalOf(tabs, tabs[1])).toBe('a')
    expect(originalOf(tabs, tabs[0])).toBeNull()
    expect(familyOf(tabs, 'a2')).toBe('a')
    expect(familyOf(tabs, 'b')).toBe('b')
  })

  it('places an old top-level app tab only when the Doc has one original tab', () => {
    const one = [tab('x', 'Questions'), tab('r', 'Reformatted questions')]
    expect(originalOf(one, one[1])).toBe('x')
    const two = [tab('x', 'Q1'), tab('y', 'Q2'), tab('r', 'Reformatted questions')]
    expect(originalOf(two, two[2])).toBeNull()
    // A sub-tab inside the original (an answer key) does not make it a second original.
    const nested = [tab('x', 'Questions'), tab('k', 'Answer key', 'x'), tab('r', 'Reformatted questions')]
    expect(originalOf(nested, nested[2])).toBe('x')
  })

  it('keeps one tab per family, the one ticked last, in the Doc’s order', () => {
    expect(normalizeTabs(tabs, ['b', 'a', 'a2'])).toEqual(['a2', 'b'])
    expect(normalizeTabs(tabs, ['a2', 'a'])).toEqual(['a'])
    expect(normalizeTabs(tabs, ['gone', 'b', 'b'])).toEqual(['b'])
  })

  it('ticks every tab with questions by default, the newest app tab in place of its original', () => {
    expect(defaultTabs(tabs, q, last)).toEqual(['a2', 'b'])
  })

  it('leaves out an app tab it cannot place', () => {
    const t = [tab('x', 'Q1'), tab('y', 'Q2'), tab('r', 'Reformatted questions')]
    expect(defaultTabs(t, () => 2, last)).toEqual(['x', 'y'])
  })

  it('ticks the first tab when no tab has questions', () => {
    expect(defaultTabs(tabs, () => 0, last)).toEqual(['a'])
  })
})
