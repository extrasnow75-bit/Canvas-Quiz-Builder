/**
 * Step 1, Option B: list a course's quizzes, then write the chosen ones into a new Google Doc in
 * the person's My Drive, in the Template Quiz layout, ready to open in step 2.
 *
 * Read-only in Canvas. The token goes only to the saved Canvas site, as everywhere else.
 */
import { getCanvasToken } from '../credentials'
import { savedOrigin } from '../canvas'
import { GOOGLE_DOC_MIME, uploadToDrive } from '../googleDrive'
import { toUserMessage } from '../userMessage'
import { isCancellation, type CancelToken, type CourseRef } from './canvasRead'
import { buildQuizzesHtml, listForPicker, quizDoneMessage, type PickerQuiz } from './quizExport'

const NO_TOKEN = 'No Canvas access token is saved, so the app cannot read your course. Open Initial setup at the top, paste your token, and choose Save token.'
const NO_SITE = 'The app does not know which Canvas site to use yet. In step 4, choose Change site and enter boisestatecanvas.instructure.com, then try again.'
const CANCELLED = 'Extraction stopped. No Doc was made.'

/** The most quizzes one extraction takes: one Doc that size is already slow to open. */
export const MAX_EXTRACT = 200

type Failed = { ok: false; message: string; cancelled?: boolean }

/** A Canvas course id is digits, and nothing else may go into the address. */
function courseRef(courseId: unknown, cancel?: CancelToken): CourseRef | Failed {
  if (typeof courseId !== 'string' || !/^\d{1,20}$/.test(courseId)) return { ok: false, message: 'Choose a course from the list, then try again.' }
  const baseUrl = savedOrigin()
  if (!baseUrl) return { ok: false, message: NO_SITE }
  const token = getCanvasToken()
  if (!token) return { ok: false, message: NO_TOKEN }
  return { baseUrl, courseId, token, cancel }
}

/** The course's quizzes, Classic and New, with their module and survey type. */
export async function listCourseQuizzes(courseId: unknown): Promise<{ ok: true; quizzes: PickerQuiz[] } | Failed> {
  const ref = courseRef(courseId)
  if ('ok' in ref) return ref
  try {
    return { ok: true, quizzes: await listForPicker(ref) }
  } catch (err) {
    return { ok: false, message: toUserMessage(err, 'The app could not read the quizzes in this course. Choose the course again') }
  }
}

/** A Drive file name cannot hold every character a course name can. */
export function docName(courseName: string): string {
  const clean = courseName.replace(/[\u0000-\u001f\\/]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 150)
  return `${clean || 'Course'} Quiz Questions`
}

/**
 * Read the chosen quizzes and write them into a new Google Doc. `signal` is the job's: Stop
 * aborts the Canvas requests still waiting, and nothing is written to Drive after it.
 */
export async function extractQuizzesToDoc(args: {
  courseId: unknown
  keys: unknown
  signal?: AbortSignal
  onProgress?: (done: number, total: number) => void
}): Promise<{ ok: true; fileId: string; name: string; webViewLink: string; message: string } | Failed> {
  if (!Array.isArray(args.keys) || args.keys.length === 0) return { ok: false, message: 'Tick at least one quiz, then choose Extract again.' }
  const keys = args.keys.filter((k): k is string => typeof k === 'string' && k.length <= 64)
  if (keys.length === 0) return { ok: false, message: 'Tick at least one quiz, then choose Extract again.' }
  if (keys.length > MAX_EXTRACT) return { ok: false, message: `Tick no more than ${MAX_EXTRACT} quizzes at a time, then choose Extract again.` }

  const cancel: CancelToken = { cancelled: false, abort: new AbortController() }
  const stop = () => {
    cancel.cancelled = true
    cancel.abort?.abort()
  }
  if (args.signal?.aborted) return { ok: false, message: CANCELLED, cancelled: true }
  args.signal?.addEventListener('abort', stop, { once: true })

  const ref = courseRef(args.courseId, cancel)
  if ('ok' in ref) return ref
  try {
    const built = await buildQuizzesHtml(ref, new Set(keys), cancel, args.onProgress ?? null)
    if (!built) return { ok: false, message: 'None of the ticked quizzes are in this course any more. Choose the course again to refresh the list.' }
    if (cancel.cancelled) return { ok: false, message: CANCELLED, cancelled: true }
    const name = docName(built.courseName)
    const uploaded = await uploadToDrive({ content: built.html, name, sourceMimeType: 'text/html', targetMimeType: GOOGLE_DOC_MIME })
    return { ok: true, fileId: uploaded.fileId, name: uploaded.name ?? name, webViewLink: uploaded.webViewLink, message: quizDoneMessage(built) }
  } catch (err) {
    if (cancel.cancelled || isCancellation(err)) return { ok: false, message: CANCELLED, cancelled: true }
    return { ok: false, message: toUserMessage(err, 'The app could not make the Doc. Check your internet connection, then choose Extract again') }
  } finally {
    args.signal?.removeEventListener('abort', stop)
  }
}
