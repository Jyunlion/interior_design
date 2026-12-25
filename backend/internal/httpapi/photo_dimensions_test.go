package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func dimension(id, label string, cm int) store.DimensionLine {
	return store.DimensionLine{ID: id, FromX: 0.1, FromY: 0.2, ToX: 0.8, ToY: 0.2, LengthCm: cm, Label: label}
}

func (tc *testClient) measurePhoto(caseID int64, key string, input store.PhotoDimensionsInput, wantStatus int) {
	tc.t.Helper()
	tc.recordQuick(caseID, store.QuickRecordInput{Key: quickKey + "-dim-" + key, PhotoDimensions: &input}, wantStatus)
}

func (tc *testClient) photoDimensions(caseID int64) store.CasePhotoDimensions {
	tc.t.Helper()
	var found store.CasePhotoDimensions
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/photo-dimensions", caseID), nil, http.StatusOK, &found)
	return found
}

func dimensionsText(photos []store.PhotoDimensions) string {
	texts := []string{}
	for _, photo := range photos {
		lines := []string{}
		for _, line := range photo.Lines {
			lines = append(lines, fmt.Sprintf("%s%s%d", line.ID, line.Label, line.LengthCm))
		}
		texts = append(texts, photo.Space+"："+strings.Join(lines, "、"))
	}
	return strings.Join(texts, "；")
}

