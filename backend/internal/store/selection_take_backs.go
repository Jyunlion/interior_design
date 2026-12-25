package store

import (
	"context"
	"database/sql"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const (
	selectionTakeBackWindow  = 24 * time.Hour
	maxSelectionTakeBacks    = 100
	takenBackOptionSeparator = "、"
)

type TakeBackBlocked string

const (
	TakeBackBlockedBySentOrder TakeBackBlocked = "change_order"
	TakeBackBlockedByWork      TakeBackBlocked = "arranged"
	TakeBackBlockedByTime      TakeBackBlocked = "expired"
)

type SelectionTakeBackInput struct {
	Name string `json:"name"`
}

type SelectionTakeBack struct {
	ID          int64           `json:"id"`
	CaseID      int64           `json:"caseId"`
	SelectionID *int64          `json:"selectionId"`
	Location    string          `json:"location"`
	Item        string          `json:"item"`
	Answer      SelectionStatus `json:"answer"`
	Spec        string          `json:"spec"`
	Note        string          `json:"note"`
	PriceDelta  *int64          `json:"priceDelta"`
	Comment     string          `json:"clientComment"`
	AnsweredAt  time.Time       `json:"answeredAt"`
	AnsweredBy  string          `json:"answeredBy"`
	TakenBackAt time.Time       `json:"takenBackAt"`
	TakenBackBy string          `json:"takenBackBy"`

	ChangeOrderID     *int64 `json:"changeOrderId"`
	ChangeOrderNumber int64  `json:"changeOrderNumber,omitempty"`
}

type crewCommitment struct {
	trade       string
	startsOn    string
	confirmedAt *time.Time
	doneAt      *time.Time
}

type builtOnSelections struct {
	ordered []int64
	crews   []crewCommitment
	today   string
}

func (s Selection) answeredAt() *time.Time {
	if s.Status == SelectionRejected || s.keptOriginal() {
		return s.RejectedAt
	}
	return s.ConfirmedAt
}

func (s *Store) takeBackExpired(selection Selection) bool {
	answeredAt := selection.answeredAt()
	return answeredAt != nil && !s.Now().Before(answeredAt.Add(selectionTakeBackWindow))
}

func (s *Store) takeBackOpen(selection Selection) bool {
	return selection.answeredAt() != nil && selection.AnswerID != 0 && !s.takeBackExpired(selection)
}

func standingAnswer(selection Selection, places map[selectionPlace]selectionProgress) bool {
	progress := places[selection.place()]
	switch {
	case progress.hasDraft:
		return false
	case progress.needsNewOptions():
		return selection.Status == SelectionRejected && selection.AnswerID == progress.rejected.AnswerID
	case progress.keptOriginal():
		return selection.keptOriginal() && selection.AnswerID == progress.kept.AnswerID
	default:
		return selection.Status == SelectionConfirmed && progress.confirmed != nil && progress.confirmed.ID == selection.ID
	}
}

func (built builtOnSelections) reliesOn(selection Selection) bool {
	if selection.Status != SelectionConfirmed {
		return false
	}
	return selection.PriceSettled || slices.Contains(built.ordered, selection.ID) ||
		slices.ContainsFunc(built.crews, func(crew crewCommitment) bool {
			return domain.SameTrade(crew.trade, selection.Trade) && crew.reliesOnAnswerFrom(*selection.ConfirmedAt, built.today)
		})
}

func (built builtOnSelections) blocks(selection Selection) TakeBackBlocked {
	switch {
	case selection.ChangeOrderID != nil && selection.ChangeOrderStatus != ChangeOrderDraft:
		return TakeBackBlockedBySentOrder
	case built.reliesOn(selection):
		return TakeBackBlockedByWork
	default:
		return ""
	}
}

func (crew crewCommitment) reliesOnAnswerFrom(answeredAt time.Time, today string) bool {
	if crew.confirmedAt != nil && !crew.confirmedAt.Before(answeredAt) {
		return true
	}
	return crew.startsOn <= today && (crew.doneAt == nil || !crew.doneAt.Before(answeredAt))
}

func (s *Store) builtOnSelections(ctx context.Context, q queryer, caseID int64) (builtOnSelections, error) {
	built := builtOnSelections{today: s.today()}
	err := eachRow(ctx, q, "work built on selections",
		`SELECT selection_id, '', NULL, NULL, NULL FROM material_orders WHERE case_id = ? AND selection_id IS NOT NULL
		 UNION ALL SELECT 0, trade, CAST(`+crewEntryDayOf("a")+` AS TEXT), confirmed_at, done_at FROM crew_assignments a WHERE case_id = ?`, []any{caseID, caseID},
		func(row rowScanner) error {
			var orderedID int64
			var crew crewCommitment
			var confirmedAt, doneAt sql.NullString
			if err := row.Scan(&orderedID, &crew.trade, scanEntryDay(&crew.startsOn), &confirmedAt, &doneAt); err != nil {
				return err
			}
			if orderedID != 0 {
				built.ordered = append(built.ordered, orderedID)
				return nil
			}
			crew.confirmedAt, crew.doneAt = parseTime(confirmedAt), parseTime(doneAt)
			built.crews = append(built.crews, crew)
			return nil
		})
	return built, err
}

func (s *Store) WithTakeBackDeadlines(ctx context.Context, caseID int64, selections []Selection) ([]Selection, error) {
	places := selectionProgressByPlace(selections)
	marked := slices.Clone(selections)
	for i, selection := range selections {
		if s.takeBackExpired(selection) && standingAnswer(selection, places) {
			marked[i].TakeBackBlocked = TakeBackBlockedByTime
		}
	}
	candidate := func(selection Selection) bool {
		return s.takeBackOpen(selection) && standingAnswer(selection, places)
	}
	if !slices.ContainsFunc(selections, candidate) {
		return marked, nil
	}
	built, err := s.builtOnSelections(ctx, s.db, caseID)
	if err != nil {
		return nil, err
	}
	for i, selection := range selections {
		if !candidate(selection) {
			continue
		}
		if marked[i].TakeBackBlocked = built.blocks(selection); marked[i].TakeBackBlocked == "" {
			until := selection.answeredAt().Add(selectionTakeBackWindow)
			marked[i].TakeBackUntil = &until
		}
	}
	return marked, nil
}

func (s *Store) TakeBackSelection(ctx context.Context, caseID, selectionID int64, by Requester) error {
	name, err := signerName(by.Name)
	if err != nil {
		return err
	}
	return s.inTx(ctx, func(tx *Tx) error {
		if err := ensureCaseExists(ctx, tx, caseID); err != nil {
			return err
		}
		selections, err := lockSelections(ctx, tx, caseID)
		if err != nil {
			return err
		}
		index := slices.IndexFunc(selections, func(selection Selection) bool { return selection.ID == selectionID })
		if index < 0 {
			return ErrNotFound
		}
		answer := selections[index]
		if err := refreshChangeOrderStatus(ctx, tx, &answer); err != nil {
			return err
		}
		if err := s.ensureTakeBackAllowed(ctx, tx, answer, selections); err != nil {
			return err
		}
		now := s.timestamp()
		if err := insertSelectionTakeBack(ctx, tx, answer, answeredOptions(selections, answer), name, by, now); err != nil {
			return err
		}
		return s.reopenAnswer(ctx, tx, answer, selections, now)
	})
}

func (s *Store) reopenAnswer(ctx context.Context, tx *Tx, answer Selection, selections []Selection, now string) error {
	if _, err := tx.ExecContext(ctx,
		`UPDATE material_selections SET status = ?, confirmed_at = NULL, confirmed_by = '', confirmed_ip = '', confirmed_user_agent = '',
		   rejected_at = NULL, rejected_by = '', client_comment = '', answer_id = NULL, in_person_at = NULL, taken_back_at = ? WHERE case_id = ? AND answer_id = ?`,
		SelectionDraft, now, answer.CaseID, answer.AnswerID); err != nil {
		return fmt.Errorf("reopen taken back selection: %w", err)
	}
	if answer.ChangeOrderID != nil {
		if err := s.dropSelectionFromDraft(ctx, tx, *answer.ChangeOrderID, answer, selections); err != nil {
			return err
		}
	}
	if err := clearSelectionsReminder(ctx, tx, answer.CaseID); err != nil {
		return err
	}
	return touchCase(ctx, tx, answer.CaseID, now)
}

func refreshChangeOrderStatus(ctx context.Context, tx *Tx, answer *Selection) error {
	if answer.ChangeOrderID == nil {
		return nil
	}
	var err error
	_, answer.ChangeOrderStatus, err = changeOrderState(ctx, tx, *answer.ChangeOrderID)
	return err
}

func (s *Store) ensureTakeBackAllowed(ctx context.Context, tx *Tx, answer Selection, selections []Selection) error {
	if answer.Status == SelectionDraft {
		return fmt.Errorf("%w: this selection has no answer to take back", ErrWrongState)
	}
	if !standingAnswer(answer, selectionProgressByPlace(selections)) {
		return errTakeBackRelied()
	}
	if !s.takeBackOpen(answer) {
		return fmt.Errorf("%w: the time to take back this answer is over", ErrWrongState)
	}
	built, err := s.builtOnSelections(ctx, tx, answer.CaseID)
	if err != nil {
		return err
	}
	switch built.blocks(answer) {
	case TakeBackBlockedBySentOrder:
		return fmt.Errorf("%w: the change order for this answer was already sent", ErrWrongState)
	case TakeBackBlockedByWork:
		return errTakeBackRelied()
	}
	var count int
	if err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM selection_take_backs WHERE case_id = ?`, answer.CaseID).Scan(&count); err != nil {
		return fmt.Errorf("count taken back selections: %w", err)
	}
	if count >= maxSelectionTakeBacks {
		return fmt.Errorf("%w: too many taken back answers", ErrWrongState)
	}
	return nil
}

func errTakeBackRelied() error {
	return fmt.Errorf("%w: the designer already works with this answer", ErrWrongState)
}

func answeredOptions(selections []Selection, answer Selection) []Selection {
	if answer.Status == SelectionConfirmed {
		return []Selection{answer}
	}
	options := []Selection{}
	for _, selection := range selections {
		if selection.AnswerID == answer.AnswerID {
			options = append(options, selection)
		}
	}
	return options
}

func insertSelectionTakeBack(ctx context.Context, tx *Tx, answer Selection, options []Selection, name string, by Requester, now string) error {
	specs := make([]string, len(options))
	for i, option := range options {
		specs[i] = option.Spec
	}
	note, price := answer.Note, answer.PriceDelta
	if answer.Status != SelectionConfirmed {
		note, price = "", nil
	}
	_, err := tx.ExecContext(ctx,
		`INSERT INTO selection_take_backs (case_id, selection_id, location, item, answer, spec, note, price_delta, client_comment,
		   answered_at, answered_by, answered_ip, answered_user_agent, taken_back_at, taken_back_by, taken_back_ip, taken_back_user_agent, change_order_id)
		 SELECT case_id, id, location, item, status, ?, ?, ?, client_comment, COALESCE(confirmed_at, rejected_at),
		   CASE WHEN confirmed_at IS NULL THEN rejected_by ELSE confirmed_by END, confirmed_ip, confirmed_user_agent, ?, ?, ?, ?, change_order_id
		 FROM material_selections WHERE id = ?`,
		strings.Join(specs, takenBackOptionSeparator), note, price, now, name, by.IP, by.UserAgent, options[0].ID)
	if err != nil {
		return fmt.Errorf("record taken back selection: %w", err)
	}
	return nil
}

func (s *Store) ListSelectionTakeBacks(ctx context.Context, caseID int64) ([]SelectionTakeBack, error) {
	return listOfCase(ctx, s, caseID, s.listSelectionTakeBacks)
}

func (s *Store) listSelectionTakeBacks(ctx context.Context, scope caseScope) (byCase[SelectionTakeBack], error) {
	where, args := scope.filter("case_id")
	takeBacks := byCase[SelectionTakeBack]{}
	err := eachRow(ctx, s.db, "taken back selections",
		`SELECT id, case_id, selection_id, location, item, answer, spec, note, price_delta, client_comment, answered_at, answered_by, taken_back_at, taken_back_by,
		   change_order_id, COALESCE((SELECT o.number FROM change_orders o WHERE o.id = selection_take_backs.change_order_id), 0)
		 FROM selection_take_backs WHERE `+where+` ORDER BY id DESC`, args,
		func(row rowScanner) error {
			var entry SelectionTakeBack
			var selectionID, price, changeOrderID sql.NullInt64
			var answeredAt, takenBackAt string
			if err := row.Scan(&entry.ID, &entry.CaseID, &selectionID, &entry.Location, &entry.Item, &entry.Answer, &entry.Spec, &entry.Note, &price,
				&entry.Comment, &answeredAt, &entry.AnsweredBy, &takenBackAt, &entry.TakenBackBy, &changeOrderID, &entry.ChangeOrderNumber); err != nil {
				return err
			}
			entry.SelectionID, entry.PriceDelta, entry.ChangeOrderID = nullableID(selectionID), nullableID(price), nullableID(changeOrderID)
			entry.AnsweredAt, entry.TakenBackAt = mustParseTime(answeredAt), mustParseTime(takenBackAt)
			takeBacks.add(entry.CaseID, entry)
			return nil
		})
	return takeBacks, err
}
