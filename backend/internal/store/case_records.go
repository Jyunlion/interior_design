package store

import (
	"context"
	"slices"
)

const casesPerExportBatch = 25

type CaseRecords struct {
	Quotes         []Quote            `json:"quotes"`
	ChangeOrders   []ChangeOrder      `json:"changeOrders"`
	Payments       []PaymentMilestone `json:"payments"`
	SiteLogs       []SiteLog          `json:"siteLogs"`
	Selections     []Selection        `json:"selections"`
	Expenses       []Expense          `json:"expenses"`
	PunchItems     []PunchItem        `json:"punchItems"`
	Schedule       []CrewAssignment   `json:"schedule"`
	Todos          []Todo             `json:"todos"`
	FinishChanges  []FinishChange     `json:"finishChanges"`
	Signatures     []Signature        `json:"signatures"`
	Repairs        []RepairRequest    `json:"repairs"`
	Documents      []CaseDocument     `json:"documents"`
	Meetings       []MeetingNote      `json:"meetings"`
	DesignFees     []PaymentMilestone `json:"designFees"`
	WarrantyItems  []WarrantyItem     `json:"warrantyItems"`
	ClientRequests []ClientRequest    `json:"clientRequests"`
	Settlements    []SettlementRecord `json:"settlements"`
	Deposits       []Deposit          `json:"deposits"`
	Appointments   []Appointment      `json:"appointments"`
	CrewRequests   []CrewRequest      `json:"crewRequests"`
	CrewIssues     []CrewIssue        `json:"crewIssues"`
	Measurements   []Measurement      `json:"measurements"`
	CrewClaims     []CrewClaim        `json:"crewClaims"`
	ClientItems    []ClientItem       `json:"clientItems"`
	BeforeAfter    []BeforeAfterPair  `json:"beforeAfter"`
	ClientFeedback []ClientFeedback   `json:"clientFeedback"`
	HandoverItems  []HandoverItem     `json:"handoverItems"`
	StopNotices    []CaseStopNotice   `json:"stopNotices"`
	ClientRefunds  []ClientRefund     `json:"clientRefunds"`
	MaterialOrders []MaterialOrder    `json:"materialOrders"`
	Proposals      []Proposal         `json:"proposals"`

	DesignAgreements []DesignAgreement `json:"designAgreements"`
	DesignSteps      []DesignStep      `json:"designSteps"`
	Estimates        []Estimate        `json:"estimates"`

	Needs             []Need             `json:"needs"`
	NeedConfirmations []NeedConfirmation `json:"needConfirmations"`

	Outlets             []Outlet             `json:"outlets"`
	OutletConfirmations []OutletConfirmation `json:"outletConfirmations"`

	Cabinets             []Cabinet             `json:"cabinets"`
	CabinetConfirmations []CabinetConfirmation `json:"cabinetConfirmations"`
	Lights               []Light               `json:"lights"`
	Doors                []Door                `json:"doors"`
	Aircons              []Aircon              `json:"aircons"`
	LightConfirmations   []LightConfirmation   `json:"lightConfirmations"`
	DoorConfirmations    []DoorConfirmation    `json:"doorConfirmations"`
	AirconConfirmations  []AirconConfirmation  `json:"airconConfirmations"`
	Surfaces             []SurfaceFinish       `json:"surfaces"`
	ListAsks             []CaseListAsk         `json:"listAsks"`

	CrewPhotoItems []CaseCrewPhotoItem `json:"crewPhotoItems"`
	PhotoSpots     []PhotoSpot         `json:"photoSpots"`

	PhotoDimensions []PhotoDimensions `json:"photoDimensions"`

	DrawingViews []CrewDrawingView `json:"drawingViews"`

	SelectionTakeBacks []SelectionTakeBack `json:"selectionTakeBacks"`

	CrewPrices []CrewPriceRequest `json:"crewPrices"`
	VisitAsks  []CaseVisitAsk     `json:"visitAsks"`

	ConstructionContracts []ConstructionContract `json:"constructionContracts"`

	MeetingAgenda []AgendaEdit `json:"meetingAgenda"`

	FirstMeetingAnswers []FirstMeetingRecord `json:"firstMeetingAnswers"`

	Belongings Belongings `json:"belongings,omitempty"`

	WeeklyReports []WeeklyReport `json:"weeklyReports"`

	CancelledAcceptances []CancelledAcceptance `json:"cancelledAcceptances"`

	DefectReports []DefectReport `json:"defectReports"`

	FamilyOpinions []FamilyOpinion `json:"familyOpinions"`

	NeedLandings []NeedLanding `json:"needLandings"`
}

