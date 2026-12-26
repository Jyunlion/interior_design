import { Link } from 'react-router'
import type { VisitLine } from '../../lib/siteVisit.ts'
import QuickIcon from '../quick/QuickIcon.tsx'

type Props = { line: VisitLine; urgent: boolean; onTick: (key: string, done: boolean) => void; onPhoto: (itemId: number, name: string, photo: File) => void }

function Words({ line: { title, detail } }: { line: VisitLine }) {
  return (
    <span className="visit-line__words">
      <span className="visit-line__title">{title}</span>
      {detail && <span className="visit-line__detail">{detail}</span>}
    </span>
  )
}

function PhotoButton({ line, urgent, itemId, onPhoto }: { line: VisitLine; urgent: boolean; itemId: number } & Pick<Props, 'onPhoto'>) {
  return (
    <label className={`button ${urgent && !line.done ? 'button--primary' : 'button--secondary'} visit-line__act visit-line__camera`}>
      <QuickIcon shape="camera" />
      {line.done ? '再拍' : '拍'}
      <input
        className="visually-hidden"
        type="file"
        accept="image/*"
        capture="environment"
        aria-label={`${line.done ? '再拍' : '拍'}：${line.title}`}
        onChange={(event) => {
          const [photo] = event.target.files ?? []
          event.target.value = ''
          if (photo) {
            onPhoto(itemId, line.title, photo)
          }
        }}
      />
    </label>
  )
}

function VisitLineRow({ line, urgent, onTick, onPhoto }: Props) {
  const { action, byHand, done } = line
  const link = action?.kind === 'link' && (
    <Link className={byHand ? 'visit-line__more' : 'button button--secondary visit-line__act'} to={action.to} aria-label={`${action.label}：${line.title}`}>
      {action.label}
      {byHand && ' ›'}
    </Link>
  )
  return (
    <li className={`visit-line${done ? ' visit-line--done' : ''}`}>
      {byHand ? (
        <label className="visit-line__tick">
          <Words line={line} />
          <input type="checkbox" checked={done} onChange={(event) => onTick(line.key, event.target.checked)} />
          <span className="visit-line__box" aria-hidden="true" />
        </label>
      ) : (
        <div className="visit-line__proof">
          <Words line={line} />
          {done && (
            <span className="visit-line__proved" role="img" aria-label="做好了">
              ✓
            </span>
          )}
          {action?.kind === 'photo' && <PhotoButton line={line} urgent={urgent} itemId={action.itemId} onPhoto={onPhoto} />}
          {link}
        </div>
      )}
      {byHand && link}
    </li>
  )
}

export default VisitLineRow
