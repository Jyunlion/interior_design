package store

import (
	"context"
	"database/sql"
	"time"
)

type PendingSettlement struct {
	ID         int64
	Version    int64
	DueNow     int64
	IssuedAt   time.Time
	ShareToken string
}

type latestSettlementRow struct {
	caseID   int64
	pending  PendingSettlement
	snapshot string
}

func (s *Store) PendingSettlements(ctx context.Context, caseIDs []int64) (map[int64]PendingSettlement, error) {
	var latest []latestSettlementRow
	err := eachRow(ctx, s.db, "pending settlements",
		`SELECT * FROM (
		   SELECT DISTINCT ON (s.case_id) s.case_id, s.id, s.version, s.snapshot, s.issued_at, s.confirmed_at IS NOT NULL AS confirmed,
		     (SELECT l.token FROM share_links l WHERE l.kind = ? AND l.target_id = s.id AND l.revoked_at IS NULL ORDER BY l.created_at DESC LIMIT 1) AS token
		   FROM settlements s WHERE s.case_id = ANY(?) ORDER BY s.case_id, s.version DESC
		 ) latest WHERE NOT confirmed AND token IS NOT NULL`,
		[]any{ShareSettlement, caseIDs},
		func(row rowScanner) error {
			var entry latestSettlementRow
			var issuedAt string
			var confirmed bool
			var token sql.NullString
			if err := row.Scan(&entry.caseID, &entry.pending.ID, &entry.pending.Version, &entry.snapshot, &issuedAt, &confirmed, &token); err != nil {
				return err
			}
			entry.pending.IssuedAt = mustParseTime(issuedAt)
			entry.pending.ShareToken = token.String
			latest = append(latest, entry)
			return nil
		})
	if err != nil || len(latest) == 0 {
		return map[int64]PendingSettlement{}, err
	}
	ids := make([]int64, len(latest))
	for i, entry := range latest {
		ids[i] = entry.caseID
	}
	current, err := computeSettlements(ctx, s.db, ids)
	if err != nil {
		return nil, err
	}
	pending := make(map[int64]PendingSettlement, len(latest))
	for _, entry := range latest {
		now := current[entry.caseID].settlement
		same, err := sameSettlement(entry.snapshot, now)
		if err != nil {
			return nil, err
		}
		if same {
			entry.pending.DueNow = now.DueNow
			pending[entry.caseID] = entry.pending
		}
	}
	return pending, nil
}

func (s *Store) ListSettlements(ctx context.Context, caseID int64) ([]SettlementRecord, error) {
	current, _, err := computeSettlement(ctx, s.db, caseID)
	if err != nil {
		return nil, err
	}
	tokens, err := activeShareTokensForCase(ctx, s.db, ShareSettlement, caseID)
	if err != nil {
		return nil, err
	}
	records := []SettlementRecord{}
	err = eachRow(ctx, s.db, "settlements", `SELECT `+settlementColumns+` FROM settlements WHERE case_id = ? ORDER BY version`, []any{caseID},
		func(row rowScanner) error {
			var record SettlementRecord
			var snapshot, issuedAt string
			var confirmedAt sql.NullString
			if err := row.Scan(&record.ID, &record.CaseID, &record.Version, &snapshot, &issuedAt, &confirmedAt, &record.ConfirmedBy, &record.Signed, &record.Superseded); err != nil {
				return err
			}
			record.IssuedAt = mustParseTime(issuedAt)
			record.ConfirmedAt = parseTime(confirmedAt)
			settlement, err := decodeSettlement(snapshot)
			if err != nil {
				return err
			}
			record.Settlement = settlement
			same, err := sameSettlement(snapshot, current)
			if err != nil {
				return err
			}
			record.Changed = !same
			record.ShareToken = tokens[record.ID]
			records = append(records, record)
			return nil
		})
	return records, err
}
