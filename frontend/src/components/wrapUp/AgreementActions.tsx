import { useState } from 'react'
import { Link } from 'react-router'
import { phoneAgreementsApi } from '../../api/phoneAgreements.ts'
import type { WrapUpAgreement } from '../../api/types.ts'
import { schedulePath } from '../../lib/casePlaces.ts'
import { formatDayRange } from '../../lib/dateText.ts'
import { phoneAgreementMessage } from '../../lib/phoneAgreements.ts'
import { datesKey } from '../../lib/wrapUp.ts'
import { skip, unskip } from '../../lib/wrapUpSkips.ts'
import LineShareLink from '../LineShareLink.tsx'
import type { RowTools } from './WrapUpRow.tsx'

type Props = { agreement: WrapUpAgreement; needsLine: boolean; needsDates: boolean; today: string; tools: RowTools }

function AgreementActions({ agreement, needsLine, needsDates, today, tools: { settle } }: Props) {
  const { id, crewName, visit } = agreement
  const [sent, setSent] = useState<Promise<unknown> | null>(null)
  const [datesRight, setDatesRight] = useState(false)
  const who = crewName.trim() || '師傅'
  const asksDates = needsDates && !datesRight && visit

  const takeSendBack = async (sending: Promise<unknown>) => {
    await sending
    await phoneAgreementsApi.untold(id)
    setSent(null)
  }

  function shared() {
    const sending = phoneAgreementsApi.told(id).catch(() => undefined)
    setSent(sending)
    if (!asksDates) {
      settle({ text: `傳給${who}，請他回一聲`, undo: () => takeSendBack(sending) })
    }
  }

  function keepDates() {
    skip(today, datesKey(id))
    setDatesRight(true)
    if (!needsLine || sent) {
      settle({
        text: `和${who}講好的，排程日期沒錯`,
        undo: async () => {
          unskip(today, datesKey(id))
          setDatesRight(false)
        },
      })
    }
  }

  return (
    <>
      {asksDates && (
        <div className="wrap-row__dates">
          <p>排程現在是 {formatDayRange(visit.startsOn, visit.endsOn)}</p>
          <div className="wrap-row__actions">
            <Link className="button button--secondary" to={schedulePath(visit.caseId, visit.id)}>
              去改日期
            </Link>
            <button type="button" className="button button--secondary" onClick={keepDates}>
              日期沒錯
            </button>
          </div>
        </div>
      )}
      {needsLine && (
        <div className="wrap-row__actions">
          <LineShareLink className={`button ${sent ? 'button--secondary' : 'button--line'}`} label={`${sent ? '再傳 LINE' : 'LINE 請他回一聲'}：${who}`} message={phoneAgreementMessage(agreement, visit)} onShared={shared}>
            {sent ? '再傳 LINE' : 'LINE 請他回一聲'}
          </LineShareLink>
        </div>
      )}
    </>
  )
}

export default AgreementActions
