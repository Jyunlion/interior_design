package store

import (
	"encoding/json"
	"fmt"
)

type CoverHold struct {
	Trade string   `json:"trade"`
	Names []string `json:"names"`
}

type MissingPhotoItem struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`

	Answer string `json:"answer,omitempty"`
}

var casePhotosWaitingColumn = `COALESCE(CASE WHEN c.accepted_at IS NULL AND a.done_at IS NULL THEN CAST(` + photosWaitingOf("a.case_id") + ` AS TEXT) END, '[]')`

func decodePhotosWaiting(raw string) ([]photosWaiting, error) {
	waiting := []photosWaiting{}
	if err := json.Unmarshal([]byte(raw), &waiting); err != nil {
		return nil, fmt.Errorf("decode photos waiting: %w", err)
	}
	return waiting, nil
}

func (a *CrewAssignment) setCoverHolds(today string) {
	a.CoverHolds = nil
	for _, missing := range a.photosWaiting {
		if missing.dueBefore(a.ID, a.Trade, a.StartsOn, today) {
			a.CoverHolds = append(a.CoverHolds, CoverHold{Trade: missing.Trade, Names: missing.Names})
		}
	}
}

func (a *CrewAssignment) MissingPhotoItems() []MissingPhotoItem {
	var missing []MissingPhotoItem
	for _, item := range a.PhotoItems {
		if item.missing() {
			missing = append(missing, MissingPhotoItem{ID: item.ID, Name: item.Name, Answer: item.Answer})
		}
	}
	return missing
}
