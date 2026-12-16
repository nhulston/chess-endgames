import { drawSuccess } from './verification'
import { useEffect, useRef, type ReactNode } from 'react'
import { RotateCcw, Shuffle, Trophy, Flag, X } from 'lucide-react'

export function Result({
  status,
  analysis,
  retry,
  next,
  home,
}: {
  status: string
  analysis: ReactNode
  retry: () => void
  next: () => void
  home: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    dialog.current?.showModal()
  }, [])
  const [outcome, reason] = status.split(' · ')
  const passed = outcome === 'Passed' || status === drawSuccess
  const randomButton = (
    <button className={passed ? 'restart' : ''} onClick={next}>
      <Shuffle />
      Random position
    </button>
  )
  return (
    <dialog className="result" ref={dialog} aria-labelledby="result-title">
      {passed && (
        <div className="celebrate" aria-hidden="true">
          {Array.from({ length: 46 }, (_, i) => (
            <span
              key={i}
              style={{
                left: ((i * 37) % 100) + '%',
                animationDelay: ((i * 13) % 47) * 18 + 'ms',
                background: ['#93e8bc', '#ffd573', '#ae9aff', '#79beff'][i % 4],
              }}
            />
          ))}
        </div>
      )}
      <button aria-label="Close" onClick={() => dialog.current?.close()}>
        <X />
      </button>
      {passed ? <Trophy /> : <Flag />}
      <h2 id="result-title">
        {status === drawSuccess
          ? drawSuccess
          : passed
            ? 'Challenge passed!'
            : 'Challenge failed'}
      </h2>
      {reason && <p>{reason}</p>}
      {passed && randomButton}
      <button className={passed ? '' : 'restart'} onClick={retry}>
        <RotateCcw />
        Retry
      </button>
      {!passed && randomButton}
      {analysis}
      <button onClick={home}>Back to library</button>
    </dialog>
  )
}
