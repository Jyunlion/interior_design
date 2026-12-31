package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type CaseInput struct {
	Name           string   `json:"name"`
	ClientName     string   `json:"clientName"`
	ClientPhone    string   `json:"clientPhone"`
	Address        string   `json:"address"`
	AreaPing       float64  `json:"areaPing"`
	NeedsPermit    bool     `json:"needsPermit"`
	PermitStage    string   `json:"permitStage"`
	Notes          string   `json:"notes"`
	WarrantyStart  string   `json:"warrantyStart"`
	WarrantyMonths int      `json:"warrantyMonths"`
	StartOn        string   `json:"startOn"`
	FinishOn       string   `json:"finishOn"`
	SiteRules      string   `json:"siteRules"`
	OffWeekdays    []int    `json:"offWeekdays"`
	WorkOnHolidays bool     `json:"workOnHolidays"`
	ExtraOffDates  []string `json:"extraOffDates"`
	WorkHours      string   `json:"workHours"`
	Budget         int64    `json:"budget"`
}

type Case struct {
	ID int64 `json:"id"`
	CaseInput
	CreatedAt             time.Time            `json:"createdAt"`
	UpdatedAt             time.Time            `json:"updatedAt"`
	ArchivedAt            *time.Time           `json:"archivedAt"`
	ArchiveReason         string               `json:"archiveReason,omitempty"`
	AcceptedAt            *time.Time           `json:"acceptedAt"`
	AcceptedBy            string               `json:"acceptedBy"`
	AcceptanceSigned      bool                 `json:"acceptanceSigned"`
	HandoverSignedAt      *time.Time           `json:"handoverSignedAt"`
	WarrantyCheckinSentAt *time.Time           `json:"warrantyCheckinSentAt"`
	Warranty              *domain.Warranty     `json:"warranty"`
	InvoiceInfo           *InvoiceInfo         `json:"invoiceInfo"`
	WorkCalendar          *domain.WorkCalendar `json:"workCalendar,omitempty"`
	PaymentOutlookHidden  bool                 `json:"paymentOutlookHidden,omitempty"`
	Sample                bool                 `json:"sample,omitempty"`

	noticeOffDays []domain.OffDay
}

