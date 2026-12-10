package httpapi

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestStudioProfileShowsOnShareLinks(t *testing.T) {
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(100000)
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &link)

	var view shareView
	tc.anonymous().do(http.MethodGet, "/api/share/"+link.Token, nil, http.StatusOK, &view)
	if view.Studio != nil {
		t.Fatalf("studio = %+v, want omitted before it is filled in", view.Studio)
	}

	var empty store.Studio
	tc.do(http.MethodGet, "/api/studio", nil, http.StatusOK, &empty)
	if !empty.IsEmpty() {
		t.Fatalf("studio = %+v, want empty", empty)
	}

	var saved store.Studio
	tc.do(http.MethodPut, "/api/studio", store.Studio{Name: "  木與光設計  ", Phone: "0912-345-678", LineID: "wood.light", TaxID: "12345678"}, http.StatusOK, &saved)
	if saved.Name != "木與光設計" {
		t.Errorf("name = %q, want trimmed", saved.Name)
	}
	tc.do(http.MethodPut, "/api/studio", store.Studio{Name: "木與光設計", Phone: "0912-345-678", Address: "台北市大安區"}, http.StatusOK, &saved)

	tc.anonymous().do(http.MethodGet, "/api/share/"+link.Token, nil, http.StatusOK, &view)
	want := store.Studio{Name: "木與光設計", Phone: "0912-345-678", Address: "台北市大安區"}
	if view.Studio == nil || *view.Studio != want {
		t.Errorf("share studio = %+v, want %+v", view.Studio, want)
	}
}

func TestStudioProfileValidation(t *testing.T) {
	tc := newTestClient(t)
	tc.do(http.MethodPut, "/api/studio", store.Studio{Name: "x"}, http.StatusUnauthorized, nil)
	tc.login()
	tc.do(http.MethodPut, "/api/studio", store.Studio{TaxID: "1234567A"}, http.StatusBadRequest, nil)
	tc.do(http.MethodPut, "/api/studio", store.Studio{TaxID: "1234567"}, http.StatusBadRequest, nil)
	long := make([]rune, 61)
	for i := range long {
		long[i] = '設'
	}
	tc.do(http.MethodPut, "/api/studio", store.Studio{Name: string(long)}, http.StatusBadRequest, nil)
}
