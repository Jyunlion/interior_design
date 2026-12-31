package store

import (
	"cmp"
	"context"
	"database/sql"
	"errors"
	"fmt"
	"slices"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

var (
	errVisitNeedsNobody    = fmt.Errorf("%w: this visit no longer needs a crew", ErrWrongState)
	errVisitAskClosed      = fmt.Errorf("%w: nobody is needed for this visit any more", ErrWrongState)
	errVisitAskOutdated    = fmt.Errorf("%w: the visit changed after the crew was asked", ErrWrongState)
	errStandInAlreadyHeard = fmt.Errorf("%w: somebody was already told about the stand-in", ErrWrongState)
)

type StandInCandidate struct {
	ContactID int64           `json:"contactId"`
	Name      string          `json:"name"`
	Phone     string          `json:"phone"`
	Trades    []string        `json:"trades"`
	SameTrade bool            `json:"sameTrade"`
	Busy      []CrewBookVisit `json:"busy"`
	LastCase  string          `json:"lastCase"`
	Track     *CrewTrack      `json:"track,omitempty"`
	LastPay   *CrewLastPay    `json:"lastPay,omitempty"`
	Ask       *VisitAsk       `json:"ask,omitempty"`
}

type StandInBefore struct {
	Name string `json:"name"`
	CrewDates
	VisitID    int64      `json:"visitId,omitempty"`
	Covers     bool       `json:"covers,omitempty"`
	Keeps      *CrewDates `json:"keeps,omitempty"`
	ClaimedPay int64      `json:"claimedPay,omitempty"`
	Told       bool       `json:"told"`
	ToldAt     *time.Time `json:"toldAt"`
}

type StandInFound struct {
	Ask      VisitAsk      `json:"ask"`
	Before   StandInBefore `json:"before"`
	Others   []VisitAsk    `json:"others"`
	Notified bool          `json:"notified"`
	CanUndo  bool          `json:"canUndo"`
}

type StandIn struct {
	Visit      CrewAssignment     `json:"visit"`
	District   string             `json:"district"`
	Blocked    bool               `json:"blocked"`
	Reported   []CrewReport       `json:"reported,omitempty"`
	Rest       *StandInRest       `json:"rest,omitempty"`
	Days       []string           `json:"days,omitempty"`
	HandedTo   *HandedTo          `json:"handedTo,omitempty"`
	Candidates []StandInCandidate `json:"candidates"`
	Found      *StandInFound      `json:"found,omitempty"`
}

type StandInPlace struct {
	VisitID int64
	CrewDates
}

type StandInChoiceInput struct {
	AskID     int64 `json:"askId"`
	ContactID int64 `json:"contactId"`
}

type StandInToldInput struct {
	AskIDs []int64 `json:"askIds"`
	Before bool    `json:"before"`
}

type standInRow struct {
	askID     int64
	before    StandInBefore
	notified  bool
	untouched bool
	recorded  bool
	chosenAt  *time.Time
	split     bool
}

func (s *Store) StandIn(ctx context.Context, place StandInPlace) (StandIn, error) {
	visitID := place.VisitID
	var reports visitReports
	var view StandIn
	var contacts []CrewContact
	var visits map[int64][]CrewBookVisit
	var lastCases map[int64]string
	var lastPays map[int64][]CrewLastPay
	var asks []VisitAsk
	var row *standInRow
	err := s.Together(ctx,
		readInto(&contacts, s.ListCrewContacts),
		readOf(&view.Visit, visitID, s.GetCrewAssignment),
		readOf(&asks, visitID, s.visitAsks),
		readOf(&row, visitID, s.standInRow),
		readInto(&visits, s.crewBookVisits),
		readInto(&lastCases, s.crewBookLastCases),
		readInto(&lastPays, s.allCrewPays),
		readOf(&reports, visitID, s.visitReports))
	if err != nil {
		return StandIn{}, err
	}
	if place.CrewDates == (CrewDates{}) && row == nil {
		place.CrewDates = lastPicked(asks, view.Visit, reports, s.today())
	}
	need, err := needOf(view.Visit, reports, place.CrewDates, s.today())
	if err != nil {
		return StandIn{}, err
	}
	view.Blocked, view.Reported, view.Rest, view.HandedTo = len(reports.kinds) > 0, reports.kinds, need.rest, reports.handedTo
	view.Days = reports.daysLeft(view.Visit, s.today())
	if row != nil {
		view.Found = row.found(asks, view.Visit)
	}
	view.District, view.Candidates = domain.DistrictOf(view.Visit.CaseAddress), []StandInCandidate{}
	for _, contact := range contacts {
		if contact.isCrewOf(view.Visit) || view.Found != nil && contact.Name == view.Found.Before.Name {
			continue
		}
		view.Candidates = append(view.Candidates, need.candidate(contact, visits[contact.ID], lastCases[contact.ID], lastPays[contact.ID], asks))
	}
	slices.SortStableFunc(view.Candidates, func(a, b StandInCandidate) int { return cmp.Compare(min(len(a.Busy), 1), min(len(b.Busy), 1)) })
	return view, nil
}

func lastPicked(asks []VisitAsk, visit CrewAssignment, reports visitReports, today string) CrewDates {
	var picked CrewDates
	var latest time.Time
	for _, ask := range asks {
		for _, at := range []*time.Time{ask.SentAt, ask.AnsweredAt} {
			if at == nil || !at.After(latest) {
				continue
			}
			if need, err := needOf(visit, reports, ask.picks(reports), today); err == nil && need.question() == ask.question {
				picked, latest = CrewDates{}, *at
				if ask.someDays {
					picked = ask.question.CrewDates
				}
			}
		}
	}
	return picked
}

func (need visitNeed) candidate(contact CrewContact, visits []CrewBookVisit, lastCase string, pays []CrewLastPay, asks []VisitAsk) StandInCandidate {
	sameTrade := func(trade string) bool { return domain.SameTrade(trade, need.visit.Trade) }
	candidate := StandInCandidate{ContactID: contact.ID, Name: contact.Name, Phone: contact.Phone, Trades: contact.Trades, SameTrade: slices.ContainsFunc(contact.Trades, sameTrade),
		LastCase: lastCase, Track: contact.Track, Busy: []CrewBookVisit{}}
	if index := slices.IndexFunc(pays, func(pay CrewLastPay) bool { return sameTrade(pay.Trade) }); index >= 0 {
		candidate.LastPay = &pays[index]
	}
	if index := slices.IndexFunc(asks, func(ask VisitAsk) bool { return ask.ContactID == contact.ID && ask.question == need.question() }); index >= 0 {
		candidate.Ask = &asks[index]
	}
	comes := need.dates()
	if candidate.Ask != nil && candidate.Ask.Answer == VisitAskOtherDates {
		comes = candidate.Ask.offered()
	}
	for _, visit := range visits {
		if need.worksWith(comes, visit) {
			candidate.Busy = append(candidate.Busy, visit)
		}
	}
	return candidate
}

func (contact CrewContact) isCrewOf(visit CrewAssignment) bool {
	digits := phoneDigits(visit.CrewPhone)
	return visit.CrewName != "" && slices.Contains(contact.payeeNames(), visit.CrewName) || digits != "" && digits == phoneDigits(contact.Phone)
}

func (s *Store) allCrewPays(ctx context.Context) (map[int64][]CrewLastPay, error) {
	pays := map[int64][]CrewLastPay{}
	err := eachRow(ctx, s.db, "crew pays",
		`SELECT m.contact_id, COALESCE(a.agreed_pay, a.day_rate), TRIM(a.trade), a.case_id, c.name, CAST(`+crewEntryDayOf("a")+` AS TEXT), a.day_rate IS NOT NULL
		 FROM `+crewAssignmentMatches+` m JOIN crew_assignments a ON a.id = m.assignment_id JOIN `+realCases+` c ON c.id = a.case_id
		 WHERE a.agreed_pay IS NOT NULL OR a.day_rate IS NOT NULL
		 ORDER BY a.starts_on DESC, a.id DESC`, nil,
		func(row rowScanner) error {
			var contactID int64
			var pay CrewLastPay
			if err := row.Scan(&contactID, &pay.Amount, &pay.Trade, &pay.CaseID, &pay.CaseName, scanEntryDay(&pay.StartsOn), &pay.PerDay); err != nil {
				return err
			}
			pays[contactID] = append(pays[contactID], pay)
			return nil
		})
	return pays, err
}

var standInRowQuery = `SELECT i.ask_id, i.before_name, i.before_starts_on, i.before_ends_on, i.before_told, i.before_told_at,
	EXISTS (SELECT 1 FROM crew_date_sends d WHERE d.crew_assignment_id = a.id AND d.sent_at >= i.chosen_at AND d.by_phone IS NOT TRUE)
	  OR EXISTS (SELECT 1 FROM share_links l WHERE l.kind = 'crew' AND l.target_id = a.id AND l.revoked_at IS NULL AND l.sent_at >= i.chosen_at),
	a.confirmed_at IS NULL AND a.called_off_at IS NULL AND a.reschedule_requested_at IS NULL AND COALESCE(a.dates_changed_at, '') <= i.chosen_at AND COALESCE(a.arrived_at, '') <= i.chosen_at
	  AND NOT EXISTS (SELECT 1 FROM crew_work_orders w WHERE w.crew_assignment_id = a.id AND i.before_name <> '')
	  AND (i.handed_before = '' OR a.covers_days OR v.id IS NOT NULL AND v.done_at IS NULL AND v.dates_seen_at IS NULL AND v.called_off_told_at IS NULL AND COALESCE(v.dates_changed_at, '') <= i.chosen_at), ` + crewReportedWork + `,
	i.chosen_at, i.handed_before <> '', i.handed_before <> '' AND a.covers_days, COALESCE(v.id, 0), v.id IS NOT NULL AND v.called_off_at IS NULL, CAST(` + crewEntryDayOf("v") + ` AS TEXT), COALESCE(v.ends_on, ''),
	COALESCE((SELECT SUM(k.amount) FROM crew_claims k WHERE k.crew_assignment_id = v.id AND k.status NOT IN ('returned', 'withdrawn')), 0)
	FROM crew_stand_ins i JOIN crew_assignments a ON a.id = i.crew_assignment_id
	LEFT JOIN crew_assignments v ON i.handed_before <> '' AND v.id = a.continues_visit_id WHERE a.id = ?`

func (s *Store) standInRow(ctx context.Context, visitID int64) (*standInRow, error) {
	return readStandInRow(ctx, s.db, visitID)
}

func readStandInRow(ctx context.Context, q interface {
	QueryRowContext(ctx context.Context, query string, args ...any) *sql.Row
}, visitID int64) (*standInRow, error) {
	var found standInRow
	var toldAt, chosenAt sql.NullString
	var keeps CrewDates
	var kept bool
	err := q.QueryRowContext(ctx, standInRowQuery, visitID).Scan(&found.askID, &found.before.Name, &found.before.StartsOn, &found.before.EndsOn, &found.before.Told, &toldAt, &found.notified, &found.untouched, &found.recorded,
		&chosenAt, &found.split, &found.before.Covers, &found.before.VisitID, &kept, scanEntryDay(&keeps.StartsOn), &keeps.EndsOn, &found.before.ClaimedPay)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("read stand-in: %w", err)
	}
	found.before.ToldAt, found.chosenAt = parseTime(toldAt), parseTime(chosenAt)
	if kept {
		found.before.Keeps = &keeps
	}
	return &found, nil
}

