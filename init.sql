CREATE EXTENSION IF NOT EXISTS postgis;

CREATE TABLE IF NOT EXISTS fields (
    id SERIAL PRIMARY KEY,
    name TEXT NOT NULL DEFAULT 'Field',
    crop TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    geom geometry(Polygon, 4326) NOT NULL
);

CREATE INDEX IF NOT EXISTS fields_geom_gix
ON fields
USING GIST (geom);
