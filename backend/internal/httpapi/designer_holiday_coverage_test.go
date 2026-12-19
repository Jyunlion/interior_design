package httpapi

import (
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

func TestHolidayCoverageReportsDataYear(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.anonymous().do(http.MethodGet, "/api/holiday-coverage", nil, http.StatusUnauthorized, nil)
	tc.login()
	var got holidayCoverageResponse
	tc.do(http.MethodGet, "/api/holiday-coverage", nil, http.StatusOK, &got)
	if got.ThroughYear != domain.HolidayDataThroughYear() || got.ThroughYear < 2027 {
		t.Fatalf("coverage: %+v", got)
	}
}
