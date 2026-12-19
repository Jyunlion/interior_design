package httpapi

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestCrewLinkShowsArrivalAndDrawingsAndTakesConfirmation(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	client := tc.anonymous()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "林宅", "address": "台中市西區民生路 1 號", "clientName": "林小姐"}, http.StatusCreated, &c)
	drawing := tc.uploadDocument(c.ID, map[string]string{"title": "水電配置圖", "category": "drawing", "clientVisible": "false"}, "application/pdf", "%PDF-1 v1", http.StatusCreated)
	drawingV2 := tc.uploadDocument(c.ID, map[string]string{"groupId": fmt.Sprint(drawing.GroupID)}, "application/pdf", "%PDF-1 v2", http.StatusCreated)
	contract := tc.uploadDocument(c.ID, map[string]string{"title": "工程合約", "category": "contract"}, "application/pdf", "%PDF-1 contract", http.StatusCreated)

	var assignment store.CrewAssignment
	input := map[string]any{"trade": "水電", "crewName": "阿明", "crewPhone": "0912000000", "startsOn": "2026-12-14", "endsOn": "2026-12-16", "note": "先拉總開關"}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", c.ID), input, http.StatusCreated, &assignment)
	client.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/link", assignment.ID), nil, http.StatusUnauthorized, nil)
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/link", assignment.ID), nil, http.StatusOK, &link)
	var again shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/link", assignment.ID), nil, http.StatusOK, &again)
	if again.Token != link.Token {
		t.Fatalf("link should be reused: %s vs %s", link.Token, again.Token)
	}

	var view shareView
	client.do(http.MethodGet, "/api/share/"+link.Token, nil, http.StatusOK, &view)
	if view.Kind != store.ShareCrew || view.Crew == nil || view.Case.ClientName != "" || view.Case.Address != "台中市西區民生路 1 號" {
		t.Fatalf("crew view: %+v %+v", view.Case, view.Crew)
	}
	if view.Crew.Trade != "水電" || view.Crew.StartsOn != "2026-12-14" || view.Crew.EndsOn != "2026-12-16" || view.Crew.Note != "先拉總開關" || view.Crew.ConfirmedAt != nil {
		t.Fatalf("crew assignment: %+v", view.Crew)
	}
	if len(view.Crew.Drawings) != 1 || view.Crew.Drawings[0].ID != drawingV2.ID {
		t.Fatalf("drawings: %+v", view.Crew.Drawings)
	}
	if _, body := client.fetch(fmt.Sprintf("/api/share/%s/documents/%d", link.Token, drawingV2.ID)); string(body) != "%PDF-1 v2" {
		t.Fatalf("drawing body: %q", body)
	}
	client.do(http.MethodGet, fmt.Sprintf("/api/share/%s/documents/%d", link.Token, drawing.ID), nil, http.StatusNotFound, nil)
	client.do(http.MethodGet, fmt.Sprintf("/api/share/%s/documents/%d", link.Token, contract.ID), nil, http.StatusNotFound, nil)
	client.do(http.MethodPost, "/api/share/"+link.Token+"/reject", map[string]string{"name": "阿明"}, http.StatusBadRequest, nil)

	client.do(http.MethodPost, "/api/share/"+link.Token+"/confirm", map[string]string{"name": " "}, http.StatusBadRequest, nil)
	client.do(http.MethodPost, "/api/share/"+link.Token+"/confirm", map[string]string{"name": "阿明"}, http.StatusOK, &view)
	if view.Crew.ConfirmedBy != "阿明" || view.Crew.ConfirmedAt == nil {
		t.Fatalf("confirmed: %+v", view.Crew)
	}

	var schedule []store.CrewAssignment
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/schedule", c.ID), nil, http.StatusOK, &schedule)
	if len(schedule) != 1 || schedule[0].ConfirmedBy != "阿明" || schedule[0].ConfirmedAt == nil {
		t.Fatalf("schedule after confirm: %+v", schedule)
	}

	input["note"] = "先拉總開關，冷氣管路一起"
	tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d", assignment.ID), input, http.StatusOK, &assignment)
	if assignment.ConfirmedAt == nil {
		t.Fatalf("note change should keep confirmation: %+v", assignment)
	}
	input["startsOn"] = "2026-12-15"
	tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d", assignment.ID), input, http.StatusOK, &assignment)
	if assignment.ConfirmedAt != nil || assignment.ConfirmedBy != "" {
		t.Fatalf("date change should clear confirmation: %+v", assignment)
	}

	var opens []store.LinkOpen
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/link-opens", c.ID), nil, http.StatusOK, &opens)
	if len(opens) != 1 || opens[0].Kind != store.ShareCrew || opens[0].TargetID != assignment.ID {
		t.Fatalf("opens: %+v", opens)
	}

	tc.do(http.MethodDelete, fmt.Sprintf("/api/schedule/%d", assignment.ID), nil, http.StatusNoContent, nil)
	client.do(http.MethodGet, "/api/share/"+link.Token, nil, http.StatusNotFound, nil)
}
