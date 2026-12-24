package store

import (
	"context"
	"fmt"
)

type DocumentStatus string

const (
	DocumentDraft     DocumentStatus = "draft"
	DocumentSent      DocumentStatus = "sent"
	DocumentConfirmed DocumentStatus = "confirmed"
)

type versionedDocument struct {
	table         string
	name          string
	share         ShareKind
	signature     SignatureKind
	withdrawReset string
}

type versionedState struct {
	id, caseID, latestID int64
	status               DocumentStatus
	superseded           bool
	shareToken           string
}

func (d versionedDocument) newerSent() string {
	return `EXISTS (SELECT 1 FROM ` + d.table + ` newer WHERE newer.case_id = a.case_id AND newer.version > a.version AND newer.sent_at IS NOT NULL)`
}

func (d versionedDocument) shareToken() string {
	return `COALESCE((SELECT token FROM share_links l WHERE l.kind = '` + string(d.share) + `' AND l.target_id = a.id AND l.revoked_at IS NULL ORDER BY l.created_at DESC LIMIT 1), '')`
}

func (d versionedDocument) latestID() string {
	return `(SELECT id FROM ` + d.table + ` latest WHERE latest.case_id = a.case_id ORDER BY latest.version DESC LIMIT 1)`
}

func (d versionedDocument) clientBriefs(extraFields string) string {
	return `(SELECT COALESCE(jsonb_agg(jsonb_build_object('id', a.id, 'version', a.version, 'status', a.status, 'total', a.total, 'sentAt', a.sent_at,
	'confirmedAt', a.confirmed_at, 'lastRemindedAt', a.last_reminded_at, 'remindCount', a.remind_count, 'shareToken', al.token, ` + extraFields + `) ORDER BY a.version), '[]')::text
	FROM ` + d.table + ` a
	JOIN LATERAL (SELECT token FROM share_links WHERE kind = '` + string(d.share) + `' AND target_id = a.id AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1) al ON true
	WHERE a.case_id = c.id AND ((a.status = '` + string(DocumentSent) + `' AND NOT ` + d.newerSent() + `)
	   OR (a.status = '` + string(DocumentConfirmed) + `' AND NOT EXISTS (SELECT 1 FROM ` + d.table + ` later
	        WHERE later.case_id = a.case_id AND later.version > a.version AND later.confirmed_at IS NOT NULL))))`
}

func (d versionedDocument) lockCaseVersions(ctx context.Context, tx *Tx, id int64) error {
	var caseID int64
	if err := tx.QueryRowContext(ctx, `SELECT case_id FROM `+d.table+` WHERE id = ?`, id).Scan(&caseID); err != nil {
		return notFoundIfNoRows(err)
	}
	if _, err := tx.ExecContext(ctx, `SELECT id FROM `+d.table+` WHERE case_id = ? ORDER BY id FOR UPDATE`, caseID); err != nil {
		return fmt.Errorf("lock %s versions: %w", d.name, err)
	}
	return nil
}

func (d versionedDocument) change(ctx context.Context, s *Store, id int64, change func(tx *Tx, state versionedState, now string) error) error {
	return s.inTx(ctx, func(tx *Tx) error {
		if err := d.lockCaseVersions(ctx, tx, id); err != nil {
			return err
		}
		state := versionedState{id: id}
		err := tx.QueryRowContext(ctx, `SELECT a.case_id, a.status, `+d.newerSent()+`, `+d.shareToken()+`, `+d.latestID()+` FROM `+d.table+` a WHERE a.id = ?`, id).
			Scan(&state.caseID, &state.status, &state.superseded, &state.shareToken, &state.latestID)
		if err != nil {
			return notFoundIfNoRows(err)
		}
		now := s.timestamp()
		if err := change(tx, state, now); err != nil {
			return err
		}
		return touchCase(ctx, tx, state.caseID, now)
	})
}

func (d versionedDocument) withdraw(ctx context.Context, s *Store, id int64) error {
	return d.change(ctx, s, id, func(tx *Tx, state versionedState, now string) error {
		if state.latestID != id {
			return fmt.Errorf("%w: a newer %s version exists", ErrWrongState, d.name)
		}
		if state.status != DocumentSent {
			return fmt.Errorf("%w: only an unsigned %s can be withdrawn", ErrWrongState, d.name)
		}
		if _, err := tx.ExecContext(ctx,
			`UPDATE `+d.table+` SET status = ?, sent_at = NULL, `+d.withdrawReset+`, last_reminded_at = NULL, remind_count = 0, updated_at = ? WHERE id = ?`,
			DocumentDraft, now, id); err != nil {
			return fmt.Errorf("withdraw %s: %w", d.name, err)
		}
		return d.revokeUnsignedLinks(ctx, tx, state.caseID, now)
	})
}

