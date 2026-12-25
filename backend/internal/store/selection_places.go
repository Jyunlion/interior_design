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
	kept      *Selection
}

func (s Selection) place() selectionPlace {
	return selectionPlace{location: s.Location, item: s.Item}
}

func (s Selection) keptOriginal() bool {
	return s.Status == SelectionDeclined && s.RejectedAt != nil
}

func (p selectionProgress) needsNewOptions() bool {
	return !p.hasDraft && p.rejected != nil && (p.confirmed == nil || answeredAfter(p.rejected, p.confirmed, p.rejected.RejectedAt, p.confirmed.ConfirmedAt))
}

func (p selectionProgress) changing() bool {
	return p.hasDraft && p.confirmed != nil && (p.rejected == nil || answeredAfter(p.confirmed, p.rejected, p.confirmed.ConfirmedAt, p.rejected.RejectedAt))
}

func (p selectionProgress) undecided() bool {
	return p.hasDraft && !p.changing() || p.needsNewOptions()
}

func (p selectionProgress) keptOriginal() bool {
	return p.kept != nil && p.confirmed != nil && answeredAfter(p.kept, p.confirmed, p.kept.RejectedAt, p.confirmed.ConfirmedAt)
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
		case SelectionDeclined:
			if selection.keptOriginal() && (progress.kept == nil || answeredAfter(selection, progress.kept, selection.RejectedAt, progress.kept.RejectedAt)) {
				progress.kept = selection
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
