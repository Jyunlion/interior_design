package httpapi

import (
	"errors"
	"fmt"
	"io/fs"
	"net/http"
	"os"
	"regexp"
	"slices"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) uploadInspiration(content string) int64 {
	tc.t.Helper()
	var uploaded struct {
		ID int64 `json:"id"`
	}
	tc.uploadContentTo("/api/inspiration-photos", content, http.StatusCreated, &uploaded)
	return uploaded.ID
}

func (tc *testClient) addInspirations(input store.InspirationBatchInput) store.InspirationBatchResult {
	tc.t.Helper()
	var result store.InspirationBatchResult
	tc.do(http.MethodPost, "/api/inspirations", input, http.StatusCreated, &result)
	return result
}

func (tc *testClient) listInspirations() []store.Inspiration {
	tc.t.Helper()
	var list inspirationList
	tc.do(http.MethodGet, "/api/inspirations", nil, http.StatusOK, &list)
	return list.Photos
}

func (tc *testClient) inspiration(id int64) store.Inspiration {
	tc.t.Helper()
	for _, photo := range tc.listInspirations() {
		if photo.ID == id {
			return photo
		}
	}
	tc.t.Fatalf("inspiration %d is not in the library", id)
	return store.Inspiration{}
}

func (tc *testClient) newInspiration(content string, tags store.InspirationBatchInput) store.Inspiration {
	tc.t.Helper()
	tags.PhotoIDs = []int64{tc.uploadInspiration(content)}
	tc.addInspirations(tags)
	return tc.inspiration(tags.PhotoIDs[0])
}

func (tc *testClient) proposalItemsFromInspirations(caseID int64, ids ...int64) []store.ProposalItemInput {
	tc.t.Helper()
	var items []store.ProposalItemInput
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/proposal-items-from-inspirations", caseID), store.InspirationPicksInput{IDs: ids}, http.StatusOK, &items)
	return items
}

func (tc *testClient) caseInspirations(caseID int64) []store.CaseInspirationPhoto {
	tc.t.Helper()
	var photos []store.CaseInspirationPhoto
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/inspirations", caseID), nil, http.StatusOK, &photos)
	return photos
}

func (tc *testClient) replyToProposal(proposal store.Proposal, reactions ...string) {
	tc.t.Helper()
	input := store.ProposalReplyInput{Name: "王太太", OptionID: proposal.Options[0].ID}
	for i, reaction := range reactions {
		input.Reactions = append(input.Reactions, store.ProposalReactionInput{ItemID: proposal.Options[0].Sections[0].Items[i].ID, Reaction: reaction})
	}
	tc.anonymous().do(http.MethodPost, "/api/share/"+proposal.ShareToken+"/proposal-reply", input, http.StatusOK, nil)
}

func TestInspirationsAreTaggedTogetherAndTheSamePhotoIsKeptOnce(t *testing.T) {
	t.Parallel()
	tc, dir := newPhotoDirClient(t)
	first, second, twice := tc.uploadInspiration("a"), tc.uploadInspiration("b"), tc.uploadInspiration("b")
	if len(tc.listInspirations()) != 0 {
		t.Fatal("uploads stay out of the library until they are saved")
	}
	batch := store.InspirationBatchInput{PhotoIDs: []int64{first, second, twice}, Room: "living", Styles: []string{"japanese", "cream"}, Note: " 電視牆 ", Source: "雜誌"}
	if result := tc.addInspirations(batch); result != (store.InspirationBatchResult{Added: 2, Duplicate: 1}) {
		t.Fatalf("result = %+v", result)
	}
	if result := tc.addInspirations(batch); result != (store.InspirationBatchResult{}) {
		t.Fatalf("sending the same batch again = %+v", result)
	}
	photos := tc.listInspirations()
	if len(photos) != 2 || fileCount(t, dir) != 2 || photos[0].ID != second || photos[0].Note != "電視牆" || photos[0].Source != "雜誌" || !slices.Equal(photos[0].Styles, []string{"japanese", "cream"}) {
		t.Fatalf("photos = %+v, files = %d", photos, fileCount(t, dir))
	}

	bare := tc.newInspiration("c", store.InspirationBatchInput{})
	again := store.InspirationBatchInput{PhotoIDs: []int64{tc.uploadInspiration("c"), tc.uploadInspiration("a")}, Room: "bath", Styles: []string{"modern"}}
	if result := tc.addInspirations(again); result != (store.InspirationBatchResult{Duplicate: 2}) {
		t.Fatalf("duplicates = %+v", result)
	}
	if filled, kept := tc.inspiration(bare.ID), tc.inspiration(first); filled.Room != "bath" || !slices.Equal(filled.Styles, []string{"modern"}) || kept.Room != "living" || len(kept.Styles) != 2 {
		t.Fatalf("a photo that was already there only gets the tags it lacked: %+v, %+v", filled, kept)
	}

	var tagged inspirationList
	tc.do(http.MethodPost, "/api/inspiration-tags", store.InspirationTagsInput{IDs: []int64{first, second}, Styles: []string{"nordic", "cream"}}, http.StatusOK, &tagged)
	if kept := tc.inspiration(first); kept.Room != "living" || !slices.Equal(kept.Styles, []string{"cream", "japanese", "nordic"}) {
		t.Fatalf("tagging adds styles and leaves the room = %+v", kept)
	}

	path := fmt.Sprintf("/api/inspirations/%d", first)
	var updated store.Inspiration
	tc.do(http.MethodPut, path, store.InspirationInput{Room: "study", Styles: []string{}, Favourite: true}, http.StatusOK, &updated)
	if updated.Room != "study" || len(updated.Styles) != 0 || !updated.Favourite || tc.listInspirations()[0].ID != first {
		t.Fatalf("a favourite comes first: %+v", updated)
	}
	tc.do(http.MethodDelete, path, nil, http.StatusNoContent, nil)
	tc.do(http.MethodDelete, path, nil, http.StatusNotFound, nil)
	tc.do(http.MethodPut, path, store.InspirationInput{}, http.StatusNotFound, nil)
	if fileCount(t, dir) != 2 {
		t.Fatalf("files after delete = %d", fileCount(t, dir))
	}
}

