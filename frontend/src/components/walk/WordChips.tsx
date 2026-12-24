import { useState } from 'react'

type Props = { label: string; words: string[]; picked: string[]; typed: string; onPick: (words: string[]) => void; onType: (typed: string) => void }

const maxTyped = 60

function WordChips({ label, words, picked, typed, onPick, onType }: Props) {
  const [typing, setTyping] = useState(typed !== '')
  return (
    <>
      <div className="walk-words" role="group" aria-label={label}>
        {words.map((word) => {
          const chosen = picked.includes(word)
          return (
            <button key={word} type="button" className="walk-word" aria-pressed={chosen} onClick={() => onPick(chosen ? picked.filter((other) => other !== word) : [...picked, word])}>
              {word}
            </button>
          )
        })}
        <button type="button" className="walk-word walk-word--type" aria-expanded={typing} onClick={() => setTyping(true)}>
          打字
        </button>
      </div>
      {typing && <input autoFocus className="input" aria-label="用打字的" placeholder="例：衣櫃門片左下角" maxLength={maxTyped} value={typed} onChange={(event) => onType(event.target.value)} />}
    </>
  )
}

export default WordChips
