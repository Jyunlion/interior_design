import { useId, useMemo, useState } from 'react'
import type { CaseDocument, DocumentCategory } from '../../api/types.ts'
import { documentCategories, type DocumentGroup } from '../../lib/documents.ts'
import { guessDrawingTrades, revisionTradesOf, tagsFrom, type TradeTags, tradesOf } from '../../lib/drawingTrades.ts'
import { revisionNote } from '../../lib/drawingUpdates.ts'
import { chosenVersion, nameTaken, type PickedFile, pickedFiles, renamed } from '../../lib/fileMatches.ts'
import { useKeepTyping } from '../../lib/unsavedEdits.ts'
import { RevisionKindChips, RevisionTradesField } from '../case/RevisionFields.tsx'
import DrawingTradesField from '../DrawingTradesField.tsx'
import ErrorText from '../ErrorText.tsx'
import FileButton from '../FileButton.tsx'
import PickedFileRow from './PickedFileRow.tsx'
import VersionOrNew from './VersionOrNew.tsx'
import { designApi } from '../../api/design.ts'
import { errorMessage } from '../../api/request.ts'

const acceptTypes = 'application/pdf,image/jpeg,image/png,image/webp'

type Props = {
  caseId: number
  groups: DocumentGroup[]
  revising?: CaseDocument
  scheduled: string[]
  onCancel: () => void
  onUploaded: (groupIds: number[]) => void
  onSome?: () => void
}

