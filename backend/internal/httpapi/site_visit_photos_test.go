package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func visitIdeaWords(visit store.SiteVisit) string {
	words := []string{}
	for _, idea := range visit.PhotoIdeas {
		names := []string{}
		for _, item := range idea.Items {
			if item.TakenToday {
				item.Name += "✓"
			}
			names = append(names, item.Name)
		}
		words = append(words, fmt.Sprintf("%s(%t):%s", idea.Trade, idea.Chosen, strings.Join(names, "、")))
	}
	if visit.Progress != nil {
		words = append(words, fmt.Sprintf("進度(%t):%s", visit.Progress.TakenToday, strings.Join(visit.Progress.Trades, "、")))
	}
	return strings.Join(words, " ")
}

func (tc *testClient) wantIdeas(caseID int64, want string) {
	tc.t.Helper()
	if got := visitIdeaWords(tc.siteVisit(caseID)); got != want {
		tc.t.Fatalf("photo ideas = %s, want %s", got, want)
	}
}

func TestSiteVisitOffersPhotosByTradeAndStage(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	lastDay := tc.newCase("最後一天")
	tc.assign(lastDay, store.CrewAssignmentInput{Trade: "拆除工程", CrewName: "阿力", StartsOn: "2026-11-28", EndsOn: "2026-12-01"})
	tc.assign(lastDay, store.CrewAssignmentInput{Trade: "拆除", CrewName: "阿國", StartsOn: "2026-11-28", EndsOn: "2026-12-01"})
	tc.assign(lastDay, store.CrewAssignmentInput{Trade: "清潔", CrewName: "阿清", StartsOn: "2026-12-01", EndsOn: "2026-12-01"})
	tc.wantIdeas(lastDay, "拆除工程(false):牆內管線、拆完現況、地坪高低 進度(false):清潔")

	firstDay := tc.newCase("第一天")
	tc.assign(firstDay, store.CrewAssignmentInput{Trade: "拆除", CrewName: "阿力", StartsOn: "2026-12-01", EndsOn: "2026-12-03"})
	tc.assign(firstDay, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-12-02", EndsOn: "2026-12-03"})
	tc.wantIdeas(firstDay, "拆除(false):拆之前的現況、牆內管線")

	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/site-logs", lastDay), store.SiteLogInput{LogDate: "2026-12-01", Summary: "清潔", PhotoIDs: []int64{tc.uploadPhoto(lastDay).ID}}, http.StatusCreated, nil)
	tc.do(http.MethodPut, "/api/photo-lists", photoListsRequest{Lists: []store.PhotoListInput{{Trade: "拆除", Names: []string{"舊管位置", "牆內管線"}}}}, http.StatusOK, nil)
	tc.wantIdeas(lastDay, "拆除工程(true):舊管位置、牆內管線 進度(true):清潔")

	listed := tc.newCase("排好清單")
	tc.assignWithPhotos(listed, store.CrewAssignmentInput{Trade: "拆除", CrewName: "阿力", StartsOn: "2026-12-01", EndsOn: "2026-12-03"}, "原管線")
	tc.wantIdeas(listed, "")
}

func TestSiteVisitPhotoWithoutAnItemIsKeptAndNeverAskedOfTheCrew(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	crewID := tc.assign(caseID, store.CrewAssignmentInput{Trade: "拆除", CrewName: "阿力", StartsOn: "2026-11-28", EndsOn: "2026-12-02"})
	shot := func(key, name string) store.QuickRecord {
		return tc.recordQuick(caseID, store.QuickRecordInput{Key: quickKey + key, PhotoItem: &store.PhotoItemShotInput{Trade: "拆除", Name: name, PhotoID: tc.uploadPhoto(caseID).ID}}, http.StatusOK)
	}
	first, second := shot("one", "牆內管線"), shot("two", "牆內管線")
	if first.ID == 0 || first.ID != second.ID {
		t.Fatalf("two shots of one thing must share an item: %+v %+v", first, second)
	}
	tc.wantIdeas(caseID, "拆除(true):牆內管線✓")
	groups := tc.concealedPhotos(caseID)
	if len(groups) != 1 || groups[0].Trade != "拆除" || groups[0].Name != "牆內管線" || len(groups[0].PhotoIDs) != 2 {
		t.Fatalf("concealed photos = %+v", groups)
	}
	if items := tc.scheduled(caseID, crewID).PhotoItems; len(items) != 0 {
		t.Fatalf("the crew must not be asked for photos: %+v", items)
	}

	*tc.clock = tc.clock.Add(24 * time.Hour)
	tc.wantIdeas(caseID, "拆除(true):拆完現況、地坪高低")

	for name, bad := range map[string]store.PhotoItemShotInput{
		"no name":    {Trade: "拆除", Name: " "},
		"long name":  {Trade: "拆除", Name: strings.Repeat("長", 31)},
		"long trade": {Trade: strings.Repeat("長", 41), Name: "牆"},
		"no trade":   {Trade: " ", Name: "牆"},
	} {
		bad.PhotoID = tc.uploadPhoto(caseID).ID
		tc.recordQuick(caseID, store.QuickRecordInput{Key: quickKey + name, PhotoItem: &bad}, http.StatusBadRequest)
	}
}

func TestSiteVisitSaysWhichTradeCameSinceTheLastShot(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	tc.assign(caseID, store.CrewAssignmentInput{Trade: "拆除", CrewName: "阿力", StartsOn: "2026-11-25", EndsOn: "2026-11-27"})
	tc.assign(caseID, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-11-30", EndsOn: "2026-12-05"})
	tc.assign(caseID, store.CrewAssignmentInput{Trade: "泥作", CrewName: "阿土", StartsOn: "2026-12-02", EndsOn: "2026-12-05"})
	tc.addSpotPhoto(caseID, store.SpotPhotoInput{Name: "客廳", TakenOn: "2026-11-24"})
	tc.addSpotPhoto(caseID, store.SpotPhotoInput{Name: "廚房", TakenOn: "2026-11-30"})
	spots := tc.siteVisit(caseID).Spots
	if len(spots) != 2 || spots[0].NewTrade != "水電" || !spots[0].Due || spots[1].NewTrade != "" || spots[1].Due {
		t.Fatalf("spots = %+v", spots)
	}
}
