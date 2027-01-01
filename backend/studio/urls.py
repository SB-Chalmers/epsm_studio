# SPDX-License-Identifier: MIT
from django.conf import settings
from django.urls import include, path
from djangosaml2.views import LogoutView

from catalogue.api import api as open_catalogue
from health import views as health
from workspace.api import api

urlpatterns = [
    path("api/health", health.health, name="health"),
    path("api/ready", health.ready, name="ready"),
    # The open catalogue first: /api/constructions/ is everyone's, /api/constructions a user's own.
    path("api/", open_catalogue.urls),
    path("api/", api.urls),
]

if settings.SAML_CONFIG is not None:
    # Chalmers has epsm.chalmers.se registered with these addresses, and with sls/ for logout.
    urlpatterns += [
        path("saml/sls/", LogoutView.as_view(), name="saml2_sls"),
        path("saml/", include("djangosaml2.urls")),
    ]
