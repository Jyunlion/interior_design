import { useEffect, useRef } from 'react'
import { randomKey } from './randomKey.ts'
import { useLatestCallback } from './useLatestCallback.ts'

export type SendOnce = <T>(send: (key: string) => Promise<T>) => Promise<T>

export function useSendOnce(showSent?: () => unknown): { sendOnce: SendOnce; closeForm: () => void } {
  const unsettledKey = useRef('')

  const sendOnce: SendOnce = async (send) => {
    unsettledKey.current ||= randomKey()
    const result = await send(unsettledKey.current)
    unsettledKey.current = ''
    return result
  }

  const closeForm = useLatestCallback(() => {
    if (unsettledKey.current) {
      unsettledKey.current = ''
      showSent?.()
    }
  })
  useEffect(() => () => closeForm(), [closeForm])

  return { sendOnce, closeForm }
}
