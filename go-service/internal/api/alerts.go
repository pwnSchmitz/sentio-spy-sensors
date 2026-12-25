package api

import (
	"net/http"

	"github.com/go-chi/chi/v5"

	"iot-platform/go-service/internal/store"
)

// AlertHandler implements alert listing and acknowledgement.
type AlertHandler struct {
	store *store.Store
}

// NewAlertHandler builds an AlertHandler.
func NewAlertHandler(st *store.Store) *AlertHandler {
	return &AlertHandler{store: st}
}

// List returns the newest alerts of the current user.
func (h *AlertHandler) List(w http.ResponseWriter, r *http.Request) {
	alerts, err := h.store.ListAlerts(r.Context(), UserID(r.Context()))
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not load alerts")
		return
	}
	writeJSON(w, http.StatusOK, alerts)
}

// Ack marks an alert as acknowledged.
func (h *AlertHandler) Ack(w http.ResponseWriter, r *http.Request) {
	id, err := ParseInt64(chi.URLParam(r, "id"))
	if err != nil || id <= 0 {
		writeError(w, http.StatusBadRequest, "invalid alert id")
		return
	}
	ok, err := h.store.AcknowledgeAlert(r.Context(), UserID(r.Context()), id)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not acknowledge alert")
		return
	}
	if !ok {
		writeError(w, http.StatusNotFound, "alert not found")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"id": id, "acknowledged": true})
}
