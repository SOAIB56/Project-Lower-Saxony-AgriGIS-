import io
import json
import math
import os
import zipfile
from datetime import datetime, timedelta, timezone, date

import pandas as pd
import psycopg2
import requests
from dotenv import load_dotenv
from reportlab.lib.pagesizes import A4
from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.enums import TA_CENTER
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle
from docx import Document
from docx.shared import Pt, Inches
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT, WD_CELL_VERTICAL_ALIGNMENT
from flask import Flask, Response, jsonify, render_template, request, session, send_file


load_dotenv()


app = Flask(__name__)

app.secret_key = os.getenv(
    "FLASK_SECRET_KEY",
    "agri-gis-course-project-secret"
)


DATABASE_URL = os.getenv(
    "DATABASE_URL",
    "postgresql://gisuser:gispassword@localhost:5432/saxony_gis",
)


CDSE_CLIENT_ID = os.getenv("CDSE_CLIENT_ID", "")
CDSE_CLIENT_SECRET = os.getenv("CDSE_CLIENT_SECRET", "")


DWD_TEMP_BASE = (
    "https://opendata.dwd.de/climate_environment/CDC/"
    "observations_germany/climate/10_minutes/air_temperature/now"
)

DWD_RAIN_BASE = (
    "https://opendata.dwd.de/climate_environment/CDC/"
    "observations_germany/climate/10_minutes/precipitation/now"
)


CDSE_STAC_SEARCH = "https://stac.dataspace.copernicus.eu/v1/search"

CDSE_TOKEN_URL = (
    "https://identity.dataspace.copernicus.eu/auth/realms/CDSE/"
    "protocol/openid-connect/token"
)

CDSE_PROCESS_URL = "https://sh.dataspace.copernicus.eu/process/v1"

# Active DWD stations used for the Lower Saxony prototype.
# Coordinates come from the official DWD station catalogue.
DWD_STATIONS = [
    {
        "id": "03254",
        "name": "Meppen",
        "lat": 52.7155,
        "lon": 7.3176,
    },
    {
        "id": "03815",
        "name": "Osnabrück",
        "lat": 52.2553,
        "lon": 8.0534,
    },
    {
        "id": "02014",
        "name": "Hannover",
        "lat": 52.4644,
        "lon": 9.6779,
    },
    {
        "id": "05715",
        "name": "Wunstorf",
        "lat": 52.4626,
        "lon": 9.4245,
    },
    {
        "id": "00662",
        "name": "Braunschweig",
        "lat": 52.2915,
        "lon": 10.4464,
    },
    {
        "id": "05146",
        "name": "Uelzen",
        "lat": 52.9414,
        "lon": 10.5289,
    },
    {
        "id": "04745",
        "name": "Soltau",
        "lat": 52.9604,
        "lon": 9.7930,
    },
    {
        "id": "04275",
        "name": "Rotenburg (Wümme)",
        "lat": 53.1289,
        "lon": 9.3398,
    },
    {
        "id": "01691",
        "name": "Göttingen",
        "lat": 51.5002,
        "lon": 9.9507,
    },
    {
        "id": "07367",
        "name": "Alfeld",
        "lat": 51.9643,
        "lon": 9.8072,
    },
    {
        "id": "05640",
        "name": "Wittmundhafen",
        "lat": 53.5444,
        "lon": 7.6625,
    },
    {
        "id": "03631",
        "name": "Norderney",
        "lat": 53.7123,
        "lon": 7.1519,
    },
    {
        "id": "03639",
        "name": "Nordholz-Wanhöden",
        "lat": 53.7647,
        "lon": 8.6584,
    },
    {
        "id": "06093",
        "name": "Wendisch Evern",
        "lat": 53.2139,
        "lon": 10.4704,
    },
    {
        "id": "13777",
        "name": "Helmstedt-Emmerstedt",
        "lat": 52.2467,
        "lon": 10.9592,
    },
]


def db_connection():
    return psycopg2.connect(DATABASE_URL)


def init_db():
    """
    Create and update the database structure needed for
    users, fields, cultivation dates and analysis history.
    """

    conn = db_connection()

    try:
        with conn.cursor() as cur:

            # -------------------------------------------------
            # POSTGIS
            # -------------------------------------------------

            cur.execute("""
                CREATE EXTENSION IF NOT EXISTS postgis;
            """)


            # -------------------------------------------------
            # USERS
            # -------------------------------------------------

            cur.execute("""
                CREATE TABLE IF NOT EXISTS users (
                    id SERIAL PRIMARY KEY,
                    first_name TEXT NOT NULL,
                    last_name TEXT NOT NULL,
                    email TEXT NOT NULL UNIQUE,
                    consent_given BOOLEAN NOT NULL DEFAULT FALSE,
                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                );
            """)


            # -------------------------------------------------
            # FIELDS
            # -------------------------------------------------

            cur.execute("""
                CREATE TABLE IF NOT EXISTS fields (
                    id SERIAL PRIMARY KEY,

                    user_id INTEGER
                        REFERENCES users(id)
                        ON DELETE CASCADE,

                    name TEXT NOT NULL DEFAULT 'Field',

                    crop TEXT,

                    cultivation_date DATE,
                    suggested_cultivation_date DATE,

                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

                    geom geometry(Polygon, 4326) NOT NULL
                );
            """)


            # -------------------------------------------------
            # SAFELY UPDATE OLD FIELDS TABLE
            # -------------------------------------------------

            cur.execute("""
                ALTER TABLE fields
                ADD COLUMN IF NOT EXISTS user_id INTEGER
                REFERENCES users(id) ON DELETE CASCADE;
            """)

            cur.execute("""
                ALTER TABLE fields
                ADD COLUMN IF NOT EXISTS cultivation_date DATE;
            """)
            cur.execute("""
                ALTER TABLE fields
                ADD COLUMN IF NOT EXISTS suggested_cultivation_date DATE;
            """)

            # -------------------------------------------------
            # FIELD ANALYSIS / VISIT HISTORY
            # -------------------------------------------------

            cur.execute("""
                CREATE TABLE IF NOT EXISTS field_analyses (
                    id SERIAL PRIMARY KEY,

                    field_id INTEGER NOT NULL
                        REFERENCES fields(id)
                        ON DELETE CASCADE,

                    user_id INTEGER NOT NULL
                        REFERENCES users(id)
                        ON DELETE CASCADE,

                    visit_number INTEGER NOT NULL,

                    analysis_date DATE NOT NULL
                        DEFAULT CURRENT_DATE,

                    next_visit_date DATE,

                    temperature_c DOUBLE PRECISION,

                    humidity_percent DOUBLE PRECISION,

                    ndvi DOUBLE PRECISION,

                    created_at TIMESTAMPTZ NOT NULL
                        DEFAULT NOW(),

                    UNIQUE(field_id, visit_number)
                );
            """)


            # -------------------------------------------------
            # INDEXES
            # -------------------------------------------------

            cur.execute("""
                CREATE INDEX IF NOT EXISTS idx_fields_user_id
                ON fields(user_id);
            """)

            cur.execute("""
                CREATE INDEX IF NOT EXISTS idx_field_analyses_field_id
                ON field_analyses(field_id);
            """)

            cur.execute("""
                CREATE INDEX IF NOT EXISTS idx_field_analyses_user_id
                ON field_analyses(user_id);
            """)


        conn.commit()

    finally:
        conn.close()


def haversine_km(lat1, lon1, lat2, lon2):
    """Distance between two latitude/longitude points."""

    r = 6371.0

    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)

    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)

    a = (
        math.sin(dphi / 2) ** 2
        + math.cos(phi1)
        * math.cos(phi2)
        * math.sin(dlambda / 2) ** 2
    )

    return 2 * r * math.asin(math.sqrt(a))

# ============================================================
# SENTINEL DATA DATE SELECTION
# ============================================================

# ============================================================
# SENTINEL DATA DATE SELECTION
# ============================================================

def find_sentinel_data_date(selected_date, bbox):
    """
    Determine which Sentinel-2 date should be used.

    Normal/past date:
        Use the selected date.

    Future date:
        Start from the current year using the same month/day.
        If no Sentinel-2 image is available, go one year backward
        until an available image is found.

    Example:
        User asks: 2028-06-27
        Current year: 2026

        Try 2026-06-27
        then 2025-06-27
        then 2024-06-27
        ...
    """

    today = date.today()

    # ---------------------------------------------------------
    # Normal case:
    # selected date is today or in the past.
    # ---------------------------------------------------------
    if selected_date <= today:
        return selected_date

    # ---------------------------------------------------------
    # Future date:
    # Start from the current year, keeping month/day.
    # ---------------------------------------------------------
    for year in range(today.year, 2014, -1):

        try:
            candidate_date = selected_date.replace(
                year=year
            )

        except ValueError:
            # Handle February 29 safely.
            candidate_date = selected_date.replace(
                year=year,
                day=28
            )

        # Search Sentinel-2 imagery around this
        # candidate historical/current date.
        start = datetime.combine(
            candidate_date - timedelta(days=5),
            datetime.min.time(),
            tzinfo=timezone.utc,
        )

        end = datetime.combine(
            candidate_date + timedelta(days=5),
            datetime.max.time(),
            tzinfo=timezone.utc,
        )

        body = {
            "collections": [
                "sentinel-2-l2a"
            ],
            "bbox": bbox,
            "datetime": (
                f"{start.isoformat()}/"
                f"{end.isoformat()}"
            ),
            "query": {
                "eo:cloud_cover": {
                    "lt": 40
                }
            },
            "limit": 1,
        }

        try:
            response = requests.post(
                CDSE_STAC_SEARCH,
                json=body,
                timeout=30,
            )

            response.raise_for_status()

            features = (
                response.json()
                .get("features", [])
            )

            # Sentinel image exists for this year.
            if features:
                return candidate_date

        except requests.RequestException:
            # If this year's search fails,
            # continue with the previous year.
            continue

    raise ValueError(
        "No suitable Sentinel-2 imagery was found "
        "for the requested date or previous years."
    )
