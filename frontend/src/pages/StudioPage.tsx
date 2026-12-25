import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { api, errorMessage, fullExportUrl, latestAutoBackupUrl } from '../api/client.ts'
import type { AutoBackupFailure, Studio, StudioLogo } from '../api/types.ts'
import ActionBar from '../components/ActionBar.tsx'
import CalendarSubscription from '../components/CalendarSubscription.tsx'
import ErrorText from '../components/ErrorText.tsx'
import HelpFold from '../components/HelpFold.tsx'
import PageHeader from '../components/PageHeader.tsx'
import SampleCaseButton from '../components/SampleCaseButton.tsx'
import StudioColorField from '../components/StudioColorField.tsx'
import StudioLogoField from '../components/StudioLogoField.tsx'
import { autoBackupWarningText } from '../lib/backup.ts'
import { formatShortDateTime } from '../lib/format.ts'
import { quoteValidDays as defaultQuoteValidDays } from '../lib/quoteValidity.ts'
import { safeReturnPath } from '../lib/studioProfile.ts'
import { rememberIssuesInvoices } from '../lib/receiptNo.ts'
import { rememberTargetMargin } from '../lib/targetMargin.ts'
import { useFieldError } from '../lib/useFieldError.ts'
import { useKeepTyping } from '../lib/unsavedEdits.ts'
import { leaveQuietly } from '../lib/leaving.ts'

