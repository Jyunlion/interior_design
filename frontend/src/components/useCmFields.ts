import { type ChangeEvent, type InvalidEvent, useState } from 'react'
import { readSize, type SizeRule } from '../lib/sizeCheck.ts'
import { useSizeQuestions } from './useSizeQuestions.ts'

export type CmField<K extends string> = { key: K; rule: SizeRule; value: number | null; onChange: (cm: number | null) => void }

export function useCmFields<K extends string>(fields: CmField<K>[]) {
  const [typed, setTyped] = useState<Partial<Record<K, string>>>({})
  const textOf = ({ key, rule, value }: CmField<K>) => {
    const text = typed[key]
    return text !== undefined && readSize(text, rule).cm === value ? text : String(value ?? '')
  }
  const { questions, doubtOf, accept, leave, fieldRef, settled } = useSizeQuestions(
    fields.map((field) => ({ key: field.key, label: field.rule.label, typed: textOf(field), reading: readSize(textOf(field), field.rule) })),
    Object.fromEntries(fields.map((field) => [field.key, textOf(field)])) as Partial<Record<K, string>>,
  )

  function change(key: K, text: string) {
    const field = fields.find((one) => one.key === key)
    setTyped((current) => ({ ...current, [key]: text }))
    field?.onChange(readSize(text, field.rule).cm)
  }

  return {
    doubtOf,
    settled,
    inputProps: (key: K) => ({
      ref: (input: HTMLInputElement | null) => {
        fieldRef(key)(input)
        input?.setCustomValidity(doubtOf(key))
      },
      inputMode: 'decimal' as const,
      autoComplete: 'off',
      maxLength: 12,
      value: fields.filter((field) => field.key === key).map(textOf)[0],
      'aria-invalid': questions.some((question) => question.key === key) || undefined,
      onChange: (event: ChangeEvent<HTMLInputElement>) => change(key, event.target.value),
      onBlur: () => leave(key),
      onInvalid: (event: InvalidEvent<HTMLInputElement>) => {
        event.preventDefault()
        settled()
      },
    }),
    questions: { questions, onAccept: accept, onFix: (key: K, cm: number) => change(key, String(cm)) },
  }
}
