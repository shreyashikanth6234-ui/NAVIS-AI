
import asyncio
import math
import time

import httpx

from datetime import datetime, timezone

from fastapi import FastAPI, Depends, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware

from sqlalchemy.orm import Session
from sqlalchemy import desc

from app.core.config import settings
from app.core.security import hash_password, verify_password, create_token
from app.database import Base, engine, get_db
from app.models import User, Location, Emergency, Geofence
from app.schemas import (
    RegisterIn,
    LoginIn,
    LocationIn,
    AssistantIn,
    SosIn,
    GeofenceIn,
)
from app.auth import current_user
from app.services.assistant import respond, classify


# ============================================================
# DATABASE AND APPLICATION
# ============================================================

Base.metadata.create_all(bind=engine)

app = FastAPI(
    title="NAVIS AI API",
    version="0.2.0",
    description=(
        "Assistive navigation prototype API. "
        "Simulation data is not real hardware data."
    ),
)

origins = [
    x.strip()
    for x in settings.cors_origins.split(",")
    if x.strip()
]

print("NAVIS CORS ORIGINS LOADED:", origins)

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ============================================================
# NAVIGATION SERVICE CONFIGURATION
# ============================================================

NAVIS_USER_AGENT = "NAVIS-AI/0.2 (assistive navigation prototype)"

NOMINATIM_URL = "https://nominatim.openstreetmap.org/search"
NOMINATIM_REVERSE_URL = "https://nominatim.openstreetmap.org/reverse"
PHOTON_URL = "https://photon.komoot.io/api/"

FOOT_ROUTER_URL = (
    "https://routing.openstreetmap.de/"
    "routed-foot/route/v1/driving"
)

_navigation_cache = {}

# Separate locks for independent providers.
_nominatim_lock = asyncio.Lock()
_photon_lock = asyncio.Lock()
_router_lock = asyncio.Lock()

_last_nominatim_request = 0.0
_last_photon_request = 0.0
_last_router_request = 0.0


# ============================================================
# EXTERNAL NAVIGATION REQUEST HANDLER
# ============================================================

async def external_get(url: str, params: dict, service: str):
    """
    Sends a request to an external navigation service.

    Maintains independent rate limits for:
    1. Nominatim
    2. Photon
    3. Pedestrian routing
    """

    global _last_nominatim_request
    global _last_photon_request
    global _last_router_request

    service_name = service.lower()

    if service_name == "nominatim":
        lock = _nominatim_lock
    elif service_name == "photon":
        lock = _photon_lock
    else:
        lock = _router_lock

    async with lock:

        if service_name == "nominatim":

            wait = 1.0 - (
                time.monotonic() - _last_nominatim_request
            )

            if wait > 0:
                await asyncio.sleep(wait)

            _last_nominatim_request = time.monotonic()

        elif service_name == "photon":

            wait = 1.0 - (
                time.monotonic() - _last_photon_request
            )

            if wait > 0:
                await asyncio.sleep(wait)

            _last_photon_request = time.monotonic()

        else:

            wait = 1.0 - (
                time.monotonic() - _last_router_request
            )

            if wait > 0:
                await asyncio.sleep(wait)

            _last_router_request = time.monotonic()

        try:

            async with httpx.AsyncClient(
                timeout=30.0,
                headers={
                    "User-Agent": NAVIS_USER_AGENT
                },
            ) as client:

                response = await client.get(
                    url,
                    params=params,
                )

                response.raise_for_status()

                return response.json()

        except httpx.HTTPStatusError as exc:

            print(
                f"NAVIS {service_name} HTTP ERROR: "
                f"{exc.response.status_code}"
            )

            raise HTTPException(
                status_code=502,
                detail=(
                    f"{service_name} provider returned HTTP "
                    f"{exc.response.status_code}"
                ),
            )

        except httpx.TimeoutException as exc:

            print(
                f"NAVIS {service_name} TIMEOUT: {str(exc)}"
            )

            raise HTTPException(
                status_code=504,
                detail=f"{service_name} provider timed out.",
            )

        except httpx.RequestError as exc:

            print(
                f"NAVIS {service_name} CONNECTION ERROR: "
                f"{type(exc).__name__}: {str(exc)}"
            )

            raise HTTPException(
                status_code=503,
                detail=f"{service_name} connection failed.",
            )


