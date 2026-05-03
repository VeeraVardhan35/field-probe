from flask import Flask, jsonify, request
from flask_cors import CORS
from werkzeug.exceptions import HTTPException

from config import Config
from utils.db import (
    delete_all_sensor_readings,
    delete_layout,
    get_drip_lines_feature_collection,
    get_layout,
    init_schema,
    insert_layout,
    insert_sensor_reading,
    insert_sensor_readings,
    latest_readings_for_layout,
    latest_sensor_for_cell,
    latest_sensors_for_cells,
    list_layouts,
    replace_drip_lines,
)
from utils.spatial import (
    compute_drip_lines_geojson,
    generate_grid_cells,
    geojson_to_polygon,
    polygon_from_lat_lng,
    to_geojson_text,
)
from utils import recommendations


recommendations.load_models()


def create_app():
    app = Flask(__name__)
    app.config.from_object(Config)
    CORS(
        app,
        resources={
            r"/api/*": {
                "origins": Config.cors_origins(),
                "methods": ["GET", "POST", "DELETE", "OPTIONS"],
                "allow_headers": ["Content-Type", "Authorization"],
            },
            r"/recommend": {
                "origins": Config.cors_origins(),
                "methods": ["GET", "OPTIONS"],
                "allow_headers": ["Content-Type", "Authorization"],
            }
        },
    )

    @app.after_request
    def add_cors_headers(response):
        origin = request.headers.get("Origin")
        allowed = Config.cors_origins()
        if allowed == "*":
            response.headers["Access-Control-Allow-Origin"] = origin or "*"
        elif origin in allowed:
            response.headers["Access-Control-Allow-Origin"] = origin
        response.headers["Vary"] = "Origin"
        response.headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization"
        response.headers["Access-Control-Allow-Methods"] = "GET, POST, DELETE, OPTIONS"
        return response

    @app.get("/api/health")
    def health():
        return jsonify({"status": "ok"})

    @app.post("/api/init-db")
    def initialize_database():
        init_schema()
        return jsonify({"status": "schema ready"})

    @app.post("/api/recieve")
    def receive_sensor_data():
        try:
            payload = request.get_json(force=True)
            inserted = insert_sensor_reading(payload)
            return jsonify({"status": "stored", "reading": inserted}), 201
        except ValueError as exc:
            return jsonify({"error": str(exc)}), 400

    @app.post("/api/receive")
    def receive_sensor_data_alias():
        return receive_sensor_data()

    @app.post("/api/send")
    def receive_sensor_data_from_robot():
        return receive_sensor_data()

    @app.delete("/api/readings")
    def clear_sensor_readings():
        deleted_count = delete_all_sensor_readings()
        return jsonify({"status": "deleted", "deleted": deleted_count})

    @app.get("/recommend")
    def smart_recommendation():
        try:
            values = {feature: float(request.args[feature]) for feature in recommendations.FEATURE_COLUMNS}
            for feature in recommendations.OPTIONAL_FEATURE_COLUMNS:
                if feature in request.args:
                    values[feature] = float(request.args[feature])
        except KeyError as exc:
            return jsonify({"error": f"Missing query parameter: {exc.args[0]}"}), 400
        except ValueError:
            return jsonify({"error": "Recommendation inputs must be numeric"}), 400

        result = recommendations.recommend(values)
        if result is None:
            response = {"error": "Models not available"}
            if recommendations.model_load_error:
                response["details"] = recommendations.model_load_error
            return jsonify(response), 503

        return jsonify(result)

    @app.post("/api/layouts")
    def create_layout():
        try:
            payload = request.get_json(force=True)
            name = (payload.get("name") or "Untitled field").strip()
            polygon = polygon_from_lat_lng(payload.get("polygon"))
            drip_spacing = float(payload.get("drip_spacing", 1))
            cell_size = float(payload.get("cell_size", 1))
            drip_lines = compute_drip_lines_geojson(polygon, drip_spacing)
            layout = insert_layout(name, polygon, drip_spacing, cell_size, drip_lines)
            return jsonify(layout), 201
        except (TypeError, ValueError) as exc:
            return jsonify({"error": str(exc)}), 400

    @app.get("/api/layouts")
    def layouts():
        return jsonify(list_layouts())

    @app.delete("/api/layouts/<int:layout_id>")
    def remove_layout(layout_id):
        deleted = delete_layout(layout_id)
        if not deleted:
            return jsonify({"error": "layout not found"}), 404
        return jsonify({"status": "deleted", "id": deleted["id"]})

    @app.get("/api/layouts/<int:layout_id>/drip_lines")
    def layout_drip_lines(layout_id):
        layout = get_layout(layout_id)
        if not layout:
            return jsonify({"error": "layout not found"}), 404

        feature_collection = get_drip_lines_feature_collection(layout_id)
        if not feature_collection["features"]:
            polygon = geojson_to_polygon(layout["polygon"])
            drip_lines = compute_drip_lines_geojson(polygon, layout["drip_spacing"])
            replace_drip_lines(layout_id, drip_lines)
            feature_collection = get_drip_lines_feature_collection(layout_id)

        return jsonify(feature_collection)

    @app.get("/api/layouts/<int:layout_id>/latest_readings")
    def layout_latest_readings(layout_id):
        if not get_layout(layout_id):
            return jsonify({"error": "layout not found"}), 404
        return jsonify(latest_readings_for_layout(layout_id))

    @app.get("/api/layouts/<int:layout_id>/recommendations")
    def layout_recommendations(layout_id):
        if not get_layout(layout_id):
            return jsonify({"error": "layout not found"}), 404

        readings = latest_readings_for_layout(layout_id)
        if not readings:
            return jsonify({"crops": [], "fertilisers": [], "reading_count": 0})

        values = average_recommendation_values(readings)
        result = recommendations.recommend_ranked(values)
        if result is None:
            response = {"error": "Models not available"}
            if recommendations.model_load_error:
                response["details"] = recommendations.model_load_error
            return jsonify(response), 503

        result["averages"] = values
        result["reading_count"] = len(readings)
        return jsonify(result)

    @app.get("/api/layouts/<int:layout_id>/grid")
    def layout_grid(layout_id):
        layout = get_layout(layout_id)
        if not layout:
            return jsonify({"error": "layout not found"}), 404

        polygon = geojson_to_polygon(layout["polygon"])
        cells = generate_grid_cells(polygon, layout["cell_size"])
        readings_by_cell = latest_sensors_for_cells(cells)
        response_cells = []
        for cell in cells:
            reading = readings_by_cell.get(cell["id"])
            response_cells.append(
                {
                    "id": cell["id"],
                    "centroid": cell["centroid"],
                    "polygon": to_geojson_text(cell["polygon"]),
                    "moisture": reading["moisture"] if reading else None,
                    "reading": reading,
                }
            )

        return jsonify(
            {
                "layout_id": layout_id,
                "cell_size": layout["cell_size"],
                "cells": response_cells,
            }
        )

    @app.post("/api/layouts/<int:layout_id>/test_readings")
    def seed_layout_test_readings(layout_id):
        layout = get_layout(layout_id)
        if not layout:
            return jsonify({"error": "layout not found"}), 404

        payload = request.get_json(silent=True) or {}
        polygon = geojson_to_polygon(layout["polygon"])
        cells = generate_grid_cells(polygon, layout["cell_size"])
        if not cells:
            return jsonify({"error": "layout has no grid cells"}), 400

        requested_readings = payload.get("readings")
        readings_to_insert = []
        if isinstance(requested_readings, list) and requested_readings:
            cells_by_id = {cell["id"]: cell for cell in cells}
            for index, reading in enumerate(requested_readings):
                cell = cells_by_id.get(int(reading.get("cell_id", 0)))
                if not cell:
                    continue
                readings_to_insert.append(build_test_reading(cell, reading, index))
        else:
            limit = int(payload.get("count", min(len(cells), 80)))
            for index, cell in enumerate(cells[:limit]):
                readings_to_insert.append(build_test_reading(cell, {}, index))

        inserted = insert_sensor_readings(readings_to_insert)
        return jsonify({"status": "seeded", "inserted": len(inserted), "readings": inserted}), 201

    @app.errorhandler(RuntimeError)
    def runtime_error(exc):
        return jsonify({"error": str(exc)}), 500

    @app.errorhandler(Exception)
    def unexpected_error(exc):
        if isinstance(exc, HTTPException):
            return jsonify({"error": exc.description}), exc.code
        return jsonify({"error": str(exc)}), 500

    return app


