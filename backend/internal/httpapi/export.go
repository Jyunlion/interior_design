package httpapi

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
	"golang.org/x/sync/errgroup"
)

type caseExport struct {
	ExportedAt     time.Time                `json:"exportedAt"`
	Case           store.CaseWithSummary    `json:"case"`
	Quotes         []store.Quote            `json:"quotes"`
	ChangeOrders   []store.ChangeOrder      `json:"changeOrders"`
	Payments       []store.PaymentMilestone `json:"payments"`
	SiteLogs       []store.SiteLog          `json:"siteLogs"`
	Selections     []store.Selection        `json:"selections"`
	Expenses       []store.Expense          `json:"expenses"`
	PunchItems     []store.PunchItem        `json:"punchItems"`
	Schedule       []store.CrewAssignment   `json:"schedule"`
	Todos          []store.Todo             `json:"todos"`
	FinishChanges  []store.FinishChange     `json:"finishChanges"`
	Signatures     []store.Signature        `json:"signatures"`
	Repairs        []store.RepairRequest    `json:"repairs"`
	Documents      []store.CaseDocument     `json:"documents"`
	Meetings       []store.MeetingNote      `json:"meetings"`
	DesignFees     []store.PaymentMilestone `json:"designFees"`
	WarrantyItems  []store.WarrantyItem     `json:"warrantyItems"`
	ClientRequests []store.ClientRequest    `json:"clientRequests"`
	Settlements    []store.SettlementRecord `json:"settlements"`
}

type fullExport struct {
	ExportedAt   time.Time                  `json:"exportedAt"`
	Studio       store.Studio               `json:"studio"`
	Catalog      []store.CatalogItem        `json:"catalog"`
	QuoteBundles []store.QuoteBundle        `json:"quoteBundles"`
	CareGuides   []store.CareGuide          `json:"careGuides"`
	Cases        []caseExport               `json:"cases"`
	Tables       map[string]json.RawMessage `json:"tables"`
}

func (a *api) exportAll(w http.ResponseWriter, r *http.Request) {
	export, err := a.buildFullExport(r.Context())
	if err != nil {
		writeStoreError(w, err)
		return
	}
	if err := a.store.RecordBackup(r.Context()); err != nil {
		writeStoreError(w, err)
		return
	}
	fileName := "interior-design-backup-" + export.ExportedAt.In(taipei).Format("20060102") + ".json"
	w.Header().Set("Content-Disposition", `attachment; filename="`+fileName+`"`)
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, http.StatusOK, export)
}

func (a *api) buildFullExport(ctx context.Context) (fullExport, error) {
	export := fullExport{ExportedAt: a.store.Now(), Cases: []caseExport{}}
	var err error
	if export.Studio, err = a.store.GetStudio(ctx); err != nil {
		return export, err
	}
	if export.Catalog, err = a.store.ListCatalog(ctx, ""); err != nil {
		return export, err
	}
	if export.QuoteBundles, err = a.store.ListQuoteBundles(ctx); err != nil {
		return export, err
	}
	if export.CareGuides, err = a.store.ListCareGuides(ctx); err != nil {
		return export, err
	}
	if export.Cases, err = a.buildAllCaseExports(ctx); err != nil {
		return export, err
	}
	export.Tables, err = a.store.DumpTables(ctx)
	return export, err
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
	summary, err := a.store.GetCaseWithSummary(ctx, id)
	if err != nil {
		return caseExport{}, err
	}
	return a.caseExportDetails(ctx, summary)
}

func (a *api) caseExportDetails(ctx context.Context, summary store.CaseWithSummary) (caseExport, error) {
	export := caseExport{Case: summary}
	id := summary.ID
	var err error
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
	if export.Expenses, err = a.store.ListExpenses(ctx, id); err != nil {
		return export, err
	}
	if export.Selections, err = a.store.ListSelections(ctx, id); err != nil {
		return export, err
	}
	if export.PunchItems, err = a.store.ListPunchItems(ctx, id); err != nil {
		return export, err
	}
	if export.Schedule, err = a.store.ListCaseSchedule(ctx, id); err != nil {
		return export, err
	}
	if export.Todos, err = a.store.ListTodos(ctx, id); err != nil {
		return export, err
	}
	if export.FinishChanges, err = a.store.ListFinishChanges(ctx, id); err != nil {
		return export, err
	}
	if export.Signatures, err = a.store.ListCaseSignatures(ctx, id); err != nil {
		return export, err
	}
	if export.Repairs, err = a.store.ListRepairs(ctx, id); err != nil {
		return export, err
	}
	if export.ClientRequests, err = a.store.ListClientRequests(ctx, id); err != nil {
		return export, err
	}
	if export.Documents, err = a.store.ListDocuments(ctx, id); err != nil {
		return export, err
	}
	if export.Meetings, err = a.store.ListMeetings(ctx, id); err != nil {
		return export, err
	}
	if export.DesignFees, err = a.store.ListDesignFees(ctx, id); err != nil {
		return export, err
	}
	if export.WarrantyItems, err = a.store.ListWarrantyItems(ctx, id); err != nil {
		return export, err
	}
	export.Settlements, err = a.store.ListSettlements(ctx, id)
	return export, err
}

func (a *api) backupStatus(w http.ResponseWriter, r *http.Request) {
	status, err := a.store.BackupStatus(r.Context())
	if err != nil {
		writeStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, status)
}

const caseExportWorkers = 3

func (a *api) buildAllCaseExports(ctx context.Context) ([]caseExport, error) {
	var cases []store.CaseWithSummary
	for _, archived := range []bool{false, true} {
		listed, err := a.store.ListCases(ctx, archived)
		if err != nil {
			return nil, err
		}
		cases = append(cases, listed...)
	}
	exports := make([]caseExport, len(cases))
	group, groupCtx := errgroup.WithContext(ctx)
	group.SetLimit(caseExportWorkers)
	for i, c := range cases {
		group.Go(func() error {
			one, err := a.caseExportDetails(groupCtx, c)
			exports[i] = one
			return err
		})
	}
	return exports, group.Wait()
}
