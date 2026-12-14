/**
 * Bold, italic, underline, superscript and subscript from the Google Doc, carried to Canvas.
 *
 * A line's formatting travels beside its text as `marks`: one number per character (UTF-16 code
 * unit, as JavaScript strings and the Docs API count them), each a set of MARK bits. Text stays
 * plain everywhere the questions are read, so none of the reading rules change; once a question is
 * read, each piece of it (the question, a choice, a feedback) finds its marks again in the lines it
 * came from. Canvas then gets HTML built only from these five tags, with every character escaped.
 *
 * Pure.
 */
import type { DocLine, Issue, Question } from './quizModel'

export const MARK = { bold: 1, italic: 2, underline: 4, sup: 8, sub: 16 } as const
export type Marks = number[]

/** Formatting that tells a reader something: kept. Everything else in a Doc (colour, font, size) is not. */
const TAGS: Array<[number, string]> = [
  [MARK.bold, 'strong'],
  [MARK.italic, 'em'],
  [MARK.underline, 'u'],
  [MARK.sup, 'sup'],
  [MARK.sub, 'sub'],
]

export const hasMarks = (marks: Marks | undefined | null): marks is Marks => !!marks && marks.some((m) => m !== 0)

/**
 * The same clean-up the question reader gives a line (quizFormat.ts `clean`), done to the marks as
 * well, so the two stay in step: no-break spaces become spaces, zero-width characters go, runs of
 * spaces and tabs become one, and the ends are trimmed.
 */
export function cleanMarked(text: string, marks?: Marks): { text: string; marks: Marks } {
  const out: string[] = []
  const outMarks: Marks = []
  let inSpace = false
  for (let i = 0; i < text.length; i++) {
    let ch = text[i]
    const m = marks?.[i] ?? 0
    if (/[   ]/.test(ch)) ch = ' '
    if (/[​‌‍﻿]/.test(ch)) continue
    if (ch === ' ' || ch === '\t') {
      if (inSpace) continue
      inSpace = true
      out.push(' ')
      outMarks.push(m)
      continue
    }
    inSpace = false
    out.push(ch)
    outMarks.push(m)
  }
  // Trimmed as String.trim does, so every kind of space at the ends goes, as it does in the reader.
  let start = 0
  let end = out.length
  while (start < end && /\s/.test(out[start])) start++
  while (end > start && /\s/.test(out[end - 1])) end--
  return { text: out.slice(start, end).join(''), marks: outMarks.slice(start, end) }
}

type MarkedLine = { text: string; marks: Marks }

/**
 * What may come before a piece on the line it was read from. A piece must make up the rest of its
 * line after one of these, so a choice "4" is never found at the end of "3 or 4?" or of "a) 14".
 * The parts of a piece after its first line are whole lines.
 */
export type PieceKind = 'question' | 'answer' | 'feedback'
const BEFORE: Record<PieceKind, RegExp> = {
  // "3) ", "[ordering] 3) ", "[hot spot] 3) ".
  question: /^(?:\[[a-z ]+\]\s*)?(?:\d{1,4}|#)\s*[).]\s*$/i,
  // "*a) ", "b. ", and an ordering item's "1. ".
  answer: /^\*?\s*(?:[a-z]|\d{1,3})\s*[).]\s*$/i,
  // "Feedback for answer a: ", "General feedback: ".
  feedback: /:\s*$/,
}

/**
 * The marks of `value`, a piece of a question that came from `lines[from..to)`. A piece that runs
 * over several lines is joined with "\n", as the reader joins it. `cursor` says where to start
 * looking, and is moved on past the line found, so the choices of a question are found in order.
 * Null when nothing in the piece is marked.
 */
export function marksFor(
  lines: MarkedLine[],
  from: number,
  to: number,
  value: string | undefined,
  kind: PieceKind,
  cursor: { at: number } = { at: from },
): Marks | null {
  if (!value) return null
  const parts = value.split('\n')
  const out: Marks = []
  let at = Math.max(from, cursor.at)
  let firstFound = false
  parts.forEach((part, p) => {
    if (p > 0) out.push(0)
    const want = part.trim()
    let found: Marks | null = null
    if (want) {
      for (let i = at; i < to && !found; i++) {
        const l = lines[i]
        if (!l || !l.text.endsWith(want)) continue
        const before = l.text.slice(0, l.text.length - want.length)
        // A first part also counts as a whole line: a question's text after a [stimulus], say.
        if (before === '' || (p === 0 && BEFORE[kind].test(before))) {
          found = l.marks.slice(before.length)
          at = i + 1
          if (p === 0) firstFound = true
        }
      }
    }
    // Leading or trailing spaces in the part itself carry no formatting.
    const lead = part.length - part.trimStart().length
    const tail = part.length - lead - want.length
    for (let n = 0; n < lead; n++) out.push(0)
    const body = found ?? []
    for (let n = 0; n < want.length; n++) out.push(body[n] ?? 0)
    for (let n = 0; n < tail; n++) out.push(0)
  })
  if (firstFound) cursor.at = at
  return hasMarks(out) ? out : null
}

