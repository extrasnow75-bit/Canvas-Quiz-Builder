import { expect, it } from 'vitest'
import { parseQuiz } from './quizFormat'
it('reads "Quiz type: Ungraded survey" as a survey', () => {
  const r = parseQuiz(['Quiz 1', 'Quiz type: Ungraded survey', 'Points: 0', '1) How is it going?', 'a) Well', 'b) Badly'].map((text, i) => ({ text, bold: false, bullet: false, heading: i === 0 })))
  expect(r.survey).toBe('survey')
  expect(r.issues.filter((x) => x.severity === 'error')).toEqual([])
})
