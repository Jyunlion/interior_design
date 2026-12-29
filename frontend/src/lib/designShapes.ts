export const designShapes = {
  'first-meeting': 'M3.5 4.5h17v12h-9l-4.3 4v-4H3.5zM9.8 8.9a2.2 2.2 0 1 1 3.2 2c-.7.4-1 .8-1 1.4M12 14.2v.1',
  meetings: 'M5.5 3.5h13v17h-13zM3.5 7.5h4M3.5 12h4M3.5 16.5h4M10.5 8.5h5M10.5 12h5M10.5 15.5h3',
  estimate: 'M5 3.5h14v17H5zM8 6.5h8v3.5H8zM8.5 13.5h.1M12 13.5h.1M15.5 13.5h.1M8.5 17h.1M12 17h.1M15.5 17h.1',
  agreement: 'M13 20.5H5v-17h9l4 4V11M14 3.5v4h4M8 9h2.5M8 12.5h5M13.5 17.5l5.8-5.8 1.9 1.9-5.8 5.8-2.6.7z',
  steps: 'M3.8 5.5h16.4v14.7H3.8zM8 3v4M16 3v4M3.8 10h16.4M8.5 15l2.4 2.4 4.6-4.6',
  needs: 'M4 5.5l1.5 1.5L8 4.5M4 12l1.5 1.5L8 11M4 18.5 5.5 20 8 17.5M11.5 6h8.5M11.5 12.5h8.5M11.5 19h8.5',
  measurements: 'M3 8h18v8H3zM7 8v3.5M11 8v5M15 8v3.5M19 8v5',
  proposals: 'M3.5 4.5h17v11h-17zM6 15.5l4-5 3 3.5 2-2.3 3 3.8M15.6 8.2h.1M12 15.5V18M7.5 21l4.5-3 4.5 3',
  spaces: 'M3.5 3.5h17v17h-17zM3.5 11.5h6.5M13.5 11.5h7M12 3.5v4.8M12 15v5.5',
  drawings: 'M4 3.8 20.2 20H4zM7.8 12.6v3.6h3.6z',
  selections: 'M3.8 3.5h6.4v13.8a3.2 3.2 0 0 1-6.4 0zM10.2 8.3l3.7-3.7 4.5 4.5-8.8 8.8M15.2 14.2h5.3v6.3H7M3.8 8h6.4M7 16.8v.1',
  surfaces: 'M4 4h13.5v5.5H4zM17.5 6.8h3v5.7h-8.7v3M10.2 15.5h3.2v5h-3.2z',
  furnishings: 'M6 11V7.5A2.5 2.5 0 0 1 8.5 5h7A2.5 2.5 0 0 1 18 7.5V11M3.5 11.5a2 2 0 0 1 4 0V14h9v-2.5a2 2 0 0 1 4 0V18h-17zM6 18v2M18 18v2',
  outlets: 'M4 4h16v16H4zM9.3 9.3v3M14.7 9.3v3M12 15v1.2',
  lights: 'M12 2.8v5M12 7.8a7.5 7.5 0 0 1 7.5 7.2h-15A7.5 7.5 0 0 1 12 7.8zM9.6 15a2.4 2.4 0 0 0 4.8 0M12 19.8v1.4',
  doors: 'M6 20.5v-17h12v17M3.5 20.5h17M14.8 12v.8',
  aircons: 'M3 5h18v8H3zM6 10h12M7.5 16c0 1.8-1.5 1.8-1.5 3.6M12 16v3.8M16.5 16c0 1.8 1.5 1.8 1.5 3.6',
  cabinets: 'M4 3.5h16v15H4zM12 3.5v15M4 9h16M10 12.8v2M14 12.8v2M6 18.5v2M18 18.5v2',
  final: 'M5 5h14v16H5zM9 3.2h6V7H9zM8.8 13.5l2.4 2.4 4.4-4.6',
} as const

export type DesignShape = keyof typeof designShapes
