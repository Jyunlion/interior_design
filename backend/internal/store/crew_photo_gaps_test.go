package store

import (
	"slices"
	"testing"
)

func TestPhotoGapsWarnTheTradeThatCoversTheWork(t *testing.T) {
	const today = "2026-12-22"
	waterproof := photosWaiting{AssignmentID: 1, Trade: "防水工程", StartsOn: "2026-12-20", EndsOn: "2026-12-23", Names: []string{"防水層與轉角"}}
	done, ended := waterproof, waterproof
	done.Done = true
	ended.EndsOn = today
	later := waterproof
	later.StartsOn, later.EndsOn = "2026-12-28", "2026-12-29"
	tiler := func(startsOn string) upcomingWorkCrew {
		return upcomingWorkCrew{ID: 2, Trade: "泥作", StartsOn: crewEntryDay(startsOn)}
	}
	painter := tiler("2026-12-26")
	painter.Trade = "油漆"
	for name, tc := range map[string]struct {
		crew    upcomingWorkCrew
		waiting photosWaiting
		warns   bool
	}{
		"waterproofer is still working and tiles are days away": {tiler("2026-12-26"), waterproof, false},
		"tiles start tomorrow":                      {tiler("2026-12-23"), waterproof, true},
		"waterproofer reported done":                {tiler("2026-12-26"), done, true},
		"waterproofer should be finished today":     {tiler("2026-12-26"), ended, true},
		"paint does not cover waterproofing":        {painter, done, false},
		"waterproofing comes after the tiles":       {tiler("2026-12-26"), later, false},
		"a crew is not warned about its own photos": {upcomingWorkCrew{ID: 1, Trade: "泥作", StartsOn: "2026-12-26"}, done, false},
	} {
		t.Run(name, func(t *testing.T) {
			gaps := photoGaps(tc.crew, []photosWaiting{tc.waiting}, today)
			if (len(gaps) == 1) != tc.warns {
				t.Fatalf("gaps = %+v, want a warning: %v", gaps, tc.warns)
			}
			if tc.warns && (gaps[0].Kind != GapPhotos || gaps[0].ID != 1 || !slices.Equal(gaps[0].Names, waterproof.Names)) {
				t.Fatalf("gap = %+v", gaps[0])
			}
		})
	}
}
