package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type handoffCase struct {
	caseID    int64
	plumbing  int64
	carpentry int64
	painting  int64
	tiling    int64
	links     map[int64]string
}

func (tc *testClient) handoffCase(name string) handoffCase {
	tc.t.Helper()
	c := handoffCase{caseID: tc.newCase(name), links: map[int64]string{}}
	c.tiling = tc.assign(c.caseID, store.CrewAssignmentInput{Trade: "泥作", CrewName: "阿土", StartsOn: "2026-12-10", EndsOn: "2026-12-14"})
	c.plumbing = tc.assign(c.caseID, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿水", CrewPhone: "0911222333", StartsOn: "2026-12-15", EndsOn: "2026-12-20"})
	c.carpentry = tc.assign(c.caseID, store.CrewAssignmentInput{Trade: "木作", CrewName: "阿木", StartsOn: "2026-12-18", EndsOn: "2026-12-28"})
	c.painting = tc.assign(c.caseID, store.CrewAssignmentInput{Trade: "油漆", CrewName: "阿漆", StartsOn: "2027-01-05", EndsOn: "2027-01-08"})
	for _, id := range []int64{c.tiling, c.plumbing, c.carpentry, c.painting} {
		c.links[id] = tc.assignmentLink(id)
	}
	return c
}

func (tc *testClient) crewView(token string) shareView {
	tc.t.Helper()
	var view shareView
	tc.do(http.MethodGet, "/api/share/"+token, nil, http.StatusOK, &view)
	return view
}

func (tc *testClient) shareStatus(path string) int {
	tc.t.Helper()
	status, _ := tc.shareGet(path)
	return status
}

func TestCrewHandoffNoteReachesLaterCrewsOnTheSameCaseOnly(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	client := tc.anonymous()
	c := tc.handoffCase("交接宅")
	other := tc.handoffCase("別案")
	plumbingLink := c.links[c.plumbing]

	done := uploadedPhotoID(client, "/api/share/"+plumbingLink+"/crew-photos")
	pipes := uploadedPhotoID(client, "/api/share/"+plumbingLink+"/crew-photos")
	note := "浴室牆面離地 30 公分有冷熱水管，鑽孔避開"
	var view shareView
	client.do(http.MethodPost, "/api/share/"+plumbingLink+"/done", map[string]any{
		"name": "阿水", "photoIds": []int64{done}, "handoffNote": "  " + note + " ", "handoffPhotoIds": []int64{pipes},
	}, http.StatusOK, &view)
	if view.Crew.Handoff == nil || view.Crew.Handoff.Note != note || len(view.Crew.Handoff.PhotoIDs) != 1 || len(view.Crew.PhotoIDs) != 1 || view.Crew.PhotoIDs[0] != done {
		t.Fatalf("own handoff after done: %+v photos %v", view.Crew.Handoff, view.Crew.PhotoIDs)
	}
	if status := client.shareStatus(fmt.Sprintf("/api/share/%s/photos/%d", plumbingLink, pipes)); status != http.StatusOK {
		t.Fatalf("crew sees own handoff photo: %d", status)
	}

	for _, later := range []int64{c.carpentry, c.painting} {
		handoffs := client.crewView(c.links[later]).Crew.Handoffs
		if len(handoffs) != 1 || handoffs[0].Trade != "水電" || handoffs[0].CrewName != "阿水" || handoffs[0].Note != note || handoffs[0].DoneOn == "" {
			t.Fatalf("assignment %d handoffs: %+v", later, handoffs)
		}
		if status := client.shareStatus(fmt.Sprintf("/api/share/%s/photos/%d", c.links[later], pipes)); status != http.StatusOK {
			t.Fatalf("later crew handoff photo: %d", status)
		}
		if status := client.shareStatus(fmt.Sprintf("/api/share/%s/photos/%d", c.links[later], done)); status != http.StatusNotFound {
			t.Fatalf("later crew must not see completion photos: %d", status)
		}
	}
	if handoffs := client.crewView(c.links[c.tiling]).Crew.Handoffs; len(handoffs) != 0 {
		t.Fatalf("earlier crew sees a later handoff: %+v", handoffs)
	}
	if status := client.shareStatus(fmt.Sprintf("/api/share/%s/photos/%d", c.links[c.tiling], pipes)); status != http.StatusNotFound {
		t.Fatalf("earlier crew handoff photo: %d", status)
	}
	for _, id := range []int64{other.tiling, other.plumbing, other.carpentry, other.painting} {
		status, body := client.shareGet("/api/share/" + other.links[id])
		if status != http.StatusOK || strings.Contains(body, note) || strings.Contains(body, "0911222333") {
			t.Fatalf("other case link %d leaks the handoff: %s", id, body)
		}
		if status := client.shareStatus(fmt.Sprintf("/api/share/%s/photos/%d", other.links[id], pipes)); status != http.StatusNotFound {
			t.Fatalf("other case handoff photo: %d", status)
		}
	}
	_, carpentryBody := client.shareGet("/api/share/" + c.links[c.carpentry])
	if strings.Contains(carpentryBody, "0911222333") {
		t.Fatal("handoff card exposes the crew phone")
	}
}

func TestCrewHandoffsListNearestFirst(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	client := tc.anonymous()
	c := tc.handoffCase("順序宅")
	client.do(http.MethodPost, "/api/share/"+c.links[c.tiling]+"/done", map[string]any{"name": "阿土", "handoffNote": "地面洩水往排水孔"}, http.StatusOK, nil)
	client.do(http.MethodPost, "/api/share/"+c.links[c.plumbing]+"/done", map[string]any{"name": "阿水", "handoffNote": "冷熱水管走天花"}, http.StatusOK, nil)
	client.do(http.MethodPost, "/api/share/"+c.links[c.carpentry]+"/done", map[string]any{"name": "阿木"}, http.StatusOK, nil)

	handoffs := client.crewView(c.links[c.painting]).Crew.Handoffs
	if len(handoffs) != 2 || handoffs[0].Trade != "水電" || handoffs[1].Trade != "泥作" {
		t.Fatalf("painting handoffs: %+v", handoffs)
	}
	if handoffs := client.crewView(c.links[c.carpentry]).Crew.Handoffs; len(handoffs) != 2 {
		t.Fatalf("carpentry overlaps plumbing and starts later, so it sees both: %+v", handoffs)
	}
	if handoffs := client.crewView(c.links[c.plumbing]).Crew.Handoffs; len(handoffs) != 1 || handoffs[0].Trade != "泥作" {
		t.Fatalf("plumbing handoffs: %+v", handoffs)
	}
}

func TestDesignerHidesAWrongHandoff(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	client := tc.anonymous()
	c := tc.handoffCase("隱藏宅")
	pipes := uploadedPhotoID(client, "/api/share/"+c.links[c.plumbing]+"/crew-photos")
	client.do(http.MethodPost, "/api/share/"+c.links[c.plumbing]+"/done", map[string]any{"name": "阿水", "handoffNote": "寫錯的位置", "handoffPhotoIds": []int64{pipes}}, http.StatusOK, nil)

	entry := tc.caseScheduleEntry(c.caseID, c.plumbing)
	if entry.Handoff == nil || entry.Handoff.Note != "寫錯的位置" || len(entry.Handoff.PhotoIDs) != 1 || entry.Handoff.HiddenAt != nil {
		t.Fatalf("designer schedule handoff: %+v", entry.Handoff)
	}
	var hidden store.CrewAssignment
	tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d/handoff-hidden", c.plumbing), store.CrewHandoffHiddenInput{Hidden: true}, http.StatusOK, &hidden)
	if hidden.Handoff == nil || hidden.Handoff.HiddenAt == nil {
		t.Fatalf("hidden handoff: %+v", hidden.Handoff)
	}
	if handoffs := client.crewView(c.links[c.carpentry]).Crew.Handoffs; len(handoffs) != 0 {
		t.Fatalf("hidden handoff still shown: %+v", handoffs)
	}
	if status := client.shareStatus(fmt.Sprintf("/api/share/%s/photos/%d", c.links[c.carpentry], pipes)); status != http.StatusNotFound {
		t.Fatalf("hidden handoff photo: %d", status)
	}
	tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d/handoff-hidden", c.plumbing), store.CrewHandoffHiddenInput{Hidden: false}, http.StatusOK, nil)
	if handoffs := client.crewView(c.links[c.carpentry]).Crew.Handoffs; len(handoffs) != 1 {
		t.Fatalf("shown again: %+v", handoffs)
	}
	client.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d/handoff-hidden", c.plumbing), store.CrewHandoffHiddenInput{Hidden: true}, http.StatusUnauthorized, nil)
	tc.do(http.MethodPut, "/api/schedule/999999/handoff-hidden", store.CrewHandoffHiddenInput{Hidden: true}, http.StatusNotFound, nil)
}

func TestCrewHandoffWritesStayInTheirOwnAssignment(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	client := tc.anonymous()
	c := tc.handoffCase("檢查宅")
	other := tc.handoffCase("別案檢查")
	own := c.links[c.plumbing]
	donePath := "/api/share/" + own + "/done"
	foreign := uploadedPhotoID(client, "/api/share/"+c.links[c.carpentry]+"/crew-photos")
	otherCase := uploadedPhotoID(client, "/api/share/"+other.links[other.plumbing]+"/crew-photos")
	designer := tc.uploadPhoto(c.caseID)
	for _, photoID := range []int64{foreign, otherCase, designer.ID} {
		client.do(http.MethodPost, donePath, map[string]any{"name": "阿水", "handoffPhotoIds": []int64{photoID}}, http.StatusBadRequest, nil)
	}
	mine := []int64{}
	for range store.MaxCrewHandoffPhotos + 1 {
		mine = append(mine, uploadedPhotoID(client, "/api/share/"+own+"/crew-photos"))
	}
	client.do(http.MethodPost, donePath, map[string]any{"name": "阿水", "handoffPhotoIds": mine}, http.StatusBadRequest, nil)
	client.do(http.MethodPost, donePath, map[string]any{"name": "阿水", "photoIds": mine[:1], "handoffPhotoIds": mine[:1]}, http.StatusBadRequest, nil)
	client.do(http.MethodPost, donePath, map[string]any{"name": "阿水", "handoffNote": strings.Repeat("管", 501)}, http.StatusBadRequest, nil)
	client.do(http.MethodPost, "/api/share/"+tc.progressLink(c.caseID)+"/done", map[string]any{"name": "阿水", "handoffNote": "不該寫入"}, http.StatusBadRequest, nil)
	if entry := tc.caseScheduleEntry(c.caseID, c.plumbing); entry.DoneAt != nil || entry.Handoff != nil {
		t.Fatalf("rejected reports changed the assignment: %+v", entry.Handoff)
	}
	if entry := tc.caseScheduleEntry(c.caseID, c.carpentry); len(entry.PhotoIDs) != 1 || entry.Handoff != nil {
		t.Fatalf("another crew's upload moved: %+v %+v", entry.PhotoIDs, entry.Handoff)
	}

	client.do(http.MethodPost, donePath, map[string]any{"name": "阿水", "handoffNote": strings.Repeat("管", 500), "photoIds": mine[2:3], "handoffPhotoIds": mine[:2]}, http.StatusOK, nil)
	var view shareView
	client.do(http.MethodPost, donePath, map[string]any{"name": "阿水", "handoffNote": "改過的說明", "handoffPhotoIds": mine[1:3]}, http.StatusOK, &view)
	if view.Crew.Handoff == nil || view.Crew.Handoff.Note != "改過的說明" || fmt.Sprint(view.Crew.Handoff.PhotoIDs) != fmt.Sprint(mine[1:3]) {
		t.Fatalf("re-report replaces the handoff: %+v", view.Crew.Handoff)
	}
	if status := client.shareStatus(fmt.Sprintf("/api/share/%s/photos/%d", c.links[c.carpentry], mine[0])); status != http.StatusNotFound {
		t.Fatalf("dropped handoff photo still shown: %d", status)
	}
}

func (tc *testClient) progressLink(caseID int64) string {
	tc.t.Helper()
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &link)
	return link.Token
}

