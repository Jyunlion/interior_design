import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import PriceAdjustNotLoaded from './PriceAdjustNotLoaded.tsx'

it('stays quiet until the panel is asked for, then says it did not download', () => {
  expect(renderToStaticMarkup(<PriceAdjustNotLoaded open={false} />)).toBe('')
  expect(renderToStaticMarkup(<PriceAdjustNotLoaded open />)).toContain('調價的畫面沒有下載成功')
})
