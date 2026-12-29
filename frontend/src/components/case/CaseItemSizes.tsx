import { useRef, useState, type FormEvent, type ReactNode } from 'react'
import { api } from '../../api/client.ts'
import type { Case, ClientItem, ClientItemSpec } from '../../api/types.ts'
import { answeredByClient, askedItems, gapsText, isSizeOnly, missingSizes, sizePresets, sizesAskMessage, specText } from '../../lib/itemSizes.ts'
import { shareUrlAt } from '../../lib/share.ts'
import DesignIcon from '../DesignIcon.tsx'
import ErrorText from '../ErrorText.tsx'
import ItemSizeFields from '../ItemSizeFields.tsx'
import ShareActions from '../ShareActions.tsx'
import { useSizeDraft } from '../useSizeDraft.ts'
import { differs, useGuardedSend, useUnsavedEdit } from '../../lib/unsavedEdits.ts'
import { useRowEditors } from '../../lib/useRowEditors.ts'
import RowEditor from '../RowEditor.tsx'
import { useLatestCallback } from '../../lib/useLatestCallback.ts'
import '../../styles/item-sizes.css'
import { itemSizesApi } from '../../api/clientLists.ts'
import { photoUrl } from '../../api/fileUrls.ts'
import { errorMessage } from '../../api/request.ts'
import { itemSizesAnchor } from '../../lib/casePlaces.ts'

type Run = (change: () => Promise<unknown>) => Promise<boolean>

function AskPicker({ asked, onAsk, onCancel }: { asked: string[]; onAsk: (names: string[]) => Promise<boolean>; onCancel: () => void }) {
  const [picked, setPicked] = useState<string[]>([])
  const [other, setOther] = useState('')
  const [busy, setBusy] = useState(false)
  const choices = sizePresets.map(({ name }) => name).filter((name) => !asked.includes(name))
  const names = [...picked, ...other.split(/[、,，\n]/).map((name) => name.trim()).filter(Boolean)]

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    await onAsk(names)
    setBusy(false)
  }

  return (
    <form className="client-item-form stack" aria-label="挑要問的家電家具" onSubmit={handleSubmit}>
      <div className="size-picks">
        {choices.map((name) => (
          <button
            key={name}
            type="button"
            className={`chip-link${picked.includes(name) ? ' chip-link--active' : ''}`}
            aria-pressed={picked.includes(name)}
            onClick={() => setPicked((current) => (current.includes(name) ? current.filter((one) => one !== name) : [...current, name]))}
          >
            {name}
          </button>
        ))}
      </div>
      <label className="field">
        <span>其他（用頓號分開）</span>
        <input className="input" value={other} maxLength={100} placeholder="例：飲水機、床（次臥）" onChange={(e) => setOther(e.target.value)} />
      </label>
      <p className="hint">加入後，業主在進度連結填尺寸。</p>
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" disabled={busy} onClick={onCancel}>
          取消
        </button>
        <button type="submit" className="button button--primary" disabled={busy || names.length === 0}>
          {names.length > 0 ? `加入 ${names.length} 項` : '加入'}
        </button>
      </div>
    </form>
  )
}

type PanelProps = { item: ClientItem; run: Run; onRestore: (spec: ClientItemSpec) => Promise<boolean>; onMarkUsed: (used: boolean) => void; onDone: () => void; details?: ReactNode; onDetails?: () => void }

function SizePanel({ item, run, onRestore, onMarkUsed, onDone, details, onDetails }: PanelProps) {
  const { size } = item
  const form = useSizeDraft(item.name, size)
  const [opened] = useState(form.draft)
  const [original] = useState<ClientItemSpec>(size)
  const panel = useRef<HTMLFormElement>(null)
  const [busy, setBusy] = useState(false)

  async function store(): Promise<boolean> {
    const spec = form.finish()
    if (!spec) {
      return false
    }
    setBusy(true)
    const saved = await run(() => itemSizesApi.save(item.id, { ...spec, seen: size.revision }))
    if (saved) {
      onDone()
    }
    setBusy(false)
    return saved
  }

  useUnsavedEdit({ dirty: !details && differs(form.draft, opened), what: `${item.name}的尺寸`, save: store, undo: () => onRestore(original), element: panel })

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    void store()
  }

  if (details) {
    return <div className="size-panel">{details}</div>
  }
  return (
    <form ref={panel} className="stack size-panel" onSubmit={handleSubmit}>
      {size.photoIds.map((id) => (
        <a key={id} href={photoUrl(id)} target="_blank" rel="noreferrer">
          看業主拍的標籤
        </a>
      ))}
      <ItemSizeFields name={item.name} form={form} />
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" disabled={busy} onClick={onDone}>
          取消
        </button>
        <button type="submit" className="button button--primary" disabled={busy}>
          儲存
        </button>
      </div>
      <div className="size-panel__more">
        {size.used && !size.changed && (
          <button type="button" className="button button--quiet button--small" onClick={() => onMarkUsed(false)}>
            改回還沒用在圖上
          </button>
        )}
        {onDetails && (
          <button type="button" className="button button--quiet button--small" onClick={onDetails}>
            改名稱、送達日或刪除
          </button>
        )}
      </div>
    </form>
  )
}

