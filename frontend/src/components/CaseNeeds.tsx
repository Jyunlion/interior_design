function CaseNeeds({ notes = '' }: { notes?: string }) {
  if (!notes.trim()) {
    return null
  }
  return (
    <details className="help-fold no-print">
      <summary>業主需求與備註</summary>
      <p className="pre-wrap">{notes.trim()}</p>
    </details>
  )
}

export default CaseNeeds
