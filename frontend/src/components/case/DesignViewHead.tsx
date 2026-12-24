import { Link } from 'react-router'
import { designViews, type DesignView } from '../../lib/caseTabs.ts'

type Props = { view: DesignView; back?: { label: string; to: string }; onBack: () => void }

function DesignViewHead({ view, back, onBack }: Props) {
  return (
    <div className="design-view-head">
      {back ? (
        <Link className="design-view-head__back" to={back.to}>
          <span aria-hidden="true">‹</span> {back.label}
        </Link>
      ) : (
        <button type="button" className="design-view-head__back" onClick={onBack}>
          <span aria-hidden="true">‹</span> 設計
        </button>
      )}
      <h2>{designViews.find(({ key }) => key === view)?.label}</h2>
    </div>
  )
}

export default DesignViewHead
