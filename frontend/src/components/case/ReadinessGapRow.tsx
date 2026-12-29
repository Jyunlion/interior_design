import { type ReactNode, useState } from 'react'
import { Link } from 'react-router'
import type { Case, ReadinessGap } from '../../api/types.ts'
import { delayRiskAnchor } from '../../lib/delayRisk.ts'
import { finalPath } from '../../lib/listEntry.ts'
import { photoListAnchor } from '../../lib/photoLists.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { loadPage } from '../../lib/lazyPage.ts'
import type { GapShare } from '../../lib/gapShares.ts'
import ErrorText from '../ErrorText.tsx'
import ShareActions from '../ShareActions.tsx'
import '../../styles/crew-readiness.css'
import { errorMessage } from '../../api/request.ts'
import { drawingSetPath, siteKeysAnchor, listPath, scheduleAnchor, crewIssuesAnchor } from '../../lib/casePlaces.ts'
import { drawingsOnLineLabel, readinessGapText } from '../../lib/readinessGaps.ts'

const shares = () => loadPage(() => import('../../lib/gapShares.ts'))

type GapAction = { label: string; prepare: () => Promise<GapShare> } | { label: string; anchor: string } | { label: string; to: string }

function gapAction(caseData: Case, assignmentId: number, gap: ReadinessGap, screen = finalPath(caseData.id)): GapAction | null {
  switch (gap.kind) {
    case 'selections':
      return { label: gap.sent ? 'LINE 提醒業主' : 'LINE 傳給業主', prepare: async () => (await shares()).selectionsShare(caseData, Boolean(gap.sent)) }
    case 'selection_options':
      return { label: '補選項', to: `/cases/${caseData.id}?tab=selections` }
    case 'drawing':
      return { label: gap.sent ? 'LINE 提醒業主' : 'LINE 傳給業主', prepare: async () => (await shares()).drawingShare(caseData, gap) }
    case 'drawing_missing':
      return { label: '補圖', to: drawingSetPath(caseData.id) }
    case 'needs':
    case 'outlets':
    case 'cabinets':
    case 'lights':
    case 'doors':
    case 'aircons': {
      const { kind } = gap
      if (gap.leftOpen) {
        return { label: '去填', to: listPath(kind, caseData.id) }
      }
      if (gap.asked && !gap.edited) {
        return { label: '去看', to: listPath(kind, caseData.id) }
      }
      return { label: gap.sent ? 'LINE 提醒業主' : 'LINE 傳給業主', prepare: async () => (await shares()).listShare(caseData, kind, Boolean(gap.sent)) }
    }
    case 'material':
      return { label: 'LINE 問廠商', prepare: async () => (await shares()).vendorShare(caseData, gap) }
    case 'rework':
      return { label: `看${gap.trade}`, anchor: scheduleAnchor(gap.id ?? 0) }
    case 'unreported': {
      const listed = caseData.summary.delayRisks?.some((risk) => risk.kind === 'unreported' && risk.assignmentId === gap.id)
      return { label: `看${gap.trade}`, anchor: listed ? delayRiskAnchor : scheduleAnchor(gap.id ?? 0) }
    }
    case 'photos':
      return { label: '補照片', anchor: photoListAnchor(gap.id ?? 0) }
    case 'issue':
      return { label: '看問題', anchor: crewIssuesAnchor }
    case 'drawing_update':
      return { label: 'LINE 傳給師傅', prepare: async () => (await shares()).drawingUpdateShare(caseData, assignmentId, gap) }
    case 'quote':
      return { label: '看報價', to: screen }
    case 'proposal':
      return { label: gap.asked ? '去改' : '看提案', to: screen }
    case 'change_order':
      return { label: '看變更單', to: screen }
    case 'needs_review':
    case 'outlets_review':
    case 'cabinets_review':
    case 'lights_review':
    case 'doors_review':
    case 'aircons_review':
      return { label: '去看', to: screen }
    case 'sizes':
      return { label: '請業主填', to: screen }
    case 'surfaces':
      return { label: '去選', to: screen }
    case 'sizes_changed':
      return { label: '看尺寸', to: screen }
    case 'selection_price':
      return { label: gap.beforeSigning ? '看這一項' : '做變更單', to: screen }
    case 'keys':
      return { label: gap.arranged ? '看交接' : '準備交接', anchor: siteKeysAnchor }
    case 'crew':
      return null
  }
}

type GapRowProps = { caseData: Case; assignmentId: number; gap: ReadinessGap; startsOn: string; screen?: string; row?: { title: string; note: string }; children?: ReactNode; onChanged?: () => void; onRemindersOff?: () => Promise<unknown> }

function ReadinessGapRow({ caseData, assignmentId, gap, startsOn, screen, row, children, onChanged, onRemindersOff }: GapRowProps) {
  const [share, setShare] = useState<GapShare | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const text = readinessGapText(gap, startsOn, todayInTaipei())
  const action = gapAction(caseData, assignmentId, gap, screen)
  const shown = row ? (
    <>
      <span className="final-row__title">{row.title}</span>
      <span className="final-row__note">{row.note}</span>
    </>
  ) : (
    text
  )

  async function attempt(work: () => Promise<void>) {
    setBusy(true)
    try {
      await work()
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  function recordShared(record: () => Promise<unknown>) {
    void attempt(async () => {
      await record()
      onChanged?.()
    })
  }

  return (
    <li className="crew-readiness__gap">
      <div className="crew-readiness__line">
        {screen && action && 'prepare' in action ? (
          <Link className="crew-readiness__text final-open__screen" to={screen}>
            {shown}
          </Link>
        ) : (
          <span className="crew-readiness__text">{shown}</span>
        )}
        {action && 'anchor' in action && (
          <a className="button button--quiet button--small" href={`#${action.anchor}`}>
            {action.label}
          </a>
        )}
        {action && 'to' in action && (
          <Link className="button button--quiet button--small" to={action.to}>
            {action.label}
          </Link>
        )}
        {action && 'prepare' in action && !share && (
          <button type="button" className="button button--secondary button--small" disabled={busy} aria-label={`${action.label}：${text}`} onClick={() => void attempt(async () => setShare(await action.prepare()))}>
            {action.label}
          </button>
        )}
      </div>
      {children}
      {onRemindersOff && gap.kind === 'drawing_missing' && (
        <button type="button" className="button button--quiet button--small" disabled={busy} onClick={() => void attempt(async () => void (await onRemindersOff()))}>
          {drawingsOnLineLabel}
        </button>
      )}
      <ErrorText message={error} />
      {share && <ShareActions reveal token={share.token} title={share.title} message={share.message} previewLabel={share.previewLabel} onShared={share.onShared && (() => recordShared(share.onShared!))} />}
    </li>
  )
}

export default ReadinessGapRow
