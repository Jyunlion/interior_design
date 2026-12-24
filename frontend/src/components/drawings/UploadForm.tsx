import { useMemo, useState } from 'react'
import { api, errorMessage } from '../../api/client.ts'
import type { CaseDocument, DocumentCategory } from '../../api/types.ts'
import { documentCategories, type DocumentGroup } from '../../lib/documents.ts'
import { tagsFrom, tradesOf } from '../../lib/drawingTrades.ts'
import { revisionNote } from '../../lib/drawingUpdates.ts'
import { nameTaken, type PickedFile, pickedFiles, renamed } from '../../lib/fileMatches.ts'
import { useKeepTyping } from '../../lib/unsavedEdits.ts'
import { RevisionKindChips, RevisionTradesField } from '../case/RevisionFields.tsx'
import DrawingTradesField from '../DrawingTradesField.tsx'
import ErrorText from '../ErrorText.tsx'
import PickedFileRow from './PickedFileRow.tsx'
import VersionOrNew from './VersionOrNew.tsx'

const acceptTypes = 'application/pdf,image/jpeg,image/png,image/webp'

const revisionTradesOf = ({ trades = [], revisionTrades = [] }: CaseDocument) => (trades.length > 0 ? trades : revisionTrades)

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
  const [files, setFiles] = useState<PickedFile[]>([])
  const [clientVisible, setClientVisible] = useState(revising?.clientVisible ?? true)
  const [note, setNote] = useState('')
  const [kinds, setKinds] = useState<string[]>([])
  const [affectsCrews, setAffectsCrews] = useState(true)
  const [tags, setTags] = useState(() => tagsFrom(revising && revisionTradesOf(revising)))
  const [progress, setProgress] = useState('')
  const [error, setError] = useState('')
  const only = files.length === 1 ? files[0] : undefined
  const target = revising ?? (only?.revises ? only.known : undefined)
  const revised = target?.category === 'drawing'
  const known = useMemo(() => [...scheduled, ...(target ? revisionTradesOf(target) : [])], [scheduled, target])
  const sending = files.filter(({ skipped }) => !skipped)
  const fresh = target ? [] : sending.filter(({ revises }) => !revises)
  const nameless = fresh.some(({ title }) => !title.trim())

  function change(key: string, changes: Partial<PickedFile>) {
    setFiles((current) => current.map((file) => (file.key === key ? { ...file, ...changes } : file)))
  }

  function startFrom(before?: CaseDocument) {
    setTags(tagsFrom(before && revisionTradesOf(before)))
    setClientVisible(before?.clientVisible ?? true)
  }

  function chooseVersion(picked: PickedFile, revises: boolean) {
    change(picked.key, { revises, unsure: false })
    setError('')
    startFrom(revises ? picked.known : undefined)
  }

  function pick(chosen: File[]) {
    const next = pickedFiles(chosen, groups)
    if (revising) {
      setFiles(next.map((picked) => ({ ...picked, title: revising.title, category: revising.category, known: revising, revises: true })))
      return
    }
    setFiles(next)
    startFrom(next.length === 1 ? next[0].known : undefined)
  }

  function send({ file, title, category, known: before, revises, note: ownNote }: PickedFile): Promise<CaseDocument> {
    if (!revises || !before) {
      return api.uploadDocument(caseId, file, { title: title.trim(), category, note: only ? note.trim() : '', clientVisible, ...(category === 'drawing' && { trades: tradesOf(tags) }) })
    }
    const base = { title: before.title, category: before.category, groupId: before.groupId }
    if (before.category !== 'drawing') {
      return api.uploadDocument(caseId, file, { ...base, note: (only ? note : ownNote).trim(), clientVisible: only ? clientVisible : before.clientVisible })
    }
    return api.uploadDocument(caseId, file, {
      ...base,
      ...(only
        ? { note: revisionNote(kinds, note), clientVisible, affectsCrews, revisionTrades: affectsCrews ? tradesOf(tags) : [] }
        : { note: ownNote.trim(), clientVisible: before.clientVisible, affectsCrews: true, revisionTrades: revisionTradesOf(before) }),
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
      onSome()
    }
    return false
  }

  const heading = revising ? `上傳新版本：${revising.title}` : '上傳圖面或合約'
  const { form, submit } = useKeepTyping({
    value: [files.map(({ key, title, category, revises, skipped, note: ownNote }) => [key, title, category, revises, skipped, ownNote]), note, clientVisible, kinds, affectsCrews, tags],
    what: sending.length > 1 ? `要上傳的 ${sending.length} 個檔案` : only?.title.trim() || '要上傳的檔案',
    save: store,
  })

  return (
    <form ref={form} className="card stack" onSubmit={submit}>
      <h2>{heading}</h2>
      <label className="field">
        <span>{revising ? '檔案（PDF 或照片，20 MB 以內）' : '檔案（PDF 或照片，20 MB 以內，可一次選多個）'}</span>
        <input className="input" type="file" accept={acceptTypes} multiple={!revising} onChange={(e) => pick([...(e.target.files ?? [])])} />
      </label>
      {only?.known && !revising && <VersionOrNew known={only.known} revises={only.unsure ? undefined : only.revises} onChange={(revises) => chooseVersion(only, revises)} />}
      {only && !target && (
        <>
          <label className="field">
            <span>名稱</span>
            <input className="input" placeholder="例：水電配置圖" value={only.title} onChange={(e) => change(only.key, renamed(e.target.value, groups))} />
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
              onChange={(changes) => change(picked.key, changes)}
              onRename={(title) => change(picked.key, renamed(title, groups))}
              onChooseVersion={(revises) => chooseVersion(picked, revises)}
            />
          ))}
        </ul>
      )}
      {fresh.some(({ category }) => category === 'drawing') && <DrawingTradesField value={tags} known={known} onChange={setTags} />}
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
