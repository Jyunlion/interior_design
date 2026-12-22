import '../styles/crew-changes.css'

type Props = { text: string; who: string; busy?: boolean; onTell?: () => void }

function CrewNewsNotice({ text, who, busy = false, onTell }: Props) {
  return (
    <div className="notice notice--warning crew-news__line">
      <span className="crew-news__text">{text}</span>
      {onTell && (
        <button type="button" className="button button--line button--small" disabled={busy} aria-label={`LINE 告訴${who}改了什麼`} onClick={onTell}>
          LINE 告訴師傅
        </button>
      )}
    </div>
  )
}

export default CrewNewsNotice
