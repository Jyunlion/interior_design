import { type KeyboardEvent, useState } from 'react'
import { useNavigate } from 'react-router'
import { api, documentFileUrl, errorMessage } from '../../api/client.ts'
import { thumbOf } from '../../api/plans.ts'
import type { Case, CaseDocument } from '../../api/types.ts'
import { crewsOnSheet } from '../../lib/crewDrawingNews.ts'
import { documentLabel, documentMessage, formatFileSize, type DocumentGroup } from '../../lib/documents.ts'
import { useSheetPicture } from '../../lib/drawingPicture.ts'
import { formatNearDate, todayInTaipei } from '../../lib/format.ts'
import type { FindOpen } from '../../lib/linkOpens.ts'
import { openTrades } from '../../lib/selectionTrades.ts'
import { messageWithLink } from '../../lib/share.ts'
import type { CaseDrawings, useDrawingReviews } from '../../lib/useCaseDrawings.ts'
import { useDrawingApproval } from '../../lib/useDrawingApproval.ts'
import ActionBar from '../ActionBar.tsx'
import DrawingReviewPanel from '../case/DrawingReviewPanel.tsx'
import ClampedNote from '../ClampedNote.tsx'
import DeleteConfirm from '../DeleteConfirm.tsx'
import ErrorText from '../ErrorText.tsx'
import LineShareLink from '../LineShareLink.tsx'
import OpenedForm from '../OpenedForm.tsx'
import PlanEntryButton from '../plan/PlanEntryButton.tsx'
import SwipeTrack from '../present/SwipeTrack.tsx'
import ShareActions from '../ShareActions.tsx'
import { useRowMenu } from '../useRowMenu.tsx'
import ApprovalState from './ApprovalState.tsx'
import DrawingCrewViews from './DrawingCrewViews.tsx'
import SheetHead from './SheetHead.tsx'
import SheetPages from './SheetPages.tsx'
import SheetStage from './SheetStage.tsx'
import SheetStrip, { type CompareView } from './SheetStrip.tsx'
import TradesEditor from './TradesEditor.tsx'
import UploadForm from './UploadForm.tsx'
import '../../styles/chip-strip.css'
import '../../styles/photo-slides.css'
import '../../styles/drawing-updates.css'
import '../../styles/drawing-cabinet.css'
import '../../styles/drawing-sheet.css'

type Panel = '' | 'link' | 'trades' | 'delete' | 'upload' | 'resend'

type SheetState = { groupId: number; shownId: number; page: number; comparedId: number; compareView: CompareView; slide: number; panel: Panel; linkToken: string; askedCrew: number; done: string; error: string }

const fresh = (groupId: number): SheetState => ({ groupId, shownId: 0, page: 0, comparedId: 0, compareView: 'split', slide: 50, panel: '', linkToken: '', askedCrew: 0, done: '', error: '' })

const slideOf: Record<CompareView, number | null> = { old: 100, split: null, new: 0 }

type Props = {
  caseData: Case
  sheets: DocumentGroup[]
  at: number
  drawings: CaseDrawings
  reviews: ReturnType<typeof useDrawingReviews>
  findOpen: FindOpen
  error: string
  onStep: (step: -1 | 1) => void
  onChanged: () => void
}

