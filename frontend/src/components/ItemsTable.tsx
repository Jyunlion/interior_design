import { useState } from 'react'
import type { LineItemView } from '../api/types.ts'
import { itemSections, type ItemsView } from '../lib/itemSections.ts'
import { usesSpaces } from '../lib/itemSpaces.ts'
import { ItemRow, ItemsFoot, ItemsHead, type ItemsTotals, ItemsViewSwitch, SignedMoney } from './ItemsTableRows.tsx'
import { sectionNumber } from '../lib/tradeGroups.ts'

function ItemsTable({ items, ...totals }: ItemsTotals & { items: LineItemView[] }) {
  const spaced = usesSpaces(items)
  const [chosen, setChosen] = useState<ItemsView>('trade')
  const view = spaced ? chosen : 'trade'
  const groups = itemSections(items, view)
  const headed = groups.length > 1 || view === 'space'
  const spaceColumn = spaced && view === 'trade'
  return (
    <>
      {spaced && <ItemsViewSwitch view={view} onChoose={setChosen} />}
      <table className="items-table">
        <ItemsHead spaceColumn={spaceColumn} />
        {groups.map((group, groupIndex) => (
          <tbody key={group.heading}>
            {headed && (
              <tr className="items-table__group">
                <th colSpan={2} scope="rowgroup">
                  {sectionNumber(groupIndex)}、{group.heading}
                </th>
                {spaceColumn && <td className="items-table__print-space" />}
                <td>
                  <SignedMoney amount={group.subtotal} />
                </td>
              </tr>
            )}
            {group.items.map((item, index) => (
              <ItemRow key={index} item={item} showTrade={view === 'space' || !headed} spaceColumn={spaceColumn} />
            ))}
          </tbody>
        ))}
        <ItemsFoot {...totals} spaceColumn={spaceColumn} />
      </table>
    </>
  )
}

export default ItemsTable
