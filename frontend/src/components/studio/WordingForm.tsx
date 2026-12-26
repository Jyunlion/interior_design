import { type FormEvent, useId, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import type { MessageStyle, MessageVoice, Studio } from '../../api/types.ts'
import { leaveQuietly } from '../../lib/leaving.ts'
import { type ExampleKind, kindNames } from '../../lib/messageExamples.ts'
import { type Audience, isPlain, maxClosing, maxOpening, noStyle, styleProblems, trimmed, wordsProblem } from '../../lib/messageStyle.ts'
import { useKeepTyping } from '../../lib/unsavedEdits.ts'
import ActionBar from '../ActionBar.tsx'
import ErrorText from '../ErrorText.tsx'
import UndoNotice from '../UndoNotice.tsx'
import MessagePreview from './MessagePreview.tsx'
import '../../styles/wording.css'
import { studioApi } from '../../api/studio.ts'
import { errorMessage } from '../../api/request.ts'

const audiences: [Audience, string][] = [
  ['client', '給業主'],
  ['crew', '給師傅'],
]

type Choice = [value: string, label: string]

const hellosTo = (who: string): Choice[] => [['', `${who}您好`], ['你好', `${who}你好`], ['哈囉', `哈囉${who}`], ['嗨', `嗨${who}`]]
const titles: Choice[] = [['', '阿明師傅'], ['大哥', '阿明大哥'], ['老闆', '阿明老闆'], ['none', '阿明']]
const yous: Choice[] = [['', '麻煩您'], ['你', '麻煩你']]

const examples: Record<Audience, { opening: string; closing: string }> = {
  client: { opening: '例：最近好嗎？', closing: '例：有問題隨時問我\n木與光 小林' },
  crew: { opening: '例：辛苦了！', closing: '例：再麻煩了，謝謝！' },
}

function Choices({ title, choices, value, onChoose }: { title: string; choices: Choice[]; value: string; onChoose: (value: string) => void }) {
  const id = useId()
  return (
    <div className="field" role="group" aria-labelledby={id}>
      <span id={id}>{title}</span>
      <div className="chip-row">
        {choices.map(([choice, label]) => (
          <button key={label} type="button" className={`chip-link${choice === value ? ' chip-link--active' : ''}`} aria-pressed={choice === value} onClick={() => onChoose(choice)}>
            {label}
          </button>
        ))}
      </div>
    </div>
  )
}

type Words = { opening: string; closing: string }

function WordsFields({ words, example, onChange }: { words: Words; example: Words; onChange: (patch: Partial<Words>) => void }) {
  const id = useId()
  const openingProblem = wordsProblem(words.opening, maxOpening)
  const closingProblem = wordsProblem(words.closing, maxClosing)
  return (
    <>
      <label className="field">
        <span>開頭多說一句（選填）</span>
        <input className="input" value={words.opening} placeholder={example.opening} aria-invalid={Boolean(openingProblem)} aria-describedby={openingProblem ? `${id}-opening` : undefined} onChange={(event) => onChange({ opening: event.target.value })} />
        <ErrorText id={`${id}-opening`} message={openingProblem} />
      </label>
      <label className="field">
        <span>結尾或署名（選填）</span>
        <textarea className="input" rows={2} value={words.closing} placeholder={example.closing} aria-invalid={Boolean(closingProblem)} aria-describedby={closingProblem ? `${id}-closing` : undefined} onChange={(event) => onChange({ closing: event.target.value })} />
        <ErrorText id={`${id}-closing`} message={closingProblem} />
      </label>
    </>
  )
}

type Props = { studio: Studio; returnTo: string | null; onSaved: (studio: Studio) => void }

function WordingForm({ studio, returnTo, onSaved }: Props) {
  const stored = studio.messageStyle ?? noStyle
  const [search] = useSearchParams()
  const [style, setStyle] = useState(stored)
  const [audience, setAudience] = useState<Audience>(search.get('for') === 'crew' ? 'crew' : 'client')
  const [kind, setKind] = useState<ExampleKind>('general')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [dropped, setDropped] = useState<{ style: MessageStyle; times: number } | null>(null)
  const navigate = useNavigate()

  const voice = style[audience]
  const calledCrew = titles.find(([title]) => title === voice.title)?.[1] ?? titles[0][1]
  const own = kind === 'general' ? null : style.kinds[kind]

  function change(next: MessageStyle) {
    setStyle(next)
    setNotice('')
    setDropped(null)
  }

  function changeVoice(patch: Partial<MessageVoice>) {
    change({ ...style, [audience]: { ...voice, ...patch } })
  }

  function changeWords(patch: Partial<Words & { own: boolean }>) {
    if (kind === 'general') {
      changeVoice(patch)
    } else {
      change({ ...style, kinds: { ...style.kinds, [kind]: { ...style.kinds[kind], ...patch } } })
    }
  }

  async function keep(next: MessageStyle, done: string): Promise<boolean> {
    setBusy(true)
    setNotice('')
    try {
      const saved = await studioApi.updateStudio({ messageStyle: trimmed(next) })
      setStyle(saved.messageStyle ?? noStyle)
      onSaved(saved)
      setError('')
      setNotice(done)
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      return false
    } finally {
      setBusy(false)
    }
  }

  async function store(): Promise<boolean> {
    const [problem] = styleProblems(style)
    if (problem) {
      setError(`還有一句要改：${problem}`)
      return false
    }
    return keep(style, '已儲存，之後傳的訊息都用這個口氣。')
  }

  const { form } = useKeepTyping({ value: trimmed(style), saved: trimmed(stored), what: '訊息口氣', save: store })

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if ((await store()) && returnTo) {
      leaveQuietly(() => navigate(returnTo))
    }
  }

  async function backToDefault() {
    const before = style
    if (await keep(noStyle, '')) {
      setDropped((last) => ({ style: before, times: (last?.times ?? 0) + 1 }))
    }
  }

  async function bringBack() {
    if (dropped && (await keep(dropped.style, '已復原'))) {
      setDropped(null)
    }
  }

  return (
    <form ref={form} className="wording" onSubmit={handleSubmit}>
      <div className="segmented segmented--4" role="group" aria-label="傳給誰的訊息">
        {audiences.map(([value, label]) => (
          <button
            key={value}
            type="button"
            className={`segmented__option${audience === value ? ' segmented__option--active' : ''}`}
            aria-pressed={audience === value}
            onClick={() => {
              setAudience(value)
              setKind('general')
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="stack">
        {audience === 'crew' && <Choices title="怎麼叫師傅" choices={titles} value={voice.title} onChoose={(title) => changeVoice({ title })} />}
        <Choices title="打招呼" choices={hellosTo(audience === 'client' ? '王小姐' : calledCrew)} value={voice.hello} onChoose={(hello) => changeVoice({ hello })} />
        <Choices title="內文" choices={yous} value={voice.you} onChoose={(you) => changeVoice({ you })} />
        {audience === 'client' && (voice.hello || voice.you) && <p className="hint">提醒付款的訊息一律用「您好」和「您」，保持客氣。</p>}
      </div>
      <div className="stack">
        <h3 id="wording-kinds">開頭與結尾</h3>
        <div className="chip-row" role="group" aria-labelledby="wording-kinds">
          {kindNames[audience].map(([value, label]) => (
            <button key={value} type="button" className={`chip-link${kind === value ? ' chip-link--active' : ''}`} aria-pressed={kind === value} onClick={() => setKind(value)}>
              {label}
              {value !== 'general' && style.kinds[value].own && <span className="wording__own">自己寫</span>}
            </button>
          ))}
        </div>
      </div>
      <MessagePreview style={style} audience={audience} kind={kind} />
      <div className="stack">
        {own && (
          <label className="checkbox">
            <input type="checkbox" checked={own.own} onChange={(event) => changeWords(event.target.checked && !own.opening && !own.closing ? { own: true, opening: voice.opening, closing: voice.closing } : { own: event.target.checked })} />
            這種訊息另外寫，不用「一般」的
          </label>
        )}
        {(!own || own.own) && <WordsFields key={`${audience}-${kind}`} words={own ?? voice} example={examples[audience]} onChange={changeWords} />}
        {!isPlain(style) && (
          <button type="button" className="button button--quiet wording__reset" disabled={busy} onClick={() => void backToDefault()}>
            全部回到預設口氣
          </button>
        )}
        <UndoNotice reveal removal={{ removedLabel: dropped ? '我的口氣' : '', removals: dropped?.times ?? 0, undo: () => void bringBack(), done: '已回到預設，拿掉' }} />
      </div>
      <ErrorText message={error} reveal />
      <ActionBar status={notice}>
        <button className="button button--primary" type="submit" disabled={busy}>
          {returnTo ? '儲存並回到剛才的頁面' : '儲存'}
        </button>
      </ActionBar>
    </form>
  )
}

export default WordingForm
