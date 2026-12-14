import { describe, expect, it } from 'vitest'
import type { DocLine } from './quizModel'
import { parseQuiz, engineIssues } from './quizFormat'
import { classicQuestionBody, newQuizItemBody } from './quizPayloads'
import { fillTabRequests } from './docsWrite'
import { docToLines, type DocsDocument } from './docLines'
import { MARK, carryMarks, cleanMarked, inlineHtml, richHtml } from './richText'

const B = MARK.bold
const I = MARK.italic
const U = MARK.underline

/** A line whose parts are [text, mark]. */
function line(...parts: Array<[string, number] | string>): DocLine {
  let text = ''
  const marks: number[] = []
  for (const p of parts) {
    const [t, m] = typeof p === 'string' ? [p, 0] : p
    text += t
    for (let i = 0; i < t.length; i++) marks.push(m)
  }
  // As docLines.ts sets them: the line is bold if all but a choice letter is.
  const count = (bit: number) => [...text].filter((c, i) => c.trim() && marks[i] & bit).length
  const visible = text.replace(/\s/g, '').length
  const all = (bit: number) => count(bit) > 0 && count(bit) >= visible - 3
  return { text, bold: all(B), underlined: all(U), bullet: false, heading: false, ...(marks.some((m) => m) ? { marks } : {}) }
}

describe('cleanMarked', () => {
  it('cleans like the question reader and keeps marks in step', () => {
    const { text, marks } = cleanMarked('  a  b​c\t d  ', [0, 0, B, I, I, I, 0, U, 0, 0, U, 0, 0])
    expect(text).toBe('a bc d')
    expect(marks).toEqual([B, I, I, U, 0, U])
  })
})

describe('HTML', () => {
  it('wraps runs and escapes everything', () => {
    expect(inlineHtml('a <b> & c', [B, 0, 0, 0, 0, 0, 0, I, I])).toBe('<strong>a</strong> &lt;b&gt; &amp; <em>c</em>')
  })
  it('makes superscript and subscript', () => {
    expect(inlineHtml('x2 H2O', [0, MARK.sup, 0, 0, MARK.sub, 0])).toBe('x<sup>2</sup> H<sub>2</sub>O')
  })
  it('nests several marks on one run', () => {
    expect(inlineHtml('hi', [B | I | U, B | I | U])).toBe('<strong><em><u>hi</u></em></strong>')
  })
  it('keeps a paragraph per line', () => {
    expect(richHtml('one\ntwo', [B, B, B, 0, 0, I, 0])).toBe('<p><strong>one</strong></p><p>t<em>w</em>o</p>')
  })
  it('is the same as plain when nothing is marked', () => {
    expect(richHtml(' a <x> \n\n b ', null)).toBe('<p>a &lt;x&gt;</p><p>b</p>')
  })
})

