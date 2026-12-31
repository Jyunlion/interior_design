import { useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import type { LineDay, LineImportResult, LineMessage } from '../api/types.ts'
import EmptySketch, { type SketchRow } from '../components/EmptySketch.tsx'
import ErrorText from '../components/ErrorText.tsx'
import FileButton from '../components/FileButton.tsx'
import HelpFold from '../components/HelpFold.tsx'
import PageHeader from '../components/PageHeader.tsx'
import type { ChangeOrderDraft, SiteLogDraft } from '../lib/drafts.ts'
import { decodeLineChatFile, lineChatTooLarge, maxLineChatFileBytes } from '../lib/lineChatFile.ts'
import { useKeepTyping } from '../lib/unsavedEdits.ts'
import { useFreshLoad } from '../lib/useFreshLoad.ts'
import { casePageApi } from '../api/casePage.ts'
import { siteLogsApi } from '../api/siteLogs.ts'
import { errorMessage } from '../api/request.ts'

const sections = [
  { key: 'progress', label: '進度' },
  { key: 'issues', label: '問題' },
  { key: 'decisions', label: '決議' },
  { key: 'todos', label: '待辦' },
] as const

function dayStatus(day: LineDay): { label: string; className: string } {
  if (!day.digest) {
    return { label: '未整理', className: 'badge' }
  }
  if (day.digest.status === 'saved') {
    return { label: '已存成日誌', className: 'badge badge--confirmed' }
  }
  if (day.hasNewMessages) {
    return { label: '有新訊息', className: 'badge badge--warning' }
  }
  return { label: '待確認', className: 'badge badge--sent' }
}

function importSummary(result: LineImportResult): string {
  const who = result.chatName ? `「${result.chatName}」` : ''
  if (result.imported === 0) {
    return `${who}沒有新訊息（${result.duplicates} 則之前已匯入）`
  }
  return `已匯入${who} ${result.imported} 則新訊息，共 ${result.dates.length} 天${result.duplicates ? `（略過 ${result.duplicates} 則重複）` : ''}`
}

function ImportForm({ caseId, onImported }: { caseId: number; onImported: () => void }) {
  const [text, setText] = useState('')
  const [chatName, setChatName] = useState('')
  const [fileName, setFileName] = useState('')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function handleFile(file: File | undefined) {
    if (!file) {
      return
    }
    if (file.size > maxLineChatFileBytes) {
      setError(lineChatTooLarge)
      return
    }
    setError('')
    setText(decodeLineChatFile(new Uint8Array(await file.arrayBuffer())))
    setFileName(file.name)
  }

  async function store(): Promise<boolean> {
    if (!text.trim()) {
      setError('請選擇 LINE 匯出的 .txt 檔，或貼上對話')
      return false
    }
    setBusy(true)
    setError('')
    try {
      const result = await siteLogsApi.importLine(caseId, chatName.trim(), text)
      setNotice(importSummary(result))
      setText('')
      setFileName('')
      onImported()
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      return false
    } finally {
      setBusy(false)
    }
  }

  const { form, submit } = useKeepTyping({ value: text, what: '還沒匯入的 LINE 對話', save: store })

  return (
    <form ref={form} className="card stack" onSubmit={submit}>
      <strong>匯入 LINE 對話</strong>
      <HelpFold topic="怎麼從 LINE 存聊天記錄">在 LINE 聊天室右上角選單 →「其他設定」→「傳送聊天記錄」，存成檔案後選取。同一段匯入兩次，重複的會自動略過。</HelpFold>
      <FileButton label={fileName ? '換一個檔案' : '選聊天記錄檔（.txt）'} accept=".txt,text/plain" onPick={([file]) => void handleFile(file)} />
      {fileName && <p className="muted">已選取：{fileName}</p>}
      <label className="field">
        <span>或貼上對話</span>
        <textarea className="input" rows={4} value={fileName ? '' : text} placeholder={'2026/12/09（二）\n09:15\t王師傅\t今天開始配管'} disabled={Boolean(fileName)} onChange={(e) => setText(e.target.value)} />
      </label>
      <label className="field">
        <span>對象名稱（選填）</span>
        <input className="input" value={chatName} placeholder="例：王師傅 水電；沒填會用檔案裡的名稱" onChange={(e) => setChatName(e.target.value)} />
      </label>
      {notice && <p className="notice">{notice}</p>}
      <ErrorText message={error} />
      <button className="button button--primary" type="submit" disabled={busy}>
        {busy ? '匯入中…' : '匯入'}
      </button>
    </form>
  )
}

function DayCard({ caseId, day, onChanged }: { caseId: number; day: LineDay; onChanged: () => void }) {
  const navigate = useNavigate()
  const [messages, setMessages] = useState<LineMessage[] | null>(null)
  const [addedTodos, setAddedTodos] = useState<string[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const status = dayStatus(day)
  const digest = day.digest
  const editable = !digest || digest.status === 'draft'

  async function handleGenerate() {
    setBusy(true)
    setError('')
    try {
      await siteLogsApi.generateDigest(caseId, day.date)
      onChanged()
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  async function toggleMessages() {
    if (messages) {
      setMessages(null)
      return
    }
    try {
      setMessages(await siteLogsApi.listLineMessages(caseId, day.date))
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  function saveAsSiteLog() {
    if (!digest) {
      return
    }
    const draft: SiteLogDraft = { logDate: day.date, summary: digest.content.logText, digestId: digest.id }
    navigate(`/cases/${caseId}/site-logs/new`, { state: draft })
  }

  async function addTodo(line: string) {
    try {
      await casePageApi.createTodo(caseId, { title: line.slice(0, 200), dueOn: '', forClient: false })
      setAddedTodos((current) => [...current, line])
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  function toChangeOrder(draft: ChangeOrderDraft) {
    navigate(`/cases/${caseId}/change-orders/new`, { state: draft })
  }

  return (
    <li className="card stack">
      <div className="row">
        <span>
          <strong>{day.date}</strong> <span className="muted">{day.messageCount} 則</span>
        </span>
        <span className={status.className}>{status.label}</span>
      </div>
      {digest && (
        <>
          {sections.map(({ key, label }) =>
            digest.content[key].length > 0 ? (
              <div key={key}>
                <span className="muted">{label}</span>
                <ul>
                  {digest.content[key].map((line) =>
                    key === 'todos' ? (
                      <li key={line}>
                        <span className="row">
                          <span>{line}</span>
                          {addedTodos.includes(line) ? (
                            <span className="muted">已加到待辦</span>
                          ) : (
                            <button type="button" className="button button--secondary button--small" aria-label={`加到待辦：${line}`} onClick={() => addTodo(line)}>
                              加到待辦
                            </button>
                          )}
                        </span>
                      </li>
                    ) : (
                      <li key={line}>{line}</li>
                    ),
                  )}
                </ul>
              </div>
            ) : null,
          )}
          {digest.content.changeCandidates.length > 0 && (
            <div className="stack">
              <span className="text-warning">可能的追加減</span>
              {digest.content.changeCandidates.map((candidate) => (
                <div key={candidate.title} className="row">
                  <span>
                    {candidate.title}
                    {candidate.reason && <span className="muted">（{candidate.reason}）</span>}
                  </span>
                  <button type="button" className="button button--secondary button--small" onClick={() => toChangeOrder(candidate)}>
                    轉成變更單草稿
                  </button>
                </div>
              ))}
            </div>
          )}
          <p className="pre-wrap">{digest.content.logText}</p>
          {digest.source === 'plain' && <p className="hint">尚未設定 AI，這是依時間列出的原始訊息。</p>}
        </>
      )}
      {day.digestFailed && !busy && !error && <p className="error-text">整理失敗，請再試一次</p>}
      <ErrorText message={error} />
      {editable && digest && (
        <button type="button" className="button button--primary button--block" onClick={saveAsSiteLog}>
          存成施工日誌
        </button>
      )}
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary button--small" onClick={toggleMessages}>
          {messages ? '收起原始訊息' : '查看原始訊息'}
        </button>
        {editable && (
          <button type="button" className={`button button--small ${digest ? 'button--secondary' : 'button--primary'}`} disabled={busy} onClick={handleGenerate}>
            {busy ? '整理中…' : digest ? '重新整理' : '整理'}
          </button>
        )}
      </div>
      {messages && (
        <ul className="list">
          {messages.map((message, index) => (
            <li key={index} className="pre-wrap">
              <span className="muted">
                {message.chatName && `【${message.chatName}】`}
                {message.time} {message.sender}：
              </span>
              {message.body}
            </li>
          ))}
        </ul>
      )}
    </li>
  )
}

const sampleDay: SketchRow[] = [
  { name: '進度', detail: '浴室配管完成，明天試水' },
  { name: '待辦', detail: '確認廚房插座高度', end: '＋ 待辦' },
  { name: '可能的追加減', detail: '陽台多一個水龍頭', end: '→ 變更單' },
]

function LineChatPage() {
  const caseId = Number(useParams().caseId)
  const [days, setDays] = useState<LineDay[] | null>(null)
  const [importOpen, setImportOpen] = useState(false)
  const [error, setError] = useState('')

  const { load: reload } = useFreshLoad(
    caseId,
    () => casePageApi.listLineDays(caseId),
    (result) => {
      setDays(result)
      if (result.length === 0) {
        setImportOpen(true)
      }
    },
    (failure) => setError(errorMessage(failure)),
  )

  const pending = days?.filter((day) => day.digest?.status === 'draft').length ?? 0

  return (
    <main className="page">
      <PageHeader title="LINE 對話整理" backTo={`/cases/${caseId}?tab=logs`} />
      <div className="stack">
        {importOpen ? (
          <ImportForm caseId={caseId} onImported={reload} />
        ) : (
          <button type="button" className="button button--secondary button--block" onClick={() => setImportOpen(true)}>
            匯入新的 LINE 對話
          </button>
        )}
        <ErrorText message={error} />
        {days && days.length > 0 && (
          <h2 className="section-title">
            每日整理 {pending > 0 && <span className="badge badge--attention">{pending} 天待確認</span>}
          </h2>
        )}
        {days?.length === 0 && <EmptySketch title="匯入後，每天早上 7 點整理成一天一張" rows={sampleDay} />}
        <ul className="list">
          {days?.map((day) => (
            <DayCard key={day.date} caseId={caseId} day={day} onChanged={reload} />
          ))}
        </ul>
        {days && days.length > 0 && <p className="hint">每天早上 7 點自動整理。</p>}
      </div>
    </main>
  )
}

export default LineChatPage