def nearest_dwd_station(lat, lon):

    station = min(
        DWD_STATIONS,
        key=lambda s: haversine_km(
            lat,
            lon,
            s["lat"],
            s["lon"],
        ),
    )

    station = dict(station)

    station["distance_km"] = round(
        haversine_km(
            lat,
            lon,
            station["lat"],
            station["lon"],
        ),
        1,
    )

    return station


def read_dwd_zip(url):
    """Download a DWD ZIP archive and read the contained semicolon CSV."""

    response = requests.get(
        url,
        timeout=20,
    )

    response.raise_for_status()

    with zipfile.ZipFile(
        io.BytesIO(response.content)
    ) as archive:

        data_files = [
            name
            for name in archive.namelist()
            if name.lower().endswith(
                (".txt", ".csv")
            )
            and "produkt" in name.lower()
        ]

        if not data_files:

            data_files = [
                name
                for name in archive.namelist()
                if name.lower().endswith(
                    (".txt", ".csv")
                )
            ]

        if not data_files:
            raise ValueError(
                "No DWD data file found inside ZIP archive."
            )

        with archive.open(data_files[0]) as data_file:

            df = pd.read_csv(
                data_file,
                sep=";",
                encoding="latin-1",
                dtype=str,
            )

    df.columns = [
        str(c).strip()
        for c in df.columns
    ]

    for col in df.columns:

        if df[col].dtype == object:
            df[col] = df[col].str.strip()

    # Remove empty DWD end marker if present.
    if "eor" in df.columns:
        df = df.drop(columns=["eor"])

    return df

def get_dwd_monthly_climate(station_id):
    """
    Get recent monthly DWD climate observations for one station.

    Returns one dictionary per month containing:
    - temperature (°C)
    - rain (mm)
    - wind (m/s)
    """

    url = (
        "https://opendata.dwd.de/climate_environment/CDC/"
        "observations_germany/climate/monthly/kl/recent/"
        f"monatswerte_KL_{station_id}_akt.zip"
    )

    df = read_dwd_zip(url)

    required_columns = [
        "MESS_DATUM_BEGINN",
        "MO_TT",
        "MO_RR",
        "MO_FK",
    ]

    missing = [
        column
        for column in required_columns
        if column not in df.columns
    ]

    if missing:
        raise ValueError(
            "DWD monthly data is missing columns: "
            + ", ".join(missing)
        )

    result = []

    for _, row in df.iterrows():

        date_value = str(row["MESS_DATUM_BEGINN"]).strip()

        if not date_value or date_value.lower() == "nan":
            continue

        try:
            month_date = pd.to_datetime(
                date_value,
                format="%Y%m%d",
                errors="coerce",
            )
        except Exception:
            continue

        if pd.isna(month_date):
            continue

        def clean_value(value):
            try:
                number = float(value)

                # DWD uses -999 and similar values for missing data.
                if number <= -900:
                    return None

                return number
            except (TypeError, ValueError):
                return None

        result.append(
            {
                "year": int(month_date.year),
                "month": int(month_date.month),
                "temperature_c": clean_value(row["MO_TT"]),
                "rain_mm": clean_value(row["MO_RR"]),
                "wind_ms": clean_value(row["MO_FK"]),
            }
        )

    if not result:
        raise ValueError(
            f"No valid monthly DWD observations found "
            f"for station {station_id}."
        )

    result.sort(
        key=lambda item: (item["year"], item["month"])
    )

    return result
def calculate_suggested_cultivation_date(
    cultivation_date,
    monthly_results,
    manual_crop_selection=False,
):
    """
    Determine the recommended cultivation date.

    If the farmer selected the crop manually,
    the farmer's original cultivation date is kept.

    Otherwise, find the first month from the selected
    cultivation month that contains at least one
    highly suitable crop (75% or higher).

    The suggested date is the 4th day of that month,
    representing approximately the middle of the first week.
    """

    if isinstance(cultivation_date, str):
        cultivation_date = date.fromisoformat(
            cultivation_date
        )

    # "Let me select" -> keep farmer's date
    if manual_crop_selection:
        return cultivation_date

    suitable_index = None

    for index, month in enumerate(monthly_results):
        crops = month.get("crops", [])

        if any(
            float(crop.get("percentage", 0)) >= 75
            for crop in crops
        ):
            suitable_index = index
            break

    # No suitable month found
    if suitable_index is None:
        return cultivation_date

    total_month_index = (
        cultivation_date.month - 1
        + suitable_index
    )

    suggested_year = (
        cultivation_date.year
        + total_month_index // 12
    )

    suggested_month = (
        total_month_index % 12
    ) + 1

    return date(
        suggested_year,
        suggested_month,
        4,
    )
def calculate_12_month_crop_suitability(
    station_id,
    cultivation_date,
):
    """
    Calculate crop suitability for 12 months beginning
    from the cultivation month.

    Missing DWD values are filled using the nearest
    available monthly observation.
    """

    monthly_data = get_dwd_monthly_climate(station_id)

    by_month = {}

    for item in monthly_data:
        month = item["month"]
        by_month[month] = item

    cultivation_month = pd.to_datetime(
        cultivation_date
    ).month

    month_names = [
        "January",
        "February",
        "March",
        "April",
        "May",
        "June",
        "July",
        "August",
        "September",
        "October",
        "November",
        "December",
    ]

    def nearest_valid_value(month, key):

        current = by_month.get(month)

        if current and current.get(key) is not None:
            return current[key]

        # Search forward and backward.
        for distance in range(1, 12):

            previous = ((month - distance - 1) % 12) + 1
            following = ((month + distance - 1) % 12) + 1

            prev_item = by_month.get(previous)
            next_item = by_month.get(following)

            if prev_item and prev_item.get(key) is not None:
                return prev_item[key]

            if next_item and next_item.get(key) is not None:
                return next_item[key]

        return None

    results = []

    for offset in range(12):

        month_number = (
            (cultivation_month - 1 + offset) % 12
        ) + 1

        month_name = month_names[month_number - 1]

        temperature = nearest_valid_value(
            month_number,
            "temperature_c",
        )

        rain = nearest_valid_value(
            month_number,
            "rain_mm",
        )

        wind = nearest_valid_value(
            month_number,
            "wind_ms",
        )

        humidity = 70.0

        if (
            temperature is None
            or rain is None
            or wind is None
        ):
            crops = []

            data_available = False

        else:

            crops = calculate_all_crop_suitability(
                temperature=temperature,
                rain=rain,
                wind=wind,
                humidity=humidity,
            )

            data_available = True

        crop_results = []

        for crop in crops:

            crop_results.append(
                {
                    "crop": crop["crop"],
                    "percentage": crop["percentage"],
                    "temperature_score": crop[
                        "temperature_score"
                    ],
                    "rain_score": crop[
                        "rain_score"
                    ],
                    "wind_score": crop[
                        "wind_score"
                    ],
                    "humidity_score": crop[
                        "humidity_score"
                    ],
                    "requirements": crop[
                        "requirements"
                    ],
                }
            )

        results.append(
            {
                "month": month_number,
                "month_name": month_name,
                "temperature_c": temperature,
                "rain_mm": rain,
                "wind_ms": wind,
                "humidity_percent": humidity,
                "crops": crop_results,
                "data_available": data_available,
            }
        )

    return results
def safe_float(value):

    try:

        number = float(value)

        if number <= -999:
            return None

        return number

    except (TypeError, ValueError):

        return None


def parse_dwd_timestamp(value):

    if not value:
        return None

    value = str(value).strip()

    for fmt in (
        "%Y%m%d%H%M",
        "%Y%m%d%H",
    ):

        try:

            dt = datetime.strptime(
                value,
                fmt,
            ).replace(
                tzinfo=timezone.utc
            )

            return dt.isoformat()

        except ValueError:
            pass

    return value

# ============================================================
# CROP SUITABILITY ENGINE
# ============================================================

