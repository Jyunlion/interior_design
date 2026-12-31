export const warrantyCardId = 'warranty-card-title'
export const repairSectionId = 'repair-section'

export function warrantyPlace(warrantyEndsOn?: string): string {
  return warrantyEndsOn ? warrantyCardId : repairSectionId
}

export function warrantyPath(progressToken: string, warrantyEndsOn?: string): string {
  return `/s/${progressToken}#${warrantyPlace(warrantyEndsOn)}`
}
