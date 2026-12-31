package store

import (
	"cmp"
	"context"
	"database/sql"
	"fmt"
	"io"
	"slices"
	"sort"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type CrewAssignmentInput struct {
	Trade      string `json:"trade"`
	CrewName   string `json:"crewName"`
	CrewPhone  string `json:"crewPhone"`
	StartsOn   string `json:"startsOn"`
	EndsOn     string `json:"endsOn"`
	Note       string `json:"note"`
	AgreedPay  *int64 `json:"agreedPay"`
	DayRate    *int64 `json:"dayRate"`
	SundayWork bool   `json:"sundayWork"`

	PhotoList []string `json:"photoList,omitzero"`
	Standards []string `json:"standards,omitzero"`

	SameCrew bool `json:"sameCrew,omitzero"`

	AnswersReschedule *CrewDates `json:"answersReschedule,omitempty"`

	Extras []CrewExtraInPay `json:"extras,omitzero"`
}

type CrewAssignment struct {
	ID             int64                  `json:"id"`
	CaseID         int64                  `json:"caseId"`
	CaseName       string                 `json:"caseName"`
	CaseAddress    string                 `json:"caseAddress"`
	SiteRules      string                 `json:"siteRules"`
	ConfirmedAt    *time.Time             `json:"confirmedAt"`
	ConfirmedBy    string                 `json:"confirmedBy"`
	ByPhone        bool                   `json:"confirmedByPhone,omitempty"`
	CalledOffAt    *time.Time             `json:"calledOffAt,omitempty"`
	ArrivedAt      *time.Time             `json:"arrivedAt,omitempty"`
	DoneAt         *time.Time             `json:"doneAt"`
	DoneBy         string                 `json:"doneBy"`
	DoneNote       string                 `json:"doneNote"`
	Unfinished     []CrewUnfinishedItem   `json:"unfinished"`
	PhotoIDs       []int64                `json:"photoIds"`
	Reschedule     *CrewRescheduleRequest `json:"reschedule"`
	DateChange     *CrewDates             `json:"dateChange,omitempty"`
	DatesSeenAt    *time.Time             `json:"datesSeenAt"`
	ContentChange  *CrewContentChange     `json:"contentChange,omitempty"`
	ContentSeenAt  *time.Time             `json:"contentSeenAt,omitempty"`
	DoneChange     *CrewDoneChange        `json:"doneChange,omitempty"`
	ClaimedPay     int64                  `json:"claimedPay"`
	ChargedPay     int64                  `json:"chargedPay"`
	DirectPay      int64                  `json:"directPay"`
	PayAck         *CrewPayAck            `json:"payAck"`
	LaborDays      []CrewLaborDay         `json:"laborDays"`
	WorkHours      string                 `json:"workHours"`
	OffDays        []domain.OffDay        `json:"offDays"`
	CoveredDays    []domain.OffDay        `json:"coveredDays,omitempty"`
	Handoff        *CrewHandoff           `json:"handoff"`
	OpenPunchItems int                    `json:"openPunchItems"`
	PhotoItems     []CrewPhotoItem        `json:"photoItems"`

	PhotosMissingReason string                 `json:"photosMissingReason"`
	CoverHolds          []CoverHold            `json:"coverHolds,omitempty"`
	WorkOrders          []CrewWorkOrder        `json:"workOrders,omitempty"`
	WorkOrderExtras     []domain.WorkOrderLine `json:"workOrderExtras,omitempty"`
	DraftKey            string                 `json:"draftKey,omitempty"`
	PhoneAgreements     []PhoneAgreement       `json:"phoneAgreements,omitempty"`
	TakeOver            *CrewTakeOver          `json:"takeOver,omitempty"`
	Leaves              []VisitLeave           `json:"leaves,omitempty"`
	ExtraAsks           []CrewExtraAsk         `json:"extraAsks,omitempty"`
	CrewDoneReview
	CrewAssignmentInput

	plannedStartsOn string
	agreedPaySetAt  *time.Time
	handoffNote     string
	handoffHiddenAt *time.Time
	rework          crewReworkScan
	photosWaiting   []photosWaiting

	workOrderSkipped []string

	crewUpdate *CrewContentUpdate

	recordedPay, paidPay int64
}

type CrewHandoff struct {
	Note     string     `json:"note"`
	PhotoIDs []int64    `json:"photoIds"`
	HiddenAt *time.Time `json:"hiddenAt"`
}

const (
	MaxCrewPhotos        = 10
	MaxCrewHandoffPhotos = 3
	MaxCrewUploads       = MaxCrewPhotos + MaxCrewHandoffPhotos
	maxCrewNoteRune      = 500
)

var crewAssignmentColumns = `a.id, a.case_id, c.name, c.address, c.site_rules, a.trade, a.crew_name, a.crew_phone, a.starts_on, a.ends_on, a.note, a.confirmed_at, a.confirmed_by, a.done_at, a.done_by, a.done_note, a.done_unfinished,
	a.reschedule_requested_at, a.reschedule_by, a.reschedule_starts_on, a.reschedule_ends_on, a.reschedule_reason, a.agreed_pay, a.agreed_pay_set_at, a.pay_acked_at, a.pay_acked_by, a.pay_acked_amount, a.pay_acked_per_day, a.sunday_work, a.day_rate,
	(SELECT COALESCE(SUM(k.amount), 0) FROM crew_claims k WHERE k.crew_assignment_id = a.id AND k.status NOT IN ('returned', 'withdrawn')), ` + crewChargedPay + `, ` + crewRecordedPayColumns + `, ` + crewDirectExpenses + `,
	c.off_weekdays, c.work_on_holidays, c.extra_off_dates, c.work_hours, ` + crewStopNoticeOffColumn + `, CAST(` + coveredDaysOf("a") + ` AS TEXT), a.handoff_note, a.handoff_hidden_at,
	a.done_confirmed_at, a.rework_requested_at, a.rework_note, a.rework_done_at, a.rework_done_by, a.rework_done_note, a.photo_missing_reason, a.work_standards, ` + crewContentColumn + `, ` + crewDateChangeColumns + `, ` + crewOpenPunchTradesColumn + `, ` + crewPhotoItemsColumn + `, ` + casePhotosWaitingColumn + `, ` + crewDraftKeyColumn + `, a.called_off_at, a.arrived_at, ` + visitPhoneAgreements + `, ` + visitTakeOver + `, ` + visitLeaves + `, ` + visitExtraAsks + `, ` + crewWorkOrderColumns

const maxScheduleRangeDays = 62

func (input CrewAssignmentInput) normalized() (CrewAssignmentInput, error) {
	input.Trade = strings.TrimSpace(input.Trade)
	input.CrewName = strings.TrimSpace(input.CrewName)
	input.CrewPhone = strings.TrimSpace(input.CrewPhone)
	input.Note = strings.TrimSpace(input.Note)
	if input.Trade == "" {
		return input, fmt.Errorf("%w: trade is required", ErrInvalid)
	}
	if input.PhotoList != nil {
		var err error
		if input.PhotoList, err = normalizePhotoNames(input.PhotoList); err != nil {
			return input, err
		}
	}
	if input.Standards != nil {
		var err error
		if input.Standards, err = normalizeStandards(input.Standards); err != nil {
			return input, err
		}
	}
	if input.AgreedPay != nil && *input.AgreedPay == 0 {
		input.AgreedPay = nil
	}
	if input.AgreedPay != nil && (*input.AgreedPay < 0 || *input.AgreedPay > MaxCrewClaimAmount) {
		return input, fmt.Errorf("%w: agreed pay must be between 1 and %d", ErrInvalid, MaxCrewClaimAmount)
	}
	if input.DayRate != nil && *input.DayRate == 0 {
		input.DayRate = nil
	}
	if input.DayRate != nil && (*input.DayRate < 0 || *input.DayRate > MaxCrewDayRate) {
		return input, fmt.Errorf("%w: day rate must be between 1 and %d", ErrInvalid, MaxCrewDayRate)
	}
	if input.DayRate != nil && input.AgreedPay != nil {
		return input, fmt.Errorf("%w: choose either agreed pay or day rate", ErrInvalid)
	}
	starts, err := time.Parse(time.DateOnly, input.StartsOn)
	if err != nil {
		return input, fmt.Errorf("%w: start date must be YYYY-MM-DD", ErrInvalid)
	}
	if input.EndsOn == "" {
		input.EndsOn = input.StartsOn
	}
	ends, err := time.Parse(time.DateOnly, input.EndsOn)
	if err != nil || ends.Before(starts) {
		return input, fmt.Errorf("%w: end date must not be before start date", ErrInvalid)
	}
	return input, nil
}

func (input CrewAssignmentInput) agreedPayFor(workerDays int64) (int64, bool) {
	switch {
	case input.DayRate != nil:
		return *input.DayRate * workerDays, true
	case input.AgreedPay != nil:
		return *input.AgreedPay, true
	default:
		return 0, false
	}
}

func scanCrewAssignment(row interface{ Scan(...any) error }) (CrewAssignment, error) {
	var a CrewAssignment
	var confirmedAt, doneAt, rescheduleAt, calledOffAt, arrivedAt sql.NullString
	var reschedule CrewRescheduleRequest
	var unfinished string
	var agreedPay, payAckedAmount, dayRate sql.NullInt64
	var agreedPaySetAt, payAckedAt sql.NullString
	var payAckedBy string
	var payAckedPerDay bool
	var calendar crewCalendarScan
	var handoffHiddenAt, doneConfirmedAt sql.NullString
	var openPunchTrades, photoItems, photosWaiting, standards, directExpenses, phoneAgreements, takeOver, leaves, extras string
	var content sql.NullString
	var dates crewDateChangeScan
	var workOrders crewWorkOrderScan
	targets := []any{&a.ID, &a.CaseID, &a.CaseName, &a.CaseAddress, &a.SiteRules, &a.Trade, &a.CrewName, &a.CrewPhone, &a.StartsOn, &a.EndsOn, &a.Note,
		&confirmedAt, &a.ConfirmedBy, &doneAt, &a.DoneBy, &a.DoneNote, &unfinished,
		&rescheduleAt, &reschedule.By, &reschedule.StartsOn, &reschedule.EndsOn, &reschedule.Reason, &agreedPay, &agreedPaySetAt, &payAckedAt, &payAckedBy, &payAckedAmount, &payAckedPerDay, &a.SundayWork, &dayRate, &a.ClaimedPay, &a.ChargedPay, &a.recordedPay, &a.paidPay, &directExpenses,
		&calendar.offWeekdays, &calendar.workOnHolidays, &calendar.extraOff, &a.WorkHours, &calendar.noticeOff, &calendar.covered, &a.handoffNote, &handoffHiddenAt,
		&doneConfirmedAt, &a.rework.requestedAt, &a.rework.note, &a.rework.doneAt, &a.rework.doneBy, &a.rework.doneNote, &a.PhotosMissingReason, &standards, &content}
	targets = append(targets, dates.targets()...)
	targets = append(targets, &openPunchTrades, &photoItems, &photosWaiting, &a.DraftKey, &calledOffAt, &arrivedAt, &phoneAgreements, &takeOver, &leaves, &extras)
	err := row.Scan(append(targets, workOrders.targets()...)...)
	workCalendar := calendar.workCalendar()
	a.plannedStartsOn, a.StartsOn = a.StartsOn, workCalendar.CrewEntersOn(a.StartsOn, a.EndsOn, a.SundayWork)
	a.ArrivedAt = arrivedSince(parseTime(arrivedAt), a.StartsOn)
	a.CoveredDays = calendar.covered.offDays()
	a.OffDays = workCalendar.CrewOffDaysBetween(a.StartsOn, a.EndsOn, a.SundayWork)
	a.AgreedPay = nullableID(agreedPay)
	a.agreedPaySetAt = parseTime(agreedPaySetAt)
	a.DayRate = nullableID(dayRate)
	a.PayAck = crewPayAck(payAckedAt, payAckedBy, payAckedAmount, payAckedPerDay)
	if err == nil {
		a.Unfinished, err = decodeUnfinished(unfinished)
	}
	if err == nil {
		var directPaid int64
		a.DirectPay, directPaid, err = directPay(directExpenses, tradedVisit{ID: a.ID, Trade: a.Trade})
		a.recordedPay += a.DirectPay
		a.paidPay += directPaid
	}
	if err == nil {
		a.OpenPunchItems, err = countSameTrade(a.Trade, openPunchTrades)
	}
	if err == nil {
		a.PhotoItems, err = decodeCrewPhotoItems(photoItems)
	}
	if err == nil {
		a.photosWaiting, err = decodePhotosWaiting(photosWaiting)
	}
	if err == nil {
		err = a.setStandards(standards)
	}
	if err == nil {
		err = a.setContentChanges(content)
	}
	if err == nil {
		err = a.setWorkOrders(workOrders)
	}
	if err == nil {
		a.PhoneAgreements, err = decodePhoneAgreements(phoneAgreements)
	}
	if err == nil {
		a.TakeOver, err = decodeTakeOver(takeOver)
	}
	if err == nil {
		a.Leaves, err = decodeVisitLeaves(leaves)
	}
	if err == nil {
		err = a.setExtraAsks(extras)
	}
	a.ConfirmedAt = parseTime(confirmedAt)
	a.ByPhone = a.ConfirmedAt != nil && a.ConfirmedBy == ""
	a.DoneAt = parseTime(doneAt)
	a.CalledOffAt = parseTime(calledOffAt)
	a.DateChange = dates.shownBy(workCalendar, a.SundayWork).pendingFrom(CrewDates{StartsOn: a.StartsOn, EndsOn: a.EndsOn}, a.ConfirmedAt != nil || a.DoneAt != nil || a.CalledOffAt != nil)
	a.DatesSeenAt = dates.seen()
	if requestedAt := parseTime(rescheduleAt); requestedAt != nil && a.DoneAt == nil {
		reschedule.RequestedAt = *requestedAt
		a.Reschedule = reschedule.shownBy(workCalendar, a.SundayWork)
	}
	a.PhotoIDs = []int64{}
	a.LaborDays = []CrewLaborDay{}
	a.handoffHiddenAt = parseTime(handoffHiddenAt)
	a.DoneConfirmedAt = parseTime(doneConfirmedAt)
	a.setRework(nil)
	return a, err
}

func (a CrewAssignment) HasWorkingDay() bool {
	return len(a.OffDays) == 0 || a.OffDays[0].Date > a.StartsOn
}

func (a *CrewAssignment) setHandoffPhotos(photoIDs []int64) {
	if a.handoffNote == "" && len(photoIDs) == 0 {
		a.Handoff = nil
		return
	}
	a.Handoff = &CrewHandoff{Note: a.handoffNote, PhotoIDs: nonNilIDs(photoIDs), HiddenAt: a.handoffHiddenAt}
}

func (s *Store) queryCrewAssignments(ctx context.Context, where string, args ...any) ([]CrewAssignment, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT `+crewAssignmentColumns+` FROM `+siteVisits+` a JOIN cases c ON c.id = a.case_id WHERE `+where, args...)
	if err != nil {
		return nil, fmt.Errorf("list crew assignments: %w", err)
	}
	defer func() { _ = rows.Close() }()
	assignments := []CrewAssignment{}
	for rows.Next() {
		a, err := scanCrewAssignment(rows)
		if err != nil {
			return nil, fmt.Errorf("scan crew assignment: %w", err)
		}
		a.setCoverHolds(s.today())
		assignments = append(assignments, a)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate crew assignments: %w", err)
	}
	slices.SortStableFunc(assignments, func(a, b CrewAssignment) int {
		return cmp.Or(cmp.Compare(a.StartsOn, b.StartsOn), cmp.Compare(a.EndsOn, b.EndsOn), cmp.Compare(a.ID, b.ID))
	})
	return assignments, nil
}

func (s *Store) AssignmentsOfCases(ctx context.Context, caseIDs []int64) ([]CrewAssignment, error) {
	if len(caseIDs) == 0 {
		return nil, nil
	}
	return s.queryCrewAssignments(ctx, `a.case_id = ANY(?)`, caseIDs)
}

func (s *Store) ListCaseSchedule(ctx context.Context, caseID int64) ([]CrewAssignment, error) {
	return listOfCase(ctx, s, caseID, s.listCaseSchedules)
}

func (s *Store) listCaseSchedules(ctx context.Context, scope caseScope) (byCase[CrewAssignment], error) {
	where, args := scope.filter("a.case_id")
	var assignments []CrewAssignment
	var photos, handoffPhotos, reworkPhotos map[int64][]int64
	var labor map[int64][]CrewLaborDay
	ownedPhotos := func(target *map[int64][]int64, owner photoOwner) func(context.Context) error {
		return readInto(target, func(ctx context.Context) (map[int64][]int64, error) { return photoIDsByOwner(ctx, s.db, owner, scope) })
	}
	err := s.togetherUnlessBesideOthers(ctx,
		readInto(&assignments, func(ctx context.Context) ([]CrewAssignment, error) {
			return s.queryCrewAssignments(ctx, where, args...)
		}),
		ownedPhotos(&photos, photoOwnerCrew),
		ownedPhotos(&handoffPhotos, photoOwnerCrewHandoff),
		ownedPhotos(&reworkPhotos, photoOwnerCrewRework),
		readInto(&labor, func(ctx context.Context) (map[int64][]CrewLaborDay, error) {
			return s.laborDaysByAssignment(ctx, scope)
		}))
	if err != nil {
		return nil, err
	}
	for i := range assignments {
		assignments[i].PhotoIDs = nonNilIDs(photos[assignments[i].ID])
		assignments[i].setHandoffPhotos(handoffPhotos[assignments[i].ID])
		assignments[i].setRework(reworkPhotos[assignments[i].ID])
		if days := labor[assignments[i].ID]; days != nil {
			assignments[i].LaborDays = days
		}
	}
	return groupByCase(assignments, func(a CrewAssignment) int64 { return a.CaseID }), nil
}

func checkScheduleRange(from, to string) error {
	fromDay, errFrom := time.Parse(time.DateOnly, from)
	toDay, errTo := time.Parse(time.DateOnly, to)
	if errFrom != nil || errTo != nil || toDay.Before(fromDay) || toDay.Sub(fromDay) > maxScheduleRangeDays*24*time.Hour {
		return fmt.Errorf("%w: schedule range must be YYYY-MM-DD and at most 62 days", ErrInvalid)
	}
	return nil
}

func (s *Store) ListScheduleBetween(ctx context.Context, from, to string) ([]CrewAssignment, error) {
	if err := checkScheduleRange(from, to); err != nil {
		return nil, err
	}
	return s.queryCrewAssignments(ctx, `NOT c.is_sample AND c.archived_at IS NULL AND a.starts_on <= ? AND a.ends_on >= ?`, to, from)
}

func (s *Store) CrewAssignmentAlone(ctx context.Context, id int64) (CrewAssignment, error) {
	assignment, err := scanCrewAssignment(s.db.QueryRowContext(ctx,
		`SELECT `+crewAssignmentColumns+` FROM crew_assignments a JOIN cases c ON c.id = a.case_id WHERE a.id = ?`, id))
	return assignment, notFoundIfNoRows(err)
}

func (s *Store) GetCrewAssignment(ctx context.Context, id int64) (CrewAssignment, error) {
	var assignment CrewAssignment
	var photos crewOwnPhotos
	var labor []CrewLaborDay
	err := s.togetherUnlessBesideOthers(ctx,
		func(ctx context.Context) (err error) {
			assignment, err = s.CrewAssignmentAlone(ctx, id)
			return err
		},
		readOf(&photos, id, s.crewOwnPhotos),
		readOf(&labor, id, s.laborDaysFor))
	if err != nil {
		return CrewAssignment{}, err
	}
	assignment.setCoverHolds(s.today())
	assignment.PhotoIDs, assignment.LaborDays = nonNilIDs(photos.done), labor
	assignment.setHandoffPhotos(photos.handoff)
	assignment.setRework(nonNilIDs(photos.rework))
	return assignment, nil
}

type crewOwnPhotos struct {
	done, handoff, rework []int64
}

func (s *Store) crewOwnPhotos(ctx context.Context, id int64) (crewOwnPhotos, error) {
	var photos crewOwnPhotos
	owned := []struct {
		owner photoOwner
		ids   *[]int64
	}{{photoOwnerCrew, &photos.done}, {photoOwnerCrewHandoff, &photos.handoff}, {photoOwnerCrewRework, &photos.rework}}
	parts, args := make([]string, len(owned)), make([]any, len(owned))
	for i, part := range owned {
		parts[i] = fmt.Sprintf(`SELECT %d AS part, id FROM photos WHERE %s = ?`, i, photoOwnerColumns[part.owner])
		args[i] = id
	}
	err := eachRow(ctx, s.db, "crew photos", strings.Join(parts, " UNION ALL ")+` ORDER BY part, id`, args, func(row rowScanner) error {
		var part int
		var photoID int64
		if err := row.Scan(&part, &photoID); err != nil {
			return err
		}
		*owned[part].ids = append(*owned[part].ids, photoID)
		return nil
	})
	return photos, err
}

func (s *Store) CreateCrewAssignment(ctx context.Context, caseID int64, input CrewAssignmentInput) (CrewAssignment, error) {
	ids, err := s.CreateCrewAssignments(ctx, caseID, []CrewAssignmentInput{input})
	if err != nil {
		return CrewAssignment{}, err
	}
	return s.GetCrewAssignment(ctx, ids[0])
}

func (s *Store) CreateCrewAssignments(ctx context.Context, caseID int64, inputs []CrewAssignmentInput) ([]int64, error) {
	visits := make([]CrewAssignmentInput, len(inputs))
	for i, input := range inputs {
		var err error
		if visits[i], err = input.normalized(); err != nil {
			return nil, err
		}
	}
	var ids []int64
	err := s.inTx(ctx, func(tx *Tx) error {
		if err := ensureCaseExists(ctx, tx, caseID); err != nil {
			return err
		}
		now := s.timestamp()
		var err error
		if ids, err = s.insertCrewAssignments(ctx, tx, caseID, visits, "", now); err != nil {
			return err
		}
		return touchCase(ctx, tx, caseID, now)
	})
	return ids, err
}

func (s *Store) insertCrewAssignments(ctx context.Context, tx *Tx, caseID int64, visits []CrewAssignmentInput, draftKey, now string) ([]int64, error) {
	rows := make([][]any, len(visits))
	for i, visit := range visits {
		rows[i] = []any{caseID, visit.Trade, visit.CrewName, visit.CrewPhone, visit.StartsOn, visit.EndsOn, visit.Note, visit.AgreedPay, visit.DayRate, visit.SundayWork, encodedStandards(visit.Standards), draftKey, now}
	}
	ids, err := addRows(ctx, tx, "crew assignments",
		`crew_assignments (case_id, trade, crew_name, crew_phone, starts_on, ends_on, note, agreed_pay, day_rate, sunday_work, work_standards, draft_key, created_at)`,
		`(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, COALESCE(?, '[]'), ?, ?)`, rows)
	if err != nil {
		return nil, err
	}
	for i, visit := range visits {
		if err := s.saveCrewPhotoItems(ctx, tx, caseID, ids[i], visit.PhotoList); err != nil {
			return nil, err
		}
	}
	return ids, nil
}

func (s *Store) UpdateCrewAssignment(ctx context.Context, id int64, input CrewAssignmentInput) (CrewAssignment, string, error) {
	input, err := input.normalized()
	if err != nil {
		return CrewAssignment{}, "", err
	}
	answered, err := s.seenReschedule(ctx, id, input.AnswersReschedule)
	if err != nil {
		return CrewAssignment{}, "", err
	}
	var undoKey string
	err = s.inTx(ctx, func(tx *Tx) error {
		if answered != nil {
			if err := answered.lock(ctx, tx, id); err != nil {
				return err
			}
		}
		keepUndo, err := s.rememberCrewMove(ctx, tx, id, input)
		if err != nil {
			return err
		}
		if err := s.saveCrewAssignment(ctx, tx, id, input); err != nil {
			return err
		}
		undoKey, err = keepUndo()
		return err
	})
	if err != nil {
		return CrewAssignment{}, "", err
	}
	assignment, err := s.GetCrewAssignment(ctx, id)
	return assignment, undoKey, err
}

func (s *Store) saveCrewAssignment(ctx context.Context, tx *Tx, id int64, input CrewAssignmentInput) error {
	dates := CrewDates{StartsOn: input.StartsOn, EndsOn: input.EndsOn}
	err := s.keepShownStart(ctx, tx, id, input.StartsOn)
	if err != nil {
		return err
	}
	if input, err = s.startOverForReplacedCrew(ctx, tx, id, input); err != nil {
		return err
	}
	if err := ensurePayLeftToWorkOrder(ctx, tx, id, input.AgreedPay, input.DayRate); err != nil {
		return err
	}
	if err := moveCrewDates(ctx, tx, id, dates, s.timestamp()); err != nil {
		return err
	}
	var caseID int64
	err = tx.QueryRowContext(ctx,
		`UPDATE crew_assignments SET trade = ?, crew_name = ?, crew_phone = ?, starts_on = ?, ends_on = ?, note = ?, `+agreedPayChange+`, day_rate = ?, sunday_work = ?, work_standards = COALESCE(?, work_standards),
		 confirmed_at = CASE WHEN starts_on = ? AND ends_on = ? THEN confirmed_at END,
		 confirmed_by = CASE WHEN starts_on = ? AND ends_on = ? THEN confirmed_by ELSE '' END,
		 reschedule_requested_at = CASE WHEN starts_on = ? AND ends_on = ? THEN reschedule_requested_at END
		 WHERE id = ? RETURNING case_id`,
		input.Trade, input.CrewName, input.CrewPhone, input.StartsOn, input.EndsOn, input.Note, input.AgreedPay, input.AgreedPay, s.timestamp(), input.DayRate, input.SundayWork, encodedStandards(input.Standards),
		input.StartsOn, input.EndsOn, input.StartsOn, input.EndsOn, input.StartsOn, input.EndsOn, id).Scan(&caseID)
	if err != nil {
		return notFoundIfNoRows(err)
	}
	if err := saveExtrasInPay(ctx, tx, id, input.AgreedPay, input.Extras); err != nil {
		return err
	}
	return s.saveCrewPhotoItems(ctx, tx, caseID, id, input.PhotoList)
}

const agreedPayChange = `agreed_pay = ?, agreed_pay_set_at = CASE WHEN agreed_pay IS DISTINCT FROM CAST(? AS BIGINT) THEN ? ELSE agreed_pay_set_at END`

type CrewAgreedPayInput struct {
	AgreedPay *int64 `json:"agreedPay"`
	DayRate   *int64 `json:"dayRate"`

	Extras []CrewExtraInPay `json:"extras"`
}

func (s *Store) SetCrewAgreedPay(ctx context.Context, id int64, input CrewAgreedPayInput) (CrewAssignment, error) {
	if input.DayRate != nil && *input.DayRate != 0 {
		return s.setCrewDayRate(ctx, id, input)
	}
	pay := input.AgreedPay
	if pay != nil && *pay == 0 {
		pay = nil
	}
	if pay != nil && (*pay < 0 || *pay > MaxCrewClaimAmount) {
		return CrewAssignment{}, fmt.Errorf("%w: agreed pay must be between 1 and %d", ErrInvalid, MaxCrewClaimAmount)
	}
	current, err := s.GetCrewAssignment(ctx, id)
	if err != nil {
		return CrewAssignment{}, err
	}
	if current.workOrderDecides(pay) {
		return CrewAssignment{}, fmt.Errorf("%w: the work order decides the agreed pay", ErrWrongState)
	}
	if pay != nil && current.DayRate != nil {
		return CrewAssignment{}, fmt.Errorf("%w: day-rate schedule has no agreed pay", ErrWrongState)
	}
	err = s.inTx(ctx, func(tx *Tx) error {
		if _, err := tx.ExecContext(ctx, `UPDATE crew_assignments SET `+agreedPayChange+` WHERE id = ?`, pay, pay, s.timestamp(), id); err != nil {
			return fmt.Errorf("set crew agreed pay: %w", err)
		}
		return saveExtrasInPay(ctx, tx, id, pay, input.Extras)
	})
	if err != nil {
		return CrewAssignment{}, err
	}
	return s.GetCrewAssignment(ctx, id)
}

func (s *Store) setCrewDayRate(ctx context.Context, id int64, input CrewAgreedPayInput) (CrewAssignment, error) {
	rate := *input.DayRate
	if input.AgreedPay != nil && *input.AgreedPay != 0 {
		return CrewAssignment{}, fmt.Errorf("%w: choose either agreed pay or day rate", ErrInvalid)
	}
	if rate < 1 || rate > MaxCrewDayRate {
		return CrewAssignment{}, fmt.Errorf("%w: day rate must be between 1 and %d", ErrInvalid, MaxCrewDayRate)
	}
	current, err := s.GetCrewAssignment(ctx, id)
	if err != nil {
		return CrewAssignment{}, err
	}
	if current.workOrderDecides(nil) {
		return CrewAssignment{}, fmt.Errorf("%w: the work order decides the agreed pay", ErrWrongState)
	}
	if _, err := s.db.ExecContext(ctx, `UPDATE crew_assignments SET agreed_pay = NULL, day_rate = ? WHERE id = ?`, rate, id); err != nil {
		return CrewAssignment{}, fmt.Errorf("set crew day rate: %w", err)
	}
	return s.GetCrewAssignment(ctx, id)
}

func (s *Store) DeleteCrewAssignment(ctx context.Context, id int64) error {
	return s.inTx(ctx, func(tx *Tx) error { return s.deleteCrewAssignment(ctx, tx, id) })
}

func (s *Store) deleteCrewAssignment(ctx context.Context, tx *Tx, id int64) error {
	if err := keepPhotographedItems(ctx, tx, id); err != nil {
		return err
	}
	if err := revokeVisitAskLinks(ctx, tx, id, s.timestamp()); err != nil {
		return err
	}
	if err := reopenIssuesFixedBy(ctx, tx, id); err != nil {
		return err
	}
	result, err := tx.ExecContext(ctx, `DELETE FROM crew_assignments WHERE id = ?`, id)
	if err != nil {
		return fmt.Errorf("delete crew assignment: %w", err)
	}
	if affected, _ := result.RowsAffected(); affected == 0 {
		return ErrNotFound
	}
	return revokeShareLinks(ctx, tx, ShareCrew, id, s.timestamp())
}

func (s *Store) ConfirmCrewAssignment(ctx context.Context, id int64, by Requester) (CrewAssignment, error) {
	name, err := signerName(by.Name)
	if err != nil {
		return CrewAssignment{}, err
	}
	err = s.inTx(ctx, func(tx *Tx) error {
		if err := tx.QueryRowContext(ctx, `SELECT id FROM crew_assignments WHERE id = ? AND called_off_at IS NULL FOR UPDATE`, id).Scan(&id); err != nil {
			return notFoundIfNoRows(err)
		}
		if err := ensureLinkSeen(ctx, tx, ShareCrew, id, by.Seen); err != nil {
			return err
		}
		now := s.timestamp()
		tx.later(`UPDATE crew_assignments SET confirmed_at = ?, confirmed_by = ?, reschedule_requested_at = NULL, `+confirmCurrentDates+` WHERE id = ?`, now, name, now, id)
		return nil
	})
	if err != nil {
		return CrewAssignment{}, err
	}
	return answer(s, CrewAssignment{ID: id}, func() (CrewAssignment, error) { return s.GetCrewAssignment(ctx, id) })
}

type Crew struct {
	Name     string `json:"name"`
	Trade    string `json:"trade"`
	Phone    string `json:"phone"`
	LastSeen string `json:"lastSeen"`
}

func (s *Store) ListCrews(ctx context.Context) ([]Crew, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT DISTINCT ON (crew_name, trade) crew_name, trade, crew_phone, starts_on
		 FROM crew_assignments
		 WHERE crew_name <> '' AND `+notOfSample("case_id")+`
		 ORDER BY crew_name, trade, starts_on DESC, id DESC`)
	if err != nil {
		return nil, fmt.Errorf("list crews: %w", err)
	}
	defer func() { _ = rows.Close() }()
	crews := []Crew{}
	for rows.Next() {
		var crew Crew
		if err := rows.Scan(&crew.Name, &crew.Trade, &crew.Phone, &crew.LastSeen); err != nil {
			return nil, fmt.Errorf("scan crew: %w", err)
		}
		crews = append(crews, crew)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate crews: %w", err)
	}
	sort.SliceStable(crews, func(i, j int) bool { return crews[i].LastSeen > crews[j].LastSeen })
	return crews, nil
}

