function PrintReportButton({ disabled }: { disabled?: boolean }) {
  return (
    <button type="button" className="button button--secondary button--small" aria-label="列印／存 PDF" onClick={() => window.print()} disabled={disabled}>
      列印<span className="wide-only">／存 PDF</span>
    </button>
  )
}

export default PrintReportButton
