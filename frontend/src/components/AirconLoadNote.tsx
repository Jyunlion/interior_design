import { type AirconLoad, loadBasis } from '../lib/airconLoad.ts'
import '../styles/lights.css'

type Props = { load: AirconLoad; word: string; tone: 'enough' | 'dim'; text: string }

function AirconLoadNote({ load, word, tone, text }: Props) {
  return (
    <details className="light-verdict">
      <summary>
        <span className={`light-verdict__word light-verdict__word--${tone}`}>{word}</span>
        <span className="light-verdict__number">{text}</span>
        <span className="light-verdict__why">怎麼算的</span>
      </summary>
      <ul>
        {loadBasis(load).map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </details>
  )
}

export default AirconLoadNote
