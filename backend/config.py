import os

from dotenv import load_dotenv


load_dotenv()


class Config:
    DATABASE_URL = os.getenv("DATABASE_URL", "")
    CORS_ORIGINS = os.getenv("CORS_ORIGINS", "*")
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
