package httpapi

import (
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type todoTemplatesRequest struct {
	Templates []store.TodoTemplateInput `json:"templates"`
}

func (a *api) registerTodoTemplates(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/todo-templates":    a.listTodoTemplates,
		"PUT /api/todo-templates":    a.replaceTodoTemplates,
		"DELETE /api/todo-templates": a.resetTodoTemplates,
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
}

func (a *api) listTodoTemplates(w http.ResponseWriter, r *http.Request) {
	templates, err := a.store.ListTodoTemplates(r.Context())
	respond(w, http.StatusOK, templates, err)
}

func (a *api) replaceTodoTemplates(w http.ResponseWriter, r *http.Request) {
	var request todoTemplatesRequest
	if !decodeJSON(w, r, &request) {
		return
	}
	templates, err := a.store.ReplaceTodoTemplates(r.Context(), request.Templates)
	respond(w, http.StatusOK, templates, err)
}

func (a *api) resetTodoTemplates(w http.ResponseWriter, r *http.Request) {
	templates, err := a.store.ResetTodoTemplates(r.Context())
	respond(w, http.StatusOK, templates, err)
}
