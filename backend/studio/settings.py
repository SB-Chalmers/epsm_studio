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

from accounts.saml_config import saml_config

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
    "runs",
    "constructions",
    "programmes",
    "procrastinate.contrib.django",
    "djangosaml2",
]
MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "djangosaml2.middleware.SamlSessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]
ROOT_URLCONF = "studio.urls"
WSGI_APPLICATION = "studio.wsgi.application"
# djangosaml2 renders its own pages for the POST binding and sign-in errors.
TEMPLATES = [{"BACKEND": "django.template.backends.django.DjangoTemplates", "APP_DIRS": True}]

DATABASES = {
    "default": dj_database_url.parse(
        required("DATABASE_URL", "postgres://studio:studio@localhost:5432/studio"),
        conn_max_age=60,
        conn_health_checks=True,
    )
}
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"
AUTH_USER_MODEL = "accounts.User"

# ---------------------------------------------------------------- runs
# Runs go through a queue (runs/queues.py) to workers that run
# `python manage.py procrastinate worker`. Limits keep one person from filling it.
STUDIO_RUN_QUEUE = os.environ.get("STUDIO_RUN_QUEUE", "runs.queues.ProcrastinateQueue")
STUDIO_RUN_ENGINE = os.environ.get("STUDIO_RUN_ENGINE", "runs.engine.EpsmWorkflowsEngine")
STUDIO_RUNS_DIR = os.environ.get("STUDIO_RUNS_DIR", str(BASE_DIR / "var" / "runs"))
STUDIO_MAX_ACTIVE_RUNS = int(os.environ.get("STUDIO_MAX_ACTIVE_RUNS", "2"))
# Most cases in one run for every account; raise it for one account with `manage.py run_limit`.
STUDIO_MAX_CASES_PER_RUN = int(os.environ.get("STUDIO_MAX_CASES_PER_RUN", "200"))
STUDIO_CASE_TIMEOUT_SECONDS = float(os.environ.get("STUDIO_CASE_TIMEOUT_SECONDS", "3600"))
# Where smhi2epw keeps the SMHI data it downloads, shared by every run. It must be
# writable by the worker; the default is on the runs volume (backup.sh leaves it out).
STUDIO_WEATHER_CACHE = os.environ.get("STUDIO_WEATHER_CACHE") or str(Path(STUDIO_RUNS_DIR) / "weather-cache")
# Development and test only: an EPW file that stands in for every study's weather,
# for machines that can't reach SMHI (local stacks, the journey smoke test).
STUDIO_WEATHER_EPW = os.environ.get("STUDIO_WEATHER_EPW") or None
if STUDIO_WEATHER_EPW and DEPLOYED:
    raise ImproperlyConfigured(f"STUDIO_WEATHER_EPW is for development and test, not {STUDIO_ENV}.")
# A run gives its worker to the next waiting run after this long, and carries on
# when its turn comes again, so one large study can't hold a worker for hours.
STUDIO_RUN_SLICE_SECONDS = float(os.environ.get("STUDIO_RUN_SLICE_SECONDS", "120"))
STUDIO_STALLED_AFTER_SECONDS = float(os.environ.get("STUDIO_STALLED_AFTER_SECONDS", "60"))

# ---------------------------------------------------------------- data lake
# The EPSM data lake (epsm_db) behind "Select from map" (lake/api.py): a PostgreSQL
# address with an account that can only read. Unset, the map shows made-up examples.
STUDIO_LAKE_URL = os.environ.get("STUDIO_LAKE_URL") or None

# ---------------------------------------------------------------- sign-in
# SAML 2.0 (accounts/saml.py). Set STUDIO_SAML_IDP_METADATA to turn it on; it is
# required on staging and production. Development and test can also use the
# example accounts at /api/dev/sign-in.
try:
    SAML_CONFIG = saml_config(os.environ, deployed=DEPLOYED, debug=DEBUG)
except ValueError as error:
    raise ImproperlyConfigured(str(error)) from error
if DEPLOYED and SAML_CONFIG is None:
    raise ImproperlyConfigured(f"Set STUDIO_SAML_IDP_METADATA for {STUDIO_ENV}.")
STUDIO_SAML_SUBJECT = os.environ.get("STUDIO_SAML_SUBJECT_ATTRIBUTE", "subject-id")
STUDIO_SAML_EMAIL = os.environ.get("STUDIO_SAML_EMAIL_ATTRIBUTE", "mail")
STUDIO_SAML_NAME = os.environ.get("STUDIO_SAML_NAME_ATTRIBUTE", "displayName")
AUTHENTICATION_BACKENDS = ["django.contrib.auth.backends.ModelBackend"]
if SAML_CONFIG is not None:
    AUTHENTICATION_BACKENDS.append("accounts.saml.StudioSaml2Backend")
SAML_ATTRIBUTE_MAPPING: dict[str, tuple[str, ...]] = {}
SAML_DEFAULT_BINDING = "urn:oasis:names:tc:SAML:2.0:bindings:HTTP-Redirect"
SAML_SESSION_COOKIE_NAME = "saml_session"
# The provider posts back from another site, so the SAML session cookie must be
# SameSite=None (which needs HTTPS) when deployed. Locally both run on localhost.
SAML_SESSION_COOKIE_SAMESITE = "None" if DEPLOYED else "Lax"
# The HTTPS proxy sets the Content-Security-Policy for every response.
SAML_CSP_HANDLER = ""
LOGIN_URL = "/saml/login/"
LOGIN_REDIRECT_URL = "/home"
ACS_DEFAULT_REDIRECT_URL = "/home"
LOGOUT_REDIRECT_URL = "/login"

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
