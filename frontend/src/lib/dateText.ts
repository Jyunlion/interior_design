export function monthDay(isoDate: string): string {
  return `${Number(isoDate.slice(5, 7))}/${Number(isoDate.slice(8, 10))}`
}

export function monthName(isoDate: string): string {
  return `${Number(isoDate.slice(5, 7))} 月`
}

export function fullDate(isoDate: string): string {
  return `${isoDate.slice(0, 4)}/${monthDay(isoDate)}`
}

export function slashDate(isoDate: string): string {
  return isoDate.replaceAll('-', '/')
}

export function taipeiDay(iso: string): string {
  return new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Asia/Taipei' })
}