type caseRecordSets struct {
	quotes         byCase[Quote]
	changeOrders   byCase[ChangeOrder]
	payments       byCase[PaymentMilestone]
	siteLogs       byCase[SiteLog]
	selections     byCase[Selection]
	expenses       byCase[Expense]
	punchItems     byCase[PunchItem]
	schedule       byCase[CrewAssignment]
	todos          byCase[Todo]
	finishChanges  byCase[FinishChange]
	signatures     byCase[Signature]
	repairs        byCase[RepairRequest]
	documents      byCase[CaseDocument]
	meetings       byCase[MeetingNote]
	designFees     byCase[PaymentMilestone]
	warrantyItems  byCase[WarrantyItem]
	clientRequests byCase[ClientRequest]
	settlements    byCase[SettlementRecord]
	deposits       byCase[Deposit]
	appointments   byCase[Appointment]
	crewRequests   byCase[CrewRequest]
	crewIssues     byCase[CrewIssue]
	measurements   byCase[Measurement]
	crewClaims     byCase[CrewClaim]
	clientItems    byCase[ClientItem]
	beforeAfter    byCase[BeforeAfterPair]
	clientFeedback byCase[ClientFeedback]
	handoverItems  byCase[HandoverItem]
	stopNotices    byCase[CaseStopNotice]
	clientRefunds  byCase[ClientRefund]
	materialOrders byCase[MaterialOrder]
	proposals      byCase[Proposal]

	designAgreements byCase[DesignAgreement]
	contracts        byCase[ConstructionContract]
	designSteps      byCase[DesignStep]
	estimates        byCase[Estimate]

	needs               byCase[Need]
	needConfirmations   byCase[NeedConfirmation]
	outlets             byCase[Outlet]
	outletConfirmations byCase[OutletConfirmation]

	cabinets             byCase[Cabinet]
	cabinetConfirmations byCase[CabinetConfirmation]
	lights               byCase[Light]
	doors                byCase[Door]
	aircons              byCase[Aircon]
	lightConfirmations   byCase[LightConfirmation]
	doorConfirmations    byCase[DoorConfirmation]
	airconConfirmations  byCase[AirconConfirmation]
	surfaces             byCase[SurfaceFinish]
	listAsks             byCase[CaseListAsk]
	crewPhotoItems       byCase[CaseCrewPhotoItem]
	photoSpots           byCase[PhotoSpot]
	photoDimensions      byCase[PhotoDimensions]
	drawingViews         byCase[CrewDrawingView]

	selectionTakeBacks byCase[SelectionTakeBack]
	crewPrices         byCase[CrewPriceRequest]
	visitAsks          byCase[CaseVisitAsk]
	meetingAgenda      byCase[AgendaEdit]
	firstMeeting       byCase[FirstMeetingRecord]
	belongings         map[int64]Belongings
	weeklyReports      byCase[WeeklyReport]

	cancelledAcceptances byCase[CancelledAcceptance]
	defectReports        byCase[DefectReport]
	familyOpinions       byCase[FamilyOpinion]
	needLandings         byCase[NeedLanding]
}

func (s *Store) CaseRecords(ctx context.Context, c Case) (CaseRecords, error) {
	sets, err := s.loadCaseRecordSets(ctx, oneCase(c.ID), map[int64]Case{c.ID: c})
	if err != nil {
		return CaseRecords{}, err
	}
	return sets.of(c.ID), nil
}

