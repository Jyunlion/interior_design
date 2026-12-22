package httpapi

import (
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type holidayCoverageResponse struct {
	ThroughYear int `json:"throughYear"`
}

func (a *api) holidayCoverage(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, holidayCoverageResponse{ThroughYear: domain.HolidayDataThroughYear()})
}
