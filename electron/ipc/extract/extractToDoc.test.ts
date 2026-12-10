/**
 * Option B end to end in the main process, against a fake Canvas: the real listing and extraction
 * code, with only the network, the saved site and token, and Google Drive replaced.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ app: { getPath: () => '' }, safeStorage: {}, shell: {}, BrowserWindow: class {} }))
const site = { origin: 'https://school.instructure.com' as string | null, token: 'tok' as string | null }
vi.mock('../canvas', () => ({ savedOrigin: () => site.origin }))
vi.mock('../credentials', () => ({ getCanvasToken: () => site.token }))
const upload = vi.fn()
vi.mock('../googleDrive', () => ({ GOOGLE_DOC_MIME: 'application/vnd.google-apps.document', uploadToDrive: (a: unknown) => upload(a) }))

/** Canvas's answers by path, and every request made. */
const canvas = new Map<string, unknown>()
const requests: Array<{ url: string; init: RequestInit }> = []
let onRequest: ((path: string) => void) | null = null
vi.mock('../httpRetry', () => ({
  RequestTimeoutError: class extends Error {},
  fetchWithRetry: async (url: string, init: RequestInit, opts: { signal?: AbortSignal }) => {
    requests.push({ url, init })
    const path = new URL(url).pathname + new URL(url).search.replace(/[?&]per_page=\d+/, '').replace(/^&/, '?')
    onRequest?.(path)
    if (opts?.signal?.aborted) throw new DOMException('aborted', 'AbortError')
    if (!canvas.has(path)) return new Response('{}', { status: 404 })
    return new Response(JSON.stringify(canvas.get(path)), { status: 200 })
  },
}))

const { clearListingCache, docName, extractQuizzesToDoc, listCourseQuizzes, MAX_EXTRACT } = await import('./extractToDoc')

const mc = { id: 1, question_type: 'multiple_choice_question', question_text: 'Which bird?', points_possible: 1, answers: [{ id: 1, text: 'Robin', weight: 100 }, { id: 2, text: 'Bat', weight: 0 }] }

beforeEach(() => {
  site.origin = 'https://school.instructure.com'
  site.token = 'tok'
  clearListingCache()
  requests.length = 0
  onRequest = null
  canvas.clear()
  canvas.set('/api/v1/courses/42', { id: 42, name: 'BIOL 101' })
  canvas.set('/api/v1/courses/42/quizzes', [
    { id: 11, title: 'Quiz 1', quiz_type: 'assignment', question_count: 1 },
    { id: 12, title: 'Quiz 2', quiz_type: 'assignment', question_count: 3 },
    { id: '13/../../users/self', title: 'Odd id', quiz_type: 'assignment' },
  ])
  canvas.set('/api/quiz/v1/courses/42/quizzes', [])
  canvas.set('/api/v1/courses/42/modules?include[]=items', [{ id: 5, name: 'Module 1', items: [{ type: 'Quiz', content_id: 11 }] }])
  canvas.set('/api/v1/courses/42/quizzes/11/questions', [mc])
  canvas.set('/api/v1/courses/42/quizzes/12/questions', [mc])
  upload.mockReset().mockResolvedValue({ fileId: 'doc1', webViewLink: 'https://docs.google.com/document/d/doc1/edit', name: 'BIOL 101 Quiz Questions' })
})

const quizListReads = () => requests.filter((r) => new URL(r.url).pathname === '/api/v1/courses/42/quizzes').length

describe('listCourseQuizzes', () => {
  it('lists the quizzes with their module, and leaves out an id that is not a number', async () => {
    const r = await listCourseQuizzes('42')
    expect(r).toEqual({
      ok: true,
      quizzes: [
        { key: '11', title: 'Quiz 1', kind: 'classic', module: 'Module 1', survey: null },
        { key: '12', title: 'Quiz 2', kind: 'classic', module: null, survey: null },
      ],
    })
    expect(requests.some((q) => q.url.includes('users'))).toBe(false)
  })

  it('refuses a course id that is not a number, so nothing else reaches the address', async () => {
    expect(await listCourseQuizzes('1?x=1')).toMatchObject({ ok: false })
    expect(requests).toEqual([])
  })

  it('refuses redirects on every Canvas request, so the token stays on the saved site', async () => {
    await listCourseQuizzes('42')
    expect(requests.length).toBeGreaterThan(0)
    expect(requests.every((q) => q.init.redirect === 'error' && q.url.startsWith('https://school.instructure.com/'))).toBe(true)
  })
})

