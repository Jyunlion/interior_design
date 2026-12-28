export const borrowedPath = '/catalog/materials/samples'
export const borrowedPagePath = (sample: number | 'new', caseId = 0) => `${borrowedPath}?item=${sample}${caseId ? `&case=${caseId}` : ''}`