# ============================================================
# NAVIGATION INSTRUCTION GENERATOR
# ============================================================

def maneuver_instruction(step: dict) -> str:
    """
    Converts an OSRM maneuver into a readable instruction.
    """

    maneuver = step.get("maneuver", {})

    maneuver_type = maneuver.get("type", "continue")
    modifier = maneuver.get("modifier", "")
    road_name = step.get("name") or "the path"

    if maneuver_type == "depart":
        return f"Start walking on {road_name}."

    if maneuver_type == "arrive":
        return "You have arrived at your destination."

    if maneuver_type == "roundabout":

        exit_number = maneuver.get("exit")

        if exit_number:
            return (
                f"Enter the roundabout and take exit "
                f"{exit_number} onto {road_name}."
            )

        return (
            f"Continue through the roundabout onto {road_name}."
        )

    if maneuver_type == "turn":
        return f"Turn {modifier or 'ahead'} onto {road_name}."

    if maneuver_type == "new name":
        return f"Continue onto {road_name}."

    if maneuver_type == "merge":
        return f"Merge {modifier} onto {road_name}."

    if maneuver_type == "fork":
        return f"At the fork, keep {modifier} onto {road_name}."

    if maneuver_type == "end of road":
        return (
            f"At the end of the road, turn "
            f"{modifier} onto {road_name}."
        )

    if maneuver_type == "continue":
        return f"Continue on {road_name}."

    if maneuver_type == "on ramp":
        return f"Take the ramp onto {road_name}."

    if maneuver_type == "off ramp":
        return f"Take the exit toward {road_name}."

    if maneuver_type == "use lane":
        return f"Follow the indicated lane toward {road_name}."

    if maneuver_type == "notification":
        return f"Continue on {road_name}."

    return f"Continue toward {road_name}."


# ============================================================
# BASIC ENDPOINTS
# ============================================================

@app.get("/")
def root():
    return {
        "app": "NAVIS AI",
        "status": "running",
        "mode": (
            "simulation"
            if settings.demo_mode
            else "configured"
        ),
        "docs": "/docs",
    }


@app.get("/api/health")
def health():
    return {
        "status": "ok",
        "database": "connected",
        "simulation_mode": settings.demo_mode,
    }


# ============================================================
# AUTHENTICATION
# ============================================================

@app.post("/api/auth/register")
def register(
    data: RegisterIn,
    db: Session = Depends(get_db),
):

    email = data.email.strip().lower()

    if "@" not in email or "." not in email.split("@")[-1]:
        raise HTTPException(
            400,
            "Please enter a valid email address",
        )

    if data.role not in ("user", "caregiver"):
        raise HTTPException(
            400,
            "Role must be user or caregiver",
        )

    if db.query(User).filter(User.email == email).first():
        raise HTTPException(
            409,
            "Email already registered",
        )

    user = User(
        name=data.name.strip(),
        email=email,
        password_hash=hash_password(data.password),
        role=data.role,
    )

    db.add(user)
    db.commit()
    db.refresh(user)

    return {
        "token": create_token(user.id, user.role),
        "user": user_public(user),
    }


def user_public(user):
    return {
        "id": user.id,
        "name": user.name,
        "email": user.email,
        "role": user.role,
        "location_sharing": user.location_sharing,
    }


@app.post("/api/auth/login")
def login(
    data: LoginIn,
    db: Session = Depends(get_db),
):

    user = (
        db.query(User)
        .filter(User.email == data.email.strip().lower())
        .first()
    )

    if not user or not verify_password(
        data.password,
        user.password_hash,
    ):
        raise HTTPException(
            401,
            "Incorrect email or password",
        )

    return {
        "token": create_token(user.id, user.role),
        "user": user_public(user),
    }


@app.get("/api/auth/me")
def me(
    user: User = Depends(current_user),
):
    return user_public(user)


# ============================================================
# LOCATION
# ============================================================

@app.post("/api/location/update")
def update_location(
    data: LocationIn,
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):

    loc = Location(
        user_id=user.id,
        **data.model_dump(),
    )

    db.add(loc)
    db.commit()
    db.refresh(loc)

    return location_public(loc)


def location_public(loc):
    return {
        "id": loc.id,
        "latitude": loc.latitude,
        "longitude": loc.longitude,
        "accuracy": loc.accuracy,
        "source": loc.source,
        "mode": loc.mode,
        "speed": loc.speed,
        "timestamp": (
            loc.created_at.isoformat()
            if loc.created_at
            else None
        ),
    }


