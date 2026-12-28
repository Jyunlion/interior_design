import type { Cabinet, CaseSpaces, ClientItem, Door, Aircon, Measurement, Need, Outlet, SpaceSheet, SurfaceFinish } from '../api/types.ts'

export function spaceOf(name: string, change: Partial<SpaceSheet> = {}): SpaceSheet {
  return {
    name, kind: 'room', names: [name], rooms: [], boards: [], needs: [], surfaces: [], choices: [], cabinets: [], outlets: [], lights: [], doors: [], aircons: [], items: [], quoteLines: [], subtotal: 0, punches: [], spots: [], sitePhotos: [], ...change,
  }
}

export const caseSpacesOf = (spaces: SpaceSheet[], change: Partial<CaseSpaces> = {}): CaseSpaces => ({ caseName: '陳宅', clientName: '陳小姐', archived: false, quote: null, choices: [], spaces, ...change })

export const room = (name: string): Measurement => ({ name, lengthCm: 420, widthCm: 330, heightCm: 270, note: '' })

export const finishOf = (id: number, space: string, surface: SurfaceFinish['surface'], change: Partial<SurfaceFinish> = {}): SurfaceFinish => ({
  id, space, surface, part: '', widthCm: 0, heightCm: 0, selectionId: 0, material: '', wastePercent: 0, skipped: false, ...change,
})

export const needOf = (id: number, text: string, change: Partial<Need> = {}): Need => ({
  id, space: '主臥', text, priority: 'want', sourceKey: '', clientNote: '', addedByClient: false, status: 'open', skipReason: '', needsReview: false, createdAt: '2026-12-01T00:00:00Z', ...change,
})

export const cabinetOf = (id: number, name: string, widthCm: number | null, change: Partial<Cabinet> = {}) =>
  ({ id, space: '主臥', name, kind: '木作', form: '矮櫃', widthCm, depthCm: 60, heightCm: 80, toCeiling: false, door: '', board: '', hardware: '', interior: '', note: '', ...change }) as Cabinet

export const outletOf = (id: number, purpose: string, heightCm: number | null, change: Partial<Outlet> = {}) => ({ id, space: '主臥', kind: '雙插座', quantity: 1, heightCm, purpose, note: '', ...change }) as Outlet

export const doorOf = (id: number, kind: string, swing: string, change: Partial<Door> = {}): Door => ({
  id, space: '主臥', kind, place: '', quantity: 1, widthCm: 90, heightCm: 210, opening: '單開', swing, finish: '木紋美耐板', lock: '水平鎖', stopper: '', note: '', clientNote: '', addedByClient: false, needsReview: false, createdAt: '', ...change,
})

export const airconOf = (id: number, kind: string, coolingW: number | null, change: Partial<Aircon> = {}): Aircon => ({
  id, space: '主臥', kind, place: '床尾上方', quantity: 1, coolingW, outdoor: '後陽台', drain: '自然排水', power: '220V 專用迴路', alsoCools: '', westSun: false, topFloor: false, note: '', clientNote: '', addedByClient: false, needsReview: false, createdAt: '', ...change,
})

export const itemOf = (id: number, name: string, needsSize: boolean, gaps: ClientItem['size']['gaps'] = []) =>
  ({
    id, name, quantity: 1, specNote: '', neededBy: '', trade: '', status: 'pending', needsSize,
    size: { plan: '', brandModel: '', widthMm: 0, depthMm: 0, heightMm: 0, voltage: '', photoIds: [], gaps },
  }) as unknown as ClientItem