func (row standInRow) found(asks []VisitAsk, visit CrewAssignment) *StandInFound {
	index := slices.IndexFunc(asks, func(ask VisitAsk) bool { return ask.ID == row.askID })
	if index < 0 || asks[index].CrewName != visit.CrewName {
		return nil
	}
	found := StandInFound{Ask: asks[index], Before: row.before, Others: []VisitAsk{}, Notified: row.notified}
	heard := row.notified || row.before.ToldAt != nil
	for _, ask := range slices.Backward(asks) {
		sameContact := func(other VisitAsk) bool { return ask.ContactID != 0 && other.ContactID == ask.ContactID }
		if !found.waitsToHear(ask, visit, row.split) || slices.ContainsFunc(found.Others, sameContact) {
			continue
		}
		found.Others = append(found.Others, ask)
		heard = heard || ask.ToldAt != nil && row.chosenAt != nil && !ask.ToldAt.Before(*row.chosenAt)
	}
	slices.Reverse(found.Others)
	found.CanUndo = !heard && row.untouched && !row.recorded
	return &found
}

func (found StandInFound) others(askID int64) bool {
	return slices.ContainsFunc(found.Others, func(other VisitAsk) bool { return other.ID == askID })
}

func (found StandInFound) waitsToHear(ask VisitAsk, visit CrewAssignment, split bool) bool {
	sharesDays := (split || ask.someDays) && ask.question.overlaps(found.Ask.question.StartsOn, found.Ask.question.EndsOn)
	aboutThisVisit := sharesDays || ask.question.EndsOn == found.Ask.question.EndsOn || ask.question.CrewDates == questionOf(visit).CrewDates
	toldAsBefore := found.Before.Told && ask.CrewName == found.Before.Name
	return aboutThisVisit && !toldAsBefore && ask.ID != found.Ask.ID && ask.CrewName != visit.CrewName && (ask.SentAt != nil || ask.ByPhone && ask.Answer != VisitAskNo)
}

