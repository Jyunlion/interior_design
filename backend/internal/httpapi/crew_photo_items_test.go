package httpapi

import (
	"archive/zip"
	"bytes"
	"fmt"
	"io"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) assignWithPhotos(caseID int64, input store.CrewAssignmentInput, names ...string) store.CrewAssignment {
	tc.t.Helper()
	input.PhotoList = names
	var assignment store.CrewAssignment
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", caseID), input, http.StatusCreated, &assignment)
	return assignment
}

func (tc *testClient) scheduled(caseID, assignmentID int64) store.CrewAssignment {
	tc.t.Helper()
	var schedule []store.CrewAssignment
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/schedule", caseID), nil, http.StatusOK, &schedule)
	index := slices.IndexFunc(schedule, func(a store.CrewAssignment) bool { return a.ID == assignmentID })
	if index < 0 {
		tc.t.Fatalf("assignment %d is not scheduled", assignmentID)
	}
	return schedule[index]
}

func (tc *testClient) concealedPhotos(caseID int64) []store.ConcealedPhotoGroup {
	tc.t.Helper()
	var groups []store.ConcealedPhotoGroup
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/concealed-photos", caseID), nil, http.StatusOK, &groups)
	return groups
}

func photoItemNames(items []store.CrewPhotoItem) string {
	names := []string{}
	for _, item := range items {
		names = append(names, item.Name)
	}
	return strings.Join(names, "、")
}

func (tc *testClient) photoArchiveNames(caseID int64) []string {
	tc.t.Helper()
	response, err := tc.client.Get(fmt.Sprintf("%s/api/cases/%d/photos.zip", tc.server.URL, caseID))
	if err != nil {
		tc.t.Fatal(err)
	}
	defer func() { _ = response.Body.Close() }()
	body, err := io.ReadAll(response.Body)
	if err != nil {
		tc.t.Fatal(err)
	}
	archive, err := zip.NewReader(bytes.NewReader(body), int64(len(body)))
	if err != nil {
		tc.t.Fatal(err)
	}
	names := []string{}
	for _, file := range archive.File {
		names = append(names, file.Name)
	}
	slices.Sort(names)
	return names
}

func TestPhotoListsDefaultReplaceAndReset(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.anonymous().do(http.MethodGet, "/api/photo-lists", nil, http.StatusUnauthorized, nil)
	tc.login()
	var lists []store.PhotoList
	tc.do(http.MethodGet, "/api/photo-lists", nil, http.StatusOK, &lists)
	if len(lists) != len(store.DefaultPhotoLists) || lists[0].Trade != "水電" {
		t.Fatalf("default lists = %+v", lists)
	}
	tc.do(http.MethodPut, "/api/photo-lists", photoListsRequest{Lists: []store.PhotoListInput{{Trade: " 鋁窗 ", Names: []string{" 窗框  防水 ", "窗框 防水", ""}}}}, http.StatusOK, &lists)
	if len(lists) != 1 || lists[0].Trade != "鋁窗" || len(lists[0].Names) != 1 || lists[0].Names[0] != "窗框 防水" {
		t.Fatalf("saved lists = %+v", lists)
	}
	long := strings.Repeat("長", 31)
	for _, bad := range [][]store.PhotoListInput{
		{{Trade: "", Names: []string{"管線"}}},
		{{Trade: "水電", Names: []string{" "}}},
		{{Trade: "水電", Names: []string{long}}},
		{{Trade: "水電", Names: []string{"管線"}}, {Trade: "水電", Names: []string{"插座"}}},
	} {
		tc.do(http.MethodPut, "/api/photo-lists", photoListsRequest{Lists: bad}, http.StatusBadRequest, nil)
	}
	tc.do(http.MethodDelete, "/api/photo-lists", nil, http.StatusOK, &lists)
	if len(lists) != len(store.DefaultPhotoLists) {
		t.Fatalf("reset lists = %+v", lists)
	}
}