func (d versionedDocument) revokeUnsignedLinks(ctx context.Context, tx *Tx, caseID int64, now string) error {
	_, err := tx.ExecContext(ctx,
		`UPDATE share_links SET revoked_at = ? WHERE kind = ? AND revoked_at IS NULL
		   AND target_id IN (SELECT id FROM `+d.table+` WHERE case_id = ? AND confirmed_at IS NULL)`, now, d.share, caseID)
	if err != nil {
		return fmt.Errorf("revoke unsigned %s links: %w", d.name, err)
	}
	return nil
}

func (d versionedDocument) stop(ctx context.Context, s *Store, id int64) error {
	return d.change(ctx, s, id, func(tx *Tx, state versionedState, now string) error {
		if state.status != DocumentSent || state.superseded {
			return fmt.Errorf("%w: only an unsigned %s can be stopped", ErrWrongState, d.name)
		}
		return revokeShareLinks(ctx, tx, d.share, id, now)
	})
}

func (d versionedDocument) remove(ctx context.Context, s *Store, id int64) error {
	return d.change(ctx, s, id, func(tx *Tx, state versionedState, now string) error {
		if state.status == DocumentConfirmed {
			return fmt.Errorf("%w: a signed %s cannot be deleted", ErrWrongState, d.name)
		}
		if state.latestID != id {
			return fmt.Errorf("%w: a newer %s version exists", ErrWrongState, d.name)
		}
		if state.status == DocumentSent {
			if err := d.revokeUnsignedLinks(ctx, tx, state.caseID, now); err != nil {
				return err
			}
		}
		if _, err := tx.ExecContext(ctx, `DELETE FROM `+d.table+` WHERE id = ?`, id); err != nil {
			return fmt.Errorf("delete %s: %w", d.name, err)
		}
		return nil
	})
}

func (d versionedDocument) recordReminder(ctx context.Context, s *Store, id int64) error {
	return d.change(ctx, s, id, func(tx *Tx, state versionedState, now string) error {
		if state.status != DocumentSent || state.superseded {
			return fmt.Errorf("%w: only an unsigned %s can be reminded", ErrWrongState, d.name)
		}
		if _, err := tx.ExecContext(ctx, `UPDATE `+d.table+` SET last_reminded_at = ?, remind_count = remind_count + 1 WHERE id = ?`, now, id); err != nil {
			return fmt.Errorf("record %s reminder: %w", d.name, err)
		}
		return nil
	})
}

func checkedSigner(by Requester) (string, error) {
	name, err := signerName(by.Name)
	if err != nil {
		return "", err
	}
	if by.Signature == "" {
		return "", fmt.Errorf("%w: signature is required", ErrInvalid)
	}
	return name, validateSignature(by.Signature)
}

func (d versionedDocument) sign(ctx context.Context, s *Store, id int64, by Requester, beforeSigning func(tx *Tx, now string) error) error {
	name, err := checkedSigner(by)
	if err != nil {
		return err
	}
	return d.change(ctx, s, id, func(tx *Tx, state versionedState, now string) error {
		switch {
		case state.superseded:
			return fmt.Errorf("%w: a newer %s version has been sent", ErrWrongState, d.name)
		case state.status != DocumentSent:
			return fmt.Errorf("%w: %s is already signed", ErrWrongState, d.name)
		case state.shareToken == "":
			return fmt.Errorf("%w: %s is no longer open for signing", ErrWrongState, d.name)
		}
		if err := beforeSigning(tx, now); err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx,
			`UPDATE `+d.table+` SET status = ?, confirmed_at = ?, confirmed_by = ?, confirmed_ip = ?, confirmed_user_agent = ? WHERE id = ?`,
			DocumentConfirmed, now, name, by.IP, by.UserAgent, id); err != nil {
			return fmt.Errorf("sign %s: %w", d.name, err)
		}
		return saveSignature(ctx, tx, d.signature, id, state.caseID, by.Signature, now)
	})
}
