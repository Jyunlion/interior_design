package httpapi

import (
	"fmt"
	"net/http"
	"reflect"
	"slices"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) caseFromIntake(name string, houseType store.IntakeHouseType, areaPing float64) int64 {
	tc.t.Helper()
	intake := tc.newIntake(name, "")
	answers := intakeAnswers()
	answers.HouseType, answers.AreaPing = houseType, areaPing
	tc.anonymous().do(http.MethodPut, "/api/share/"+intake.Token+"/intake", answers, http.StatusOK, nil)
	var c store.Case
	tc.do(http.MethodPost, fmt.Sprintf("/api/client-intakes/%d/case", intake.ID),
		map[string]any{"name": name, "areaPing": areaPing, "budget": answers.Budget}, http.StatusCreated, &c)
	return c.ID
}

func (tc *testClient) startEstimate(caseID int64) store.Estimate {
	tc.t.Helper()
	var estimate store.Estimate
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/estimates", caseID), nil, http.StatusCreated, &estimate)
	return estimate
}

func (tc *testClient) saveEstimate(id int64, input store.EstimateInput, wantStatus int) store.Estimate {
	tc.t.Helper()
	var estimate store.Estimate
	tc.do(http.MethodPut, fmt.Sprintf("/api/estimates/%d", id), input, wantStatus, estimateOut(&estimate, wantStatus))
	return estimate
}

func (tc *testClient) estimateAction(id int64, action string, wantStatus int) store.Estimate {
	tc.t.Helper()
	var estimate store.Estimate
	tc.do(http.MethodPost, fmt.Sprintf("/api/estimates/%d/%s", id, action), nil, wantStatus, estimateOut(&estimate, wantStatus))
	return estimate
}

func estimateOut(estimate *store.Estimate, wantStatus int) any {
	if wantStatus != http.StatusOK {
		return nil
	}
	return estimate
}

func (tc *testClient) estimateSuggestion(caseID, areaMilli int64, houseType store.IntakeHouseType, level domain.EstimateLevel) store.EstimateSuggestion {
	tc.t.Helper()
	var suggestion store.EstimateSuggestion
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/estimate-suggestion?areaMilli=%d&houseType=%s&level=%s", caseID, areaMilli, houseType, level), nil, http.StatusOK, &suggestion)
	return suggestion
}

func manualLine(name string, low, high int64) store.EstimateLine {
	return store.EstimateLine{Name: name, Included: true, Low: low, High: high, Basis: store.EstimateManual}
}

func estimateInput(lines ...store.EstimateLine) store.EstimateInput {
	return store.EstimateInput{AreaMilli: 28_500, HouseType: store.IntakeHouseResale, Level: domain.EstimateStandard, Lines: lines, Raises: "更換建材", Lowers: "保留地板"}
}

func (tc *testClient) sentEstimate(caseID int64, input store.EstimateInput) store.Estimate {
	tc.t.Helper()
	draft := tc.startEstimate(caseID)
	tc.saveEstimate(draft.ID, input, http.StatusOK)
	return tc.giveEstimate(caseID, draft.ID)
}

func (tc *testClient) giveEstimate(caseID, id int64) store.Estimate {
	tc.t.Helper()
	tc.markShareSent(tc.estimateAction(id, "send", http.StatusOK).ShareToken)
	var listed store.CaseEstimates
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/estimates", caseID), nil, http.StatusOK, &listed)
	return listed.Estimates[slices.IndexFunc(listed.Estimates, func(estimate store.Estimate) bool { return estimate.ID == id })]
}

func estimateLineNamed(lines []store.EstimateLine, name string) *store.EstimateLine {
	position := slices.IndexFunc(lines, func(line store.EstimateLine) bool { return line.Name == name })
	if position < 0 {
		return nil
	}
	return &lines[position]
}

