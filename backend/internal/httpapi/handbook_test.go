package httpapi

import (
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) handbook(caseID int64) store.Handbook {
	tc.t.Helper()
	var book store.Handbook
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/handbook", caseID), nil, http.StatusOK, &book)
	return book
}

func (tc *testClient) chooseHandbook(caseID int64, input store.HandbookChoicesInput, wantStatus int) store.Handbook {
	tc.t.Helper()
	var book store.Handbook
	var into any
	if wantStatus == http.StatusOK {
		into = &book
	}
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/handbook", caseID), input, wantStatus, into)
	return book
}

func (tc *testClient) issueHandbook(caseID int64, content string) store.Handbook {
	tc.t.Helper()
	var book store.Handbook
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/handbook/issue", caseID), store.HandbookIssueInput{Content: content}, http.StatusOK, &book)
	return book
}

func TestHandbookChoicesAreRememberedPerCaseAndReader(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID, otherID := tc.newCase("林宅"), tc.newCase("王宅")

	tc.chooseHandbook(caseID, store.HandbookChoicesInput{Audience: store.HandbookForClient, HiddenParts: []string{"outlets", "outlets"}, HiddenRooms: []string{" 後陽台 ", ""}, WithOpen: true}, http.StatusOK)
	tc.chooseHandbook(caseID, store.HandbookChoicesInput{Audience: store.HandbookForCrew, HiddenParts: []string{"furnishings"}}, http.StatusOK)

	book := tc.handbook(caseID)
	if !slices.Equal(book.Client.HiddenParts, []string{"outlets"}) || !slices.Equal(book.Client.HiddenRooms, []string{"後陽台"}) || !book.Client.WithOpen {
		t.Fatalf("client copy = %+v", book.Client)
	}
	if !slices.Equal(book.Crew.HiddenParts, []string{"furnishings"}) || len(book.Crew.HiddenRooms) != 0 || book.Crew.WithOpen {
		t.Fatalf("crew copy = %+v", book.Crew)
	}
	if other := tc.handbook(otherID); len(other.Client.HiddenParts) != 0 || other.Client.HiddenRooms == nil || other.Version != 0 {
		t.Fatalf("another case = %+v", other)
	}

	for name, bad := range map[string]store.HandbookChoicesInput{
		"nobody":       {},
		"unknown part": {Audience: store.HandbookForClient, HiddenParts: []string{"prices"}},
		"a long room":  {Audience: store.HandbookForClient, HiddenRooms: []string{strings.Repeat("房", 200)}},
	} {
		t.Run(name, func(t *testing.T) { tc.chooseHandbook(caseID, bad, http.StatusBadRequest) })
	}
	tc.chooseHandbook(999999, store.HandbookChoicesInput{Audience: store.HandbookForClient}, http.StatusNotFound)
	tc.do(http.MethodGet, "/api/cases/999999/handbook", nil, http.StatusNotFound, nil)
	tc.anonymous().do(http.MethodGet, fmt.Sprintf("/api/cases/%d/handbook", caseID), nil, http.StatusUnauthorized, nil)
}

func TestHandbookVersionFollowsItsContent(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")

	first := tc.issueHandbook(caseID, "a1")
	if first.Version != 1 || first.IssuedOn == "" || first.Content != "a1" {
		t.Fatalf("first = %+v", first)
	}
	tc.chooseHandbook(caseID, store.HandbookChoicesInput{Audience: store.HandbookForCrew, WithOpen: true}, http.StatusOK)
	if again := tc.issueHandbook(caseID, "a1"); again.Version != 1 || !again.Crew.WithOpen {
		t.Fatalf("the same content became %+v", again)
	}
	if changed := tc.issueHandbook(caseID, "b2"); changed.Version != 2 {
		t.Fatalf("changed content = %+v", changed)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/handbook/issue", caseID), store.HandbookIssueInput{}, http.StatusBadRequest, nil)
}

func TestHandbookCoverIsTheCoverOfTheCase(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	if book := tc.handbook(caseID); book.CoverPhotoID != 0 {
		t.Fatalf("no photos yet: %+v", book)
	}
	photo := tc.uploadPhoto(caseID).ID
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/cover", caseID), store.CaseCoverInput{PhotoID: &photo}, http.StatusOK, nil)
	if book := tc.handbook(caseID); book.CoverPhotoID != photo {
		t.Fatalf("cover = %d, want %d", book.CoverPhotoID, photo)
	}
}
