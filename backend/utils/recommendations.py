from pathlib import Path
import warnings


try:
    import joblib
    import pandas as pd
    from sklearn.exceptions import InconsistentVersionWarning
except ImportError:  # Models gracefully degrade if ML dependencies are absent.
    joblib = None
    pd = None
    InconsistentVersionWarning = None


MODEL_DIR = Path(__file__).resolve().parents[1]
FEATURE_COLUMNS = ["N", "P", "K", "pH", "moisture", "uv"]
OPTIONAL_FEATURE_COLUMNS = ["temperature", "humidity", "rainfall"]


crop_model = None
fertiliser_model = None
crop_label_encoder = None
fertiliser_label_encoder = None
crop_model_degenerate = False
fertiliser_model_degenerate = False
model_load_error = None


def load_models():
    global crop_label_encoder, crop_model, crop_model_degenerate, fertiliser_label_encoder, fertiliser_model
    global fertiliser_model_degenerate, model_load_error
    model_load_error = None
    crop_model_degenerate = False
    fertiliser_model_degenerate = False

    if joblib is None or pd is None:
        model_load_error = "joblib and pandas are required"
        return

    try:
        if InconsistentVersionWarning is not None:
            warnings.filterwarnings("ignore", category=InconsistentVersionWarning)

        crop_path = first_existing_path("Crop_recommendation.pkl", "crop_model.pkl")
        fertiliser_path = first_existing_path("fertilizer_reccomendation.pkl", "fertiliser_model.pkl")
        crop_encoder_path = first_existing_path("label_encoder_crop.pkl")
        fertiliser_encoder_path = first_existing_path("label_encoder_fertilizer.pkl")

        crop_model = joblib.load(crop_path) if crop_path else None
        fertiliser_model = joblib.load(fertiliser_path) if fertiliser_path else None
        crop_label_encoder = joblib.load(crop_encoder_path) if crop_encoder_path else None
        fertiliser_label_encoder = joblib.load(fertiliser_encoder_path) if fertiliser_encoder_path else None
        crop_model_degenerate = is_crop_model_degenerate() if crop_model is not None else False
        fertiliser_model_degenerate = is_fertiliser_model_degenerate() if fertiliser_model is not None else False
    except Exception as exc:
        crop_model = None
        fertiliser_model = None
        crop_label_encoder = None
        fertiliser_label_encoder = None
        crop_model_degenerate = False
        fertiliser_model_degenerate = False
        model_load_error = str(exc)


def recommend(values):
    if crop_model is None or pd is None:
        return None

    if crop_model_degenerate:
        crop = heuristic_crop(values)
    else:
        crop_features = build_crop_features(values)
        crop_prediction = crop_model.predict(crop_features)[0]
        crop = normalize_crop_prediction(crop_prediction)

    fertiliser = "Not available"
    if fertiliser_model is not None:
        if fertiliser_model_degenerate:
            fertiliser = heuristic_fertiliser(values)
        else:
            fertiliser_features = build_fertiliser_features(values, crop)
            fertiliser_prediction = fertiliser_model.predict(fertiliser_features)[0]
            fertiliser = normalize_fertiliser_prediction(fertiliser_prediction)

    return {"crop": crop, "fertiliser": fertiliser}


def recommend_ranked(values, limit=3):
    if crop_model is None or pd is None:
        return None

    crops = ranked_crops(values, limit)
    crop = crops[0]["name"] if crops else heuristic_crop(values)
    fertilisers = ranked_fertilisers(values, crop, limit)
    return {
        "crops": crops,
        "fertilisers": fertilisers,
        "crop": crop,
        "fertiliser": fertilisers[0]["name"] if fertilisers else "Not available",
    }


def first_existing_path(*filenames):
    for filename in filenames:
        path = MODEL_DIR / filename
        if path.exists():
            return path
    return None


def is_crop_model_degenerate():
    probes = [
        {"N": 90, "P": 42, "K": 43, "pH": 6.5, "moisture": 82, "uv": 1.3, "temperature": 20.8, "humidity": 82, "rainfall": 202},
        {"N": 10, "P": 125, "K": 200, "pH": 6.2, "moisture": 90, "uv": 1.4, "temperature": 21, "humidity": 90, "rainfall": 110},
        {"N": 80, "P": 40, "K": 40, "pH": 6.8, "moisture": 55, "uv": 5.5, "temperature": 30, "humidity": 55, "rainfall": 80},
        {"N": 25, "P": 70, "K": 20, "pH": 7.4, "moisture": 20, "uv": 7.5, "temperature": 34, "humidity": 35, "rainfall": 45},
    ]
    predictions = [crop_model.predict(build_crop_features(probe))[0] for probe in probes]
    return len(set(map(str, predictions))) == 1


