import { describe, expect, it } from 'vitest'
import { tabRowsOf, tickAll, toggleTab } from './TabPicker'
import type { DocTab } from '../types'

const t = (id: string, title: string, o: Partial<DocTab> = {}): DocTab =>
  ({ id, title, depth: 0, app: false, original: null, quizzes: 1, questions: 4, problems: 0, ...o })

const tabs = [
  t('a', 'Quiz 1'),
  t('b', 'Quiz 2'),
  t('a1', 'Reformatted questions', { app: true, original: 'a', depth: 1 }),
  t('c', 'Notes', { quizzes: 0, questions: 0 }),
]

describe('tab tick list', () => {
  it('lists an app tab under the tab it was made from', () => {
    expect(tabRowsOf(tabs).map((r) => `${r.child ? '>' : ''}${r.tab.id}`)).toEqual(['a', '>a1', 'b', 'c'])
  })

  it('ticking one of a pair unticks the other', () => {
    expect(toggleTab(tabs, ['a', 'b'], 'a1', true)).toEqual(['b', 'a1'])
    expect(toggleTab(tabs, ['a1'], 'a', true)).toEqual(['a'])
    expect(toggleTab(tabs, ['a', 'b'], 'b', false)).toEqual(['a'])
  })

  it('Tick all ticks each tab with questions once, keeping the choice already made', () => {
    expect(tickAll(tabs, ['a'])).toEqual(['a', 'b'])
    expect(tickAll(tabs, ['b'])).toEqual(['a1', 'b'])
  })
})
