import { photoOnlySummary } from '../../lib/quickLog.ts'
import { addTradeLine } from '../../lib/schedule.ts'
import { appendPhrase } from '../../lib/phrases.ts'
import PhrasePicker from '../PhrasePicker.tsx'

type Props = {
  summary: string
  trades: string[]
  photos: number
  placeholder?: string
  onChange: (change: (summary: string) => string) => void
}

function LogWords({ summary, trades, photos, placeholder, onChange }: Props) {
  return (
    <>
      <label className="field">
        <span>今日施工內容</span>
        <textarea
          className="input log-words"
          rows={2}
          value={summary}
          placeholder={placeholder ?? (photos > 0 ? `可不填，會存成「${photoOnlySummary}」` : '例：廚房配管完成，明天封板')}
          onChange={(event) => onChange(() => event.target.value)}
        />
      </label>
      <PhrasePicker preferredTrades={trades} onPick={(phrase) => onChange((current) => appendPhrase(current, phrase))} onTrade={(trade) => onChange((current) => addTradeLine(current, trade))} />
    </>
  )
}

export default LogWords