func (s *Store) SaveCrewPhoto(ctx context.Context, assignment CrewAssignment, forHandoff bool, contentType string, data io.Reader) (Photo, error) {
	var count int
	if err := s.db.QueryRowContext(ctx, `SELECT COUNT(*) FROM photos WHERE crew_assignment_id = ? OR crew_handoff_assignment_id = ?`, assignment.ID, assignment.ID).Scan(&count); err != nil {
		return Photo{}, fmt.Errorf("count crew photos: %w", err)
	}
	if count >= MaxCrewUploads {
		return Photo{}, fmt.Errorf("%w: too many crew photos", ErrWrongState)
	}
	photo, err := s.savePhoto(ctx, assignment.CaseID, contentType, data, photoOrigin{link: true})
	if err != nil {
		return Photo{}, err
	}
	owner := photoOwnerCrew
	if forHandoff {
		owner = photoOwnerCrewHandoff
	}
	if _, err := s.db.ExecContext(ctx, `UPDATE photos SET `+photoOwnerColumns[owner]+` = ? WHERE id = ?`, assignment.ID, photo.ID); err != nil {
		return Photo{}, fmt.Errorf("attach crew photo: %w", err)
	}
	if forHandoff {
		photo.CrewHandoffID = &assignment.ID
	} else {
		photo.CrewID = &assignment.ID
	}
	return photo, nil
}

