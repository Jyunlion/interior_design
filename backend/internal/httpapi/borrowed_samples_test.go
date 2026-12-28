package httpapi

import (
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) borrow(input store.BorrowedSamplesInput) []store.BorrowedSample {
	tc.t.Helper()
	var samples []store.BorrowedSample
	tc.do(http.MethodPost, "/api/borrowed-samples", input, http.StatusCreated, &samples)
	return samples
}

func (tc *testClient) borrowed() store.BorrowedSamples {
	tc.t.Helper()
	var list store.BorrowedSamples
	tc.do(http.MethodGet, "/api/borrowed-samples", nil, http.StatusOK, &list)
	return list
}

func (tc *testClient) borrowedDue() []store.BorrowedDue {
	tc.t.Helper()
	var due []store.BorrowedDue
	tc.do(http.MethodGet, "/api/borrowed-samples/due", nil, http.StatusOK, &due)
	return due
}

func borrowFrom(vendor, returnOn string, caseID int64, names ...string) store.BorrowedSamplesInput {
	input := store.BorrowedSamplesInput{BorrowedPlaceInput: store.BorrowedPlaceInput{Vendor: vendor, ReturnOn: returnOn, CaseID: caseID}}
	for _, name := range names {
		input.Samples = append(input.Samples, store.BorrowedPieceInput{Name: name})
	}
	return input
}

func TestBorrowedSamplesAreRemindedUntilReturned(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 10, 4, 0, 0, 0, time.UTC)
	caseID := tc.newCase("信義林宅")
	tiles := tc.borrow(borrowFrom(" 冠軍 建材 ", "2026-12-24", caseID, "灰色霧面", "米色亮面"))
	wood := tc.borrow(borrowFrom("森木", "2026-12-12", 0, "橡木皮"))
	again := tc.borrow(borrowFrom("冠軍建材", "2026-12-09", 0, "黑色六角"))
	if tiles[0].Vendor != "冠軍 建材" || again[0].Vendor != tiles[0].Vendor || tiles[0].CaseName != "信義林宅" || tiles[0].BorrowedOn != "2026-12-10" {
		t.Fatalf("the same vendor must stay one vendor: %+v %+v", tiles, again)
	}
	want := []store.BorrowedDue{{Vendor: "冠軍 建材", Count: 1, ReturnOn: "2026-12-09"}, {Vendor: "森木", Count: 1, ReturnOn: "2026-12-12"}}
	if due := tc.borrowedDue(); !slices.Equal(due, want) {
		t.Fatalf("due: %+v", due)
	}
	list := tc.borrowed()
	if len(list.Samples) != 4 || list.Samples[0].ID != again[0].ID || !slices.Equal(list.Vendors, []string{"冠軍 建材", "森木"}) {
		t.Fatalf("list: %+v", list)
	}

	var changed []store.BorrowedSample
	tc.do(http.MethodPost, "/api/borrowed-samples/return", store.BorrowedReturnInput{IDs: []int64{again[0].ID, wood[0].ID}, Returned: true}, http.StatusOK, &changed)
	if len(changed) != 2 || changed[0].ReturnedAt == nil || len(tc.borrowedDue()) != 0 {
		t.Fatalf("returned: %+v", changed)
	}
	tc.do(http.MethodPost, "/api/borrowed-samples/return", store.BorrowedReturnInput{IDs: []int64{wood[0].ID}}, http.StatusOK, nil)
	if due := tc.borrowedDue(); len(due) != 1 || due[0].Vendor != "森木" {
		t.Fatalf("undone: %+v", due)
	}
	tc.do(http.MethodPost, "/api/borrowed-samples/extend", store.BorrowedExtendInput{IDs: []int64{wood[0].ID}, ReturnOn: "2026-12-26"}, http.StatusOK, nil)
	if due := tc.borrowedDue(); len(due) != 0 {
		t.Fatalf("extended: %+v", due)
	}
	if samples := tc.agenda(caseID).Samples; len(samples) != 2 {
		t.Fatalf("the meeting must list the samples to bring: %+v", samples)
	}
}

