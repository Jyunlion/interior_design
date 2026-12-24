import type { ConstructionContract } from '../api/types.ts'

export function isOpenContract(contract: Pick<ConstructionContract, 'status' | 'superseded' | 'shareToken'>): boolean {
  return contract.status === 'sent' && !contract.superseded && Boolean(contract.shareToken)
}

export function contractStatusLabel(contract: Pick<ConstructionContract, 'status' | 'superseded' | 'shareToken' | 'quoteOutdated'>): string {
  if (contract.status === 'draft') {
    return '草稿'
  }
  if (contract.status === 'confirmed') {
    return '業主已簽名'
  }
  if (contract.superseded) {
    return '已換新版'
  }
  if (!contract.shareToken) {
    return '已停用'
  }
  return contract.quoteOutdated ? '報價已更新' : '等業主簽名'
}

export function contractPath(id: number): string {
  return `/construction-contracts/${id}`
}
