package store

import (
	"context"
	"database/sql"
	"fmt"
	"time"
)

type DocumentApproval struct {
	RequestedAt time.Time  `json:"requestedAt"`
	ConfirmedAt *time.Time `json:"confirmedAt"`
	ConfirmedBy string     `json:"confirmedBy"`
	Signed      bool       `json:"signed"`
	ShareToken  string     `json:"shareToken,omitempty"`
	SentAt      *time.Time `json:"sentAt,omitempty"`

	LastRemindedAt *time.Time `json:"lastRemindedAt,omitempty"`
	RemindCount    int        `json:"remindCount,omitempty"`
}

type PreviousApproval struct {
	Version     int64     `json:"version"`
	ConfirmedAt time.Time `json:"confirmedAt"`
	ConfirmedBy string    `json:"confirmedBy"`
	ShareToken  string    `json:"shareToken,omitempty"`
}

type PendingDocumentApproval struct {
	DocumentID int64
	Title      string
	Version    int64
	ShareToken string
	SentAt     *time.Time

	LastRemindedAt *time.Time
	RemindCount    int
}

func (d CaseDocument) ForClient() CaseDocument {
	d.Trades, d.RevisionTrades, d.NeedsCrewCheck, d.Page, d.Pages = nil, nil, false, 0, 0
	if d.Approval != nil {
		approval := *d.Approval
		approval.ShareToken = ""
		approval.SentAt = nil
		approval.LastRemindedAt = nil
		approval.RemindCount = 0
		d.Approval = &approval
	}
	return d
}

func (d CaseDocument) forCrew() CaseDocument {
	d.Approval, d.RevisionTrades, d.NeedsCrewCheck, d.Note, d.Page, d.Pages = nil, nil, false, "", 0, 0
	return d
}

func previousApproval(versions []CaseDocument, current CaseDocument) *PreviousApproval {
	var previous *PreviousApproval
	for _, version := range versions {
		if version.GroupID != current.GroupID || version.Version >= current.Version || !version.ClientVisible || version.Approval == nil || version.Approval.ConfirmedAt == nil {
			continue
		}
		if previous == nil || previous.Version < version.Version {
			previous = &PreviousApproval{Version: version.Version, ConfirmedAt: *version.Approval.ConfirmedAt, ConfirmedBy: version.Approval.ConfirmedBy, ShareToken: version.Approval.ShareToken}
		}
	}
	return previous
}

func (s *Store) PreviousDocumentApproval(ctx context.Context, document CaseDocument) (*PreviousApproval, error) {
	versions, err := s.queryDocuments(ctx, `group_id = ? AND version < ?`, document.GroupID, document.Version)
	for i := range versions {
		versions[i].ClientVisible = true
	}
	return previousApproval(versions, document), err
}

func (d CaseDocument) awaitingClient() bool {
	return d.Latest && d.Approval != nil && d.Approval.ConfirmedAt == nil && d.Approval.ShareToken != ""
}

func (s *Store) RequestDocumentApproval(ctx context.Context, id int64) (string, error) {
	var token string
	err := s.inTx(ctx, func(tx *Tx) error {
		var caseID int64
		var latest, requested bool
		err := tx.QueryRowContext(ctx,
			`SELECT case_id, version = (SELECT MAX(version) FROM case_documents newest WHERE newest.group_id = case_documents.group_id),
			   EXISTS (SELECT 1 FROM document_approvals WHERE document_id = case_documents.id)
			 FROM case_documents WHERE id = ? FOR UPDATE`, id).Scan(&caseID, &latest, &requested)
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if !latest && !requested {
			return fmt.Errorf("%w: only the latest document version can be sent for approval", ErrWrongState)
		}
		now := s.timestamp()
		if !requested {
			if _, err := tx.ExecContext(ctx, `INSERT INTO document_approvals (document_id, requested_at) VALUES (?, ?)`, id, now); err != nil {
				return fmt.Errorf("insert document approval: %w", err)
			}
			if err := touchCase(ctx, tx, caseID, now); err != nil {
				return err
			}
		}
		token, err = ensureShareLink(ctx, tx, caseID, ShareDrawingApproval, id, now)
		return err
	})
	return token, err
}

