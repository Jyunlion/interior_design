import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router'
import type { Proposal, ProposalItemInput } from '../api/types.ts'
import { autosaveStatusText } from '../lib/autosave.ts'
import type { ClientTaste } from '../lib/clientTaste.ts'
import { movedEarlier } from '../lib/movedEarlier.ts'
import { coverPlace, type DropSpot, photoAt, photoDropped, photoIdsOf, type PhotoPlace, photoToOption, type SpacePhotos, withLikedPhotos, withSection } from '../lib/proposalLayout.ts'
import {
  blankOption,
  blankSection,
  copiedOption,
  emptyOption,
  maxProposalOptions,
  maxProposalSections,
  type ProposalLocation,
  sectionNames,
  toProposalDraft,
  toProposalInput,
  type DraftOption,
  type DraftSection,
  type ProposalDraft,
} from '../lib/proposals.ts'
import { presentPath } from '../lib/proposalSlides.ts'
import { schemeBoardPath } from '../lib/boardPaths.ts'
import { useAutosave } from '../lib/useAutosave.ts'
import { useKeptPhotos } from '../lib/useKeptPhotos.ts'
import { useLatestCallback } from '../lib/useLatestCallback.ts'
import type { Loaded } from '../lib/useLoaded.ts'
import { useNeedsGate } from '../lib/useNeedsGate.ts'
import { useWideScreen } from '../lib/useWideScreen.ts'
import ActionBar from './ActionBar.tsx'
import ErrorText from './ErrorText.tsx'
import ItemActionsMenu from './ItemActionsMenu.tsx'
import NeedsGateNotice from './NeedsGateNotice.tsx'
import DraftPreview from './proposal/DraftPreview.tsx'
import GrowingText from './proposal/GrowingText.tsx'
import LikedPhotosOffer from './proposal/LikedPhotosOffer.tsx'
import PhotoSheet from './proposal/PhotoSheet.tsx'
import SpaceLayout from './proposal/SpaceLayout.tsx'
import { tileId } from './proposal/tileId.ts'
import ProposalDelete from './ProposalDelete.tsx'
import StatusBadge from './StatusBadge.tsx'
import UndoNotice from './UndoNotice.tsx'
import '../styles/proposal-board.css'
import '../styles/proposal-layout.css'
import { designApi } from '../api/design.ts'
import { errorMessage } from '../api/request.ts'
import SeenBy from './SeenBy.tsx'

type Props = {
  proposal: Proposal
  caseName?: string
  taste: Loaded<ClientTaste>
  onSent: (proposal: Proposal) => void
  onDeleted: () => void
  children?: ReactNode
}

type Changed = { label: string; options: DraftOption[]; done?: string }

type RemovedPhoto = { sectionKey: number; item: ProposalItemInput; index: number; label: string }

function useNoFileOpensOverThePage(wide: boolean) {
  useEffect(() => {
    if (!wide) {
      return
    }
    const ignoreFiles = (event: DragEvent) => {
      if (event.dataTransfer?.types.includes('Files')) {
        event.preventDefault()
      }
    }
    window.addEventListener('dragover', ignoreFiles)
    window.addEventListener('drop', ignoreFiles)
    return () => {
      window.removeEventListener('dragover', ignoreFiles)
      window.removeEventListener('drop', ignoreFiles)
    }
  }, [wide])
}

