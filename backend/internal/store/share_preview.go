package store

import (
	"context"
	"encoding/base64"
	"fmt"
)

type SharePreview struct {
	Kind       ShareKind
	StudioName string
	Color      string
}

const shareTokenBytes = 32

func isShareToken(token string) bool {
	decoded, err := base64.RawURLEncoding.DecodeString(token)
	return err == nil && len(decoded) == shareTokenBytes
}

func (s *Store) SharePreview(ctx context.Context, token string) (SharePreview, error) {
	if !isShareToken(token) {
		return SharePreview{}, ErrNotFound
	}
	var preview SharePreview
	err := s.db.QueryRowContext(ctx,
		`SELECT found.kind, COALESCE((SELECT name FROM studio_profile WHERE id = 1), ''), COALESCE((SELECT brand_color FROM studio_profile WHERE id = 1), '') FROM (
			SELECT kind FROM share_links WHERE token = ? AND revoked_at IS NULL
			UNION ALL SELECT ? FROM crew_contacts WHERE statement_token = ?
			UNION ALL SELECT ? FROM crew_contacts WHERE schedule_token = ?
			UNION ALL SELECT ? FROM client_intakes WHERE token = ? AND disabled_at IS NULL
			UNION ALL SELECT ? FROM portfolio_links WHERE token = ? AND disabled_at IS NULL
		 ) found LIMIT 1`,
		token, string(ShareCrewStatement), token, string(ShareCrewSchedule), token, string(ShareClientIntake), token, string(SharePortfolio), token).
		Scan(&preview.Kind, &preview.StudioName, &preview.Color)
	if err != nil {
		return SharePreview{}, fmt.Errorf("share preview: %w", notFoundIfNoRows(err))
	}
	return preview, nil
}
