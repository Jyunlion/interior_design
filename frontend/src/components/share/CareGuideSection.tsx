import type { CareGuide } from '../../api/types.ts'
import ShareFold from './ShareFold.tsx'

function CareGuideSection({ guides }: { guides: CareGuide[] }) {
  if (guides.length === 0) {
    return null
  }
  return (
    <ShareFold id="care-guide-title" title="保養與使用須知" meta={`${guides.length} 個工種`} className="care-guide">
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
    </ShareFold>
  )
}

export default CareGuideSection