CROP_PROFILES = {
    "Wheat": {
        "temperature": {"min": 3, "opt_low": 12, "opt_high": 20, "max": 30},
        "rain": {"min": 30, "opt_low": 50, "opt_high": 80, "max": 120},
        "wind": {"min": 0, "opt_low": 0, "opt_high": 5, "max": 10},
        "humidity": {"min": 40, "opt_low": 60, "opt_high": 75, "max": 90},
    },

    "Barley": {
        "temperature": {"min": 4, "opt_low": 12, "opt_high": 20, "max": 30},
        "rain": {"min": 30, "opt_low": 50, "opt_high": 80, "max": 120},
        "wind": {"min": 0, "opt_low": 0, "opt_high": 5, "max": 10},
        "humidity": {"min": 40, "opt_low": 60, "opt_high": 80, "max": 90},
    },

    "Maize": {
        "temperature": {"min": 10, "opt_low": 18, "opt_high": 27, "max": 35},
        "rain": {"min": 50, "opt_low": 70, "opt_high": 100, "max": 180},
        "wind": {"min": 0, "opt_low": 0, "opt_high": 6, "max": 12},
        "humidity": {"min": 45, "opt_low": 60, "opt_high": 80, "max": 90},
    },

    "Rapeseed": {
        "temperature": {"min": 5, "opt_low": 10, "opt_high": 18, "max": 30},
        "rain": {"min": 40, "opt_low": 60, "opt_high": 90, "max": 160},
        "wind": {"min": 0, "opt_low": 0, "opt_high": 6, "max": 12},
        "humidity": {"min": 50, "opt_low": 65, "opt_high": 85, "max": 95},
    },

    "Potato": {
        "temperature": {"min": 7, "opt_low": 15, "opt_high": 20, "max": 30},
        "rain": {"min": 40, "opt_low": 60, "opt_high": 90, "max": 150},
        "wind": {"min": 0, "opt_low": 0, "opt_high": 5, "max": 10},
        "humidity": {"min": 50, "opt_low": 65, "opt_high": 85, "max": 95},
    },

    "Sugar beet": {
        "temperature": {"min": 8, "opt_low": 15, "opt_high": 25, "max": 32},
        "rain": {"min": 40, "opt_low": 60, "opt_high": 90, "max": 160},
        "wind": {"min": 0, "opt_low": 0, "opt_high": 6, "max": 12},
        "humidity": {"min": 45, "opt_low": 60, "opt_high": 80, "max": 90},
    },

    "Rye": {
        "temperature": {"min": 2, "opt_low": 10, "opt_high": 18, "max": 28},
        "rain": {"min": 30, "opt_low": 50, "opt_high": 80, "max": 120},
        "wind": {"min": 0, "opt_low": 0, "opt_high": 6, "max": 12},
        "humidity": {"min": 40, "opt_low": 60, "opt_high": 80, "max": 90},
    },

    "Oats": {
        "temperature": {"min": 4, "opt_low": 12, "opt_high": 20, "max": 28},
        "rain": {"min": 40, "opt_low": 60, "opt_high": 90, "max": 150},
        "wind": {"min": 0, "opt_low": 0, "opt_high": 5, "max": 10},
        "humidity": {"min": 45, "opt_low": 60, "opt_high": 85, "max": 95},
    },

    "Field peas": {
        "temperature": {"min": 4, "opt_low": 10, "opt_high": 18, "max": 28},
        "rain": {"min": 30, "opt_low": 50, "opt_high": 80, "max": 130},
        "wind": {"min": 0, "opt_low": 0, "opt_high": 5, "max": 10},
        "humidity": {"min": 45, "opt_low": 60, "opt_high": 80, "max": 90},
    },

    "Grass / forage": {
        "temperature": {"min": 2, "opt_low": 8, "opt_high": 20, "max": 30},
        "rain": {"min": 40, "opt_low": 60, "opt_high": 100, "max": 180},
        "wind": {"min": 0, "opt_low": 0, "opt_high": 6, "max": 12},
        "humidity": {"min": 45, "opt_low": 60, "opt_high": 90, "max": 98},
    },
}


def range_suitability(value, limits):
    """
    Convert one environmental measurement into a 0-100 suitability score.

    100 = inside the optimum range.
    0   = outside the minimum/maximum acceptable range.
    Between = gradually reduced score.
    """

    if value is None:
        return 0

    try:
        value = float(value)
    except (TypeError, ValueError):
        return 0

    minimum = limits["min"]
    optimum_low = limits["opt_low"]
    optimum_high = limits["opt_high"]
    maximum = limits["max"]

    if value < minimum or value > maximum:
        return 0

    if optimum_low <= value <= optimum_high:
        return 100

    if value < optimum_low:
        if optimum_low == minimum:
            return 100

        score = ((value - minimum) / (optimum_low - minimum)) * 100
        return max(0, min(100, score))

    if value > optimum_high:
        if maximum == optimum_high:
            return 100

        score = ((maximum - value) / (maximum - optimum_high)) * 100
        return max(0, min(100, score))

    return 0


def calculate_crop_suitability(
    crop_name,
    temperature,
    rain,
    wind,
    humidity,
):
    """
    Calculate overall crop suitability from environmental parameters.

    Weights:
      Temperature = 35%
      Rain        = 30%
      Wind        = 15%
      Humidity    = 20%
    """

    profile = CROP_PROFILES.get(crop_name)

    if not profile:
        raise ValueError(f"Unknown crop: {crop_name}")

    temperature_score = range_suitability(
        temperature,
        profile["temperature"],
    )

    rain_score = range_suitability(
        rain,
        profile["rain"],
    )

    wind_score = range_suitability(
        wind,
        profile["wind"],
    )

    humidity_score = range_suitability(
        humidity,
        profile["humidity"],
    )

    overall_score = (
        temperature_score * 0.35
        + rain_score * 0.30
        + wind_score * 0.15
        + humidity_score * 0.20
    )

    return {
        "crop": crop_name,
        "percentage": round(overall_score, 1),
        "temperature_score": round(temperature_score, 1),
        "rain_score": round(rain_score, 1),
        "wind_score": round(wind_score, 1),
        "humidity_score": round(humidity_score, 1),
        "parameters": {
            "temperature": temperature,
            "rain": rain,
            "wind": wind,
            "humidity": humidity,
        },
        "requirements": profile,
    }


def calculate_all_crop_suitability(
    temperature,
    rain,
    wind,
    humidity,
):
    """
    Calculate suitability for every crop and return
    the highest scoring crops first.
    """

    results = []

    for crop_name in CROP_PROFILES:
        result = calculate_crop_suitability(
            crop_name=crop_name,
            temperature=temperature,
            rain=rain,
            wind=wind,
            humidity=humidity,
        )

        results.append(result)

    results.sort(
        key=lambda item: item["percentage"],
        reverse=True,
    )

    return results
def get_dwd_weather(lat, lon):
    
    station = nearest_dwd_station(
        lat,
        lon,
    )

    sid = station["id"]

        # ---------------------------------------------------------
    # Try current 10-minute DWD data first.
    # Some stations may no longer provide this file.
    # If unavailable, fall back to hourly DWD data.
    # ---------------------------------------------------------

    try:
        temp_url = (
            f"{DWD_TEMP_BASE}/"
            f"10minutenwerte_TU_{sid}_now.zip"
        )

        temp_df = read_dwd_zip(temp_url)

        if temp_df.empty:
            raise ValueError(
                "DWD 10-minute archive contains no rows."
            )

        temp_row = temp_df.iloc[-1].to_dict()

        temperature_value = temp_row.get("TT_10")
        humidity_value = temp_row.get("RF_10")
        timestamp_value = temp_row.get("MESS_DATUM")

    except Exception:
        # -----------------------------------------------------
        # Fallback: DWD hourly air-temperature data
        # -----------------------------------------------------

        hourly_url = (
            "https://opendata.dwd.de/climate_environment/"
            "CDC/observations_germany/climate/hourly/"
            "air_temperature/recent/"
            f"stundenwerte_TU_{sid}_akt.zip"
        )

        hourly_df = read_dwd_zip(hourly_url)

        if hourly_df.empty:
            raise ValueError(
                f"No DWD weather data available for station {sid}."
            )

        temp_row = hourly_df.iloc[-1].to_dict()

        temperature_value = temp_row.get("TT_TU")
        humidity_value = temp_row.get("RF_TU")
        timestamp_value = temp_row.get("MESS_DATUM")

    result = {
        "source": "DWD Climate Data Center",
        "station": station["name"],
        "station_id": sid,
        "station_lat": station["lat"],
        "station_lon": station["lon"],
        "distance_km": station["distance_km"],
                "timestamp_utc": parse_dwd_timestamp(
            timestamp_value
        ),
        "temperature_c": safe_float(
            temperature_value
        ),
        "humidity_percent": safe_float(
            humidity_value
        ),
        "pressure_hpa": safe_float(
    temp_row.get("PP_10")
),
        "rain_10min_mm": None,
    }

    # Rain data is requested separately because
    # a station may occasionally have temperature
    # data but no precipitation archive.
    try:

        rain_url = (
            f"{DWD_RAIN_BASE}/"
            f"10minutenwerte_nieder_{sid}_now.zip"
        )

        rain_df = read_dwd_zip(
            rain_url
        )

        if not rain_df.empty:

            rain_row = rain_df.iloc[-1].to_dict()

            result["rain_10min_mm"] = safe_float(
                rain_row.get("RWS_10")
            )

    except Exception:
        pass

    return result


def get_cdse_token():

    if not CDSE_CLIENT_ID or not CDSE_CLIENT_SECRET:

        raise RuntimeError(
            "Copernicus OAuth credentials are missing. "
            "Add CDSE_CLIENT_ID and CDSE_CLIENT_SECRET to .env."
        )

    response = requests.post(
        CDSE_TOKEN_URL,
        data={
            "grant_type": "client_credentials",
            "client_id": CDSE_CLIENT_ID,
            "client_secret": CDSE_CLIENT_SECRET,
        },
        timeout=20,
    )

    response.raise_for_status()

    return response.json()["access_token"]


