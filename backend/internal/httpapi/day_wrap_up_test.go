package httpapi

import (
	"fmt"
	"net/http"
	"slices"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) dayWrapUp() store.DayWrapUp {
	tc.t.Helper()
	var wrapUp store.DayWrapUp
	tc.do(http.MethodGet, "/api/day-wrap-up", nil, http.StatusOK, &wrapUp)
	return wrapUp
}

func (tc *testClient) quickShot(caseID int64, key, name string) int64 {
	tc.t.Helper()
	photo := tc.uploadPhoto(caseID).ID
	tc.recordQuick(caseID, store.QuickRecordInput{Key: quickKey + key, PhotoItem: &store.PhotoItemShotInput{Trade: "拆除", Name: name, PhotoID: photo}}, http.StatusOK)
	return photo
}

func TestWrapUpListsPhotosUntilTheyAreInTheLogOfTheDay(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.anonymous().do(http.MethodGet, "/api/day-wrap-up", nil, http.StatusUnauthorized, nil)
	tc.login()
	caseID := tc.newCase("王宅")
	today := *tc.clock

	*tc.clock = today.AddDate(0, 0, -1)
	tc.quickShot(caseID, "a", "拆之前的現況")
	*tc.clock = today
	if wrapUp := tc.dayWrapUp(); wrapUp.Day != "2026-12-01" || len(wrapUp.Sites) != 0 || wrapUp.Agreements == nil || wrapUp.Deliveries == nil {
		t.Fatalf("nothing from today = %+v", wrapUp)
	}

	shot := tc.quickShot(caseID, "b", "牆內管線")
	angle := tc.uploadPhoto(caseID).ID
	tc.recordQuick(caseID, store.QuickRecordInput{Key: quickKey + "c", SpotPhoto: &store.SpotPhotoInput{Name: "客廳", TakenOn: "2026-12-01", PhotoID: angle}}, http.StatusOK)
	tc.uploadPhoto(caseID)
	sites := tc.dayWrapUp().Sites
	if len(sites) != 1 || sites[0].CaseName != "王宅" || sites[0].Log != nil || !slices.Equal(sites[0].PhotoIDs, []int64{shot, angle}) {
		t.Fatalf("photos without a log = %+v", sites)
	}

	log := tc.recordQuick(caseID, store.QuickRecordInput{Key: quickKey + "d", SiteLog: &store.SiteLogInput{LogDate: "2026-12-01", PhotoIDs: []int64{shot}}}, http.StatusOK)
	sites = tc.dayWrapUp().Sites
	if len(sites) != 1 || sites[0].Log == nil || sites[0].Log.ID != log.ID || sites[0].Log.Summary != "現場照片" || !slices.Equal(sites[0].Log.PhotoIDs, []int64{shot}) || !slices.Equal(sites[0].PhotoIDs, []int64{angle}) {
		t.Fatalf("photos beside a log = %+v", sites)
	}

	tc.do(http.MethodDelete, fmt.Sprintf("/api/site-logs/%d", log.ID), nil, http.StatusNoContent, nil)
	if sites = tc.dayWrapUp().Sites; len(sites) != 1 || sites[0].Log != nil || len(sites[0].PhotoIDs) != 2 {
		t.Fatalf("after taking the log back = %+v", sites)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", caseID), nil, http.StatusOK, nil)
	if sites = tc.dayWrapUp().Sites; len(sites) != 0 {
		t.Fatalf("archived case = %+v", sites)
	}
}

func TestWrapUpListsPhoneAgreementsOfTheDayAndForgetsAMistakenSend(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	visitID := tc.newVisit(tc.newCase("王宅"), store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-12-02"})
	today := *tc.clock
	*tc.clock = today.AddDate(0, 0, -1)
	tc.phoneAgreement(onPhoneVisit(visitID), store.AgreedPrice, "加 3000")
	*tc.clock = today
	saved := tc.phoneAgreement(onPhoneVisit(visitID), store.AgreedDate, "改成早上九點來")
	only := func() store.WrapUpAgreement {
		t.Helper()
		agreements := tc.dayWrapUp().Agreements
		if len(agreements) != 1 || agreements[0].ID != saved.ID || agreements[0].Visit == nil || agreements[0].Visit.ID != visitID {
			t.Fatalf("agreements = %+v", agreements)
		}
		return agreements[0]
	}
	if agreement := only(); agreement.ToldAt != nil || agreement.DatesSettled {
		t.Fatalf("just agreed = %+v", agreement)
	}

	told := fmt.Sprintf("/api/phone-agreements/%d/told", saved.ID)
	tc.do(http.MethodPost, told, nil, http.StatusNoContent, nil)
	if only().ToldAt == nil {
		t.Fatal("the send is not remembered")
	}
	tc.do(http.MethodDelete, told, nil, http.StatusNoContent, nil)
	if only().ToldAt != nil {
		t.Fatal("the send is not forgotten")
	}
	tc.do(http.MethodDelete, "/api/phone-agreements/999/told", nil, http.StatusNotFound, nil)

	*tc.clock = today.Add(time.Minute)
	tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d/phone-confirmation", visitID), store.PhoneConfirmationInput{Confirmed: true}, http.StatusOK, nil)
	if !only().DatesSettled {
		t.Fatal("dates confirmed after the call are still asked about")
	}
}

func TestWrapUpListsDeliveriesWithoutAnExpense(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	order := tc.materialOrder(caseID, store.MaterialOrderInput{Item: "地磚", Vendor: "大同建材", OrderedOn: "2026-11-20"})
	if deliveries := tc.dayWrapUp().Deliveries; len(deliveries) != 0 {
		t.Fatalf("not here yet = %+v", deliveries)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/material-orders/%d/arrived", order.ID), nil, http.StatusOK, nil)
	if deliveries := tc.dayWrapUp().Deliveries; len(deliveries) != 1 || deliveries[0].Item != "地磚" || deliveries[0].CaseName != "王宅" {
		t.Fatalf("arrived = %+v", deliveries)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/material-orders/%d/expense", order.ID), store.ExpenseInput{SpentOn: "2026-12-01", Payee: "大同建材", Amount: 32000, Paid: true, PhotoIDs: []int64{}}, http.StatusCreated, nil)
	if deliveries := tc.dayWrapUp().Deliveries; len(deliveries) != 0 {
		t.Fatalf("recorded = %+v", deliveries)
	}
}
