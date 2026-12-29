import { crewScheduleMessage } from '../../lib/crews.ts'
import { formatNearDateTime } from '../../lib/format.ts'
import { shareUrl } from '../../lib/share.ts'
import type { CrewLink } from '../../lib/useCrewLink.ts'
import CrewFold from './CrewFold.tsx'
import CrewLinkPanel from './CrewLinkPanel.tsx'

type Props = { link: CrewLink; name: string; token: string; lastOpenedAt: string | null; open: boolean; onOpenChange: (open: boolean) => void }

function CrewScheduleLink({ link, name, token, lastOpenedAt, open, onOpenChange }: Props) {
  const status = lastOpenedAt ? `師傅 ${formatNearDateTime(lastOpenedAt)} 看過行程` : '師傅還沒開行程連結'
  return (
    <CrewFold label="師傅的行程連結" title={`${name}的行程連結`} status={token ? status : '還沒產生'} open={open} onOpenChange={onOpenChange}>
      <p className="hint">列出所有案子的進場，不會顯示金額、業主姓名電話或其他師傅的電話。</p>
      <CrewLinkPanel
        link={link}
        token={token}
        title={`傳${name}的行程`}
        message={token && crewScheduleMessage(name, shareUrl(token))}
        makeLabel="產生行程連結"
        renewWarning="重新產生後，舊的行程連結和已訂閱的行事曆都會失效，師傅要重新訂閱。"
      />
    </CrewFold>
  )
}

export default CrewScheduleLink
