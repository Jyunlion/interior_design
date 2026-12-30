import { tidied, type NoticeText } from '../../lib/neighborNotice.ts'
import { useKeepTyping } from '../../lib/unsavedEdits.ts'

const maxWords = 30

type Props = { text: NoticeText; saved: NoticeText; places: string[]; parts?: (keyof NoticeText)[]; onType: (text: NoticeText) => void; onSave: () => Promise<boolean> }

function NoticeWords({ text, saved, places, parts = ['place', 'contactName', 'contactPhone'], onType, onSave }: Props) {
  const { form } = useKeepTyping<HTMLElement>({ value: tidied(text), saved, what: '公告上的地點和聯絡人', save: onSave })
  const field = (name: keyof NoticeText) => ({
    className: 'input',
    value: text[name],
    maxLength: maxWords,
    onChange: (event: { target: { value: string } }) => onType({ ...text, [name]: event.target.value }),
  })

  return (
    <section ref={form} className="wall-options__part">
      {parts.includes('place') && (
        <label className="field">
          <span>公告上的地點</span>
          <input {...field('place')} placeholder="例：5 樓、A 棟 5 樓" />
        </label>
      )}
      {parts.includes('place') && places.length > 0 && (
        <div className="chip-row" role="group" aria-label="地點寫多細">
          {places.map((place) => (
            <button key={place} type="button" className={`chip-link${place === text.place ? ' chip-link--active' : ''}`} aria-pressed={place === text.place} onClick={() => onType({ ...text, place })}>
              {place}
            </button>
          ))}
        </div>
      )}
      {parts.includes('contactPhone') && (
        <>
          <label className="field">
            <span>聯絡人</span>
            <input {...field('contactName')} />
          </label>
          <label className="field">
            <span>聯絡電話</span>
            <input {...field('contactPhone')} type="tel" />
          </label>
        </>
      )}
    </section>
  )
}

export default NoticeWords
