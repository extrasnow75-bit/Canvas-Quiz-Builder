import { useState, type ReactNode, type RefObject } from 'react'
import { ChevronRight, ExternalLink, RefreshCw, X } from 'lucide-react'
import type { ManualCheckResult } from '../types'
import { useDialogFocus } from '../hooks/useDialogFocus'

interface Props {
  isOpen: boolean
  onClose(): void
  returnFocusTo: RefObject<HTMLButtonElement | null>
  appVersion: string
}

const FORMAT_EXAMPLE = `Points: 2
1) What is the capital of France?
a) London
*b) Paris
c) Rome

Points: 3
Type: MA
2) Which are primary colors?
*a) Red
b) Green
*c) Blue

Points: 4
Type: MT
3) Match each country to its capital.
a) Japan = Tokyo
b) Kenya = Nairobi`

const TYPES: Array<[string, string]> = [
  ['(no Type line)', 'Multiple choice, or true/false when the choices are True and False'],
  ['MA', 'Multiple answer'],
  ['E', 'Essay / short answer'],
  ['F', 'Fill in the blank: answer variations, no *. Several blanks: [blank1] in the question, then a [blank1] line with its answers. A * on one choice makes that blank a dropdown'],
  ['MT', 'Matching: a) Answer = Match, then optionally Additional Distractors and the extra wrong matches'],
  ['File', 'File upload. Optional: Limit File number:, Restrict File Types:, Show on-screen calculator (or Show on-screen calculator: Scientific) (New)'],
  ['MD', 'Multiple dropdowns: [Variable] in the question, then a [Variable] line and its options, * before the correct one (Classic)'],
  ['Categorize', 'Categorization: "Category 1: Description" lines with answers under each, then Additional Distractors (New)'],
  ['Numeric', 'Numeric: fill in one or more Requirement blocks from the template. Optional: Show on-screen calculator, or Show on-screen calculator: Scientific (New)'],
  ['[ordering]', 'Ordering: [ordering] #) Question, the items as 1. 2. 3. in the correct order, then [ordering] (New)'],
  ['[stimulus]', 'Passage: [stimulus] Title, the passage, then [stimulus]. Uploaded as a text item (Classic); add it by hand in New Quizzes'],
  ['[hot spot]', 'Hot spot: listed for you to build in Canvas, where the area is drawn on the image (New)'],
  ['Text only', 'Text to display: … (Classic)'],
  ['Feedback', 'Optional, under the question: Feedback for answer a:, General feedback:, Correct answer feedback:, Incorrect answer feedback:'],
  ['Quiz type: Survey', 'Under the quiz title: a survey, with no correct answers. Also Quiz type: Graded survey. Classic Quizzes only'],
]

/**
 * The eCampus reference documents live in one shared Drive folder, so documents can be added or
 * swapped without a new version of the app. drive.google.com is on the link allowlist.
 */
const REFERENCE_FOLDER_URL = 'https://drive.google.com/drive/folders/1_FpLDLQJFXBKk3Rf1HXsM9l3bXMy40rF?usp=sharing'

/**
 * The KB article for this app. For now it is the draft in Google Docs; it will move to a
 * Confluence article. When it does, put the Confluence link here (its host,
 * boisestateecampus.atlassian.net, is already on the allowlist in electron/ipc/externalLinks.ts)
 * and change KB_ARTICLE_NOTE.
 */
const KB_ARTICLE_URL = 'https://docs.google.com/document/d/1GVoxneYG-xRp5-I20A6v6kXb3_FANJQydGs4NVlYMCk/edit?tab=t.0'
const KB_ARTICLE_NOTE = 'How to set up and use the app. This is a Google Doc for now; it will be updated to a Confluence article soon.'

/** The eCampus quiz template ("Template Quiz"), shared within Boise State. docs.google.com is on the link allowlist. */
const QUIZ_TEMPLATE_URL = 'https://docs.google.com/document/d/140akYR1xZSXZq-2mk0zt5LP0uDtKmCth9BX8Hfs73Bo/edit?tab=t.0#heading=h.qet84pprm5t9'

