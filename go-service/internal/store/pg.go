package store

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

// Store wraps the pgx connection pool.
type Store struct {
	Pool *pgxpool.Pool
}

// New creates a pool and verifies connectivity.
func New(ctx context.Context, connString string) (*Store, error) {
	cfg, err := pgxpool.ParseConfig(connString)
	if err != nil {
		return nil, err
	}
	cfg.MaxConns = 10
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		return nil, err
	}
	if err := pool.Ping(ctx); err != nil {
		pool.Close()
		return nil, err
	}
	return &Store{Pool: pool}, nil
}

// Close releases the pool.
func (s *Store) Close() {
	if s != nil && s.Pool != nil {
		s.Pool.Close()
	}
}

// User is an application user.
type User struct {
	ID           int64     `json:"id"`
	Email        string    `json:"email"`
	PasswordHash string    `json:"-"`
	Role         string    `json:"role"`
	CreatedAt    time.Time `json:"created_at"`
}

// Device is a registered sensor with its latest known state.
type Device struct {
	ID         int64              `json:"id"`
	DeviceKey  string             `json:"device_key"`
	Name       string             `json:"name"`
	Location   string             `json:"location"`
	Metadata   map[string]any     `json:"metadata"`
	OwnerID    int64              `json:"owner_id"`
	Enabled    bool               `json:"enabled"`
	CreatedAt  time.Time          `json:"created_at"`
	LastValues map[string]float64 `json:"last_values"`
	LastSeen   *time.Time         `json:"last_seen"`
	Online     bool               `json:"online"`
}

// TelemetryPoint is a single time-series sample.
type TelemetryPoint struct {
	TS    time.Time `json:"ts"`
	Value float64   `json:"value"`
}

// Rule is an alert rule attached to a device metric.
type Rule struct {
	ID         int64     `json:"id"`
	DeviceID   int64     `json:"device_id"`
	DeviceKey  string    `json:"device_key"`
	DeviceName string    `json:"device_name"`
	Metric     string    `json:"metric"`
	Condition  string    `json:"condition"`
	Threshold  float64   `json:"threshold"`
	Enabled    bool      `json:"enabled"`
	CreatedBy  *int64    `json:"created_by"`
	CreatedAt  time.Time `json:"created_at"`
}

// Alert is a fired alert rule instance.
type Alert struct {
	ID           int64     `json:"id"`
	RuleID       int64     `json:"rule_id"`
	DeviceID     int64     `json:"device_id"`
	DeviceKey    string    `json:"device_key"`
	DeviceName   string    `json:"device_name"`
	Metric       string    `json:"metric"`
	Value        float64   `json:"value"`
	TriggeredAt  time.Time `json:"triggered_at"`
	Acknowledged bool      `json:"acknowledged"`
}
