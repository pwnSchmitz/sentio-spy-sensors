package api

import (
	"errors"
	"time"
)

const tokenTTL = 24 * time.Hour

var (
	errUnexpectedSigningMethod = errors.New("unexpected signing method")
	errInvalidToken            = errors.New("invalid token")
)

// nowFunc is indirected for tests.
var nowFunc = time.Now
