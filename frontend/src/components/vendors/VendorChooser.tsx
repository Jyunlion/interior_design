import { type ReactNode, useState } from 'react'
import { Link } from 'react-router'
import type { VendorSummary } from '../../api/types.ts'
import { formatMoney } from '../../lib/format.ts'
import { monthTitle, pairKey, sameVendor, vendorPagePath } from '../../lib/vendorCheck.ts'
import ErrorText from '../ErrorText.tsx'
import Money from '../Money.tsx'
import { casePageApi } from '../../api/casePage.ts'
import { crewsApi } from '../../api/crews.ts'
import { errorMessage } from '../../api/request.ts'

type Props = { month: string; latest: string; vendors: VendorSummary[] | null; onMonth: (by: number) => void; onMerged: () => void; children?: ReactNode }

async function rememberAsOne(one: VendorSummary, other: VendorSummary) {
  const contacts = await casePageApi.listCrewContacts()
  const known = contacts.find(({ name }) => name === one.name || name === other.name)
  if (known) {
    await crewsApi.addCrewAlias(known.id, known.name === one.name ? other.name : one.name)
  } else {
    await crewsApi.createCrewContact({ name: one.name, trades: [], phone: '', lineId: '', note: '', aliases: [other.name] })
  }
}

function SameVendorAsk({ pair: [one, other], onMerged, onDifferent }: { pair: [VendorSummary, VendorSummary]; onMerged: () => void; onDifferent: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  return (
    <section className="notice stack" aria-label="名稱很像的材料行">
      <p>
        「{one.name}」和「{other.name}」是同一家嗎？
      </p>
      <p className="hint">合在一起後，通訊錄會記成同一家的兩個名字。</p>
      <ErrorText message={error} />
      <div className="button-row">
        <button
          type="button"
          className="button button--secondary button--small"
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            try {
              await rememberAsOne(one, other)
              onMerged()
            } catch (failure) {
              setError(errorMessage(failure))
            }
            setBusy(false)
          }}
        >
          同一家，合在一起
        </button>
        <button type="button" className="button button--quiet button--small" onClick={onDifferent}>
          不同家
        </button>
      </div>
    </section>
  )
}

function whatIsLeft({ unpaid, orders, cases }: VendorSummary): string {
  const parts = [unpaid > 0 && `${unpaid} 筆還沒付`, orders > 0 && `${orders} 筆訂貨還沒記金額`].filter(Boolean)
  return parts.length === 0 ? '這個月都付了' : `${cases} 案，${parts.join('，')}`
}

function VendorRow({ vendor, month }: { vendor: VendorSummary; month: string }) {
  const { name, owed, unpaid, ticked, started, paidSum } = vendor
  return (
    <li>
      <Link className="group__link" to={vendorPagePath(month, name)}>
        <span className="group__main">
          <span className="group__title">{name}</span>
          <span className="muted">{whatIsLeft(vendor)}</span>
          {started && <span className="vendor-choose__started">對到一半，勾了 {ticked} 筆</span>}
          {paidSum > 0 && <span className="vendor-choose__paid">✓ 這個月對好付了 {formatMoney(paidSum)}</span>}
        </span>
        {unpaid > 0 && <Money amount={owed} />}
        <span className="chevron" aria-hidden="true">
          ›
        </span>
      </Link>
    </li>
  )
}

function VendorChooser({ month, latest, vendors, onMonth, onMerged, children }: Props) {
  const [different, setDifferent] = useState<ReadonlySet<string>>(new Set())
  const suppliers = vendors?.filter(({ supplier }) => supplier) ?? []
  const others = vendors?.filter(({ supplier, unpaid }) => !supplier && unpaid > 0) ?? []
  const pair = sameVendor(suppliers, different)
  return (
    <>
      <div className="vendor-month" role="group" aria-label="帳單月份">
        <button type="button" className="button button--quiet" aria-label="上個月" onClick={() => onMonth(-1)}>
          ‹
        </button>
        <strong role="status">{monthTitle(month)}</strong>
        <button type="button" className="button button--quiet" aria-label="下個月" disabled={month >= latest} onClick={() => onMonth(1)}>
          ›
        </button>
      </div>
      {children}
      {vendors && (
        <>
          <h2 className="section-title">哪一家的帳單？</h2>
          {pair && <SameVendorAsk key={pairKey(...pair)} pair={pair} onMerged={onMerged} onDifferent={() => setDifferent((current) => new Set([...current, pairKey(...pair)]))} />}
          {suppliers.length > 0 ? (
            <ul className="group">
              {suppliers.map((vendor) => (
                <VendorRow key={vendor.name} vendor={vendor} month={month} />
              ))}
            </ul>
          ) : (
            <p className="empty">{Number(month.slice(5))} 月沒有材料行的帳。在選材叫料下訂時填廠商，或記支出時寫材料行的名字，就會列在這裡。</p>
          )}
          {others.length > 0 && (
            <details className="money-fold">
              <summary className="money-fold__summary">
                <h2 className="money-fold__title">不在上面？看其他付款對象</h2>
                <span className="money-fold__count">{others.length} 位</span>
              </summary>
              <ul className="group">
                {others.map((vendor) => (
                  <VendorRow key={vendor.name} vendor={vendor} month={month} />
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </>
  )
}

export default VendorChooser
