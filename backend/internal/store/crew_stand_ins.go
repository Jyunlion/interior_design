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
	Told   bool       `json:"told"`
	ToldAt *time.Time `json:"toldAt"`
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
	Candidates []StandInCandidate `json:"candidates"`
	Found      *StandInFound      `json:"found,omitempty"`
}

type StandInChoiceInput struct {
	AskID int64 `json:"askId"`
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
}

func (s *Store) StandIn(ctx context.Context, visitID int64) (StandIn, error) {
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
		readOf(&view.Blocked, visitID, s.crewReportedOn))
	if err != nil {
		return StandIn{}, err
	}
	if row != nil {
		view.Found = row.found(asks, view.Visit)
	}
	view.District, view.Candidates = domain.DistrictOf(view.Visit.CaseAddress), []StandInCandidate{}
	for _, contact := range contacts {
		if contact.isCrewOf(view.Visit) || view.Found != nil && contact.Name == view.Found.Before.Name {
			continue
		}
		view.Candidates = append(view.Candidates, view.candidate(contact, visits[contact.ID], lastCases[contact.ID], lastPays[contact.ID], asks))
	}
	slices.SortStableFunc(view.Candidates, func(a, b StandInCandidate) int { return cmp.Compare(min(len(a.Busy), 1), min(len(b.Busy), 1)) })
	return view, nil
}