type CrewDoneInput struct {
	Name               string   `json:"name"`
	Note               string   `json:"note"`
	PhotoIDs           []int64  `json:"photoIds"`
	UnfinishedItemKeys []string `json:"unfinishedItemKeys"`
	HandoffNote        string   `json:"handoffNote"`
	HandoffPhotoIDs    []int64  `json:"handoffPhotoIds"`

	PhotosMissingReason string `json:"photosMissingReason"`
}

func (input CrewDoneInput) normalized() (CrewDoneInput, error) {
	var err error
	if input.Name, err = signerName(input.Name); err != nil {
		return input, err
	}
	input.Note = strings.TrimSpace(input.Note)
	input.HandoffNote = strings.TrimSpace(input.HandoffNote)
	switch {
	case utf8.RuneCountInString(input.Note) > maxCrewNoteRune:
		return input, fmt.Errorf("%w: note is too long", ErrInvalid)
	case utf8.RuneCountInString(input.HandoffNote) > maxCrewNoteRune:
		return input, fmt.Errorf("%w: handoff note is too long", ErrInvalid)
	case len(input.PhotoIDs) > MaxCrewPhotos:
		return input, fmt.Errorf("%w: too many crew photos", ErrInvalid)
	case len(input.HandoffPhotoIDs) > MaxCrewHandoffPhotos:
		return input, fmt.Errorf("%w: too many handoff photos", ErrInvalid)
	}
	seen := map[int64]bool{}
	for _, photoID := range slices.Concat(input.PhotoIDs, input.HandoffPhotoIDs) {
		if seen[photoID] {
			return input, fmt.Errorf("%w: photo %d is listed twice", ErrInvalid, photoID)
		}
		seen[photoID] = true
	}
	return input, nil
}

