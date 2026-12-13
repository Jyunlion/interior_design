import { describe, expect, it } from 'vitest'
import { isLineInAppBrowser } from './lineBrowser.ts'

describe('isLineInAppBrowser', () => {
  it('detects the LINE in-app browser on iPhone and Android', () => {
    expect(isLineInAppBrowser('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/14.19.0')).toBe(true)
    expect(isLineInAppBrowser('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36 Line/14.19.1/IAB')).toBe(true)
  })

  it('ignores normal browsers and look-alike names', () => {
    expect(isLineInAppBrowser('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1')).toBe(false)
    expect(isLineInAppBrowser('Mozilla/5.0 (Linux; Android 14) Chrome/131.0 Mobile Safari/537.36')).toBe(false)
    expect(isLineInAppBrowser('Outline/2.0')).toBe(false)
    expect(isLineInAppBrowser('')).toBe(false)
  })
})
