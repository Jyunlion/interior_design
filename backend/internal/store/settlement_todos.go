package store

import (
	"context"
	"database/sql"
	"slices"
	"time"
)

type PendingSettlement struct {
	ID         int64
	Version    int64
	DueNow     int64
	IssuedAt   time.Time
	ShareToken string
	Questioned bool

	LastRemindedAt *time.Time
	RemindCount    int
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
		   SELECT DISTINCT ON (s.case_id) s.case_id, s.id, s.version, s.snapshot, s.issued_at, s.confirmed_at IS NOT NULL AS confirmed, s.last_reminded_at, s.remind_count,
		     (SELECT l.token FROM share_links l WHERE l.kind = ? AND l.target_id = s.id AND l.revoked_at IS NULL ORDER BY l.created_at DESC LIMIT 1) AS token,
		     EXISTS (SELECT 1 FROM client_requests cr WHERE cr.case_id = s.case_id AND cr.source_kind = ? AND cr.source_id = s.id AND cr.status = ?) AS questioned
		   FROM settlements s WHERE s.case_id = ANY(?) ORDER BY s.case_id, s.version DESC
		 ) latest WHERE NOT confirmed AND token IS NOT NULL`,
		[]any{ShareSettlement, ShareSettlement, ClientRequestReceived, caseIDs},
		func(row rowScanner) error {
			var entry latestSettlementRow
			var issuedAt string
			var confirmed bool
			var token, remindedAt sql.NullString
			if err := row.Scan(&entry.caseID, &entry.pending.ID, &entry.pending.Version, &entry.snapshot, &issuedAt, &confirmed, &remindedAt, &entry.pending.RemindCount, &token, &entry.pending.Questioned); err != nil {
				return err
			}
			entry.pending.IssuedAt = mustParseTime(issuedAt)
			entry.pending.LastRemindedAt = parseTime(remindedAt)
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
	current, err := s.currentSettlements(ctx, ids)
	if err != nil {
		return nil, err
	}
	pending := make(map[int64]PendingSettlement, len(latest))
	for _, entry := range latest {
		now := current[entry.caseID]
		same, err := sameSettlement(entry.snapshot, now.settlement)
		if err != nil {
			return nil, err
		}
		if same {
			entry.pending.DueNow = now.afterRefunds().DueNow
			pending[entry.caseID] = entry.pending
		}
	}
	return pending, nil
}

func (s *Store) listSettlements(ctx context.Context, scope caseScope) (byCase[SettlementRecord], error) {
	where, args := scope.filter("case_id")
	var records []SettlementRecord
	var snapshots []string
	err := eachRow(ctx, s.db, "settlements", `SELECT `+settlementColumns+` FROM settlements WHERE `+where+` ORDER BY version`, args,
		func(row rowScanner) error {
			var record SettlementRecord
			var snapshot, issuedAt string
			var confirmedAt, remindedAt sql.NullString
			if err := row.Scan(&record.ID, &record.CaseID, &record.Version, &snapshot, &issuedAt, &confirmedAt, &record.ConfirmedBy, &record.Signed, &record.Superseded, &remindedAt, &record.RemindCount); err != nil {
				return err
			}
			record.IssuedAt = mustParseTime(issuedAt)
			record.ConfirmedAt = parseTime(confirmedAt)
			record.LastRemindedAt = parseTime(remindedAt)
			settlement, err := decodeSettlement(snapshot)
			if err != nil {
				return err
			}
			record.Settlement = settlement
			record.Refunds = []ClientRefund{}
			records = append(records, record)
			snapshots = append(snapshots, snapshot)
			return nil
		})
	if err != nil || len(records) == 0 {
		return byCase[SettlementRecord]{}, err
	}
	if err := s.markSettlementChanges(ctx, scope, records, snapshots); err != nil {
		return nil, err
	}
	return groupByCase(records, func(record SettlementRecord) int64 { return record.CaseID }), nil
}

func (s *Store) markSettlementChanges(ctx context.Context, scope caseScope, records []SettlementRecord, snapshots []string) error {
	caseIDs := []int64{}
	for _, record := range records {
		if !slices.Contains(caseIDs, record.CaseID) {
			caseIDs = append(caseIDs, record.CaseID)
		}
	}
	current, err := s.currentSettlements(ctx, caseIDs)
	if err != nil {
		return err
	}
	tokens, err := activeShareTokensForCase(ctx, s.db, ShareSettlement, scope)
	if err != nil {
		return err
	}
	for i := range records {
		stands, err := stillStands(snapshots[i], records[i].ConfirmedAt != nil, current[records[i].CaseID])
		if err != nil {
			return err
		}
		records[i].Changed = !stands
		records[i].ShareToken = tokens[records[i].ID]
	}
	return nil
}
