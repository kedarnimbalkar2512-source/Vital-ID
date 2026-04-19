from fastapi import APIRouter, Depends

from app.auth.dependencies import get_current_user
from app.auth.models import CurrentUser
from app.auth.security import get_access_token
from app.db.supabase import SupabaseDataClient, get_service_role_data_client
from app.schemas.me import MeResponse, SessionBootstrapRequest
from app.services.auth_service import AuthService
from app.services.dependencies import get_auth_service

router = APIRouter(tags=["identity"])


@router.get("/me", response_model=MeResponse)
async def get_me(current_user: CurrentUser = Depends(get_current_user)) -> MeResponse:
    return MeResponse(
        user_id=current_user.auth_user_id,
        profile_id=current_user.profile_id,
        patient_id=current_user.patient_id,
        vital_id=current_user.vital_id,
        name=current_user.name,
        email=current_user.email,
        role=current_user.role,
        license_number=current_user.license_number,
        license_verified=current_user.license_verified,
    )


@router.post("/session/bootstrap", response_model=MeResponse)
async def bootstrap_session(
    payload: SessionBootstrapRequest,
    access_token: str = Depends(get_access_token),
    admin_data_client: SupabaseDataClient = Depends(get_service_role_data_client),
    auth_service: AuthService = Depends(get_auth_service),
) -> MeResponse:
    current_user = await auth_service.bootstrap_user(
        access_token=access_token,
        requested_role=payload.role,
        admin_data_client=admin_data_client,
        license_number=payload.license_number,
    )
    return MeResponse(
        user_id=current_user.auth_user_id,
        profile_id=current_user.profile_id,
        patient_id=current_user.patient_id,
        vital_id=current_user.vital_id,
        name=current_user.name,
        email=current_user.email,
        role=current_user.role,
        license_number=current_user.license_number,
        license_verified=current_user.license_verified,
    )