func (s *Store) EachCaseExport(ctx context.Context, visit func(CaseWithSummary, CaseRecords) error) error {
	var cases []CaseWithSummary
	for _, archived := range []bool{false, true} {
		listed, err := s.ListCases(ctx, archived)
		if err != nil {
			return err
		}
		cases = append(cases, listed...)
	}
	for batch := range slices.Chunk(cases, casesPerExportBatch) {
		if err := s.exportCaseBatch(ctx, batch, visit); err != nil {
			return err
		}
		ctx = withoutQueryCount(ctx)
	}
	return nil
}

func (s *Store) exportCaseBatch(ctx context.Context, batch []CaseWithSummary, visit func(CaseWithSummary, CaseRecords) error) error {
	ids := make([]int64, len(batch))
	byID := make(map[int64]Case, len(batch))
	for i, c := range batch {
		ids[i], byID[c.ID] = c.ID, c.Case
	}
	sets, err := s.loadCaseRecordSets(ctx, someCases(ids), byID)
	if err != nil {
		return err
	}
	for _, c := range batch {
		if err := visit(c, sets.of(c.ID)); err != nil {
			return err
		}
	}
	return nil
}

func (s *Store) loadCaseRecordSets(ctx context.Context, scope caseScope, cases map[int64]Case) (caseRecordSets, error) {
	var sets caseRecordSets
	loaders := []func() error{
		func() (err error) { sets.quotes, err = s.listQuotes(ctx, scope); return err },
		func() (err error) { sets.changeOrders, err = s.listChangeOrders(ctx, scope); return err },
		func() error {
			milestones, err := s.listMilestonesIn(ctx, scope, MilestoneConstruction, MilestoneDesign)
			sets.payments, sets.designFees = milestones[MilestoneConstruction], milestones[MilestoneDesign]
			return err
		},
		func() (err error) { sets.siteLogs, err = s.listSiteLogs(ctx, scope); return err },
		func() (err error) { sets.selections, err = s.listSelections(ctx, scope); return err },
		func() (err error) { sets.expenses, err = s.listExpenses(ctx, scope); return err },
		func() (err error) { sets.punchItems, err = s.listPunchItems(ctx, scope); return err },
		func() (err error) { sets.schedule, err = s.listCaseSchedules(ctx, scope); return err },
		func() (err error) { sets.todos, err = s.listTodos(ctx, scope); return err },
		func() (err error) { sets.finishChanges, err = s.listFinishChanges(ctx, scope); return err },
		func() (err error) { sets.signatures, err = s.listCaseSignatures(ctx, scope); return err },
		func() (err error) { sets.repairs, err = s.listRepairs(ctx, scope); return err },
		func() (err error) { sets.documents, err = s.listDocuments(ctx, scope); return err },
		func() (err error) { sets.meetings, err = s.listMeetings(ctx, scope); return err },
		func() (err error) { sets.warrantyItems, err = s.listWarrantyItems(ctx, scope, cases); return err },
		func() (err error) { sets.clientRequests, err = s.listClientRequests(ctx, scope); return err },
		func() (err error) { sets.settlements, err = s.listSettlements(ctx, scope); return err },
		func() (err error) { sets.deposits, err = s.listDeposits(ctx, scope); return err },
		func() (err error) { sets.appointments, err = s.listAppointments(ctx, scope); return err },
		func() (err error) { sets.crewRequests, err = s.listCrewRequests(ctx, scope); return err },
		func() (err error) { sets.crewIssues, err = s.listCrewIssues(ctx, scope); return err },
		func() (err error) { sets.measurements, err = s.listMeasurements(ctx, scope); return err },
		func() (err error) { sets.crewClaims, err = s.listCrewClaims(ctx, scope); return err },
		func() (err error) { sets.clientItems, err = s.listClientItems(ctx, scope); return err },
		func() (err error) { sets.beforeAfter, err = s.listBeforeAfterPairs(ctx, scope); return err },
		func() (err error) { sets.photoSpots, err = s.listPhotoSpots(ctx, scope); return err },
		func() (err error) { sets.photoDimensions, err = s.listPhotoDimensions(ctx, scope); return err },
		func() (err error) { sets.clientFeedback, err = s.listClientFeedback(ctx, scope); return err },
		func() (err error) { sets.handoverItems, err = s.listHandoverItems(ctx, scope); return err },
		func() (err error) { sets.stopNotices, err = s.listCaseStopNotices(ctx, scope); return err },
		func() (err error) { sets.clientRefunds, err = s.listClientRefunds(ctx, scope); return err },
		func() (err error) { sets.materialOrders, err = s.listMaterialOrders(ctx, scope); return err },
		func() (err error) { sets.proposals, err = s.listProposals(ctx, scope); return err },
		func() (err error) { sets.designAgreements, err = s.listDesignAgreements(ctx, scope); return err },
		func() (err error) { sets.contracts, err = s.listConstructionContracts(ctx, scope); return err },
		func() (err error) { sets.designSteps, err = s.listDesignSteps(ctx, scope); return err },
		func() (err error) { sets.estimates, err = s.listEstimates(ctx, scope); return err },
		func() (err error) { sets.needs, err = s.listNeeds(ctx, scope); return err },
		func() (err error) { sets.needConfirmations, err = s.listNeedConfirmations(ctx, scope); return err },
		func() (err error) { sets.outlets, err = s.listOutlets(ctx, scope); return err },
		func() (err error) { sets.outletConfirmations, err = s.listOutletConfirmations(ctx, scope); return err },
		func() (err error) { sets.crewPrices, err = s.listCrewPrices(ctx, scope); return err },
		func() (err error) { sets.visitAsks, err = s.listVisitAsks(ctx, scope); return err },
		func() (err error) { sets.cabinets, err = s.listCabinets(ctx, scope); return err },
		func() (err error) {
			sets.cabinetConfirmations, err = s.listCabinetConfirmations(ctx, scope)
			return err
		},
		func() (err error) { sets.lights, err = s.listLights(ctx, scope); return err },
		func() (err error) { sets.doors, err = s.listDoors(ctx, scope); return err },
		func() (err error) { sets.aircons, err = s.listAircons(ctx, scope); return err },
		func() (err error) { sets.lightConfirmations, err = s.listLightConfirmations(ctx, scope); return err },
		func() (err error) { sets.doorConfirmations, err = s.listDoorConfirmations(ctx, scope); return err },
		func() (err error) { sets.airconConfirmations, err = s.listAirconConfirmations(ctx, scope); return err },
		func() (err error) { sets.surfaces, err = s.listSurfaceFinishes(ctx, scope); return err },
		func() (err error) { sets.listAsks, err = s.listClientListAsks(ctx, scope); return err },
		func() (err error) { sets.crewPhotoItems, err = s.listCrewPhotoItems(ctx, scope); return err },
		func() (err error) { sets.drawingViews, err = s.listCrewDrawingViews(ctx, scope); return err },
		func() (err error) { sets.selectionTakeBacks, err = s.listSelectionTakeBacks(ctx, scope); return err },
		func() (err error) { sets.meetingAgenda, err = s.listAgendaEdits(ctx, scope); return err },
		func() (err error) { sets.firstMeeting, err = s.listFirstMeetingAnswers(ctx, scope); return err },
		func() (err error) { sets.belongings, err = s.listBelongings(ctx, scope); return err },
		func() (err error) { sets.weeklyReports, err = s.listWeeklyReports(ctx, scope); return err },
		func() (err error) { sets.defectReports, err = s.listDefectReports(ctx, scope); return err },
		func() (err error) { sets.familyOpinions, err = s.listFamilyOpinions(ctx, scope); return err },
		func() (err error) { sets.needLandings, err = s.listNeedLandings(ctx, scope); return err },
		func() (err error) {
			sets.cancelledAcceptances, err = s.listCancelledAcceptances(ctx, scope)
			return err
		},
	}
	for _, load := range loaders {
		if err := load(); err != nil {
			return caseRecordSets{}, err
		}
	}
	return sets, nil
}

