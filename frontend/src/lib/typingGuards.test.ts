import { describe, expect, it } from 'vitest'

const sources = import.meta.glob<string>(['../components/**/*.tsx', '../pages/**/*.tsx', '!../components/share/**', '!../**/*.test.*'], { query: '?raw', import: 'default', eager: true })

const typesText = /target\.value(?! = )|<textarea|<MoneyField|\.inputProps\}/
const keepsTyping = /\buse(?:UnsavedEdit|KeepTyping)(?:<\w+>)?\(/

const theParentHoldsTheValue: readonly string[] = [
  'components/AgendaLineRow.tsx', 'components/CabinetFields.tsx', 'components/ChipField.tsx', 'components/AirconFields.tsx', 'components/DrawingTradesField.tsx', 'components/ExpectedPayOnField.tsx', 'components/FirstMeetingCard.tsx', 'components/FirstMeetingReview.tsx', 'components/InspirationNoteFields.tsx', 'components/InvoiceInfoFields.tsx', 'components/ItemFacts.tsx', 'components/ItemForm.tsx', 'components/ItemNameField.tsx',
  'components/ItemSizeFields.tsx', 'components/ItemSpaceField.tsx', 'components/ItemTradeField.tsx', 'components/LineItemsEditor.tsx', 'components/ListPlanRow.tsx', 'components/MeasurementOpenings.tsx', 'components/MeasurementRow.tsx', 'components/MoneyInput.tsx', 'components/NeedFields.tsx',
  'components/LightFields.tsx', 'components/OutletFields.tsx', 'components/PaidOnField.tsx', 'components/PaymentMethodFields.tsx', 'components/SelectionPriceField.tsx', 'components/SwapPriceField.tsx',
  'components/SelectionTradeField.tsx', 'components/SpacePicker.tsx', 'components/SpecPickers.tsx', 'components/StudioColorField.tsx', 'components/SurfaceMaterialFields.tsx', 'components/case/NewSelectionDeadline.tsx', 'components/case/WarrantyItemsEditor.tsx',
  'components/VisitDayField.tsx', 'components/borrowed/ReturnDayField.tsx', 'components/changes/ChangeReason.tsx', 'components/crewPaste/PastedRow.tsx', 'components/keys/HolderPicker.tsx', 'components/schedule/WhoPicker.tsx', 'components/WanInput.tsx',
  'components/desk/ChoiceCell.tsx', 'components/desk/GridRow.tsx', 'components/desk/MoneyCell.tsx',
  'components/drawings/PickedFileRow.tsx',
  'components/portfolio/ConsentBlock.tsx', 'components/portfolio/WorkPhotos.tsx', 'components/portfolio/WorkTextFields.tsx',
  'components/proposal/GrowingText.tsx', 'components/proposal/PhotoSheet.tsx', 'components/proposal/SpaceLayout.tsx',
  'components/showroom/TagFields.tsx', 'components/sitelog/DayFold.tsx', 'components/sitelog/LogPhotos.tsx', 'components/sitelog/LogWords.tsx', 'components/templates/TemplateLines.tsx', 'components/walk/WordChips.tsx', 'components/wall/NoticeNoise.tsx', 'components/weekly/WeekField.tsx',
]

const addedToTheParentOnBlur: readonly string[] = ['components/QuoteExclusions.tsx', 'components/case/PhotoListField.tsx', 'components/sitelog/LogCrews.tsx', 'components/case/StandardsField.tsx', 'components/case/WorkCalendarFields.tsx']

const savedAtOnceWithUndo: readonly string[] = ['components/useArrivalDay.tsx', 'components/NeedLandings.tsx', 'components/storage/CabinetUses.tsx']

const savedWhileTypingOrKeptOnThePhone: readonly string[] = [
  'components/ContractClause.tsx', 'components/ContractEditor.tsx', 'components/DesignAgreementEditor.tsx', 'components/EstimateEditor.tsx', 'components/ProposalEditor.tsx', 'components/board/BoardEditor.tsx', 'components/QuoteEstimateNote.tsx', 'components/trial/TrialCost.tsx', 'components/trial/TrialDiscount.tsx', 'components/trial/TrialItem.tsx', 'components/trial/TrialTrade.tsx', 'pages/QuotePage.tsx',
]

const onlySearchesOrChoosesWhatToShow: readonly string[] = [
  'components/AddItemsSheet.tsx', 'components/BeforeAfterCompare.tsx', 'components/CatalogAdjustPicker.tsx', 'components/InspirationFilters.tsx', 'components/MaterialBrowser.tsx', 'components/MeasuredItemsSheet.tsx', 'components/board/BoardPieces.tsx', 'components/case/ExpenseList.tsx', 'components/case/SiteDiary.tsx', 'components/cash/TrialSheet.tsx', 'components/PeriodStepper.tsx', 'components/quick/QuickCaseBar.tsx', 'components/selections/SelectionToQuote.tsx', 'components/spots/CameraView.tsx', 'components/spots/TimeTape.tsx', 'components/standIn/RestPanel.tsx', 'components/walk/RoomTape.tsx', 'pages/CaseHistoryPage.tsx', 'pages/CaseListPage.tsx', 'pages/CatalogPage.tsx', 'pages/CrewsPage.tsx', 'pages/DrawingPinsPage.tsx', 'components/cash/NextCaseSheet.tsx',
  'pages/SearchPage.tsx', 'pages/SiteWallPage.tsx',
]

const confirmsOneAction: readonly string[] = ['components/CaseAreaAsk.tsx', 'components/case/CaseLifecycle.tsx', 'components/crewPaste/SplitRow.tsx', 'components/desk/PasteSheet.tsx', 'components/desk/TradeSheet.tsx', 'pages/HalfYearPage.tsx', 'pages/LoginPage.tsx']

describe('typing on a designer page', () => {
  it('is never dropped without asking: a field calls useKeepTyping or useUnsavedEdit, or is listed here with the reason nothing can be lost', () => {
    const silent = Object.entries(sources)
      .filter(([, source]) => typesText.test(source) && !keepsTyping.test(source))
      .map(([path]) => path.replace(/^\.\.\//, ''))
    expect(silent.sort()).toEqual([...theParentHoldsTheValue, ...addedToTheParentOnBlur, ...savedAtOnceWithUndo, ...savedWhileTypingOrKeptOnThePhone, ...onlySearchesOrChoosesWhatToShow, ...confirmsOneAction].sort())
  })
})
