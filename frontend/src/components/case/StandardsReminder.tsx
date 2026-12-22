import '../../styles/work-standards.css'

function StandardsReminder({ standards }: { standards?: string[] }) {
  if (!standards || standards.length === 0) {
    return null
  }
  return (
    <details className="standards-reminder">
      <summary>對照施工要求 {standards.length} 條</summary>
      <ol className="standards-list">
        {standards.map((standard) => (
          <li key={standard}>{standard}</li>
        ))}
      </ol>
    </details>
  )
}

export default StandardsReminder
