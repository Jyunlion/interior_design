package httpapi

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestChangingACrewPhoneReachesTheirOpenVisits(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	home := tc.newCase("王宅")
	office := tc.newCase("林辦公室")
	assign := func(caseID int64, name, phone, day string) store.CrewAssignment {
		var visit store.CrewAssignment
		tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", caseID),
			store.CrewAssignmentInput{Trade: "水電", CrewName: name, CrewPhone: phone, StartsOn: day, EndsOn: day}, http.StatusCreated, &visit)
		return visit
	}
	var ming store.CrewContact
	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "阿明", Phone: "0912-345-678"}, http.StatusCreated, &ming)
	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "小陳", Phone: "0912-345-678"}, http.StatusCreated, nil)

	visits := map[string]struct {
		visit store.CrewAssignment
		want  string
	}{
		"same number":                     {assign(home, "阿明", "0912-345-678", "2026-12-21"), "0988-111-222"},
		"same number written differently": {assign(office, "阿明", "0912 345 678", "2026-12-22"), "0988-111-222"},
		"known only by the number":        {assign(home, "明哥", "0912345678", "2026-12-23"), "0988-111-222"},
		"no number yet":                   {assign(home, "阿明", "", "2026-12-24"), ""},
		"a number for this visit only":    {assign(home, "阿明", "02-2345-6789", "2026-12-25"), "02-2345-6789"},
		"another crew sharing the number": {assign(home, "小陳", "0912-345-678", "2026-12-28"), "0912-345-678"},
		"accepted before the change":      {assign(home, "阿明", "0912-345-678", "2026-12-01"), "0912-345-678"},
	}
	finished := visits["accepted before the change"].visit
	tc.anonymous().do(http.MethodPost, "/api/share/"+tc.assignmentLink(finished.ID)+"/done", map[string]any{"name": "阿明"}, http.StatusOK, nil)
	tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d/done-confirmed", finished.ID), store.CrewDoneConfirmInput{Confirmed: true}, http.StatusOK, nil)

	tc.do(http.MethodPut, fmt.Sprintf("/api/crew-contacts/%d", ming.ID), store.CrewContactInput{Name: "明師傅", Phone: "0988-111-222"}, http.StatusOK, nil)

	phones := map[int64]string{}
	for _, caseID := range []int64{home, office} {
		var listed []store.CrewAssignment
		tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/schedule", caseID), nil, http.StatusOK, &listed)
		for _, visit := range listed {
			phones[visit.ID] = visit.CrewPhone
		}
	}
	for name, expected := range visits {
		if phones[expected.visit.ID] != expected.want {
			t.Errorf("%s: phone = %q, want %q", name, phones[expected.visit.ID], expected.want)
		}
	}

	tc.do(http.MethodPut, fmt.Sprintf("/api/crew-contacts/%d", ming.ID), store.CrewContactInput{Name: "明師傅"}, http.StatusOK, nil)
	var listed []store.CrewAssignment
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/schedule", office), nil, http.StatusOK, &listed)
	if len(listed) != 1 || listed[0].CrewPhone != "0988-111-222" {
		t.Errorf("clearing the directory number should keep the visit's number: %+v", listed)
	}
}
