import type { Measurement } from '../api/types.ts'
import { formatShortDateTime } from '../lib/format.ts'
import type { LocalMeasurements } from '../lib/localDrafts.ts'
import { draftSpacesText, measurementDrafts } from '../lib/measurements.ts'

type Props = {
  saved: Measurement[]
  local: LocalMeasurements
  onUseLocal: () => void
  onUseSaved: () => void
}

function MeasurementConflict({ saved, local, onUseLocal, onUseSaved }: Props) {
  return (
    <section className="notice notice--warning stack" aria-label="選要用哪一份丈量">
      <p>
        <strong>這台裝置有還沒儲存的丈量，但之後已經有另一份存進系統。</strong>選一份繼續，兩份不會自動合併。
      </p>
      <p>
        這台裝置的（{formatShortDateTime(local.savedAt)}）：{draftSpacesText(local.drafts)}
      </p>
      <p>系統已存的：{draftSpacesText(measurementDrafts(saved))}</p>
      <p className="hint">選這台裝置的，按「儲存丈量」後才會取代系統那份；選系統已存的，這台裝置的會刪掉。</p>
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" onClick={onUseLocal}>
          用這台裝置的
        </button>
        <button type="button" className="button button--secondary" onClick={onUseSaved}>
          用系統已存的
        </button>
      </div>
    </section>
  )
}

export default MeasurementConflict
