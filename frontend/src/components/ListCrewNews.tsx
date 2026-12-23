import { Link } from 'react-router'
import { crewNewsMessage, crewNewsTitle, unseenChangeText } from '../lib/crewChanges.ts'
import { crewLabel } from '../lib/drawingUpdates.ts'
import { scheduleAnchor } from '../lib/schedule.ts'
import { shareUrl } from '../lib/share.ts'
import CrewNewsNotice from './CrewNewsNotice.tsx'
import ErrorText from './ErrorText.tsx'
import ShareActions from './ShareActions.tsx'
import type { ListCrews } from './useListCrews.ts'

function ListCrewNews({ caseId, redo, crews, finished, news, busy, error, tell, held = false }: ListCrews & { caseId: number; redo: string; held?: boolean }) {
  if (crews.length + finished.length === 0) {
    return null
  }
  if (held) {
    const waiting = [...crews, ...finished]
    return (
      <p className="muted">
        {waiting.map(crewLabel).join('、')}還沒看過修改。等業主確認這一版，再一起告訴{waiting.length > 1 ? '他們' : '他'}。
      </p>
    )
  }
  return (
    <div className="crew-news">
      {crews.map((crew) => (
        <div key={crew.id} className="crew-news">
          <CrewNewsNotice text={`${crewLabel(crew)}：${unseenChangeText(crew)}`} who={crewLabel(crew)} busy={busy} onTell={crews.length === 1 || news?.assignment.id === crew.id ? undefined : () => tell(crew)} />
          {news?.assignment.id === crew.id && <ShareActions reveal token={news.token} title={crewNewsTitle(news)} previewLabel="預覽師傅畫面" message={crewNewsMessage(news, shareUrl(news.token))} />}
        </div>
      ))}
      {finished.map((crew) => (
        <div key={crew.id} className="notice notice--warning crew-news__line">
          <span className="crew-news__text">{crewLabel(crew)}已回報完工，回報時還沒看到這些修改。{redo}</span>
          <Link className="button button--secondary button--small" to={`/cases/${caseId}?tab=schedule#${scheduleAnchor(crew.id)}`}>
            去排程請他補做
          </Link>
        </div>
      ))}
      <ErrorText message={error} />
    </div>
  )
}

export default ListCrewNews
