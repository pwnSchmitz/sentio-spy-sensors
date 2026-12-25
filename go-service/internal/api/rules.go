package api

import (
	"errors"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"

	"iot-platform/go-service/internal/store"
)

// RuleHandler implements alert rule CRUD.
type RuleHandler struct {
	store *store.Store
}

// NewRuleHandler builds a RuleHandler.
func NewRuleHandler(st *store.Store) *RuleHandler {
	return &RuleHandler{store: st}
}

// List returns the rules of the current user.
func (h *RuleHandler) List(w http.ResponseWriter, r *http.Request) {
	rules, err := h.store.ListRules(r.Context(), UserID(r.Context()))
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not load rules")
		return
	}
	writeJSON(w, http.StatusOK, rules)
}

type createRuleRequest struct {
	DeviceID  int64   `json:"device_id"`
	Metric    string  `json:"metric"`
	Condition string  `json:"condition"`
	Threshold float64 `json:"threshold"`
}

// Create adds a rule for a device owned by the current admin.
func (h *RuleHandler) Create(w http.ResponseWriter, r *http.Request) {
	var req createRuleRequest
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	if req.DeviceID <= 0 {
		writeError(w, http.StatusBadRequest, "device_id must be positive")
		return
	}
	if !ValidMetric(req.Metric) {
		writeError(w, http.StatusBadRequest, "metric must be one of temperature, humidity, pressure")
		return
	}
	if !ValidCondition(strings.TrimSpace(req.Condition)) {
		writeError(w, http.StatusBadRequest, "condition must be one of gt, lt, eq")
		return
	}
	if !validThreshold(req.Threshold) {
		writeError(w, http.StatusBadRequest, "threshold must be a finite number")
		return
	}
	uid := UserID(r.Context())
	rule, err := h.store.CreateRule(r.Context(), uid, req.DeviceID,
		req.Metric, strings.TrimSpace(req.Condition), req.Threshold, uid)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "device not found")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not create rule")
		return
	}
	writeJSON(w, http.StatusCreated, rule)
}

type patchRuleRequest struct {
	Enabled *bool `json:"enabled"`
}

// Patch toggles the enabled flag of a rule.
func (h *RuleHandler) Patch(w http.ResponseWriter, r *http.Request) {
	id, err := ParseInt64(chi.URLParam(r, "id"))
	if err != nil || id <= 0 {
		writeError(w, http.StatusBadRequest, "invalid rule id")
		return
	}
	var req patchRuleRequest
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	if req.Enabled == nil {
		writeError(w, http.StatusBadRequest, "enabled field is required")
		return
	}
	ok, err := h.store.SetRuleEnabled(r.Context(), UserID(r.Context()), id, *req.Enabled)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not update rule")
		return
	}
	if !ok {
		writeError(w, http.StatusNotFound, "rule not found")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"id": id, "enabled": *req.Enabled})
}

// Delete removes a rule owned by the current admin.
func (h *RuleHandler) Delete(w http.ResponseWriter, r *http.Request) {
	id, err := ParseInt64(chi.URLParam(r, "id"))
	if err != nil || id <= 0 {
		writeError(w, http.StatusBadRequest, "invalid rule id")
		return
	}
	ok, err := h.store.DeleteRule(r.Context(), UserID(r.Context()), id)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not delete rule")
		return
	}
	if !ok {
		writeError(w, http.StatusNotFound, "rule not found")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
