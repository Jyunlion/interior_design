package httpapi

import (
	"context"
	"fmt"
	"net/http"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type caseExport struct {
	ExportedAt   time.Time                `json:"exportedAt"`
	Case         store.CaseWithSummary    `json:"case"`
	Quotes       []store.Quote            `json:"quotes"`
	ChangeOrders []store.ChangeOrder      `json:"changeOrders"`
	Payments     []store.PaymentMilestone `json:"payments"`
	SiteLogs     []store.SiteLog          `json:"siteLogs"`
	PunchItems   []store.PunchItem        `json:"punchItems"`
	Schedule     []store.CrewAssignment   `json:"schedule"`
}

func (a *api) exportCase(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	export, err := a.buildCaseExport(r.Context(), id)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	fileName := fmt.Sprintf("case-%d-%s.json", id, export.ExportedAt.In(taipei).Format("20060102"))
	w.Header().Set("Content-Disposition", `attachment; filename="`+fileName+`"`)
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, http.StatusOK, export)
}

func (a *api) buildCaseExport(ctx context.Context, id int64) (caseExport, error) {
	var export caseExport
	var err error
	if export.Case, err = a.store.GetCaseWithSummary(ctx, id); err != nil {
		return export, err
	}
	export.ExportedAt = a.store.Now()
	if export.Quotes, err = a.store.ListQuotes(ctx, id); err != nil {
		return export, err
	}
	if export.ChangeOrders, err = a.store.ListChangeOrders(ctx, id); err != nil {
		return export, err
	}
	if export.Payments, err = a.store.ListPayments(ctx, id); err != nil {
		return export, err
	}
	if export.SiteLogs, err = a.store.ListSiteLogs(ctx, id); err != nil {
		return export, err
	}
	if export.PunchItems, err = a.store.ListPunchItems(ctx, id); err != nil {
		return export, err
	}
	export.Schedule, err = a.store.ListCaseSchedule(ctx, id)
	return export, err
}