type CaseSummary struct {
	ConfirmedQuoteTotal  int64   `json:"confirmedQuoteTotal"`
	ApprovedChangeTotal  int64   `json:"approvedChangeTotal"`
	PendingChangeTotal   int64   `json:"pendingChangeTotal"`
	ContractTotal        int64   `json:"contractTotal"`
	ContractTax          int64   `json:"contractTax"`
	TaxRate              int     `json:"taxRate"`
	ChangeOrderPercent   float64 `json:"changeOrderPercent"`
	ChangeOrderWarning   bool    `json:"changeOrderWarning"`
	PaidTotal            int64   `json:"paidTotal"`
	OverduePaymentsCount int     `json:"overduePaymentsCount"`
	SignedDocumentsCount int     `json:"signedDocumentsCount"`
	OpenPunchItems       int     `json:"openPunchItems"`
	PendingSelections    int     `json:"pendingSelections"`
	ExpenseTotal         int64   `json:"expenseTotal,omitempty"`
	OverdueTodos         int     `json:"overdueTodos,omitempty"`
	TodosDue             int     `json:"todosDue,omitempty"`
	OpenRepairs          int     `json:"openRepairs,omitempty"`
	OpenDefectReports    int     `json:"openDefectReports,omitempty"`
	ChangeReplyOverdue   int     `json:"changeReplyOverdue,omitempty"`
	DesignFeeTotal       int64   `json:"designFeeTotal,omitempty"`
	DesignPaidTotal      int64   `json:"designPaidTotal,omitempty"`
	RetentionDue         int     `json:"retentionDue,omitempty"`
	BillingReady         int     `json:"billingReady,omitempty"`
	QuoteWaitingDays     *int    `json:"quoteWaitingDays"`
	ClientTodos          int     `json:"clientTodos,omitempty"`
	OverdueClientTodos   int     `json:"overdueClientTodos,omitempty"`
	ClientRemindsDue     int     `json:"clientRemindsDue,omitempty"`
	ClientRemindsExpired int     `json:"clientRemindsExpired,omitempty"`
	OpenClientRequests   int     `json:"openClientRequests,omitempty"`

	OpenQuoteQuestions     int `json:"openQuoteQuestions,omitempty"`
	OpenAgreementQuestions int `json:"openAgreementQuestions,omitempty"`
	OpenContractQuestions  int `json:"openContractQuestions,omitempty"`
	OpenSelectionQuestions int `json:"openSelectionQuestions,omitempty"`
	OpenDrawingQuestions   int `json:"openDrawingQuestions,omitempty"`
	OpenMeetingQuestions   int `json:"openMeetingQuestions,omitempty"`

	OpenSettlementQuestions int `json:"openSettlementQuestions,omitempty"`

	QuestionedDrawings []int64 `json:"-"`
	QuestionedMeetings []int64 `json:"-"`

	DepositsOutstanding int64 `json:"depositsOutstanding,omitempty"`
	OverdueDeposits     int   `json:"overdueDeposits,omitempty"`
	OpenCrewRequests    int   `json:"openCrewRequests,omitempty"`
	AppointmentRequests int   `json:"appointmentRequests,omitempty"`

	PaymentOverdueDays        int `json:"paymentOverdueDays,omitempty"`
	PaymentOverdueCount       int `json:"paymentOverdueCount,omitempty"`
	OverdueTransferReported   int `json:"overdueTransferReported,omitempty"`
	PendingTransferReports    int `json:"pendingTransferReports,omitempty"`
	DepositsMissingRefundDate int `json:"depositsMissingRefundDate,omitempty"`
	PendingCrewClaims         int `json:"pendingCrewClaims,omitempty"`
	OverdueCrewReports        int `json:"overdueCrewReports,omitempty"`
	ClientItemsDue            int `json:"clientItemsDue,omitempty"`
	DrawingsWaiting           int `json:"drawingsWaiting,omitempty"`
	DrawingRemindsDue         int `json:"drawingRemindsDue,omitempty"`
	DrawingRemindsBlocking    int `json:"drawingRemindsBlocking,omitempty"`
	SelectionRemindsDue       int `json:"selectionRemindsDue,omitempty"`
	FeedbackDue               int `json:"feedbackDue,omitempty"`
	InvoiceReady              int `json:"invoiceReady,omitempty"`
	UnpaidLabor               int `json:"unpaidLabor,omitempty"`
	CrewInsuranceDue          int `json:"crewInsuranceDue,omitempty"`
	WarrantyCheckinDue        int `json:"warrantyCheckinDue,omitempty"`
	CrewDoneToConfirm         int `json:"crewDoneToConfirm,omitempty"`
	MaterialOrdersOverdue     int `json:"materialOrdersOverdue,omitempty"`
	MaterialOrdersLate        int `json:"materialOrdersLate,omitempty"`
	MaterialOrdersBlocking    int `json:"materialOrdersBlocking,omitempty"`
	OpenCrewIssues            int `json:"openCrewIssues,omitempty"`
	WaitingCrewIssues         int `json:"waitingCrewIssues,omitempty"`

	CrewChangeDrafts  []int64 `json:"crewChangeDrafts,omitempty"`
	ChangeDrafts      []int64 `json:"changeDrafts,omitempty"`
	CrewResultsToTell []int64 `json:"crewResultsToTell,omitempty"`

	ChangeOrdersToShift []int64 `json:"changeOrdersToShift,omitempty"`

	CrewFixes []CrewFixWait `json:"crewFixes,omitempty"`

	SelectionsToRedo  int         `json:"selectionsToRedo,omitempty"`
	SelectionsToPrice int         `json:"selectionsToPrice,omitempty"`
	UnsentShares      int         `json:"unsentShares,omitempty"`
	UnsentEdits       int         `json:"unsentEdits,omitempty"`
	NeedsToReview     int         `json:"needsToReview,omitempty"`
	OutletsToReview   int         `json:"outletsToReview,omitempty"`
	OutletRemindsDue  int         `json:"outletRemindsDue,omitempty"`
	CabinetsToReview  int         `json:"cabinetsToReview,omitempty"`
	ListsAsked        []ShareKind `json:"listsAsked,omitempty"`
	ProposalsAsked    []int64     `json:"proposalsAsked,omitempty"`

	CabinetRemindsDue int `json:"cabinetRemindsDue,omitempty"`
	LightsToReview    int `json:"lightsToReview,omitempty"`
	DoorsToReview     int `json:"doorsToReview,omitempty"`
	AirconsToReview   int `json:"airconsToReview,omitempty"`
	LightRemindsDue   int `json:"lightRemindsDue,omitempty"`
	DoorRemindsDue    int `json:"doorRemindsDue,omitempty"`
	AirconRemindsDue  int `json:"airconRemindsDue,omitempty"`
	SizesToReview     int `json:"sizesToReview,omitempty"`

	CrewPricesBack   int   `json:"crewPricesBack,omitempty"`
	CrewPricesOpenIn int64 `json:"crewPricesOpenIn,omitempty"`

	WorkOrdersQuestioned []int64 `json:"workOrdersQuestioned,omitempty"`

	CrewPayUnset []int64 `json:"crewPayUnset,omitempty"`

	CrewReschedules []CrewRescheduleAsk `json:"crewReschedules,omitempty"`
	StandInAnswers  []StandInAnswer     `json:"standInAnswers,omitempty"`
	CrewDatesUntold []UntoldCrewDates   `json:"crewDatesUntold,omitempty"`

	AddedAfterDone       []domain.TradeToSchedule `json:"addedAfterDone,omitempty"`
	OutdatedCreditQuotes []int64                  `json:"outdatedCreditQuotes,omitempty"`
	UnsentSharesBlocking int                      `json:"unsentSharesBlocking,omitempty"`

	PayablesDue       int    `json:"payablesDue,omitempty"`
	PayablesDueAmount int64  `json:"payablesDueAmount,omitempty"`
	PayablesDueOn     string `json:"payablesDueOn,omitempty"`

	NextCrewRequest *NextCrewRequest `json:"nextCrewRequest,omitempty"`

	WeeklyReport *WeeklyReportState `json:"weeklyReport,omitempty"`

	DeliveriesToday []MaterialDelivery `json:"deliveriesToday,omitempty"`

	SelectionsToOrder  []DueSelectionOrder `json:"selectionsToOrder,omitempty"`
	SelectionDecisions []OpenDecision      `json:"selectionDecisions,omitempty"`
	SelectionPrices    []SelectionToPrice  `json:"selectionPrices,omitempty"`

	DesignStepsDue []DueDesignStep `json:"designStepsDue,omitempty"`

	DelayRisks     []DelayRisk     `json:"delayRisks,omitempty"`
	CrewReadiness  []CrewReadiness `json:"crewReadiness,omitempty"`
	UnseenDrawings []UnseenDrawing `json:"unseenDrawings,omitempty"`

	UnseenCrewChanges []UnseenCrewChange `json:"unseenCrewChanges,omitempty"`

	DrawingRemindsDueIDs    []int64 `json:"-"`
	UnsentDrawingIDs        []int64 `json:"-"`
	OtherUnsentShares       int     `json:"-"`
	SelectionsUnsent        bool    `json:"-"`
	OutletsUnsent           bool    `json:"-"`
	OutletsEdited           bool    `json:"-"`
	CabinetsUnsent          bool    `json:"-"`
	CabinetsEdited          bool    `json:"-"`
	LightsUnsent            bool    `json:"-"`
	DoorsUnsent             bool    `json:"-"`
	AirconsUnsent           bool    `json:"-"`
	LightsEdited            bool    `json:"-"`
	DoorsEdited             bool    `json:"-"`
	AirconsEdited           bool    `json:"-"`
	CrewInsuranceContactIDs []int64 `json:"crewInsuranceContactIds,omitempty"`

	KeysToCollect []KeysToCollect `json:"keysToCollect,omitempty"`

	NoticeOutdated bool `json:"noticeOutdated,omitempty"`

	UnpaidLaborAmount     int64 `json:"unpaidLaborAmount,omitempty"`
	UnpaidLaborScheduleID int64 `json:"unpaidLaborScheduleId,omitempty"`

	QuoteExpiresInDays *int `json:"quoteExpiresInDays,omitempty"`

	ProfitDrop *ProfitDrop `json:"profitDrop,omitempty"`

	WaitingSince map[string]string `json:"waitingSince,omitempty"`

	FirstReportedMilestoneID int64 `json:"firstReportedMilestoneId,omitempty"`

	RefundedTotal  int64 `json:"refundedTotal,omitempty"`
	OverpaymentDue int64 `json:"overpaymentDue,omitempty"`

	StillDesigning bool `json:"stillDesigning,omitempty"`

	OrdersLeft []DueSelectionOrder `json:"-"`
}

