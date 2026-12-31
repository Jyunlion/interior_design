import { useState, type ChangeEvent } from 'react'
import { useSearchParams } from 'react-router'
import type { BankMatchCandidate, BankMatchLine, BankStatementMatch } from '../api/types.ts'
import ErrorText from '../components/ErrorText.tsx'
import ExpenseReconcile from '../components/ExpenseReconcile.tsx'
import Money from '../components/Money.tsx'
import PageHeader from '../components/PageHeader.tsx'
import { candidateKey, candidateSource, candidateTitle, confidenceLabels, decodeStatementFile, depositBatch, depositPayment, lineChoices, partialNote } from '../lib/bankStatement.ts'
import { formatDate, formatMoney } from '../lib/format.ts'
import { useSendOnce } from '../lib/sendOnce.ts'
import { useKeepTyping } from '../lib/unsavedEdits.ts'
import { reportsApi } from '../api/reports.ts'
import { paymentsApi } from '../api/payments.ts'
import { errorMessage } from '../api/request.ts'

async function recordDeposit(line: BankMatchLine, candidate: BankMatchCandidate, key: string): Promise<void> {
  switch (candidate.kind) {
    case 'milestone':
      await paymentsApi.markPaid(candidate.id, depositPayment(line, candidate), key)
      return
    case 'report':
      await paymentsApi.recordTransferReport(candidate.id, depositPayment(line, candidate), key)
      return
    case 'batch':
      await paymentsApi.recordTransferBatch(candidate.id, depositBatch(line, candidate))
  }
}

const badgeClass: Record<BankMatchLine['confidence'], string> = {
  amount_tail: 'badge badge--paid',
  amount: 'badge badge--warning',
  partial: 'badge badge--warning',
  ambiguous: 'badge badge--warning',
  none: 'badge',
  recorded: 'badge badge--handled',
}

type LineProps = {
  line: BankMatchLine
  confirmed: string | undefined
  onConfirm: (line: BankMatchLine, candidate: BankMatchCandidate, key: string) => Promise<void>
  onSkip: (line: BankMatchLine) => void
}

function choiceLabel(line: BankMatchLine, count: number): string {
  if (line.confidence === 'ambiguous') {
    return `同金額有 ${count} 筆，請選`
  }
  return line.confidence === 'partial' ? '其他可能的待收款' : '金額相同的其他待收款'
}

function suggestionLabel(line: BankMatchLine, chosen: BankMatchCandidate): string {
  if (line.confidence === 'ambiguous') {
    return '你選的'
  }
  return chosen === line.suggestion ? '建議對應' : '改對應'
}

