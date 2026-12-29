package store

import (
	"context"
	"database/sql"
	"fmt"
	"strings"
)

type ArchivePhoto struct {
	Photo
	Folder string
	Label  string
}

func PhotoExtension(contentType string) string {
	return allowedPhotoTypes[contentType]
}

func archiveFileName(name string) string {
	return strings.Map(func(r rune) rune {
		if r < ' ' || strings.ContainsRune(`/\:*?"<>|`, r) {
			return '-'
		}
		return r
	}, name)
}

func (s *Store) ListArchivePhotos(ctx context.Context, caseID int64) ([]ArchivePhoto, error) {
	if _, err := s.GetCase(ctx, caseID); err != nil {
		return nil, err
	}
	rows, err := s.db.QueryContext(ctx,
		`SELECT p.id, p.case_id, p.file_name, p.content_type, p.site_log_id, p.change_order_id, p.punch_item_id, p.selection_id,
		        COALESCE(l.log_date, ''), COALESCE(o.number, 0), p.is_reference, COALESCE(i.name, ''), COALESCE(ca.trade, i.kept_trade, ''), COALESCE(s.name, ''), COALESCE(p.spot_taken_on, ''), `+inProposal+`, COALESCE(l.only_me, false)
		 FROM photos p
		 LEFT JOIN site_logs l ON l.id = p.site_log_id
		 LEFT JOIN change_orders o ON o.id = p.change_order_id
		 LEFT JOIN crew_photo_items i ON i.id = p.crew_photo_item_id
		 LEFT JOIN crew_assignments ca ON ca.id = i.crew_assignment_id
		 LEFT JOIN photo_spots s ON s.id = p.photo_spot_id
		 WHERE p.case_id = ? AND p.expense_id IS NULL
		   AND (p.site_log_id IS NOT NULL OR p.change_order_id IS NOT NULL OR p.punch_item_id IS NOT NULL OR p.selection_id IS NOT NULL OR i.id IS NOT NULL OR s.id IS NOT NULL
		        OR `+inProposal+` OR `+isCover+` OR `+isClientPhoto+`)
		 ORDER BY COALESCE(l.log_date, ''), p.id`, caseID)
	if err != nil {
		return nil, fmt.Errorf("list archive photos: %w", err)
	}
	defer func() { _ = rows.Close() }()
	photos := []ArchivePhoto{}
	for rows.Next() {
		var photo ArchivePhoto
		var siteLogID, changeOrderID, punchItemID, selectionID sql.NullInt64
		var logDate, itemName, itemTrade, spot, spotDay string
		var orderNumber int64
		var reference, proposed, onlyMe bool
		if err := rows.Scan(&photo.ID, &photo.CaseID, &photo.fileName, &photo.ContentType, &siteLogID, &changeOrderID, &punchItemID, &selectionID, &logDate, &orderNumber, &reference, &itemName, &itemTrade, &spot, &spotDay, &proposed, &onlyMe); err != nil {
			return nil, fmt.Errorf("scan archive photo: %w", err)
		}
		switch {
		case onlyMe:
			photo.Folder, photo.Label = "只給自己看的日誌", logDate
		case reference:
			photo.Folder, photo.Label = "參考照片", "參考"
		case itemName != "":
			photo.Folder, photo.Label = "隱蔽工程", archiveFileName(itemTrade+"_"+itemName)
		case siteLogID.Valid:
			photo.Folder, photo.Label = "施工日誌", logDate
		case changeOrderID.Valid:
			photo.Folder, photo.Label = "變更單", fmt.Sprintf("變更單%d", orderNumber)
		case punchItemID.Valid:
			photo.Folder, photo.Label = "驗收缺失", "缺失"
		case selectionID.Valid:
			photo.Folder, photo.Label = "選材", "選材"
		case spot != "":
			photo.Folder, photo.Label = "同角度拍照", archiveFileName(spot+"_"+spotDay)
		case proposed:
			photo.Folder, photo.Label = "設計提案", "提案"
		default:
			photo.Folder, photo.Label = "封面", "封面"
		}
		photos = append(photos, photo)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate archive photos: %w", err)
	}
	return photos, nil
}
