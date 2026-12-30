import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router'
import type { Case, CaseDocument } from '../../api/types.ts'
import { filesBesideDrawings, needsFilter, type SheetKind, sheetGroups, sheetsInOrder } from '../../lib/drawingGroups.ts'
import { type CrewNews, sheetStatus, waitingLines } from '../../lib/drawingStatus.ts'
import { drawingAnchor, drawingPath, groupInAnchor } from '../../lib/drawingUpdates.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { revealWhenSettled } from '../../lib/reveal.ts'
import { openTrades } from '../../lib/selectionTrades.ts'
import { useCaseDrawings } from '../../lib/useCaseDrawings.ts'
import { useDrawingSet } from '../../lib/useDrawingSet.ts'
import { useRowEditors } from '../../lib/useRowEditors.ts'
import ActionBar from '../ActionBar.tsx'
import DocumentQuestions from './DocumentQuestions.tsx'
import DrawingSetCheck from '../drawings/DrawingSetCheck.tsx'
import FileRow from '../drawings/FileRow.tsx'
import SheetTile from '../drawings/SheetTile.tsx'
import UploadForm from '../drawings/UploadForm.tsx'
import EmptySketch from '../EmptySketch.tsx'
import SheetSketches from '../drawings/SheetSketches.tsx'
import ErrorText from '../ErrorText.tsx'
import OpenedForm from '../OpenedForm.tsx'
import RowEditor from '../RowEditor.tsx'
import '../../styles/chip-strip.css'
import '../../styles/drawing-cabinet.css'
import '../../styles/drawing-updates.css'
import { designApi } from '../../api/design.ts'
import { useLinkOpens } from '../../lib/useLinkOpens.ts'

type Props = { caseData: Case; anchor?: string; onChanged?: () => void }

