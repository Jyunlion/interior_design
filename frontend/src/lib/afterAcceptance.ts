export const warrantyCardId = 'warranty-card-title'
export const repairSectionId = 'repair-section'

export function warrantyPath(progressToken: string, warrantyEndsOn?: string): string {
  return `/s/${progressToken}#${warrantyEndsOn ? warrantyCardId : repairSectionId}`
}
