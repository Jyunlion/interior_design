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

type CrewFixState string

const (
	CrewFixUnsent   CrewFixState = "unsent"
	CrewFixWaiting  CrewFixState = "waiting"
	CrewFixReported CrewFixState = "reported"
	CrewFixDone     CrewFixState = "done"
)

const (
	crewFixNote      = "%s進場時看到：%s"
	crewFixAgainNote = "還沒改好，麻煩再看一次。\n"
)

type CrewFixInput struct {
	AssignmentID int64 `json:"assignmentId"`
}

type CrewFixer struct {
	AssignmentID int64  `json:"assignmentId"`
	Trade        string `json:"trade"`
	CrewName     string `json:"crewName"`
	StartsOn     string `json:"startsOn"`
	EndsOn       string `json:"endsOn"`
}

type CrewIssueFix struct {
	AssignmentID int64        `json:"assignmentId"`
	Trade        string       `json:"trade"`
	CrewName     string       `json:"crewName"`
	State        CrewFixState `json:"state"`
	Note         string       `json:"note"`
	AskedAt      time.Time    `json:"askedAt"`
	SentAt       *time.Time   `json:"sentAt"`
	ReportedAt   *time.Time   `json:"reportedAt"`
	DoneAt       *time.Time   `json:"doneAt"`
	NeededOn     string       `json:"neededOn,omitempty"`
}

type CrewFixWait struct {
	IssueID      int64        `json:"issueId"`
	AssignmentID int64        `json:"assignmentId"`
	Trade        string       `json:"trade"`
	CrewName     string       `json:"crewName,omitempty"`
	ForTrade     string       `json:"forTrade"`
	State        CrewFixState `json:"state"`
	SentOn       string       `json:"sentOn,omitempty"`
	NeededOn     string       `json:"neededOn,omitempty"`
}

type WrapUpCrewFix struct {
	CrewFixWait
	CaseID      int64  `json:"caseId"`
	CaseName    string `json:"caseName"`
	Description string `json:"description"`
	HasPhotos   bool   `json:"hasPhotos"`
}

type crewFixScan struct {
	AssignmentID int64         `json:"assignmentId"`
	Trade        string        `json:"trade"`
	CrewName     string        `json:"crewName"`
	Note         string        `json:"note"`
	AskedAt      time.Time     `json:"askedAt"`
	SentAt       *time.Time    `json:"sentAt"`
	ReportedAt   *time.Time    `json:"reportedAt"`
	DoneAt       *time.Time    `json:"doneAt"`
	Needed       *crewEntryDay `json:"needed"`
}

type crewFixWaitScan struct {
	crewFixScan
	IssueID  int64  `json:"issueId"`
	ForTrade string `json:"forTrade"`
}

const crewFixOpen = `(i.fix_asked_at IS NOT NULL AND i.fix_done_at IS NULL)`

const crewFixNeedsVisit = `a.done_at IS NULL AND a.called_off_at IS NULL`

func crewFixFields(entryDay string) string {
	return `'assignmentId', i.fix_assignment_id, 'trade', i.fix_trade, 'crewName', COALESCE((SELECT f.crew_name FROM crew_assignments f WHERE f.id = i.fix_assignment_id), ''), 'note', i.fix_note,
		'askedAt', i.fix_asked_at, 'sentAt', i.fix_sent_at, 'reportedAt', i.fix_reported_at, 'doneAt', i.fix_done_at,
		'needed', CASE WHEN ` + crewFixNeedsVisit + ` THEN ` + entryDay + ` END`
}

