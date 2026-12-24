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

func (tc *testClient) logPhoto(caseID int64, concealed bool) int64 {
	tc.t.Helper()
	photo := tc.uploadPhoto(caseID).ID
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/site-logs", caseID), store.SiteLogInput{LogDate: "2026-12-01", Summary: "放樣", ConcealedWork: concealed, PhotoIDs: []int64{photo}}, http.StatusCreated, nil)
	return photo
}

func (tc *testClient) expectCover(caseID, want int64, when string) {
	tc.t.Helper()
	if cover := tc.coverOf(caseID); cover != want {
		tc.t.Fatalf("cover %s = %d, want %d", when, cover, want)
	}
}

func (tc *testClient) chooseOption(proposal store.Proposal, option int) {
	tc.t.Helper()
	tc.anonymous().do(http.MethodPost, "/api/share/"+proposal.ShareToken+"/proposal-reply", store.ProposalReplyInput{Name: "王先生", OptionID: proposal.Options[option].ID}, http.StatusOK, nil)
}

func TestAutomaticCaseCoverStaysOnAGoodPhoto(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	receipt := tc.uploadPhoto(caseID).ID
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/expenses", caseID), store.ExpenseInput{SpentOn: "2026-12-01", Payee: "建材行", Amount: 100, PhotoIDs: []int64{receipt}}, http.StatusCreated, nil)
	defect := tc.uploadPhoto(caseID).ID
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/punch-items", caseID), store.PunchItemInput{Location: "客廳", Description: "刮傷", PhotoIDs: []int64{defect}}, http.StatusCreated, nil)
	tc.logPhoto(caseID, true)
	tc.expectCover(caseID, 0, "with only a receipt, a defect and concealed work")

	first := tc.logPhoto(caseID, false)
	greyWall := tc.logPhoto(caseID, false)
	tc.expectCover(caseID, first, "after more site photos")

	wood, white, whiteToo := tc.uploadPhoto(caseID).ID, tc.uploadPhoto(caseID).ID, tc.uploadPhoto(caseID).ID
	proposal := tc.sentProposal(caseID, proposalInput(proposalOption("木質", wood), proposalOption("純白", white, whiteToo)))
	tc.expectCover(caseID, wood, "before the client chose")
	tc.do(http.MethodPost, fmt.Sprintf("/api/proposals/%d/in-person-choice", proposal.ID), store.ProposalInPersonChoiceInput{OptionID: proposal.Options[1].ID}, http.StatusOK, nil)
	tc.expectCover(caseID, white, "after the client chose in person")
	tc.chooseOption(proposal, 1)
	tc.expectCover(caseID, white, "after the client chose on the link")

	tc.logPhoto(caseID, false)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/before-after", caseID), store.BeforeAfterPairInput{Space: "客廳", BeforePhotoID: first, AfterPhotoID: greyWall}, http.StatusCreated, nil)
	tc.sentProposal(caseID, proposalInput(proposalOption("廚房", tc.uploadPhoto(caseID).ID)))
	tc.expectCover(caseID, white, "after new site photos and another open proposal")

	if choices := tc.coverChoices(caseID); choices.Mode != store.CoverAuto {
		t.Fatalf("choices = %+v", choices)
	}
}

func TestAutomaticCaseCoverNeverShowsASchemeTheClientPassedOver(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	passedOver := tc.uploadPhoto(caseID).ID
	chosen := proposalOption("純白")
	proposal := tc.sentProposal(caseID, proposalInput(proposalOption("木質", passedOver), chosen))
	tc.expectCover(caseID, passedOver, "before the client chose")
	tc.chooseOption(proposal, 1)
	tc.expectCover(caseID, 0, "once the chosen scheme has no photo")
	before := tc.logPhoto(caseID, false)
	tc.expectCover(caseID, before, "with a first site photo")
	after := tc.logPhoto(caseID, false)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/before-after", caseID), store.BeforeAfterPairInput{Space: "客廳", BeforePhotoID: before, AfterPhotoID: after}, http.StatusCreated, nil)
	tc.expectCover(caseID, after, "with a finished photo")
}

func TestCaseCoverTheDesignerPickedStays(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	tc.logPhoto(caseID, false)
	second := tc.logPhoto(caseID, false)
	if c := tc.setCover(caseID, second, http.StatusOK); c.CoverPhotoID != second {
		t.Fatalf("picked cover = %d", c.CoverPhotoID)
	}
	uploaded := tc.uploadPhoto(caseID).ID
	tc.setCover(caseID, uploaded, http.StatusOK)
	choices := tc.coverChoices(caseID)
	if choices.Mode != store.CoverPicked || len(choices.Photos) != 3 || choices.Photos[0].ID != uploaded || choices.Photos[1].ID != second || choices.Photos[1].TakenOn != "2026-12-01" {
		t.Fatalf("uploaded cover: choices = %+v", choices)
	}
	tc.sentProposal(caseID, proposalInput(proposalOption("木質", tc.uploadPhoto(caseID).ID)))
	tc.expectCover(caseID, uploaded, "after a proposal")
	tc.setCover(caseID, 0, http.StatusOK)
	tc.expectCover(caseID, 0, "turned off")
	if mode := tc.coverChoices(caseID).Mode; mode != store.CoverNone {
		t.Fatalf("mode = %s", mode)
	}
	empty := tc.newCase("李宅")
	only := tc.logPhoto(empty, false)
	tc.setCover(empty, 0, http.StatusOK)
	tc.setCover(empty, nil, http.StatusOK)
	tc.expectCover(empty, only, "back to automatic")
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
