package httpapi

import (
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/Jyunlion/interior_design/backend/internal/ical"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

const (
	siteRulesSummaryLines = 3
	siteRulesSummaryRunes = 120
)

func (a *api) registerShareCalendar(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/share/{token}/calendar.ics", a.crewVisitCalendar)
	mux.HandleFunc("GET /api/share/{token}/appointments/{id}/calendar.ics", a.appointmentCalendar)
}

func (a *api) allowShareCalendarRead(w http.ResponseWriter, r *http.Request) bool {
	allowed, wait := a.shareWrites.allow(limitKey{name: "share-ics-ip:" + clientIP(r), rule: calendarReadsPerIP})
	if !allowed {
		w.Header().Set("Retry-After", strconv.Itoa(int(wait.Seconds())+1))
		writeError(w, http.StatusTooManyRequests, "too_many_requests", messages["too many share writes"])
	}
	return allowed
}

func writeShareCalendarNotFound(w http.ResponseWriter) {
	writeError(w, http.StatusNotFound, "not_found", "找不到這個行程")
}

func (a *api) crewVisitCalendar(w http.ResponseWriter, r *http.Request) {
	if !a.allowShareCalendarRead(w, r) {
		return
	}
	link, ok := a.resolve(w, r)
	if !ok {
		return
	}
	if link.Kind != store.ShareCrew {
		writeShareCalendarNotFound(w)
		return
	}
	assignment, err := a.store.GetCrewAssignment(r.Context(), link.TargetID)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	event := crewVisitEvent(assignment, shareURL(r, link.Token))
	a.writeEventFile(w, fmt.Sprintf("crew-visit-%d.ics", assignment.ID), event)
}

func (a *api) appointmentCalendar(w http.ResponseWriter, r *http.Request) {
	if !a.allowShareCalendarRead(w, r) {
		return
	}
	link, ok := a.resolve(w, r)
	if !ok {
		return
	}
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if link.Kind != store.ShareProgress || err != nil {
		writeShareCalendarNotFound(w)
		return
	}
	appointment, err := a.store.UpcomingCaseAppointment(r.Context(), link.CaseID, id)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	event := clientAppointmentEvent(appointment, shareURL(r, link.Token))
	a.writeEventFile(w, fmt.Sprintf("appointment-%d.ics", appointment.ID), event)
}

func (a *api) writeEventFile(w http.ResponseWriter, filename string, event ical.Event) {
	event.UID += calendarUIDDomain
	event.Busy = true
	calendar := ical.Calendar{TimeZone: "Asia/Taipei", Stamp: a.store.Now(), Events: []ical.Event{event}, Download: true}
	w.Header().Set("X-Robots-Tag", "noindex")
	w.Header().Set("Content-Type", "text/calendar; charset=utf-8")
	w.Header().Set("Content-Disposition", `attachment; filename="`+filename+`"`)
	_, _ = w.Write([]byte(calendar.Encode()))
}

func shareURL(r *http.Request, token string) string {
	scheme := "http"
	if r.TLS != nil || r.Header.Get("X-Forwarded-Proto") == "https" {
		scheme = "https"
	}
	return scheme + "://" + r.Host + "/s/" + token
}

func crewVisitEvent(assignment store.CrewAssignment, link string) ical.Event {
	lines := []string{}
	if rules := siteRulesSummary(assignment.SiteRules); rules != "" {
		lines = append(lines, "工地須知："+rules)
	}
	lines = append(lines, workCalendarDescriptionLines(assignment.WorkHours, assignment.OffDays)...)
	lines = append(lines, "進場資訊與回報："+link)
	return ical.Event{
		UID:         fmt.Sprintf("crew-visit-%d", assignment.ID),
		Summary:     fmt.Sprintf("進場｜%s（%s）", assignment.Trade, assignment.CaseName),
		Description: strings.Join(lines, "\n"),
		Location:    assignment.CaseAddress,
		StartsOn:    parseDay(assignment.StartsOn),
		EndsOn:      parseDay(assignment.EndsOn),
		SkipDays:    offDayTimes(assignment.OffDays),
	}
}

func siteRulesSummary(rules string) string {
	kept := []string{}
	for _, line := range strings.Split(rules, "\n") {
		if line = strings.TrimSpace(line); line != "" && len(kept) < siteRulesSummaryLines {
			kept = append(kept, line)
		}
	}
	summary := strings.Join(kept, "\n")
	if utf8.RuneCountInString(summary) > siteRulesSummaryRunes {
		summary = string([]rune(summary)[:siteRulesSummaryRunes]) + "…"
	}
	return summary
}

func clientAppointmentEvent(appointment store.Appointment, link string) ical.Event {
	event := appointmentEvent(appointment)
	event.UID = fmt.Sprintf("appointment-visit-%d", appointment.ID)
	event.Summary = fmt.Sprintf("到場｜%s（%s）", appointment.Title, appointment.CaseName)
	lines := []string{}
	if appointment.Note != "" {
		lines = append(lines, appointment.Note)
	}
	event.Description = strings.Join(append(lines, "工程進度與回覆："+link), "\n")
	return event
}
