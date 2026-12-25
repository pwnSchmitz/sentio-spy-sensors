package api

import (
	"errors"
	"math"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"iot-platform/go-service/internal/store"
)

// SensorHandler implements device CRUD.
type SensorHandler struct {
	store *store.Store
}

// NewSensorHandler builds a SensorHandler.
func NewSensorHandler(st *store.Store) *SensorHandler {
	return &SensorHandler{store: st}
}

// List returns all devices of the current user.
func (h *SensorHandler) List(w http.ResponseWriter, r *http.Request) {
	devices, err := h.store.ListDevices(r.Context(), UserID(r.Context()))
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not load devices")
		return
	}
	writeJSON(w, http.StatusOK, devices)
}

type createSensorRequest struct {
	DeviceKey string         `json:"device_key"`
	Name      string         `json:"name"`
	Location  string         `json:"location"`
	Metadata  map[string]any `json:"metadata"`
}

// Create registers a new device owned by the current admin.
func (h *SensorHandler) Create(w http.ResponseWriter, r *http.Request) {
	var req createSensorRequest
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	req.DeviceKey = strings.TrimSpace(req.DeviceKey)
	req.Name = strings.TrimSpace(req.Name)
	if req.DeviceKey == "" || len(req.DeviceKey) > 128 {
		writeError(w, http.StatusBadRequest, "device_key is required (max 128 chars)")
		return
	}
	if req.Name == "" || len(req.Name) > 255 {
		writeError(w, http.StatusBadRequest, "name is required (max 255 chars)")
		return
	}
	d, err := h.store.CreateDevice(r.Context(), req.DeviceKey, req.Name, strings.TrimSpace(req.Location), req.Metadata, UserID(r.Context()))
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			writeError(w, http.StatusConflict, "device_key already exists")
			return
		}
		writeError(w, http.StatusInternalServerError, "could not create device")
		return
	}
	writeJSON(w, http.StatusCreated, d)
}

// Delete removes a device owned by the current admin.
func (h *SensorHandler) Delete(w http.ResponseWriter, r *http.Request) {
	id, err := ParseInt64(chi.URLParam(r, "id"))
	if err != nil || id <= 0 {
		writeError(w, http.StatusBadRequest, "invalid device id")
		return
	}
	deleted, err := h.store.DeleteDeviceOwned(r.Context(), id, UserID(r.Context()))
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not delete device")
		return
	}
	if !deleted {
		writeError(w, http.StatusNotFound, "device not found")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

type updateSensorRequest struct {
	Enabled *bool `json:"enabled"`
}

// Update изменяет настройки датчика (пока только флаг enabled).
func (h *SensorHandler) Update(w http.ResponseWriter, r *http.Request) {
	id, err := ParseInt64(chi.URLParam(r, "id"))
	if err != nil || id <= 0 {
		writeError(w, http.StatusBadRequest, "invalid device id")
		return
	}
	var req updateSensorRequest
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	if req.Enabled == nil {
		writeError(w, http.StatusBadRequest, "укажите поле enabled")
		return
	}
	device, err := h.store.SetDeviceEnabled(r.Context(), id, UserID(r.Context()), *req.Enabled)
	if err != nil {
		if errors.Is(err, store.ErrNotFound) {
			writeError(w, http.StatusNotFound, "device not found")
			return
		}
		writeError(w, http.StatusInternalServerError, "could not update device")
		return
	}
	writeJSON(w, http.StatusOK, device)
}

// Telemetry returns a metric history window for a device.
func (h *SensorHandler) Telemetry(w http.ResponseWriter, r *http.Request) {
	id, err := ParseInt64(chi.URLParam(r, "id"))
	if err != nil || id <= 0 {
		writeError(w, http.StatusBadRequest, "invalid device id")
		return
	}
	ownerID, err := h.store.DeviceOwner(r.Context(), id)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "device not found")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not load device")
		return
	}
	if ownerID != UserID(r.Context()) {
		writeError(w, http.StatusNotFound, "device not found")
		return
	}

	metric := r.URL.Query().Get("metric")
	if !ValidMetric(metric) {
		writeError(w, http.StatusBadRequest, "metric must be one of temperature, humidity, pressure")
		return
	}

	now := time.Now()
	from, to := now.Add(-time.Hour), now
	if v := r.URL.Query().Get("from"); v != "" {
		from, err = ParseTime(v)
		if err != nil {
			writeError(w, http.StatusBadRequest, "from must be RFC3339")
			return
		}
	}
	if v := r.URL.Query().Get("to"); v != "" {
		to, err = ParseTime(v)
		if err != nil {
			writeError(w, http.StatusBadRequest, "to must be RFC3339")
			return
		}
	}
	if from.After(to) {
		writeError(w, http.StatusBadRequest, "from must be before to")
		return
	}
	points, err := h.store.Telemetry(r.Context(), id, metric, from, to)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not load telemetry")
		return
	}
	writeJSON(w, http.StatusOK, points)
}

// validThreshold rejects NaN/Inf thresholds.
func validThreshold(v float64) bool {
	return !math.IsNaN(v) && !math.IsInf(v, 0)
}
