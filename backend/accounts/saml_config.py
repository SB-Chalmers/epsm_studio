# SPDX-License-Identifier: MIT
"""Build the pysaml2 configuration from environment variables.

Kept apart from ``accounts.saml`` so that settings can import it before Django
is set up.
"""

from __future__ import annotations

import shutil
from collections.abc import Mapping
from typing import Any

from saml2 import BINDING_HTTP_POST, BINDING_HTTP_REDIRECT
from saml2.xmldsig import DIGEST_SHA256, SIG_RSA_SHA256

NAME_ID = "name_id"


def saml_config(env: Mapping[str, str], *, deployed: bool, debug: bool) -> dict[str, Any] | None:
    """Return the pysaml2 configuration, or ``None`` when SAML is not set up.

    SAML is set up when ``STUDIO_SAML_IDP_METADATA`` names the provider's
    metadata, as an ``http(s)://`` URL or a file path. On staging and
    production the service provider's key and certificate are required, and
    requests and assertions are signed.
    """
    metadata = env.get("STUDIO_SAML_IDP_METADATA", "").strip()
    if not metadata:
        return None
    base = env.get("STUDIO_PUBLIC_URL", "http://localhost:8080").rstrip("/")
    key_file = env.get("STUDIO_SAML_SP_KEY_FILE", "")
    cert_file = env.get("STUDIO_SAML_SP_CERT_FILE", "")
    if deployed and not (key_file and cert_file):
        raise ValueError("Set STUDIO_SAML_SP_KEY_FILE and STUDIO_SAML_SP_CERT_FILE for SAML on staging and production.")
    signed = bool(key_file and cert_file)
    remote = metadata.startswith(("http://", "https://"))
    config: dict[str, Any] = {
        "xmlsec_binary": env.get("STUDIO_SAML_XMLSEC", "") or shutil.which("xmlsec1") or "/usr/bin/xmlsec1",
        "entityid": env.get("STUDIO_SAML_ENTITY_ID", f"{base}/saml/metadata/"),
        "allow_unknown_attributes": True,
        # pysaml2's own default is SHA-1, which identity providers may refuse.
        "signing_algorithm": SIG_RSA_SHA256,
        "digest_algorithm": DIGEST_SHA256,
        "service": {
            "sp": {
                "name": "EPSM Studio",
                "endpoints": {
                    "assertion_consumer_service": [(f"{base}/saml/acs/", BINDING_HTTP_POST)],
                    "single_logout_service": [(f"{base}/saml/sls/", BINDING_HTTP_REDIRECT)],
                },
                "allow_unsolicited": False,
                "authn_requests_signed": signed,
                "logout_requests_signed": signed,
                "want_assertions_signed": True,
                "want_response_signed": False,
            }
        },
        "metadata": {"remote": [{"url": metadata}]} if remote else {"local": [metadata]},
        "debug": debug,
    }
    if signed:
        config["key_file"] = key_file
        config["cert_file"] = cert_file
        config["encryption_keypairs"] = [{"key_file": key_file, "cert_file": cert_file}]
    return config
