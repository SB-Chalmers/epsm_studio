# SPDX-License-Identifier: MIT
"""Remove a run's files when the run is deleted.

A run is deleted with its study, project or account. Its directory holds the
prepared cases and their results, about 12 MB per case, so leaving it behind
would fill the disk.
"""

from __future__ import annotations

import shutil

from django.db import transaction
from django.db.models.signals import post_delete
from django.dispatch import receiver

from .models import Run


@receiver(post_delete, sender=Run)
def remove_run_files(sender, instance: Run, **kwargs) -> None:
    from .runner import run_directory

    directory = run_directory(instance)
    transaction.on_commit(lambda: shutil.rmtree(directory, ignore_errors=True))
