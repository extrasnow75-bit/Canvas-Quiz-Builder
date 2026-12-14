import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { AlertCircle, Loader2, RefreshCw } from 'lucide-react'
import type { CourseChoice, ExtractQuiz } from '../types'
import { DEFAULT_SITE, NO_TERM_GROUP, siteHost, visibleGroups } from './courseFilter'
import { ROLE_LABEL, ROLE_STYLE } from './MultiCoursePicker'
import { ErrorText, cleanErrorMessage } from './ErrorText'
import { OptionHeader } from './OptionHeader'

/** Same limit as MAX_EXTRACT in electron/ipc/extract/extractToDoc.ts. */
const MAX_EXTRACT = 200
/** Above this many quizzes the list gets a filter box. */
const FILTER_FROM = 10
/** Arrowing through the course list waits this long before reading a course's quizzes. */
const COURSE_DELAY_MS = 450

interface Props {
  /** The saved Canvas site, or null on first use: shared with step 4. */
  site: string | null
  onSiteChange(site: string): void
  /** Canvas answered for the token (or refused it), so Initial setup can show whether it works. */
  onTokenResult(result: { ok: true } | { ok: false; message: string }): void
  /** Something else in step 1 is busy (a Doc is being read). */
  disabled: boolean
  /** Open or closed: step 1 keeps only one option open at a time. */
  open: boolean
  onToggle(): void
  /** An extraction is running, so Option A holds back until it ends. */
  onBusy(busy: boolean): void
  /** The new Doc is made: open it in step 2, as if it had been chosen in Drive. */
  onExtracted(doc: { fileId: string; name: string; webViewLink: string; message: string; courseId: string; courseName: string }): void
}

const KIND_TAG = {
  classic: { label: 'CLASSIC QUIZ', style: 'bg-amber-100 text-amber-900' },
  new: { label: 'NEW QUIZ', style: 'bg-blue-100 text-blue-900' },
} as const
const SURVEY_TAG = { survey: 'SURVEY', graded_survey: 'GRADED SURVEY' } as const
const NO_MODULE = 'Not in a module'

const newJobId = (kind: string) => `${kind}-${Date.now()}-${Math.random().toString(36).slice(2)}`

/**
 * Step 1, Option B: read quizzes already in a Canvas course into a new Google Doc in the
 * Template Quiz layout, then carry on with that Doc as with any other. Closed until opened.
 * Nothing in Canvas is changed.
 */
