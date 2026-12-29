import { type ReactNode, useEffect, useEffectEvent, useState } from 'react'
import type { ListSource } from '../api/types.ts'
import ErrorText from './ErrorText.tsx'
import ListImport from './ListImport.tsx'
import OpenedForm from './OpenedForm.tsx'
import SheetActionItem from './sheet/SheetActionItem.tsx'
import { errorMessage } from '../api/request.ts'

type Props<I> = {
  name: string
  unit: string
  sources: () => Promise<ListSource[]>
  itemsOf: (caseId: number) => Promise<I[]>
  notListed: (items: I[]) => I[]
  keyOf: (item: I) => string
  line: (item: I) => ReactNode
  onAdd: (items: I[]) => Promise<boolean>
  main?: boolean
}

const openLabel = '從過去案件帶入'

function ListCopy<I extends { space: string; note: string }>({ name, unit, sources: findSources, itemsOf, notListed, keyOf, line, onAdd, main }: Props<I>) {
  type Picked = { source: ListSource; items: I[] }
  const [sources, setSources] = useState<ListSource[] | null>(null)
  const [offered, setOffered] = useState(false)
  const [picked, setPicked] = useState<Picked | null>(null)
  const [error, setError] = useState('')

  const lookForSources = useEffectEvent(findSources)

  useEffect(() => {
    let active = true
    lookForSources()
      .then((found) => active && setOffered(found.length > 0))
      .catch(() => active && setOffered(true))
    return () => {
      active = false
    }
  }, [])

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

  function choice({ source, items }: Picked) {
    const suggestions = notListed(items)
    return suggestions.length > 0 ? (
      <ListImport
        name={`從「${source.name}」帶入`}
        hint={`「${source.name}」的${name}。備註也會一起帶入，業主看得到，請先看過；不要的取消勾選。`}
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
        <span>「{source.name}」的項目這裡都有了</span>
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
        {offered && <SheetActionItem label={openLabel} order={3} main={main} onSelect={() => void attempt(async () => setSources(await findSources()))} />}
      </>
    )
  }
  if (picked) {
    return <OpenedForm label={openLabel}>{choice(picked)}</OpenedForm>
  }
  return (
    <OpenedForm label={openLabel}>
      <section className="card stack" aria-label={openLabel}>
        <p className="group__title">{openLabel}</p>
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
    </OpenedForm>
  )
}

export default ListCopy
