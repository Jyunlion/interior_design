import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import type { Case, Proposal } from '../../api/types.ts'
import { formatNearDate, formatNearDateTime } from '../../lib/format.ts'
import { openedLabel } from '../../lib/linkOpens.ts'
import { chosenText, decidedInPerson, newestVersions, reactionSummary, starterProposal } from '../../lib/proposals.ts'
import { presentPath } from '../../lib/proposalSlides.ts'
import ActionBar from '../ActionBar.tsx'
import EmptySketch from '../EmptySketch.tsx'
import SketchTiles, { type SketchTile } from '../SketchTiles.tsx'
import ErrorText from '../ErrorText.tsx'
import StatusBadge from '../StatusBadge.tsx'
import '../../styles/proposal-list.css'
import { casePageApi } from '../../api/casePage.ts'
import { designApi } from '../../api/design.ts'
import { errorMessage } from '../../api/request.ts'
import type { FindOpen } from '../../lib/useLinkOpens.ts'
import { useLinkOpens } from '../../lib/useLinkOpens.ts'

function statusLine(proposal: Proposal, findOpen: FindOpen): string {
  if (proposal.status === 'confirmed') {
    const parts = [`${proposal.confirmedBy} ${chosenText(proposal)}`, reactionSummary(proposal.options), formatNearDateTime(proposal.confirmedAt)]
    return parts.filter(Boolean).join('・')
  }
  if (proposal.status === 'asked') {
    return [`${proposal.askedBy} 想再調整`, reactionSummary(proposal.options), formatNearDateTime(proposal.askedAt)].filter(Boolean).join('・')
  }
  if (decidedInPerson(proposal)) {
    return [chosenText(proposal), reactionSummary(proposal.options), formatNearDateTime(proposal.inPersonAt ?? null)].filter(Boolean).join('・')
  }
  if (proposal.superseded && proposal.status === 'sent') {
    return ''
  }
  return proposal.status === 'sent' ? openedLabel(findOpen('proposal', proposal.id)) : `${formatNearDate(proposal.updatedAt)} 修改`
}

function statusLabel(proposal: Proposal): string | undefined {
  if (proposal.superseded && proposal.status === 'sent') {
    return '已換新版'
  }
  return decidedInPerson(proposal) ? '當面選定' : undefined
}

function ProposalLink({ proposal, findOpen }: { proposal: Proposal; findOpen: FindOpen }) {
  return (
    <Link className="group__link" to={`/proposals/${proposal.id}`}>
      <span className="group__main">
        <span className="group__title">
          {proposal.title}（第 {proposal.version} 版） <StatusBadge status={proposal.status} label={statusLabel(proposal)} />
        </span>
        <span className="muted">{statusLine(proposal, findOpen)}</span>
      </span>
      <span aria-hidden="true">›</span>
    </Link>
  )
}

function hasPhotos({ options }: Proposal): boolean {
  return options.some(({ sections }) => sections.some(({ items }) => items.length > 0))
}

const sampleTiles: SketchTile[] = [
  { fill: 'linear-gradient(90deg, #d8b48a 0 50%, #efe7d8 50% 75%, #9cae9a 75%)', name: '方案 A 木質暖色', detail: '業主選這個', chosen: true },
  { fill: 'linear-gradient(90deg, #8d9391 0 50%, #dfe1df 50% 75%, #3d4443 75%)', name: '方案 B 灰階俐落' },
]

function ProposalsTab({ caseData }: { caseData: Case }) {
  const [proposals, setProposals] = useState<Proposal[] | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const navigate = useNavigate()
  const findOpen = useLinkOpens(caseData.id)

  useEffect(() => {
    casePageApi
      .listProposals(caseData.id)
      .then(setProposals)
      .catch((failure) => setError(errorMessage(failure)))
  }, [caseData.id])

  async function create() {
    setBusy(true)
    try {
      const proposal = await designApi.createProposal(caseData.id, starterProposal())
      navigate(`/proposals/${proposal.id}`)
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
    }
  }

  const groups = newestVersions(proposals ?? [])
  return (
    <section className="stack">
      <ErrorText message={error} />
      {proposals?.length === 0 && <EmptySketch title="還沒有設計提案"><SketchTiles tiles={sampleTiles} /></EmptySketch>}
      {groups.length > 0 && (
        <ul className="group">
          {groups.map(({ latest, older }) => (
            <li key={latest.groupId}>
              <ProposalLink proposal={latest} findOpen={findOpen} />
              {hasPhotos(latest) && (
                <Link className="button button--secondary button--small proposal-present-link" to={presentPath(latest.id)} aria-label={`簡報給業主看：${latest.title}（第 ${latest.version} 版）`}>
                  簡報給業主看
                </Link>
              )}
              {older.length > 0 && (
                <details className="proposal-older">
                  <summary>較早的版本（{older.length}）</summary>
                  {older.map((proposal) => (
                    <ProposalLink key={proposal.id} proposal={proposal} findOpen={findOpen} />
                  ))}
                </details>
              )}
            </li>
          ))}
        </ul>
      )}
      {proposals && (
        <ActionBar>
          <button type="button" className="button button--primary" disabled={busy} onClick={() => void create()}>
            新增設計提案
          </button>
        </ActionBar>
      )}
    </section>
  )
}

export default ProposalsTab
