import { useEffect, useRef } from 'react'
import { needsNetworkMessage } from '../lib/network.ts'
import { revealMessage } from '../lib/reveal.ts'

type Props = {
  message: string
  id?: string
  reveal?: boolean
}

function ErrorText({ message, id, reveal = false }: Props) {
  const element = useRef<HTMLParagraphElement>(null)

  useEffect(() => {
    if (reveal && message) {
      revealMessage(element.current)
    }
  }, [reveal, message])

  if (!message) {
    return null
  }
  return (
    <p ref={element} id={id} className={message === needsNetworkMessage ? 'muted' : 'error-text'} role="alert">
      {message}
    </p>
  )
}

export default ErrorText
