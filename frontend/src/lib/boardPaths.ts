export const caseBoardPath = (caseId: number, space?: string) => `/cases/${caseId}/board${space ? `?space=${encodeURIComponent(space)}` : ''}`

export const selectionsBoardPath = (caseId: number) => `${caseBoardPath(caseId)}?from=selections`

export const schemeBoardPath = (caseId: number, proposalId: number) => `${caseBoardPath(caseId)}?proposal=${proposalId}`

export const libraryBoardPath = '/catalog/materials/board'
