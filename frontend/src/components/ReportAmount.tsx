const numberFormat = new Intl.NumberFormat('zh-TW', { maximumFractionDigits: 0 })

function ReportAmount({ value }: { value: number }) {
  return <span className="money">{numberFormat.format(value)}</span>
}

export default ReportAmount