def bbox_from_request():

    try:

        west = float(
            request.args["west"]
        )

        south = float(
            request.args["south"]
        )

        east = float(
            request.args["east"]
        )

        north = float(
            request.args["north"]
        )

    except (KeyError, ValueError):

        raise ValueError(
            "west, south, east and north are required numeric values."
        )

    if west >= east or south >= north:

        raise ValueError(
            "Invalid bounding box."
        )

    return [
        west,
        south,
        east,
        north,
    ]


# ============================================================
# BASIC PAGES
# ============================================================

@app.route("/")
def index():

    return render_template(
        "index.html"
    )


@app.route("/terms")
def terms():

    return render_template(
        "terms.html"
    )


# ============================================================
# USER REGISTRATION
# ============================================================

@app.route(
    "/api/register",
    methods=["POST"],
)
def register():

    payload = request.get_json(
        force=True
    )

    first_name = (
        payload.get("first_name")
        or ""
    ).strip()

    last_name = (
        payload.get("last_name")
        or ""
    ).strip()

    email = (
        payload.get("email")
        or ""
    ).strip().lower()

    consent_given = bool(
        payload.get("consent_given")
    )

    # Check required fields
    if (
        not first_name
        or not last_name
        or not email
    ):

        return jsonify({
            "error": (
                "First name, last name and "
                "email are required."
            )
        }), 400

    # Check consent
    if not consent_given:

        return jsonify({
            "error": (
                "You must agree to the "
                "terms and conditions."
            )
        }), 400

    # Simple email check
       # Do not allow a second account with the same email
    try:
        conn = db_connection()

        try:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT id
                    FROM users
                    WHERE LOWER(email) = LOWER(%s);
                    """,
                    (email,),
                )

                existing_user = cur.fetchone()

                if existing_user:
                    return jsonify({
                        "error": (
                            "An account with this email already exists. "
                            "Please choose YES under 'Do you already have an account?' "
                            "to continue."
                        )
                    }), 409

        finally:
            conn.close()

    except Exception as exc:
        return jsonify({
            "error": str(exc)
        }), 503

    try:

        conn = db_connection()

        try:

            with conn.cursor() as cur:

                cur.execute(
                    """
                    INSERT INTO users (
                        first_name,
                        last_name,
                        email,
                        consent_given
                    )
                    VALUES (
                        %s,
                        %s,
                        %s,
                        %s
                    )

                    RETURNING
                        id,
                        first_name,
                        last_name,
                        email;
                    """,
                    (
                        first_name,
                        last_name,
                        email,
                        consent_given,
                    ),
                )

                user = cur.fetchone()

            conn.commit()

        finally:

            conn.close()

        # Store the user in the current browser session
        session["user_id"] = user[0]

        session["user_name"] = (
            f"{user[1]} {user[2]}"
        )

        session["user_email"] = user[3]

        return jsonify({
            "success": True,
            "user": {
                "id": user[0],
                "first_name": user[1],
                "last_name": user[2],
                "email": user[3],
            },
        })

    except Exception as exc:

        return jsonify({
            "error": str(exc)
        }), 503



    # ============================================================
# EXISTING USER LOGIN
# ============================================================

@app.route("/api/login", methods=["POST"])
def login():

    payload = request.get_json(force=True)

    full_name = (
        payload.get("full_name") or ""
    ).strip()

    email = (
        payload.get("email") or ""
    ).strip().lower()

    name_parts = full_name.split()

    if len(name_parts) < 2 or not email:
        return jsonify({
            "error": "Please enter your full name and email address."
        }), 400

    first_name = name_parts[0]
    last_name = " ".join(name_parts[1:])

    if "@" not in email:
        return jsonify({
            "error": "Please enter a valid email address."
        }), 400

    try:
        conn = db_connection()

        try:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT
                        id,
                        first_name,
                        last_name,
                        email
                    FROM users
                    WHERE LOWER(email) = LOWER(%s);
                    """,
                    (email,),
                )

                user = cur.fetchone()

        finally:
            conn.close()

        if not user:
            return jsonify({
                "error": "Username and email not found."
            }), 401

        if (
            user[1].strip().lower() != first_name.strip().lower()
            or user[2].strip().lower() != last_name.strip().lower()
        ):
            return jsonify({
                "error": "Username and email not found."
            }), 401

        session.clear()

        session["user_id"] = user[0]
        session["user_name"] = f"{user[1]} {user[2]}"
        session["user_email"] = user[3]

        return jsonify({
            "success": True,
            "user": {
                "id": user[0],
                "first_name": user[1],
                "last_name": user[2],
                "email": user[3],
                "name": f"{user[1]} {user[2]}",
            },
        })

    except Exception as exc:
        return jsonify({
            "error": str(exc)
        }), 503


# ============================================================
# LOGOUT
# ============================================================

@app.route("/api/logout", methods=["POST"])
def logout():

    session.clear()

    return jsonify({
        "success": True
    })


# ============================================================
# CURRENT USER SESSION
# ============================================================

@app.route("/api/session")
def get_session():

    if "user_id" not in session:

        return jsonify({
            "registered": False
        })

    return jsonify({
        "registered": True,
        "user": {
            "id": session["user_id"],
            "name": session["user_name"],
            "email": session["user_email"],
        },
    })


# ============================================================
# HEALTH CHECK
# ============================================================

@app.route("/api/health")
def health():

    return jsonify(
        {
            "status": "ok",
            "project": "Saxony AgriGIS",
            "postgis_configured": bool(
                DATABASE_URL
            ),
            "copernicus_credentials_configured": bool(
                CDSE_CLIENT_ID
                and CDSE_CLIENT_SECRET
            ),
        }
    )


# ============================================================
# FIELDS
# ============================================================

@app.route(
    "/api/fields",
    methods=["GET"],
)
def list_fields():

    # User must be registered/logged in
    if "user_id" not in session:

        return jsonify({
            "error": "User session is required."
        }), 401

    user_id = session["user_id"]

    try:

        conn = db_connection()

        try:

            with conn.cursor() as cur:

                cur.execute(
                    """
                    SELECT
                        id,
                        name,
                        crop,
                        cultivation_date,
                        suggested_cultivation_date,
                        created_at,
                        ST_AsGeoJSON(geom),
                        ST_Area(
                            geom::geography
                        ) / 10000.0 AS area_ha
                    FROM fields
                    WHERE user_id = %s
                    ORDER BY id DESC;
                    """,
                    (user_id,),
                )

                rows = cur.fetchall()

        finally:

            conn.close()

        features = []

        for row in rows:

            features.append(
                {
                    "type": "Feature",
                    "id": row[0],
                    "properties": {
                        "id": row[0],
                        "name": row[1],
                        "crop": row[2],
                        "cultivation_date": (
                            row[3].isoformat()
                            if row[3]
                            else None
                        ),
                        "suggested_cultivation_date": (
                            row[4].isoformat()
                            if row[4]
                            else None
                        ),
                        "created_at": row[5].isoformat(),
                        "area_ha": round(
                            float(row[7]),
                            2,
                        ),
                    },
                    "geometry": json.loads(
                        row[6]
                    ),
                }
            )

        return jsonify(
            {
                "type": "FeatureCollection",
                "features": features,
            }
        )

    except Exception as exc:

        return jsonify({
            "error": str(exc)
        }), 503


@app.route(
    "/api/fields",
    methods=["POST"],
)
def create_field():

    # User must be registered/logged in
    if "user_id" not in session:

        return jsonify({
            "error": "User session is required."
        }), 401

    user_id = session["user_id"]

    payload = request.get_json(
        force=True
    )

    geometry = payload.get(
        "geometry"
    )

    if (
        not geometry
        or geometry.get("type")
        != "Polygon"
    ):

        return jsonify({
            "error": (
                "A GeoJSON Polygon "
                "geometry is required."
            )
        }), 400

    name = (
        payload.get("name")
        or "Field"
    ).strip()

    crop = (
        payload.get("crop")
        or ""
    ).strip() or None

    cultivation_date = (
        payload.get("cultivation_date")
        or None
    )
    
    suggested_cultivation_date = (
        payload.get("suggested_cultivation_date")
        or cultivation_date
    )
    # Validate cultivation date
    if cultivation_date:

        try:

            date.fromisoformat(
                cultivation_date
            )

        except ValueError:

            return jsonify({
                "error": (
                    "Cultivation date must be "
                    "in YYYY-MM-DD format."
                )
            }), 400

    try:

        conn = db_connection()

        try:

            with conn.cursor() as cur:

                cur.execute(
                    """
                    INSERT INTO fields (
                        user_id,
                        name,
                        crop,
                        cultivation_date,
                        suggested_cultivation_date,
                        geom
                    )
                    VALUES (
                        %s,
                        %s,
                        %s,
                        %s,
                        %s,
                        ST_SetSRID(
                            ST_GeomFromGeoJSON(%s),
                            4326
                        )
                    )
                    RETURNING
                        id,
                        name,
                        crop,
                        cultivation_date,
                        suggested_cultivation_date,
                        ST_Area(
                            geom::geography
                        ) / 10000.0;
                    """,
                    (
                        user_id,
                        name,
                        crop,
                        cultivation_date,
                        suggested_cultivation_date,
                        json.dumps(
                            geometry
                        ),
                    )
                )

                row = cur.fetchone()

            conn.commit()

        finally:

            conn.close()

        return jsonify(
            {
                "id": row[0],
                "name": row[1],
                "crop": row[2],
                "cultivation_date": (
                    row[3].isoformat()
                    if row[3]
                    else None
                ),
                "suggested_cultivation_date": (
                    row[4].isoformat()
                    if row[4]
                    else None
                ),
                "area_ha": round(
                    float(row[5]),
                    2,
                ),
            }
        ), 201

    except Exception as exc:

        return jsonify({
            "error": str(exc)
        }), 503


