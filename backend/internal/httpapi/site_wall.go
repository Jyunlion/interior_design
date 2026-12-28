package httpapi

import (
	"context"
	"net/http"
	"slices"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type siteWallHours struct {
	WorkHours    string                `json:"workHours"`
	WorkCalendar domain.WorkCalendar   `json:"workCalendar"`
	Trades       []store.SiteWallTrade `json:"trades"`
}

type shareSiteWall struct {
	Ended bool `json:"ended"`
	siteWallHours
}

type siteWallDesk struct {
	Case     store.Case         `json:"case"`
	Studio   store.Studio       `json:"studio"`
	Notes    []domain.WallLine  `json:"notes"`
	Drawings []siteWallDrawing  `json:"drawings"`
	Link     store.SiteWallLink `json:"link"`
	siteWallHours
}

type siteWallDrawing struct {
	ID      int64  `json:"id"`
	Title   string `json:"title"`
	Version int64  `json:"version"`
}

func (a *api) registerSiteWall(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/cases/{id}/site-wall":             a.getSiteWall,
		"POST /api/cases/{id}/site-wall-link":       a.createSiteWallLink,
		"POST /api/cases/{id}/site-wall-link/renew": a.renewSiteWallLink,
		"DELETE /api/cases/{id}/site-wall-link":     a.stopSiteWallLink,
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
}

func wallClient(c store.Case) domain.WallClientInfo {
	return domain.WallClientInfo{Name: c.ClientName, Phone: c.ClientPhone}
}

func contactOnly(studio store.Studio) store.Studio {
	return store.Studio{Name: studio.Name, Phone: studio.Phone, LineID: studio.LineID}
}

func siteWallNotes(c store.Case) (string, []domain.WallLine) {
	notes := domain.WallLines(c.SiteRules, wallClient(c))
	hours := domain.WallLines(c.WorkHours, wallClient(c))
	if slices.ContainsFunc(hours, func(line domain.WallLine) bool { return line.Private != domain.WallPublic }) {
		return "", append(hours, notes...)
	}
	return c.WorkHours, notes
}

func (a *api) getSiteWall(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	c, err := a.store.GetCase(r.Context(), id)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	ctx := store.WithCaseReads(store.WithLoadedCase(r.Context(), c), c.ID)
	desk := siteWallDesk{Case: c, Drawings: []siteWallDrawing{}}
	desk.WorkHours, desk.Notes = siteWallNotes(c)
	desk.WorkCalendar = caseWorkCalendar(c)
	var drawings []store.CaseDocument
	var pins []store.PlanPin
	err = a.store.Together(ctx,
		readInto(&desk.Trades, func(ctx context.Context) ([]store.SiteWallTrade, error) { return a.store.SiteWallTrades(ctx, c) }),
		readByID(&drawings, id, a.store.ListLatestDrawings),
		readByID(&pins, id, a.store.CasePlanPins),
		readByID(&desk.Link, id, a.store.SiteWallLink),
		readInto(&desk.Studio, a.store.GetStudio))
	if err != nil {
		writeStoreError(w, err)
		return
	}
	desk.Studio = contactOnly(desk.Studio)
	if len(pins) > 0 {
		if err := a.addWallPlans(ctx, &desk, drawings, pins); err != nil {
			writeStoreError(w, err)
			return
		}
	}
	writeJSON(w, http.StatusOK, desk)
}

func (a *api) addWallPlans(ctx context.Context, desk *siteWallDesk, drawings []store.CaseDocument, pins []store.PlanPin) error {
	selections := make([][]store.CrewPlanSelection, len(desk.Trades))
	reads := make([]viewRead, len(desk.Trades))
	for i, trade := range desk.Trades {
		reads[i] = readInto(&selections[i], func(ctx context.Context) ([]store.CrewPlanSelection, error) {
			return a.wallSelections(ctx, desk.Case.ID, trade.Trade)
		})
	}
	if err := a.store.Together(ctx, reads...); err != nil {
		return err
	}
	for i := range desk.Trades {
		desk.Trades[i].Plans = desk.Trades[i].PlansOnTheWall(desk.Case, drawings, pins, selections[i])
	}
	for _, drawing := range drawings {
		if slices.ContainsFunc(desk.Trades, func(trade store.SiteWallTrade) bool {
			return slices.ContainsFunc(trade.Plans, func(plan store.SharedPlan) bool { return plan.DocumentID == drawing.ID })
		}) {
			desk.Drawings = append(desk.Drawings, siteWallDrawing{ID: drawing.ID, Title: wallClient(desk.Case).ForTheWall(drawing.Title), Version: drawing.Version})
		}
	}
	return nil
}

func (a *api) wallSelections(ctx context.Context, caseID int64, trade string) ([]store.CrewPlanSelection, error) {
	selections, err := a.shareCrewSelections(ctx, store.CrewAssignment{CaseID: caseID, CrewAssignmentInput: store.CrewAssignmentInput{Trade: trade}})
	return crewPlanSelections(selections), err
}

func (a *api) siteWallShare(ctx context.Context, c store.Case) (*shareSiteWall, error) {
	wall := &shareSiteWall{Ended: c.AcceptedAt != nil || c.ArchivedAt != nil}
	if wall.Ended {
		wall.WorkCalendar, wall.Trades = domain.WorkCalendar{OffWeekdays: []int{}, OffDates: []domain.OffDay{}}, []store.SiteWallTrade{}
		return wall, nil
	}
	wall.WorkHours, _ = siteWallNotes(c)
	wall.WorkCalendar = caseWorkCalendar(c)
	trades, err := a.store.SiteWallTrades(ctx, c)
	for i := range trades {
		trades[i].StandardsHeld = 0
	}
	wall.Trades = trades
	return wall, err
}

func (a *api) createSiteWallLink(w http.ResponseWriter, r *http.Request) {
	id, ok := a.peerCaseID(w, r)
	if !ok {
		return
	}
	token, err := a.store.EnsureShareLink(r.Context(), id, store.ShareSiteWall, id)
	respond(w, http.StatusOK, store.SiteWallLink{Token: token}, err)
}

func (a *api) renewSiteWallLink(w http.ResponseWriter, r *http.Request) {
	id, ok := a.peerCaseID(w, r)
	if !ok {
		return
	}
	token, err := a.store.RenewSiteWallLink(r.Context(), id)
	respond(w, http.StatusOK, store.SiteWallLink{Token: token}, err)
}

func (a *api) stopSiteWallLink(w http.ResponseWriter, r *http.Request) {
	id, ok := a.peerCaseID(w, r)
	if !ok {
		return
	}
	respond(w, http.StatusOK, store.SiteWallLink{Stopped: true}, a.store.StopSiteWallLink(r.Context(), id))
}
