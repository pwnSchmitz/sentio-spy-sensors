package api

import (
	"net/http"

	"github.com/go-chi/chi/v5"
	chimw "github.com/go-chi/chi/v5/middleware"

	"iot-platform/go-service/internal/config"
	"iot-platform/go-service/internal/store"
)

// NewRouter builds the whole HTTP API.
func NewRouter(cfg config.Config, st *store.Store) http.Handler {
	r := chi.NewRouter()
	r.Use(chimw.Recoverer)
	r.Use(CORS(cfg.CORSOrigins))

	r.Get("/health", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
	})

	authH := NewAuthHandler(st, cfg.JWTSecret)
	sensorH := NewSensorHandler(st)
	ruleH := NewRuleHandler(st)
	alertH := NewAlertHandler(st)
	statsH := NewStatsHandler(st)

	r.Route("/api", func(r chi.Router) {
		r.Post("/auth/register", authH.Register)
		r.Post("/auth/login", authH.Login)

		r.Group(func(r chi.Router) {
			r.Use(AuthMiddleware(cfg.JWTSecret))

			r.Get("/me", authH.Me)

			r.Get("/sensors", sensorH.List)
			r.With(RequireAdmin).Post("/sensors", sensorH.Create)
			r.With(RequireAdmin).Patch("/sensors/{id}", sensorH.Update)
		r.With(RequireAdmin).Delete("/sensors/{id}", sensorH.Delete)
			r.Get("/sensors/{id}/telemetry", sensorH.Telemetry)

			r.Get("/rules", ruleH.List)
			r.With(RequireAdmin).Post("/rules", ruleH.Create)
			r.With(RequireAdmin).Patch("/rules/{id}", ruleH.Patch)
			r.With(RequireAdmin).Delete("/rules/{id}", ruleH.Delete)

		r.Get("/alerts", alertH.List)
		r.With(RequireAdmin).Patch("/alerts/{id}/ack", alertH.Ack)

		r.Get("/stats", statsH.Overview)
		})
	})

	return r
}
