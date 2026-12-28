import { useState } from 'react'
import type { Case, KeyHolder } from '../../api/types.ts'
import { handoverMessages, type HandoverMessage, type HandoverSide, type KeyCrew, type WaitingHandover } from '../../lib/keyHandovers.ts'
import { holderName } from '../../lib/siteKeys.ts'
import ShareActions from '../ShareActions.tsx'

const sideNames: Record<HandoverSide, string> = { taker: '拿的人', giver: '給的人' }

type PhoneProps = { about: KeyCrew; called: string; written: boolean; onChange: (written: boolean) => void }

function PhoneChoice({ about, called, written, onChange }: PhoneProps) {
  if (!about.phone) {
    return <p className="hint">排程和通訊錄都沒有{called}的電話，訊息改請對方跟你約時間。</p>
  }
  return (
    <label className="checkbox">
      <input type="checkbox" checked={written} onChange={(event) => onChange(event.target.checked)} />
      <span>
        寫上{called}的電話 <span className="key-phone">{about.phone}</span>
      </span>
    </label>
  )
}

type Props = { caseData: Case; handover: WaitingHandover; crewOf: (holder: KeyHolder) => KeyCrew }

function HandoverMessages({ caseData, handover, crewOf }: Props) {
  const [without, setWithout] = useState<HandoverSide[]>([])
  const messages = handoverMessages(caseData, handover, crewOf)

  function card({ side, to, about, message }: HandoverMessage) {
    const written = !without.includes(side)
    const text = message(written)
    return (
      <ShareActions
        key={side}
        title={`傳給${holderName(to)}（${sideNames[side]}）`}
        message={text}
        previewLabel={to.kind === 'crew' ? '預覽師傅畫面' : undefined}
        lineLabel={`LINE 傳給${holderName(to)}`}
        extra={
          <>
            <p className="key-message">{text}</p>
            {about && <PhoneChoice about={about} called={holderName({ kind: 'crew', name: about.name })} written={written} onChange={(on) => setWithout(on ? without.filter((other) => other !== side) : [...without, side])} />}
          </>
        }
      />
    )
  }

  return (
    <>
      {messages.some(({ about }) => about?.phone) && <p className="hint">電話只寫在你自己傳的 LINE 裡，不想給就取消勾選。</p>}
      {messages.map(card)}
    </>
  )
}

export default HandoverMessages
