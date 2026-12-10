import { ChevronDown } from 'lucide-react'

/**
 * The heading of one of step 1's options ("OPTION A · Use a Google Doc"), as a button that opens
 * and closes it, with the caret on the right. Its description stays visible when it is closed.
 */
export function OptionHeader(props: { letter: 'A' | 'B'; title: string; description: string; open: boolean; controls: string; onToggle(): void; note?: React.ReactNode }) {
  return (
    <div>
      <h3 className="m-0">
        <button
          type="button"
          aria-expanded={props.open}
          aria-controls={props.controls}
          onClick={props.onToggle}
          className="w-full flex items-center gap-2.5 text-left rounded-xl px-1 py-1 hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
        >
          <span className="text-[10.5px] font-black tracking-wider text-white bg-brand rounded-md px-2 py-1">OPTION {props.letter}</span>
          <span className="flex-1 text-[14px] font-black text-gray-900">{props.title}</span>
          <ChevronDown className={`w-4 h-4 flex-shrink-0 text-gray-700 transition-transform ${props.open ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>
      </h3>
      <p className="mt-1 mb-0 pl-1 text-[12.5px] text-gray-600">{props.description}</p>
      {props.note}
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
