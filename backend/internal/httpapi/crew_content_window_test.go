package httpapi

import (
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestHomeRemindsOnlyAboutCrewsWhoComeSoonOrJustLeft(t *testing.T) {
	t.Parallel()
	f := newCrewContentFixture(t)
	f.open()
	f.save(func(input *store.CrewAssignmentInput) { input.SundayWork, input.Note = true, "先配主臥" })
	for _, visit := range []struct {
		name       string
		start, end int
		reminds    bool
	}{
		{"comes in 7 days", 7, 9, true},
		{"comes in 8 days", 8, 9, false},
		{"left 14 days ago", -16, -14, true},
		{"left 15 days ago", -17, -15, false},
		{"started long ago and still working", -40, 3, true},
	} {
		f.save(func(input *store.CrewAssignmentInput) {
			input.StartsOn, input.EndsOn = f.tc.clock.AddDate(0, 0, visit.start).Format(time.DateOnly), f.tc.clock.AddDate(0, 0, visit.end).Format(time.DateOnly)
		})
		if reminds := f.reminded() != nil; reminds != visit.reminds {
			t.Errorf("%s: reminds = %v, want %v", visit.name, reminds, visit.reminds)
		}
	}
	f.crew.do(http.MethodPost, "/api/share/"+f.caseLink+"/done", map[string]any{"name": "阿明"}, http.StatusOK, nil)
	f.tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/rework", f.id), store.CrewReworkInput{Note: "插座歪了"}, http.StatusOK, nil)
	f.save(func(input *store.CrewAssignmentInput) {
		input.StartsOn, input.EndsOn = f.tc.clock.AddDate(0, 0, -40).Format(time.DateOnly), f.tc.clock.AddDate(0, 0, -30).Format(time.DateOnly)
		input.Note = "補做時先斷電"
	})
	if f.reminded() == nil {
		t.Error("a crew asked to redo old work is not reminded")
	}
}