@app.get("/api/location/current")
def current_location(
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):

    loc = (
        db.query(Location)
        .filter(Location.user_id == user.id)
        .order_by(desc(Location.created_at))
        .first()
    )

    return (
        location_public(loc)
        if loc
        else {
            "status": "unavailable",
            "message": "No location received",
        }
    )


# ============================================================
# LOCATION: REVERSE GEOCODING
# ============================================================

@app.get("/api/location/reverse")
async def reverse_location(
    lat: float = Query(..., ge=-90, le=90),
    lon: float = Query(..., ge=-180, le=180),
    user: User = Depends(current_user),
):
    """
    Converts GPS coordinates into a readable place name.
    """

    cache_key = f"reverse:{round(lat, 5)}:{round(lon, 5)}"

    cached = _navigation_cache.get(cache_key)

    if cached and time.time() - cached["time"] < 3600:
        return {
            **cached["data"],
            "cached": True,
        }

    result = await external_get(
        NOMINATIM_REVERSE_URL,
        {
            "lat": lat,
            "lon": lon,
            "format": "jsonv2",
            "addressdetails": 1,
            "zoom": 18,
        },
        "nominatim",
    )

    if not result or not result.get("display_name"):
        return {
            "status": "unavailable",
            "message": "Could not identify this location.",
        }

    data = {
        "status": "success",
        "display_name": result["display_name"],
        "address": result.get("address", {}),
        "latitude": lat,
        "longitude": lon,
        "attribution": "© OpenStreetMap contributors",
    }

    _navigation_cache[cache_key] = {
        "time": time.time(),
        "data": data,
    }

    return {
        **data,
        "cached": False,
    }


@app.get("/api/location/history")
def location_history(
    limit: int = 100,
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):

    return [
        location_public(x)
        for x in (
            db.query(Location)
            .filter(Location.user_id == user.id)
            .order_by(desc(Location.created_at))
            .limit(min(max(limit, 1), 500))
            .all()
        )
    ]


# ============================================================
# SIMULATION
# ============================================================

@app.post("/api/simulation/start")
def sim_start(
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):

    loc = Location(
        user_id=user.id,
        latitude=22.5726,
        longitude=88.3639,
        accuracy=12,
        source="simulation",
        mode="simulated",
        speed=0,
    )

    db.add(loc)
    db.commit()
    db.refresh(loc)

    return {
        "running": True,
        "mode": "SIMULATION",
        "location": location_public(loc),
        "message": (
            "Demo position set near Kolkata. "
            "This is simulated data."
        ),
    }


@app.post("/api/simulation/move")
def sim_move(
    latitude: float,
    longitude: float,
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):

    if not (
        -90 <= latitude <= 90
        and -180 <= longitude <= 180
    ):
        raise HTTPException(
            422,
            "Coordinates outside valid range",
        )

    loc = Location(
        user_id=user.id,
        latitude=latitude,
        longitude=longitude,
        accuracy=8,
        source="simulation",
        mode="simulated",
        speed=1.2,
    )

    db.add(loc)
    db.commit()
    db.refresh(loc)

    return location_public(loc)


# ============================================================
# NAVIGATION: INTELLIGENT DESTINATION SEARCH
# ============================================================

