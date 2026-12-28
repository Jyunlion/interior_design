package store

import (
	"cmp"
	"context"
	"database/sql"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const maxShotTradeRunes = 40

type SiteVisitPhotoIdea struct {
	Name       string `json:"name"`
	TakenToday bool   `json:"takenToday,omitempty"`
}

type SiteVisitPhotoIdeas struct {
	Trade  string               `json:"trade"`
	Chosen bool                 `json:"chosen,omitempty"`
	Items  []SiteVisitPhotoIdea `json:"items"`
}

type SiteVisitProgress struct {
	Trades     []string `json:"trades"`
	TakenToday bool     `json:"takenToday,omitempty"`
}

type stagedPhotoList struct {
	trade      string
	onFirstDay []string
	whileThere []string
	onLastDay  []string
}

var visitPhotoLists = []stagedPhotoList{
	{trade: "拆除/打除", onFirstDay: []string{"拆之前的現況"}, whileThere: []string{"牆內管線"}, onLastDay: []string{"拆完現況", "地坪高低"}},
	{trade: "保護", onFirstDay: []string{"鋪保護前的現況"}, whileThere: []string{"保護鋪好的樣子"}},
	{trade: "磁磚/貼磚/石材", onFirstDay: []string{"貼之前的底面", "起磚位置"}, whileThere: []string{"洩水方向", "收邊與切割位置"}},
	{trade: "鋁窗", onFirstDay: []string{"舊窗拆掉後的窗口"}, whileThere: []string{"窗框固定位置", "窗框填縫", "窗邊防水"}},
	{trade: "油漆", onFirstDay: []string{"批土前的裂縫"}, whileThere: []string{"批土磨平的牆面"}},
	{trade: "系統櫃/廚具", onFirstDay: []string{"櫃子後面的插座與管線"}, whileThere: []string{"櫃體固定位置"}},
	{trade: "地板/木地板", onFirstDay: []string{"鋪之前的地面"}, whileThere: []string{"防潮布", "靠牆的伸縮縫"}},
}

func (list stagedPhotoList) namesOn(day string, crew SiteVisitCrew, endsOn string) []string {
	names := []string{}
	if day <= crew.EntersOn {
		names = append(names, list.onFirstDay...)
	}
	names = append(names, list.whileThere...)
	if day >= endsOn {
		names = append(names, list.onLastDay...)
	}
	return names
}

func sharesTrade(a, b string) bool {
	return slices.ContainsFunc(domain.SplitTrades(a), func(one string) bool {
		return slices.ContainsFunc(domain.SplitTrades(b), func(other string) bool { return domain.SameTrade(one, other) })
	})
}

func namesForTrade(lists []PhotoList, trade string) []string {
	names := []string{}
	for _, list := range lists {
		if sharesTrade(list.Trade, trade) {
			names = append(names, list.Names...)
		}
	}
	return names
}

func builtInNamesForTrade(crew SiteVisitCrew, endsOn, today string) []string {
	names := namesForTrade(DefaultPhotoLists, crew.Trade)
	for _, list := range visitPhotoLists {
		if sharesTrade(list.trade, crew.Trade) {
			names = append(names, list.namesOn(today, crew, endsOn)...)
		}
	}
	return names
}

type looseShot struct {
	trade   string
	name    string
	takenOn string
}

func shotsSince(shots []looseShot, trade, startsOn string) map[string]string {
	taken := map[string]string{}
	for _, shot := range shots {
		if shot.takenOn >= startsOn && sharesTrade(shot.trade, trade) {
			taken[shot.name] = max(taken[shot.name], shot.takenOn)
		}
	}
	return taken
}

func listedForTrade(schedule []CrewAssignment, trade string) map[string]bool {
	listed := map[string]bool{}
	for _, crew := range schedule {
		if sharesTrade(crew.Trade, trade) {
			for _, item := range crew.PhotoItems {
				listed[item.Name] = true
			}
		}
	}
	return listed
}

func siteVisitPhotoIdeas(visit SiteVisit, schedule []CrewAssignment, own []PhotoList, shots []looseShot) ([]SiteVisitPhotoIdeas, []string) {
	ideas, withoutLines := []SiteVisitPhotoIdeas{}, []string{}
	seen := []string{}
	for _, crew := range visit.Crews {
		if crew.EntersOn > visit.Day || slices.ContainsFunc(seen, func(trade string) bool { return domain.SameTrade(trade, crew.Trade) }) {
			continue
		}
		seen = append(seen, crew.Trade)
		if slices.ContainsFunc(visit.Photos, func(photos SiteVisitPhotos) bool { return domain.SameTrade(photos.Trade, crew.Trade) }) {
			continue
		}
		assignment := schedule[slices.IndexFunc(schedule, func(a CrewAssignment) bool { return a.ID == crew.ID })]
		if idea := photoIdeasFor(crew, assignment, visit.Day, own, shots, listedForTrade(schedule, crew.Trade)); len(idea.Items) > 0 {
			ideas = append(ideas, idea)
		} else {
			withoutLines = append(withoutLines, crew.Trade)
		}
	}
	return ideas, withoutLines
}

func photoIdeasFor(crew SiteVisitCrew, assignment CrewAssignment, today string, own []PhotoList, shots []looseShot, listed map[string]bool) SiteVisitPhotoIdeas {
	names := namesForTrade(own, crew.Trade)
	taken := shotsSince(shots, crew.Trade, assignment.StartsOn)
	idea := SiteVisitPhotoIdeas{Trade: crew.Trade, Chosen: len(names) > 0 || len(taken) > 0, Items: []SiteVisitPhotoIdea{}}
	if len(assignment.PhotoItems) > 0 {
		return idea
	}
	if len(names) == 0 {
		names = builtInNamesForTrade(crew, assignment.EndsOn, today)
	}
	for _, name := range names {
		takenOn := taken[name]
		repeated := slices.ContainsFunc(idea.Items, func(item SiteVisitPhotoIdea) bool { return item.Name == name })
		if repeated || listed[name] || (takenOn != "" && takenOn < today) {
			continue
		}
		idea.Items = append(idea.Items, SiteVisitPhotoIdea{Name: name, TakenToday: takenOn == today})
	}
	return idea
}

func (s *Store) looseShots(ctx context.Context, caseID int64) ([]looseShot, error) {
	shots := []looseShot{}
	err := eachRow(ctx, s.db, "photos taken from the site visit",
		`SELECT i.kept_trade, i.name, MAX(p.created_at) FROM crew_photo_items i JOIN photos p ON p.crew_photo_item_id = i.id
		 WHERE i.case_id = ? AND i.crew_assignment_id IS NULL GROUP BY i.id ORDER BY i.id`, []any{caseID},
		func(row rowScanner) error {
			var shot looseShot
			if err := row.Scan(&shot.trade, &shot.name, &shot.takenOn); err != nil {
				return err
			}
			shot.takenOn = mustParseTime(shot.takenOn).In(domain.Taipei).Format(time.DateOnly)
			shots = append(shots, shot)
			return nil
		})
	return shots, err
}

func (s *Store) loggedPhotoToday(ctx context.Context, caseID int64) (bool, error) {
	var logged bool
	err := s.db.QueryRowContext(ctx,
		`SELECT EXISTS (SELECT 1 FROM site_logs l JOIN photos p ON p.site_log_id = l.id WHERE l.case_id = ? AND l.log_date = ?)`, caseID, s.today()).Scan(&logged)
	if err != nil {
		return false, fmt.Errorf("find a photo in the log of today: %w", err)
	}
	return logged, nil
}

type PhotoItemShotInput struct {
	ItemID  int64  `json:"itemId"`
	PhotoID int64  `json:"photoId"`
	Trade   string `json:"trade,omitempty"`
	Name    string `json:"name,omitempty"`
}

func (s *Store) quickPhotoItemShot(input PhotoItemShotInput) (quickInsert, error) {
	if input.ItemID == 0 && input.Trade != "" {
		return s.quickLooseShot(input)
	}
	return recordedAs(func(ctx context.Context, tx *Tx, caseID int64) (int64, error) {
		item, err := lockCrewPhotoItem(ctx, tx, input.ItemID)
		if err != nil && !errors.Is(err, ErrNotFound) {
			return 0, err
		}
		if err != nil || item.caseID != caseID {
			return 0, fmt.Errorf("%w: the photo item is not on this case any more", ErrInvalid)
		}
		return input.ItemID, s.addPhotosToItem(ctx, tx, caseID, input.ItemID, []int64{input.PhotoID})
	}), nil
}

func (s *Store) quickLooseShot(input PhotoItemShotInput) (quickInsert, error) {
	trade := strings.TrimSpace(input.Trade)
	if domain.TradeKey(trade) == "" || utf8.RuneCountInString(trade) > maxShotTradeRunes {
		return nil, fmt.Errorf("%w: a photo needs a trade of a reasonable length", ErrInvalid)
	}
	names, err := normalizePhotoNames([]string{input.Name})
	if err != nil {
		return nil, err
	}
	if len(names) == 0 {
		return nil, fmt.Errorf("%w: a photo needs a name", ErrInvalid)
	}
	return recordedAs(func(ctx context.Context, tx *Tx, caseID int64) (int64, error) {
		itemID, err := s.looseItem(ctx, tx, caseID, trade, names[0])
		if err != nil {
			return 0, err
		}
		return itemID, s.addPhotosToItem(ctx, tx, caseID, itemID, []int64{input.PhotoID})
	}), nil
}

func (s *Store) looseItem(ctx context.Context, tx *Tx, caseID int64, trade, name string) (int64, error) {
	if _, err := tx.ExecContext(ctx, `SELECT id FROM cases WHERE id = ? FOR NO KEY UPDATE`, caseID); err != nil {
		return 0, fmt.Errorf("lock case for its photo item: %w", err)
	}
	var id int64
	err := tx.QueryRowContext(ctx,
		`SELECT i.id FROM crew_photo_items i WHERE i.case_id = ? AND i.crew_assignment_id IS NULL AND i.kept_trade = ? AND i.kept_crew = '' AND i.name = ?
		 AND (SELECT COUNT(*) FROM photos p WHERE p.crew_photo_item_id = i.id) < ? ORDER BY i.id LIMIT 1`, caseID, trade, name, MaxPhotosPerCrewPhotoItem).Scan(&id)
	if err == nil || !errors.Is(err, sql.ErrNoRows) {
		return id, err
	}
	err = tx.QueryRowContext(ctx,
		`INSERT INTO crew_photo_items (case_id, position, name, kept_trade, missing_answer, created_at) VALUES (?, 0, ?, ?, '', ?) RETURNING id`,
		caseID, name, trade, s.timestamp()).Scan(&id)
	if err != nil {
		return 0, fmt.Errorf("insert photo item: %w", err)
	}
	return id, nil
}

func latestTradeSince(schedule []CrewAssignment, since, today string) string {
	latest := slices.MaxFunc(append([]CrewAssignment{{}}, schedule...), func(a, b CrewAssignment) int {
		return cmp.Compare(enteredBetween(a, since, today), enteredBetween(b, since, today))
	})
	return latest.Trade
}

func enteredBetween(crew CrewAssignment, since, today string) string {
	if entersOn := crew.entersOn(); entersOn > since && entersOn <= today {
		return entersOn
	}
	return ""
}
