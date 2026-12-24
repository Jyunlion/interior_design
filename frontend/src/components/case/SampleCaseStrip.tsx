import { useState } from 'react'
import { useNavigate } from 'react-router'
import { sampleCaseApi } from '../../api/sampleCase.ts'
import { leaveQuietly } from '../../lib/leaving.ts'
import { shareUrl } from '../../lib/share.ts'
import { useLoaded } from '../../lib/useLoaded.ts'
import DeleteConfirm from '../DeleteConfirm.tsx'
import '../../styles/sample-case.css'

const tabStops = [
  { label: '提案', tab: 'proposals' },
  { label: '報價', tab: 'quotes' },
  { label: '收款', tab: 'payments' },
]

const pageStops = [
  { label: '業主頁面', link: 'client' },
  { label: '師傅頁面', link: 'crew' },
] as const

function SampleCaseStrip({ shownTab, onShowTab }: { shownTab: string; onShowTab: (tab: string) => void }) {
  const [removing, setRemoving] = useState(false)
  const links = useLoaded('sample-links', sampleCaseApi.links)
  const navigate = useNavigate()

  async function remove() {
    await sampleCaseApi.remove()
    leaveQuietly(() => navigate('/', { replace: true }))
  }

  if (removing) {
    return <DeleteConfirm label="範例案件" onDelete={remove} onCancel={() => setRemoving(false)} />
  }

  return (
    <section className="sample-case" aria-label="範例案件">
      <div className="sample-case__head">
        <p>內容都是虛構的，可以先看：</p>
        <button type="button" className="button button--danger-text button--small" onClick={() => setRemoving(true)}>
          刪除範例
        </button>
      </div>
      <ol className="sample-case__walk">
        {tabStops.map(({ label, tab }) => (
          <li key={tab}>
            <button type="button" className="sample-case__stop" aria-current={shownTab === tab || undefined} onClick={() => onShowTab(tab)}>
              {label}
            </button>
          </li>
        ))}
        {pageStops.map(({ label, link }) => {
          const token = links.value?.[link]
          return (
            <li key={link}>
              <a className="sample-case__stop" href={token && shareUrl(token)} target="_blank" rel="noreferrer">
                {label}
              </a>
            </li>
          )
        })}
      </ol>
    </section>
  )
}

export default SampleCaseStrip
