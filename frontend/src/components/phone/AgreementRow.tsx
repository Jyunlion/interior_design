import { Link } from 'react-router'
import { phoneAgreementsApi } from '../../api/phoneAgreements.ts'
import type { PhoneAgreement, PhoneAgreementVisit } from '../../api/types.ts'
import { formatNearDateTime } from '../../lib/format.ts'
import { phoneAgreementLabels, phoneAgreementMessage, visitChoiceText } from '../../lib/phoneAgreements.ts'
import LineShareLink from '../LineShareLink.tsx'
import { useRowMenu } from '../useRowMenu.tsx'
import { schedulePath } from '../../lib/casePlaces.ts'

type Props = { agreement: PhoneAgreement; visit: PhoneAgreementVisit | null; crewNow: string; showsVisit: boolean; onChanged: () => void }

function AgreementRow({ agreement, visit, crewNow, showsVisit, onChanged }: Props) {
  const { id, kind, text, crewName, agreedAt, toldAt } = agreement
  const earlierCrew = !showsVisit && crewName !== crewNow ? crewName.trim() : ''
  const { menu, confirm } = useRowMenu({
    subject: text,
    bare: true,
    remove: {
      label: `「${text}」`,
      consequence: '確認紀錄和搜尋裡也會不見。',
      onDelete: async () => {
        await phoneAgreementsApi.remove(id)
        onChanged()
      },
    },
  })
  return (
    <li className="agreement">
      <div className="agreement__said">
        <span className="agreement__kind">{phoneAgreementLabels[kind]}</span>
        <span className="agreement__text">{text}</span>
      </div>
      <p className="muted">{[earlierCrew && `和${earlierCrew}講的`, formatNearDateTime(agreedAt), toldAt ? `${formatNearDateTime(toldAt)} 傳過 LINE` : '還沒傳 LINE'].filter(Boolean).join('・')}</p>
      {showsVisit && visit && (
        <Link className="agreement__visit" to={schedulePath(visit.caseId, visit.id)}>
          {visitChoiceText(visit)} ›
        </Link>
      )}
      <div className="agreement__actions">
        {!earlierCrew && (
          <LineShareLink
            className="button button--secondary button--small"
            label={`傳 LINE 給師傅：${text}`}
            message={phoneAgreementMessage(agreement, visit)}
            onShared={() => void phoneAgreementsApi.told(id).then(onChanged, () => undefined)}
          >
            {toldAt ? '再傳 LINE' : '傳 LINE'}
          </LineShareLink>
        )}
        {menu}
      </div>
      {confirm}
    </li>
  )
}

export default AgreementRow