@app.get("/api/navigation/search")
async def navigation_search(
    q: str = Query(
        ...,
        min_length=3,
        max_length=200,
        description="Business name, landmark or address",
    ),
    user: User = Depends(current_user),
):
    """
    Intelligent destination search.

    1. Search Nominatim.
    2. Search Photon even if Nominatim returns results.
    3. Retry Photon with expanded location context if needed.
    4. Normalize and deduplicate results.
    5. Continue if an individual provider is unavailable.
    """

    query = " ".join(q.strip().split())

    if len(query) < 3:
        raise HTTPException(
            422,
            "Please enter at least 3 characters.",
        )

    cache_key = f"search:{query.casefold()}"

    cached = _navigation_cache.get(cache_key)

    if cached and time.time() - cached["time"] < 1800:
        return {
            "results": cached["data"],
            "cached": True,
            "provider": cached["provider"],
            "attribution": "© OpenStreetMap contributors",
        }

    destinations = []
    seen = set()
    provider_used = []

    def add_result(
        name,
        display_name,
        latitude,
        longitude,
        place_type="",
        category="",
        provider="",
    ):

        try:
            latitude = float(latitude)
            longitude = float(longitude)
        except (ValueError, TypeError):
            return

        if not (
            -90 <= latitude <= 90
            and -180 <= longitude <= 180
        ):
            return

        coordinate_key = (
            round(latitude, 5),
            round(longitude, 5),
        )

        if coordinate_key in seen:
            return

        seen.add(coordinate_key)

        destinations.append({
            "name": name or display_name or "Unknown place",
            "display_name": display_name or name or "",
            "latitude": latitude,
            "longitude": longitude,
            "type": place_type or "",
            "category": category or "",
            "provider": provider,
        })

    # --------------------------------------------------------
    # 1. PRIMARY SEARCH: NOMINATIM
    # --------------------------------------------------------

    try:

        nominatim_results = await external_get(
            NOMINATIM_URL,
            {
                "q": query,
                "format": "jsonv2",
                "limit": 8,
                "addressdetails": 1,
                "countrycodes": "in",
            },
            "nominatim",
        )

        if isinstance(nominatim_results, list):

            for item in nominatim_results:

                add_result(
                    name=item.get("name"),
                    display_name=item.get("display_name"),
                    latitude=item.get("lat"),
                    longitude=item.get("lon"),
                    place_type=item.get("type"),
                    category=item.get("category"),
                    provider="Nominatim",
                )

            if any(
                item.get("provider") == "Nominatim"
                for item in destinations
            ):
                provider_used.append("Nominatim")

    except HTTPException as exc:

        print(
            "NAVIS: Nominatim unavailable; "
            f"trying Photon instead. Error: {exc.detail}"
        )

    # --------------------------------------------------------
    # 2. SECONDARY SEARCH: PHOTON
    # --------------------------------------------------------

    try:

        photon_results = await external_get(
            PHOTON_URL,
            {
                "q": query,
                "limit": 8,
                "lang": "en",
            },
            "photon",
        )

        if isinstance(photon_results, dict):

            for feature in photon_results.get("features", []):

                properties = feature.get("properties", {})

                coordinates = (
                    feature.get("geometry", {}).get("coordinates", [])
                )

                if len(coordinates) < 2:
                    continue

                longitude, latitude = coordinates[:2]

                name = properties.get("name", "")

                address_parts = [
                    properties.get("name"),
                    properties.get("street"),
                    properties.get("district"),
                    properties.get("city"),
                    properties.get("state"),
                    properties.get("country"),
                ]

                display_name = ", ".join(
                    dict.fromkeys(
                        part.strip()
                        for part in address_parts
                        if isinstance(part, str) and part.strip()
                    )
                )

                add_result(
                    name=name,
                    display_name=display_name,
                    latitude=latitude,
                    longitude=longitude,
                    place_type=properties.get("type"),
                    category=properties.get("osm_value"),
                    provider="Photon",
                )

            if any(
                item.get("provider") == "Photon"
                for item in destinations
            ):
                provider_used.append("Photon")

    except HTTPException as exc:

        print(
            "NAVIS: Photon unavailable. "
            f"Error: {exc.detail}"
        )

    # --------------------------------------------------------
    # 3. EXPANDED LOCATION SEARCH
    # --------------------------------------------------------

    if not destinations:

        expanded_query = f"{query}, West Bengal, India"

        try:

            photon_results = await external_get(
                PHOTON_URL,
                {
                    "q": expanded_query,
                    "limit": 8,
                    "lang": "en",
                },
                "photon",
            )

            if isinstance(photon_results, dict):

                for feature in photon_results.get("features", []):

                    properties = feature.get("properties", {})

                    coordinates = (
                        feature.get("geometry", {}).get("coordinates", [])
                    )

                    if len(coordinates) < 2:
                        continue

                    longitude, latitude = coordinates[:2]

                    address_parts = [
                        properties.get("name"),
                        properties.get("street"),
                        properties.get("district"),
                        properties.get("city"),
                        properties.get("state"),
                        properties.get("country"),
                    ]

                    display_name = ", ".join(
                        dict.fromkeys(
                            part.strip()
                            for part in address_parts
                            if isinstance(part, str) and part.strip()
                        )
                    )

                    add_result(
                        name=properties.get("name"),
                        display_name=display_name,
                        latitude=latitude,
                        longitude=longitude,
                        place_type=properties.get("type"),
                        category=properties.get("osm_value"),
                        provider="Photon",
                    )

                if any(
                    item.get("provider") == "Photon"
                    for item in destinations
                ):
                    if "Photon" not in provider_used:
                        provider_used.append("Photon")

        except HTTPException as exc:

            print(
                "NAVIS: Expanded Photon search failed. "
                f"Error: {exc.detail}"
            )

    # --------------------------------------------------------
    # 4. CACHE SUCCESSFUL SEARCHES
    # --------------------------------------------------------

    if destinations:

        provider_label = " + ".join(provider_used)

        _navigation_cache[cache_key] = {
            "time": time.time(),
            "data": destinations,
            "provider": provider_label,
        }

    else:
        provider_label = "No results"

    return {
        "results": destinations,
        "cached": False,
        "provider": provider_label,
        "search_query": query,
        "message": (
            "Destinations found."
            if destinations
            else (
                "No matching destination was found. "
                "Try the business name with its city or "
                "a nearby landmark."
            )
        ),
        "attribution": "© OpenStreetMap contributors",
    }


