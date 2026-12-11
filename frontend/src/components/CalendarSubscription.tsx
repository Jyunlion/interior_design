import { useEffect, useState } from 'react'
import { api, errorMessage } from '../api/client.ts'
import { calendarFeedUrl, webcalUrl } from '../lib/calendarFeed.ts'
import { copyText } from '../lib/share.ts'
import ErrorText from './ErrorText.tsx'

type Confirming = 'reset' | 'disable' | null

function CalendarSubscription() {
  const [token, setToken] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState<Confirming>(null)

  useEffect(() => {
    api
      .getCalendarFeed()
      .then((feed) => setToken(feed.token))
      .catch((failure) => setError(errorMessage(failure)))
  }, [])

  async function run(action: () => Promise<string>, done: string) {
    setBusy(true)
    try {
      setToken(await action())
      setError('')
      setNotice(done)
      setConfirming(null)
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  const rotate = (done: string) => run(async () => (await api.rotateCalendarFeed()).token, done)
  const disable = () =>
    run(async () => {
      await api.disableCalendarFeed()
      return ''
    }, '已停止訂閱，舊網址已失效。')

  async function handleCopy(url: string) {
    setNotice((await copyText(url)) ? '已複製網址' : '無法自動複製，請長按網址自行複製')
  }

  const url = token ? calendarFeedUrl(token) : ''

  return (
    <section className="stack">
      <h2 className="section-title">訂閱行事曆</h2>
      <p className="hint">把師傅排程、預計開工／完工、請款到期、保留款、保固回訪和有期限的待辦，放進手機的行事曆（iPhone、Google 日曆），會自動更新。</p>
      {token === '' && (
        <button type="button" className="button button--secondary button--block" disabled={busy} onClick={() => rotate('訂閱網址已產生，照下面的步驟加到手機行事曆。')}>
          產生訂閱網址
        </button>
      )}
      {token && (
        <>
          <label className="field">
            <span>訂閱網址（私密）</span>
            <input className="input calendar-feed__url" readOnly value={url} onFocus={(event) => event.currentTarget.select()} />
          </label>
          <div className="button-row button-row--split">
            <a className="button button--secondary button--small" href={webcalUrl(url)}>
              加到 iPhone 行事曆
            </a>
            <button type="button" className="button button--secondary button--small" onClick={() => handleCopy(url)}>
              複製網址
            </button>
          </div>
          <details>
            <summary>怎麼訂閱？</summary>
            <ul className="calendar-feed__steps">
              <li>iPhone：在手機上按「加到 iPhone 行事曆」，再按「訂閱」。或到「設定 → App → 行事曆 → 行事曆帳號 → 加入帳號 → 其他 → 加入已訂閱的行事曆」，貼上網址。</li>
              <li>Google 日曆：用電腦打開 calendar.google.com，左側「其他日曆」旁按 ＋ →「以網址新增」，貼上網址。手機的 Google 日曆 App 會自動出現。</li>
              <li>更新頻率由行事曆決定：iPhone 可在訂閱設定選更新間隔，Google 約幾小時更新一次。</li>
            </ul>
          </details>
          <p className="hint">這個網址就像鑰匙：知道的人都看得到你的排程、業主姓名電話和請款金額，請不要傳給別人。不小心外流就按「重設網址」，舊網址會立刻失效，手機要重新訂閱一次。</p>
          {confirming ? (
            <div className="button-row button-row--split">
              <button type="button" className="button button--secondary" onClick={() => setConfirming(null)}>
                取消
              </button>
              <button
                type="button"
                className="button button--danger"
                disabled={busy}
                onClick={() => (confirming === 'reset' ? rotate('已重設，舊網址已失效，請用新網址重新訂閱。') : disable())}
              >
                {confirming === 'reset' ? '確定重設' : '確定停止'}
              </button>
            </div>
          ) : (
            <div className="button-row button-row--split">
              <button type="button" className="button button--secondary button--small" onClick={() => setConfirming('reset')}>
                重設網址
              </button>
              <button type="button" className="button button--danger-text button--small" onClick={() => setConfirming('disable')}>
                停止訂閱
              </button>
            </div>
          )}
        </>
      )}
      <ErrorText message={error} />
      {notice && <p className="notice">{notice}</p>}
    </section>
  )
}

export default CalendarSubscription
