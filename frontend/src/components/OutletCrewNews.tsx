import { crewNewsMessage, crewNewsTitle, unseenChangeText } from '../lib/crewChanges.ts'
import { crewLabel } from '../lib/drawingUpdates.ts'
import { shareUrl } from '../lib/share.ts'
import CrewNewsNotice from './CrewNewsNotice.tsx'
import ErrorText from './ErrorText.tsx'
import ShareActions from './ShareActions.tsx'
import type { OutletCrews } from './useOutletCrews.ts'

function OutletCrewNews({ crews, news, busy, error, tell }: OutletCrews) {
  if (crews.length === 0) {
    return null
  }
  return (
    <div className="crew-news">
      {crews.map((crew) => (
        <div key={crew.id} className="crew-news">
          <CrewNewsNotice text={`${crewLabel(crew)}：${unseenChangeText(crew)}`} who={crewLabel(crew)} busy={busy} onTell={crews.length === 1 || news?.assignment.id === crew.id ? undefined : () => tell(crew)} />
          {news?.assignment.id === crew.id && <ShareActions reveal token={news.token} title={crewNewsTitle(news)} previewLabel="預覽師傅畫面" message={crewNewsMessage(news, shareUrl(news.token))} />}
        </div>
      ))}
      <ErrorText message={error} />
    </div>
  )
}

export default OutletCrewNews
