import { expect, type Locator, type Page } from '@playwright/test'

export const designerPassword = 'e2e-designer-password'

export async function logIn(page: Page) {
  const loggedIn = await page.request.post('/api/auth/login', { data: { password: designerPassword } })
  expect(loggedIn.status()).toBe(200)
}

export async function logInOnScreen(page: Page) {
  await page.goto('/login')
  await page.getByLabel('密碼').fill(designerPassword)
  const loggedIn = page.waitForResponse((response) => response.url().endsWith('/api/auth/login'))
  await page.getByRole('button', { name: '登入' }).click()
  expect((await loggedIn).status()).toBe(200)
  await expect(page.getByRole('heading', { name: '案件', level: 1, exact: true })).toBeVisible()
}

export async function openHome(page: Page): Promise<Locator> {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  const today = page.getByRole('region', { name: '今天要做的事' })
  await today.evaluateAll(async (regions) => {
    const closed = () => regions.flatMap((region) => [...region.querySelectorAll<HTMLButtonElement>('button[aria-expanded="false"]')]).find((button) => !button.textContent.includes('已延後'))
    for (let button = closed(); button; button = closed()) {
      button.click()
      await new Promise((done) => setTimeout(done))
    }
  })
  return today
}

export async function openHomeFold(page: Page, name: '業主與師傅最近的回覆' | '明天要提醒的人'): Promise<Locator> {
  await page.goto('/')
  const fold = page.getByRole('region', { name, exact: true })
  await fold.getByRole('heading').first().click()
  return fold
}

export async function freshReply(page: Page, reply: Locator): Promise<Locator> {
  await page.goto('/')
  const fold = page.getByRole('button', { name: /^剛回你的/ })
  const more = page.getByRole('list', { name: '剛回你的' }).getByRole('button', { name: /^還有 \d+ 則/ })
  await expect(reply.or(fold).first()).toBeVisible()
  if (!(await reply.isVisible())) {
    await fold.click()
    await expect(reply.or(more).first()).toBeVisible()
  }
  if (!(await reply.isVisible())) {
    await more.click()
  }
  return reply
}

export async function todayCrew(page: Page, crewName: string): Promise<Locator> {
  await page.goto('/')
  const agenda = page.getByRole('region', { name: '今天的行程' })
  const crew = agenda.getByRole('link').filter({ hasText: crewName })
  const more = agenda.getByRole('button', { name: /^還有 \d+ 件/ })
  await expect(crew.or(more).first()).toBeVisible()
  if (!(await crew.isVisible())) {
    await more.click()
  }
  return crew
}

export function homeTask(page: Page, about: string, text: RegExp | string): Locator {
  return page.getByRole('region', { name: '今天要做的事' }).getByRole('link').filter({ hasNotText: '先看' }).filter({ hasText: about }).filter({ hasText: text })
}

export async function skipStudioGateIfShown(page: Page, done: Locator) {
  const skip = page.getByRole('button', { name: /^先不填/ })
  await expect(skip.or(done).first()).toBeVisible()
  if (await skip.isVisible()) {
    await skip.click()
    const sendNow = page.getByRole('button', { name: '傳給業主', exact: true })
    await expect(sendNow.or(done).first()).toBeVisible()
    if (await sendNow.isVisible()) {
      await sendNow.click()
    }
  }
  await expect(done).toBeVisible()
}

export async function createIntakeLink(page: Page, label: string, note = ''): Promise<string> {
  await page.goto('/intakes')
  await expect(page.getByRole('heading', { name: '洽談中的客人' })).toBeVisible()
  const form = page.getByRole('form', { name: '產生需求調查連結' })
  const start = page.getByRole('button', { name: '傳需求調查給新客' })
  await expect(start.or(form)).toBeVisible()
  if (await start.isVisible()) {
    await start.click()
  }
  await form.getByLabel('稱呼（選填，會出現在對方畫面）').fill(label)
  await form.getByLabel('備註（選填）').fill(note)
  await form.getByRole('button', { name: '產生需求調查連結' }).click()
  const created = page.getByRole('region', { name: '需求調查連結已產生' })
  const href = await created.getByRole('link', { name: '預覽對方畫面' }).getAttribute('href')
  expect(href).toMatch(/\/s\/[\w-]+$/)
  await created.getByRole('button', { name: '完成' }).click()
  return new URL(href ?? '', page.url()).pathname
}

