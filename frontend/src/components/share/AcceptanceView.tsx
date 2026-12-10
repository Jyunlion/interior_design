import { api, sharePhotoUrl, shareSignatureUrl, thumbUrl } from '../../api/client.ts'
import SignatureImage from '../SignatureImage.tsx'
import type { ShareView } from '../../api/types.ts'
import { formatDateTime } from '../../lib/format.ts'
import ConfirmForm from './ConfirmForm.tsx'
import type { UpdateProps } from './updateProps.ts'

function AcceptanceView({ token, acceptance, onUpdated }: UpdateProps & { acceptance: NonNullable<ShareView['acceptance']> }) {
  const open = acceptance.items.filter((item) => item.status === 'open')
  return (
    <section className="stack">
      {acceptance.items.length === 0 && <p className="muted">目前沒有登記的缺失。</p>}
      {acceptance.items.length > 0 && (
        <p className="muted">
          共 {acceptance.items.length} 項，已改善 {acceptance.items.length - open.length} 項
        </p>
      )}
      <ul className="group">
        {acceptance.items.map((item) => (
          <li key={item.id} className={`group__item punch-item${item.status === 'fixed' ? ' punch-item--fixed' : ''}`}>
            <div className="row">
              <span className="group__title">{[item.location, item.trade].filter(Boolean).join('・') || '缺失'}</span>
              <span className={`badge ${item.status === 'fixed' ? 'badge--paid' : 'badge--warning'}`}>
                {item.status === 'fixed' ? '已改善' : '待改善'}
              </span>
            </div>
            <p className="pre-wrap punch-item__text">{item.description}</p>
            {item.photoIds.length > 0 && (
              <div className="photo-grid">
                {item.photoIds.map((id) => (
                  <a key={id} href={sharePhotoUrl(token, id)} target="_blank" rel="noreferrer">
                    <img src={thumbUrl(sharePhotoUrl(token, id))} alt="缺失照片" loading="lazy" />
                  </a>
                ))}
              </div>
            )}
          </li>
        ))}
      </ul>
      {acceptance.acceptedAt ? (
        <>
          <p className="notice">
            {acceptance.acceptedBy} 已於 {formatDateTime(acceptance.acceptedAt)} 簽認驗收完成
          </p>
          {acceptance.signed && <SignatureImage src={shareSignatureUrl(token)} name={acceptance.acceptedBy} />}
        </>
      ) : open.length > 0 ? (
        <p className="hint">還有 {open.length} 項待改善，全部完成後可以在這裡簽認驗收。</p>
      ) : (
        <ConfirmForm
          label="我確認驗收完成"
          hint="確認後代表您已檢查完工狀況並同意點交，保固期從今天開始計算。"
          requireSignature
          onConfirm={(name, signature) => api.confirmShare(token, name, { signature })}
          onUpdated={onUpdated}
        />
      )}
    </section>
  )
}

export default AcceptanceView
