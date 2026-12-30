import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import InstallmentTape from './InstallmentTape.tsx'

const words = { paid: '已付', partlyPaid: '已付一部分', reported: '已回報匯款', billed: '這次要付', ready: '可以請', later: '還沒請款' }
const span = { from: 0, width: 25 }

describe('InstallmentTape', () => {
  it('draws paid, split and untouched installments differently and names each', () => {
    const { container, getByRole } = render(
      <InstallmentTape
        label="各期"
        words={words}
        stages={[
          { ...span, id: 1, number: 1, paid: 100, state: 'billed' },
          { ...span, id: 2, number: 2, paid: 40, state: 'billed' },
          { ...span, id: 3, number: 3, paid: 0, reported: 50, state: 'billed' },
          { ...span, id: 4, number: 4, paid: 0, state: 'later' },
        ]}
      />,
    )
    const looks = [...container.querySelectorAll('.installment-tape__stage')].map((stage) => stage.className.split('--').at(-1))
    expect(looks).toEqual(['paid', 'split', 'split', 'later'])
    expect(getByRole('img')).toHaveAccessibleName('各期：第 1 期已付、第 2 期已付一部分、第 3 期已回報匯款、第 4 期還沒請款')
  })
})
