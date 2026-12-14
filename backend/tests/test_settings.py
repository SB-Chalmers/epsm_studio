# SPDX-License-Identifier: MIT
import subprocess
import sys


def load_settings(env):
    """Import the settings in a fresh interpreter with only the given variables."""
    return subprocess.run(
        [sys.executable, "-c", "import studio.settings as s; print(s.DEBUG, s.SESSION_COOKIE_SECURE)"],
        env={"PATH": "", **env},
        capture_output=True,
        text=True,
        cwd=".",
        check=False,
    )


def test_staging_refuses_to_start_without_secrets():
    result = load_settings({"STUDIO_ENV": "staging"})
    assert result.returncode != 0
    assert "Set DJANGO_SECRET_KEY for staging." in result.stderr


def test_production_runs_with_everything_set():
    result = load_settings(
        {
            "STUDIO_ENV": "production",
            "DJANGO_SECRET_KEY": "x" * 50,
            "DJANGO_ALLOWED_HOSTS": "epsm.example.org",
            "DATABASE_URL": "postgres://u:p@db/studio",
            "STUDIO_SAML_IDP_METADATA": "https://idp.example.org/metadata",
            "STUDIO_SAML_SP_KEY_FILE": "/run/secrets/saml.key",
            "STUDIO_SAML_SP_CERT_FILE": "/run/secrets/saml.crt",
        }
    )
    assert result.returncode == 0, result.stderr
    assert result.stdout.split() == ["False", "True"]


def test_unknown_environment_is_refused():
    assert load_settings({"STUDIO_ENV": "prod"}).returncode != 0


def test_production_refuses_to_start_without_saml():
    result = load_settings(
        {
            "STUDIO_ENV": "production",
            "DJANGO_SECRET_KEY": "x" * 50,
            "DJANGO_ALLOWED_HOSTS": "epsm.example.org",
            "DATABASE_URL": "postgres://u:p@db/studio",
        }
    )
    assert result.returncode != 0
    assert "Set STUDIO_SAML_IDP_METADATA for production." in result.stderr
