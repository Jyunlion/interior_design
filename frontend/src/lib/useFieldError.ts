import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { revealField } from './reveal.ts'

type Invalid<F extends string> = { field: F; message: string }

export function useFieldError<F extends string>() {
  const [invalid, setInvalid] = useState<Invalid<F> | null>(null)
  const elements = useRef<Partial<Record<F, HTMLElement | null>>>({})
  const prefix = useId()

  useEffect(() => {
    if (invalid) {
      revealField(elements.current[invalid.field])
    }
  }, [invalid])

  const fail = useCallback((field: F, message: string) => setInvalid({ field, message }), [])
  const clear = useCallback((field: F) => setInvalid((current) => (current?.field === field ? null : current)), [])
  const errorId = (field: F) => `${prefix}-${field}-error`

  return {
    fail,
    clear,
    message: (field: F) => (invalid?.field === field ? invalid.message : ''),
    errorId,
    control: (field: F) => ({
      ref: (element: HTMLElement | null) => {
        elements.current[field] = element
      },
      'aria-invalid': invalid?.field === field ? true : undefined,
      'aria-describedby': invalid?.field === field ? errorId(field) : undefined,
    }),
  }
}
