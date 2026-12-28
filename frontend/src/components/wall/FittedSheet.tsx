import { useLayoutEffect, useRef, type ReactNode } from 'react'

const steps = ['1.3', '1.2', '1.1', '1', '0.92', '0.84', '0.77', '0.7']
const whenLonger = '0.84'
const tallestRatio = 293 / 210

function fitOnePage(sheet: HTMLElement) {
  sheet.style.minHeight = '0'
  const fits = steps.find((step) => {
    sheet.style.setProperty('--fit', step)
    return sheet.offsetHeight <= sheet.offsetWidth * tallestRatio && sheet.scrollWidth <= sheet.clientWidth
  })
  sheet.style.setProperty('--fit', fits ?? whenLonger)
  sheet.style.minHeight = ''
  sheet.classList.toggle('wall-sheet--long', !fits)
}

function FittedSheet({ label, className = '', children }: { label: string; className?: string; children: ReactNode }) {
  const sheet = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    if (sheet.current) {
      fitOnePage(sheet.current)
    }
  })
  return (
    <article
      ref={sheet}
      className={`wall-sheet ${className}`.trim()}
      aria-label={label}
      onLoadCapture={() => {
        if (sheet.current) {
          fitOnePage(sheet.current)
        }
      }}
    >
      {children}
    </article>
  )
}

export default FittedSheet
