import { materialsApi } from '../../api/materials.ts'
import type { Selection } from '../../api/types.ts'
import { deleteThenReload } from '../../lib/deleteThenReload.ts'
import { useSaveToLibrary } from '../case/useSaveToLibrary.tsx'
import { useRowMenu } from '../useRowMenu.tsx'
import type { Run } from './SelectionTradeEditor.tsx'
import { selectionsApi } from '../../api/selections.ts'
import { selectionTitle } from '../../lib/selectionDecisions.ts'

type Options = { selection: Selection; run: Run; onDeleted: (selection: Selection) => void; onEdit?: () => void }

export function useOptionMenu({ selection, run, onDeleted, onEdit }: Options) {
  const { id, status, spec } = selection
  const draft = status === 'draft'
  const subject = `${selectionTitle(selection)}（${spec}）`
  const library = useSaveToLibrary(() => materialsApi.saveSelection(id))
  const { menu, confirm } = useRowMenu({
    subject,
    bare: true,
    actions: [...(draft && onEdit ? [{ label: '編輯', onSelect: onEdit }] : []), ...(library.action ? [library.action] : [])],
    remove:
      draft || status === 'rejected'
        ? {
            label: subject,
            consequence: draft ? '業主的選材連結上也不會再有這個選項。' : '業主回覆「都不喜歡」的紀錄和留言也會刪除。',
            onDelete: async () => {
              await deleteThenReload(run, () => selectionsApi.deleteSelection(id))()
              onDeleted(selection)
            },
          }
        : undefined,
  })
  return {
    menu,
    after: (
      <>
        {confirm}
        {library.result}
      </>
    ),
  }
}
