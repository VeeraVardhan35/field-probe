from contextlib import contextmanager

import psycopg2
import psycopg2.extras

from config import Config
from models import SCHEMA_SQL
from utils.spatial import to_geojson_text


_schema_ready = False


@contextmanager
def get_conn():
    Config.validate()
    conn = psycopg2.connect(Config.DATABASE_URL, sslmode="require")
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_schema():
    global _schema_ready
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(SCHEMA_SQL)
    _schema_ready = True


def ensure_schema():
    if not _schema_ready:
        init_schema()


def dict_cursor(conn):
    return conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor)


def row_to_dict(row):
    return dict(row) if row else None


def sensor_row_to_payload(row):
    if not row:
        return None
    data = row_to_dict(row)
    return {
        "id": data.get("id"),
        "timestamp": data.get("timestamp"),
        "x": data.get("x"),
        "y": data.get("y"),
        "heading": data.get("heading"),
        "moisture": data.get("moisture"),
        "N": data.get("n"),
        "P": data.get("p"),
        "K": data.get("k"),
        "pH": data.get("ph"),
        "uv": data.get("uv"),
        "latitude": data.get("latitude"),
        "longitude": data.get("longitude"),
        "crop_prediction": {
            "Wheat": data.get("crop_pred_wheat"),
            "Corn": data.get("crop_pred_corn"),
            "Soybean": data.get("crop_pred_soybean"),
        },
    }


def insert_sensor_reading(payload):
    ensure_schema()
    payload = normalize_sensor_payload(payload)
    fields = [
        "x",
        "y",
        "heading",
        "moisture",
        "N",
        "P",
        "K",
        "pH",
        "uv",
        "latitude",
        "longitude",
        "crop_pred_wheat",
        "crop_pred_corn",
        "crop_pred_soybean",
    ]
    values = {field: payload.get(field) for field in fields}
    if values["latitude"] is None or values["longitude"] is None:
        raise ValueError("latitude and longitude are required")

    with get_conn() as conn:
        with dict_cursor(conn) as cur:
            cur.execute(
                """
                INSERT INTO sensor_data (
                    x, y, heading, moisture, N, P, K, pH, uv, latitude, longitude,
                    crop_pred_wheat, crop_pred_corn, crop_pred_soybean, geom
                )
                VALUES (
                    %(x)s, %(y)s, %(heading)s, %(moisture)s, %(N)s, %(P)s, %(K)s,
                    %(pH)s, %(uv)s, %(latitude)s, %(longitude)s, %(crop_pred_wheat)s,
                    %(crop_pred_corn)s, %(crop_pred_soybean)s,
                    ST_SetSRID(ST_MakePoint(%(longitude)s, %(latitude)s), 4326)
                )
                RETURNING id, timestamp
                """,
                values,
            )
            return row_to_dict(cur.fetchone())


def normalize_sensor_payload(payload):
    normalized = dict(payload)
    crop_prediction = normalized.get("crop_prediction")
    if isinstance(crop_prediction, dict):
        normalized["crop_pred_wheat"] = crop_prediction.get("Wheat", crop_prediction.get("wheat"))
        normalized["crop_pred_corn"] = crop_prediction.get("Corn", crop_prediction.get("corn"))
        normalized["crop_pred_soybean"] = crop_prediction.get("Soybean", crop_prediction.get("soybean"))
    return normalized


def insert_sensor_readings(payloads):
    ensure_schema()
    if not payloads:
        return []

    fields = [
        "x",
        "y",
        "heading",
        "moisture",
        "N",
        "P",
        "K",
        "pH",
        "uv",
        "latitude",
        "longitude",
        "crop_pred_wheat",
        "crop_pred_corn",
        "crop_pred_soybean",
    ]
    values = []
    for payload in payloads:
        if payload.get("latitude") is None or payload.get("longitude") is None:
            raise ValueError("latitude and longitude are required")
        row = tuple(payload.get(field) for field in fields)
        values.append(row + (payload.get("longitude"), payload.get("latitude")))

    with get_conn() as conn:
        with dict_cursor(conn) as cur:
            psycopg2.extras.execute_values(
                cur,
                """
                INSERT INTO sensor_data (
                    x, y, heading, moisture, N, P, K, pH, uv, latitude, longitude,
                    crop_pred_wheat, crop_pred_corn, crop_pred_soybean, geom
                )
                VALUES %s
                RETURNING id, timestamp
                """,
                values,
                template="""
                (
                    %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s,
                    ST_SetSRID(ST_MakePoint(%s, %s), 4326)
                )
                """,
            )
            return [row_to_dict(row) for row in cur.fetchall()]


def insert_layout(name, polygon, drip_spacing, cell_size, drip_lines):
    ensure_schema()
    polygon_geojson = to_geojson_text(polygon)
    with get_conn() as conn:
        with dict_cursor(conn) as cur:
            cur.execute(
                """
                INSERT INTO layouts (name, polygon, drip_spacing, cell_size)
                VALUES (%s, ST_SetSRID(ST_GeomFromGeoJSON(%s), 4326), %s, %s)
                RETURNING id, name, drip_spacing, cell_size, created_at,
                          ST_AsGeoJSON(polygon)::json AS polygon
                """,
                (name, polygon_geojson, drip_spacing, cell_size),
            )
            layout = row_to_dict(cur.fetchone())

            for line in drip_lines:
                cur.execute(
                    """
                    INSERT INTO drip_lines (layout_id, geom)
                    VALUES (%s, ST_SetSRID(ST_GeomFromGeoJSON(%s), 4326))
                    """,
                    (layout["id"], to_geojson_text(line)),
                )

            return layout