def is_fertiliser_model_degenerate():
    probes = [
        ({"N": 90, "P": 42, "K": 43, "pH": 6.5, "moisture": 82, "uv": 1.3}, "Rice"),
        ({"N": 10, "P": 125, "K": 200, "pH": 6.2, "moisture": 90, "uv": 1.4}, "Grapes"),
        ({"N": 90, "P": 42, "K": 43, "pH": 6.8, "moisture": 55, "uv": 5.5}, "Maize"),
        ({"N": 25, "P": 70, "K": 20, "pH": 7.4, "moisture": 20, "uv": 7.5}, "Cotton"),
    ]
    predictions = [fertiliser_model.predict(build_fertiliser_features(values, crop))[0] for values, crop in probes]
    return len(set(map(str, predictions))) == 1


def ranked_crops(values, limit=3):
    if not crop_model_degenerate and hasattr(crop_model, "predict_proba"):
        features = build_crop_features(values)
        probabilities = crop_model.predict_proba(features)[0]
        classes = getattr(crop_model, "classes_", range(len(probabilities)))
        return rank_probabilities(classes, probabilities, normalize_crop_prediction, limit)

    return rank_heuristic(lambda probe: heuristic_crop(probe), values, limit)


def ranked_fertilisers(values, crop, limit=3):
    if fertiliser_model is None:
        return [{"name": "Not available", "percent": 100.0}]

    if not fertiliser_model_degenerate and hasattr(fertiliser_model, "predict_proba"):
        features = build_fertiliser_features(values, crop)
        probabilities = fertiliser_model.predict_proba(features)[0]
        classes = getattr(fertiliser_model, "classes_", range(len(probabilities)))
        return rank_probabilities(classes, probabilities, normalize_fertiliser_prediction, limit)

    return rank_heuristic(lambda probe: heuristic_fertiliser(probe), values, limit)


def rank_probabilities(classes, probabilities, normalizer, limit):
    ranked = sorted(zip(classes, probabilities), key=lambda item: float(item[1]), reverse=True)[:limit]
    return [
        {
            "name": normalizer(label),
            "percent": round(float(probability) * 100, 1),
        }
        for label, probability in ranked
    ]


def rank_heuristic(predictor, values, limit):
    probes = perturbed_values(values)
    counts = {}
    for probe in probes:
        label = predictor(probe)
        counts[label] = counts.get(label, 0) + 1

    total = max(1, len(probes))
    ranked = sorted(counts.items(), key=lambda item: item[1], reverse=True)[:limit]
    return [
        {
            "name": label,
            "percent": round((count / total) * 100, 1),
        }
        for label, count in ranked
    ]


def perturbed_values(values):
    probes = []
    for moisture_delta in (-12, 0, 12):
        for nutrient_delta in (-15, 0, 15):
            for ph_delta in (-0.4, 0, 0.4):
                probe = dict(values)
                probe["moisture"] = clamp(values["moisture"] + moisture_delta, 0, 100)
                probe["N"] = max(0, values["N"] + nutrient_delta)
                probe["P"] = max(0, values["P"] + nutrient_delta)
                probe["K"] = max(0, values["K"] + nutrient_delta)
                probe["pH"] = clamp(values["pH"] + ph_delta, 3.5, 9.5)
                probe["uv"] = max(0, values["uv"])
                probes.append(probe)
    return probes


def clamp(value, minimum, maximum):
    return max(minimum, min(maximum, value))


def build_crop_features(values):
    feature_names = list(getattr(crop_model, "feature_names_in_", []))
    if feature_names:
        row = {feature: crop_feature_value(feature, values) for feature in feature_names}
        return pd.DataFrame([row], columns=feature_names)

    return [[crop_feature_value(index, values) for index in range(getattr(crop_model, "n_features_in_", 6))]]