func (s *Store) ChooseStandIn(ctx context.Context, place StandInPlace, input StandInChoiceInput) (int64, error) {
	if input.AskID == 0 && input.ContactID == 0 {
		return 0, fmt.Errorf("%w: who comes instead is required", ErrInvalid)
	}
	var visit CrewAssignment
	var reports visitReports
	var asks []VisitAsk
	var row *standInRow
	if err := s.Together(ctx, readOf(&visit, place.VisitID, s.CrewAssignmentAlone), readOf(&reports, place.VisitID, s.visitReports), readOf(&asks, place.VisitID, s.visitAsks), readOf(&row, place.VisitID, s.standInRow)); err != nil {
		return 0, err
	}
	var found *StandInFound
	if row != nil {
		found = row.found(asks, visit)
	}
	var ask VisitAsk
	if input.AskID != 0 {
		index := slices.IndexFunc(asks, func(ask VisitAsk) bool { return ask.ID == input.AskID })
		if index < 0 {
			return 0, ErrNotFound
		}
		ask = asks[index]
		place.CrewDates = ask.picks(reports)
		if found != nil && len(reports.kinds) == 0 && found.others(ask.ID) {
			place.CrewDates = CrewDates{}
		}
	}
	need, err := needOf(visit, reports, place.CrewDates, s.today())
	switch {
	case !need.open():
		return 0, errVisitNeedsNobody
	case err != nil && input.AskID != 0:
		return 0, errVisitAskOutdated
	case err != nil:
		return 0, err
	}
	stillAsked := ask.question == need.question() || found != nil && need.rest == nil && found.others(ask.ID)
	if input.AskID != 0 && !stillAsked {
		return 0, errVisitAskOutdated
	}
	chosen := visit.ID
	err = s.inTx(ctx, func(tx *Tx) error {
		var unchanged bool
		if err := tx.QueryRowContext(ctx, `SELECT crew_name = ? AND starts_on = ? AND ends_on = ? AND done_at IS NULL AND called_off_at IS NULL FROM crew_assignments WHERE id = ? FOR UPDATE`,
			visit.CrewName, visit.plannedStartsOn, visit.EndsOn, visit.ID).Scan(&unchanged); err != nil {
			return notFoundIfNoRows(err)
		}
		if !unchanged {
			return errVisitAskOutdated
		}
		if input.AskID == 0 {
			if ask, err = visitAskOf(ctx, tx, need, input.ContactID, s.timestamp()); err != nil {
				return err
			}
		}
		if need.rest != nil {
			chosen, err = s.handOver(ctx, tx, need, ask)
			return err
		}
		return s.replaceCrew(ctx, tx, visit, ask, found)
	})
	return chosen, err
}

