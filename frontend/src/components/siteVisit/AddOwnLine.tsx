import { useState, type FormEvent } from 'react'
import { keepRecord } from '../../lib/keptRecord.ts'
import { useKeepTyping } from '../../lib/unsavedEdits.ts'
import { useSingleRun } from '../../lib/useSingleRun.ts'
import ErrorText from '../ErrorText.tsx'
import { errorMessage } from '../../api/request.ts'

const longest = 100

function AddOwnLine({ of, today }: { of: { id: number; name: string }; today: string }) {
  const [title, setTitle] = useState('')
  const [error, setError] = useState('')
  const { busy, run } = useSingleRun()

  async function add(): Promise<boolean> {
    const text = title.trim()
    if (text === '') {
      return false
    }
    let added = false
    await run(async () => {
      try {
        const record = await keepRecord('todo', of, { title: text, dueOn: today, forClient: false })
        await record.finish()
        setTitle('')
        setError('')
        added = true
      } catch (failure) {
        setError(errorMessage(failure))
      }
    })
    return added
  }

  const { form } = useKeepTyping({ value: title, saved: '', what: '這次要看的', save: add })

  function submit(event: FormEvent) {
    event.preventDefault()
    void add()
  }

  return (
    <form ref={form} className="visit-add" onSubmit={submit}>
      <input className="input" aria-label="自己加一件" placeholder="自己加一件" value={title} maxLength={longest} enterKeyHint="done" autoComplete="off" onChange={(event) => setTitle(event.target.value)} />
      <button type="submit" className="button button--secondary" disabled={busy || title.trim() === ''}>
        加
      </button>
      <ErrorText message={error} />
    </form>
  )
}

export default AddOwnLine