func (s *Store) ConfirmDocumentApproval(ctx context.Context, id int64, by Requester) error {
	name, err := signerName(by.Name)
	if err != nil {
		return err
	}
	if by.Signature == "" {
		return fmt.Errorf("%w: signature is required", ErrInvalid)
	}
	if err := validateSignature(by.Signature); err != nil {
		return err
	}
	return s.inTx(ctx, func(tx *Tx) error {
		var caseID int64
		var latest, confirmed bool
		err := tx.QueryRowContext(ctx,
			`SELECT d.case_id, d.version = (SELECT MAX(version) FROM case_documents newest WHERE newest.group_id = d.group_id), a.confirmed_at IS NOT NULL
			 FROM document_approvals a JOIN case_documents d ON d.id = a.document_id WHERE a.document_id = ? FOR UPDATE OF a`, id).
			Scan(&caseID, &latest, &confirmed)
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if confirmed {
			return fmt.Errorf("%w: document version is already confirmed", ErrWrongState)
		}
		if !latest {
			return fmt.Errorf("%w: a newer document version has been uploaded", ErrWrongState)
		}
		now := s.timestamp()
		_, err = tx.ExecContext(ctx,
			`UPDATE document_approvals SET confirmed_at = ?, confirmed_by = ?, confirmed_ip = ?, confirmed_user_agent = ? WHERE document_id = ?`,
			now, name, by.IP, by.UserAgent, id)
		if err != nil {
			return fmt.Errorf("confirm document approval: %w", err)
		}
		if err := saveSignature(ctx, tx, SignDrawing, id, caseID, by.Signature, now); err != nil {
			return err
		}
		return touchCase(ctx, tx, caseID, now)
	})
}

func (s *Store) RecordDocumentApprovalReminder(ctx context.Context, id int64) (CaseDocument, error) {
	document, err := s.GetDocument(ctx, id)
	if err != nil {
		return CaseDocument{}, err
	}
	if !document.awaitingClient() {
		return CaseDocument{}, fmt.Errorf("%w: document approval is not waiting for the client", ErrWrongState)
	}
	result, err := s.db.ExecContext(ctx,
		`UPDATE document_approvals SET last_reminded_at = ?, remind_count = remind_count + 1 WHERE document_id = ? AND confirmed_at IS NULL`, s.timestamp(), id)
	if err != nil {
		return CaseDocument{}, fmt.Errorf("record document approval reminder: %w", err)
	}
	if affected, _ := result.RowsAffected(); affected == 0 {
		return CaseDocument{}, fmt.Errorf("%w: document approval is not waiting for the client", ErrWrongState)
	}
	return s.GetDocument(ctx, id)
}

func (s *Store) PendingDocumentApprovals(ctx context.Context, caseIDs []int64) (map[int64][]PendingDocumentApproval, error) {
	pending := map[int64][]PendingDocumentApproval{}
	err := eachRow(ctx, s.db, "pending document approvals",
		`SELECT d.case_id, d.id, d.title, d.version, a.last_reminded_at, a.remind_count, l.token, l.sent_at
		 FROM document_approvals a
		 JOIN case_documents d ON d.id = a.document_id
		 JOIN LATERAL (SELECT token, sent_at FROM share_links WHERE kind = ? AND target_id = d.id AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1) l ON true
		 WHERE d.case_id = ANY(?) AND a.confirmed_at IS NULL
		   AND d.version = (SELECT MAX(version) FROM case_documents newest WHERE newest.group_id = d.group_id)
		 ORDER BY d.case_id, a.requested_at, d.id`,
		[]any{ShareDrawingApproval, caseIDs},
		func(row rowScanner) error {
			var caseID int64
			var entry PendingDocumentApproval
			var remindedAt, sentAt sql.NullString
			if err := row.Scan(&caseID, &entry.DocumentID, &entry.Title, &entry.Version, &remindedAt, &entry.RemindCount, &entry.ShareToken, &sentAt); err != nil {
				return err
			}
			entry.SentAt = parseTime(sentAt)
			entry.LastRemindedAt = parseTime(remindedAt)
			pending[caseID] = append(pending[caseID], entry)
			return nil
		})
	return pending, err
}
