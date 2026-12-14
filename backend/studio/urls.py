# SPDX-License-Identifier: MIT
from django.urls import path

from health import views as health

urlpatterns = [
    path("api/health", health.health, name="health"),
    path("api/ready", health.ready, name="ready"),
]