@app.route(
    "/api/fields/<int:field_id>",
    methods=["DELETE"],
)
def delete_field(field_id):

    # User must be registered/logged in
    if "user_id" not in session:

        return jsonify({
            "error": "User session is required."
        }), 401

    user_id = session["user_id"]

    try:

        conn = db_connection()

        try:

            with conn.cursor() as cur:

                cur.execute(
                    """
                    DELETE FROM fields
                    WHERE id = %s
                      AND user_id = %s;
                    """,
                    (
                        field_id,
                        user_id,
                    ),
                )

                deleted_count = cur.rowcount

            conn.commit()

        finally:

            conn.close()

        if deleted_count == 0:

            return jsonify({
                "error": (
                    "Field not found or "
                    "does not belong to this user."
                )
            }), 404

        return jsonify({
            "deleted": field_id
        })

    except Exception as exc:

        return jsonify({
            "error": str(exc)
        }), 503


# ============================================================
# DWD WEATHER
# ============================================================

@app.route("/api/weather")
def weather():

    try:

        lat = float(
            request.args["lat"]
        )

        lon = float(
            request.args["lon"]
        )

        return jsonify(
            get_dwd_weather(
                lat,
                lon,
            )
        )

    except (
        KeyError,
        ValueError,
    ) as exc:

        return jsonify({
            "error": str(exc)
        }), 400

    except requests.RequestException as exc:

        return jsonify({
            "error": (
                f"DWD request failed: {exc}"
            )
        }), 502

    except Exception as exc:

        return jsonify({
            "error": str(exc)
        }), 500

@app.route(
    "/api/crop-suitability",
    methods=["POST"],
)
def crop_suitability():

    if "user_id" not in session:
        return jsonify(
            {
                "error": "Please log in first."
            }
        ), 401

    try:

        data = request.get_json(
            silent=True
        ) or {}

        field_id = data.get("field_id")
        field_name = data.get(
            "field_name",
            "New field"
        )
        geometry = data.get("geometry")
        cultivation_date = data.get(
            "cultivation_date"
        )

        if not cultivation_date:
            return jsonify(
                {
                    "error": "cultivation_date is required."
                }
            ), 400

        # ---------------------------------------------------------
        # CASE 1: EXISTING SAVED FIELD
        # ---------------------------------------------------------

        if field_id:

            conn = db_connection()

            try:
                with conn.cursor() as cur:

                    cur.execute(
                        """
                        SELECT
                            id,
                            name,
                            crop,
                            cultivation_date,
                            ST_Y(
                                ST_Centroid(geom)
                            ) AS lat,
                            ST_X(
                                ST_Centroid(geom)
                            ) AS lon
                        FROM fields
                        WHERE id = %s
                          AND user_id = %s;
                        """,
                        (
                            field_id,
                            session["user_id"],
                        ),
                    )

                    field = cur.fetchone()

            finally:
                conn.close()

            if not field:
                return jsonify(
                    {
                        "error": "Field not found."
                    }
                ), 404

            (
                saved_field_id,
                field_name,
                saved_crop,
                saved_date,
                lat,
                lon,
            ) = field

        # ---------------------------------------------------------
        # CASE 2: NEWLY DRAWN FIELD
        # ---------------------------------------------------------

        else:

            if not geometry:
                return jsonify(
                    {
                        "error":
                            "Field geometry is required."
                    }
                ), 400

            conn = db_connection()

            try:
                with conn.cursor() as cur:

                    cur.execute(
                        """
                        SELECT
                            ST_Y(
                                ST_Centroid(
                                    ST_SetSRID(
                                        ST_GeomFromGeoJSON(%s),
                                        4326
                                    )
                                )
                            ) AS lat,
                            ST_X(
                                ST_Centroid(
                                    ST_SetSRID(
                                        ST_GeomFromGeoJSON(%s),
                                        4326
                                    )
                                )
                            ) AS lon,
                            ST_IsValid(
                                ST_SetSRID(
                                    ST_GeomFromGeoJSON(%s),
                                    4326
                                )
                            ) AS is_valid;
                        """,
                        (
                            json.dumps(geometry),
                            json.dumps(geometry),
                            json.dumps(geometry),
                        ),
                    )

                    result = cur.fetchone()

            finally:
                conn.close()

            if not result:
                return jsonify(
                    {
                        "error":
                            "Could not read field geometry."
                    }
                ), 400

            lat, lon, is_valid = result

            if not is_valid:
                return jsonify(
                    {
                        "error":
                            "The selected field geometry is invalid."
                    }
                ), 400

            saved_field_id = None
            saved_crop = None
            saved_date = None

        # ---------------------------------------------------------
        # FIND NEAREST DWD STATION
        # ---------------------------------------------------------

        station = nearest_dwd_station(
            float(lat),
            float(lon),
        )

        # ---------------------------------------------------------
        # CALCULATE 12-MONTH CROP SUITABILITY
        # ---------------------------------------------------------

        monthly_results = (
            calculate_12_month_crop_suitability(
                station["id"],
                cultivation_date,
            )
        )
        manual_crop_selection = bool(
            data.get("manual_crop_selection", False)
        )

        suggested_cultivation_date = (
            calculate_suggested_cultivation_date(
                cultivation_date,
                monthly_results,
                manual_crop_selection,
            )
        )
        # ---------------------------------------------------------
        # RETURN RESULT
        # ---------------------------------------------------------

        return jsonify(
            {
                "field": {
                    "id": saved_field_id,
                    "name": field_name,
                    "crop": saved_crop,
                    "cultivation_date":
                        cultivation_date,
                    "suggested_cultivation_date":
                        suggested_cultivation_date.isoformat(),
                    "latitude":
                        float(lat),
                    "longitude":
                        float(lon),
                },
                "station": station,
                "months": monthly_results,
                "source":
                    "DWD Climate Data Center",
            }
        )

    except Exception as exc:

        print(
            "Crop suitability error:",
            exc,
        )

        return jsonify(
            {
                "error":
                    "Could not calculate crop suitability.",
                "details":
                    str(exc),
            }
        ), 500
# ============================================================
# SENTINEL-2 SEARCH
# ============================================================

@app.route(
    "/api/sentinel/search"
)
def sentinel_search():

    try:

        bbox = bbox_from_request()

                # Use the monitoring/visit date supplied by the frontend
        monitoring_date = request.args.get("monitoring_date")

        if monitoring_date:
            try:
                selected_date = date.fromisoformat(
                    monitoring_date
                )
            except ValueError:
                raise ValueError(
                    "Invalid monitoring_date. Use YYYY-MM-DD."
                )
        else:
            selected_date = date.today()

       # Determine the actual Sentinel data date.
        sentinel_data_date = find_sentinel_data_date(
            selected_date,
            bbox,
        )

        # Search Sentinel-2 imagery around the selected
        # historical/current data date.
        start = datetime.combine(
            sentinel_data_date - timedelta(days=5),
            datetime.min.time(),
            tzinfo=timezone.utc,
        )

        end = datetime.combine(
            sentinel_data_date + timedelta(days=5),
            datetime.max.time(),
            tzinfo=timezone.utc,
        )

        body = {
            "collections": [
                "sentinel-2-l2a"
            ],
            "bbox": bbox,
            "datetime": (
                f"{start.isoformat()}/"
                f"{end.isoformat()}"
            ),
            "query": {
                "eo:cloud_cover": {
                    "lt": 40
                }
            },
            "limit": 20,
        }

        response = requests.post(
            CDSE_STAC_SEARCH,
            json=body,
            timeout=30,
        )

        response.raise_for_status()

        features = (
            response.json()
            .get(
                "features",
                []
            )
        )

        features.sort(
            key=lambda feature:
                feature
                .get("properties", {})
                .get(
                    "datetime",
                    ""
                ),
            reverse=True,
        )

        scenes = []

        for feature in features[:5]:

            props = feature.get(
                "properties",
                {}
            )

            scenes.append(
                {
                    "id": feature.get(
                        "id"
                    ),
                    "datetime": props.get(
                        "datetime"
                    ),
                    "cloud_cover": props.get(
                        "eo:cloud_cover"
                    ),
                    "platform": props.get(
                        "platform"
                    ),
                    "collection": feature.get(
                        "collection"
                    ),
                }
            )

        return jsonify(
            {
                "count": len(scenes),
                "scenes": scenes,
            }
        )

    except ValueError as exc:

        return jsonify({
            "error": str(exc)
        }), 400

    except requests.RequestException as exc:

        return jsonify({
            "error": (
                "Copernicus STAC request failed: "
                f"{exc}"
            )
        }), 502


# ============================================================
# SENTINEL-2 NDVI
# ============================================================

