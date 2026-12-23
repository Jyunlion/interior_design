import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, type Request } from '@playwright/test'

const wcagTags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']
const blockingImpacts = ['serious', 'critical']
const blockingWhenIncomplete = ['aria-prohibited-attr']
const quietMs = 100

export type AccessibilityChecker = {
  open: (name: string, path: string) => Promise<void>
  check: (name: string) => Promise<void>
}

export function accessibilityChecker(page: Page): AccessibilityChecker {
  const inFlight = new Set<Request>()
  let lastActivity = Date.now()
  const started = (request: Request) => {
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) {
      inFlight.clear()
    }
    inFlight.add(request)
    lastActivity = Date.now()
  }
  const ended = (request: Request) => {
    inFlight.delete(request)
    lastActivity = Date.now()
  }
  page.on('request', started)
  page.on('requestfinished', ended)
  page.on('requestfailed', ended)

  const settle = async () => {
    await expect.poll(() => inFlight.size === 0 && Date.now() - lastActivity >= quietMs, { intervals: [50] }).toBe(true)
    await expect(page.getByText('載入中…')).toHaveCount(0)
  }

  const check = async (name: string) => {
    await settle()
    const { violations, incomplete } = await new AxeBuilder({ page })
      .withTags(wcagTags)
      .setLegacyMode()
      .options({ resultTypes: ['violations', 'incomplete'], rules: { 'label-content-name-mismatch': { enabled: true } } })
      .analyze()
    const undecidedButBlocking = incomplete.filter((result) => blockingWhenIncomplete.includes(result.id))
    const blocking = [...violations.filter((result) => blockingImpacts.includes(result.impact ?? '')), ...undecidedButBlocking].flatMap((result) =>
      result.nodes.map((node) => `${result.id} (${result.impact}) ${node.target.join(' ')}\n${node.html}\n${node.failureSummary}`),
    )
    expect.soft(blocking, `${name} has serious or critical WCAG 2.2 AA violations`).toEqual([])
  }

  const open = async (name: string, path: string) => {
    await page.goto(path)
    await expect(page.getByRole('heading', { level: 1 }).first(), `${name} shows its heading`).toBeVisible()
    await check(name)
  }

  return { open, check }
}
