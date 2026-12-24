import { useEffect, useState } from 'react'
import { onDraftsChanged } from './quickDraftKeys.ts'
import { listQuickDrafts, type QuickDraft } from './quickDrafts.ts'

export function useUnsavedDrafts(): QuickDraft[] {
  const [drafts, setDrafts] = useState(listQuickDrafts)
  useEffect(() => onDraftsChanged(() => setDrafts(listQuickDrafts())), [])
  return drafts
}
