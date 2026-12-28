import { useEffect, useRef, useState } from 'react'
import type { PunchItem, PunchItemInput } from '../../api/types.ts'
import { describeDefect, guessDefectTrade, wordsFor } from '../../lib/defectWords.ts'
import type { MarkSpot } from '../../lib/photoMark.ts'
import type { HeldShot } from '../../lib/useHeldShot.ts'
import { sameTrade } from '../../lib/tradeKey.ts'
import { useUnsavedEdit } from '../../lib/unsavedEdits.ts'
import CameraBar from '../spots/CameraBar.tsx'
import MarkStage from './MarkStage.tsx'
import WordChips from './WordChips.tsx'
import { errorMessage } from '../../api/request.ts'

type Props = { room: string; shot: HeldShot; items: PunchItem[]; trades: string[]; onNext: () => void; onRetake: () => void; onClose: () => void }

type Details = { words: string[]; typed: string; chosen: string | null; mark?: MarkSpot }

const blank: Details = { words: [], typed: '', chosen: null }

function DefectDetails({ room, shot, items, trades, onNext, onRetake, onClose }: Props) {
  const [details, setDetails] = useState(blank)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const element = useRef<HTMLElement>(null)
  const picked = useRef<HTMLButtonElement>(null)

  const tradeOf = ({ words, typed, chosen }: Details) => chosen ?? guessDefectTrade(words, typed, items, trades)
  const trade = tradeOf(details)
  const listed = trade && !trades.some((known) => sameTrade(known, trade)) ? [trade, ...trades] : trades

  useEffect(() => {
    picked.current?.scrollIntoView?.({ block: 'nearest', inline: 'center' })
  }, [trade])

  function update(patch: Partial<Details>) {
    const next = { ...details, ...patch }
    const value: PunchItemInput = { location: room, description: describeDefect(next.words, next.typed), trade: tradeOf(next), photoIds: [], mark: next.mark && { photoId: 0, ...next.mark } }
    setDetails(next)
    shot.change(value)
  }

  async function finish(): Promise<boolean> {
    setBusy(true)
    setError('')
    try {
      await shot.finish()
      return true
    } catch (failure) {
      setError(`還沒存進去：${errorMessage(failure)}`)
      return false
    } finally {
      setBusy(false)
    }
  }

  const save = useUnsavedEdit({ dirty: shot.onlyHere && !busy, what: '剛拍的缺失', save: finish, element, notSent: true })

  return (
    <main ref={element} className="spot-camera walk-details">
      <CameraBar title={room} onClose={onClose} />
      <MarkStage url={shot.url} mark={details.mark} onMark={(mark) => update({ mark })} />
      <div className="spot-camera__controls">
        <WordChips label="哪裡不對" words={wordsFor(details.chosen ?? '', details.words)} picked={details.words} typed={details.typed} onPick={(words) => update({ words })} onType={(typed) => update({ typed })} />
        <div className="walk-trades" role="group" aria-label="給哪個工種">
          {listed.map((name) => {
            const chosen = sameTrade(name, trade)
            return (
              <button key={name} ref={chosen ? picked : undefined} type="button" aria-pressed={chosen} onClick={() => update({ chosen: chosen ? '' : name })}>
                {name}
              </button>
            )
          })}
        </div>
        {error && (
          <p className="spot-camera__error" role="alert">
            {error}
          </p>
        )}
        <div className="spot-camera__decide">
        <button type="button" className="button button--secondary" disabled={busy} onClick={onRetake}>
          重拍
        </button>
        <button type="button" className="button button--primary" disabled={busy} aria-busy={busy} onClick={() => void save().then((saved) => saved && onNext())}>
          {busy ? '儲存中…' : '拍下一張'}
        </button>
        </div>
      </div>
    </main>
  )
}

export default DefectDetails
