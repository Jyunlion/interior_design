import type { CrewLink } from '../../lib/useCrewLink.ts'
import ErrorText from '../ErrorText.tsx'
import ShareActions from '../ShareActions.tsx'

type Props = { link: CrewLink; token: string; title: string; message: string; makeLabel: string; renewWarning: string }

function CrewLinkPanel({ link, token, title, message, makeLabel, renewWarning }: Props) {
  if (!token) {
    return (
      <>
        <ErrorText message={link.error} />
        <button type="button" className="button button--primary" disabled={link.busy} onClick={link.create}>
          {makeLabel}
        </button>
      </>
    )
  }
  return (
    <>
      <ErrorText message={link.error} />
      <ShareActions reveal={link.created} token={token} tracked={false} title={title} message={message} previewLabel="預覽師傅畫面" onRevoke={link.revoke} />
      {link.confirmingRenew ? (
        <div className="notice notice--warning stack">
          <p>{renewWarning}</p>
          <div className="button-row">
            <button type="button" className="button button--secondary button--small" onClick={() => link.setConfirmingRenew(false)}>
              取消
            </button>
            <button type="button" className="button button--primary button--small" disabled={link.busy} onClick={link.renew}>
              確定重新產生
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className="button button--quiet button--small" onClick={() => link.setConfirmingRenew(true)}>
          重新產生連結
        </button>
      )}
    </>
  )
}

export default CrewLinkPanel
