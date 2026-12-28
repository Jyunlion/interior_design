import { photoOnlySummary } from '../../lib/quickLog.ts'
import { addTradeLine } from '../../lib/schedule.ts'
import { appendPhrase } from '../../lib/phrases.ts'
import PhrasePicker from '../PhrasePicker.tsx'
import { formatDay } from '../../lib/dateText.ts'

type Props = {
  day: string
  today: string
  summary: string
  trades: string[]
  photos: number
  placeholder?: string
  onChange: (change: (summary: string) => string) => void
}

function LogWords({ day, today, summary, trades, photos, placeholder, onChange }: Props) {
  return (
    <>
      <label className="field">
        <span>{day === today || !day ? '今日' : formatDay(day)}施工內容</span>
        <textarea
          className="input log-words"
          rows={2}
          value={summary}
          placeholder={placeholder ?? (photos > 0 ? `可不填，會存成「${photoOnlySummary}」` : '例：廚房配管完成，隔天封板')}
          onChange={(event) => onChange(() => event.target.value)}
        />
      </label>
      <PhrasePicker preferredTrades={trades} onPick={(phrase) => onChange((current) => appendPhrase(current, phrase))} onTrade={(trade) => onChange((current) => addTradeLine(current, trade))} />
    </>
  )
}

export default LogWords
