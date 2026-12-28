import DeleteConfirm from './DeleteConfirm.tsx'
import { useEffect, useState, type KeyboardEvent } from 'react'
import type { SiteLogPhrase } from '../api/types.ts'
import { groupPhrases, pickTrade, tradeLabel, tradesToday } from '../lib/phrases.ts'
import { sameTrade } from '../lib/tradeKey.ts'
import ErrorText from './ErrorText.tsx'
import { useKeepTyping } from '../lib/unsavedEdits.ts'
import { siteLogsApi } from '../api/siteLogs.ts'
import { errorMessage } from '../api/request.ts'

type Props = {
  preferredTrades: string[]
  onPick: (phrase: string) => void
  onTrade?: (trade: string) => void
}

function PhrasePicker({ preferredTrades, onPick, onTrade }: Props) {
  const [phrases, setPhrases] = useState<SiteLogPhrase[] | null>(null)
  const [chosenTrade, setChosenTrade] = useState<string | null>(null)
  const [managing, setManaging] = useState(false)
  const [everyTrade, setEveryTrade] = useState(false)
  const [newTrade, setNewTrade] = useState('')
  const [newPhrase, setNewPhrase] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [removing, setRemoving] = useState<SiteLogPhrase | null>(null)

  useEffect(() => {
    siteLogsApi
      .listSiteLogPhrases()
      .then(setPhrases)
      .catch(() => setPhrases(null))
  }, [])

  const { form } = useKeepTyping<HTMLDivElement>({ value: managing && newPhrase.trim(), saved: managing && '', what: `常用句「${newPhrase.trim()}」`, save: addPhrase })

  if (phrases === null) {
    return null
  }
  const groups = groupPhrases(phrases)
  const trade = pickTrade(groups, chosenTrade, preferredTrades)
  const shown = groups.find((group) => group.trade === trade)?.phrases ?? []
  const today = tradesToday(groups, preferredTrades)
  const fewer = today.length > 0 && !everyTrade && !managing
  const tabs = fewer ? groups.filter((group) => today.includes(group) || group.trade === trade) : groups
  const onSite = fewer || today.some((group) => group.trade === trade) ? preferredTrades.find((name) => sameTrade(name, trade ?? '')) : undefined

  function startManaging() {
    setManaging(true)
    setNewTrade(trade ?? '')
    setError('')
  }

  async function addPhrase(): Promise<boolean> {
    if (busy) {
      return false
    }
    setBusy(true)
    setError('')
    try {
      const added = await siteLogsApi.createSiteLogPhrase({ trade: newTrade, phrase: newPhrase })
      setPhrases((current) => [...(current ?? []), added])
      setChosenTrade(added.trade)
      setNewTrade(added.trade)
      setNewPhrase('')
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      return false
    } finally {
      setBusy(false)
    }
  }

  async function removePhrase(phrase: SiteLogPhrase) {
    await siteLogsApi.deleteSiteLogPhrase(phrase.id)
    setError('')
    setPhrases((current) => (current ?? []).filter((candidate) => candidate.id !== phrase.id))
    setRemoving(null)
  }

  function addOnEnter(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter') {
      event.preventDefault()
      void addPhrase()
    }
  }

  return (
    <section className="phrases stack" aria-label="常用句">
      <div className="phrases__head">
        <span className="hint">{managing ? '管理常用句' : '常用句'}</span>
        <button type="button" className="button button--quiet button--small" onClick={() => (managing ? setManaging(false) : startManaging())}>
          {managing ? '完成' : '管理'}
        </button>
      </div>
      {groups.length > 0 && (
        <div className="phrases__trades" role="group" aria-label="常用句工種">
          {tabs.map((group) => (
            <button
              key={group.trade}
              type="button"
              className={`chip-link${group.trade === trade ? ' chip-link--active' : ''}`}
              aria-pressed={group.trade === trade}
              onClick={() => {
                setChosenTrade(group.trade)
                setNewTrade(group.trade)
              }}
            >
              {tradeLabel(group.trade)}
            </button>
          ))}
          {fewer && tabs.length < groups.length && (
            <button type="button" className="chip-link" onClick={() => setEveryTrade(true)}>
              其他工種
            </button>
          )}
        </div>
      )}
      {groups.length === 0 && !managing && <p className="hint">還沒有常用句，按「管理」新增，例如「水電配管完成」。</p>}
      {(shown.length > 0 || (onSite && onTrade && !managing)) && (
        <div className="chip-row">
          {onSite && onTrade && !managing && (
            <button type="button" className="chip-link" onClick={() => onTrade(onSite)}>
              ＋ {onSite}：
            </button>
          )}
          {shown.map((phrase) =>
            managing ? (
              <button
                key={phrase.id}
                type="button"
                className="chip-link phrases__remove"
                aria-label={`刪除常用句：${phrase.phrase}`}
                onClick={() => setRemoving(phrase)}
              >
                {phrase.phrase} <span aria-hidden="true">×</span>
              </button>
            ) : (
              <button key={phrase.id} type="button" className="chip-link" onClick={() => onPick(phrase.phrase)}>
                ＋ {phrase.phrase}
              </button>
            ),
          )}
        </div>
      )}
      {managing && removing && (
        <DeleteConfirm key={removing.id} label={`常用句「${removing.phrase}」`} onDelete={() => removePhrase(removing)} onCancel={() => setRemoving(null)} />
      )}
      {managing && (
        <div ref={form} className="phrases__add">
          <input
            className="input phrases__trade-input"
            list="phrase-trades"
            aria-label="常用句的工種"
            placeholder="工種"
            value={newTrade}
            onChange={(e) => setNewTrade(e.target.value)}
            onKeyDown={addOnEnter}
          />
          <datalist id="phrase-trades">
            {groups.filter((group) => group.trade).map((group) => (
              <option key={group.trade} value={group.trade} />
            ))}
          </datalist>
          <input
            className="input"
            aria-label="新增常用句"
            placeholder="例：冷氣排水管完成"
            value={newPhrase}
            onChange={(e) => setNewPhrase(e.target.value)}
            onKeyDown={addOnEnter}
          />
          <button type="button" className="button button--secondary" disabled={busy || !newPhrase.trim()} onClick={() => void addPhrase()}>
            新增
          </button>
        </div>
      )}
      <ErrorText message={error} />
    </section>
  )
}

export default PhrasePicker
