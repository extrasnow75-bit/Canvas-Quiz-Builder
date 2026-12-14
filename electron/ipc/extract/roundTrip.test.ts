/**
 * What step 1's "Extract quizzes from a Canvas course" writes has to load in step 2 with no errors:
 * the extracted HTML, read back the way a Google Doc gives it, split into quizzes and parsed.
 */
import { describe, expect, it, vi } from 'vitest'
import type { DocLine } from '../quizModel'
import { splitDocument, quizSections } from '../quizSplit'
import { parseQuiz } from '../quizFormat'

vi.mock('electron', () => ({ app: { getPath: () => '' }, safeStorage: {}, shell: {}, BrowserWindow: class {} }))
import type { CanvasQuestion } from './quizExport'
const { formatQuestion, surveyLine } = await import('./quizExport')
const { formatNewQuizQuestion } = await import('./newQuizFormat')
const { kindLine, line, markupLine } = await import('./quizText')
const { extractionStampText, htmlDocument } = await import('./html')

const decode = (s: string) =>
  s.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')

/** The HTML as Google Docs lines: headings keep their level, a <br> starts a new line. */
function toDocLines(html: string): DocLine[] {
  const out: DocLine[] = []
  for (const m of html.matchAll(/<(h[1-6]|p)\b[^>]*>([\s\S]*?)<\/\1>/g)) {
    const tag = m[1]
    const body = m[2]
    const bold = /font-weight:bold|<b>|<strong>/.test(body)
    for (const part of body.split(/<br\s*\/?>/)) {
      const text = decode(part)
      if (tag.startsWith('h')) out.push({ text, bold: true, bullet: false, heading: true, headingLevel: Number(tag[1]) })
      else out.push({ text, bold, bullet: false, heading: false })
    }
  }
  return out
}

const q = (over: Partial<CanvasQuestion> & Pick<CanvasQuestion, 'question_type'>): CanvasQuestion => ({
  id: 1,
  question_text: '<p>Question?</p>',
  points_possible: 2,
  answers: [],
  ...over,
})

const classic: CanvasQuestion[] = [
  q({
    question_type: 'multiple_choice_question',
    question_text: '<p>Which bird?</p>',
    neutral_comments_html: '<p>Birds have feathers.</p>',
    answers: [
      { id: 1, text: 'Robin', weight: 100, comments_html: '<p>Yes.</p>' },
      { id: 2, text: 'Bat', weight: 0 },
    ],
  }),
  q({ question_type: 'true_false_question', answers: [{ id: 1, text: 'True', weight: 0 }, { id: 2, text: 'False', weight: 100 }] }),
  q({ question_type: 'multiple_answers_question', answers: [{ id: 1, text: 'A', weight: 100 }, { id: 2, text: 'B', weight: 0 }, { id: 3, text: 'C', weight: 100 }] }),
  q({ question_type: 'essay_question' }),
  q({ question_type: 'file_upload_question' }),
  q({ question_type: 'text_only_question', question_text: '<p>Read the passage.</p>' }),
  q({
    question_type: 'matching_question',
    answers: [
      { id: 1, left: 'Cat', right: 'Meow', weight: 100 },
      { id: 2, left: 'Dog', right: 'Woof', weight: 100 },
    ],
    matching_answer_incorrect_matches: 'Moo\nQuack',
  }),
  q({ question_type: 'short_answer_question', question_text: '<p>Capital of France?</p>', answers: [{ id: 1, text: 'Paris', weight: 100 }, { id: 2, text: 'paris', weight: 100 }] }),
  q({
    question_type: 'fill_in_multiple_blanks_question',
    question_text: '<p>Roses are [color1], violets are [color2].</p>',
    answers: [
      { id: 1, text: 'red', weight: 100, blank_id: 'color1' },
      { id: 2, text: 'blue', weight: 100, blank_id: 'color2' },
    ],
  }),
  q({
    question_type: 'multiple_dropdowns_question',
    question_text: '<p>The sky is [sky].</p>',
    answers: [
      { id: 1, text: 'blue', weight: 100, blank_id: 'sky' },
      { id: 2, text: 'green', weight: 0, blank_id: 'sky' },
    ],
  }),
  q({ question_type: 'numerical_question', answers: [{ id: 1, weight: 100, numerical_answer_type: 'exact_answer', exact: 4, margin: 0 }] }),
  q({ question_type: 'numerical_question', answers: [{ id: 1, weight: 100, numerical_answer_type: 'range_answer', start: 1, end: 5 }] }),
]

