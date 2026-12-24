import { renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { useStudioLook } from './useStudioLook.ts'

describe('useStudioLook', () => {
  it('colours the page while it is open and leaves nothing behind', () => {
    const root = document.documentElement
    const { rerender, unmount } = renderHook(({ color }: { color?: string }) => useStudioLook(color), { initialProps: { color: '#27415e' } as { color?: string } })
    expect(root.style.getPropertyValue('--primary')).toBe('#27415e')
    expect(root).toHaveClass('studio-look')
    rerender({ color: undefined })
    expect(root.style.getPropertyValue('--primary')).toBe('')
    expect(root).not.toHaveClass('studio-look')
    rerender({ color: '#6d2f3a' })
    unmount()
    expect(root.style.length).toBe(0)
  })
})
