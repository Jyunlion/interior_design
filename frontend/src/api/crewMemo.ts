import { crewMemoInput } from './pageInputs.ts'
import { request } from './request.ts'
import type { CrewMemo } from './types.ts'

export const saveCrewMemo = (assignmentId: number, memo: string) => request<CrewMemo>('PUT', `/schedule/${assignmentId}/crew-memo`, crewMemoInput({ memo }))
