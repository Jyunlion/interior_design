import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { borrowedApi } from '../api/borrowed.ts'
import type { BorrowedSample } from '../api/types.ts'
import ActionBar from '../components/ActionBar.tsx'
import SampleForm from '../components/borrowed/SampleForm.tsx'
import VendorShelf from '../components/borrowed/VendorShelf.tsx'
import ErrorText from '../components/ErrorText.tsx'
import LoadRetryNotice from '../components/LoadRetryNotice.tsx'
import MoreRows from '../components/MoreRows.tsx'
import EmptySketch, { type SketchRow } from '../components/EmptySketch.tsx'
import PageHeader from '../components/PageHeader.tsx'
import { borrowedPagePath, borrowedPath } from '../lib/borrowedPath.ts'
import { groupBorrowed, returnState, sampleLabel } from '../lib/borrowedSamples.ts'
import { formatShortDate, todayInTaipei } from '../lib/format.ts'
import { leaveQuietly } from '../lib/leaving.ts'
import { materialsPath } from '../lib/materials.ts'
import { useLoaded } from '../lib/useLoaded.ts'
import '../styles/borrowed-samples.css'
import { errorMessage } from '../api/request.ts'
import { formatDay } from '../lib/dateText.ts'

const returnedShown = 10

function ReturnedFold({ samples, busy, onUndo }: { samples: BorrowedSample[]; busy: boolean; onUndo: (sample: BorrowedSample) => void }) {
  const [all, setAll] = useState(false)
  if (samples.length === 0) {
    return null
  }
  return (
    <details className="samples-returned">
      <summary>已還的 {samples.length} 件</summary>
      <ul className="group">
        {samples.slice(0, all ? undefined : returnedShown).map((sample) => (
          <li key={sample.id} className="row">
            <span className="group__main">
              <span className="group__title">{sampleLabel(sample)}</span>
              <span className="muted">
                {sample.vendor}・{formatShortDate(sample.returnedAt ?? '')} 還的
              </span>
            </span>
            <button type="button" className="button button--quiet button--small" aria-label={`改回還沒還：${sampleLabel(sample)}`} disabled={busy} onClick={() => onUndo(sample)}>
              改回還沒還
            </button>
          </li>
        ))}
        <MoreRows hidden={Math.max(0, samples.length - returnedShown)} open={all} onToggle={() => setAll(!all)} />
      </ul>
    </details>
  )
}

const sampleRows: SketchRow[] = [
  { name: '霧面灰磁磚板', detail: '磁磚行', end: '3/20 前還' },
  { name: '胡桃木皮', detail: '木皮行', end: '3/25 前還' },
]

function BorrowedSamplesPage() {
  const list = useLoaded('borrowed-samples', borrowedApi.list)
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [today] = useState(todayInTaipei)
  const [files, setFiles] = useState<File[]>([])
  const [justReturned, setJustReturned] = useState<ReadonlySet<number>>(new Set())
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const item = params.get('item')
  const samples = list.value?.samples ?? []
  const sample = samples.find(({ id }) => String(id) === item)

  function keep(changed: BorrowedSample[]) {
    if (list.value) {
      const ids = new Set(changed.map(({ id }) => id))
      const vendors = [...new Set([...changed.map(({ vendor }) => vendor), ...list.value.vendors])]
      list.set({ vendors, samples: [...changed, ...samples.filter(({ id }) => !ids.has(id))] })
    }
  }

  async function change(work: () => Promise<BorrowedSample[]>): Promise<boolean> {
    setBusy(true)
    try {
      keep(await work())
      setError('')
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      return false
    } finally {
      setBusy(false)
    }
  }

  async function setReturned(chosen: BorrowedSample[], returned: boolean) {
    const ids = chosen.map(({ id }) => id)
    setNotice('')
    if (await change(() => borrowedApi.setReturned(ids, returned))) {
      setJustReturned((current) => (returned ? new Set([...current, ...ids]) : new Set([...current].filter((id) => !ids.includes(id)))))
    }
  }

  function openNew(chosen: File[]) {
    setFiles(chosen)
    setNotice('')
    void navigate(borrowedPagePath('new'))
  }

  function backToList(told: string) {
    setNotice(told)
    leaveQuietly(() => navigate(borrowedPath, { replace: true }))
  }

  if (list.value && (item === 'new' || sample)) {
    return (
      <main className="page page--with-bar">
        <PageHeader title={sample ? '借來的樣品' : '記借來的樣品'} backTo={borrowedPath} />
        <SampleForm
          key={item}
          sample={sample}
          vendors={list.value.vendors}
          files={sample ? [] : files}
          caseId={Number(params.get('case')) || 0}
          onSaved={(saved) => {
            keep(saved)
            setFiles([])
            backToList(`已記下 ${saved.length} 件，${saved[0].vendor} ${formatDay(saved[0].returnOn)}要還`)
          }}
          onDeleted={(gone) => {
            list.set({ vendors: list.value?.vendors ?? [], samples: samples.filter(({ id }) => id !== gone) })
            backToList('已刪除')
          }}
        />
      </main>
    )
  }

  const shelves = groupBorrowed(samples.filter(({ id, returnedAt }) => returnedAt === null || justReturned.has(id)))
  const open = samples.filter(({ returnedAt }) => returnedAt === null)
  const pressing = open.filter(({ returnOn }) => returnState(returnOn, today) !== 'later').length
  return (
    <main className="page page--with-bar page--wide">
      <PageHeader title="借來的樣品" backTo={materialsPath} />
      {!list.value && (list.phase === 'failed' ? <LoadRetryNotice text="樣品沒載入。" onRetry={list.reload} /> : <p className="muted">載入中…</p>)}
      {open.length > 0 && (
        <p className="muted">
          手上 {open.length} 件{pressing > 0 && `，${pressing} 件該還了`}
        </p>
      )}
      <ErrorText message={error} reveal />
      {list.value && shelves.length === 0 && <EmptySketch title="手上沒有借來的樣品" rows={sampleRows} />}
      <div className="sample-shelves">
        {shelves.map((group) => (
          <VendorShelf key={group.vendor} group={group} today={today} busy={busy} onReturn={(chosen, returned) => void setReturned(chosen, returned)} onExtend={(chosen, day) => change(() => borrowedApi.extend(chosen.map(({ id }) => id), day))} />
        ))}
      </div>
      <ReturnedFold samples={samples.filter(({ id, returnedAt }) => returnedAt !== null && !justReturned.has(id))} busy={busy} onUndo={(chosen) => void setReturned([chosen], false)} />
      {list.value && (
        <ActionBar status={notice || undefined}>
          <button type="button" className="button button--secondary" onClick={() => openNew([])}>
            不拍照
          </button>
          <label className="button button--primary">
            拍樣品
            <input
              className="visually-hidden"
              type="file"
              accept="image/*"
              capture="environment"
              onChange={(event) => {
                const chosen = [...(event.target.files ?? [])]
                event.target.value = ''
                if (chosen.length > 0) {
                  openNew(chosen)
                }
              }}
            />
          </label>
        </ActionBar>
      )}
    </main>
  )
}

export default BorrowedSamplesPage
