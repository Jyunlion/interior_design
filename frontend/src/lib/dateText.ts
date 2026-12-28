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

const weekdays = ['日', '一', '二', '三', '四', '五', '六']

export function formatDay(isoDate: string): string {
  const [year, month, day] = isoDate.split('-').map(Number)
  const weekday = weekdays[new Date(Date.UTC(year, month - 1, day)).getUTCDay()]
  return `${month}/${day}（${weekday}）`
}

export function formatDayRange(startsOn: string, endsOn: string): string {
  return startsOn === endsOn ? formatDay(startsOn) : `${formatDay(startsOn)}～${formatDay(endsOn)}`
}

export function addDays(isoDate: string, days: number): string {
  const [year, month, day] = isoDate.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10)
}

export function compareDue(a: string, b: string, today: string): number {
  const place = (day: string) => (day === today ? '' : day || '9999-12-31')
  return place(a).localeCompare(place(b))
}

export function namedDay(isoDate: string, today: string): string {
  if (isoDate === today) {
    return `今天 ${formatDay(isoDate)}`
  }
  return isoDate === addDays(today, 1) ? `明天 ${formatDay(isoDate)}` : formatDay(isoDate)
}