describe('reading formatting with the questions', () => {
  it('finds formatting in the question, choices and feedback', () => {
    const { questions } = parseQuiz([
      line('1) Which is ', ['not', B], ' a ', ['mammal', I], '?'),
      line('*a) A ', ['shark', U]),
      line('b) A whale'),
      line('Feedback for answer a: ', ['Right', B], ', sharks are fish.'),
      line('Correct answer feedback: ', ['Well done', I]),
    ])
    const q = questions[0]
    expect(q.marks?.text).toBeDefined()
    const body = (classicQuestionBody(q, 0) as Record<string, any>).question
    expect(body.question_text).toBe('<p>Which is <strong>not</strong> a <em>mammal</em>?</p>')
    expect(body.answers[0].answer_html).toBe('A <u>shark</u>')
    expect(body.answers[1].answer_html).toBeUndefined()
    expect(body.answers[0].comments_html).toBe('<p><strong>Right</strong>, sharks are fish.</p>')
    expect(body.correct_comments_html).toBe('<p><em>Well done</em></p>')

    const item = newQuizItemBody(q, 0, (() => { let n = 0; return () => `id${++n}` })()).item as Record<string, any>
    expect(item.entry.item_body).toBe('<p>Which is <strong>not</strong> a <em>mammal</em>?</p>')
    expect(item.entry.interaction_data.choices[0].item_body).toBe('<p>A <u>shark</u></p>')
  })

  it('leaves a plain quiz exactly as before', () => {
    const { questions } = parseQuiz(['1) Plain?', '*a) Yes', 'b) No'])
    expect(questions[0].marks).toBeUndefined()
    const body = (classicQuestionBody(questions[0], 0) as Record<string, any>).question
    expect(body.answers[0].answer_html).toBeUndefined()
  })

  it('drops a bold correct answer, the way the answer was marked, and says so', () => {
    const { questions, issues } = parseQuiz([line('1) Capital of France?'), line('*a) ', ['Paris', B]), line('b) Lyon')])
    expect(questions[0].answers[0].correct).toBe(true)
    expect(questions[0].marks?.a0).toBeUndefined()
    expect(issues.some((i) => /doesn’t give the answer away/.test(i.message))).toBe(true)
  })

  it('keeps bold on a correct answer that is starred, when other choices are bold too', () => {
    const { questions, issues } = parseQuiz([
      line('1) Pick'),
      line('*a) ', ['one', B]),
      line('b) ', ['two', B]),
      line('c) three'),
    ])
    expect(questions[0].marks?.a0).toBeDefined()
    expect(questions[0].marks?.a1).toBeDefined()
    expect(issues.some((i) => /give the answer away/.test(i.message))).toBe(false)
  })

  it('drops a style that covers the whole quiz', () => {
    const lines: DocLine[] = []
    for (let n = 1; n <= 4; n++) lines.push(line([`${n}) Question ${n} is `, B], [`here`, B | I]), line('*a) Yes'), line('b) No'))
    const { questions, issues } = parseQuiz(lines)
    // Bold goes from every question; the italic word stays.
    for (const q of questions) expect(q.marks?.text?.every((m) => !(m & B))).toBe(true)
    expect(questions[0].marks?.text?.some((m) => m & I)).toBe(true)
    expect(issues.filter((i) => /Most questions are entirely bold/.test(i.message))).toHaveLength(1)
  })

  it('notes formatting Canvas cannot keep', () => {
    const { issues } = parseQuiz([
      line('Type: MT'),
      line('1) Match'),
      line('a) ', ['Cat', B], ' = Meow'),
      line('b) Dog = Woof'),
    ])
    expect(issues.some((i) => /matching pairs/.test(i.message))).toBe(true)
  })

  it('warns that New Quizzes fill in the blank text goes plain', () => {
    const { questions } = parseQuiz([line('Type: FIB'), line('1) The ', ['sky', I], ' is [blank].'), line('a) blue')])
    expect(questions[0].type).toBe('fill_in_blank')
    const out = engineIssues(questions, 'new')
    expect(out.some((i) => /fill in the blank question/.test(i.message))).toBe(true)
  })
})

describe('reading formatting from the Docs API', () => {
  it('keeps each character’s formatting, with zeros for a list number', () => {
    const doc: DocsDocument = {
      body: {
        content: [
          {
            paragraph: {
              bullet: { listId: 'L' },
              elements: [
                { textRun: { content: 'E = mc' } },
                { textRun: { content: '2', textStyle: { baselineOffset: 'SUPERSCRIPT' } } },
                { textRun: { content: ' is ', textStyle: {} } },
                { textRun: { content: 'famous\n', textStyle: { italic: true, bold: true } } },
              ],
            },
          },
          { paragraph: { elements: [{ textRun: { content: 'plain\n' } }] } },
        ],
      },
      lists: { L: { listProperties: { nestingLevels: [{ glyphType: 'DECIMAL', glyphFormat: '%0)' }] } } },
    }
    const [first, second] = docToLines(doc)
    expect(first.text).toBe('1) E = mc2 is famous')
    expect(first.marks?.length).toBe(first.text.length)
    expect(first.marks?.slice(0, 3)).toEqual([0, 0, 0])
    expect(first.marks?.[first.text.indexOf('2', 3)]).toBe(MARK.sup)
    expect(first.marks?.[first.text.length - 1]).toBe(B | I)
    expect(second.marks).toBeUndefined()
  })
})

