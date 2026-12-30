import type { PunchItem } from '../../api/types.ts'
import { isReported } from '../../lib/acceptanceItems.ts'
import { itemsByPlace } from '../../lib/punchPlaces.ts'
import DefectPhotos from './DefectPhotos.tsx'
import FixedPhotos from './FixedPhotos.tsx'
import PartsTape from './PartsTape.tsx'

const elsewhere = '其他'

const itemStates = {
  fixed: { text: '已改善', badge: 'badge--paid' },
  reported: { text: '師傅說改好了', badge: 'badge--replied' },
  open: { text: '待改善', badge: 'badge--warning' },
}

type ItemState = keyof typeof itemStates

const itemOrder: ItemState[] = ['fixed', 'reported', 'open']

const looks = { fixed: 'done', reported: 'tentative', open: 'due' } as const

function stateOf(item: PunchItem): ItemState {
  return item.status === 'fixed' ? 'fixed' : isReported(item) ? 'reported' : 'open'
}

function AcceptanceItems({ token, items }: { token: string; items: PunchItem[] }) {
  if (items.length === 0) {
    return <p className="muted">目前沒有登記的缺失。</p>
  }
  const parts = itemOrder.map((state) => ({ state, count: items.filter((item) => stateOf(item) === state).length })).filter(({ state, count }) => count > 0 || state !== 'reported')
  const places = itemsByPlace(items, elsewhere)
  const named = places.length > 1 || places[0].name !== elsewhere
  return (
    <>
      <section className="card stack" aria-label={`共 ${items.length} 項`}>
        <PartsTape parts={parts.map(({ state, count }) => ({ key: state, look: looks[state], name: itemStates[state].text, size: count, value: <strong>{count} 項</strong> }))} />
      </section>
      {places.map(({ name, items: own }) => (
        <section key={name} className="stack" aria-label={named ? name : '缺失'}>
          {named && (
            <h2>
              {name} <span className="muted">{own.length} 項</span>
            </h2>
          )}
          <ul className="group">
            {own.map((item) => {
              const { text, badge } = itemStates[stateOf(item)]
              return (
                <li key={item.id} className={`group__item punch-item${item.status === 'fixed' ? ' punch-item--fixed' : ''}`}>
                  <div className="row">
                    <span className="group__title">
                      {item.trade || '缺失'}
                      {item.fromClient && <span className="muted"> 您圈的</span>}
                    </span>
                    <span className={`badge ${badge}`}>{text}</span>
                  </div>
                  <p className="pre-wrap punch-item__text">{item.description}</p>
                  {item.fixedPhotoIds ? <FixedPhotos token={token} item={item} fixedPhotoIds={item.fixedPhotoIds} /> : <DefectPhotos token={token} item={item} />}
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </>
  )
}

export default AcceptanceItems
