package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type CrewTakeOver struct {
	AfterTrade string    `json:"afterTrade"`
	Lines      []string  `json:"lines"`
	By         string    `json:"by"`
	At         time.Time `json:"at"`
	Fine       bool      `json:"fine"`
	IssueID    *int64    `json:"issueId,omitempty"`
	Withdrawn  bool      `json:"withdrawn,omitempty"`

	Outcome  TakeOverOutcome `json:"outcome,omitempty"`
	FixTrade string          `json:"fixTrade,omitempty"`
}

type TakeOverOutcome string

const (
	TakeOverFixReported TakeOverOutcome = "fix_reported"
	TakeOverFixed       TakeOverOutcome = "fixed"
	TakeOverHandled     TakeOverOutcome = "handled"
)

type TakeOverOffer struct {
	AfterTrade string   `json:"afterTrade"`
	Lines      []string `json:"lines"`
	Seen       string   `json:"seen"`
}

type TakeOverInput struct {
	CrewIssueInput
	Fine bool   `json:"fine"`
	Seen string `json:"seen"`
}

const visitTakeOver = `COALESCE((SELECT CAST(json_build_object('afterTrade', k.after_trade, 'lines', CAST(k.lines AS JSON), 'by', k.taken_by, 'at', k.taken_at, 'fine', k.fine,
	'issueId', k.crew_issue_id, 'withdrawn', COALESCE(ki.status = '` + string(CrewIssueWithdrawn) + `', FALSE), 'fixTrade', COALESCE(ki.fix_trade, ''),
	'outcome', CASE WHEN ki.status IS DISTINCT FROM '` + string(CrewIssueHandled) + `' THEN '' WHEN ki.fix_asked_at IS NULL THEN '` + string(TakeOverHandled) + `'
		WHEN ki.fix_done_at IS NOT NULL THEN '` + string(TakeOverFixed) + `' WHEN ki.fix_reported_at IS NOT NULL THEN '` + string(TakeOverFixReported) + `' ELSE '' END) AS TEXT)
	FROM crew_take_overs k LEFT JOIN crew_issues ki ON ki.id = k.crew_issue_id WHERE k.crew_assignment_id = a.id), '')`

func NewTakeOverOffer(afterTrade string, lines []string) *TakeOverOffer {
	return &TakeOverOffer{AfterTrade: afterTrade, Lines: lines, Seen: textFingerprint(strings.Join(append([]string{afterTrade}, lines...), "\n"))}
}

func decodeTakeOver(raw string) (*CrewTakeOver, error) {
	if raw == "" {
		return nil, nil
	}
	var taken CrewTakeOver
	if err := json.Unmarshal([]byte(raw), &taken); err != nil {
		return nil, fmt.Errorf("decode take-over: %w", err)
	}
	return &taken, nil
}

func (input TakeOverInput) normalized() (TakeOverInput, error) {
	var err error
	if !input.Fine {
		input.CrewIssueInput, err = input.CrewIssueInput.normalized()
		return input, err
	}
	if strings.TrimSpace(input.Description) != "" || len(input.PhotoIDs) > 0 {
		return input, fmt.Errorf("%w: a take-over is either fine or has a problem", ErrInvalid)
	}
	input.Name, err = signerName(input.Name)
	return input, err
}

func (s *Store) TakeOverSite(ctx context.Context, visit CrewAssignment, offer *TakeOverOffer, input TakeOverInput) error {
	input, err := input.normalized()
	if err != nil {
		return err
	}
	if offer == nil {
		return fmt.Errorf("%w: there is nothing to take over on this visit", ErrWrongState)
	}
	if input.Fine && visit.StartsOn > s.taipeiToday() {
		return fmt.Errorf("%w: a site is only fine to take over once the crew is there", ErrWrongState)
	}
	if strings.TrimSpace(input.Seen) != offer.Seen {
		return fmt.Errorf("%w: the take-over checks changed since the page was opened", ErrContentChanged)
	}
	lines, err := json.Marshal(offer.Lines)
	if err != nil {
		return fmt.Errorf("encode take-over checks: %w", err)
	}
	return s.inTx(ctx, func(tx *Tx) error {
		now := s.timestamp()
		if _, err := tx.ExecContext(ctx, `INSERT INTO crew_take_overs (crew_assignment_id, after_trade, lines, taken_by, taken_at, fine) VALUES (?, ?, ?, ?, ?, ?)
			ON CONFLICT (crew_assignment_id) DO NOTHING`, visit.ID, offer.AfterTrade, string(lines), input.Name, now, input.Fine); err != nil {
			return fmt.Errorf("insert take-over: %w", err)
		}
		if visit.StartsOn == s.taipeiToday() && visit.ArrivedAt == nil {
			if err := recordArrival(ctx, tx, visit.ID, now); err != nil {
				return err
			}
		}
		if input.Fine {
			return touchCase(ctx, tx, visit.CaseID, now)
		}
		return s.reportTakeOverProblem(ctx, tx, visit, input.CrewIssueInput, now)
	})
}

