export function caseLabel({ caseName, caseArchived }: { caseName: string; caseArchived?: boolean }): string {
  return caseArchived ? `${caseName}（已封存）` : caseName
}
