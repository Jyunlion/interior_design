import { randomInt } from 'node:crypto'
import { test as base } from '@playwright/test'

export { expect } from '@playwright/test'

function phoneAddress(): string {
  return `10.${randomInt(256)}.${randomInt(256)}.${randomInt(1, 255)}`
}

export const test = base.extend({
  extraHTTPHeaders: async ({ extraHTTPHeaders }, provide) => {
    await provide({ ...extraHTTPHeaders, 'X-Forwarded-For': phoneAddress() })
  },
})