type CaseWithSummary struct {
	Case
	Summary      CaseSummary `json:"summary"`
	CoverPhotoID int64       `json:"coverPhotoId,omitempty"`
	CrewCame     bool        `json:"crewCame,omitempty"`

	upcoming     *upcomingWork
	drawingViews []CrewDrawingStatus
}

func (input CaseInput) normalized() (CaseInput, error) {
	input.Name = strings.TrimSpace(input.Name)
	if input.Name == "" {
		return input, fmt.Errorf("%w: case name is required", ErrInvalid)
	}
	if input.AreaPing < 0 {
		return input, fmt.Errorf("%w: area must not be negative", ErrInvalid)
	}
	if input.Budget < 0 || input.Budget > maxCaseBudget {
		return input, fmt.Errorf("%w: case budget is out of range", ErrInvalid)
	}
	input.WarrantyStart = strings.TrimSpace(input.WarrantyStart)
	if input.WarrantyStart != "" {
		if _, err := time.Parse(time.DateOnly, input.WarrantyStart); err != nil {
			return input, fmt.Errorf("%w: warranty start must be YYYY-MM-DD", ErrInvalid)
		}
	}
	input.StartOn = strings.TrimSpace(input.StartOn)
	input.FinishOn = strings.TrimSpace(input.FinishOn)
	for _, day := range []string{input.StartOn, input.FinishOn} {
		if day == "" {
			continue
		}
		if _, err := time.Parse(time.DateOnly, day); err != nil {
			return input, fmt.Errorf("%w: planned dates must be YYYY-MM-DD", ErrInvalid)
		}
	}
	if input.StartOn != "" && input.FinishOn != "" && input.FinishOn < input.StartOn {
		return input, fmt.Errorf("%w: planned finish must not be before start", ErrInvalid)
	}
	input.SiteRules = strings.TrimSpace(input.SiteRules)
	if utf8.RuneCountInString(input.SiteRules) > maxSiteRulesRunes {
		return input, fmt.Errorf("%w: site rules must be at most 1000 characters", ErrInvalid)
	}
	input, err := input.normalizedWorkCalendar()
	if err != nil {
		return input, err
	}
	if !input.NeedsPermit {
		input.PermitStage = PermitNotSubmitted
	}
	if !validPermitStages[input.PermitStage] {
		return input, fmt.Errorf("%w: unknown permit stage", ErrInvalid)
	}
	if input.WarrantyMonths == 0 {
		input.WarrantyMonths = domain.DefaultWarrantyMonths
	}
	if input.WarrantyMonths < 0 || input.WarrantyMonths > domain.MaxWarrantyMonths {
		return input, fmt.Errorf("%w: warranty months must be between 1 and 120", ErrInvalid)
	}
	return input, nil
}

const (
	maxSiteRulesRunes = 1000
	maxCaseBudget     = 1_000_000_000
)

const (
	PermitNotSubmitted = ""
	PermitReviewing    = "reviewing"
	PermitApproved     = "approved"
	PermitCertified    = "certified"
)

var validPermitStages = map[string]bool{PermitNotSubmitted: true, PermitReviewing: true, PermitApproved: true, PermitCertified: true}

var caseColumns = `id, name, client_name, client_phone, address, area_ping, needs_permit, permit_stage, notes, created_at, updated_at, archived_at, accepted_at, accepted_by, warranty_start, warranty_months, start_on, finish_on, site_rules, budget, ` + signedExpr(SignAcceptance, "cases") + `, handover_signed_at, warranty_checkin_sent_at, archive_reason, payment_outlook_hidden, is_sample, ` + invoiceInfoColumns + `, ` + workCalendarColumns