/** Somewhere on these lines, anywhere: only to say whether text Canvas keeps plain was formatted. */
function markedAnywhere(lines: MarkedLine[], from: number, to: number, value: string): boolean {
  const want = value.trim()
  if (!want) return false
  for (let i = from; i < to; i++) {
    const l = lines[i]
    if (!l || !hasMarks(l.marks)) continue
    const at = l.text.indexOf(want)
    if (at >= 0 && l.marks.slice(at, at + want.length).some((m) => m & SHOWN)) return true
  }
  return false
}

const SHOWN = MARK.bold | MARK.italic | MARK.underline | MARK.sup | MARK.sub
const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u

/**
 * Every letter and digit has `bit`: the whole piece is bold, say, not just a word of it. Spaces and
 * punctuation don't count, so "Paris." with a plain full stop is still a bold answer.
 */
export function hasAll(text: string, marks: Marks | undefined | null, bit: number): boolean {
  if (!marks) return false
  let any = false
  for (let i = 0; i < text.length; i++) {
    if (!LETTER_OR_DIGIT.test(text[i])) continue
    if (!(marks[i] & bit)) return false
    any = true
  }
  return any
}

export function withoutBit(marks: Marks, bit: number): Marks | null {
  const out = marks.map((m) => m & ~bit)
  return hasMarks(out) ? out : null
}

/**
 * A run of spaces formatted on its own, between words that are not ("word <u> </u>word"), would
 * show as a stray underline: such a space takes only the formatting both its neighbours share.
 */
