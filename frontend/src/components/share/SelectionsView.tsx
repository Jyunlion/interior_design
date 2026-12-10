import { api, sharePhotoUrl, thumbUrl } from '../../api/client.ts'
import type { Selection } from '../../api/types.ts'
import { formatDateTime } from '../../lib/format.ts'
import ConfirmForm from './ConfirmForm.tsx'
import type { UpdateProps } from './updateProps.ts'

function SelectionsView({ token, selections, onUpdated }: UpdateProps & { selections: Selection[] }) {
  const waiting = selections.filter((s) => s.status === 'draft')
  return (
    <section className="stack">
      {selections.length === 0 && <p className="muted">目前沒有選材紀錄。</p>}
      {waiting.length > 0 && <p className="muted">共 {waiting.length} 項待您確認，請對照樣品或照片看過品牌、型號、色號。</p>}
      <ul className="group">
        {selections.map((selection) => {
          const title = [selection.location, selection.item].filter(Boolean).join('・')
          const confirmed = selection.status === 'confirmed'
          return (
            <li key={selection.id} className="group__item">
              <div className="row">
                <span className="group__title">{title}</span>
                <span className={`badge ${confirmed ? 'badge--paid' : 'badge--warning'}`}>{confirmed ? '已確認' : '待確認'}</span>
              </div>
              <p>{selection.spec}</p>
              {selection.note && <p className="muted pre-wrap">{selection.note}</p>}
              {selection.photoIds.length > 0 && (
                <div className="photo-grid">
                  {selection.photoIds.map((id) => (
                    <a key={id} href={sharePhotoUrl(token, id)} target="_blank" rel="noreferrer">
                      <img src={thumbUrl(sharePhotoUrl(token, id))} alt={`${title} 樣品照片`} loading="lazy" />
                    </a>
                  ))}
                </div>
              )}
              {confirmed && selection.confirmedAt && (
                <p className="hint">
                  {selection.confirmedBy} 於 {formatDateTime(selection.confirmedAt)} 確認
                </p>
              )}
            </li>
          )
        })}
      </ul>
      {waiting.length > 0 && (
        <ConfirmForm
          label={`確認這 ${waiting.length} 項選材`}
          hint="確認後師傅會照這些品牌、型號、色號施作；之後要更換，設計師會另外新增一筆請您確認，可能需要追加費用。"
          onConfirm={(name) => api.confirmShare(token, name)}
          onUpdated={onUpdated}
        />
      )}
    </section>
  )
}

export default SelectionsView
