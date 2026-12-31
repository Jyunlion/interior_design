import { describe, expect, it } from 'vitest'

const sources = import.meta.glob<string>(['../components/**/*.tsx', '../pages/**/*.tsx', '!../components/share/**', '!../**/*.test.*'], { query: '?raw', import: 'default', eager: true })

const saves = /type="submit"|^\s*(?:儲存|存[^在到檔成放入]{1,4}|改成這天|訂這天|加入清單)\s*$/m

const nothingHereIsSent: readonly string[] = [
  'components/BankAccountForm.tsx', 'components/report/ReportSheet.tsx', 'components/borrowed/SampleForm.tsx',
  'components/CatalogItemForm.tsx', 'components/ClientRefunds.tsx', 'components/CrewContactForm.tsx', 'components/CrewInsuranceForm.tsx', 'components/InspirationViewer.tsx',
  'components/NewCrewContact.tsx', 'components/QuoteBundleManager.tsx', 'components/SaveBundleSheet.tsx', 'components/UninvoicedPayments.tsx',
  'components/case/CaseBeforeAfter.tsx', 'components/case/CrewClaimActions.tsx', 'components/case/CaseDelayRisks.tsx', 'components/case/CaseTodos.tsx', 'components/case/CrewDoneReview.tsx', 'components/case/CrewLaborDays.tsx',
  'components/case/DepositsTab.tsx', 'components/case/DismissReportForm.tsx', 'components/case/DrawingReviewPanel.tsx', 'components/case/ExpenseForm.tsx', 'components/case/PaymentDeleteConfirm.tsx',
  'components/case/SelectionsToOrder.tsx', 'components/case/TodoTemplateSheet.tsx', 'components/desk/TradeSheet.tsx', 'components/trial/TrialCard.tsx', 'components/leads/CreateIntake.tsx', 'components/leads/IntakeTextForm.tsx', 'components/leads/MeetingForm.tsx', 'components/leads/PauseForm.tsx',
  'components/keys/KeyForm.tsx', 'components/wrapUp/LogForm.tsx', 'components/phone/AgreementForm.tsx', 'components/portfolio/SendPortfolio.tsx', 'components/quick/QuickLogForm.tsx', 'components/selections/SelectionTradeEditor.tsx', 'components/siteVisit/AddOwnLine.tsx', 'components/spots/SpotRename.tsx', 'components/walk/RoomTape.tsx',
  'components/templates/TemplateEditor.tsx', 'pages/CaseFormPage.tsx', 'pages/DrawingPinsPage.tsx', 'pages/InspirationAddPage.tsx', 'pages/LineChatPage.tsx', 'pages/LoginPage.tsx', 'components/MaterialEditor.tsx', 'pages/SiteLogFormPage.tsx',
  'components/studio/StudioPartForm.tsx', 'components/studio/WordingForm.tsx', 'components/templates/TodoTemplateEditor.tsx',
  'components/case/ClientCoverWords.tsx', 'components/weekly/WeekEditor.tsx', 'components/crews/CrewMemoForm.tsx', 'components/StudioCostForm.tsx', 'components/StudioCostMonth.tsx', 'components/cash/NextCaseSheet.tsx', 'components/cash/TrialSheet.tsx', 'components/showroom/TripPlan.tsx',
  'components/furnishings/AddFurnishings.tsx', 'components/furnishings/FurnishingRow.tsx', 'components/furnishings/PlacementCard.tsx',
]

const formTakesThePlaceOfTheSendButton: readonly string[] = [
  'components/case/CrewIssueItem.tsx', 'components/case/ClientAppointments.tsx', 'components/case/DesignScheduleTab.tsx', 'components/case/DesignStepForm.tsx',
  'components/CaseAreaAsk.tsx', 'components/CrewPayOffer.tsx', 'components/case/MeetingsTab.tsx', 'components/drawings/TradesEditor.tsx', 'components/drawings/UploadForm.tsx', 'components/labor/LaborReceiptForm.tsx', 'components/money/RecordPayment.tsx', 'components/schedule/AssignmentForm.tsx', 'pages/StopNoticesPage.tsx', 'pages/DaysAwayPage.tsx',
]

const sendingSavesFirst: readonly string[] = ['pages/ChangeOrderPage.tsx', 'pages/QuotePage.tsx', 'components/showroom/TagEditor.tsx']

const addsLinesOneByOne: readonly string[] = ['pages/FirstMeetingPage.tsx', 'pages/MeetingAgendaPage.tsx']

const plainLineLinks: readonly string[] = [
  'components/AgreedPayConfirm.tsx', 'components/AppointmentReplyActions.tsx', 'components/CaseRemindButton.tsx', 'components/LineShareLink.tsx', 'components/PayablesList.tsx', 'components/TomorrowReminders.tsx',
  'components/report/ReportSheet.tsx', 'components/case/CaseClosingPack.tsx', 'components/case/CaseFeedback.tsx', 'components/case/CaseRepairs.tsx',
  'components/case/PaymentsTab.tsx', 'components/case/WarrantyCheckin.tsx', 'components/leads/useProspectActions.tsx',
]

const filesWhere = (matches: (source: string) => boolean) =>
  Object.entries(sources)
    .filter(([, source]) => matches(source))
    .map(([path]) => path.replace(/^\.\.\//, ''))
    .sort()

describe('typing that is not saved yet', () => {
  it('is known to every send button: a form with its own save button calls useUnsavedEdit, or is listed here with the reason it cannot send an old version', () => {
    const silent = filesWhere((source) => saves.test(source) && !source.includes('useUnsavedEdit('))
    expect(silent).toEqual([...nothingHereIsSent, ...formTakesThePlaceOfTheSendButton, ...sendingSavesFirst, ...addsLinesOneByOne].sort())
  })

  it('is checked before LINE opens: new links use LineShareLink, ShareActions or useShareSending', () => {
    expect(filesWhere((source) => source.includes('href={lineShareUrl('))).toEqual([...plainLineLinks].sort())
  })
})