func scanCase(row interface{ Scan(...any) error }, extra ...any) (Case, error) {
	var c Case
	var needsPermit int
	var createdAt, updatedAt string
	var archivedAt, acceptedAt, handoverSignedAt, checkinSentAt sql.NullString
	var invoice invoiceInfoScan
	var calendar workCalendarScan
	targets := []any{&c.ID, &c.Name, &c.ClientName, &c.ClientPhone, &c.Address, &c.AreaPing, &needsPermit, &c.PermitStage, &c.Notes,
		&createdAt, &updatedAt, &archivedAt, &acceptedAt, &c.AcceptedBy, &c.WarrantyStart, &c.WarrantyMonths, &c.StartOn, &c.FinishOn, &c.SiteRules, &c.Budget, &c.AcceptanceSigned, &handoverSignedAt, &checkinSentAt, &c.ArchiveReason, &c.PaymentOutlookHidden, &c.Sample}
	targets = append(targets, invoice.targets()...)
	targets = append(targets, calendar.targets(&c)...)
	err := row.Scan(append(targets, extra...)...)
	if err != nil {
		return Case{}, err
	}
	c.InvoiceInfo = invoice.result()
	calendar.apply(&c)
	c.NeedsPermit = needsPermit == 1
	c.CreatedAt = mustParseTime(createdAt)
	c.UpdatedAt = mustParseTime(updatedAt)
	c.ArchivedAt = parseTime(archivedAt)
	c.AcceptedAt = parseTime(acceptedAt)
	c.HandoverSignedAt = parseTime(handoverSignedAt)
	c.WarrantyCheckinSentAt = parseTime(checkinSentAt)
	return c, nil
}

const maxNewCaseKeyBytes = 64

var errCaseCreatedBefore = fmt.Errorf("%w: this form already created a case", ErrWrongState)

type NewCaseInput struct {
	CaseInput
	Key string `json:"key,omitempty"`
}

func (input NewCaseInput) normalized() (NewCaseInput, error) {
	input.Key = strings.TrimSpace(input.Key)
	if len(input.Key) > maxNewCaseKeyBytes {
		return input, fmt.Errorf("%w: new case key is too long", ErrInvalid)
	}
	var err error
	input.CaseInput, err = input.CaseInput.normalized()
	return input, err
}

func (s *Store) CreateCase(ctx context.Context, input NewCaseInput) (Case, error) {
	input, err := input.normalized()
	if err != nil {
		return Case{}, err
	}
	var id int64
	err = s.inTx(ctx, func(tx *Tx) error {
		now := s.timestamp()
		if id, err = insertCase(ctx, tx, input, now); errors.Is(err, errCaseCreatedBefore) {
			id, err = updateCaseCreatedBefore(ctx, tx, input, now)
		}
		return err
	})
	if err != nil {
		return Case{}, err
	}
	return s.GetCase(ctx, id)
}

func updateCaseCreatedBefore(ctx context.Context, tx *Tx, input NewCaseInput, now string) (int64, error) {
	if input.Key == "" {
		return 0, ErrNotFound
	}
	var id int64
	if err := tx.QueryRowContext(ctx, `SELECT id FROM cases WHERE client_key = ? FOR UPDATE`, input.Key).Scan(&id); err != nil {
		return 0, notFoundIfNoRows(err)
	}
	return id, updateCaseRow(ctx, tx, id, input.CaseInput, now)
}

func insertCase(ctx context.Context, tx *Tx, input NewCaseInput, now string) (int64, error) {
	var id int64
	err := tx.QueryRowContext(ctx,
		`INSERT INTO cases (name, client_name, client_phone, address, area_ping, needs_permit, permit_stage, notes, warranty_start, warranty_months, start_on, finish_on, site_rules, budget,
		 off_weekdays, work_on_holidays, extra_off_dates, work_hours, client_key, created_at, updated_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (client_key) WHERE client_key <> '' DO NOTHING RETURNING id`,
		input.Name, input.ClientName, input.ClientPhone, input.Address, input.AreaPing, boolToInt(input.NeedsPermit), input.PermitStage, input.Notes,
		input.WarrantyStart, input.WarrantyMonths, input.StartOn, input.FinishOn, input.SiteRules, input.Budget,
		encodeOffWeekdays(input.OffWeekdays), input.WorkOnHolidays, encodeDates(input.ExtraOffDates), input.WorkHours, input.Key, now, now).Scan(&id)
	if errors.Is(err, sql.ErrNoRows) {
		return 0, errCaseCreatedBefore
	}
	if err != nil {
		return 0, fmt.Errorf("insert case: %w", err)
	}
	return id, nil
}

func (s *Store) UpdateCase(ctx context.Context, id int64, input CaseInput, finishChangeReason string) (Case, error) {
	input, err := input.normalized()
	if err != nil {
		return Case{}, err
	}
	err = s.inTx(ctx, func(tx *Tx) error {
		if err := s.recordFinishChange(ctx, tx, id, input.FinishOn, finishChangeReason); err != nil {
			return err
		}
		return updateCaseRow(ctx, tx, id, input, s.timestamp())
	})
	if err != nil {
		return Case{}, err
	}
	return s.GetCase(ctx, id)
}

func updateCaseRow(ctx context.Context, tx *Tx, id int64, input CaseInput, now string) error {
	_, err := tx.ExecContext(ctx,
		`UPDATE cases SET name = `+keptSampleName+`, client_name = ?, client_phone = ?, address = ?, area_ping = ?, needs_permit = ?, permit_stage = ?, notes = ?,
		 warranty_start = ?, warranty_months = ?, start_on = ?, finish_on = ?, site_rules = ?, budget = ?,
		 off_weekdays = ?, work_on_holidays = ?, extra_off_dates = ?, work_hours = ?, updated_at = ?,
		 warranty_checkin_sent_at = CASE WHEN warranty_start = ? AND warranty_months = ? THEN warranty_checkin_sent_at ELSE NULL END
		 WHERE id = ?`,
		input.Name, input.Name, input.ClientName, input.ClientPhone, input.Address, input.AreaPing, boolToInt(input.NeedsPermit), input.PermitStage, input.Notes,
		input.WarrantyStart, input.WarrantyMonths, input.StartOn, input.FinishOn, input.SiteRules, input.Budget,
		encodeOffWeekdays(input.OffWeekdays), input.WorkOnHolidays, encodeDates(input.ExtraOffDates), input.WorkHours, now, input.WarrantyStart, input.WarrantyMonths, id)
	if err != nil {
		return fmt.Errorf("update case: %w", err)
	}
	return nil
}

