# SPDX-License-Identifier: MIT
"""Find or create the account for a validated external identity."""

from uuid import uuid4

from django.db import transaction
from django.utils import timezone

from .models import ExternalIdentity, User


@transaction.atomic
def account_for_identity(issuer: str, subject: str, *, email: str = "", display_name: str = "") -> User:
    """Return the account for ``subject`` at ``issuer``, creating it on first sign-in.

    Call this only after the identity provider's response has been validated.
    Later sign-ins reuse the same account and refresh its email and name.
    """
    issuer, subject = issuer.strip(), subject.strip()
    if not issuer or not subject:
        raise ValueError("An external identity needs both an issuer and a subject.")
    identity = ExternalIdentity.objects.select_for_update().filter(issuer=issuer, subject=subject).first()
    if identity is None:
        user = User.objects.create_user(username=f"user-{uuid4().hex[:16]}")
        user.set_unusable_password()
        identity = ExternalIdentity(user=user, issuer=issuer, subject=subject)
    user = identity.user
    if email:
        user.email = email
    if display_name:
        user.display_name = display_name
    user.save()
    identity.last_sign_in_at = timezone.now()
    identity.save()
    return user
