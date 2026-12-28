import { useState } from 'react'
import { Link } from 'react-router'
import type { BorrowedSample } from '../../api/types.ts'
import { borrowedPagePath } from '../../lib/borrowedPath.ts'
import { extendMessage, returnMessage, returnState, returnText, sampleLabel, sampleTitle, type VendorSamples } from '../../lib/borrowedSamples.ts'
import LineShareLink from '../LineShareLink.tsx'
import ReturnDayField from './ReturnDayField.tsx'
import SamplePhoto from './SamplePhoto.tsx'
import { formatDay, addDays } from '../../lib/dateText.ts'

type Props = {
  group: VendorSamples
  today: string
  busy: boolean
  onReturn: (samples: BorrowedSample[], returned: boolean) => void
  onExtend: (samples: BorrowedSample[], returnOn: string) => Promise<boolean>
}

const tones = { late: 'text-danger', soon: 'text-warning', later: 'muted' }

function SampleTile({ sample, today, shelfDay, busy, onReturn }: { sample: BorrowedSample; today: string; shelfDay: string; busy: boolean; onReturn: (returned: boolean) => void }) {
  const label = sampleLabel(sample)
  const returned = sample.returnedAt !== null
  return (
    <li className={`sample-tile${returned ? ' sample-tile--returned' : ''}`}>
      <Link className="sample-tile__link" to={borrowedPagePath(sample.id)} aria-label={`看或改：${label}`}>
        <SamplePhoto photoId={sample.photoId} title={label} />
      </Link>
      {sampleTitle(sample) && sample.photoId !== 0 && <span className="sample-tile__name">{sampleTitle(sample)}</span>}
      <span className="muted">{sample.caseName || '沒帶去哪一案'}</span>
      {!returned && sample.returnOn !== shelfDay && <span className={tones[returnState(sample.returnOn, today)]}>{returnText(sample.returnOn, today)}</span>}
      <button type="button" className={`button button--small ${returned ? 'button--quiet' : 'button--secondary'}`} aria-label={`${returned ? '復原' : '還了'}：${label}`} disabled={busy} onClick={() => onReturn(!returned)}>
        {returned ? '✓ 還了，復原' : '還了'}
      </button>
    </li>
  )
}

function ExtendPanel({ vendor, samples, today, busy, onExtend, onClose }: { vendor: string; samples: BorrowedSample[]; today: string; busy: boolean; onExtend: Props['onExtend']; onClose: () => void }) {
  const [day, setDay] = useState(addDays(today, 7))
  const valid = day > today
  return (
    <div className="sample-shelf__extend" role="group" aria-label={`晚點還 ${vendor}`}>
      <ReturnDayField label="改成哪天還" value={day} from={today} onChange={setDay} />
      {!valid && <p className="text-warning">請選今天以後的日期</p>}
      <div className="button-row">
        {valid && (
          <LineShareLink className="button button--line button--small" label={`LINE 問能不能延：${vendor}`} message={extendMessage(vendor, samples, day)}>
            LINE 問能不能延
          </LineShareLink>
        )}
        <button type="button" className="button button--primary button--small" disabled={busy || !valid} onClick={() => void onExtend(samples, day).then((saved) => saved && onClose())}>
          {valid ? `改成 ${formatDay(day)}` : '改日期'}
        </button>
        <button type="button" className="button button--quiet button--small" onClick={onClose}>
          取消
        </button>
      </div>
    </div>
  )
}

function VendorShelf({ group: { vendor, samples }, today, busy, onReturn, onExtend }: Props) {
  const [extending, setExtending] = useState(false)
  const open = samples.filter(({ returnedAt }) => returnedAt === null)
  if (open.length === 0) {
    return (
      <p className="notice notice--action" role="status">
        <span>
          ✓ {vendor} {samples.length} 件都還了
        </span>
        <button type="button" className="button button--quiet button--small" aria-label={`復原：${vendor}都還了`} disabled={busy} onClick={() => onReturn(samples, false)}>
          復原
        </button>
      </p>
    )
  }
  const day = open[0].returnOn
  const state = returnState(day, today)
  return (
    <section className={`sample-shelf sample-shelf--${state}`} aria-label={vendor}>
      <div className="sample-shelf__head">
        <h2>{vendor}</h2>
        <span className={tones[state]}>
          {open.length} 件・{returnText(day, today)}
        </span>
      </div>
      <ul className="sample-grid" aria-label={`${vendor}的樣品`}>
        {samples.map((sample) => (
          <SampleTile key={sample.id} sample={sample} today={today} shelfDay={day} busy={busy} onReturn={(returned) => onReturn([sample], returned)} />
        ))}
      </ul>
      {extending ? (
        <ExtendPanel vendor={vendor} samples={open} today={today} busy={busy} onExtend={onExtend} onClose={() => setExtending(false)} />
      ) : (
        <div className="button-row">
          <LineShareLink className={`button button--small ${state === 'later' ? 'button--secondary' : 'button--line'}`} label={`LINE 約時間還：${vendor}`} message={returnMessage(vendor, open)}>
            LINE 約時間還
          </LineShareLink>
          <button type="button" className="button button--secondary button--small" aria-label={`晚點還：${vendor}`} onClick={() => setExtending(true)}>
            晚點還
          </button>
          {open.length > 1 && (
            <button type="button" className="button button--secondary button--small" aria-label={`全部還了：${vendor}`} disabled={busy} onClick={() => onReturn(open, true)}>
              全部還了
            </button>
          )}
        </div>
      )}
    </section>
  )
}

export default VendorShelf
