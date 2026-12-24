package store

import (
	"context"
	"fmt"
	"slices"
	"strings"
)

type AgendaMove string

const (
	AgendaMoveNone  AgendaMove = ""
	AgendaMoveFirst AgendaMove = "first"
	AgendaMoveLast  AgendaMove = "last"
)

const (
	defaultMeetingTitle = "會議討論"
	talkedWithoutWords  = "這次有討論，還沒有決定，之後再跟您確認。"
	maxAgendaPicks      = 500
)

type AgendaOwnLineInput struct {
	Title string `json:"title"`
}

type AgendaLineInput struct {
	Key      string        `json:"key"`
	Title    string        `json:"title"`
	Outcome  AgendaOutcome `json:"outcome"`
	Decision string        `json:"decision"`
	Move     AgendaMove    `json:"move"`
}

type AgendaPick struct {
	Key   string `json:"key"`
	Title string `json:"title"`
}

type AgendaPicksInput struct {
	Lines  []AgendaPick `json:"lines"`
	Picked bool         `json:"picked"`
}

func agendaTitle(title string) (string, error) {
	title = strings.Join(strings.Fields(title), " ")
	if title == "" || tooLong(title, maxAgendaTitleRunes) {
		return "", fmt.Errorf("%w: agenda line needs a title of reasonable length", ErrInvalid)
	}
	return title, nil
}

func knownAgendaKey(key string) bool {
	return key != "" && !tooLong(key, maxAgendaKeyRunes)
}

func (input AgendaPicksInput) columns() (keys, titles []string, err error) {
	if len(input.Lines) == 0 || len(input.Lines) > maxAgendaPicks {
		return nil, nil, fmt.Errorf("%w: unknown agenda line change", ErrInvalid)
	}
	for _, line := range input.Lines {
		title, err := agendaTitle(line.Title)
		if err != nil {
			return nil, nil, err
		}
		if !knownAgendaKey(line.Key) || slices.Contains(keys, line.Key) {
			return nil, nil, fmt.Errorf("%w: unknown agenda line change", ErrInvalid)
		}
		keys, titles = append(keys, line.Key), append(titles, title)
	}
	return keys, titles, nil
}

func (input AgendaLineInput) normalized() (AgendaLineInput, error) {
	var err error
	if input.Title, err = agendaTitle(input.Title); err != nil {
		return input, err
	}
	input.Decision = strings.Join(strings.Fields(input.Decision), " ")
	if tooLong(input.Decision, maxAgendaDecisionRunes) {
		return input, fmt.Errorf("%w: agenda decision is too long", ErrInvalid)
	}
	knownOutcome := slices.Contains([]AgendaOutcome{AgendaUntouched, AgendaTalked, AgendaLater}, input.Outcome)
	knownMove := slices.Contains([]AgendaMove{AgendaMoveNone, AgendaMoveFirst, AgendaMoveLast}, input.Move)
	if !knownAgendaKey(input.Key) || !knownOutcome || !knownMove {
		return input, fmt.Errorf("%w: unknown agenda line change", ErrInvalid)
	}
	return input, nil
}

