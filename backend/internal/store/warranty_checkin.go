package store

import (
	"context"
	"database/sql"
	"fmt"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type WarrantyCheckin struct {
	SentAt *time.Time `json:"sentAt"`
}

func (c Case) warrantyCheckinDue() int {
	if c.ArchivedAt != nil || c.WarrantyCheckinSentAt != nil || c.Warranty == nil || c.Warranty.Status != domain.WarrantyExpiring {
		return 0
	}
	return 1
}

func (s *Store) RecordWarrantyCheckin(ctx context.Context, caseID int64) (WarrantyCheckin, error) {
	c, err := s.GetCase(ctx, caseID)
	if err != nil {
		return WarrantyCheckin{}, err
	}
	if c.Warranty == nil || c.Warranty.Status != domain.WarrantyExpiring {
		return WarrantyCheckin{}, fmt.Errorf("%w: warranty is not about to expire", ErrWrongState)
	}
	if _, err := s.db.ExecContext(ctx,
		`UPDATE cases SET warranty_checkin_sent_at = COALESCE(warranty_checkin_sent_at, ?) WHERE id = ?`, s.timestamp(), caseID); err != nil {
		return WarrantyCheckin{}, fmt.Errorf("record warranty check-in: %w", err)
	}
	return s.WarrantyCheckin(ctx, caseID)
}

func (s *Store) WarrantyCheckin(ctx context.Context, caseID int64) (WarrantyCheckin, error) {
	var sentAt sql.NullString
	if err := s.db.QueryRowContext(ctx, `SELECT warranty_checkin_sent_at FROM cases WHERE id = ?`, caseID).Scan(&sentAt); err != nil {
		return WarrantyCheckin{}, notFoundIfNoRows(err)
	}
	return WarrantyCheckin{SentAt: parseTime(sentAt)}, nil
}
