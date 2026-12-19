package httpapi

import (
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) registerTodos(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/todos/due":              a.listDueTodos,
		"GET /api/cases/{id}/todos":       a.listTodos,
		"POST /api/cases/{id}/todos":      a.createTodo,
		"POST /api/cases/{id}/todos/bulk": a.createTodos,
		"PUT /api/todos/{id}":             a.updateTodo,
		"POST /api/todos/{id}/done":       a.markTodoDone,
		"POST /api/todos/{id}/reopen":     a.reopenTodo,
		"POST /api/todos/{id}/ack":        a.acknowledgeClientTodo,
		"DELETE /api/todos/{id}":          a.deleteTodo,
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
	mux.HandleFunc("POST /api/share/{token}/todos/{id}/done", a.limitShareWrite(a.completeClientTodo))
}

func (a *api) completeClientTodo(w http.ResponseWriter, r *http.Request) {
	link, ok := a.progressLinkFor(w, r, anyClientReport, "")
	if !ok {
		return
	}
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.ClientTodoDoneInput
	if !decodeJSON(w, r, &input) {
		return
	}
	if _, err := a.store.CompleteClientTodo(r.Context(), link.CaseID, id, input); err != nil {
		writeStoreError(w, err)
		return
	}
	view, err := a.buildShareView(r.Context(), link)
	respond(w, http.StatusOK, view, err)
}

func (a *api) listDueTodos(w http.ResponseWriter, r *http.Request) {
	todos, err := a.store.ListDueTodos(r.Context())
	respond(w, http.StatusOK, todos, err)
}

func (a *api) listTodos(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	todos, err := a.store.ListTodos(r.Context(), id)
	respond(w, http.StatusOK, todos, err)
}

func (a *api) createTodo(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.TodoInput
	if !decodeJSON(w, r, &input) {
		return
	}
	todo, err := a.store.CreateTodo(r.Context(), id, input)
	respond(w, http.StatusCreated, todo, err)
}

func (a *api) createTodos(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.TodoBulkInput
	if !decodeJSON(w, r, &input) {
		return
	}
	result, err := a.store.CreateTodos(r.Context(), id, input)
	respond(w, http.StatusCreated, result, err)
}

func (a *api) updateTodo(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.TodoInput
	if !decodeJSON(w, r, &input) {
		return
	}
	todo, err := a.store.UpdateTodo(r.Context(), id, input)
	respond(w, http.StatusOK, todo, err)
}

func (a *api) markTodoDone(w http.ResponseWriter, r *http.Request) {
	a.setTodoDone(w, r, true)
}

func (a *api) reopenTodo(w http.ResponseWriter, r *http.Request) {
	a.setTodoDone(w, r, false)
}

func (a *api) setTodoDone(w http.ResponseWriter, r *http.Request, done bool) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	todo, err := a.store.SetTodoDone(r.Context(), id, done)
	respond(w, http.StatusOK, todo, err)
}

func (a *api) acknowledgeClientTodo(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.TodoAckInput
	if !decodeJSON(w, r, &input) {
		return
	}
	todo, err := a.store.AcknowledgeClientTodo(r.Context(), id, input)
	respond(w, http.StatusOK, todo, err)
}

func (a *api) deleteTodo(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	if err := a.store.DeleteTodo(r.Context(), id); err != nil {
		writeStoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
