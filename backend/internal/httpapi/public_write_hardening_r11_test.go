package httpapi

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type sharedListLinks struct {
	needs, outlets, cabinets, lights, doors, aircons, electrician, painter, estimate string
	need, outlet, cabinet, light, door, aircon                                       int64
	needsSeen, outletsSeen, cabinetsSeen, lightsSeen, doorsSeen, airconsSeen         string
}

func (tc *testClient) sharedLists(caseID int64) sharedListLinks {
	tc.t.Helper()
	links := sharedListLinks{
		needs:    tc.sentNeeds(caseID, needInput("客廳", "收納", store.NeedMust)),
		outlets:  tc.sentOutlets(caseID, outletSpec("客廳", "雙插", 2, 30, "電視")),
		cabinets: tc.sentCabinets(caseID, cabinetSpec("玄關", "鞋櫃", 120)),
		lights:   tc.sentLights(caseID, lightSpec("客廳", "嵌燈", 6, 9)),
		doors:    tc.sentDoors(caseID, doorSpec("主臥", "房間門", 90)),
		aircons:  tc.sentAircons(caseID, airconSpec("主臥", 3600)),
	}
	crew := func(trade string) string {
		return tc.assignmentLink(tc.assign(caseID, store.CrewAssignmentInput{Trade: trade, StartsOn: "2026-12-04", EndsOn: "2026-12-06"}))
	}
	links.electrician, links.painter = crew("水電"), crew("油漆")
	links.estimate = tc.sentEstimate(caseID, estimateInput(manualLine("水電", 100_000, 200_000))).ShareToken
	needs, outlets := tc.shareView(links.needs).Needs, tc.shareView(links.outlets).Outlets
	links.need, links.needsSeen = needs.Lines[0].ID, needs.Seen
	links.outlet, links.outletsSeen = outlets.Lines[0].ID, outlets.Seen
	cabinets := tc.shareView(links.cabinets).Cabinets
	links.cabinet, links.cabinetsSeen = cabinets.Lines[0].ID, cabinets.Seen
	lights := tc.shareView(links.lights).Lights
	links.light, links.lightsSeen = lights.Lines[0].ID, lights.Seen
	doors := tc.shareView(links.doors).Doors
	links.door, links.doorsSeen = doors.Lines[0].ID, doors.Seen
	aircons := tc.shareView(links.aircons).Aircons
	links.aircon, links.airconsSeen = aircons.Lines[0].ID, aircons.Seen
	return links
}

func repeatedNotes(id int64, count int) []store.ListNoteInput {
	notes := make([]store.ListNoteInput, count)
	for i := range notes {
		notes[i] = store.ListNoteInput{ID: id, Note: fmt.Sprintf("備註 %d", i)}
	}
	return notes
}

func listConfirmBody(t *testing.T, seen string, notes []store.ListNoteInput, added ...map[string]any) string {
	t.Helper()
	body, err := json.Marshal(map[string]any{"name": "王太太", "seen": seen, "notes": notes, "added": added})
	if err != nil {
		t.Fatal(err)
	}
	return string(body)
}

