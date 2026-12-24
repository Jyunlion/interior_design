package store

import "time"

type selectionPlace struct {
	location string
	item     string
}

type selectionProgress struct {
	hasDraft  bool
	confirmed *Selection
	rejected  *Selection
}

func (s Selection) place() selectionPlace {
	return selectionPlace{location: s.Location, item: s.Item}
}

func (p selectionProgress) needsNewOptions() bool {
	return !p.hasDraft && p.rejected != nil && (p.confirmed == nil || answeredAfter(p.rejected, p.confirmed, p.rejected.RejectedAt, p.confirmed.ConfirmedAt))
}

func (p selectionProgress) undecided() bool {
	return p.hasDraft || p.needsNewOptions()
}

func selectionProgressByPlace(selections []Selection) map[selectionPlace]selectionProgress {
	places := map[selectionPlace]selectionProgress{}
	for i := range selections {
		selection := &selections[i]
		progress := places[selection.place()]
		switch selection.Status {
		case SelectionDraft:
			progress.hasDraft = true
		case SelectionConfirmed:
			if progress.confirmed == nil || answeredAfter(selection, progress.confirmed, selection.ConfirmedAt, progress.confirmed.ConfirmedAt) {
				progress.confirmed = selection
			}
		case SelectionRejected:
			if progress.rejected == nil || answeredAfter(selection, progress.rejected, selection.RejectedAt, progress.rejected.RejectedAt) {
				progress.rejected = selection
			}
		}
		places[selection.place()] = progress
	}
	return places
}

func answeredAfter(a, b *Selection, aAt, bAt *time.Time) bool {
	if aAt == nil || bAt == nil || aAt.Equal(*bAt) {
		return a.ID > b.ID
	}
	return aAt.After(*bAt)
}

func PlacesNeedingNewOptions(selections []Selection) int {
	count := 0
	for _, progress := range selectionProgressByPlace(selections) {
		if progress.needsNewOptions() {
			count++
		}
	}
	return count
}
