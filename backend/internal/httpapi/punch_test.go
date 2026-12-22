package httpapi

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestPunchListAndClientAcceptance(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "王先生 新成屋"}, http.StatusCreated, &c)

	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/punch-items", c.ID), store.PunchItemInput{Location: "主臥"}, http.StatusBadRequest, nil)
	photo := tc.uploadPhoto(c.ID)
	var crack store.PunchItem
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/punch-items", c.ID), store.PunchItemInput{
		Location: "主臥", Description: "天花板角落裂縫", Trade: "油漆", PhotoIDs: []int64{photo.ID},
	}, http.StatusCreated, &crack)
	if crack.Status != store.PunchOpen || len(crack.PhotoIDs) != 1 {
		t.Fatalf("created punch item: %+v", crack)
	}
	var door store.PunchItem
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/punch-items", c.ID), store.PunchItemInput{Description: "浴室門關不緊"}, http.StatusCreated, &door)
	tc.do(http.MethodPut, fmt.Sprintf("/api/punch-items/%d", door.ID), store.PunchItemInput{Location: "客浴", Description: "浴室門關不緊", Trade: "木作"}, http.StatusOK, &door)
	if door.Location != "客浴" || door.Trade != "木作" {
		t.Fatalf("updated punch item: %+v", door)
	}

	var withSummary store.CaseWithSummary
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", c.ID), nil, http.StatusOK, &withSummary)
	if withSummary.Summary.OpenPunchItems != 2 {
		t.Fatalf("open punch items = %d", withSummary.Summary.OpenPunchItems)
	}

	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/acceptance-link", c.ID), nil, http.StatusOK, &link)
	client := tc.anonymous()
	var view shareView
	client.do(http.MethodGet, "/api/share/"+link.Token, nil, http.StatusOK, &view)
	if view.Acceptance == nil || len(view.Acceptance.Items) != 2 || view.Acceptance.AcceptedAt != nil {
		t.Fatalf("acceptance view: %+v", view.Acceptance)
	}
	client.do(http.MethodGet, fmt.Sprintf("/api/share/%s/photos/%d", link.Token, photo.ID), nil, http.StatusOK, nil)
	client.do(http.MethodPost, "/api/share/"+link.Token+"/confirm", map[string]string{"name": "王先生"}, http.StatusConflict, nil)

	tc.do(http.MethodPost, fmt.Sprintf("/api/punch-items/%d/fixed", crack.ID), nil, http.StatusOK, &crack)
	if crack.Status != store.PunchFixed || crack.FixedAt == nil {
		t.Fatalf("fixed punch item: %+v", crack)
	}
	tc.do(http.MethodDelete, fmt.Sprintf("/api/punch-items/%d", door.ID), nil, http.StatusNoContent, nil)

	client.do(http.MethodPost, "/api/share/"+link.Token+"/confirm", map[string]string{"name": " "}, http.StatusBadRequest, nil)
	client.do(http.MethodPost, "/api/share/"+link.Token+"/confirm", confirmRequest{Name: "王先生", Seen: []string{tc.shownPage(link.Token)}}, http.StatusOK, &view)
	if view.Acceptance.AcceptedAt == nil || view.Acceptance.AcceptedBy != "王先生" {
		t.Fatalf("accepted view: %+v", view.Acceptance)
	}
	client.do(http.MethodPost, "/api/share/"+link.Token+"/confirm", map[string]string{"name": "王先生"}, http.StatusConflict, nil)

	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", c.ID), nil, http.StatusOK, &withSummary)
	if withSummary.AcceptedAt == nil || withSummary.Summary.OpenPunchItems != 0 || withSummary.Summary.SignedDocumentsCount != 1 {
		t.Fatalf("case after acceptance: %+v", withSummary)
	}

	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", c.ID), nil, http.StatusOK, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/cases/%d", c.ID), nil, http.StatusNoContent, nil)
}
