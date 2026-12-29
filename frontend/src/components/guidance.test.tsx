import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import EmptySketch from './EmptySketch.tsx'
import SeenBy from './SeenBy.tsx'

describe('EmptySketch', () => {
  it('reads out what is missing and the action, but not the made-up sample', () => {
    render(<EmptySketch title="還沒有支出" rows={[{ name: '木作工錢', end: 'NT$ 45,000' }]} action={<button type="button">記一筆支出</button>} />)
    expect(screen.getByText('還沒有支出')).toBeVisible()
    expect(screen.getByRole('button', { name: '記一筆支出' })).toBeVisible()
    expect(screen.getByText('木作工錢').closest('[aria-hidden="true"]')).not.toBeNull()
    expect(screen.getByText('會像這樣')).toBeVisible()
  })
})

describe('SeenBy', () => {
  it('says who can see a field as part of its name', () => {
    render(
      <label>
        備註
        <SeenBy who="both" />
        <input />
      </label>,
    )
    expect(screen.getByLabelText('備註業主、師傅看得到')).toBeVisible()
  })
})