var crewIssueFixColumns = `COALESCE(CASE WHEN i.fix_asked_at IS NOT NULL THEN CAST(json_build_object(` + crewFixFields(crewEntryDayOf("a")) + `) AS TEXT) END, ''),
	COALESCE(CASE WHEN k.after_trade IS NOT NULL THEN (SELECT CAST(json_agg(json_build_object('assignmentId', v.id, 'trade', v.trade, 'crewName', v.crew_name, 'startsOn', v.starts_on, 'endsOn', v.ends_on)
		ORDER BY v.ends_on DESC, v.id DESC) AS TEXT) FROM ` + siteVisits + ` v WHERE v.case_id = i.case_id AND v.id <> a.id AND v.starts_on < a.starts_on) END, '[]')`

var crewFixesColumn = `(SELECT json_agg(json_build_object('issueId', i.id, 'forTrade', a.trade, ` + crewFixFields(crewEntryDayIn("cases", "a")) + `) ORDER BY i.fix_asked_at, i.id)
	FROM crew_issues i JOIN crew_assignments a ON a.id = i.crew_assignment_id WHERE i.case_id = cases.id AND ` + crewFixOpen + `)`

func (scan crewFixScan) state() CrewFixState {
	switch {
	case scan.DoneAt != nil:
		return CrewFixDone
	case scan.ReportedAt != nil:
		return CrewFixReported
	case scan.SentAt != nil:
		return CrewFixWaiting
	default:
		return CrewFixUnsent
	}
}

func (scan crewFixScan) neededOn() string {
	if scan.Needed == nil {
		return ""
	}
	return string(*scan.Needed)
}

func (scan crewFixWaitScan) wait() CrewFixWait {
	wait := CrewFixWait{IssueID: scan.IssueID, AssignmentID: scan.AssignmentID, Trade: scan.Trade, CrewName: scan.CrewName, ForTrade: scan.ForTrade, State: scan.state(), NeededOn: scan.neededOn()}
	if scan.SentAt != nil {
		wait.SentOn = scan.SentAt.In(domain.Taipei).Format(time.DateOnly)
	}
	return wait
}

func crewFixWaits(scans []crewFixWaitScan) []CrewFixWait {
	waits := make([]CrewFixWait, 0, len(scans))
	for _, scan := range scans {
		waits = append(waits, scan.wait())
	}
	return waits
}

func (issue *CrewIssue) setFix(rawFix, rawVisits string) error {
	if rawFix != "" {
		var scan crewFixScan
		if err := json.Unmarshal([]byte(rawFix), &scan); err != nil {
			return fmt.Errorf("decode crew fix: %w", err)
		}
		issue.Fix = &CrewIssueFix{AssignmentID: scan.AssignmentID, Trade: scan.Trade, CrewName: scan.CrewName, State: scan.state(), Note: scan.Note,
			AskedAt: scan.AskedAt, SentAt: scan.SentAt, ReportedAt: scan.ReportedAt, DoneAt: scan.DoneAt, NeededOn: scan.neededOn()}
	}
	var visits []CrewFixer
	if err := json.Unmarshal([]byte(rawVisits), &visits); err != nil {
		return fmt.Errorf("decode earlier visits: %w", err)
	}
	for _, visit := range visits {
		asked := slices.ContainsFunc(issue.Fixers, func(known CrewFixer) bool { return plainCrewName(known.CrewName) == plainCrewName(visit.CrewName) })
		if domain.SameTrade(visit.Trade, issue.TakenOverFrom) && !issue.reportedBy(visit) && !asked {
			issue.Fixers = append(issue.Fixers, visit)
		}
	}
	return nil
}

func (issue *CrewIssue) reportedBy(visit CrewFixer) bool {
	return issue.CrewName != "" && plainCrewName(issue.CrewName) == plainCrewName(visit.CrewName)
}

func (issue *CrewIssue) FixOpen() bool {
	return issue.Fix != nil && issue.Fix.DoneAt == nil
}

