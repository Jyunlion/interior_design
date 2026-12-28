package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const (
	meetingChangesHeading = "這次改了"
	maxMeetingChanges     = 200
	maxMeetingChangeRunes = 600
	meetingChangesMargin  = 60
	meetingResumeDays     = 3
)

type AgendaMinutesInput struct {
	Changes []string `json:"changes"`
}

type MeetingSize struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`
	Size string `json:"size"`
}

type meetingLists struct {
	Needs    []NeedLine    `json:"needs"`
	Outlets  []OutletLine  `json:"outlets"`
	Cabinets []CabinetLine `json:"cabinets"`
	Lights   []LightLine   `json:"lights"`
	Doors    []DoorLine    `json:"doors"`
	Aircons  []AirconLine  `json:"aircons"`
	Sizes    []MeetingSize `json:"sizes"`
}

type MeetingProposalChoice struct {
	Title  string `json:"title"`
	Option string `json:"option"`
}

type MeetingChanges struct {
	StartedAt time.Time               `json:"startedAt"`
	Before    meetingLists            `json:"before"`
	After     meetingLists            `json:"after"`
	Proposals []MeetingProposalChoice `json:"proposals"`
}

func (input AgendaMinutesInput) normalized() ([]string, error) {
	changes := []string{}
	for _, change := range input.Changes {
		change = strings.Join(strings.Fields(change), " ")
		if tooLong(change, maxMeetingChangeRunes) || len(changes) == maxMeetingChanges {
			return nil, fmt.Errorf("%w: changes of the meeting are too long", ErrInvalid)
		}
		if change != "" {
			changes = append(changes, change)
		}
	}
	return changes, nil
}

func changesSection(changes []string, room int) []string {
	if len(changes) == 0 {
		return nil
	}
	section := []string{meetingChangesHeading}
	for i, change := range changes {
		line := "- " + change
		if room -= len([]rune(line)) + 1; room < 0 {
			return append(section, fmt.Sprintf("- 另外還有 %d 項，請看各清單", len(changes)-i))
		}
		section = append(section, line)
	}
	return section
}

func (s *Store) StartMeeting(ctx context.Context, caseID int64) (MeetingChanges, error) {
	changes := MeetingChanges{}
	err := s.inTx(ctx, func(tx *Tx) error {
		if err := lockCase(ctx, tx, caseID); err != nil {
			return err
		}
		current, err := currentMeetingLists(ctx, tx, caseID)
		if err != nil {
			return err
		}
		started, kept, err := s.meetingUnderway(ctx, tx, caseID)
		if err != nil {
			return err
		}
		if !started.IsZero() {
			changes = MeetingChanges{StartedAt: started, Before: kept, After: current}
			changes.keepDifferences()
			changes.Proposals, err = proposalsChosenSince(ctx, tx, caseID, started)
			return err
		}
		lists, err := json.Marshal(current)
		if err != nil {
			return fmt.Errorf("encode the lists a meeting starts from: %w", err)
		}
		now := s.timestamp()
		if _, err := tx.ExecContext(ctx, `INSERT INTO meeting_starts (case_id, started_at, lists) VALUES (?, ?, ?)
			ON CONFLICT (case_id) DO UPDATE SET started_at = EXCLUDED.started_at, lists = EXCLUDED.lists`, caseID, now, string(lists)); err != nil {
			return fmt.Errorf("start a meeting: %w", err)
		}
		changes = MeetingChanges{StartedAt: mustParseTime(now), Proposals: []MeetingProposalChoice{}}
		changes.keepDifferences()
		return nil
	})
	return changes, err
}

func (s *Store) meetingUnderway(ctx context.Context, tx *Tx, caseID int64) (time.Time, meetingLists, error) {
	var startedAt, lists string
	var noted bool
	err := tx.QueryRowContext(ctx, `SELECT started_at, lists, EXISTS (SELECT 1 FROM meeting_agenda_lines l WHERE l.case_id = m.case_id AND l.settled_at IS NULL AND (l.outcome <> '' OR l.decision <> ''))
		FROM meeting_starts m WHERE case_id = ?`, caseID).Scan(&startedAt, &lists, &noted)
	if errors.Is(err, sql.ErrNoRows) {
		return time.Time{}, meetingLists{}, nil
	}
	if err != nil {
		return time.Time{}, meetingLists{}, fmt.Errorf("load the meeting underway: %w", err)
	}
	started := mustParseTime(startedAt)
	days := 0
	if noted {
		days = meetingResumeDays
	}
	if started.In(domain.Taipei).AddDate(0, 0, days).Format(time.DateOnly) < s.today() {
		return time.Time{}, meetingLists{}, nil
	}
	var before meetingLists
	if err := json.Unmarshal([]byte(lists), &before); err != nil {
		return time.Time{}, meetingLists{}, fmt.Errorf("decode the lists a meeting started from: %w", err)
	}
	return started, before, nil
}

func forgetMeetingStart(ctx context.Context, tx *Tx, caseID int64) error {
	if _, err := tx.ExecContext(ctx, `DELETE FROM meeting_starts WHERE case_id = ?`, caseID); err != nil {
		return fmt.Errorf("end the meeting: %w", err)
	}
	return nil
}

func linesOf[I clientListItem[L], L clientListLine[L]](ctx context.Context, tx *Tx, list clientList[I, L], caseID int64) ([]L, error) {
	items, err := list.queryItems(ctx, tx, `case_id = ?`, caseID)
	return clientListState[I, L]{items: items}.draft(), err
}

func currentMeetingLists(ctx context.Context, tx *Tx, caseID int64) (lists meetingLists, err error) {
	if lists.Needs, err = linesOf(ctx, tx, needList, caseID); err != nil {
		return lists, err
	}
	if lists.Outlets, err = linesOf(ctx, tx, outletList, caseID); err != nil {
		return lists, err
	}
	if lists.Cabinets, err = linesOf(ctx, tx, cabinetList, caseID); err != nil {
		return lists, err
	}
	if lists.Lights, err = linesOf(ctx, tx, lightList, caseID); err != nil {
		return lists, err
	}
	if lists.Doors, err = linesOf(ctx, tx, doorList, caseID); err != nil {
		return lists, err
	}
	if lists.Aircons, err = linesOf(ctx, tx, airconList, caseID); err != nil {
		return lists, err
	}
	items, err := queryClientItemsIn(ctx, tx, `case_id = ?`, caseID)
	for _, item := range items {
		if item.NeedsSize {
			lists.Sizes = append(lists.Sizes, MeetingSize{ID: item.ID, Name: item.Name, Size: item.SizeText()})
		}
	}
	return lists, err
}

func (changes *MeetingChanges) keepDifferences() {
	changes.Before.Needs, changes.After.Needs = differing(changes.Before.Needs, changes.After.Needs)
	changes.Before.Outlets, changes.After.Outlets = differing(changes.Before.Outlets, changes.After.Outlets)
	changes.Before.Cabinets, changes.After.Cabinets = differing(changes.Before.Cabinets, changes.After.Cabinets)
	changes.Before.Lights, changes.After.Lights = differing(changes.Before.Lights, changes.After.Lights)
	changes.Before.Doors, changes.After.Doors = differing(changes.Before.Doors, changes.After.Doors)
	changes.Before.Aircons, changes.After.Aircons = differing(changes.Before.Aircons, changes.After.Aircons)
	changes.Before.Sizes, changes.After.Sizes = differing(changes.Before.Sizes, changes.After.Sizes)
}

func differing[L any](before, after []L) (left, right []L) {
	content := func(lines []L) []string {
		contents := make([]string, len(lines))
		for i, line := range lines {
			encoded, _ := json.Marshal(line)
			contents[i] = string(encoded)
		}
		return contents
	}
	without := func(lines []L, contents, others []string) []L {
		kept := []L{}
		for i, line := range lines {
			if !slices.Contains(others, contents[i]) {
				kept = append(kept, line)
			}
		}
		return kept
	}
	was, is := content(before), content(after)
	return without(before, was, is), without(after, is, was)
}

func proposalsChosenSince(ctx context.Context, tx *Tx, caseID int64, since time.Time) ([]MeetingProposalChoice, error) {
	chosen := []MeetingProposalChoice{}
	err := eachRow(ctx, tx, "proposals chosen in person", `SELECT p.title, `+schemeName+` FROM design_proposals p JOIN design_proposal_options o ON o.proposal_id = p.id AND o.chosen_in_person
		WHERE p.case_id = ? AND p.status = ? AND p.in_person_at >= ? ORDER BY p.in_person_at, p.id`, []any{caseID, ProposalSent, formatTime(since)}, func(row rowScanner) error {
		var choice MeetingProposalChoice
		var title string
		err := row.Scan(&title, &choice.Option)
		choice.Title = ProposalBrief{Title: title}.namedTitle()
		chosen = append(chosen, choice)
		return err
	})
	return chosen, err
}