func (s *Store) GetCase(ctx context.Context, id int64) (Case, error) {
	if c, ok := loadedCase(ctx, id); ok {
		return c, nil
	}
	row := s.db.QueryRowContext(ctx, `SELECT `+caseColumns+` FROM cases WHERE id = ?`, id)
	c, err := scanCase(row)
	if err != nil {
		return Case{}, notFoundIfNoRows(err)
	}
	c.Warranty = warrantyOf(c, s.Now())
	calendar := c.Calendar()
	c.WorkCalendar = &calendar
	return c, nil
}

func warrantyOf(c Case, now time.Time) *domain.Warranty {
	return warrantyFor(c, c.WarrantyMonths, now)
}

func warrantyFor(c Case, months int, now time.Time) *domain.Warranty {
	var start time.Time
	switch {
	case c.WarrantyStart != "":
		start, _ = time.Parse(time.DateOnly, c.WarrantyStart)
	case c.AcceptedAt != nil:
		start = c.AcceptedAt.In(domain.Taipei)
	default:
		return nil
	}
	warranty := domain.WarrantyFrom(start, months, now)
	return &warranty
}

func (s *Store) ListCases(ctx context.Context, archived bool, also ...CaseEnricher) ([]CaseWithSummary, error) {
	filter := `archived_at IS NULL`
	if archived {
		filter = `archived_at IS NOT NULL`
	}
	return s.queryCasesWithSummary(ctx, everyCase, also, filter+` ORDER BY updated_at DESC, id DESC`)
}

func (s *Store) GetCaseWithSummary(ctx context.Context, id int64, also ...CaseEnricher) (CaseWithSummary, error) {
	cases, err := s.queryCasesWithSummary(ctx, oneCase(id), also, `id = ?`, id)
	if err != nil {
		return CaseWithSummary{}, err
	}
	if len(cases) == 0 {
		return CaseWithSummary{}, ErrNotFound
	}
	calendar := cases[0].Calendar()
	cases[0].WorkCalendar = &calendar
	return cases[0], nil
}