# ============================================================
# NAVIGATION: PEDESTRIAN ROUTING
# ============================================================

@app.get("/api/navigation/route")
async def navigation_route(
    origin_lat: float = Query(..., ge=-90, le=90),
    origin_lon: float = Query(..., ge=-180, le=180),
    destination_lat: float = Query(..., ge=-90, le=90),
    destination_lon: float = Query(..., ge=-180, le=180),
    user: User = Depends(current_user),
):
    """
    Calculates a pedestrian route using the FOSSGIS
    OpenStreetMap foot routing service.

    Coordinates returned in geometry are [latitude, longitude]
    pairs, ready for the NAVIS Leaflet map.
    """

    cache_key = (
        f"route:{origin_lat:.5f},{origin_lon:.5f}:"
        f"{destination_lat:.5f},{destination_lon:.5f}"
    )

    cached = _navigation_cache.get(cache_key)

    if cached and time.time() - cached["time"] < 300:
        return {
            **cached["data"],
            "cached": True,
        }

    coordinates = (
        f"{origin_lon},{origin_lat};"
        f"{destination_lon},{destination_lat}"
    )

    url = f"{FOOT_ROUTER_URL}/{coordinates}"

    data = await external_get(
        url,
        {
            "overview": "full",
            "geometries": "geojson",
            "steps": "true",
        },
        "router",
    )

    if data.get("code") != "Ok" or not data.get("routes"):
        raise HTTPException(
            404,
            "No pedestrian route was found between these locations.",
        )

    route = data["routes"][0]

    distance_m = float(route.get("distance", 0))
    duration_s = float(route.get("duration", 0))

    raw_coordinates = (
        route.get("geometry", {}).get("coordinates", [])
    )

    # OSRM GeoJSON coordinates are [longitude, latitude].
    # Leaflet route coordinates are [latitude, longitude].

    geometry = [
        [point[1], point[0]]
        for point in raw_coordinates
        if len(point) >= 2
    ]

    steps = []

    for leg in route.get("legs", []):

        for step in leg.get("steps", []):

            maneuver = step.get("maneuver", {})

            steps.append({
                "instruction": maneuver_instruction(step),
                "distance_m": round(
                    float(step.get("distance", 0)),
                    1,
                ),
                "duration_s": round(
                    float(step.get("duration", 0)),
                    1,
                ),
                "road_name": step.get("name") or "",
                "maneuver_type": maneuver.get("type", ""),
                "modifier": maneuver.get("modifier", ""),
            })

    response = {
        "status": "success",
        "transport_mode": "walking",
        "distance_m": round(distance_m, 1),
        "distance_km": round(distance_m / 1000, 2),
        "duration_s": round(duration_s, 1),
        "duration_min": round(duration_s / 60, 1),
        "geometry": geometry,
        "steps": steps,
        "origin": {
            "latitude": origin_lat,
            "longitude": origin_lon,
        },
        "destination": {
            "latitude": destination_lat,
            "longitude": destination_lon,
        },
        "attribution": "© OpenStreetMap contributors",
        "provider": "FOSSGIS OSRM Foot",
        "notice": (
            "Pedestrian routing is based on mapped data. "
            "It does not guarantee accessible sidewalks, "
            "safe crossings, curb cuts, or obstacle-free paths."
        ),
    }

    _navigation_cache[cache_key] = {
        "time": time.time(),
        "data": response,
    }

    return {
        **response,
        "cached": False,
    }


