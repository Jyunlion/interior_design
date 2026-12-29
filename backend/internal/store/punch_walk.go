package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"
	"unicode/utf8"
)

const maxPunchRoomRunes = 40

type PunchMark struct {
	PhotoID int64   `json:"photoId"`
	X       float64 `json:"x"`
	Y       float64 `json:"y"`
}

type PunchRecheck struct {
	Note    string    `json:"note"`
	At      time.Time `json:"at"`
	PhotoID int64     `json:"photoId,omitempty"`
}

type PunchRoomInput struct {
	Room  string `json:"room"`
	Clear bool   `json:"clear"`
}

type PunchRecheckInput struct {
	ItemID   int64      `json:"itemId"`
	Passed   bool       `json:"passed"`
	Note     string     `json:"note"`
	PhotoIDs []int64    `json:"photoIds"`
	Mark     *PunchMark `json:"mark,omitempty"`
}

type PunchRoom struct {
	Name      string     `json:"name"`
	Kind      SpaceKind  `json:"kind"`
	ItemIDs   []int64    `json:"itemIds"`
	ClearedAt *time.Time `json:"clearedAt"`

	FromDefects bool `json:"fromDefects,omitempty"`
}

func (mark *PunchMark) on(photoIDs []int64) (*PunchMark, error) {
	if mark == nil || len(photoIDs) == 0 {
		return nil, nil
	}
	if mark.X < 0 || mark.X > 1 || mark.Y < 0 || mark.Y > 1 {
		return nil, fmt.Errorf("%w: the mark is outside the photo", ErrInvalid)
	}
	placed := *mark
	if placed.PhotoID == 0 {
		placed.PhotoID = photoIDs[0]
	}
	if !slices.Contains(photoIDs, placed.PhotoID) {
		return nil, nil
	}
	return &placed, nil
}

func (item *PunchItem) withPhotos(photoIDs []int64) {
	item.PhotoIDs = photoIDs
	if item.Mark != nil && !slices.Contains(photoIDs, item.Mark.PhotoID) {
		item.Mark = nil
	}
	if item.Recheck != nil && !slices.Contains(photoIDs, item.Recheck.PhotoID) {
		item.Recheck.PhotoID = 0
	}
}

func markPunchPhoto(ctx context.Context, tx *Tx, id int64, mark *PunchMark) error {
	var photo sql.NullInt64
	var x, y sql.NullFloat64
	if mark != nil {
		photo = sql.NullInt64{Int64: mark.PhotoID, Valid: true}
		x, y = sql.NullFloat64{Float64: mark.X, Valid: true}, sql.NullFloat64{Float64: mark.Y, Valid: true}
	}
	tx.later(`UPDATE punch_items SET mark_photo_id = ?, mark_x = ?, mark_y = ? WHERE id = ?`, photo, x, y, id)
	return nil
}

func (s *Store) quickPunchRoom(input PunchRoomInput) (quickInsert, error) {
	room := strings.TrimSpace(input.Room)
	if room == "" || utf8.RuneCountInString(room) > maxPunchRoomRunes {
		return nil, fmt.Errorf("%w: a checked room needs a name", ErrInvalid)
	}
	return func(ctx context.Context, tx *Tx, caseID int64) (QuickRecord, error) {
		query, args := `DELETE FROM punch_room_checks WHERE case_id = ? AND room = ?`, []any{caseID, room}
		if input.Clear {
			query, args = `INSERT INTO punch_room_checks (case_id, room, cleared_at) VALUES (?, ?, ?)
				ON CONFLICT (case_id, room) DO UPDATE SET cleared_at = EXCLUDED.cleared_at`, append(args, s.timestamp())
		}
		if _, err := tx.ExecContext(ctx, query, args...); err != nil {
			return QuickRecord{}, fmt.Errorf("record a checked room: %w", err)
		}
		return QuickRecord{ID: caseID}, nil
	}, nil
}

func (s *Store) quickPunchRecheck(input PunchRecheckInput) (quickInsert, error) {
	input.Note = strings.TrimSpace(input.Note)
	if utf8.RuneCountInString(input.Note) > maxPunchFixNoteRune {
		return nil, fmt.Errorf("%w: note is too long", ErrInvalid)
	}
	mark, err := input.Mark.on(input.PhotoIDs)
	if err != nil {
		return nil, err
	}
	return func(ctx context.Context, tx *Tx, caseID int64) (QuickRecord, error) {
		record := QuickRecord{ID: input.ItemID}
		var status PunchStatus
		err := tx.QueryRowContext(ctx, `SELECT status FROM punch_items WHERE id = ? AND case_id = ? FOR UPDATE`, input.ItemID, caseID).Scan(&status)
		if errors.Is(err, sql.ErrNoRows) || (input.Passed && status == PunchFixed) {
			return record, nil
		}
		if err != nil {
			return record, fmt.Errorf("find the rechecked punch item: %w", err)
		}
		if err := s.settlePunchItem(ctx, tx, input.ItemID, caseID, input.Passed); err != nil || input.Passed {
			return record, err
		}
		return record, s.sendPunchItemBack(ctx, tx, caseID, input, mark)
	}, nil
}

