package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"sync"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) selectionsFromProposal(proposalID int64, wantStatus int, items ...store.ProposalSelectionItemInput) []store.ProposalSelection {
	tc.t.Helper()
	var made []store.ProposalSelection
	var out any = &made
	if wantStatus != http.StatusOK {
		out = nil
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/proposals/%d/selections", proposalID), store.ProposalSelectionsInput{Items: items}, wantStatus, out)
	return made
}

func (tc *testClient) madeSelections(proposalID int64) []store.ProposalSelection {
	tc.t.Helper()
	var made []store.ProposalSelection
	tc.do(http.MethodGet, fmt.Sprintf("/api/proposals/%d/selections", proposalID), nil, http.StatusOK, &made)
	return made
}

func (tc *testClient) caseSelections(caseID int64) []store.Selection {
	tc.t.Helper()
	var selections []store.Selection
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/selections", caseID), nil, http.StatusOK, &selections)
	return selections
}

func (tc *testClient) answerProposal(proposal store.Proposal, option int) {
	tc.t.Helper()
	tc.anonymous().do(http.MethodPost, "/api/share/"+proposal.ShareToken+"/proposal-reply", store.ProposalReplyInput{Name: "沈小姐", OptionID: proposal.Options[option].ID}, http.StatusOK, nil)
}

func (tc *testClient) askNewProposal(proposal store.Proposal, comment string) {
	tc.t.Helper()
	tc.anonymous().do(http.MethodPost, "/api/share/"+proposal.ShareToken+"/proposal-reply", store.ProposalReplyInput{Name: "沈小姐", AsksChange: true, Comment: comment}, http.StatusOK, nil)
}

func materialOption(name string, items ...store.ProposalItemInput) store.ProposalOptionInput {
	return store.ProposalOptionInput{Name: name, Sections: []store.ProposalSectionInput{{Name: "客廳", Items: items}}}
}

func TestChosenProposalMaterialsBecomeDraftSelectionsOnce(t *testing.T) {
	t.Parallel()
	tc, dir := newPhotoDirClient(t)
	caseID := tc.newCase("沈宅")
	floor, sofa, plain := tc.uploadPhoto(caseID).ID, tc.uploadPhoto(caseID).ID, tc.uploadPhoto(caseID).ID
	items := []store.ProposalItemInput{{PhotoID: floor, Title: "木地板", Spec: "淺橡木 18 公分"}, {PhotoID: sofa, Title: "布沙發"}, {PhotoID: plain}}
	sent := tc.sentProposal(caseID, proposalInput(materialOption("木質", items...), materialOption("石材", items...)))
	chosen, other := sent.Options[0].Sections[0].Items, sent.Options[1].Sections[0].Items
	wood := store.ProposalSelectionItemInput{ItemID: chosen[0].ID, Name: "改名無效", Trade: " 木作 "}
	tc.selectionsFromProposal(sent.ID, http.StatusConflict, wood)
	tc.answerProposal(sent, 0)
	proposalPath := fmt.Sprintf("/api/proposals/%d", sent.ID)
	locked := tc.rawGet(proposalPath)

	tc.selectionsFromProposal(sent.ID, http.StatusBadRequest)
	tc.selectionsFromProposal(sent.ID, http.StatusBadRequest, wood, store.ProposalSelectionItemInput{ItemID: other[0].ID})
	tc.selectionsFromProposal(sent.ID, http.StatusBadRequest, wood, store.ProposalSelectionItemInput{ItemID: chosen[2].ID, Name: " "})
	tc.selectionsFromProposal(sent.ID, http.StatusBadRequest, store.ProposalSelectionItemInput{ItemID: chosen[2].ID, Name: strings.Repeat("長", 61)})
	tc.selectionsFromProposal(999999, http.StatusNotFound, wood)
	if got := tc.caseSelections(caseID); len(got) != 0 || fileCount(t, dir) != 3 {
		t.Fatalf("a refused request left selections %+v, files = %d", got, fileCount(t, dir))
	}

	made := tc.selectionsFromProposal(sent.ID, http.StatusOK, wood, wood, store.ProposalSelectionItemInput{ItemID: chosen[1].ID})
	selections := tc.caseSelections(caseID)
	if len(made) != 2 || len(selections) != 2 || made[0].ItemID != chosen[0].ID || made[0].SelectionID != selections[0].ID {
		t.Fatalf("made = %+v, selections = %+v", made, selections)
	}
	first, second := selections[0], selections[1]
	if first.Location != "客廳" || first.Item != "木地板" || first.Spec != "淺橡木 18 公分" || first.Trade != "木作" || first.Status != store.SelectionDraft ||
		len(first.PhotoIDs) != 1 || first.PhotoIDs[0] == floor || second.Item != "布沙發" || second.Spec != "同提案照片" {
		t.Fatalf("selections = %+v", selections)
	}

	again := tc.selectionsFromProposal(sent.ID, http.StatusOK, wood, store.ProposalSelectionItemInput{ItemID: chosen[2].ID, Name: "吊燈"})
	if len(again) != 3 || len(tc.madeSelections(sent.ID)) != 3 || len(tc.caseSelections(caseID)) != 3 || fileCount(t, dir) != 6 {
		t.Fatalf("again = %+v, files = %d", again, fileCount(t, dir))
	}
	if after := tc.rawGet(proposalPath); after != locked {
		t.Fatalf("the locked proposal changed:\n%s\n%s", locked, after)
	}

	tc.do(http.MethodDelete, fmt.Sprintf("/api/selections/%d", second.ID), nil, http.StatusNoContent, nil)
	if left := tc.madeSelections(sent.ID); len(left) != 2 {
		t.Fatalf("a deleted selection can be made again: %+v", left)
	}

	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", caseID), nil, http.StatusOK, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusNoContent, nil)
	if fileCount(t, dir) != 0 {
		t.Fatalf("files left after deleting the case = %d", fileCount(t, dir))
	}
}

func TestProposalSelectionsSurviveDoubleTapsAndNewVersions(t *testing.T) {
	t.Parallel()
	tc, dir := newPhotoDirClient(t)
	caseID := tc.newCase("沈宅")
	floor, sofa := tc.uploadPhoto(caseID).ID, tc.uploadPhoto(caseID).ID
	first := tc.sentProposal(caseID, proposalInput(materialOption("木質",
		store.ProposalItemInput{PhotoID: floor, Title: "木地板", Spec: "淺橡木"}, store.ProposalItemInput{PhotoID: sofa, Title: "布沙發", Spec: "米白"})))
	tc.answerProposal(first, 0)
	pick := func(proposal store.Proposal) []store.ProposalSelectionItemInput {
		picked := []store.ProposalSelectionItemInput{}
		for _, item := range proposal.Options[0].Sections[0].Items {
			picked = append(picked, store.ProposalSelectionItemInput{ItemID: item.ID})
		}
		return picked
	}
	tc.useProductionPool()
	var taps sync.WaitGroup
	for range 4 {
		taps.Go(func() { tc.selectionsFromProposal(first.ID, http.StatusOK, pick(first)...) })
	}
	taps.Wait()
	if got := tc.caseSelections(caseID); len(got) != 2 || fileCount(t, dir) != 4 {
		t.Fatalf("selections = %+v, files = %d", got, fileCount(t, dir))
	}

	draft := tc.proposalAction(first.ID, "revise", http.StatusOK)
	tc.do(http.MethodPut, fmt.Sprintf("/api/proposals/%d", draft.ID), proposalInput(materialOption("木質",
		store.ProposalItemInput{PhotoID: floor, Title: "木地板", Spec: "淺橡木"}, store.ProposalItemInput{PhotoID: sofa, Title: "布沙發", Spec: "深灰"})), http.StatusOK, nil)
	second := tc.proposalAction(draft.ID, "send", http.StatusOK)
	tc.selectionsFromProposal(first.ID, http.StatusConflict, pick(first)...)
	tc.answerProposal(second, 0)
	if carried := tc.madeSelections(second.ID); len(carried) != 1 || carried[0].ItemID != second.Options[0].Sections[0].Items[0].ID {
		t.Fatalf("carried over = %+v", carried)
	}
	tc.selectionsFromProposal(second.ID, http.StatusOK, pick(second)...)
	if got := tc.caseSelections(caseID); len(got) != 3 || got[2].Spec != "深灰" {
		t.Fatalf("selections after version 2 = %+v", got)
	}
}

func TestProposalAndLibraryShareMaterials(t *testing.T) {
	t.Parallel()
	tc, dir := newPhotoDirClient(t)
	caseID := tc.newCase("沈宅")
	input := grayTile()
	input.PhotoIDs = []int64{uploadedPhotoID(tc, "/api/material-photos"), uploadedPhotoID(tc, "/api/material-photos")}
	tile := tc.newMaterial(input)
	path := func(materialID int64) string {
		return fmt.Sprintf("/api/cases/%d/proposal-item-from-material/%d", caseID, materialID)
	}
	raw := string(tc.raw(http.MethodPost, path(tile.ID)).Body)
	if strings.Contains(raw, "大同建材") || strings.Contains(raw, "1800") || strings.Contains(raw, "交期") {
		t.Fatalf("vendor, price or note reached the proposal: %s", raw)
	}
	var item store.ProposalItemInput
	tc.do(http.MethodPost, path(tile.ID), nil, http.StatusOK, &item)
	if item.Title != "地磚" || item.Spec != "冠軍 60x60 霧面灰" || item.PhotoID == 0 || fileCount(t, dir) != 4 {
		t.Fatalf("item = %+v, files = %d", item, fileCount(t, dir))
	}
	tc.do(http.MethodPost, path(tc.newMaterial(store.MaterialInput{Name: "沒照片"}).ID), nil, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, path(999999), nil, http.StatusNotFound, nil)

	sofa := store.ProposalItemInput{PhotoID: tc.uploadPhoto(caseID).ID, Title: "布沙發"}
	unnamed := store.ProposalItemInput{PhotoID: tc.uploadPhoto(caseID).ID}
	sent := tc.sentProposal(caseID, proposalInput(materialOption("木質", item, sofa, unnamed)))
	tc.answerProposal(sent, 0)
	items := sent.Options[0].Sections[0].Items
	save := func(itemID int64, wantStatus int) store.SavedMaterial {
		var saved store.SavedMaterial
		var out any = &saved
		if wantStatus >= http.StatusBadRequest {
			out = nil
		}
		tc.do(http.MethodPost, fmt.Sprintf("/api/proposal-items/%d/material", itemID), store.SelectionTradeInput{Trade: "家具"}, wantStatus, out)
		return saved
	}
	if same := save(items[0].ID, http.StatusOK); same.Material.ID != tile.ID {
		t.Fatalf("saved = %+v", same)
	}
	created := save(items[1].ID, http.StatusCreated)
	if created.Material.Name != "布沙發" || created.Material.Spec != "" || created.Material.Trade != "家具" || len(created.Material.PhotoIDs) != 1 {
		t.Fatalf("created = %+v", created)
	}
	save(items[2].ID, http.StatusBadRequest)
	save(999999, http.StatusNotFound)

	made := tc.selectionsFromProposal(sent.ID, http.StatusOK, store.ProposalSelectionItemInput{ItemID: items[1].ID})
	var saved store.SavedMaterial
	tc.do(http.MethodPost, fmt.Sprintf("/api/selections/%d/material", made[0].SelectionID), nil, http.StatusOK, &saved)
	if saved.Material.ID != created.Material.ID {
		t.Fatalf("the selection was saved as another material: %+v", saved)
	}
}

func TestOnePhotoInTwoSpacesGivesEachSelectionItsOwnPhoto(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("沈宅")
	floor := store.ProposalItemInput{PhotoID: tc.uploadPhoto(caseID).ID, Title: "木地板", Spec: "淺橡木"}
	option := materialOption("木質", floor)
	option.Sections = append(option.Sections, store.ProposalSectionInput{Name: "主臥", Items: []store.ProposalItemInput{floor}})
	sent := tc.sentProposal(caseID, proposalInput(option))
	tc.answerProposal(sent, 0)
	sections := sent.Options[0].Sections
	tc.selectionsFromProposal(sent.ID, http.StatusOK, store.ProposalSelectionItemInput{ItemID: sections[0].Items[0].ID}, store.ProposalSelectionItemInput{ItemID: sections[1].Items[0].ID})
	selections := tc.caseSelections(caseID)
	if len(selections) != 2 || selections[1].Location != "主臥" || len(selections[0].PhotoIDs) != 1 || len(selections[1].PhotoIDs) != 1 || selections[0].PhotoIDs[0] == selections[1].PhotoIDs[0] {
		t.Fatalf("selections = %+v", selections)
	}
}
