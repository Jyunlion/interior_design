import '../../styles/crew-icon.css'

const shapes = {
  outlets: 'M7 4h10a2.5 2.5 0 0 1 2.5 2.5v11A2.5 2.5 0 0 1 17 20H7a2.5 2.5 0 0 1-2.5-2.5v-11A2.5 2.5 0 0 1 7 4zM9.3 8.2v3.8M14.7 8.2v3.8M12 16.8a1.2 1.2 0 1 0 0-2.4 1.2 1.2 0 0 0 0 2.4z',
  lights: 'M9 17.3h6M10 20.5h4M9 17.3c0-1.5-.3-2.3-1.2-3.4a5.8 5.8 0 1 1 8.4 0c-.9 1.1-1.2 1.9-1.2 3.4M12 17.3v-4.6l-1.8-1.9M12 12.7l1.8-1.9',
  doors: 'M6 20.5v-17h12v17M3 20.5h18M14.6 12v1.4',
  aircons: 'M3 4.5h18v8H3zM6.5 9.6h11M7.2 15.5c0 2-1.4 2-1.4 4M12 15.5v4M16.8 15.5c0 2 1.4 2 1.4 4',
  cabinets: 'M4.5 3.5h15v15h-15zM12 3.5v15M9.6 10v2.4M14.4 10v2.4M6.8 18.5v2M17.2 18.5v2',
  punch: 'M12 4 2.5 20h19zM12 10v4.5M12 17.2v.3',
  selections: 'M3.8 3.5h6.4v13.8a3.2 3.2 0 0 1-6.4 0zM10.2 8.3l3.7-3.7 4.5 4.5-8.8 8.8M15.2 14.2h5.3v6.3H7M3.8 8h6.4M7 16.8v.1',
  work: 'M4 4.8h10.5c3 0 5 1.6 6 4.2H15v1.7H4zM7.6 10.7v9.8h3.8v-9.8',
  materials: 'M12 3 3.5 7.2v9.6L12 21l8.5-4.2V7.2zM3.5 7.2l8.5 4.3 8.5-4.3M12 11.5V21M7.8 5.1l8.4 4.3',
  claims: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 6.4v11.2M14.9 9c-.5-.9-1.5-1.4-2.9-1.4-1.7 0-2.9.8-2.9 2.1 0 3 5.9 1.5 5.9 4.6 0 1.3-1.3 2.1-3 2.1-1.4 0-2.5-.5-3.1-1.5',
  requests: 'M4.8 17H2.5V6.2h11.3V17H9.2M15.3 17h-1.5V9.8h4l3.7 3.9V17h-1.8M7 19.2a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4zM17.5 19.2a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4z',
  drawings: 'M3.5 4h17v16h-17zM3.5 11.5h5.8M13 4v4.5M13 12.5V20M13 14.8h7.5',
  neighbors: 'M4 3.8v16.4h16.5M7.6 7.5h5M10.4 11.8h5.4M13.8 16.1h5.4',
  photos: 'M4 8h3l2-3h6l2 3h3v11H4zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z',
  rules: 'M3.5 4h17v11h-17zM12 15v5.5M8 20.5h8M7.2 7.8h9.6M7.2 11.2h6',
  standards: 'M3 8h18v8H3zM7 8v3.5M11 8v5M15 8v3.5M19 8v5',
  labor: 'M4.6 15.5v-1.6a7.4 7.4 0 0 1 14.8 0v1.6zM2.8 15.5h18.4v3.6H2.8zM9.6 7.5v4M14.4 7.5v4',
  look: 'M2.5 12S6 5.8 12 5.8 21.5 12 21.5 12 18 18.2 12 18.2 2.5 12 2.5 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  leave: 'M12.5 4H4.8v16h7.7M9.5 12h11M16.8 8.3l3.7 3.7-3.7 3.7',
  issues: 'M3.5 4.5h17v12h-9l-4.3 4v-4H3.5zM12 7.8v3.4M12 13.4v.1',
  report: 'M5 5h14v16H5zM9 3h6v4H9zM8.8 14l2.3 2.3 4.3-4.8',
  order: 'M6 3h12v18H6zM9 8h6M9 12h6M9 16h3',
  change: 'M5 3.5h9.5L19 8v12.5H5zM14.5 3.5V8H19M9 10v4M7 12h4M12.5 17h4',
  receipt: 'M5.5 3.5h13v17l-2.2-1.6-2.1 1.6-2.2-1.6-2.2 1.6-2.1-1.6-2.2 1.6zM9 8.5h6M9 12.5h6',
  schedule: 'M3.8 5.5h16.4v14.7H3.8zM8 3v4M16 3v4M3.8 10h16.4M7.5 13.5h5M11.5 16.8h5',
  designFee: 'M4 20l1-4.5L16.2 4.3l3.5 3.5L8.5 19zM14 6.5l3.5 3.5M13 20h7',
  meeting: 'M3.5 4.5h12v8.5H8.3l-2.8 2.7V13h-2zM18 9h2.5v8h-2v2.7L15.7 17H10v-1.5',
} as const

export type CrewShape = keyof typeof shapes

function CrewIcon({ shape }: { shape: CrewShape }) {
  return (
    <span className="crew-icon">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={shapes[shape]} />
      </svg>
    </span>
  )
}

export default CrewIcon
