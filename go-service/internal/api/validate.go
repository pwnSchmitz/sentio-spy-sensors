package api

import (
	"strconv"
	"time"
)

var validMetrics = map[string]struct{}{
	"temperature": {},
	"humidity":    {},
	"pressure":    {},
}

var validConditions = map[string]struct{}{
	"gt": {},
	"lt": {},
	"eq": {},
}

// ValidMetric reports whether m is a supported metric name.
func ValidMetric(m string) bool {
	_, ok := validMetrics[m]
	return ok
}

// ValidCondition reports whether c is a supported comparison operator.
func ValidCondition(c string) bool {
	_, ok := validConditions[c]
	return ok
}

// ParseInt64 parses a positive path parameter.
func ParseInt64(s string) (int64, error) {
	return strconv.ParseInt(s, 10, 64)
}

// ParseTime parses an RFC3339 timestamp.
func ParseTime(s string) (time.Time, error) {
	return time.Parse(time.RFC3339, s)
}
