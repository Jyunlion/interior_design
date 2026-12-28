package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"
)

const (
	specOnTag              = "型號見照片"
	maxShowroomStops       = 12
	maxShowroomItems       = 100
	maxShowroomPlaceRunes  = 200
	maxShowroomSpecRunes   = 200
	maxSeenPrice           = 100_000_000
	maxPhotosPerSeenOption = 10
)

type ShowroomItem struct {
	Location string `json:"location"`
	Item     string `json:"item"`
	Stop     string `json:"stop"`
}

type ShowroomTrip struct {
	Day   string         `json:"day"`
	Stops []string       `json:"stops"`
	Items []ShowroomItem `json:"items"`
}

type ShowroomSample struct {
	Vendor   string `json:"vendor"`
	Name     string `json:"name"`
	ReturnOn string `json:"returnOn"`
}

type OrderedSelection struct {
	SelectionID int64  `json:"selectionId"`
	Vendor      string `json:"orderedFrom"`
	Arrived     bool   `json:"arrived,omitempty"`
}

type Showroom struct {
	CaseName   string             `json:"caseName"`
	ClientName string             `json:"clientName"`
	Archived   bool               `json:"archived,omitempty"`
	Day        string             `json:"day"`
	Trip       *ShowroomTrip      `json:"trip"`
	Selections []Selection        `json:"selections"`
	Ordered    []OrderedSelection `json:"ordered"`
	Vendors    []string           `json:"vendors"`
	Samples    []ShowroomSample   `json:"samples"`
}

type SelectionSeen struct {
	Vendor string `json:"vendor"`
	Price  int64  `json:"price"`
	Unit   string `json:"unit"`
}

type SelectionSeenInput struct {
	Spec string `json:"spec"`
	SelectionSeen
}

type SelectionCandidateInput struct {
	Location string  `json:"location"`
	Item     string  `json:"item"`
	Spec     string  `json:"spec"`
	Vendor   string  `json:"vendor"`
	Price    int64   `json:"price"`
	Unit     string  `json:"unit"`
	PhotoIDs []int64 `json:"photoIds"`
	Chosen   bool    `json:"chosen"`
}

func (seen SelectionSeen) normalized() (SelectionSeen, error) {
	seen.Vendor, seen.Unit = strings.TrimSpace(seen.Vendor), strings.TrimSpace(seen.Unit)
	if tooLong(seen.Vendor, maxMaterialVendorRunes) || tooLong(seen.Unit, maxMaterialUnitRunes) {
		return seen, fmt.Errorf("%w: the shop or the price unit is too long", ErrInvalid)
	}
	if seen.Price < 0 || seen.Price > maxSeenPrice {
		return seen, fmt.Errorf("%w: the price on the tag is out of range", ErrInvalid)
	}
	if seen.Price == 0 {
		seen.Unit = ""
	}
	return seen, nil
}

func (trip ShowroomTrip) normalized() (ShowroomTrip, error) {
	if _, err := time.Parse(time.DateOnly, trip.Day); err != nil {
		return trip, fmt.Errorf("%w: a showroom trip needs a day", ErrInvalid)
	}
	stops, items := []string{}, []ShowroomItem{}
	for _, stop := range trip.Stops {
		if stop = strings.TrimSpace(stop); stop == "" || slices.Contains(stops, stop) {
			continue
		}
		if tooLong(stop, maxMaterialVendorRunes) {
			return trip, fmt.Errorf("%w: the name of a shop is too long", ErrInvalid)
		}
		stops = append(stops, stop)
	}
	listed := map[selectionPlace]bool{}
	for _, item := range trip.Items {
		item = ShowroomItem{Location: strings.TrimSpace(item.Location), Item: strings.TrimSpace(item.Item), Stop: strings.TrimSpace(item.Stop)}
		place := selectionPlace{location: item.Location, item: item.Item}
		if item.Item == "" || tooLong(item.Item, maxShowroomPlaceRunes) || tooLong(item.Location, maxShowroomPlaceRunes) {
			return trip, fmt.Errorf("%w: something to choose needs a name of a reasonable length", ErrInvalid)
		}
		if listed[place] {
			continue
		}
		if !slices.Contains(stops, item.Stop) {
			item.Stop = ""
		}
		listed[place], items = true, append(items, item)
	}
	if len(stops) > maxShowroomStops || len(items) == 0 || len(items) > maxShowroomItems {
		return trip, fmt.Errorf("%w: a showroom trip lists 1 to %d things in at most %d shops", ErrInvalid, maxShowroomItems, maxShowroomStops)
	}
	return ShowroomTrip{Day: trip.Day, Stops: stops, Items: items}, nil
}

