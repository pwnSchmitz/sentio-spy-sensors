package config

import (
	"os"
	"strings"
)

// Config holds all runtime configuration, loaded from environment variables.
type Config struct {
	Port        string
	PGConn      string
	JWTSecret   string
	Migrations  string
	CORSOrigins []string
}

// Load reads configuration from the environment, applying sane defaults for
// local docker-compose runs.
func Load() Config {
	return Config{
		Port:        getEnv("PORT", "8080"),
		PGConn:      getEnv("PG_CONN", "postgres://postgres:postgres@postgres:5432/iot?sslmode=disable"),
		JWTSecret:   getEnv("JWT_SECRET", "dev-secret-change-me"),
		Migrations:  getEnv("MIGRATIONS_DIR", "/app/db/migrations"),
		CORSOrigins: splitCSV(getEnv("CORS_ALLOWED_ORIGINS", "http://localhost:3000")),
	}
}

func getEnv(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}

func splitCSV(s string) []string {
	parts := strings.Split(s, ",")
	out := make([]string, 0, len(parts))
	for _, p := range parts {
		if p = strings.TrimSpace(p); p != "" {
			out = append(out, p)
		}
	}
	return out
}