func (view StandIn) candidate(contact CrewContact, visits []CrewBookVisit, lastCase string, pays []CrewLastPay, asks []VisitAsk) StandInCandidate {
	sameTrade := func(trade string) bool { return domain.SameTrade(trade, view.Visit.Trade) }
	candidate := StandInCandidate{ContactID: contact.ID, Name: contact.Name, Phone: contact.Phone, Trades: contact.Trades, SameTrade: slices.ContainsFunc(contact.Trades, sameTrade),
		LastCase: lastCase, Track: contact.Track, Busy: []CrewBookVisit{}}
	for _, visit := range visits {
		if (CrewDates{StartsOn: visit.StartsOn, EndsOn: visit.EndsOn}).overlaps(view.Visit.StartsOn, view.Visit.EndsOn) {
			candidate.Busy = append(candidate.Busy, visit)
		}
	}
	if index := slices.IndexFunc(pays, func(pay CrewLastPay) bool { return sameTrade(pay.Trade) }); index >= 0 {
		candidate.LastPay = &pays[index]
	}
	if index := slices.IndexFunc(asks, func(ask VisitAsk) bool { return ask.ContactID == contact.ID && ask.question == questionOf(view.Visit) }); index >= 0 {
		candidate.Ask = &asks[index]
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

func (s *Store) crewReportedOn(ctx context.Context, visitID int64) (bool, error) {
	var reported bool
	err := s.db.QueryRowContext(ctx, `SELECT a.crew_name <> '' AND `+crewReportedWork+` FROM crew_assignments a WHERE a.id = ?`, visitID).Scan(&reported)
	return reported, notFoundIfNoRows(err)
}

const standInRowQuery = `SELECT i.ask_id, i.before_name, i.before_starts_on, i.before_ends_on, i.before_told, i.before_told_at,
	EXISTS (SELECT 1 FROM crew_date_sends d WHERE d.crew_assignment_id = a.id AND d.sent_at >= i.chosen_at)
	  OR EXISTS (SELECT 1 FROM share_links l WHERE l.kind = 'crew' AND l.target_id = a.id AND l.revoked_at IS NULL AND l.sent_at >= i.chosen_at),
	a.confirmed_at IS NULL AND a.called_off_at IS NULL AND a.reschedule_requested_at IS NULL AND COALESCE(a.dates_changed_at, '') <= i.chosen_at
	  AND NOT EXISTS (SELECT 1 FROM crew_work_orders w WHERE w.crew_assignment_id = a.id AND i.before_name <> ''), ` + crewReportedWork + `
	FROM crew_stand_ins i JOIN crew_assignments a ON a.id = i.crew_assignment_id WHERE a.id = ?`

func (s *Store) standInRow(ctx context.Context, visitID int64) (*standInRow, error) {
	return readStandInRow(ctx, s.db, visitID)
}

func readStandInRow(ctx context.Context, q interface {
	QueryRowContext(ctx context.Context, query string, args ...any) *sql.Row
}, visitID int64) (*standInRow, error) {
	var found standInRow
	var toldAt sql.NullString
	err := q.QueryRowContext(ctx, standInRowQuery, visitID).Scan(&found.askID, &found.before.Name, &found.before.StartsOn, &found.before.EndsOn, &found.before.Told, &toldAt, &found.notified, &found.untouched, &found.recorded)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("read stand-in: %w", err)
	}
	found.before.ToldAt = parseTime(toldAt)
	return &found, nil
}

func (row standInRow) found(asks []VisitAsk, visit CrewAssignment) *StandInFound {
	index := slices.IndexFunc(asks, func(ask VisitAsk) bool { return ask.ID == row.askID })
	if index < 0 || asks[index].CrewName != visit.CrewName {
		return nil
	}
	found := StandInFound{Ask: asks[index], Before: row.before, Others: []VisitAsk{}, Notified: row.notified}
	heard := row.notified || row.before.ToldAt != nil
	for _, ask := range asks {
		if ask.ID != row.askID && ask.question == found.Ask.question && ask.SentAt != nil {
			found.Others = append(found.Others, ask)
			heard = heard || ask.ToldAt != nil
		}
	}
	found.CanUndo = !heard && row.untouched && !row.recorded
	return &found
}

func (s *Store) ChooseStandIn(ctx context.Context, visitID int64, input StandInChoiceInput) error {
	ask, visit, err := s.askedVisit(ctx, input.AskID)
	if err != nil {
		return err
	}
	if visit.ID != visitID {
		return ErrNotFound
	}
	if visit.DoneAt != nil || visit.CalledOffAt != nil {
		return errVisitNeedsNobody
	}
	if ask.question != questionOf(visit) {
		return errVisitAskOutdated
	}
	return s.inTx(ctx, func(tx *Tx) error {
		var unchanged bool
		if err := tx.QueryRowContext(ctx, `SELECT crew_name = ? AND starts_on = ? AND ends_on = ? AND done_at IS NULL AND called_off_at IS NULL FROM crew_assignments WHERE id = ? FOR UPDATE`,
			visit.CrewName, visit.plannedStartsOn, visit.EndsOn, visitID).Scan(&unchanged); err != nil {
			return notFoundIfNoRows(err)
		}
		if !unchanged {
			return errVisitAskOutdated
		}
		if err := rememberBeforeStandIn(ctx, tx, visit, ask.ID, s.timestamp()); err != nil {
			return err
		}
		replacement, err := visit.handedTo(ctx, tx, ask)
		if err != nil {
			return err
		}
		return s.saveCrewAssignment(ctx, tx, visitID, replacement)
	})
}

func (visit CrewAssignment) handedTo(ctx context.Context, tx *Tx, ask VisitAsk) (CrewAssignmentInput, error) {
	input := visit.CrewAssignmentInput
	input.CrewName, input.PhotoList, input.Standards, input.SameCrew = ask.CrewName, nil, nil, false
	if err := tx.QueryRowContext(ctx, `SELECT COALESCE((SELECT phone FROM crew_contacts WHERE id = ?), '')`, ask.ContactID).Scan(&input.CrewPhone); err != nil {
		return input, fmt.Errorf("read stand-in phone: %w", err)
	}
	if visit.CrewName != "" {
		input.AgreedPay, input.DayRate = nil, nil
	}
	if ask.Answer == VisitAskOtherDates {
		input.StartsOn, input.EndsOn = ask.AnswerStartsOn, ask.AnswerEndsOn
	}
	return input, nil
}

func rememberBeforeStandIn(ctx context.Context, tx *Tx, visit CrewAssignment, askID int64, now string) error {
	_, err := tx.ExecContext(ctx,
		`INSERT INTO crew_stand_ins (crew_assignment_id, case_id, ask_id, before_name, before_starts_on, before_ends_on, before_told, before_visit, chosen_at)
		 SELECT a.id, a.case_id, ?, a.crew_name, COALESCE(heard.starts_on, NULLIF(a.known_starts_on, ''), ?), COALESCE(heard.ends_on, NULLIF(a.known_ends_on, ''), a.ends_on),
		   a.crew_name <> '' AND (heard.at IS NOT NULL OR a.known_starts_on <> '' OR a.confirmed_at IS NOT NULL OR a.reschedule_requested_at IS NOT NULL),
		   CAST(jsonb_build_object('visit', to_jsonb(a),
		     'workOrders', COALESCE((SELECT jsonb_agg(to_jsonb(w) ORDER BY w.id) FROM crew_work_orders w WHERE w.crew_assignment_id = a.id), '[]'),
		     'contentViews', COALESCE((SELECT jsonb_agg(to_jsonb(v)) FROM crew_content_views v WHERE v.crew_assignment_id = a.id), '[]'),
		     'dateSends', COALESCE((SELECT jsonb_agg(to_jsonb(d)) FROM crew_date_sends d WHERE d.crew_assignment_id = a.id), '[]'),
		     'drawingViews', COALESCE((SELECT jsonb_agg(g.id) FROM crew_drawing_views g WHERE g.crew_assignment_id = a.id), '[]'),
		     'links', COALESCE((SELECT jsonb_agg(l.token) FROM share_links l WHERE l.kind = ? AND l.target_id = a.id AND l.revoked_at IS NULL), '[]')) AS TEXT), ?
		 FROM crew_assignments a `+crewLastHeard+` WHERE a.id = ?
		 ON CONFLICT (crew_assignment_id) DO UPDATE SET ask_id = excluded.ask_id, before_name = excluded.before_name, before_starts_on = excluded.before_starts_on, before_ends_on = excluded.before_ends_on,
		   before_told = excluded.before_told, before_told_at = NULL, before_visit = excluded.before_visit, chosen_at = excluded.chosen_at`,
		askID, visit.StartsOn, ShareCrew, now, visit.ID)
	if err != nil {
		return fmt.Errorf("remember visit before stand-in: %w", err)
	}
	return nil
}

func (s *Store) UndoStandIn(ctx context.Context, visitID int64) error {
	view, err := s.StandIn(ctx, visitID)
	if err != nil {
		return err
	}
	if view.Found == nil || !view.Found.CanUndo {
		return errStandInAlreadyHeard
	}
	return s.inTx(ctx, func(tx *Tx) error {
		if err := tx.QueryRowContext(ctx, `SELECT id FROM crew_assignments WHERE id = ? FOR UPDATE`, visitID).Scan(&visitID); err != nil {
			return notFoundIfNoRows(err)
		}
		row, err := readStandInRow(ctx, tx, visitID)
		if err != nil {
			return err
		}
		if row == nil || row.askID != view.Found.Ask.ID || row.notified || row.recorded || !row.untouched || row.before.ToldAt != nil {
			return errStandInAlreadyHeard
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
		{`UPDATE crew_assignments a SET crew_name = b.crew_name, crew_phone = b.crew_phone, starts_on = b.starts_on, ends_on = b.ends_on, agreed_pay = b.agreed_pay, day_rate = b.day_rate,
		   confirmed_at = b.confirmed_at, confirmed_by = b.confirmed_by, known_starts_on = b.known_starts_on, known_ends_on = b.known_ends_on, known_confirmed = b.known_confirmed,
		   dates_changed_at = b.dates_changed_at, dates_seen_at = b.dates_seen_at, pay_acked_at = b.pay_acked_at, pay_acked_by = b.pay_acked_by, pay_acked_amount = b.pay_acked_amount, pay_acked_per_day = b.pay_acked_per_day,
		   reschedule_requested_at = b.reschedule_requested_at, reschedule_by = b.reschedule_by, reschedule_starts_on = b.reschedule_starts_on, reschedule_ends_on = b.reschedule_ends_on,
		   reschedule_reason = b.reschedule_reason, reschedule_after_move = b.reschedule_after_move, designer_memo = b.designer_memo, work_order_skipped = b.work_order_skipped
		 FROM jsonb_populate_record(CAST(NULL AS crew_assignments), ` + before + ` -> 'visit') b WHERE a.id = ?`, []any{visitID, visitID}},
		{`DELETE FROM crew_content_views WHERE crew_assignment_id = ?`, []any{visitID}},
		returned("crew_work_orders", "workOrders"),
		returned("crew_content_views", "contentViews"),
		returned("crew_date_sends", "dateSends"),
		{`UPDATE crew_drawing_views SET crew_assignment_id = ? WHERE id IN (SELECT CAST(jsonb_array_elements_text(` + before + ` -> 'drawingViews') AS BIGINT))`, []any{visitID, visitID}},
		{`UPDATE share_links SET revoked_at = NULL WHERE token IN (SELECT jsonb_array_elements_text(` + before + ` -> 'links'))`, []any{visitID}},
		{`DELETE FROM crew_stand_ins WHERE crew_assignment_id = ?`, []any{visitID}},
	}
}

func (s *Store) RecordStandInTold(ctx context.Context, visitID int64, input StandInToldInput) error {
	now := s.timestamp()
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
		return nil
	})
}
