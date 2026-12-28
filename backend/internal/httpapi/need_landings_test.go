package httpapi

import (
	"fmt"
	"net/http"
	"slices"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) linkNeed(needID int64, thing store.LandingThing, wantStatus int) store.NeedList {
	tc.t.Helper()
	var list store.NeedList
	target := any(&list)
	if wantStatus != http.StatusOK {
		target = nil
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/needs/%d/landings", needID), store.NeedLandingInput{Kind: thing.Kind, ID: thing.ID, Space: thing.Space, Name: thing.Name}, wantStatus, target)
	return list
}

func (tc *testClient) thingNamed(caseID int64, kind store.LandingKind, name string) store.LandingThing {
	tc.t.Helper()
	things := tc.needs(caseID).Things
	index := slices.IndexFunc(things, func(thing store.LandingThing) bool { return thing.Kind == kind && thing.Name == name })
	if index < 0 {
		tc.t.Fatalf("no %s %q in %+v", kind, name, things)
	}
	return things[index]
}

func (tc *testClient) finalNeeds(caseID int64) ([]store.NeedLeft, int) {
	tc.t.Helper()
	var design store.FinalDesign
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/final-design", caseID), nil, http.StatusOK, &design)
	return design.NeedsLeft, design.NeedsUnlinked
}

func wardrobe(widthCm int) store.CabinetSpec {
	return store.CabinetSpec{Space: "主臥", Name: "衣櫃", Kind: store.CabinetSystem, Form: store.CabinetTall, WidthCm: &widthCm, ToCeiling: true}
}

func TestANeedLandsInEveryKindOfDecision(t *testing.T) {
	t.Parallel()
	tc, caseID := newNeedsCase(t)
	tc.addNeeds(caseID, needInput("主臥", "要放得下冬天的大衣", store.NeedMust))
	tc.addCabinets(caseID, wardrobe(180))
	height := 60
	tc.addOutlets(caseID, store.OutletSpec{Space: "主臥", Kind: "插座", Quantity: 2, Purpose: "床頭", HeightCm: &height})
	tc.addLights(caseID, store.LightSpec{Space: "主臥", Kind: "崁燈", Quantity: 4})
	tc.addDoors(caseID, doorSpec("主臥", "房間門", 90))
	tc.addAircons(caseID, airconSpec("主臥", 3600))
	tc.newSelection(caseID, store.SelectionInput{Location: "主臥", Item: "床頭壁紙", Spec: "米色"})
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/client-items", caseID), map[string]any{"name": "主臥 梳妝台", "quantity": 1, "status": "pending"}, http.StatusCreated, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/furnishings", caseID), store.FurnishingsAddInput{Space: "主臥", Names: []string{"地毯"}}, http.StatusOK, nil)
	tc.uploadDocument(caseID, map[string]string{"title": "主臥立面圖", "category": "drawing"}, "application/pdf", "%PDF-1.4 plan", http.StatusCreated)

	need := tc.needNamed(caseID, "要放得下冬天的大衣")
	things := tc.needs(caseID).Things
	kinds := []store.LandingKind{}
	for _, thing := range things {
		kinds = append(kinds, thing.Kind)
		tc.linkNeed(need.ID, thing, http.StatusOK)
	}
	slices.Sort(kinds)
	if want := []store.LandingKind{"aircon", "cabinet", "door", "drawing", "item", "light", "outlet", "selection", "wish"}; !slices.Equal(kinds, want) {
		t.Fatalf("a need can land in %v, want %v", kinds, want)
	}
	linked := tc.needNamed(caseID, need.Text)
	if len(linked.Landings) != len(things) || linked.Status != store.NeedPlanned {
		t.Fatalf("linked need = %+v", linked)
	}
	for _, landing := range linked.Landings {
		if landing.Gone || landing.Was != nil || landing.Now != nil {
			t.Fatalf("a fresh link is already out of date: %+v", landing)
		}
	}
	tc.linkNeed(need.ID, store.LandingThing{Kind: store.LandingCabinet, ID: 999999}, http.StatusNotFound)
}

