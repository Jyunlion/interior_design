package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestCrewRequestsMaterialAndDesignerHandlesIt(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	crew := tc.anonymous()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "林宅", "clientName": "林小姐"}, http.StatusCreated, &c)
	var assignment store.CrewAssignment
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", c.ID), map[string]any{"trade": "水電", "crewName": "阿明", "startsOn": "2026-12-14", "endsOn": "2026-12-16"}, http.StatusCreated, &assignment)
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/link", assignment.ID), nil, http.StatusOK, &link)
	other := tc.crewLink(c.ID, "木作")

	today := tc.clock.In(domain.Taipei).Format(time.DateOnly)
	yesterday := tc.clock.In(domain.Taipei).AddDate(0, 0, -1).Format(time.DateOnly)
	path := "/api/share/" + link.Token + "/crew-requests"
	crew.do(http.MethodPost, path, map[string]any{"name": "阿明", "item": " "}, http.StatusBadRequest, nil)
	crew.do(http.MethodPost, path, map[string]any{"name": " ", "item": "PVC 管"}, http.StatusBadRequest, nil)
	crew.do(http.MethodPost, path, map[string]any{"name": "阿明", "item": strings.Repeat("管", 101)}, http.StatusBadRequest, nil)
	crew.do(http.MethodPost, path, map[string]any{"name": "阿明", "item": "PVC 管", "quantity": strings.Repeat("1", 31)}, http.StatusBadRequest, nil)
	crew.do(http.MethodPost, path, map[string]any{"name": "阿明", "item": "PVC 管", "neededOn": yesterday}, http.StatusBadRequest, nil)
	crew.do(http.MethodPost, path, map[string]any{"name": "阿明", "item": "PVC 管", "neededOn": "12/20"}, http.StatusBadRequest, nil)
	crew.do(http.MethodPost, path, map[string]any{"name": "阿明", "item": "PVC 管", "cost": 100}, http.StatusBadRequest, nil)

	photo := uploadedPhotoID(crew, "/api/share/"+link.Token+"/crew-request-photos")
	otherPhoto := uploadedPhotoID(crew, "/api/share/"+other+"/crew-request-photos")
	designerPhoto := tc.uploadPhoto(c.ID)
	crew.do(http.MethodGet, fmt.Sprintf("/api/share/%s/photos/%d", link.Token, photo), nil, http.StatusOK, nil)
	crew.do(http.MethodGet, fmt.Sprintf("/api/share/%s/photos/%d", other, photo), nil, http.StatusNotFound, nil)
	crew.do(http.MethodPost, path, map[string]any{"name": "阿明", "item": "PVC 管", "photoIds": []int64{otherPhoto}}, http.StatusBadRequest, nil)
	crew.do(http.MethodPost, path, map[string]any{"name": "阿明", "item": "PVC 管", "photoIds": []int64{designerPhoto.ID}}, http.StatusBadRequest, nil)
	crew.do(http.MethodPost, path, map[string]any{"name": "阿明", "item": "PVC 管", "photoIds": []int64{photo, otherPhoto}}, http.StatusBadRequest, nil)

	var view shareView
	crew.do(http.MethodPost, path, map[string]any{"name": "阿明", "item": "材料不夠：PVC 管 4 分", "quantity": "20 支", "neededOn": today, "photoIds": []int64{photo}}, http.StatusCreated, &view)
	crew.do(http.MethodPost, path, map[string]any{"name": "阿明", "item": "PVC 管", "photoIds": []int64{photo}}, http.StatusBadRequest, nil)
	crew.do(http.MethodPost, path, map[string]any{"name": "阿明", "item": "需要先清場"}, http.StatusCreated, &view)
	if len(view.Crew.Requests) != 2 || view.Crew.Requests[1].Item != "材料不夠：PVC 管 4 分" || view.Crew.Requests[1].Quantity != "20 支" ||
		view.Crew.Requests[1].NeededOn != today || len(view.Crew.Requests[1].PhotoIDs) != 1 || view.Crew.Requests[0].Status != store.CrewRequestOpen {
		t.Fatalf("crew requests on link: %+v", view.Crew.Requests)
	}
	var otherView shareView
	crew.do(http.MethodGet, "/api/share/"+other, nil, http.StatusOK, &otherView)
	if len(otherView.Crew.Requests) != 0 {
		t.Fatalf("other crew sees requests: %+v", otherView.Crew.Requests)
	}

	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", c.ID), nil, http.StatusOK, &progress)
	_, body := crew.fetch("/api/share/" + progress.Token)
	if raw := string(body); strings.Contains(raw, "PVC") || strings.Contains(raw, "清場") || strings.Contains(raw, "openCrewRequests") {
		t.Fatalf("client link shows crew requests: %s", body)
	}
	crew.do(http.MethodGet, fmt.Sprintf("/api/share/%s/photos/%d", progress.Token, photo), nil, http.StatusNotFound, nil)
	crew.do(http.MethodPost, "/api/share/"+progress.Token+"/crew-requests", map[string]any{"name": "王太太", "item": "PVC 管"}, http.StatusBadRequest, nil)

	var summary store.CaseWithSummary
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", c.ID), nil, http.StatusOK, &summary)
	if summary.Summary.OpenCrewRequests != 2 {
		t.Fatalf("open crew requests = %d", summary.Summary.OpenCrewRequests)
	}
	var activity []store.Activity
	tc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activity)
	found := false
	for _, entry := range activity {
		found = found || (entry.Kind == store.ActivityCrewRequest && entry.Title == "水電：材料不夠：PVC 管 4 分 20 支" && entry.By == "阿明" && strings.HasSuffix(entry.Detail, "前要"))
	}
	if !found {
		t.Fatalf("activity: %+v", activity)
	}

	crew.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/crew-requests", c.ID), nil, http.StatusUnauthorized, nil)
	var requests []store.CrewRequest
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/crew-requests", c.ID), nil, http.StatusOK, &requests)
	if len(requests) != 2 || requests[1].Trade != "水電" || requests[1].CrewName != "阿明" || requests[1].Requester != "阿明" || requests[1].PhotoIDs[0] != photo {
		t.Fatalf("designer requests: %+v", requests)
	}
	pipe := requests[1]
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-requests/%d/reopen", pipe.ID), nil, http.StatusConflict, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-requests/%d/handle", pipe.ID), map[string]string{"reply": strings.Repeat("長", 201)}, http.StatusBadRequest, nil)
	var handled store.CrewRequest
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-requests/%d/handle", pipe.ID), map[string]string{"reply": "明天早上送到工地"}, http.StatusOK, &handled)
	if handled.Status != store.CrewRequestHandled || handled.Reply != "明天早上送到工地" || handled.HandledAt == nil {
		t.Fatalf("handled: %+v", handled)
	}
	if handled.LineSentAt != nil {
		t.Fatalf("handled request already marked as sent: %+v", handled)
	}
	*tc.clock = tc.clock.Add(time.Minute)
	var sent store.CrewRequest
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-requests/%d/line-sent", pipe.ID), nil, http.StatusOK, &sent)
	if sent.LineSentAt == nil || !sent.LineSentAt.Equal(*tc.clock) || sent.Status != store.CrewRequestHandled {
		t.Fatalf("line sent: %+v", sent)
	}
	crew.do(http.MethodPost, fmt.Sprintf("/api/crew-requests/%d/line-sent", pipe.ID), nil, http.StatusUnauthorized, nil)
	tc.do(http.MethodPost, "/api/crew-requests/999999/line-sent", nil, http.StatusNotFound, nil)
	if _, body := crew.fetch("/api/share/" + link.Token); strings.Contains(string(body), "lineSentAt") {
		t.Fatalf("crew link shows LINE send time: %s", body)
	}
	if exported := tc.rawGet(fmt.Sprintf("/api/cases/%d/export", c.ID)); !strings.Contains(exported, `"lineSentAt":"`) {
		t.Fatal("case export lacks the LINE send time")
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-requests/%d/handle", pipe.ID), map[string]string{}, http.StatusConflict, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-requests/%d/handle", requests[0].ID), map[string]string{}, http.StatusOK, nil)
	tc.do(http.MethodPost, "/api/crew-requests/999999/handle", map[string]string{}, http.StatusNotFound, nil)

	crew.do(http.MethodGet, "/api/share/"+link.Token, nil, http.StatusOK, &view)
	if view.Crew.Requests[1].Status != store.CrewRequestHandled || view.Crew.Requests[1].Reply != "明天早上送到工地" {
		t.Fatalf("crew sees reply: %+v", view.Crew.Requests)
	}
	var after store.CaseWithSummary
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", c.ID), nil, http.StatusOK, &after)
	if after.Summary.OpenCrewRequests != 0 {
		t.Fatalf("open crew requests after handling = %d", after.Summary.OpenCrewRequests)
	}
	tc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activity)
	for _, entry := range activity {
		if entry.Kind == store.ActivityCrewRequest {
			t.Fatalf("handled request still in activity: %+v", entry)
		}
	}

	var reopened store.CrewRequest
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-requests/%d/reopen", pipe.ID), nil, http.StatusOK, &reopened)
	if reopened.Status != store.CrewRequestOpen || reopened.Reply != "" || reopened.HandledAt != nil || reopened.LineSentAt != nil {
		t.Fatalf("reopened: %+v", reopened)
	}

	var backup fullExport
	tc.do(http.MethodGet, "/api/export", nil, http.StatusOK, &backup)
	if len(backup.Cases[0].CrewRequests) != 2 {
		t.Fatalf("exported crew requests: %+v", backup.Cases[0].CrewRequests)
	}
	tc.do(http.MethodDelete, fmt.Sprintf("/api/schedule/%d", assignment.ID), nil, http.StatusNoContent, nil)
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/crew-requests", c.ID), nil, http.StatusOK, &requests)
	if len(requests) != 0 {
		t.Fatalf("requests outlive their assignment: %+v", requests)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", c.ID), nil, http.StatusOK, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/cases/%d", c.ID), nil, http.StatusNoContent, nil)
}

func TestCrewRequestPhotoUploadsAreLimited(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	crew := tc.anonymous()
	caseID := tc.newCase("限制測試")
	token := tc.crewLink(caseID, "泥作")
	for range 5 {
		uploadedPhotoID(crew, "/api/share/"+token+"/crew-request-photos")
	}
	crew.uploadPhotoTo("/api/share/"+token+"/crew-request-photos", http.StatusConflict, nil)
}
