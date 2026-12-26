package httpapi

import (
	"context"
	"net/http"
)

func inputAction[T, L any](act func(context.Context, T) (L, error)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var input T
		if !decodeJSON(w, r, &input) {
			return
		}
		result, err := act(r.Context(), input)
		respond(w, http.StatusOK, result, err)
	}
}
