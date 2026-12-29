package httpapi

import (
	"cmp"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/ical"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

const (
	calendarPastDays     = 60
	calendarFutureDays   = 365
	calendarUIDDomain    = "@interior-design"
	calendarCacheControl = "private, max-age=900"
	movingMark           = "要改時間｜"
)

var calendarReadsPerIP = limitRule{burst: 20, every: 30 * time.Second}

type calendarFeedResponse struct {
	Token string `json:"token"`
}

func (a *api) registerCalendar(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/calendar-feed", a.requireDesigner(a.getCalendarFeed))
	mux.HandleFunc("POST /api/calendar-feed", a.requireDesigner(a.rotateCalendarFeed))
	mux.HandleFunc("DELETE /api/calendar-feed", a.requireDesigner(a.disableCalendarFeed))
	mux.HandleFunc("GET /api/calendar/{file}", a.calendarFeed)
}

func (a *api) getCalendarFeed(w http.ResponseWriter, r *http.Request) {
	token, err := a.store.CalendarFeedToken(r.Context())
	respond(w, http.StatusOK, calendarFeedResponse{Token: token}, err)
}

func (a *api) rotateCalendarFeed(w http.ResponseWriter, r *http.Request) {
	token, err := a.store.RotateCalendarFeed(r.Context())
	a.calendarCache.clear()
	respond(w, http.StatusOK, calendarFeedResponse{Token: token}, err)
}

func (a *api) disableCalendarFeed(w http.ResponseWriter, r *http.Request) {
	err := a.store.DisableCalendarFeed(r.Context())
	a.calendarCache.clear()
	if err != nil {
		writeStoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *api) calendarFeed(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Referrer-Policy", "no-referrer")
	w.Header().Set("X-Robots-Tag", "noindex")
	if allowed, wait := a.shareWrites.allow(limitKey{name: "calendar-ip:" + clientIP(r), rule: calendarReadsPerIP}); !allowed {
		refuseShareRead(w, r, wait)
		return
	}
	token, isICS := strings.CutSuffix(r.PathValue("file"), ".ics")
	if !isICS {
		writeCalendarNotFound(w)
		return
	}
	feed := a.calendarCache.fresh()
	if feed != nil && !feed.matches(token) {
		writeCalendarNotFound(w)
		return
	}
	if feed == nil {
		built, found, err := a.buildCalendarFeed(r, token)
		if err != nil {
			writeStoreError(w, err)
			return
		}
		if !found {
			writeCalendarNotFound(w)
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
	w.Header().Set("Content-Disposition", `inline; filename="calendar.ics"`)
	_, _ = w.Write(feed.body)
}

func writeCalendarNotFound(w http.ResponseWriter) {
	writeError(w, http.StatusNotFound, "calendar_not_found", messages["calendar feed not found"])
}

func (a *api) buildCalendarFeed(r *http.Request, token string) (*calendarFeedBody, bool, error) {
	version := a.dataVersion.current()
	matches, err := a.store.CalendarFeedMatches(r.Context(), token)
	if err != nil || !matches {
		return nil, false, err
	}
	now := a.store.Now()
	today := calendarDay(now.In(domain.Taipei))
	from, to := today.AddDate(0, 0, -calendarPastDays), today.AddDate(0, 0, calendarFutureDays)
	entries, err := a.store.CalendarFeedEntries(r.Context(), from.Format(time.DateOnly), to.Format(time.DateOnly))
	if err != nil {
		return nil, false, err
	}
	studio, err := a.store.GetStudio(r.Context())
	if err != nil {
		return nil, false, err
	}
	calendar := ical.Calendar{Name: calendarName(studio), TimeZone: "Asia/Taipei", Stamp: now, Events: calendarEvents(entries, from, to)}
	return a.calendarCache.store(token, []byte(calendar.Encode()), version), true, nil
}

func calendarName(studio store.Studio) string {
	if studio.Name == "" {
		return "案場行事曆"
	}
	return studio.Name + " 案場行事曆"
}

func calendarDay(t time.Time) time.Time {
	return time.Date(t.Year(), t.Month(), t.Day(), 0, 0, 0, 0, time.UTC)
}

type calendarWindow struct {
	from, to time.Time
	events   []ical.Event
}

func (c *calendarWindow) add(event ical.Event) {
	if event.EndsOn.IsZero() {
		event.EndsOn = event.StartsOn
	}
	if event.StartsOn.After(c.to) || event.EndsOn.Before(c.from) {
		return
	}
	event.UID += calendarUIDDomain
	c.events = append(c.events, event)
}

func calendarEvents(entries store.CalendarFeedEntries, from, to time.Time) []ical.Event {
	window := &calendarWindow{from: from, to: to, events: []ical.Event{}}
	for _, crew := range entries.Crews {
		window.add(crewEvent(crew))
	}
	for _, c := range entries.Cases {
		addCaseEvents(window, c)
	}
	for _, receivable := range entries.Receivables {
		window.add(ical.Event{
			UID:         fmt.Sprintf("payment-%d-due", receivable.MilestoneID),
			Summary:     fmt.Sprintf("請款到期｜%s %s %s", receivable.CaseName, receivable.Name, formatNTD(receivable.Amount)),
			Description: fmt.Sprintf("%s 已請款，付款期限 %s；收到後記得在系統記錄收款。", receivable.RequestedAt.In(domain.Taipei).Format(time.DateOnly), receivable.DueOn),
			StartsOn:    parseDay(receivable.DueOn),
		})
	}
	for _, retention := range entries.Retention {
		window.add(ical.Event{
			UID:         fmt.Sprintf("retention-%d", retention.MilestoneID),
			Summary:     fmt.Sprintf("保留款可請款｜%s %s %s", retention.CaseName, retention.Name, formatNTD(retention.Amount)),
			Description: fmt.Sprintf("驗收後 %d 個月到期的保固保留款，可以向業主請款了。", retention.RetentionMonths),
			StartsOn:    parseDay(retention.DueOn),
		})
	}
	for _, ready := range entries.BillingReady {
		window.add(billingReadyEvent(ready))
	}
	for _, deposit := range entries.Deposits {
		if deposit.ExpectedRefundOn != "" {
			window.add(depositRefundEvent(deposit))
		}
	}
	for _, todo := range entries.Todos {
		window.add(ical.Event{
			UID:      fmt.Sprintf("todo-%d", todo.ID),
			Summary:  fmt.Sprintf("待辦｜%s（%s）", todo.Title, todo.CaseName),
			StartsOn: parseDay(todo.DueOn),
		})
	}
	for _, step := range entries.DesignSteps {
		window.add(designStepEvent(step))
	}
	for _, appointment := range entries.Appointments {
		window.add(appointmentEvent(appointment))
	}
	for _, period := range entries.Away {
		window.add(ical.Event{UID: fmt.Sprintf("away-%d", period.ID), Summary: "我不在", StartsOn: parseDay(period.StartsOn), EndsOn: parseDay(period.EndsOn)})
	}
	return window.events
}

func depositRefundEvent(deposit store.DepositDue) ical.Event {
	return ical.Event{
		UID:         fmt.Sprintf("deposit-%d-refund", deposit.DepositID),
		Summary:     fmt.Sprintf("押金該退了｜%s %s %s", deposit.CaseName, deposit.Payee, formatNTD(deposit.Amount)),
		Description: fmt.Sprintf("%s 付給%s的押金預計今天退還；拿回來後記得在案件帳務標記已退。", deposit.PaidOn, deposit.Payee),
		StartsOn:    parseDay(deposit.ExpectedRefundOn),
	}
}

func appointmentEvent(appointment store.Appointment) ical.Event {
	location := appointment.Place
	if location == "" {
		location = appointment.CaseAddress
	}
	event := ical.Event{
		UID:         fmt.Sprintf("appointment-%d", appointment.ID),
		Summary:     fmt.Sprintf("業主到場｜%s（%s）", appointment.Title, appointment.CaseName),
		Description: appointment.Note,
		Location:    location,
		StartsOn:    parseDay(appointment.StartsOn),
	}
	if appointment.IntakeID != 0 {
		event.UID, event.Summary = fmt.Sprintf("intake-%d-meeting", appointment.IntakeID), "新客見面｜"+cmp.Or(appointment.CaseName, "未命名的新客")
	}
	if appointment.Moving {
		event.Summary = movingMark + event.Summary
	}
	if at, err := time.ParseInLocation("2006-01-02 15:04", appointment.StartsOn+" "+appointment.StartsAt, domain.Taipei); err == nil {
		event.StartsAt, event.Duration = at, time.Hour
	}
	return event
}

func billingReadyEvent(ready store.BillingReadyMilestone) ical.Event {
	condition := "業主驗收完成"
	switch ready.TriggerKind {
	case domain.BillingTriggerTradeDone:
		condition = "「" + ready.Trade + "」已全部確認完工"
	case domain.BillingTriggerTradeStart:
		condition = "「" + ready.Trade + "」師傅已進場"
	case domain.BillingTriggerQuoteConfirmed:
		condition = "業主已確認報價"
	case domain.BillingTriggerAgreementSigned:
		condition = "業主已簽設計委託單"
	}
	if ready.Settled() {
		condition = "業主已簽結算單"
	}
	return ical.Event{
		UID:         fmt.Sprintf("payment-%d-ready", ready.MilestoneID),
		Summary:     fmt.Sprintf("可以請款｜%s %s %s", ready.CaseName, ready.Name, formatNTD(ready.Amount)),
		Description: condition + "，已達請款條件，記得到案件帳務請款。",
		StartsOn:    parseDay(ready.MetOn),
	}
}

func crewEvent(crew store.CrewAssignment) ical.Event {
	summary := crew.Trade
	if crew.CrewName != "" {
		summary += "｜" + crew.CrewName
	}
	summary += "｜" + crew.CaseName
	lines := []string{}
	switch {
	case crew.DoneAt != nil:
		summary += "（已完工）"
		lines = append(lines, "師傅已回報完工")
	case crew.Reschedule != nil:
		summary += "（改期申請中）"
		lines = append(lines, fmt.Sprintf("師傅申請改到 %s～%s", crew.Reschedule.StartsOn, crew.Reschedule.EndsOn))
	case crew.ByPhone:
		lines = append(lines, "電話確認進場")
	case crew.ConfirmedAt != nil:
		lines = append(lines, "師傅已確認進場")
	default:
		lines = append(lines, "師傅尚未確認進場")
	}
	if crew.CrewPhone != "" {
		lines = append(lines, "電話："+crew.CrewPhone)
	}
	if crew.Note != "" {
		lines = append(lines, "備註："+crew.Note)
	}
	lines = append(lines, workCalendarDescriptionLines(crew.WorkHours, crew.OffDays)...)
	return ical.Event{
		UID:         fmt.Sprintf("crew-%d", crew.ID),
		Summary:     summary,
		Description: strings.Join(lines, "\n"),
		Location:    crew.CaseAddress,
		StartsOn:    parseDay(crew.StartsOn),
		EndsOn:      parseDay(crew.EndsOn),
		SkipDays:    offDayTimes(crew.OffDays),
	}
}

func addCaseEvents(window *calendarWindow, c store.Case) {
	client := strings.TrimSpace(c.ClientName + " " + c.ClientPhone)
	if client != "" {
		client = "業主：" + client
	}
	if c.StartOn != "" {
		window.add(ical.Event{UID: fmt.Sprintf("case-%d-start", c.ID), Summary: "預計開工｜" + c.Name, Description: client, Location: c.Address, StartsOn: parseDay(c.StartOn)})
	}
	if c.FinishOn != "" {
		window.add(ical.Event{UID: fmt.Sprintf("case-%d-finish", c.ID), Summary: "預計完工｜" + c.Name, Description: client, Location: c.Address, StartsOn: parseDay(c.FinishOn)})
	}
	if c.Warranty != nil {
		endsOn := parseDay(c.Warranty.EndsOn)
		description := fmt.Sprintf("保固 %s 到期，建議到期前回訪，確認有沒有要保固維修的地方。", c.Warranty.EndsOn)
		if client != "" {
			description += "\n" + client
		}
		window.add(ical.Event{UID: fmt.Sprintf("warranty-%d-revisit", c.ID), Summary: "保固回訪｜" + c.Name, Description: description,
			Location: c.Address, StartsOn: endsOn.AddDate(0, 0, -domain.WarrantyReminderDays)})
	}
}

func parseDay(value string) time.Time {
	day, err := time.Parse(time.DateOnly, value)
	if err != nil {
		return time.Time{}
	}
	return day
}

func formatNTD(amount int64) string {
	digits := strconv.FormatInt(amount, 10)
	sign := ""
	if strings.HasPrefix(digits, "-") {
		sign, digits = "-", digits[1:]
	}
	var b strings.Builder
	for i, digit := range digits {
		if i > 0 && (len(digits)-i)%3 == 0 {
			b.WriteByte(',')
		}
		b.WriteRune(digit)
	}
	return sign + "NT$" + b.String()
}
