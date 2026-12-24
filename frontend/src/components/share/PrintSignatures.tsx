function PrintSignatures() {
  return (
    <section className="print-signatures">
      <dl>
        {['您的簽名', '設計師簽名'].map((who) => (
          <div key={who}>
            <dt>{who}</dt>
            <dd />
            <dt>日期</dt>
            <dd />
          </div>
        ))}
      </dl>
    </section>
  )
}

export default PrintSignatures
