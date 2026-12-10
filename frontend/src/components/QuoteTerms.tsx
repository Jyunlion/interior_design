function QuoteTerms({ terms }: { terms: string }) {
  return (
    <section className="card stack">
      <h2 className="section-title">備註與條款</h2>
      <p className="pre-wrap">{terms}</p>
    </section>
  )
}

export default QuoteTerms