@app.route(
    "/api/sentinel/ndvi"
)
def sentinel_ndvi():

    try:

        bbox = bbox_from_request()

        # Get the exact polygon selected by the user
        geometry_text = request.args.get(
            "geometry"
        )

        if not geometry_text:

            return jsonify({
                "error": (
                    "Selected field geometry "
                    "is missing."
                )
            }), 400

        try:

            geometry = json.loads(
                geometry_text
            )

        except json.JSONDecodeError:

            return jsonify({
                "error": (
                    "Selected field geometry "
                    "is invalid."
                )
            }), 400

        if geometry.get("type") != "Polygon":

            return jsonify({
                "error": (
                    "Selected field must "
                    "be a polygon."
                )
            }), 400

        token = get_cdse_token()

                # Use the monitoring/visit date supplied by the frontend
        monitoring_date = request.args.get("monitoring_date")

        if monitoring_date:
            try:
                selected_date = date.fromisoformat(
                    monitoring_date
                )
            except ValueError:
                raise ValueError(
                    "Invalid monitoring_date. Use YYYY-MM-DD."
                )
        else:
            selected_date = date.today()

        # Determine the actual Sentinel data date.
        sentinel_data_date = find_sentinel_data_date(
            selected_date,
            bbox,
        )

        # Search Sentinel-2 imagery around the
        # historical/current data date.
        start = datetime.combine(
            sentinel_data_date - timedelta(days=5),
            datetime.min.time(),
            tzinfo=timezone.utc,
        )

        end = datetime.combine(
            sentinel_data_date + timedelta(days=5),
            datetime.max.time(),
            tzinfo=timezone.utc,
        )

        evalscript = """
//VERSION=3
function setup() {
  return {
    input: ["B04", "B08", "dataMask"],
    output: { bands: 4 }
  };
}

function evaluatePixel(sample) {
  if (sample.dataMask === 0)
    return [0, 0, 0, 0];

  let denominator =
    sample.B08 + sample.B04;

  let ndvi =
    denominator === 0
      ? 0
      : (sample.B08 - sample.B04)
        / denominator;

  if (ndvi < 0.0)
    return [0.10, 0.10, 0.35, 1];

  if (ndvi < 0.2)
    return [0.75, 0.55, 0.30, 1];

  if (ndvi < 0.4)
    return [0.95, 0.90, 0.25, 1];

  if (ndvi < 0.6)
    return [0.40, 0.75, 0.20, 1];

  return [0.05, 0.45, 0.10, 1];
}
"""

        body = {
            "input": {
                "bounds": {
                    "bbox": bbox,
                    "geometry": geometry,
                    "properties": {
                        "crs": (
                            "http://www.opengis.net/"
                            "def/crs/OGC/1.3/CRS84"
                        )
                    },
                },
                "data": [
                    {
                        "type": (
                            "sentinel-2-l2a"
                        ),
                        "dataFilter": {
                            "timeRange": {
                                "from": (
                                    start
                                    .isoformat()
                                    .replace(
                                        "+00:00",
                                        "Z",
                                    )
                                ),
                                "to": (
                                    end
                                    .isoformat()
                                    .replace(
                                        "+00:00",
                                        "Z",
                                    )
                                ),
                            },
                            "mosaickingOrder": (
                                "leastCC"
                            ),
                            "maxCloudCoverage": 40,
                        },
                    }
                ],
            },
            "output": {
                "width": 512,
                "height": 512,
                "responses": [
                    {
                        "identifier": "default",
                        "format": {
                            "type": "image/png"
                        },
                    }
                ],
            },
            "evalscript": evalscript,
        }

        response = requests.post(
            CDSE_PROCESS_URL,
            json=body,
            headers={
                "Authorization": (
                    f"Bearer {token}"
                ),
                "Content-Type": (
                    "application/json"
                ),
                "Accept": "image/png",
            },
            timeout=60,
        )

        response.raise_for_status()

        return Response(
            response.content,
            mimetype="image/png",
            headers={
                "Cache-Control": "no-store"
            },
        )

    except RuntimeError as exc:

        return jsonify({
            "error": str(exc)
        }), 503

    except requests.RequestException as exc:

        return jsonify({
            "error": (
                "Sentinel-2 request failed: "
                f"{exc}"
            )
        }), 502

    except Exception as exc:

        return jsonify({
            "error": (
                "NDVI processing failed: "
                f"{exc}"
            )
        }), 500

# ============================================================
# FIELD ANALYSIS / VISIT HISTORY
# ============================================================
# ============================================================
# FIELD VISIT STATUS
# ============================================================

@app.route(
    "/api/fields/<int:field_id>/visit-status",
    methods=["GET"],
)
def field_visit_status(field_id):

    if "user_id" not in session:
        return jsonify({
            "error": "User session is required."
        }), 401

    user_id = session["user_id"]

    try:
        conn = db_connection()

        try:
            with conn.cursor() as cur:

                # -------------------------------------------------
                # GET FIELD DATES
                # -------------------------------------------------

                cur.execute(
                    """
                    SELECT
                        cultivation_date,
                        suggested_cultivation_date
                    FROM fields
                    WHERE id = %s
                      AND user_id = %s;
                    """,
                    (
                        field_id,
                        user_id,
                    ),
                )

                field = cur.fetchone()

                if not field:
                    return jsonify({
                        "error": "Field not found."
                    }), 404

                cultivation_date = field[0]
                suggested_cultivation_date = field[1]

                # -------------------------------------------------
                # GET LAST VISIT
                # -------------------------------------------------

                cur.execute(
                    """
                    SELECT
                        next_visit_date
                    FROM field_analyses
                    WHERE field_id = %s
                      AND user_id = %s
                    ORDER BY visit_number DESC
                    LIMIT 1;
                    """,
                    (
                        field_id,
                        user_id,
                    ),
                )

                previous = cur.fetchone()

                # -------------------------------------------------
                # DETERMINE SCHEDULED NEXT VISIT
                # -------------------------------------------------

                if previous and previous[0]:
                    scheduled_visit_date = previous[0]

                else:
                    if not suggested_cultivation_date:
                        suggested_cultivation_date = cultivation_date

                    scheduled_visit_date = (
                        suggested_cultivation_date
                        + timedelta(days=10)
                    )

                return jsonify({
                    "success": True,
                    "cultivation_date": (
                        cultivation_date.isoformat()
                        if cultivation_date
                        else None
                    ),
                    "suggested_cultivation_date": (
                        suggested_cultivation_date.isoformat()
                        if suggested_cultivation_date
                        else None
                    ),
                    "next_visit_date": (
                        scheduled_visit_date.isoformat()
                        if scheduled_visit_date
                        else None
                    ),
                })

        finally:
            conn.close()

    except Exception as exc:
        return jsonify({
            "error": str(exc)
        }), 500
