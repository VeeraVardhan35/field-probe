import os

from dotenv import load_dotenv


BASE_DIR = os.path.dirname(os.path.abspath(__file__))
load_dotenv(os.path.join(BASE_DIR, ".env"))
load_dotenv()


class Config:
    DATABASE_URL = os.getenv("DATABASE_URL", "")
    CORS_ORIGINS = os.getenv("CORS_ORIGINS", "*")
    APP_TIMEZONE = os.getenv("APP_TIMEZONE", "Asia/Kolkata")
    JSON_SORT_KEYS = False

    @classmethod
    def cors_origins(cls):
        if cls.CORS_ORIGINS == "*":
            return "*"
        return [origin.strip() for origin in cls.CORS_ORIGINS.split(",") if origin.strip()]

    @classmethod
    def validate(cls):
        if not cls.DATABASE_URL:
            raise RuntimeError("DATABASE_URL is not set")
