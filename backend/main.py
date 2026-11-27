"""
QuickYel - Expense Automation Platform
Main FastAPI Application - Google Native Stack
"""

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from contextlib import asynccontextmanager
import logging

from config import settings
from services.resilient_ai import (
    PRIMARY_MODEL,
    FALLBACK_MODEL,
    bind_client_retry_attempt,
    get_ai_health,
    reset_client_retry_attempt,
)
from database import init_db
from routers import auth, expenses, users, export, cards, process, revenue, bank_import, factoring

# Configure logging
logging.basicConfig(
    level=logging.INFO if settings.debug else logging.WARNING,
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s"
)
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Application lifespan handler."""
    # Startup
    logger.info("Starting QuickYel API - Google Native Stack")
    
    # Setup Google Cloud credentials (for Railway deployment)
    from config import setup_google_credentials
    creds_path = setup_google_credentials()
    if creds_path:
        logger.info(f"Google Cloud credentials configured: {creds_path}")
    else:
        logger.warning("Google Cloud credentials not configured")
    
    logger.info(f"Project: {settings.google_cloud_project}")
    logger.info(f"GCS Bucket: {settings.gcs_bucket_name}")
    logger.info(f"Gemini API: {'Configured' if settings.gemini_api_key else 'NOT CONFIGURED'}")
    logger.info(f"Vision Monthly Limit: {settings.vision_monthly_limit}")
    logger.info(f"CORS Origins: {settings.cors_origins_list}")
    
    try:
        await init_db()
        logger.info("Database initialized")
    except Exception as e:
        # Primary app data lives in Firebase Firestore; do not crash the whole API
        # server if optional/legacy PostgreSQL is sleeping, unreachable, or resetting SSL.
        logger.error(f"Database initialization skipped after error (non-fatal): {type(e).__name__}: {e}")
    
    # Pre-initialize Google services after credentials are set up
    # This ensures services are ready and any errors are caught early
    try:
        from services.ocr_service import get_ocr_service
        from services.gemini_service import get_gemini_service
        from services.storage_service import get_storage_service
        
        # Initialize services (lazy initialization will create them)
        ocr_svc = get_ocr_service()
        gemini_svc = get_gemini_service()
        storage_svc = get_storage_service()
        
        logger.info("Google services initialized successfully")
    except Exception as e:
        logger.error(f"Failed to initialize Google services: {str(e)}")
        logger.warning("Services will be initialized on first use (lazy initialization)")
    
    yield
    
    # Shutdown
    logger.info("Shutting down QuickYel API")


app = FastAPI(
    title="QuickYel API",
    description="""
    Expense Automation Platform for Canadian Logistics
    
    **Google Native Stack:**
    - Google Cloud Vision (OCR)
    - Google Gemini 1.5 Flash (AI Parser)
    - Google Cloud Storage (Receipt Images)
    - Bank of Canada API (Currency Conversion)
    """,
    version="2.0.0",
    lifespan=lifespan
)

# CORS Middleware
# Allow all origins in debug mode, otherwise use configured origins
cors_origins = ["*"] if settings.debug else settings.cors_origins_list

app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["*"],
)


@app.middleware("http")
async def ai_client_retry_scope(request: Request, call_next):
    """
    X-Client-Retry-Attempt: reduces backend AI retry depth when the client is already
    retrying (pairs with fetchJsonWithRetry) to limit worst-case Gemini calls.
    """
    raw = request.headers.get("x-client-retry-attempt", "0")
    try:
        n = int(raw)
    except ValueError:
        n = 0
    n = max(0, min(n, 8))
    token = bind_client_retry_attempt(n)
    try:
        return await call_next(request)
    finally:
        reset_client_retry_attempt(token)


# Include routers
app.include_router(auth.router, prefix="/api/auth", tags=["Authentication"])
app.include_router(users.router, prefix="/api/users", tags=["Users"])
app.include_router(expenses.router, prefix="/api/expenses", tags=["Expenses"])
app.include_router(cards.router, prefix="/api/cards", tags=["Cards"])
app.include_router(export.router, prefix="/api/export", tags=["Export"])
app.include_router(process.router, prefix="/api/process-receipt", tags=["Process Receipt"])
app.include_router(revenue.router, prefix="/api/process-rate-confirmation", tags=["Process Rate Confirmation"])
app.include_router(bank_import.router, prefix="/api/bank-import", tags=["Bank Import"])
app.include_router(factoring.router, prefix="/api/factoring", tags=["Factoring Reports"])


@app.get("/")
async def root():
    """Root endpoint."""
    return {
        "message": "QuickYel API - Google Native Stack",
        "version": "2.1.0",
        "docs": "/docs",
        "stack": {
            "vision_ai": PRIMARY_MODEL,
            "fallback_ai": FALLBACK_MODEL,
            "storage": "Firebase / Google Cloud Storage",
            "currency": "Bank of Canada API",
        },
    }


@app.get("/health")
async def health_check():
    """Health check endpoint including AI model & circuit breaker status."""
    ai_health = get_ai_health()
    return {
        "status": "healthy",
        "project": settings.google_cloud_project,
        "gemini_configured": bool(settings.gemini_api_key),
        "ai": ai_health,
    }
