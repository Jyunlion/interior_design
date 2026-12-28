function PlanBasis({ lines }: { lines: string[] }) {
  return (
    <ul className="plan-basis" aria-label="這些數字怎麼來的">
      {lines.map((line) => (
        <li key={line}>{line}</li>
      ))}
    </ul>
  )
}

export default PlanBasis
