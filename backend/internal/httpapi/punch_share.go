package httpapi

import (
	"context"
	"net/http"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type sharePunch struct {
	Trade    string           `json:"trade"`
	CrewName string           `json:"crewName"`
	Items    []sharePunchItem `json:"items"`
}

type sharePunchItem struct {
	ID          int64                 `json:"id"`
	Location    string                `json:"location"`
	Description string                `json:"description"`
	PhotoIDs    []int64               `json:"photoIds"`
	FixReport   *store.PunchFixReport `json:"fixReport"`
	CreatedAt   time.Time             `json:"createdAt"`
	Mark        *store.PunchMark      `json:"mark,omitempty"`
	Recheck     *store.PunchRecheck   `json:"recheck,omitempty"`
}

func (a *api) dispatchPunchTrade(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.PunchDispatchInput
	if !decodeJSON(w, r, &input) {
		return
	}
	dispatch, err := a.store.DispatchPunchTrade(r.Context(), id, input)
	respond(w, http.StatusOK, dispatch, err)
}

func (a *api) punchScope(ctx context.Context, link store.ShareLink) (store.PunchScope, error) {
	switch link.Kind {
	case store.ShareCrew:
		assignment, err := a.store.GetCrewAssignment(ctx, link.TargetID)
		return store.PunchScope{CaseID: assignment.CaseID, Trade: assignment.Trade}, err
	case store.SharePunch:
		dispatch, err := a.store.GetPunchDispatch(ctx, link.TargetID)
		return store.PunchScope{CaseID: dispatch.CaseID, Trade: dispatch.Trade}, err
	default:
		return store.PunchScope{}, store.ErrNotFound
	}
}

func (a *api) sharePunchItems(ctx context.Context, scope store.PunchScope) ([]sharePunchItem, error) {
	items, err := a.store.ListOpenPunchItemsForTrade(ctx, scope)
	if err != nil {
		return nil, err
	}
	shared := make([]sharePunchItem, 0, len(items))
	for _, item := range items {
		shared = append(shared, sharePunchItem{ID: item.ID, Location: item.Location, Description: item.Description,
			PhotoIDs: item.PhotoIDs, FixReport: item.FixReport, CreatedAt: item.CreatedAt, Mark: item.Mark, Recheck: item.Recheck})
	}
	return shared, nil
}

func (a *api) buildPunch(ctx context.Context, link store.ShareLink) (*sharePunch, error) {
	dispatch, err := a.store.GetPunchDispatch(ctx, link.TargetID)
	if err != nil {
		return nil, err
	}
	items, err := a.sharePunchItems(ctx, store.PunchScope{CaseID: dispatch.CaseID, Trade: dispatch.Trade})
	if err != nil {
		return nil, err
	}
	return &sharePunch{Trade: dispatch.Trade, CrewName: dispatch.CrewName, Items: items}, nil
}

func (a *api) punchPhotoVisible(ctx context.Context, link store.ShareLink, photo store.Photo) bool {
	if photo.CaseID != link.CaseID || photo.ExpenseID != nil {
		return false
	}
	itemID := photo.PunchItemID
	if itemID == nil {
		itemID = photo.PunchFixID
	}
	if itemID == nil {
		return false
	}
	scope, err := a.punchScope(ctx, link)
	if err != nil {
		return false
	}
	item, err := a.store.PunchItemInScope(ctx, scope, *itemID)
	return err == nil && item.Status == store.PunchOpen
}

func (a *api) sharedPunchItem(w http.ResponseWriter, r *http.Request) (store.ShareLink, store.PunchScope, int64, bool) {
	link, ok := a.resolve(w, r)
	if !ok {
		return link, store.PunchScope{}, 0, false
	}
	if link.Kind != store.ShareCrew && link.Kind != store.SharePunch {
		writeError(w, http.StatusBadRequest, "not_punch", "這個連結不能回報缺失改善")
		return link, store.PunchScope{}, 0, false
	}
	id, ok := pathID(w, r, "id")
	if !ok {
		return link, store.PunchScope{}, 0, false
	}
	scope, err := a.punchScope(r.Context(), link)
	if err != nil {
		writeStoreError(w, err)
		return link, store.PunchScope{}, 0, false
	}
	return link, scope, id, true
}

func (a *api) uploadPunchFixPhoto(w http.ResponseWriter, r *http.Request) {
	_, scope, id, ok := a.sharedPunchItem(w, r)
	if !ok {
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, store.MaxPhotoBytes+(1<<20))
	file, header, err := r.FormFile("photo")
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid", "請選擇照片（15 MB 以內）")
		return
	}
	defer func() { _ = file.Close() }()
	a.shareUploads.Lock()
	photo, err := a.store.SavePunchFixPhoto(r.Context(), scope, id, header.Header.Get("Content-Type"), file)
	a.shareUploads.Unlock()
	if err != nil {
		writeStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]int64{"id": photo.ID})
}

func (a *api) reportPunchFix(w http.ResponseWriter, r *http.Request) {
	link, scope, id, ok := a.sharedPunchItem(w, r)
	if !ok {
		return
	}
	var input store.PunchFixInput
	if !decodeJSON(w, r, &input) {
		return
	}
	if _, err := a.store.ReportPunchFix(r.Context(), scope, id, input); err != nil {
		writeStoreError(w, err)
		return
	}
	view, err := a.buildShareView(r.Context(), link)
	respond(w, http.StatusOK, view, err)
}
