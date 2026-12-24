package httpapi

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) setCover(caseID int64, photoID any, status int) store.CaseWithSummary {
	tc.t.Helper()
	var c store.CaseWithSummary
	var out any
	if status == http.StatusOK {
		out = &c
	}
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/cover", caseID), map[string]any{"photoId": photoID}, status, out)
	return c
}

func (tc *testClient) coverOf(caseID int64) int64 {
	tc.t.Helper()
	var listed []store.CaseWithSummary
	tc.do(http.MethodGet, "/api/cases", nil, http.StatusOK, &listed)
	var single store.CaseWithSummary
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusOK, &single)
	for _, c := range listed {
		if c.ID == caseID {
			if c.CoverPhotoID != single.CoverPhotoID {
				tc.t.Fatalf("home shows cover %d, the case page %d", c.CoverPhotoID, single.CoverPhotoID)
			}
			return c.CoverPhotoID
		}
	}
	tc.t.Fatalf("case %d is not listed", caseID)
	return 0
}

func (tc *testClient) coverChoices(caseID int64) store.CaseCoverChoices {
	tc.t.Helper()
	var choices store.CaseCoverChoices
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/cover", caseID), nil, http.StatusOK, &choices)
	return choices
}

func TestCaseCoverIsTheNewestSitePhotoUntilTheDesignerPicksOne(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	receipt := tc.uploadPhoto(caseID)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/expenses", caseID), store.ExpenseInput{SpentOn: "2026-12-01", Payee: "建材行", Amount: 100, PhotoIDs: []int64{receipt.ID}}, http.StatusCreated, nil)
	if cover := tc.coverOf(caseID); cover != 0 {
		t.Fatalf("cover without a suitable photo = %d", cover)
	}

	board := tc.uploadPhoto(caseID).ID
	tc.sentProposal(caseID, proposalInput(proposalOption("木質", board)))
	if cover := tc.coverOf(caseID); cover != board {
		t.Fatalf("cover before any site photo = %d, want the proposal photo %d", cover, board)
	}

	first, second := tc.uploadPhoto(caseID).ID, tc.uploadPhoto(caseID).ID
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/site-logs", caseID), store.SiteLogInput{LogDate: "2026-12-01", Summary: "放樣", PhotoIDs: []int64{first, second}}, http.StatusCreated, nil)
	if cover := tc.coverOf(caseID); cover != second {
		t.Fatalf("cover = %d, want the newest site photo %d", cover, second)
	}
	choices := tc.coverChoices(caseID)
	if choices.Mode != store.CoverNewest || len(choices.Photos) != 3 || choices.Photos[0].ID != second || choices.Photos[0].TakenOn != "2026-12-01" || choices.Photos[2].ID != board {
		t.Fatalf("choices = %+v", choices)
	}

	if c := tc.setCover(caseID, first, http.StatusOK); c.CoverPhotoID != first {
		t.Fatalf("picked cover = %d", c.CoverPhotoID)
	}
	uploaded := tc.uploadPhoto(caseID).ID
	tc.setCover(caseID, uploaded, http.StatusOK)
	choices = tc.coverChoices(caseID)
	if tc.coverOf(caseID) != uploaded || choices.Mode != store.CoverPicked || choices.Photos[0].ID != uploaded {
		t.Fatalf("uploaded cover: choices = %+v", choices)
	}
	tc.setCover(caseID, 0, http.StatusOK)
	if cover, mode := tc.coverOf(caseID), tc.coverChoices(caseID).Mode; cover != 0 || mode != store.CoverNone {
		t.Fatalf("cover turned off = %d (%s)", cover, mode)
	}
	tc.setCover(caseID, nil, http.StatusOK)
	if cover := tc.coverOf(caseID); cover != second {
		t.Fatalf("back to the newest = %d, want %d", cover, second)
	}
}

func TestCaseCoverMustBeAPhotoOfTheSameCase(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID, other := tc.newCase("王宅"), tc.newCase("李宅")
	tc.setCover(caseID, tc.uploadPhoto(other).ID, http.StatusBadRequest)
	tc.setCover(999999, nil, http.StatusNotFound)
	tc.do(http.MethodGet, "/api/cases/999999/cover", nil, http.StatusNotFound, nil)
	tc.anonymous().do(http.MethodPut, fmt.Sprintf("/api/cases/%d/cover", caseID), map[string]any{"photoId": nil}, http.StatusUnauthorized, nil)
}
