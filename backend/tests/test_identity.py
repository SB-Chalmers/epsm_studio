# SPDX-License-Identifier: MIT
import pytest

from accounts.identity import account_for_identity
from accounts.models import ExternalIdentity, User

IDP = "https://idp.example.org/metadata"


@pytest.mark.django_db
def test_first_sign_in_creates_an_account_and_later_ones_reuse_it():
    first = account_for_identity(IDP, "alex@example.org", email="alex@example.org", display_name="Alex Lind")
    again = account_for_identity(IDP, "alex@example.org", display_name="Alex L.")
    assert first.pk == again.pk
    assert User.objects.count() == 1
    again.refresh_from_db()
    assert again.display_name == "Alex L."
    assert again.email == "alex@example.org"
    assert not again.has_usable_password()
    assert ExternalIdentity.objects.get().last_sign_in_at is not None


@pytest.mark.django_db
def test_same_subject_at_another_idp_is_another_account():
    a = account_for_identity(IDP, "sam")
    b = account_for_identity("https://other.example.org", "sam")
    assert a.pk != b.pk


@pytest.mark.django_db
@pytest.mark.parametrize("issuer,subject", [("", "x"), (IDP, "  ")])
def test_identity_needs_issuer_and_subject(issuer, subject):
    with pytest.raises(ValueError):
        account_for_identity(issuer, subject)
