# SPDX-License-Identifier: MIT
from django.conf import settings
from django.urls import include, path

from health import views as health
from workspace.api import api

urlpatterns = [
    path("api/health", health.health, name="health"),
    path("api/ready", health.ready, name="ready"),
    path("api/", api.urls),
]

if settings.SAML_CONFIG is not None:
    urlpatterns.append(path("saml2/", include("djangosaml2.urls")))
