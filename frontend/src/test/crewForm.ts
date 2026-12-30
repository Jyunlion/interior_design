import { fireEvent, screen, within } from '@testing-library/react'

type Area = Pick<typeof screen, 'queryByRole' | 'getByLabelText' | 'queryByLabelText'>

function press(area: Area, name: string) {
  const button = area.queryByRole('button', { name })
  if (button) {
    fireEvent.click(button)
  }
}

export function typeTrade(trade: string, form?: HTMLElement) {
  const area: Area = form ? within(form) : screen
  if (!area.queryByLabelText('工種')) {
    press(area, '換工種')
    press(area, '＋ 其他工種')
  }
  fireEvent.change(area.getByLabelText('工種'), { target: { value: trade } })
}

export function typeCrew(name: string, form?: HTMLElement) {
  const area: Area = form ? within(form) : screen
  if (!area.queryByLabelText('師傅')) {
    press(area, '換師傅')
    press(area, '＋ 其他師傅')
  }
  fireEvent.change(area.getByLabelText('師傅'), { target: { value: name } })
}