func TestEstimateSuggestsFromOwnConfirmedQuotesOnly(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	past := []struct {
		area  float64
		total int64
	}{{25, 250_000}, {30, 360_000}, {20, 320_000}}
	for i, quote := range past {
		caseID := tc.caseFromIntake(fmt.Sprintf("舊案 %d", i), store.IntakeHouseResale, quote.area)
		lines := []map[string]any{item("水電工程", "全室配線", "式", 1000, quote.total)}
		if i > 0 {
			lines = append(lines, item("鋁窗", "氣密窗", "式", 1000, 90_000))
		}
		tc.confirmedQuoteVersion(caseID, lines...)
	}
	sent := tc.caseFromIntake("只傳未簽", store.IntakeHouseResale, 10)
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", tc.draftQuoteVersion(sent, item("水電", "配線", "式", 1000, 9_000_000)).ID), nil, http.StatusOK, nil)
	tc.confirmedQuoteVersion(tc.newCase("沒坪數"), item("水電", "配線", "式", 1000, 9_000_000))

	caseID := tc.caseFromIntake("新案", store.IntakeHouseResale, 28.5)
	draft := tc.startEstimate(caseID)
	if draft.AreaMilli != 28_500 || draft.HouseType != store.IntakeHouseResale || draft.Level != domain.EstimateStandard || draft.TaxRate != 0 || draft.Version != 1 {
		t.Fatalf("draft starts from the case and its intake: %+v", draft)
	}
	want := store.EstimateLine{Name: "水電工程", Included: true, Low: 310_000, High: 400_000, Basis: store.EstimateFromCases, Cases: 3}
	if line := estimateLineNamed(draft.Lines, "水電工程"); line == nil || *line != want {
		t.Fatalf("electrical line = %+v, want %+v in %+v", line, want, draft.Lines)
	}
	if line := estimateLineNamed(draft.Lines, "鋁窗"); line == nil || !line.Included || line.Low != 0 || line.Basis != store.EstimateUnpriced || line.Cases != 2 {
		t.Fatalf("a group from two cases is left for the designer: %+v", line)
	}
	if line := estimateLineNamed(draft.Lines, "冷氣"); line == nil || line.Included {
		t.Fatalf("air conditioning starts as not included: %+v", line)
	}

	suggestion := tc.estimateSuggestion(caseID, 28_500, store.IntakeHouseResale, domain.EstimateStandard)
	if suggestion.Source.Cases != 3 || !suggestion.Source.SameHouseType || suggestion.Source.MissingArea != 1 || suggestion.Source.Needed != 3 || suggestion.Source.From == "" {
		t.Fatalf("source = %+v", suggestion.Source)
	}
	if other := tc.estimateSuggestion(caseID, 28_500, store.IntakeHouseOld, domain.EstimateStandard); other.Source.SameHouseType || other.Source.Cases != 3 {
		t.Fatalf("too few old houses uses every case and says so: %+v", other.Source)
	}
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/estimate-suggestion?areaMilli=x&houseType=old&level=basic", caseID), nil, http.StatusBadRequest, nil)
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/estimate-suggestion?areaMilli=1&houseType=old&level=lavish", caseID), nil, http.StatusBadRequest, nil)
}

func TestEstimateNeverInventsNumbersAndRemembersTheDesignersOwn(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	first := tc.startEstimate(tc.caseWithArea("第一案", 28.5))
	if len(first.Lines) == 0 {
		t.Fatal("the first estimate lists the usual groups")
	}
	for _, line := range first.Lines {
		if line.Low != 0 || line.High != 0 || line.Basis != store.EstimateUnpriced {
			t.Fatalf("no past case, no number: %+v", line)
		}
	}
	tc.estimateAction(first.ID, "send", http.StatusBadRequest)
	tc.saveEstimate(first.ID, estimateInput(manualLine("水電", 280_000, 370_000), manualLine("金屬", 50_000, 80_000), store.EstimateLine{Name: "冷氣"}), http.StatusOK)

	caseID := tc.caseWithArea("第二案", 28.5)
	if line := estimateLineNamed(tc.estimateSuggestion(caseID, 28_500, store.IntakeHouseResale, domain.EstimateStandard).Lines, "水電"); line.Low != 0 {
		t.Fatalf("a draft is not remembered: %+v", line)
	}
	tc.estimateAction(first.ID, "send", http.StatusOK)
	remembered := tc.estimateSuggestion(caseID, 28_500, store.IntakeHouseResale, domain.EstimateStandard)
	want := store.EstimateLine{Name: "水電", Included: true, Low: 280_000, High: 370_000, Basis: store.EstimateRemembered}
	if line := estimateLineNamed(remembered.Lines, "水電"); line == nil || *line != want {
		t.Fatalf("remembered line = %+v, want %+v", line, want)
	}
	if line := estimateLineNamed(remembered.Lines, "金屬"); line == nil || line.Low != 50_000 {
		t.Fatalf("a group the designer added is offered again: %+v", line)
	}
	larger := estimateLineNamed(tc.estimateSuggestion(caseID, 57_000, store.IntakeHouseResale, domain.EstimateStandard).Lines, "水電")
	if larger.Low != 560_000 || larger.High != 740_000 {
		t.Fatalf("twice the area: %+v", larger)
	}
	if line := estimateLineNamed(tc.estimateSuggestion(caseID, 28_500, store.IntakeHouseResale, domain.EstimatePremium).Lines, "水電"); line.Low != 0 {
		t.Fatalf("another level has its own defaults: %+v", line)
	}
}

