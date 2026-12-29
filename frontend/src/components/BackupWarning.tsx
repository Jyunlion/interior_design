import { Link } from 'react-router'

function BackupWarning({ text }: { text: string }) {
  return (
    <div className="notice notice--warning notice--action" role="status">
      <span>{text}</span>
      <Link className="button button--secondary button--small" to="/studio/backup">
        看備份
      </Link>
    </div>
  )
}

export default BackupWarning