function DrawingSheet({ caseData, sheets, at, drawings: { groups, crews, crewViews }, reviews: { reviews, keepReview }, findOpen, error, onStep, onChanged }: Props) {
  const navigate = useNavigate()
  const { latest, older } = sheets[at]
  const { groupId } = latest
  const [kept, setKept] = useState(() => fresh(groupId))
  const sheet = kept.groupId === groupId ? kept : fresh(groupId)
  const change = (changes: Partial<SheetState>) => setKept((current) => ({ ...(current.groupId === groupId ? current : fresh(groupId)), ...changes }))
  const versions = [latest, ...older]
  const compared = older.find(({ id }) => id === sheet.comparedId)
  const shown = (!compared && older.find(({ id }) => id === sheet.shownId)) || latest
  const picture = useSheetPicture(shown, sheet.page || undefined)
  const oldPicture = useSheetPicture(compared)
  const approval = useDrawingApproval(caseData, latest, onChanged)
  const onSheet = crewsOnSheet(caseData, latest, { crewViews, crews }, todayInTaipei())
  const crewToTell = [...onSheet.version, ...onSheet.pins].find(({ assignmentId }) => assignmentId !== sheet.askedCrew)
  const trades = latest.trades ?? []
  const isPdf = shown.contentType === 'application/pdf'
  const seenByCrew = crewViews.views.some(({ documentId }) => documentId === shown.id)
  const review = reviews?.find(({ documentId }) => documentId === latest.id)
  const closePanel = () => change({ panel: '' })
  const isLatest = shown.id === latest.id
  const editing = sheet.panel === 'upload' || sheet.panel === 'trades'
  const next = !isLatest ? 'latest' : approval.stage === 'unsent' ? 'send' : crewToTell && !sheet.askedCrew ? 'crew' : approval.stage === 'late' ? 'remind' : approval.stage === 'none' && latest.clientVisible ? 'ask' : 'pins'

  async function openLink() {
    try {
      change({ linkToken: (await api.documentLink(latest.id)).token, panel: 'link', error: '' })
    } catch (failure) {
      change({ error: errorMessage(failure) })
    }
  }

  async function remove(version: CaseDocument) {
    await api.deleteDocument(version.id)
    if (versions.length === 1) {
      void navigate(`/cases/${caseData.id}?tab=documents`, { replace: true })
      return
    }
    setKept(fresh(groupId))
    onChanged()
  }

  const { menu } = useRowMenu({
    subject: latest.title,
    bare: true,
    actions: [
      { label: '上傳新版本', onSelect: () => change({ panel: 'upload', done: '' }) },
      { label: '傳檔案連結', onSelect: () => void openLink() },
      ...((approval.stage === 'waiting' || approval.stage === 'late') && approval.token ? [{ label: '再傳確認連結', onSelect: () => change({ panel: 'resend' }) }] : []),
      { label: trades.length > 0 ? '改工種' : '標工種', onSelect: () => change({ panel: 'trades' }) },
      ...(shown.approval?.confirmedAt || seenByCrew ? [] : [{ label: `刪除第 ${shown.version} 版…`, danger: true, onSelect: () => change({ panel: 'delete' }) }]),
    ],
  })

  function handleKey(event: KeyboardEvent) {
    const step = ({ ArrowLeft: -1, ArrowRight: 1 } as const)[event.key as 'ArrowLeft' | 'ArrowRight']
    if (step && !compared && sheets[at + step]) {
      event.preventDefault()
      onStep(step)
    }
  }

  const slide = slideOf[sheet.compareView] ?? sheet.slide

  return (
    <main className="page page--with-bar page--wide desk desk--right sheet-page">
      <SheetHead caseId={caseData.id} title={latest.title} place={sheets.length > 1 ? `${at + 1}／${sheets.length}` : undefined}>
        {menu}
      </SheetHead>
      <div className="desk__main">
        <div className="sheet-track" onKeyDown={handleKey}>
          <SwipeTrack at={at} count={sheets.length} unit="張" kindOf={() => 'sheet'} labelOf={(place) => sheets[place].latest.title} onStep={onStep}>
            {(place, edges) => {
              const document = place === at ? shown : sheets[place].latest
              const thumb = document.preview ? thumbOf(documentFileUrl(document.id), document.preview) : ''
              if (place !== at) {
                return <div className="sheet-stage">{thumb && <img className="sheet-stage__preview" src={thumb} alt="" />}</div>
              }
              return (
                <SheetStage
                  key={compared ? 'compare' : `${shown.id}-${sheet.page}`}
                  src={picture.src}
                  thumb={sheet.page ? '' : thumb}
                  label={documentLabel(shown)}
                  overlay={compared && oldPicture.src ? { src: oldPicture.src, label: `第 ${compared.version} 版`, at: slide, onSlide: sheet.compareView === 'split' ? (to) => change({ slide: to }) : undefined } : undefined}
                >
                  {!compared && edges}
                  {!picture.src && !picture.failed && <p className="sheet-stage__state">圖面開啟中…</p>}
                  {(picture.failed || oldPicture.failed) && (
                    <div className="sheet-stage__state" role="alert">
                      <p>這份 PDF 轉不出圖片。</p>
                      <div className="button-row">
                        <button type="button" className="button button--secondary button--small" onClick={picture.failed ? picture.retry : oldPicture.retry}>
                          再試一次
                        </button>
                        <a className="button button--secondary button--small" href={documentFileUrl(shown.id)} target="_blank" rel="noreferrer">
                          開 PDF
                        </a>
                      </div>
                    </div>
                  )}
                </SheetStage>
              )
            }}
          </SwipeTrack>
        </div>
      </div>
      <div className="desk__side sheet-details">
        <ErrorText message={error || sheet.error} />
        {sheet.done && (
          <p className="cabinet__done" role="status">
            {sheet.done}
          </p>
        )}
        {isPdf && !compared && (picture.pages > 0 || shown.preview) && <SheetPages page={picture.page} pages={picture.pages} onPage={(page) => change({ page })} />}
        <SheetStrip
          versions={versions}
          shownId={shown.id}
          comparedId={sheet.comparedId}
          compareView={sheet.compareView}
          onShow={(shownId) => change({ shownId, page: 0, panel: '' })}
          onCompare={(comparedId) => change({ comparedId, shownId: 0, page: 0 })}
          onCompareView={(compareView) => change({ compareView })}
        />
        {sheet.panel === 'upload' && (
          <OpenedForm label={`上傳新版本：${latest.title}`}>
            <UploadForm
              caseId={caseData.id}
              groups={groups}
              revising={latest}
              scheduled={openTrades(crews)}
              onCancel={closePanel}
              onUploaded={() => {
                setKept({ ...fresh(groupId), done: `✓ 已上傳第 ${latest.version + 1} 版` })
                onChanged()
              }}
            />
          </OpenedForm>
        )}
        {sheet.panel === 'link' && <ShareActions reveal token={sheet.linkToken} title="檔案連結：只能看圖，傳給師傅或業主" lineLabel="LINE 傳檔案連結" message={documentMessage(caseData, latest)} onClose={closePanel} />}
        {sheet.panel === 'trades' && (
          <OpenedForm label={`${latest.title}給哪些工種看`}>
            <TradesEditor
              document={latest}
              scheduled={openTrades(crews)}
              onClose={closePanel}
              onSaved={() => {
                closePanel()
                onChanged()
              }}
            />
          </OpenedForm>
        )}
        {sheet.panel === 'delete' && <DeleteConfirm label={` ${documentLabel(shown)}`} consequence={isLatest && older.length === 0 ? '傳過的檔案連結會打不開，圖上的圖釘也會一起刪掉。' : '傳過的檔案連結會打不開。'} onDelete={() => remove(shown)} onCancel={closePanel} />}
        {!isLatest && <p className="muted">這是舊版{shown.approval?.confirmedAt ? '，業主簽過，留作紀錄' : seenByCrew ? '，師傅看過，留作紀錄' : ''}。</p>}
        {shown.note && <ClampedNote text={shown.note} about={latest.title} />}
        {isLatest && !editing && (
          <>
            <ApprovalState latest={latest} older={older} approval={approval} findOpen={findOpen} inBar={['send', 'remind', 'ask'].includes(next)} resending={sheet.panel === 'resend'} onResent={closePanel} />
            <DrawingCrewViews latest={latest} onSheet={onSheet} views={crewViews.views} inBar={next === 'crew' ? crewToTell?.assignmentId : 0} asked={sheet.askedCrew} />
            {reviews && <DrawingReviewPanel key={latest.id} caseData={caseData} document={latest} review={review} onReviewed={keepReview} onTodosAdded={() => {}} />}
          </>
        )}
        <div className="sheet-facts">
          <p className="muted">
            <span>第 {shown.version} 版</span>・{formatNearDate(shown.createdAt)}・{formatFileSize(shown.size)}
            <br />
            {latest.clientVisible ? '業主看得到' : '僅自己'}
            {trades.length > 0 && (
              <>
                ・<span>給{trades.join('、')}看</span>
              </>
            )}
          </p>
          <a className="button button--quiet button--small" href={documentFileUrl(shown.id)} target="_blank" rel="noreferrer">
            開原檔
          </a>
        </div>
      </div>
      {!editing && (
        <ActionBar>
          {next !== 'pins' && next !== 'latest' && <PlanEntryButton document={latest} />}
          {next === 'pins' && <PlanEntryButton document={latest} className="button button--primary" />}
          {next === 'latest' && (
            <button type="button" className="button button--primary" onClick={() => change({ shownId: 0, page: 0 })}>
              看最新的第 {latest.version} 版
            </button>
          )}
          {next === 'send' && (
            <LineShareLink className="button button--line" message={messageWithLink(approval.message, approval.token)} onShared={() => void approval.recordSent()}>
              LINE 傳確認連結
            </LineShareLink>
          )}
          {next === 'crew' && crewToTell && (
            <button type="button" className="button button--line" aria-label={`LINE 傳給師傅：${crewToTell.name}`} onClick={() => change({ askedCrew: crewToTell.assignmentId })}>
              LINE 傳給師傅
            </button>
          )}
          {next === 'remind' && (
            <LineShareLink className="button button--line" message={approval.reminder} onShared={() => void approval.recordReminder()}>
              LINE 提醒業主
            </LineShareLink>
          )}
          {next === 'ask' && (
            <button type="button" className="button button--primary" onClick={() => void approval.request()}>
              請業主確認這一版
            </button>
          )}
        </ActionBar>
      )}
    </main>
  )
}

export default DrawingSheet