func (s *Store) Showroom(ctx context.Context, caseID int64) (Showroom, error) {
	room := Showroom{Day: s.today(), Samples: []ShowroomSample{}, Ordered: []OrderedSelection{}}
	var stored string
	err := s.TogetherWithMain(ctx,
		func(ctx context.Context) error {
			err := s.db.QueryRowContext(ctx, `SELECT name, client_name, archived_at IS NOT NULL, showroom_trip FROM cases WHERE id = ?`, caseID).
				Scan(&room.CaseName, &room.ClientName, &room.Archived, &stored)
			return notFoundIfNoRows(err)
		},
		readInto(&room.Selections, func(ctx context.Context) ([]Selection, error) {
			selections, err := s.ListSelections(ctx, caseID)
			if err != nil {
				return nil, err
			}
			return s.WithInPersonUndo(ctx, caseID, selections)
		}),
		func(ctx context.Context) error {
			return eachRow(ctx, s.db, "materials already ordered",
				`SELECT selection_id, vendor, arrived_on <> '' FROM material_orders WHERE case_id = ? AND selection_id IS NOT NULL ORDER BY id`, []any{caseID},
				func(row rowScanner) error {
					var ordered OrderedSelection
					err := row.Scan(&ordered.SelectionID, &ordered.Vendor, &ordered.Arrived)
					room.Ordered = append(room.Ordered, ordered)
					return err
				})
		},
		readInto(&room.Vendors, s.vendorsToBorrowFrom),
		func(ctx context.Context) error {
			return eachRow(ctx, s.db, "samples to take back",
				`SELECT b.vendor, b.name, b.return_on FROM borrowed_samples b LEFT JOIN cases c ON c.id = b.case_id
				 WHERE b.returned_at IS NULL AND (c.id IS NULL OR NOT c.is_sample) ORDER BY b.return_on, b.id`, nil,
				func(row rowScanner) error {
					var sample ShowroomSample
					err := row.Scan(&sample.Vendor, &sample.Name, &sample.ReturnOn)
					room.Samples = append(room.Samples, sample)
					return err
				})
		})
	if err != nil {
		return Showroom{}, err
	}
	if stored != "" {
		if err := json.Unmarshal([]byte(stored), &room.Trip); err != nil {
			return Showroom{}, fmt.Errorf("decode showroom trip: %w", err)
		}
	}
	return room, nil
}

func (s *Store) PlanShowroomTrip(ctx context.Context, caseID int64, input ShowroomTrip) (ShowroomTrip, error) {
	trip, err := input.normalized()
	if err != nil {
		return ShowroomTrip{}, err
	}
	encoded, err := json.Marshal(trip)
	if err != nil {
		return ShowroomTrip{}, fmt.Errorf("encode showroom trip: %w", err)
	}
	result, err := s.db.ExecContext(ctx, `UPDATE cases SET showroom_trip = ? WHERE id = ?`, string(encoded), caseID)
	if err != nil {
		return ShowroomTrip{}, fmt.Errorf("save showroom trip: %w", err)
	}
	if affected, _ := result.RowsAffected(); affected == 0 {
		return ShowroomTrip{}, ErrNotFound
	}
	return trip, nil
}

func (s *Store) SetSelectionSeen(ctx context.Context, id int64, input SelectionSeenInput) (Selection, error) {
	seen, err := input.normalized()
	if err != nil {
		return Selection{}, err
	}
	spec := strings.TrimSpace(input.Spec)
	if spec == "" {
		spec = specOnTag
	}
	if tooLong(spec, maxShowroomSpecRunes) {
		return Selection{}, fmt.Errorf("%w: the model is too long", ErrInvalid)
	}
	err = s.inTx(ctx, func(tx *Tx) error {
		var caseID int64
		var status SelectionStatus
		var before string
		if err := tx.QueryRowContext(ctx, `SELECT case_id, status, spec FROM material_selections WHERE id = ? FOR UPDATE`, id).Scan(&caseID, &status, &before); err != nil {
			return notFoundIfNoRows(err)
		}
		if spec != before && status != SelectionDraft && before != specOnTag {
			return fmt.Errorf("%w: a decided selection keeps its model", ErrWrongState)
		}
		if before != specOnTag {
			dropLikesOfOtherSpec(tx, id, spec)
		}
		if _, err := tx.ExecContext(ctx, `UPDATE material_selections SET spec = ?, seen_vendor = ?, seen_price = ?, seen_unit = ? WHERE id = ?`, spec, seen.Vendor, seen.Price, seen.Unit, id); err != nil {
			return fmt.Errorf("write down what the tag says: %w", err)
		}
		return touchCase(ctx, tx, caseID, s.timestamp())
	})
	if err != nil {
		return Selection{}, err
	}
	return s.GetSelection(ctx, id)
}

func (s *Store) quickSelectionCandidate(input SelectionCandidateInput) (quickInsert, error) {
	seen, err := SelectionSeen{Vendor: input.Vendor, Price: input.Price, Unit: input.Unit}.normalized()
	if err != nil {
		return nil, err
	}
	spec := strings.TrimSpace(input.Spec)
	if spec == "" && len(input.PhotoIDs) > 0 {
		spec = specOnTag
	}
	option, err := SelectionInput{Location: input.Location, Item: input.Item, Spec: spec, PhotoIDs: input.PhotoIDs}.normalized()
	if err != nil {
		return nil, err
	}
	if len(input.PhotoIDs) > maxPhotosPerSeenOption || tooLong(option.Spec, maxShowroomSpecRunes) || tooLong(option.Item, maxShowroomPlaceRunes) || tooLong(option.Location, maxShowroomPlaceRunes) {
		return nil, fmt.Errorf("%w: a candidate holds too much", ErrInvalid)
	}
	return recordedAs(func(ctx context.Context, tx *Tx, caseID int64) (int64, error) {
		if err := lockCase(ctx, tx, caseID); err != nil {
			return 0, err
		}
		err := tx.QueryRowContext(ctx, `SELECT trade FROM material_selections WHERE case_id = ? AND location = ? AND item = ? AND trade <> '' ORDER BY id DESC LIMIT 1`,
			caseID, option.Location, option.Item).Scan(&option.Trade)
		if err != nil && !errors.Is(err, sql.ErrNoRows) {
			return 0, fmt.Errorf("find the trade of a candidate: %w", err)
		}
		now := s.timestamp()
		ids, err := insertSelections(ctx, tx, caseID, []selectionRow{{SelectionInput: option, seen: seen}}, now)
		if err != nil {
			return 0, err
		}
		if input.Chosen {
			if err := s.chooseInPerson(ctx, tx, ids[0], true); err != nil {
				return 0, err
			}
		}
		return ids[0], touchCase(ctx, tx, caseID, now)
	}), nil
}
