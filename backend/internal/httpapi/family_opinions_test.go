package httpapi

import (
	"encoding/json"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) seenSelection(token string, id int64) string {
	tc.t.Helper()
	shown := tc.anonymous().shareView(token).Selections
	index := slices.IndexFunc(shown, func(selection store.Selection) bool { return selection.ID == id })
	if index < 0 {
		tc.t.Fatalf("selection %d is not on the page", id)
	}
	return shown[index].Fingerprint
}

func (tc *testClient) saySelectionOpinion(token string, id int64, member, comment string) []store.FamilyOpinion {
	tc.t.Helper()
	return tc.selectionOpinion(token, store.SelectionOpinionInput{Member: member, Seen: tc.seenSelection(token, id), Liked: []int64{id}, Comment: comment})
}

func (tc *testClient) selectionOpinion(token string, input store.SelectionOpinionInput) []store.FamilyOpinion {
	tc.t.Helper()
	var said shareFamily
	tc.anonymous().do(http.MethodPost, "/api/share/"+token+"/selection-opinion", input, http.StatusOK, &said)
	return said.Family
}

func (tc *testClient) proposalOpinion(token string, input store.ProposalOpinionInput) []store.FamilyOpinion {
	tc.t.Helper()
	var said shareFamily
	tc.anonymous().do(http.MethodPost, "/api/share/"+token+"/proposal-opinion", input, http.StatusOK, &said)
	return said.Family
}

func (tc *testClient) familyOpinions(caseID int64) []store.FamilyOpinion {
	tc.t.Helper()
	var opinions []store.FamilyOpinion
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/family-opinions", caseID), nil, http.StatusOK, &opinions)
	return opinions
}

func saidOnSelections(opinions []store.FamilyOpinion) []string {
	said := []string{}
	for _, opinion := range opinions {
		said = append(said, fmt.Sprintf("%s %d %s%s", opinion.Member, opinion.SelectionID, opinion.Reaction, opinion.Comment))
	}
	return slices.Sorted(slices.Values(said))
}

func expectSaid(t *testing.T, when string, opinions []store.FamilyOpinion, want ...string) {
	t.Helper()
	slices.Sort(want)
	if got := saidOnSelections(opinions); !slices.Equal(got, want) {
		t.Fatalf("%s: opinions = %q, want %q", when, got, want)
	}
}

func TestFamilyOpinionsOnSelectionsAreSeenByAllAndDecideNothing(t *testing.T) {
	t.Parallel()
	sc := newSelectionCase(t)
	grey := sc.addSelection(sc.caseID, store.SelectionInput{Location: "客廳", Item: "地磚", Spec: "霧面灰"})
	white := sc.addSelection(sc.caseID, store.SelectionInput{Location: "客廳", Item: "地磚", Spec: "亮面白"})
	before := sc.seenSelection(sc.link, grey.ID)

	sc.saySelectionOpinion(sc.link, grey.ID, " 太太 ", "好清")
	wife := []string{fmt.Sprintf("太太 %d like", grey.ID), fmt.Sprintf("太太 %d 好清", grey.ID)}
	expectSaid(t, "second person", sc.saySelectionOpinion(sc.link, white.ID, "先生", ""), append(wife, fmt.Sprintf("先生 %d like", white.ID))...)

	view := sc.anonymous().shareView(sc.link)
	expectSaid(t, "anyone with the link", view.Family, append(wife, fmt.Sprintf("先生 %d like", white.ID))...)
	if view.Selections[0].Status != store.SelectionDraft || view.Selections[0].Fingerprint != before {
		t.Fatalf("an opinion changed the selection: %+v", view.Selections[0])
	}

	expectSaid(t, "changed her mind", sc.selectionOpinion(sc.link, store.SelectionOpinionInput{Member: "太太", Seen: before, Liked: []int64{white.ID, white.ID}}),
		fmt.Sprintf("太太 %d like", white.ID), fmt.Sprintf("先生 %d like", white.ID))

	sc.answer(http.StatusOK, confirmRequest{Choices: []int64{white.ID}})
	if shown := sc.anonymous().shareView(sc.link).Family; len(shown) != 0 {
		t.Fatalf("opinions still shown to the family after the decision: %+v", shown)
	}
	expectSaid(t, "designer after the decision", sc.familyOpinions(sc.caseID), fmt.Sprintf("太太 %d like", white.ID), fmt.Sprintf("先生 %d like", white.ID))
	sc.anonymous().do(http.MethodPost, "/api/share/"+sc.link+"/selection-opinion", store.SelectionOpinionInput{Member: "媽媽", Seen: before, Liked: []int64{grey.ID}}, http.StatusConflict, nil)

	expectSaid(t, "taken back", sc.takeBack(white.ID).Family, fmt.Sprintf("太太 %d like", white.ID), fmt.Sprintf("先生 %d like", white.ID))
}

