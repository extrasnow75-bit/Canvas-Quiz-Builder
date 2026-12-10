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
import { buildQuizzesHtml, listForPicker, MAX_DOC_HTML, quizDoneMessage, type CourseListing, type PickerQuiz } from './quizExport'

const NO_TOKEN = 'No Canvas access token is saved, so the app cannot read your course. Open Initial setup at the top, paste your token, and choose Save token.'
const NO_SITE = 'The app does not know which Canvas site to use yet. In step 4, choose Change site and enter boisestatecanvas.instructure.com, then try again.'
const CANCELLED = 'Extraction stopped. No Doc was made.'

/** The most quizzes one extraction takes: one Doc that size is already slow to open. */
export const MAX_EXTRACT = 200

/** How long the step 1 list is reused by Extract before Canvas is read again. */
const LISTING_TTL_MS = 10 * 60 * 1000

type Failed = { ok: false; message: string; cancelled?: boolean }

/** The last course listed in step 1, so Extract does not read the same lists again. */
let lastListing: { origin: string; courseId: string; at: number; listing: CourseListing } | null = null

/** For tests. */
export function clearListingCache(): void {
  lastListing = null
}

/** A Canvas course id is digits, and nothing else may go into the address. */
function courseRef(courseId: unknown, cancel?: CancelToken): CourseRef | Failed {
  if (typeof courseId !== 'string' || !/^\d{1,20}$/.test(courseId)) return { ok: false, message: 'Choose a course from the list, then try again.' }
  const baseUrl = savedOrigin()
  if (!baseUrl) return { ok: false, message: NO_SITE }
  const token = getCanvasToken()
  if (!token) return { ok: false, message: NO_TOKEN }
  return { baseUrl, courseId, token, cancel }
}

/** A job's AbortSignal as the CancelToken the extraction code checks, with a way to let go of it. */
function cancelTokenFor(signal?: AbortSignal): { cancel: CancelToken; release(): void } {
  const cancel: CancelToken = { cancelled: !!signal?.aborted, abort: new AbortController() }
  const stop = () => {
    cancel.cancelled = true
    cancel.abort?.abort()
  }
  if (signal?.aborted) stop()
  else signal?.addEventListener('abort', stop, { once: true })
  return { cancel, release: () => signal?.removeEventListener('abort', stop) }
}

/** The course's quizzes, Classic and New, with their module and survey type. Stopped by `signal`. */
export async function listCourseQuizzes(courseId: unknown, signal?: AbortSignal): Promise<{ ok: true; quizzes: PickerQuiz[] } | Failed> {
  const checked = courseRef(courseId)
  if ('ok' in checked) return checked
  const { cancel, release } = cancelTokenFor(signal)
  try {
    const { picker, listing } = await listForPicker({ ...checked, cancel })
    lastListing = { origin: checked.baseUrl, courseId: checked.courseId, at: Date.now(), listing }
    return { ok: true, quizzes: picker }
  } catch (err) {
    if (cancel.cancelled || isCancellation(err)) return { ok: false, message: 'Stopped reading the quizzes.', cancelled: true }
    return { ok: false, message: toUserMessage(err, 'The app could not read the quizzes in this course. Choose Load again') }
  } finally {
    release()
  }
}

/** A Drive file name cannot hold every character a course name can. */
export function docName(courseName: string): string {
  const clean = courseName.replace(/[\u0000-\u001f\\/]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 150)
  return `${clean || 'Course'} Quiz Questions`
}

/**
 * Read the chosen quizzes and write them into a new Google Doc. `signal` is the job's: Stop
 * aborts the Canvas requests still waiting, and nothing is written to Drive after it. Once the Doc
 * is being made, Stop can no longer undo it, and the window says so.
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

  const checked = courseRef(args.courseId)
  if ('ok' in checked) return checked
  const { cancel, release } = cancelTokenFor(args.signal)
  if (cancel.cancelled) {
    release()
    return { ok: false, message: CANCELLED, cancelled: true }
  }
  const ref = { ...checked, cancel }
  const cached =
    lastListing && lastListing.origin === ref.baseUrl && lastListing.courseId === ref.courseId && Date.now() - lastListing.at < LISTING_TTL_MS
      ? lastListing.listing
      : null
  try {
    const built = await buildQuizzesHtml(ref, new Set(keys), cancel, args.onProgress ?? null, cached)
    if (!built) return { ok: false, message: 'None of the ticked quizzes are in this course any more. Choose Load again to refresh the list.' }
    if (cancel.cancelled) return { ok: false, message: CANCELLED, cancelled: true }
    if (built.html.length > MAX_DOC_HTML) return { ok: false, message: 'These quizzes are too long for one Google Doc. Tick fewer quizzes, then choose Extract again.' }
    const name = docName(built.courseName)
    // From here the Doc is made even if Stop is chosen: the window hides Stop for this part.
    const uploaded = await uploadToDrive({ content: built.html, name, sourceMimeType: 'text/html', targetMimeType: GOOGLE_DOC_MIME })
    const notes: string[] = []
    if (built.missing > 0) notes.push(`${built.missing === 1 ? '1 ticked quiz is' : `${built.missing} ticked quizzes are`} no longer in the course, so ${built.missing === 1 ? 'it is' : 'they are'} not in the Doc.`)
    if (built.banked > 0) notes.push(`${built.banked === 1 ? '1 quiz draws' : `${built.banked} quizzes draw`} questions from an item bank or question group. The Doc marks ${built.banked === 1 ? 'it' : 'them'} in red: copy those questions from Canvas.`)
    return { ok: true, fileId: uploaded.fileId, name: uploaded.name ?? name, webViewLink: uploaded.webViewLink, message: [quizDoneMessage(built), ...notes].join(' ') }
  } catch (err) {
    if (cancel.cancelled || isCancellation(err)) return { ok: false, message: CANCELLED, cancelled: true }
    return { ok: false, message: toUserMessage(err, 'The app could not make the Doc. Check your internet connection, then choose Extract again') }
  } finally {
    release()
  }
}