def replace_drip_lines(layout_id, drip_lines):
    ensure_schema()
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("DELETE FROM drip_lines WHERE layout_id = %s", (layout_id,))
            for line in drip_lines:
                cur.execute(
                    """
                    INSERT INTO drip_lines (layout_id, geom)
                    VALUES (%s, ST_SetSRID(ST_GeomFromGeoJSON(%s), 4326))
                    """,
                    (layout_id, to_geojson_text(line)),
                )


def list_layouts():
    ensure_schema()
    with get_conn() as conn:
        with dict_cursor(conn) as cur:
            cur.execute(
                """
                SELECT id, name, drip_spacing, cell_size, created_at,
                       ST_AsGeoJSON(polygon)::json AS polygon
                FROM layouts
                ORDER BY created_at DESC
                """
            )
            return [row_to_dict(row) for row in cur.fetchall()]


def get_layout(layout_id):
    ensure_schema()
    with get_conn() as conn:
        with dict_cursor(conn) as cur:
            cur.execute(
                """
                SELECT id, name, drip_spacing, cell_size, created_at,
                       ST_AsGeoJSON(polygon)::json AS polygon
                FROM layouts
                WHERE id = %s
                """,
                (layout_id,),
            )
            return row_to_dict(cur.fetchone())


def delete_layout(layout_id):
    ensure_schema()
    with get_conn() as conn:
        with dict_cursor(conn) as cur:
            cur.execute(
                """
                DELETE FROM layouts
                WHERE id = %s
                RETURNING id
                """,
                (layout_id,),
            )
            return row_to_dict(cur.fetchone())


def delete_all_sensor_readings():
    ensure_schema()
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("DELETE FROM sensor_data")
            return cur.rowcount


def get_drip_lines_feature_collection(layout_id):
    ensure_schema()
    with get_conn() as conn:
        with dict_cursor(conn) as cur:
            cur.execute(
                """
                SELECT id, ST_AsGeoJSON(geom)::json AS geometry
                FROM drip_lines
                WHERE layout_id = %s
                ORDER BY id ASC
                """,
                (layout_id,),
            )
            features = [
                {
                    "type": "Feature",
                    "properties": {"id": row["id"]},
                    "geometry": row["geometry"],
                }
                for row in cur.fetchall()
            ]
            return {"type": "FeatureCollection", "features": features}


def latest_sensor_for_cell(cell_polygon):
    ensure_schema()
    with get_conn() as conn:
        with dict_cursor(conn) as cur:
            cur.execute(
                """
                SELECT id, timestamp, x, y, heading, moisture, N, P, K, pH, uv,
                       crop_pred_wheat, crop_pred_corn, crop_pred_soybean,
                       latitude, longitude
                FROM sensor_data
                WHERE geom IS NOT NULL
                  AND ST_Within(geom, ST_SetSRID(ST_GeomFromGeoJSON(%s), 4326))
                ORDER BY timestamp DESC
                LIMIT 1
                """,
                (to_geojson_text(cell_polygon),),
            )
            return sensor_row_to_payload(cur.fetchone())


def latest_sensors_for_cells(cells):
    ensure_schema()
    if not cells:
        return {}

    values = [(cell["id"], to_geojson_text(cell["polygon"])) for cell in cells]
    with get_conn() as conn:
        with dict_cursor(conn) as cur:
            psycopg2.extras.execute_values(
                cur,
                """
                WITH cells(cell_id, cell_geojson) AS (
                    VALUES %s
                ),
                ranked AS (
                    SELECT
                        cells.cell_id,
                        s.id,
                        s.timestamp,
                        s.x,
                        s.y,
                        s.heading,
                        s.moisture,
                        s.N,
                        s.P,
                        s.K,
                        s.pH,
                        s.uv,
                        s.crop_pred_wheat,
                        s.crop_pred_corn,
                        s.crop_pred_soybean,
                        s.latitude,
                        s.longitude,
                        ROW_NUMBER() OVER (
                            PARTITION BY cells.cell_id
                            ORDER BY s.timestamp DESC
                        ) AS row_number
                    FROM cells
                    LEFT JOIN sensor_data s
                      ON s.geom IS NOT NULL
                     AND ST_Within(
                        s.geom,
                        ST_SetSRID(ST_GeomFromGeoJSON(cells.cell_geojson), 4326)
                     )
                )
                SELECT *
                FROM ranked
                WHERE row_number = 1 AND id IS NOT NULL
                """,
                values,
                template="(%s, %s)",
            )
            readings = {}
            for row in cur.fetchall():
                reading = sensor_row_to_payload(row)
                row_data = row_to_dict(row)
                cell_id = row_data["cell_id"]
                readings[cell_id] = reading
            return readings


def latest_readings_for_layout(layout_id, limit=20):
    ensure_schema()
    with get_conn() as conn:
        with dict_cursor(conn) as cur:
            cur.execute(
                """
                SELECT s.id, s.timestamp, s.x, s.y, s.heading, s.moisture,
                       s.N, s.P, s.K, s.pH, s.uv, s.latitude, s.longitude,
                       s.crop_pred_wheat, s.crop_pred_corn, s.crop_pred_soybean
                FROM sensor_data s
                JOIN layouts l ON l.id = %s
                WHERE s.geom IS NOT NULL AND ST_Within(s.geom, l.polygon)
                ORDER BY s.timestamp DESC
                LIMIT %s
                """,
                (layout_id, limit),
            )
            return [sensor_row_to_payload(row) for row in cur.fetchall()]