/**
 * The revised Template Quiz (December 2026): the question layouts this version of the app reads,
 * including several blanks, feedback, ordering, passages, hot spots and surveys. A draft for now, with a
 * shortcut in the reference folder; when it replaces the Template Quiz, point QUIZ_TEMPLATE_URL at it.
 */
const REVISED_TEMPLATE_URL = 'https://docs.google.com/document/d/1paArYgINZQW2fwsV5gFGH8bF7xUMbu4BvhbNIfzN77U/edit'

/** Where people report bugs and ask for improvements. docs.google.com is on the link allowlist. */
const SUGGESTIONS_DOC_URL = 'https://docs.google.com/document/d/1qblbT2hRB1900n6Kzc9WkYCT8o_W583pu_UPZtWOpZ4/edit?tab=t.0'

const SECTION_H = 'm-0 mb-3 text-xs font-black text-gray-600 uppercase tracking-[0.2em]'
const LINK = 'text-blue-700 underline underline-offset-2 hover:text-blue-900'

/** A section that opens and closes with a caret. Closed to start, so the panel can be scanned. */
function Dropdown({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <details className="group bg-gray-50 border border-gray-200 rounded-2xl">
      <summary className="flex items-center gap-2 cursor-pointer list-none [&::-webkit-details-marker]:hidden px-4 py-3 rounded-2xl hover:bg-gray-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand">
        <ChevronRight className="w-4 h-4 flex-shrink-0 text-gray-700 transition-transform group-open:rotate-90" aria-hidden="true" />
        <span className="text-sm font-black text-gray-900">{title}</span>
        {note && <span className="ml-auto text-[10.5px] font-black uppercase tracking-wider text-gray-600">{note}</span>}
      </summary>
      <div className="px-4 pb-4 pt-1 space-y-3 text-sm text-gray-700">{children}</div>
    </details>
  )
}

function LinkCard({ href, title, detail }: { href: string; title: string; detail?: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="flex items-center justify-between gap-3 p-4 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-2xl transition group focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
    >
      <span className="min-w-0">
        <b className="block text-sm text-blue-900">{title}</b>
        {detail && <small className="block text-xs text-gray-700 mt-0.5">{detail}</small>}
      </span>
      <ExternalLink className="w-4 h-4 flex-shrink-0 text-blue-700" aria-hidden="true" />
      <span className="sr-only">(opens in your browser)</span>
    </a>
  )
}

