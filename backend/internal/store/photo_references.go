package store

import (
	"maps"
	"slices"
	"strings"
)

type photoReference struct {
	table  string
	column string
}

var photoReferences = []photoReference{
	{"payment_transfer_reports", "photo_id"},
	{"before_after_pairs", "before_photo_id"},
	{"before_after_pairs", "after_photo_id"},
	{"handover_items", "photo_id"},
	{"design_proposal_items", "photo_id"},
	{"plan_pins", "photo_id"},
	{"portfolio_photos", "source_photo_id"},
	{"weekly_report_photos", "photo_id"},
	{"weekly_report_photos", "before_photo_id"},
	{"photo_dimensions", "photo_id"},
	{"cases", "cover_photo_id"},
	{"cases", "client_photo_id"},
	{"punch_items", "mark_photo_id"},
	{"punch_items", "recheck_photo_id"},
	{"defect_reports", "mark_photo_id"},
}

var unattachedPhoto = strings.Join(append(slices.Sorted(maps.Values(photoOwnerColumns)), "photo_spot_id"), " IS NULL AND ") + " IS NULL"

var unreferencedPhoto = unreferencedBy(photoReferences)

func unreferencedBy(references []photoReference) string {
	conditions := make([]string, len(references))
	for i, reference := range references {
		conditions[i] = `NOT EXISTS (SELECT 1 FROM ` + reference.table + ` used WHERE used.` + reference.column + ` = photos.id)`
	}
	return strings.Join(conditions, " AND ")
}