var caseSummaryColumns = `
	COALESCE((SELECT total FROM quotes q WHERE q.case_id = cases.id AND q.status = ? ORDER BY q.version DESC LIMIT 1), 0),
	COALESCE((SELECT SUM(total) FROM change_orders o WHERE o.case_id = cases.id AND o.status = ?), 0),
	COALESCE((SELECT SUM(total) FROM change_orders o WHERE o.case_id = cases.id AND o.status = ?), 0),
	COALESCE((SELECT SUM(paid_amount) FROM payment_milestones m WHERE m.case_id = cases.id AND m.kind = 'construction'), 0),
	(SELECT COUNT(*) FROM payment_milestones m WHERE m.case_id = cases.id AND ` + awaitingClientPayment + `
		AND CASE WHEN m.due_on <> '' THEN m.due_on < ? ELSE m.requested_at < ? END),
	(SELECT COUNT(*) FROM quotes q WHERE q.case_id = cases.id AND q.status = ?) +
	(SELECT COUNT(*) FROM change_orders o WHERE o.case_id = cases.id AND o.status IN (?, ?)) +
	CASE WHEN accepted_at IS NOT NULL THEN 1 ELSE 0 END +
	CASE WHEN handover_signed_at IS NOT NULL THEN 1 ELSE 0 END +
	(SELECT COUNT(*) FROM meeting_notes mn WHERE mn.case_id = cases.id AND mn.confirmed_at IS NOT NULL) +
	(SELECT COUNT(*) FROM design_agreements da WHERE da.case_id = cases.id AND da.confirmed_at IS NOT NULL) +
	(SELECT COUNT(*) FROM construction_contracts co WHERE co.case_id = cases.id AND co.confirmed_at IS NOT NULL) +
	(SELECT COUNT(*) FROM design_proposals dp WHERE dp.case_id = cases.id AND dp.confirmed_at IS NOT NULL) +
	(SELECT COUNT(*) FROM client_need_confirmations nc WHERE nc.case_id = cases.id) +
	(SELECT COUNT(*) FROM case_outlet_confirmations oc WHERE oc.case_id = cases.id) +
	(SELECT COUNT(*) FROM case_cabinet_confirmations kc WHERE kc.case_id = cases.id) +
	(SELECT COUNT(*) FROM case_light_confirmations lc WHERE lc.case_id = cases.id) +
	(SELECT COUNT(*) FROM case_door_confirmations rc WHERE rc.case_id = cases.id) +
	(SELECT COUNT(*) FROM case_aircon_confirmations rc WHERE rc.case_id = cases.id) +
	(SELECT COUNT(DISTINCT s.confirmed_at) FROM material_selections s WHERE s.case_id = cases.id AND s.confirmed_at IS NOT NULL AND s.in_person_at IS NULL),
	(SELECT COUNT(*) FROM punch_items p WHERE p.case_id = cases.id AND p.status = ?),
	(SELECT MIN(sent_at) FROM quotes q WHERE q.case_id = cases.id AND q.status = ?),
	(SELECT COUNT(DISTINCT (s.location, s.item)) FROM material_selections s WHERE s.case_id = cases.id AND s.status = ?),
	COALESCE((SELECT SUM(amount) FROM case_expenses e WHERE e.case_id = cases.id AND NOT e.reimbursable), 0),
	(SELECT COUNT(*) FROM case_todos t WHERE t.case_id = cases.id AND t.done_at IS NULL AND t.due_on <> '' AND t.due_on < ?),
	(SELECT COUNT(*) FROM case_todos t WHERE t.case_id = cases.id AND t.done_at IS NULL AND t.due_on <> '' AND t.due_on <= ?),
	(SELECT COUNT(*) FROM repair_requests r WHERE r.case_id = cases.id AND r.status = ?),
	(SELECT COUNT(*) FROM defect_reports d WHERE d.case_id = cases.id AND d.status = ?),
	(SELECT COUNT(*) FROM change_orders o WHERE o.case_id = cases.id AND o.status = ? AND o.reply_by <> '' AND o.reply_by < ?),
	COALESCE((SELECT SUM(amount) FROM payment_milestones m WHERE m.case_id = cases.id AND m.kind = 'design'), 0),
	COALESCE((SELECT SUM(paid_amount) FROM payment_milestones m WHERE m.case_id = cases.id AND m.kind = 'design'), 0),
	(SELECT COUNT(*) FROM client_requests cr WHERE cr.case_id = cases.id AND cr.status = ?),
	(SELECT COUNT(*) FROM client_requests cr WHERE cr.case_id = cases.id AND cr.status = ? AND cr.source_kind = ?),
	(SELECT COUNT(*) FROM client_requests cr WHERE cr.case_id = cases.id AND cr.status = ? AND cr.source_kind = ?),
	(SELECT COUNT(*) FROM client_requests cr WHERE cr.case_id = cases.id AND cr.status = ? AND cr.source_kind = ?),
	(SELECT COUNT(*) FROM client_requests cr WHERE cr.case_id = cases.id AND cr.status = ? AND cr.source_kind = ?),
	COALESCE((SELECT SUM(amount) FROM case_deposits d WHERE d.case_id = cases.id AND d.refunded_on = ''), 0),
	(SELECT COUNT(*) FROM case_deposits d WHERE d.case_id = cases.id AND d.refunded_on = '' AND d.expected_refund_on <> '' AND d.expected_refund_on < ?),
	(SELECT COUNT(*) FROM crew_requests kr WHERE kr.case_id = cases.id AND kr.status = ?),
	(SELECT COUNT(*) FROM crew_issues ki WHERE ki.case_id = cases.id AND ki.status = ?),
	(SELECT COUNT(*) FROM crew_issues ki WHERE ki.case_id = cases.id AND ki.status = ? AND ki.waiting),
	(SELECT COUNT(*) FROM case_appointments ap WHERE ap.case_id = cases.id AND ap.reply_status = ?),
	CASE WHEN accepted_at IS NULL THEN 0 ELSE (SELECT COUNT(*) FROM case_deposits d WHERE d.case_id = cases.id AND d.refunded_on = '' AND d.expected_refund_on = '') END,
	(SELECT COUNT(*) FROM crew_claims kc WHERE kc.case_id = cases.id AND kc.status = ?),
	(SELECT MIN(valid_until) FROM quotes q WHERE q.case_id = cases.id AND q.status = ? AND q.valid_until >= ?),
	(SELECT COUNT(*) FROM ` + siteVisits + ` ka WHERE ka.case_id = cases.id AND ka.done_at IS NULL AND ka.ends_on < ? AND ka.ends_on >= ?
		AND EXISTS (SELECT 1 FROM share_links l WHERE l.kind = ? AND l.target_id = ka.id AND l.revoked_at IS NULL)),
	COALESCE((SELECT tax FROM quotes q WHERE q.case_id = cases.id AND q.status = ? ORDER BY q.version DESC LIMIT 1), 0) +
	COALESCE((SELECT SUM(tax) FROM change_orders o WHERE o.case_id = cases.id AND o.status = ?), 0),
	COALESCE((SELECT tax_rate FROM quotes q WHERE q.case_id = cases.id ORDER BY q.status = ? DESC, q.version DESC LIMIT 1), 0),
	CASE WHEN accepted_at IS NOT NULL AND accepted_at < ? AND accepted_at >= ? AND feedback_remind_count = 0
		AND NOT EXISTS (SELECT 1 FROM client_feedback f WHERE f.case_id = cases.id) THEN 1 ELSE 0 END,
	CASE WHEN invoice_buyer_type <> '' AND EXISTS (SELECT 1 FROM studio_profile sp WHERE sp.issues_invoices)
		THEN (SELECT COUNT(*) FROM milestone_payments p JOIN payment_milestones m ON m.id = p.milestone_id
			WHERE m.case_id = cases.id AND TRIM(p.receipt_no) = '' AND NOT p.invoice_not_needed) ELSE 0 END,` + crewInsuranceDueColumn + `,` + delayRiskColumn + `,` + crewDoneToConfirmColumn + `,` + refundedTotalColumn + `,` + pendingFollowUpsColumn + `,` + upcomingWorkColumn + `,` + designStepsDueColumn("cases") + `,` + drawingUpdatesColumn + `,` + unpaidExpensesColumn + `,` + unseenCrewContentColumn + `,` + nextCrewRequestColumn + `,` + coverPhotoColumn + `,` + weeklyReportColumn + `,` + keyLedgerColumn + `,` + givenNoticeColumn + `,
	EXISTS (SELECT 1 FROM ` + siteVisits + ` ca WHERE ca.case_id = cases.id AND (ca.done_at IS NOT NULL OR ca.starts_on <= ?))`

type CaseEnricher func(context.Context, []CaseWithSummary) error

func (s *Store) queryCasesWithSummary(ctx context.Context, scope caseScope, also []CaseEnricher, where string, args ...any) ([]CaseWithSummary, error) {
	now := s.Now()
	result, err := s.scanCasesWithSummary(ctx, now, scope, where, args...)
	if err != nil {
		return nil, err
	}
	steps := []func(context.Context) error{
		func(ctx context.Context) error {
			_, err := s.withBillingReady(ctx, result)
			return err
		},
		func(ctx context.Context) error {
			return s.withRefunds(ctx, result)
		},
	}
	openOrders := byCase[MaterialOrder]{}
	if anyActive(result) {
		steps = append(steps,
			func(ctx context.Context) error {
				_, err := s.withRetentionDue(ctx, scope, result, now)
				return err
			},
			func(ctx context.Context) error {
				_, err := s.withOverduePayments(ctx, scope, result, now)
				return err
			},
			func(ctx context.Context) error {
				_, err := s.withUnpaidLabor(ctx, scope, result, now)
				return err
			},
			func(ctx context.Context) error {
				orders, err := s.withOrderingWork(ctx, scope, result)
				openOrders = orders
				return err
			})
	}
	for _, enrich := range also {
		steps = append(steps, func(ctx context.Context) error { return enrich(ctx, result) })
	}
	if err := s.concurrently(ctx, steps...); err != nil {
		return nil, err
	}
	today := now.In(domain.Taipei).Format(time.DateOnly)
	addCrewReadiness(result, openOrders, today, crewReadinessUntil(scope, today))
	return result, nil
}

