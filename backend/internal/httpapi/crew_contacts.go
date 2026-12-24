package httpapi

import (
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) registerCrewContacts(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/crew-contacts":               a.listCrewContacts,
		"GET /api/crew-book":                   a.getCrewBook,
		"POST /api/crew-contacts":              a.createCrewContact,
		"POST /api/crew-contacts/import":       a.importCrewContacts,
		"GET /api/crew-contacts/{id}":          a.getCrewContact,
		"PUT /api/crew-contacts/{id}":          a.updateCrewContact,
		"DELETE /api/crew-contacts/{id}":       a.deleteCrewContact,
		"POST /api/crew-contacts/{id}/aliases": a.addCrewAlias,

		"POST /api/crew-contacts/{id}/statement-link":   a.rotateCrewStatementLink,
		"DELETE /api/crew-contacts/{id}/statement-link": a.revokeCrewStatementLink,
		"POST /api/crew-contacts/{id}/schedule-link":    a.rotateCrewScheduleLink,
		"DELETE /api/crew-contacts/{id}/schedule-link":  a.revokeCrewScheduleLink,
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
}

func (a *api) listCrewContacts(w http.ResponseWriter, r *http.Request) {
	contacts, err := a.store.ListCrewContacts(r.Context())
	respond(w, http.StatusOK, contacts, err)
}

func (a *api) getCrewBook(w http.ResponseWriter, r *http.Request) {
	entries, err := a.store.CrewBook(r.Context())
	respond(w, http.StatusOK, entries, err)
}

func (a *api) createCrewContact(w http.ResponseWriter, r *http.Request) {
	var input store.CrewContactInput
	if !decodeJSON(w, r, &input) {
		return
	}
	contact, err := a.store.CreateCrewContact(r.Context(), input)
	respond(w, http.StatusCreated, contact, err)
}

func (a *api) importCrewContacts(w http.ResponseWriter, r *http.Request) {
	result, err := a.store.ImportCrewContacts(r.Context())
	respond(w, http.StatusOK, result, err)
}

func (a *api) getCrewContact(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	detail, err := a.store.GetCrewContactDetail(r.Context(), id)
	respond(w, http.StatusOK, detail, err)
}

func (a *api) updateCrewContact(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.CrewContactInput
	if !decodeJSON(w, r, &input) {
		return
	}
	contact, err := a.store.UpdateCrewContact(r.Context(), id, input)
	respond(w, http.StatusOK, contact, err)
}

func (a *api) deleteCrewContact(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	if err := a.store.DeleteCrewContact(r.Context(), id); err != nil {
		writeStoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *api) addCrewAlias(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.CrewAliasInput
	if !decodeJSON(w, r, &input) {
		return
	}
	contact, err := a.store.AddCrewAlias(r.Context(), id, input)
	respond(w, http.StatusOK, contact, err)
}
