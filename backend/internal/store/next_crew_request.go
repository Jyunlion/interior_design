package store

import (
	"database/sql"
	"encoding/json"
	"fmt"
)

type NextCrewRequest struct {
	Item     string `json:"item"`
	Quantity string `json:"quantity,omitempty"`
	NeededOn string `json:"neededOn,omitempty"`
}

const nextCrewRequestColumn = `
	(SELECT json_build_object('item', kr.item, 'quantity', kr.quantity, 'neededOn', kr.needed_on)
		FROM crew_requests kr WHERE kr.case_id = cases.id AND kr.status = '` + string(CrewRequestOpen) + `'
		ORDER BY kr.needed_on = '', kr.needed_on, kr.id LIMIT 1)`

func parseNextCrewRequest(raw sql.NullString) (*NextCrewRequest, error) {
	if !raw.Valid {
		return nil, nil
	}
	next := &NextCrewRequest{}
	if err := json.Unmarshal([]byte(raw.String), next); err != nil {
		return nil, fmt.Errorf("decode next crew request: %w", err)
	}
	return next, nil
}
