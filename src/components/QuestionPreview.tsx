import { AlertCircle, AlertTriangle, Check, X } from 'lucide-react'
import type { Issue, Question, QuizEngine } from '../../electron/ipc/quizModel'
import { TYPE_LABELS } from '../../electron/ipc/quizFormat'
import { MARK, MARK_KEYS, tidyMarks } from '../../electron/ipc/richText'
import type { ReactNode } from 'react'

/**
 * One question as it will land in Canvas, with its problems under it.
 *
 * Shows what the app understood, not what the document said: if a correct answer is missing a
 * tick here, it is missing in Canvas. That is the point of the preview.
 */
export function QuestionPreview({ q: shown, index, issues, engine }: { q: Question; index: number; issues: Issue[]; engine?: QuizEngine }) {
  // Formatting New Quizzes can't keep is shown plain, as Canvas will show it.
  const q = engine === 'new' ? withoutNewQuizLosses(shown) : shown
  const hasError = issues.some((i) => i.severity === 'error')
  const hasWarning = issues.some((i) => i.severity === 'warning')
  const border = hasError ? 'border-red-300' : hasWarning ? 'border-amber-300' : 'border-gray-200'
  const points = q.type === 'text_only' ? null : (q.points ?? 1)

  return (
    <li className={`list-none bg-white border-2 ${border} rounded-xl p-3.5`}>
      <div className="flex items-center gap-2 mb-1.5">
        <span className="text-[12px] font-black text-gray-900">{q.number !== null ? `Question ${q.number}` : `Item ${index + 1}`}</span>
        <span className="text-[10.5px] font-black tracking-wide px-2 py-0.5 rounded-full bg-[#dbe7fb] text-[#0a2a6b]">
          {TYPE_LABELS[q.type].toUpperCase()}
        </span>
        {points !== null && (
          <span className="ml-auto text-[12px] font-bold text-gray-700">
            {points} {points === 1 ? 'point' : 'points'}
          </span>
        )}
      </div>

      {q.text && q.bullets?.some((b) => b > 0) ? (
        <QuestionText text={q.text} marks={q.marks?.[MARK_KEYS.text]} bullets={q.bullets} />
      ) : (
        <p className="text-[13.5px] text-gray-900 whitespace-pre-line m-0">{q.text ? <Rich text={q.text} marks={q.marks?.[MARK_KEYS.text]} /> : <i className="text-gray-600">No question text</i>}</p>
      )}

      <QuestionBody q={q} />
      <Feedback q={q} />

      {issues.length > 0 && (
        <ul className="mt-2.5 space-y-1.5 p-0">
          {issues.map((issue, i) => (
            <li
              key={i}
              className={`list-none flex items-start gap-2 rounded-lg p-2 text-[12.5px] ${
                issue.severity === 'error' ? 'bg-red-50 text-red-800' : 'bg-amber-50 text-amber-900'
              }`}
            >
              {issue.severity === 'error' ? (
                <AlertCircle className="w-4 h-4 mt-px flex-shrink-0 text-red-700" aria-hidden="true" />
              ) : (
                <AlertTriangle className="w-4 h-4 mt-px flex-shrink-0 text-amber-700" aria-hidden="true" />
              )}
              <span>
                <span className="sr-only">{issue.severity === 'error' ? 'Problem: ' : 'Check: '}</span>
                {issue.message}
              </span>
            </li>
          ))}
        </ul>
      )}
    </li>
  )
}

function withoutNewQuizLosses(q: Question): Question {
  // New Quizzes' fill in the blank is one plain line: no bullets either.
  if (q.type === 'fill_in_blank' && q.bullets) q = { ...q, bullets: undefined }
  if (!q.marks || (q.type !== 'fill_in_blank' && q.type !== 'true_false')) return q
  const keep = Object.fromEntries(
    Object.entries(q.marks).filter(([k]) => !(q.type === 'fill_in_blank' ? k === MARK_KEYS.text : /^a\d+$/.test(k))),
  )
  return { ...q, marks: keep }
}

type Bullet = { node: ReactNode; children: Bullet[] }

/**
 * Question text with bulleted lines shown as lists, nested as in the Doc, the way richHtml builds
 * them for Canvas: a bullet goes at most one level deeper than the one before it.
 */
