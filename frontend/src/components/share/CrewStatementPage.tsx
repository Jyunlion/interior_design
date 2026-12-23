import type { CrewStatementShare } from '../../api/types.ts'
import CrewStatementReply from './CrewStatementReply.tsx'
import CrewStatementView from './CrewStatementView.tsx'
import '../../styles/crew-link.css'

function CrewStatementPage({ token, view, onUpdated }: { token: string; view: CrewStatementShare; onUpdated: (view: CrewStatementShare) => void }) {
  return (
    <CrewStatementView statement={view.statement}>
      <CrewStatementReply token={token} view={view} onUpdated={onUpdated} />
    </CrewStatementView>
  )
}

export default CrewStatementPage
