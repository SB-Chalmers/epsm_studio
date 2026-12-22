# SPDX-License-Identifier: MIT
"""Studio accounts and the external identities that sign in to them."""

from django.contrib.auth.models import AbstractUser
from django.db import models


class User(AbstractUser):
    """A Studio account. Studio never stores a password for IdP sign-in."""

    display_name = models.CharField(max_length=200, blank=True)
    density = models.CharField(
        max_length=20, default="comfortable", choices=[("comfortable", "comfortable"), ("compact", "compact")]
    )
    reduced_motion = models.BooleanField(default=False)
    # Most cases one run may have; empty means STUDIO_MAX_CASES_PER_RUN. Set with `manage.py run_limit`.
    max_cases_per_run = models.PositiveIntegerField(null=True, blank=True)

    @property
    def case_limit(self) -> int:
        """The most cases this account may run at once."""
        from django.conf import settings

        return self.max_cases_per_run or settings.STUDIO_MAX_CASES_PER_RUN


class ExternalIdentity(models.Model):
    """One identity provider's stable subject for a user.

    ``issuer`` is the IdP entity ID and ``subject`` its stable, scoped
    identifier for the person (for example eduPersonPrincipalName or a pairwise ID).
    """

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="identities")
    issuer = models.CharField(max_length=500)
    subject = models.CharField(max_length=500)
    created_at = models.DateTimeField(auto_now_add=True)
    last_sign_in_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["issuer", "subject"], name="unique_identity")]

    def __str__(self) -> str:
        return f"{self.subject} at {self.issuer}"
