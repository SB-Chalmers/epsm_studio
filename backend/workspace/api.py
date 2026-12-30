# SPDX-License-Identifier: MIT
"""The JSON API the Studio frontend uses: session, settings, projects and studies.

Every project and study read or write is limited to the signed-in account. Another
account's records answer 404, so their existence isn't revealed. Errors carry the
same ``code`` values as the frontend's ``StudioError``.
"""

from typing import Any, Literal

from django.conf import settings
from django.contrib.auth import login, logout
from django.db import transaction
from django.http import HttpRequest
from django.middleware.csrf import get_token
from ninja import NinjaAPI, Router, Schema, Status
from ninja.errors import AuthenticationError, HttpError, ValidationError
from ninja.security import django_auth

from accounts.identity import account_for_identity
from accounts.models import User

from . import municipality as municipalities
from .models import Project, Study
from .validation import check_study_document

api = NinjaAPI(title="EPSM Studio", version="1", auth=django_auth, urls_namespace="api", docs_url=None)

DEFAULT_LOCATION = [11.9665, 57.6983]
"""Where a project without a location starts: the Gothenburg sample area."""


class StudioHttpError(HttpError):
    def __init__(self, status: int, code: str, message: str):
        super().__init__(status, message)
        self.code = code


@api.exception_handler(StudioHttpError)
def studio_error(request, exc: StudioHttpError):
    return api.create_response(request, {"code": exc.code, "message": str(exc)}, status=exc.status_code)


@api.exception_handler(AuthenticationError)
def auth_error(request, exc):
    return api.create_response(
        request, {"code": "AUTH_REQUIRED", "message": "Sign in to open your workspace."}, status=401
    )


@api.exception_handler(ValidationError)
def validation_error(request, exc: ValidationError):
    return api.create_response(
        request,
        {"code": "INVALID_INPUT", "message": "Some values are missing or not valid.", "detail": exc.errors},
        status=422,
    )


def not_found(what: str) -> StudioHttpError:
    return StudioHttpError(404, "NOT_FOUND", f"{what} not found in your workspace.")


# ---------------------------------------------------------------- session


class AccountOut(Schema):
    id: str
    name: str
    initials: str
    email: str
    caseLimit: int


def account_out(user: User) -> dict:
    name = user.display_name or user.email or user.username
    initials = "".join(part[0] for part in name.split()[:2]).upper() or name[:2].upper()
    return {"id": str(user.pk), "name": name, "initials": initials, "email": user.email, "caseLimit": user.case_limit}


@api.get("/csrf", auth=None)
def csrf(request: HttpRequest):
    """Set the CSRF cookie. The frontend sends it back as X-CSRFToken on writes."""
    return {"csrfToken": get_token(request)}


@api.get("/session", auth=None, response=AccountOut | None)
def session(request: HttpRequest):
    return account_out(request.user) if request.user.is_authenticated else None


class SignInOut(Schema):
    saml: str | None
    development: bool


@api.get("/sign-in", auth=None, response=SignInOut)
def sign_in_options(request: HttpRequest):
    """How to sign in here: the SAML start URL when SAML is set up, and whether example accounts exist."""
    return {
        "saml": settings.LOGIN_URL if settings.SAML_CONFIG is not None else None,
        "development": settings.STUDIO_ENV in {"development", "test"},
    }


@api.post("/session/sign-out", auth=None)
def sign_out(request: HttpRequest):
    logout(request)
    return {"signedOut": True}


# ---------------------------------------------------------------- settings


class SettingsOut(Schema):
    density: Literal["comfortable", "compact"]
    reducedMotion: bool


class SettingsPatch(Schema):
    density: Literal["comfortable", "compact"] | None = None
    reducedMotion: bool | None = None


def settings_out(user: User) -> dict:
    return {"density": user.density, "reducedMotion": user.reduced_motion}


@api.get("/settings", response=SettingsOut)
def get_settings(request: HttpRequest):
    return settings_out(request.user)


@api.patch("/settings", response=SettingsOut)
def update_settings(request: HttpRequest, patch: SettingsPatch):
    user = request.user
    if patch.density is not None:
        user.density = patch.density
    if patch.reducedMotion is not None:
        user.reduced_motion = patch.reducedMotion
    user.save(update_fields=["density", "reduced_motion"])
    return settings_out(user)


# ---------------------------------------------------------------- projects

projects = Router(tags=["projects"])
Point = list[float]


