export function logoAlt(studioName: string | undefined): string {
  return `${studioName?.trim() || '工作室'}標誌`
}