func (s *Store) ReportCrewDone(ctx context.Context, id int64, input CrewDoneInput) (CrewAssignment, error) {
	input, err := input.normalized()
	if err != nil {
		return CrewAssignment{}, err
	}
	unfinished, err := s.unfinishedCrewWork(ctx, id, input.UnfinishedItemKeys)
	if err != nil {
		return CrewAssignment{}, err
	}
	err = s.inTx(ctx, func(tx *Tx) error {
		photos, err := crewDonePhotosOf(ctx, tx, id)
		if err != nil {
			return err
		}
		if err := keepCrewDonePhotos(ctx, tx, id, photos.own, input); err != nil {
			return err
		}
		reason, err := missingPhotosReason(photos.missing, input.PhotosMissingReason)
		if err != nil {
			return err
		}
		now := s.timestamp()
		var caseID int64
		err = tx.QueryRowContext(ctx,
			`UPDATE crew_assignments SET done_at = ?, done_by = ?, done_note = ?, done_unfinished = ?, handoff_note = ?, photo_missing_reason = ?, done_confirmed_at = NULL WHERE id = ? RETURNING case_id`,
			now, input.Name, input.Note, unfinished, input.HandoffNote, reason, id).Scan(&caseID)
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if err := rememberMissingAnswers(ctx, tx, id, reason); err != nil {
			return err
		}
		if err := rememberDoneContent(ctx, tx, id, doneAsShownToCrew); err != nil {
			return err
		}
		return touchCase(ctx, tx, caseID, now)
	})
	if err != nil {
		return CrewAssignment{}, err
	}
	return answer(s, CrewAssignment{ID: id}, func() (CrewAssignment, error) { return s.GetCrewAssignment(ctx, id) })
}

