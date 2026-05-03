import json
import math

import numpy as np
from shapely import affinity
from shapely.geometry import LineString, Polygon, box, mapping, shape
from shapely.ops import transform


EARTH_RADIUS_M = 6_371_008.8


def polygon_from_lat_lng(points):
    if not isinstance(points, list) or len(points) < 3:
        raise ValueError("polygon must contain at least three [lat, lng] points")

    lng_lat = []
    for point in points:
        if not isinstance(point, list) or len(point) != 2:
            raise ValueError("polygon points must be [lat, lng]")
        lat, lng = float(point[0]), float(point[1])
        lng_lat.append((lng, lat))

    if lng_lat[0] != lng_lat[-1]:
        lng_lat.append(lng_lat[0])

    polygon = Polygon(lng_lat)
    if not polygon.is_valid:
        polygon = polygon.buffer(0)
    if polygon.is_empty or not polygon.is_valid:
        raise ValueError("polygon is invalid")
    return polygon


def geojson_to_polygon(geojson_obj):
    polygon = shape(geojson_obj)
    if not isinstance(polygon, Polygon):
        raise ValueError("layout geometry is not a polygon")
    if not polygon.is_valid:
        polygon = polygon.buffer(0)
    return polygon


def to_geojson_text(geometry):
    return json.dumps(mapping(geometry))


def local_projectors(polygon):
    centroid = polygon.centroid
    origin_lng = centroid.x
    origin_lat = centroid.y
    origin_lat_rad = math.radians(origin_lat)

    def to_meters(lng, lat, z=None):
        x = math.radians(lng - origin_lng) * EARTH_RADIUS_M * math.cos(origin_lat_rad)
        y = math.radians(lat - origin_lat) * EARTH_RADIUS_M
        return (x, y) if z is None else (x, y, z)

    def to_degrees(x, y, z=None):
        lng = origin_lng + math.degrees(x / (EARTH_RADIUS_M * math.cos(origin_lat_rad)))
        lat = origin_lat + math.degrees(y / EARTH_RADIUS_M)
        return (lng, lat) if z is None else (lng, lat, z)

    return to_meters, to_degrees


def dominant_angle_degrees(metric_polygon):
    coords = list(metric_polygon.exterior.coords)
    longest = None
    longest_length = -1.0
    for start, end in zip(coords, coords[1:]):
        dx = end[0] - start[0]
        dy = end[1] - start[1]
        length = math.hypot(dx, dy)
        if length > longest_length:
            longest = (dx, dy)
            longest_length = length

    if not longest or longest_length <= 0:
        return 0.0
    return math.degrees(math.atan2(longest[1], longest[0]))


def compute_drip_lines_geojson(polygon, spacing_m):
    spacing_m = float(spacing_m)
    if spacing_m <= 0:
        raise ValueError("drip_spacing must be greater than zero")

    to_meters, to_degrees = local_projectors(polygon)
    metric_polygon = transform(to_meters, polygon)
    angle = dominant_angle_degrees(metric_polygon)
    rotated_polygon = affinity.rotate(metric_polygon, -angle, origin="centroid")
    minx, miny, maxx, maxy = rotated_polygon.bounds
    span = max(maxx - minx, maxy - miny) + spacing_m * 4

    lines = []
    y_values = np.arange(miny + spacing_m / 2, maxy, spacing_m)
    if y_values.size == 0:
        y_values = np.array([(miny + maxy) / 2])
    for y in y_values:
        base_line = LineString([(minx - span, y), (maxx + span, y)])
        clipped = base_line.intersection(rotated_polygon)
        if clipped.is_empty:
            continue
        rotated_back = affinity.rotate(clipped, angle, origin=metric_polygon.centroid)
        geographic = transform(to_degrees, rotated_back)
        if geographic.geom_type == "LineString":
            lines.append(geographic)
        elif geographic.geom_type == "MultiLineString":
            lines.extend([geom for geom in geographic.geoms if not geom.is_empty])

    return lines


def generate_grid_cells(polygon, cell_size_m):
    cell_size_m = float(cell_size_m)
    if cell_size_m <= 0:
        raise ValueError("cell_size must be greater than zero")

    to_meters, to_degrees = local_projectors(polygon)
    metric_polygon = transform(to_meters, polygon)
    minx, miny, maxx, maxy = metric_polygon.bounds
    cells = []
    cell_index = 1

    x_values = np.arange(minx, maxx, cell_size_m)
    y_values = np.arange(miny, maxy, cell_size_m)
    for x in x_values:
        for y in y_values:
            metric_cell = box(x, y, x + cell_size_m, y + cell_size_m)
            if not metric_polygon.contains(metric_cell.centroid):
                continue
            clipped = metric_cell.intersection(metric_polygon)
            if clipped.is_empty:
                continue
            geographic_cell = transform(to_degrees, clipped)
            target_point = geographic_cell.representative_point()
            cells.append(
                {
                    "id": cell_index,
                    "polygon": geographic_cell,
                    "centroid": [target_point.y, target_point.x],
                }
            )
            cell_index += 1

    return cells
