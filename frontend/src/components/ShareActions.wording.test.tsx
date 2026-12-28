import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import ShareActions from './ShareActions.tsx'

function share(message: string, previewLabel?: string) {
  return render(
    <MemoryRouter initialEntries={['/cases/3?tab=quotes']}>
      <ShareActions token="abc" message={message} previewLabel={previewLabel} />
    </MemoryRouter>,
  )
}

describe('ShareActions', () => {
  it('leads to the wording settings and back, on the side the message goes to', () => {
    share('王小姐您好，報價好了：')
    expect(screen.getByRole('link', { name: '改我的口氣' })).toHaveAttribute('href', '/studio/wording?return=%2Fcases%2F3%3Ftab%3Dquotes')
  })

  it('opens the crew side for a crew message', () => {
    share('哈囉阿明大哥，麻煩進場：', '預覽師傅畫面')
    expect(screen.getByRole('link', { name: '改我的口氣' }).getAttribute('href')).toMatch(/&for=crew$/)
  })

  it('leaves the link out when nobody is greeted', () => {
    share('王宅 最新版平面圖：平面配置（第 2 版）')
    expect(screen.queryByRole('link', { name: '改我的口氣' })).toBeNull()
  })
})