func TestEstimateSendRules(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	draft := tc.startEstimate(tc.newCase("林宅"))
	valid := func(change func(*store.EstimateInput)) store.EstimateInput {
		input := estimateInput(manualLine("水電", 100_000, 200_000), store.EstimateLine{Name: "冷氣"})
		change(&input)
		return input
	}
	unsendable := map[string]store.EstimateInput{
		"no area":       valid(func(input *store.EstimateInput) { input.AreaMilli = 0 }),
		"no house type": valid(func(input *store.EstimateInput) { input.HouseType = "" }),
		"no low":        valid(func(input *store.EstimateInput) { input.Lines[0].Low = 0 }),
		"reversed":      valid(func(input *store.EstimateInput) { input.Lines[0].High = 99_999 }),
		"no name":       valid(func(input *store.EstimateInput) { input.Lines[1].Name = " " }),
		"same trade":    valid(func(input *store.EstimateInput) { input.Lines[1].Name = "水電工程" }),
		"none included": valid(func(input *store.EstimateInput) { input.Lines[0].Included = false }),
	}
	for name, input := range unsendable {
		tc.saveEstimate(draft.ID, input, http.StatusOK)
		t.Log(name)
		tc.estimateAction(draft.ID, "send", http.StatusBadRequest)
	}
	invalid := map[string]store.EstimateInput{
		"level":      valid(func(input *store.EstimateInput) { input.Level = "lavish" }),
		"house type": valid(func(input *store.EstimateInput) { input.HouseType = "castle" }),
		"tax":        valid(func(input *store.EstimateInput) { input.TaxRate = 8 }),
		"area":       valid(func(input *store.EstimateInput) { input.AreaMilli = 10_000_001 }),
		"amount":     valid(func(input *store.EstimateInput) { input.Lines[0].High = 1_000_000_001 }),
		"negative":   valid(func(input *store.EstimateInput) { input.Lines[0].Low = -1 }),
		"basis":      valid(func(input *store.EstimateInput) { input.Lines[0].Basis = "market" }),
		"name":       valid(func(input *store.EstimateInput) { input.Lines[0].Name = strings.Repeat("長", 41) }),
		"note":       valid(func(input *store.EstimateInput) { input.Raises = strings.Repeat("長", 501) }),
		"lines":      valid(func(input *store.EstimateInput) { input.Lines = make([]store.EstimateLine, 41) }),
	}
	for name, input := range invalid {
		t.Log(name)
		tc.saveEstimate(draft.ID, input, http.StatusBadRequest)
	}
}

