package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/ical"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

const (
	crewFeedPastDays       = 30
	crewUnreportedPastDays = 30
)

type crewScheduleView struct {
	Kind     store.ShareKind    `json:"kind"`
	Studio   *store.Studio      `json:"studio,omitempty"`
	Schedule store.CrewSchedule `json:"schedule"`

	StopNotices []store.ShareStopNotice `json:"stopNotices,omitempty"`
}

func (a *api) rotateCrewScheduleLink(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	token, err := a.store.RotateCrewScheduleLink(r.Context(), id)
	respond(w, http.StatusOK, shareLinkResponse{Token: token}, err)
}

func (a *api) revokeCrewScheduleLink(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	if err := a.store.RevokeCrewScheduleLink(r.Context(), id); err != nil {
		writeStoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *api) registerCrewScheduleShare(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/share/{token}/schedule.ics", a.crewScheduleCalendar)
	mux.HandleFunc("POST /api/share/{token}/visits/{id}/confirm", a.limitShareWrite(a.confirmCrewScheduleVisit))
	mux.HandleFunc("POST /api/share/{token}/visits/{id}/labor", a.limitShareWrite(a.reportCrewScheduleLabor))
	mux.HandleFunc("POST /api/share/{token}/visits/{id}/leave", a.limitShareWrite(a.leaveScheduledSite))
}

func (a *api) confirmCrewScheduleVisit(w http.ResponseWriter, r *http.Request) {
	var request confirmRequest
	a.scheduleVisitAction(w, r, &request, func(token string, id int64) error {
		by := requester(r, request.Name)
		by.Seen = request.Seen
		return a.store.ConfirmCrewScheduleVisit(r.Context(), token, id, by)
	})
}

func (a *api) reportCrewScheduleLabor(w http.ResponseWriter, r *http.Request) {
	var input store.CrewScheduleLaborInput
	a.scheduleVisitAction(w, r, &input, func(token string, id int64) error {
		return a.store.ReportCrewScheduleLabor(r.Context(), token, id, input)
	})
}

func (a *api) leaveScheduledSite(w http.ResponseWriter, r *http.Request) {
	var input store.LeaveInput
	a.scheduleVisitAction(w, r, &input, func(token string, id int64) error {
		return a.store.LeaveSiteFromSchedule(r.Context(), token, id, input)
	})
}

func (a *api) scheduleVisitAction(w http.ResponseWriter, r *http.Request, input any, act func(token string, id int64) error) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Referrer-Policy", "no-referrer")
	token := r.PathValue("token")
	exists, err := a.store.CrewScheduleExists(r.Context(), token)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	if !exists {
		writeError(w, http.StatusNotFound, "link_not_found", "連結已失效，請向設計師索取新連結")
		return
	}
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	if !decodeJSON(w, r, input) {
		return
	}
	err = act(token, id)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "visit_not_found", "這筆進場已更動，請重新整理後再試一次")
		return
	}
	if err != nil {
		writeStoreError(w, err)
		return
	}
	view, err := a.buildCrewScheduleView(r.Context(), token)
	respond(w, http.StatusOK, view, err)
}

func (a *api) crewStudio(ctx context.Context) (*store.Studio, error) {
	studio, _, err := a.studioWithColor(ctx)
	return studio, err
}

func (a *api) studioWithColor(ctx context.Context) (*store.Studio, string, error) {
	studio, err := a.store.GetStudio(ctx)
	if err != nil {
		return nil, "", err
	}
	color := studio.Color
	studio = studio.ForClients().WithoutBankAccount()
	studio.TaxID = ""
	studio.Address = ""
	if studio.IsEmpty() {
		return nil, color, nil
	}
	return &studio, color, nil
}

func (a *api) buildCrewScheduleView(ctx context.Context, token string) (crewScheduleView, error) {
	now := a.store.Now()
	schedule, err := a.store.CrewScheduleByToken(ctx, token, taipeiDay(now.AddDate(0, 0, -crewUnreportedPastDays)))
	if err != nil {
		return crewScheduleView{}, err
	}
	schedule.SplitByToday(taipeiDay(now))
	view := crewScheduleView{Kind: store.ShareCrewSchedule, Schedule: schedule}
	err = a.store.Together(ctx,
		func(ctx context.Context) error { return a.store.AddCrewScheduleNeeds(ctx, token, &view.Schedule) },
		readInto(&view.StopNotices, func(ctx context.Context) ([]store.ShareStopNotice, error) {
			return a.store.CrewScheduleStopNotices(ctx, token)
		}),
		readInto(&view.Studio, a.crewStudio))
	return view, err
}

func (a *api) serveCrewSchedule(w http.ResponseWriter, r *http.Request, token string, stamp shareViewStamp) bool {
	view, err := a.buildCrewScheduleView(r.Context(), token)
	if errors.Is(err, store.ErrNotFound) {
		return false
	}
	if err != nil {
		writeStoreError(w, err)
		return true
	}
	body, err := json.Marshal(view)
	if err != nil {
		writeStoreError(w, err)
		return true
	}
	var openRecordedAt time.Time
	if !a.authenticated(r) && a.recordShareOpen(r.Context(), token) {
		openRecordedAt = a.store.Now()
	}
	body = append(body, '\n')
	a.shareCache.store(token, body, stamp, openRecordedAt)
	writeShareBody(w, body)
	return true
}

