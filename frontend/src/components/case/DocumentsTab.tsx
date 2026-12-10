import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { api, documentFileUrl, errorMessage } from '../../api/client.ts'
import type { Case, CaseDocument, DocumentCategory } from '../../api/types.ts'
import { categoryLabel, documentCategories, documentMessage, formatFileSize, groupDocuments, titleFromFileName } from '../../lib/documents.ts'
import { formatDate } from '../../lib/format.ts'
import ErrorText from '../ErrorText.tsx'
import ShareActions from '../ShareActions.tsx'

const acceptTypes = 'application/pdf,image/jpeg,image/png,image/webp'

type UploadTarget = { groupId?: number; title: string; category: DocumentCategory; clientVisible: boolean }

function DocumentsTab({ caseData }: { caseData: Case }) {
  const [documents, setDocuments] = useState<CaseDocument[]>([])
  const [loaded, setLoaded] = useState(false)
  const [target, setTarget] = useState<UploadTarget | null>(null)
  const [error, setError] = useState('')

  const load = useCallback(() => {
    api
      .listDocuments(caseData.id)
      .then((result) => {
        setDocuments(result)
        setLoaded(true)
      })
      .catch((failure) => setError(errorMessage(failure)))
  }, [caseData.id])

  useEffect(load, [load])

  async function remove(document: CaseDocument) {
    try {
      await api.deleteDocument(document.id)
      setError('')
      load()
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  const groups = groupDocuments(documents)

  return (
    <section className="stack">
      <ErrorText message={error} />
      {target ? (
        <UploadForm
          caseId={caseData.id}
          target={target}
          onCancel={() => setTarget(null)}
          onUploaded={() => {
            setTarget(null)
            load()
          }}
        />
      ) : (
        <button type="button" className="button button--primary button--block" onClick={() => setTarget({ title: '', category: 'drawing', clientVisible: true })}>
          上傳圖面或合約
        </button>
      )}
      {loaded && groups.length === 0 && <p className="muted">還沒有檔案。平面圖、水電圖、合約掃描檔上傳後，改版只要「上傳新版本」，師傅和業主看到的連結永遠是最新版。</p>}
      {groups.length > 0 && (
        <ul className="group">
          {groups.map(({ latest, older }) => (
            <DocumentRow
              key={latest.groupId}
              caseData={caseData}
              latest={latest}
              older={older}
              onNewVersion={() => setTarget({ groupId: latest.groupId, title: latest.title, category: latest.category, clientVisible: latest.clientVisible })}
              onDelete={remove}
            />
          ))}
        </ul>
      )}
    </section>
  )
}

type RowProps = {
  caseData: Case
  latest: CaseDocument
  older: CaseDocument[]
  onNewVersion: () => void
  onDelete: (document: CaseDocument) => void
}

function DocumentRow({ caseData, latest, older, onNewVersion, onDelete }: RowProps) {
  const [linkToken, setLinkToken] = useState('')
  const [error, setError] = useState('')

  async function handleLink() {
    try {
      setLinkToken((await api.documentLink(latest.id)).token)
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  return (
    <li className="group__item">
      <div className="row">
        <a className="group__title" href={documentFileUrl(latest.id)} target="_blank" rel="noreferrer">
          {latest.title}
        </a>
        <span className="badge">第 {latest.version} 版</span>
      </div>
      <span className="muted">
        {categoryLabel(latest.category)}・{formatDate(latest.createdAt)}・{formatFileSize(latest.size)}
        {latest.clientVisible ? '・業主看得到' : '・僅自己'}
      </span>
      {latest.note && <p className="pre-wrap">{latest.note}</p>}
      <ErrorText message={error} />
      <div className="button-row">
        <a className="button button--secondary button--small" href={documentFileUrl(latest.id)} target="_blank" rel="noreferrer">
          開啟
        </a>
        <button type="button" className="button button--secondary button--small" onClick={onNewVersion}>
          上傳新版本
        </button>
        {!linkToken && (
          <button type="button" className="button button--line button--small" onClick={handleLink}>
            傳到 LINE
          </button>
        )}
      </div>
      {linkToken && <ShareActions token={linkToken} title="連結已產生，傳給師傅或業主" message={documentMessage(caseData, latest)} />}
      <details>
        <summary>{older.length > 0 ? `舊版本（${older.length}）與刪除` : '刪除'}</summary>
        <ul className="group">
          {[latest, ...older].map((version) => (
            <li key={version.id} className="group__item">
              <div className="row">
                <a href={documentFileUrl(version.id)} target="_blank" rel="noreferrer">
                  第 {version.version} 版・{formatDate(version.createdAt)}
                </a>
                <button type="button" className="button button--danger-text button--small" onClick={() => onDelete(version)}>
                  刪除
                </button>
              </div>
              {version.note && version.id !== latest.id && <span className="muted pre-wrap">{version.note}</span>}
            </li>
          ))}
        </ul>
      </details>
    </li>
  )
}

type FormProps = {
  caseId: number
  target: UploadTarget
  onCancel: () => void
  onUploaded: () => void
}

function UploadForm({ caseId, target, onCancel, onUploaded }: FormProps) {
  const [file, setFile] = useState<File | null>(null)
  const [title, setTitle] = useState(target.title)
  const [category, setCategory] = useState<DocumentCategory>(target.category)
  const [clientVisible, setClientVisible] = useState(target.clientVisible)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const newVersion = target.groupId !== undefined

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!file) {
      return
    }
    setBusy(true)
    try {
      await api.uploadDocument(caseId, file, { title: title.trim(), category, note: note.trim(), groupId: target.groupId, clientVisible })
      onUploaded()
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
    }
  }

  return (
    <form className="card stack" onSubmit={handleSubmit}>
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
        </>
      )}
      <label className="field">
        <span>{newVersion ? '這版改了什麼' : '備註'}</span>
        <textarea className="input" rows={2} placeholder={newVersion ? '例：廚房插座移到右側' : ''} value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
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
