# SPDX-License-Identifier: MIT
from django.urls import path

from health import views as health
from workspace.api import api

urlpatterns = [
    path("api/health", health.health, name="health"),
    path("api/ready", health.ready, name="ready"),
    path("api/", api.urls),
]