func TestCrewHandoffUploadsStayOutOfCompletionPhotos(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	client := tc.anonymous()
	c := tc.handoffCase("照片宅")
	own := c.links[c.plumbing]
	done := uploadedPhotoID(client, "/api/share/"+own+"/crew-photos")
	pipes := uploadedPhotoID(client, "/api/share/"+own+"/crew-photos?for=handoff")

	before := client.crewView(own).Crew
	if fmt.Sprint(before.PhotoIDs) != fmt.Sprint([]int64{done}) || before.Handoff == nil || fmt.Sprint(before.Handoff.PhotoIDs) != fmt.Sprint([]int64{pipes}) {
		t.Fatalf("pending uploads before done: photos %v handoff %+v", before.PhotoIDs, before.Handoff)
	}
	if handoffs := client.crewView(c.links[c.carpentry]).Crew.Handoffs; len(handoffs) != 0 {
		t.Fatalf("unsent handoff reached the next crew: %+v", handoffs)
	}
	if status := client.shareStatus(fmt.Sprintf("/api/share/%s/photos/%d", c.links[c.carpentry], pipes)); status != http.StatusNotFound {
		t.Fatalf("unsent handoff photo visible to the next crew: %d", status)
	}

	report := map[string]any{"name": "阿水", "photoIds": []int64{done}, "handoffNote": "管在牆內", "handoffPhotoIds": []int64{pipes}}
	for range 2 {
		var view shareView
		client.do(http.MethodPost, "/api/share/"+own+"/done", report, http.StatusOK, &view)
		if fmt.Sprint(view.Crew.PhotoIDs) != fmt.Sprint([]int64{done}) || view.Crew.Handoff == nil || fmt.Sprint(view.Crew.Handoff.PhotoIDs) != fmt.Sprint([]int64{pipes}) {
			t.Fatalf("after done: photos %v handoff %+v", view.Crew.PhotoIDs, view.Crew.Handoff)
		}
	}

	swapped := map[string]any{"name": "阿水", "photoIds": []int64{pipes}, "handoffPhotoIds": []int64{done}}
	var view shareView
	client.do(http.MethodPost, "/api/share/"+own+"/done", swapped, http.StatusOK, &view)
	if fmt.Sprint(view.Crew.PhotoIDs) != fmt.Sprint([]int64{pipes}) || view.Crew.Handoff == nil || fmt.Sprint(view.Crew.Handoff.PhotoIDs) != fmt.Sprint([]int64{done}) {
		t.Fatalf("moving photos between the lists: photos %v handoff %+v", view.Crew.PhotoIDs, view.Crew.Handoff)
	}
	client.uploadPhotoTo("/api/share/"+own+"/crew-photos?for=handoff", http.StatusConflict, nil)
}

func TestCrewUploadLimitCountsHandoffUploads(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	client := tc.anonymous()
	c := tc.handoffCase("上限宅")
	path := "/api/share/" + c.links[c.plumbing] + "/crew-photos"
	for range store.MaxCrewPhotos {
		client.uploadPhotoTo(path, http.StatusCreated, nil)
	}
	for range store.MaxCrewHandoffPhotos {
		client.uploadPhotoTo(path+"?for=handoff", http.StatusCreated, nil)
	}
	client.uploadPhotoTo(path+"?for=handoff", http.StatusConflict, nil)
	client.uploadPhotoTo(path, http.StatusConflict, nil)
}