/** One extracted document, in the order and layout buildQuizzesHtml writes. */
function document(quizzes: Array<{ title: string; module?: string; survey?: string; kind?: 'classic' | 'new'; body: string[] }>): string {
  const parts = ['<h1>BIOL 101 Quiz Questions</h1>', '<p>https://school.instructure.com/courses/1</p>', `<p>${extractionStampText()}</p>`]
  for (const quiz of quizzes) {
    parts.push(`<h2>${quiz.title}</h2>`)
    if (quiz.module) parts.push(`<h3>${quiz.module}</h3>`)
    parts.push(kindLine(quiz.kind ?? 'classic'))
    const survey = surveyLine(quiz.survey)
    if (survey) parts.push(markupLine(survey))
    parts.push(...quiz.body, '<p>&nbsp;</p>')
  }
  return htmlDocument('BIOL 101 Quiz Questions', parts)
}

function classicBody(questions: CanvasQuestion[], survey = false): string[] {
  let n = 0
  return questions.flatMap((x) => [...formatQuestion(x, x.question_type === 'text_only_question' ? n : ++n, survey), '<p>&nbsp;</p>'])
}

describe('an extracted document read back in step 2', () => {
  it('writes quiz text in 11-point Arial, and the survey line in red bold, as the Template Quiz does', () => {
    expect(line('1) Pick one')).toContain('font-size:11pt')
    expect(markupLine('Quiz type: Graded survey')).toMatch(/font-size:11pt.*font-weight:bold;color:#ff0000;">Quiz type: Graded survey</)
  })

  it('writes "Classic Quiz" or "New Quiz" in red bold 11-point Arial, and step 2 skips it', () => {
    expect(kindLine('new')).toContain('>New Quiz<')
    expect(kindLine('classic')).toMatch(/font-size:11pt.*font-weight:bold;color:#ff0000;">Classic Quiz</)
    expect(kindLine('classic')).toContain('font-family:Arial')
    const parsed = parseQuiz(['Quiz 1', 'New Quiz', 'Points: 1', '1) Pick one', '*a) Yes', 'b) No'].map((text, i) => ({ text, bold: false, bullet: false, heading: i === 0 })))
    expect(parsed.issues).toEqual([])
    expect(parsed.questions).toHaveLength(1)
    expect(parsed.questions[0].text).toBe('Pick one')
  })


  it('splits into one quiz per Heading 2, whether or not the quiz has a module heading', () => {
    const html = document([
      { title: 'Quiz 1', module: 'Module 1', body: classicBody(classic.slice(0, 2)) },
      { title: 'Quiz 2', body: classicBody(classic.slice(2, 4)) },
    ])
    const sections = quizSections(splitDocument(toDocLines(html)))
    expect(sections.map((s) => s.title)).toEqual(['Quiz 1', 'Quiz 2'])
  })

  it('parses every Classic question type the extractor writes with no errors', () => {
    const html = document([{ title: 'Everything', module: 'Module 2', body: classicBody(classic) }])
    const [section] = quizSections(splitDocument(toDocLines(html)))
    const parsed = parseQuiz(section.lines)
    expect(parsed.issues.filter((i) => i.severity === 'error')).toEqual([])
    expect(parsed.questions).toHaveLength(classic.length)
  })

  it('reads a survey as a survey, with no answer marked correct and no errors', () => {
    const survey = classic.slice(0, 3)
    const html = document([{ title: 'Course Feedback', module: 'Start Here', survey: 'survey', body: classicBody(survey, true) }])
    const [section] = quizSections(splitDocument(toDocLines(html)))
    const parsed = parseQuiz(section.lines)
    expect(parsed.survey).toBe('survey')
    expect(parsed.issues.filter((i) => i.severity === 'error')).toEqual([])
  })

  it('parses New Quizzes questions with no errors', () => {
    const items = [
      {
        interaction_type_slug: 'choice',
        item_body: '<p>Which bird?</p>',
        interaction_data: { choices: [{ id: 'a', position: 1, item_body: '<p>Robin</p>' }, { id: 'b', position: 2, item_body: '<p>Bat</p>' }] },
        scoring_data: { value: 'a' },
      },
      { interaction_type_slug: 'true-false', item_body: 'Sky is blue', scoring_data: { value: true } },
      { interaction_type_slug: 'essay', item_body: 'Explain.' },
      {
        interaction_type_slug: 'multi-answer',
        item_body: 'Pick two',
        interaction_data: { choices: [{ id: 1, position: 1, item_body: 'A' }, { id: 2, position: 2, item_body: 'B' }, { id: 3, position: 3, item_body: 'C' }] },
        scoring_data: { value: ['1', '3'] },
      },
    ]
    const body = items.flatMap((entry, i) => [
      ...formatNewQuizQuestion({ id: i + 1, position: i + 1, points_possible: 1, entry_type: 'Item', entry } as never, i + 1),
      '<p>&nbsp;</p>',
    ])
    const html = document([{ title: 'New Quiz', kind: 'new', body }])
    const [section] = quizSections(splitDocument(toDocLines(html)))
    const parsed = parseQuiz(section.lines)
    expect(parsed.issues.filter((i) => i.severity === 'error')).toEqual([])
    expect(parsed.questions).toHaveLength(items.length)
  })
})
