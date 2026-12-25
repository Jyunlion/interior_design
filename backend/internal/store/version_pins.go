package store

import (
	"context"
	"encoding/json"
	"fmt"
)

type versionPins struct {
	Marks []PlanPin  `json:"marks"`
	Items []PlanItem `json:"items"`
}

type EarlierPins struct {
	Known bool `json:"known"`
	versionPins
	Changes []CrewPinChange `json:"changes"`
}

func pinsOnDrawing(ctx context.Context, q queryer, drawing planDrawing) (versionPins, error) {
	pins := versionPins{Marks: []PlanPin{}, Items: []PlanItem{}}
	outlets, err := outletList.queryItems(ctx, q, `case_id = ?`, drawing.caseID)
	if err != nil {
		return pins, err
	}
	cabinets, err := cabinetList.queryItems(ctx, q, `case_id = ?`, drawing.caseID)
	if err != nil {
		return pins, err
	}
	items := map[planItemKey]PlanItem{}
	for _, outlet := range outlets {
		items[planItemKey{kind: PlanOutlet, id: outlet.ID}] = outletPlanItem(outlet.ID, outlet.OutletSpec)
	}
	for _, cabinet := range cabinets {
		items[planItemKey{kind: PlanCabinet, id: cabinet.ID}] = cabinetPlanItem(cabinet.ID, cabinet.CabinetSpec)
	}
	listed := map[planItemKey]bool{}
	err = eachRow(ctx, q, "pins on drawing",
		`SELECT `+planPinColumns+`, COALESCE(defect.location, ''), COALESCE(defect.description, ''), COALESCE(l.log_date, '')
		 FROM plan_pins p LEFT JOIN material_selections s ON s.id = p.selection_id LEFT JOIN punch_items defect ON defect.id = p.punch_item_id
		 LEFT JOIN photos photo ON photo.id = p.photo_id LEFT JOIN site_logs l ON l.id = photo.site_log_id
		 WHERE p.drawing_group_id = ? ORDER BY p.number`, []any{drawing.groupID},
		func(row rowScanner) error {
			var location, description, day string
			pin, err := scanPlanPin(row, &location, &description, &day)
			if err != nil {
				return err
			}
			pins.Marks = append(pins.Marks, pin)
			key := planItemKey{kind: pin.Kind, id: pin.ItemID}
			if pin.Kind == PlanNote || listed[key] {
				return nil
			}
			listed[key] = true
			item, known := items[key]
			switch {
			case known:
			case pin.Kind == PlanSelection:
				item = PlanItem{Kind: pin.Kind, ID: pin.ItemID, Space: pin.place.location, Title: pin.place.item}
			case pin.Kind == PlanPunch:
				item = PlanItem{Kind: pin.Kind, ID: pin.ItemID, Space: location, Title: description}
			case pin.Kind == PlanPhoto:
				item = photoPlanItem(pin.ItemID, day)
			}
			pins.Items = append(pins.Items, item)
			return nil
		})
	return pins, err
}

func keepPinsOfVersion(ctx context.Context, tx *Tx, drawing planDrawing, version int64) error {
	pins, err := pinsOnDrawing(ctx, tx, drawing)
	if err != nil {
		return err
	}
	kept, err := json.Marshal(pins)
	if err != nil {
		return fmt.Errorf("encode pins of version: %w", err)
	}
	if _, err := tx.ExecContext(ctx, `UPDATE case_documents SET version_pins = ? WHERE group_id = ? AND version = ?`, string(kept), drawing.groupID, version); err != nil {
		return fmt.Errorf("keep pins of version: %w", err)
	}
	return nil
}

func (pins versionPins) marksOf(document CaseDocument) []CrewPinMark {
	items := map[planItemKey]PlanItem{}
	for _, item := range pins.Items {
		items[planItemKey{kind: item.Kind, id: item.ID}] = item
	}
	marks := make([]CrewPinMark, len(pins.Marks))
	for i, pin := range pins.Marks {
		item := items[planItemKey{kind: pin.Kind, id: pin.ItemID}]
		if pin.Kind == PlanNote {
			item.Title = pin.Note
		}
		marks[i] = CrewPinMark{ID: pin.ID, Number: pin.Number, Kind: pin.Kind, ItemID: pin.ItemID, X: pin.X, Y: pin.Y, Space: item.Space, Title: item.Title,
			GroupID: document.GroupID, DocumentID: document.ID, Drawing: document.Title}
	}
	return marks
}

func (s *Store) EarlierPins(ctx context.Context, documentID int64) (EarlierPins, error) {
	earlier := EarlierPins{versionPins: versionPins{Marks: []PlanPin{}, Items: []PlanItem{}}, Changes: []CrewPinChange{}}
	document, err := s.GetDocument(ctx, documentID)
	if err != nil {
		return earlier, err
	}
	if document.Category != DocumentDrawing || document.Latest {
		return earlier, fmt.Errorf("%w: only an older version of a drawing has earlier pins", ErrInvalid)
	}
	var kept string
	if err := s.db.QueryRowContext(ctx, `SELECT version_pins FROM case_documents WHERE id = ?`, documentID).Scan(&kept); err != nil {
		return earlier, notFoundIfNoRows(err)
	}
	if kept == "" {
		return earlier, nil
	}
	if err := json.Unmarshal([]byte(kept), &earlier.versionPins); err != nil {
		return earlier, fmt.Errorf("decode pins of version: %w", err)
	}
	now, err := pinsOnDrawing(ctx, s.db, planDrawing{caseID: document.CaseID, groupID: document.GroupID})
	if err != nil {
		return earlier, err
	}
	earlier.Known = true
	earlier.Changes = pinChangesBetween(earlier.marksOf(document), now.marksOf(document), func(CrewPinMark) bool { return true })
	return earlier, nil
}