function DocumentsTab({ caseData, anchor = '', onChanged }: Props) {
  const navigate = useNavigate()
  const { groups, loaded, crews, crewViews, error, reload } = useCaseDrawings(caseData.id)
  const needed = useDrawingSet(caseData.id)
  const uploads = useRowEditors()
  const [uploaded, setUploaded] = useState<number[]>([])
  const { state } = useLocation()
  const [params, setParams] = useSearchParams()
  const kind = params.get('sheets') ?? 'all'
  const findOpen = useLinkOpens(caseData.id)
  const scheduled = useMemo(() => openTrades(crews), [crews])
  const news: CrewNews = { crewViews, crews }
  const today = todayInTaipei()
  const sheets = sheetGroups(groups)
  const files = filesBesideDrawings(groups)
  const waiting = waitingLines(groups, news, today)
  const many = needsFilter(sheets)
  const picked = many ? sheets.find((group) => group.kind === kind) : undefined
  const drawers = many ? (picked ? [picked] : sheets).map((group) => ({ ...group, key: group.kind })) : [{ key: 'all', label: '', sheets: sheetsInOrder(groups) }].filter((drawer) => drawer.sheets.length > 0)
  const askedGroup = groupInAnchor(anchor)
  const askedDrawing = groups.some(({ latest }) => latest.groupId === askedGroup && latest.category === 'drawing')
  const revealId = uploaded.length > 0 ? drawingAnchor(uploaded[0]) : askedGroup ? anchor : ''

  useEffect(() => {
    if (askedDrawing) {
      void navigate(drawingPath(caseData.id, askedGroup), { replace: true })
    }
  }, [askedDrawing, askedGroup, caseData.id, navigate])

  useEffect(() => {
    const row = loaded && !uploads.anyOpen && revealId ? document.getElementById(revealId) : null
    if (row) {
      return revealWhenSettled(row)
    }
  }, [loaded, uploads.anyOpen, revealId])

  function setKind(next: SheetKind | 'all') {
    setParams(
      (current) => {
        const changed = new URLSearchParams(current)
        if (next === 'all') {
          changed.delete('sheets')
        } else {
          changed.set('sheets', next)
        }
        return changed
      },
      { replace: true, state: state as unknown },
    )
  }

  function reloadAll() {
    reload()
    needed.reload()
    onChanged?.()
  }

  async function remove(document: CaseDocument) {
    await designApi.deleteDocument(document.id)
    reloadAll()
  }

  function finishUpload(row: number | 'new', groupIds: number[]) {
    uploads.close(row)
    setUploaded(groupIds)
    setKind('all')
    reloadAll()
  }

  function startUpload(row: number | 'new') {
    setUploaded([])
    uploads.open(row)
  }

  const nothingYet = loaded && groups.length === 0
  const revisable = files.map(({ latest }) => latest)

  return (
    <section className="stack">
      <ErrorText message={error || needed.error} />
      <DocumentQuestions caseId={caseData.id} clientName={caseData.clientName} kind="drawing_approval" onChanged={onChanged} />
      {[undefined, ...revisable].map((revising) => {
        const row = revising?.groupId ?? 'new'
        return (
          <RowEditor key={row} rows={uploads} row={row}>
            <OpenedForm label={revising ? `上傳新版本：${revising.title}` : '上傳圖面或合約'}>
              <UploadForm caseId={caseData.id} groups={groups} revising={revising} scheduled={scheduled} onCancel={() => uploads.close(row)} onUploaded={(groupIds) => finishUpload(row, groupIds)} onSome={reloadAll} />
            </OpenedForm>
          </RowEditor>
        )
      })}
      {nothingYet && !uploads.anyOpen && (
        <EmptySketch title="還沒有圖面">
          <SheetSketches />
        </EmptySketch>
      )}
      {uploaded.length > 0 && (
        <p className="cabinet__done" role="status">
          ✓ 已上傳{uploaded.length > 1 ? ` ${uploaded.length} 個檔案` : ''}
        </p>
      )}
      {waiting.length > 0 && (
        <p className="cabinet__waiting">
          {waiting.map(({ key, text, groupId, drawing }) => (
            <Link key={key} to={drawing ? drawingPath(caseData.id, groupId) : { hash: drawingAnchor(groupId), search: '?tab=documents' }} state={drawing ? { fromCabinet: true } : undefined}>
              {text}
            </Link>
          ))}
        </p>
      )}
      {needed.set && loaded && (!nothingYet || needed.set.hasTrades) && !caseData.archivedAt && !caseData.acceptedAt && !uploads.anyOpen && (
        <DrawingSetCheck
          onReminder={onChanged}
          caseId={caseData.id}
          set={needed.set}
          groups={groups}
          onSet={(set) => {
            needed.show(set)
            onChanged?.()
          }}
          onUploaded={reloadAll}
        />
      )}
      {many && (
        <div className="chip-strip" role="group" aria-label="看哪一類圖面">
          {[{ kind: 'all' as const, label: '全部' }, ...sheets].map((choice) => (
            <button key={choice.kind} type="button" className={`chip-link${choice.kind === kind ? ' chip-link--active' : ''}`} aria-pressed={choice.kind === kind} onClick={() => setKind(choice.kind)}>
              {choice.label}
            </button>
          ))}
        </div>
      )}
      {drawers.map(({ key, label, sheets: inDrawer }) => (
        <section key={key} className="cabinet__drawer" aria-label={label || '圖面'}>
          {label && (
            <h3>
              {label} <span className="muted">{inDrawer.length}</span>
            </h3>
          )}
          <ul className="cabinet__sheets">
            {inDrawer.map((sheet) => (
              <SheetTile key={sheet.latest.groupId} sheet={sheet} status={sheetStatus(sheet, news, today)} />
            ))}
          </ul>
        </section>
      ))}
      {files.length > 0 && (
        <section className="cabinet__drawer" aria-label="合約與文件">
          <h3>合約與文件</h3>
          <ul className="group">
            {files.map((file) => (
              <FileRow key={file.latest.groupId} caseData={caseData} file={file} findOpen={findOpen} onChanged={reloadAll} onNewVersion={() => startUpload(file.latest.groupId)} onDelete={remove} />
            ))}
          </ul>
        </section>
      )}
      {!uploads.isOpen('new') && (
        <ActionBar>
          <button type="button" className="button button--primary" onClick={() => startUpload('new')}>
            上傳圖面或合約
          </button>
        </ActionBar>
      )}
    </section>
  )
}

export default DocumentsTab
