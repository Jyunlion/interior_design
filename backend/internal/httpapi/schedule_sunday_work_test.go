package httpapi

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestScheduleSundayWorkIsSavedAndShownOnCrewLink(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")

	var plain store.CrewAssignment
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", caseID), map[string]any{"trade": "泥作", "startsOn": "2026-12-21", "endsOn": "2026-12-29"}, http.StatusCreated, &plain)
	if plain.SundayWork {
		t.Fatalf("sunday work should default to off: %+v", plain)
	}

	var assignment store.CrewAssignment
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", caseID), store.CrewAssignmentInput{
		Trade: "水電", CrewName: "阿明", StartsOn: "2026-12-21", EndsOn: "2026-12-29", SundayWork: true,
	}, http.StatusCreated, &assignment)
	if !assignment.SundayWork {
		t.Fatalf("created assignment should keep sunday work: %+v", assignment)
	}
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/link", assignment.ID), nil, http.StatusOK, &link)
	var view shareView
	tc.anonymous().do(http.MethodGet, "/api/share/"+link.Token, nil, http.StatusOK, &view)
	if view.Crew == nil || !view.Crew.SundayWork {
		t.Fatalf("crew link should show sunday work: %+v", view.Crew)
	}

	input := assignment.CrewAssignmentInput
	input.SundayWork = false
	tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d", assignment.ID), input, http.StatusOK, nil)
	var schedule []store.CrewAssignment
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/schedule", caseID), nil, http.StatusOK, &schedule)
	for _, saved := range schedule {
		if saved.SundayWork {
			t.Fatalf("sunday work should be turned off: %+v", saved)
		}
	}
}