func (s *Store) AddAgendaLine(ctx context.Context, caseID int64, input AgendaOwnLineInput) (MeetingAgenda, error) {
	title, err := agendaTitle(input.Title)
	if err != nil {
		return MeetingAgenda{}, err
	}
	err = s.inTx(ctx, func(tx *Tx) error {
		if err := lockCase(ctx, tx, caseID); err != nil {
			return err
		}
		var open int
		if err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM meeting_agenda_lines WHERE case_id = ? AND settled_at IS NULL AND line_key LIKE ?`, caseID, agendaOwnPrefix+"%").Scan(&open); err != nil {
			return fmt.Errorf("count own agenda lines: %w", err)
		}
		if open >= maxOwnAgendaLines {
			return fmt.Errorf("%w: too many agenda lines", ErrInvalid)
		}
		_, err := tx.ExecContext(ctx, `INSERT INTO meeting_agenda_lines (case_id, line_key, title, created_at) VALUES (?, CAST(? AS TEXT) || gen_random_uuid(), ?, ?)`,
			caseID, agendaOwnPrefix, title, s.timestamp())
		if err != nil {
			return fmt.Errorf("add agenda line: %w", err)
		}
		return nil
	})
	if err != nil {
		return MeetingAgenda{}, err
	}
	return s.CaseMeetingAgenda(ctx, caseID)
}

func (s *Store) SaveAgendaLine(ctx context.Context, caseID int64, input AgendaLineInput) (MeetingAgenda, error) {
	input, err := input.normalized()
	if err != nil {
		return MeetingAgenda{}, err
	}
	err = s.inTx(ctx, func(tx *Tx) error {
		if err := lockCase(ctx, tx, caseID); err != nil {
			return err
		}
		var first, last int64
		if err := tx.QueryRowContext(ctx, `SELECT LEAST(COALESCE(MIN(rank), 0), 0) - 1, GREATEST(COALESCE(MAX(rank), 0), 0) + 1 FROM meeting_agenda_lines WHERE case_id = ? AND settled_at IS NULL`, caseID).
			Scan(&first, &last); err != nil {
			return fmt.Errorf("rank agenda lines: %w", err)
		}
		rank := map[AgendaMove]int64{AgendaMoveFirst: first, AgendaMoveLast: last}[input.Move]
		_, err := tx.ExecContext(ctx, `INSERT INTO meeting_agenda_lines AS kept (case_id, line_key, title, outcome, decision, picked, rank, created_at) VALUES (?, ?, ?, ?, ?, TRUE, ?, ?)
			ON CONFLICT (case_id, line_key) DO UPDATE SET title = EXCLUDED.title, outcome = EXCLUDED.outcome, decision = EXCLUDED.decision, picked = TRUE, dropped = FALSE, settled_at = NULL,
				rank = CASE WHEN EXCLUDED.rank = 0 AND kept.settled_at IS NULL THEN kept.rank ELSE EXCLUDED.rank END`,
			caseID, input.Key, input.Title, input.Outcome, input.Decision, rank, s.timestamp())
		if err != nil {
			return fmt.Errorf("save agenda line: %w", err)
		}
		return nil
	})
	if err != nil {
		return MeetingAgenda{}, err
	}
	return s.CaseMeetingAgenda(ctx, caseID)
}

func (s *Store) PickAgendaLines(ctx context.Context, caseID int64, input AgendaPicksInput) (MeetingAgenda, error) {
	keys, titles, err := input.columns()
	if err != nil {
		return MeetingAgenda{}, err
	}
	err = s.inTx(ctx, func(tx *Tx) error {
		if err := lockCase(ctx, tx, caseID); err != nil {
			return err
		}
		_, err := tx.ExecContext(ctx, `INSERT INTO meeting_agenda_lines (case_id, line_key, title, picked, dropped, created_at)
			SELECT ?, v.key, v.title, ?, ?, ? FROM unnest(CAST(? AS TEXT[]), CAST(? AS TEXT[])) AS v(key, title)
			ON CONFLICT (case_id, line_key) DO UPDATE SET title = EXCLUDED.title, picked = EXCLUDED.picked, dropped = EXCLUDED.dropped`,
			caseID, input.Picked, !input.Picked, s.timestamp(), keys, titles)
		if err != nil {
			return fmt.Errorf("pick agenda lines: %w", err)
		}
		return nil
	})
	if err != nil {
		return MeetingAgenda{}, err
	}
	return s.CaseMeetingAgenda(ctx, caseID)
}

func (s *Store) readingIn(tx *Tx) *Store {
	return &Store{db: snapshotConn{Tx: tx}, now: s.now, photos: s.photos}
}

func (s *Store) CreateMeetingFromAgenda(ctx context.Context, caseID int64, minutes AgendaMinutesInput) (MeetingNote, error) {
	changes, err := minutes.normalized()
	if err != nil {
		return MeetingNote{}, err
	}
	var id int64
	err = s.inTx(ctx, func(tx *Tx) error {
		if err := lockCase(ctx, tx, caseID); err != nil {
			return err
		}
		agenda, err := s.readingIn(tx).CaseMeetingAgenda(ctx, caseID)
		if err != nil {
			return err
		}
		if len(changes) == 0 && !slices.ContainsFunc(agenda.Lines, func(line AgendaLine) bool { return line.discussed() }) {
			return fmt.Errorf("%w: nothing on the agenda was discussed", ErrInvalid)
		}
		input, err := agenda.minutes(s.today(), changes).normalized()
		if err != nil {
			return err
		}
		now := s.timestamp()
		if id, err = insertMeeting(ctx, tx, caseID, input, now); err != nil {
			return err
		}
		if err := forgetMeetingStart(ctx, tx, caseID); err != nil {
			return err
		}
		return agenda.settle(ctx, tx, caseID, now)
	})
	if err != nil {
		return MeetingNote{}, err
	}
	return s.GetMeeting(ctx, id)
}

func (line AgendaLine) discussed() bool {
	return line.Picked && (line.Outcome != AgendaUntouched || line.Decision != "")
}

func (line AgendaLine) decided() string {
	parts := slices.DeleteFunc([]string{line.chosenInPerson(), line.Decision}, func(part string) bool { return part == "" })
	if len(parts) == 0 {
		return talkedWithoutWords
	}
	return strings.Join(parts, "。")
}

func (agenda MeetingAgenda) minutes(today string, changes []string) MeetingInput {
	input := MeetingInput{HeldOn: today, Title: defaultMeetingTitle, Attendees: agenda.clientName}
	if agenda.Next != nil && agenda.Next.StartsOn == today {
		input.Title = agenda.Next.Title
	}
	decided, later := []string{}, []string{}
	for _, line := range agenda.Lines {
		if !line.discussed() {
			continue
		}
		if line.Outcome != AgendaLater {
			decided = append(decided, fmt.Sprintf("%d. %s%s%s", len(decided)+1, line.Title, meetingNoteSeparator, line.decided()))
			continue
		}
		item := "- " + line.Title
		if line.Decision != "" {
			item += meetingNoteSeparator + line.Decision
		}
		later = append(later, item)
	}
	if len(later) > 0 {
		later = slices.Insert(later, 0, agendaLaterHeading)
	}
	room := maxMeetingBody - len([]rune(strings.Join(slices.Concat(decided, later), "\n"))) - meetingChangesMargin
	sections := slices.DeleteFunc([][]string{decided, changesSection(changes, room), later}, func(section []string) bool { return len(section) == 0 })
	texts := make([]string, len(sections))
	for i, section := range sections {
		texts[i] = strings.Join(section, "\n")
	}
	input.Body = strings.Join(texts, "\n\n")
	return input
}

func (agenda MeetingAgenda) settle(ctx context.Context, tx *Tx, caseID int64, now string) error {
	for _, line := range agenda.Lines {
		if line.Kind != AgendaPromise {
			continue
		}
		if _, err := tx.ExecContext(ctx, `INSERT INTO meeting_agenda_lines (case_id, line_key, title, created_at) VALUES (?, ?, ?, ?) ON CONFLICT (case_id, line_key) DO NOTHING`, caseID, line.Key, line.Title, now); err != nil {
			return fmt.Errorf("keep an open item of the last meeting: %w", err)
		}
	}
	settled, kept := []int64{}, []int64{}
	for _, edit := range agenda.edits {
		switch {
		case edit.SettledAt != nil:
		case edit.Outcome == AgendaUntouched && !edit.Dropped && !edit.written() && edit.ownWords():
			kept = append(kept, edit.id)
		default:
			settled = append(settled, edit.id)
		}
	}
	_, err := tx.ExecContext(ctx, `UPDATE meeting_agenda_lines SET outcome = CASE WHEN settled_at IS NULL AND decision <> '' THEN COALESCE(NULLIF(outcome, ''), 'talked') WHEN dropped THEN '' ELSE outcome END, picked = FALSE, dropped = FALSE, rank = 0,
			settled_at = CASE WHEN id = ANY(?) THEN CAST(? AS TEXT) WHEN id = ANY(?) THEN NULL ELSE settled_at END
		WHERE case_id = ?`, settled, now, kept, caseID)
	if err != nil {
		return fmt.Errorf("close the agenda: %w", err)
	}
	return nil
}
