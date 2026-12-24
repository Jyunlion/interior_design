import { useSheetAction } from '../../lib/sheetActions.ts'

type Props = Parameters<typeof useSheetAction>[0]

function SheetActionItem(props: Props) {
  useSheetAction(props)
  return null
}

export default SheetActionItem