func TestLinkingSettlesANeedAndLosingEveryLinkOpensItAgain(t *testing.T) {
	t.Parallel()
	tc, caseID := newNeedsCase(t)
	token := tc.sentNeeds(caseID, needInput("主臥", "衣服要掛得下", store.NeedMust), needInput("客廳", "要好打掃", store.NeedMust), needInput("廚房", "想要中島", store.NeedWant))
	if left, _ := tc.finalNeeds(caseID); len(left) != 0 {
		t.Fatalf("needs the client has not confirmed are listed: %+v", left)
	}
	tc.confirmNeeds(token, store.NeedsReply{}, http.StatusOK)
	if left, unlinked := tc.finalNeeds(caseID); len(left) != 2 || left[0].Text != "衣服要掛得下" || left[0].Lost || unlinked != 0 {
		t.Fatalf("musts without a landing = %+v and %d by hand", left, unlinked)
	}

	cabinets := tc.addCabinets(caseID, wardrobe(180))
	clothes := tc.needNamed(caseID, "衣服要掛得下")
	list := tc.linkNeed(clothes.ID, tc.thingNamed(caseID, store.LandingCabinet, "衣櫃"), http.StatusOK)
	if list.Awaiting {
		t.Fatal("linking a need asked the client to confirm again")
	}
	tc.setNeedStatus(tc.needNamed(caseID, "要好打掃").ID, store.NeedStatusInput{Status: store.NeedPlanned}, http.StatusOK)
	if left, unlinked := tc.finalNeeds(caseID); len(left) != 0 || unlinked != 1 {
		t.Fatalf("after settling both: %+v and %d by hand", left, unlinked)
	}

	tc.do(http.MethodDelete, fmt.Sprintf("/api/cabinets/%d", cabinets.Cabinets[0].ID), nil, http.StatusOK, nil)
	lost := tc.needNamed(caseID, clothes.Text)
	if lost.Status != store.NeedOpen || len(lost.Landings) != 1 || !lost.Landings[0].Gone || lost.Landings[0].Name != "衣櫃" {
		t.Fatalf("need whose cabinet was deleted = %+v", lost)
	}
	if left, _ := tc.finalNeeds(caseID); len(left) != 1 || !left[0].Lost {
		t.Fatalf("final design after the cabinet was deleted = %+v", left)
	}
	tc.setNeedStatus(clothes.ID, store.NeedStatusInput{Status: store.NeedPlanned}, http.StatusOK)
	if byHand := tc.needNamed(caseID, clothes.Text); byHand.Status != store.NeedPlanned || len(byHand.Landings) != 0 {
		t.Fatalf("ticked by hand after the deletion = %+v", byHand)
	}
}