describe('the Reformatted questions tab', () => {
  it('gives each rewritten line the formatting of the line it came from', () => {
    const source = [line('1. What is ', ['this', B], '?'), line('A. ', ['one', I]), line('Points: 2')]
    const fixed: Array<{ text: string; changed: boolean; heading: boolean; marks?: number[] }> = [
      { text: '1) What is this?', changed: true, heading: false },
      { text: '*a) one', changed: true, heading: false },
      { text: 'Points: 2', changed: false, heading: false },
      { text: 'Something new entirely', changed: true, heading: false },
    ]
    const out = carryMarks(source, fixed)
    expect(out[0].marks?.slice('1) What is '.length, '1) What is this'.length)).toEqual([B, B, B, B])
    expect(out[0].marks?.[0]).toBe(0)
    expect(out[1].marks?.slice(-3)).toEqual([I, I, I])
    expect(out[2].marks).toBeUndefined()
    expect(out[3].marks).toBeUndefined()
  })

  it('writes the formatting run by run', () => {
    const reqs = fillTabRequests('t', [{ text: 'ab cd', changed: false, heading: false, marks: [B, B, 0, MARK.sub, MARK.sub] }], { check: [], needsPerson: [] }, new Date(0)) as any[]
    const styled = reqs.filter((r) => r.updateTextStyle?.fields === 'bold,italic,underline,baselineOffset')
    expect(styled).toHaveLength(2)
    expect(styled[0].updateTextStyle.textStyle.bold).toBe(true)
    expect(styled[1].updateTextStyle.textStyle.baselineOffset).toBe('SUBSCRIPT')
    expect(styled[1].updateTextStyle.range.endIndex - styled[1].updateTextStyle.range.startIndex).toBe(2)
  })
})

