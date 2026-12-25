import '../../styles/family.css'

function FamilyDifferences({ lines }: { lines: string[] }) {
  if (lines.length === 0) {
    return null
  }
  return (
    <div className="notice notice--warning family-differences no-print" role="status">
      <strong>家人喜歡的和這次要送出的不一樣</strong>
      <ul>
        {lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      <p>可以先問過再送，要直接送出也可以。</p>
    </div>
  )
}

export default FamilyDifferences
