package httpapi

import (
	"encoding/json"
	"fmt"
	"net/http"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

var (
	keyWithMe    = domain.KeyHolder{Kind: domain.KeyWithMe}
	keyInLockbox = domain.KeyHolder{Kind: domain.KeyInLockbox}
	keyWithWang  = domain.KeyHolder{Kind: domain.KeyWithCrew, Name: "王師傅"}
	keyWithLee   = domain.KeyHolder{Kind: domain.KeyWithCrew, Name: "李師傅"}
)

func (tc *testClient) registerKey(caseID int64, kind domain.KeyKind, quantity int, holder domain.KeyHolder) store.CaseKey {
	tc.t.Helper()
	var keys []store.CaseKey
	input := store.CaseKeyInput{CaseKeyDetails: store.CaseKeyDetails{Kind: kind, Quantity: quantity}, Holder: holder}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/keys", caseID), input, http.StatusCreated, &keys)
	return keys[len(keys)-1]
}

func (tc *testClient) moveKey(keyID int64, quantity int, from, to domain.KeyHolder, status int) store.CaseKey {
	tc.t.Helper()
	var keys []store.CaseKey
	var answer any
	if status == http.StatusCreated {
		answer = &keys
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/keys/%d/moves", keyID), store.KeyMoveInput{Quantity: quantity, From: from, To: to}, status, answer)
	for _, key := range keys {
		if key.ID == keyID {
			return key
		}
	}
	return store.CaseKey{}
}

func (tc *testClient) keySummary(caseID int64) (gaps []string, collect []string) {
	tc.t.Helper()
	summary := tc.listedCases()[caseID]
	for _, crew := range summary.CrewReadiness {
		for _, gap := range crew.Gaps {
			if gap.Kind == store.GapKeys {
				gaps = append(gaps, fmt.Sprintf("%s:%s:%s%s", crew.CrewName, strings.Join(gap.Names, "+"), gap.Holder.Kind, gap.Holder.Name))
			}
		}
	}
	for _, out := range summary.KeysToCollect {
		collect = append(collect, fmt.Sprintf("%s:%s:%d", out.Holder.Name, strings.Join(out.Names, "+"), out.Quantity))
	}
	return gaps, collect
}

func heldKeys(key store.CaseKey) string {
	held := make([]string, 0, len(key.Holdings))
	for _, holding := range key.Holdings {
		held = append(held, fmt.Sprintf("%s%s=%d", holding.Holder.Kind, holding.Holder.Name, holding.Quantity))
	}
	return strings.Join(held, " ")
}

func TestKeysAreHandedOverInPartAndOnlyTheLatestMoveIsUndone(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	key := tc.registerKey(caseID, domain.KeyDoor, 3, keyWithMe)
	tc.moveKey(key.ID, 2, keyWithMe, keyWithWang, http.StatusCreated)
	moved := tc.moveKey(key.ID, 1, keyWithWang, keyInLockbox, http.StatusCreated)
	if got := heldKeys(moved); got != "me=1 crew王師傅=1 lockbox=1" || moved.Quantity != 3 || len(moved.Moves) != 3 || moved.Moves[0].To != keyInLockbox {
		t.Fatalf("held = %s, key = %+v", got, moved)
	}
	tc.moveKey(key.ID, 2, keyWithWang, keyWithMe, http.StatusConflict)
	tc.moveKey(key.ID, 1, keyWithMe, keyWithMe, http.StatusBadRequest)
	tc.moveKey(key.ID, 1, keyWithMe, domain.KeyHolder{Kind: domain.KeyWithCrew}, http.StatusBadRequest)

	var keys []store.CaseKey
	tc.do(http.MethodDelete, fmt.Sprintf("/api/key-moves/%d", moved.Moves[1].ID), nil, http.StatusConflict, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/key-moves/%d", moved.Moves[0].ID), nil, http.StatusOK, &keys)
	if got := heldKeys(keys[0]); got != "me=1 crew王師傅=2" {
		t.Fatalf("after undo = %s", got)
	}
	tc.do(http.MethodDelete, fmt.Sprintf("/api/key-moves/%d", moved.Moves[2].ID), nil, http.StatusConflict, nil)

	details := store.CaseKeyDetails{Kind: domain.KeyDoor, Quantity: 1, Note: " 新鎖 "}
	tc.do(http.MethodPut, fmt.Sprintf("/api/keys/%d", key.ID), details, http.StatusConflict, nil)
	details.Quantity = 2
	tc.do(http.MethodPut, fmt.Sprintf("/api/keys/%d", key.ID), details, http.StatusOK, &keys)
	if got := heldKeys(keys[0]); got != "crew王師傅=2" || keys[0].Note != "新鎖" {
		t.Fatalf("after counting fewer = %s, %+v", got, keys[0])
	}
	tc.do(http.MethodDelete, fmt.Sprintf("/api/keys/%d", key.ID), nil, http.StatusOK, &keys)
	if len(keys) != 0 {
		t.Fatalf("left = %+v", keys)
	}
}

func TestKeyNotesNeverKeepADoorCode(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	path := fmt.Sprintf("/api/cases/%d/keys", tc.newCase("王宅"))
	for _, note := range []string{"密碼 1234", "按 1234#", strings.Repeat("長", 41)} {
		tc.do(http.MethodPost, path, store.CaseKeyInput{CaseKeyDetails: store.CaseKeyDetails{Kind: domain.KeyDoor, Quantity: 1, Note: note}, Holder: keyInLockbox}, http.StatusBadRequest, nil)
	}
	tc.do(http.MethodPost, path, store.CaseKeyInput{CaseKeyDetails: store.CaseKeyDetails{Kind: "code", Quantity: 1}, Holder: keyWithMe}, http.StatusBadRequest, nil)
	tc.do(http.MethodGet, "/api/cases/999/keys", nil, http.StatusNotFound, nil)
	tc.anonymous().do(http.MethodGet, path, nil, http.StatusUnauthorized, nil)
}

func TestTomorrowsCrewIsToldWhoStillHasTheKey(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	*tc.clock = time.Date(2026, 12, 21, 1, 0, 0, 0, time.UTC)
	tc.login()
	caseID, unregistered := tc.newCase("王宅"), tc.newCase("林宅")
	for _, id := range []int64{caseID, unregistered} {
		tc.assign(id, store.CrewAssignmentInput{Trade: "水電", CrewName: "王師傅", StartsOn: "2026-12-18", EndsOn: "2026-12-22"})
		tc.assign(id, store.CrewAssignmentInput{Trade: "木作", CrewName: "李師傅", StartsOn: "2026-12-22", EndsOn: "2026-12-24"})
	}
	door := tc.registerKey(caseID, domain.KeyDoor, 2, keyWithWang)
	fob := tc.registerKey(caseID, domain.KeyFob, 1, keyWithWang)
	tc.registerKey(caseID, domain.KeyRemote, 1, keyWithMe)

	expect := func(want ...string) {
		t.Helper()
		if gaps, collect := tc.keySummary(caseID); !reflect.DeepEqual(gaps, want) || collect != nil {
			t.Fatalf("gaps = %v, collect = %v, want %v", gaps, collect, want)
		}
	}
	expect("李師傅:大門鑰匙+磁扣:crew王師傅")
	tc.moveKey(door.ID, 1, keyWithWang, keyWithLee, http.StatusCreated)
	expect("李師傅:磁扣:crew王師傅")
	tc.moveKey(fob.ID, 1, keyWithWang, domain.KeyHolder{Kind: domain.KeyAtOffice}, http.StatusCreated)
	expect()
	if gaps, collect := tc.keySummary(unregistered); gaps != nil || collect != nil {
		t.Fatalf("a case without keys is reminded: %v %v", gaps, collect)
	}
}

func TestSaturdayLooksAheadToTheCrewComingOnMonday(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	*tc.clock = time.Date(2026, 12, 26, 1, 0, 0, 0, time.UTC)
	tc.login()
	monday, tuesday := tc.newCase("王宅"), tc.newCase("林宅")
	tc.assign(monday, store.CrewAssignmentInput{Trade: "木作", CrewName: "李師傅", StartsOn: "2026-12-28", EndsOn: "2026-12-29"})
	tc.assign(tuesday, store.CrewAssignmentInput{Trade: "木作", CrewName: "李師傅", StartsOn: "2026-12-29", EndsOn: "2026-12-30"})
	for _, caseID := range []int64{monday, tuesday} {
		tc.registerKey(caseID, domain.KeyDoor, 1, keyWithMe)
	}
	if gaps, _ := tc.keySummary(monday); !reflect.DeepEqual(gaps, []string{"李師傅:大門鑰匙:me"}) {
		t.Fatalf("monday = %v", gaps)
	}
	if gaps, _ := tc.keySummary(tuesday); gaps != nil {
		t.Fatalf("tuesday = %v", gaps)
	}
}

func TestKeysStillWithAFinishedCrewAreCollected(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	*tc.clock = time.Date(2026, 12, 21, 1, 0, 0, 0, time.UTC)
	tc.login()
	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "王大明", Aliases: []string{"王師傅"}}, http.StatusCreated, nil)
	caseID := tc.newCase("王宅")
	first := tc.assign(caseID, store.CrewAssignmentInput{Trade: "水電", CrewName: "王師傅", StartsOn: "2026-12-10", EndsOn: "2026-12-11"})
	last := tc.assign(caseID, store.CrewAssignmentInput{Trade: "水電", CrewName: "王大明", StartsOn: "2026-12-17", EndsOn: "2026-12-18"})
	key := tc.registerKey(caseID, domain.KeyDoor, 1, domain.KeyHolder{Kind: domain.KeyWithCrew, Name: "王大明"})
	finish := func(visitID int64) {
		tc.anonymous().do(http.MethodPost, "/api/share/"+tc.assignmentLink(visitID)+"/done", map[string]any{"name": "王師傅"}, http.StatusOK, nil)
	}
	finish(first)
	if _, collect := tc.keySummary(caseID); collect != nil {
		t.Fatalf("the crew is still coming back: %v", collect)
	}
	finish(last)
	if _, collect := tc.keySummary(caseID); !reflect.DeepEqual(collect, []string{"王大明:大門鑰匙:1"}) {
		t.Fatalf("collect = %v", collect)
	}
	tc.assign(caseID, store.CrewAssignmentInput{Trade: "木作", CrewName: "李師傅", StartsOn: "2026-12-22", EndsOn: "2026-12-24"})
	if gaps, collect := tc.keySummary(caseID); len(gaps) != 1 || collect != nil {
		t.Fatalf("one key is reminded twice: %v %v", gaps, collect)
	}
	tc.moveKey(key.ID, 1, domain.KeyHolder{Kind: domain.KeyWithCrew, Name: "王大明"}, keyWithMe, http.StatusCreated)
	if _, collect := tc.keySummary(caseID); collect != nil {
		t.Fatalf("collected key is still listed: %v", collect)
	}
}

func TestWhoHasTheKeysNeverReachesTheClient(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	visitID := tc.assign(caseID, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿德", StartsOn: "2026-12-07"})
	tc.registerKey(caseID, domain.KeyDoor, 1, domain.KeyHolder{Kind: domain.KeyWithCrew, Name: "藏鑰匙的人"})
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &link)
	for _, token := range []string{link.Token, tc.assignmentLink(visitID)} {
		var shown json.RawMessage
		tc.anonymous().do(http.MethodGet, "/api/share/"+token, nil, http.StatusOK, &shown)
		if strings.Contains(string(shown), "藏鑰匙的人") {
			t.Fatalf("share shows who has the keys: %s", shown)
		}
	}
}