func TestCrewPhotographsConcealedWorkBeforeReportingDone(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	crew := tc.anonymous()
	caseID := tc.newCase("林宅")
	assignment := tc.assignWithPhotos(caseID, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-11-30", EndsOn: "2026-12-02"}, "給水管走向", "試壓表", "弱電箱")
	other := tc.assignWithPhotos(caseID, store.CrewAssignmentInput{Trade: "防水", CrewName: "阿防", StartsOn: "2026-12-03", EndsOn: "2026-12-04"}, "防水層與轉角")
	plain := tc.assign(caseID, store.CrewAssignmentInput{Trade: "油漆", CrewName: "阿漆", StartsOn: "2026-12-10", EndsOn: "2026-12-11"})
	token, otherToken := tc.assignmentLink(assignment.ID), tc.assignmentLink(other.ID)
	if items := crew.shareView(tc.assignmentLink(plain)).Crew.PhotoItems; len(items) != 0 {
		t.Fatalf("a trade without a list shows %+v", items)
	}

	tc.do(http.MethodPut, fmt.Sprintf("/api/photo-items/%d/waived", assignment.PhotoItems[2].ID), store.CrewPhotoItemWaivedInput{Waived: true}, http.StatusOK, nil)
	view := crew.shareView(token)
	if len(view.Crew.PhotoItems) != 2 || view.Crew.PhotoItems[0].Name != "給水管走向" || view.Crew.PhotoItems[1].Name != "試壓表" {
		t.Fatalf("crew list = %+v", view.Crew.PhotoItems)
	}
	itemPath := func(token string, id int64) string {
		return fmt.Sprintf("/api/share/%s/photo-items/%d/photos", token, id)
	}
	pipes, gauge := view.Crew.PhotoItems[0].ID, view.Crew.PhotoItems[1].ID
	photo := uploadedPhotoID(crew, itemPath(token, pipes))
	mistaken := uploadedPhotoID(crew, itemPath(token, pipes))
	crew.uploadPhotoTo(itemPath(token, assignment.PhotoItems[2].ID), http.StatusNotFound, nil)
	crew.uploadPhotoTo(itemPath(otherToken, pipes), http.StatusNotFound, nil)
	crew.do(http.MethodPost, fmt.Sprintf("%s/%d/remove", itemPath(otherToken, other.PhotoItems[0].ID), mistaken), nil, http.StatusNotFound, nil)
	crew.do(http.MethodPost, fmt.Sprintf("%s/%d/remove", itemPath(token, pipes), mistaken), nil, http.StatusNoContent, nil)
	tc.do(http.MethodGet, fmt.Sprintf("/api/photos/%d", mistaken), nil, http.StatusNotFound, nil)
	if status, _ := crew.shareGet(fmt.Sprintf("/api/share/%s/photos/%d", token, photo)); status != http.StatusOK {
		t.Fatalf("own photo status = %d", status)
	}
	if status, _ := crew.shareGet(fmt.Sprintf("/api/share/%s/photos/%d", otherToken, photo)); status != http.StatusNotFound {
		t.Fatalf("other crew photo status = %d", status)
	}

	done := "/api/share/" + token + "/done"
	crew.do(http.MethodPost, done, store.CrewDoneInput{Name: "阿明"}, http.StatusConflict, nil)
	crew.do(http.MethodPost, done, store.CrewDoneInput{Name: "阿明", PhotosMissingReason: strings.Repeat("長", 101)}, http.StatusBadRequest, nil)
	crew.do(http.MethodPost, done, store.CrewDoneInput{Name: "阿明", PhotosMissingReason: "已經封起來了"}, http.StatusOK, nil)
	reported := tc.scheduled(caseID, assignment.ID)
	if reported.DoneAt == nil || reported.PhotosMissingReason != "已經封起來了" || len(reported.PhotoItems) != 3 || len(reported.PhotoItems[0].PhotoIDs) != 1 || !reported.PhotoItems[2].Waived {
		t.Fatalf("designer sees %+v", reported)
	}
	crew.do(http.MethodPost, fmt.Sprintf("%s/%d/remove", itemPath(token, pipes), photo), nil, http.StatusConflict, nil)
	uploadedPhotoID(crew, itemPath(token, gauge))
	crew.do(http.MethodPost, done, store.CrewDoneInput{Name: "阿明", PhotosMissingReason: "改天補"}, http.StatusOK, nil)
	if again := tc.scheduled(caseID, assignment.ID); again.PhotosMissingReason != "" {
		t.Fatalf("nothing is missing any more: %+v", again)
	}
}

func TestDesignerEditsPhotoListAndAddsPhotos(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID, elsewhere := tc.newCase("林宅"), tc.newCase("陳宅")
	input := store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-12-10", EndsOn: "2026-12-12"}
	assignment := tc.assignWithPhotos(caseID, input, "給水管走向", "試壓表")
	pipes := assignment.PhotoItems[0].ID
	path := fmt.Sprintf("/api/photo-items/%d", pipes)
	own, foreign := tc.uploadPhoto(caseID).ID, tc.uploadPhoto(elsewhere).ID
	tc.do(http.MethodPost, path+"/photos", store.CrewPhotoItemPhotosInput{PhotoIDs: []int64{foreign}}, http.StatusBadRequest, nil)
	var item store.CrewPhotoItem
	tc.do(http.MethodPost, path+"/photos", store.CrewPhotoItemPhotosInput{PhotoIDs: []int64{own}}, http.StatusOK, &item)
	if len(item.PhotoIDs) != 1 || item.PhotoIDs[0] != own {
		t.Fatalf("item = %+v", item)
	}

	update := func(names []string) store.CrewAssignment {
		input.PhotoList = names
		var updated store.CrewAssignment
		tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d", assignment.ID), input, http.StatusOK, &updated)
		return updated
	}
	if unchanged := update(nil); photoItemNames(unchanged.PhotoItems) != "給水管走向、試壓表" {
		t.Fatalf("a save without a list changed %+v", unchanged.PhotoItems)
	}
	if edited := update([]string{"電線管路"}); photoItemNames(edited.PhotoItems) != "給水管走向、電線管路" || edited.PhotoItems[0].ID != pipes {
		t.Fatalf("an item with photos must stay: %+v", edited.PhotoItems)
	}
	tc.do(http.MethodDelete, fmt.Sprintf("%s/photos/%d", path, own), nil, http.StatusOK, &item)
	tc.do(http.MethodDelete, fmt.Sprintf("%s/photos/%d", path, own), nil, http.StatusNotFound, nil)
	if cleared := update([]string{}); len(cleared.PhotoItems) != 0 {
		t.Fatalf("list should be empty: %+v", cleared.PhotoItems)
	}
	tc.do(http.MethodPut, path+"/waived", store.CrewPhotoItemWaivedInput{Waived: true}, http.StatusNotFound, nil)
}

func TestConcealedPhotosStayFindableByItem(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	crew := tc.anonymous()
	caseID := tc.newCase("林宅")
	assignment := tc.assignWithPhotos(caseID, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-12-10", EndsOn: "2026-12-12"}, "冷/熱水管", "試壓表")
	token := tc.assignmentLink(assignment.ID)
	pipes := uploadedPhotoID(crew, fmt.Sprintf("/api/share/%s/photo-items/%d/photos", token, assignment.PhotoItems[0].ID))
	progress := tc.progressLink(caseID)
	clientPhoto := fmt.Sprintf("/api/share/%s/photos/%d", progress, pipes)
	if status, _ := crew.shareGet(clientPhoto); status != http.StatusNotFound {
		t.Fatalf("client sees a crew photo before it is in a log: %d", status)
	}
	logged := tc.uploadPhoto(caseID).ID
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/site-logs", caseID), store.SiteLogInput{LogDate: "2026-12-11", Summary: "水電配管", ConcealedWork: true, PhotoIDs: []int64{pipes, logged}}, http.StatusCreated, nil)
	if status, _ := crew.shareGet(clientPhoto); status != http.StatusOK {
		t.Fatalf("client should see a photo brought into a log: %d", status)
	}

	want := fmt.Sprintf("[{crew %d 水電 阿明 冷/熱水管 %s [%d]} {site_log 1   水電配管 2026-12-11 [%d]}]", assignment.PhotoItems[0].ID, tc.clock.Format(time.DateOnly), pipes, logged)
	if got := fmt.Sprintf("%v", tc.concealedPhotos(caseID)); got != want {
		t.Fatalf("groups = %s, want %s", got, want)
	}
	archive := []string{"施工日誌/2026-12-11_01.jpg", "隱蔽工程/水電_冷-熱水管_01.jpg"}
	if got := tc.photoArchiveNames(caseID); !slices.Equal(got, archive) {
		t.Fatalf("archive = %v", got)
	}

	tc.do(http.MethodDelete, fmt.Sprintf("/api/schedule/%d", assignment.ID), nil, http.StatusNoContent, nil)
	if got := fmt.Sprintf("%v", tc.concealedPhotos(caseID)); got != want {
		t.Fatalf("groups after deleting the schedule = %s, want %s", got, want)
	}
	if got := tc.photoArchiveNames(caseID); !slices.Equal(got, archive) {
		t.Fatalf("archive after deleting the schedule = %v", got)
	}
	var export struct {
		CrewPhotoItems []store.CaseCrewPhotoItem `json:"crewPhotoItems"`
	}
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/export", caseID), nil, http.StatusOK, &export)
	if len(export.CrewPhotoItems) != 1 || export.CrewPhotoItems[0].CrewAssignmentID != nil || export.CrewPhotoItems[0].Trade != "水電" || len(export.CrewPhotoItems[0].PhotoIDs) != 1 {
		t.Fatalf("export = %+v", export.CrewPhotoItems)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", caseID), nil, http.StatusOK, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusNoContent, nil)
	tc.do(http.MethodPut, fmt.Sprintf("/api/photo-items/%d/waived", assignment.PhotoItems[0].ID), store.CrewPhotoItemWaivedInput{}, http.StatusNotFound, nil)
}

func TestReadinessWarnsBeforeUnphotographedWorkIsCovered(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	*tc.clock = time.Date(2026, 12, 21, 1, 0, 0, 0, time.UTC)
	tc.login()
	caseID := tc.newCase("林宅")
	waterproof := tc.assignWithPhotos(caseID, store.CrewAssignmentInput{Trade: "防水", StartsOn: "2026-12-18", EndsOn: "2026-12-20"}, "防水層與轉角", "試水水位")
	tiling := tc.assign(caseID, store.CrewAssignmentInput{Trade: "磁磚", StartsOn: "2026-12-24", EndsOn: "2026-12-26"})
	tc.assign(caseID, store.CrewAssignmentInput{Trade: "油漆", StartsOn: "2026-12-27", EndsOn: "2026-12-28"})

	gapsOf := func(assignmentID int64) string {
		for _, crew := range tc.crewReadiness(caseID) {
			if crew.AssignmentID == assignmentID {
				return strings.Join(gapLines(crew.Gaps), "\n")
			}
		}
		return ""
	}
	waiting := func(names string) string {
		return fmt.Sprintf("photos %d [%s] sent=false\ncrew 0 [] sent=false", waterproof.ID, names)
	}
	if got := gapsOf(tiling); got != waiting("防水層與轉角 試水水位") {
		t.Fatalf("tiling gaps = %s", got)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/photo-items/%d/photos", waterproof.PhotoItems[0].ID), store.CrewPhotoItemPhotosInput{PhotoIDs: []int64{tc.uploadPhoto(caseID).ID}}, http.StatusOK, nil)
	if got := gapsOf(tiling); got != waiting("試水水位") {
		t.Fatalf("tiling gaps after one photo = %s", got)
	}
	tc.do(http.MethodPut, fmt.Sprintf("/api/photo-items/%d/waived", waterproof.PhotoItems[1].ID), store.CrewPhotoItemWaivedInput{Waived: true}, http.StatusOK, nil)
	if got := gapsOf(tiling); got != "crew 0 [] sent=false" {
		t.Fatalf("tiling gaps after waiving = %s", got)
	}
}
