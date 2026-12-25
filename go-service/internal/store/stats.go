package store

import (
	"context"
	"time"
)

// MetricStat — сводка по одной метрике за последние 24 часа.
type MetricStat struct {
	Metric string   `json:"metric"`
	Avg    *float64 `json:"avg"`
	Min    *float64 `json:"min"`
	Max    *float64 `json:"max"`
	Count  int      `json:"count"`
}

// HourCount — число событий в часовом интервале.
type HourCount struct {
	Hour  time.Time `json:"hour"`
	Count int       `json:"count"`
}

// TopRule — правило с наибольшим числом срабатываний за 24 часа.
type TopRule struct {
	RuleID     int64  `json:"rule_id"`
	DeviceName string `json:"device_name"`
	Metric     string `json:"metric"`
	Count      int    `json:"count"`
}

// Overview — агрегаты для дашборда.
type Overview struct {
	DevicesTotal     int          `json:"devices_total"`
	DevicesOnline    int          `json:"devices_online"`
	Metrics          []MetricStat `json:"metrics"`
	AlertsActive     int          `json:"alerts_active"`
	AlertsPerHour    []HourCount  `json:"alerts_per_hour"`
	TelemetryPerHour []HourCount  `json:"telemetry_per_hour"`
	TopRules         []TopRule    `json:"top_rules"`
}

// Overview собирает статистику по устройствам ownerID за последние 24 часа.
func (s *Store) Overview(ctx context.Context, ownerID int64) (Overview, error) {
	var ov Overview

	err := s.Pool.QueryRow(ctx, `
		SELECT count(*),
		       count(*) FILTER (WHERE COALESCE(t.last_seen > now() - interval '60 seconds', false))
		FROM devices d
		LEFT JOIN LATERAL (
		    SELECT max(x.ts) AS last_seen
		    FROM (
		        SELECT DISTINCT ON (metric) metric, ts
		        FROM telemetry
		        WHERE device_id = d.id
		        ORDER BY metric, ts DESC
		    ) x
		) t ON true
		WHERE d.owner_id = $1`, ownerID).Scan(&ov.DevicesTotal, &ov.DevicesOnline)
	if err != nil {
		return ov, err
	}

	metricRows, err := s.Pool.Query(ctx, `
		SELECT m.metric, avg(m.value)::float8, min(m.value)::float8, max(m.value)::float8, count(*)
		FROM (
		    SELECT DISTINCT ON (t.device_id, t.metric) t.device_id, t.metric, t.value
		    FROM telemetry t
		    JOIN devices d ON d.id = t.device_id
		    WHERE d.owner_id = $1 AND t.ts > now() - interval '24 hours'
		    ORDER BY t.device_id, t.metric, t.ts DESC
		) m
		GROUP BY m.metric
		ORDER BY m.metric`, ownerID)
	if err != nil {
		return ov, err
	}
	ov.Metrics = make([]MetricStat, 0, 3)
	for metricRows.Next() {
		var (
			ms       MetricStat
			avg, min *float64
		)
		if err := metricRows.Scan(&ms.Metric, &avg, &min, &ms.Max, &ms.Count); err != nil {
			metricRows.Close()
			return ov, err
		}
		ms.Avg, ms.Min = avg, min
		ov.Metrics = append(ov.Metrics, ms)
	}
	metricRows.Close()
	if err := metricRows.Err(); err != nil {
		return ov, err
	}

	if err := s.Pool.QueryRow(ctx, `
		SELECT count(*) FROM alerts a JOIN devices d ON d.id = a.device_id
		WHERE d.owner_id = $1 AND NOT a.acknowledged`, ownerID).Scan(&ov.AlertsActive); err != nil {
		return ov, err
	}

	ov.AlertsPerHour, err = s.hourCounts(ctx, `
		SELECT date_trunc('hour', a.triggered_at) AS h, count(*)
		FROM alerts a JOIN devices d ON d.id = a.device_id
		WHERE d.owner_id = $1 AND a.triggered_at > now() - interval '24 hours'
		GROUP BY 1 ORDER BY 1`, ownerID)
	if err != nil {
		return ov, err
	}
	ov.TelemetryPerHour, err = s.hourCounts(ctx, `
		SELECT date_trunc('hour', t.ts) AS h, count(*)
		FROM telemetry t JOIN devices d ON d.id = t.device_id
		WHERE d.owner_id = $1 AND t.ts > now() - interval '24 hours'
		GROUP BY 1 ORDER BY 1`, ownerID)
	if err != nil {
		return ov, err
	}

	topRows, err := s.Pool.Query(ctx, `
		SELECT r.id, d.name, r.metric, count(a.id)
		FROM alert_rules r
		JOIN devices d ON d.id = r.device_id
		LEFT JOIN alerts a ON a.rule_id = r.id AND a.triggered_at > now() - interval '24 hours'
		WHERE d.owner_id = $1
		GROUP BY r.id, d.name, r.metric
		ORDER BY count(a.id) DESC, r.id
		LIMIT 5`, ownerID)
	if err != nil {
		return ov, err
	}
	ov.TopRules = make([]TopRule, 0, 5)
	for topRows.Next() {
		var t TopRule
		if err := topRows.Scan(&t.RuleID, &t.DeviceName, &t.Metric, &t.Count); err != nil {
			topRows.Close()
			return ov, err
		}
		ov.TopRules = append(ov.TopRules, t)
	}
	topRows.Close()
	return ov, topRows.Err()
}

func (s *Store) hourCounts(ctx context.Context, query string, ownerID int64) ([]HourCount, error) {
	rows, err := s.Pool.Query(ctx, query, ownerID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]HourCount, 0, 24)
	for rows.Next() {
		var hc HourCount
		if err := rows.Scan(&hc.Hour, &hc.Count); err != nil {
			return nil, err
		}
		out = append(out, hc)
	}
	return out, rows.Err()
}
