import { type FormEvent, useState } from 'react'
import { useNavigate } from 'react-router'
import type { Studio, StudioLogo } from '../../api/types.ts'
import { leaveQuietly } from '../../lib/leaving.ts'
import { quoteValidDays as defaultQuoteValidDays } from '../../lib/quoteValidity.ts'
import { fieldsOf, studioPartTitles } from '../../lib/studioParts.ts'
import { holderMissing, type StudioFormPart } from '../../lib/studioProfile.ts'
import { useKeepTyping } from '../../lib/unsavedEdits.ts'
import { useFieldError } from '../../lib/useFieldError.ts'
import ActionBar from '../ActionBar.tsx'
import ErrorText from '../ErrorText.tsx'
import StudioColorField from '../StudioColorField.tsx'
import StudioLogoField from '../StudioLogoField.tsx'
import NextQuoteWording from './NextQuoteWording.tsx'
import { studioApi } from '../../api/studio.ts'
import { errorMessage } from '../../api/request.ts'
import SeenBy from '../SeenBy.tsx'

const savedNotes: Record<StudioFormPart, string> = {
  brand: '已儲存，業主打開的連結與列印的單據會顯示這些資料。',
  contact: '已儲存，業主打開的連結與列印的單據會顯示這些資料。',
  bank: '已儲存，請款通知會顯示這個帳號。',
  quote: '已儲存',
}

const holderMissingNote = '已儲存，還沒填戶名。業主匯款時沒辦法核對收款人。'

export type AfterSaving = { to: string; next?: StudioFormPart }

type Props = {
  studio: Studio
  part: StudioFormPart
  logo: StudioLogo | null
  after: AfterSaving | null
  onLogo: (logo: StudioLogo | null) => void
  onSaved: (studio: Studio) => void
}

function saveLabel(after: AfterSaving | null): string {
  if (!after) {
    return '儲存'
  }
  return after.next ? `儲存，下一步：${studioPartTitles[after.next]}` : '儲存並回到剛才的頁面'
}