describe('the reviewers’ cases', () => {
  it('finds a short choice on its own line, not at the end of the question or another choice', () => {
    const { questions } = parseQuiz([line(['1) Which is bigger, 3 or 4', B]), line('a) 3'), line('*b) 4'), line('c) 10'), line('d) 0')])
    const q = questions[0]
    expect(q.marks?.text).toBeDefined()
    expect(q.marks?.a1).toBeUndefined()
    expect(q.marks?.a3).toBeUndefined()
  })

  it('does not take answer feedback from the answer line with the same text', () => {
    const { questions } = parseQuiz([line('1) Is it?'), line('*a) ', ['True', I]), line('b) False'), line('Feedback for answer a: True')])
    expect(questions[0].marks?.a0).toBeDefined()
    expect(questions[0].marks?.['a0.fb']).toBeUndefined()
  })

  it('counts "Paris." with a plain full stop as a bold answer', () => {
    const { questions } = parseQuiz([line('1) Capital?'), line('*a) ', ['Paris', B], '.'), line('b) Lyon.')])
    expect(questions[0].marks?.a0).toBeUndefined()
  })

  it('strips a bold correct answer when another correct answer is not bold', () => {
    const { questions, issues } = parseQuiz([
      line('Type: MA'),
      line('1) Cities in France'),
      line('*a) ', ['Paris', B]),
      line('*b) Lyon ', ['city', B]),
      line('c) Rome'),
    ])
    expect(questions[0].marks?.a0).toBeUndefined()
    // Partial emphasis in the other choice stays.
    expect(questions[0].marks?.a1).toBeDefined()
    expect(issues.filter((i) => /correct answer is bold/.test(i.message))).toHaveLength(1)
  })

  it('gives one note for the whole quiz, naming the questions', () => {
    const lines: DocLine[] = []
    for (let n = 1; n <= 3; n++) lines.push(line(`${n}) Q${n}?`), line('*a) ', ['Yes', B]), line('b) No'))
    const { issues } = parseQuiz(lines)
    const notes = issues.filter((i) => /correct answer is bold/.test(i.message))
    expect(notes).toHaveLength(1)
    expect(notes[0].message).toMatch(/questions 1, 2 and 3/)
    expect(notes[0].question).toBeNull()
  })

  it('keeps a bold word in a question that is not all bold when most are', () => {
    const lines: DocLine[] = []
    for (let n = 1; n <= 4; n++) lines.push(line([`${n}) Question ${n}`, B]), line('*a) Yes'), line('b) No'))
    lines.push(line('5) Which is ', ['not', B], ' true?'), line('*a) Yes'), line('b) No'))
    const { questions } = parseQuiz(lines)
    expect(questions[4].marks?.text?.some((m) => m & B)).toBe(true)
    expect(questions[0].marks).toBeUndefined()
  })

  it('notes a question that points at formatting', () => {
    const { issues } = parseQuiz(['1) What does the underlined word mean?', '*a) x', 'b) y'])
    expect(issues.some((i) => /points at formatting/.test(i.message))).toBe(true)
  })

  it('handles a very long formatted piece', () => {
    const long = 'x'.repeat(300_000)
    const { questions } = parseQuiz([line('1) ', [long, I]), line('*a) Yes'), line('b) No')])
    expect(questions[0].marks?.text?.length).toBe(long.length)
  })

  it('does not carry a bold answer marker into the reformatted tab', () => {
    const out = carryMarks([line('1) Capital?'), line('a) ', ['Rome', B]), line('b) Paris')], [
      { text: '1) Capital?', changed: false, heading: false },
      { text: '*a) Rome', changed: true, heading: false },
      { text: 'b) Paris', changed: false, heading: false },
    ] as Array<{ text: string; changed: boolean; heading: boolean; marks?: number[] }>)
    expect(out[1].marks).toBeUndefined()
  })

  it('matches the nearest line, not a longer match further on', () => {
    const source = [line('1) One?'), line('a) ', ['True', B]), line('b) False'), line('2) Two?'), line('*a) True'), line('b) False')]
    const fixed: Array<{ text: string; changed: boolean; heading: boolean; marks?: number[] }> = [
      { text: '1) One?', changed: false, heading: false },
      { text: 'a) True', changed: false, heading: false },
      { text: 'b) False', changed: false, heading: false },
      { text: '2) Two?', changed: false, heading: false },
      { text: '*a) True', changed: false, heading: false },
      { text: 'b) False', changed: false, heading: false },
    ]
    const out = carryMarks(source, fixed)
    expect(out[1].marks?.slice(-4)).toEqual([B, B, B, B])
    expect(out[4].marks).toBeUndefined()
  })
})

