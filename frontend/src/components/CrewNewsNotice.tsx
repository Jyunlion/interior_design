import '../styles/crew-changes.css'

type Props = { text: string; who: string; busy?: boolean; quiet?: boolean; onTell?: () => void; action?: { text: string; label: string } }

function CrewNewsNotice({ text, who, busy = false, quiet = false, onTell, action = { text: 'LINE 告訴師傅', label: `LINE 告訴師傅：${who}改了什麼` } }: Props) {
  return (
    <div className="notice notice--warning crew-news__line">
      <span className="crew-news__text">{text}</span>
      {onTell && (
        <button type="button" className={`button ${quiet ? 'button--secondary' : 'button--line'} button--small`} disabled={busy} aria-label={action.label} onClick={onTell}>
          {action.text}
        </button>
      )}
    </div>
  )
}

export default CrewNewsNotice
