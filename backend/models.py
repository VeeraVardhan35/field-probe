SCHEMA_SQL = """
CREATE EXTENSION IF NOT EXISTS postgis;

CREATE TABLE IF NOT EXISTS sensor_data (
    id SERIAL PRIMARY KEY,
    timestamp TIMESTAMPTZ DEFAULT NOW(),
    x INT,
    y INT,
    heading INT,
    moisture FLOAT,
    N FLOAT,
    P FLOAT,
    K FLOAT,
    pH FLOAT,
    uv FLOAT,
    latitude FLOAT,
    longitude FLOAT,
    crop_pred_wheat FLOAT,
    crop_pred_corn FLOAT,
    crop_pred_soybean FLOAT,
    geom GEOMETRY(Point, 4326)
);

CREATE INDEX IF NOT EXISTS idx_sensor_data_geom ON sensor_data USING GIST (geom);
CREATE INDEX IF NOT EXISTS idx_sensor_data_timestamp ON sensor_data (timestamp DESC);

CREATE TABLE IF NOT EXISTS layouts (
    id SERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    polygon GEOMETRY(Polygon, 4326) NOT NULL,
    drip_spacing FLOAT NOT NULL,
    cell_size FLOAT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_layouts_polygon ON layouts USING GIST (polygon);

CREATE TABLE IF NOT EXISTS drip_lines (
    id SERIAL PRIMARY KEY,
    layout_id INT REFERENCES layouts(id) ON DELETE CASCADE,
    geom GEOMETRY(LineString, 4326)
);

CREATE INDEX IF NOT EXISTS idx_drip_lines_geom ON drip_lines USING GIST (geom);
CREATE INDEX IF NOT EXISTS idx_drip_lines_layout_id ON drip_lines (layout_id);

CREATE TABLE IF NOT EXISTS selected_cell_state (
    id INT PRIMARY KEY DEFAULT 1,
    layout_id INT REFERENCES layouts(id) ON DELETE CASCADE,
    cell_id INT NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT selected_cell_state_singleton CHECK (id = 1)
);
"""
