const titledName = /(師傅|師|行|公司|企業社|工作室|工程|實業|社|廠|店|館|中心)$/
const plainName = /^[\p{Script=Han}A-Za-z0-9]+$/u

export function crewGreeting(name: string, fallback = '您好'): string {
  const trimmed = name.trim()
  if (!plainName.test(trimmed)) {
    return fallback
  }
  return titledName.test(trimmed) ? `${trimmed}您好` : `${trimmed}師傅您好`
}
