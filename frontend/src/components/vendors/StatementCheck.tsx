import { useRef, useState } from 'react'
import { Link } from 'react-router'
import type { PaidVendorCheck, VendorAsk, VendorLine, VendorOrder, VendorPayMethod, VendorStatement } from '../../api/types.ts'
import { vendorChecksApi } from '../../api/vendorChecks.ts'
import { monthDay } from '../../lib/dateText.ts'
import { formatAmount, formatMoney, parseMoney } from '../../lib/format.ts'
import { revealWhenSettled } from '../../lib/reveal.ts'
import { useGuardedSend, useUnsavedEdit } from '../../lib/unsavedEdits.ts'
import { useSendOnce } from '../../lib/sendOnce.ts'
import { useKeptCheck } from '../../lib/useKeptCheck.ts'
import { useUndoableRemoval } from '../../lib/useUndoableRemoval.ts'
import { checkMath, groupLines, lineName, monthTitle, payMethodLabels, toPay, toSave, vendorExpense, wholeGroupMatching, withTicks } from '../../lib/vendorCheck.ts'
import ActionBar from '../ActionBar.tsx'
import ErrorText from '../ErrorText.tsx'
import MoneyInput from '../MoneyInput.tsx'
import MoneyReading from '../MoneyReading.tsx'
import PageHeader from '../PageHeader.tsx'
import UndoNotice from '../UndoNotice.tsx'
import CheckResult from './CheckResult.tsx'
import MissingLineForm, { type FoundLine } from './MissingLineForm.tsx'
import OrderLine from './OrderLine.tsx'
import PayVendorSheet from './PayVendorSheet.tsx'
import StatementLine, { type LineChange } from './StatementLine.tsx'
import { casePageApi } from '../../api/casePage.ts'
import { expensesApi } from '../../api/expenses.ts'
import { selectionsApi } from '../../api/selections.ts'
import { ApiError, errorMessage } from '../../api/request.ts'

type Props = { statement: VendorStatement; onChange: (statement: VendorStatement) => void; back: string }
type Done = { text: string; undo?: () => Promise<void> }

const notKept = '剛才勾的還沒存到，請確認網路後再按一次'

function PaidStamp({ check, busy, onUndo }: { check: PaidVendorCheck; busy: boolean; onUndo: () => void }) {
  return (
    <section className="vendor-paid" aria-label="這張帳單付好了">
      <span className="vendor-paid__stamp" aria-hidden="true">
        付訖
      </span>
      <p>
        <strong className="money">{formatMoney(check.total)}</strong>
        <span className="muted">
          {monthDay(check.paidOn)} {payMethodLabels[check.method]}付了 {check.count} 筆
        </span>
      </p>
      <button type="button" className="button button--quiet button--small" aria-label={`復原付款：${formatMoney(check.total)}`} disabled={busy} onClick={onUndo}>
        復原
      </button>
    </section>
  )
}