func TestFamilyOpinionsFollowWhatTheDesignerChanges(t *testing.T) {
	t.Parallel()
	sc := newSelectionCase(t)
	grey := sc.addSelection(sc.caseID, store.SelectionInput{Location: "客廳", Item: "地磚", Spec: "霧面灰"})
	white := sc.addSelection(sc.caseID, store.SelectionInput{Location: "客廳", Item: "地磚", Spec: "亮面白"})
	seen := sc.seenSelection(sc.link, grey.ID)
	sc.selectionOpinion(sc.link, store.SelectionOpinionInput{Member: "太太", Seen: seen, Liked: []int64{grey.ID, white.ID}, Comment: "都可以"})
	edit := func(selection store.Selection, spec, note string) {
		sc.do(http.MethodPut, fmt.Sprintf("/api/selections/%d", selection.ID), store.SelectionInput{Location: "客廳", Item: "地磚", Spec: spec, Note: note}, http.StatusOK, nil)
	}

	edit(grey, "霧面灰", "錯縫貼")
	expectSaid(t, "note changed", sc.familyOpinions(sc.caseID), fmt.Sprintf("太太 %d like", grey.ID), fmt.Sprintf("太太 %d like", white.ID), fmt.Sprintf("太太 %d 都可以", grey.ID))
	sc.anonymous().do(http.MethodPost, "/api/share/"+sc.link+"/selection-opinion", store.SelectionOpinionInput{Member: "先生", Seen: seen, Liked: []int64{grey.ID}}, http.StatusConflict, nil)

	edit(grey, "霧面米", "錯縫貼")
	expectSaid(t, "another tile", sc.familyOpinions(sc.caseID), fmt.Sprintf("太太 %d like", white.ID), fmt.Sprintf("太太 %d 都可以", grey.ID))

	sc.do(http.MethodDelete, fmt.Sprintf("/api/selections/%d", grey.ID), nil, http.StatusNoContent, nil)
	expectSaid(t, "option gone", sc.familyOpinions(sc.caseID), fmt.Sprintf("太太 %d like", white.ID), fmt.Sprintf("太太 %d 都可以", white.ID))
}

func TestFamilyOpinionsOnAProposalEndWithItsVersion(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	first := tc.sentProposal(caseID, proposalInput(proposalOption("木質", tc.uploadPhoto(caseID).ID), proposalOption("純白", tc.uploadPhoto(caseID).ID)))
	wood, photo := first.Options[0].ID, first.Options[0].Sections[0].Items[0].ID
	said := tc.proposalOpinion(first.ShareToken, store.ProposalOpinionInput{Member: "太太", Liked: []int64{wood}, Comment: "沙發淺一點",
		Reactions: []store.ProposalReactionInput{{ItemID: photo, Reaction: store.ProposalDisliked}}})
	if len(said) != 3 || said[0].OptionID != wood || said[1].ItemID != photo || said[1].Reaction != store.ProposalDisliked || said[2].Comment != "沙發淺一點" {
		t.Fatalf("opinions = %+v", said)
	}
	view := tc.anonymous().shareView(first.ShareToken)
	if len(view.Family) != 3 || view.Proposal.Status != store.ProposalSent || view.Proposal.Options[0].Sections[0].Items[0].Reaction != "" {
		t.Fatalf("an opinion must not answer the proposal: %+v", view)
	}

	second := tc.proposalAction(first.ID, "revise", http.StatusOK)
	second = tc.proposalAction(second.ID, "send", http.StatusOK)
	if old, fresh := tc.anonymous().shareView(first.ShareToken).Family, tc.anonymous().shareView(second.ShareToken).Family; len(old)+len(fresh) != 0 {
		t.Fatalf("a new version starts fresh: old %+v, new %+v", old, fresh)
	}
	tc.anonymous().do(http.MethodPost, "/api/share/"+first.ShareToken+"/proposal-opinion", store.ProposalOpinionInput{Member: "太太"}, http.StatusConflict, nil)
	if kept := tc.familyOpinions(caseID); len(kept) != 3 || kept[0].ProposalID != first.ID {
		t.Fatalf("the designer keeps the earlier version's opinions: %+v", kept)
	}

	tc.anonymous().do(http.MethodPost, "/api/share/"+second.ShareToken+"/proposal-reply", store.ProposalReplyInput{Name: "林小姐", OptionID: second.Options[0].ID}, http.StatusOK, nil)
	tc.anonymous().do(http.MethodPost, "/api/share/"+second.ShareToken+"/proposal-opinion", store.ProposalOpinionInput{Member: "太太"}, http.StatusConflict, nil)
}

