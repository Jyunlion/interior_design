package httpapi

import "net/http"

func (a *api) featuresInUse(w http.ResponseWriter, r *http.Request) {
	used, err := a.store.FeaturesInUse(r.Context())
	respond(w, http.StatusOK, used, err)
}
