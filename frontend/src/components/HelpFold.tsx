import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'

const peekDelayMs = 120

function placeBeside(topic: HTMLElement, help: HTMLElement) {
  const { top, bottom, left } = topic.getBoundingClientRect()
  const { offsetHeight, offsetWidth } = help
  const floor = document.querySelector('.action-bar')?.getBoundingClientRect().top || window.innerHeight
  help.style.top = `${bottom + offsetHeight > floor ? top - offsetHeight : bottom}px`
  help.style.left = `${Math.min(left, window.innerWidth - offsetWidth - 16)}px`
}

type Look = 'closed' | 'peek' | 'open'

export default function HelpFold({ topic, children }: { topic: string; children: ReactNode }) {
  const [look, setLook] = useState<Look>('closed')
  const waiting = useRef<number | undefined>(undefined)

  const topicRef = useRef<HTMLElement>(null)
  const helpRef = useRef<HTMLParagraphElement>(null)

  useLayoutEffect(() => {
    if (look === 'peek' && topicRef.current && helpRef.current) {
      placeBeside(topicRef.current, helpRef.current)
    }
  }, [look])

  useEffect(() => () => window.clearTimeout(waiting.current), [])

  useEffect(() => {
    if (look !== 'peek') {
      return undefined
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.stopPropagation()
        setLook('closed')
      }
    }
    const close = () => setLook('closed')
    document.addEventListener('keydown', closeOnEscape, true)
    document.addEventListener('scroll', close, true)
    return () => {
      document.removeEventListener('keydown', closeOnEscape, true)
      document.removeEventListener('scroll', close, true)
    }
  }, [look])

  function enter({ pointerType }: PointerEvent) {
    if (pointerType === 'mouse') {
      waiting.current = window.setTimeout(() => setLook((current) => (current === 'closed' ? 'peek' : current)), peekDelayMs)
    }
  }

  function leave() {
    window.clearTimeout(waiting.current)
    setLook((current) => (current === 'peek' ? 'closed' : current))
  }

  return (
    <details
      className="help-fold no-print"
      open={look !== 'closed'}
      data-peek={look === 'peek' || undefined}
      onPointerLeave={leave}
      onToggle={({ currentTarget: { open } }) => setLook((current) => (open === (current !== 'closed') ? current : open ? 'open' : 'closed'))}
    >
      <summary
        ref={topicRef}
        onPointerEnter={enter}
        onClick={(event) => {
          event.preventDefault()
          window.clearTimeout(waiting.current)
          setLook(look === 'open' ? 'closed' : 'open')
        }}
      >
        {topic}
      </summary>
      <p ref={helpRef} className="hint">{children}</p>
    </details>
  )
}
