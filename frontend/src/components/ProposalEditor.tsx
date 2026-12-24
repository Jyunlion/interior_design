import { useCallback, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { api, errorMessage, photoUrl } from '../api/client.ts'
import type { Proposal } from '../api/types.ts'
import { autosaveStatusText } from '../lib/autosave.ts'
import { movedEarlier } from '../lib/movedEarlier.ts'
import {
  blankOption,
  blankSection,
  copiedOption,
  emptyOption,
  maxProposalOptions,
  maxProposalSections,
  previewOptions,
  sectionNames,
  toProposalDraft,
  toProposalInput,
  type DraftOption,
  type DraftSection,
  type ProposalDraft,
} from '../lib/proposals.ts'
import { presentPath } from '../lib/proposalSlides.ts'
import { coverPhoto } from '../lib/proposalSpread.ts'
import { useAutosave } from '../lib/useAutosave.ts'
import { useKeptPhotos } from '../lib/useKeptPhotos.ts'
import { useNeedsGate } from '../lib/useNeedsGate.ts'
import ActionBar from './ActionBar.tsx'
import ErrorText from './ErrorText.tsx'
import ProposalBoard from './ProposalBoard.tsx'
import ProposalDelete from './ProposalDelete.tsx'
import ProposalHero from './ProposalHero.tsx'
import ProposalSectionCard from './ProposalSectionCard.tsx'
import NeedsGateNotice from './NeedsGateNotice.tsx'
import UndoNotice from './UndoNotice.tsx'

type Props = {
  proposal: Proposal
  onSent: (proposal: Proposal) => void
  onDeleted: () => void
  children?: ReactNode
}

type Removed = { label: string; options: DraftOption[] }

function ProposalEditor({ proposal, onSent, onDeleted, children }: Props) {
  const [draft, setDraft] = useState(() => toProposalDraft(proposal))
  const [edits, setEdits] = useState(0)
  const [activeKey, setActiveKey] = useState(draft.options[0]?.key ?? 0)
  const [pending, setPending] = useState<Record<number, number>>({})
  const [removed, setRemoved] = useState<Removed | null>(null)
  const [removals, setRemovals] = useState(0)
  const [preview, setPreview] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const navigate = useNavigate()
  const needsGate = useNeedsGate(proposal.caseId)
  const kept = useKeptPhotos(proposal.caseId)

  const save = useCallback((value: ProposalDraft) => api.updateProposal(proposal.id, toProposalInput(value)), [proposal.id])
  const { flush, stop, saveState, saveError } = useAutosave(save, draft, edits)

  const change = useCallback((update: (current: ProposalDraft) => ProposalDraft) => {
    setDraft(update)
    setEdits((count) => count + 1)
    setRemoved(null)
    setError('')
  }, [])

  function changeOption(key: number, update: (option: DraftOption) => DraftOption) {
    change((current) => ({ ...current, options: current.options.map((option) => (option.key === key ? update(option) : option)) }))
  }

  function changeSection(optionKey: number, sectionKey: number, update: (section: DraftSection) => DraftSection) {
    changeOption(optionKey, (option) => ({ ...option, sections: option.sections.map((section) => (section.key === sectionKey ? update(section) : section)) }))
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

  function offerUndo(label: string) {
    setRemoved({ label, options: draft.options })
    setRemovals((count) => count + 1)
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
  const previewed = preview ? previewOptions(draft) : []
  const active = draft.options.find((option) => option.key === activeKey) ?? draft.options[0]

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
        onSent(await api.sendProposal(proposal.id))
      }
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  async function present() {
    if (uploading > 0) {
      setError(`還有 ${uploading} 張照片沒上傳完，完成後再簡報`)
      return
    }
    if (draft.options.every((option) => emptyOption({ ...draft, options: [option] }))) {
      setError('還沒有內容可以簡報，先加照片、配色或說明')
      return
    }
    setBusy(true)
    if (await flush()) {
      void navigate(presentPath(proposal.id))
    }
    setBusy(false)
  }

  async function remove() {
    stop()
    await api.deleteProposal(proposal.id)
    onDeleted()
  }

  return (
    <>
      {preview && (
        <>
          <p className="hint">業主會看到這樣的內容，每張照片下方還能標「喜歡」或「不要」。</p>
          <ProposalHero title={draft.title} options={previewed} photoSrc={photoUrl} heading="h2" />
          <ProposalBoard options={previewed} coverId={coverPhoto(previewed)?.id} photoSrc={photoUrl} />
        </>
      )}
      <div className="stack" hidden={preview}>
        {children}
        <button type="button" className="button button--secondary button--block" disabled={busy} onClick={() => void present()}>
          簡報給業主看
        </button>
        <label className="field">
          <span>提案名稱</span>
          <input className="input" maxLength={60} value={draft.title} onChange={(e) => change((current) => ({ ...current, title: e.target.value }))} />
        </label>
        <div className="chip-row proposal-nav" role="group" aria-label="方案">
          {draft.options.map((option) => (
            <button
              key={option.key}
              type="button"
              className={`chip-link${option.key === active.key ? ' chip-link--active' : ''}`}
              aria-pressed={option.key === active.key}
              onClick={() => setActiveKey(option.key)}
            >
              {option.name || '未命名方案'}
            </button>
          ))}
        </div>
        {draft.options.length < maxProposalOptions && (
          <div className="button-row button-row--split">
            <button type="button" className="button button--secondary button--small" onClick={() => addOption(copiedOption(active, draft.options))}>
              複製成新方案
            </button>
            <button type="button" className="button button--secondary button--small" onClick={() => addOption(blankOption(draft.options))}>
              空白方案
            </button>
          </div>
        )}
        <UndoNotice removal={{ removedLabel: removed?.label ?? '', removals, undo: restoreRemoved }} reveal />
        {draft.options.map((option) => (
          <div key={option.key} className="stack" hidden={option.key !== active.key}>
            <label className="field">
              <span>方案名稱</span>
              <input
                className="input"
                maxLength={60}
                value={option.name}
                placeholder="例：方案 A 日式溫潤"
                onChange={(e) => changeOption(option.key, (current) => ({ ...current, name: e.target.value }))}
              />
            </label>
            <label className="field">
              <span>一句話介紹（選填）</span>
              <textarea
                className="input"
                rows={2}
                maxLength={1000}
                value={option.description}
                placeholder="例：淺木色搭米白，好整理、耐看"
                onChange={(e) => changeOption(option.key, (current) => ({ ...current, description: e.target.value }))}
              />
            </label>
            {option.sections.map((section, index) => (
              <ProposalSectionCard
                key={section.key}
                caseId={proposal.caseId}
                section={section}
                optionPhotos={option.sections.flatMap(({ items }) => items.map(({ photoId }) => photoId))}
                kept={kept}
                first={index === 0}
                onChange={(update) => changeSection(option.key, section.key, update)}
                onMoveUp={() => changeOption(option.key, (current) => ({ ...current, sections: movedEarlier(current.sections, current.sections.findIndex((other) => other.key === section.key)) }))}
                onRemove={() => removeSection(option, section)}
                onPendingChange={(count) => trackPending(section.key, count)}
              />
            ))}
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
          <span>內部備註（業主看不到）</span>
          <textarea className="input" rows={2} maxLength={2000} value={draft.designerNote} onChange={(e) => change((current) => ({ ...current, designerNote: e.target.value }))} />
        </label>
        <ProposalDelete label={draft.title} onDelete={remove} />
      </div>
      <NeedsGateNotice gate={needsGate} caseId={proposal.caseId} document="提案" from="proposals" onSend={() => void send()} />
      <ActionBar status={autosaveStatusText(saveState)} notice={<ErrorText message={error || saveError} />}>
        <button type="button" className="button button--secondary" onClick={() => setPreview(!preview)}>
          {preview ? '回到編輯' : '預覽'}
        </button>
        <button type="button" className="button button--primary" disabled={busy || needsGate.checking} aria-busy={busy || needsGate.checking} onClick={checkAndSend}>
          {busy || needsGate.checking ? '處理中…' : '傳給業主'}
        </button>
      </ActionBar>
    </>
  )
}

export default ProposalEditor