export function tidyMarks(text: string, marks: Marks): Marks {
  const out = marks.slice(0, text.length)
  let i = 0
  while (i < text.length) {
    if (!/\s/.test(text[i])) {
      i++
      continue
    }
    let j = i
    while (j < text.length && /\s/.test(text[j])) j++
    const before = i > 0 ? (out[i - 1] ?? 0) : 0
    const after = j < text.length ? (out[j] ?? 0) : 0
    for (let k = i; k < j; k++) out[k] = (out[k] ?? 0) & before & after
    i = j
  }
  return out
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/** One line of text as HTML, each run of the same formatting in its own tags. */
export function inlineHtml(text: string, marks?: Marks | null): string {
  if (!hasMarks(marks)) return escapeHtml(text)
  marks = tidyMarks(text, marks)
  let html = ''
  let i = 0
  while (i < text.length) {
    const m = marks[i] ?? 0
    let j = i + 1
    while (j < text.length && (marks[j] ?? 0) === m) j++
    let piece = escapeHtml(text.slice(i, j))
    // Superscript wins over subscript if a Doc somehow says both.
    for (const [bit, tag] of [...TAGS].reverse()) {
      if (!(m & bit)) continue
      if (bit === MARK.sub && m & MARK.sup) continue
      piece = `<${tag}>${piece}</${tag}>`
    }
    html += piece
    i = j
  }
  return html
}

/**
 * Text as Canvas's HTML: a paragraph per line, with the line's formatting. Lines marked in `bullets`
 * (1 = a bullet, 2 = a bullet inside that, …) become a bulleted list, nested as in the Doc.
 */
export function richHtml(text: string, marks?: Marks | null, bullets?: number[] | null): string {
  const lines = text.split('\n')
  let at = 0
  const out: string[] = []
  // How many lists are open, and so how deep the current bullet is.
  let depth = 0
  const closeLists = () => {
    if (depth === 0) return
    out.push('</li>')
    for (; depth > 1; depth--) out.push('</ul></li>')
    out.push('</ul>')
    depth = 0
  }
  lines.forEach((line, n) => {
    const lineMarks = marks ? marks.slice(at, at + line.length) : null
    at += line.length + 1
    const lead = line.length - line.trimStart().length
    const trimmed = line.trim()
    if (!trimmed) return
    const body = inlineHtml(trimmed, lineMarks ? lineMarks.slice(lead, lead + trimmed.length) : null)
    // A bullet can go only one level deeper than the one before it, as in a Doc.
    const level = Math.min(bullets?.[n] ?? 0, depth + 1)
    if (level === 0) {
      closeLists()
      out.push(`<p>${body}</p>`)
      return
    }
    if (level > depth) {
      out.push('<ul>')
      depth = level
    } else {
      out.push('</li>')
      for (; depth > level; depth--) out.push('</ul></li>')
    }
    out.push(`<li>${body}`)
  })
  closeLists()
  return out.join('')
}

/** Choice types: a fully bold (or underlined) correct answer is how faculty mark it, not emphasis. */
const CHOICE_TYPES = new Set<Question['type']>(['multiple_choice', 'true_false', 'multiple_answers'])
/** Where Canvas keeps formatting: the question, choices of these types, and every feedback. */
const FORMATTED_ANSWERS = new Set<Question['type']>(['multiple_choice', 'true_false', 'multiple_answers', 'ordering'])

const key = {
  text: 'text',
  answer: (i: number) => `a${i}`,
  answerFeedback: (i: number) => `a${i}.fb`,
  feedback: (k: 'general' | 'correct' | 'incorrect') => `fb.${k}`,
}
export const MARK_KEYS = key

/** The marks for one piece of a question, if it has any. */
export function marksOf(q: Question, k: string): Marks | null {
  return q.marks?.[k] ?? null
}

/** A question's number as the person knows it. */
const numberOf = (q: Question, i: number) => q.number ?? i + 1

/** "question 3" or "questions 1, 3 and 4". */
function questionList(numbers: number[]): string {
  if (numbers.length === 1) return `question ${numbers[0]}`
  return `questions ${numbers.slice(0, -1).join(', ')} and ${numbers[numbers.length - 1]}`
}

/** Take `bit` off the piece, dropping it when nothing is left. */
function strip(found: Record<string, Marks>, k: string, bit: number): void {
  if (!found[k]) return
  const rest = withoutBit(found[k], bit)
  if (rest) found[k] = rest
  else delete found[k]
}

/**
 * Find the formatting of every question's pieces in the lines they were read from, and put it on
 * the questions (`marks`). Then the rules, each with one note for the whole quiz:
 *   - choices entirely bold or underlined, all of them correct, are how the faculty member marked
 *     the answer: that formatting is left out of those choices, so it cannot give the answer away.
 *     When every choice is entirely bold or underlined, that is left out too, as style;
 *   - when most questions are entirely bold, italic or underlined, that is the Doc's style, not
 *     emphasis: it is left out wherever a whole question, choice or feedback has it;
 *   - formatting where Canvas keeps none (matching pairs, dropdown choices, categories) is noted,
 *     and those go as plain text. Typed answers are never seen by students, so are not noted;
 *   - a question that points at formatting ("the underlined word") is noted: screen readers may
 *     not announce it.
 */
export function attachMarks(questions: Question[], input: DocLine[], issues: Issue[]): void {
  pointsAtFormatting(questions, issues)
  if (!input.some((l) => hasMarks(l.marks))) return
  const lines = input.map((l) => cleanMarked(l.text, l.marks))
  const starts = questions.map((q) => q.line)
  const markedAnswer: Record<number, number[]> = { [MARK.bold]: [], [MARK.underline]: [] }
  const plainNoted: number[] = []

  questions.forEach((q, qi) => {
    const from = q.line
    const to = qi + 1 < questions.length ? Math.max(starts[qi + 1], from + 1) : lines.length
    const found: Record<string, Marks> = {}
    const put = (k: string, m: Marks | null) => {
      if (m) found[k] = m
    }
    put(key.text, marksFor(lines, from, to, q.text, 'question'))
    // Choices in order, each after the one before; feedback likewise.
    const answerAt = { at: from }
    const feedbackAt = { at: from }
    q.answers.forEach((a, i) => {
      const m = marksFor(lines, from, to, a.text, 'answer', answerAt)
      if (FORMATTED_ANSWERS.has(q.type)) put(key.answer(i), m)
      put(key.answerFeedback(i), marksFor(lines, from, to, a.feedback, 'feedback', feedbackAt))
    })
    for (const k of ['general', 'correct', 'incorrect'] as const) put(key.feedback(k), marksFor(lines, from, to, q.feedback[k], 'feedback', { at: from }))

    // Choices entirely bold or underlined, and every one of them correct: the faculty member's marker.
    if (CHOICE_TYPES.has(q.type) && q.answers.length > 1) {
      for (const bit of [MARK.bold, MARK.underline]) {
        const full = q.answers.map((a, i) => hasAll(a.text, found[key.answer(i)], bit))
        if (!full.some(Boolean)) continue
        if (full.every(Boolean)) {
          q.answers.forEach((_, i) => strip(found, key.answer(i), bit))
          continue
        }
        if (q.answers.some((a, i) => full[i] && !a.correct)) continue
        q.answers.forEach((_, i) => full[i] && strip(found, key.answer(i), bit))
        markedAnswer[bit].push(numberOf(q, qi))
      }
    }

    // Formatting where Canvas keeps none. A correct dropdown choice in bold is the marker, not formatting.
    const marker = (o: { text: string; correct: boolean }) =>
      o.correct && (hasAll(o.text, marksFor(lines, from, to, o.text, 'answer'), MARK.bold) || hasAll(o.text, marksFor(lines, from, to, o.text, 'answer'), MARK.underline))
    const plainOnly = [
      ...q.matches.flatMap((m) => [m.left, m.right]),
      ...q.distractors,
      ...q.dropdowns.flatMap((d) => d.options.filter((o) => !marker(o)).map((o) => o.text)),
      ...q.blanks.filter((b) => b.answers.some((a) => !a.correct)).flatMap((b) => b.answers.filter((o) => !marker(o)).map((a) => a.text)),
      ...q.categories.flatMap((c) => [c.name, c.description, ...c.items]),
    ]
    if (plainOnly.some((t) => markedAnywhere(lines, from, to, t))) plainNoted.push(qi)

    if (Object.keys(found).length) q.marks = found
  })

  for (const bit of [MARK.bold, MARK.underline]) {
    const list = markedAnswer[bit]
    if (!list.length) continue
    const qi = questions.findIndex((q, i) => numberOf(q, i) === list[0])
    issues.push({
      severity: 'warning',
      message: `In ${questionList(list)}, the correct answer is ${bit === MARK.bold ? 'bold' : 'underlined'} in the Doc. Canvas gets it without that formatting, so it doesn’t give the answer away. Nothing needs to change.`,
      line: questions[Math.max(0, qi)].line,
      question: null,
    })
  }

  for (const qi of plainNoted) {
    const q = questions[qi]
    issues.push({
      severity: 'warning',
      message: `Canvas can’t format ${PLAIN_PLACES[q.type] ?? 'this kind of answer'}, so this text is sent plain. If the formatting changes the meaning (x² or H₂O, say), reword it, or type the ² or ₂ character itself.`,
      line: q.line,
      question: qi,
    })
  }

  // Most of the quiz written in bold (or italics, or underlined): the Doc's style, not emphasis.
  const asked = questions.filter((q) => q.type !== 'text_only' && q.text.trim())
  if (asked.length >= 3) {
    for (const [bit, word] of [
      [MARK.bold, 'bold'],
      [MARK.italic, 'in italics'],
      [MARK.underline, 'underlined'],
    ] as const) {
      const full = asked.filter((q) => hasAll(q.text, q.marks?.[key.text], bit)).length
      if (full < Math.ceil(asked.length * 0.8)) continue
      // Only where a whole piece has it: a bold "not" in a question that isn't all bold stays.
      for (const q of questions) {
        if (!q.marks) continue
        for (const k of Object.keys(q.marks)) {
          if (hasAll(textOf(q, k), q.marks[k], bit)) strip(q.marks, k, bit)
        }
      }
      issues.push({
        severity: 'warning',
        message: `Most questions are entirely ${word} in the Doc, so that reads as the Doc’s style, not emphasis. Canvas gets them without it. Nothing needs to change.`,
        line: asked[0].line,
        question: null,
      })
    }
    for (const q of questions) if (q.marks && Object.keys(q.marks).length === 0) delete q.marks
  }
}

/** The text a marks key belongs to. */
function textOf(q: Question, k: string): string {
  if (k === key.text) return q.text
  const fb = /^fb\.(general|correct|incorrect)$/.exec(k)
  if (fb) return q.feedback[fb[1] as 'general' | 'correct' | 'incorrect'] ?? ''
  const a = /^a(\d+)(\.fb)?$/.exec(k)
  if (a) {
    const answer = q.answers[Number(a[1])]
    return (a[2] ? answer?.feedback : answer?.text) ?? ''
  }
  return ''
}

/** "What does the underlined word mean?": a screen reader user can't tell which word. */
const POINTS_AT_FORMATTING = /\b(?:the|each|every)\s+(?:underlined|bold(?:ed)?|italici[sz]ed|highlighted)\s+(?:word|words|phrase|phrases|term|terms|text|part|parts|sentence|sentences|section|letter|letters)\b/i

function pointsAtFormatting(questions: Question[], issues: Issue[]): void {
  questions.forEach((q, qi) => {
    if (!POINTS_AT_FORMATTING.test(q.text)) return
    issues.push({
      severity: 'warning',
      message: 'This question points at formatting (“the underlined word”). Screen readers may not announce bold, italics, underline or highlighting, so name the words in the question, in quotation marks.',
      line: q.line,
      question: qi,
    })
  })
}

const PLAIN_PLACES: Partial<Record<Question['type'], string>> = {
  matching: 'matching pairs',
  fill_in_blank: 'dropdown choices',
  multiple_dropdowns: 'dropdown choices',
  categorization: 'categories and their items',
}

/**
 * The Reformatted questions tab is written from the app's own lines, which carry no formatting.
 * Each line gets its formatting back from the nearest original line it ends with: the app changes
 * the start of a line (its number, letter or asterisk) and leaves the rest as written. A line whose
 * text the app changed beyond that is written plain. Where the app turned a bold or underlined
 * choice into "*b)", the bold or underline is not carried: it would give the answer away again.
 */
export function carryMarks<L extends { text: string; heading?: boolean; marks?: Marks; bullet?: number }>(source: DocLine[], fixed: L[]): L[] {
  if (!source.some((l) => hasMarks(l.marks) || l.bullet)) return fixed
  const src = source.map((l) => ({
    ...cleanMarked(l.text, l.marks),
    any: hasMarks(l.marks),
    starred: /^\s*\*/.test(l.text),
    bullet: l.bullet ? Math.min(l.listLevel ?? 0, 7) + 1 : 0,
  }))
  let cursor = 0
  // Only the start may differ, by no more than a number, a letter and an asterisk, on either side.
  const matches = (i: number, text: string): number => {
    const s = src[i]
    if (!s.text) return 0
    let n = 0
    while (n < s.text.length && n < text.length && s.text[s.text.length - 1 - n] === text[text.length - 1 - n]) n++
    const enough = n >= Math.min(4, text.trim().length) && text.length - n <= 12 && s.text.length - n <= 12
    return enough ? n : 0
  }
  return fixed.map((line) => {
    const text = line.text.trimEnd()
    if (!text.trim()) return line
    // The nearest match ahead, then a few lines back (the app sometimes moves an answer key up).
    let at = -1
    let tail = 0
    for (let i = cursor; i < Math.min(src.length, cursor + 80) && at < 0; i++) {
      const n = matches(i, text)
      if (n) [at, tail] = [i, n]
    }
    for (let i = cursor - 1; i >= Math.max(0, cursor - 10) && at < 0; i--) {
      const n = matches(i, text)
      if (n) [at, tail] = [i, n]
    }
    if (at < 0) return line
    if (at >= cursor) cursor = at + 1
    const s = src[at]
    // A bullet stays a bullet only on a line the app left as it was: a choice it gave a letter to,
    // say, was a bullet only because the choices were typed as a list.
    if (s.bullet && !line.heading && s.text === text.trim()) line = { ...line, bullet: s.bullet }
    if (!s.any) return line
    let marks: Marks = [...new Array(text.length - tail).fill(0), ...s.marks.slice(s.text.length - tail)]
    if (/^\s*\*/.test(text) && !s.starred) {
      // The choice itself, after "*b) ".
      const skip = (/^\s*\*?\s*(?:[a-z]|\d{1,3})\s*[).]\s*/i.exec(text)?.[0].length ?? 1)
      for (const bit of [MARK.bold, MARK.underline]) {
        if (hasAll(text.slice(skip), marks.slice(skip), bit)) marks = marks.map((m) => m & ~bit)
      }
    }
    while (marks.length < line.text.length) marks.push(0)
    return hasMarks(marks) ? { ...line, marks } : line
  })
}
