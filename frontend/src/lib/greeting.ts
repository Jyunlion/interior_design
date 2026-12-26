const titledName = /(師傅|師|行|公司|企業社|工作室|工程|實業|社|廠|店|館|中心)$/
const plainName = /^[\p{Script=Han}A-Za-z0-9]+$/u

export function titledCrew(name: string, title: string): string {
  const trimmed = name.trim()
  if (!plainName.test(trimmed)) {
    return ''
  }
  return titledName.test(trimmed) || trimmed.endsWith(title) ? trimmed : `${trimmed}${title}`
}

export function crewGreeting(name: string, fallback = '您好'): string {
  const called = titledCrew(name, '師傅')
  return called ? `${called}您好` : fallback
}
