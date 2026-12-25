"""Runtime configuration. Credentials are never returned or logged."""
import os
import secrets
from dotenv import load_dotenv

load_dotenv()


def configured_key(name: str) -> str:
    value = os.getenv(name, "").strip()
    if value.lower().startswith(("your-", "your_", "replace", "generate-")):
        return ""
    return value


class Settings:
    PROJECT_NAME = "Roundcraft"
    VERSION = "1.0.0"
    PRODUCTION = (
        os.getenv("APP_ENV", "").lower() == "production"
        or os.getenv("NODE_ENV", "").lower() == "production"
        or os.getenv("RENDER", "").lower() == "true"
    )
    DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./prepmate.db")
    SECRET_KEY = configured_key("SECRET_KEY")
    if PRODUCTION and (len(SECRET_KEY) < 32 or len(set(SECRET_KEY)) < 10 or SECRET_KEY.startswith("prepmate-secret")):
        raise ValueError("Production requires a unique SECRET_KEY of at least 32 characters")
    SECRET_KEY = SECRET_KEY or secrets.token_urlsafe(48)
    ALGORITHM = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES = 60
    JWT_ISSUER = "roundcraft"
    JWT_AUDIENCE = "roundcraft-api"
    GEMINI_API_KEY = configured_key("GEMINI_API_KEY")
    GROQ_API_KEY = configured_key("GROQ_API_KEY")
    OPENROUTER_API_KEY = configured_key("OPENROUTER_API_KEY")
    CEREBRAS_API_KEY = configured_key("CEREBRAS_API_KEY")
    GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite")
    GROQ_MODEL = os.getenv("GROQ_MODEL", "openai/gpt-oss-120b")
    OPENROUTER_MODEL = os.getenv("OPENROUTER_MODEL", "openai/gpt-oss-120b:free")
    CEREBRAS_MODEL = os.getenv("CEREBRAS_MODEL", "llama3.1-8b")
    UPLOAD_DIR = os.getenv("UPLOAD_DIR", "./uploads")  # legacy cleanup only
    MAX_FILE_SIZE = 5 * 1024 * 1024
    MAX_REQUEST_SIZE = MAX_FILE_SIZE + 128 * 1024
    AI_DEADLINE_SECONDS = 45
    AI_ATTEMPT_SECONDS = 12
    AI_DAILY_LIMIT = int(os.getenv("AI_DAILY_LIMIT", "50"))
    AI_GLOBAL_DAILY_LIMIT = int(os.getenv("AI_GLOBAL_DAILY_LIMIT", "500"))
    if not 1 <= AI_DAILY_LIMIT <= 1000:
        raise ValueError("AI_DAILY_LIMIT must be between 1 and 1000")
    if not 1 <= AI_GLOBAL_DAILY_LIMIT <= 100000:
        raise ValueError("AI_GLOBAL_DAILY_LIMIT must be between 1 and 100000")
    ALLOWED_ORIGINS = [
        origin.strip() for origin in os.getenv(
            "ALLOWED_ORIGINS",
            "http://localhost:5173,http://localhost:5174,http://localhost:3000,http://127.0.0.1:5173",
        ).split(",") if origin.strip()
    ]
    if "*" in ALLOWED_ORIGINS:
        raise ValueError("Wildcard CORS origins are not supported")


settings = Settings()