function ChangedNotice({ item, used, onAccept }: { item: ClientItem; used: ClientItemSpec; onAccept: () => void }) {
  return (
    <div className="notice notice--warning size-question">
      <p>圖上用的是 {specText(used)}，業主改了。</p>
      <button type="button" className="button button--secondary button--small" aria-label={`圖已照新的改：${item.name}`} disabled={item.size.widthMm * item.size.depthMm * item.size.heightMm === 0} onClick={onAccept}>
        圖已照新的改
      </button>
    </div>
  )
}

type Props = {
  caseData: Case
  items: ClientItem[]
  progressToken: string
  onProgressLink: () => Promise<boolean>
  onChanged: () => void
  onDetails: (item: ClientItem) => void
  detailsOf: (item: ClientItem) => ReactNode
}

function CaseItemSizes({ caseData, items, progressToken, onProgressLink, onChanged, onDetails, detailsOf }: Props) {
  const [picking, setPicking] = useState(false)
  const rows = useRowEditors()
  const [sharing, setSharing] = useState(false)
  const [error, setError] = useState('')
  const asked = askedItems(items).sort((a, b) => a.id - b.id)
  const missing = missingSizes(asked)
  const toAnswer = missing.filter((item) => !answeredByClient(item))
  const ready = asked.filter((item) => item.size.gaps.length === 0 && !item.size.used)

  const run: Run = async (change) => {
    try {
      await change()
      setError('')
      onChanged()
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      onChanged()
      return false
    }
  }

  const restore = useLatestCallback((id: number, spec: ClientItemSpec) => {
    const seen = items.find((item) => item.id === id)?.size.revision
    return seen === undefined ? Promise.resolve(false) : run(() => itemSizesApi.save(id, { ...spec, seen }))
  })

  const askSizes = useGuardedSend(async () => setSharing(Boolean(progressToken) || (await onProgressLink())))

  const markUsed = (marked: ClientItem[], used: boolean) =>
    run(() => itemSizesApi.markUsed(caseData.id, { items: marked.map(({ id, size }) => ({ id, seen: size.revision })), used }))

  return (
    <section id={itemSizesAnchor} className="stack" aria-labelledby="item-sizes-heading">
      <div className="row">
        <h2 id="item-sizes-heading" className="section-title section-title--icon">
          <DesignIcon shape="sizes" />
          家電家具尺寸{asked.length > 0 && <span className="muted size-count"> {missing.length > 0 ? `${asked.length} 項，還缺 ${missing.length} 項` : `${asked.length} 項都有了`}</span>}
        </h2>
        {!picking && (
          <button type="button" className="button button--quiet button--small" onClick={() => setPicking(true)}>
            ＋ 挑要問的
          </button>
        )}
      </div>
      {picking && (
        <AskPicker
          asked={asked.map(({ name }) => name)}
          onCancel={() => setPicking(false)}
          onAsk={async (names) => {
            const added = await run(() => itemSizesApi.ask(caseData.id, names))
            setPicking(!added)
            return added
          }}
        />
      )}
      {asked.length > 0 && (
        <ul className="group">
          {asked.map((item) => {
            const { size } = item
            return (
              <li key={item.id}>
                <button type="button" className="size-line" aria-expanded={rows.isOpen(item.id)} onClick={() => rows.toggle(item.id)}>
                  <strong>{item.name}</strong>
                  <span className="size-line__facts">
                    {specText(size) && <span>{specText(size)}</span>}
                    {size.gaps.length > 0 && <span className="text-warning">{gapsText(size.gaps, size)}</span>}
                    {size.used && !size.changed && <span className="muted">✓ 已用在圖上</span>}
                  </span>
                </button>
                {size.changed && size.used && <ChangedNotice item={item} used={size.used} onAccept={() => void markUsed([item], true)} />}
                <RowEditor rows={rows} row={item.id}>
                  <SizePanel
                    item={item}
                    run={run}
                    onRestore={(spec) => restore(item.id, spec)}
                    onMarkUsed={(used) => void markUsed([item], used)}
                    onDone={() => rows.close(item.id)}
                    details={detailsOf(item)}
                    onDetails={isSizeOnly(item) ? () => onDetails(item) : undefined}
                  />
                </RowEditor>
              </li>
            )
          })}
        </ul>
      )}
      <ErrorText message={error} />
      {ready.length > 0 && (
        <button type="button" className="button button--secondary" onClick={() => void markUsed(ready, true)}>
          標記 {ready.length} 項已用在圖上
        </button>
      )}
      {missing.length > toAnswer.length && <p className="hint">業主回覆還沒決定的 {missing.length - toAnswer.length} 項不會再提醒，決定後業主可以在同一個連結補填。</p>}
      {toAnswer.length > 0 &&
        (sharing && progressToken ? (
          <ShareActions
            reveal
            token={progressToken}
            title={`請業主填 ${toAnswer.length} 項尺寸`}
            message={sizesAskMessage(caseData, toAnswer, shareUrlAt(progressToken, itemSizesAnchor))}
            onShared={() => void run(() => api.recordSizesAsked(caseData.id))}
            onClose={() => setSharing(false)}
          />
        ) : (
          <button type="button" className="button button--primary" onClick={() => askSizes()}>
            請業主填還缺的 {toAnswer.length} 項
          </button>
        ))}
    </section>
  )
}

export default CaseItemSizes
