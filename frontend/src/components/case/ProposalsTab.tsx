import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { api, errorMessage } from '../../api/client.ts'
import type { Case, Proposal } from '../../api/types.ts'
import { formatNearDate, formatNearDateTime } from '../../lib/format.ts'
import { type FindOpen, openedLabel, useLinkOpens } from '../../lib/linkOpens.ts'
import { chosenOptionName, decidedInPerson, newestVersions, reactionSummary, starterProposal } from '../../lib/proposals.ts'
import { presentPath } from '../../lib/proposalSlides.ts'
import ActionBar from '../ActionBar.tsx'
import ErrorText from '../ErrorText.tsx'
import StatusBadge from '../StatusBadge.tsx'
import '../../styles/proposal-list.css'

function statusLine(proposal: Proposal, findOpen: FindOpen): string {
  if (proposal.status === 'confirmed') {
    const parts = [`${proposal.confirmedBy} 選了「${chosenOptionName(proposal)}」`, reactionSummary(proposal.options), formatNearDateTime(proposal.confirmedAt)]
    return parts.filter(Boolean).join('・')
  }
  if (proposal.status === 'asked') {
    return [`${proposal.askedBy} 想再調整`, reactionSummary(proposal.options), formatNearDateTime(proposal.askedAt)].filter(Boolean).join('・')
  }
  if (decidedInPerson(proposal)) {
    return [`選了「${chosenOptionName(proposal)}」`, reactionSummary(proposal.options), formatNearDateTime(proposal.inPersonAt ?? null)].filter(Boolean).join('・')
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

function ProposalsTab({ caseData }: { caseData: Case }) {
  const [proposals, setProposals] = useState<Proposal[] | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const navigate = useNavigate()
  const findOpen = useLinkOpens(caseData.id)

  useEffect(() => {
    api
      .listProposals(caseData.id)
      .then(setProposals)
      .catch((failure) => setError(errorMessage(failure)))
  }, [caseData.id])

  async function create() {
    setBusy(true)
    try {
      const proposal = await api.createProposal(caseData.id, starterProposal())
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
      {proposals?.length === 0 && <p className="empty">還沒有設計提案。把參考照片和配色整理成一到兩個方案傳給業主挑，風格定了再報價。</p>}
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
