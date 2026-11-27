"""Database configuration and session management."""

from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine, async_sessionmaker
from sqlalchemy.orm import DeclarativeBase
from config import settings
import os
import logging

logger = logging.getLogger(__name__)

# Parse DATABASE_URL and convert to SQLAlchemy async format
# Railway provides: postgresql://user:pass@host:port/dbname
# SQLAlchemy async needs: postgresql+asyncpg://user:pass@host:port/dbname
database_url = settings.database_url

# Railway Internal URL Detection
# Railway provides both internal and public URLs
# Internal URLs are required for service-to-service communication
# Internal URL format: postgresql://...@containers-XXX.railway.app:5432/...
# Public URL format: postgresql://...@public.containers-XXX.railway.app:5432/...
if database_url and "public.containers" in database_url:
    logger.warning("⚠️ WARNING: Using PUBLIC database URL. This may cause connection issues!")
    logger.warning("⚠️ Please use INTERNAL URL from PostgreSQL service Variables tab.")
    logger.warning("⚠️ Internal URL format: postgresql://...@containers-XXX.railway.app:5432/...")

# Check if PostgreSQL URL is provided
is_railway_internal = bool(database_url and "railway.internal" in database_url.lower())

if database_url and ("postgresql://" in database_url or "postgres://" in database_url):
    # Convert postgres:// or postgresql:// to postgresql+asyncpg:// for async SQLAlchemy
    if database_url.startswith("postgres://"):
        database_url = database_url.replace("postgres://", "postgresql+asyncpg://", 1)
    elif "postgresql+asyncpg://" not in database_url:
        database_url = database_url.replace("postgresql://", "postgresql+asyncpg://", 1)

    DATABASE_URL = database_url
    logger.info("Using PostgreSQL database (asyncpg)")
elif database_url and "postgresql+asyncpg://" in database_url:
    DATABASE_URL = database_url
    logger.info("Using PostgreSQL database (asyncpg) - already formatted")
else:
    # Fallback to SQLite for local development/testing
    db_path = os.path.join(os.path.dirname(__file__), "quickyel.db")
    DATABASE_URL = f"sqlite+aiosqlite:///{db_path}"
    logger.warning(f"Using SQLite fallback database: {db_path}")
    logger.warning("⚠️ SQLite is for development only! Use PostgreSQL in production.")

# Database connection pool settings for Railway
# pool_pre_ping: Checks if connection is alive before using (handles Railway sleep mode)
# pool_size: Number of connections to maintain
# max_overflow: Additional connections beyond pool_size
# pool_timeout: Seconds to wait before giving up on getting a connection

# Different pool settings for PostgreSQL vs SQLite
if "sqlite" in DATABASE_URL:
    # SQLite doesn't support connection pooling the same way
    engine = create_async_engine(
        DATABASE_URL,
        echo=settings.debug,
        future=True,
        connect_args={"check_same_thread": False}  # SQLite specific
    )
    logger.info("SQLite engine created (no connection pooling)")
else:
    # PostgreSQL connection pool settings
    # Railway PostgreSQL connections may need SSL configuration
    
    def get_ssl_config() -> dict:
        """Get asyncpg connection arguments for PostgreSQL."""
        ssl_config: dict = {"timeout": 10}
        try:
            lower_url = DATABASE_URL.lower()
            if "ssl=" in lower_url or "sslmode=" in lower_url:
                logger.info("SSL parameters detected in DATABASE_URL")
            elif is_railway_internal or "localhost" in lower_url or "127.0.0.1" in lower_url:
                # Railway private networking (.railway.internal) is already encrypted at the
                # WireGuard mesh layer, and SSL upgrade handshakes often reset with Errno 104.
                ssl_config["ssl"] = False
                logger.info("Internal/local PostgreSQL detected - disabling TLS handshake (ssl=False)")
            elif "railway" in lower_url or "rlwy.net" in lower_url:
                # Railway TCP proxy may reset SSL upgrade if Postgres isn't serving TLS;
                # start with False unless explicitly requested in DATABASE_URL.
                ssl_config["ssl"] = False
                logger.info("Railway proxy PostgreSQL detected - using ssl=False unless specified in URL")
            else:
                ssl_config["ssl"] = "prefer"
                logger.info("External PostgreSQL detected - using ssl=prefer")
        except Exception as e:
            logger.warning(f"Error determining SSL config: {e}, using defaults")
        return ssl_config
    
    # Get SSL config with multiple safety checks
    connect_args = get_ssl_config() or {}  # First safety: or {}
    
    # Additional defensive checks
    if connect_args is None:
        connect_args = {}
    if not isinstance(connect_args, dict):
        logger.error(f"connect_args is not a dict: {type(connect_args)}, converting to empty dict")
        connect_args = {}
    
    # Prepare engine arguments
    engine_kwargs = {
        "url": DATABASE_URL,
        "echo": settings.debug,
        "future": True,
        "pool_pre_ping": True,  # Reconnect if connection is dead (important for Railway)
        "pool_size": 5,  # Maintain 5 connections
        "max_overflow": 10,  # Allow up to 10 additional connections
        "pool_timeout": 30,  # Wait 30 seconds for a connection
        "pool_recycle": 3600,  # Recycle connections after 1 hour
    }
    
    # Only add connect_args if it's a non-empty dict
    # SQLAlchemy accepts empty dict, but it's cleaner to omit if empty
    if connect_args and isinstance(connect_args, dict) and len(connect_args) > 0:
        engine_kwargs["connect_args"] = connect_args
        logger.info(f"Adding connect_args to engine: {connect_args}")
    else:
        logger.info("No connect_args needed, using default connection settings")
    
    # Create engine with guaranteed safe arguments
    engine = create_async_engine(**engine_kwargs)
    
    ssl_mode = connect_args.get("ssl", "default") if isinstance(connect_args, dict) else "default"
    logger.info(f"PostgreSQL engine created with connection pooling (SSL: {ssl_mode})")

AsyncSessionLocal = async_sessionmaker(
    engine,
    class_=AsyncSession,
    expire_on_commit=False
)


class Base(DeclarativeBase):
    """Base class for all models."""
    pass


async def init_db():
    """Initialize database tables with retry so transient DB wakeups don't fail."""
    import asyncio

    last_err = None
    for attempt in range(1, 4):
        try:
            async with engine.begin() as conn:
                await conn.run_sync(Base.metadata.create_all)
            return
        except Exception as e:
            last_err = e
            logger.warning(f"Database init attempt {attempt}/3 failed: {type(e).__name__}: {e}")
            if attempt < 3:
                await asyncio.sleep(1.5 * attempt)
    if last_err:
        raise last_err


async def get_db():
    """Dependency to get database session."""
    async with AsyncSessionLocal() as session:
        try:
            yield session
            await session.commit()
        except Exception:
            await session.rollback()
            raise
        finally:
            await session.close()

