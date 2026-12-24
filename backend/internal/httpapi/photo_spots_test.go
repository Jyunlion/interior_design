package httpapi

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) addSpotPhoto(caseID int64, input store.SpotPhotoInput) int64 {
	tc.t.Helper()
	if input.PhotoID == 0 {
		input.PhotoID = tc.uploadPhoto(caseID).ID
	}
	key := fmt.Sprintf("%s-spot-%d", quickKey, input.PhotoID)
	return tc.recordQuick(caseID, store.QuickRecordInput{Key: key, SpotPhoto: &input}, http.StatusOK).ID
}

func (tc *testClient) photoSpots(caseID int64) []store.PhotoSpot {
	tc.t.Helper()
	var spots []store.PhotoSpot
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/photo-spots", caseID), nil, http.StatusOK, &spots)
	return spots
}

func spotDays(spot store.PhotoSpot) string {
	days := []string{}
	for _, photo := range spot.Photos {
		days = append(days, photo.TakenOn+photo.Stage)
	}
	return strings.Join(days, " ")
}

func TestPhotosOfASpotAreListedByDayWithTheTradeOnSite(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	tc.assign(caseID, store.CrewAssignmentInput{Trade: "拆除", CrewName: "阿土", StartsOn: "2026-11-10", EndsOn: "2026-11-12"})
	tc.assign(caseID, store.CrewAssignmentInput{Trade: "木作", CrewName: "阿木", StartsOn: "2026-11-20", EndsOn: "2026-11-25"})

	spot := tc.addSpotPhoto(caseID, store.SpotPhotoInput{Name: " 客廳 ", TakenOn: "2026-11-21"})
	for _, day := range []string{"2026-11-01", "2026-11-15", "2026-11-11"} {
		if again := tc.addSpotPhoto(caseID, store.SpotPhotoInput{SpotID: spot, Name: "客廳", TakenOn: day}); again != spot {
			t.Fatalf("a photo of spot %d went to %d", spot, again)
		}
	}
	spots := tc.photoSpots(caseID)
	if len(spots) != 1 || spots[0].Name != "客廳" || spots[0].Pair != nil {
		t.Fatalf("spots = %+v", spots)
	}
	if got, want := spotDays(spots[0]), "2026-11-01施工前 2026-11-11拆除 2026-11-15施工中 2026-11-21木作"; got != want {
		t.Fatalf("photos = %s, want %s", got, want)
	}

	tc.do(http.MethodPut, fmt.Sprintf("/api/photo-spots/%d", spot), store.PhotoSpotNameInput{Name: " "}, http.StatusBadRequest, nil)
	tc.do(http.MethodPut, fmt.Sprintf("/api/photo-spots/%d", spot), store.PhotoSpotNameInput{Name: "客廳窗邊"}, http.StatusOK, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/photo-spots/%d", spot), nil, http.StatusNoContent, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/photo-spots/%d", spot), nil, http.StatusNotFound, nil)
	if left := tc.photoSpots(caseID); len(left) != 0 {
		t.Fatalf("spots after delete = %+v", left)
	}
	if replaced := tc.addSpotPhoto(caseID, store.SpotPhotoInput{SpotID: spot, Name: "客廳窗邊", TakenOn: "2026-11-22"}); replaced == spot || len(tc.photoSpots(caseID)) != 1 {
		t.Fatalf("a photo kept on the phone for a deleted spot must open the spot again, got %d", replaced)
	}
	tc.do(http.MethodGet, "/api/cases/999999/photo-spots", nil, http.StatusNotFound, nil)
	tc.anonymous().do(http.MethodGet, fmt.Sprintf("/api/cases/%d/photo-spots", caseID), nil, http.StatusUnauthorized, nil)
}