function UploadForm({ caseId, groups, revising, scheduled, onCancel, onUploaded, onSome = () => {} }: Props) {
  const limits = useId()
  const [files, setFiles] = useState<PickedFile[]>([])
  const [clientVisible, setClientVisible] = useState(revising?.clientVisible ?? true)
  const [note, setNote] = useState('')
  const [kinds, setKinds] = useState<string[]>([])
  const [affectsCrews, setAffectsCrews] = useState(true)
  const [startTags, setStartTags] = useState(() => tagsFrom(revising && revisionTradesOf(revising)))
  const [progress, setProgress] = useState('')
  const [error, setError] = useState('')
  const only = files.length === 1 ? files[0] : undefined
  const tags = only?.tags ?? startTags
  const target = revising ?? (only?.revises ? only.known : undefined)
  const revised = target?.category === 'drawing'
  const known = useMemo(() => [...scheduled, ...(target ? revisionTradesOf(target) : []), ...(only ? [...guessDrawingTrades(only.title, scheduled), ...only.tags.picked] : [])], [scheduled, target, only])
  const sending = files.filter(({ skipped }) => !skipped)
  const fresh = target ? [] : sending.filter(({ revises }) => !revises)
  const nameless = fresh.some(({ title }) => !title.trim())

  function change(key: string, changes: Partial<PickedFile>) {
    setFiles((current) => current.map((file) => (file.key === key ? { ...file, ...changes } : file)))
  }

  function setTags(next: TradeTags) {
    if (only) {
      change(only.key, { tags: next, tagged: true })
    } else {
      setStartTags(next)
    }
  }

  function startFrom(before?: CaseDocument) {
    setClientVisible(before?.clientVisible ?? true)
  }

  function chooseVersion(picked: PickedFile, revises: boolean) {
    change(picked.key, chosenVersion(picked, revises, scheduled))
    setError('')
    if (only) {
      startFrom(revises ? picked.known : undefined)
    }
  }

  function pick(chosen: File[]) {
    const next = pickedFiles(chosen, groups, scheduled)
    if (revising) {
      setFiles(next.map((picked) => ({ ...picked, title: revising.title, category: revising.category, known: revising, revises: true, tags })))
      return
    }
    setFiles(next)
    startFrom(next.length === 1 ? next[0].known : undefined)
  }

  function send({ file, title, category, known: before, revises, note: ownNote, tags: fileTags }: PickedFile): Promise<CaseDocument> {
    if (!revises || !before) {
      return designApi.uploadDocument(caseId, file, { title: title.trim(), category, note: only ? note.trim() : '', clientVisible, ...(category === 'drawing' && { trades: tradesOf(fileTags) }) })
    }
    const base = { title: before.title, category: before.category, groupId: before.groupId }
    if (before.category !== 'drawing') {
      return designApi.uploadDocument(caseId, file, { ...base, note: (only ? note : ownNote).trim(), clientVisible: only ? clientVisible : before.clientVisible })
    }
    return designApi.uploadDocument(caseId, file, {
      ...base,
      ...(only
        ? { note: revisionNote(kinds, note), clientVisible, affectsCrews, revisionTrades: affectsCrews ? tradesOf(tags) : [] }
        : { note: ownNote.trim(), clientVisible: before.clientVisible, affectsCrews: true, revisionTrades: tradesOf(fileTags) }),
    })
  }

  async function store(): Promise<boolean> {
    if (sending.length === 0 || nameless) {
      return false
    }
    const undecided = sending.find(({ unsure }) => unsure)
    if (undecided) {
      setError(nameTaken(undecided))
      return false
    }
    const uploaded: number[] = []
    const failed: PickedFile[] = []
    let problem = ''
    for (const [index, file] of sending.entries()) {
      setProgress(sending.length > 1 ? `上傳中 ${index + 1}／${sending.length}…` : '上傳中…')
      try {
        uploaded.push((await send(file)).groupId)
      } catch (failure) {
        failed.push(file)
        problem = errorMessage(failure)
      }
    }
    setProgress('')
    if (failed.length === 0) {
      onUploaded(uploaded)
      return true
    }
    setError(sending.length > 1 ? `${failed.length} 個檔案沒有上傳：${problem}` : problem)
    if (uploaded.length > 0) {
      setFiles(failed)
      if (failed.length === 1) {
        setNote(failed[0].note)
        setClientVisible(failed[0].revises ? (failed[0].known?.clientVisible ?? true) : clientVisible)
      }
      onSome()
    }
    return false
  }

  const heading = revising ? `上傳新版本：${revising.title}` : '上傳圖面或合約'
  const { form, submit } = useKeepTyping({
    value: [files.map(({ key, title, category, revises, skipped, note: ownNote, tags: fileTags }) => [key, title, category, revises, skipped, ownNote, fileTags]), note, clientVisible, kinds, affectsCrews, tags],
    what: sending.length > 1 ? `要上傳的 ${sending.length} 個檔案` : only?.title.trim() || '要上傳的檔案',
    save: store,
  })

  return (
    <form ref={form} className="card stack" onSubmit={submit}>
      <h2>{heading}</h2>
      <FileButton label={files.length > 0 ? '重新選檔案' : '選檔案'} accept={acceptTypes} multiple={!revising} describedBy={limits} onPick={pick} />
      <p id={limits} className="hint">
        {revising ? 'PDF 或照片，20 MB 以內' : 'PDF 或照片，20 MB 以內，可一次選多個'}
      </p>
      {only && <p className="muted">已選取：{only.file.name}</p>}
      {only?.known && !revising && <VersionOrNew known={only.known} revises={only.unsure ? undefined : only.revises} onChange={(revises) => chooseVersion(only, revises)} />}
      {only && !target && (
        <>
          <label className="field">
            <span>名稱</span>
            <input className="input" placeholder="例：水電配置圖" value={only.title} onChange={(e) => change(only.key, renamed(only, e.target.value, groups, scheduled))} />
          </label>
          <label className="field">
            <span>類別</span>
            <select className="input" value={only.category} onChange={(e) => change(only.key, { category: e.target.value as DocumentCategory })}>
              {documentCategories.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
        </>
      )}
      {files.length > 1 && (
        <ul className="picked-files">
          {files.map((picked) => (
            <PickedFileRow
              key={picked.key}
              picked={picked}
              scheduled={scheduled}
              onChange={(changes) => change(picked.key, changes)}
              onRename={(title) => change(picked.key, renamed(picked, title, groups, scheduled))}
              onChooseVersion={(revises) => chooseVersion(picked, revises)}
            />
          ))}
        </ul>
      )}
      {only && fresh.some(({ category }) => category === 'drawing') && <DrawingTradesField value={tags} known={known} onChange={setTags} />}
      {revised && <RevisionKindChips value={kinds} onChange={setKinds} />}
      {(only || revising) && (
        <label className="field">
          <span>{target ? '這版改了什麼' : '備註'}</span>
          <textarea className="input" rows={2} placeholder={target ? '例：廚房插座移到右側' : ''} value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
      )}
      {revised && <p className="hint">可以不填。師傅{clientVisible ? '和業主' : ''}看得到這段文字，內部的話請不要寫在這裡。</p>}
      {revised && <RevisionTradesField tags={tags} known={known} affectsCrews={affectsCrews} onTagsChange={setTags} onAffectsCrewsChange={setAffectsCrews} />}
      {(only || revising || fresh.length > 0) && (
        <label className="checkbox">
          <input type="checkbox" checked={clientVisible} onChange={(e) => setClientVisible(e.target.checked)} />
          業主可在進度連結看到
        </label>
      )}
      <ErrorText message={error} />
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" onClick={onCancel}>
          取消
        </button>
        <button type="submit" className="button button--primary" disabled={progress !== '' || sending.length === 0 || nameless}>
          {progress || (files.length > 1 ? `上傳 ${sending.length} 個檔案` : '上傳')}
        </button>
      </div>
    </form>
  )
}

export default UploadForm
