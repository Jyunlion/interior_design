import { useSearchParams } from 'react-router'
import { vendorChecksApi } from '../api/vendorChecks.ts'
import LoadRetryNotice from '../components/LoadRetryNotice.tsx'
import PageHeader from '../components/PageHeader.tsx'
import StatementCheck from '../components/vendors/StatementCheck.tsx'
import VendorChooser from '../components/vendors/VendorChooser.tsx'
import { todayInTaipei } from '../lib/format.ts'
import { useLoaded } from '../lib/useLoaded.ts'
import { shiftMonth, statementMonth, validMonth, vendorPagePath } from '../lib/vendorCheck.ts'
import '../styles/vendor-check.css'

function ChooseVendor({ month }: { month: string }) {
  const [, setSearchParams] = useSearchParams()
  const loaded = useLoaded(month, () => vendorChecksApi.month(month))
  return (
    <main className="page vendor-choose">
      <PageHeader title="材料行月結對帳" backTo="/money#payables" />
      <VendorChooser
        month={month}
        latest={todayInTaipei().slice(0, 7)}
        vendors={loaded.value?.vendors ?? null}
        onMonth={(by) => setSearchParams({ month: shiftMonth(month, by) }, { replace: true })}
        onMerged={loaded.reload}
      >
        {loaded.phase === 'failed' && <LoadRetryNotice text={`材料行沒載入。${loaded.error}`} onRetry={loaded.reload} />}
        {loaded.phase === 'loading' && <p className="muted">載入中…</p>}
      </VendorChooser>
    </main>
  )
}

function CheckStatement({ month, vendor }: { month: string; vendor: string }) {
  const loaded = useLoaded(`${month} ${vendor}`, () => vendorChecksApi.statement(month, vendor))
  const back = vendorPagePath(month)
  if (loaded.value) {
    return <StatementCheck statement={loaded.value} onChange={loaded.set} back={back} />
  }
  return (
    <main className="page">
      <PageHeader title={vendor} backTo={back} />
      {loaded.phase === 'failed' ? <LoadRetryNotice text={`帳沒載入。${loaded.error}`} onRetry={loaded.reload} /> : <p className="muted">載入中…</p>}
    </main>
  )
}

function VendorCheckPage() {
  const [searchParams] = useSearchParams()
  const asked = searchParams.get('month')
  const month = validMonth(asked) ? asked : statementMonth(todayInTaipei())
  const vendor = searchParams.get('vendor')?.trim() ?? ''
  return vendor ? <CheckStatement key={`${month} ${vendor}`} month={month} vendor={vendor} /> : <ChooseVendor month={month} />
}

export default VendorCheckPage