func (s *Store) replaceCrew(ctx context.Context, tx *Tx, visit CrewAssignment, ask VisitAsk, found *StandInFound) error {
	now, keepsPay, nobodyHeard := s.timestamp(), visit.CrewName == "", false
	if found != nil {
		if err := rememberAgreedByPhone(ctx, tx, found.Ask.ID, now); err != nil {
			return err
		}
		row, err := readStandInRow(ctx, tx, visit.ID)
		if err != nil {
			return err
		}
		nobodyHeard = found.CanUndo && row != nil && row.askID == found.Ask.ID && row.canStillUndo()
		keepsPay = keepsPay || nobodyHeard && row.before.Name == ""
	}
	if nobodyHeard {
		if _, err := tx.ExecContext(ctx, `UPDATE crew_stand_ins SET ask_id = ?, chosen_at = ? WHERE crew_assignment_id = ?`, ask.ID, now, visit.ID); err != nil {
			return fmt.Errorf("switch stand-in: %w", err)
		}
	} else if err := rememberBeforeStandIn(ctx, tx, visit, visit.ID, ask.ID, now); err != nil {
		return err
	}
	replacement, err := visit.handedTo(ctx, tx, ask)
	if err != nil {
		return err
	}
	if !keepsPay {
		replacement.AgreedPay, replacement.DayRate = nil, nil
	}
	return s.saveCrewAssignment(ctx, tx, visit.ID, replacement)
}

