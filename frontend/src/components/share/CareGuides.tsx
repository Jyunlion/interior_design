import type { CareGuide } from '../../api/types.ts'
import TradeIcon from '../TradeIcon.tsx'

function CareGuides({ guides }: { guides: CareGuide[] }) {
  return (
    <div className="care-guide__list">
      {guides.map((guide) => (
        <details key={guide.trade} className="care-guide__trade">
          <summary>
            <TradeIcon trade={guide.trade} size="small" />
            <span className="care-guide__name">{guide.trade}</span>
            <span className="care-guide__count">{guide.tips.length} 點</span>
          </summary>
          <ul className="care-guide__tips">
            {guide.tips.map((tip, index) => (
              <li key={`${index}:${tip}`}>{tip}</li>
            ))}
          </ul>
        </details>
      ))}
    </div>
  )
}

export default CareGuides
