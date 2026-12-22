import { useState } from 'react'
import { errorMessage, outletsApi } from '../api/client.ts'
import type { Outlet, OutletInput, OutletSource } from '../api/types.ts'
import { notListed, outletSpecText, requestedKind } from '../lib/outlets.ts'
import ErrorText from './ErrorText.tsx'
import ListImport from './ListImport.tsx'
import OutletSpec from './OutletSpec.tsx'

type Props = { caseId: number; outlets: Outlet[]; onAdd: (outlets: OutletInput[]) => Promise<boolean> }

function OutletCopy({ caseId, outlets, onAdd }: Props) {
  const [sources, setSources] = useState<OutletSource[] | null>(null)
  const [picked, setPicked] = useState<{ source: OutletSource; outlets: OutletInput[] } | null>(null)
  const [error, setError] = useState('')

  async function attempt(work: () => Promise<void>) {
    try {
      await work()
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  function close() {
    setSources(null)
    setPicked(null)
  }

  async function open(source: OutletSource) {
    const found = await outletsApi.list(source.caseId)
    setPicked({ source, outlets: found.outlets.filter(({ kind }) => kind !== requestedKind).map(({ space, kind, quantity, heightCm, purpose, note }) => ({ space, kind, quantity, heightCm, purpose, note })) })
  }

  if (picked) {
    const suggestions = notListed(outlets, picked.outlets)
    return suggestions.length > 0 ? (
      <ListImport
        name={`從「${picked.source.name}」帶入`}
        hint={`「${picked.source.name}」的開關插座。備註也會一起帶入，業主看得到，請先看過；不要的取消勾選。`}
        suggestions={suggestions}
        keyOf={(outlet) => `${outlet.space}-${outletSpecText(outlet)}`}
        line={(outlet) => (
          <>
            <OutletSpec outlet={outlet} />
            {outlet.note && `（備註：${outlet.note}）`}
          </>
        )}
        onAdd={onAdd}
        onClose={close}
      />
    ) : (
      <div className="notice notice--action">
        <span>「{picked.source.name}」的項目這裡都有了</span>
        <button type="button" className="button button--secondary button--small" onClick={close}>
          關閉
        </button>
      </div>
    )
  }
  if (!sources) {
    return (
      <>
        <ErrorText message={error} />
        <button type="button" className="button button--secondary" onClick={() => void attempt(async () => setSources(await outletsApi.sources(caseId)))}>
          從過去案件帶入
        </button>
      </>
    )
  }
  return (
    <section className="card stack" aria-label="從過去案件帶入">
      <ErrorText message={error} />
      {sources.length === 0 ? (
        <p className="muted">其他案件還沒有開關插座表。</p>
      ) : (
        <ul className="group">
          {sources.map((source) => (
            <li key={source.caseId}>
              <button type="button" className="group__link" onClick={() => void attempt(() => open(source))}>
                <span className="group__main">
                  <span className="group__title">{source.name}</span>
                  <span className="muted">{source.count} 項</span>
                </span>
                <span className="chevron" aria-hidden="true">
                  ›
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <button type="button" className="button button--secondary" onClick={close}>
        取消
      </button>
    </section>
  )
}

export default OutletCopy