function DepositLine({ line, confirmed, onConfirm, onSkip }: LineProps) {
  const choices = lineChoices(line)
  const ambiguous = line.confidence === 'ambiguous'
  const [chosenKey, setChosenKey] = useState('')
  const { sendOnce } = useSendOnce()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const chosen = choices.find((c) => candidateKey(c) === chosenKey) ?? (ambiguous ? undefined : choices[0])
  const confidence = confirmed ? 'recorded' : line.confidence

  async function confirm() {
    if (!chosen || busy) {
      return
    }
    setBusy(true)
    setError('')
    try {
      await sendOnce((key) => onConfirm(line, chosen, key))
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <li className="card bank-line" aria-label={`${formatDate(line.date)} ${formatMoney(line.amount)}`}>
      <div className="bank-line__head">
        <span>
          {formatDate(line.date)} <Money amount={line.amount} />
        </span>
        <span className={badgeClass[confidence]}>{confidenceLabels[confidence]}</span>
      </div>
      <p className="bank-line__raw">
        {line.tail && <span>末五碼 {line.tail}・</span>}
        第 {line.line} 行：{line.text}
      </p>
      {confirmed ? (
        <p className="bank-line__done">✓ 已記收款：{confirmed}</p>
      ) : line.confidence === 'recorded' ? (
        <p className="muted">同一天已記過相同金額{line.recorded ? `：${candidateTitle(line.recorded)}` : '的收款'}。</p>
      ) : choices.length > 0 ? (
        <>
          {chosen && (
            <p className="bank-line__suggest">
              {suggestionLabel(line, chosen)}：<strong>{candidateTitle(chosen)}</strong>
              {line.nameMatch && chosen === line.suggestion && <span className="badge badge--paid bank-line__name">姓名相符</span>}
              <span className="muted">
                {' '}
                {candidateSource(chosen)}・<Money amount={chosen.amount} />
              </span>
            </p>
          )}
          {(choices.length > 1 || ambiguous) && (
            <label className="field">
              <span>{choiceLabel(line, choices.length)}</span>
              <select className="input" value={chosen ? candidateKey(chosen) : ''} onChange={(e) => setChosenKey(e.target.value)}>
                {ambiguous && (
                  <option value="" disabled>
                    請選擇是哪一筆
                  </option>
                )}
                {choices.map((c) => (
                  <option key={candidateKey(c)} value={candidateKey(c)}>
                    {candidateTitle(c)}（{candidateSource(c)}）
                  </option>
                ))}
              </select>
            </label>
          )}
          {line.confidence === 'partial' && chosen && <p className="bank-line__partial">{partialNote(line, chosen)}</p>}
          <button type="button" className="button" disabled={busy || !chosen} onClick={confirm}>
            {busy ? '記錄中…' : `${line.confidence === 'partial' ? '確認部分收款' : '確認收款'} ${formatMoney(line.amount)}`}
          </button>
          <ErrorText message={error} />
        </>
      ) : (
        <p className="muted">沒有金額相同的待收款；部分收款或金額不同的請到案件「帳務」記錄。</p>
      )}
      {!confirmed && line.confidence !== 'recorded' && (
        <button type="button" className="button button--secondary" disabled={busy} onClick={() => onSkip(line)}>
          略過（非工程款）
        </button>
      )}
    </li>
  )
}

function SkippedLines({ lines, onUndo }: { lines: BankMatchLine[]; onUndo: (line: BankMatchLine) => void }) {
  return (
    <section className="stack" aria-label="已略過">
      <p className="muted">已略過 {lines.length} 筆（非工程款），只在這次對帳隱藏。</p>
      <ul className="bank-skipped">
        {lines.map((line) => (
          <li key={line.line} className="notice notice--action">
            <span className="bank-skipped__text">
              {formatDate(line.date)} <Money amount={line.amount} />　{line.text}
            </span>
            <button type="button" className="button button--secondary button--small" onClick={() => onUndo(line)}>
              復原
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

function Summary({ match }: { match: BankStatementMatch }) {
  const count = (confidence: BankMatchLine['confidence']) => match.lines.filter((l) => l.confidence === confidence).length
  return (
    <p className="muted" role="status">
      找到 {match.lines.length} 筆存入：金額＋末五碼 {count('amount_tail')}、只有金額 {count('amount')}、同金額多筆 {count('ambiguous')}、部分收款 {count('partial')}、找不到 {count('none')}、已記錄 {count('recorded')}
      {match.ignoredLines > 0 && `；略過 ${match.ignoredLines} 行支出或看不懂的列`}
    </p>
  )
}

function DepositReconcile() {
  const [text, setText] = useState('')
  const [match, setMatch] = useState<BankStatementMatch | null>(null)
  const [matching, setMatching] = useState(false)
  const [error, setError] = useState('')
  const [confirmed, setConfirmed] = useState<Record<number, string>>({})
  const [skipped, setSkipped] = useState<ReadonlySet<number>>(new Set())

  const { form } = useKeepTyping<HTMLElement>({ value: match ? '' : text.trim(), what: '貼上的入帳明細' })

  function resetLines() {
    setConfirmed({})
    setSkipped(new Set())
  }

  function setSkip(line: BankMatchLine, skip: boolean) {
    setSkipped((current) => {
      const next = new Set(current)
      if (skip) {
        next.add(line.line)
      } else {
        next.delete(line.line)
      }
      return next
    })
  }

  async function runMatch(source: string) {
    setMatching(true)
    setError('')
    try {
      setMatch(await reportsApi.matchBankStatement(source))
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setMatching(false)
    }
  }

  async function pickFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) {
      return
    }
    const decoded = decodeStatementFile(await file.arrayBuffer())
    setText(decoded)
    resetLines()
    await runMatch(decoded)
  }

  async function confirm(line: BankMatchLine, candidate: BankMatchCandidate, key: string) {
    await recordDeposit(line, candidate, key)
    setConfirmed((current) => ({ ...current, [line.line]: candidateTitle(candidate) }))
    try {
      setMatch(await reportsApi.matchBankStatement(text))
    } catch {
      return
    }
  }

  return (
    <>
      <section ref={form} className="stack" aria-label="貼上網銀明細">
        <label className="field">
          <span>貼上網銀入帳明細</span>
          <textarea
            className="input"
            rows={6}
            value={text}
            placeholder={'例如：\n2026/12/15　跨行轉入　120,000　1,350,000　822*****12345'}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        <div className="grid-2">
          <label className="button button--secondary">
            選 CSV 檔
            <input className="visually-hidden" type="file" accept=".csv,.txt,text/csv,text/plain" onChange={pickFile} />
          </label>
          <button
            type="button"
            className="button"
            disabled={matching || text.trim() === ''}
            onClick={() => {
              resetLines()
              void runMatch(text)
            }}
          >
            {matching ? '比對中…' : '開始對帳'}
          </button>
        </div>
        <p className="hint">貼上的明細不會存起來。</p>
        <ErrorText message={error} reveal />
      </section>
      {match &&
        (match.lines.length === 0 ? (
          <p className="empty">沒有找到存入的金額。請確認貼上的明細包含日期與存入金額，或改用網銀下載的 CSV 檔。</p>
        ) : (
          <section className="stack" aria-label="比對結果">
            <Summary match={match} />
            <ul className="bank-lines">
              {match.lines
                .filter((line) => !skipped.has(line.line))
                .map((line) => (
                  <DepositLine key={line.line} line={line} confirmed={confirmed[line.line]} onConfirm={confirm} onSkip={(l) => setSkip(l, true)} />
                ))}
            </ul>
            {skipped.size > 0 && <SkippedLines lines={match.lines.filter((line) => skipped.has(line.line))} onUndo={(l) => setSkip(l, false)} />}
          </section>
        ))}
    </>
  )
}

const modes = [
  { value: 'deposits', label: '收款' },
  { value: 'expenses', label: '支出' },
] as const

function BankReconcilePage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const mode = searchParams.get('mode') === 'expenses' ? 'expenses' : 'deposits'

  return (
    <main className="page">
      <PageHeader title="對帳" backTo="/money" />
      <div className="segmented segmented--4" role="group" aria-label="對帳種類">
        {modes.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={option.value === mode}
            className={option.value === mode ? 'segmented__option segmented__option--active' : 'segmented__option'}
            onClick={() => setSearchParams(option.value === 'expenses' ? { mode: 'expenses' } : {}, { replace: true })}
          >
            {option.label}
          </button>
        ))}
      </div>
      <div className="stack" data-tab-content>
        {mode === 'expenses' ? <ExpenseReconcile /> : <DepositReconcile />}
      </div>
    </main>
  )
}

export default BankReconcilePage