func TestInspirationsRejectBadInput(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	id := tc.uploadInspiration("a")
	for _, bad := range []store.InspirationBatchInput{
		{}, {PhotoIDs: []int64{999}}, {PhotoIDs: []int64{id}, Room: "garage"}, {PhotoIDs: []int64{id}, Styles: []string{"pop"}}, {PhotoIDs: []int64{id}, Styles: []string{"cream", "cream"}},
	} {
		tc.do(http.MethodPost, "/api/inspirations", bad, http.StatusBadRequest, nil)
	}
	tc.do(http.MethodPost, "/api/inspiration-tags", store.InspirationTagsInput{IDs: []int64{id}}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, "/api/inspiration-tags", store.InspirationTagsInput{IDs: []int64{id}, Room: "bath"}, http.StatusNotFound, nil)
	picks := fmt.Sprintf("/api/cases/%d/proposal-items-from-inspirations", caseID)
	tc.do(http.MethodPost, picks, store.InspirationPicksInput{}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, picks, store.InspirationPicksInput{IDs: []int64{id}}, http.StatusNotFound, nil)
	tc.do(http.MethodPost, "/api/photos/999/inspiration", store.InspirationFromPhotoInput{}, http.StatusNotFound, nil)

	receipt := tc.uploadPhoto(caseID).ID
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/expenses", caseID), store.ExpenseInput{SpentOn: "2026-12-10", Payee: "建材行", Amount: 500, PhotoIDs: []int64{receipt}}, http.StatusCreated, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/photos/%d/inspiration", receipt), store.InspirationFromPhotoInput{}, http.StatusNotFound, nil)

	anonymous := tc.anonymous()
	anonymous.do(http.MethodGet, "/api/inspirations", nil, http.StatusUnauthorized, nil)
	anonymous.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/inspirations", caseID), nil, http.StatusUnauthorized, nil)
	anonymous.do(http.MethodPost, picks, store.InspirationPicksInput{IDs: []int64{id}}, http.StatusUnauthorized, nil)
}

func TestInspirationsInAProposalStayWhenTheLibraryOrTheSourceCaseIsDeleted(t *testing.T) {
	t.Parallel()
	tc, _ := newPhotoDirClient(t)
	finished, planned := tc.newCase("完工的林宅"), tc.newCase("新案王宅")
	var sitePhoto struct {
		ID int64 `json:"id"`
	}
	tc.uploadContentTo(fmt.Sprintf("/api/cases/%d/photos", finished), "finished living room", http.StatusCreated, &sitePhoto)
	path := fmt.Sprintf("/api/photos/%d/inspiration", sitePhoto.ID)
	var saved, again store.SavedInspiration
	tc.do(http.MethodPost, path, store.InspirationFromPhotoInput{Room: "living"}, http.StatusCreated, &saved)
	tc.do(http.MethodPost, path, store.InspirationFromPhotoInput{Room: "bath"}, http.StatusOK, &again)
	if photo := tc.inspiration(saved.ID); again.ID != saved.ID || photo.Room != "living" || photo.SourceCaseName != "完工的林宅" {
		t.Fatalf("saved = %+v, again = %+v, photo = %+v", saved, again, photo)
	}

	items := tc.proposalItemsFromInspirations(planned, saved.ID, saved.ID)
	if len(items) != 1 || items[0].Title != "" || items[0].Spec != "" {
		t.Fatalf("items = %+v", items)
	}
	proposal := tc.sentProposal(planned, proposalInput(proposalOption("木質", items[0].PhotoID)))
	if reused := tc.proposalItemsFromInspirations(planned, saved.ID); reused[0].PhotoID != items[0].PhotoID {
		t.Fatal("a photo that is already in this case's proposal is not copied again")
	}

	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", finished), nil, http.StatusOK, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/cases/%d", finished), nil, http.StatusNoContent, nil)
	if photo := tc.inspiration(saved.ID); photo.SourceCaseID != 0 || photo.SourceCaseName != "" {
		t.Fatalf("after deleting the case = %+v", photo)
	}
	tc.photoBytes(fmt.Sprintf("/api/inspiration-photos/%d", saved.ID))

	tc.do(http.MethodDelete, fmt.Sprintf("/api/inspirations/%d", saved.ID), nil, http.StatusNoContent, nil)
	client := tc.anonymous()
	if len(client.photoBytes(fmt.Sprintf("/api/share/%s/photos/%d", proposal.ShareToken, items[0].PhotoID))) == 0 {
		t.Fatal("the client keeps the photo")
	}
	if marks := tc.caseInspirations(planned); len(marks) != 0 {
		t.Fatalf("marks = %+v", marks)
	}
}

