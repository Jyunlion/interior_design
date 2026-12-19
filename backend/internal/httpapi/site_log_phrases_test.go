package httpapi

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestSiteLogPhrasesDefaultsAddAndDelete(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.anonymous().do(http.MethodGet, "/api/site-log-phrases", nil, http.StatusUnauthorized, nil)
	tc.login()

	var phrases []store.SiteLogPhrase
	tc.do(http.MethodGet, "/api/site-log-phrases", nil, http.StatusOK, &phrases)
	if len(phrases) != 20 || phrases[0].Trade != "保護工程" || phrases[len(phrases)-1].Trade != "清潔" {
		t.Fatalf("default phrases = %+v", phrases)
	}
	if !hasPhrase(phrases, "水電", "水電配管完成") || !hasPhrase(phrases, "泥作", "泥作打底") || !hasPhrase(phrases, "清潔", "現場清潔完成") {
		t.Fatalf("defaults miss common phrases: %+v", phrases)
	}

	tc.do(http.MethodPost, "/api/site-log-phrases", store.SiteLogPhraseInput{Trade: "水電", Phrase: "  "}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, "/api/site-log-phrases", store.SiteLogPhraseInput{Trade: "水電", Phrase: "水電配管完成"}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, "/api/site-log-phrases", map[string]any{"phrase": "x", "extra": 1}, http.StatusBadRequest, nil)

	var added, other store.SiteLogPhrase
	tc.do(http.MethodPost, "/api/site-log-phrases", store.SiteLogPhraseInput{Trade: " 水電 ", Phrase: " 冷氣 排水管 完成 "}, http.StatusCreated, &added)
	if added.Trade != "水電" || added.Phrase != "冷氣 排水管 完成" || added.ID == 0 {
		t.Fatalf("added = %+v", added)
	}
	tc.do(http.MethodPost, "/api/site-log-phrases", store.SiteLogPhraseInput{Phrase: "業主到場確認"}, http.StatusCreated, &other)

	tc.do(http.MethodGet, "/api/site-log-phrases", nil, http.StatusOK, &phrases)
	if len(phrases) != 22 || phrases[len(phrases)-1].Phrase != "業主到場確認" {
		t.Fatalf("after add = %+v", phrases)
	}
	if phrases[7].Trade != "水電" || phrases[7].Phrase != "冷氣 排水管 完成" {
		t.Fatalf("new phrase should stay grouped with its trade: %+v", phrases[4:9])
	}

	tc.do(http.MethodDelete, fmt.Sprintf("/api/site-log-phrases/%d", added.ID), nil, http.StatusNoContent, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/site-log-phrases/%d", added.ID), nil, http.StatusNotFound, nil)
	for _, phrase := range phrases {
		if phrase.ID != added.ID {
			tc.do(http.MethodDelete, fmt.Sprintf("/api/site-log-phrases/%d", phrase.ID), nil, http.StatusNoContent, nil)
		}
	}
	tc.do(http.MethodGet, "/api/site-log-phrases", nil, http.StatusOK, &phrases)
	if len(phrases) != 0 {
		t.Fatalf("after deleting all = %+v", phrases)
	}
}

func hasPhrase(phrases []store.SiteLogPhrase, trade, text string) bool {
	for _, phrase := range phrases {
		if phrase.Trade == trade && phrase.Phrase == text {
			return true
		}
	}
	return false
}
