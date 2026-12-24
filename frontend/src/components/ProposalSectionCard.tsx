import { useState } from 'react'
import { materialsApi, photoUrl, thumbUrl } from '../api/client.ts'
import type { ProposalItemInput } from '../api/types.ts'
import { movedEarlier } from '../lib/movedEarlier.ts'
import type { DraftSection } from '../lib/proposals.ts'
import { roomOfSpace } from '../lib/roomOfSpace.ts'
import type { KeptPhotos } from '../lib/useKeptPhotos.ts'
import { useUndoableUpdate } from '../lib/useUndoableRemoval.ts'
import ItemActionsMenu from './ItemActionsMenu.tsx'
import InspirationPicker from './InspirationPicker.tsx'
import ErrorText from './ErrorText.tsx'
import MaterialPicker from './MaterialPicker.tsx'
import PhotoUploader from './PhotoUploader.tsx'
import ProposalColors from './ProposalColors.tsx'
import UndoNotice from './UndoNotice.tsx'

type Props = {
  caseId: number
  section: DraftSection
  optionPhotos: number[]
  kept: KeptPhotos
  first: boolean
  onChange: (update: (section: DraftSection) => DraftSection) => void
  onMoveUp: () => void
  onRemove: () => void
  onPendingChange: (pending: number) => void
}

function ProposalSectionCard({ caseId, section, optionPhotos, kept, first, onChange, onMoveUp, onRemove, onPendingChange }: Props) {
  const [openPhoto, setOpenPhoto] = useState<number | null>(null)
  const [picking, setPicking] = useState<'inspiration' | 'material' | null>(null)
  const label = section.name.trim() || '這個區塊'
  const openIndex = section.items.findIndex((item) => item.photoId === openPhoto)
  const opened = section.items[openIndex]
  const inLibrary = opened && kept.idOf(opened.photoId) !== undefined

  function changeItems(update: (items: ProposalItemInput[]) => ProposalItemInput[]) {
    onChange((current) => ({ ...current, items: update(current.items) }))
  }

  const removal = useUndoableUpdate(section.items, changeItems)

  function changePhoto(photoId: number, change: Partial<ProposalItemInput>) {
    changeItems((items) => items.map((item) => (item.photoId === photoId ? { ...item, ...change } : item)))
  }

  function addInspirations(picked: ProposalItemInput[]) {
    changeItems((items) => [...items, ...picked.filter(({ photoId }) => !items.some((item) => item.photoId === photoId))])
    kept.refresh()
  }

  async function addFromLibrary(materialId: number) {
    const item = await materialsApi.toProposalItem(caseId, materialId)
    changeItems((items) => [...items, item])
  }

  return (
    <section className="card stack" aria-label={label}>
      <div className="proposal-section__head">
        <input
          className="input"
          aria-label="空間或主題"
          placeholder="空間或主題，例：客廳"
          maxLength={60}
          value={section.name}
          onChange={(e) => onChange((current) => ({ ...current, name: e.target.value }))}
        />
        <ItemActionsMenu
          label={`${label}的更多動作`}
          actions={[
            { label: '往上移', onSelect: onMoveUp, disabled: first },
            { label: '刪除這個區塊', onSelect: onRemove, danger: true },
          ]}
        />
      </div>
      {section.items.length > 0 && (
        <ul className="proposal-thumbs">
          {section.items.map((item, index) => (
            <li key={item.photoId}>
              <button
                type="button"
                className="proposal-thumb"
                aria-expanded={openPhoto === item.photoId}
                aria-label={`${label}照片 ${index + 1}：${item.title || '加說明'}`}
                onClick={() => setOpenPhoto(openPhoto === item.photoId ? null : item.photoId)}
              >
                <img src={thumbUrl(photoUrl(item.photoId))} alt="" loading="lazy" />
                {item.reaction && <span className={`proposal-thumb__mark proposal-thumb__mark--${item.reaction}`}>{item.reaction === 'like' ? '當面喜歡' : '當面不要'}</span>}
                <span className="proposal-thumb__label">{item.title || '加說明'}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {opened && (
        <div className="proposal-photo-form stack" role="group" aria-label={`照片 ${openIndex + 1} 的說明`}>
          <label className="field">
            <span>品名（選填）</span>
            <input className="input" maxLength={60} value={opened.title} placeholder="例：超耐磨木地板" onChange={(e) => changePhoto(opened.photoId, { title: e.target.value })} />
          </label>
          <label className="field">
            <span>規格或說明（選填）</span>
            <input className="input" maxLength={200} value={opened.spec} placeholder="例：淺橡木色，18 公分寬版" onChange={(e) => changePhoto(opened.photoId, { spec: e.target.value })} />
          </label>
          <div className="button-row">
            <button type="button" className="button button--secondary button--small" disabled={openIndex === 0} onClick={() => changeItems((items) => movedEarlier(items, items.findIndex((item) => item.photoId === opened.photoId)))}>
              往前移
            </button>
            <button
              type="button"
              className="button button--danger-text button--small"
              onClick={() => removal.remove(opened, opened.title.trim() || `照片 ${openIndex + 1}`)}
            >
              移除照片
            </button>
            <button type="button" className="button button--secondary button--small" onClick={() => setOpenPhoto(null)}>
              完成
            </button>
          </div>
          {inLibrary ? (
            <p className="muted">✓ 在靈感圖庫裡</p>
          ) : (
            <button type="button" className="button button--quiet button--small" onClick={() => void kept.keep(opened.photoId, roomOfSpace(section.name))}>
              存到靈感圖庫
            </button>
          )}
          <ErrorText message={kept.last?.photoId === opened.photoId ? kept.last.error : ''} />
        </div>
      )}
      <UndoNotice removal={removal} />
      <PhotoUploader
        caseId={caseId}
        onUploaded={(photoId) => changeItems((items) => [...items, { photoId, title: '', spec: '' }])}
        onPendingChange={onPendingChange}
        addLabel="加照片（可一次選多張）"
        waitingAction="傳給業主"
      />
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" onClick={() => setPicking('inspiration')}>
          從靈感圖庫挑
        </button>
        <button type="button" className="button button--secondary" onClick={() => setPicking('material')}>
          從材料庫加入
        </button>
      </div>
      {picking === 'inspiration' && <InspirationPicker caseId={caseId} space={section.name} placed={section.items.map(({ photoId }) => photoId)} onAdd={addInspirations} onClose={() => setPicking(null)} />}
      {picking === 'material' && <MaterialPicker onPick={(material) => addFromLibrary(material.id)} onClose={() => setPicking(null)} />}
      <label className="field">
        <span>說明（選填）</span>
        <textarea
          className="input"
          rows={2}
          maxLength={1000}
          value={section.description}
          placeholder="例：以淺木色和米白為主，保留大面採光"
          onChange={(e) => onChange((current) => ({ ...current, description: e.target.value }))}
        />
      </label>
      <ProposalColors sectionName={label} photos={[...new Set([...section.items.map(({ photoId }) => photoId), ...optionPhotos])]} colors={section.colors} onChange={(colors) => onChange((current) => ({ ...current, colors }))} />
    </section>
  )
}

export default ProposalSectionCard
