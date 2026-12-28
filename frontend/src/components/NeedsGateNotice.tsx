import { useEffect, useRef } from 'react'
import { Link } from 'react-router'
import { mustsText, needTitle, plannedLabel } from '../lib/needs.ts'
import { revealMessage } from '../lib/reveal.ts'
import type { NeedsGate } from '../lib/useNeedsGate.ts'
import ErrorText from './ErrorText.tsx'
import LoadRetryNotice from './LoadRetryNotice.tsx'
import '../styles/needs.css'
import { needsPath } from '../lib/casePlaces.ts'

type Props = { gate: NeedsGate; caseId: number; document: string; from: 'proposals' | 'quotes'; onSend: () => void }

function NeedsGateNotice({ gate, caseId, document, from, onSend }: Props) {
  const element = useRef<HTMLDivElement>(null)
  const { shown, asked, open } = gate

  useEffect(() => {
    if (shown) {
      revealMessage(element.current)
    }
  }, [shown, asked])

  function send() {
    gate.close()
    onSend()
  }

  if (gate.failed) {
    return <LoadRetryNotice text={`需求清單沒載入，不確定業主「一定要」的都排進這份${document}了，所以還沒送出。`} onRetry={() => void gate.guard(onSend)} skipLabel="不檢查，照樣傳" onSkip={send} />
  }
  if (!shown) {
    return null
  }
  return (
    <div ref={element} className="notice notice--warning stack" role="alert">
      <p>{open.length > 0 ? `業主${mustsText(open)}的需求，還有 ${open.length} 項沒處理。先確認這份${document}有沒有做到：` : `需求都處理好了，可以傳這份${document}。`}</p>
      <ul className="need-gate">
        {open.map((need) => (
          <li key={need.id}>
            <span>
              {needTitle(need)}
              {need.landings && '（接的東西刪掉了）'}
            </span>
            <button type="button" className="button button--secondary button--small" aria-label={`${plannedLabel(need)}：${needTitle(need)}`} onClick={() => void gate.plan(need.id)}>
              {plannedLabel(need)}
            </button>
          </li>
        ))}
      </ul>
      <ErrorText message={gate.error} />
      <div className="button-row button-row--split">
        <Link className="button button--secondary" to={needsPath(caseId, from)}>
          去需求清單
        </Link>
        <button type="button" className={`button ${open.length > 0 ? 'button--quiet' : 'button--primary'}`} onClick={send}>
          {open.length > 0 ? '照樣傳' : '繼續傳'}
        </button>
      </div>
    </div>
  )
}

export default NeedsGateNotice
