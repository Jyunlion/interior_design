package httpapi

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestCaseTracksPermitStage(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	input := store.CaseInput{Name: "大樓 15 樓", NeedsPermit: true}
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", input, http.StatusCreated, &c)
	if c.PermitStage != store.PermitNotSubmitted {
		t.Fatalf("new case stage = %q", c.PermitStage)
	}

	path := fmt.Sprintf("/api/cases/%d", c.ID)
	input.PermitStage = "maybe"
	tc.do(http.MethodPut, path, input, http.StatusBadRequest, nil)
	input.PermitStage = store.PermitApproved
	tc.do(http.MethodPut, path, input, http.StatusOK, &c)
	tc.do(http.MethodGet, path, nil, http.StatusOK, &c)
	if c.PermitStage != store.PermitApproved {
		t.Fatalf("stage after update = %q", c.PermitStage)
	}

	input.NeedsPermit = false
	tc.do(http.MethodPut, path, input, http.StatusOK, &c)
	if c.PermitStage != store.PermitNotSubmitted {
		t.Fatalf("stage without permit = %q", c.PermitStage)
	}
}