func (s *Store) AskForCrewFix(ctx context.Context, id int64, input CrewFixInput) (CrewIssue, error) {
	return s.updateCrewIssue(ctx, id, func(tx *Tx, issue CrewIssue, now string) error {
		at := slices.IndexFunc(issue.Fixers, func(fixer CrewFixer) bool { return fixer.AssignmentID == input.AssignmentID })
		if at < 0 {
			return fmt.Errorf("%w: pick a crew that worked there before", ErrInvalid)
		}
		fixer, again := issue.Fixers[at], false
		if issue.FixOpen() {
			again = issue.Fix.AssignmentID == fixer.AssignmentID
			if again && issue.Fix.State != CrewFixReported {
				return nil
			}
			if err := takeBackCrewFix(ctx, tx, issue); err != nil {
				return err
			}
		}
		note := fmt.Sprintf(crewFixNote, strings.TrimSpace(issue.Trade), issue.Description)
		if again {
			note = crewFixAgainNote + note
		}
		photoIDs, err := photoIDsFor(ctx, tx, photoOwnerCrewIssue, id)
		if err != nil {
			return err
		}
		wasConfirmed, err := addToRework(ctx, tx, issue.CaseID, fixer.AssignmentID, CrewReworkInput{Note: note, PhotoIDs: photoIDs}, now)
		if err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, `UPDATE crew_issues SET fix_assignment_id = ?, fix_trade = ?, fix_note = ?, fix_was_confirmed = ?, fix_asked_at = ?,
			fix_sent_at = NULL, fix_reported_at = NULL, fix_done_at = NULL, line_sent_at = NULL WHERE id = ?`, fixer.AssignmentID, strings.TrimSpace(fixer.Trade), note, wasConfirmed, now, id); err != nil {
			return fmt.Errorf("ask for crew fix: %w", err)
		}
		return setCrewIssueStatus(ctx, tx, id, CrewIssueHandled, now)
	})
}

func (s *Store) RecordCrewFixSent(ctx context.Context, id int64) (CrewIssue, error) {
	return s.updateOpenCrewFix(ctx, id, func(tx *Tx, _ CrewIssue, now string) error {
		_, err := tx.ExecContext(ctx, `UPDATE crew_issues SET fix_sent_at = ? WHERE id = ?`, now, id)
		return err
	})
}

func (s *Store) SettleCrewFix(ctx context.Context, id int64) (CrewIssue, error) {
	return s.updateOpenCrewFix(ctx, id, func(tx *Tx, issue CrewIssue, now string) error {
		if issue.Fix.ReportedAt == nil {
			if err := removeFromRework(ctx, tx, issue); err != nil {
				return err
			}
		}
		if _, err := tx.ExecContext(ctx, `UPDATE crew_issues SET fix_done_at = ?, line_sent_at = NULL WHERE id = ?`, now, id); err != nil {
			return fmt.Errorf("settle crew fix: %w", err)
		}
		return confirmDoneAgain(ctx, tx, issue, now)
	})
}

func (s *Store) CancelCrewFix(ctx context.Context, id int64) (CrewIssue, error) {
	return s.updateOpenCrewFix(ctx, id, func(tx *Tx, issue CrewIssue, now string) error {
		if err := takeBackCrewFix(ctx, tx, issue); err != nil {
			return err
		}
		return forgetCrewFixes(ctx, tx, `id = ?`, id)
	})
}

func (s *Store) updateOpenCrewFix(ctx context.Context, id int64, update func(tx *Tx, issue CrewIssue, now string) error) (CrewIssue, error) {
	return s.updateCrewIssue(ctx, id, func(tx *Tx, issue CrewIssue, now string) error {
		if !issue.FixOpen() {
			return fmt.Errorf("%w: nobody was asked to fix this", ErrWrongState)
		}
		return update(tx, issue, now)
	})
}

func takeBackCrewFix(ctx context.Context, tx *Tx, issue CrewIssue) error {
	if err := removeFromRework(ctx, tx, issue); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, `UPDATE crew_issues SET fix_done_at = fix_asked_at WHERE id = ?`, issue.ID); err != nil {
		return fmt.Errorf("take back crew fix: %w", err)
	}
	return confirmDoneAgain(ctx, tx, issue, formatTime(issue.Fix.AskedAt))
}