func TestFamilyOpinionsRefuseWhatIsNotOnTheLink(t *testing.T) {
	t.Parallel()
	sc := newSelectionCase(t)
	tile := sc.addSelection(sc.caseID, store.SelectionInput{Item: "地磚", Spec: "霧面灰"})
	paint := sc.addSelection(sc.caseID, store.SelectionInput{Item: "乳膠漆", Spec: "百合白"})
	seen := sc.seenSelection(sc.link, tile.ID)
	proposal := sc.sentProposal(sc.caseID, proposalInput(proposalOption("木質", sc.uploadPhoto(sc.caseID).ID)))
	other := sc.sentProposal(sc.caseID, proposalInput(proposalOption("純白", sc.uploadPhoto(sc.caseID).ID)))
	client := sc.anonymous()
	mark := func(itemID int64, reaction string) store.ProposalOpinionInput {
		return store.ProposalOpinionInput{Member: "太太", Reactions: []store.ProposalReactionInput{{ItemID: itemID, Reaction: reaction}}}
	}
	for name, tt := range map[string]struct {
		path  string
		input any
	}{
		"another item":           {sc.link + "/selection-opinion", store.SelectionOpinionInput{Member: "太太", Seen: seen, Liked: []int64{paint.ID}}},
		"nobody":                 {sc.link + "/selection-opinion", store.SelectionOpinionInput{Member: " \n", Seen: seen}},
		"a long name":            {sc.link + "/selection-opinion", store.SelectionOpinionInput{Member: strings.Repeat("名", 13), Seen: seen}},
		"a selection link":       {sc.link + "/proposal-opinion", store.ProposalOpinionInput{Member: "太太"}},
		"a proposal link":        {proposal.ShareToken + "/selection-opinion", store.SelectionOpinionInput{Member: "太太", Seen: seen}},
		"option of another one":  {proposal.ShareToken + "/proposal-opinion", store.ProposalOpinionInput{Member: "太太", Liked: []int64{other.Options[0].ID}}},
		"no option":              {proposal.ShareToken + "/proposal-opinion", store.ProposalOpinionInput{Member: "太太", Liked: []int64{0}}},
		"photo of another one":   {proposal.ShareToken + "/proposal-opinion", mark(other.Options[0].Sections[0].Items[0].ID, store.ProposalLiked)},
		"an unknown reaction":    {proposal.ShareToken + "/proposal-opinion", mark(proposal.Options[0].Sections[0].Items[0].ID, "love")},
		"an unknown field":       {proposal.ShareToken + "/proposal-opinion", map[string]any{"member": "太太", "ip": "1.2.3.4"}},
		"more than the body cap": {proposal.ShareToken + "/proposal-opinion", map[string]any{"member": strings.Repeat("a", maxJSONBytes)}},
	} {
		if status := client.postStatus("/api/share/"+tt.path, tt.input); status != http.StatusBadRequest {
			t.Errorf("%s: status %d, want 400", name, status)
		}
	}
	for i := range 8 {
		sc.saySelectionOpinion(sc.link, tile.ID, fmt.Sprintf("家人 %d", i), "")
	}
	if status := client.postStatus("/api/share/"+sc.link+"/selection-opinion", store.SelectionOpinionInput{Member: "第九位", Seen: seen, Liked: []int64{tile.ID}}); status != http.StatusBadRequest {
		t.Errorf("ninth member: status %d", status)
	}
	if status := client.postStatus("/api/share/"+sc.link+"/selection-opinion", store.SelectionOpinionInput{Member: "家人 0", Seen: seen}); status != http.StatusOK {
		t.Errorf("a member of a full link can still change their mind: status %d", status)
	}

	sc.do(http.MethodDelete, "/api/share-links/"+sc.link, nil, http.StatusNoContent, nil)
	if status := client.postStatus("/api/share/"+sc.link+"/selection-opinion", store.SelectionOpinionInput{Member: "太太", Seen: seen, Liked: []int64{tile.ID}}); status != http.StatusNotFound {
		t.Errorf("a closed link: status %d", status)
	}
}

