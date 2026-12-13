from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_name: str = "SUCHAK Agricultural Market Intelligence API"
    app_env: str = "development"
    database_url: str = "sqlite:///./suchak.db"
    gemini_api_key: str = ""
    data_gov_api_key: str = ""
    allowed_origins: str = "http://localhost:3000,http://localhost:5173"

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")


settings = Settings()