func TestClientReadsTheEstimateAndFollowsItToTheNewVersion(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithArea("林宅", 28.5)
	input := estimateInput(manualLine("水電", 310_000, 400_000), manualLine("木作", 400_000, 550_000),
		store.EstimateLine{Name: "油漆", Low: 111_000, High: 222_000, Basis: store.EstimateManual}, store.EstimateLine{Name: "冷氣"})
	input.TaxRate = 5
	first := tc.sentEstimate(caseID, input)
	if first.Status != store.EstimateSent || first.ShareToken == "" || first.Total != (domain.EstimateRange{Low: 745_500, High: 997_500}) {
		t.Fatalf("sent estimate = %+v", first)
	}
	tc.saveEstimate(first.ID, input, http.StatusConflict)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/estimates/%d", first.ID), nil, http.StatusConflict, nil)

	client := tc.anonymous()
	view := client.shareView(first.ShareToken)
	want := &shareEstimate{
		Version: 1, AreaMilli: 28_500, HouseType: store.IntakeHouseResale, Level: domain.EstimateStandard, TaxRate: 5,
		Included: []shareEstimateLine{{"水電", domain.EstimateRange{Low: 310_000, High: 400_000}}, {"木作", domain.EstimateRange{Low: 400_000, High: 550_000}}},
		Excluded: []string{"油漆", "冷氣"},
		Subtotal: domain.EstimateRange{Low: 710_000, High: 950_000}, Tax: domain.EstimateRange{Low: 35_500, High: 47_500}, Total: first.Total,
		Raises: "更換建材", Lowers: "保留地板", SentAt: first.SentAt, LatestVersion: 1,
	}
	if view.Kind != store.ShareEstimate || !reflect.DeepEqual(view.Estimate, want) {
		t.Fatalf("client view = %+v, want %+v", view.Estimate, want)
	}
	client.do(http.MethodPost, "/api/share/"+first.ShareToken+"/confirm", map[string]string{"name": "林小姐"}, http.StatusBadRequest, nil)

	second := tc.startEstimate(caseID)
	if second.Version != 2 || !reflect.DeepEqual(second.EstimateInput, first.EstimateInput) {
		t.Fatalf("version 2 starts from version 1: %+v", second)
	}
	if again := tc.startEstimate(caseID); again.ID != second.ID {
		t.Fatalf("an open draft is reused: %+v", again)
	}
	if client.shareView(first.ShareToken).Estimate.LatestVersion != 1 {
		t.Fatal("an unsent version stays private")
	}
	tc.estimateAction(first.ID, "send", http.StatusConflict)
	second = tc.estimateAction(second.ID, "send", http.StatusOK)
	if old := client.shareView(first.ShareToken).Estimate; second.GivenAt != nil || old.LatestVersion != 1 {
		t.Fatalf("a link nobody was given yet: %+v, the old link says %+v", second, old)
	}
	second = tc.giveEstimate(caseID, second.ID)
	if old := client.shareView(first.ShareToken).Estimate; old.LatestVersion != 2 || old.LatestToken != second.ShareToken {
		t.Fatalf("the old link points to version 2: %+v", old)
	}
	tc.estimateAction(first.ID, "withdraw", http.StatusConflict)
	withdrawn := tc.estimateAction(second.ID, "withdraw", http.StatusOK)
	if withdrawn.Status != store.EstimateDraft || withdrawn.SentAt != nil || withdrawn.GivenAt != nil || withdrawn.ShareToken != "" {
		t.Fatalf("withdrawn = %+v", withdrawn)
	}
	for _, token := range []string{first.ShareToken, second.ShareToken} {
		client.do(http.MethodGet, "/api/share/"+token, nil, http.StatusNotFound, nil)
	}
	tc.estimateAction(second.ID, "withdraw", http.StatusConflict)
	if resent := tc.giveEstimate(caseID, second.ID); resent.ShareToken == second.ShareToken || resent.ShareToken == "" {
		t.Fatal("sending again makes a new link")
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", tc.draftQuoteVersion(caseID, item("水電", "配線", "式", 1000, 1)).ID), nil, http.StatusOK, nil)
	var listed store.CaseEstimates
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/estimates", caseID), nil, http.StatusOK, &listed)
	if len(listed.Estimates) != 2 || listed.Estimates[0].ID != second.ID || !listed.Estimates[1].Superseded {
		t.Fatalf("listed = %+v", listed)
	}
	if !client.shareView(listed.Estimates[0].ShareToken).Estimate.QuoteSent {
		t.Fatal("the estimate says when a formal quote has replaced it")
	}
}

func TestEstimateShowsTheBudgetAndGoesWithTheCase(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseFromIntake("王宅", store.IntakeHouseOld, 20)
	path := fmt.Sprintf("/api/cases/%d", caseID)
	estimate := tc.sentEstimate(caseID, estimateInput(manualLine("水電", 100_000, 200_000)))
	var listed store.CaseEstimates
	tc.do(http.MethodGet, path+"/estimates", nil, http.StatusOK, &listed)
	if listed.Budget != 1_500_000 || len(listed.Estimates) != 1 {
		t.Fatalf("listed = %+v", listed)
	}
	var export struct {
		Estimates []store.Estimate `json:"estimates"`
	}
	tc.do(http.MethodGet, path+"/export", nil, http.StatusOK, &export)
	if len(export.Estimates) != 1 || export.Estimates[0].ID != estimate.ID {
		t.Fatalf("export = %+v", export)
	}
	tc.do(http.MethodPost, path+"/archive", nil, http.StatusOK, nil)
	tc.do(http.MethodDelete, path, nil, http.StatusNoContent, nil)
	tc.anonymous().do(http.MethodGet, "/api/share/"+estimate.ShareToken, nil, http.StatusNotFound, nil)
	tc.do(http.MethodGet, path+"/estimates", nil, http.StatusNotFound, nil)
}

func TestLeadWaitsForTheClientToReadTheEstimateThenMovesOn(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	tc.wantLeadNext("林宅", leadCaseCreated, leadWaitsForDesigner, store.StageMeet)
	draft := tc.startEstimate(caseID)
	tc.wantLeadNext("林宅", leadCaseCreated, leadWaitsForDesigner, store.StageEstimate)
	tc.saveEstimate(draft.ID, estimateInput(manualLine("水電", 100_000, 200_000)), http.StatusOK)
	tc.giveEstimate(caseID, draft.ID)
	waiting := tc.wantLeadNext("林宅", leadEstimateSent, leadWaitsForClient, store.StageAgreement)
	if waiting.Estimate == nil || *waiting.Estimate != (domain.EstimateRange{Low: 100_000, High: 200_000}) || waiting.needsAttention || waiting.Reminder != nil {
		t.Fatalf("waiting lead = %+v", waiting)
	}
	tc.passDays(3)
	tc.wantLeadNext("林宅", leadEstimateSent, leadWaitsForDesigner, store.StageAgreement)
	tc.saveMeasurement(caseID)
	tc.wantLeadNext("林宅", leadMeasured, leadWaitsForDesigner, store.StageAgreement)
	next := tc.startEstimate(caseID)
	tc.wantLeadNext("林宅", leadMeasured, leadWaitsForDesigner, store.StageAgreement)
	tc.giveEstimate(caseID, next.ID)
	tc.wantLeadNext("林宅", leadEstimateSent, leadWaitsForClient, store.StageAgreement)
	tc.sentAgreement(caseID, agreementInput())
	tc.wantLeadNext("林宅", leadAgreementSent, leadWaitsForClient, store.StageNeeds)
}

func TestEstimateCountsAsGivenOnlyAfterItReachedTheClient(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	estimateStep := func() stageStepState {
		var detail caseDetail
		tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusOK, &detail)
		return detail.DesignStage.step(store.StageEstimate).State
	}
	draft := tc.startEstimate(caseID)
	tc.saveEstimate(draft.ID, estimateInput(manualLine("水電", 100_000, 200_000)), http.StatusOK)
	linked := tc.estimateAction(draft.ID, "send", http.StatusOK)
	if got := estimateStep(); got != stepDraft || linked.GivenAt != nil {
		t.Fatalf("a link the client never got: step %s, estimate %+v", got, linked)
	}
	quote := tc.draftQuoteVersion(caseID, item("水電", "配線", "式", 1000, 150_000))
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", quote.ID), nil, http.StatusOK, &quote)
	client := tc.anonymous()
	if view := client.shareView(quote.ShareToken); view.PriorEstimate != nil {
		t.Fatalf("the quote mentions an estimate the client never got: %+v", view.PriorEstimate)
	}
	tc.wantLead("林宅", leadQuoteSent, leadWaitsForClient, leadOpenQuote)
	client.shareView(linked.ShareToken)
	if got := estimateStep(); got != stepDone {
		t.Fatalf("the client opened it: step %s", got)
	}
}