describe('bullets in the question text', () => {
  const bullet = (text: string, level = 0): DocLine => ({ text, bold: false, bullet: true, listLevel: level, heading: false })
  const newId = () => { let n = 0; return () => `id${++n}` }

  it('sends bulleted lines as a list, nested as in the Doc, in both quiz types', () => {
    const { questions, issues } = parseQuiz([
      line('1) Which of these are true?'),
      bullet('Water boils at 100°C'),
      bullet('at sea level', 1),
      bullet('Ice is ', 0),
      line('Pick the best answer.'),
      line('*a) Both'),
      line('b) Neither'),
    ])
    expect(issues.filter((i) => i.severity === 'error')).toEqual([])
    const q = questions[0]
    expect(q.bullets).toEqual([0, 1, 2, 1])
    expect(q.answers).toHaveLength(2)
    const expected =
      '<p>Which of these are true?</p><ul><li>Water boils at 100°C<ul><li>at sea level</li></ul></li><li>Ice is</li></ul><p>Pick the best answer.</p>'
    expect((classicQuestionBody(q, 0) as Record<string, any>).question.question_text).toBe(expected)
    expect((newQuizItemBody(q, 0, newId()).item as Record<string, any>).entry.item_body).toBe(expected)
  })

  it('keeps bold and italics inside a bullet', () => {
    const { questions } = parseQuiz([line('1) Read:'), { ...line('a ', ['bold', B], ' point'), bullet: true, listLevel: 0 }, line('*a) Yes'), line('b) No')])
    expect(richHtml(questions[0].text, questions[0].marks?.text, questions[0].bullets)).toBe('<p>Read:</p><ul><li>a <strong>bold</strong> point</li></ul>')
  })

  it('never goes more than one level deeper than the bullet before', () => {
    expect(richHtml('x\ny', null, [3, 1])).toBe('<ul><li>x</li><li>y</li></ul>')
  })

  it('leaves a question with no bullets exactly as before', () => {
    const { questions } = parseQuiz(['1) Plain?', '*a) Yes', 'b) No'])
    expect(questions[0].bullets).toBeUndefined()
  })

  it('reads choices typed as a bulleted list as choices, not bullets', () => {
    const { questions } = parseQuiz([line('1) Pick one'), bullet('*a) Yes'), bullet('b) No')])
    expect(questions[0].answers.map((a) => a.text)).toEqual(['Yes', 'No'])
    expect(questions[0].bullets).toBeUndefined()
  })

  it('reads the nesting level from the Docs API', () => {
    const doc: DocsDocument = {
      body: { content: [{ paragraph: { bullet: { listId: 'L', nestingLevel: 1 }, elements: [{ textRun: { content: 'inner\n' } }] } }] },
      lists: { L: { listProperties: { nestingLevels: [{ glyphSymbol: '●' }, { glyphSymbol: '○' }] } } },
    }
    const [l] = docToLines(doc)
    expect(l).toMatchObject({ text: 'inner', bullet: true, listLevel: 1 })
  })

  it('keeps an unchanged bullet a bullet in the Reformatted questions tab, but not a choice the app lettered', () => {
    const out = carryMarks(
      [line('1. Which are true?'), bullet('Water is wet'), bullet('inside', 1), bullet('Yes')],
      [
        { text: '1) Which are true?', changed: true, heading: false },
        { text: 'Water is wet', changed: false, heading: false },
        { text: 'inside', changed: false, heading: false },
        { text: '*a) Yes', changed: true, heading: false },
      ] as Array<{ text: string; changed: boolean; heading: boolean; bullet?: number }>,
    )
    expect(out.map((l) => l.bullet)).toEqual([undefined, 1, 2, undefined])
  })

  it('writes bullets last, bottom list first, with a tab per nesting level', () => {
    const reqs = fillTabRequests(
      't',
      [
        { text: '1) Q', changed: false, heading: false },
        { text: 'one', changed: false, heading: false, bullet: 1 },
        { text: 'two', changed: false, heading: false, bullet: 2 },
        { text: 'Mid', changed: false, heading: false },
        { text: 'three', changed: false, heading: false, bullet: 1 },
      ],
      { check: [], needsPerson: [] },
      new Date(0),
    ) as any[]
    const inserted: string = reqs[0].insertText.text
    expect(inserted).toContain('\n1) Q\none\n\ttwo\nMid\nthree')
    const bullets = reqs.filter((r) => r.createParagraphBullets)
    expect(bullets).toHaveLength(2)
    expect(reqs.slice(-2)).toEqual(bullets)
    const [last, first] = bullets.map((r) => r.createParagraphBullets.range)
    expect(last.startIndex).toBeGreaterThan(first.endIndex)
    // The first list covers "one" and "\ttwo", newlines included.
    expect(first.endIndex - first.startIndex).toBe('one\n\ttwo\n'.length)
    expect(inserted.slice(first.startIndex - 1, first.endIndex - 1)).toBe('one\n\ttwo\n')
  })
})