export function leadRow(page: Page, name: string): Locator {
  return page.locator('.prospect--designer, .prospect--client').filter({ hasText: name })
}

export async function openCrewForm(page: Page) {
  await page.getByRole('button', { name: '排工班', exact: true }).click()
  await expect(page.getByRole('group', { name: '排工班', exact: true })).toBeVisible()
}

export async function typeTradeAndCrew(form: Page | Locator, trade: string, crewName = '') {
  await form.getByRole('button', { name: '＋ 其他工種' }).click()
  await form.getByLabel('工種', { exact: true }).fill(trade)
  if (crewName) {
    await typeCrew(form, crewName)
  }
}

export async function typeCrew(form: Page | Locator, crewName: string) {
  const input = form.getByLabel('師傅', { exact: true })
  const other = form.getByRole('button', { name: '＋ 其他師傅' })
  await expect(input.or(other)).toBeVisible()
  if (await other.isVisible()) {
    await other.click()
  }
  await input.fill(crewName)
}

export async function openPayAndNotes(form: Page | Locator) {
  await form.locator('summary', { hasText: '工錢與備註' }).click()
}

export async function pickFromMore(area: Page | Locator, action: string, about = '') {
  await area.getByRole('button', { name: new RegExp(`^更多：.*${about}`) }).click()
  await area.getByRole('menuitem', { name: action }).click()
}

export async function openDrawing(page: Page, title: string) {
  await page.getByRole('link', { name: new RegExp(`^${title} 第 \\d+ 版`) }).click()
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible()
}

export async function openAddItems(page: Page): Promise<Locator> {
  await page.getByRole('button', { name: /^(＋ 加項目|從項目庫挑)$/ }).click()
  const sheet = page.getByRole('dialog', { name: '加項目' })
  await expect(sheet).toBeVisible()
  return sheet
}

export async function addBlankItem(page: Page) {
  await (await openAddItems(page)).getByRole('button', { name: '空白項目' }).click()
}

export async function fillItemTrade(page: Page, trade: string) {
  const other = page.getByRole('group', { name: '換工種' }).getByRole('button', { name: '其他' })
  await expect(async () => {
    if (await other.isVisible()) {
      await other.click({ timeout: 1000 })
    }
    await page.getByRole('textbox', { name: '工種', exact: true }).fill(trade, { timeout: 1000 })
  }).toPass()
}

export async function openInstallment(page: Page, name: string) {
  await page.getByRole('button', { name: new RegExp(`^${name}`), expanded: false }).click()
}

export async function openAcceptanceStep(page: Page, name: '缺失改善' | '業主驗收' | '交屋點交') {
  await page.getByRole('list', { name: '驗收三步驟' }).getByRole('button', { name: new RegExp(`^${name}`) }).click()
}

export async function openWholeCase(page: Page) {
  await page.getByRole('button', { name: /打開案件概況$/ }).click()
}

export async function openSelection(page: Page, name: string): Promise<Locator> {
  await page.locator('[data-tile]').filter({ hasText: name }).click()
  const pane = page.getByRole('dialog', { name, exact: true })
  await expect(pane).toBeVisible()
  return pane
}

export async function backToSelections(page: Page) {
  await page.getByRole('button', { name: /^全部選材/ }).click()
  await expect(page.getByRole('button', { name: '新增選材' })).toBeVisible()
}

export async function openPendingSelections(page: Page): Promise<Locator> {
  const pending = page.getByRole('region', { name: '要處理的選材' })
  await pending.getByRole('button', { name: /共 \d+ 件/ }).click()
  return pending
}
