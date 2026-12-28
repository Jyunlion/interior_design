package store

import (
	"context"
	"fmt"
	"slices"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type SelectionInPersonInput struct {
	Chosen bool `json:"chosen"`
}

func (s *Store) ChooseSelectionInPerson(ctx context.Context, id int64, input SelectionInPersonInput) (Selection, error) {
	err := s.inTx(ctx, func(tx *Tx) error { return s.chooseInPerson(ctx, tx, id, input.Chosen) })
	if err != nil {
		return Selection{}, err
	}
	return s.GetSelection(ctx, id)
}

func (s *Store) chooseInPerson(ctx context.Context, tx *Tx, id int64, wanted bool) error {
	var caseID int64
	if err := tx.QueryRowContext(ctx, `SELECT case_id FROM material_selections WHERE id = ?`, id).Scan(&caseID); err != nil {
		return notFoundIfNoRows(err)
	}
	if err := lockCase(ctx, tx, caseID); err != nil {
		return err
	}
	selections, err := lockSelections(ctx, tx, caseID)
	if err != nil {
		return err
	}
	index := slices.IndexFunc(selections, func(selection Selection) bool { return selection.ID == id })
	if index < 0 {
		return ErrNotFound
	}
	selection, now := selections[index], s.timestamp()
	placedOn, err := s.placeOnAgenda(ctx, tx, selection)
	if err != nil {
		return err
	}
	standing := standingInPerson(selections, selection.place())
	switch {
	case wanted && standing != nil && standing.ID == id:
		return nil
	case wanted && selection.Status == SelectionDraft:
		return recordInPersonSelection(ctx, tx, selections, selection, placedOn, now)
	case standing == nil || standing.AnswerID != selection.AnswerID || !wanted && standing.ID != id:
		return fmt.Errorf("%w: this option is not open for an in-person choice", ErrWrongState)
	}
	if err := s.undoInPersonSelection(ctx, tx, *standing, selections, now); err != nil {
		return err
	}
	if !wanted {
		return forgetInPersonLine(ctx, tx, selection)
	}
	return recordInPersonSelection(ctx, tx, answeredTogether(selections, standing.AnswerID), selection, placedOn, now)
}

func standingInPerson(selections []Selection, place selectionPlace) *Selection {
	progress := selectionProgressByPlace(selections)[place]
	if progress.hasDraft || progress.undecided() || progress.confirmed == nil || progress.confirmed.InPersonAt == nil {
		return nil
	}
	return progress.confirmed
}

func answeredTogether(selections []Selection, answerID int64) []Selection {
	options := []Selection{}
	for _, selection := range selections {
		if selection.AnswerID == answerID {
			selection.Status = SelectionDraft
			options = append(options, selection)
		}
	}
	return options
}

func recordInPersonSelection(ctx context.Context, tx *Tx, selections []Selection, chosen Selection, placedOn, now string) error {
	for _, option := range selections {
		if option.Status != SelectionDraft || option.place() != chosen.place() {
			continue
		}
		if option.ID == chosen.ID {
			if _, err := tx.ExecContext(ctx, `UPDATE material_selections SET status = ?, confirmed_at = ?, in_person_at = ?, answer_id = ? WHERE id = ?`,
				SelectionConfirmed, now, now, chosen.ID, option.ID); err != nil {
				return fmt.Errorf("choose selection in person: %w", err)
			}
			continue
		}
		if _, err := tx.ExecContext(ctx, `UPDATE material_selections SET status = ?, answer_id = ? WHERE id = ?`, SelectionDeclined, chosen.ID, option.ID); err != nil {
			return fmt.Errorf("decline selection in person: %w", err)
		}
	}
	if err := listInPersonLine(ctx, tx, chosen, placedOn, now); err != nil {
		return err
	}
	if err := clearSelectionsReminder(ctx, tx, chosen.CaseID); err != nil {
		return err
	}
	return touchCase(ctx, tx, chosen.CaseID, now)
}

func (s *Store) undoInPersonSelection(ctx context.Context, tx *Tx, answer Selection, selections []Selection, now string) error {
	if err := refreshChangeOrderStatus(ctx, tx, &answer); err != nil {
		return err
	}
	built, err := s.builtOnSelections(ctx, tx, answer.CaseID)
	if err != nil {
		return err
	}
	if built.holdsInPerson(answer) {
		return fmt.Errorf("%w: work was arranged from this in-person choice", ErrWrongState)
	}
	return s.reopenAnswer(ctx, tx, answer, selections, now)
}

func (built builtOnSelections) holdsInPerson(selection Selection) bool {
	if selection.InPersonAt.In(domain.Taipei).Format(time.DateOnly) == built.today {
		built.crews = slices.DeleteFunc(slices.Clone(built.crews), func(crew crewCommitment) bool {
			return crew.confirmedAt == nil || crew.confirmedAt.Before(*selection.InPersonAt)
		})
	}
	return built.blocks(selection) != ""
}

func (s *Store) WithInPersonUndo(ctx context.Context, caseID int64, selections []Selection) ([]Selection, error) {
	if !slices.ContainsFunc(selections, func(selection Selection) bool { return selection.InPersonAt != nil }) {
		return selections, nil
	}
	built, err := s.builtOnSelections(ctx, s.db, caseID)
	if err != nil {
		return nil, err
	}
	places := selectionProgressByPlace(selections)
	marked := slices.Clone(selections)
	for i, selection := range marked {
		marked[i].InPersonUndo = selection.InPersonAt != nil && standingAnswer(selection, places) && !built.holdsInPerson(selection)
	}
	return marked, nil
}

func (s Selection) agendaKey() string {
	return string(FinalSelections) + agendaKeySeparator + s.placeName()
}

func (s *Store) placeOnAgenda(ctx context.Context, tx *Tx, selection Selection) (string, error) {
	var meeting bool
	if err := tx.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM meeting_starts WHERE case_id = ?)`, selection.CaseID).Scan(&meeting); err != nil {
		return "", fmt.Errorf("find the meeting of an in-person choice: %w", err)
	}
	if !meeting {
		return "", nil
	}
	agenda, err := s.readingIn(tx).CaseMeetingAgenda(ctx, selection.CaseID)
	if err != nil {
		return "", err
	}
	for _, line := range agenda.Lines {
		if line.Key == selection.agendaKey() {
			return line.neededOn(), nil
		}
	}
	return "", nil
}

func listInPersonLine(ctx context.Context, tx *Tx, chosen Selection, placedOn, now string) error {
	_, err := tx.ExecContext(ctx, `INSERT INTO meeting_agenda_lines AS kept (case_id, line_key, title, outcome, picked, placed_on, created_at)
		SELECT m.case_id, ?, ?, ?, TRUE, ?, ? FROM meeting_starts m WHERE m.case_id = ?
		ON CONFLICT (case_id, line_key) DO UPDATE SET outcome = EXCLUDED.outcome, picked = TRUE, dropped = FALSE, settled_at = NULL, placed_on = EXCLUDED.placed_on,
			decision = CASE WHEN kept.settled_at IS NULL THEN kept.decision ELSE '' END, rank = CASE WHEN kept.settled_at IS NULL THEN kept.rank ELSE 0 END`,
		chosen.agendaKey(), shortened(chosen.placeName(), maxAgendaTitleRunes), AgendaTalked, placedOn, now, chosen.CaseID)
	if err != nil {
		return fmt.Errorf("list an in-person choice on the agenda: %w", err)
	}
	return nil
}

func forgetInPersonLine(ctx context.Context, tx *Tx, chosen Selection) error {
	if _, err := tx.ExecContext(ctx, `UPDATE meeting_agenda_lines SET outcome = ? WHERE case_id = ? AND line_key = ? AND settled_at IS NULL AND decision = ''`,
		AgendaUntouched, chosen.CaseID, chosen.agendaKey()); err != nil {
		return fmt.Errorf("take an in-person choice off the agenda: %w", err)
	}
	return nil
}
