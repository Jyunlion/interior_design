import { useEffect, useMemo, useState, type ReactNode } from 'react'
import ProposalDelete from '../ProposalDelete.tsx'
import { api, documentFileUrl, errorMessage, signatureUrl } from '../../api/client.ts'
import { pinsFinished } from '../../api/plans.ts'
import type { Case, CaseCrewAssignment, CaseDocument, CaseDrawingViews, DocumentCategory, DrawingReview } from '../../api/types.ts'
import { daysWaitingSince, drawingApprovalReminderMessage, waitedTooLong } from '../../lib/clientReminders.ts'
import {
  categoryLabel,
  confirmedLabel,
  documentCategories,
  documentLabel,
  documentMessage,
  drawingApprovalMessage,
  groupDocuments,
  lastConfirmed,
  titleFromFileName,
} from '../../lib/documents.ts'
import { formatNearDate, todayInTaipei } from '../../lib/format.ts'
import { type FindOpen, openedLabel, useLinkOpens } from '../../lib/linkOpens.ts'
import { tagsFrom, tradesOf } from '../../lib/drawingTrades.ts'
import { drawingAnchor, isDrawingAnchor, revisionNote } from '../../lib/drawingUpdates.ts'
import { revealWhenSettled } from '../../lib/reveal.ts'
import { openTrades } from '../../lib/selectionTrades.ts'
import { shareUrl } from '../../lib/share.ts'
import ActionBar from '../ActionBar.tsx'
import ClampedNote from '../ClampedNote.tsx'
import PlanEntryButton from '../plan/PlanEntryButton.tsx'
import PlanSpots from '../plan/PlanSpots.tsx'
import ClientWaitReminder from '../ClientWaitReminder.tsx'
import DrawingTradesField from '../DrawingTradesField.tsx'
import ErrorText from '../ErrorText.tsx'
import OpenedForm from '../OpenedForm.tsx'
import ShareActions from '../ShareActions.tsx'
import SignatureImage from '../SignatureImage.tsx'
import { useRowMenu } from '../useRowMenu.tsx'
import DrawingCrewViews from './DrawingCrewViews.tsx'
import DrawingThumb from './DrawingThumb.tsx'
import DrawingReviewPanel from './DrawingReviewPanel.tsx'
import { RevisionKindChips, RevisionTradesField } from './RevisionFields.tsx'
import { useKeepTyping } from '../../lib/unsavedEdits.ts'
import { useRowEditors } from '../../lib/useRowEditors.ts'
import { useFreshLoad } from '../../lib/useFreshLoad.ts'
import RowEditor from '../RowEditor.tsx'

const acceptTypes = 'application/pdf,image/jpeg,image/png,image/webp'

type UploadTarget = { groupId?: number; title: string; category: DocumentCategory; clientVisible: boolean; trades?: string[] }

type Props = { caseData: Case; anchor?: string; onTodosAdded?: () => void; onChanged?: () => void }

const noCrewViews: CaseDrawingViews = { crews: [], views: [] }

