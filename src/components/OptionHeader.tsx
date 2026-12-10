import { ChevronDown } from 'lucide-react'

/**
 * One of step 1's options ("OPTION A · Use a Google Doc") as a card: the heading is a button that
 * opens and closes it, with the caret on the right, and its description shows even when closed.
 * The panel (children) is always in the page, hidden while closed, so aria-controls always points
 * at something.
 */
export function OptionHeader(props: {
  letter: 'A' | 'B'
  title: string
  description: string
  open: boolean
  controls: string
  onToggle(): void
  note?: React.ReactNode
  children?: React.ReactNode
}) {
  return (
    <div className={`rounded-xl border-2 ${props.open ? 'border-brand' : 'border-gray-300'} bg-white`}>
      <h3 className="m-0">
        <button
          type="button"
          aria-expanded={props.open}
          aria-controls={props.controls}
          onClick={props.onToggle}
          className="w-full flex items-center gap-2.5 text-left rounded-[10px] px-3 pt-2.5 pb-1 hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
        >
          <span className="text-[10.5px] font-black tracking-wider text-white bg-brand rounded-md px-2 py-1 flex-shrink-0">OPTION {props.letter}</span>
          <span className="flex-1 text-[14px] font-black text-gray-900">{props.title}</span>
          <span className="flex items-center gap-1 text-[12px] font-bold text-brand flex-shrink-0">
            <span className="max-sm:sr-only">{props.open ? 'Close' : 'Open'}</span>
            <ChevronDown className={`w-4 h-4 transition-transform ${props.open ? 'rotate-180' : ''}`} aria-hidden="true" />
          </span>
        </button>
      </h3>
      <div className="px-3 pb-3">
        <p className="mt-0.5 mb-0 text-[12.5px] text-gray-600">{props.description}</p>
        {props.note}
        {props.children && <div className={props.open ? 'mt-3' : ''}>{props.children}</div>}
      </div>
    </div>
  )
}

const KEY = 'quizCreator.step1Option'

/** The option last used to get questions, so step 1 opens on it next time. Null the first time. */
export function lastOption(): 'a' | 'b' | null {
  try {
    const v = localStorage.getItem(KEY)
    return v === 'a' || v === 'b' ? v : null
  } catch {
    return null
  }
}

export function rememberOption(option: 'a' | 'b'): void {
  try {
    localStorage.setItem(KEY, option)
  } catch {
    // Only a convenience: step 1 just starts closed.
  }
}