class ProjectIn(Schema):
    name: str
    route: Literal["custom", "map"]
    siteType: Literal["hypothetical", "actual"]
    description: str = ""
    location: Point | None = None
    municipalityCode: str = ""
    contextPreset: str = "none"
    targetBoundary: list[Point] | None = None
    contextBoundary: list[Point] | None = None
    buildings: list[dict[str, Any]] = []
    contextBuildings: list[dict[str, Any]] = []


class ProjectPatch(Schema):
    expectedRevision: int
    name: str | None = None
    description: str | None = None
    location: Point | None = None
    municipalityCode: str | None = None
    contextPreset: str | None = None
    targetBoundary: list[Point] | None = None
    contextBoundary: list[Point] | None = None
    buildings: list[dict[str, Any]] | None = None
    contextBuildings: list[dict[str, Any]] | None = None


FIELDS = {
    "name": "name",
    "description": "description",
    "location": "location",
    "municipalityCode": "municipality_code",
    "contextPreset": "context_preset",
    "targetBoundary": "target_boundary",
    "contextBoundary": "context_boundary",
    "buildings": "buildings",
    "contextBuildings": "context_buildings",
}


def project_out(project: Project) -> dict:
    return {
        "id": project.id,
        "ownerId": str(project.owner_id),
        "name": project.name,
        "description": project.description,
        "createdAt": project.created_at.isoformat(),
        "updatedAt": project.updated_at.isoformat(),
        "revision": project.revision,
        "route": project.route,
        "siteType": project.site_type,
        "location": project.location,
        "municipalityCode": project.municipality_code,
        "municipalitySource": project.municipality_source,
        "contextPreset": project.context_preset,
        "targetBoundary": project.target_boundary,
        "contextBoundary": project.context_boundary,
        "buildings": project.buildings,
        "contextBuildings": project.context_buildings,
    }


def own_project(request: HttpRequest, project_id: str, *, lock: bool = False) -> Project:
    query = Project.objects.select_for_update() if lock else Project.objects
    project = query.filter(id=project_id, owner=request.user).first()
    if project is None:
        raise not_found("Project")
    return project


def named(value: str | None) -> str:
    if value is None or not value.strip():
        raise StudioHttpError(422, "INVALID_INPUT", "Give your project a name.")
    return value.strip()


def municipality(value: str | None) -> str:
    """A four-digit municipality code, or empty for none."""
    code = (value or "").strip()
    if code and not (len(code) == 4 and code.isdigit()):
        raise StudioHttpError(422, "INVALID_INPUT", "Choose the site's municipality from the list.")
    return code


def pick_municipality(project: Project) -> None:
    """Default the municipality from the location unless the user chose one."""
    if project.municipality_source == "user":
        return
    code = municipalities.municipality_for_location(project.location)
    project.municipality_code = code or ""
    project.municipality_source = "location" if code else ""


@projects.get("")
def list_projects(request: HttpRequest):
    return [project_out(p) for p in Project.objects.filter(owner=request.user)]


@projects.post("", response={201: dict})
def create_project(request: HttpRequest, payload: ProjectIn):
    project = Project(
        owner=request.user,
        name=named(payload.name),
        description=payload.description,
        route=payload.route,
        site_type=payload.siteType,
        location=payload.location or DEFAULT_LOCATION,
        municipality_code=municipality(payload.municipalityCode),
        context_preset=payload.contextPreset,
        target_boundary=payload.targetBoundary,
        context_boundary=payload.contextBoundary,
        buildings=payload.buildings,
        context_buildings=payload.contextBuildings,
    )
    if project.municipality_code:
        project.municipality_source = "user"
    else:
        pick_municipality(project)
    project.save()
    return Status(201, project_out(project))


@projects.get("/{project_id}")
def get_project(request: HttpRequest, project_id: str):
    return project_out(own_project(request, project_id))


@projects.patch("/{project_id}")
@transaction.atomic
def update_project(request: HttpRequest, project_id: str, patch: ProjectPatch):
    project = own_project(request, project_id, lock=True)
    if project.revision != patch.expectedRevision:
        raise StudioHttpError(409, "REVISION_CONFLICT", "This draft changed in another view. Reload it before saving.")
    changes = patch.dict(exclude_unset=True)
    changes.pop("expectedRevision")
    if "name" in changes:
        changes["name"] = named(changes["name"])
    if "municipalityCode" in changes:
        changes["municipalityCode"] = municipality(changes["municipalityCode"])
    for key, value in changes.items():
        setattr(project, FIELDS[key], value)
    if "municipalityCode" in changes:
        project.municipality_source = "user"
    elif "location" in changes:
        pick_municipality(project)
    project.revision += 1
    project.save()
    return project_out(project)


