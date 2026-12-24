const readableStart = /^[\p{Script=Han}A-Za-z0-9.\- ]+/u
const alreadyAHome = /[家宅]$/
const longestName = 20

export function suggestedHomeTitle(clientName: string): string {
  const name = clientName.trim().match(readableStart)?.[0].trim() ?? ''
  if (!name || name.length > longestName) {
    return ''
  }
  return alreadyAHome.test(name) ? name : `${name}的家`
}