function DocumentsTab({ caseData, anchor = '', onTodosAdded = () => {}, onChanged }: Props) {
  const [documents, setDocuments] = useState<CaseDocument[]>([])
  const [loaded, setLoaded] = useState(false)
  const uploads = useRowEditors()
  const [reviews, setReviews] = useState<DrawingReview[] | null>(null)
  const [crews, setCrews] = useState<CaseCrewAssignment[]>([])
  const scheduled = useMemo(() => openTrades(crews), [crews])
  const [crewViews, setCrewViews] = useState<CaseDrawingViews>(noCrewViews)
  const [uploaded, setUploaded] = useState('')
  const [error, setError] = useState('')
  const findOpen = useLinkOpens(caseData.id)

  const showFailure = (failure: unknown) => setError(errorMessage(failure))
  const { load: loadDocuments } = useFreshLoad(
    caseData.id,
    () => api.listDocuments(caseData.id),
    (result) => {
      setDocuments(result)
      setLoaded(true)
    },
    showFailure,
  )
  const { load: loadCrewViews } = useFreshLoad(caseData.id, () => api.listDrawingViews(caseData.id), (result) => setCrewViews({ crews: result.crews ?? [], views: result.views ?? [] }), showFailure)

  const { load: loadCrews } = useFreshLoad(
    caseData.id,
    () => pinsFinished().then(() => api.listCaseSchedule(caseData.id)),
    setCrews,
    () => setCrews([]),
  )

  const revealId = uploaded || (isDrawingAnchor(anchor) ? anchor : '')
  useEffect(() => {
    const row = loaded && !uploads.anyOpen && revealId ? document.getElementById(revealId) : null
    if (row) {
      return revealWhenSettled(row)
    }
  }, [loaded, uploads.anyOpen, revealId])

  function reloadAll() {
    void loadDocuments()
    void loadCrewViews()
    void loadCrews()
    onChanged?.()
  }

  useEffect(() => {
    let active = true
    api
      .listDrawingReviews(caseData.id)
      .then((result) => active && setReviews(result.enabled ? result.reviews : null))
      .catch((failure) => active && setError(errorMessage(failure)))
    return () => {
      active = false
    }
  }, [caseData.id])

  function keepReview(review: DrawingReview) {
    setReviews((current) => [...(current ?? []).filter((other) => other.documentId !== review.documentId), review])
  }

  async function remove(document: CaseDocument) {
    await api.deleteDocument(document.id)
    setError('')
    reloadAll()
  }

  const groups = groupDocuments(documents)
  const today = todayInTaipei()
  const leading = groups.find(({ latest }) => needsSending(latest, today))?.latest.id

  return (
    <section className="stack">
      <ErrorText message={error} />
      {[newDocument, ...groups.map(({ latest }) => newVersionOf(latest))].map((target) => {
        const row = target.groupId ?? 'new'
        return (
          <RowEditor key={row} rows={uploads} row={row}>
            <OpenedForm label={target.groupId ? `上傳新版本：${target.title}` : '上傳圖面或合約'}>
              <UploadForm
                caseId={caseData.id}
                target={target}
                scheduled={scheduled}
                onCancel={() => uploads.close(row)}
                onUploaded={(groupId) => {
                  uploads.close(row)
                  setUploaded(drawingAnchor(groupId))
                  reloadAll()
                }}
              />
            </OpenedForm>
          </RowEditor>
        )
      })}
      {loaded && groups.length === 0 && <p className="muted">還沒有檔案。改版時按「上傳新版本」，師傅和業主的連結就會換成最新版。</p>}
      {groups.length > 0 && (
        <PlanSpots caseId={caseData.id} version={documents}>
          <ul className="group">
            {groups.map(({ latest, older }) => (
              <DocumentRow
                key={latest.groupId}
                caseData={caseData}
                latest={latest}
                older={older}
                findOpen={findOpen}
                scheduled={scheduled}
                reviewPanel={
                  reviews &&
                  latest.category === 'drawing' && (
                    <DrawingReviewPanel key={latest.id} caseData={caseData} document={latest} review={reviews.find((review) => review.documentId === latest.id)} onReviewed={keepReview} onTodosAdded={onTodosAdded} />
                  )
                }
                crewViews={crewViews}
                crews={crews}
                leads={latest.id === leading}
                onChanged={reloadAll}
                onNewVersion={() => {
                  setUploaded('')
                  uploads.open(latest.groupId)
                }}
                onDelete={remove}
              />
            ))}
          </ul>
        </PlanSpots>
      )}
      {!uploads.isOpen('new') && (
        <ActionBar>
          <button type="button" className="button button--primary" onClick={() => uploads.open('new')}>
            上傳圖面或合約
          </button>
        </ActionBar>
      )}
    </section>
  )
}

function waitingDaysOf({ approval }: CaseDocument, today: string): number {
  return approval?.sentAt && !approval.confirmedAt ? daysWaitingSince(approval.sentAt, today) : 0
}

function needsSending(document: CaseDocument, today: string): boolean {
  const { approval } = document
  return Boolean(approval?.shareToken && !approval.confirmedAt) && (!approval?.sentAt || waitedTooLong(waitingDaysOf(document, today)))
}

const newDocument: UploadTarget = { title: '', category: 'drawing', clientVisible: true }

function newVersionOf(latest: CaseDocument): UploadTarget {
  const { groupId, title, category, clientVisible, trades = [], revisionTrades = [] } = latest
  return { groupId, title, category, clientVisible, trades: trades.length > 0 ? trades : revisionTrades }
}

