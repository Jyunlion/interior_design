import { useState, type FormEvent } from 'react'
import type { ShareClientItem } from '../../api/types.ts'
import { answeredByClient, gapsText, sharedSizedItems, specText, type SharedSizedItem } from '../../lib/itemSizes.ts'
import { useReloadWhenChanged } from '../../lib/sharedPage.ts'
import { isHeadedFor } from '../../lib/progressVisit.ts'
import ErrorText from '../ErrorText.tsx'
import ItemSizeFields from '../ItemSizeFields.tsx'
import PhotoUploader from '../PhotoUploader.tsx'
import { useSizeDraft } from '../useSizeDraft.ts'
import ShareFold from './ShareFold.tsx'
import type { UpdateProps } from './updateProps.ts'
import { shareApi } from '../../api/share.ts'
import { sharePhotoUrl } from '../../api/shareUrls.ts'
import { errorMessage } from '../../api/request.ts'
import { itemSizesAnchor } from '../../lib/casePlaces.ts'

type FormProps = UpdateProps & { item: SharedSizedItem; onDone: () => void }

function SizeForm({ token, item, onUpdated, onDone }: FormProps) {
  const form = useSizeDraft(item.name, item.size)
  const [photoIds, setPhotoIds] = useState(item.size.photoIds)
  const [photosPending, setPhotosPending] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const reloadWhenChanged = useReloadWhenChanged()

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const spec = form.finish()
    if (!spec) {
      return
    }
    setBusy(true)
    try {
      onUpdated(await shareApi.replyItemSize(token, item.id, { ...spec, photoIds, seen: item.size.revision }))
      onDone()
    } catch (failure) {
      setError(errorMessage(failure))
      await reloadWhenChanged(failure)
      setBusy(false)
    }
  }

  return (
    <form className="stack size-form no-print" onSubmit={handleSubmit}>
      {item.size.used && <p className="notice">設計師已經照這個尺寸畫圖。還是可以改，改了會提醒設計師。</p>}
      <ItemSizeFields name={item.name} form={form}>
        <PhotoUploader
          onPendingChange={setPhotosPending}
          upload={(file) => shareApi.uploadSharePhoto(token, file)}
          srcFor={(id) => sharePhotoUrl(token, id)}
          photoIds={photoIds}
          onChange={(change) => setPhotoIds((ids) => change(ids).slice(0, 1))}
          full={photoIds.length > 0}
          addLabel="拍機身標籤（選填）"
          alt={`${item.name} 的標籤`}
        />
      </ItemSizeFields>
      <ErrorText message={error} />
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" disabled={busy} onClick={onDone}>
          取消
        </button>
        <button type="submit" className="button button--primary" disabled={busy || photosPending > 0}>
          儲存
        </button>
      </div>
    </form>
  )
}

type RowProps = UpdateProps & { item: SharedSizedItem; open: boolean; onToggle: (open: boolean) => void; onSaved: () => void }

function SizeRow({ token, item, open, onUpdated, onToggle, onSaved }: RowProps) {
  const { size } = item
  const filled = specText(size)
  const gaps = gapsText(size.gaps, size)
  const missing = !answeredByClient(item)
  const answer = size.gaps.length > 0 ? '✓ 已回覆，決定後再回來填' : size.used ? '✓ 設計師已用在圖上' : '✓ 填好了'
  return (
    <li className="group__item size-row stack">
      <div className="size-row__head">
        <span className="group__main">
          <span className="group__title">{item.name}</span>
          {filled && <span className="size-row__spec">{filled}</span>}
          {missing ? <span className="text-warning">{gaps}</span> : <span className="muted">{answer}</span>}
        </span>
        {!open && (
          <button
            type="button"
            className={`button button--small no-print ${missing ? 'button--primary' : 'button--secondary'}`}
            aria-label={`${missing ? '填寫' : '修改'}：${item.name}`}
            onClick={() => onToggle(true)}
          >
            {missing ? '填寫' : '修改'}
          </button>
        )}
      </div>
      {open && (
        <SizeForm
          token={token}
          item={item}
          onUpdated={(view) => {
            onUpdated(view)
            onSaved()
          }}
          onDone={() => onToggle(false)}
        />
      )}
    </li>
  )
}

function ClientItemSizes({ token, items, onUpdated }: UpdateProps & { items: ShareClientItem[] }) {
  const asked = sharedSizedItems(items)
  const [openId, setOpenId] = useState(() => (isHeadedFor(itemSizesAnchor) && asked.find((item) => !answeredByClient(item))?.id) || 0)
  const [savedId, setSavedId] = useState(0)
  if (asked.length === 0) {
    return null
  }
  const missing = asked.filter((item) => !answeredByClient(item)).length
  const undecided = asked.some((item) => item.size.gaps.length > 0)
  const saved = asked.find((item) => item.id === savedId)
  return (
    <ShareFold id={itemSizesAnchor} title="家電家具尺寸" meta={missing > 0 ? `還缺 ${missing} 項` : undecided ? '都回覆了' : '都填好了'}>
      {missing > 0 && <p className="muted">櫃子和插座會照這些尺寸做。可以一次填一項，不確定的先空著。</p>}
      <ul className="group">
        {asked.map((item) => (
          <SizeRow
            key={item.id}
            token={token}
            item={item}
            open={openId === item.id}
            onUpdated={onUpdated}
            onToggle={(open) => {
              setOpenId(open ? item.id : 0)
              setSavedId((id) => (open ? 0 : id))
            }}
            onSaved={() => setSavedId(item.id)}
          />
        ))}
      </ul>
      <p className="notice size-saved" role="status">
        {saved && `「${saved.name}」已儲存${missing > 0 ? `，還有 ${missing} 項沒填好` : undecided ? '，都回覆了，決定後再回來填' : '，全部填好了，謝謝！'}`}
      </p>
    </ShareFold>
  )
}

export default ClientItemSizes