# ============================================================
# VOICE ASSISTANT
# ============================================================

@app.post("/api/assistant/message")
def assistant_message(
    data: AssistantIn,
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):

    loc = (
        db.query(Location)
        .filter(Location.user_id == user.id)
        .order_by(desc(Location.created_at))
        .first()
    )

    context = location_public(loc) if loc else None

    return respond(data.message, context, data.language)


@app.post("/api/assistant/intent")
def assistant_intent(
    data: AssistantIn,
    user: User = Depends(current_user),
):
    return classify(data.message)


# ============================================================
# EMERGENCY
# ============================================================

@app.post("/api/emergency/sos")
def create_sos(
    data: SosIn,
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):

    if not data.confirmed:
        return {
            "confirmation_required": True,
            "message": "Confirm SOS before creating an event.",
        }

    loc = (
        db.query(Location)
        .filter(Location.user_id == user.id)
        .order_by(desc(Location.created_at))
        .first()
    )

    event = Emergency(
        user_id=user.id,
        latitude=loc.latitude if loc else None,
        longitude=loc.longitude if loc else None,
        message=data.message,
    )

    db.add(event)
    db.commit()
    db.refresh(event)

    return emergency_public(event, user.name)


def emergency_public(e, name=None):
    return {
        "id": e.id,
        "user_id": e.user_id,
        "user_name": name,
        "status": e.status,
        "latitude": e.latitude,
        "longitude": e.longitude,
        "message": e.message,
        "created_at": (
            e.created_at.isoformat()
            if e.created_at
            else None
        ),
        "delivery": (
            "dashboard event only; "
            "no external emergency service contacted"
        ),
    }


@app.get("/api/emergency/history")
def emergency_history(
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):

    return [
        emergency_public(e, user.name)
        for e in (
            db.query(Emergency)
            .filter(Emergency.user_id == user.id)
            .order_by(desc(Emergency.created_at))
            .limit(100)
            .all()
        )
    ]


@app.patch("/api/emergency/{event_id}/resolve")
def resolve_sos(
    event_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):

    event = db.get(Emergency, event_id)

    if not event or event.user_id != user.id:
        raise HTTPException(
            404,
            "Emergency event not found",
        )

    event.status = "resolved"
    db.commit()

    return emergency_public(event, user.name)


# ============================================================
# SAFE ZONES / GEOFENCES
# ============================================================

@app.post("/api/geofences")
def add_geofence(
    data: GeofenceIn,
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):

    fence = Geofence(
        user_id=user.id,
        **data.model_dump(),
    )

    db.add(fence)
    db.commit()
    db.refresh(fence)

    return fence_public(fence)


def fence_public(f):
    return {
        "id": f.id,
        "name": f.name,
        "latitude": f.latitude,
        "longitude": f.longitude,
        "radius_m": f.radius_m,
    }


@app.get("/api/geofences")
def list_geofences(
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):

    return [
        fence_public(f)
        for f in (
            db.query(Geofence)
            .filter(Geofence.user_id == user.id)
            .all()
        )
    ]


@app.delete("/api/geofences/{fence_id}")
def delete_geofence(
    fence_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):

    f = db.get(Geofence, fence_id)

    if not f or f.user_id != user.id:
        raise HTTPException(
            404,
            "Safe zone not found",
        )

    db.delete(f)
    db.commit()

    return {
        "deleted": True,
    }


# ============================================================
# DASHBOARD
# ============================================================

@app.get("/api/dashboard")
def dashboard(
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):

    loc = (
        db.query(Location)
        .filter(Location.user_id == user.id)
        .order_by(desc(Location.created_at))
        .first()
    )

    active = (
        db.query(Emergency)
        .filter(
            Emergency.user_id == user.id,
            Emergency.status == "active",
        )
        .count()
    )

    return {
        "user": user_public(user),
        "device": {
            "name": "NAVIS prototype",
            "status": "SIMULATED / NO HARDWARE CONNECTED",
            "battery": None,
        },
        "location": location_public(loc) if loc else None,
        "active_emergencies": active,
        "simulation_mode": settings.demo_mode,
        "voice_available": "browser capability dependent",
    }