function QuestionText({ text, marks, bullets }: { text: string; marks?: number[]; bullets: number[] }) {
  const blocks: Array<{ p: ReactNode } | { list: Bullet[] }> = []
  // The open lists, outermost first: stack[d] holds the items at depth d + 1.
  let stack: Bullet[][] = []
  let at = 0
  text.split('\n').forEach((line, n) => {
    const lineMarks = marks?.slice(at, at + line.length)
    at += line.length + 1
    if (!line.trim()) return
    const node = <Rich text={line} marks={lineMarks} />
    const level = Math.min(bullets[n] ?? 0, stack.length + 1)
    if (level === 0) {
      stack = []
      blocks.push({ p: node })
      return
    }
    if (stack.length === 0) {
      const list: Bullet[] = []
      blocks.push({ list })
      stack = [list]
    } else if (level > stack.length) {
      const parent = stack[stack.length - 1]
      const parentItem = parent[parent.length - 1]
      stack.push(parentItem.children)
    } else {
      stack = stack.slice(0, level)
    }
    stack[stack.length - 1].push({ node, children: [] })
  })
  const renderList = (items: Bullet[], depth: number): ReactNode => (
    <ul className={`m-0 pl-5 ${depth % 2 ? 'list-[circle]' : 'list-disc'}`}>
      {items.map((b, i) => (
        <li key={i}>
          {b.node}
          {b.children.length > 0 && renderList(b.children, depth + 1)}
        </li>
      ))}
    </ul>
  )
  return (
    <div className="text-[13.5px] text-gray-900 space-y-1">
      {blocks.map((b, i) => ('p' in b ? <p key={i} className="m-0">{b.p}</p> : <div key={i}>{renderList(b.list, 0)}</div>))}
    </div>
  )
}

/** Text with the Doc's bold, italics, underline, superscript and subscript, as Canvas will show it. */
function Rich({ text, marks }: { text: string; marks?: number[] }) {
  if (!marks?.some((m) => m)) return <>{text}</>
  marks = tidyMarks(text, marks)
  const out: ReactNode[] = []
  let i = 0
  while (i < text.length) {
    const m = marks[i] ?? 0
    let j = i + 1
    while (j < text.length && (marks[j] ?? 0) === m) j++
    let node: ReactNode = text.slice(i, j)
    if (m & MARK.sup) node = <sup>{node}</sup>
    else if (m & MARK.sub) node = <sub>{node}</sub>
    if (m & MARK.underline) node = <u>{node}</u>
    if (m & MARK.italic) node = <em>{node}</em>
    if (m & MARK.bold) node = <strong className="font-bold">{node}</strong>
    out.push(<span key={i}>{node}</span>)
    i = j
  }
  return <>{out}</>
}

// The correct choice is shown by its colour, tick and screen reader text, not bold, so bold from the Doc shows as it will in Canvas.
function Choice({ text, correct, marks }: { text: string; correct: boolean; marks?: number[] }) {
  return (
    <li className={`list-none flex items-start gap-2 text-[13px] ${correct ? 'text-green-900 font-medium' : 'text-gray-700'}`}>
      {correct ? (
        <Check className="w-4 h-4 mt-px flex-shrink-0 text-green-700" aria-hidden="true" />
      ) : (
        <X className="w-4 h-4 mt-px flex-shrink-0 text-gray-600" aria-hidden="true" />
      )}
      <span>
        <Rich text={text} marks={marks} />
        <span className="sr-only">{correct ? ' (correct)' : ' (incorrect)'}</span>
      </span>
    </li>
  )
}

/** The question's feedback, as students will see it after answering. */
function Feedback({ q }: { q: Question }) {
  const lines: Array<[string, string, number[]?]> = []
  q.answers.forEach((a, i) => a.feedback && lines.push([`Answer ${String.fromCharCode(97 + i)}`, a.feedback, q.marks?.[MARK_KEYS.answerFeedback(i)]]))
  q.blanks.forEach((b) => b.answers.forEach((a) => a.feedback && lines.push([`[${b.name}] ${a.text}`, a.feedback])))
  if (q.feedback.general) lines.push(['General', q.feedback.general, q.marks?.[MARK_KEYS.feedback('general')]])
  if (q.feedback.correct) lines.push(['When correct', q.feedback.correct, q.marks?.[MARK_KEYS.feedback('correct')]])
  if (q.feedback.incorrect) lines.push(['When incorrect', q.feedback.incorrect, q.marks?.[MARK_KEYS.feedback('incorrect')]])
  if (lines.length === 0) return null
  return (
    <div className="mt-2 rounded-lg bg-slate-50 border border-gray-200 p-2 text-[12.5px] text-gray-800">
      <b className="block text-gray-900 mb-0.5">Feedback</b>
      {lines.map(([label, text, marks], i) => (
        <p key={i} className="m-0 whitespace-pre-line">
          <span className="font-bold">{label}:</span> <Rich text={text} marks={marks} />
        </p>
      ))}
    </div>
  )
}

