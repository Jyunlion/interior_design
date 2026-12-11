import { describe, expect, it } from 'vitest'
import { calendarFeedUrl, webcalUrl } from './calendarFeed.ts'

describe('calendarFeedUrl', () => {
  it('builds the secret .ics address on this site', () => {
    expect(calendarFeedUrl('abc_123', 'https://example.run.app')).toBe('https://example.run.app/api/calendar/abc_123.ics')
  })

  it('turns http and https addresses into webcal subscriptions', () => {
    expect(webcalUrl('https://example.run.app/api/calendar/x.ics')).toBe('webcal://example.run.app/api/calendar/x.ics')
    expect(webcalUrl('http://localhost:8080/api/calendar/x.ics')).toBe('webcal://localhost:8080/api/calendar/x.ics')
  })
})
