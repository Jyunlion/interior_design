package store

import (
	"context"
	"encoding/json"
	"fmt"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type PlanViewer struct {
	Trade  string  `json:"trade,omitempty"`
	PinIDs []int64 `json:"pinIds"`
}

type crewSeeingPins struct {
	trade   string
	content CrewContent
}

type planViewerReads struct {
	crews  []crewSeeingPins
	client ClientPlanContent
}

func (s *Store) crewsSeeingPins(ctx context.Context, caseID int64) ([]crewSeeingPins, error) {
	crews, listed := []crewSeeingPins{}, map[string]bool{}
	err := eachRow(ctx, s.db, "crews seeing pins",
		`SELECT a.trade, `+crewSeesPinsLive+` FROM crew_assignments a WHERE a.case_id = ? ORDER BY a.starts_on, a.id`, []any{caseID},
		func(row rowScanner) error {
			var crew crewSeeingPins
			var content string
			if err := row.Scan(&crew.trade, &content); err != nil {
				return err
			}
			if listed[domain.TradeKey(crew.trade)] {
				return nil
			}
			listed[domain.TradeKey(crew.trade)] = true
			if err := json.Unmarshal([]byte(content), &crew.content); err != nil {
				return fmt.Errorf("decode pins of crew: %w", err)
			}
			crews = append(crews, crew)
			return nil
		})
	return crews, err
}

func (reads planViewerReads) of(document CaseDocument, selections []Selection) []PlanViewer {
	viewers := []PlanViewer{}
	add := func(trade string, pinIDs []int64) {
		if len(pinIDs) > 0 {
			viewers = append(viewers, PlanViewer{Trade: trade, PinIDs: pinIDs})
		}
	}
	if document.ClientVisible {
		for _, plan := range ClientPlans([]CaseDocument{document}, reads.client, selections) {
			pinIDs := []int64{}
			for _, pin := range plan.Marks {
				pinIDs = append(pinIDs, pin.ID)
			}
			add("", pinIDs)
		}
	}
	for _, crew := range reads.crews {
		pinIDs := []int64{}
		for _, pin := range crew.content.pinsSeenBy(crew.trade) {
			if pin.GroupID == document.GroupID {
				pinIDs = append(pinIDs, pin.ID)
			}
		}
		add(crew.trade, pinIDs)
	}
	return viewers
}