func (s *Store) sendPunchItemBack(ctx context.Context, tx *Tx, caseID int64, input PunchRecheckInput, mark *PunchMark) error {
	var photo sql.NullInt64
	if len(input.PhotoIDs) > 0 {
		photo = sql.NullInt64{Int64: input.PhotoIDs[0], Valid: true}
	}
	if _, err := tx.ExecContext(ctx, `UPDATE punch_items SET recheck_at = ?, recheck_note = ?, recheck_photo_id = ? WHERE id = ?`, s.timestamp(), input.Note, photo, input.ItemID); err != nil {
		return fmt.Errorf("send punch item back: %w", err)
	}
	if err := attachPhotos(ctx, tx, caseID, input.PhotoIDs, photoOwnerPunchItem, input.ItemID); err != nil {
		return err
	}
	if len(input.PhotoIDs) == 0 {
		return nil
	}
	return markPunchPhoto(ctx, tx, input.ItemID, mark)
}

func (s *Store) PunchRooms(ctx context.Context, caseID int64) ([]PunchRoom, error) {
	c, err := s.GetCase(ctx, caseID)
	if err != nil {
		return nil, err
	}
	found := newSpaceSources()
	cleared := map[string]*time.Time{}
	err = s.Together(ctx,
		func(ctx context.Context) error { return s.readPlacesWithQuotes(ctx, oneCase(caseID), found) },
		func(ctx context.Context) error {
			return eachRow(ctx, s.db, "checked rooms", `SELECT room, cleared_at FROM punch_room_checks WHERE case_id = ?`, []any{caseID}, func(row rowScanner) error {
				var room, at string
				err := row.Scan(&room, &at)
				clearedAt := mustParseTime(at)
				cleared[room] = &clearedAt
				return err
			})
		})
	if err != nil {
		return nil, err
	}
	planned := found.roomsWithoutDefects(c)
	rooms := []PunchRoom{}
	for _, sheet := range found.spacesOf(c).Spaces {
		if sheet.Kind == SpaceUnplaced {
			rooms = append(rooms, roomsByLocation(sheet.Punches)...)
			continue
		}
		rooms = append(rooms, PunchRoom{Name: sheet.Name, Kind: sheet.Kind, ItemIDs: idsOfPunches(sheet.Punches), ClearedAt: latestClear(cleared, append(sheet.Names, sheet.Name)), FromDefects: !planned[sheet.Name]})
	}
	return withClearedRooms(rooms, cleared), nil
}

func (found spaceSources) roomsWithoutDefects(c Case) map[string]bool {
	found.punches = byCase[PunchItem]{}
	names := map[string]bool{}
	for _, sheet := range found.spacesOf(c).Spaces {
		names[sheet.Name] = true
	}
	return names
}

func idsOfPunches(items []PunchItem) []int64 {
	ids := make([]int64, len(items))
	for i, item := range items {
		ids[i] = item.ID
	}
	return ids
}

func roomsByLocation(items []PunchItem) []PunchRoom {
	rooms := []PunchRoom{}
	for _, item := range items {
		name := strings.TrimSpace(item.Location)
		at := slices.IndexFunc(rooms, func(room PunchRoom) bool { return room.Name == name })
		if at < 0 {
			at = len(rooms)
			rooms = append(rooms, PunchRoom{Name: name, Kind: SpaceUnplaced, ItemIDs: []int64{}})
		}
		rooms[at].ItemIDs = append(rooms[at].ItemIDs, item.ID)
	}
	return rooms
}

func latestClear(cleared map[string]*time.Time, names []string) *time.Time {
	var latest *time.Time
	for _, name := range names {
		if at := cleared[name]; at != nil && (latest == nil || at.After(*latest)) {
			latest = at
		}
		delete(cleared, name)
	}
	return latest
}

func withClearedRooms(rooms []PunchRoom, cleared map[string]*time.Time) []PunchRoom {
	for i := range rooms {
		if rooms[i].Kind == SpaceUnplaced {
			rooms[i].ClearedAt = latestClear(cleared, []string{rooms[i].Name})
		}
	}
	for _, name := range sortedNames(cleared) {
		rooms = append(rooms, PunchRoom{Name: name, Kind: SpaceUnplaced, ItemIDs: []int64{}, ClearedAt: cleared[name]})
	}
	return rooms
}

func sortedNames(cleared map[string]*time.Time) []string {
	names := make([]string, 0, len(cleared))
	for name := range cleared {
		names = append(names, name)
	}
	slices.Sort(names)
	return names
}