@app.route(
    "/api/fields/<int:field_id>/analysis",
    methods=["POST"],
)
def analyze_field(field_id):

    # ---------------------------------------------------------
    # USER SESSION CHECK
    # ---------------------------------------------------------

    if "user_id" not in session:

        return jsonify({
            "error": "User session is required."
        }), 401

    user_id = session["user_id"]
    payload = request.get_json(silent=True) or {}

    analysis_date = payload.get("analysis_date")

    if analysis_date:
        try:
            analysis_date = date.fromisoformat(analysis_date)
        except ValueError:
            return jsonify({
                "error": "Invalid analysis date."
            }), 400
    else:
        analysis_date = date.today()

    try:

        conn = db_connection()

        try:

            with conn.cursor() as cur:

                # -------------------------------------------------
                # GET FIELD
                # -------------------------------------------------

                cur.execute(
                    """
                    SELECT
                        f.id,
                        f.name,
                        f.crop,
                        f.cultivation_date,

                        ST_Y(
                            ST_Centroid(f.geom)
                        ) AS latitude,

                        ST_X(
                            ST_Centroid(f.geom)
                        ) AS longitude,

                        ST_Area(
                            f.geom::geography
                        ) / 10000.0 AS area_ha

                    FROM fields f

                    WHERE f.id = %s
                      AND f.user_id = %s;
                    """,
                    (
                        field_id,
                        user_id,
                    ),
                )

                field = cur.fetchone()


                # -------------------------------------------------
                # FIELD NOT FOUND
                # -------------------------------------------------

                if not field:

                    return jsonify({
                        "error": (
                            "Field not found or "
                            "does not belong to this user."
                        )
                    }), 404


                (
                    field_id_db,
                    field_name,
                    crop,
                    cultivation_date,
                    latitude,
                    longitude,
                    area_ha,
                ) = field


                # -------------------------------------------------
                # CULTIVATION DATE CHECK
                # -------------------------------------------------

                if not cultivation_date:

                    return jsonify({
                        "error": (
                            "This field has no cultivation date."
                        )
                    }), 400


                # -------------------------------------------------
                # FIND PREVIOUS VISITS
                # -------------------------------------------------

                cur.execute(
                    """
                    SELECT
                        visit_number,
                        analysis_date,
                        next_visit_date,
                        temperature_c,
                        humidity_percent,
                        ndvi

                    FROM field_analyses

                    WHERE field_id = %s
                      AND user_id = %s

                    ORDER BY visit_number DESC

                    LIMIT 1;
                    """,
                    (
                        field_id,
                        user_id,
                    ),
                )

                previous = cur.fetchone()


                # -------------------------------------------------
                # CALCULATE VISIT NUMBER
                # -------------------------------------------------

                if previous:

                    previous_visit_number = previous[0]

                    visit_number = (
                        previous_visit_number + 1
                    )

                else:

                    visit_number = 1

                # -------------------------------------------------
                # CHECK WHETHER THE VISIT IS DUE
                # -------------------------------------------------

                if previous and previous[2]:
                    scheduled_visit_date = previous[2]

                else:
                    cur.execute(
                        """
                        SELECT suggested_cultivation_date
                        FROM fields
                        WHERE id = %s
                        AND user_id = %s;
                        """,
                        (
                            field_id_db,
                            user_id,
                        ),
                    )

                    scheduled_row = cur.fetchone()

                    scheduled_visit_date = (
                        scheduled_row[0]
                        if scheduled_row and scheduled_row[0]
                        else cultivation_date
                    )

                if analysis_date < cultivation_date:
                    return jsonify({
                        "error": (
                            f"The cultivation date is "
                            f"{cultivation_date.isoformat()}. "
                            f"The selected analysis date is before cultivation."
                        )
                    }), 400
                # -------------------------------------------------
                                # -------------------------------------------------
                # CALCULATE NEXT VISIT DATE
                # -------------------------------------------------

                # Visit 1 starts from the system's suggested
                # cultivation date, not the farmer's original date.
                #
                # For later visits, continue from the previous
                # scheduled visit date.

                if previous and previous[2]:
                    next_visit_date = (
                        previous[2]
                        + timedelta(days=10)
                    )
                else:
                    suggested_cultivation_date = None

                    cur.execute(
                        """
                        SELECT suggested_cultivation_date
                        FROM fields
                        WHERE id = %s
                          AND user_id = %s;
                        """,
                        (
                            field_id_db,
                            user_id,
                        ),
                    )

                    suggested_row = cur.fetchone()

                    if suggested_row:
                        suggested_cultivation_date = (
                            suggested_row[0]
                        )

                    if not suggested_cultivation_date:
                        suggested_cultivation_date = (
                            cultivation_date
                        )

                    next_visit_date = (
                        suggested_cultivation_date
                        + timedelta(days=10)
                    )
                # -------------------------------------------------
                # GET CURRENT DWD WEATHER
                # -------------------------------------------------

                weather_data = get_dwd_weather(
                    latitude,
                    longitude,
                )

                temperature_c = weather_data.get(
                    "temperature_c"
                )

                humidity_percent = weather_data.get(
                    "humidity_percent"
                )


                # -------------------------------------------------
                # NDVI
                #
                # The current Sentinel endpoint returns
                # an NDVI image, not one numeric NDVI value.
                # Therefore we store NULL for the numeric
                # database field for now.
                # -------------------------------------------------

                ndvi = None


                # -------------------------------------------------
                # SAVE ANALYSIS
                # -------------------------------------------------

                cur.execute(
                    """
                    INSERT INTO field_analyses (
                        field_id,
                        user_id,
                        visit_number,
                        analysis_date,
                        next_visit_date,
                        temperature_c,
                        humidity_percent,
                        ndvi
                    )

                    VALUES (
                        %s,
                        %s,
                        %s,
                        %s,
                        %s,
                        %s,
                        %s,
                        %s
                    )

                    RETURNING
                        id,
                        analysis_date,
                        next_visit_date;
                    """,
                    (
                        field_id_db,
                        user_id,
                        visit_number,
                        analysis_date,
                        next_visit_date,
                        temperature_c,
                        humidity_percent,
                        ndvi,
                    ),
                )

                analysis = cur.fetchone()


            conn.commit()

        finally:

            conn.close()


        # ---------------------------------------------------------
        # RETURN ANALYSIS RESULT
        # ---------------------------------------------------------

        return jsonify({
            "success": True,

            "analysis_id": analysis[0],

            "field": {
                "id": field_id_db,
                "name": field_name,
                "crop": crop,
                "area_ha": round(
                    float(area_ha),
                    2,
                ),
                "latitude": float(latitude),
                "longitude": float(longitude),
                "cultivation_date": (
                    cultivation_date.isoformat()
                ),
            },

            "user": {
                "name": session["user_name"],
                "email": session["user_email"],
            },

            "visit_number": visit_number,

            "analysis_date": (
                analysis[1].isoformat()
            ),

            "next_visit_date": (
                analysis[2].isoformat()
            ),

            "weather": {
                "temperature_c": temperature_c,
                "humidity_percent": humidity_percent,
                "station": weather_data.get(
                    "station"
                ),
                "distance_km": weather_data.get(
                    "distance_km"
                ),
            },

            "ndvi": ndvi,
        })


    except requests.RequestException as exc:

        return jsonify({
            "error": (
                "Could not retrieve DWD weather data: "
                f"{exc}"
            )
        }), 502


    except Exception as exc:

        return jsonify({
            "error": str(exc)
        }), 503


# ============================================================
# FIELD ANALYSIS DOCX REPORT
# ============================================================
# ============================================================
# FIELD COMPARISON DOCX REPORT
# ============================================================

