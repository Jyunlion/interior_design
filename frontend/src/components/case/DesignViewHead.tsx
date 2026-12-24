import { designViews, type DesignView } from '../../lib/caseTabs.ts'

function DesignViewHead({ view, onBack }: { view: DesignView; onBack: () => void }) {
  return (
    <div className="design-view-head">
      <button type="button" className="design-view-head__back" onClick={onBack}>
        <span aria-hidden="true">‹</span> 設計
      </button>
      <h2>{designViews.find(({ key }) => key === view)?.label}</h2>
    </div>
  )
}

export default DesignViewHead
