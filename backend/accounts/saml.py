# SPDX-License-Identifier: MIT
"""SAML 2.0 sign-in with djangosaml2, configured only from environment variables.

Nothing here names a particular identity provider. ``saml_config.saml_config()``
builds the pysaml2 configuration from ``STUDIO_SAML_*`` variables, and
``StudioSaml2Backend`` turns a validated assertion into a Studio account through
``account_for_identity``, keyed on the provider's entity ID and a stable subject.
"""

from __future__ import annotations

import logging
from collections.abc import Mapping
from typing import Any

from djangosaml2.backends import Saml2Backend

from .identity import account_for_identity
from .saml_config import NAME_ID

logger = logging.getLogger(__name__)


def first_value(attributes: Mapping[str, Any], name: str) -> str:
    """Return the first value of a SAML attribute, or an empty string."""
    values = attributes.get(name) or []
    if isinstance(values, str):
        return values.strip()
    return str(values[0]).strip() if values else ""


def subject_of(session_info: Mapping[str, Any], attributes: Mapping[str, Any], attribute: str) -> str:
    """Return the stable subject: a named attribute, or the NameID itself."""
    if attribute == NAME_ID:
        name_id = session_info.get("name_id")
        return str(getattr(name_id, "text", "") or "").strip()
    return first_value(attributes, attribute)


class StudioSaml2Backend(Saml2Backend):
    """Sign in through an external identity instead of djangosaml2's username lookup.

    The account is found by (IdP entity ID, subject), so the same person keeps
    the same account even if their email or name changes at the provider.
    """

    def authenticate(
        self,
        request,
        session_info=None,
        attribute_mapping=None,
        create_unknown_user=True,
        assertion_info=None,
        **kwargs,
    ):
        if not session_info or "ava" not in session_info:
            return None
        from django.conf import settings

        issuer = session_info["issuer"]
        attributes = self.clean_attributes(session_info["ava"], issuer)
        if not self.is_authorized(attributes, attribute_mapping or {}, issuer, assertion_info):
            logger.warning(
                "SAML sign-in from %s was not authorised",
                issuer,
                extra={"epsm_event": "studio.sign_in.refused", "epsm_context": {"issuer": issuer}},
            )
            return None
        subject = subject_of(session_info, attributes, settings.STUDIO_SAML_SUBJECT)
        if not subject:
            logger.error(
                "SAML sign-in from %s had no %s",
                issuer,
                settings.STUDIO_SAML_SUBJECT,
                extra={
                    "epsm_event": "studio.sign_in.no_subject",
                    "epsm_context": {"issuer": issuer},
                    "epsm_details": {"attribute": settings.STUDIO_SAML_SUBJECT},
                },
            )
            return None
        user = account_for_identity(
            issuer,
            subject,
            email=first_value(attributes, settings.STUDIO_SAML_EMAIL),
            display_name=first_value(attributes, settings.STUDIO_SAML_NAME),
        )
        return user if self.user_can_authenticate(user) else None
