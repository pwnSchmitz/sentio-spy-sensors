// Package alerts implements the background rule checker: every few seconds it
// compares the latest telemetry value against each enabled rule and records an
// alert when a rule fires (at most once per rule per cooldown window).
package alerts

import (
	"context"
	"errors"
	"log"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	checkInterval = 5 * time.Second
	queryTimeout  = 3 * time.Second
	alertCooldown = 60 * time.Second
)

type rule struct {
	ID        int64
	DeviceID  int64
	Metric    string
	Condition string
	Threshold float64
}

// Run starts the periodic checker until ctx is cancelled.
func Run(ctx context.Context, pool *pgxpool.Pool) {
	ticker := time.NewTicker(checkInterval)
	defer ticker.Stop()
	log.Println("alert checker started (interval 5s)")
	for {
		select {
		case <-ctx.Done():
			log.Println("alert checker stopped")
			return
		case <-ticker.C:
			check(ctx, pool)
		}
	}
}

func check(ctx context.Context, pool *pgxpool.Pool) {
	cctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()

	rules, err := enabledRules(cctx, pool)
	if err != nil {
		log.Printf("alert checker: load rules: %v", err)
		return
	}
	for _, r := range rules {
		value, found, err := lastValue(cctx, pool, r.DeviceID, r.Metric)
		if err != nil {
			log.Printf("alert checker: last value rule=%d: %v", r.ID, err)
			continue
		}
		if !found || !evaluate(r.Condition, value, r.Threshold) {
			continue
		}
		recent, err := hasRecentAlert(cctx, pool, r.ID)
		if err != nil {
			log.Printf("alert checker: cooldown check rule=%d: %v", r.ID, err)
			continue
		}
		if recent {
			continue
		}
		if _, err := pool.Exec(cctx,
			"INSERT INTO alerts (rule_id, device_id, metric, value) VALUES ($1, $2, $3, $4)",
			r.ID, r.DeviceID, r.Metric, value); err != nil {
			log.Printf("alert checker: insert alert rule=%d: %v", r.ID, err)
			continue
		}
		log.Printf("alert created: rule_id=%d device_id=%d metric=%s value=%.2f",
			r.ID, r.DeviceID, r.Metric, value)
	}
}

func enabledRules(ctx context.Context, pool *pgxpool.Pool) ([]rule, error) {
	rows, err := pool.Query(ctx,
		"SELECT id, device_id, metric, condition, threshold FROM alert_rules WHERE enabled")
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	rules := make([]rule, 0)
	for rows.Next() {
		var r rule
		if err := rows.Scan(&r.ID, &r.DeviceID, &r.Metric, &r.Condition, &r.Threshold); err != nil {
			return nil, err
		}
		rules = append(rules, r)
	}
	return rules, rows.Err()
}

func lastValue(ctx context.Context, pool *pgxpool.Pool, deviceID int64, metric string) (float64, bool, error) {
	var value float64
	err := pool.QueryRow(ctx, `
		SELECT value FROM telemetry
		WHERE device_id = $1 AND metric = $2
		ORDER BY ts DESC LIMIT 1`, deviceID, metric).Scan(&value)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, false, nil
	}
	if err != nil {
		return 0, false, err
	}
	return value, true, nil
}

func hasRecentAlert(ctx context.Context, pool *pgxpool.Pool, ruleID int64) (bool, error) {
	var exists bool
	err := pool.QueryRow(ctx, `
		SELECT EXISTS (
		    SELECT 1 FROM alerts
		    WHERE rule_id = $1 AND triggered_at > now() - interval '60 seconds'
		)`, ruleID).Scan(&exists)
	return exists, err
}

func evaluate(condition string, value, threshold float64) bool {
	switch condition {
	case "gt":
		return value > threshold
	case "lt":
		return value < threshold
	case "eq":
		return value == threshold
	default:
		return false
	}
}
