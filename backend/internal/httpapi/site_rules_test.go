package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestSiteRulesReachCrewLinkButNotClientLinks(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	client := tc.anonymous()
	rules := "平日 9:00–17:00 可施工\n管理室 02-2700-0000，門禁卡找管理員借"
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "林宅", "clientName": "林小姐", "siteRules": "  " + rules + "\n"}, http.StatusCreated, &c)
	if c.SiteRules != rules {
		t.Fatalf("site rules should be trimmed and saved: %q", c.SiteRules)
	}

	var assignment store.CrewAssignment
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", c.ID), map[string]any{"trade": "水電", "startsOn": "2026-12-14"}, http.StatusCreated, &assignment)
	if assignment.SiteRules != rules {
		t.Fatalf("schedule should carry site rules for the LINE message: %+v", assignment)
	}
	var crewLink, progressLink shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/link", assignment.ID), nil, http.StatusOK, &crewLink)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", c.ID), nil, http.StatusOK, &progressLink)

	var view shareView
	client.do(http.MethodGet, "/api/share/"+crewLink.Token, nil, http.StatusOK, &view)
	if view.Crew == nil || view.Crew.SiteRules != rules || view.Case.ClientName != "" {
		t.Fatalf("crew view: %+v %+v", view.Case, view.Crew)
	}
	if _, body := client.fetch("/api/share/" + progressLink.Token); strings.Contains(string(body), "門禁卡") {
		t.Fatalf("progress link must not show site rules: %s", body)
	}

	update := map[string]any{"name": "林宅", "siteRules": strings.Repeat("門", 1001)}
	var failure map[string]string
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d", c.ID), update, http.StatusBadRequest, &failure)
	if failure["message"] != "工地須知請在 1000 字以內" {
		t.Fatalf("too long message: %+v", failure)
	}
	update["siteRules"] = strings.Repeat("門", 1000)
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d", c.ID), update, http.StatusOK, nil)
	client.do(http.MethodGet, "/api/share/"+crewLink.Token, nil, http.StatusOK, &view)
	if view.Crew.SiteRules != update["siteRules"] {
		t.Fatalf("crew view should follow case edits: %q", view.Crew.SiteRules)
	}
}
