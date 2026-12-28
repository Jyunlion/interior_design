package store

import (
	"encoding/json"
	"fmt"
	"slices"
	"strings"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type MoveInSources struct {
	Today    string
	FinishOn string
	Calendar domain.WorkCalendar
	Scope    ConstructionScope
	Plan     MoveInPlan
	Visits   []CrewAssignment
}

func (sources MoveInSources) Facts() domain.MoveInFacts {
	facts := domain.MoveInFacts{Today: sources.Today, FinishOn: sources.FinishOn, Calendar: sources.Calendar, ScopeKnown: sources.Scope.Signed, TradesLeft: sources.Scope.UnscheduledTrades, Fixed: sources.Plan.Fixed()}
	for _, visit := range sources.Visits {
		if visit.CalledOffAt != nil {
			continue
		}
		done, declared := visit.DoneAt != nil, sources.Scope.DeclaredDone(visit)
		endsOn := sources.Calendar.CrewLeavesOn(visit.StartsOn, visit.EndsOn, visit.SundayWork)
		switch {
		case done:
			endsOn = taipeiDate(visit.DoneAt)
		case declared:
			endsOn = min(endsOn, taipeiDate(sources.Scope.FinishedAt))
		}
		facts.Visits = append(facts.Visits, domain.MoveInVisit{Trade: visit.Trade, StartsOn: sources.Calendar.CrewEntersOn(visit.StartsOn, visit.EndsOn, visit.SundayWork), EndsOn: endsOn,
			Confirmed: declared || (done && visit.DoneConfirmedAt != nil), OnHold: !done && !declared && !visit.HasWorkingDay()})
	}
	return facts
}

type placementVisitScan struct {
	Trade       string      `json:"trade"`
	StartsOn    string      `json:"startsOn"`
	EndsOn      string      `json:"endsOn"`
	SundayWork  bool        `json:"sundayWork"`
	DoneAt      string      `json:"doneAt"`
	ConfirmedAt string      `json:"confirmedAt"`
	Covered     coveredDays `json:"covered"`
}

type placementScan struct {
	CaseID         int64                `json:"caseId"`
	FinishOn       string               `json:"finishOn"`
	MoveIn         string               `json:"moveIn"`
	Wishes         string               `json:"wishes"`
	OffWeekdays    string               `json:"offWeekdays"`
	WorkOnHolidays bool                 `json:"workOnHolidays"`
	ExtraOff       string               `json:"extraOff"`
	NoticeOff      string               `json:"noticeOff"`
	Work           constructionWork     `json:"work"`
	Visits         []placementVisitScan `json:"visits"`
}

type casePlacement struct {
	caseID int64
	days   FurnishingDays
	trades []string
	wishes []FurnishingWish
}

func placementOf(cases string) string {
	return strings.ReplaceAll(`json_build_object('caseId', @.id, 'finishOn', @.finish_on, 'moveIn', @.move_in_plan, 'wishes', @.furnishing_plan,
		'offWeekdays', @.off_weekdays, 'workOnHolidays', @.work_on_holidays, 'extraOff', @.extra_off_dates, 'noticeOff', `+stopNoticeOffOf("@.id")+`,
		'work', `+constructionWorkOf("@")+`,
		'visits', (SELECT json_agg(json_build_object('trade', pv.trade, 'startsOn', pv.starts_on, 'endsOn', pv.ends_on, 'sundayWork', pv.sunday_work,
			'doneAt', pv.done_at, 'confirmedAt', pv.done_confirmed_at, 'covered', `+coveredDaysOf("pv")+`) ORDER BY pv.starts_on, pv.id) FROM `+siteVisits+` pv WHERE pv.case_id = @.id))`, "@", cases)
}

func (scan placementVisitScan) visit(calendar crewCalendarScan) CrewAssignment {
	calendar.covered = scan.Covered
	own := calendar.workCalendar()
	startsOn := own.CrewEntersOn(scan.StartsOn, scan.EndsOn, scan.SundayWork)
	visit := CrewAssignment{CrewAssignmentInput: CrewAssignmentInput{Trade: scan.Trade, StartsOn: startsOn, EndsOn: scan.EndsOn, SundayWork: scan.SundayWork},
		DoneAt: timeOf(scan.DoneAt), OffDays: own.CrewOffDaysBetween(startsOn, scan.EndsOn, scan.SundayWork)}
	visit.DoneConfirmedAt = timeOf(scan.ConfirmedAt)
	return visit
}

func (placement *casePlacement) UnmarshalJSON(raw []byte) error {
	var scan placementScan
	if err := json.Unmarshal(raw, &scan); err != nil {
		return fmt.Errorf("decode what the placement day depends on: %w", err)
	}
	plan, err := parseMoveInPlan(scan.MoveIn)
	if err != nil {
		return err
	}
	wishes, err := parseFurnishingPlan(scan.Wishes)
	if err != nil {
		return err
	}
	calendar := crewCalendarScan{offWeekdays: scan.OffWeekdays, workOnHolidays: scan.WorkOnHolidays, extraOff: scan.ExtraOff, noticeOff: scan.NoticeOff}
	sources := MoveInSources{FinishOn: scan.FinishOn, Calendar: calendar.workCalendar(), Scope: scan.Work.scope(), Plan: plan}
	*placement = casePlacement{caseID: scan.CaseID, wishes: wishes}
	for _, visit := range scan.Visits {
		sources.Visits = append(sources.Visits, visit.visit(calendar))
		placement.trades = append(placement.trades, visit.Trade)
	}
	for _, step := range domain.MoveInSteps(sources.Facts()) {
		switch step.Kind {
		case domain.MoveInFurniture:
			placement.days.Placement = step.On
		case domain.MoveInCurtainInstall:
			placement.days.Curtains = step.On
		}
	}
	return nil
}

func (placement casePlacement) furnishes(selection unorderedSelection) bool {
	place := FurnishingRef{Space: selection.Location, Name: selection.Item}
	return selection.clientBuys || domain.FurnishingFitOf(selection.Trade, selection.Item) == domain.FurnishingYes || slices.ContainsFunc(placement.wishes, place.names)
}

func (work orderingWork) placedOn(selection unorderedSelection, trade string) (string, domain.MoveInKind) {
	at := slices.IndexFunc(work.Placements, func(placement casePlacement) bool { return placement.caseID == selection.CaseID })
	if at < 0 {
		return "", ""
	}
	placement := work.Placements[at]
	visited := slices.ContainsFunc(placement.trades, func(visit string) bool { return domain.SameTrade(visit, trade) })
	if visited || !placement.furnishes(selection) {
		return "", ""
	}
	return placement.days.of(domain.IsCurtain(selection.Trade, selection.Item))
}