func TestDimensionsOfAPhotoFromTwoDevicesAreMergedLineByLine(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	photo := tc.uploadPhoto(caseID).ID
	first := store.PhotoDimensionsInput{PhotoID: photo, Space: " 客廳 ", MeasurePhoto: true, Lines: []store.DimensionLine{dimension("a", "窗寬", 180), dimension("b", " 樑下 ", 236)}}
	tc.measurePhoto(caseID, "1", first, http.StatusOK)
	tc.measurePhoto(caseID, "1", first, http.StatusOK)
	tc.measurePhoto(caseID, "2", store.PhotoDimensionsInput{PhotoID: photo, Space: "客廳", Lines: []store.DimensionLine{dimension("c", "", 0)}}, http.StatusOK)
	tc.measurePhoto(caseID, "3", store.PhotoDimensionsInput{PhotoID: photo, Space: "客廳", Lines: []store.DimensionLine{dimension("a", "窗寬", 182)}, Removed: []string{"b"}}, http.StatusOK)

	if got, want := dimensionsText(tc.photoDimensions(caseID).Photos), "客廳：a窗寬182、c0"; got != want {
		t.Fatalf("dimensions = %q, want %q", got, want)
	}
	if photos := tc.photoDimensions(caseID).Photos; !photos[0].MeasurePhoto {
		t.Fatal("a later edit must keep the photo among the measure photos")
	}

	room := func(name string) store.MeasurementInput {
		return store.MeasurementInput{Name: name, LengthCm: 500, WidthCm: 400}
	}
	for _, name := range []string{"客廳", "起居室"} {
		tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/measurements", caseID), measurementsRequest{Items: []store.MeasurementInput{room(name)}}, http.StatusOK, nil)
	}
	if got := tc.photoDimensions(caseID).Photos[0].Space; got != "起居室" {
		t.Fatalf("the photo stayed in %q after the room was renamed", got)
	}

	tc.do(http.MethodDelete, fmt.Sprintf("/api/photos/%d/dimensions", photo), nil, http.StatusNoContent, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/photos/%d/dimensions", photo), nil, http.StatusNotFound, nil)
	if left := tc.photoDimensions(caseID).Photos; len(left) != 0 {
		t.Fatalf("left = %+v", left)
	}
}

func TestDimensionsAreChecked(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	photo := tc.uploadPhoto(caseID).ID
	outside, unnamed := dimension("a", "", 100), dimension("", "", 100)
	outside.ToX = 1.2
	bad := map[string]store.PhotoDimensionsInput{
		"outside the photo":     {PhotoID: photo, Lines: []store.DimensionLine{outside}},
		"without an id":         {PhotoID: photo, Lines: []store.DimensionLine{unnamed}},
		"same id twice":         {PhotoID: photo, Lines: []store.DimensionLine{dimension("a", "", 1), dimension("a", "", 2)}},
		"too long":              {PhotoID: photo, Lines: []store.DimensionLine{dimension("a", "", 10001)}},
		"label too long":        {PhotoID: photo, Lines: []store.DimensionLine{dimension("a", strings.Repeat("長", 21), 1)}},
		"photo of another case": {PhotoID: tc.uploadPhoto(tc.newCase("別家")).ID, Lines: []store.DimensionLine{dimension("a", "", 1)}},
	}
	for name, input := range bad {
		tc.measurePhoto(caseID, name, input, http.StatusBadRequest)
	}
	tc.do(http.MethodGet, "/api/cases/999999/photo-dimensions", nil, http.StatusNotFound, nil)
	tc.anonymous().do(http.MethodGet, fmt.Sprintf("/api/cases/%d/photo-dimensions", caseID), nil, http.StatusUnauthorized, nil)
}

func TestOnlyPhotosOfTheDesignerCarryDimensions(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	crew := tc.assignmentLink(tc.assign(caseID, store.CrewAssignmentInput{Trade: "油漆", CrewName: "阿漆", StartsOn: "2026-11-20", EndsOn: "2026-11-25"}))
	theirs := uploadedPhotoID(tc.anonymous(), "/api/share/"+crew+"/crew-photos")
	tc.measurePhoto(caseID, "theirs", store.PhotoDimensionsInput{PhotoID: theirs, Lines: []store.DimensionLine{dimension("a", "", 90)}}, http.StatusConflict)

	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/site-logs", caseID), store.SiteLogInput{LogDate: "2026-11-21", Summary: "師傅傳來的", PhotoIDs: []int64{theirs, tc.uploadPhoto(caseID).ID}}, http.StatusCreated, nil)
	if others := tc.photoDimensions(caseID).SentByOthers; len(others) != 1 || others[0] != theirs {
		t.Fatalf("photos sent by others = %v, want [%d]", others, theirs)
	}
}

func TestDimensionsFollowThePhotoToTheCrewButNotToTheClient(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	crew := tc.assignmentLink(tc.assign(caseID, store.CrewAssignmentInput{Trade: "油漆", CrewName: "阿漆", StartsOn: "2026-11-20", EndsOn: "2026-11-25"}))
	other := tc.assignmentLink(tc.assign(caseID, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿水", StartsOn: "2026-11-20", EndsOn: "2026-11-25"}))
	progress := shareLinkResponse{}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &progress)

	defect, measured, logged := tc.uploadPhoto(caseID).ID, tc.uploadPhoto(caseID).ID, tc.uploadPhoto(caseID).ID
	tc.punchItem(caseID, store.PunchItemInput{Location: "客廳", Description: "補漆", Trade: "油漆", PhotoIDs: []int64{defect}})
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/site-logs", caseID), store.SiteLogInput{LogDate: "2026-11-21", Summary: "現場", PhotoIDs: []int64{logged}}, http.StatusCreated, nil)
	for index, photo := range []int64{defect, measured, logged} {
		tc.measurePhoto(caseID, fmt.Sprint(index), store.PhotoDimensionsInput{PhotoID: photo, MeasurePhoto: photo == measured,
			Lines: []store.DimensionLine{dimension("a", "窗寬", 180), dimension("b", "還沒量", 0)}}, http.StatusOK)
	}

	seen := func(token string) []store.SharedPhotoDimensions {
		var view shareView
		tc.anonymous().do(http.MethodGet, "/api/share/"+token, nil, http.StatusOK, &view)
		return view.PhotoDimensions
	}
	if got := seen(crew); len(got) != 1 || got[0].PhotoID != defect || len(got[0].Lines) != 1 || got[0].Lines[0].LengthCm != 180 {
		t.Fatalf("the crew saw %+v, want only the measured line on photo %d", got, defect)
	}
	for name, token := range map[string]string{"a crew of another trade": other, "the client": progress.Token} {
		if got := seen(token); len(got) != 0 {
			t.Fatalf("%s saw %+v", name, got)
		}
	}
}

func TestDimensionsMoveToTheMarkedUpPhoto(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	original, marked := tc.uploadPhoto(caseID).ID, tc.uploadPhoto(caseID).ID
	var log store.SiteLog
	input := store.SiteLogInput{LogDate: "2026-11-21", Summary: "現場", PhotoIDs: []int64{original}}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/site-logs", caseID), input, http.StatusCreated, &log)
	tc.measurePhoto(caseID, "original", store.PhotoDimensionsInput{PhotoID: original, Space: "客廳", Lines: []store.DimensionLine{dimension("a", "窗寬", 180)}}, http.StatusOK)

	tc.do(http.MethodPost, fmt.Sprintf("/api/photos/%d/dimensions/copies", marked), store.PhotoDimensionsCopyInput{FromPhotoID: original}, http.StatusOK, nil)
	input.PhotoIDs = []int64{marked}
	tc.do(http.MethodPut, fmt.Sprintf("/api/site-logs/%d", log.ID), input, http.StatusOK, nil)

	photos := tc.photoDimensions(caseID).Photos
	if len(photos) != 1 || photos[0].PhotoID != marked || dimensionsText(photos) != "客廳：a窗寬180" {
		t.Fatalf("dimensions = %+v, want only those of photo %d", photos, marked)
	}
}