def crop_feature_value(feature, values):
    feature_key = str(feature).lower()
    if feature_key == "n" or feature == 0:
        return values["N"]
    if feature_key == "p" or feature == 1:
        return values["P"]
    if feature_key == "k" or feature == 2:
        return values["K"]
    if feature_key in {"ph", "pH".lower()} or feature == 5:
        return values["pH"]
    if feature_key in {"moisture", "humidity"} or feature == 4:
        return values.get("humidity", values["moisture"])
    if feature_key in {"uv", "temperature", "temp"} or feature == 3:
        return values.get("temperature", uv_to_temperature(values["uv"]))
    if feature_key == "rainfall" or feature == 6:
        return values.get("rainfall", moisture_to_rainfall(values["moisture"]))
    return 0.0


def build_fertiliser_features(values, crop):
    feature_names = list(getattr(fertiliser_model, "feature_names_in_", []))
    if feature_names:
        row = {feature: fertiliser_feature_value(feature, values, crop) for feature in feature_names}
        return pd.DataFrame([row], columns=feature_names)

    # The supplied fertilizer model has 20 encoded inputs and no stored feature names.
    # Use the common fertilizer dataset shape: numeric soil values followed by one-hot
    # soil/crop slots. Unknown categorical slots remain zero, which keeps prediction safe.
    n_features = getattr(fertiliser_model, "n_features_in_", 6)
    vector = [0.0] * n_features
    base_values = [
        uv_to_temperature(values["uv"]),
        values["moisture"],
        values["moisture"],
        values["N"],
        values["K"],
        values["P"],
    ]
    for index, value in enumerate(base_values[:n_features]):
        vector[index] = value
    return [vector]


def fertiliser_feature_value(feature, values, crop):
    feature_key = str(feature).lower()
    if "temperature" in feature_key or feature_key in {"temp", "uv"}:
        return values.get("temperature", uv_to_temperature(values["uv"]))
    if "humidity" in feature_key or "moisture" in feature_key:
        return values.get("humidity", values["moisture"])
    if "nitrogen" in feature_key or feature_key == "n":
        return values["N"]
    if "phosph" in feature_key or feature_key == "p":
        return values["P"]
    if "potassium" in feature_key or feature_key == "k":
        return values["K"]
    if "ph" in feature_key:
        return values["pH"]
    if crop and crop.lower().replace(" ", "_") in feature_key.replace(" ", "_"):
        return 1.0
    return 0.0


def uv_to_temperature(uv):
    return max(10.0, min(45.0, 18.0 + float(uv) * 2.2))


def moisture_to_rainfall(moisture):
    return max(20.0, min(300.0, float(moisture) * 2.5))


def heuristic_crop(values):
    n = values["N"]
    p = values["P"]
    k = values["K"]
    ph = values["pH"]
    moisture = values.get("humidity", values["moisture"])
    temperature = values.get("temperature", uv_to_temperature(values["uv"]))
    rainfall = values.get("rainfall", moisture_to_rainfall(values["moisture"]))

    if moisture >= 75 and rainfall >= 150:
        return "Rice"
    if p >= 90 and k >= 120 and moisture >= 60:
        return "Grapes"
    if k >= 120 and temperature >= 26:
        return "Banana"
    if n >= 80 and 45 <= moisture <= 75:
        return "Maize"
    if moisture <= 30 and ph >= 6.0:
        return "Cotton"
    if ph < 5.8 and moisture >= 45:
        return "Orange"
    if p >= 60 and moisture < 55:
        return "Chickpea"
    if rainfall >= 120 and n < 70:
        return "Jute"
    return "Mungbean"


def heuristic_fertiliser(values):
    n = values["N"]
    p = values["P"]
    k = values["K"]
    if n < 45 and p >= 60:
        return "DAP"
    if n < 55:
        return "Urea"
    if p < 30 and k < 45:
        return "20-20"
    if p >= 90 and k >= 100:
        return "14-35-14"
    if k < 45:
        return "17-17-17"
    if n >= 80 and p >= 40:
        return "28-28"
    return "10-26-26"


def normalize_crop_prediction(value):
    if crop_label_encoder is not None:
        try:
            return str(crop_label_encoder.inverse_transform([int(value)])[0]).replace("_", " ").title()
        except (TypeError, ValueError):
            pass

    try:
        return str(value).replace("_", " ").title()
    except (TypeError, ValueError):
        return "Unknown"


def normalize_fertiliser_prediction(value):
    if fertiliser_label_encoder is not None:
        try:
            return str(fertiliser_label_encoder.inverse_transform([int(value)])[0])
        except (TypeError, ValueError):
            pass

    try:
        numeric_value = float(value)
        return f"{numeric_value:.0f} kg/ha"
    except (TypeError, ValueError):
        return str(value)
