# SPDX-License-Identifier: MIT
"""Liveness and readiness checks for the container platform and the proxy."""

from django.db import DatabaseError, connection
from django.db.migrations.executor import MigrationExecutor
from django.http import JsonResponse
from django.views.decorators.http import require_GET


@require_GET
def health(request):
    """The process is up. Says nothing about the database."""
    return JsonResponse({"status": "ok"})


@require_GET
def ready(request):
    """The database answers and every migration has been applied."""
    try:
        executor = MigrationExecutor(connection)
        pending = executor.migration_plan(executor.loader.graph.leaf_nodes())
    except DatabaseError:
        return JsonResponse({"status": "unavailable", "reason": "The database can't be reached."}, status=503)
    if pending:
        return JsonResponse(
            {"status": "unavailable", "reason": f"{len(pending)} migrations are not applied yet."}, status=503
        )
    return JsonResponse({"status": "ready"})
