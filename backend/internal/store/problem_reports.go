package store

import (
	"context"
	"database/sql"
	"fmt"
	"io"
	"strings"
	"time"
	"unicode/utf8"
)

const (
	maxProblemNoteRunes   = 1000
	maxProblemPathRunes   = 500
	maxProblemTitleRunes  = 100
	maxProblemScreenRunes = 20
	maxProblemDeviceRunes = 300
)

type ProblemReportInput struct {
	Page   string
	Title  string
	Note   string
	Screen string
	Device string
}

type ProblemResolvedInput struct {
	Resolved bool `json:"resolved"`
}

type ProblemReport struct {
	ID         int64      `json:"id"`
	Page       string     `json:"page"`
	Title      string     `json:"title"`
	Note       string     `json:"note"`
	Screen     string     `json:"screen"`
	Device     string     `json:"device"`
	HasPhoto   bool       `json:"hasPhoto"`
	CreatedAt  *time.Time `json:"createdAt"`
	ResolvedAt *time.Time `json:"resolvedAt"`
}

const problemReportColumns = `id, page, title, note, screen, device, file_name <> '', created_at, resolved_at`

func firstRunes(text string, most int) string {
	text = strings.TrimSpace(text)
	if utf8.RuneCountInString(text) <= most {
		return text
	}
	return string([]rune(text)[:most])
}

func (input ProblemReportInput) normalized(hasPhoto bool) (ProblemReportInput, error) {
	input.Note = strings.TrimSpace(input.Note)
	if input.Note == "" && !hasPhoto {
		return input, fmt.Errorf("%w: a problem report needs a note or a photo", ErrInvalid)
	}
	if utf8.RuneCountInString(input.Note) > maxProblemNoteRunes {
		return input, fmt.Errorf("%w: problem report is too long", ErrInvalid)
	}
	if !strings.HasPrefix(input.Page, "/") || strings.HasPrefix(input.Page, "//") {
		return input, fmt.Errorf("%w: problem report page is not in the app", ErrInvalid)
	}
	input.Page = firstRunes(input.Page, maxProblemPathRunes)
	input.Title = firstRunes(input.Title, maxProblemTitleRunes)
	input.Screen = firstRunes(input.Screen, maxProblemScreenRunes)
	input.Device = firstRunes(input.Device, maxProblemDeviceRunes)
	return input, nil
}

func (s *Store) ReportProblem(ctx context.Context, input ProblemReportInput, contentType string, photo io.Reader) (ProblemReport, error) {
	input, err := input.normalized(photo != nil)
	if err != nil {
		return ProblemReport{}, err
	}
	fileName := ""
	if photo != nil {
		if fileName, err = s.putPhotoFile(ctx, contentType, photo); err != nil {
			return ProblemReport{}, err
		}
	} else {
		contentType = ""
	}
	report, err := scanProblemReport(s.db.QueryRowContext(ctx,
		`INSERT INTO problem_reports (page, title, note, screen, device, file_name, content_type, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING `+problemReportColumns,
		input.Page, input.Title, input.Note, input.Screen, input.Device, fileName, contentType, s.timestamp()))
	if err != nil {
		if fileName != "" {
			s.deleteBlobs(ctx, []string{fileName})
		}
		return ProblemReport{}, fmt.Errorf("insert problem report: %w", err)
	}
	return report, nil
}

func scanProblemReport(row rowScanner) (ProblemReport, error) {
	var report ProblemReport
	var createdAt, resolvedAt sql.NullString
	err := row.Scan(&report.ID, &report.Page, &report.Title, &report.Note, &report.Screen, &report.Device, &report.HasPhoto, &createdAt, &resolvedAt)
	if err != nil {
		return ProblemReport{}, err
	}
	report.CreatedAt, report.ResolvedAt = parseTime(createdAt), parseTime(resolvedAt)
	return report, nil
}

func (s *Store) ListProblemReports(ctx context.Context) ([]ProblemReport, error) {
	reports := []ProblemReport{}
	err := eachRow(ctx, s.db, "problem reports", `SELECT `+problemReportColumns+` FROM problem_reports ORDER BY created_at DESC, id DESC`, nil,
		func(row rowScanner) error {
			report, err := scanProblemReport(row)
			reports = append(reports, report)
			return err
		})
	return reports, err
}

func (s *Store) ResolveProblemReport(ctx context.Context, id int64, input ProblemResolvedInput) (ProblemReport, error) {
	var resolvedAt any
	if input.Resolved {
		resolvedAt = s.timestamp()
	}
	report, err := scanProblemReport(s.db.QueryRowContext(ctx, `UPDATE problem_reports SET resolved_at = ? WHERE id = ? RETURNING `+problemReportColumns, resolvedAt, id))
	if err != nil {
		return ProblemReport{}, notFoundIfNoRows(err)
	}
	return report, nil
}

func (s *Store) DeleteProblemReport(ctx context.Context, id int64) error {
	return s.inTx(ctx, func(tx *Tx) error {
		var fileName string
		if err := tx.QueryRowContext(ctx, `DELETE FROM problem_reports WHERE id = ? RETURNING file_name`, id).Scan(&fileName); err != nil {
			return notFoundIfNoRows(err)
		}
		if fileName != "" {
			tx.discardFiles(withThumbs([]string{fileName}))
		}
		return nil
	})
}

func (s *Store) ProblemReportPhoto(ctx context.Context, id int64) (Photo, error) {
	photo := Photo{ID: id}
	err := s.db.QueryRowContext(ctx, `SELECT file_name, content_type FROM problem_reports WHERE id = ? AND file_name <> ''`, id).Scan(&photo.fileName, &photo.ContentType)
	if err != nil {
		return Photo{}, notFoundIfNoRows(err)
	}
	return photo, nil
}
