package httpapi

import (
	"encoding/json"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func shownMoveInCase(t *testing.T) moveInCase {
	t.Helper()
	c := newMoveInCase(t)
	c.change(http.MethodPut, "", store.MoveInShownInput{Shown: true})
	return c
}

func (c moveInCase) clientArranges() []moveInArrangement {
	c.t.Helper()
	return c.anonymous().shareView(c.token).Progress.Arrangements
}

func (c moveInCase) tick(input store.ArrangementDoneInput, want int) []moveInArrangement {
	c.t.Helper()
	var view shareView
	c.anonymous().do(http.MethodPost, "/api/share/"+c.token+"/move-in-arrangements", input, want, &view)
	if view.Progress == nil {
		return nil
	}
	return view.Progress.Arrangements
}

func arrangementOf(t *testing.T, arrangements []moveInArrangement, key string) moveInArrangement {
	t.Helper()
	index := slices.IndexFunc(arrangements, func(arrangement moveInArrangement) bool { return arrangement.Key == key })
	if index < 0 {
		t.Fatalf("no %s in %+v", key, arrangements)
	}
	return arrangements[index]
}

func arrangementKeys(arrangements []moveInArrangement) []string {
	keys := make([]string, len(arrangements))
	for i, arrangement := range arrangements {
		keys[i] = arrangement.Key + " " + arrangement.By
	}
	return keys
}

func TestArrangementsCountBackFromTheMovingDayAndFollowIt(t *testing.T) {
	t.Parallel()
	c := newMoveInCase(t)
	if arrangements := c.clientArranges(); arrangements != nil {
		t.Fatalf("no moving day is shown yet: %+v", arrangements)
	}
	c.change(http.MethodPut, "", store.MoveInShownInput{Shown: true})
	want := []string{"movers 2027-02-24", "gas 2027-02-24", "internet 2027-02-27", "appliances 2027-03-03", "building 2027-03-03", "deposit 2027-03-10", "utilities 2027-03-10"}
	if got := arrangementKeys(c.clientArranges()); !slices.Equal(got, want) {
		t.Fatalf("moving on 3/17 = %q", got)
	}
	c.change(http.MethodPut, "/items/moving", store.MoveInItemInput{On: "2027-03-24"})
	seen := c.anonymous().shareView(c.token).Progress
	if gas := arrangementOf(t, seen.Arrangements, "gas"); gas.By != "2027-03-03" {
		t.Fatalf("gas should follow the moving day: %+v", gas)
	}
	c.change(http.MethodPut, "/items/moving", store.MoveInItemInput{Hidden: true})
	if arrangements := c.clientArranges(); arrangements != nil {
		t.Fatalf("the moving day is not shown any more: %+v", arrangements)
	}
}

func TestTheFamilyTicksArrangementsTogether(t *testing.T) {
	t.Parallel()
	c := shownMoveInCase(t)
	c.tick(store.ArrangementDoneInput{Key: "gas", Done: true, MovingOn: "2027-03-17"}, http.StatusOK)
	c.tick(store.ArrangementDoneInput{Key: "internet", Done: true, MovingOn: "2027-03-17"}, http.StatusOK)
	seen := c.anonymous().shareView(c.token).Progress
	for _, key := range []string{"gas", "internet"} {
		if done := arrangementOf(t, seen.Arrangements, key); done.DoneOn != "2027-02-20" || done.DoneFor != "" {
			t.Fatalf("%s = %+v", key, done)
		}
	}
	if internet := itemOf(t, seen.MoveIn, domain.MoveInInternet); internet.BookBy != "" {
		t.Fatalf("the internet is booked, do not ask again: %+v", internet)
	}
	if gas := arrangementOf(t, c.change(http.MethodGet, "", nil).Arrangements, "gas"); gas.DoneOn != "2027-02-20" {
		t.Fatalf("the designer should see the tick: %+v", gas)
	}
	c.change(http.MethodPut, "/items/moving", store.MoveInItemInput{On: "2027-03-24"})
	c.tick(store.ArrangementDoneInput{Key: "utilities", Done: true, MovingOn: "2027-03-17"}, http.StatusOK)
	moved := c.clientArranges()
	if gas, utilities := arrangementOf(t, moved, "gas"), arrangementOf(t, moved, "utilities"); gas.DoneFor != "2027-03-17" || utilities.DoneFor != "" {
		t.Fatalf("gas = %+v, utilities = %+v", gas, utilities)
	}
	again := c.tick(store.ArrangementDoneInput{Key: "gas", Done: true, MovingOn: "2027-03-24"}, http.StatusOK)
	if gas := arrangementOf(t, again, "gas"); gas.DoneFor != "" || gas.DoneOn == "" {
		t.Fatalf("checked again for the new day: %+v", gas)
	}
	undone := c.tick(store.ArrangementDoneInput{Key: "gas", MovingOn: "2027-03-24"}, http.StatusOK)
	if arrangementOf(t, undone, "gas").DoneOn != "" || arrangementOf(t, undone, "internet").DoneOn == "" {
		t.Fatalf("only gas should be open again: %+v", undone)
	}
}

func TestDesignerChoosesWhatTheClientArranges(t *testing.T) {
	t.Parallel()
	c := shownMoveInCase(t)
	three, tooFar := 3, 181
	c.change(http.MethodPut, "/arrangements/building", store.ArrangementInput{Hidden: true})
	c.change(http.MethodPut, "/arrangements/internet", store.ArrangementInput{DaysBefore: &three})
	view := c.change(http.MethodPost, "/arrangements", store.ArrangementInput{Name: " 停車位  登記 ", DaysBefore: &three})
	if own := arrangementOf(t, view.Arrangements, "own-1"); own.Name != "停車位 登記" || own.By != "2027-03-14" || !own.Own {
		t.Fatalf("own = %+v", own)
	}
	if cleaning := arrangementOf(t, view.Arrangements, "cleaning"); !cleaning.Hidden || cleaning.LeftOut != leftOutScheduled {
		t.Fatalf("the crew already cleans: %+v", cleaning)
	}
	seen := c.anonymous().shareView(c.token).Progress
	if slices.ContainsFunc(seen.Arrangements, func(arrangement moveInArrangement) bool {
		return arrangement.Key == "building" || arrangement.Key == "cleaning"
	}) {
		t.Fatalf("the client should not read what does not apply: %+v", seen.Arrangements)
	}
	if by, booked := arrangementOf(t, seen.Arrangements, "internet").By, itemOf(t, seen.MoveIn, domain.MoveInInternet).BookBy; by != "2027-03-14" || booked != by {
		t.Fatalf("both places should say the same day: %s and %s", by, booked)
	}
	c.tick(store.ArrangementDoneInput{Key: "own-1", Done: true, MovingOn: "2027-03-17"}, http.StatusOK)
	c.change(http.MethodPut, "/arrangements/own-1", store.ArrangementInput{Name: "車位登記", DaysBefore: &three})
	if own := arrangementOf(t, c.clientArranges(), "own-1"); own.Name != "車位登記" || own.DoneOn == "" {
		t.Fatalf("renaming keeps the tick: %+v", own)
	}
	c.change(http.MethodDelete, "/arrangements/own-1", nil)
	c.change(http.MethodPut, "/arrangements/cleaning", store.ArrangementInput{})
	if listed := c.clientArranges(); slices.ContainsFunc(listed, func(arrangement moveInArrangement) bool { return arrangement.Own || arrangement.Key == "own-1" }) || arrangementOf(t, listed, "cleaning").By == "" {
		t.Fatalf("the designer put cleaning back: %+v", listed)
	}
	for place, input := range map[string]store.ArrangementInput{"/arrangements/gas": {DaysBefore: &tooFar}} {
		c.do(http.MethodPut, c.path+place, input, http.StatusBadRequest, nil)
	}
	c.do(http.MethodPost, c.path+"/arrangements", store.ArrangementInput{Name: "沒有天數"}, http.StatusBadRequest, nil)
	c.do(http.MethodPost, c.path+"/arrangements", store.ArrangementInput{Name: strings.Repeat("長", 31), DaysBefore: &three}, http.StatusBadRequest, nil)
	c.do(http.MethodPut, c.path+"/arrangements/unknown", store.ArrangementInput{}, http.StatusNotFound, nil)
	c.do(http.MethodDelete, c.path+"/arrangements/own-1", nil, http.StatusNotFound, nil)
	c.do(http.MethodDelete, c.path+"/arrangements/gas", nil, http.StatusNotFound, nil)
}

func TestArrangementsPointAtWhatIsTrackedElsewhere(t *testing.T) {
	t.Parallel()
	c := shownMoveInCase(t)
	for _, item := range []store.ClientItemInput{{Name: "雙門冰箱", Quantity: 1, Status: store.ClientItemPending}, {Name: "洗衣機", Quantity: 1, Status: store.ClientItemDelivered}, {Name: "吊燈", Quantity: 1, Status: store.ClientItemPending}} {
		c.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/client-items", c.id), item, http.StatusCreated, nil)
	}
	if appliances := arrangementOf(t, c.clientArranges(), "appliances"); !slices.Equal(appliances.ClientItems, []string{"雙門冰箱"}) {
		t.Fatalf("appliances = %+v", appliances)
	}
	c.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/deposits", c.id), store.DepositInput{Payee: "DEPOSITPAYEECANARY", Amount: 38211, PaidOn: "2027-02-01"}, http.StatusCreated, nil)
	seen := c.clientArranges()
	if slices.ContainsFunc(seen, func(arrangement moveInArrangement) bool { return arrangement.Key == "deposit" }) {
		t.Fatalf("the studio gets its own deposit back: %+v", seen)
	}
	body, err := json.Marshal(seen)
	if err != nil {
		t.Fatal(err)
	}
	for _, leak := range []string{"DEPOSITPAYEECANARY", "38211", "leftOut", "suggested", "李木作", "0922-000-111"} {
		if strings.Contains(string(body), leak) {
			t.Errorf("the client should not see %q: %s", leak, body)
		}
	}
	if deposit := arrangementOf(t, c.change(http.MethodGet, "", nil).Arrangements, "deposit"); !deposit.Hidden || deposit.LeftOut != leftOutDeposit {
		t.Fatalf("deposit = %+v", deposit)
	}
}

func TestArrangementTicksHardening(t *testing.T) {
	t.Parallel()
	c := newMoveInCase(t)
	gas := store.ArrangementDoneInput{Key: "gas", Done: true, MovingOn: "2027-03-17"}
	c.tick(gas, http.StatusBadRequest)
	c.change(http.MethodPut, "", store.MoveInShownInput{Shown: true})
	c.tick(store.ArrangementDoneInput{Key: "unknown", Done: true, MovingOn: "2027-03-17"}, http.StatusBadRequest)
	c.tick(store.ArrangementDoneInput{Key: "gas", Done: true, MovingOn: "<b>3/17</b>"}, http.StatusBadRequest)
	c.change(http.MethodPut, "/arrangements/gas", store.ArrangementInput{Hidden: true})
	c.tick(gas, http.StatusBadRequest)
	c.change(http.MethodPut, "/arrangements/gas", store.ArrangementInput{})

	client := c.anonymous()
	crew := c.assignmentLink(c.visits["油漆"])
	client.do(http.MethodPost, "/api/share/"+crew+"/move-in-arrangements", gas, http.StatusBadRequest, nil)
	client.do(http.MethodPost, "/api/share/"+c.token+"/move-in-arrangements", map[string]any{"key": "gas", "done": true, "movingOn": "2027-03-17", "shown": false}, http.StatusBadRequest, nil)
	other := newMoveInCaseOn(c.testClient, "別人家")
	c.tick(gas, http.StatusOK)
	if arrangementOf(t, c.anonymous().shareView(other).Progress.Arrangements, "gas").DoneOn != "" {
		t.Fatal("another case's list changed")
	}
	c.acceptCase(c.id)
	c.tick(gas, http.StatusConflict)
	if arrangements := c.clientArranges(); arrangements != nil {
		t.Fatalf("an accepted home should not list what to arrange: %+v", arrangements)
	}
	c.do(http.MethodDelete, "/api/share-links/"+c.token, nil, http.StatusNoContent, nil)
	c.tick(gas, http.StatusNotFound)
	for i := range shareWritesPerLink.burst {
		c.postFrom(fmt.Sprintf("198.51.100.%d", i+1), "/api/share/guess-arrange/move-in-arrangements", http.StatusNotFound)
	}
	c.postFrom("198.51.100.250", "/api/share/guess-arrange/move-in-arrangements", http.StatusTooManyRequests)
}

func newMoveInCaseOn(tc *testClient, name string) string {
	tc.t.Helper()
	id := tc.newCase(name)
	path := fmt.Sprintf("/api/cases/%d/move-in", id)
	tc.do(http.MethodPut, path, store.MoveInShownInput{Shown: true}, http.StatusOK, nil)
	tc.do(http.MethodPut, path+"/items/moving", store.MoveInItemInput{On: "2027-04-01"}, http.StatusOK, nil)
	return tc.progressLink(id)
}
