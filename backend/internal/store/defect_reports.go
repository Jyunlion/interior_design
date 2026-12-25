package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"
	"time"
	"unicode/utf8"
)

type DefectReportStatus string

const (
	DefectReportOpen     DefectReportStatus = "open"
	DefectReportAccepted DefectReportStatus = "accepted"
	DefectReportDeclined DefectReportStatus = "declined"
)

const (
	MaxDefectReportPhotos  = 5
	maxOpenDefectReports   = 20
	maxDefectReportText    = 500
	maxDefectReportReply   = 200
	maxDefectReportKeyByte = 64
	maxDefectReportRooms   = 20
)

type DefectReportInput struct {
	Key         string     `json:"key"`
	Location    string     `json:"location"`
	Description string     `json:"description"`
	Name        string     `json:"name"`
	PhotoIDs    []int64    `json:"photoIds"`
	Mark        *PunchMark `json:"mark,omitempty"`
}

type DefectAcceptInput struct {
	ID          int64  `json:"id"`
	Location    string `json:"location"`
	Description string `json:"description"`
	Trade       string `json:"trade"`
}

type DefectAcceptancesInput struct {
	Items []DefectAcceptInput `json:"items"`
}

type DefectDeclineInput struct {
	Reply string `json:"reply"`
}

type DefectAnswersToldInput struct {
	IDs []int64 `json:"ids"`
}

type DefectReport struct {
	ID          int64              `json:"id"`
	CaseID      int64              `json:"caseId"`
	Location    string             `json:"location"`
	Description string             `json:"description"`
	Reporter    string             `json:"reporter"`
	Status      DefectReportStatus `json:"status"`
	Reply       string             `json:"reply"`
	PunchItemID *int64             `json:"punchItemId"`
	CreatedAt   time.Time          `json:"createdAt"`
	ResolvedAt  *time.Time         `json:"resolvedAt"`
	PhotoIDs    []int64            `json:"photoIds"`
	Mark        *PunchMark         `json:"mark,omitempty"`
	Untold      bool               `json:"untold,omitempty"`
}

func (input DefectReportInput) normalized() (DefectReportInput, error) {
	input.Key = strings.TrimSpace(input.Key)
	input.Location = strings.TrimSpace(input.Location)
	input.Description = strings.TrimSpace(input.Description)
	switch {
	case input.Description == "":
		return input, fmt.Errorf("%w: defect report description is required", ErrInvalid)
	case utf8.RuneCountInString(input.Description) > maxDefectReportText:
		return input, fmt.Errorf("%w: defect report description is too long", ErrInvalid)
	case utf8.RuneCountInString(input.Location) > maxPunchRoomRunes:
		return input, fmt.Errorf("%w: defect report room is too long", ErrInvalid)
	case len(input.PhotoIDs) > MaxDefectReportPhotos:
		return input, fmt.Errorf("%w: too many repair photos", ErrInvalid)
	case len(input.Key) > maxDefectReportKeyByte:
		return input, fmt.Errorf("%w: defect report key is too long", ErrInvalid)
	}
	var err error
	if input.Name, err = signerName(input.Name); err != nil {
		return input, err
	}
	input.Mark, err = input.Mark.on(input.PhotoIDs)
	return input, err
}

const defectReportColumns = `id, case_id, location, description, reporter, status, reply, punch_item_id, created_at, resolved_at, mark_photo_id, mark_x, mark_y, answer_untold`

func scanDefectReport(row interface{ Scan(...any) error }) (DefectReport, error) {
	var report DefectReport
	var createdAt string
	var resolvedAt sql.NullString
	var punchItem, markPhoto sql.NullInt64
	var markX, markY sql.NullFloat64
	if err := row.Scan(&report.ID, &report.CaseID, &report.Location, &report.Description, &report.Reporter, &report.Status, &report.Reply,
		&punchItem, &createdAt, &resolvedAt, &markPhoto, &markX, &markY, &report.Untold); err != nil {
		return DefectReport{}, err
	}
	report.PunchItemID = nullableID(punchItem)
	report.CreatedAt = mustParseTime(createdAt)
	report.ResolvedAt = parseTime(resolvedAt)
	if markPhoto.Valid {
		report.Mark = &PunchMark{PhotoID: markPhoto.Int64, X: markX.Float64, Y: markY.Float64}
	}
	return report, nil
}

func (s *Store) ListDefectReports(ctx context.Context, caseID int64) ([]DefectReport, error) {
	return listOfCase(ctx, s, caseID, s.listDefectReports)
}

func (s *Store) listDefectReports(ctx context.Context, scope caseScope) (byCase[DefectReport], error) {
	where, args := scope.filter("case_id")
	photos, err := photoIDsByOwner(ctx, s.db, photoOwnerDefectReport, scope)
	if err != nil {
		return nil, err
	}
	reports := byCase[DefectReport]{}
	err = eachRow(ctx, s.db, "defect reports", `SELECT `+defectReportColumns+` FROM defect_reports WHERE `+where+` ORDER BY id`, args,
		func(row rowScanner) error {
			report, err := scanDefectReport(row)
			report.PhotoIDs = nonNilIDs(photos[report.ID])
			reports.add(report.CaseID, report)
			return err
		})
	return reports, err
}

