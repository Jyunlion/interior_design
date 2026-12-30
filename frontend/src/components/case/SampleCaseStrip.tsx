import { useState } from 'react'
import { useNavigate } from 'react-router'
import { sampleCaseApi } from '../../api/sampleCase.ts'
import { load, store } from '../../lib/deviceStore.ts'
import { leaveQuietly } from '../../lib/leaving.ts'
import { shareUrl } from '../../lib/share.ts'
import { useLoaded } from '../../lib/useLoaded.ts'
import { useRowMenu } from '../useRowMenu.tsx'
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

const stopKeys: string[] = [...tabStops.map(({ tab }) => tab), ...pageStops.map(({ link }) => link)]

const seenKey = 'sampleStopsSeen'

function SampleCaseStrip({ shownTab, onShowTab }: { shownTab: string; onShowTab: (tab: string) => void }) {
  const [seen, setSeen] = useState(() => load<string[]>(seenKey, Array.isArray) ?? [])
  const next = stopKeys.find((key) => !seen.includes(key))
  const links = useLoaded('sample-links', sampleCaseApi.links)
  const navigate = useNavigate()

  async function remove() {
    await sampleCaseApi.remove()
    leaveQuietly(() => navigate('/', { replace: true }))
  }

  const { menu, confirm } = useRowMenu({ subject: '範例案件', bare: true, remove: { label: '範例案件', action: '刪除範例', onDelete: remove } })

  function visit(key: string) {
    const stops = [...new Set([...seen, key])]
    setSeen(stops)
    store(seenKey, stops)
  }

  const stopClass = (key: string) => `sample-case__stop${seen.includes(key) ? ' sample-case__stop--seen' : ''}${key === next ? ' sample-case__stop--next' : ''}`

  if (confirm) {
    return confirm
  }

  return (
    <section className={`sample-case${seen.length > 0 ? ' sample-case--started' : ''}`} aria-label="範例案件">
      <div className="sample-case__head">
        <p>內容都是虛構的，可以先看：</p>
        {menu}
      </div>
      <ol className="sample-case__walk">
        {tabStops.map(({ label, tab }) => (
          <li key={tab}>
            <button type="button" className={stopClass(tab)} aria-current={shownTab === tab || undefined} onClick={() => {
                visit(tab)
                onShowTab(tab)
              }}>
              <span className="sample-case__label">{label}</span>
            </button>
          </li>
        ))}
        {pageStops.map(({ label, link }) => {
          const token = links.value?.[link]
          return (
            <li key={link}>
              <a className={stopClass(link)} href={token && shareUrl(token)} target="_blank" rel="noreferrer" onClick={() => visit(link)}>
                <span className="sample-case__label">{label}</span>
              </a>
            </li>
          )
        })}
      </ol>
    </section>
  )
}

export default SampleCaseStrip