func TestANeedTellsWhatChangedInTheThingItLandedIn(t *testing.T) {
	t.Parallel()
	tc, caseID := newNeedsCase(t)
	tc.addNeeds(caseID, needInput("主臥", "衣服要掛得下", store.NeedMust))
	need := tc.needNamed(caseID, "衣服要掛得下")
	cabinets := tc.addCabinets(caseID, wardrobe(180))
	tc.linkNeed(need.ID, tc.thingNamed(caseID, store.LandingCabinet, "衣櫃"), http.StatusOK)

	finished := wardrobe(180)
	finished.Door = "霧面白"
	tc.editCabinet(cabinets.Cabinets[0].ID, finished)
	if landing := tc.needNamed(caseID, need.Text).Landings[0]; landing.Was != nil {
		t.Fatalf("filling in a blank counts as a change: %+v", landing)
	}
	finished.WidthCm = new(int)
	*finished.WidthCm = 120
	tc.editCabinet(cabinets.Cabinets[0].ID, finished)
	landing := tc.needNamed(caseID, need.Text).Landings[0]
	if !slices.Equal(landing.Was, []string{"寬 180 cm"}) || !slices.Contains(landing.Now, "寬 120 cm") {
		t.Fatalf("change = %v → %v", landing.Was, landing.Now)
	}
	var checked store.NeedList
	tc.do(http.MethodPost, fmt.Sprintf("/api/need-landings/%d/checked", landing.ID), nil, http.StatusOK, &checked)
	if after := checked.Needs[0]; after.Landings[0].Was != nil || after.Status != store.NeedPlanned {
		t.Fatalf("after looking at the change = %+v", after)
	}
	var unlinked store.NeedList
	tc.do(http.MethodDelete, fmt.Sprintf("/api/need-landings/%d", landing.ID), nil, http.StatusOK, &unlinked)
	if after := unlinked.Needs[0]; after.Status != store.NeedOpen || after.Landings != nil {
		t.Fatalf("after taking the last link away = %+v", after)
	}
	tc.do(http.MethodDelete, fmt.Sprintf("/api/need-landings/%d", landing.ID), nil, http.StatusNotFound, nil)
}

func TestANeedFollowsTheChoiceOfTheClient(t *testing.T) {
	t.Parallel()
	tc, caseID := newNeedsCase(t)
	tc.addNeeds(caseID, needInput("客廳", "地板要耐磨", store.NeedMust))
	need := tc.needNamed(caseID, "地板要耐磨")
	floor := func(spec string) store.SelectionInput {
		return store.SelectionInput{Location: "客廳", Item: "地板", Spec: spec}
	}
	oak, tile := tc.newSelection(caseID, floor("橡木")), tc.newSelection(caseID, floor("石英磚"))
	tc.linkNeed(need.ID, tc.thingNamed(caseID, store.LandingSelection, "地板"), http.StatusOK)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/selections/%d", oak.ID), nil, http.StatusNoContent, nil)
	tc.confirmSelections(caseID, tile.ID)
	landing := tc.needNamed(caseID, need.Text).Landings[0]
	if landing.Gone || landing.Was != nil || !slices.Equal(landing.Facts, []string{"選定：石英磚"}) {
		t.Fatalf("landing after the client chose = %+v", landing)
	}
}

func TestFactsAndSkippedNeedsLandNowhere(t *testing.T) {
	t.Parallel()
	tc, caseID := newNeedsCase(t)
	tc.addNeeds(caseID, needInput("全室", "家裡有養貓", store.NeedFact), needInput("主臥", "更衣室", store.NeedMust))
	tc.addCabinets(caseID, wardrobe(180))
	thing := tc.thingNamed(caseID, store.LandingCabinet, "衣櫃")
	skipped := tc.needNamed(caseID, "更衣室").ID
	tc.setNeedStatus(skipped, store.NeedStatusInput{Status: store.NeedSkipped, Reason: "坪數不夠"}, http.StatusOK)
	tc.linkNeed(skipped, thing, http.StatusConflict)
	tc.linkNeed(tc.needNamed(caseID, "家裡有養貓").ID, thing, http.StatusConflict)
}

func TestAContractDraftListsMustsThatLandedNowhereButTheClientNeverSeesThem(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.contractCase("王小明")
	tc.confirmNeeds(tc.sentNeeds(caseID, needInput("主臥", "衣服要掛得下", store.NeedMust)), store.NeedsReply{}, http.StatusOK)
	draft := tc.startContract(caseID)
	if left := draft.Facts.NeedsLeft; len(left) != 1 || left[0].Text != "衣服要掛得下" {
		t.Fatalf("needs left on the draft = %+v", left)
	}
	if sent := tc.sentContract(caseID, 0); sent.Facts.NeedsLeft != nil {
		t.Fatalf("the sent contract kept %+v", sent.Facts.NeedsLeft)
	}
}