func TestSharedListWritesRefuseOversizedAndMalformedInput(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	links := tc.sharedLists(caseID)
	other := tc.sharedLists(tc.newCase("別案"))
	huge := `{"name":"` + strings.Repeat("a", maxJSONBytes) + `"}`
	null := "插\x00座"
	writes := map[string]struct {
		token, action, body string
		status              int
	}{
		"needs body over 1 MB":           {links.needs, "needs-confirm", huge, http.StatusBadRequest},
		"outlets body over 1 MB":         {links.outlets, "outlets-confirm", huge, http.StatusBadRequest},
		"changes seen body over 1 MB":    {links.electrician, "changes-seen", huge, http.StatusBadRequest},
		"needs cut off JSON":             {links.needs, "needs-confirm", `{"name":`, http.StatusBadRequest},
		"outlets unknown field":          {links.outlets, "outlets-confirm", `{"name":"王太太","quantity":3}`, http.StatusBadRequest},
		"changes seen wrong type":        {links.electrician, "changes-seen", `{"seen":[1]}`, http.StatusBadRequest},
		"needs more notes than lines":    {links.needs, "needs-confirm", listConfirmBody(t, links.needsSeen, repeatedNotes(links.need, 151)), http.StatusBadRequest},
		"outlets more notes than lines":  {links.outlets, "outlets-confirm", listConfirmBody(t, links.outletsSeen, repeatedNotes(links.outlet, 151)), http.StatusBadRequest},
		"needs null character in note":   {links.needs, "needs-confirm", listConfirmBody(t, links.needsSeen, []store.ListNoteInput{{ID: links.need, Note: null}}), http.StatusBadRequest},
		"outlets null character in item": {links.outlets, "outlets-confirm", listConfirmBody(t, links.outletsSeen, nil, map[string]any{"space": "客廳", "purpose": null}), http.StatusBadRequest},
		"needs unknown priority":         {links.needs, "needs-confirm", listConfirmBody(t, links.needsSeen, nil, map[string]any{"space": "客廳", "text": "書桌", "priority": "urgent"}), http.StatusBadRequest},
		"needs of another case":          {links.needs, "needs-confirm", listConfirmBody(t, links.needsSeen, []store.ListNoteInput{{ID: other.need, Note: "別案"}}), http.StatusConflict},
		"outlets of another case":        {links.outlets, "outlets-confirm", listConfirmBody(t, links.outletsSeen, []store.ListNoteInput{{ID: other.outlet, Note: "別案"}}), http.StatusConflict},
		"changes seen by a painter":      {links.painter, "changes-seen", `{"seen":"electrician"}`, http.StatusConflict},
		"changes seen on a client link":  {links.outlets, "changes-seen", `{"seen":"electrician"}`, http.StatusBadRequest},
		"changes seen with an old page":  {links.electrician, "changes-seen", `{"seen":"old\u0000"}`, http.StatusBadRequest},
		"needs on the outlets link":      {links.outlets, "needs-confirm", listConfirmBody(t, links.needsSeen, nil), http.StatusBadRequest},
		"cabinets unknown field":         {links.cabinets, "cabinets-confirm", `{"name":"王太太","widthCm":3}`, http.StatusBadRequest},
		"cabinets more notes than lines": {links.cabinets, "cabinets-confirm", listConfirmBody(t, links.cabinetsSeen, repeatedNotes(links.cabinet, 151)), http.StatusBadRequest},
		"cabinets null character":        {links.cabinets, "cabinets-confirm", listConfirmBody(t, links.cabinetsSeen, nil, map[string]any{"space": "客廳", "name": null}), http.StatusBadRequest},
		"cabinets of another case":       {links.cabinets, "cabinets-confirm", listConfirmBody(t, links.cabinetsSeen, []store.ListNoteInput{{ID: other.cabinet, Note: "別案"}}), http.StatusConflict},
		"cabinets on the outlets link":   {links.outlets, "cabinets-confirm", listConfirmBody(t, links.cabinetsSeen, nil), http.StatusBadRequest},
		"lights unknown field":           {links.lights, "lights-confirm", `{"name":"王太太","watts":3}`, http.StatusBadRequest},
		"lights null character":          {links.lights, "lights-confirm", listConfirmBody(t, links.lightsSeen, nil, map[string]any{"space": "客廳", "purpose": null}), http.StatusBadRequest},
		"lights of another case":         {links.lights, "lights-confirm", listConfirmBody(t, links.lightsSeen, []store.ListNoteInput{{ID: other.light, Note: "別案"}}), http.StatusConflict},
		"lights on the outlets link":     {links.outlets, "lights-confirm", listConfirmBody(t, links.lightsSeen, nil), http.StatusBadRequest},
		"doors unknown field":            {links.doors, "doors-confirm", `{"name":"王太太","widthCm":3}`, http.StatusBadRequest},
		"doors null character":           {links.doors, "doors-confirm", listConfirmBody(t, links.doorsSeen, nil, map[string]any{"space": "客廳", "place": null}), http.StatusBadRequest},
		"doors of another case":          {links.doors, "doors-confirm", listConfirmBody(t, links.doorsSeen, []store.ListNoteInput{{ID: other.door, Note: "別案"}}), http.StatusConflict},
		"doors on the outlets link":      {links.outlets, "doors-confirm", listConfirmBody(t, links.doorsSeen, nil), http.StatusBadRequest},
		"aircons unknown field":          {links.aircons, "aircons-confirm", `{"name":"王太太","coolingW":3}`, http.StatusBadRequest},
		"aircons null character":         {links.aircons, "aircons-confirm", listConfirmBody(t, links.airconsSeen, nil, map[string]any{"space": "客廳", "place": null}), http.StatusBadRequest},
		"aircons of another case":        {links.aircons, "aircons-confirm", listConfirmBody(t, links.airconsSeen, []store.ListNoteInput{{ID: other.aircon, Note: "別案"}}), http.StatusConflict},
		"aircons on the outlets link":    {links.outlets, "aircons-confirm", listConfirmBody(t, links.airconsSeen, nil), http.StatusBadRequest},
		"outlets on a crew link":         {links.electrician, "outlets-confirm", listConfirmBody(t, links.outletsSeen, nil), http.StatusBadRequest},
		"confirming an estimate":         {links.estimate, "confirm", `{"name":"王太太"}`, http.StatusBadRequest},
		"question on an estimate":        {links.estimate, "requests", `{"name":"王太太","description":"為什麼"}`, http.StatusBadRequest},
		"needs with an unknown link":     {"nope", "needs-confirm", listConfirmBody(t, links.needsSeen, nil), http.StatusNotFound},
	}
	client := tc.anonymous()
	for name, write := range writes {
		*tc.clock = tc.clock.Add(shareWritesPerLink.every)
		if status := client.writeStatus(shareWrite{method: http.MethodPost, path: "/api/share/" + write.token + "/" + write.action, body: write.body}); status != write.status {
			t.Errorf("%s: status %d, want %d", name, status, write.status)
		}
	}
	needs, outlets := tc.needs(caseID), tc.outlets(caseID)
	if len(needs.Needs) != 1 || needs.Needs[0].ClientNote != "" || len(needs.Confirmations) != 0 {
		t.Errorf("refused writes changed the needs: %+v", needs)
	}
	if len(outlets.Outlets) != 1 || outlets.Outlets[0].ClientNote != "" || len(outlets.Confirmations) != 0 {
		t.Errorf("refused writes changed the outlets: %+v", outlets)
	}
	if cabinets := tc.cabinets(caseID); len(cabinets.Cabinets) != 1 || cabinets.Cabinets[0].ClientNote != "" || len(cabinets.Confirmations) != 0 {
		t.Errorf("refused writes changed the cabinets: %+v", cabinets)
	}
}

func TestSharedListWritesAreLimitedPerLink(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	links := tc.sharedLists(tc.newCase("王宅"))
	client := tc.anonymous()
	for action, token := range map[string]string{"needs-confirm": links.needs, "outlets-confirm": links.outlets, "cabinets-confirm": links.cabinets, "lights-confirm": links.lights, "doors-confirm": links.doors, "aircons-confirm": links.aircons, "changes-seen": links.electrician} {
		write := shareWrite{method: http.MethodPost, path: "/api/share/" + token + "/" + action, body: `{`,
			header: http.Header{"X-Forwarded-For": {"203.0.113." + fmt.Sprint(len(action))}}}
		for i := range shareWritesPerLink.burst {
			if status := client.writeStatus(write); status != http.StatusBadRequest {
				t.Fatalf("%s %d: status %d", action, i+1, status)
			}
		}
		if status := client.writeStatus(write); status != http.StatusTooManyRequests {
			t.Errorf("%s after %d writes: status %d, want 429", action, shareWritesPerLink.burst, status)
		}
	}
}