func (row standInRow) canStillUndo() bool {
	return !row.notified && !row.recorded && row.untouched && row.before.ToldAt == nil
}

func rememberAgreedByPhone(ctx context.Context, tx *Tx, askID int64, now string) error {
	_, err := tx.ExecContext(ctx, `UPDATE crew_visit_asks SET answer = ?, by_phone = TRUE, answered_at = ?, seen_at = ? WHERE id = ? AND answer NOT IN (?, ?)`, VisitAskYes, now, now, askID, VisitAskYes, VisitAskOtherDates)
	if err != nil {
		return fmt.Errorf("remember who agreed by phone: %w", err)
	}
	return nil
}

func (visit CrewAssignment) handedTo(ctx context.Context, tx *Tx, ask VisitAsk) (CrewAssignmentInput, error) {
	input := visit.CrewAssignmentInput
	input.CrewName, input.PhotoList, input.Standards, input.SameCrew = ask.CrewName, nil, nil, false
	if err := tx.QueryRowContext(ctx, `SELECT COALESCE((SELECT phone FROM crew_contacts WHERE id = ?), '')`, ask.ContactID).Scan(&input.CrewPhone); err != nil {
		return input, fmt.Errorf("read stand-in phone: %w", err)
	}
	input.StartsOn, input.EndsOn = ask.question.StartsOn, ask.question.EndsOn
	if ask.Answer == VisitAskOtherDates {
		input.StartsOn, input.EndsOn = ask.AnswerStartsOn, ask.AnswerEndsOn
	}
	return input, nil
}

