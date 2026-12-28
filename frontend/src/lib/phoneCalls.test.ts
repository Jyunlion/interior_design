import { beforeEach, expect, it } from 'vitest'
import { callToAskAbout, forgetCall, rememberCall } from './phoneCalls.ts'

const minute = 60_000

beforeEach(() => forgetCall())

it('asks about the last call and keeps only an id on the phone', () => {
  rememberCall('contact:3', 0)
  rememberCall('visit:12', 0)
  expect(JSON.stringify({ ...sessionStorage })).toBe('{"phoneCall":"visit:12@0"}')
  expect(callToAskAbout('seen', 2 * minute)).toEqual({ visitId: 12, contactId: 0 })
  expect(callToAskAbout('seen', 3 * minute)).toEqual({ visitId: 12, contactId: 0 })
  forgetCall()
  expect(callToAskAbout('seen', 3 * minute)).toBeNull()
})

it('forgets a call that never got through, but not while the phone is still asking to dial', () => {
  rememberCall('contact:3', 0)
  expect(callToAskAbout('focused', 1000)).toBeNull()
  expect(callToAskAbout('focused', minute)).toEqual({ visitId: 0, contactId: 3 })
  rememberCall('contact:3', 0)
  expect(callToAskAbout('seen', 1000)).toBeNull()
  expect(callToAskAbout('seen', minute)).toBeNull()
})

it('never brings up a call from long ago or something it did not write', () => {
  rememberCall('visit:12', 0)
  expect(callToAskAbout('seen', 61 * minute)).toBeNull()
  sessionStorage.setItem('phoneCall', 'visit:阿明@0')
  expect(callToAskAbout('seen', minute)).toBeNull()
})
