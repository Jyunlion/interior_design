import type { SizeQuestion } from './useSizeQuestions.ts'
import '../styles/item-sizes.css'

type Props<K extends string> = { questions: SizeQuestion<K>[]; onFix: (key: K, cm: number) => void; onAccept: (key: K) => void }

function SizeQuestions<K extends string>({ questions, onFix, onAccept }: Props<K>) {
  return questions.map(({ key, label, typed, reading: { doubt, suggestion, unusable } }) => (
    <div key={key} className="notice notice--warning size-question" role="alert">
      <p>
        {label}寫 {typed.trim()}：{doubt}
      </p>
      {(suggestion !== undefined || !unusable) && (
        <div className="size-question__actions">
          {suggestion !== undefined && (
            <button type="button" className="button button--primary button--small" onClick={() => onFix(key, suggestion)}>
              改成 {suggestion} 公分
            </button>
          )}
          {!unusable && (
            <button type="button" className="button button--secondary button--small" onClick={() => onAccept(key)}>
              沒錯，就是 {typed.trim()} 公分
            </button>
          )}
        </div>
      )}
    </div>
  ))
}

export default SizeQuestions