function ProposalEditor({ proposal, caseName, taste, onSent, onDeleted, children }: Props) {
  const [draft, setDraft] = useState(() => toProposalDraft(proposal))
  const [edits, setEdits] = useState(0)
  const [activeKey, setActiveKey] = useState(draft.options[0]?.key ?? 0)
  const [pending, setPending] = useState<Record<number, number>>({})
  const [removed, setRemoved] = useState<Changed | null>(null)
  const [removals, setRemovals] = useState(0)
  const [removedPhoto, setRemovedPhoto] = useState<RemovedPhoto | null>(null)
  const [opened, setOpened] = useState<PhotoPlace | null>(null)
  const [dragged, setDragged] = useState<PhotoPlace | null>(null)
  const [preview, setPreview] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const navigate = useNavigate()
  const { pathname, state } = useLocation()
  const [asked, setAsked] = useState((state as ProposalLocation | null)?.putLikedPhotos === true)
  const wide = useWideScreen()
  useNoFileOpensOverThePage(wide)
  const needsGate = useNeedsGate(proposal.caseId)
  const kept = useKeptPhotos(proposal.caseId)

  const save = useCallback((value: ProposalDraft) => designApi.updateProposal(proposal.id, toProposalInput(value)), [proposal.id])
  const { flush, stop, saveState, saveError } = useAutosave(save, draft, edits)

  const change = useCallback((update: (current: ProposalDraft) => ProposalDraft) => {
    setDraft(update)
    setEdits((count) => count + 1)
    setRemoved(null)
    setError('')
  }, [])

  const changeOptions = useCallback((update: (options: DraftOption[]) => DraftOption[]) => change((current) => ({ ...current, options: update(current.options) })), [change])

  function changeOption(key: number, update: (option: DraftOption) => DraftOption) {
    change((current) => ({ ...current, options: current.options.map((option) => (option.key === key ? update(option) : option)) }))
  }

  function addOption(option: DraftOption) {
    change((current) => ({ ...current, options: [...current.options, option] }))
    setActiveKey(option.key)
  }

  function removeOption(option: DraftOption) {
    const rest = draft.options.filter((other) => other.key !== option.key)
    change((current) => ({ ...current, options: current.options.filter((other) => other.key !== option.key) }))
    setActiveKey(rest[0].key)
    offerUndo(option.name || '這個方案')
  }

  function removeSection(option: DraftOption, section: DraftSection) {
    changeOption(option.key, (current) => ({ ...current, sections: current.sections.filter((other) => other.key !== section.key) }))
    offerUndo(section.name || '區塊')
  }

  function moveSection(option: DraftOption, index: number, by: -1 | 1) {
    changeOption(option.key, (current) => ({ ...current, sections: movedEarlier(current.sections, by < 0 ? index : index + 1) }))
  }

  function offerUndo(label: string, done?: string) {
    setRemoved({ label, options: draft.options, done })
    setRemovals((count) => count + 1)
  }

  const placeLiked = useLatestCallback((spaces: SpacePhotos[], count: number) => {
    changeOption(active.key, (current) => withLikedPhotos(current, spaces))
    offerUndo(`業主喜歡的 ${count} 張`, '已放入')
    kept.refresh()
  })

  function startPlacing() {
    setAsked(false)
    void navigate(pathname, { replace: true, state: null })
  }

  function removePhoto(place: PhotoPlace) {
    const item = photoAt(draft.options, place)
    const index = draft.options.flatMap(({ sections }) => sections).find(({ key }) => key === place.sectionKey)?.items.findIndex((other) => other === item) ?? 0
    setOpened(null)
    if (item) {
      setRemovedPhoto({ sectionKey: place.sectionKey, item, index, label: item.title.trim() || `照片 ${index + 1}` })
      setRemovals((count) => count + 1)
      changeOptions((options) => withSection(options, place.sectionKey, (section) => ({ ...section, items: section.items.filter(({ photoId }) => photoId !== place.photoId) })))
    }
  }

  function restorePhoto() {
    if (removedPhoto) {
      const { sectionKey, item, index } = removedPhoto
      changeOptions((options) => withSection(options, sectionKey, (section) => (section.items.some(({ photoId }) => photoId === item.photoId) ? section : { ...section, items: section.items.toSpliced(index, 0, item) })))
      setRemovedPhoto(null)
    }
  }

  function openAt(place: PhotoPlace) {
    setOpened(place)
    setActiveKey(place.optionKey)
  }

  function closePhoto() {
    setOpened(null)
    if (opened) {
      requestAnimationFrame(() => document.getElementById(tileId(opened.sectionKey, opened.photoId))?.focus())
    }
  }

  function dropOnSection(spot: DropSpot) {
    if (dragged) {
      changeOptions((options) => photoDropped(options, dragged, spot))
      setDragged(null)
    }
  }

  function dropOnOption(optionKey: number) {
    if (dragged && dragged.optionKey !== optionKey) {
      changeOptions((options) => photoToOption(options, dragged, optionKey).options)
      setActiveKey(optionKey)
    }
    setDragged(null)
  }

  function restoreRemoved() {
    if (removed) {
      change((current) => ({ ...current, options: removed.options }))
    }
  }

  const trackPending = useCallback((sectionKey: number, count: number) => {
    setPending((current) => ((current[sectionKey] ?? 0) === count ? current : { ...current, [sectionKey]: count }))
  }, [])

  const uploading = draft.options.flatMap((option) => option.sections).reduce((sum, section) => sum + (pending[section.key] ?? 0), 0)
  const previewing = preview && !wide
  const active = draft.options.find((option) => option.key === activeKey) ?? draft.options[0]
  const cover = coverPlace(draft.options)
  const nothingYet = draft.options.every((option) => emptyOption({ options: [option] }))
  const placed = photoIdsOf(draft.options)

  function checkAndSend() {
    if (uploading > 0) {
      setError(`還有 ${uploading} 張照片沒上傳完，完成後再傳給業主`)
      return
    }
    const empty = emptyOption(draft)
    if (empty) {
      setPreview(false)
      setActiveKey(empty.key)
      setError(`「${empty.name || '這個方案'}」還沒有內容，先加照片、配色或說明；用不到就刪除這個方案`)
      return
    }
    void needsGate.guard(() => void send())
  }

  async function send() {
    setBusy(true)
    try {
      if (await flush()) {
        onSent(await designApi.sendProposal(proposal.id))
      }
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  async function openSaved(path: string) {
    if (uploading > 0) {
      setError(`還有 ${uploading} 張照片沒上傳完，等一下再按`)
      return
    }
    if (nothingYet) {
      setError('還沒有內容，先加照片、配色或說明')
      return
    }
    setBusy(true)
    if (await flush()) {
      void navigate(path)
    }
    setBusy(false)
  }

  async function remove() {
    stop()
    await designApi.deleteProposal(proposal.id)
    onDeleted()
  }

  const likedOffer = (empty: boolean) => (
    <LikedPhotosOffer
      caseId={proposal.caseId}
      taste={taste}
      placed={placed}
      empty={empty}
      asked={asked}
      onStarted={startPlacing}
      onPlace={placeLiked}
    />
  )

  return (
    <>
      {wide && (
        <aside className="desk__side draft-side" aria-label="業主看到的畫面">
          <p className="muted">業主看到的畫面</p>
          <DraftPreview title={draft.title} options={draft.options} follow={active.key} />
        </aside>
      )}
      {previewing && <DraftPreview title={draft.title} options={draft.options} />}
      <div className="desk__main">
        <div className="stack" hidden={previewing}>
          <div className="row layout-top">
            <p>
              <StatusBadge status="draft" /> <span className="muted">{caseName}</span>
            </p>
            <span className="layout-top__acts">
              <button type="button" className="button button--secondary button--small" disabled={busy} onClick={() => void openSaved(schemeBoardPath(proposal.caseId, proposal.id))}>
                材質板
              </button>
              <button type="button" className="button button--secondary button--small" disabled={busy} onClick={() => void openSaved(presentPath(proposal.id))}>
                簡報給業主看
              </button>
            </span>
          </div>
          {children}
          <div className="layout-title-row">
            <input className="ink-input layout-title" aria-label="提案名稱" placeholder="提案名稱" maxLength={60} value={draft.title} onChange={(e) => change((current) => ({ ...current, title: e.target.value }))} />
            {draft.options.length < maxProposalOptions && (
              <ItemActionsMenu
                label="＋ 方案"
                text="＋ 方案"
                actions={[
                  { label: '複製成新方案', onSelect: () => addOption(copiedOption(active, draft.options)) },
                  { label: '空白方案', onSelect: () => addOption(blankOption(draft.options)) },
                ]}
              />
            )}
          </div>
          {draft.options.length > 1 && (
            <div className="chip-row proposal-nav" role="group" aria-label="方案">
              {draft.options.map((option) => (
                <button
                  key={option.key}
                  type="button"
                  className={`chip-link${option.key === active.key ? ' chip-link--active' : ''}`}
                  aria-pressed={option.key === active.key}
                  onClick={() => setActiveKey(option.key)}
                  onDragOver={(event) => dragged && event.preventDefault()}
                  onDrop={(event) => {
                    event.preventDefault()
                    dropOnOption(option.key)
                  }}
                >
                  {option.name || '未命名方案'}
                </button>
              ))}
            </div>
          )}
          <UndoNotice removal={{ removedLabel: removed?.label ?? '', removals, undo: restoreRemoved, done: removed?.done }} reveal />
          {draft.options.map((option) => (
            <div key={option.key} className="layout-scheme" hidden={option.key !== active.key}>
              <div className="layout-scheme__text">
                <input
                  className="ink-input layout-scheme__name"
                  aria-label="方案名稱"
                  maxLength={60}
                  value={option.name}
                  placeholder="方案名稱，例：日式溫潤"
                  onChange={(e) => changeOption(option.key, (current) => ({ ...current, name: e.target.value }))}
                />
                <GrowingText label="一句話介紹（選填）" placeholder="一句話介紹（選填）" maxLength={1000} value={option.description} onChange={(description) => changeOption(option.key, (current) => ({ ...current, description }))} />
              </div>
              {option.key === active.key && photoIdsOf([option]).length === 0 && likedOffer(true)}
              {option.sections.map((section, index) => (
                <SpaceLayout
                  key={section.key}
                  caseId={proposal.caseId}
                  section={section}
                  optionPhotos={photoIdsOf([option])}
                  coverId={cover?.sectionKey === section.key ? cover.photoId : undefined}
                  first={index === 0}
                  last={index === option.sections.length - 1}
                  wide={wide}
                  dragged={dragged}
                  removal={{ removedLabel: removedPhoto?.sectionKey === section.key ? removedPhoto.label : '', removals, undo: restorePhoto }}
                  onChange={(update) => changeOptions((options) => withSection(options, section.key, update))}
                  onMove={(by) => moveSection(option, index, by)}
                  onRemove={() => removeSection(option, section)}
                  onOpen={(photoId) => openAt({ optionKey: option.key, sectionKey: section.key, photoId })}
                  onDrag={(photoId) => setDragged(photoId === null ? null : { optionKey: option.key, sectionKey: section.key, photoId })}
                  onDropPhoto={dropOnSection}
                  onLibraryUsed={() => {
                    kept.refresh()
                    taste.reload()
                  }}
                  onPendingChange={(count) => trackPending(section.key, count)}
                />
              ))}
              {option.key === active.key && photoIdsOf([option]).length > 0 && likedOffer(false)}
              {option.sections.length < maxProposalSections && (
                <div className="stack">
                  <p className="group__title">再加一個空間或主題</p>
                  <div className="chip-row">
                    {[...sectionNames.filter((name) => !option.sections.some((section) => section.name === name)), ''].map((name) => (
                      <button
                        key={name}
                        type="button"
                        className="chip-link"
                        onClick={() => changeOption(option.key, (current) => ({ ...current, sections: [...current.sections, blankSection(name)] }))}
                      >
                        ＋ {name || '其他'}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {draft.options.length > 1 && (
                <button type="button" className="button button--danger-text button--small" onClick={() => removeOption(option)}>
                  刪除「{option.name || '這個方案'}」
                </button>
              )}
            </div>
          ))}
          <label className="field">
            <span>
              內部備註
              <SeenBy who="me" />
            </span>
            <textarea className="input" rows={2} maxLength={2000} value={draft.designerNote} onChange={(e) => change((current) => ({ ...current, designerNote: e.target.value }))} />
          </label>
          <ProposalDelete label={draft.title} onDelete={remove} />
        </div>
        <NeedsGateNotice gate={needsGate} caseId={proposal.caseId} document="提案" from="proposals" onSend={() => void send()} />
      </div>
      <ActionBar status={autosaveStatusText(saveState)} notice={<ErrorText message={error || saveError} />}>
        {!wide && (
          <button type="button" className="button button--secondary" onClick={() => setPreview(!preview)}>
            {preview ? '回到編輯' : '預覽'}
          </button>
        )}
        <button type="button" className={`button ${nothingYet ? 'button--secondary' : 'button--primary'}`} disabled={busy || needsGate.checking} aria-busy={busy || needsGate.checking} onClick={checkAndSend}>
          {busy || needsGate.checking ? '處理中…' : '傳給業主'}
        </button>
      </ActionBar>
      {opened && photoAt(draft.options, opened) && <PhotoSheet options={draft.options} place={opened} kept={kept} onChange={changeOptions} onPlace={openAt} onRemove={() => removePhoto(opened)} onClose={closePhoto} />}
    </>
  )
}

export default ProposalEditor