func forgetCrewFixes(ctx context.Context, tx *Tx, where string, args ...any) error {
	if _, err := tx.ExecContext(ctx, `UPDATE crew_issues SET status = '`+string(CrewIssueOpen)+`', handled_at = NULL, line_sent_at = NULL, fix_assignment_id = NULL, fix_trade = '', fix_note = '', fix_was_confirmed = FALSE,
		fix_asked_at = NULL, fix_sent_at = NULL, fix_reported_at = NULL, fix_done_at = NULL WHERE `+where, args...); err != nil {
		return fmt.Errorf("forget crew fixes: %w", err)
	}
	return nil
}

func reopenIssuesFixedBy(ctx context.Context, tx *Tx, visitID int64) error {
	return forgetCrewFixes(ctx, tx, `fix_assignment_id = ? AND fix_asked_at IS NOT NULL AND fix_done_at IS NULL`, visitID)
}

type visitRework struct {
	open      bool
	note      string
	confirmed bool
}

func lockVisitRework(ctx context.Context, tx *Tx, visitID int64) (visitRework, error) {
	var rework visitRework
	err := tx.QueryRowContext(ctx, `SELECT rework_requested_at IS NOT NULL AND rework_done_at IS NULL AND done_confirmed_at IS NULL, rework_note, done_confirmed_at IS NOT NULL
		FROM crew_assignments WHERE id = ? FOR UPDATE`, visitID).Scan(&rework.open, &rework.note, &rework.confirmed)
	return rework, err
}