describe('extractQuizzesToDoc', () => {
  it('writes the ticked quizzes into a new Google Doc named for the course, reusing the list from step 1', async () => {
    await listCourseQuizzes('42')
    const before = quizListReads()
    const r = await extractQuizzesToDoc({ courseId: '42', keys: ['11'] })
    expect(r).toMatchObject({ ok: true, fileId: 'doc1', message: 'Extracted 1 Classic Quiz.' })
    expect(quizListReads()).toBe(before)
    const sent = upload.mock.calls[0][0]
    expect(sent).toMatchObject({ name: 'BIOL 101 Quiz Questions', sourceMimeType: 'text/html', targetMimeType: 'application/vnd.google-apps.document' })
    expect(sent.content).toContain('Quiz 1')
    expect(sent.content).not.toContain('Quiz 2')
  })

  it('reads the list itself when step 1 did not, or listed another course', async () => {
    const r = await extractQuizzesToDoc({ courseId: '42', keys: ['11'] })
    expect(r).toMatchObject({ ok: true })
    expect(quizListReads()).toBe(1)
  })

  it('says how many ticked quizzes have gone, and how many draw on an item bank', async () => {
    await listCourseQuizzes('42')
    canvas.set('/api/v1/courses/42/quizzes', [{ id: 12, title: 'Quiz 2', quiz_type: 'assignment', question_count: 3 }])
    clearListingCache()
    const r = await extractQuizzesToDoc({ courseId: '42', keys: ['11', '12'] })
    expect(r).toMatchObject({ ok: true })
    if (!r.ok) return
    expect(r.message).toMatch(/1 ticked quiz is no longer in the course/)
    expect(r.message).toMatch(/1 quiz draws questions from an item bank or question group/)
  })

  it('makes no Doc when Stop is chosen while Canvas is being read', async () => {
    const controller = new AbortController()
    onRequest = (path) => {
      if (path.endsWith('/questions')) controller.abort()
    }
    const r = await extractQuizzesToDoc({ courseId: '42', keys: ['11', '12'], signal: controller.signal })
    expect(r).toEqual({ ok: false, message: 'Extraction stopped. No Doc was made.', cancelled: true })
    expect(upload).not.toHaveBeenCalled()
  })

  it('reports the Doc honestly when Stop comes after it is already being made', async () => {
    const controller = new AbortController()
    upload.mockImplementation(async () => {
      controller.abort()
      return { fileId: 'doc1', webViewLink: 'https://docs.google.com/document/d/doc1/edit' }
    })
    const r = await extractQuizzesToDoc({ courseId: '42', keys: ['11'], signal: controller.signal })
    expect(r).toMatchObject({ ok: true, fileId: 'doc1' })
  })

  it('asks for a ticked quiz, a token and a site before reading Canvas', async () => {
    expect(await extractQuizzesToDoc({ courseId: '42', keys: [] })).toMatchObject({ ok: false, message: expect.stringMatching(/Tick at least one quiz/) })
    const tooMany = Array.from({ length: MAX_EXTRACT + 1 }, (_, i) => String(i + 1))
    expect(await extractQuizzesToDoc({ courseId: '42', keys: tooMany })).toMatchObject({ ok: false, message: expect.stringMatching(/no more than 200/) })
    expect(await extractQuizzesToDoc({ courseId: '42/../../users', keys: ['11'] })).toMatchObject({ ok: false })
    site.token = null
    expect(await extractQuizzesToDoc({ courseId: '42', keys: ['11'] })).toMatchObject({ ok: false, message: expect.stringMatching(/access token/) })
    site.token = 'tok'
    site.origin = null
    expect(await extractQuizzesToDoc({ courseId: '42', keys: ['11'] })).toMatchObject({ ok: false, message: expect.stringMatching(/Canvas site/) })
    expect(requests).toEqual([])
  })

  it('says so when none of the ticked quizzes are in the course any more', async () => {
    expect(await extractQuizzesToDoc({ courseId: '42', keys: ['99'] })).toMatchObject({ ok: false, message: expect.stringMatching(/any more/) })
    expect(upload).not.toHaveBeenCalled()
  })

  it('notes a quiz Canvas would not hand over in the Doc, without support details', async () => {
    canvas.delete('/api/v1/courses/42/quizzes/12/questions')
    const r = await extractQuizzesToDoc({ courseId: '42', keys: ['11', '12'] })
    expect(r).toMatchObject({ ok: true })
    const html: string = upload.mock.calls[0][0].content
    expect(html).toContain('Canvas did not return this Classic Quiz')
    expect(html).not.toContain('Details for support')
  })
})

describe('docName', () => {
  it('keeps slashes and control characters out of the Drive file name', () => {
    expect(docName('BIOL 101/102\n Fall')).toBe('BIOL 101 102 Fall Quiz Questions')
    expect(docName('  ')).toBe('Course Quiz Questions')
  })
})
