import '../../styles/quick-icon.css'

const shapes = {
  camera: 'M4 8h3l2-3h6l2 3h3v11H4zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z',
  log: 'M6 3h12v18H6zM9 8h6M9 12h6M9 16h3',
  measure: 'M3 8h18v8H3zM7 8v3.5M11 8v5M15 8v3.5M19 8v5',
  expense: 'M5 3v18l3.5-2 3.5 2 3.5-2 3.5 2V3zM9 8h6M9 12h6',
  todo: 'M4 4h16v16H4zM8 12.5l3 3 5.5-6.5',
  punch: 'M12 4 2.5 20h19zM12 10v4.5M12 17.2v.3',
  change: 'M4 8h13M13.5 4 17.5 8l-4 4M20 16H7M10.5 12 6.5 16l4 4',
} as const

export type QuickShape = keyof typeof shapes

function QuickIcon({ shape }: { shape: QuickShape }) {
  return (
    <svg className="quick-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={shapes[shape]} />
    </svg>
  )
}

export default QuickIcon