func openForDefectReports(ctx context.Context, tx *Tx, caseID int64) error {
	var accepted bool
	if err := tx.QueryRowContext(ctx, `SELECT accepted_at IS NOT NULL FROM cases WHERE id = ? FOR UPDATE`, caseID).Scan(&accepted); err != nil {
		return notFoundIfNoRows(err)
	}
	if accepted {
		return fmt.Errorf("%w: defects are reported before the acceptance", ErrWrongState)
	}
	return nil
}

func countOpenDefectReports(ctx context.Context, tx *Tx, caseID int64) (int, error) {
	var open int
	if err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM defect_reports WHERE case_id = ? AND status = ?`, caseID, DefectReportOpen).Scan(&open); err != nil {
		return 0, fmt.Errorf("count open defect reports: %w", err)
	}
	return open, nil
}

func ensureDefectReportsAnswered(ctx context.Context, tx *Tx, caseID int64) error {
	open, err := countOpenDefectReports(ctx, tx, caseID)
	if err != nil {
		return err
	}
	if open > 0 {
		return fmt.Errorf("%w: defect reports are still unanswered", ErrWrongState)
	}
	return nil
}

func (s *Store) CreateDefectReport(ctx context.Context, caseID int64, input DefectReportInput, by Requester) error {
	input, err := input.normalized()
	if err != nil {
		return err
	}
	return s.inTx(ctx, func(tx *Tx) error {
		if err := openForDefectReports(ctx, tx, caseID); err != nil {
			return err
		}
		var sent bool
		if err := tx.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM defect_reports WHERE case_id = ? AND client_key = ? AND client_key <> '')`, caseID, input.Key).Scan(&sent); err != nil {
			return fmt.Errorf("find the same defect report: %w", err)
		}
		if sent {
			return nil
		}
		open, err := countOpenDefectReports(ctx, tx, caseID)
		if err != nil {
			return err
		}
		if open >= maxOpenDefectReports {
			return fmt.Errorf("%w: too many open defect reports", ErrWrongState)
		}
		now := s.timestamp()
		var markPhoto sql.NullInt64
		var x, y sql.NullFloat64
		if input.Mark != nil {
			markPhoto = sql.NullInt64{Int64: input.Mark.PhotoID, Valid: true}
			x, y = sql.NullFloat64{Float64: input.Mark.X, Valid: true}, sql.NullFloat64{Float64: input.Mark.Y, Valid: true}
		}
		var id int64
		if err := tx.QueryRowContext(ctx,
			`INSERT INTO defect_reports (case_id, location, description, reporter, status, client_key, mark_photo_id, mark_x, mark_y, created_at, reporter_ip, reporter_user_agent)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
			caseID, input.Location, input.Description, input.Name, DefectReportOpen, input.Key, markPhoto, x, y, now, by.IP, by.UserAgent).Scan(&id); err != nil {
			return fmt.Errorf("insert defect report: %w", err)
		}
		if err := attachUnclaimedClientPhotos(ctx, tx, caseID, input.PhotoIDs, photoOwnerDefectReport, id); err != nil {
			return err
		}
		if err := clearAcceptanceReminder(ctx, tx, caseID); err != nil {
			return err
		}
		return touchCase(ctx, tx, caseID, now)
	})
}

func (s *Store) WithdrawDefectReport(ctx context.Context, caseID, id int64) error {
	return s.inTx(ctx, func(tx *Tx) error {
		report, err := lockDefectReport(ctx, tx, caseID, id)
		if errors.Is(err, ErrNotFound) {
			return nil
		}
		if err != nil {
			return err
		}
		if report.Status != DefectReportOpen {
			return fmt.Errorf("%w: defect report is already answered", ErrWrongState)
		}
		if _, err := tx.ExecContext(ctx, `UPDATE photos SET defect_report_id = NULL WHERE defect_report_id = ?`, id); err != nil {
			return fmt.Errorf("release defect report photos: %w", err)
		}
		if _, err := tx.ExecContext(ctx, `DELETE FROM defect_reports WHERE id = ?`, id); err != nil {
			return fmt.Errorf("withdraw defect report: %w", err)
		}
		return touchCase(ctx, tx, caseID, s.timestamp())
	})
}

func lockDefectReport(ctx context.Context, tx *Tx, caseID, id int64) (DefectReport, error) {
	report, err := scanDefectReport(tx.QueryRowContext(ctx, `SELECT `+defectReportColumns+` FROM defect_reports WHERE id = ? AND case_id = ? FOR UPDATE`, id, caseID))
	if err != nil {
		return DefectReport{}, notFoundIfNoRows(err)
	}
	return report, nil
}

func (s *Store) AcceptDefectReports(ctx context.Context, caseID int64, input DefectAcceptancesInput) error {
	if len(input.Items) == 0 {
		return fmt.Errorf("%w: choose the defect reports to accept", ErrInvalid)
	}
	return s.inTx(ctx, func(tx *Tx) error {
		if err := openForDefectReports(ctx, tx, caseID); err != nil {
			return err
		}
		for _, item := range input.Items {
			if err := s.acceptDefectReport(ctx, tx, caseID, item); err != nil {
				return err
			}
		}
		return nil
	})
}

func (s *Store) acceptDefectReport(ctx context.Context, tx *Tx, caseID int64, item DefectAcceptInput) error {
	report, err := lockDefectReport(ctx, tx, caseID, item.ID)
	if err != nil {
		return err
	}
	if report.Status != DefectReportOpen {
		return fmt.Errorf("%w: defect report is already answered", ErrWrongState)
	}
	photoIDs, err := photoIDsFor(ctx, tx, photoOwnerDefectReport, report.ID)
	if err != nil {
		return err
	}
	defect, err := PunchItemInput{Location: item.Location, Description: item.Description, Trade: item.Trade, PhotoIDs: photoIDs, Mark: report.Mark}.normalized()
	if err != nil {
		return err
	}
	punchItemID, err := s.addPunchItem(ctx, tx, caseID, defect)
	if err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, `UPDATE defect_reports SET status = ?, punch_item_id = ?, resolved_at = ?, answer_untold = TRUE WHERE id = ?`,
		DefectReportAccepted, punchItemID, s.timestamp(), report.ID); err != nil {
		return fmt.Errorf("accept defect report: %w", err)
	}
	return nil
}

func defectReportCase(ctx context.Context, tx *Tx, id int64) (int64, error) {
	var caseID int64
	if err := tx.QueryRowContext(ctx, `SELECT case_id FROM defect_reports WHERE id = ?`, id).Scan(&caseID); err != nil {
		return 0, notFoundIfNoRows(err)
	}
	return caseID, openForDefectReports(ctx, tx, caseID)
}

func (s *Store) DeclineDefectReport(ctx context.Context, id int64, input DefectDeclineInput) error {
	reply := strings.TrimSpace(input.Reply)
	switch {
	case reply == "":
		return fmt.Errorf("%w: say why the defect report is declined", ErrInvalid)
	case utf8.RuneCountInString(reply) > maxDefectReportReply:
		return fmt.Errorf("%w: reply is too long", ErrInvalid)
	}
	return s.answerDefectReport(ctx, id, DefectReportOpen, DefectReportDeclined, reply)
}

func (s *Store) ReopenDefectReport(ctx context.Context, id int64) error {
	return s.answerDefectReport(ctx, id, DefectReportDeclined, DefectReportOpen, "")
}

func (s *Store) answerDefectReport(ctx context.Context, id int64, from, to DefectReportStatus, reply string) error {
	return s.inTx(ctx, func(tx *Tx) error {
		caseID, err := defectReportCase(ctx, tx, id)
		if err != nil {
			return err
		}
		report, err := lockDefectReport(ctx, tx, caseID, id)
		if err != nil {
			return err
		}
		if report.Status != from {
			return fmt.Errorf("%w: defect report is already answered", ErrWrongState)
		}
		now := s.timestamp()
		resolvedAt := sql.NullString{String: now, Valid: to != DefectReportOpen}
		if _, err := tx.ExecContext(ctx, `UPDATE defect_reports SET status = ?, reply = ?, resolved_at = ?, answer_untold = ? WHERE id = ?`, to, reply, resolvedAt, to != DefectReportOpen, id); err != nil {
			return fmt.Errorf("answer defect report: %w", err)
		}
		if err := clearAcceptanceReminder(ctx, tx, caseID); err != nil {
			return err
		}
		return touchCase(ctx, tx, caseID, now)
	})
}

func reopenReportOfDeletedPunchItem(ctx context.Context, tx *Tx, punchItemID int64) error {
	if _, err := tx.ExecContext(ctx,
		`UPDATE defect_reports SET status = ?, punch_item_id = NULL, resolved_at = NULL, answer_untold = FALSE
		 WHERE punch_item_id = ? AND EXISTS (SELECT 1 FROM cases c WHERE c.id = defect_reports.case_id AND c.accepted_at IS NULL)`,
		DefectReportOpen, punchItemID); err != nil {
		return fmt.Errorf("reopen the report of a deleted punch item: %w", err)
	}
	return nil
}

func (s *Store) RecordDefectAnswersTold(ctx context.Context, caseID int64, input DefectAnswersToldInput) error {
	if _, err := s.db.ExecContext(ctx, `UPDATE defect_reports SET answer_untold = FALSE WHERE case_id = ? AND id = ANY(?)`, caseID, input.IDs); err != nil {
		return fmt.Errorf("record the defect answers told: %w", err)
	}
	return nil
}

func (s *Store) DefectReportRooms(ctx context.Context, caseID int64) ([]string, error) {
	rooms, err := s.roomsNamedInCase(ctx, caseID)
	return rooms[:min(len(rooms), maxDefectReportRooms)], err
}
