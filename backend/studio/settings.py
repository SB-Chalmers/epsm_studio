# SPDX-License-Identifier: MIT
"""Studio backend settings, read from environment variables only.

``STUDIO_ENV`` is one of ``development``, ``test``, ``staging`` or ``production``.
Staging and production refuse to start without a secret key, allowed hosts and a
database URL, so a missing variable fails loudly instead of falling back.
"""

import os
from pathlib import Path

import dj_database_url
from django.core.exceptions import ImproperlyConfigured

BASE_DIR = Path(__file__).resolve().parent.parent
ENVIRONMENTS = {"development", "test", "staging", "production"}
STUDIO_ENV = os.environ.get("STUDIO_ENV", "development")
if STUDIO_ENV not in ENVIRONMENTS:
    raise ImproperlyConfigured(f"STUDIO_ENV must be one of {sorted(ENVIRONMENTS)}, not {STUDIO_ENV!r}")
DEPLOYED = STUDIO_ENV in {"staging", "production"}


def required(name: str, local_default: str) -> str:
    """Return an environment variable, required on staging and production."""
    value = os.environ.get(name)
    if value:
        return value
    if DEPLOYED:
        raise ImproperlyConfigured(f"Set {name} for {STUDIO_ENV}.")
    return local_default


SECRET_KEY = required("DJANGO_SECRET_KEY", "development-only-insecure-key")
DEBUG = STUDIO_ENV == "development"
ALLOWED_HOSTS = [
    h.strip() for h in required("DJANGO_ALLOWED_HOSTS", "localhost,127.0.0.1,backend").split(",") if h.strip()
]
CSRF_TRUSTED_ORIGINS = [o.strip() for o in os.environ.get("DJANGO_CSRF_TRUSTED_ORIGINS", "").split(",") if o.strip()]

INSTALLED_APPS = [
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "accounts",
    "health",
    "workspace",
]
MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]
ROOT_URLCONF = "studio.urls"
WSGI_APPLICATION = "studio.wsgi.application"
TEMPLATES = []

DATABASES = {
    "default": dj_database_url.parse(
        required("DATABASE_URL", "postgres://studio:studio@localhost:5432/studio"),
        conn_max_age=60,
        conn_health_checks=True,
    )
}
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"
AUTH_USER_MODEL = "accounts.User"

LANGUAGE_CODE = "en-gb"
TIME_ZONE = "Europe/Stockholm"
USE_I18N = False
USE_TZ = True

# The HTTPS proxy in front of the backend terminates TLS.
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
SESSION_COOKIE_SECURE = DEPLOYED
CSRF_COOKIE_SECURE = DEPLOYED
SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SAMESITE = "Lax"
SECURE_CONTENT_TYPE_NOSNIFF = True
X_FRAME_OPTIONS = "DENY"

LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "handlers": {"console": {"class": "logging.StreamHandler"}},
    "root": {"handlers": ["console"], "level": os.environ.get("STUDIO_LOG_LEVEL", "INFO")},
}
