import { useEffect, useId, useRef, useState } from 'react'
import { AlertCircle, ChevronDown, Loader2 } from 'lucide-react'
import type { CourseChoice, ExtractQuiz } from '../types'
import { DEFAULT_SITE, visibleGroups } from './courseFilter'
import { ErrorText, cleanErrorMessage } from './ErrorText'

interface Props {
  /** The saved Canvas site, or null on first use: shared with step 4. */
  site: string | null
  onSiteChange(site: string): void
  /** Something else in step 1 is busy (a Doc is being read). */
  disabled: boolean
  /** The new Doc is made: open it in step 2, as if it had been chosen in Drive. */
  onExtracted(doc: { fileId: string; name: string; webViewLink: string; message: string; courseName: string }): void
}

const KIND_TAG = {
  classic: { label: 'CLASSIC', style: 'bg-amber-100 text-amber-900' },
  new: { label: 'NEW QUIZ', style: 'bg-blue-100 text-blue-900' },
} as const

/**
 * Step 1, Option B: read quizzes already in a Canvas course into a new Google Doc in the
 * Template Quiz layout, then carry on with that Doc as with any other. Closed until opened.
 * Nothing in Canvas is changed.
 */
export function ExtractPanel({ site, onSiteChange, disabled, onExtracted }: Props) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const [courses, setCourses] = useState<CourseChoice[] | null>(null)
  const [coursesBusy, setCoursesBusy] = useState(false)
  const [courseId, setCourseId] = useState('')
  const [quizzes, setQuizzes] = useState<ExtractQuiz[] | null>(null)
  const [quizzesBusy, setQuizzesBusy] = useState(false)
  const [ticked, setTicked] = useState<Set<string>>(new Set())
  const [job, setJob] = useState<{ id: string; done: number; total: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [stopped, setStopped] = useState(false)
  const latest = useRef(0)
  const stopRef = useRef<HTMLButtonElement>(null)
  /** The extraction in flight, stopped if this panel goes away (a Doc was chosen in Option A meanwhile). */
  const running = useRef<string | null>(null)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      if (running.current) void window.api.extract.cancel(running.current)
    }
  }, [])

  const loadCourses = async () => {
    setCoursesBusy(true)
    setError(null)
    try {
      const res = await window.api.canvas.listCourses({ site: site ?? DEFAULT_SITE })
      if (res.ok) {
        setCourses(res.courses)
        if (res.site !== site) onSiteChange(res.site)
      } else setError(res.message)
    } catch (err) {
      setError(err instanceof Error ? cleanErrorMessage(err.message) : 'Your courses could not be loaded. Close this option and open it again.')
    } finally {
      setCoursesBusy(false)
    }
  }

  useEffect(() => {
    if (open && courses === null && !coursesBusy) void loadCourses()
    // Loaded the first time the option is opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  // Progress for the extraction in flight only.
  useEffect(() => {
    if (!job) return
    return window.api.extract.onProgress((p) => {
      if (p.jobId === job.id) setJob((j) => (j && j.id === p.jobId ? { ...j, done: p.done, total: p.total } : j))
    })
  }, [job?.id])

  const chooseCourse = async (next: string) => {
    const mine = ++latest.current
    setCourseId(next)
    setQuizzes(null)
    setTicked(new Set())
    setError(null)
    setStopped(false)
    if (!next) return
    setQuizzesBusy(true)
    try {
      const res = await window.api.extract.listQuizzes(next)
      if (mine !== latest.current) return
      if (res.ok) setQuizzes(res.quizzes)
      else setError(res.message)
    } catch (err) {
      if (mine === latest.current) setError(err instanceof Error ? cleanErrorMessage(err.message) : 'The quizzes in this course could not be read. Choose the course again.')
    } finally {
      if (mine === latest.current) setQuizzesBusy(false)
    }
  }

  const extract = async () => {
    if (!courseId || ticked.size === 0 || job || disabled) return
    const jobId = `extract-${Date.now()}-${Math.random().toString(36).slice(2)}`
    running.current = jobId
    setJob({ id: jobId, done: 0, total: ticked.size })
    setError(null)
    setStopped(false)
    setTimeout(() => stopRef.current?.focus(), 0)
    try {
      const keys = (quizzes ?? []).filter((q) => ticked.has(q.key)).map((q) => q.key)
      const res = await window.api.extract.toDoc({ courseId, keys, jobId })
      if (!mounted.current) return
      if (res.ok) {
        const courseName = courses?.find((c) => c.id === courseId)?.name ?? 'this course'
        onExtracted({ fileId: res.fileId, name: res.name, webViewLink: res.webViewLink, message: res.message, courseName })
      } else if (res.cancelled) setStopped(true)
      else setError(res.message)
    } catch (err) {
      setError(err instanceof Error ? cleanErrorMessage(err.message) : 'The quizzes could not be extracted. Choose Extract again.')
    } finally {
      running.current = null
      if (mounted.current) setJob(null)
    }
  }

  const stop = () => {
    if (job) void window.api.extract.cancel(job.id)
  }

  const groups = courses ? visibleGroups(courses, '') : []
  const all = quizzes ?? []
  const allTicked = all.length > 0 && all.every((q) => ticked.has(q.key))
  const n = ticked.size
  const course = courses?.find((c) => c.id === courseId)

  return (
    <div>
      <h3 className="m-0">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={`${id}-b`}
          onClick={() => setOpen((o) => !o)}
          className="w-full flex items-center gap-2.5 text-left rounded-xl px-1 py-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
        >
          <span className="text-[10.5px] font-black tracking-wider text-white bg-brand rounded-md px-2 py-1">OPTION B</span>
          <span className="flex-1 text-[14px] font-black text-gray-900">Extract quizzes from a Canvas course</span>
          <ChevronDown className={`w-4 h-4 text-gray-700 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>
      </h3>
      <p className="mt-1 mb-0 pl-1 text-[12.5px] text-gray-600">
        Copies the questions from quizzes already in Canvas into a new Google Doc in your My Drive. Nothing in Canvas changes.
      </p>

      {open && (
        <div id={`${id}-b`} className="mt-3 space-y-3">
          <label className="block text-[13px] font-bold text-gray-800">
            Course
            {coursesBusy ? (
              <span role="status" className="mt-1.5 flex items-center gap-2 font-normal text-[12.5px] text-gray-700">
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" /> Loading your courses…
              </span>
            ) : (
              <select
                value={courseId}
                disabled={!courses || !!job}
                onChange={(e) => void chooseCourse(e.target.value)}
                className="mt-1.5 block w-full border-2 border-gray-500 rounded-xl px-3 py-2 text-[13.5px] font-normal bg-white disabled:opacity-60 focus:outline-none focus:border-brand focus-visible:ring-2 focus-visible:ring-brand"
              >
                <option value="">Choose a course</option>
                {groups.map((g) => (
                  <optgroup key={`${g.term}-${g.ended}`} label={g.ended ? `${g.term} (ended)` : g.term}>
                    {g.courses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            )}
          </label>

          {quizzesBusy && (
            <p role="status" className="m-0 flex items-center gap-2 text-[12.5px] text-gray-700">
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" /> Reading the quizzes in {course?.name ?? 'the course'}…
            </p>
          )}

          {quizzes && quizzes.length === 0 && <p className="m-0 text-[13px] text-gray-700">This course has no quizzes. Choose another course.</p>}

          {quizzes && quizzes.length > 0 && (
            <fieldset className="m-0 p-0 border-0" disabled={!!job}>
              <legend className="text-[13px] font-bold text-gray-800 mb-1.5">Quizzes to extract</legend>
              <label className="flex items-center gap-2 text-[12.5px] font-bold text-gray-800 mb-1.5">
                <input
                  type="checkbox"
                  checked={allTicked}
                  onChange={(e) => setTicked(e.target.checked ? new Set(all.map((q) => q.key)) : new Set())}
                  className="w-4 h-4 accent-brand"
                />
                Tick all ({all.length})
              </label>
              <ul className="m-0 p-0 list-none max-h-72 overflow-y-auto rounded-xl border border-gray-300 divide-y divide-gray-200">
                {all.map((q) => (
                  <li key={q.key}>
                    <label className="flex items-start gap-2.5 px-3 py-2 text-[13px] hover:bg-gray-50 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={ticked.has(q.key)}
                        onChange={(e) =>
                          setTicked((t) => {
                            const next = new Set(t)
                            if (e.target.checked) next.add(q.key)
                            else next.delete(q.key)
                            return next
                          })
                        }
                        className="mt-0.5 w-4 h-4 flex-shrink-0 accent-brand"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block font-bold text-gray-900 break-words">{q.title}</span>
                        <span className="block text-[12px] text-gray-600">{q.module ?? 'Not in a module'}</span>
                      </span>
                      <span className="flex flex-shrink-0 gap-1">
                        <span className={`text-[10px] font-black tracking-wide px-1.5 py-0.5 rounded ${KIND_TAG[q.kind].style}`}>{KIND_TAG[q.kind].label}</span>
                        {q.survey && <span className="text-[10px] font-black tracking-wide px-1.5 py-0.5 rounded bg-gray-200 text-gray-800">SURVEY</span>}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
              <p className="mt-1.5 mb-0 text-[12px] text-gray-600">
                Questions drawn from an item bank or question group are not all copied: the Doc says where to check them in Canvas.
              </p>
            </fieldset>
          )}

          {quizzes && quizzes.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void extract()}
                aria-disabled={n === 0 || !!job || disabled || undefined}
                className="px-4 py-2.5 rounded-xl bg-brand text-white font-black text-[13.5px] aria-disabled:bg-gray-300 aria-disabled:text-gray-700 aria-disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-brand"
              >
                {n === 0 ? 'Tick the quizzes to extract' : `Extract ${n === 1 ? '1 quiz' : `${n} quizzes`} to a new Google Doc`}
              </button>
              {job && (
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
            <p role="status" className="m-0 flex items-center gap-2 text-[12.5px] text-gray-700">
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              {job.done < job.total ? `Reading quiz ${Math.min(job.done + 1, job.total)} of ${job.total}…` : 'Making the Google Doc…'}
            </p>
          )}
          {stopped && <p role="status" className="m-0 text-[12.5px] text-gray-700">Extraction stopped. No Doc was made.</p>}

          {error && (
            <p className="m-0 flex items-start gap-2 rounded-lg bg-red-50 border border-red-200 p-2.5 text-[12.5px] text-red-800">
              <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" aria-hidden="true" />
              <span role="alert">
                <ErrorText message={error} />
              </span>
            </p>
          )}
        </div>
      )}
    </div>
  )
}