type RowProps = {
  caseData: Case
  latest: CaseDocument
  older: CaseDocument[]
  findOpen: FindOpen
  scheduled: string[]
  reviewPanel: ReactNode
  crewViews: CaseDrawingViews
  crews: CaseCrewAssignment[]
  leads: boolean
  onChanged: () => void
  onNewVersion: () => void
  onDelete: (document: CaseDocument) => Promise<void>
}

function DocumentRow({ caseData, latest, older, findOpen, scheduled, reviewPanel, crewViews, crews, leads, onChanged, onNewVersion, onDelete }: RowProps) {
  const [linkToken, setLinkToken] = useState('')
  const [editingTrades, setEditingTrades] = useState(false)
  const trades = latest.trades ?? []
  const viewedByCrew = new Set(crewViews.views.map((view) => view.documentId))
  const [error, setError] = useState('')
  const [showVersions, setShowVersions] = useState(false)
  const [resending, setResending] = useState(false)
  const awaiting = Boolean(latest.approval?.sentAt && latest.approval.shareToken && !latest.approval.confirmedAt)
  const { menu } = useRowMenu({
    subject: latest.title,
    bare: true,
    actions: [
      { label: '上傳新版本', onSelect: onNewVersion },
      ...(linkToken ? [] : [{ label: '傳檔案連結', onSelect: () => void handleLink() }]),
      ...(awaiting && !resending ? [{ label: '再傳確認連結', onSelect: () => setResending(true) }] : []),
      ...(latest.category === 'drawing' && !editingTrades ? [{ label: trades.length > 0 ? '改工種' : '標工種', onSelect: () => setEditingTrades(true) }] : []),
      ...(showVersions ? [] : [{ label: older.length > 0 ? `舊版本（${older.length}）與刪除` : '刪除…', onSelect: () => setShowVersions(true) }]),
    ],
  })

  async function handleLink() {
    try {
      setLinkToken((await api.documentLink(latest.id)).token)
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  return (
    <li id={drawingAnchor(latest.groupId)} className="group__item">
      <div className="drawing-row">
        <DrawingThumb document={latest} />
        <div className="drawing-row__text">
          <a className="group__title document-link" href={documentFileUrl(latest.id)} target="_blank" rel="noreferrer">
            {latest.title}
          </a>
          <span className="muted">
            {latest.category !== 'drawing' && `${categoryLabel(latest.category)}・`}
            <span>第 {latest.version} 版</span>・{formatNearDate(latest.createdAt)}
          </span>
          <span className="muted">
            {latest.clientVisible ? '業主看得到' : '僅自己'}
            {trades.length > 0 && (
              <>
                ・<span>給{trades.join('、')}看</span>
              </>
            )}
          </span>
          {latest.category === 'drawing' && <PlanEntryButton document={latest} />}
        </div>
        {menu}
      </div>
      {latest.note && <ClampedNote text={latest.note} about={latest.title} />}
      <ErrorText message={error} />
      {editingTrades && (
        <TradesEditor
          document={latest}
          scheduled={scheduled}
          onClose={() => setEditingTrades(false)}
          onSaved={() => {
            setEditingTrades(false)
            onChanged()
          }}
        />
      )}
      {linkToken && <ShareActions reveal token={linkToken} title="檔案連結：只能看圖，傳給師傅或業主" lineLabel="LINE 傳檔案連結" message={documentMessage(caseData, latest)} onClose={() => setLinkToken('')} />}
      {latest.category === 'drawing' && <DrawingCrewViews caseData={caseData} latest={latest} crewViews={crewViews} crews={crews} />}
      {reviewPanel}
      <ClientApproval caseData={caseData} latest={latest} older={older} findOpen={findOpen} leads={leads} resending={resending} onSent={() => setResending(false)} onChanged={onChanged} />
      {showVersions && (
        <section className="stack" aria-label={`${latest.title}的版本`}>
          <ul className="group">
            {[latest, ...older].map((version) => (
              <li key={version.id} className="group__item">
                <div className="row">
                  <a className="document-link" href={documentFileUrl(version.id)} target="_blank" rel="noreferrer">
                    第 {version.version} 版・{formatNearDate(version.createdAt)}
                  </a>
                  {version.approval?.confirmedAt ? (
                    <span className="muted">業主已確認</span>
                  ) : viewedByCrew.has(version.id) ? (
                    <span className="muted">師傅已看過，留作紀錄</span>
                  ) : (
                    <ProposalDelete
                      label={`${version.title} 第 ${version.version} 版`}
                      action="刪除"
                      actionLabel={`刪除 ${version.title} 第 ${version.version} 版`}
                      consequence="傳過的檔案連結會打不開。"
                      onDelete={() => onDelete(version)}
                    />
                  )}
                </div>
                {version.note && version.id !== latest.id && <span className="muted pre-wrap">{version.note}</span>}
              </li>
            ))}
          </ul>
          <button type="button" className="button button--quiet button--small" onClick={() => setShowVersions(false)}>
            收起版本
          </button>
        </section>
      )}
    </li>
  )
}

type TradesEditorProps = { document: CaseDocument; scheduled: string[]; onClose: () => void; onSaved: () => void }

function TradesEditor({ document, scheduled, onClose, onSaved }: TradesEditorProps) {
  const saved = document.trades ?? []
  const [tags, setTags] = useState(() => tagsFrom(saved))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function store(): Promise<boolean> {
    setBusy(true)
    try {
      await api.setDocumentTrades(document.id, { trades: tradesOf(tags) })
      onSaved()
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
      return false
    }
  }

  const { form, submit } = useKeepTyping({ value: tags, what: `${document.title}給誰看`, save: store })

  return (
    <form ref={form} className="stack" onSubmit={submit}>
      <DrawingTradesField value={tags} known={[...scheduled, ...saved]} onChange={setTags} />
      <ErrorText message={error} />
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" disabled={busy} onClick={onClose}>
          取消
        </button>
        <button type="submit" className="button button--primary" disabled={busy}>
          儲存工種
        </button>
      </div>
    </form>
  )
}

type ApprovalProps = {
  caseData: Case
  latest: CaseDocument
  older: CaseDocument[]
  findOpen: FindOpen
  leads: boolean
  resending: boolean
  onSent: () => void
  onChanged: () => void
}

function ClientApproval({ caseData, latest, older, findOpen, leads, resending, onSent, onChanged }: ApprovalProps) {
  const [token, setToken] = useState('')
  const [error, setError] = useState('')
  const approval = latest.approval

  async function request() {
    try {
      setToken((await api.requestDocumentApproval(latest.id)).token)
      setError('')
      onChanged()
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  async function recordSent(token: string) {
    try {
      await api.recordShareLinkSent(token)
      onSent()
      onChanged()
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  async function recordReminder() {
    try {
      await api.recordDocumentApprovalReminder(latest.id)
      onChanged()
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  if (approval?.confirmedAt) {
    return (
      <details className="document-approval">
        <summary>
          <span className="drawing-state drawing-state--done">{confirmedLabel(latest, approval)}</span> <span className="muted">{approval.confirmedBy} 簽名</span>
        </summary>
        {approval.signed && <SignatureImage src={signatureUrl('drawing', latest.id)} name={approval.confirmedBy} />}
      </details>
    )
  }

  const shareToken = token || approval?.shareToken || ''
  const previous = lastConfirmed(older)
  const waitingDays = waitingDaysOf(latest, todayInTaipei())
  const sending = shareToken !== '' && (!approval?.sentAt || resending)
  return (
    <div className="document-approval stack">
      <ErrorText message={error} />
      {approval ? (
        <p>
          <span className="drawing-state drawing-state--todo">{approval.sentAt ? '等業主確認' : '還沒傳給業主'}</span>{' '}
          {approval.sentAt && <span className="muted">{openedLabel(findOpen('drawing_approval', latest.id))}</span>}
        </p>
      ) : (
        <div className="wait-line">
          <p className="muted">
            尚未請業主確認
            {previous?.approval && `（${confirmedLabel(previous, previous.approval)}）`}
          </p>
          {!token && (
            <button type="button" className="button button--secondary button--small" onClick={request}>
              請業主確認這一版
            </button>
          )}
        </div>
      )}
      {sending && (
        <ShareActions
          reveal={Boolean(token) || resending}
          token={shareToken}
          title="簽名確認連結：傳給業主簽名確認這一版"
          lineLabel="LINE 傳確認連結"
          lineTone={leads || token || resending ? 'primary' : 'secondary'}
          message={drawingApprovalMessage(caseData, latest)}
          onShared={() => void recordSent(shareToken)}
          onClose={resending ? onSent : undefined}
        />
      )}
      {approval && shareToken && !sending && waitedTooLong(waitingDays) && (
        <ClientWaitReminder
          inRow
          leads={leads}
          label="圖面確認提醒"
          waiting={`傳出 ${waitingDays} 天還沒簽名`}
          message={drawingApprovalReminderMessage(caseData, documentLabel(latest), shareUrl(shareToken))}
          lastRemindedAt={approval.lastRemindedAt}
          remindCount={approval.remindCount}
          onRemind={() => void recordReminder()}
        />
      )}
    </div>
  )
}

type FormProps = {
  caseId: number
  target: UploadTarget
  scheduled: string[]
  onCancel: () => void
  onUploaded: (groupId: number) => void
}

function UploadForm({ caseId, target, scheduled, onCancel, onUploaded }: FormProps) {
  const [file, setFile] = useState<File | null>(null)
  const [title, setTitle] = useState(target.title)
  const [category, setCategory] = useState<DocumentCategory>(target.category)
  const [clientVisible, setClientVisible] = useState(target.clientVisible)
  const [note, setNote] = useState('')
  const [kinds, setKinds] = useState<string[]>([])
  const [affectsCrews, setAffectsCrews] = useState(true)
  const [tags, setTags] = useState(() => tagsFrom(target.trades))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const newVersion = target.groupId !== undefined
  const taggable = !newVersion && category === 'drawing'
  const revised = newVersion && category === 'drawing'
  const known = useMemo(() => [...scheduled, ...(target.trades ?? [])], [scheduled, target.trades])

  async function store(): Promise<boolean> {
    if (!file || !title.trim()) {
      return false
    }
    setBusy(true)
    try {
      const saved = await api.uploadDocument(caseId, file, {
        title: title.trim(),
        category,
        note: revised ? revisionNote(kinds, note) : note.trim(),
        groupId: target.groupId,
        clientVisible,
        ...(taggable && { trades: tradesOf(tags) }),
        ...(revised && { affectsCrews, revisionTrades: affectsCrews ? tradesOf(tags) : [] }),
      })
      onUploaded(saved.groupId)
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
      return false
    }
  }

  const { form, submit } = useKeepTyping({
    value: [file?.name, title, category, clientVisible, note, kinds, affectsCrews, tags],
    what: title.trim() || '要上傳的檔案',
    save: store,
  })

  return (
    <form ref={form} className="card stack" onSubmit={submit}>
      <h2>{newVersion ? `上傳新版本：${target.title}` : '上傳圖面或合約'}</h2>
      <label className="field">
        <span>檔案（PDF 或照片，20 MB 以內）</span>
        <input
          className="input"
          type="file"
          accept={acceptTypes}
          onChange={(e) => {
            const picked = e.target.files?.[0] ?? null
            setFile(picked)
            if (picked && !newVersion && !title.trim()) {
              setTitle(titleFromFileName(picked.name))
            }
          }}
        />
      </label>
      {!newVersion && (
        <>
          <label className="field">
            <span>名稱</span>
            <input className="input" placeholder="例：水電配置圖" value={title} onChange={(e) => setTitle(e.target.value)} />
          </label>
          <label className="field">
            <span>類別</span>
            <select className="input" value={category} onChange={(e) => setCategory(e.target.value as DocumentCategory)}>
              {documentCategories.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
          {taggable && <DrawingTradesField value={tags} known={scheduled} onChange={setTags} />}
        </>
      )}
      {revised && <RevisionKindChips value={kinds} onChange={setKinds} />}
      <label className="field">
        <span>{newVersion ? '這版改了什麼' : '備註'}</span>
        <textarea className="input" rows={2} placeholder={newVersion ? '例：廚房插座移到右側' : ''} value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      {revised && <p className="hint">可以不填。師傅{clientVisible ? '和業主' : ''}看得到這段文字，內部的話請不要寫在這裡。</p>}
      {revised && <RevisionTradesField tags={tags} known={known} affectsCrews={affectsCrews} onTagsChange={setTags} onAffectsCrewsChange={setAffectsCrews} />}
      <label className="checkbox">
        <input type="checkbox" checked={clientVisible} onChange={(e) => setClientVisible(e.target.checked)} />
        業主可在進度連結看到
      </label>
      <ErrorText message={error} />
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" onClick={onCancel}>
          取消
        </button>
        <button type="submit" className="button button--primary" disabled={busy || !file || (!newVersion && !title.trim())}>
          {busy ? '上傳中…' : '上傳'}
        </button>
      </div>
    </form>
  )
}

export default DocumentsTab
