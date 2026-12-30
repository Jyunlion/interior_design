import type { CareGuide } from '../../api/types.ts'
import CareGuides from './CareGuides.tsx'
import ShareFold from './ShareFold.tsx'

function CareGuideSection({ guides }: { guides: CareGuide[] }) {
  if (guides.length === 0) {
    return null
  }
  return (
    <ShareFold id="care-guide-title" title="保養與使用須知" meta={`${guides.length} 個工種`} className="care-guide">
      <CareGuides guides={guides} />
    </ShareFold>
  )
}

export default CareGuideSection