type crewDonePhotos struct {
	own     []int64
	missing bool
}

func crewDonePhotosOf(ctx context.Context, tx *Tx, assignmentID int64) (crewDonePhotos, error) {
	var photos crewDonePhotos
	err := eachRow(ctx, tx, "crew photos",
		`SELECT id, FALSE AS missing FROM photos WHERE crew_assignment_id = ? OR crew_handoff_assignment_id = ?
		 UNION ALL SELECT i.id, TRUE FROM crew_photo_items i WHERE i.crew_assignment_id = ? AND i.waived_at IS NULL AND NOT EXISTS (SELECT 1 FROM photos p WHERE p.crew_photo_item_id = i.id)
		 ORDER BY missing, id`, []any{assignmentID, assignmentID, assignmentID},
		func(row rowScanner) error {
			var id int64
			var missing bool
			if err := row.Scan(&id, &missing); err != nil {
				return err
			}
			if missing {
				photos.missing = true
			} else {
				photos.own = append(photos.own, id)
			}
			return nil
		})
	return photos, err
}

func keepCrewDonePhotos(ctx context.Context, tx *Tx, id int64, own []int64, input CrewDoneInput) error {
	for _, photoID := range slices.Concat(input.PhotoIDs, input.HandoffPhotoIDs) {
		if !slices.Contains(own, photoID) {
			return fmt.Errorf("%w: photo %d does not belong to this link", ErrInvalid, photoID)
		}
	}
	for _, photoID := range own {
		var doneOwner, handoffOwner any
		switch {
		case slices.Contains(input.PhotoIDs, photoID):
			doneOwner = id
		case slices.Contains(input.HandoffPhotoIDs, photoID):
			handoffOwner = id
		}
		if _, err := tx.ExecContext(ctx, `UPDATE photos SET crew_assignment_id = ?, crew_handoff_assignment_id = ? WHERE id = ?`, doneOwner, handoffOwner, photoID); err != nil {
			return fmt.Errorf("sort crew photo: %w", err)
		}
	}
	return nil
}

type CrewHandoffHiddenInput struct {
	Hidden bool `json:"hidden"`
}

func (s *Store) SetCrewHandoffHidden(ctx context.Context, id int64, input CrewHandoffHiddenInput) (CrewAssignment, error) {
	var hiddenAt any
	if input.Hidden {
		hiddenAt = s.timestamp()
	}
	result, err := s.db.ExecContext(ctx, `UPDATE crew_assignments SET handoff_hidden_at = ? WHERE id = ?`, hiddenAt, id)
	if err != nil {
		return CrewAssignment{}, fmt.Errorf("set crew handoff hidden: %w", err)
	}
	if affected, _ := result.RowsAffected(); affected == 0 {
		return CrewAssignment{}, ErrNotFound
	}
	return s.GetCrewAssignment(ctx, id)
}