def build_test_reading(cell, overrides, index):
    lat, lng = cell["centroid"]
    moisture = float(overrides.get("moisture", 12 + (index * 11) % 88))
    return {
        "x": int(overrides.get("x", cell["id"])),
        "y": int(overrides.get("y", index)),
        "heading": int(overrides.get("heading", 0)),
        "moisture": moisture,
        "N": float(overrides.get("N", 35 + (index * 7) % 85)),
        "P": float(overrides.get("P", 18 + (index * 5) % 55)),
        "K": float(overrides.get("K", 45 + (index * 9) % 120)),
        "pH": float(overrides.get("pH", 5.5 + ((index % 18) / 10))),
        "uv": float(overrides.get("uv", 2.0 + (index % 8) * 0.7)),
        "latitude": float(overrides.get("latitude", lat)),
        "longitude": float(overrides.get("longitude", lng)),
        "crop_pred_wheat": float(overrides.get("crop_pred_wheat", 0.2)),
        "crop_pred_corn": float(overrides.get("crop_pred_corn", 0.6)),
        "crop_pred_soybean": float(overrides.get("crop_pred_soybean", 0.2)),
    }


def average_recommendation_values(readings):
    values = {}
    for feature in recommendations.FEATURE_COLUMNS:
        numbers = [
            float(reading[feature])
            for reading in readings
            if reading.get(feature) is not None
        ]
        if not numbers:
            raise ValueError(f"No values available for {feature}")
        values[feature] = sum(numbers) / len(numbers)
    return values


app = create_app()


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000, debug=True)
