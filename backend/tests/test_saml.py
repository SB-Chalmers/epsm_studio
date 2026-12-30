# SPDX-License-Identifier: MIT
from types import SimpleNamespace

import pytest
from django.conf import settings
from django.test import override_settings

from accounts.models import ExternalIdentity
from accounts.saml import StudioSaml2Backend, subject_of
from accounts.saml_config import saml_config

IDP = "https://idp.example.org/metadata"


def test_saml_is_off_without_metadata():
    assert saml_config({}, deployed=False, debug=False) is None


def test_saml_config_comes_from_the_environment(tmp_path):
    env = {"STUDIO_SAML_IDP_METADATA": IDP, "STUDIO_PUBLIC_URL": "https://studio.example.org/"}
    config = saml_config(env, deployed=False, debug=False)
    assert config["entityid"] == "https://studio.example.org/saml/metadata/"
    assert config["metadata"] == {"remote": [{"url": IDP}]}
    sp = config["service"]["sp"]
    assert sp["endpoints"]["assertion_consumer_service"][0][0] == "https://studio.example.org/saml/acs/"
    assert sp["endpoints"]["single_logout_service"][0][0] == "https://studio.example.org/saml/sls/"
    assert sp["want_assertions_signed"] is True
    assert config["signing_algorithm"].endswith("#rsa-sha256") and config["digest_algorithm"].endswith("#sha256")
    assert sp["authn_requests_signed"] is False

    local = saml_config({"STUDIO_SAML_IDP_METADATA": str(tmp_path / "idp.xml")}, deployed=False, debug=False)
    assert local["metadata"] == {"local": [str(tmp_path / "idp.xml")]}


def test_deployed_saml_needs_a_signing_key():
    with pytest.raises(ValueError, match="STUDIO_SAML_SP_KEY_FILE"):
        saml_config({"STUDIO_SAML_IDP_METADATA": IDP}, deployed=True, debug=False)
    env = {"STUDIO_SAML_IDP_METADATA": IDP, "STUDIO_SAML_SP_KEY_FILE": "/k", "STUDIO_SAML_SP_CERT_FILE": "/c"}
    config = saml_config(env, deployed=True, debug=False)
    assert config["service"]["sp"]["authn_requests_signed"] is True
    assert config["key_file"] == "/k"


def test_the_default_subject_is_the_one_chalmers_sends():
    assert settings.STUDIO_SAML_SUBJECT == "subject-id"
    assert subject_of({}, {"subject-id": ["alex@example.org"]}, settings.STUDIO_SAML_SUBJECT) == "alex@example.org"


def test_subject_from_attribute_or_name_id():
    info = {"name_id": SimpleNamespace(text=" persistent-123 ")}
    assert (
        subject_of(info, {"eduPersonPrincipalName": ["alex@example.org"]}, "eduPersonPrincipalName")
        == "alex@example.org"
    )
    assert subject_of(info, {}, "name_id") == "persistent-123"
    assert subject_of(info, {}, "eduPersonPrincipalName") == ""


def session_info(subject="alex@example.org", **extra):
    ava = {"eduPersonPrincipalName": [subject], "mail": ["alex@example.org"], "displayName": ["Alex Lind"], **extra}
    return {"issuer": IDP, "ava": ava, "name_id": SimpleNamespace(text="nid")}


@pytest.mark.django_db
@override_settings(
    STUDIO_SAML_SUBJECT="eduPersonPrincipalName", STUDIO_SAML_EMAIL="mail", STUDIO_SAML_NAME="displayName"
)
def test_backend_signs_in_through_the_external_identity():
    backend = StudioSaml2Backend()
    user = backend.authenticate(None, session_info=session_info(), attribute_mapping={})
    assert user.email == "alex@example.org" and user.display_name == "Alex Lind"
    again = backend.authenticate(None, session_info=session_info(mail=["new@example.org"]), attribute_mapping={})
    assert again.pk == user.pk and again.email == "new@example.org"
    assert ExternalIdentity.objects.get(user=user).issuer == IDP


@pytest.mark.django_db
@override_settings(
    STUDIO_SAML_SUBJECT="eduPersonPrincipalName", STUDIO_SAML_EMAIL="mail", STUDIO_SAML_NAME="displayName"
)
def test_backend_refuses_an_assertion_without_a_subject():
    info = session_info()
    info["ava"].pop("eduPersonPrincipalName")
    assert StudioSaml2Backend().authenticate(None, session_info=info, attribute_mapping={}) is None
    assert StudioSaml2Backend().authenticate(None, session_info=None, attribute_mapping={}) is None


def test_sign_in_options_without_saml(client):
    assert client.get("/api/sign-in").json() == {"saml": None, "development": True}
