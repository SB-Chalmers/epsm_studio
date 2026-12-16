# SPDX-License-Identifier: MIT
"""Show or change how many cases one run may have, per account.

    manage.py run_limit                          # every account with its own limit, and the default
    manage.py run_limit alex@chalmers.se         # one account's limit
    manage.py run_limit alex@chalmers.se sam@chalmers.se --set 1000
    manage.py run_limit alex@chalmers.se --default   # back to STUDIO_MAX_CASES_PER_RUN

An account is named by its user name, its email or its sign-in identity (the
IdP subject, such as an eduPersonPrincipalName). The default for everyone is
the STUDIO_MAX_CASES_PER_RUN setting.
"""

from __future__ import annotations

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db.models import Q

from accounts.models import User


def find(name: str) -> User:
    found = list(User.objects.filter(Q(username=name) | Q(email__iexact=name) | Q(identities__subject=name)).distinct())
    if not found:
        raise CommandError(f"No account is called {name!r}. Ask the person to sign in once first.")
    if len(found) > 1:
        raise CommandError(f"{name!r} names more than one account: {', '.join(u.username for u in found)}.")
    return found[0]


class Command(BaseCommand):
    help = "Show or change how many cases one run may have, per account."

    def add_arguments(self, parser):
        parser.add_argument("accounts", nargs="*", help="User names, emails or sign-in identities")
        change = parser.add_mutually_exclusive_group()
        change.add_argument("--set", type=int, metavar="CASES", help="The most cases one run of theirs may have")
        change.add_argument("--default", action="store_true", help="Use STUDIO_MAX_CASES_PER_RUN again")

    def handle(self, *args, accounts, set, default, **options):
        if (set is not None or default) and not accounts:
            raise CommandError("Name the accounts to change.")
        if set is not None and set < 1:
            raise CommandError("A limit is at least 1 case.")
        users = [find(name) for name in accounts] or list(
            User.objects.exclude(max_cases_per_run=None).order_by("username")
        )
        for user in users:
            if set is not None or default:
                user.max_cases_per_run = set
                user.save(update_fields=["max_cases_per_run"])
            own = "" if user.max_cases_per_run else " (the default)"
            self.stdout.write(f"{user.username} {user.email}: {user.case_limit} cases per run{own}")
        self.stdout.write(
            f"Default for every other account: {settings.STUDIO_MAX_CASES_PER_RUN} (STUDIO_MAX_CASES_PER_RUN)"
        )
