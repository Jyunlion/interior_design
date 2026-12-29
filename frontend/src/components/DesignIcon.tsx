import { designShapes, type DesignShape } from '../lib/designShapes.ts'
import '../styles/design-icon.css'

const badges = { done: 'm4 8.4 2.8 2.8L12 5.4', waiting: 'M8 4.4V8l2.4 1.6' }

function DesignIcon({ shape, badge }: { shape: DesignShape; badge?: keyof typeof badges }) {
  return (
    <span className="design-icon" aria-hidden="true">
      <svg viewBox="0 0 24 24">
        <path d={designShapes[shape]} />
      </svg>
      {badge && (
        <svg className="design-icon__badge" viewBox="0 0 16 16">
          <path d={badges[badge]} />
        </svg>
      )}
    </span>
  )
}

export default DesignIcon
