import { OutlineIcon, type Shape } from '../NavIcon.tsx'

const shapes = {
  brand: { body: 'M3.5 11.6V3.8h7.8l9.2 9.2-7.8 7.8z', detail: 'M7.6 7.9h.1' },
  contact: { body: 'M4.2 4h4.4l1.8 4.8-2.3 1.7a12 12 0 0 0 5.4 5.4l1.7-2.3 4.8 1.8v4.4c-8.6.8-16.6-7.2-15.8-15.8z' },
  bank: { body: 'M3 9.4 12 4l9 5.4z', line: 'M5.8 9.4v7.8M10 9.4v7.8M14 9.4v7.8M18.2 9.4v7.8M3 20h18M4.4 17.2h15.2' },
  wording: { body: 'M3.5 4.5h17v12h-9l-4.3 4v-4H3.5z', detail: 'M8 10.5h.1M12 10.5h.1M16 10.5h.1' },
  quote: { body: 'M5 3.5h14v17H5z', detail: 'M8.4 8h7.2M8.4 12h7.2M12.6 16h3' },
  costs: { body: 'M3.2 7.5h17.6v12H3.2z', line: 'M3.2 7.5 16.5 4v3.5', detail: 'M16.4 13.5h.1' },
  takeOverChecks: { body: 'M2.5 12S6 5.8 12 5.8 21.5 12 21.5 12 18 18.2 12 18.2 2.5 12 2.5 12z', detail: 'M12 14.8a2.8 2.8 0 1 0 0-5.6 2.8 2.8 0 0 0 0 5.6z' },
  workStandards: { body: 'M2.6 15.2 15.2 2.6l6.2 6.2L8.8 21.4z', detail: 'M6.6 11.2l2 2M9.8 8l2.8 2.8M13 4.8l2 2' },
  photoLists: { body: 'M3.5 7.5h3.8l1.8-3h5.8l1.8 3h3.8v12h-17z', detail: 'M12 16.7a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z' },
  leaveChecks: { body: 'M4.5 3.5h9v17h-9z', line: 'M16 12h5.5M18.8 9.2l2.7 2.8-2.7 2.8', detail: 'M10.6 12h.1' },
  careGuides: { body: 'M12 3.2l7.5 2.6v5.6c0 4.4-3 7.8-7.5 9.4-4.5-1.6-7.5-5-7.5-9.4V5.8z', detail: 'M8.6 11.8l2.5 2.5 4.4-4.6' },
  todoTemplates: { body: 'M3.8 4h5v5h-5zM3.8 15h5v5h-5z', line: 'M12.5 6.5h8M12.5 17.5h8' },
  stopNotices: { body: 'M8.2 3.2h7.6l5 5v7.6l-5 5H8.2l-5-5V8.2z', detail: 'M8 12h8' },
  daysAway: { body: 'M3.2 8h17.6v11.5H3.2z', line: 'M8.8 8V4.5h6.4V8', detail: 'M8.2 8v11.5M15.8 8v11.5' },
  calendar: { body: 'M3.8 5.5h16.4v14.7H3.8z', line: 'M8 3v2.5M16 3v2.5', detail: 'M3.8 10h16.4M8.8 15l2.3 2.2 4.2-4.2' },
  backup: { body: 'M3.5 14.5h4.4l1.4 2.4h5.4l1.4-2.4h4.4v5.8h-17z', line: 'M12 3.5v8.4M8.6 8.8 12 12l3.4-3.2' },
  devices: { body: 'M6.8 2.8h10.4v18.4H6.8z', detail: 'M10.6 18h2.8' },
  problemReports: { body: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', detail: 'M9.4 9.4a2.7 2.7 0 1 1 3.9 2.4c-.9.5-1.3 1-1.3 1.9M12 16.8h.1' },
} satisfies Record<string, Shape>

export type StudioShape = keyof typeof shapes

function StudioIcon({ shape }: { shape: StudioShape }) {
  return <OutlineIcon {...shapes[shape]} />
}

export default StudioIcon
