package httpapi

import (
	"encoding/json"
	"fmt"
	"net/http"
	"slices"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestBeforeAfterPairsShowOnlyPairedPhotosOnTheProgressLink(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	otherID := tc.newCase("李宅")

	before := tc.uploadPhoto(caseID)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/site-logs", caseID), store.SiteLogInput{LogDate: "2026-11-01", Summary: "現況", PhotoIDs: []int64{before.ID}}, http.StatusCreated, nil)
	after := tc.uploadPhoto(caseID)
	unpaired := tc.uploadPhoto(caseID)
	tc.punchItem(caseID, store.PunchItemInput{Location: "客廳", Description: "完工照", PhotoIDs: []int64{after.ID, unpaired.ID}})
	loose := tc.uploadPhoto(caseID)
	receipt := tc.uploadPhoto(caseID)
	tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-12-01", Payee: "五金行", Amount: 500, PhotoIDs: []int64{receipt.ID}})
	foreign := tc.uploadPhoto(otherID)
	tc.punchItem(otherID, store.PunchItemInput{Location: "主臥", Description: "別案", PhotoIDs: []int64{foreign.ID}})

	pairs := fmt.Sprintf("/api/cases/%d/before-after", caseID)
	var listed caseBeforeAfter
	tc.do(http.MethodGet, pairs, nil, http.StatusOK, &listed)
	pickable := []int64{}
	for _, photo := range listed.Photos {
		pickable = append(pickable, photo.ID)
	}
	if fmt.Sprint(pickable) != fmt.Sprint([]int64{before.ID, after.ID, unpaired.ID}) || len(listed.Pairs) != 0 {
		t.Fatalf("listed = %+v", listed)
	}
	if listed.Photos[0].Source != "site_log" || listed.Photos[0].TakenOn != "2026-11-01" || listed.Photos[1].Label != "驗收缺失・客廳" {
		t.Fatalf("photo labels = %+v", listed.Photos)
	}

	for _, bad := range []store.BeforeAfterPairInput{
		{Space: " ", BeforePhotoID: before.ID, AfterPhotoID: after.ID},
		{Space: "客廳客廳客廳客廳客廳客廳客廳客廳客廳客廳客", BeforePhotoID: before.ID, AfterPhotoID: after.ID},
		{Space: "客廳", BeforePhotoID: before.ID, AfterPhotoID: before.ID},
		{Space: "客廳", BeforePhotoID: before.ID, AfterPhotoID: foreign.ID},
		{Space: "客廳", BeforePhotoID: before.ID, AfterPhotoID: receipt.ID},
		{Space: "客廳", BeforePhotoID: loose.ID, AfterPhotoID: after.ID},
	} {
		tc.do(http.MethodPost, pairs, bad, http.StatusBadRequest, nil)
	}

	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &link)
	var selections shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/selections-link", caseID), nil, http.StatusOK, &selections)
	client := tc.anonymous()
	photoStatus := func(token string, id int64) int {
		status, _ := client.shareGet(fmt.Sprintf("/api/share/%s/photos/%d", token, id))
		return status
	}
	if photoStatus(link.Token, after.ID) != http.StatusNotFound {
		t.Fatal("unpaired punch photo must stay hidden from the progress link")
	}

	var living, bath store.BeforeAfterPair
	tc.do(http.MethodPost, pairs, store.BeforeAfterPairInput{Space: " 客廳 ", BeforePhotoID: before.ID, AfterPhotoID: after.ID}, http.StatusCreated, &living)
	tc.do(http.MethodPost, pairs, store.BeforeAfterPairInput{Space: "浴室", BeforePhotoID: before.ID, AfterPhotoID: unpaired.ID}, http.StatusCreated, &bath)
	if living.Space != "客廳" || living.Position != 1 || bath.Position != 2 {
		t.Fatalf("pairs = %+v %+v", living, bath)
	}
	if photoStatus(link.Token, after.ID) != http.StatusOK || photoStatus(link.Token, unpaired.ID) != http.StatusOK {
		t.Fatal("paired photos must be visible on the progress link")
	}
	if photoStatus(selections.Token, after.ID) != http.StatusNotFound || photoStatus(link.Token, receipt.ID) != http.StatusNotFound {
		t.Fatal("pairing must not widen other links or other photos")
	}

	status, body := client.shareGet("/api/share/" + link.Token)
	if status != http.StatusOK {
		t.Fatalf("progress status = %d", status)
	}
	var raw struct {
		Progress struct {
			BeforeAfter []map[string]any `json:"beforeAfter"`
		} `json:"progress"`
	}
	if err := json.Unmarshal([]byte(body), &raw); err != nil {
		t.Fatal(err)
	}
	if len(raw.Progress.BeforeAfter) != 2 || raw.Progress.BeforeAfter[0]["space"] != "客廳" {
		t.Fatalf("progress pairs = %+v", raw.Progress.BeforeAfter)
	}
	keys := []string{}
	for key := range raw.Progress.BeforeAfter[0] {
		keys = append(keys, key)
	}
	slices.Sort(keys)
	if fmt.Sprint(keys) != "[afterPhotoId beforePhotoId id space]" {
		t.Fatalf("share pair keys = %v", keys)
	}

	var reordered []store.BeforeAfterPair
	tc.do(http.MethodPut, pairs+"/order", store.BeforeAfterOrderInput{PairIDs: []int64{bath.ID}}, http.StatusBadRequest, nil)
	tc.do(http.MethodPut, pairs+"/order", store.BeforeAfterOrderInput{PairIDs: []int64{bath.ID, bath.ID}}, http.StatusBadRequest, nil)
	tc.do(http.MethodPut, pairs+"/order", store.BeforeAfterOrderInput{PairIDs: []int64{bath.ID, living.ID}}, http.StatusOK, &reordered)
	if len(reordered) != 2 || reordered[0].ID != bath.ID || reordered[0].Position != 1 {
		t.Fatalf("reordered = %+v", reordered)
	}

	var updated store.BeforeAfterPair
	tc.do(http.MethodPut, fmt.Sprintf("/api/before-after/%d", bath.ID), store.BeforeAfterPairInput{Space: "主浴", BeforePhotoID: before.ID, AfterPhotoID: after.ID}, http.StatusOK, &updated)
	if updated.Space != "主浴" || updated.AfterPhotoID != after.ID {
		t.Fatalf("updated = %+v", updated)
	}
	if photoStatus(link.Token, unpaired.ID) != http.StatusNotFound {
		t.Fatal("a photo taken out of every pair must be hidden again")
	}
	tc.do(http.MethodDelete, fmt.Sprintf("/api/before-after/%d", living.ID), nil, http.StatusNoContent, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/before-after/%d", living.ID), nil, http.StatusNotFound, nil)
	tc.do(http.MethodGet, pairs, nil, http.StatusOK, &listed)
	if len(listed.Pairs) != 1 || listed.Pairs[0].ID != bath.ID {
		t.Fatalf("after delete = %+v", listed.Pairs)
	}
	tc.do(http.MethodGet, "/api/cases/999999/before-after", nil, http.StatusNotFound, nil)
}

func TestBeforeAfterPairsAreCappedPerCaseAndGoWithTheCase(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	before := tc.uploadPhoto(caseID)
	after := tc.uploadPhoto(caseID)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/site-logs", caseID), store.SiteLogInput{LogDate: "2026-11-01", Summary: "現況", PhotoIDs: []int64{before.ID, after.ID}}, http.StatusCreated, nil)
	pairs := fmt.Sprintf("/api/cases/%d/before-after", caseID)
	input := store.BeforeAfterPairInput{Space: "客廳", BeforePhotoID: before.ID, AfterPhotoID: after.ID}
	for range store.MaxBeforeAfterPairs {
		tc.do(http.MethodPost, pairs, input, http.StatusCreated, nil)
	}
	tc.do(http.MethodPost, pairs, input, http.StatusConflict, nil)

	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", caseID), nil, http.StatusOK, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusNoContent, nil)
	tc.do(http.MethodGet, pairs, nil, http.StatusNotFound, nil)
}
