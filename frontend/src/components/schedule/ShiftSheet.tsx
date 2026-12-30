import { type RefObject, useRef, useState } from 'react'
import type { ShiftNotice } from '../../api/types.ts'
import type { ShiftTarget } from '../../lib/crewShift.ts'
import { useGuardedClose } from '../../lib/unsavedEdits.ts'
import ShiftNotify from './ShiftNotify.tsx'
import ShiftPlan from './ShiftPlan.tsx'
import VisitSheet from './VisitSheet.tsx'
import '../../styles/shift-later.css'

export type ShiftStart = { target: ShiftTarget; onShifted?: () => void; onUndone?: () => void } | { notice: ShiftNotice }

type Props = { start: ShiftStart; today: string; opener: RefObject<HTMLElement | null>; onChanged: () => void; onTold: () => void; onClose: () => void }

function ShiftSheet({ start, today, opener, onChanged, onTold, onClose }: Props) {
  const [notice, setNotice] = useState('notice' in start ? start.notice : null)
  const typing = useRef<HTMLElement>(null)
  const close = useGuardedClose(typing, onClose)

  function shifted(saved: ShiftNotice) {
    setNotice(saved)
    if ('target' in start) {
      start.onShifted?.()
    }
    onChanged()
  }

  function undone() {
    if ('target' in start) {
      start.onUndone?.()
    }
    onChanged()
  }

  return (
    <VisitSheet key={notice ? 'notify' : 'plan'} title={notice ? '通知新日期' : '後面的一起順延'} opener={opener} onClose={close} tall>
      {notice ? <ShiftNotify notice={notice} today={today} typing={typing} onChanged={undone} onTold={onTold} onClose={onClose} /> : 'target' in start && <ShiftPlan target={start.target} today={today} typing={typing} onShifted={shifted} />}
    </VisitSheet>
  )
}

export default ShiftSheet