@app.route(
    "/api/fields/<int:field_id>/analysis/report"
)
def analysis_report(field_id):

    # ---------------------------------------------------------
    # USER SESSION CHECK
    # ---------------------------------------------------------

    if "user_id" not in session:

        return jsonify({
            "error": "User session is required."
        }), 401

    user_id = session["user_id"]

    report_type = request.args.get(
        "type",
        "comparison",
    ).strip().lower()

    try:

        conn = db_connection()

        try:

            with conn.cursor() as cur:

                # -------------------------------------------------
                # GET CURRENT + PREVIOUS VISIT
                # -------------------------------------------------

                cur.execute(
                    """
                    SELECT
                        f.id,
                        f.name,
                        f.crop,
                        f.cultivation_date,

                        ST_Y(
                            ST_Centroid(f.geom)
                        ) AS latitude,

                        ST_X(
                            ST_Centroid(f.geom)
                        ) AS longitude,

                        ST_Area(
                            f.geom::geography
                        ) / 10000.0 AS area_ha,

                        u.first_name,
                        u.last_name,
                        u.email,

                        current_a.visit_number,
                        current_a.analysis_date,
                        current_a.next_visit_date,

                        current_a.temperature_c,
                        current_a.humidity_percent,

                        current_a.ndvi,

                        previous_a.analysis_date,
                        previous_a.temperature_c,
                        previous_a.humidity_percent

                    FROM fields f

                    JOIN users u
                        ON u.id = f.user_id

                    JOIN field_analyses current_a
                        ON current_a.field_id = f.id
                       AND current_a.user_id = u.id

                    LEFT JOIN field_analyses previous_a
                        ON previous_a.field_id = f.id
                       AND previous_a.user_id = u.id
                       AND previous_a.visit_number =
                           current_a.visit_number - 1

                    WHERE f.id = %s
                      AND f.user_id = %s

                    ORDER BY current_a.visit_number DESC

                    LIMIT 1;
                    """,
                    (
                        field_id,
                        user_id,
                    ),
                )

                data = cur.fetchone()

        finally:

            conn.close()


        # ---------------------------------------------------------
        # NO ANALYSIS FOUND
        # ---------------------------------------------------------

        if not data:

            return jsonify({
                "error": (
                    "No analysis exists for this field yet."
                )
            }), 404


        (
            field_id_db,
            field_name,
            crop,
            cultivation_date,
            latitude,
            longitude,
            area_ha,
            first_name,
            last_name,
            email,

            current_visit_number,
            current_analysis_date,
            next_visit_date,

            current_temperature,
            current_humidity,

            current_ndvi,

            previous_analysis_date,
            previous_temperature,
            previous_humidity,

        ) = data

        # ---------------------------------------------------------
        # LAND SUMMARY REPORT
        # ---------------------------------------------------------

        if report_type == "land-summary":

            document = Document()

            section = document.sections[0]
            section.top_margin = Inches(0.6)
            section.bottom_margin = Inches(0.6)
            section.left_margin = Inches(0.7)
            section.right_margin = Inches(0.7)

            # -----------------------------------------------------
            # TITLE
            # -----------------------------------------------------

            title = document.add_paragraph()
            title.alignment = WD_ALIGN_PARAGRAPH.CENTER

            title_run = title.add_run(
                "Your Land Cultivation Summary"
            )

            title_run.bold = True
            title_run.font.size = Pt(18)

            # -----------------------------------------------------
            # REPORT INFORMATION
            # -----------------------------------------------------

            document.add_paragraph("")

            table_data = [
                (
                    "User full name",
                    f"{first_name} {last_name}",
                ),
                (
                    "User email",
                    email,
                ),
                (
                    "Land location",
                    f"{float(latitude):.6f}, "
                    f"{float(longitude):.6f}",
                ),
                (
                    "DWD temperature",
                    (
                        f"{current_temperature:.1f} °C"
                        if current_temperature is not None
                        else "Not available"
                    ),
                ),
                (
                    "DWD humidity",
                    (
                        f"{current_humidity:.1f} %"
                        if current_humidity is not None
                        else "Not available"
                    ),
                ),
                (
                    "Cultivated crop",
                    crop or "Not specified",
                ),
                (
                    "Area of cultivated land",
                    f"{float(area_ha):.2f} ha",
                ),
                (
                    "Visit count",
                    str(current_visit_number),
                ),
                (
                    "Cultivation date",
                    (
                        cultivation_date.isoformat()
                        if cultivation_date
                        else "Not available"
                    ),
                ),
                (
                    "Analysis date",
                    (
                        current_analysis_date.isoformat()
                        if current_analysis_date
                        else "Not available"
                    ),
                ),
                (
                    "Next visit date",
                    (
                        next_visit_date.isoformat()
                        if next_visit_date
                        else "Not available"
                    ),
                ),
            ]

            table = document.add_table(
                rows=len(table_data),
                cols=2,
            )

            table.alignment = WD_TABLE_ALIGNMENT.CENTER
            table.style = "Table Grid"

            for row_index, (label, value) in enumerate(
                table_data
            ):
                cells = table.rows[row_index].cells

                cells[0].text = label
                cells[1].text = value

                for cell in cells:
                    cell.vertical_alignment = (
                        WD_CELL_VERTICAL_ALIGNMENT.CENTER
                    )

                for run in cells[0].paragraphs[0].runs:
                    run.bold = True

            # -----------------------------------------------------
            # FOOTNOTE
            # -----------------------------------------------------

            document.add_paragraph("")

            note = document.add_paragraph()

            note_run = note.add_run(
                "This report summarizes the current cultivation "
                "information and the latest field analysis for "
                "the selected land."
            )

            note_run.font.size = Pt(10)

            # -----------------------------------------------------
            # COPYRIGHT
            # -----------------------------------------------------

            document.add_paragraph("")

            copyright_paragraph = document.add_paragraph()

            copyright_paragraph.alignment = (
                WD_ALIGN_PARAGRAPH.CENTER
            )

            copyright_run = copyright_paragraph.add_run(
                "© @md_soaib_ahmed_Msc_student_TU-Berlin"
            )

            copyright_run.italic = True
            copyright_run.font.size = Pt(9)

            # -----------------------------------------------------
            # SAVE DOCX
            # -----------------------------------------------------

            document_buffer = io.BytesIO()

            document.save(document_buffer)

            document_buffer.seek(0)

            return send_file(
                document_buffer,
                mimetype=(
                    "application/vnd.openxmlformats-officedocument."
                    "wordprocessingml.document"
                ),
                as_attachment=True,
                download_name=(
                    f"field_{field_id}_visit_"
                    f"{current_visit_number}_land_summary.docx"
                ),
            )
        # ---------------------------------------------------------
        # CREATE DOCX
        # ---------------------------------------------------------

        document = Document()


        section = document.sections[0]

        section.top_margin = Inches(0.65)
        section.bottom_margin = Inches(0.65)
        section.left_margin = Inches(0.7)
        section.right_margin = Inches(0.7)


        # ---------------------------------------------------------
        # TITLE
        # ---------------------------------------------------------

        title = document.add_paragraph()

        title.alignment = WD_ALIGN_PARAGRAPH.CENTER

        title_run = title.add_run(
            "Crop Condition Comparison Report"
        )

        title_run.bold = True
        title_run.font.size = Pt(18)


        # ---------------------------------------------------------
        # GREETING
        # ---------------------------------------------------------

        document.add_paragraph("")

        greeting = document.add_paragraph()

        greeting_run = greeting.add_run(
            f"Hello, {first_name} {last_name}"
        )

        greeting_run.bold = True
        greeting_run.font.size = Pt(14)


        # ---------------------------------------------------------
        # INTRODUCTION
        # ---------------------------------------------------------

        intro = document.add_paragraph()

        intro.add_run(
            "Thanks for using our service. "
            "Let's have a deep look at your crops "
            "and compare your previous visit with today."
        )


        # ---------------------------------------------------------
        # FIELD INFORMATION
        # ---------------------------------------------------------
        # ---------------------------------------------------------
        # MINIMALISTIC CROP CONDITION COMPARISON REPORT
        # ---------------------------------------------------------

        # Keep the report simple and close to the reference document.
        section = document.sections[0]
        section.top_margin = Inches(0.7)
        section.bottom_margin = Inches(0.7)
        section.left_margin = Inches(0.75)
        section.right_margin = Inches(0.75)

        # ---------------------------------------------------------
        # CURRENT CROP CONDITION
        # ---------------------------------------------------------

        condition_title = document.add_paragraph()

        condition_run = condition_title.add_run(
            "Current Crop Condition"
        )

        condition_run.bold = True
        condition_run.font.size = Pt(14)

        condition_text = document.add_paragraph()

        condition_text.add_run(
            "The current field condition is represented on the map "
            "using coloured crop icons based on the Sentinel-2 "
            "vegetation analysis."
        )

        # ---------------------------------------------------------
        # CONDITION LEGEND
        # ---------------------------------------------------------

        condition_items = [
            "🌱 Green — Good: Vegetation looks healthy.",
            "🌱 Yellow — Needs attention: Vegetation is moderate or weaker.",
            "🌱 Red — Needs inspection: Very low vegetation or possible crop stress.",
        ]

        for item in condition_items:

            paragraph = document.add_paragraph()

            paragraph.paragraph_format.left_indent = Inches(0.2)

            paragraph.add_run(item)

        # ---------------------------------------------------------
        # CURRENT NDVI
        # ---------------------------------------------------------

        ndvi_title = document.add_paragraph()

        ndvi_run = ndvi_title.add_run(
            "Current NDVI"
        )

        ndvi_run.bold = True
        ndvi_run.font.size = Pt(14)

        ndvi_paragraph = document.add_paragraph()

        if current_ndvi is not None:

            ndvi_paragraph.add_run(
                f"Current NDVI: {float(current_ndvi):.3f}"
            )

        else:

            ndvi_paragraph.add_run(
                "Current NDVI: Sentinel-2 vegetation analysis "
                "completed for this visit."
            )

        # ---------------------------------------------------------
        # CURRENT VS PREVIOUS INFO ANALYSIS
        # ---------------------------------------------------------

        comparison_title = document.add_paragraph()

        comparison_run = comparison_title.add_run(
            "Current vs Previous info analysis"
        )

        comparison_run.bold = True
        comparison_run.font.size = Pt(14)

        comparison_table = document.add_table(
            rows=3,
            cols=2,
        )

        comparison_table.style = "Table Grid"

        comparison_table.alignment = (
            WD_TABLE_ALIGNMENT.CENTER
        )

        # ---------------------------------------------------------
        # HEADERS
        # ---------------------------------------------------------

        comparison_table.cell(
            0, 0
        ).text = "CURRENT"

        comparison_table.cell(
            0, 1
        ).text = "PREVIOUS"

        # ---------------------------------------------------------
        # TEMPERATURE
        # ---------------------------------------------------------

        comparison_table.cell(
            1, 0
        ).text = (
            "Temperature: "
            +
            (
                f"{current_temperature:.1f} °C"
                if current_temperature is not None
                else "Not available"
            )
        )

        comparison_table.cell(
            1, 1
        ).text = (
            "Temperature: "
            +
            (
                f"{previous_temperature:.1f} °C"
                if previous_temperature is not None
                else "Not available"
            )
        )

        # ---------------------------------------------------------
        # HUMIDITY
        # ---------------------------------------------------------

        comparison_table.cell(
            2, 0
        ).text = (
            "Humidity: "
            +
            (
                f"{current_humidity:.1f} %"
                if current_humidity is not None
                else "Not available"
            )
        )

        comparison_table.cell(
            2, 1
        ).text = (
            "Humidity: "
            +
            (
                f"{previous_humidity:.1f} %"
                if previous_humidity is not None
                else "Not available"
            )
        )

        # Bold the CURRENT / PREVIOUS headers.

        for cell in comparison_table.rows[0].cells:

            for run in cell.paragraphs[0].runs:

                run.bold = True

        # ---------------------------------------------------------
        # CLOSING
        # ---------------------------------------------------------

        closing = document.add_paragraph()

        closing.add_run(
            "We hope you will take care of your land as needed."
        )

        # ---------------------------------------------------------
        # THANKED BY
        # ---------------------------------------------------------

        thanked = document.add_paragraph()

        thanked.add_run(
            "Thanked by"
        ).bold = True

        signature = document.add_paragraph()

        signature.add_run(
            "Md Soaib Ahmed"
        ).bold = True

        signature.add_run(
            "\nMSc Student"
            "\nTechnical University of Berlin"
        )
        # ---------------------------------------------------------
        # SAVE DOCX IN MEMORY
        # ---------------------------------------------------------

        document_buffer = io.BytesIO()

        document.save(
            document_buffer
        )

        document_buffer.seek(0)


        # ---------------------------------------------------------
        # RETURN DOCX
        # ---------------------------------------------------------

        return send_file(

            document_buffer,

            mimetype=(
                "application/vnd.openxmlformats-officedocument."
                "wordprocessingml.document"
            ),

            as_attachment=True,

            download_name=(
                f"field_{field_id}_"
                f"visit_{current_visit_number}_"
                f"comparison_report.docx"
            ),
        )


    except Exception as exc:

        return jsonify({
            "error": str(exc)
        }), 503
# ============================================================
# START FLASK
# ============================================================

if __name__ == "__main__":

    try:

        init_db()

        print(
            "PostGIS, user, field and analysis tables are ready."
        )

    except Exception as exc:

        print(
            "WARNING: PostGIS is not ready yet:",
            exc,
        )

        print(
            "Start the database with: "
            "docker compose up -d db"
        )

    app.run(
        host="127.0.0.1",
        port=5000,
        debug=True,
    )