function StudioPartForm({ studio, part, logo, after, onLogo, onSaved }: Props) {
  const [draft, setDraft] = useState(studio)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [lacksHolder, setLacksHolder] = useState(false)
  const [busy, setBusy] = useState(false)
  const fields = useFieldError<'taxId' | 'targetMargin' | 'quoteValidDays'>()
  const navigate = useNavigate()

  function update(patch: Partial<Studio>) {
    setDraft((current) => ({ ...current, ...patch }))
    setNotice('')
  }

  function wrongField(): boolean {
    if (part === 'contact' && draft.taxId.trim() && !/^\d{8}$/.test(draft.taxId.trim())) {
      fields.fail('taxId', '統一編號是 8 位數字')
      return true
    }
    if (part !== 'quote') {
      return false
    }
    if (!Number.isInteger(draft.targetMarginPercent) || draft.targetMarginPercent < 0 || draft.targetMarginPercent > 80) {
      fields.fail('targetMargin', '目標毛利率請填 0 到 80 之間的整數')
      return true
    }
    const validDays = draft.quoteValidDays ?? defaultQuoteValidDays
    if (!Number.isInteger(validDays) || validDays < 7 || validDays > 90) {
      fields.fail('quoteValidDays', '報價有效天數請填 7 到 90 之間的整數')
      return true
    }
    return false
  }

  async function store(): Promise<boolean> {
    if (wrongField()) {
      return false
    }
    setBusy(true)
    setNotice('')
    try {
      const stored = await studioApi.updateStudio(fieldsOf(draft, part))
      setDraft(stored)
      onSaved(stored)
      setError('')
      setLacksHolder(part === 'bank' && holderMissing(stored))
      setNotice(part === 'bank' && holderMissing(stored) ? holderMissingNote : savedNotes[part])
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      return false
    } finally {
      setBusy(false)
    }
  }

  const askHolder = part === 'bank' && holderMissing(draft)

  const { form } = useKeepTyping({ value: fieldsOf(draft, part), saved: fieldsOf(studio, part), what: studioPartTitles[part], save: store })

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if ((await store()) && after) {
      leaveQuietly(() => navigate(after.to))
    }
  }

  return (
    <form ref={form} className="stack" onSubmit={handleSubmit}>
      {part === 'brand' && (
        <>
          <label className="field">
            <span>工作室名稱</span>
            <input className="input" value={draft.name} maxLength={60} placeholder="例：木與光室內設計" onChange={(e) => update({ name: e.target.value })} />
          </label>
          <StudioLogoField studioName={draft.name} onLogo={onLogo} />
          <StudioColorField color={draft.color ?? ''} studioName={draft.name} logo={logo} onChange={(color) => update({ color })} />
        </>
      )}
      {part === 'contact' && (
        <>
          <div className="grid-2">
            <label className="field">
              <span>電話</span>
              <input className="input" type="tel" value={draft.phone} maxLength={30} onChange={(e) => update({ phone: e.target.value })} />
            </label>
            <label className="field">
              <span>LINE ID</span>
              <input className="input" value={draft.lineId} maxLength={40} onChange={(e) => update({ lineId: e.target.value })} />
            </label>
          </div>
          <label className="field">
            <span>統一編號（選填）</span>
            <input
              className="input"
              inputMode="numeric"
              value={draft.taxId}
              maxLength={8}
              {...fields.control('taxId')}
              onChange={(e) => {
                update({ taxId: e.target.value })
                fields.clear('taxId')
              }}
            />
            <ErrorText id={fields.errorId('taxId')} message={fields.message('taxId')} />
          </label>
          <label className="field">
            <span>地址（選填）</span>
            <input className="input" value={draft.address} maxLength={120} onChange={(e) => update({ address: e.target.value })} />
          </label>
        </>
      )}
      {part === 'bank' && (
        <>
          <p className="hint">只顯示在請款通知。</p>
          <label className="field">
            <span>銀行與分行</span>
            <input className="input" value={draft.bankName} maxLength={40} placeholder="例：台灣銀行 信義分行（004）" onChange={(e) => update({ bankName: e.target.value })} />
          </label>
          <label className="field">
            <span>帳號</span>
            <input className="input" inputMode="numeric" value={draft.bankAccount} maxLength={30} onChange={(e) => update({ bankAccount: e.target.value })} />
          </label>
          <label className="field">
            <span>戶名</span>
            <input
              className="input"
              value={draft.accountName}
              maxLength={40}
              placeholder="存摺上的名字"
              aria-describedby={askHolder ? 'holder-missing' : undefined}
              onChange={(e) => update({ accountName: e.target.value })}
            />
            {askHolder && (
              <span id="holder-missing" className="hint text-warning">
                業主匯款時會核對戶名，建議填上。
              </span>
            )}
          </label>
        </>
      )}
      {part === 'quote' && (
        <>
          <NextQuoteWording validDays={studio.quoteValidDays ?? defaultQuoteValidDays} />
          <label className="field">
            <span>報價有效天數</span>
            <input
              className="input"
              type="number"
              inputMode="numeric"
              min={7}
              max={90}
              value={Number.isNaN(draft.quoteValidDays) ? '' : (draft.quoteValidDays ?? defaultQuoteValidDays)}
              {...fields.control('quoteValidDays')}
              onChange={(e) => {
                update({ quoteValidDays: e.target.value === '' ? Number.NaN : Number(e.target.value) })
                fields.clear('quoteValidDays')
              }}
            />
            <ErrorText id={fields.errorId('quoteValidDays')} message={fields.message('quoteValidDays')} />
          </label>
          <p className="hint">從送出當天起算；已開的報價不變。</p>
          <label className="checkbox">
            <input type="checkbox" checked={draft.issuesInvoices ?? false} onChange={(e) => update({ issuesInvoices: e.target.checked })} />
            我會開立發票
          </label>
          <p className="hint">收支頁會列出還沒填發票號碼的收款；新案件的第一份報價預設加 5% 營業稅。</p>
          <label className="field">
            <span>
              報價目標毛利率（%）
              <SeenBy who="me" />
            </span>
            <input
              className="input"
              type="number"
              inputMode="numeric"
              min={0}
              max={80}
              value={Number.isNaN(draft.targetMarginPercent) ? '' : draft.targetMarginPercent}
              {...fields.control('targetMargin')}
              onChange={(e) => {
                update({ targetMarginPercent: e.target.value === '' ? Number.NaN : Number(e.target.value) })
                fields.clear('targetMargin')
              }}
            />
            <ErrorText id={fields.errorId('targetMargin')} message={fields.message('targetMargin')} />
          </label>
          <p className="hint">低於這個比例時會提醒；填 0 就不提醒。</p>
        </>
      )}
      <ErrorText message={error} reveal />
      <ActionBar status={notice} statusTone={lacksHolder ? 'due' : 'done'}>
        <button className="button button--primary" type="submit" disabled={busy}>
          {saveLabel(after)}
        </button>
      </ActionBar>
    </form>
  )
}

export default StudioPartForm
