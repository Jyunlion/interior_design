import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import type { Quote } from '../api/types.ts'
import { keepAgenda } from '../lib/agendaPath.ts'
import { quotePath } from '../lib/quoteLinks.ts'
import DeleteConfirm from './DeleteConfirm.tsx'

export function ReviseSentQuote({ version, busy, onRevise }: { version: number; busy: boolean; onRevise: () => void }) {
  return (
    <button type="button" className="button button--secondary button--block" disabled={busy} aria-busy={busy} onClick={onRevise}>
      {busy ? '處理中…' : `改成第 ${version + 1} 版`}
    </button>
  )
}

export function UnsentVersionNotice({ version, replaces, onDrop }: { version: number; replaces: number; onDrop: () => Promise<unknown> }) {
  const [dropping, setDropping] = useState(false)
  if (dropping) {
    return <DeleteConfirm label={`第 ${version} 版草稿`} consequence={`第 ${replaces} 版會恢復成等業主確認，連結照用。`} onDelete={onDrop} onCancel={() => setDropping(false)} />
  }
  return (
    <div className="notice stack">
      <p>
        業主的連結還是第 {replaces} 版，現在不能簽。傳出第 {version} 版後，從原連結就能看到新版。
      </p>
      <button type="button" className="button button--secondary button--small" onClick={() => setDropping(true)}>
        不改了，維持第 {replaces} 版
      </button>
    </div>
  )
}

export function SignedStillStands({ signed, version }: { signed: number; version: number }) {
  return (
    <p>
      <strong>第 {signed} 版已簽名，照樣有效。</strong>業主簽了第 {version} 版才換掉。
    </p>
  )
}

export function ReplacedQuoteNotice({ caseId, newer }: { caseId: number; newer: NonNullable<Quote['newer']> }) {
  const [params] = useSearchParams()
  return (
    <div className="notice stack">
      <p>{newer.status === 'draft' ? `正在改成第 ${newer.version} 版，還沒傳給業主。` : `已換成第 ${newer.version} 版。`}</p>
      <Link className="button button--secondary button--small" to={keepAgenda(quotePath(newer.id, caseId), params)}>
        {newer.status === 'draft' ? `繼續編輯第 ${newer.version} 版` : `看第 ${newer.version} 版`}
      </Link>
    </div>
  )
}