function StatementCheck({ statement, onChange, back }: Props) {
  const { month, vendor, lines, orders, asks, paid, total } = statement
  const [totalText, setTotalText] = useState(total === null ? '' : formatAmount(total))
  const [adding, setAdding] = useState<{ ask: VendorAsk | null } | null>(null)
  const [paying, setPaying] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState<Done | null>(null)
  const { sendOnce, closeForm } = useSendOnce()
  const page = useRef<HTMLElement>(null)
  const totalInput = useRef<HTMLInputElement>(null)
  const kept = useKeptCheck()
  const math = checkMath(statement)
  const groups = groupLines(statement)
  const matching = wholeGroupMatching(statement)
  useUnsavedEdit({ dirty: kept.state === 'failed', what: `${vendor}的對帳進度`, save: kept.flush, element: page, notSent: true })

  const openPay = useGuardedSend(() => setPaying(true))

  function update(next: VendorStatement) {
    if (busy) {
      return
    }
    setDone(null)
    onChange(next)
    kept.keep(toSave(next))
  }

  const removal = useUndoableRemoval(asks, (next) => update({ ...statement, asks: next }))

  function change(line: VendorLine, changes: LineChange) {
    update({ ...statement, lines: lines.map((other) => (other.expenseId === line.expenseId ? { ...other, ...changes } : other)) })
  }

  async function run(work: () => Promise<Done | null>): Promise<boolean> {
    setBusy(true)
    setError('')
    setDone(null)
    try {
      if (!(await kept.flush())) {
        throw new Error(notKept)
      }
      setDone(await work())
      return true
    } catch (failure) {
      setError(failure instanceof Error && failure.message === notKept ? notKept : errorMessage(failure))
      return false
    } finally {
      setBusy(false)
    }
  }

  async function show(next: VendorStatement) {
    onChange(next)
    setTotalText(next.total === null ? '' : formatAmount(next.total))
  }

  async function reload(progress = statement) {
    kept.keep(toSave(progress))
    if (!(await kept.flush())) {
      throw new Error(notKept)
    }
    await show(await vendorChecksApi.statement(month, vendor))
  }

  async function tickNew(expenseId: number, left = asks) {
    const saved = toSave({ ...statement, asks: left })
    kept.keep({ ...saved, lines: [...saved.lines, { expenseId, ticked: true, vendorAmount: null }] })
    if (!(await kept.flush())) {
      throw new Error(notKept)
    }
    await show(await vendorChecksApi.statement(month, vendor))
  }

  const recordOrder = (order: VendorOrder, amount: number) =>
    run(async () => {
      const note = order.note ? `${order.item}（${order.note}）` : order.item
      const { expenseId } = await selectionsApi.createMaterialOrderExpense(order.id, vendorExpense({ spentOn: order.arrivedOn, payee: order.vendor, trade: order.trade, amount, note }))
      await tickNew(expenseId ?? 0)
      return { text: `✓「${order.item}」${formatMoney(amount)} 記到${order.caseName}了` }
    })

  const recordMissing = (caseId: number, line: FoundLine) =>
    run(async () => {
      const expense = await sendOnce((key) => expensesApi.createExpense(caseId, vendorExpense({ spentOn: line.on, payee: vendor, trade: line.trade, amount: line.amount, note: line.what }), key))
      const answered = adding?.ask
      setAdding(null)
      await tickNew(expense.id, asks.filter((ask) => ask !== answered))
      return { text: `✓ ${formatMoney(line.amount)} 記成支出，也勾起來了` }
    })

  async function setExpenseAmount(line: VendorLine, amount: number) {
    const expense = (await casePageApi.listExpenses(line.caseId)).find(({ id }) => id === line.expenseId)
    if (expense) {
      await expensesApi.updateExpense(expense.id, { ...expense, amount })
    }
  }

  function changedLine(line: VendorLine, vendorAmount: number | null): VendorStatement {
    return { ...statement, lines: lines.map((other) => (other === line ? { ...line, vendorAmount } : other)) }
  }

  const followVendor = (line: VendorLine) =>
    run(async () => {
      const billed = line.vendorAmount ?? line.amount
      await setExpenseAmount(line, billed)
      await reload(changedLine(line, null))
      return {
        text: `✓「${lineName(line)}」改成 ${formatMoney(billed)}`,
        undo: async () => {
          await setExpenseAmount(line, line.amount)
          await reload(changedLine(line, billed))
        },
      }
    })

  const pay = (method: VendorPayMethod, paidOn: string) =>
    run(async () => {
      try {
        await show(await vendorChecksApi.pay(toPay(statement, method, paidOn)))
      } catch (failure) {
        if (failure instanceof ApiError && failure.status === 409) {
          setPaying(false)
          await vendorChecksApi.statement(month, vendor).then(show, () => undefined)
        }
        throw failure
      }
      setPaying(false)
      window.scrollTo({ top: 0 })
      return null
    })

  const undoPaid = (check: PaidVendorCheck) =>
    run(async () => {
      await show(await vendorChecksApi.undo(check.id))
      return { text: `✓ ${formatMoney(check.total)} 改回還沒付` }
    })

  const section = (title: string, shown: VendorLine[]) =>
    shown.length > 0 && (
      <section aria-label={title}>
        <h2 className="vendor-paper__group">{title}</h2>
        <ul className="vendor-lines">
          {shown.map((line) => (
            <StatementLine key={line.expenseId} line={line} busy={busy} onChange={(changes) => change(line, changes)} onFollowVendor={() => void followVendor(line)} />
          ))}
        </ul>
      </section>
    )

  const finished = paid.length > 0 && total === null && math.payable.length === 0
  const nothing = lines.length === 0 && orders.length === 0 && asks.length === 0
  const monthOnly = `${Number(month.slice(5))} 月`

  return (
    <main ref={page} className="page page--with-bar page--wide desk desk--right vendor-check">
      <PageHeader title="對帳單" backTo={back} actions={kept.state !== 'idle' && <span className="muted vendor-check__kept" role="status">{kept.state === 'failed' ? '還沒存到' : kept.state === 'saving' ? '記著…' : '✓ 記住了'}</span>} />
      <div className="desk__main">
        {paid.map((check) => (
          <PaidStamp key={check.id} check={check} busy={busy} onUndo={() => void undoPaid(check)} />
        ))}
        {!paying && <ErrorText message={error} reveal />}
        {kept.state === 'failed' && (
          <div className="notice notice--warning notice--action" role="alert">
            <span>剛才勾的還沒存到</span>
            <button type="button" className="button button--secondary button--small" onClick={() => void kept.flush()}>
              再存一次
            </button>
          </div>
        )}
        {done && (
          <div className="notice notice--action" role="status">
            <span>{done.text}</span>
            {done.undo && (
              <button type="button" className="button button--quiet button--small" disabled={busy} onClick={() => void run(async () => (await done.undo?.(), null))}>
                復原
              </button>
            )}
          </div>
        )}
        <article className="vendor-paper" aria-label={`${vendor} ${monthTitle(month)}`}>
          <header className="vendor-paper__head">
            <div>
              <p className="vendor-paper__vendor">{vendor}</p>
              <p className="muted">{monthTitle(month)}</p>
            </div>
            <div className="vendor-paper__total">
              <label htmlFor="vendor-total">帳單合計</label>
              <MoneyInput
                id="vendor-total"
                inputRef={totalInput}
                value={totalText}
                disabled={busy}
                placeholder="0"
                onBlur={() => total !== null && setTotalText(formatAmount(total))}
                onChange={(text) => {
                  setTotalText(text)
                  const amount = parseMoney(text)
                  update({ ...statement, total: text.trim() === '' ? null : amount })
                }}
              />
            </div>
            <MoneyReading text={totalText} explained />
          </header>
          {matching.length > 0 && (
            <div className="notice notice--action vendor-paper__hint">
              <span>{matching.length} 筆加起來剛好是帳單合計</span>
              <button type="button" className="button button--secondary button--small" onClick={() => update(withTicks(statement, matching.map(({ expenseId }) => expenseId)))}>
                全部勾起來
              </button>
            </div>
          )}
          {nothing && <p className="empty">{monthOnly}沒有{vendor}的帳。帳單上有的，在下面一筆一筆記。</p>}
          {section(monthOnly, groups.now)}
          {section('之前還沒付的', groups.earlier)}
          {orders.length > 0 && (
            <section aria-label="訂了貨，還沒記金額">
              <h2 className="vendor-paper__group">訂了貨，還沒記金額</h2>
              <ul className="vendor-lines">
                {orders.map((order) => (
                  <OrderLine
                    key={order.id}
                    order={order}
                    lines={lines}
                    busy={busy}
                    onArrived={() =>
                      void run(async () => {
                        await selectionsApi.markMaterialOrderArrived(order.id)
                        await reload()
                        return null
                      })
                    }
                    onRecord={(amount) => recordOrder(order, amount)}
                  />
                ))}
              </ul>
            </section>
          )}
          <section aria-label="帳單上有，這裡沒有">
            {(asks.length > 0 || removal.removedLabel) && <h2 className="vendor-paper__group">帳單上有，這裡沒有</h2>}
            <UndoNotice removal={{ ...removal, done: '拿掉了' }} />
            {asks.length > 0 && (
              <ul className="vendor-lines">
                {asks.map((ask, index) => {
                  const label = ask.what || formatAmount(ask.amount)
                  return (
                    <li key={index} className="vendor-ask">
                      <span className="vendor-line__day">{ask.on && monthDay(ask.on)}</span>
                      <span className="vendor-line__what">
                        <strong>{ask.what || '沒寫品名'}</strong>
                        <span className="muted">要問廠商</span>
                      </span>
                      <span className="money">{formatAmount(ask.amount)}</span>
                      <div className="button-row">
                        <button type="button" className="button button--quiet button--small" aria-label={`知道了，記到案件：${label}`} onClick={() => setAdding({ ask })}>
                          知道了，記到案件
                        </button>
                        <button type="button" className="button button--quiet button--small" aria-label={`拿掉：${label}`} onClick={() => removal.remove(ask, label)}>
                          拿掉
                        </button>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
            {adding ? (
              <MissingLineForm
                key={adding.ask ? asks.indexOf(adding.ask) : 'new'}
                statement={statement}
                ask={adding.ask}
                busy={busy}
                onRecord={recordMissing}
                onAsk={(ask) => {
                  update({ ...statement, asks: adding.ask ? asks.map((other) => (other === adding.ask ? ask : other)) : [...asks, ask] })
                  setAdding(null)
                }}
                onCancel={() => {
                  setAdding(null)
                  closeForm()
                }}
              />
            ) : (
              <button type="button" className="vendor-paper__add" onClick={() => setAdding({ ask: null })}>
                ＋ 帳單上有，這裡沒有的
              </button>
            )}
          </section>
          {groups.paid.length > 0 && (
            <details className="vendor-paper__paid" open={groups.paid.some(({ ticked }) => ticked) || undefined}>
              <summary>
                {monthOnly}已經付過的 {groups.paid.length} 筆
              </summary>
              <p className="hint">帳單又列了，就勾起來問廠商。</p>
              <ul className="vendor-lines">
                {groups.paid.map((line) => (
                  <StatementLine key={line.expenseId} line={line} busy={busy} onChange={(changes) => change(line, changes)} onFollowVendor={() => undefined} />
                ))}
              </ul>
            </details>
          )}
        </article>
      </div>
      <aside className="desk__side">{!finished && <CheckResult statement={statement} math={math} />}</aside>
      <ActionBar
        notice={
          !finished && (
            <p className="vendor-bar" role="status">
              <span>
                勾了 <strong className="money">{formatAmount(math.sum)}</strong>
              </span>
              <span>
                帳單 <strong className="money">{total === null ? '還沒填' : formatAmount(total)}</strong>
              </span>
              {math.gap !== null && (
                <span data-gap={math.gap === 0 ? 'none' : 'some'}>
                  {math.gap === 0 ? '一樣 ✓' : <>差 <strong className="money">{formatAmount(Math.abs(math.gap))}</strong></>}
                </span>
              )}
            </p>
          )
        }
      >
        {finished ? (
          <Link className="button button--primary" to={back}>
            對下一家
          </Link>
        ) : math.matches ? (
          <button type="button" className="button button--primary" disabled={busy} onClick={() => openPay()}>
            對起來了，付 {formatMoney(math.sum)}
          </button>
        ) : total === null ? (
          <button type="button" className="button button--primary" onClick={() => totalInput.current?.focus()}>
            填帳單合計
          </button>
        ) : (
          <button
            type="button"
            className="button button--secondary vendor-bar__why"
            onClick={() => {
              const result = document.getElementById('vendor-result')
              if (result) {
                revealWhenSettled(result)
                result.focus({ preventScroll: true })
              }
            }}
          >
            看差在哪裡
          </button>
        )}
      </ActionBar>
      {paying && <PayVendorSheet statement={statement} math={math} busy={busy} error={error} onPay={(method, paidOn) => void pay(method, paidOn)} onClose={() => setPaying(false)} />}
    </main>
  )
}

export default StatementCheck
