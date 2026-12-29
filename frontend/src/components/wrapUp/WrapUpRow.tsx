import { useState, type ReactNode } from 'react'
import { errorMessage } from '../../api/request.ts'
import { useSingleRun } from '../../lib/useSingleRun.ts'
import type { WrapUpItem } from '../../lib/wrapUp.ts'
import type { Settled } from '../../lib/wrapUpLog.ts'
import ErrorText from '../ErrorText.tsx'

export type RowTools = { busy: boolean; act: (work: () => Promise<Settled | void>) => void; settle: (settled: Settled) => void }

type Props = { item: WrapUpItem; settled?: Settled; onSettled: (settled: Settled) => void; onUndone: () => void; onSkip: () => void; children: (tools: RowTools) => ReactNode }

function WrapUpRow({ item: { title, detail, skipLabel, kind }, settled, onSettled, onUndone, onSkip, children }: Props) {
  const { busy, run } = useSingleRun()
  const [error, setError] = useState('')

  const attempt = (work: () => Promise<unknown>) =>
    void run(async () => {
      setError('')
      try {
        await work()
      } catch (failure) {
        setError(errorMessage(failure))
      }
    })

  const act = (work: () => Promise<Settled | void>) =>
    attempt(async () => {
      const result = await work()
      if (result) {
        onSettled(result)
      }
    })

  if (settled) {
    return (
      <li className="wrap-row wrap-row--settled">
        <p role="status">
          <span aria-hidden="true">✓ </span>
          {settled.text}
        </p>
        {settled.undo && (
          <button
            type="button"
            className="button button--quiet button--small"
            aria-label={`復原：${settled.text}`}
            disabled={busy}
            onClick={() =>
              attempt(async () => {
                await settled.undo?.()
                onUndone()
              })
            }
          >
            復原
          </button>
        )}
        <ErrorText message={error} />
      </li>
    )
  }
  return (
    <li className={`wrap-row reveal-row wrap-row--${kind}`}>
      <h3 className="wrap-row__title">{title}</h3>
      {detail && <p className="wrap-row__detail">{detail}</p>}
      {children({ busy, act, settle: onSettled })}
      <ErrorText message={error} />
      {skipLabel && (
        <button type="button" className="wrap-row__skip reveal-cue reveal-cue--end" aria-label={`${skipLabel}：${title}，${detail}`} onClick={onSkip}>
          <span className="reveal">{skipLabel}</span>
        </button>
      )}
    </li>
  )
}

export default WrapUpRow
