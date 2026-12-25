package api

import (
	"net/http"
	"sync"
	"time"

	"iot-platform/go-service/internal/store"
)

// StatsHandler отдаёт агрегаты для дашборда.
//
// Агрегаты считаются тяжёлым SQL (сканирование телеметрии за 24 часа), а
// дашборд и страница оповещений запрашивают их каждые 10 секунд, поэтому
// результат кешируется на несколько секунд — нагрузка на БД не растёт.
type StatsHandler struct {
	store *store.Store

	mu    sync.Mutex
	cache map[int64]cachedStats
	ttl   time.Duration
}

type cachedStats struct {
	stats   store.Overview
	expires time.Time
}

func NewStatsHandler(st *store.Store) *StatsHandler {
	return &StatsHandler{store: st, cache: map[int64]cachedStats{}, ttl: 5 * time.Second}
}

func (h *StatsHandler) Overview(w http.ResponseWriter, r *http.Request) {
	ownerID := UserID(r.Context())

	h.mu.Lock()
	if c, ok := h.cache[ownerID]; ok && time.Now().Before(c.expires) {
		h.mu.Unlock()
		writeJSON(w, http.StatusOK, c.stats)
		return
	}
	h.mu.Unlock()

	ov, err := h.store.Overview(r.Context(), ownerID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "не удалось получить статистику")
		return
	}

	h.mu.Lock()
	h.cache[ownerID] = cachedStats{stats: ov, expires: time.Now().Add(h.ttl)}
	h.mu.Unlock()
	writeJSON(w, http.StatusOK, ov)
}
