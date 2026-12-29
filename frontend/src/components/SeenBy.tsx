import '../styles/seen-by.css'

export type Viewer = 'me' | 'client' | 'crew' | 'both'

const words: Record<Viewer, string> = { me: '只有你', client: '業主看得到', crew: '師傅看得到', both: '業主、師傅看得到' }

function SeenBy({ who }: { who: Viewer }) {
  return (
    <span className={`seen-by${who === 'me' ? ' seen-by--me' : ''}`}>
      <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
        {who === 'me' ? (
          <path d="M3.5 7.5h9v6h-9zM5.5 7.5V5a2.5 2.5 0 0 1 5 0v2.5" />
        ) : (
          <>
            <path d="M1.5 8C3 5 5.3 3.5 8 3.5S13 5 14.5 8C13 11 10.7 12.5 8 12.5S3 11 1.5 8z" />
            <circle cx="8" cy="8" r="2" />
          </>
        )}
      </svg>
      {words[who]}
    </span>
  )
}

export default SeenBy
