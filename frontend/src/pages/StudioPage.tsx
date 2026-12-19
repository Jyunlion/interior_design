import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { api, errorMessage, fullExportUrl, latestAutoBackupUrl } from '../api/client.ts'
import type { AutoBackupFailure, Studio } from '../api/types.ts'
import ActionBar from '../components/ActionBar.tsx'
import CalendarSubscription from '../components/CalendarSubscription.tsx'
import ErrorText from '../components/ErrorText.tsx'
import PageHeader from '../components/PageHeader.tsx'
import { autoBackupWarningText } from '../lib/backup.ts'
import { formatShortDateTime } from '../lib/format.ts'
import { quoteValidDays as defaultQuoteValidDays } from '../lib/quoteValidity.ts'
import { safeReturnPath } from '../lib/studioProfile.ts'
import { rememberIssuesInvoices } from '../lib/receiptNo.ts'
import { rememberTargetMargin } from '../lib/targetMargin.ts'
import { useFieldError } from '../lib/useFieldError.ts'

function StudioPage() {
  const [studio, setStudio] = useState<Studio | null>(null)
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
      navigate('/login')
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  useEffect(() => {
    api
      .getStudio()
      .then(setStudio)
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

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!studio) {
      return
    }
    if (studio.taxId.trim() && !/^\d{8}$/.test(studio.taxId.trim())) {
      fields.fail('taxId', '統一編號是 8 位數字')
      return
    }
    if (!Number.isInteger(studio.targetMarginPercent) || studio.targetMarginPercent < 0 || studio.targetMarginPercent > 80) {
      fields.fail('targetMargin', '目標毛利率請填 0 到 80 之間的整數')
      return
    }
    const validDays = studio.quoteValidDays ?? defaultQuoteValidDays
    if (!Number.isInteger(validDays) || validDays < 7 || validDays > 90) {
      fields.fail('quoteValidDays', '報價有效天數請填 7 到 90 之間的整數')
      return
    }
    setBusy(true)
    setNotice('')
    try {
      const saved = await api.saveStudio(studio)
      setStudio(saved)
      rememberTargetMargin(saved.targetMarginPercent)
      rememberIssuesInvoices(saved.issuesInvoices)
      setError('')
      if (returnTo) {
        navigate(returnTo)
        return
      }
      setNotice('已儲存，業主打開的連結與列印的單據會顯示這些資料。')
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="page page--with-bar">
      <PageHeader title="工作室資料" backTo={returnTo ?? '/'} />
      <p className="hint">填了才會顯示在報價單、變更單、請款與進度連結的抬頭和頁尾，讓業主知道是誰開的單、怎麼聯絡。</p>
      <form className="stack" onSubmit={handleSubmit}>
        {studio ? (
          <>
            <label className="field">
              <span>工作室名稱</span>
              <input className="input" value={studio.name} maxLength={60} placeholder="例：木與光室內設計" onChange={(e) => update({ name: e.target.value })} />
            </label>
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
            <p className="hint">報價和變更單的預估毛利低於這個比例時會提醒；填 0 就不提醒。</p>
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
            <p className="hint">報價送出時從當天起算這麼多天，新報價的條款「報價有效期限」也跟著改；已開的報價不變。</p>
            <label className="checkbox">
              <input type="checkbox" checked={studio.issuesInvoices ?? false} onChange={(e) => update({ issuesInvoices: e.target.checked })} />
              我會開立發票
            </label>
            <p className="hint">開啟後，收支頁會列出還沒填發票號碼的收款，報稅前方便補齊；新案件的第一份報價也會預設加 5% 營業稅。只有你看得到。</p>
          </>
        ) : (
          !error && <p className="muted">載入中…</p>
        )}
        <ErrorText message={error} reveal />
        <section className="stack">
          <h2 className="section-title">保養與使用須知</h2>
          <p className="hint">業主驗收後，進度連結會依本案工種列出保養方式，避免人為損壞影響保固。已附防水、水電、系統櫃、木作、油漆、地板、磁磚等預設內容，可自行修改。</p>
          <Link className="button button--secondary button--block" to="/studio/care-guides">
            編輯保養須知
          </Link>
        </section>
        <section className="stack">
          <h2 className="section-title">待辦範本</h2>
          <p className="hint">開工前準備、交屋前等一組待辦，在案件待辦按「套用範本」一次交辦給業主或自己。已附預設內容，可自行修改。</p>
          <Link className="button button--secondary button--block" to="/studio/todo-templates">
            編輯待辦範本
          </Link>
        </section>
        <section className="stack">
          <h2 className="section-title">停工公告</h2>
          <p className="hint">春節等停工期間發一則公告，套到進行中的案件：算進不施工日，業主與師傅連結都會顯示，並逐案產生 LINE 文字。</p>
          <Link className="button button--secondary button--block" to="/studio/stop-notices">
            管理停工公告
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
          <p className="hint">包含所有案件（含封存）的報價、變更單與簽認紀錄、請款、日誌、驗收、排程，以及項目庫、工作室資料與保養須知。照片不含在內。設定每日排程後，系統每天自動存一份到雲端並保留 30 天；仍建議偶爾下載一份存到自己的雲端硬碟。超過 30 天沒有任何備份且有新資料時，首頁會提醒；自動備份成功過之後，若 2 天沒有成功或最近一次失敗，首頁也會提醒。</p>
        </section>
        <CalendarSubscription />
        <section className="stack">
          <h2 className="section-title">登入的裝置</h2>
          <p className="hint">手機遺失或在別人的電腦登入過，可以讓所有裝置（包含這一台）都登出，之後要重新輸入密碼。</p>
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