export function ExtractPanel({ site, onSiteChange, onTokenResult, disabled, open, onToggle, onBusy, onExtracted }: Props) {
  const id = useId()
  const [courses, setCourses] = useState<CourseChoice[] | null>(null)
  /** The site the course list came from: a list from another site is thrown away. */
  const [coursesSite, setCoursesSite] = useState<string | null>(null)
  const [coursesBusy, setCoursesBusy] = useState(false)
  const [courseQuery, setCourseQuery] = useState('')
  const [showEnded, setShowEnded] = useState(false)
  const [courseId, setCourseId] = useState('')
  const [quizzes, setQuizzes] = useState<ExtractQuiz[] | null>(null)
  const [quizzesBusy, setQuizzesBusy] = useState(false)
  const [quizFilter, setQuizFilter] = useState('')
  const [ticked, setTicked] = useState<Set<string>>(new Set())
  const [job, setJob] = useState<{ id: string; done: number; total: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [stopped, setStopped] = useState(false)
  /** What the screen reader hears: one live region, always there, whose words change. */
  const [announce, setAnnounce] = useState('')
  const latest = useRef(0)
  const listJob = useRef<string | null>(null)
  const courseTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const stopRef = useRef<HTMLButtonElement>(null)
  const extractRef = useRef<HTMLButtonElement>(null)
  const tickAllRef = useRef<HTMLInputElement>(null)
  /** The extraction in flight, stopped if this panel goes away. */
  const running = useRef<string | null>(null)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      if (running.current) void window.api.extract.cancel(running.current)
      if (listJob.current) void window.api.extract.cancel(listJob.current)
      if (courseTimer.current) clearTimeout(courseTimer.current)
    }
  }, [])

  const current = site ?? DEFAULT_SITE

  const loadCourses = async () => {
    setCoursesBusy(true)
    setError(null)
    setAnnounce('Loading your courses…')
    try {
      const res = await window.api.canvas.listCourses({ site: current })
      if (!mounted.current) return
      if (res.ok) {
        setCourses(res.courses)
        setCoursesSite(res.site)
        if (res.site !== site) onSiteChange(res.site)
        onTokenResult({ ok: true })
        setAnnounce(res.courses.length === 0 ? 'No courses found.' : `${res.courses.length} courses loaded.`)
      } else {
        setError(res.message)
        setAnnounce('')
        if (/token/i.test(res.message)) onTokenResult({ ok: false, message: res.message })
      }
    } catch (err) {
      if (mounted.current) setError(err instanceof Error ? cleanErrorMessage(err.message) : 'Your courses could not be loaded. Choose Load again.')
    } finally {
      if (mounted.current) setCoursesBusy(false)
    }
  }

  // The first time the option opens, and again whenever step 4 moves to another Canvas site.
  useEffect(() => {
    if (!open || coursesBusy || job) return
    if (courses === null || (coursesSite !== null && coursesSite !== current)) {
      setCourses(null)
      setCourseId('')
      setQuizzes(null)
      setTicked(new Set())
      void loadCourses()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, current])

  // Progress for the extraction in flight only.
  useEffect(() => {
    if (!job) return
    return window.api.extract.onProgress((p) => {
      if (p.jobId !== job.id) return
      setJob((j) => (j && j.id === p.jobId ? { ...j, done: p.done, total: p.total } : j))
      if (p.done >= p.total) setAnnounce('Making the Google Doc. This can no longer be stopped.')
    })
  }, [job?.id])

  useEffect(() => onBusy(!!job), [!!job])

  const readQuizzes = async (next: string) => {
    const mine = ++latest.current
    if (listJob.current) void window.api.extract.cancel(listJob.current)
    if (!next) return
    const jobId = newJobId('list')
    listJob.current = jobId
    setQuizzesBusy(true)
    const name = courses?.find((c) => c.id === next)?.name ?? 'the course'
    setAnnounce(`Reading the quizzes in ${name}…`)
    try {
      const res = await window.api.extract.listQuizzes({ courseId: next, jobId })
      if (mine !== latest.current || !mounted.current) return
      if (res.ok) {
        setQuizzes(res.quizzes)
        setAnnounce(res.quizzes.length === 0 ? `${name} has no quizzes.` : `${res.quizzes.length} quizzes in ${name}.`)
      } else if (!res.cancelled) setError(res.message)
    } catch (err) {
      if (mine === latest.current) setError(err instanceof Error ? cleanErrorMessage(err.message) : 'The quizzes in this course could not be read. Choose Load again.')
    } finally {
      if (listJob.current === jobId) listJob.current = null
      if (mine === latest.current && mounted.current) setQuizzesBusy(false)
    }
  }

  const chooseCourse = (next: string) => {
    ++latest.current
    if (listJob.current) void window.api.extract.cancel(listJob.current)
    setCourseId(next)
    setQuizzes(null)
    setQuizFilter('')
    setTicked(new Set())
    setError(null)
    setStopped(false)
    // Arrow keys move through a closed list one course at a time: read only where they stop.
    if (courseTimer.current) clearTimeout(courseTimer.current)
    courseTimer.current = setTimeout(() => void readQuizzes(next), COURSE_DELAY_MS)
  }

  const extract = async () => {
    if (!courseId || ticked.size === 0 || ticked.size > MAX_EXTRACT || job || disabled) return
    const jobId = newJobId('extract')
    running.current = jobId
    setJob({ id: jobId, done: 0, total: ticked.size })
    setError(null)
    setStopped(false)
    setAnnounce(`Extracting ${ticked.size === 1 ? '1 quiz' : `${ticked.size} quizzes`}…`)
    setTimeout(() => stopRef.current?.focus(), 0)
    let made = false
    try {
      const keys = (quizzes ?? []).filter((q) => ticked.has(q.key)).map((q) => q.key)
      const res = await window.api.extract.toDoc({ courseId, keys, jobId })
      if (!mounted.current) return
      if (res.ok) {
        made = true
        setAnnounce('')
        const courseName = courses?.find((c) => c.id === courseId)?.name ?? 'this course'
        onExtracted({ fileId: res.fileId, name: res.name, webViewLink: res.webViewLink, message: res.message, courseId, courseName })
      } else if (res.cancelled) {
        setStopped(true)
        setAnnounce('Extraction stopped. No Doc was made.')
      } else setError(res.message)
    } catch (err) {
      if (mounted.current) setError(err instanceof Error ? cleanErrorMessage(err.message) : 'The quizzes could not be extracted. Choose Extract again.')
    } finally {
      running.current = null
      if (mounted.current) {
        setJob(null)
        // Stop and the progress line go away: focus goes back to Extract, not to the top of the page.
        if (!made) setTimeout(() => extractRef.current?.focus(), 0)
      }
    }
  }

  const stop = () => {
    if (job) void window.api.extract.cancel(job.id)
  }

  const groups = useMemo(
    () => (courses ? visibleGroups(courses.filter((c) => showEnded || !c.ended || c.id === courseId), courseQuery) : []),
    [courses, showEnded, courseQuery, courseId],
  )
  const all = quizzes ?? []
  const words = quizFilter.toLowerCase().split(/\s+/).filter(Boolean)
  const shownQuizzes = words.length ? all.filter((q) => words.every((w) => `${q.title} ${q.module ?? ''}`.toLowerCase().includes(w))) : all
  // Module groups in the order Canvas lists the quizzes; quizzes in no module last.
  const byModule = useMemo(() => {
    const map = new Map<string, ExtractQuiz[]>()
    for (const q of shownQuizzes) {
      const m = q.module ?? NO_MODULE
      map.set(m, [...(map.get(m) ?? []), q])
    }
    const out = [...map.entries()].filter(([m]) => m !== NO_MODULE)
    if (map.has(NO_MODULE)) out.push([NO_MODULE, map.get(NO_MODULE)!])
    return out
  }, [shownQuizzes])
  const n = ticked.size
  const someTicked = n > 0 && n < all.length
  const allTicked = all.length > 0 && n === all.length
  useEffect(() => {
    if (tickAllRef.current) tickAllRef.current.indeterminate = someTicked
  }, [someTicked, quizzes])
  const course = courses?.find((c) => c.id === courseId)
  const making = !!job && job.done >= job.total
  const tooMany = n > MAX_EXTRACT
  const extractLabel =
    n === 0 ? 'Tick the quizzes to extract' : tooMany ? `Tick ${MAX_EXTRACT} or fewer quizzes (${n} ticked)` : `Extract ${n === 1 ? '1 quiz' : `${n} quizzes`} to a new Google Doc`
  const setTick = (key: string, on: boolean) =>
    setTicked((t) => {
      const next = new Set(t)
      if (on) next.add(key)
      else next.delete(key)
      return next
    })

  const loadAgainButton = (onClick: () => void) => (
    <button
      type="button"
      onClick={onClick}
      className="mt-1.5 inline-flex items-center gap-1 text-[12.5px] font-black text-brand underline underline-offset-2 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
    >
      <RefreshCw className="w-3 h-3" aria-hidden="true" /> Load again
    </button>
  )

  return (
    <div>
      <OptionHeader
        letter="B"
        title="Extract quizzes from a Canvas course"
        description="Extracts the questions from quizzes already in Canvas into a new Google Doc in your My Drive. Nothing in Canvas changes."
        open={open}
        controls={`${id}-b`}
        onToggle={onToggle}
        note={
          !open && job ? (
            <p className="mt-1.5 mb-0 flex items-center gap-2 text-[12.5px] text-gray-700">
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" /> Still extracting. Open Option B to see progress{making ? '' : ' or stop'}.
            </p>
          ) : null
        }
      >
        <div id={`${id}-b`} hidden={!open} className="space-y-3">
          <p className="m-0 text-[12px] text-gray-600">
            Canvas site: <b className="text-gray-800">{siteHost(current)}</b>. To use another site, choose Change site in step 4.
          </p>

          {coursesBusy && (
            <p className="m-0 flex items-center gap-2 text-[12.5px] text-gray-700">
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" /> Loading your courses…
            </p>
          )}

          {courses && courses.length === 0 && !coursesBusy && (
            <div className="text-[13px] text-gray-700">
              <p className="m-0">No courses were found where you are a teacher, TA, designer or course administrator on this site.</p>
              {loadAgainButton(() => void loadCourses())}
            </div>
          )}

          {courses && courses.length > 0 && (
            <fieldset className="m-0 p-0 border-0 min-w-0 space-y-2" disabled={!!job}>
              <legend className="p-0 text-[13px] font-bold text-gray-800">Choose a course</legend>
              <p role="status" className="m-0 flex items-center gap-2 min-h-9 px-2.5 py-1.5 rounded-xl bg-slate-50 border border-gray-200 text-[12.5px] text-gray-900">
                {course ? <><b>Course:</b> {course.name}</> : <span className="text-gray-700">No course chosen yet</span>}
              </p>
              <div className="flex flex-wrap gap-2">
                <label htmlFor={`${id}-cq`} className="sr-only">Search your courses</label>
                <input
                  id={`${id}-cq`}
                  type="search"
                  value={courseQuery}
                  onChange={(e) => setCourseQuery(e.target.value)}
                  placeholder="Search by course name or code"
                  spellCheck={false}
                  className="flex-1 min-w-0 border-2 border-gray-500 rounded-xl px-3.5 py-2 text-[13.5px] disabled:opacity-60 focus:outline-none focus:border-brand focus-visible:ring-2 focus-visible:ring-brand"
                />
                <label className="flex items-center gap-1.5 text-[12.5px] text-gray-800 whitespace-nowrap px-1 cursor-pointer">
                  <input type="checkbox" checked={showEnded} onChange={() => setShowEnded((s) => !s)} className="w-3.5 h-3.5 accent-brand" />
                  Show ended courses
                </label>
              </div>
              <div className="border border-gray-200 rounded-xl max-h-[300px] overflow-y-auto" role="region" aria-label="Your courses" tabIndex={-1}>
                {groups.length === 0 && (
                  <p className="m-0 p-3.5 text-[13px] text-gray-700">
                    {courseQuery ? `No courses match “${courseQuery}”.` : 'Every course here has ended. Tick “Show ended courses” to see them.'}
                  </p>
                )}
                {groups.map((g, gi) => (
                  <div key={`${g.term}-${g.ended}`} role="group" aria-labelledby={`${id}-cg${gi}`}>
                    <div className="sticky top-0 z-10 bg-[#dbe7fb] px-3 py-1.5 flex items-center gap-2">
                      <span id={`${id}-cg${gi}`} className="text-[12px] font-black uppercase tracking-wider text-[#0a2a6b]">{g.term}</span>
                      <span className="text-[12px] text-[#0a2a6b]">
                        {g.term === NO_TERM_GROUP ? 'sandbox, master and template courses' : g.ended ? 'ended' : ''}
                      </span>
                    </div>
                    {g.courses.map((c) => {
                      const on = c.id === courseId
                      return (
                        <label
                          key={c.id}
                          className={`flex items-center gap-3 px-3 py-2 border-t border-gray-100 cursor-pointer ${on ? 'bg-[#eef3fc] shadow-[inset_0_0_0_2px_#0033a0]' : 'hover:bg-blue-50'}`}
                        >
                          <input type="radio" name={`${id}-course`} value={c.id} checked={on} onChange={() => chooseCourse(c.id)} className="w-4 h-4 flex-shrink-0 accent-brand" />
                          <span className="flex-1 min-w-0">
                            <b className="block text-[13.5px] text-gray-900">{c.name}</b>
                            {c.code && <small className="text-xs text-gray-700">{c.code}</small>}
                          </span>
                          {c.ended && <span className="text-[10.5px] font-black rounded-full px-2 py-0.5 bg-gray-100 text-gray-700">ENDED</span>}
                          <span className={`text-[10.5px] font-black rounded-full px-2 py-0.5 flex-shrink-0 ${ROLE_STYLE[c.role]}`}>
                            {c.roleLabel || ROLE_LABEL[c.role]}
                          </span>
                        </label>
                      )
                    })}
                  </div>
                ))}
              </div>
            </fieldset>
          )}

          {quizzesBusy && (
            <p className="m-0 flex items-center gap-2 text-[12.5px] text-gray-700">
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" /> Reading the quizzes in {course?.name ?? 'the course'}…
            </p>
          )}

          {quizzes && quizzes.length === 0 && (
            <div className="text-[13px] text-gray-700">
              <p className="m-0">This course has no quizzes. Choose another course.</p>
              {loadAgainButton(() => void readQuizzes(courseId))}
            </div>
          )}

          {quizzes && quizzes.length > 0 && (
            <fieldset className="m-0 p-0 border-0 min-w-0" disabled={!!job}>
              <legend className="text-[13px] font-bold text-gray-800 mb-1.5">Quizzes to extract</legend>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 mb-1.5">
                <label className="flex items-center gap-2 text-[12.5px] font-bold text-gray-800">
                  <input
                    ref={tickAllRef}
                    type="checkbox"
                    checked={allTicked}
                    onChange={() => setTicked(allTicked ? new Set() : new Set(all.map((q) => q.key)))}
                    className="w-4 h-4 accent-brand"
                  />
                  Tick all ({all.length})
                </label>
                {all.length > FILTER_FROM && (
                  <label className="flex-1 min-w-[10rem] flex items-center gap-2 text-[12.5px] font-bold text-gray-800">
                    Filter
                    <input
                      type="search"
                      value={quizFilter}
                      onChange={(e) => setQuizFilter(e.target.value)}
                      placeholder="Quiz title or module"
                      spellCheck={false}
                      className="flex-1 min-w-0 border-2 border-gray-500 rounded-lg px-2 py-1 text-[12.5px] font-normal focus:outline-none focus:border-brand focus-visible:ring-2 focus-visible:ring-brand"
                    />
                  </label>
                )}
              </div>
              <div className="max-h-80 overflow-y-auto rounded-xl border border-gray-300">
                {byModule.length === 0 && <p className="m-0 p-3 text-[13px] text-gray-700">No quizzes match “{quizFilter}”.</p>}
                {byModule.map(([module, list], gi) => (
                  <div key={module} role="group" aria-labelledby={`${id}-m${gi}`}>
                    <p id={`${id}-m${gi}`} className="m-0 sticky top-0 z-10 bg-slate-100 px-3 py-1 text-[11.5px] font-black text-gray-800">
                      {module}
                    </p>
                    <ul className="m-0 p-0 list-none divide-y divide-gray-200">
                      {list.map((q) => (
                        <li key={q.key}>
                          <label className="flex items-start gap-2.5 px-3 py-2 text-[13px] hover:bg-gray-50 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={ticked.has(q.key)}
                              onChange={(e) => setTick(q.key, e.target.checked)}
                              className="mt-0.5 w-4 h-4 flex-shrink-0 accent-brand"
                            />
                            <span className="min-w-0 flex-1 flex flex-col gap-1 sm:flex-row sm:items-start sm:gap-2">
                              <span className="min-w-0 flex-1 font-bold text-gray-900 break-words">{q.title || 'Untitled quiz'}</span>
                              <span className="flex flex-wrap gap-1 sm:flex-shrink-0">
                                <span className={`text-[10px] font-black tracking-wide px-1.5 py-0.5 rounded ${KIND_TAG[q.kind].style}`}>{KIND_TAG[q.kind].label}</span>
                                {q.survey && <span className="text-[10px] font-black tracking-wide px-1.5 py-0.5 rounded bg-gray-200 text-gray-800">{SURVEY_TAG[q.survey]}</span>}
                              </span>
                            </span>
                          </label>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
              <p className="mt-1.5 mb-0 text-[12px] text-gray-600">
                Questions drawn from an item bank or question group can’t all be extracted. If any are missing, the app says which quizzes to check in Canvas.
              </p>
            </fieldset>
          )}

          {quizzes && quizzes.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                ref={extractRef}
                type="button"
                onClick={() => void extract()}
                aria-disabled={n === 0 || tooMany || !!job || disabled || undefined}
                className="px-4 py-2.5 rounded-xl bg-brand text-white font-black text-[13.5px] aria-disabled:bg-gray-300 aria-disabled:text-gray-700 aria-disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-brand"
              >
                {extractLabel}
              </button>
              {job && !making && (
                <button
                  ref={stopRef}
                  type="button"
                  onClick={stop}
                  className="px-3.5 py-2.5 rounded-xl border-2 border-gray-500 text-gray-800 font-bold text-[13px] hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                >
                  Stop
                </button>
              )}
            </div>
          )}

          {job && (
            <p className="m-0 flex items-center gap-2 text-[12.5px] text-gray-700">
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              {making ? 'Making the Google Doc… This can no longer be stopped.' : `Reading quiz ${Math.min(job.done + 1, job.total)} of ${job.total}…`}
            </p>
          )}
          {stopped && !job && <p className="m-0 text-[12.5px] text-gray-700">Extraction stopped. No Doc was made.</p>}

          {error && (
            <div className="flex items-start gap-2 rounded-lg bg-red-50 border border-red-200 p-2.5 text-[12.5px] text-red-800">
              <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <p role="alert" className="m-0">
                  <ErrorText message={error} />
                </p>
                {!job && courses === null && loadAgainButton(() => void loadCourses())}
                {!job && courses !== null && courseId && quizzes === null && !quizzesBusy && loadAgainButton(() => void readQuizzes(courseId))}
              </div>
            </div>
          )}
        </div>
      </OptionHeader>
      <p role="status" className="sr-only">
        {announce}
      </p>
    </div>
  )
}