func rememberBeforeStandIn(ctx context.Context, tx *Tx, visit CrewAssignment, comingVisitID, askID int64, now string) error {
	handedOver := comingVisitID != visit.ID
	_, err := tx.ExecContext(ctx,
		`INSERT INTO crew_stand_ins (crew_assignment_id, case_id, ask_id, before_name, before_starts_on, before_ends_on, before_told, before_visit, handed_before, chosen_at)
		 SELECT b.coming_id, b.case_id, b.ask_id, b.before_name, b.starts_on, b.ends_on, b.told, CASE WHEN b.handed_over THEN '{}' ELSE b.before END, CASE WHEN b.handed_over THEN b.before ELSE '' END, b.chosen_at FROM (SELECT CAST(? AS BIGINT) AS coming_id, CAST(? AS BOOLEAN) AS handed_over, a.case_id, CAST(? AS BIGINT) AS ask_id, a.crew_name AS before_name, COALESCE(heard.starts_on, NULLIF(a.known_starts_on, ''), ?) AS starts_on, COALESCE(heard.ends_on, NULLIF(a.known_ends_on, ''), a.ends_on) AS ends_on,
		   CAST(? AS BOOLEAN) OR a.crew_name <> '' AND (heard.at IS NOT NULL OR a.known_starts_on <> '' OR a.confirmed_at IS NOT NULL OR a.reschedule_requested_at IS NOT NULL) AS told,
		   CAST(jsonb_build_object('visit', to_jsonb(a),
		     'workOrders', COALESCE((SELECT jsonb_agg(to_jsonb(w) ORDER BY w.id) FROM crew_work_orders w WHERE w.crew_assignment_id = a.id), '[]'),
		     'contentViews', COALESCE((SELECT jsonb_agg(to_jsonb(v)) FROM crew_content_views v WHERE v.crew_assignment_id = a.id), '[]'),
		     'dateSends', COALESCE((SELECT jsonb_agg(to_jsonb(d)) FROM crew_date_sends d WHERE d.crew_assignment_id = a.id), '[]'),
		     'drawingViews', COALESCE((SELECT jsonb_agg(g.id) FROM crew_drawing_views g WHERE g.crew_assignment_id = a.id), '[]'),
		     'takeOvers', COALESCE((SELECT jsonb_agg(to_jsonb(k)) FROM crew_take_overs k WHERE k.crew_assignment_id = a.id), '[]'),
		     'leaveChecks', COALESCE((SELECT jsonb_agg(to_jsonb(v)) FROM site_leave_checks v WHERE v.crew_assignment_id = a.id), '[]'),
		     'fixesSent', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', i.id, 'fix_sent_at', i.fix_sent_at)) FROM crew_issues i WHERE i.fix_assignment_id = a.id AND i.fix_done_at IS NULL AND i.fix_sent_at IS NOT NULL), '[]'),
		     'links', COALESCE((SELECT jsonb_agg(l.token) FROM share_links l WHERE l.kind = ? AND l.target_id = a.id AND l.revoked_at IS NULL), '[]')) AS TEXT) AS before, CAST(? AS TEXT) AS chosen_at
		 FROM crew_assignments a `+crewLastHeard+` WHERE a.id = ?) b
		 ON CONFLICT (crew_assignment_id) DO UPDATE SET ask_id = excluded.ask_id, before_name = excluded.before_name, before_starts_on = excluded.before_starts_on, before_ends_on = excluded.before_ends_on,
		   before_told = excluded.before_told, before_told_at = NULL, before_visit = excluded.before_visit, handed_before = excluded.handed_before, chosen_at = excluded.chosen_at`,
		comingVisitID, handedOver, askID, visit.StartsOn, handedOver, ShareCrew, now, visit.ID)
	if err != nil {
		return fmt.Errorf("remember visit before stand-in: %w", err)
	}
	return nil
}

func (s *Store) UndoStandIn(ctx context.Context, place StandInPlace) (int64, error) {
	visitID := place.VisitID
	view, err := s.StandIn(ctx, place)
	if err != nil {
		return 0, err
	}
	if view.Found == nil || !view.Found.CanUndo {
		return 0, errStandInAlreadyHeard
	}
	returned := cmp.Or(view.Found.Before.VisitID, visitID)
	return returned, s.inTx(ctx, func(tx *Tx) error {
		if err := tx.QueryRowContext(ctx, `SELECT id FROM crew_assignments WHERE id = ? FOR UPDATE`, visitID).Scan(&visitID); err != nil {
			return notFoundIfNoRows(err)
		}
		row, err := readStandInRow(ctx, tx, visitID)
		if err != nil {
			return err
		}
		if row == nil || row.askID != view.Found.Ask.ID || !row.canStillUndo() {
			return errStandInAlreadyHeard
		}
		if row.split {
			return s.takeBackHandOver(ctx, tx, returned, visitID, row.before.Covers)
		}
		if err := revokeShareLinks(ctx, tx, ShareCrew, visitID, s.timestamp()); err != nil {
			return err
		}
		return tx.execTogether(ctx, putBackBeforeStandIn(visitID))
	})
}