func (s *Store) ClientCaseSummary(ctx context.Context, caseID int64) (CaseSummary, error) {
	now := s.Now()
	cases, err := s.scanCasesWithSummary(ctx, now, oneCase(caseID), `id = ?`, caseID)
	if err != nil {
		return CaseSummary{}, err
	}
	if len(cases) == 0 {
		return CaseSummary{}, ErrNotFound
	}
	if anyActive(cases) {
		if cases, err = s.withRetentionDue(ctx, oneCase(caseID), cases, now); err != nil {
			return CaseSummary{}, err
		}
	}
	return cases[0].Summary, nil
}

func (s *Store) scanCasesWithSummary(ctx context.Context, now time.Time, scope caseScope, where string, args ...any) ([]CaseWithSummary, error) {
	today := now.In(domain.Taipei).Format(time.DateOnly)
	overdueBefore := formatTime(domain.PaymentOverdueRequestedBefore(now))
	summaryArgs := []any{QuoteConfirmed, ChangeOrderApproved, ChangeOrderSent, today, overdueBefore,
		QuoteConfirmed, ChangeOrderApproved, ChangeOrderRejected, PunchOpen, QuoteSent, SelectionDraft,
		today, today, RepairOpen, DefectReportOpen,
		ChangeOrderSent, now.In(domain.Taipei).Format(time.DateOnly), ClientRequestReceived, ClientRequestReceived, ShareQuote, ClientRequestReceived, ShareDesignAgreement, ClientRequestReceived, ShareConstructionContract, ClientRequestReceived, ShareSelections, now.In(domain.Taipei).Format(time.DateOnly), CrewRequestOpen, CrewIssueOpen, CrewIssueOpen, AppointmentReplyReschedule, CrewClaimPending,
		QuoteSent, today, today, overdueCrewReportSince(now), ShareCrew, QuoteConfirmed, ChangeOrderApproved, QuoteConfirmed,
		formatTime(taipeiDayStart(now, -(FeedbackAskAfterDays - 1))), formatTime(taipeiDayStart(now, -FeedbackAskWithinDays)),
		crewInsuranceDueBy(now), crewInsuranceDueBy(now), today}
	summaryArgs = append(summaryArgs, delayRiskArgs(now)...)
	summaryArgs = append(summaryArgs, upcomingWorkArgs(today, crewReadinessUntil(scope, today))...)
	summaryArgs = append(summaryArgs, s.designStepsDueArgs()...)
	summaryArgs = append(summaryArgs, unseenCrewContentArgs(today)...)
	summaryArgs = append(summaryArgs, today)
	rows, err := s.db.QueryContext(ctx,
		`SELECT `+caseColumns+`,`+caseSummaryColumns+` FROM cases WHERE `+where, append(summaryArgs, args...)...)
	if err != nil {
		return nil, fmt.Errorf("list cases: %w", err)
	}
	defer func() { _ = rows.Close() }()
	result := []CaseWithSummary{}
	for rows.Next() {
		var summary CaseSummary
		var coverPhotoID int64
		var crewCame bool
		var quoteSentAt, quoteValidUntil, insuranceContacts, openCrew, followUps, upcoming, designSteps, drawingChanges, unpaidExpenses, crewContent, nextRequest, weeklyReport, keyMoves, givenNotice sql.NullString
		c, err := scanCase(rows, &summary.ConfirmedQuoteTotal, &summary.ApprovedChangeTotal, &summary.PendingChangeTotal,
			&summary.PaidTotal, &summary.OverduePaymentsCount, &summary.SignedDocumentsCount, &summary.OpenPunchItems, &quoteSentAt,
			&summary.PendingSelections, &summary.ExpenseTotal, &summary.OverdueTodos, &summary.TodosDue, &summary.OpenRepairs, &summary.OpenDefectReports,
			&summary.ChangeReplyOverdue,
			&summary.DesignFeeTotal, &summary.DesignPaidTotal, &summary.OpenClientRequests, &summary.OpenQuoteQuestions, &summary.OpenAgreementQuestions, &summary.OpenContractQuestions, &summary.OpenSelectionQuestions, &summary.DepositsOutstanding, &summary.OverdueDeposits, &summary.OpenCrewRequests, &summary.OpenCrewIssues, &summary.WaitingCrewIssues,
			&summary.AppointmentRequests, &summary.DepositsMissingRefundDate, &summary.PendingCrewClaims, &quoteValidUntil, &summary.OverdueCrewReports, &summary.ContractTax, &summary.TaxRate,
			&summary.FeedbackDue, &summary.InvoiceReady, &insuranceContacts, &openCrew, &summary.CrewDoneToConfirm, &summary.RefundedTotal, &followUps, &upcoming, &designSteps, &drawingChanges, &unpaidExpenses, &crewContent, &nextRequest, &coverPhotoID, &weeklyReport, &keyMoves, &givenNotice, &crewCame)
		if err != nil {
			return nil, fmt.Errorf("scan case: %w", err)
		}
		summary.CrewInsuranceContactIDs = parseContactIDs(insuranceContacts)
		summary.CrewInsuranceDue = len(summary.CrewInsuranceContactIDs)
		summary.QuoteWaitingDays = daysSince(quoteSentAt, now)
		summary.QuoteExpiresInDays = expiringSoon(quoteValidUntil, today)
		c.Warranty = warrantyOf(c, now)
		summary.WarrantyCheckinDue = c.warrantyCheckinDue()
		summary.DelayRisks = delayRisks(c, parseOpenCrewEntries(openCrew), today)
		if err := summary.addPendingFollowUps(followUps, today); err != nil {
			return nil, err
		}
		if summary.DesignStepsDue, err = parseDueDesignSteps(designSteps); err != nil {
			return nil, err
		}
		if err := summary.addPayablesDue(unpaidExpenses, today); err != nil {
			return nil, err
		}
		if summary.NextCrewRequest, err = parseNextCrewRequest(nextRequest); err != nil {
			return nil, err
		}
		if summary.WeeklyReport, err = weeklyReportState(weeklyReport, c, now); err != nil {
			return nil, err
		}
		work, err := parseUpcomingWork(upcoming, today)
		if err != nil {
			return nil, err
		}
		keys, err := parseKeyLedger(keyMoves)
		if err != nil {
			return nil, err
		}
		summary.KeysToCollect = keys.toCollect(today)
		if work != nil {
			work.keys = keys
		}
		if summary.NoticeOutdated, err = neighborNoticeOutdated(givenNotice, c, today); err != nil {
			return nil, err
		}
		updates, err := parseDrawingUpdates(drawingChanges)
		if err != nil {
			return nil, err
		}
		drawingViews := updates.statuses()
		summary.UnseenDrawings = unseenDrawings(drawingViews, today)
		if summary.UnseenCrewChanges, err = unseenCrewChanges(crewContent, today); err != nil {
			return nil, err
		}
		result = append(result, CaseWithSummary{Case: c, Summary: completeSummary(summary), CoverPhotoID: coverPhotoID, CrewCame: crewCame, upcoming: work, drawingViews: drawingViews})
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate cases: %w", err)
	}
	return result, nil
}

