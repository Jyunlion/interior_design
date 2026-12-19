package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestCrewNameDismissalsPersistNormalizedNames(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var names []string
	tc.do(http.MethodGet, "/api/crew-name-dismissals", nil, http.StatusOK, &names)
	if names == nil || len(names) != 0 {
		t.Fatalf("initial dismissals should be an empty list: %#v", names)
	}

	tc.do(http.MethodPost, "/api/crew-name-dismissals", store.CrewNameDismissalInput{Name: " 大同  建材 "}, http.StatusNoContent, nil)
	tc.do(http.MethodPost, "/api/crew-name-dismissals", store.CrewNameDismissalInput{Name: "大同 建材"}, http.StatusNoContent, nil)
	tc.do(http.MethodPost, "/api/crew-name-dismissals", store.CrewNameDismissalInput{Name: "阿忠"}, http.StatusNoContent, nil)
	tc.do(http.MethodGet, "/api/crew-name-dismissals", nil, http.StatusOK, &names)
	if fmt.Sprint(names) != "[大同 建材 阿忠]" {
		t.Fatalf("dismissals = %q", names)
	}

	var errBody map[string]string
	tc.do(http.MethodPost, "/api/crew-name-dismissals", store.CrewNameDismissalInput{Name: "  "}, http.StatusBadRequest, &errBody)
	if errBody["message"] != "請填師傅名字" {
		t.Fatalf("blank name message = %+v", errBody)
	}
	tc.do(http.MethodPost, "/api/crew-name-dismissals", store.CrewNameDismissalInput{Name: strings.Repeat("忠", 201)}, http.StatusBadRequest, &errBody)
	if errBody["message"] != "師傅名字請在 200 字以內" {
		t.Fatalf("long name message = %+v", errBody)
	}
	tc.do(http.MethodPost, "/api/crew-name-dismissals", map[string]any{"name": "x", "extra": 1}, http.StatusBadRequest, nil)
	tc.anonymous().do(http.MethodGet, "/api/crew-name-dismissals", nil, http.StatusUnauthorized, nil)
	tc.anonymous().do(http.MethodPost, "/api/crew-name-dismissals", store.CrewNameDismissalInput{Name: "阿明"}, http.StatusUnauthorized, nil)
}
