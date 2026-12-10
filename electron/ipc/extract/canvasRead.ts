/**
 * Reading from Canvas for the quiz extraction: the few helpers the Extractor Tools' quizExport.ts
 * imports from its canvasUtils.ts, rebuilt on this app's own request code (fetchWithRetry), so a
 * request is retried, timed out and stopped the same way as every other Canvas call here.
 *
 * Read-only: nothing in this folder writes to Canvas.
 */
import { fetchWithRetry, RequestTimeoutError } from '../httpRetry'
import { nextPageUrl } from '../courseList'
import { supportDetails } from '../userMessage'

export interface CancelToken {
  cancelled: boolean
  /** Aborted on Stop, so a Canvas request that is still waiting ends at once. */
  abort?: AbortController
}

export interface CourseRef {
  /** The saved Canvas site's origin: the only place the token is sent. */
  baseUrl: string
  courseId: string
  token: string
  cancel?: CancelToken | null
}

export type ProgressReporter = (done: number, total: number) => void

export class ExportCancelledError extends Error {
  constructor() {
    super('Extraction cancelled.')
    this.name = 'ExportCancelledError'
  }
}

export function throwIfCancelled(token?: CancelToken | null): void {
  if (token?.cancelled) throw new ExportCancelledError()
}

export function isCancellation(err: unknown): boolean {
  return err instanceof ExportCancelledError
}

/** How many Canvas requests an extraction keeps in flight, as in the Extractor. */
export const CANVAS_CONCURRENCY = 4

/** Run `worker` for 0..count-1 with at most `limit` in flight, results in index order. */
export async function mapWithConcurrency<T>(count: number, limit: number, worker: (index: number) => Promise<T>): Promise<T[]> {
  const results = new Array<T>(count)
  let next = 0
  let failure: unknown = null
  const runners = Array.from({ length: Math.max(1, Math.min(limit, count)) }, async () => {
    for (;;) {
      if (failure !== null) return
      const index = next++
      if (index >= count) return
      try {
        results[index] = await worker(index)
      } catch (err) {
        if (failure === null) failure = err
        return
      }
    }
  })
  await Promise.all(runners)
  if (failure !== null) throw failure
  return results
}

/** A Canvas refusal, in words a person can act on. */
export function canvasReadMessage(status: number): string {
  if (status === 401)
    return 'Canvas did not accept your access token. It may have expired. Make a new one in Canvas under Account → Settings → Approved Integrations, then paste it in Initial setup and choose Save token.'
  if (status === 403) return 'Canvas did not let your account read this course’s quizzes. Check that you are a teacher, TA or designer in the course, then try again.'
  if (status === 404) return 'Canvas could not find this course or quiz. It may have been deleted, or your account cannot see it. Choose the course again, then try again.'
  return `Canvas could not hand over the quizzes just now. Wait a minute, then try again.${supportDetails(`Canvas ${status}`)}`
}

export class CanvasReadError extends Error {
  constructor(public status: number) {
    super(canvasReadMessage(status))
  }
}

async function canvasFetch(url: string, ref: CourseRef): Promise<Response> {
  throwIfCancelled(ref.cancel)
  let response: Response
  try {
    response = await fetchWithRetry(
      url,
      // A redirect is refused rather than followed, so the token can only ever reach the saved site.
      { headers: { Authorization: `Bearer ${ref.token}`, Accept: 'application/json' }, redirect: 'error' },
      { idempotent: true, signal: ref.cancel?.abort?.signal },
    )
  } catch (err) {
    throwIfCancelled(ref.cancel)
    if (err instanceof RequestTimeoutError) throw new Error('Canvas did not answer in time. Check your internet connection, wait a minute, then try again.')
    throw new Error(`The app could not reach Canvas. Check your internet connection, then try again.${supportDetails(err instanceof Error ? err.message : String(err))}`)
  }
  if (!response.ok) throw new CanvasReadError(response.status)
  return response
}

/** Far beyond any real page of quizzes or questions: a reply this big is not read. */
export const MAX_RESPONSE_CHARS = 20_000_000

async function readJson(response: Response): Promise<unknown> {
  const declared = Number(response.headers.get('content-length') ?? 0)
  if (declared > MAX_RESPONSE_CHARS) throw new Error(TOO_BIG)
  const text = await response.text()
  if (text.length > MAX_RESPONSE_CHARS) throw new Error(TOO_BIG)
  return JSON.parse(text.replace(/^while\(1\);/, ''))
}

const TOO_BIG = 'Canvas sent far more than expected for one quiz, so the app stopped reading it. Open the quiz in Canvas to check it.'

/** A Canvas id: digits only, so an id from a Canvas reply can never change the address it goes into. */
export function isCanvasId(id: unknown): boolean {
  return (typeof id === 'number' && Number.isSafeInteger(id) && id > 0) || (typeof id === 'string' && /^\d{1,20}$/.test(id))
}

/** At 100 items a page this is 100,000 items, far beyond any real course. */
const MAX_PAGES = 1000

async function fetchAllPages<T>(path: string, ref: CourseRef, perPage: number, prefix: string): Promise<T[]> {
  const all: T[] = []
  let url: string | null = `${ref.baseUrl}${prefix}${path}${path.includes('?') ? '&' : '?'}per_page=${perPage}`
  for (let pages = 0; url; pages++) {
    if (pages >= MAX_PAGES) throw new Error('Canvas sent far more pages of results than expected, so the app stopped. Try again.')
    const response: Response = await canvasFetch(url, ref)
    const data = await readJson(response)
    if (!Array.isArray(data)) return [data as T]
    all.push(...(data as T[]))
    // Only a next page on the same site is followed, so the token never goes anywhere else.
    url = nextPageUrl(response.headers.get('link'), ref.baseUrl)
  }
  return all
}

/** GET a Canvas API list (`/api/v1…`), following its pages. */
export function canvasGet<T>(path: string, ref: CourseRef, perPage = 100): Promise<T[]> {
  return fetchAllPages<T>(path, ref, perPage, '/api/v1')
}

/** GET a New Quizzes API list (`/api/quiz/v1…`), following its pages. */
export function quizApiGet<T>(path: string, ref: CourseRef, perPage = 100): Promise<T[]> {
  return fetchAllPages<T>(path, ref, perPage, '/api/quiz/v1')
}

/** GET one Canvas API object. */
export async function canvasGetOne<T>(path: string, ref: CourseRef): Promise<T> {
  return (await readJson(await canvasFetch(`${ref.baseUrl}/api/v1${path}`, ref))) as T
}
