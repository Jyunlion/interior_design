export const portfolioPath = '/catalog/portfolio'
export const newWorkPath = `${portfolioPath}/new`

export function workPath(id: number): string {
  return `${portfolioPath}/${id}`
}

export function newWorkOfCasePath(caseId: number): string {
  return `${newWorkPath}?case=${caseId}`
}