func TestBorrowedSamplesRejectWhatCannotBeReturned(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID, other := tc.newCase("甲案"), tc.newCase("乙案")
	selection := tc.newSelection(other, store.SelectionInput{Item: "地磚", Spec: "霧面灰"})
	photo := uploadedPhotoID(tc, "/api/borrowed-sample-photos")
	tc.borrow(store.BorrowedSamplesInput{BorrowedPlaceInput: store.BorrowedPlaceInput{Vendor: "森木", ReturnOn: "2026-12-24"}, Samples: []store.BorrowedPieceInput{{PhotoID: photo}}})
	named := func(change func(*store.BorrowedSamplesInput)) store.BorrowedSamplesInput {
		input := borrowFrom("森木", "2026-12-24", caseID, "橡木")
		change(&input)
		return input
	}
	sample := tc.createSample()
	for name, input := range map[string]store.BorrowedSamplesInput{
		"no vendor":              named(func(i *store.BorrowedSamplesInput) { i.Vendor = " " }),
		"no return day":          named(func(i *store.BorrowedSamplesInput) { i.ReturnOn = "" }),
		"nothing borrowed":       named(func(i *store.BorrowedSamplesInput) { i.Samples = nil }),
		"neither photo nor name": named(func(i *store.BorrowedSamplesInput) { i.Samples[0].Name = "" }),
		"photo already used":     named(func(i *store.BorrowedSamplesInput) { i.Samples[0].PhotoID = photo }),
		"the sample case":        named(func(i *store.BorrowedSamplesInput) { i.CaseID = sample }),
		"a missing case":         named(func(i *store.BorrowedSamplesInput) { i.CaseID = 99999 }),
		"a missing material":     named(func(i *store.BorrowedSamplesInput) { i.MaterialID = 99999 }),
		"another case's choice":  named(func(i *store.BorrowedSamplesInput) { i.SelectionID = selection.ID }),
	} {
		var failure struct{ Message string }
		tc.do(http.MethodPost, "/api/borrowed-samples", input, http.StatusBadRequest, &failure)
		if strings.Contains(failure.Message, "borrow") {
			t.Errorf("%s: the message is not translated: %q", name, failure.Message)
		}
	}
	if left := tc.borrowed().Samples; len(left) != 1 {
		t.Fatalf("a refused save left something behind: %+v", left)
	}
	tc.do(http.MethodPost, "/api/borrowed-samples/return", store.BorrowedReturnInput{Returned: true}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, "/api/borrowed-samples/return", store.BorrowedReturnInput{IDs: []int64{99999}, Returned: true}, http.StatusNotFound, nil)
	visitor := tc.anonymous()
	for _, path := range []string{"/api/borrowed-samples", "/api/borrowed-samples/due", fmt.Sprintf("/api/borrowed-sample-photos/%d", photo)} {
		visitor.do(http.MethodGet, path, nil, http.StatusUnauthorized, nil)
	}
	visitor.do(http.MethodPost, "/api/borrowed-samples", named(func(*store.BorrowedSamplesInput) {}), http.StatusUnauthorized, nil)
}

func TestBorrowedSampleOutlivesItsCaseAndDropsOldPhotos(t *testing.T) {
	t.Parallel()
	env := newBackupTestEnv(t)
	env.login()
	caseID := env.newCase("要刪的案子")
	selection := env.newSelection(caseID, store.SelectionInput{Item: "地磚", Spec: "霧面灰"})
	material := env.newMaterial(store.MaterialInput{Name: "霧面磚"})
	first, second := uploadedPhotoID(env.testClient, "/api/borrowed-sample-photos"), uploadedPhotoID(env.testClient, "/api/borrowed-sample-photos")
	place := store.BorrowedPlaceInput{Vendor: "冠軍建材", ReturnOn: "2026-12-24", CaseID: caseID, SelectionID: selection.ID, MaterialID: material.ID}
	sample := env.borrow(store.BorrowedSamplesInput{BorrowedPlaceInput: place, Samples: []store.BorrowedPieceInput{{PhotoID: first}}})[0]
	if sample.SelectionName != "地磚 霧面灰" || sample.MaterialName != "霧面磚" {
		t.Fatalf("links: %+v", sample)
	}
	path := fmt.Sprintf("/api/borrowed-samples/%d", sample.ID)
	env.fetchStatus(fmt.Sprintf("/api/borrowed-sample-photos/%d?size=thumb", first), http.StatusOK)
	file := env.photoFile("borrowed_sample_photos", first)
	env.do(http.MethodPut, path, store.BorrowedSampleInput{BorrowedPlaceInput: place, BorrowedPieceInput: store.BorrowedPieceInput{Name: "霧灰", PhotoID: second}}, http.StatusOK, &sample)
	if sample.PhotoID != second || env.uploadExists("borrowed_sample_photos", first, file) {
		t.Fatalf("the replaced photo stayed: %+v", sample)
	}

	env.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", caseID), nil, http.StatusOK, nil)
	env.do(http.MethodDelete, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusNoContent, nil)
	env.do(http.MethodDelete, fmt.Sprintf("/api/materials/%d", material.ID), nil, http.StatusNoContent, nil)
	left := env.borrowed().Samples
	if len(left) != 1 || left[0].CaseID != 0 || left[0].SelectionID != 0 || left[0].MaterialID != 0 || left[0].Vendor != "冠軍建材" {
		t.Fatalf("the vendor still waits for the sample: %+v", left)
	}
	file = env.photoFile("borrowed_sample_photos", second)
	env.do(http.MethodDelete, path, nil, http.StatusNoContent, nil)
	if env.uploadExists("borrowed_sample_photos", second, file) {
		t.Fatal("the photo of a deleted sample stayed")
	}
	env.do(http.MethodDelete, path, nil, http.StatusNotFound, nil)
}
