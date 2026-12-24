import { type RefObject, useRef, useState } from 'react'
import type { ShiftTarget } from '../../lib/crewShift.ts'
import type { ShiftNotice } from '../../lib/shiftNotices.ts'
import { useGuardedClose } from '../../lib/unsavedEdits.ts'
import ShiftNotify from './ShiftNotify.tsx'
import ShiftPlan from './ShiftPlan.tsx'
import VisitSheet from './VisitSheet.tsx'
import '../../styles/shift-later.css'

export type ShiftStart = { target: ShiftTarget; onShifted?: () => void } | { notice: ShiftNotice }

type Props = { start: ShiftStart; today: string; opener: RefObject<HTMLElement | null>; onChanged: () => void; onClose: () => void }

function ShiftSheet({ start, today, opener, onChanged, onClose }: Props) {
  const [notice, setNotice] = useState('notice' in start ? start.notice : null)
  const finishCard = useRef<HTMLElement>(null)
  const close = useGuardedClose(finishCard, onClose)

  function shifted(saved: ShiftNotice) {
    setNotice(saved)
    if ('target' in start) {
      start.onShifted?.()
    }
    onChanged()
  }

  return (
    <VisitSheet key={notice ? 'notify' : 'plan'} title={notice ? '通知新日期' : '後面的一起順延'} opener={opener} onClose={close} tall>
      {notice ? <ShiftNotify notice={notice} today={today} onChanged={onChanged} onClose={onClose} /> : 'target' in start && <ShiftPlan target={start.target} today={today} finishCard={finishCard} onShifted={shifted} />}
    </VisitSheet>
  )
}

export default ShiftSheet
