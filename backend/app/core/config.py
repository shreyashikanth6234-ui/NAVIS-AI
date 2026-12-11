from pydantic_settings import BaseSettings, SettingsConfigDict

class Settings(BaseSettings):
    app_name: str = "NAVIS AI"
    database_url: str = "sqlite:///./navis.db"
    secret_key: str = "development-secret-change-me"
    cors_origins: str = "http://localhost:5173"
    demo_mode: bool = True
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

settings = Settings()
