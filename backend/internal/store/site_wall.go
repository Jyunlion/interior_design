package store

import (
	"context"
	"fmt"
	"slices"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type SiteWallLink struct {
	Token   string `json:"token"`
	Stopped bool   `json:"stopped"`
}

type SiteWallVisit struct {
	ID       int64  `json:"id"`
	StartsOn string `json:"startsOn"`
	EndsOn   string `json:"endsOn"`
	Done     bool   `json:"done"`
}

type SiteWallTrade struct {
	Trade         string          `json:"trade"`
	Visits        []SiteWallVisit `json:"visits"`
	Standards     []string        `json:"standards"`
	Outlets       []CrewOutlet    `json:"outlets"`
	Cabinets      []CrewCabinet   `json:"cabinets"`
	Lights        []CrewLight     `json:"lights"`
	Doors         []CrewDoor      `json:"doors"`
	Aircons       []CrewAircon    `json:"aircons"`
	OutletsOpen   bool            `json:"outletsOpen"`
	CabinetsOpen  bool            `json:"cabinetsOpen"`
	LightsOpen    bool            `json:"lightsOpen"`
	DoorsOpen     bool            `json:"doorsOpen"`
	AirconsOpen   bool            `json:"airconsOpen"`
	StandardsHeld int             `json:"standardsHeld,omitempty"`
	Plans         []SharedPlan    `json:"plans,omitempty"`

	crew CrewAssignment
}

func (s *Store) SiteWallLink(ctx context.Context, caseID int64) (SiteWallLink, error) {
	var link SiteWallLink
	err := s.db.QueryRowContext(ctx,
		`SELECT COALESCE(MAX(token) FILTER (WHERE revoked_at IS NULL), ''), COUNT(*) > 0 AND COUNT(*) FILTER (WHERE revoked_at IS NULL) = 0
		 FROM share_links WHERE kind = ? AND target_id = ?`, ShareSiteWall, caseID).Scan(&link.Token, &link.Stopped)
	if err != nil {
		return link, fmt.Errorf("site wall link: %w", err)
	}
	return link, nil
}

func (s *Store) RenewSiteWallLink(ctx context.Context, caseID int64) (string, error) {
	return s.renewCaseLink(ctx, ShareSiteWall, caseID)
}

func (s *Store) StopSiteWallLink(ctx context.Context, caseID int64) error {
	return s.revokeCaseLink(ctx, ShareSiteWall, caseID)
}

func (s *Store) SiteWallTrades(ctx context.Context, c Case) ([]SiteWallTrade, error) {
	schedule, err := s.ListCaseSchedule(ctx, c.ID)
	if err != nil {
		return nil, err
	}
	client := domain.WallClientInfo{Name: c.ClientName, Phone: c.ClientPhone}
	trades := tradesOnTheWall(schedule, client)
	var outlets *CrewOutlets
	var cabinets *CrewCabinets
	var lights *CrewLights
	var doors *CrewDoors
	var aircons *CrewAircons
	reads := []func(context.Context) error{}
	if at := slices.IndexFunc(trades, func(trade SiteWallTrade) bool { return domain.SameTrade(trade.Trade, electricalTrade) }); at >= 0 {
		reads = append(reads, readInto(&outlets, func(ctx context.Context) (*CrewOutlets, error) { return s.CrewOutlets(ctx, trades[at].crew) }))
	}
	if at := slices.IndexFunc(trades, func(trade SiteWallTrade) bool { return buildsCabinets(trade.Trade) }); at >= 0 {
		reads = append(reads, readInto(&cabinets, func(ctx context.Context) (*CrewCabinets, error) { return s.CrewCabinets(ctx, trades[at].crew) }))
	}
	if at := slices.IndexFunc(trades, func(trade SiteWallTrade) bool { return installsLights(trade.Trade) }); at >= 0 {
		reads = append(reads, readInto(&lights, func(ctx context.Context) (*CrewLights, error) { return s.CrewLights(ctx, trades[at].crew) }))
	}
	if at := slices.IndexFunc(trades, func(trade SiteWallTrade) bool { return hangsDoors(trade.Trade) }); at >= 0 {
		reads = append(reads, readInto(&doors, func(ctx context.Context) (*CrewDoors, error) { return s.CrewDoors(ctx, trades[at].crew) }))
	}
	if at := slices.IndexFunc(trades, func(trade SiteWallTrade) bool { return installsAircons(trade.Trade) }); at >= 0 {
		reads = append(reads, readInto(&aircons, func(ctx context.Context) (*CrewAircons, error) { return s.CrewAircons(ctx, trades[at].crew) }))
	}
	if err := s.Together(ctx, reads...); err != nil {
		return nil, err
	}
	for i := range trades {
		trades[i].addOutlets(outlets, client)
		trades[i].addCabinets(cabinets, trades, client)
		trades[i].addLights(lights, client)
		trades[i].addDoors(doors, client)
		trades[i].addAircons(aircons, client)
	}
	return trades, nil
}

func tradesOnTheWall(schedule []CrewAssignment, client domain.WallClientInfo) []SiteWallTrade {
	trades := []SiteWallTrade{}
	for _, visit := range schedule {
		if visit.CalledOffAt != nil {
			continue
		}
		at := slices.IndexFunc(trades, func(trade SiteWallTrade) bool {
			return trade.Trade == visit.Trade || domain.SameTrade(trade.Trade, visit.Trade)
		})
		if at < 0 {
			trades = append(trades, SiteWallTrade{Trade: visit.Trade, Visits: []SiteWallVisit{}, Standards: []string{}, Outlets: []CrewOutlet{}, Cabinets: []CrewCabinet{}, Lights: []CrewLight{}, Doors: []CrewDoor{}, Aircons: []CrewAircon{}, crew: visit})
			at = len(trades) - 1
		}
		trade := &trades[at]
		trade.Visits = append(trade.Visits, SiteWallVisit{ID: visit.ID, StartsOn: visit.StartsOn, EndsOn: visit.EndsOn, Done: visit.DoneAt != nil})
		if visit.DoneAt == nil {
			trade.addStandards(visit.Standards, client)
		}
	}
	return trades
}

func (trade *SiteWallTrade) addStandards(standards []string, client domain.WallClientInfo) {
	for _, standard := range standards {
		shown := client.ForTheWall(standard)
		switch {
		case shown == "":
			trade.StandardsHeld++
		case !slices.Contains(trade.Standards, shown):
			trade.Standards = append(trade.Standards, shown)
		}
	}
}

func (trade *SiteWallTrade) addOutlets(outlets *CrewOutlets, client domain.WallClientInfo) {
	if outlets == nil || !domain.SameTrade(trade.Trade, electricalTrade) {
		return
	}
	trade.OutletsOpen = outlets.Revising || outlets.ConfirmedAt == nil
	for _, outlet := range outlets.Lines {
		if outlets.caution(outlet) != "" {
			trade.OutletsOpen = true
			continue
		}
		outlet.Space, outlet.Purpose, outlet.Note = client.ForTheWall(outlet.Space), client.ForTheWall(outlet.Purpose), client.ForTheWall(outlet.Note)
		trade.Outlets = append(trade.Outlets, outlet)
	}
}

func (trade *SiteWallTrade) addLights(lights *CrewLights, client domain.WallClientInfo) {
	if lights == nil || !installsLights(trade.Trade) {
		return
	}
	trade.LightsOpen = lights.Revising || lights.ConfirmedAt == nil
	for _, light := range lights.Lines {
		if light.Checking {
			trade.LightsOpen = true
			continue
		}
		for _, text := range []*string{&light.Space, &light.Purpose, &light.Model, &light.Hole, &light.Note} {
			*text = client.ForTheWall(*text)
		}
		trade.Lights = append(trade.Lights, light)
	}
}

func (trade *SiteWallTrade) addDoors(doors *CrewDoors, client domain.WallClientInfo) {
	if doors == nil || !hangsDoors(trade.Trade) {
		return
	}
	trade.DoorsOpen = doors.Revising || doors.ConfirmedAt == nil
	for _, door := range doors.Lines {
		if door.Checking {
			trade.DoorsOpen = true
			continue
		}
		for _, text := range append(door.texts(), &door.Space) {
			*text = client.ForTheWall(*text)
		}
		trade.Doors = append(trade.Doors, door)
	}
}

func (trade *SiteWallTrade) addAircons(aircons *CrewAircons, client domain.WallClientInfo) {
	if aircons == nil || !installsAircons(trade.Trade) {
		return
	}
	trade.AirconsOpen = aircons.Revising || aircons.ConfirmedAt == nil
	for _, aircon := range aircons.Lines {
		if aircon.Checking {
			trade.AirconsOpen = true
			continue
		}
		for _, text := range append(aircon.texts(), &aircon.Space) {
			*text = client.ForTheWall(*text)
		}
		trade.Aircons = append(trade.Aircons, aircon)
	}
}

func (trade *SiteWallTrade) addCabinets(cabinets *CrewCabinets, scheduled []SiteWallTrade, client domain.WallClientInfo) {
	if cabinets == nil || !buildsCabinets(trade.Trade) {
		return
	}
	lines := make([]CrewCabinetLine, len(cabinets.Lines))
	for i, cabinet := range cabinets.Lines {
		lines[i] = cabinet.CrewCabinetLine
	}
	concerns := cabinetsConcerning(trade.Trade, lines)
	trade.CabinetsOpen = cabinets.Revising || cabinets.ConfirmedAt == nil
	for _, cabinet := range cabinets.Lines {
		if !concerns(cabinet.CrewCabinetLine) || trade.leavesToAnother(cabinet.Kind, scheduled) {
			continue
		}
		if cabinets.caution(cabinet) != "" {
			trade.CabinetsOpen = true
			continue
		}
		for _, text := range []*string{&cabinet.Space, &cabinet.Name, &cabinet.Door, &cabinet.Board, &cabinet.Hardware, &cabinet.Interior, &cabinet.Note} {
			*text = client.ForTheWall(*text)
		}
		trade.Cabinets = append(trade.Cabinets, cabinet)
	}
}

func (trade SiteWallTrade) PlansOnTheWall(c Case, drawings []CaseDocument, pins []PlanPin, selections []CrewPlanSelection) []SharedPlan {
	client := domain.WallClientInfo{Name: c.ClientName, Phone: c.ClientPhone}
	settled := c.UpdatedAt
	content := CrewPlanContent{Trade: trade.Trade, Drawings: drawings, Pins: pins,
		Outlets:  &CrewOutlets{Lines: trade.Outlets, ConfirmedAt: &settled},
		Cabinets: &CrewCabinets{Lines: trade.Cabinets, ConfirmedAt: &settled},
		Selections: slices.DeleteFunc(slices.Clone(selections), func(selection CrewPlanSelection) bool {
			return selection.Changing
		})}
	plans := CrewPlans(content)
	for _, plan := range plans {
		for i := range plan.Items {
			item := &plan.Items[i]
			item.Space, item.Title, item.Detail = client.ForTheWall(item.Space), client.ForTheWall(item.Title), client.ForTheWall(item.Detail)
		}
	}
	return plans
}

func (trade SiteWallTrade) leavesToAnother(kind CabinetKind, scheduled []SiteWallTrade) bool {
	return !domain.SameTrade(trade.Trade, string(kind)) && slices.ContainsFunc(scheduled, func(other SiteWallTrade) bool {
		return domain.SameTrade(other.Trade, string(kind))
	})
}