function QuestionBody({ q }: { q: Question }) {
  switch (q.type) {
    case 'multiple_choice':
    case 'multiple_answers':
    case 'true_false':
      return (
        <ul className="mt-2 space-y-1 p-0">
          {q.answers.map((a, i) => (
            <Choice key={i} text={a.text} correct={a.correct} marks={q.marks?.[MARK_KEYS.answer(i)]} />
          ))}
        </ul>
      )
    case 'fill_in_blank':
      if (q.blanks.length > 0)
        return (
          <ul className="mt-2 space-y-1 p-0 text-[13px]">
            {q.blanks.map((b, i) => {
              const dropdown = b.answers.length > 1 && !b.answers.every((a) => a.correct)
              return (
                <li key={i} className="list-none text-gray-800">
                  <b>[{b.name}]</b> {dropdown ? 'dropdown: ' : 'accepted answers: '}
                  {b.answers.map((a, k) => (
                    <span key={k}>
                      {k > 0 && ' · '}
                      {dropdown && a.correct && <><span aria-hidden="true">✓ </span><span className="sr-only">(correct) </span></>}
                      {a.text}
                    </span>
                  ))}
                </li>
              )
            })}
          </ul>
        )
      return (
        <p className="mt-2 text-[13px] text-gray-700 m-0">
          Accepted answers: <b className="text-gray-900">{q.answers.map((a) => a.text).join(' · ') || 'none'}</b>
        </p>
      )
    case 'hot_spot':
      return <p className="mt-2 text-[13px] text-gray-700 m-0">Hot spot: built by hand in Canvas, where the correct area is drawn on the image.</p>
    case 'ordering':
      return (
        <ol className="mt-2 pl-5 text-[13px] text-gray-800">
          {q.answers.map((a, i) => (
            <li key={i}>
              <Rich text={a.text} marks={q.marks?.[MARK_KEYS.answer(i)]} />
            </li>
          ))}
        </ol>
      )
    case 'matching':
      return (
        <div className="mt-2 text-[13px]">
          <ul className="space-y-1 p-0">
            {q.matches.map((m, i) => (
              <li key={i} className="list-none text-gray-800">
                {m.left} <span className="text-gray-600">→</span> <b className="text-gray-900">{m.right}</b>
              </li>
            ))}
          </ul>
          {q.distractors.length > 0 && <p className="mt-1 text-gray-600 m-0">Extra wrong matches: {q.distractors.join(', ')}</p>}
        </div>
      )
    case 'multiple_dropdowns':
      return (
        <ul className="mt-2 space-y-1 p-0 text-[13px]">
          {q.dropdowns.map((d, i) => (
            <li key={i} className="list-none text-gray-800">
              <b>[{d.variable}]</b> {d.options.map((o, k) => <span key={k}>{k > 0 && ' · '}{o.correct && <><span aria-hidden="true">✓ </span><span className="sr-only">(correct) </span></>}{o.text}</span>)}
            </li>
          ))}
        </ul>
      )
    case 'categorization':
      return (
        <div className="mt-2 text-[13px] space-y-1">
          {q.categories.map((c, i) => (
            <p key={i} className="m-0 text-gray-800">
              <b>{c.name}</b>
              {c.description ? ` (${c.description})` : ''}: {c.items.join(', ')}
            </p>
          ))}
          {q.distractors.length > 0 && <p className="m-0 text-gray-600">In no category: {q.distractors.join(', ')}</p>}
        </div>
      )
    case 'numeric': {
      const all = q.numeric ? [q.numeric, ...q.numericMore] : []
      const describe = (n: NonNullable<Question['numeric']>) =>
        n.kind === 'exact'
          ? `Exactly ${n.value}`
          : n.kind === 'margin'
            ? `${n.value} ± ${n.margin}${n.marginType === 'percent' ? '%' : ''}`
            : n.kind === 'range'
              ? `Between ${n.start} and ${n.end}`
              : `${n.value} to ${n.precision} ${n.precisionType === 'significant' ? 'significant digits' : 'decimal places'}`
      return (
        <p className="mt-2 text-[13px] text-gray-800 m-0">
          {all.length > 1 ? 'Accepted answers' : 'Answer'}: <b>{all.length ? all.map(describe).join(' · or · ') : 'No answer'}</b>
          {q.calculator ? ` · ${q.calculator} calculator shown` : ''}
        </p>
      )
    }
    case 'file_upload': {
      const f = q.fileUpload
      const parts = [
        f?.fileLimit ? `up to ${f.fileLimit} file${f.fileLimit === 1 ? '' : 's'}` : 'any number of files',
        f?.fileTypes.length ? `types: ${f.fileTypes.join(', ')}` : 'any file type',
        q.calculator ? `${q.calculator} calculator shown` : null,
      ].filter(Boolean)
      return <p className="mt-2 text-[13px] text-gray-700 m-0">Students upload {parts.join(' · ')}.</p>
    }
    default:
      return null
  }
}