/** A drawer from the right: updates, setup, reference material, the format, and the AI model. */
export function HelpCenter({ isOpen, onClose, appVersion }: Props) {
  const panelRef = useDialogFocus<HTMLDivElement>(isOpen, onClose)
  const [check, setCheck] = useState<ManualCheckResult | 'checking' | null>(null)

  if (!isOpen) return null

  const runCheck = async () => {
    if (check === 'checking') return
    setCheck('checking')
    setCheck(await window.api.app.checkUpdateNow().catch(() => ({ state: 'check-failed', current: appVersion }) as ManualCheckResult))
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-black/20 backdrop-blur-sm" aria-hidden="true" onClick={onClose} />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="help-title"
        className="relative w-full sm:w-[420px] h-full bg-white shadow-2xl flex flex-col"
      >
        <div className="px-6 py-5 border-b border-gray-100 flex items-center justify-between">
          <div>
            <h2 id="help-title" className="m-0 text-xl font-black text-gray-900 tracking-tight uppercase">
              Help Center
            </h2>
            <p className="m-0 text-[10px] font-black text-blue-700 uppercase tracking-widest">IDS Toolkit</p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close Help Center"
            className="p-2 rounded-full text-gray-600 hover:text-gray-900 hover:bg-gray-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
          >
            <X className="w-6 h-6" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-8">
          {/* Updates first, so "am I on the current version?" is answered without reading past anything. */}
          <section aria-labelledby="help-updates">
            <h3 id="help-updates" className={SECTION_H}>Version &amp; updates</h3>
            <div className="p-4 bg-gray-50 border border-gray-200 rounded-2xl space-y-3 text-sm text-gray-700">
              <p className="m-0">
                You are running <b className="text-gray-900">version {appVersion || '—'}</b>. The app checks for a newer version each time it
                starts and shows a bar across the top of the window if there is one. Updates are never installed automatically.
              </p>
              <div className="flex flex-wrap items-start gap-2">
                <button
                  onClick={() => void runCheck()}
                  aria-disabled={check === 'checking' || undefined}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-bold focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 ${
                    check === 'checking' ? 'bg-gray-200 text-gray-700 cursor-wait' : 'bg-brand text-white hover:bg-brand-dark'
                  }`}
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${check === 'checking' ? 'animate-spin' : ''}`} aria-hidden="true" />
                  {check === 'checking' ? 'Checking…' : 'Check for updates'}
                </button>
                <button
                  onClick={() => void window.api.app.openReleases()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-gray-400 bg-white px-3 py-1.5 text-sm font-bold text-gray-700 hover:bg-gray-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                >
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  View all versions on GitHub
                  <span className="sr-only">(opens in your browser)</span>
                </button>
              </div>
              <div role="status" aria-live="polite">
                {check !== null && check !== 'checking' && check.state === 'up-to-date' && (
                  <p className="m-0 font-bold text-green-800">You’re up to date: v{check.current} is the latest version.</p>
                )}
                {check !== null && check !== 'checking' && check.state === 'update-available' && (
                  <p className="m-0 font-bold text-blue-900">
                    Version {check.latest} is available. Use <b>View all versions on GitHub</b> to download it.
                  </p>
                )}
                {check !== null && check !== 'checking' && check.state === 'check-failed' && (
                  <p className="m-0 font-bold text-amber-800">
                    Couldn’t reach GitHub, so this could not be checked. Try again, or open the versions page.
                  </p>
                )}
              </div>
            </div>
          </section>

          <section aria-labelledby="help-setup">
            <h3 id="help-setup" className={SECTION_H}>Setup</h3>
            <div className="space-y-2.5">
              <Dropdown title="Google sign-in">
                <p className="m-0 p-3 bg-blue-50 border border-blue-200 rounded-xl text-blue-900">
                  <b>Google sign-in is open to a limited list of users.</b> To be added to the list, email{' '}
                  <b className="select-text">gregsnow@boisestate.edu</b>.
                </p>
                <ul className="list-disc pl-5 space-y-1.5 m-0">
                  <li>
                    <b className="text-gray-900">Google shows a warning the first time you sign in.</b> Choose <b>Advanced</b>, then{' '}
                    <b>Go to Canvas Quiz Builder</b>. The app has not been through Google’s public review, which internal use does not need.
                  </li>
                  <li>
                    <b className="text-gray-900">On the Google screen that asks what to allow, tick every box.</b> The app needs to read your
                    Google Drive and edit Google Docs. If a box is left unticked, it asks you to sign in again.
                  </li>
                  <li>
                    <b className="text-gray-900">Google asks you to sign in again about once a week.</b> That is expected: Google ends sign-ins
                    weekly for apps still in testing. Open Initial setup and choose Sign in with Google.
                  </li>
                </ul>
              </Dropdown>

              <Dropdown title="Canvas setup">
                <p className="m-0 font-black text-gray-900">How to generate a Canvas access token</p>
                <ol className="list-decimal pl-5 space-y-1 m-0">
                  <li>Log into Canvas.</li>
                  <li>
                    Go to <b>Account → Settings</b>.
                  </li>
                  <li>
                    Scroll to <b>Approved Integrations</b>.
                  </li>
                  <li>
                    Click <b>+ New Access Token</b>.
                  </li>
                  <li>
                    Give it a name and click <b>Generate Token</b>.
                  </li>
                  <li>Copy the token and paste it into the app.</li>
                </ol>
                <p className="m-0 text-xs text-gray-600">
                  Source:{' '}
                  <a
                    href="https://community.instructure.com/en/kb/articles/662901-how-do-i-manage-api-access-tokens-in-my-user-account"
                    target="_blank"
                    rel="noreferrer"
                    className={LINK}
                  >
                    How do I manage API access tokens in my user account?
                  </a>
                </p>
              </Dropdown>

              <Dropdown title="AI setup" note="Optional">
                <p className="m-0">
                  Only needed for the Gemini features: laying out questions the app’s rules could not fix, and changes you describe in plain
                  English. Everything else works without a key.
                </p>
                <p className="m-0 font-black text-gray-900">How to get a Gemini API key</p>
                <ol className="list-decimal pl-5 space-y-1 m-0">
                  <li>
                    Go to{' '}
                    <a href="https://aistudio.google.com" target="_blank" rel="noreferrer" className={LINK}>
                      Google AI Studio
                    </a>
                    .
                  </li>
                  <li>Sign in with your Google or SSO account, such as your Boise State University email.</li>
                  <li>
                    Create the key:
                    <ol className="list-[lower-alpha] pl-5 space-y-1 mt-1">
                      <li>
                        Click <b>Get API key</b> on the left.
                      </li>
                      <li>
                        Click the <b>Create API key</b> button.
                      </li>
                    </ol>
                  </li>
                  <li>A string of letters and numbers appears. Copy it immediately.</li>
                  <li>Go back to the app and paste it into Initial setup.</li>
                </ol>
                <p className="m-0 text-xs text-gray-600">
                  Source:{' '}
                  <a
                    href="https://docs.google.com/document/d/1Ce1gOTozOD3TGd8ntPz3oEWJjU-Y07K2akuIJHXnzHk/edit?tab=t.0#heading=h.xaazhwt982j4"
                    target="_blank"
                    rel="noreferrer"
                    className={LINK}
                  >
                    What a Gemini API Key Is, and How and Why to Get One
                  </a>
                </p>
              </Dropdown>
            </div>
          </section>

          <section aria-labelledby="help-resources">
            <h3 id="help-resources" className={SECTION_H}>Resources &amp; training</h3>
            <div className="space-y-2.5">
              <LinkCard href={KB_ARTICLE_URL} title="Canvas Quiz Builder — KB Article" detail={KB_ARTICLE_NOTE} />
              <LinkCard
                href={REFERENCE_FOLDER_URL}
                title="Quiz reference documents (Google Drive folder)"
                detail="The Classic and New Quizzes templates, the Template Quiz (revised draft), the Quiz Questions Extraction Template, converting numbered lists, the Classic and New Quizzes comparison, and how the app fixes poor formatting."
              />
            </div>
          </section>

          <section aria-labelledby="help-extract">
            <h3 id="help-extract" className={SECTION_H}>Extract quizzes from a Canvas course</h3>
            <div className="space-y-2.5">
              <Dropdown title="How Option B in step 1 works">
                <p className="m-0">
                  In step 1, open <b className="text-gray-900">Option B: Extract quizzes from a Canvas course</b>. Choose the course, tick
                  the quizzes, and choose <b className="text-gray-900">Extract N quizzes to a new Google Doc</b>. The app extracts the
                  questions, Classic or New, into a new Doc in your My Drive in the template layout, then reads that Doc in step 1 as if you
                  had chosen it in Option A. Nothing in Canvas changes.
                </p>
                <p className="m-0 text-xs text-gray-600">
                  Use it to move quizzes to another course, or between Classic and New Quizzes. Step 4 marks the course the quizzes came
                  from: uploading to it makes second copies. Up to 200 quizzes can be extracted at a time. Questions drawn from an item
                  bank or question group can’t all be extracted; the app and the Doc say which quizzes to check in Canvas.
                </p>
              </Dropdown>
            </div>
          </section>

          <section aria-labelledby="help-format">
            <h3 id="help-format" className={SECTION_H}>Question types &amp; formatting</h3>
            <div className="space-y-2.5">
              <Dropdown title="How to format questions">
                <p className="m-0">
                  Use the{' '}
                  <a href={QUIZ_TEMPLATE_URL} target="_blank" rel="noreferrer" className={LINK}>
                    eCampus quiz template<span className="sr-only"> (opens in your browser)</span>
                  </a>
                  . <b className="text-gray-900">Points:</b> and <b className="text-gray-900">Type:</b> go above each
                  question, the question starts with its number and a parenthesis, and an asterisk goes <b className="text-gray-900">before</b> the
                  letter of each correct answer.
                </p>
                <pre className="m-0 bg-white border border-gray-200 rounded-xl p-3 text-[12px] font-mono text-gray-900 whitespace-pre-wrap select-text">
                  {FORMAT_EXAMPLE}
                </pre>
                <p className="m-0 text-xs text-gray-600">
                  The{' '}
                  <a href={REVISED_TEMPLATE_URL} target="_blank" rel="noreferrer" className={LINK}>
                    revised Template Quiz<span className="sr-only"> (opens in your browser)</span>
                  </a>{' '}
                  has the newer layouts, which this version of the app reads. A quiz questions document from Canvas Extractor Tools
                  uses them too, and can be read as it is.
                </p>
                <p className="m-0 text-xs text-gray-600">
                  Automatic numbering in Google Docs is fine: the app reads the numbers Docs shows.
                </p>
                <p className="m-0 text-xs text-gray-600">
                  <b className="text-gray-900">A Doc with tabs.</b> Step 1 lists the tabs with ticks, and every tab with questions starts ticked,
                  so quizzes on separate tabs upload together. A Reformatted questions tab is listed under the tab it was made from, and is
                  ticked in its place; tick one or the other, never both, so no quiz is uploaded twice. Step 3 fixes one tab at a time.
                </p>
              </Dropdown>
              <Dropdown title="Bold, italics and other text formatting">
                <p className="m-0">
                  <b className="text-gray-900">Bold</b>, <i>italics</i>, <u>underline</u>, superscript (x²) and subscript (H₂O) in the
                  Doc go to Canvas in the question, the choices of multiple choice, multiple answer and ordering questions, and the
                  feedback. Step 2 shows them as Canvas will get them. Colour, font and size are not sent.
                </p>
                <p className="m-0">
                  <b className="text-gray-900">Bulleted lists</b> in the question text go to Canvas as lists, nested as in the Doc. Put
                  them after the question line and before the first choice. Answer choices still need their letters, a) b) c), even if
                  you type them as a list. Numbered lists inside a question aren’t supported: a line starting “1.” or “2)” starts a new
                  question, so use bullets instead.
                </p>
                <p className="m-0">
                  Canvas can’t format matching pairs, dropdown choices or categories, so those go as plain text, with a note in step
                  3. New Quizzes also sends the text of a fill in the blank question (bullets included), and the True and False choices, plain.
                </p>
                <p className="m-0">
                  Some formatting is left out on purpose, with a note in step 3. A correct answer that is entirely bold or underlined
                  is how the answer was marked, and would give it away to students. When every choice is bold, or most questions in a
                  quiz are entirely bold, italic or underlined, that is the Doc’s style rather than emphasis.
                </p>
                <p className="m-0 text-xs text-gray-600">
                  For accessibility: most screen readers don’t announce bold or italics, so make sure the words carry the meaning.
                  “Which is <b className="text-gray-900">not</b> a mammal?” works because “not” is read aloud. Don’t write questions that
                  point at formatting (“the underlined word”); name the words instead. Superscript and subscript may be read as plain
                  digits, so add words where it matters (“x squared”). Use underline sparingly: students can mistake it for a link.
                </p>
              </Dropdown>

              <Dropdown title="Question types">
                <table className="w-full text-[12.5px] border-collapse">
                  <tbody>
                    {TYPES.map(([code, meaning]) => (
                      <tr key={code} className="border-t border-gray-200 align-top">
                        <th scope="row" className="text-left font-black text-gray-900 py-1.5 pr-3 whitespace-nowrap">
                          {code}
                        </th>
                        <td className="py-1.5">{meaning}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Dropdown>
            </div>
          </section>

          <section aria-labelledby="help-suggest" className="pt-8 border-t border-gray-100">
            <h3 id="help-suggest" className={SECTION_H}>Find bugs? Have improvement requests?</h3>
            <LinkCard href={SUGGESTIONS_DOC_URL} title="App Suggestions Document" />
          </section>

          <section aria-labelledby="help-ai">
            <div className="p-4 bg-gray-50 border border-gray-200 rounded-2xl text-sm text-gray-700">
              <h3 id="help-ai" className="m-0 mb-2 text-sm font-black text-gray-900">AI model used</h3>
              <p className="m-0">
                <b className="text-gray-900">gemini-3.8-flash</b>, only when you ask for it: laying out questions the app’s rules could not fix,
                and changes you describe in plain English. Its changes go into the <b className="text-gray-900">Reformatted questions</b> tab, highlighted in light orange.
              </p>
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}
