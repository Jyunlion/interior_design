package httpapi

import (
	"encoding/json"
	"fmt"
	"net/http"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type crewExtraEnv struct {
	crewIssueEnv
	issue store.CrewIssue
}

func newCrewExtraEnv(t *testing.T) crewExtraEnv {
	return newCrewExtraEnvFor(t, store.CrewIssueInput{Name: "阿明", Description: "廚房排水管爛掉，追加 6000 元，可以做嗎？"})
}

func newCrewExtraEnvFor(t *testing.T, input store.CrewIssueInput) crewExtraEnv {
	env := newCrewIssueEnv(t)
	reported := env.report(input)
	return crewExtraEnv{crewIssueEnv: env, issue: env.issue(reported.ID)}
}

func (env crewExtraEnv) setPay(amount any, included ...bool) {
	env.t.Helper()
	body := map[string]any{"agreedPay": amount}
	if len(included) > 0 {
		body["extras"] = []store.CrewExtraInPay{{IssueID: env.issue.ID, Included: included[0]}}
	}
	env.do(http.MethodPut, "/api/schedule/1/agreed-pay", body, http.StatusOK, nil)
}

func (env crewExtraEnv) expectAsks(stage string, want []store.CrewExtraAsk) {
	env.t.Helper()
	var visits []store.CrewAssignment
	env.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/schedule", env.caseID), nil, http.StatusOK, &visits)
	if got := visits[0].ExtraAsks; !reflect.DeepEqual(got, want) {
		env.t.Fatalf("%s: extra asks = %+v, want %+v", stage, got, want)
	}
}

func (env crewExtraEnv) expectOffer(stage string, want *store.CrewIssuePayOffer) {
	env.t.Helper()
	if got := env.crewIssueEnv.issue(env.issue.ID).PayOffer; !reflect.DeepEqual(got, want) {
		env.t.Fatalf("%s: pay offer = %+v, want %+v", stage, got, want)
	}
}

func (env crewExtraEnv) clientAnswers(cost int64, answer string) {
	env.t.Helper()
	converted := env.act(env.issue.ID, "change-order", nil, http.StatusOK)
	path := fmt.Sprintf("/api/change-orders/%d", *converted.ChangeOrderID)
	line := item("水電", "換排水管", "式", 1000, 98765)
	line["unitCost"] = cost
	env.do(http.MethodPut, path, map[string]any{"title": "換排水管", "reason": "舊管破裂", "photoIds": []int64{}, "items": []map[string]any{line}}, http.StatusOK, nil)
	var order store.ChangeOrder
	env.do(http.MethodPost, path+"/send", nil, http.StatusOK, &order)
	*env.clock = env.clock.Add(time.Minute)
	body := map[string]string{"name": "林小姐"}
	if answer == "confirm" {
		body["signature"], _ = signaturePNG(env.t)
	}
	env.crew.do(http.MethodPost, "/api/share/"+order.ShareToken+"/"+answer, body, http.StatusOK, nil)
	*env.clock = env.clock.Add(time.Minute)
}

func TestExtraPayAlreadyInTheAgreedPayIsNeverOfferedAgain(t *testing.T) {
	t.Parallel()
	env := newCrewExtraEnv(t)
	ask := store.CrewExtraAsk{IssueID: env.issue.ID, Description: env.issue.Description, Amount: 6000, State: store.CrewExtraPending}
	if !env.issue.AsksExtra || env.issue.ExtraTotal != 6000 {
		t.Fatalf("the report asks for 6,000 more: %+v", env.issue)
	}
	env.expectAsks("reported", []store.CrewExtraAsk{ask})

	env.setPay(71000, true)
	included := ask
	included.Included = true
	env.expectAsks("filled in with the extra", []store.CrewExtraAsk{included})

	env.clientAnswers(6000, "confirm")
	env.expectOffer("the approved cost is already in the agreed pay", nil)
	if got := env.seenByCrew(env.issue.ID).ExtraPay; got != "" {
		t.Fatalf("the crew still has to accept the pay itself, not settle the extra: %q", got)
	}
	env.crew.do(http.MethodPost, "/api/share/"+env.token+"/pay-ack", store.CrewPayAckInput{Name: "阿明", Amount: 71000}, http.StatusOK, nil)
	if got := env.seenByCrew(env.issue.ID).ExtraPay; got != store.CrewIssuePayAgreed {
		t.Fatalf("extra pay once accepted = %q", got)
	}
}

func TestExtraPayOfferFollowsWhatTheClientDecided(t *testing.T) {
	t.Parallel()
	t.Run("only the difference is added when the approved cost is higher", func(t *testing.T) {
		t.Parallel()
		env := newCrewExtraEnv(t)
		env.setPay(71000, true)
		env.clientAnswers(8000, "confirm")
		env.expectOffer("approved at 8,000", &store.CrewIssuePayOffer{AgreedPay: 71000, Added: 2000, Included: 6000})
		env.setPay(73000, true)
		env.expectOffer("after adding the difference", nil)
	})
	t.Run("an extra left out is offered once approved", func(t *testing.T) {
		t.Parallel()
		env := newCrewExtraEnv(t)
		env.setPay(65000, false)
		env.clientAnswers(6000, "confirm")
		env.expectOffer("approved", &store.CrewIssuePayOffer{AgreedPay: 65000, Added: 6000})
		env.setPay(71000, true)
		env.expectOffer("added", nil)
	})
	t.Run("a rejected extra comes back out of the agreed pay", func(t *testing.T) {
		t.Parallel()
		env := newCrewExtraEnv(t)
		env.setPay(71000, true)
		env.clientAnswers(6000, "reject")
		env.expectOffer("rejected", &store.CrewIssuePayOffer{AgreedPay: 71000, Added: -6000, Included: 6000})
		env.setPay(65000, false)
		env.expectOffer("taken out", nil)
		env.expectAsks("taken out", nil)
	})
	t.Run("the visit form records it too", func(t *testing.T) {
		t.Parallel()
		env := newCrewExtraEnv(t)
		pay := int64(71000)
		env.do(http.MethodPut, "/api/schedule/1", store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-12-14", EndsOn: "2026-12-16", AgreedPay: &pay, Extras: []store.CrewExtraInPay{{IssueID: env.issue.ID, Included: true}}}, http.StatusOK, nil)
		env.clientAnswers(6000, "confirm")
		env.expectOffer("approved", nil)
	})
	t.Run("clearing the pay forgets what it included", func(t *testing.T) {
		t.Parallel()
		env := newCrewExtraEnv(t)
		env.setPay(71000, true)
		env.setPay(nil)
		env.setPay(65000)
		env.clientAnswers(6000, "confirm")
		env.expectOffer("approved", &store.CrewIssuePayOffer{AgreedPay: 65000, Added: 6000})
	})
}

func TestDesignerDecidesNotToChargeForACrewExtra(t *testing.T) {
	t.Parallel()
	env := newCrewExtraEnv(t)
	plain := env.report(store.CrewIssueInput{Name: "阿明", Description: "牆角漏水"})
	env.act(plain.ID, "decline-extra", nil, http.StatusConflict)
	replied := env.act(env.issue.ID, "reply", map[string]any{"reply": "先做"}, http.StatusOK)
	if replied.ExtraDeclined || replied.ChangeOrderID != nil {
		t.Fatalf("a reply settles no money: %+v", replied)
	}
	if declined := env.act(env.issue.ID, "decline-extra", nil, http.StatusOK); !declined.ExtraDeclined {
		t.Fatalf("declined: %+v", declined)
	}
	var crewLink json.RawMessage
	env.crew.do(http.MethodGet, "/api/share/"+env.token, nil, http.StatusOK, &crewLink)
	for _, key := range []string{"extraDeclined", "extraAsks", "extraTotal", "asksExtra"} {
		if strings.Contains(string(crewLink), key) {
			t.Errorf("crew link shows the designer-only %q: %s", key, crewLink)
		}
	}
	converted := env.act(env.issue.ID, "change-order", nil, http.StatusOK)
	env.act(env.issue.ID, "decline-extra", nil, http.StatusConflict)
	var order struct {
		CrewAsked *store.CrewCost `json:"crewAsked"`
		store.ChangeOrder
	}
	env.do(http.MethodGet, fmt.Sprintf("/api/change-orders/%d", *converted.ChangeOrderID), nil, http.StatusOK, &order)
	if order.CrewAsked == nil || order.CrewAsked.Amount != 6000 || strings.Contains(order.Title+order.Reason, "6000") {
		t.Fatalf("the draft starts from the crew's cost and keeps it out of the client's words: %+v", order)
	}
}

func TestTheExtraAmountACrewFillsInCountsOnce(t *testing.T) {
	t.Parallel()
	env := newCrewExtraEnvFor(t, store.CrewIssueInput{Name: "阿明", Description: "廚房排水管爛掉，追加 6000 元", ExtraAmount: 7313})
	if !env.issue.AsksExtra || env.issue.ExtraTotal != 7313 {
		t.Fatalf("the designer sees one ask: %+v", env.issue)
	}
	if seen := env.seenByCrew(env.issue.ID); seen.ExtraAmount != 7313 {
		t.Fatalf("the crew sees their own amount: %+v", seen)
	}
	ask := store.CrewExtraAsk{IssueID: env.issue.ID, Description: env.issue.Description, Amount: 7313, State: store.CrewExtraPending}
	env.expectAsks("reported", []store.CrewExtraAsk{ask})
	env.setPay(72313, true)
	ask.Included = true
	env.expectAsks("already in the pay", []store.CrewExtraAsk{ask})

	converted := env.act(env.issue.ID, "change-order", nil, http.StatusOK)
	path := fmt.Sprintf("/api/change-orders/%d", *converted.ChangeOrderID)
	var draft designerChangeOrder
	env.do(http.MethodGet, path, nil, http.StatusOK, &draft)
	if want := (store.CrewCost{Trade: "水電", Amount: 7313, Unit: "式", QuantityMilli: 1000}); draft.CrewAsked == nil || *draft.CrewAsked != want {
		t.Fatalf("cost offered = %+v, want %+v", draft.CrewAsked, want)
	}
	env.clientAnswers(7313, "confirm")
	env.expectOffer("the approved cost is already in the pay", nil)

	var sent store.ChangeOrder
	env.do(http.MethodGet, path, nil, http.StatusOK, &sent)
	var client json.RawMessage
	env.crew.do(http.MethodGet, "/api/share/"+sent.ShareToken, nil, http.StatusOK, &client)
	if strings.Contains(string(client), "7313") || strings.Contains(string(client), "extraAmount") {
		t.Fatalf("the client sees what the crew asked for: %s", client)
	}
}

func TestTheExtraAmountIsOptionalAndBounded(t *testing.T) {
	t.Parallel()
	env := newCrewIssueEnv(t)
	if plain := env.issue(env.report(store.CrewIssueInput{Name: "阿明", Description: "牆角漏水"}).ID); plain.AsksExtra {
		t.Fatalf("no extra was asked: %+v", plain)
	}
	if filled := env.issue(env.report(store.CrewIssueInput{Name: "阿明", Description: "牆角漏水", ExtraAmount: 3000}).ID); !filled.AsksExtra || filled.ExtraTotal != 3000 {
		t.Fatalf("filled in: %+v", filled)
	}
	for _, amount := range []int64{-1, store.MaxCrewClaimAmount + 1} {
		env.crew.do(http.MethodPost, "/api/share/"+env.token+"/crew-issues", store.CrewIssueInput{Name: "阿明", Description: "牆角漏水", ExtraAmount: amount}, http.StatusBadRequest, nil)
	}
}
