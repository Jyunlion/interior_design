import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import CrewScheduleView from './CrewScheduleView.tsx'

const lineHint = 'LINE 裡無法直接加入行事曆，請點右上角「⋯」選「以預設瀏覽器開啟」'

describe('CrewScheduleView', () => {
  afterEach(() => vi.restoreAllMocks())

  it('keeps the calendar button and adds the open-in-browser hint inside LINE only', () => {
    const userAgent = vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPhone) Safari Line/14.19.0')
    const { unmount } = render(<CrewScheduleView token="tok" schedule={{ crewName: '阿明', visits: [] }} onUpdated={() => {}} />)
    expect(screen.getByRole('link', { name: '加到手機行事曆（自動更新）' }).getAttribute('href')).toMatch(/^webcal:/)
    expect(screen.getByText(lineHint)).toBeInTheDocument()
    unmount()

    userAgent.mockReturnValue('Mozilla/5.0 (iPhone) Version/18.1 Mobile/15E148 Safari/604.1')
    render(<CrewScheduleView token="tok" schedule={{ crewName: '阿明', visits: [] }} onUpdated={() => {}} />)
    expect(screen.getByRole('link', { name: '加到手機行事曆（自動更新）' })).toBeInTheDocument()
    expect(screen.queryByText(lineHint)).toBeNull()
  })
})