func TestManyFamilyOpinionsNeverBlockTheDecision(t *testing.T) {
	t.Parallel()
	sc := newSelectionCase(t)
	tile := sc.addSelection(sc.caseID, store.SelectionInput{Item: "地磚", Spec: "霧面灰"})
	client := sc.anonymous()
	path := "/api/share/" + sc.link + "/selection-opinion"
	for range shareOpinionsPerLink.burst {
		if status := client.postStatus(path, map[string]any{}); status != http.StatusBadRequest {
			t.Fatalf("inside the burst: status %d", status)
		}
	}
	if status := client.postStatus(path, map[string]any{}); status != http.StatusTooManyRequests {
		t.Fatalf("over the burst: status %d, want 429", status)
	}
	sc.answer(http.StatusOK, confirmRequest{Choices: []int64{tile.ID}})
}

func TestFamilyOpinionsAreOneQuietLineADay(t *testing.T) {
	t.Parallel()
	sc := newSelectionCase(t)
	*sc.clock = time.Date(2026, 11, 30, 2, 0, 0, 0, time.UTC)
	tile := sc.addSelection(sc.caseID, store.SelectionInput{Item: "地磚", Spec: "霧面灰"})
	var before store.CaseWithSummary
	sc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", sc.caseID), nil, http.StatusOK, &before)
	opinionLines := func() []store.Activity {
		var activities []store.Activity
		sc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activities)
		return slices.DeleteFunc(activities, func(activity store.Activity) bool { return activity.Kind != store.ActivitySelectionOpinions })
	}

	sc.saySelectionOpinion(sc.link, tile.ID, "太太", "好清")
	*sc.clock = sc.clock.Add(time.Hour)
	sc.saySelectionOpinion(sc.link, tile.ID, "先生", "")
	lines := opinionLines()
	if len(lines) != 1 || lines[0].Title != "選材的意見" || !strings.Contains(lines[0].By, "太太") || !strings.Contains(lines[0].By, "先生") || !lines[0].At.Equal(*sc.clock) {
		t.Fatalf("lines = %+v", lines)
	}
	*sc.clock = sc.clock.Add(24 * time.Hour)
	sc.saySelectionOpinion(sc.link, tile.ID, "太太", "好清")
	if lines = opinionLines(); len(lines) != 1 {
		t.Fatalf("saying the same again made a new line: %+v", lines)
	}

	var after store.CaseWithSummary
	sc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", sc.caseID), nil, http.StatusOK, &after)
	if !after.UpdatedAt.Equal(before.UpdatedAt) {
		t.Fatalf("an opinion moved the case from %v to %v", before.UpdatedAt, after.UpdatedAt)
	}
}

func TestDeletingACaseDeletesItsFamilyOpinions(t *testing.T) {
	t.Parallel()
	sc := newSelectionCase(t)
	tile := sc.addSelection(sc.caseID, store.SelectionInput{Item: "地磚", Spec: "霧面灰"})
	sc.saySelectionOpinion(sc.link, tile.ID, "太太", "好清")
	sc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", sc.caseID), nil, http.StatusOK, nil)
	sc.do(http.MethodDelete, fmt.Sprintf("/api/cases/%d", sc.caseID), nil, http.StatusNoContent, nil)
	if rows := string(backupTablesOf(t, sc.rawExport())["family_opinions"]); rows != "[]" && rows != "" && rows != "null" {
		t.Fatalf("family opinions left behind: %s", rows)
	}
}

func (tc *testClient) postStatus(path string, input any) int {
	tc.t.Helper()
	body, err := json.Marshal(input)
	if err != nil {
		tc.t.Fatal(err)
	}
	return tc.writeStatus(shareWrite{method: http.MethodPost, path: path, body: string(body)})
}