func TestSpotPhotoSentAgainIsStoredOnce(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	input := store.QuickRecordInput{Key: quickKey, SpotPhoto: &store.SpotPhotoInput{Name: "客廳", PhotoID: tc.uploadPhoto(caseID).ID, TakenOn: "2026-12-01"}}
	first, again := tc.recordQuick(caseID, input, http.StatusOK), tc.recordQuick(caseID, input, http.StatusOK)
	if first != again || len(tc.photoSpots(caseID)) != 1 {
		t.Fatalf("first %+v, again %+v, spots %+v", first, again, tc.photoSpots(caseID))
	}
	foreign := tc.uploadPhoto(tc.newCase("李宅"))
	receipt := tc.uploadPhoto(caseID)
	tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-12-01", Payee: "五金行", Amount: 500, PhotoIDs: []int64{receipt.ID}})
	for name, bad := range map[string]store.SpotPhotoInput{
		"another case": {Name: "主臥", PhotoID: foreign.ID, TakenOn: "2026-12-01"},
		"a receipt":    {Name: "主臥", PhotoID: receipt.ID, TakenOn: "2026-12-01"},
		"no day":       {Name: "主臥", PhotoID: tc.uploadPhoto(caseID).ID},
		"no name":      {PhotoID: tc.uploadPhoto(caseID).ID, TakenOn: "2026-12-01"},
	} {
		tc.recordQuick(caseID, store.QuickRecordInput{Key: quickKey + name, SpotPhoto: &bad}, http.StatusBadRequest)
	}
	if spots := tc.photoSpots(caseID); len(spots) != 1 {
		t.Fatalf("a refused photo must not leave an empty spot: %+v", spots)
	}
}

func TestSitePhotoStartsASpotAndStaysInItsLog(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	photo := tc.uploadPhoto(caseID)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/site-logs", caseID), store.SiteLogInput{LogDate: "2026-11-01", Summary: "現況", PhotoIDs: []int64{photo.ID}}, http.StatusCreated, nil)

	var living, kitchen store.PhotoSpot
	spots := fmt.Sprintf("/api/cases/%d/photo-spots", caseID)
	tc.do(http.MethodPost, spots, store.PhotoSpotInput{Name: "客廳", PhotoID: photo.ID}, http.StatusOK, &living)
	if len(living.Photos) != 1 || living.Photos[0].TakenOn != "2026-11-01" {
		t.Fatalf("spot = %+v", living)
	}
	tc.do(http.MethodPost, spots, store.PhotoSpotInput{Name: "廚房", PhotoID: photo.ID}, http.StatusConflict, nil)
	tc.do(http.MethodPost, spots, store.PhotoSpotInput{Name: "廚房", PhotoID: tc.uploadPhoto(caseID).ID}, http.StatusOK, &kitchen)

	photos := fmt.Sprintf("/api/photo-spots/%d/photos", living.ID)
	tc.do(http.MethodDelete, fmt.Sprintf("%s/%d", photos, photo.ID), nil, http.StatusOK, &living)
	if len(living.Photos) != 0 || len(tc.siteLogs(caseID)[0].PhotoIDs) != 1 {
		t.Fatalf("removing a photo must keep the spot and the site log: %+v", living)
	}
	tc.do(http.MethodDelete, fmt.Sprintf("%s/%d", photos, photo.ID), nil, http.StatusNotFound, nil)

	late := tc.addSpotPhoto(caseID, store.SpotPhotoInput{SpotID: living.ID, Name: "客廳", TakenOn: "2026-10-05"})
	oldest := tc.photoSpots(caseID)[0].Photos[0]
	tc.do(http.MethodDelete, fmt.Sprintf("/api/photo-spots/%d/photos/%d", late, oldest.ID), nil, http.StatusOK, nil)
	tc.do(http.MethodPost, photos, store.PhotoSpotPhotoInput{PhotoID: oldest.ID}, http.StatusOK, &living)
	if len(living.Photos) != 1 || living.Photos[0].TakenOn != "2026-10-05" {
		t.Fatalf("undo must bring back the photo with its day: %+v", living)
	}
}