func (sets caseRecordSets) of(caseID int64) CaseRecords {
	return CaseRecords{
		Quotes:         sets.quotes.of(caseID),
		ChangeOrders:   sets.changeOrders.of(caseID),
		Payments:       sets.payments.of(caseID),
		SiteLogs:       sets.siteLogs.of(caseID),
		Selections:     sets.selections.of(caseID),
		Expenses:       sets.expenses.of(caseID),
		PunchItems:     sets.punchItems.of(caseID),
		Schedule:       sets.schedule.of(caseID),
		Todos:          sets.todos.of(caseID),
		FinishChanges:  sets.finishChanges.of(caseID),
		Signatures:     sets.signatures.of(caseID),
		Repairs:        sets.repairs.of(caseID),
		Documents:      sets.documents.of(caseID),
		Meetings:       sets.meetings.of(caseID),
		DesignFees:     sets.designFees.of(caseID),
		WarrantyItems:  sets.warrantyItems.of(caseID),
		ClientRequests: sets.clientRequests.of(caseID),
		Settlements:    sets.settlements.of(caseID),
		Deposits:       sets.deposits.of(caseID),
		Appointments:   sets.appointments.of(caseID),
		CrewRequests:   sets.crewRequests.of(caseID),
		CrewIssues:     sets.crewIssues.of(caseID),
		Measurements:   sets.measurements.of(caseID),
		CrewClaims:     sets.crewClaims.of(caseID),
		ClientItems:    sets.clientItems.of(caseID),
		BeforeAfter:    sets.beforeAfter.of(caseID),
		ClientFeedback: sets.clientFeedback.of(caseID),
		HandoverItems:  sets.handoverItems.of(caseID),
		StopNotices:    sets.stopNotices.of(caseID),
		ClientRefunds:  sets.clientRefunds.of(caseID),
		MaterialOrders: sets.materialOrders.of(caseID),
		Proposals:      sets.proposals.of(caseID),

		DesignAgreements: sets.designAgreements.of(caseID),
		DesignSteps:      sets.designSteps.of(caseID),
		Estimates:        sets.estimates.of(caseID),

		Needs:               sets.needs.of(caseID),
		NeedConfirmations:   sets.needConfirmations.of(caseID),
		Outlets:             sets.outlets.of(caseID),
		OutletConfirmations: sets.outletConfirmations.of(caseID),

		Cabinets:             sets.cabinets.of(caseID),
		CabinetConfirmations: sets.cabinetConfirmations.of(caseID),
		Lights:               sets.lights.of(caseID),
		Doors:                sets.doors.of(caseID),
		Aircons:              sets.aircons.of(caseID),
		LightConfirmations:   sets.lightConfirmations.of(caseID),
		DoorConfirmations:    sets.doorConfirmations.of(caseID),
		AirconConfirmations:  sets.airconConfirmations.of(caseID),
		Surfaces:             sets.surfaces.of(caseID),
		ListAsks:             sets.listAsks.of(caseID),
		CrewPhotoItems:       sets.crewPhotoItems.of(caseID),
		PhotoSpots:           sets.photoSpots.of(caseID),
		PhotoDimensions:      sets.photoDimensions.of(caseID),
		DrawingViews:         sets.drawingViews.of(caseID),

		SelectionTakeBacks: sets.selectionTakeBacks.of(caseID),
		CrewPrices:         sets.crewPrices.of(caseID),
		VisitAsks:          sets.visitAsks.of(caseID),
		MeetingAgenda:      sets.meetingAgenda.of(caseID),

		FirstMeetingAnswers: sets.firstMeeting.of(caseID),
		Belongings:          sets.belongings[caseID],

		ConstructionContracts: sets.contracts.of(caseID),

		WeeklyReports: sets.weeklyReports.of(caseID),

		CancelledAcceptances: sets.cancelledAcceptances.of(caseID),
		DefectReports:        sets.defectReports.of(caseID),
		FamilyOpinions:       sets.familyOpinions.of(caseID),
		NeedLandings:         sets.needLandings.of(caseID),
	}
}