func TestInspirationsShowHowClientsReactedAcrossCases(t *testing.T) {
	t.Parallel()
	tc, _ := newPhotoDirClient(t)
	popular, plain := tc.newInspiration("a", store.InspirationBatchInput{}), tc.newInspiration("b", store.InspirationBatchInput{})
	firstCase, secondCase, draftCase := tc.newCase("一案"), tc.newCase("二案"), tc.newCase("三案")
	propose := func(caseID int64) store.ProposalInput {
		items := tc.proposalItemsFromInspirations(caseID, popular.ID, plain.ID)
		return proposalInput(proposalOption("木質", items[0].PhotoID, items[1].PhotoID))
	}
	first := tc.sentProposal(firstCase, propose(firstCase))
	tc.replyToProposal(first, store.ProposalLiked, store.ProposalDisliked)
	revised := tc.proposalAction(first.ID, "revise", http.StatusOK)
	tc.proposalAction(revised.ID, "send", http.StatusOK)
	tc.replyToProposal(tc.sentProposal(secondCase, propose(secondCase)), store.ProposalLiked)
	tc.createProposal(draftCase, propose(draftCase))

	if photo := tc.inspiration(popular.ID); photo.ProposedCases != 2 || photo.LikedByCases != 2 || photo.DislikedByCases != 0 {
		t.Fatalf("popular = %+v", photo)
	}
	if photo := tc.inspiration(plain.ID); photo.ProposedCases != 2 || photo.LikedByCases != 0 || photo.DislikedByCases != 1 {
		t.Fatalf("plain = %+v", photo)
	}
	marks := tc.caseInspirations(firstCase)
	if len(marks) != 2 || marks[0].InspirationID != popular.ID || !marks[0].Liked || !marks[1].Disliked || marks[1].Liked {
		t.Fatalf("marks = %+v", marks)
	}
}

func TestInspirationLibraryHasALimitAndWarnsWithoutConsent(t *testing.T) {
	t.Parallel()
	env := newBackupTestEnv(t)
	env.login()
	caseID := env.newCase("林宅")
	var saved store.SavedInspiration
	env.do(http.MethodPost, fmt.Sprintf("/api/photos/%d/inspiration", env.uploadPhoto(caseID).ID), store.InspirationFromPhotoInput{}, http.StatusCreated, &saved)
	if env.inspiration(saved.ID).WithoutConsent {
		t.Fatal("a client who was never asked is not a refusal")
	}
	now := env.clock.UTC().Format(time.RFC3339)
	if _, err := env.db.Exec(`INSERT INTO client_feedback (case_id, rating, consent_photos, submitted_at, updated_at) VALUES ($1, 5, false, $2, $2)`, caseID, now); err != nil {
		t.Fatal(err)
	}
	if !env.inspiration(saved.ID).WithoutConsent {
		t.Fatal("the client did not agree to show the photos")
	}

	waiting := env.uploadInspiration("waiting")
	if _, err := env.db.Exec(`INSERT INTO inspirations (file_name, content_type, content_hash, created_at, updated_at, saved_at)
		SELECT 'f' || n, 'image/jpeg', 'h' || n, $1, $1, $1 FROM generate_series(1, $2::int) n`, now, store.MaxInspirations-1); err != nil {
		t.Fatal(err)
	}
	env.do(http.MethodPost, "/api/inspirations", store.InspirationBatchInput{PhotoIDs: []int64{waiting}}, http.StatusConflict, nil)
	env.uploadContentTo("/api/inspiration-photos", "more", http.StatusConflict, nil)
}

func TestFrontendInspirationRoomsMatchBackend(t *testing.T) {
	t.Parallel()
	source, err := os.ReadFile("../../../frontend/src/lib/inspirations.ts")
	if errors.Is(err, fs.ErrNotExist) {
		t.Skip("frontend sources are not checked out")
	}
	if err != nil {
		t.Fatal(err)
	}
	rooms := []string{}
	for _, key := range regexp.MustCompile(`\{ key: '(\w+)', label:`).FindAllSubmatch(source, -1) {
		rooms = append(rooms, string(key[1]))
	}
	if !slices.Equal(rooms, store.InspirationRooms) {
		t.Errorf("inspirations.ts lists %v, backend accepts %v", rooms, store.InspirationRooms)
	}
}
