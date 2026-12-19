package httpapi

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestCrewDirectoryFromPastAssignments(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.anonymous().do(http.MethodGet, "/api/crews", nil, http.StatusUnauthorized, nil)
	tc.login()
	var home, office store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "王宅"}, http.StatusCreated, &home)
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "林辦公室"}, http.StatusCreated, &office)

	var crews []store.Crew
	tc.do(http.MethodGet, "/api/crews", nil, http.StatusOK, &crews)
	if len(crews) != 0 {
		t.Fatalf("empty directory = %+v", crews)
	}

	assign := func(caseID int64, input store.CrewAssignmentInput) {
		tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", caseID), input, http.StatusCreated, nil)
	}
	assign(home.ID, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", CrewPhone: "0912-000-000", StartsOn: "2026-11-01"})
	assign(office.ID, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", CrewPhone: "0912-345-678", StartsOn: "2026-12-11"})
	assign(home.ID, store.CrewAssignmentInput{Trade: "泥作", CrewName: "陳師傅", StartsOn: "2026-12-01"})
	assign(home.ID, store.CrewAssignmentInput{Trade: "油漆", StartsOn: "2026-12-20"})
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", office.ID), nil, http.StatusOK, nil)

	tc.do(http.MethodGet, "/api/crews", nil, http.StatusOK, &crews)
	want := []store.Crew{
		{Name: "阿明", Trade: "水電", Phone: "0912-345-678", LastSeen: "2026-12-11"},
		{Name: "陳師傅", Trade: "泥作", Phone: "", LastSeen: "2026-12-01"},
	}
	if fmt.Sprint(crews) != fmt.Sprint(want) {
		t.Fatalf("crews = %+v, want %+v", crews, want)
	}
}
