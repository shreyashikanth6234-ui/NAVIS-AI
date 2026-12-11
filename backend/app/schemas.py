from pydantic import BaseModel, Field
class RegisterIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    email: str = Field(min_length=5, max_length=255)
    password: str = Field(min_length=8, max_length=128)
    role: str = "user"
class LoginIn(BaseModel): email: str; password: str
class LocationIn(BaseModel):
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    accuracy: float = Field(default=10, ge=0, le=10000)
    source: str = "browser"
    mode: str = "real"
    speed: float | None = Field(default=None, ge=0)
class AssistantIn(BaseModel):
    message: str = Field(min_length=1, max_length=1000)
    language: str = Field(default="en", pattern="^(en|hi|bn)$")
class SosIn(BaseModel): confirmed: bool = False; message: str = "SOS requested"
class GeofenceIn(BaseModel): name: str; latitude: float = Field(ge=-90, le=90); longitude: float = Field(ge=-180, le=180); radius_m: float = Field(default=150, ge=20, le=5000)
