package httpapi

import (
	"context"
	"fmt"
	"net/http"
	"slices"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type noticeGap string

const (
	noticeNeedsSchedule    noticeGap = "schedule"
	noticeScheduleOver     noticeGap = "over"
	noticeNeedsHours       noticeGap = "hours"
	noticeHoursPrivate     noticeGap = "hoursPrivate"
	noticeNeedsContact     noticeGap = "contact"
	unnamedTradeOnTheSheet           = "施工"
)

type noticeGiven struct {
	On      string                `json:"on"`
	From    string                `json:"from"`
	To      string                `json:"to"`
	Changes []domain.NoticeChange `json:"changes"`
}

type neighborNoticeDesk struct {
	Key          string              `json:"key"`
	Ended        bool                `json:"ended"`
	Missing      []noticeGap         `json:"missing"`
	From         string              `json:"from"`
	To           string              `json:"to"`
	WorkHours    string              `json:"workHours"`
	WorkCalendar domain.WorkCalendar `json:"workCalendar"`
	Noise        []domain.NoisyTrade `json:"noise"`
	SundayTrades []string            `json:"sundayTrades"`
	Place        string              `json:"place"`
	Places       []string            `json:"places"`
	ContactName  string              `json:"contactName"`
	ContactPhone string              `json:"contactPhone"`
	Given        *noticeGiven        `json:"given,omitempty"`
}

func (a *api) registerNeighborNotice(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/cases/{id}/neighbor-notice":        listAction(a.neighborNotice),
		"PUT /api/cases/{id}/neighbor-notice":        listInput(a.chooseNeighborNotice),
		"POST /api/cases/{id}/neighbor-notice/given": listInput(a.giveNeighborNotice),
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
}

type noticeReads struct {
	c      store.Case
	plan   store.NeighborNoticePlan
	visits []domain.NoticeVisit
	studio store.Studio
}

func (a *api) readNotice(ctx context.Context, caseID int64) (noticeReads, error) {
	var reads noticeReads
	err := a.store.Together(ctx,
		readByID(&reads.c, caseID, a.store.GetCase),
		readByID(&reads.plan, caseID, a.store.NeighborNotice),
		func(ctx context.Context) error {
			schedule, err := a.store.AssignmentsOfCases(ctx, []int64{caseID})
			reads.visits = store.NoticeVisits(schedule)
			return err
		},
		readInto(&reads.studio, a.store.GetStudio))
	return reads, err
}

func (reads noticeReads) facts(today string) store.NeighborNoticeFacts {
	return reads.plan.FactsFor(reads.c, caseWorkCalendar(reads.c), reads.visits, today)
}

func chosenText(chosen *string, usual string) string {
	if chosen != nil {
		return *chosen
	}
	return usual
}

func (a *api) neighborNotice(ctx context.Context, caseID int64) (neighborNoticeDesk, error) {
	reads, err := a.readNotice(ctx, caseID)
	if err != nil {
		return neighborNoticeDesk{}, err
	}
	return reads.desk(a.todayInTaipei()), nil
}

func (reads noticeReads) usual() store.NeighborNoticeUsual {
	usual := store.NeighborNoticeUsual{ContactName: reads.studio.Name, ContactPhone: reads.studio.Phone}
	if places := domain.NoticePlaces(reads.c.Address); len(places) > 0 {
		usual.Place = places[0]
	}
	return usual
}

func (reads noticeReads) desk(today string) neighborNoticeDesk {
	c, client := reads.c, wallClient(reads.c)
	facts, usual := reads.facts(today), reads.usual()
	desk := neighborNoticeDesk{Key: facts.Key(), Ended: c.AcceptedAt != nil || c.ArchivedAt != nil, From: facts.From, To: facts.To,
		WorkHours: facts.WorkHours, WorkCalendar: caseWorkCalendar(c), Noise: facts.Noise, SundayTrades: []string{}, Places: domain.NoticePlaces(c.Address),
		ContactName: chosenText(reads.plan.ContactName, usual.ContactName), ContactPhone: chosenText(reads.plan.ContactPhone, usual.ContactPhone), Place: chosenText(reads.plan.Place, usual.Place)}
	for i := range desk.Noise {
		desk.Noise[i].Trade = tradeForNeighbors(client, desk.Noise[i].Trade)
	}
	if slices.Contains(desk.WorkCalendar.OffWeekdays, int(time.Sunday)) {
		for _, visit := range reads.visits {
			if trade := tradeForNeighbors(client, visit.Trade); visit.SundayWork && !visit.Done && !slices.Contains(desk.SundayTrades, trade) {
				desk.SundayTrades = append(desk.SundayTrades, trade)
			}
		}
	}
	desk.Missing = desk.gaps(c.WorkHours, today)
	if given := reads.plan.Given; given != nil {
		desk.Given = &noticeGiven{On: given.On, From: given.Facts.From, To: given.Facts.To, Changes: facts.Changes}
	}
	return desk
}

func tradeForNeighbors(client domain.WallClientInfo, trade string) string {
	if shown := client.ForTheWall(trade); shown != "" {
		return shown
	}
	return unnamedTradeOnTheSheet
}

func (desk neighborNoticeDesk) gaps(writtenHours, today string) []noticeGap {
	gaps := []noticeGap{}
	switch {
	case desk.From == "":
		gaps = append(gaps, noticeNeedsSchedule)
	case desk.To < today:
		gaps = append(gaps, noticeScheduleOver)
	}
	switch {
	case desk.WorkHours != "":
	case writtenHours == "":
		gaps = append(gaps, noticeNeedsHours)
	default:
		gaps = append(gaps, noticeHoursPrivate)
	}
	if desk.ContactPhone == "" {
		gaps = append(gaps, noticeNeedsContact)
	}
	return gaps
}

func (a *api) chooseNeighborNotice(ctx context.Context, caseID int64, input store.NeighborNoticeInput) (neighborNoticeDesk, error) {
	reads, err := a.readNotice(ctx, caseID)
	if err != nil {
		return neighborNoticeDesk{}, err
	}
	if err := a.store.ChooseNeighborNotice(ctx, reads.c, input, reads.usual()); err != nil {
		return neighborNoticeDesk{}, err
	}
	return a.neighborNotice(ctx, caseID)
}

func (a *api) giveNeighborNotice(ctx context.Context, caseID int64, input store.NeighborNoticeGivenInput) (neighborNoticeDesk, error) {
	reads, err := a.readNotice(ctx, caseID)
	if err != nil {
		return neighborNoticeDesk{}, err
	}
	facts := reads.facts(a.todayInTaipei()).NoticeFacts
	if input.Key != facts.Key() || facts.From == "" {
		return neighborNoticeDesk{}, fmt.Errorf("%w: the schedule changed after the notice was made", store.ErrContentChanged)
	}
	if err := a.store.GiveNeighborNotice(ctx, caseID, facts, input.Kept); err != nil {
		return neighborNoticeDesk{}, err
	}
	return a.neighborNotice(ctx, caseID)
}
