import { type ReactNode, useState } from 'react'
import { errorMessage } from '../api/client.ts'
import type { ListSource } from '../api/types.ts'
import ErrorText from './ErrorText.tsx'
import ListImport from './ListImport.tsx'

type Props<I> = {
  name: string
  unit: string
  sources: () => Promise<ListSource[]>
  itemsOf: (caseId: number) => Promise<I[]>
  notListed: (items: I[]) => I[]
  keyOf: (item: I) => string
  line: (item: I) => ReactNode
  onAdd: (items: I[]) => Promise<boolean>
}

function ListCopy<I extends { space: string; note: string }>({ name, unit, sources: findSources, itemsOf, notListed, keyOf, line, onAdd }: Props<I>) {
  const [sources, setSources] = useState<ListSource[] | null>(null)
  const [picked, setPicked] = useState<{ source: ListSource; items: I[] } | null>(null)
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

  async function open(source: ListSource) {
    setPicked({ source, items: await itemsOf(source.caseId) })
  }

  if (picked) {
    const suggestions = notListed(picked.items)
    return suggestions.length > 0 ? (
      <ListImport
        name={`從「${picked.source.name}」帶入`}
        hint={`「${picked.source.name}」的${name}。備註也會一起帶入，業主看得到，請先看過；不要的取消勾選。`}
        suggestions={suggestions}
        keyOf={keyOf}
        line={(item) => (
          <>
            {line(item)}
            {item.note && `（備註：${item.note}）`}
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
        <button type="button" className="button button--secondary" onClick={() => void attempt(async () => setSources(await findSources()))}>
          從過去案件帶入
        </button>
      </>
    )
  }
  return (
    <section className="card stack" aria-label="從過去案件帶入">
      <ErrorText message={error} />
      {sources.length === 0 ? (
        <p className="muted">其他案件還沒有{name}表。</p>
      ) : (
        <ul className="group">
          {sources.map((source) => (
            <li key={source.caseId}>
              <button type="button" className="group__link" onClick={() => void attempt(() => open(source))}>
                <span className="group__main">
                  <span className="group__title">{source.name}</span>
                  <span className="muted">{source.count} {unit}</span>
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

export default ListCopy
