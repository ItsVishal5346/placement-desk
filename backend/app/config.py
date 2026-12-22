from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    environment: Literal["development", "test", "production"] = "development"
    database_url: str
    jwt_secret: str = Field(min_length=32)
    token_minutes: int = Field(default=120, ge=5, le=1440)
    frontend_origin: str = "http://localhost:5173"
    storage_dir: Path = Path("storage")
    max_upload_bytes: int = Field(default=5 * 1024 * 1024, ge=1024, le=30 * 1024 * 1024)
    campus_timezone: str = "Asia/Kolkata"
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_sender: str = ""
    smtp_mode: Literal["starttls", "ssl", "plain"] = "starttls"

    @model_validator(mode="after")
    def validate_production(self):
        if self.environment == "production":
            if self.jwt_secret.startswith("REPLACE_"):
                raise ValueError("Generate a unique JWT signing secret for production.")
            if not self.database_url.startswith("postgresql+psycopg://"):
                raise ValueError("Production requires PostgreSQL via psycopg.")
            if not self.frontend_origin.startswith("https://"):
                raise ValueError("Production requires an HTTPS frontend origin.")
            if self.smtp_host and self.smtp_mode == "plain":
                raise ValueError("Production SMTP requires TLS.")
        return self


@lru_cache
def settings() -> Settings:
    return Settings()