function StudioPage() {
  const [studio, setStudio] = useState<Studio | null>(null)
  const [saved, setSaved] = useState<Studio | null>(null)
  const [logo, setLogo] = useState<StudioLogo | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirmingLogout, setConfirmingLogout] = useState(false)
  const [lastBackup, setLastBackup] = useState<string | null>(null)
  const [lastAutoBackup, setLastAutoBackup] = useState<string | null>(null)
  const [autoBackupWarning, setAutoBackupWarning] = useState('')
  const [autoBackupFailure, setAutoBackupFailure] = useState<AutoBackupFailure | null>(null)
  const fields = useFieldError<'taxId' | 'targetMargin' | 'quoteValidDays'>()
  const navigate = useNavigate()
  const returnTo = safeReturnPath(useSearchParams()[0].get('return'))

  async function logoutEverywhere() {
    try {
      await api.logoutAll()
      leaveQuietly(() => navigate('/login'))
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  useEffect(() => {
    api
      .getStudio()
      .then((loaded) => {
        setStudio(loaded)
        setSaved(loaded)
      })
      .catch((failure) => setError(errorMessage(failure)))
    api
      .backupStatus()
      .then((status) => {
        setLastBackup(status.lastExportAt)
        setLastAutoBackup(status.lastAutoBackupAt)
        setAutoBackupWarning(autoBackupWarningText(status))
        setAutoBackupFailure(status.lastAutoBackupFailure ?? null)
      })
      .catch(() => setLastBackup(null))
  }, [])

  function update(patch: Partial<Studio>) {
    setStudio((current) => current && { ...current, ...patch })
    setNotice('')
    if ('taxId' in patch) {
      fields.clear('taxId')
    }
    if ('targetMarginPercent' in patch) {
      fields.clear('targetMargin')
    }
    if ('quoteValidDays' in patch) {
      fields.clear('quoteValidDays')
    }
  }

  async function store(): Promise<boolean> {
    if (!studio) {
      return false
    }
    if (studio.taxId.trim() && !/^\d{8}$/.test(studio.taxId.trim())) {
      fields.fail('taxId', '統一編號是 8 位數字')
      return false
    }
    if (!Number.isInteger(studio.targetMarginPercent) || studio.targetMarginPercent < 0 || studio.targetMarginPercent > 80) {
      fields.fail('targetMargin', '目標毛利率請填 0 到 80 之間的整數')
      return false
    }
    const validDays = studio.quoteValidDays ?? defaultQuoteValidDays
    if (!Number.isInteger(validDays) || validDays < 7 || validDays > 90) {
      fields.fail('quoteValidDays', '報價有效天數請填 7 到 90 之間的整數')
      return false
    }
    setBusy(true)
    setNotice('')
    try {
      const stored = await api.saveStudio(studio)
      setStudio(stored)
      setSaved(stored)
      rememberTargetMargin(stored.targetMarginPercent)
      rememberIssuesInvoices(stored.issuesInvoices)
      setError('')
      setNotice('已儲存，業主打開的連結與列印的單據會顯示這些資料。')
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      return false
    } finally {
      setBusy(false)
    }
  }

  const { form } = useKeepTyping({ value: studio, saved, what: '工作室資料', save: store })

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if ((await store()) && returnTo) {
      leaveQuietly(() => navigate(returnTo))
    }
  }

  return (
    <main className="page page--with-bar">
      <PageHeader title="工作室資料" backTo={returnTo ?? '/'} />
      <p className="hint">顯示在報價單、變更單、請款與進度連結。</p>
      <form ref={form} className="stack" onSubmit={handleSubmit}>
        {studio ? (
          <>
            <label className="field">
              <span>工作室名稱</span>
              <input className="input" value={studio.name} maxLength={60} placeholder="例：木與光室內設計" onChange={(e) => update({ name: e.target.value })} />
            </label>
            <StudioLogoField studioName={studio.name} onLogo={setLogo} />
            <StudioColorField color={studio.color ?? ''} studioName={studio.name} logo={logo} onChange={(color) => update({ color })} />
            <div className="grid-2">
              <label className="field">
                <span>電話</span>
                <input className="input" type="tel" value={studio.phone} maxLength={30} onChange={(e) => update({ phone: e.target.value })} />
              </label>
              <label className="field">
                <span>LINE ID</span>
                <input className="input" value={studio.lineId} maxLength={40} onChange={(e) => update({ lineId: e.target.value })} />
              </label>
            </div>
            <label className="field">
              <span>統一編號（選填）</span>
              <input
                className="input"
                inputMode="numeric"
                value={studio.taxId}
                maxLength={8}
                {...fields.control('taxId')}
                onChange={(e) => update({ taxId: e.target.value })}
              />
              <ErrorText id={fields.errorId('taxId')} message={fields.message('taxId')} />
            </label>
            <label className="field">
              <span>地址（選填）</span>
              <input className="input" value={studio.address} maxLength={120} onChange={(e) => update({ address: e.target.value })} />
            </label>
            <fieldset className="fieldset stack">
              <legend>匯款帳號（只顯示在請款通知）</legend>
              <label className="field">
                <span>銀行與分行</span>
                <input className="input" value={studio.bankName} maxLength={40} placeholder="例：台灣銀行 信義分行（004）" onChange={(e) => update({ bankName: e.target.value })} />
              </label>
              <label className="field">
                <span>帳號</span>
                <input className="input" inputMode="numeric" value={studio.bankAccount} maxLength={30} onChange={(e) => update({ bankAccount: e.target.value })} />
              </label>
              <label className="field">
                <span>戶名</span>
                <input className="input" value={studio.accountName} maxLength={40} onChange={(e) => update({ accountName: e.target.value })} />
              </label>
            </fieldset>
            <label className="field">
              <span>報價目標毛利率（%，只有你看得到）</span>
              <input
                className="input"
                type="number"
                inputMode="numeric"
                min={0}
                max={80}
                value={Number.isNaN(studio.targetMarginPercent) ? '' : studio.targetMarginPercent}
                {...fields.control('targetMargin')}
                onChange={(e) => update({ targetMarginPercent: e.target.value === '' ? Number.NaN : Number(e.target.value) })}
              />
              <ErrorText id={fields.errorId('targetMargin')} message={fields.message('targetMargin')} />
            </label>
            <p className="hint">低於這個比例時會提醒；填 0 就不提醒。</p>
            <label className="field">
              <span>報價有效天數</span>
              <input
                className="input"
                type="number"
                inputMode="numeric"
                min={7}
                max={90}
                value={Number.isNaN(studio.quoteValidDays) ? '' : (studio.quoteValidDays ?? defaultQuoteValidDays)}
                {...fields.control('quoteValidDays')}
                onChange={(e) => update({ quoteValidDays: e.target.value === '' ? Number.NaN : Number(e.target.value) })}
              />
              <ErrorText id={fields.errorId('quoteValidDays')} message={fields.message('quoteValidDays')} />
            </label>
            <p className="hint">從送出當天起算；已開的報價不變。</p>
            <label className="checkbox">
              <input type="checkbox" checked={studio.issuesInvoices ?? false} onChange={(e) => update({ issuesInvoices: e.target.checked })} />
              我會開立發票
            </label>
            <p className="hint">收支頁會列出還沒填發票號碼的收款；新案件的第一份報價預設加 5% 營業稅。</p>
          </>
        ) : (
          !error && <p className="muted">載入中…</p>
        )}
        <ErrorText message={error} reveal />
        <section className="stack">
          <h2 className="section-title">保養與使用須知</h2>
          <p className="hint">驗收後，業主的進度連結會依本案工種列出。</p>
          <Link className="button button--secondary button--block" to="/studio/care-guides">
            編輯保養須知
          </Link>
        </section>
        <section className="stack">
          <h2 className="section-title">各工種的施工要求</h2>
          <p className="hint">磁磚留縫、插座高度等每次都要講的，存一次，排工班時自動帶入。</p>
          <Link className="button button--secondary button--block" to="/studio/work-standards">
            編輯施工要求
          </Link>
        </section>
        <section className="stack">
          <h2 className="section-title">封起來前要拍的照片</h2>
          <p className="hint">排水電、防水等工班時，依工種帶入要師傅拍的項目。</p>
          <Link className="button button--secondary button--block" to="/studio/photo-lists">
            編輯拍照清單
          </Link>
        </section>
        <section className="stack">
          <h2 className="section-title">待辦範本</h2>
          <p className="hint">在案件待辦按「套用範本」一次加入。</p>
          <Link className="button button--secondary button--block" to="/studio/todo-templates">
            編輯待辦範本
          </Link>
        </section>
        <section className="stack">
          <h2 className="section-title">停工公告</h2>
          <p className="hint">春節等停工期間，一次套到進行中的案件。</p>
          <Link className="button button--secondary button--block" to="/studio/stop-notices">
            管理停工公告
          </Link>
        </section>
        <section className="stack">
          <h2 className="section-title">工作室開銷</h2>
          <p className="hint">房租、助理薪水填一次，現金流和月報就會自動算。只有你看得到。</p>
          <Link className="button button--secondary button--block" to="/money/studio-costs">
            編輯工作室開銷
          </Link>
        </section>
        <section className="stack">
          <h2 className="section-title">備份</h2>
          <a className="button button--secondary button--block" href={fullExportUrl} download onClick={() => setLastBackup(new Date().toISOString())}>
            下載全部資料（JSON）
          </a>
          <p className="muted">{lastBackup ? `上次下載：${formatShortDateTime(lastBackup)}` : '還沒下載過備份'}</p>
          {lastAutoBackup ? (
            <>
              <p className="muted">最近自動備份：{formatShortDateTime(lastAutoBackup)}</p>
              <a className="button button--secondary button--block" href={latestAutoBackupUrl} download>
                下載最近的自動備份
              </a>
            </>
          ) : (
            <p className="muted">還沒有自動備份</p>
          )}
          {autoBackupWarning && (
            <p className="notice notice--warning" role="status">
              {autoBackupWarning}
            </p>
          )}
          {autoBackupFailure && (
            <p className="muted">
              最近一次自動備份失敗：{formatShortDateTime(autoBackupFailure.at)}，原因：{autoBackupFailure.error}
            </p>
          )}
          <p className="hint">不含照片。</p>
          <HelpFold topic="備份內容與保留時間">
            包含所有案件（含封存）的紀錄、項目庫、工作室資料與標誌、保養須知。自動備份保留 30 天，建議偶爾下載一份存到自己的雲端硬碟；太久沒備份或自動備份失敗時，首頁會提醒。
          </HelpFold>
        </section>
        <CalendarSubscription />
        <section className="stack">
          <h2 className="section-title">範例案件</h2>
          <SampleCaseButton />
        </section>
        <section className="stack">
          <h2 className="section-title">登入的裝置</h2>
          <p className="hint">這一台也會登出，之後要重新輸入密碼。</p>
          {confirmingLogout ? (
            <div className="button-row button-row--split">
              <button type="button" className="button button--secondary" onClick={() => setConfirmingLogout(false)}>
                取消
              </button>
              <button type="button" className="button button--danger" onClick={logoutEverywhere}>
                確定全部登出
              </button>
            </div>
          ) : (
            <button type="button" className="button button--secondary button--block" onClick={() => setConfirmingLogout(true)}>
              登出所有裝置
            </button>
          )}
        </section>
        {studio && (
          <ActionBar status={notice}>
            <button className="button button--primary" type="submit" disabled={busy}>
              {returnTo ? '儲存並回到剛才的頁面' : '儲存'}
            </button>
          </ActionBar>
        )}
      </form>
    </main>
  )
}

export default StudioPage
