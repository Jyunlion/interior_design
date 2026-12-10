export type TodoTemplate = { key: string; label: string; titles: string[] }

export const todoTemplates: TodoTemplate[] = [
  {
    key: 'before-start',
    label: '開工前',
    titles: [
      '向管委會申請裝修、繳保證金',
      '張貼施工公告、告知左右鄰居',
      '公共區域保護工程（電梯、走道、地坪）',
      '確認社區施工時段與噪音規定',
      '確認廢棄物清運方式',
    ],
  },
  {
    key: 'before-handover',
    label: '完工前',
    titles: ['安排細部清潔', '約業主驗收', '準備保固書與設備使用說明', '整理完工照片給業主', '申請退還管委會裝修保證金'],
  },
]

export function missingTitles(template: TodoTemplate, existing: string[]): string[] {
  const have = new Set(existing.map((title) => title.trim()))
  return template.titles.filter((title) => !have.has(title))
}