func TestSpotPhotosReachTheClientOnlyAsABeforeAfterPair(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &link)
	client := tc.anonymous()
	spot := tc.addSpotPhoto(caseID, store.SpotPhotoInput{Name: "客廳", TakenOn: "2026-11-01"})
	pairing := fmt.Sprintf("/api/photo-spots/%d/before-after", spot)
	tc.do(http.MethodPost, pairing, nil, http.StatusConflict, nil)
	for _, day := range []string{"2026-11-10", "2026-12-01"} {
		tc.addSpotPhoto(caseID, store.SpotPhotoInput{SpotID: spot, Name: "客廳", TakenOn: day})
	}
	photos := tc.photoSpots(caseID)[0].Photos
	seen := func() string {
		statuses := []int{}
		for _, photo := range photos {
			status, _ := client.shareGet(fmt.Sprintf("/api/share/%s/photos/%d", link.Token, photo.ID))
			statuses = append(statuses, status)
		}
		return fmt.Sprint(statuses)
	}
	if got := seen(); got != "[404 404 404]" {
		t.Fatalf("spot photos before pairing = %s", got)
	}
	if _, body := client.shareGet("/api/share/" + link.Token); strings.Contains(body, "photoSpots") {
		t.Fatal("the progress link must not list photo spots")
	}

	var paired store.PhotoSpot
	tc.do(http.MethodPost, pairing, nil, http.StatusOK, &paired)
	if paired.Pair == nil || paired.Pair.BeforePhotoID != photos[0].ID || paired.Pair.AfterPhotoID != photos[2].ID {
		t.Fatalf("pair = %+v of %+v", paired.Pair, photos)
	}
	if got := seen(); got != "[200 404 200]" {
		t.Fatalf("spot photos after pairing = %s", got)
	}

	tc.addSpotPhoto(caseID, store.SpotPhotoInput{SpotID: spot, Name: "客廳", TakenOn: "2026-12-05"})
	firstPair := paired.Pair.ID
	tc.do(http.MethodPost, pairing, nil, http.StatusOK, &paired)
	var album caseBeforeAfter
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/before-after", caseID), nil, http.StatusOK, &album)
	if len(album.Pairs) != 1 || album.Pairs[0].ID != firstPair || album.Pairs[0].AfterPhotoID != paired.Photos[3].ID || album.Pairs[0].Space != "客廳" {
		t.Fatalf("pairing again must change the same pair: %+v", album.Pairs)
	}
	if last := album.Photos[len(album.Photos)-1]; last.Source != "photo_spot" || last.Label != "同角度・客廳" || last.TakenOn != "2026-12-05" {
		t.Fatalf("pickable spot photo = %+v", last)
	}
	var source store.PortfolioSource
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/portfolio-source", caseID), nil, http.StatusOK, &source)
	if len(source.Suggested) != 1 || source.Suggested[0].BeforeCasePhotoID != photos[0].ID {
		t.Fatalf("the portfolio must suggest the pair: %+v", source.Suggested)
	}
}

func TestPhotoSpotsGoWithTheCaseAndIntoItsExport(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	spot := tc.addSpotPhoto(caseID, store.SpotPhotoInput{Name: "客廳", TakenOn: "2026-11-01"})
	tc.addSpotPhoto(caseID, store.SpotPhotoInput{SpotID: spot, Name: "客廳", TakenOn: "2026-11-02"})
	tc.do(http.MethodPost, fmt.Sprintf("/api/photo-spots/%d/before-after", spot), nil, http.StatusOK, nil)

	var export struct {
		PhotoSpots []store.PhotoSpot `json:"photoSpots"`
	}
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/export", caseID), nil, http.StatusOK, &export)
	if len(export.PhotoSpots) != 1 || len(export.PhotoSpots[0].Photos) != 2 {
		t.Fatalf("export = %+v", export)
	}
	archived, err := tc.store.ListArchivePhotos(context.Background(), caseID)
	if err != nil || len(archived) != 2 || archived[0].Folder != "同角度拍照" || archived[0].Label != "客廳_2026-11-01" {
		t.Fatalf("archive = %+v, %v", archived, err)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", caseID), nil, http.StatusOK, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusNoContent, nil)
	tc.do(http.MethodPut, fmt.Sprintf("/api/photo-spots/%d", spot), store.PhotoSpotNameInput{Name: "客廳"}, http.StatusNotFound, nil)
}