func (a *api) crewScheduleCalendar(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Referrer-Policy", "no-referrer")
	w.Header().Set("X-Robots-Tag", "noindex")
	if !a.allowShareCalendarRead(w, r) {
		return
	}
	token := r.PathValue("token")
	feed := a.crewFeeds.fresh(token)
	if feed == nil {
		built, err := a.buildCrewScheduleFeed(r, token)
		if errors.Is(err, store.ErrNotFound) {
			writeError(w, http.StatusNotFound, "link_not_found", "連結已失效，請向設計師索取新連結")
			return
		}
		if err != nil {
			writeStoreError(w, err)
			return
		}
		feed = built
	}
	w.Header().Set("Cache-Control", calendarCacheControl)
	w.Header().Set("ETag", feed.etag)
	if etagMatches(r.Header.Get("If-None-Match"), feed.etag) {
		w.WriteHeader(http.StatusNotModified)
		return
	}
	w.Header().Set("Content-Type", "text/calendar; charset=utf-8")
	w.Header().Set("Content-Disposition", `inline; filename="schedule.ics"`)
	_, _ = w.Write(feed.body)
}

func (a *api) buildCrewScheduleFeed(r *http.Request, token string) (*calendarFeedBody, error) {
	version := a.dataVersion.current()
	now := a.store.Now()
	day := taipeiDay(now)
	today := calendarDay(now.In(domain.Taipei))
	schedule, err := a.store.CrewScheduleByToken(r.Context(), token, today.AddDate(0, 0, -crewFeedPastDays).Format(time.DateOnly))
	if err != nil {
		return nil, err
	}
	studio, err := a.crewStudio(r.Context())
	if err != nil {
		return nil, err
	}
	window := &calendarWindow{from: today.AddDate(0, 0, -crewFeedPastDays), to: today.AddDate(0, 0, calendarFutureDays), events: []ical.Event{}}
	for _, visit := range schedule.Visits {
		event := crewScheduleEvent(visit, r)
		event.Busy = !visit.CalledOff
		window.add(event)
	}
	calendar := ical.Calendar{Name: crewScheduleCalendarName(studio, schedule.CrewName), TimeZone: "Asia/Taipei", Stamp: now, Events: window.events}
	return a.crewFeeds.store(token, []byte(calendar.Encode()), version, day), nil
}

func crewScheduleCalendarName(studio *store.Studio, crewName string) string {
	name := crewName + " 進場行程"
	if studio != nil && studio.Name != "" {
		return studio.Name + "・" + name
	}
	return name
}

func crewScheduleEvent(visit store.CrewScheduleVisit, r *http.Request) ical.Event {
	summary := fmt.Sprintf("進場｜%s（%s）", visit.Trade, visit.CaseName)
	status := "尚未確認進場"
	switch {
	case visit.CalledOff:
		summary += "（不用進場了）"
		status = "設計師說這次不用進場了"
	case visit.Done:
		summary += "（已完工）"
		status = "已回報完工"
	case visit.Rescheduling:
		summary += "（改期申請中）"
		status = "改期申請中，等設計師回覆"
	case visit.Confirmed:
		status = "已確認進場"
	}
	lines := []string{status}
	if visit.CrewToken != "" {
		lines = append(lines, "進場資訊與回報："+shareURL(r, visit.CrewToken))
	} else {
		lines = append(lines, "設計師還沒傳進場連結")
	}
	lines = append(lines, workCalendarDescriptionLines(visit.WorkHours, visit.ScheduleOffDays)...)
	return ical.Event{
		UID:         fmt.Sprintf("crew-visit-%d", visit.ID),
		Summary:     summary,
		Description: strings.Join(lines, "\n"),
		Location:    visit.Address,
		StartsOn:    parseDay(visit.StartsOn),
		EndsOn:      parseDay(visit.EndsOn),
		SkipDays:    offDayTimes(visit.ScheduleOffDays),
	}
}

type crewFeedEntry struct {
	feed *calendarFeedBody
	day  string
}

type crewFeedCache struct {
	mu      sync.Mutex
	version *dataVersion
	now     func() time.Time
	limit   int
	entries map[string]crewFeedEntry
}

func newCrewFeedCache(version *dataVersion, now func() time.Time, limit int) *crewFeedCache {
	return &crewFeedCache{version: version, now: now, limit: limit, entries: map[string]crewFeedEntry{}}
}

func (c *crewFeedCache) fresh(token string) *calendarFeedBody {
	c.mu.Lock()
	defer c.mu.Unlock()
	entry, ok := c.entries[token]
	if !ok {
		return nil
	}
	now := c.now()
	if entry.feed.version != c.version.current() || entry.day != taipeiDay(now) || !now.Before(entry.feed.expires) {
		delete(c.entries, token)
		return nil
	}
	return entry.feed
}

func (c *crewFeedCache) store(token string, body []byte, version uint64, day string) *calendarFeedBody {
	feed := &calendarFeedBody{token: token, body: body, etag: calendarETag(body), version: version, expires: c.now().Add(calendarCacheTTL)}
	c.mu.Lock()
	defer c.mu.Unlock()
	if version != c.version.current() {
		return feed
	}
	if len(c.entries) >= c.limit {
		clear(c.entries)
	}
	c.entries[token] = crewFeedEntry{feed: feed, day: day}
	return feed
}
