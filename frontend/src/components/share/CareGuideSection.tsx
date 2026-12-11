import type { CareGuide } from '../../api/types.ts'

function CareGuideSection({ guides }: { guides: CareGuide[] }) {
  if (guides.length === 0) {
    return null
  }
  return (
    <section className="card stack care-guide" aria-labelledby="care-guide-title">
      <h2 id="care-guide-title">保養與使用須知</h2>
      <p className="hint">依本案施作工種整理，照著做可以延長使用壽命，也避免人為損壞影響保固。</p>
      <div className="care-guide__list">
        {guides.map((guide) => (
          <details key={guide.trade} className="care-guide__trade">
            <summary>{guide.trade}</summary>
            <ul className="care-guide__tips">
              {guide.tips.map((tip, index) => (
                <li key={`${index}:${tip}`}>{tip}</li>
              ))}
            </ul>
          </details>
        ))}
      </div>
    </section>
  )
}

export default CareGuideSection
