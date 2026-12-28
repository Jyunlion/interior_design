import type { ChangeEvent } from 'react'
import { Link } from 'react-router'
import type { QuickDraft, QuickKind } from '../../lib/quickDrafts.ts'
import { wrapUpPath } from '../../lib/wrapUpPath.ts'
import SpotReminder from '../spots/SpotReminder.tsx'
import QuickIcon, { type QuickShape } from './QuickIcon.tsx'
import UnsavedDrafts from './UnsavedDrafts.tsx'

type Props = {
  chosen: { id: number; name: string } | undefined
  today: string
  onStart: (kind: QuickKind, files?: File[]) => void
  onMeasure: (photo: File) => void
  onContinue: (draft: QuickDraft) => void
}

const smallTiles: { kind: QuickKind; label: string; shape: QuickShape }[] = [
  { kind: 'expense', label: '記支出', shape: 'expense' },
  { kind: 'todo', label: '加待辦', shape: 'todo' },
  { kind: 'punch', label: '記缺失', shape: 'punch' },
]

function QuickMenu({ chosen, today, onStart, onMeasure, onContinue }: Props) {
  const waiting = chosen === undefined

  function handlePhotos(event: ChangeEvent<HTMLInputElement>) {
    const files = [...(event.target.files ?? [])]
    if (files.length > 0) {
      onStart('log', files)
    }
  }

  function handleMeasure(event: ChangeEvent<HTMLInputElement>) {
    const [photo] = event.target.files ?? []
    if (photo) {
      onMeasure(photo)
    }
    event.target.value = ''
  }

  return (
    <>
      <UnsavedDrafts today={today} onContinue={onContinue} />
      <div className="quick-tiles">
        <label className={`quick-tile quick-tile--main${waiting ? ' is-disabled' : ''}`}>
          <QuickIcon shape="camera" />
          拍照記日誌
          <input className="visually-hidden" type="file" accept="image/*" capture="environment" multiple disabled={waiting} onChange={handlePhotos} />
        </label>
        <button type="button" className="quick-tile" disabled={waiting} onClick={() => onStart('log')}>
          <QuickIcon shape="log" />
          寫日誌
        </button>
        <label className={`quick-tile${waiting ? ' is-disabled' : ''}`}>
          <QuickIcon shape="measure" />
          拍照標尺寸
          <input className="visually-hidden" type="file" accept="image/*" capture="environment" disabled={waiting} onChange={handleMeasure} />
        </label>
        {smallTiles.map(({ kind, label, shape }) => (
          <button key={kind} type="button" className="quick-tile" disabled={waiting} onClick={() => onStart(kind)}>
            <QuickIcon shape={shape} />
            {label}
          </button>
        ))}
        {!waiting && (
          <Link className="quick-tile" to={`/cases/${chosen.id}/change-orders/new`} replace>
            <QuickIcon shape="change" />
            開變更單
          </Link>
        )}
      </div>
      {chosen && <SpotReminder key={chosen.id} of={{ id: chosen.id, name: chosen.name, archivedAt: null }} today={today} />}
      <div className="button-row button-row--split">
        <Link className="button button--quiet" to="/cases/new" replace>
          ＋ 新增案件
        </Link>
        <Link className="button button--quiet" to={wrapUpPath} replace>
          今天收尾
        </Link>
      </div>
    </>
  )
}

export default QuickMenu