func (s *Store) reportTakeOverProblem(ctx context.Context, tx *Tx, visit CrewAssignment, input CrewIssueInput, now string) error {
	var reported sql.NullString
	if err := tx.QueryRowContext(ctx, `SELECT (SELECT i.description FROM crew_issues i WHERE i.id = k.crew_issue_id AND i.status <> ?)
		FROM crew_take_overs k WHERE k.crew_assignment_id = ? FOR UPDATE OF k`, CrewIssueWithdrawn, visit.ID).Scan(&reported); err != nil {
		return fmt.Errorf("lock take-over: %w", err)
	}
	if reported.Valid && reported.String == input.Description {
		return nil
	}
	if reported.Valid {
		return fmt.Errorf("%w: the take-over problem is already reported", ErrWrongState)
	}
	issueID, err := insertCrewIssue(ctx, tx, visit, input, now)
	if err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, `UPDATE crew_take_overs SET crew_issue_id = ? WHERE crew_assignment_id = ?`, issueID, visit.ID); err != nil {
		return fmt.Errorf("link take-over problem: %w", err)
	}
	return touchCase(ctx, tx, visit.CaseID, now)
}

func (s *Store) readTakeOverEvents(ctx context.Context, caseID int64, _ *historySources) ([]CaseEvent, error) {
	events := []CaseEvent{}
	err := eachRow(ctx, s.db, "take-over events", `
		SELECT a.id, a.trade, a.crew_name, k.after_trade, k.lines, k.taken_by, k.taken_at, k.fine, i.id IS NOT NULL, COALESCE(i.status = ?, FALSE), COALESCE(i.description, ''),
			COALESCE(i.fix_trade, ''), i.fix_done_at
		FROM crew_take_overs k JOIN crew_assignments a ON a.id = k.crew_assignment_id LEFT JOIN crew_issues i ON i.id = k.crew_issue_id
		WHERE a.case_id = ?`, []any{CrewIssueWithdrawn, caseID}, func(row rowScanner) error {
		event := CaseEvent{Kind: EventTakenOver}
		var visitID int64
		var trade, afterTrade, checks, by, at string
		var fixTrade string
		var fixedAt sql.NullString
		var fine, reported, withdrawn bool
		if err := row.Scan(&visitID, &trade, &event.CrewName, &afterTrade, &checks, &by, &at, &fine, &reported, &withdrawn, &event.PrivateNote, &fixTrade, &fixedAt); err != nil {
			return err
		}
		var lines []string
		if err := json.Unmarshal([]byte(checks), &lines); err != nil {
			return fmt.Errorf("decode take-over checks: %w", err)
		}
		event.Key, event.At, event.Who, event.CrewName = eventKey(string(EventTakenOver), visitID), mustParseTime(at), crewOf(trade), by
		event.What = "接手" + afterTrade + "，回報有問題"
		if fine {
			event.What = "接手" + afterTrade + "，看過都沒問題"
		}
		switch {
		case withdrawn:
			event.Later = "師傅後來撤回了回報的問題"
		case fixedAt.Valid:
			event.Later = fmt.Sprintf("%s回來改好了（%s 確認）", crewOf(fixTrade), mustParseTime(fixedAt.String).In(domain.Taipei).Format("1/2"))
		case fixTrade != "":
			event.Later = "已請" + crewOf(fixTrade) + "回來改"
		case fine && reported:
			event.Later = "師傅後來回報有問題"
		}
		event.Detail = "看了：" + strings.Join(lines, "；")
		event.Subject, event.Document = event.What, &EventDocument{string(ShareCrew), visitID}
		events = append(events, event)
		return nil
	})
	return events, err
}