const overdueCrewReportDays = 14

const (
	FeedbackAskAfterDays  = 7
	FeedbackAskWithinDays = 60
)

func taipeiDayStart(now time.Time, offsetDays int) time.Time {
	local := now.In(domain.Taipei)
	return time.Date(local.Year(), local.Month(), local.Day(), 0, 0, 0, 0, domain.Taipei).AddDate(0, 0, offsetDays)
}

func overdueCrewReportSince(now time.Time) string {
	return now.In(domain.Taipei).AddDate(0, 0, -overdueCrewReportDays).Format(time.DateOnly)
}

func anyActive(cases []CaseWithSummary) bool {
	for _, c := range cases {
		if c.ArchivedAt == nil {
			return true
		}
	}
	return false
}

func (s *Store) withRetentionDue(ctx context.Context, scope caseScope, cases []CaseWithSummary, now time.Time) ([]CaseWithSummary, error) {
	due, err := s.listRetentionDue(ctx, scope, now)
	if err != nil {
		return nil, err
	}
	counts := map[int64]int{}
	for _, r := range due {
		counts[r.CaseID]++
	}
	for i := range cases {
		cases[i].Summary.RetentionDue = counts[cases[i].ID]
	}
	return cases, nil
}

func (s *Store) withOverduePayments(ctx context.Context, scope caseScope, cases []CaseWithSummary, now time.Time) ([]CaseWithSummary, error) {
	receivables, err := s.listReceivables(ctx, scope, now)
	if err != nil {
		return nil, err
	}
	summaries := map[int64]*CaseSummary{}
	for i := range cases {
		summaries[cases[i].ID] = &cases[i].Summary
	}
	pending, overdue := transferTally{}, transferTally{}
	for _, r := range receivables {
		summary := summaries[r.CaseID]
		if summary == nil {
			continue
		}
		if r.TransferReported {
			summary.PendingTransferReports += pending.count(r.transferBatch)
			if summary.FirstReportedMilestoneID == 0 {
				summary.FirstReportedMilestoneID = r.MilestoneID
			}
		}
		if r.DaysOverdue == 0 {
			continue
		}
		if r.TransferReported {
			summary.OverdueTransferReported += overdue.count(r.transferBatch)
			continue
		}
		summary.PaymentOverdueCount++
		summary.PaymentOverdueDays = max(summary.PaymentOverdueDays, r.DaysOverdue)
	}
	return cases, nil
}

func daysSince(value sql.NullString, now time.Time) *int {
	since := parseTime(value)
	if since == nil {
		return nil
	}
	days := int(now.Sub(*since).Hours() / 24)
	return &days
}

func expiringSoon(validUntil sql.NullString, today string) *int {
	if !validUntil.Valid {
		return nil
	}
	until, err := time.Parse(time.DateOnly, validUntil.String)
	if err != nil {
		return nil
	}
	from, err := time.Parse(time.DateOnly, today)
	if err != nil {
		return nil
	}
	days := int(until.Sub(from).Hours() / 24)
	if days > QuoteExpiringSoonDays {
		return nil
	}
	return &days
}

func completeSummary(summary CaseSummary) CaseSummary {
	summary.ContractTotal = summary.ConfirmedQuoteTotal + summary.ApprovedChangeTotal
	changeNet := summary.ApprovedChangeTotal + summary.PendingChangeTotal
	summary.ChangeOrderPercent = domain.ChangeOrderPercent(changeNet, summary.ConfirmedQuoteTotal)
	summary.ChangeOrderWarning = domain.ExceedsChangeOrderWarning(changeNet, summary.ConfirmedQuoteTotal)
	return summary
}

func touchCase(ctx context.Context, tx *Tx, caseID int64, now string) error {
	if tx.forSample {
		return nil
	}
	tx.later(`UPDATE cases SET updated_at = ? WHERE id = ?`, now, caseID)
	return nil
}
