import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ app: { getPath: () => '' }, safeStorage: {}, shell: {}, BrowserWindow: class {} }))
const site = { origin: 'https://school.instructure.com' as string | null, token: 'tok' as string | null }
vi.mock('../canvas', () => ({ savedOrigin: () => site.origin }))
vi.mock('../credentials', () => ({ getCanvasToken: () => site.token }))
const upload = vi.fn()
vi.mock('../googleDrive', () => ({ GOOGLE_DOC_MIME: 'application/vnd.google-apps.document', uploadToDrive: (a: unknown) => upload(a) }))
const build = vi.fn()
vi.mock('./quizExport', () => ({
  buildQuizzesHtml: (...a: unknown[]) => build(...a),
  listForPicker: vi.fn(async () => []),
  quizDoneMessage: () => 'Extracted 1 Classic Quiz.',
}))

const { docName, extractQuizzesToDoc, listCourseQuizzes } = await import('./extractToDoc')

const built = { html: '<html></html>', courseName: 'BIOL 101', classicCount: 1, newQuizCount: 0, newQuizUnread: 0, classicUnread: 0 }

beforeEach(() => {
  site.origin = 'https://school.instructure.com'
  site.token = 'tok'
  upload.mockReset().mockResolvedValue({ fileId: 'doc1', webViewLink: 'https://docs.google.com/document/d/doc1/edit', name: 'BIOL 101 Quiz Questions' })
  build.mockReset().mockResolvedValue(built)
})

describe('extractQuizzesToDoc', () => {
  it('writes the ticked quizzes into a new Google Doc named for the course', async () => {
    const r = await extractQuizzesToDoc({ courseId: '42', keys: ['quiz:1'] })
    expect(r).toMatchObject({ ok: true, fileId: 'doc1', message: 'Extracted 1 Classic Quiz.' })
    expect(build.mock.calls[0][0]).toMatchObject({ baseUrl: 'https://school.instructure.com', courseId: '42', token: 'tok' })
    expect([...build.mock.calls[0][1]]).toEqual(['quiz:1'])
    expect(upload).toHaveBeenCalledWith(expect.objectContaining({ name: 'BIOL 101 Quiz Questions', sourceMimeType: 'text/html', targetMimeType: 'application/vnd.google-apps.document' }))
  })

  it('refuses a course id that is not a number, so nothing else reaches the address', async () => {
    expect(await extractQuizzesToDoc({ courseId: '42/../../users', keys: ['quiz:1'] })).toMatchObject({ ok: false })
    expect(await listCourseQuizzes('1?x=1')).toMatchObject({ ok: false })
    expect(build).not.toHaveBeenCalled()
  })

  it('asks for a ticked quiz, a token and a site before reading Canvas', async () => {
    expect(await extractQuizzesToDoc({ courseId: '42', keys: [] })).toMatchObject({ ok: false, message: expect.stringMatching(/Tick at least one quiz/) })
    site.token = null
    expect(await extractQuizzesToDoc({ courseId: '42', keys: ['quiz:1'] })).toMatchObject({ ok: false, message: expect.stringMatching(/access token/) })
    site.token = 'tok'
    site.origin = null
    expect(await extractQuizzesToDoc({ courseId: '42', keys: ['quiz:1'] })).toMatchObject({ ok: false, message: expect.stringMatching(/Canvas site/) })
    expect(build).not.toHaveBeenCalled()
  })

  it('makes no Doc once Stop is chosen', async () => {
    const controller = new AbortController()
    build.mockImplementation(async () => {
      controller.abort()
      return built
    })
    const r = await extractQuizzesToDoc({ courseId: '42', keys: ['quiz:1'], signal: controller.signal })
    expect(r).toMatchObject({ ok: false, cancelled: true })
    expect(upload).not.toHaveBeenCalled()
  })

  it('says so when none of the ticked quizzes are in the course any more', async () => {
    build.mockResolvedValue(null)
    expect(await extractQuizzesToDoc({ courseId: '42', keys: ['quiz:9'] })).toMatchObject({ ok: false, message: expect.stringMatching(/any more/) })
  })
})

describe('docName', () => {
  it('keeps slashes and control characters out of the Drive file name', () => {
    expect(docName('BIOL 101/102\n Fall')).toBe('BIOL 101 102 Fall Quiz Questions')
    expect(docName('  ')).toBe('Course Quiz Questions')
  })
})
