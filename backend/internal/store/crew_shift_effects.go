package store

import (
	"cmp"
	"context"
	"slices"
	"strings"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const maxDaysDeliveredEarly = 3

type CrewShiftClash struct {
	CaseID   int64    `json:"caseId"`
	CaseName string   `json:"caseName"`
	Days     []string `json:"days"`
}

type ShiftedTrade struct {
	Trade    string `json:"trade"`
	StartsOn string `json:"startsOn"`
	EndsOn   string `json:"endsOn"`
	Working  bool   `json:"working"`
}

type ShiftedAppointment struct {
	ID       int64        `json:"id"`
	Title    string       `json:"title"`
	StartsOn string       `json:"startsOn"`
	StartsAt string       `json:"startsAt"`
	Now      ShiftedTrade `json:"now"`
}

type ShiftedDelivery struct {
	ID         int64        `json:"id"`
	Item       string       `json:"item"`
	Vendor     string       `json:"vendor"`
	ExpectedOn string       `json:"expectedOn"`
	DaysEarly  int          `json:"daysEarly"`
	Now        ShiftedTrade `json:"now"`
}

func (s *Store) addShiftClashes(ctx context.Context, plan *CrewShiftPlan) error {
	moving := plan.moving()
	first, last := moving[0].To.StartsOn, moving[0].To.EndsOn
	ids := []int64{}
	for _, visit := range moving {
		first, last = min(first, visit.To.StartsOn), max(last, visit.To.EndsOn)
		ids = append(ids, visit.ID)
	}
	others, err := s.queryCrewAssignments(ctx, `NOT c.is_sample AND c.archived_at IS NULL AND a.done_at IS NULL AND a.case_id <> ? AND a.starts_on <= ? AND a.ends_on >= ?`, plan.CaseID, last, first)
	if err != nil {
		return err
	}
	for _, other := range others {
		ids = append(ids, other.ID)
	}
	contacts, err := s.CrewInsuranceByAssignment(ctx, ids)
	if err != nil {
		return err
	}
	samePerson := func(visit *CrewShiftVisit, other CrewAssignment) bool {
		own, known := contacts[visit.ID]
		theirs, listed := contacts[other.ID]
		return known && listed && own.ContactID == theirs.ContactID ||
			strings.TrimSpace(visit.CrewName) != "" && strings.TrimSpace(visit.CrewName) == strings.TrimSpace(other.CrewName)
	}
	for _, visit := range moving {
		for _, other := range others {
			if !samePerson(visit, other) {
				continue
			}
			if days := plan.sharedDays(*visit, other); len(days) > 0 {
				visit.addClash(other, days)
			}
		}
	}
	return nil
}

func (v *CrewShiftVisit) addClash(other CrewAssignment, days []string) {
	index := slices.IndexFunc(v.Clashes, func(clash CrewShiftClash) bool { return clash.CaseID == other.CaseID })
	if index < 0 {
		v.Clashes = append(v.Clashes, CrewShiftClash{CaseID: other.CaseID, CaseName: other.CaseName, Days: days})
		return
	}
	merged := slices.Concat(v.Clashes[index].Days, days)
	slices.Sort(merged)
	v.Clashes[index].Days = slices.Compact(merged)
}

func (p *CrewShiftPlan) sharedDays(visit CrewShiftVisit, other CrewAssignment) []string {
	days := []string{}
	for _, day := range domain.OffDaysInRange(max(visit.To.StartsOn, other.StartsOn), min(visit.To.EndsOn, other.EndsOn), "") {
		theirsOff := slices.ContainsFunc(other.OffDays, func(off domain.OffDay) bool { return off.Date == day.Date })
		if !theirsOff && p.WorkCalendar.ForCrew(visit.SundayWork).OffReason(day.Date) == "" {
			days = append(days, day.Date)
		}
	}
	return days
}

type visitPhase int

const (
	beforeVisit visitPhase = iota
	duringVisit
	afterVisit
)

func phaseOf(dates CrewDates, day string) visitPhase {
	switch {
	case day < dates.StartsOn:
		return beforeVisit
	case day <= dates.EndsOn:
		return duringVisit
	default:
		return afterVisit
	}
}

func (p *CrewShiftPlan) tradeNowInTheWay(day string) (ShiftedTrade, bool) {
	var affected []*CrewShiftVisit
	for _, visit := range p.moving() {
		if phaseOf(visit.To, day) < phaseOf(visit.From, day) {
			affected = append(affected, visit)
		}
	}
	if len(affected) == 0 {
		return ShiftedTrade{}, false
	}
	visit := slices.MaxFunc(affected, func(a, b *CrewShiftVisit) int { return cmp.Compare(a.From.StartsOn, b.From.StartsOn) })
	return ShiftedTrade{Trade: visit.Trade, StartsOn: visit.To.StartsOn, EndsOn: visit.To.EndsOn, Working: phaseOf(visit.To, day) == duringVisit}, true
}

func (s *Store) shiftedAppointments(ctx context.Context, plan *CrewShiftPlan) ([]ShiftedAppointment, error) {
	upcoming, err := s.UpcomingAppointments(ctx, plan.CaseID)
	if err != nil {
		return nil, err
	}
	shifted := []ShiftedAppointment{}
	for _, appointment := range upcoming {
		if appointment.Place != "" && appointment.Place != plan.address {
			continue
		}
		if now, ok := plan.tradeNowInTheWay(appointment.StartsOn); ok {
			shifted = append(shifted, ShiftedAppointment{ID: appointment.ID, Title: appointment.Title, StartsOn: appointment.StartsOn, StartsAt: appointment.StartsAt, Now: now})
		}
	}
	return shifted, nil
}

func (s *Store) shiftedDeliveries(ctx context.Context, plan *CrewShiftPlan) ([]ShiftedDelivery, error) {
	orders, err := s.queryMaterialOrders(ctx, `mo.case_id = ? AND mo.arrived_on = '' AND mo.expected_on >= ?`, plan.CaseID, s.taipeiToday())
	if err != nil {
		return nil, err
	}
	shifted := []ShiftedDelivery{}
	for _, order := range orders {
		delivery := ShiftedDelivery{ID: order.ID, Item: order.Item, Vendor: order.Vendor, ExpectedOn: order.ExpectedOn}
		var affected bool
		if order.Trade == "" {
			delivery.Now, affected = plan.tradeNowInTheWay(order.ExpectedOn)
		} else {
			delivery.Now, delivery.DaysEarly, affected = plan.arrivesTooEarly(order)
		}
		if affected {
			shifted = append(shifted, delivery)
		}
	}
	return shifted, nil
}

func (p *CrewShiftPlan) arrivesTooEarly(order MaterialOrder) (ShiftedTrade, int, bool) {
	var first CrewDates
	for _, visit := range p.visits {
		dates := visit.From
		if index := slices.IndexFunc(p.moving(), func(moving *CrewShiftVisit) bool { return moving.ID == visit.ID }); index >= 0 {
			dates = p.moving()[index].To
		}
		if domain.SameTrade(visit.Trade, order.Trade) && (first.StartsOn == "" || dates.StartsOn < first.StartsOn) {
			first = dates
		}
	}
	if first.StartsOn <= order.CrewStartsOn || first.StartsOn <= order.ExpectedOn {
		return ShiftedTrade{}, 0, false
	}
	early := p.WorkCalendar.WorkingDaysBetween(order.ExpectedOn, shiftDate(first.StartsOn, -1))
	return ShiftedTrade{Trade: order.Trade, StartsOn: first.StartsOn, EndsOn: first.EndsOn}, early, early > maxDaysDeliveredEarly
}