@projects.delete("/{project_id}", response={204: None})
def delete_project(request: HttpRequest, project_id: str):
    own_project(request, project_id).delete()
    return Status(204, None)


# ---------------------------------------------------------------- studies


class StudyIn(Schema):
    recipeId: str
    document: dict[str, Any]


class StudyPut(Schema):
    document: dict[str, Any]


def study_out(study: Study) -> dict:
    return {
        "id": study.id,
        "projectId": study.project_id,
        "recipeId": study.recipe_id,
        "updatedAt": study.updated_at.isoformat(),
        "document": study.document,
    }


def own_study(request: HttpRequest, project_id: str, study_id: str) -> Study:
    study = Study.objects.filter(id=study_id, project_id=project_id, project__owner=request.user).first()
    if study is None:
        raise StudioHttpError(404, "NOT_FOUND", "This study could not be found. It may have been deleted.")
    return study


def checked(document: dict) -> dict:
    problem = check_study_document(document)
    if problem:
        raise StudioHttpError(422, "INVALID_INPUT", problem)
    return document


@projects.get("/{project_id}/studies")
def list_studies(request: HttpRequest, project_id: str):
    return [study_out(s) for s in own_project(request, project_id).studies.all()]


@projects.post("/{project_id}/studies", response={201: dict})
def create_study(request: HttpRequest, project_id: str, payload: StudyIn):
    project = own_project(request, project_id)
    study = Study.objects.create(project=project, recipe_id=payload.recipeId, document=checked(payload.document))
    return Status(201, study_out(study))


@projects.get("/{project_id}/studies/{study_id}")
def get_study(request: HttpRequest, project_id: str, study_id: str):
    return study_out(own_study(request, project_id, study_id))


@projects.put("/{project_id}/studies/{study_id}")
def save_study(request: HttpRequest, project_id: str, study_id: str, payload: StudyPut):
    study = own_study(request, project_id, study_id)
    study.document = checked(payload.document)
    study.save()
    return study_out(study)


@projects.delete("/{project_id}/studies/{study_id}", response={204: None})
def delete_study(request: HttpRequest, project_id: str, study_id: str):
    own_study(request, project_id, study_id).delete()
    return Status(204, None)


api.add_router("/projects", projects)

# Runs live in their own app; imported here, after the helpers they use exist.
from runs.api import router as runs_router  # noqa: E402

api.add_router("/", runs_router)

from constructions.api import router as constructions_router  # noqa: E402

api.add_router("/constructions", constructions_router)

from programmes.api import router as programmes_router  # noqa: E402

api.add_router("/programmes", programmes_router)

from footprints.api import router as footprints_router  # noqa: E402
from lake.api import router as lake_router  # noqa: E402

api.add_router("/footprints", footprints_router)
api.add_router("/buildings", lake_router)

# ---------------------------------------------------------------- development sign-in

DEVELOPMENT_ISSUER = "studio-development"
DEVELOPMENT_ACCOUNTS = [
    {"id": "demo-alex", "name": "Alex Lind", "email": "alex.lind@example.org"},
    {"id": "demo-sam", "name": "Sam Berg", "email": "sam.berg@example.org"},
]

if settings.STUDIO_ENV in {"development", "test"}:
    dev = Router(tags=["development"], auth=None)

    class DevSignIn(Schema):
        accountId: str = "demo-alex"

    @dev.get("/accounts")
    def dev_accounts(request: HttpRequest):
        return [
            {
                "id": a["id"],
                "name": a["name"],
                "initials": "".join(p[0] for p in a["name"].split()),
                "email": a["email"],
            }
            for a in DEVELOPMENT_ACCOUNTS
        ]

    @dev.post("/sign-in", response=AccountOut)
    def dev_sign_in(request: HttpRequest, payload: DevSignIn):
        """Sign in as a demo account. Only exists in development and test."""
        known = next((a for a in DEVELOPMENT_ACCOUNTS if a["id"] == payload.accountId), None)
        if known is None:
            raise StudioHttpError(422, "INVALID_INPUT", "Choose an available demo account.")
        user = account_for_identity(DEVELOPMENT_ISSUER, known["id"], email=known["email"], display_name=known["name"])
        login(request, user, backend="django.contrib.auth.backends.ModelBackend")
        return account_out(user)

    api.add_router("/dev", dev)
