export const inspirationsPath = '/catalog/inspiration'
export const newInspirationsPath = `${inspirationsPath}/new`

export function inspirationPath(id: number): string {
  return `${inspirationsPath}?photo=${id}`
}
