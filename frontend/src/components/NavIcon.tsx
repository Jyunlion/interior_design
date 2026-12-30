import '../styles/nav-icon.css'

export type Shape = { body: string; line?: string; detail?: string }

const shapes = {
  cases: { body: 'M4 10.8 12 4l8 6.8V20H4z', detail: 'M9.8 20v-5.6h4.4V20' },
  money: { body: 'M2.8 6h18.4v12H2.8z', detail: 'M12 14.6a2.6 2.6 0 1 0 0-5.2 2.6 2.6 0 0 0 0 5.2zM6.2 12h.1M17.7 12h.1' },
  catalog: { body: 'M3.8 3.5h6.4v13.8a3.2 3.2 0 0 1-6.4 0z', line: 'M10.2 8.3l3.7-3.7 4.5 4.5-8.8 8.8M15.2 14.2h5.3v6.3H7', detail: 'M3.8 8h6.4M7 16.8v.1' },
  search: { body: 'M10.5 17.2a6.7 6.7 0 1 0 0-13.4 6.7 6.7 0 0 0 0 13.4z', line: 'M15.4 15.4l5 5', detail: 'M7.6 10.5a2.9 2.9 0 0 1 2.9-2.9' },
  schedule: { body: 'M3.8 5.5h16.4v14.7H3.8z', line: 'M8 3v2.5M16 3v2.5', detail: 'M3.8 10h16.4M8 14h.1M12 14h.1M16 14h.1' },
  materials: {
    body: 'M4.8 17H2.5V6.2h11.3V17H9.2M15.3 17h-1.5V9.8h4l3.7 3.9V17h-1.8M7 19.2a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4zM17.5 19.2a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4z',
    detail: 'M7 17h.1M17.5 17h.1',
  },
  intakes: { body: 'M3.5 4.5h17v12h-9l-4.3 4v-4H3.5z', detail: 'M8 8.8h8M8 12.3h5' },
  designs: { body: 'M4 3.8 20.2 20H4z', detail: 'M7.8 12.6v3.6h3.6z' },
  crews: { body: 'M4.6 15.5v-1.6a7.4 7.4 0 0 1 14.8 0v1.6zM2.8 15.5h18.4v3.6H2.8z', detail: 'M9.6 7.5v4M14.4 7.5v4' },
  studio: { body: 'M5 3.8h14l2.2 6H2.8zM4.5 9.8h15v10.4h-15z', detail: 'M9.6 20.2v-6h4.8v6' },
} satisfies Record<string, Shape>

export type NavShape = keyof typeof shapes

export function OutlineIcon({ body, line, detail }: Shape) {
  return (
    <svg className="nav-icon" viewBox="0 0 24 24" aria-hidden="true">
      {line && <path d={line} />}
      <path className="nav-icon__body" d={body} />
      {detail && <path className="nav-icon__detail" d={detail} />}
    </svg>
  )
}

function NavIcon({ shape }: { shape: NavShape }) {
  return <OutlineIcon {...shapes[shape]} />
}

export default NavIcon
