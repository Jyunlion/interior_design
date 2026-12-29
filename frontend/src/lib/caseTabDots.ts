import { leadingAlerts, type CaseAlert } from './caseAlerts.ts'
import { resolveCaseTab, type CaseTabKey, type LandingTab, type CaseTabTarget } from './caseTabs.ts'
import type { TaskGroup } from './taskOrder.ts'

type Place = { tab: CaseTabKey; view: CaseTabTarget }

const casePageLink = /^\/cases\/\d+\?tab=([a-z-]+)/

const handledIn: [RegExp, CaseTabTarget][] = [
  [/^\/(proposals|design-agreements)\/|^\/cases\/\d+\/(needs|outlets|lights|doors|aircons|cabinets|drawings)\b/, 'design'],
  [/^\/quotes\//, 'quotes'],
  [/^\/cases\/\d+\/change-orders\//, 'changes'],
  [/^\/cases\/\d+\/settlement\b/, 'payments'],
]

function placeOf({ opens }: CaseAlert, landing: LandingTab): Place | null {
  if ('section' in opens) {
    return null
  }
  const param = 'tab' in opens ? opens.tab : (casePageLink.exec(opens.to)?.[1] ?? handledIn.find(([page]) => page.test(opens.to))?.[1])
  if (!param) {
    return null
  }
  const { tab, designView, quoteView, moneyView, siteView } = resolveCaseTab(param, landing)
  return { tab, view: { design: designView, quotes: quoteView, payments: moneyView, site: siteView, punch: 'punch' as const }[tab] }
}

export type CaseDots = { tab: (key: CaseTabKey) => string; view: (key: CaseTabTarget) => string }

export function caseDots(alerts: CaseAlert[], urgent: readonly TaskGroup[], today: string, landing: LandingTab = 'quotes'): CaseDots {
  const leading = leadingAlerts(alerts, urgent, today).map((alert) => ({ title: alert.title, place: placeOf(alert, landing) }))
  const about = (here: (place: Place) => boolean) => {
    const [first, ...others] = leading.filter(({ place }) => place && here(place))
    return first ? `先處理：${first.title}${others.length > 0 ? `，另有 ${others.length} 件` : ''}` : ''
  }
  return { tab: (key) => about(({ tab }) => tab === key), view: (key) => about(({ view }) => view === key) }
}