func putBackBeforeStandIn(visitID int64) []statement {
	before := `(SELECT CAST(before_visit AS jsonb) FROM crew_stand_ins WHERE crew_assignment_id = ?)`
	returned := func(table, key string) statement {
		return statement{`INSERT INTO ` + table + ` SELECT * FROM jsonb_populate_recordset(CAST(NULL AS ` + table + `), ` + before + ` -> '` + key + `') ON CONFLICT DO NOTHING`, []any{visitID}}
	}
	return []statement{
		{`UPDATE crew_assignments a SET crew_name = b.crew_name, crew_phone = b.crew_phone, starts_on = b.starts_on, ends_on = b.ends_on, agreed_pay = b.agreed_pay, agreed_pay_set_at = b.agreed_pay_set_at, day_rate = b.day_rate,
		   confirmed_at = b.confirmed_at, confirmed_by = b.confirmed_by, known_starts_on = b.known_starts_on, known_ends_on = b.known_ends_on, known_confirmed = b.known_confirmed,
		   dates_changed_at = b.dates_changed_at, dates_seen_at = b.dates_seen_at, pay_acked_at = b.pay_acked_at, pay_acked_by = b.pay_acked_by, pay_acked_amount = b.pay_acked_amount, pay_acked_per_day = b.pay_acked_per_day,
		   reschedule_requested_at = b.reschedule_requested_at, reschedule_by = b.reschedule_by, reschedule_starts_on = b.reschedule_starts_on, reschedule_ends_on = b.reschedule_ends_on,
		   reschedule_reason = b.reschedule_reason, reschedule_after_move = b.reschedule_after_move, designer_memo = b.designer_memo, work_order_skipped = b.work_order_skipped, arrived_at = b.arrived_at
		 FROM jsonb_populate_record(CAST(NULL AS crew_assignments), ` + before + ` -> 'visit') b WHERE a.id = ?`, []any{visitID, visitID}},
		{`DELETE FROM crew_content_views WHERE crew_assignment_id = ?`, []any{visitID}},
		{`DELETE FROM crew_take_overs WHERE crew_assignment_id = ?`, []any{visitID}},
		{`DELETE FROM site_leave_checks WHERE crew_assignment_id = ?`, []any{visitID}},
		returned("crew_take_overs", "takeOvers"),
		returned("site_leave_checks", "leaveChecks"),
		returned("crew_work_orders", "workOrders"),
		returned("crew_content_views", "contentViews"),
		returned("crew_date_sends", "dateSends"),
		{`UPDATE crew_issues i SET fix_sent_at = b.fix_sent_at FROM jsonb_populate_recordset(CAST(NULL AS crew_issues), ` + before + ` -> 'fixesSent') b
		  WHERE i.id = b.id AND i.fix_assignment_id = ? AND i.fix_done_at IS NULL`, []any{visitID, visitID}},
		{`UPDATE crew_drawing_views SET crew_assignment_id = ? WHERE id IN (SELECT CAST(jsonb_array_elements_text(` + before + ` -> 'drawingViews') AS BIGINT))`, []any{visitID, visitID}},
		{`UPDATE share_links SET revoked_at = NULL WHERE token IN (SELECT jsonb_array_elements_text(` + before + ` -> 'links'))`, []any{visitID}},
		{`DELETE FROM crew_stand_ins WHERE crew_assignment_id = ?`, []any{visitID}},
	}
}

func (s *Store) RecordStandInTold(ctx context.Context, place StandInPlace, input StandInToldInput) error {
	visitID, now := place.VisitID, s.timestamp()
	return s.inTx(ctx, func(tx *Tx) error {
		if _, err := tx.ExecContext(ctx, `UPDATE crew_visit_asks SET told_at = ? WHERE crew_assignment_id = ? AND id = ANY(?)`, now, visitID, nonNilIDs(input.AskIDs)); err != nil {
			return fmt.Errorf("record crews told: %w", err)
		}
		if !input.Before {
			return nil
		}
		if _, err := tx.ExecContext(ctx, `UPDATE crew_stand_ins SET before_told_at = ? WHERE crew_assignment_id = ?`, now, visitID); err != nil {
			return fmt.Errorf("record replaced crew told: %w", err)
		}
		return recordHandOverTold(ctx, tx, visitID, now)
	})
}