func addToRework(ctx context.Context, tx *Tx, caseID, visitID int64, request CrewReworkInput, now string) (bool, error) {
	before, err := lockVisitRework(ctx, tx, visitID)
	if err != nil {
		return false, notFoundIfNoRows(err)
	}
	if before.open {
		request.Note = before.note + "\n\n" + request.Note
	}
	wasConfirmed := before.confirmed
	if !wasConfirmed {
		if err := tx.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM crew_issues i WHERE i.fix_assignment_id = ? AND i.fix_was_confirmed AND `+crewFixOpen+`)`, visitID).Scan(&wasConfirmed); err != nil {
			return false, fmt.Errorf("read other crew fixes: %w", err)
		}
	}
	return wasConfirmed, saveRework(ctx, tx, caseID, visitID, request, before.open, now)
}

func saveRework(ctx context.Context, tx *Tx, caseID, visitID int64, request CrewReworkInput, keepsPhotos bool, now string) error {
	if !keepsPhotos {
		if err := detachReworkPhotos(ctx, tx, visitID); err != nil {
			return err
		}
	}
	if err := attachPhotos(ctx, tx, caseID, request.PhotoIDs, photoOwnerCrewRework, visitID); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx,
		`UPDATE crew_assignments SET rework_requested_at = ?, rework_note = ?, rework_done_at = NULL, rework_done_by = '', rework_done_note = '', done_confirmed_at = NULL WHERE id = ?`,
		now, request.Note, visitID); err != nil {
		return fmt.Errorf("request crew rework: %w", err)
	}
	return nil
}

func detachReworkPhotos(ctx context.Context, tx *Tx, visitID int64) error {
	if _, err := tx.ExecContext(ctx, `UPDATE photos SET crew_rework_assignment_id = NULL WHERE crew_rework_assignment_id = ?`, visitID); err != nil {
		return fmt.Errorf("detach rework photos: %w", err)
	}
	return nil
}

func removeFromRework(ctx context.Context, tx *Tx, issue CrewIssue) error {
	visitID := issue.Fix.AssignmentID
	rework, err := lockVisitRework(ctx, tx, visitID)
	if errors.Is(err, sql.ErrNoRows) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("read crew rework: %w", err)
	}
	if !rework.open || !strings.Contains(rework.note, issue.Fix.Note) {
		return nil
	}
	left := strings.TrimSpace(strings.Replace(rework.note, issue.Fix.Note, "", 1))
	if left == "" {
		if err := detachReworkPhotos(ctx, tx, visitID); err != nil {
			return err
		}
		_, err := tx.ExecContext(ctx, `UPDATE crew_assignments SET rework_requested_at = NULL, rework_note = '' WHERE id = ?`, visitID)
		return err
	}
	if _, err := tx.ExecContext(ctx, `UPDATE photos SET crew_rework_assignment_id = NULL WHERE crew_rework_assignment_id = ? AND crew_issue_id = ?`, visitID, issue.ID); err != nil {
		return fmt.Errorf("detach fixed photos: %w", err)
	}
	_, err = tx.ExecContext(ctx, `UPDATE crew_assignments SET rework_note = ? WHERE id = ?`, strings.ReplaceAll(left, "\n\n\n\n", "\n\n"), visitID)
	return err
}

func confirmDoneAgain(ctx context.Context, tx *Tx, issue CrewIssue, at string) error {
	if _, err := tx.ExecContext(ctx, `UPDATE crew_assignments a SET done_confirmed_at = ? WHERE a.id = ? AND a.done_at IS NOT NULL AND a.done_confirmed_at IS NULL
		AND (a.rework_requested_at IS NULL OR a.rework_done_at IS NOT NULL)
		AND EXISTS (SELECT 1 FROM crew_issues i WHERE i.id = ? AND i.fix_was_confirmed)
		AND NOT EXISTS (SELECT 1 FROM crew_issues i WHERE i.fix_assignment_id = a.id AND `+crewFixOpen+`)`, at, issue.Fix.AssignmentID, issue.ID); err != nil {
		return fmt.Errorf("confirm done again: %w", err)
	}
	return nil
}

func settledFixes(visitID int64, confirmed bool, now string) statement {
	if confirmed {
		return statement{query: `UPDATE crew_issues SET fix_done_at = ?, line_sent_at = NULL WHERE fix_assignment_id = ? AND fix_asked_at IS NOT NULL AND fix_done_at IS NULL`, args: []any{now, visitID}}
	}
	return statement{query: `UPDATE crew_issues i SET fix_done_at = NULL FROM crew_assignments a WHERE a.id = ? AND i.fix_assignment_id = a.id AND i.fix_done_at = a.done_confirmed_at`, args: []any{visitID}}
}

func (s *Store) crewFixesToWrapUp(ctx context.Context) ([]WrapUpCrewFix, error) {
	fixes := []WrapUpCrewFix{}
	err := eachRow(ctx, s.db, "crew fixes to wrap up",
		`SELECT cases.id, cases.name, i.description, EXISTS (SELECT 1 FROM photos p WHERE p.crew_issue_id = i.id),
			CAST(json_build_object('issueId', i.id, 'forTrade', a.trade, `+crewFixFields(crewEntryDayIn("cases", "a"))+`) AS TEXT)
		 FROM crew_issues i JOIN crew_assignments a ON a.id = i.crew_assignment_id JOIN `+realCases+` cases ON cases.id = i.case_id
		 WHERE cases.archived_at IS NULL AND `+crewFixOpen+` ORDER BY i.fix_asked_at, i.id`, nil,
		func(row rowScanner) error {
			var fix WrapUpCrewFix
			var raw string
			if err := row.Scan(&fix.CaseID, &fix.CaseName, &fix.Description, &fix.HasPhotos, &raw); err != nil {
				return err
			}
			var scan crewFixWaitScan
			if err := json.Unmarshal([]byte(raw), &scan); err != nil {
				return fmt.Errorf("decode crew fix: %w", err)
			}
			fix.CrewFixWait = scan.wait()
			fixes = append(fixes, fix)
			return nil
		})
	return fixes, err
}
