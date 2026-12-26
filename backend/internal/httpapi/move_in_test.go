package httpapi

import (
	"encoding/json"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type moveInCase struct {
	*testClient
	id     int64
	path   string
	token  string
	visits map[string]int64
}

func newMoveInCase(t *testing.T) moveInCase {
	t.Helper()
	tc := newTestClient(t)
	*tc.clock = time.Date(2027, 2, 20, 1, 0, 0, 0, time.UTC)
	tc.login()
	c := moveInCase{testClient: tc, id: tc.newCase("林宅"), visits: map[string]int64{}}
	c.path = fmt.Sprintf("/api/cases/%d/move-in", c.id)
	for _, visit := range []store.CrewAssignmentInput{
		{Trade: "木作", CrewName: "李木作", CrewPhone: "0922-000-111", StartsOn: "2027-03-01", EndsOn: "2027-03-06"},
		{Trade: "油漆", CrewName: "陳油漆", StartsOn: "2027-03-08", EndsOn: "2027-03-12", Note: "MOVEINNOTECANARY", AgreedPay: agreedPay(48213)},
		{Trade: "清潔", CrewName: "潔班", StartsOn: "2027-03-16", EndsOn: "2027-03-16"},
	} {
		c.visits[visit.Trade] = tc.assign(c.id, visit)
	}
	c.token = tc.progressLink(c.id)
	return c
}

func (c moveInCase) change(method, place string, input any) caseMoveIn {
	c.t.Helper()
	var view caseMoveIn
	c.do(method, c.path+place, input, http.StatusOK, &view)
	return view
}

func (c moveInCase) clientSees() []moveInItem {
	c.t.Helper()
	var view shareView
	c.anonymous().do(http.MethodGet, "/api/share/"+c.token, nil, http.StatusOK, &view)
	return view.Progress.MoveIn
}

func (c moveInCase) repaint(endsOn string) {
	c.t.Helper()
	c.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d", c.visits["油漆"]), store.CrewAssignmentInput{Trade: "油漆", CrewName: "陳油漆", StartsOn: "2027-03-08", EndsOn: endsOn}, http.StatusOK, nil)
}

func itemOf(t *testing.T, items []moveInItem, key domain.MoveInKind) moveInItem {
	t.Helper()
	index := slices.IndexFunc(items, func(item moveInItem) bool { return item.Key == string(key) })
	if index < 0 {
		t.Fatalf("no %s in %+v", key, items)
	}
	return items[index]
}

func TestMoveInStaysWithTheDesignerUntilShown(t *testing.T) {
	t.Parallel()
	c := newMoveInCase(t)
	view := c.change(http.MethodGet, "", nil)
	if view.Shown || len(view.Items) != 7 || view.ProgressToken != c.token {
		t.Fatalf("the designer should see seven estimates that are not shown: %+v", view)
	}
	if items := c.clientSees(); items != nil {
		t.Fatalf("the client saw estimates nobody checked: %+v", items)
	}
	c.change(http.MethodPut, "", store.MoveInShownInput{Shown: true})
	if internet := itemOf(t, c.clientSees(), domain.MoveInInternet); internet.On != "2027-03-13" || internet.BookBy != "2027-02-27" || internet.After.Trade != "油漆" {
		t.Fatalf("internet = %+v", internet)
	}
	c.change(http.MethodPut, "", store.MoveInShownInput{})
	if items := c.clientSees(); items != nil {
		t.Fatalf("turned off but still shown: %+v", items)
	}
}

func TestMoveInSaysWhatChangedSinceTheClientLooked(t *testing.T) {
	t.Parallel()
	c := newMoveInCase(t)
	c.change(http.MethodPut, "", store.MoveInShownInput{Shown: true})
	if internet := itemOf(t, c.clientSees(), domain.MoveInInternet); internet.Was != "" {
		t.Fatalf("nothing changed yet: %+v", internet)
	}
	c.repaint("2027-03-19")
	if internet := itemOf(t, c.change(http.MethodGet, "", nil).Items, domain.MoveInInternet); internet.On != "2027-03-20" || internet.Was != "2027-03-13" {
		t.Fatalf("the designer should see what the client knew: %+v", internet)
	}
	for range 2 {
		if internet := itemOf(t, c.clientSees(), domain.MoveInInternet); internet.On != "2027-03-20" || internet.Was != "2027-03-13" {
			t.Fatalf("the client should read both days: %+v", internet)
		}
	}
	c.repaint("2027-03-12")
	if internet := itemOf(t, c.clientSees(), domain.MoveInInternet); internet.Was != "2027-03-20" {
		t.Fatalf("back to the first day, but the client last read 3/20: %+v", internet)
	}
	*c.clock = c.clock.AddDate(0, 0, 20)
	c.login()
	c.repaint("2027-03-12")
	if internet := itemOf(t, c.clientSees(), domain.MoveInInternet); internet.Was != "" {
		t.Fatalf("old news should go away: %+v", internet)
	}
}

func TestTellingTheClientShowsTheDaysAndRemembersThem(t *testing.T) {
	t.Parallel()
	c := newMoveInCase(t)
	if view := c.change(http.MethodPost, "/told", nil); !view.Shown {
		t.Fatalf("telling the client should show the days: %+v", view)
	}
	c.repaint("2027-03-19")
	if internet := itemOf(t, c.clientSees(), domain.MoveInInternet); internet.Was != "2027-03-13" {
		t.Fatalf("the client was told 3/13 in LINE: %+v", internet)
	}
}

func TestDesignerChangesMoveInItems(t *testing.T) {
	t.Parallel()
	c := newMoveInCase(t)
	c.change(http.MethodPut, "", store.MoveInShownInput{Shown: true})
	c.change(http.MethodPut, "/items/internet", store.MoveInItemInput{On: "2027-03-18"})
	c.change(http.MethodPut, "/items/furniture", store.MoveInItemInput{Hidden: true})
	view := c.change(http.MethodPost, "/items", store.MoveInItemInput{Name: " 鋼琴  搬運 ", On: "2027-03-21"})
	own := itemOf(t, view.Items, "own-1")
	if own.Name != "鋼琴 搬運" || !own.Own {
		t.Fatalf("own item = %+v", own)
	}
	if internet := itemOf(t, view.Items, domain.MoveInInternet); internet.On != "2027-03-18" || !internet.Fixed || internet.EstimateOn != "2027-03-13" {
		t.Fatalf("a fixed day keeps the estimate beside it: %+v", internet)
	}
	seen := c.clientSees()
	if itemOf(t, seen, "own-1").On != "2027-03-21" || slices.ContainsFunc(seen, func(item moveInItem) bool {
		return item.Key == string(domain.MoveInFurniture) || item.Fixed || item.EstimateOn != ""
	}) {
		t.Fatalf("client list = %+v", seen)
	}
	if view = c.change(http.MethodDelete, "/items/own-1", nil); len(view.Items) != 7 {
		t.Fatalf("own item should be gone: %+v", view.Items)
	}
	again := c.change(http.MethodPost, "/items", store.MoveInItemInput{Name: "洗衣機"})
	itemOf(t, again.Items, "own-2")
	c.do(http.MethodPost, c.path+"/items", store.MoveInItemInput{Name: "  "}, http.StatusBadRequest, nil)
	c.do(http.MethodPut, c.path+"/items/internet", store.MoveInItemInput{On: "3/18"}, http.StatusBadRequest, nil)
	c.do(http.MethodPut, c.path+"/items/unknown", store.MoveInItemInput{}, http.StatusNotFound, nil)
	c.do(http.MethodDelete, c.path+"/items/own-9", nil, http.StatusNotFound, nil)
	c.do(http.MethodGet, "/api/cases/999999/move-in", nil, http.StatusNotFound, nil)
}

func TestMoveInKeepsCrewAndUnscheduledTradesAwayFromTheClient(t *testing.T) {
	t.Parallel()
	c := newMoveInCase(t)
	c.confirmedQuoteVersion(c.id, map[string]any{"trade": "系統櫃", "name": "衣櫃", "unit": "式", "quantityMilli": 1000, "unitPrice": 80_000})
	c.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/client-items", c.id), store.ClientItemInput{Name: "嵌入式洗碗機", Quantity: 1, NeededBy: "2027-03-09", Status: store.ClientItemPending}, http.StatusCreated, nil)
	view := c.change(http.MethodPut, "", store.MoveInShownInput{Shown: true})
	if appliances := itemOf(t, view.Items, domain.MoveInAppliances); appliances.On != "" || !slices.Equal(appliances.Waiting, []string{"系統櫃"}) {
		t.Fatalf("the designer should see what is not scheduled: %+v", appliances)
	}
	seen := c.clientSees()
	if appliances := itemOf(t, seen, domain.MoveInAppliances); len(appliances.Earlier) != 1 || appliances.Earlier[0].By != "2027-03-09" {
		t.Fatalf("built-in appliances come earlier: %+v", appliances)
	}
	body, err := json.Marshal(seen)
	if err != nil {
		t.Fatal(err)
	}
	for _, leak := range []string{"李木作", "陳油漆", "0922-000-111", "MOVEINNOTECANARY", "48213", "waiting", "系統櫃\""} {
		if strings.Contains(string(body), leak) {
			t.Errorf("the client should not see %q: %s", leak, body)
		}
	}
}

func TestMoveInEndsWithAcceptance(t *testing.T) {
	t.Parallel()
	accepted := time.Date(2027, 3, 20, 0, 0, 0, 0, time.UTC)
	plan := store.MoveInPlan{Shown: true}
	items := []moveInItem{{Key: "moving", On: "2027-03-21"}}
	if shown := moveInForClient(store.Case{AcceptedAt: &accepted}, plan, items); shown != nil {
		t.Fatalf("an accepted home should not list days: %+v", shown)
	}
}
