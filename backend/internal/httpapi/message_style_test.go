package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestMessageStyleComesWithTheSessionAndStaysWithTheDesigner(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var me map[string]any
	tc.do(http.MethodGet, "/api/auth/me", nil, http.StatusOK, &me)
	if _, sent := me["messageStyle"]; sent || me["authenticated"] != true {
		t.Fatalf("me = %v, want no style before one is set", me)
	}

	style := store.MessageStyle{
		Client: store.MessageVoice{Hello: "哈囉", You: "你", Opening: " 辛苦了！ ", Closing: "木與光 小林\r\n0912-345-678"},
		Crew:   store.MessageVoice{Title: "大哥"},
		Kinds:  store.MessageKindWords{Quote: store.MessageWords{Own: true, Closing: "慢慢看就好"}, Visit: store.MessageWords{Closing: "沒打開自己的就不留"}},
	}
	tc.do(http.MethodPatch, "/api/studio", map[string]any{"name": "木與光", "messageStyle": style}, http.StatusOK, nil)
	style.Client.Opening, style.Client.Closing = "辛苦了！", "木與光 小林\n0912-345-678"
	style.Kinds.Visit = store.MessageWords{}

	tc.do(http.MethodPatch, "/api/studio", map[string]any{"phone": "0912"}, http.StatusOK, nil)
	var signedIn meResponse
	tc.do(http.MethodGet, "/api/auth/me", nil, http.StatusOK, &signedIn)
	if signedIn.MessageStyle != style {
		t.Errorf("session style = %+v, want %+v", signedIn.MessageStyle, style)
	}
	var stranger meResponse
	tc.anonymous().do(http.MethodGet, "/api/auth/me", nil, http.StatusOK, &stranger)
	if stranger != (meResponse{}) {
		t.Errorf("signed out = %+v, want nothing", stranger)
	}

	caseID := tc.caseWithConfirmedQuote(100000)
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &link)
	var view map[string]any
	tc.anonymous().do(http.MethodGet, "/api/share/"+link.Token, nil, http.StatusOK, &view)
	if studio, _ := view["studio"].(map[string]any); studio["name"] != "木與光" || studio["messageStyle"] != nil {
		t.Errorf("share studio = %v, want the style left out", studio)
	}

	tc.do(http.MethodPatch, "/api/studio", map[string]any{"messageStyle": store.MessageStyle{}}, http.StatusOK, nil)
	var cleared meResponse
	tc.do(http.MethodGet, "/api/auth/me", nil, http.StatusOK, &cleared)
	if cleared.MessageStyle != (store.MessageStyle{}) {
		t.Errorf("style after going back = %+v, want the default", cleared.MessageStyle)
	}
}

func TestMessageStyleRefusesWhatWouldBreakAMessage(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	refused := map[string]store.MessageStyle{
		"unknown hello":      {Client: store.MessageVoice{Hello: "老闆好"}},
		"unknown pronoun":    {Crew: store.MessageVoice{You: "妳"}},
		"title for a client": {Client: store.MessageVoice{Title: "大哥"}},
		"long opening":       {Client: store.MessageVoice{Opening: strings.Repeat("好", 41)}},
		"long closing":       {Crew: store.MessageVoice{Closing: strings.Repeat("好", 61)}},
		"link":               {Client: store.MessageVoice{Closing: "看 https://example.com"}},
		"bare link":          {Client: store.MessageVoice{Closing: "看 Wood.com 喔"}},
		"amount":             {Kinds: store.MessageKindWords{Payment: store.MessageWords{Own: true, Opening: "訂金 5,000 元"}}},
		"dollar amount":      {Kinds: store.MessageKindWords{VisitChange: store.MessageWords{Own: true, Closing: "NT$ 300"}}},
	}
	for name, style := range refused {
		t.Run(name, func(t *testing.T) {
			tc.do(http.MethodPatch, "/api/studio", map[string]any{"messageStyle": style}, http.StatusBadRequest, nil)
		})
	}
}
