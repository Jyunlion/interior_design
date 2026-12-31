package httpapi

import (
	"errors"
	"io/fs"
	"os"
	"reflect"
	"regexp"
	"slices"
	"sort"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

var frontendInputTypes = map[string]any{
	"LearnCostItem":               store.LearnCostItem{},
	"LearnCostsInput":             store.LearnCostsInput{},
	"UnlearnCostsInput":           store.UnlearnCostsInput{},
	"PriceCheckItem":              store.PriceCheckItem{},
	"PriceCheckInput":             store.PriceCheckInput{},
	"RepriceLine":                 store.RepriceLine{},
	"RepriceQuote":                store.RepriceQuote{},
	"RepriceQuotesInput":          store.RepriceQuotesInput{},
	"CashBalanceInput":            store.CashBalanceInput{},
	"YearGoalInput":               store.YearGoalInput{},
	"CrewMemoInput":               store.CrewMemoInput{},
	"CaseKeyInput":                store.CaseKeyInput{},
	"CaseKeyDetails":              store.CaseKeyDetails{},
	"KeyMoveInput":                store.KeyMoveInput{},
	"KeyHandoverInput":            store.KeyHandoverInput{},
	"KeyAmount":                   store.KeyAmount{},
	"KeyHandoverIDs":              store.KeyHandoverIDs{},
	"KeyHolder":                   domain.KeyHolder{},
	"PhoneAgreementInput":         store.PhoneAgreementInput{},
	"CrewBankAccount":             store.CrewBankAccount{},
	"PayoutExpense":               store.PayoutExpense{},
	"PayoutsInput":                store.PayoutsInput{},
	"PayoutPaidInput":             store.PayoutPaidInput{},
	"PayoutsFinishInput":          store.PayoutsFinishInput{},
	"PayNoticesInput":             store.PayNoticesInput{},
	"LaborReceiptInput":           store.LaborReceiptInput{},
	"LaborReceiptLine":            store.LaborReceiptLine{},
	"VendorCheckInput":            store.VendorCheckInput{},
	"VendorCheckLineInput":        store.VendorCheckLineInput{},
	"VendorAsk":                   store.VendorAsk{},
	"VendorCheckPayInput":         store.VendorCheckPayInput{},
	"StudioPatch":                 store.StudioPatch{},
	"StudioCostInput":             store.StudioCostInput{},
	"StudioCostMonthInput":        store.StudioCostMonthInput{},
	"DesignStepsStartInput":       store.DesignStepsStartInput{},
	"CrewWorkOrderInput":          store.CrewWorkOrderInput{},
	"WorkOrderLine":               domain.WorkOrderLine{},
	"WorkOrderStage":              domain.WorkOrderStage{},
	"CrewWorkOrderSkipInput":      store.CrewWorkOrderSkipInput{},
	"CrewWorkOrderObjectionInput": store.CrewWorkOrderObjectionInput{},
	"WorkOrderConfirmInput":       workOrderConfirmRequest{},
	"VisitAsksInput":              store.VisitAsksInput{},
	"VisitAnswersSeenInput":       store.VisitAnswersSeenInput{},
	"StandInChoiceInput":          store.StandInChoiceInput{},
	"PhoneConfirmationInput":      store.PhoneConfirmationInput{},
	"StandInPhoneInput":           store.StandInPhoneInput{},
	"StandInToldInput":            store.StandInToldInput{},
	"VisitAnswerInput":            store.VisitAnswerInput{},
	"CrewPriceAskInput":           store.CrewPriceAskInput{},
	"CrewPriceLineInput":          store.CrewPriceLineInput{},
	"CrewPricePasteInput":         store.CrewPricePasteInput{},
	"CrewPricePastedLine":         store.CrewPricePastedLine{},
	"CrewPriceCrewsInput":         store.CrewPriceCrewsInput{},
	"CrewPriceQuantitiesInput":    store.CrewPriceQuantitiesInput{},
	"CrewPriceSeen":               store.CrewPriceSeen{},
	"CrewPriceSeenInput":          store.CrewPriceSeenInput{},
	"CrewPriceUseInput":           store.CrewPriceUseInput{},
	"CrewPriceQuantity":           store.CrewPriceQuantity{},
	"CrewPriceReplyInput":         store.CrewPriceReplyInput{},
	"CrewLinePriceInput":          store.CrewLinePriceInput{},
	"DesignStepInput":             store.DesignStepInput{},
	"DesignStepUpdateInput":       store.DesignStepUpdateInput{},
	"DesignStepsDoneInput":        store.DesignStepsDoneInput{},
	"DesignStepSkipInput":         store.DesignStepSkipInput{},
	"SeenDesignDate":              store.SeenDesignDate{},
	"DesignDatesSeenInput":        store.DesignDatesSeenInput{},
	"CatalogInput":                store.CatalogInput{},
	"CatalogPriceAdjustInput":     store.CatalogPriceAdjustInput{},
	"QuoteBundleInput":            store.QuoteBundleInput{},
	"QuoteBundleNameInput":        store.QuoteBundleNameInput{},
	"PunchItemInput":              store.PunchItemInput{},
	"QuickRecordInput":            store.QuickRecordInput{},
	"SiteLogInput":                store.SiteLogInput{},
	"PunchDispatchInput":          store.PunchDispatchInput{},
	"PunchFixInput":               store.PunchFixInput{},
	"PunchRoomInput":              store.PunchRoomInput{},
	"PunchRecheckInput":           store.PunchRecheckInput{},
	"PhotoItemShotInput":          store.PhotoItemShotInput{},
	"CrewRequestInput":            store.CrewRequestInput{},
	"CrewRequestHandleInput":      store.CrewRequestHandleInput{},
	"CrewIssueInput":              store.CrewIssueInput{},
	"TakeOverInput":               store.TakeOverInput{},
	"LeaveInput":                  store.LeaveInput{},
	"CrewPhotoItemPhotosInput":    store.CrewPhotoItemPhotosInput{},
	"PaymentOutlookInput":         store.PaymentOutlookInput{},
	"ConstructionFinishedInput":   store.ConstructionFinishedInput{},
	"NoVisitNeededInput":          store.NoVisitNeededInput{},
	"DesignStageSkipInput":        store.DesignStageSkipInput{},
	"CrewPhotoItemWaivedInput":    store.CrewPhotoItemWaivedInput{},
	"WorkStandardListInput":       store.WorkStandardListInput{},
	"PhotoListInput":              store.PhotoListInput{},
	"CrewIssueReplyInput":         store.CrewIssueReplyInput{},
	"CrewFixInput":                store.CrewFixInput{},
	"CrewClaimInput":              store.CrewClaimInput{},
	"CrewClaimRecordInput":        store.CrewClaimRecordInput{},
	"CrewClaimReturnInput":        store.CrewClaimReturnInput{},
	"CrewClaimBatchRecordInput":   store.CrewClaimBatchRecordInput{},
	"SelectionInput":              store.SelectionInput{},
	"NewSelectionInput":           store.NewSelectionInput{},
	"SelectionTradeInput":         store.SelectionTradeInput{},
	"SelectionReplyInput":         store.SelectionReply{},
	"SelectionTakeBackInput":      store.SelectionTakeBackInput{},
	"SelectionChangeOrderInput":   store.SelectionChangeOrderInput{},
	"SelectionsAskedInput":        store.SelectionsAskedInput{},
	"SelectionPriceSettledInput":  store.SelectionPriceSettledInput{},
	"SelectionOrderInput":         store.SelectionOrderInput{},
	"SelectionOrdersInput":        store.SelectionOrdersInput{},
	"SelectionCrewSuppliedInput":  store.SelectionCrewSuppliedInput{},
	"SelectionLeadDaysInput":      store.SelectionLeadDaysInput{},
	"SelectionDecideByInput":      store.SelectionDecideByInput{},
	"DocumentTradesInput":         store.DocumentTradesInput{},
	"DrawingViewInput":            store.DrawingViewInput{},
	"ExpenseInput":                store.ExpenseInput{},
	"AdvanceBillInput":            store.AdvanceBillInput{},
	"CrewAssignmentInput":         store.CrewAssignmentInput{},
	"CrewShiftInput":              store.CrewShiftInput{},
	"CrewShiftUndoInput":          store.CrewShiftUndoInput{},
	"ShiftNoticeInput":            store.ShiftNoticeInput{},
	"CrewWeekLinksInput":          store.CrewWeekLinksInput{},
	"CrewDates":                   store.CrewDates{},
	"AppointmentWish":             store.AppointmentWish{},
	"CrewDatesTold":               store.CrewDatesTold{},
	"CrewDatesToldInput":          store.CrewDatesToldInput{},
	"CrewDatesUntoldInput":        store.CrewDatesUntoldInput{},
	"ScheduleDraftInput":          store.ScheduleDraftInput{},
	"TodoInput":                   store.TodoInput{},
	"DrawingReviewInput":          store.DrawingReviewInput{},
	"DrawingReviewTodosInput":     store.DrawingReviewTodosInput{},
	"AppointmentInput":            store.AppointmentInput{},
	"AppointmentReplyInput":       store.AppointmentReplyInput{},
	"RepairInput":                 store.RepairInput{},
	"DefectReportInput":           store.DefectReportInput{},
	"DefectAcceptInput":           store.DefectAcceptInput{},
	"DefectAcceptancesInput":      store.DefectAcceptancesInput{},
	"DefectDeclineInput":          store.DefectDeclineInput{},
	"DefectAnswersToldInput":      store.DefectAnswersToldInput{},
	"MeetingInput":                store.MeetingInput{},
	"DesignAgreementInput":        store.DesignAgreementInput{},
	"DesignDeliverable":           store.DesignDeliverable{},
	"ConstructionContractInput":   store.ConstructionContractInput{},
	"ContractClause":              domain.ContractClause{},
	"DesignInstallmentInput":      store.DesignInstallmentInput{},
	"ProposalInput":               store.ProposalInput{},
	"ProposalOptionInput":         store.ProposalOptionInput{},
	"ProposalSectionInput":        store.ProposalSectionInput{},
	"ProposalItemInput":           store.ProposalItemInput{},
	"ProposalColor":               store.ProposalColor{},
	"ProposalReplyInput":          store.ProposalReplyInput{},
	"SelectionOpinionInput":       store.SelectionOpinionInput{},
	"ProposalOpinionInput":        store.ProposalOpinionInput{},
	"ProposalSelectionsInput":     store.ProposalSelectionsInput{},
	"ProposalSelectionItemInput":  store.ProposalSelectionItemInput{},
	"ProposalReactionInput":       store.ProposalReactionInput{},
	"ProposalInPersonMarkInput":   store.ProposalInPersonMarkInput{},
	"ProposalInPersonChoiceInput": store.ProposalInPersonChoiceInput{},
	"SelectionInPersonInput":      store.SelectionInPersonInput{},
	"SelectionCandidateInput":     store.SelectionCandidateInput{},
	"SelectionSeenInput":          store.SelectionSeenInput{},
	"ShowroomItem":                store.ShowroomItem{},
	"HandbookChoicesInput":        store.HandbookChoicesInput{},
	"HandbookIssueInput":          store.HandbookIssueInput{},
	"NeighborNoticeInput":         store.NeighborNoticeInput{},
	"NeighborNoticeNoise":         store.NeighborNoticeNoise{},
	"NeighborNoticeGivenInput":    store.NeighborNoticeGivenInput{},
	"ShowroomTrip":                store.ShowroomTrip{},
	"AgendaMinutesInput":          store.AgendaMinutesInput{},
	"CrewDoneInput":               store.CrewDoneInput{},
	"SiteLogPhraseInput":          store.SiteLogPhraseInput{},
	"CrewRescheduleInput":         store.CrewRescheduleInput{},
	"RetentionInput":              store.RetentionInput{},
	"MilestoneTriggerInput":       store.MilestoneTriggerInput{},
	"MilestoneInput":              store.MilestoneInput{},
	"InstallmentTerms":            domain.InstallmentTerms{},
	"InstallmentTermsChange":      store.InstallmentTermsChange{},
	"InstallmentTermsInput":       store.InstallmentTermsInput{},
	"CrewContactInput":            store.CrewContactInput{},
	"WarrantyItemInput":           store.WarrantyItemInput{},
	"MeasurementInput":            store.MeasurementInput{},
	"MeasurementOpeningInput":     store.MeasurementOpeningInput{},
	"ClientErrorInput":            ClientErrorInput{},
	"ClientRequestInput":          store.ClientRequestInput{},
	"ClientRequestReplyInput":     store.ClientRequestReplyInput{},
	"CareGuideInput":              store.CareGuideInput{},
	"CrewLeftoverInput":           store.CrewLeftoverInput{},
	"CrewUnfinishedResolveInput":  store.CrewUnfinishedResolveInput{},
	"TransferReportInput":         store.TransferReportInput{},
	"TransferReportDismissInput":  store.TransferReportDismissInput{},
	"TransferBatchInput":          store.TransferBatchInput{},
	"PlanPinInput":                store.PlanPinInput{},
	"PlanPinChangeInput":          store.PlanPinChangeInput{},
	"CrewStatementReplyInput":     store.CrewStatementReplyInput{},
	"CrewAliasInput":              store.CrewAliasInput{},
	"CrewNameDismissalInput":      store.CrewNameDismissalInput{},
	"TaskSnoozeInput":             store.TaskSnoozeInput{},
	"TaskSnoozeClearInput":        store.TaskSnoozeClearInput{},
	"PaymentInput":                store.PaymentInput{},
	"PaymentDueInput":             store.PaymentDueInput{},
	"PaymentRecordUpdateInput":    store.PaymentRecordUpdateInput{},
	"PaymentRecordDeleteInput":    store.PaymentRecordDeleteInput{},
	"MarkExpensesPaidInput":       store.MarkExpensesPaidInput{},
	"DepositInput":                store.DepositInput{},
	"DepositRefundInput":          store.DepositRefundInput{},
	"CaseInput":                   store.CaseInput{},
	"NewCaseInput":                store.NewCaseInput{},
	"CaseCoverInput":              store.CaseCoverInput{},
	"ClientPhotoInput":            store.ClientPhotoInput{},
	"ClientCoverInput":            store.ClientCoverInput{},
	"WeeklyReportInput":           store.WeeklyReportInput{},
	"WeeklyReportPhotoInput":      store.WeeklyReportPhotoInput{},
	"WeeklyReportReminderInput":   store.WeeklyReportReminderInput{},
	"InvoiceInfoInput":            store.InvoiceInfoInput{},
	"ClientIntakeCreateInput":     store.ClientIntakeCreateInput{},
	"ClientIntakeInput":           store.ClientIntakeInput{},
	"IntakeMeetingInput":          store.IntakeMeetingInput{},
	"LeadPauseInput":              store.LeadPauseInput{},
	"IntakeLifestyle":             store.IntakeLifestyle{},
	"ValidUntilInput":             store.ValidUntilInput{},
	"ExtraRevisionInput":          store.ExtraRevisionInput{},
	"CrewAgreedPayInput":          store.CrewAgreedPayInput{},
	"ClientTodoDoneInput":         store.ClientTodoDoneInput{},
	"TodoAckInput":                store.TodoAckInput{},
	"CrewPayAckInput":             store.CrewPayAckInput{},
	"CrewLaborReportInput":        store.CrewLaborReportInput{},
	"CrewLaborDayInput":           store.CrewLaborDayInput{},
	"CrewScheduleLaborInput":      store.CrewScheduleLaborInput{},
	"ClientItemInput":             store.ClientItemInput{},
	"FurnishingsAddInput":         store.FurnishingsAddInput{},
	"FurnishingRef":               store.FurnishingRef{},
	"FurnishingInput":             store.FurnishingInput{},
	"ClientItemStatusInput":       store.ClientItemStatusInput{},
	"ClientItemsAskInput":         store.ClientItemsAskInput{},
	"ClientItemSizeInput":         store.ClientItemSizeInput{},
	"ClientItemSizeReplyInput":    store.ClientItemSizeReplyInput{},
	"SeenClientItemSizeInput":     store.SeenClientItemSize{},
	"ClientItemSizesUsedInput":    store.ClientItemSizesUsedInput{},
	"MaterialOrderInput":          store.MaterialOrderInput{},
	"MaterialOrdersAskedInput":    store.MaterialOrdersAskedInput{},
	"MaterialOrderAsk":            store.MaterialOrderAsk{},
	"MaterialInput":               store.MaterialInput{},
	"BorrowedPieceInput":          store.BorrowedPieceInput{},
	"BorrowedSamplesInput":        store.BorrowedSamplesInput{},
	"BorrowedSampleInput":         store.BorrowedSampleInput{},
	"ProblemResolvedInput":        store.ProblemResolvedInput{},
	"BorrowedReturnInput":         store.BorrowedReturnInput{},
	"BorrowedExtendInput":         store.BorrowedExtendInput{},
	"InspirationInput":            store.InspirationInput{},
	"InspirationBatchInput":       store.InspirationBatchInput{},
	"InspirationTagsInput":        store.InspirationTagsInput{},
	"InspirationFromPhotoInput":   store.InspirationFromPhotoInput{},
	"InspirationPicksInput":       store.InspirationPicksInput{},
	"PortfolioPhotoRef":           store.PortfolioPhotoRef{},
	"PortfolioItemInput":          store.PortfolioItemInput{},
	"PortfolioWorkInput":          store.PortfolioWorkInput{},
	"PortfolioWorkCreateInput":    store.PortfolioWorkCreateInput{},
	"PortfolioAgreementInput":     store.PortfolioAgreementInput{},
	"PortfolioOrderInput":         store.PortfolioOrderInput{},
	"PortfolioSendInput":          store.PortfolioSendInput{},
	"ClientFeedbackInput":         store.ClientFeedbackInput{},
	"HandoverItemInput":           store.HandoverItemInput{},
	"BeforeAfterPairInput":        store.BeforeAfterPairInput{},
	"BeforeAfterOrderInput":       store.BeforeAfterOrderInput{},
	"SpotPhotoInput":              store.SpotPhotoInput{},
	"PhotoSpotInput":              store.PhotoSpotInput{},
	"PhotoDimensionsInput":        store.PhotoDimensionsInput{},
	"PhotoDimensionsCopyInput":    store.PhotoDimensionsCopyInput{},
	"DimensionLine":               store.DimensionLine{},
	"PhotoSpotNameInput":          store.PhotoSpotNameInput{},
	"PhotoSpotPhotoInput":         store.PhotoSpotPhotoInput{},
	"CrewInsuranceInput":          store.CrewInsuranceInput{},
	"AwayPeriodInput":             store.AwayPeriodInput{},
	"AwaySentInput":               store.AwaySentInput{},
	"StopNoticeInput":             store.StopNoticeInput{},
	"StopNoticeSentInput":         store.StopNoticeSentInput{},
	"BankStatementInput":          store.BankStatementInput{},
	"CrewHandoffHiddenInput":      store.CrewHandoffHiddenInput{},
	"TodoBulkInput":               store.TodoBulkInput{},
	"TodoTemplateInput":           store.TodoTemplateInput{},
	"TodoTemplateItemInput":       store.TodoTemplateItem{},
	"ClientRefundInput":           store.ClientRefundInput{},
	"ClientRefundDeleteInput":     store.ClientRefundDeleteInput{},
	"VisitsCalledOffInput":        store.VisitsCalledOffInput{},
	"CancelAcceptanceInput":       store.CancelAcceptanceInput{},
	"ClientRefundInvoiceInput":    store.ClientRefundInvoiceInput{},
	"CrewDoneConfirmInput":        store.CrewDoneConfirmInput{},
	"CrewReworkInput":             store.CrewReworkInput{},
	"CrewReworkDoneInput":         store.CrewReworkDoneInput{},
	"NeedInput":                   store.NeedInput{},
	"NeedsInput":                  store.NeedsInput{},
	"NeedStatusInput":             store.NeedStatusInput{},
	"NeedLandingInput":            store.NeedLandingInput{},
	"ListNoteInput":               store.ListNoteInput{},
	"NeedAdditionInput":           store.NeedAddition{},
	"ConfirmNeedsInput":           confirmNeedsRequest{},
	"AskNeedsChangeInput":         askNeedsChangeRequest{},
	"CabinetInput":                store.CabinetSpec{},
	"CabinetsInput":               store.CabinetsInput{},
	"LightInput":                  store.LightSpec{},
	"LightsInput":                 store.LightsInput{},
	"LightAdditionInput":          store.LightAddition{},
	"ConfirmLightsInput":          confirmLightsRequest{},
	"AskLightsChangeInput":        askLightsChangeRequest{},
	"DoorInput":                   store.DoorSpec{},
	"DoorsInput":                  store.DoorsInput{},
	"DoorAdditionInput":           store.DoorAddition{},
	"ConfirmDoorsInput":           confirmDoorsRequest{},
	"AskDoorsChangeInput":         askDoorsChangeRequest{},
	"AirconInput":                 store.AirconSpec{},
	"AirconsInput":                store.AirconsInput{},
	"AirconAdditionInput":         store.AirconAddition{},
	"ConfirmAirconsInput":         confirmAirconsRequest{},
	"AskAirconsChangeInput":       askAirconsChangeRequest{},
	"SurfaceFinishInput":          store.SurfaceFinishSpec{},
	"SurfaceInput":                store.SurfaceInput{},
	"SurfacesInput":               store.SurfacesInput{},
	"CabinetAdditionInput":        store.CabinetAddition{},
	"ConfirmCabinetsInput":        confirmCabinetsRequest{},
	"AskCabinetsChangeInput":      askCabinetsChangeRequest{},
	"UnneededItemsInput":          store.UnneededItemsInput{},
	"LaterItemsInput":             store.LaterItemsInput{},
	"ClientLimitInput":            store.ClientLimitInput{},
	"MoveInShownInput":            store.MoveInShownInput{},
	"MoveInItemInput":             store.MoveInItemInput{},
	"ArrangementInput":            store.ArrangementInput{},
	"ArrangementDoneInput":        store.ArrangementDoneInput{},
	"DrawingSheetInput":           store.DrawingSheetInput{},
	"DrawingPickInput":            store.DrawingPickInput{},
	"DrawingReminderInput":        store.DrawingReminderInput{},
	"LaterItemInput":              store.LaterItemInput{},
	"LeftOutItem":                 domain.LeftOutItem{},
	"OutletInput":                 store.OutletSpec{},
	"OutletsInput":                store.OutletsInput{},
	"OutletAdditionInput":         store.OutletAddition{},
	"ConfirmOutletsInput":         confirmOutletsRequest{},
	"AskOutletsChangeInput":       askOutletsChangeRequest{},
	"CrewChangesSeenInput":        crewChangesSeenRequest{},
	"EstimateInput":               store.EstimateInput{},
	"EstimateLineInput":           store.EstimateLine{},
	"AgendaOwnLineInput":          store.AgendaOwnLineInput{},
	"AgendaLineInput":             store.AgendaLineInput{},
	"AgendaPick":                  store.AgendaPick{},
	"AgendaPicksInput":            store.AgendaPicksInput{},
	"FirstMeetingAnswer":          store.FirstMeetingAnswer{},
	"FirstMeetingQuestionInput":   store.FirstMeetingQuestionInput{},
	"FirstMeetingRetireInput":     store.FirstMeetingRetireInput{},
	"FirstMeetingApplyInput":      store.FirstMeetingApplyInput{},
	"FirstMeetingPhoto":           store.FirstMeetingPhoto{},
	"FirstMeetingPhotosInput":     store.FirstMeetingPhotosInput{},
	"BelongingsInput":             store.BelongingsInput{},
	"CabinetHoldsInput":           store.CabinetHoldsInput{},
	"CabinetsHoldInput":           store.CabinetsHoldInput{},
}

var (
	frontendInputLine = regexp.MustCompile(`only<(\w+)>\(\{([^}]*)\}\)`)
	frontendInputKey  = regexp.MustCompile(`(\w+):\s*true`)
)

func jsonFieldNames(value any) []string {
	names := []string{}
	kind := reflect.TypeOf(value)
	for i := range kind.NumField() {
		field := kind.Field(i)
		if field.Anonymous {
			names = append(names, jsonFieldNames(reflect.Zero(field.Type).Interface())...)
			continue
		}
		name, _, _ := strings.Cut(field.Tag.Get("json"), ",")
		if name != "" && name != "-" {
			names = append(names, name)
		}
	}
	sort.Strings(names)
	return names
}

func TestFrontendInputFieldsMatchBackend(t *testing.T) {
	t.Parallel()
	matches := [][]string{}
	for _, file := range []string{"inputs.ts", "pageInputs.ts", "shareInputs.ts", "portfolioInputs.ts"} {
		source, err := fs.ReadFile(os.DirFS("../../../frontend/src/api"), file)
		if errors.Is(err, fs.ErrNotExist) {
			t.Skip("frontend sources are not checked out")
		}
		if err != nil {
			t.Fatal(err)
		}
		matches = append(matches, frontendInputLine.FindAllStringSubmatch(string(source), -1)...)
	}
	if len(matches) != len(frontendInputTypes) {
		t.Fatalf("the frontend declares %d inputs, test knows %d: update frontendInputTypes", len(matches), len(frontendInputTypes))
	}
	for _, match := range matches {
		backend, ok := frontendInputTypes[match[1]]
		if !ok {
			t.Fatalf("no backend type mapped for %s", match[1])
		}
		sent := []string{}
		for _, key := range frontendInputKey.FindAllStringSubmatch(match[2], -1) {
			sent = append(sent, key[1])
		}
		sort.Strings(sent)
		if want := jsonFieldNames(backend); !reflect.DeepEqual(sent, want) {
			t.Errorf("%s: frontend sends %v, backend accepts %v", match[1], sent, want)
		}
	}
}

func TestFrontendFirstMeetingQuestionsMatchBackend(t *testing.T) {
	t.Parallel()
	source, err := os.ReadFile("../../../frontend/src/lib/firstMeeting.ts")
	if errors.Is(err, fs.ErrNotExist) {
		t.Skip("frontend sources are not checked out")
	}
	if err != nil {
		t.Fatal(err)
	}
	asked := []string{}
	for _, key := range regexp.MustCompile(`\{ key: '(\w+)', topic:`).FindAllSubmatch(source, -1) {
		asked = append(asked, string(key[1]))
	}
	known := slices.Clone(store.FirstMeetingQuestions)
	slices.Sort(known)
	slices.Sort(asked)
	if !slices.Equal(asked, known) {
		t.Errorf("firstMeeting.ts asks %v, backend accepts %v", asked, known)
	}
}

func TestFrontendIntakeChoicesMatchBackend(t *testing.T) {
	t.Parallel()
	source, err := os.ReadFile("../../../frontend/src/lib/intakeLifestyle.ts")
	if errors.Is(err, fs.ErrNotExist) {
		t.Skip("frontend sources are not checked out")
	}
	if err != nil {
		t.Fatal(err)
	}
	for _, key := range store.IntakeKeepOptions {
		if label := store.IntakeKeepLabels[key]; label == "" || !strings.Contains(string(source), "{ key: '"+key+"', label: '"+label+"' }") {
			t.Errorf("keep option %s is labelled %q in the backend only", key, label)
		}
	}
	for _, key := range store.IntakeRoomOptions {
		if label := store.IntakeRoomLabels[key]; label == "" || !strings.Contains(string(source), "{ key: '"+key+"', label: '"+label+"' }") {
			t.Errorf("room option %s is labelled %q in the backend only", key, label)
		}
	}
	for name, want := range map[string][]string{
		"roomOptions": store.IntakeRoomOptions, "petOptions": store.IntakePetOptions, "cookingOptions": store.IntakeCookingOptions, "storageOptions": store.IntakeStorageOptions,
		"keepOptions": store.IntakeKeepOptions, "styleOptions": store.IntakeStyleOptions,
	} {
		block := regexp.MustCompile(name + `: IntakeOption\[\] = \[([^\]]*)\]`).FindSubmatch(source)
		if block == nil {
			t.Errorf("%s is missing in intakeLifestyle.ts", name)
			continue
		}
		got := []string{}
		for _, key := range regexp.MustCompile(`key: '(\w+)'`).FindAllSubmatch(block[1], -1) {
			got = append(got, string(key[1]))
		}
		if !slices.Equal(got, want) {
			t.Errorf("%s = %v, backend accepts %v", name, got, want)
		}
	}
}

func TestFrontendStorageChoicesMatchBackend(t *testing.T) {
	t.Parallel()
	holds := make([]string, len(store.AllCabinetHolds))
	for i, use := range store.AllCabinetHolds {
		holds[i] = string(use)
	}
	sources := os.DirFS("../../../frontend/src/lib")
	for file, known := range map[string][]string{"cabinetHolds.ts": holds, "belongings.ts": store.BelongingKeys} {
		source, err := fs.ReadFile(sources, file)
		if errors.Is(err, fs.ErrNotExist) {
			t.Skip("frontend sources are not checked out")
		}
		if err != nil {
			t.Fatal(err)
		}
		offered := []string{}
		for _, key := range regexp.MustCompile(`\{ key: '(\w+)', label:`).FindAllSubmatch(source, -1) {
			offered = append(offered, string(key[1]))
		}
		known = slices.Clone(known)
		slices.Sort(known)
		slices.Sort(offered)
		if !slices.Equal(known, offered) {
			t.Errorf("%s offers %v, the backend knows %v", file, offered, known)
		}
	}
}
