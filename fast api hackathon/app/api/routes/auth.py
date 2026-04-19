from fastapi import APIRouter, Depends

from app.db.supabase import SupabaseDataClient, get_service_role_data_client
from app.schemas.auth import (
    DoctorLicenseCheckRequest,
    DoctorLicenseCheckResponse,
    PatientSignupRequest,
    PatientSignupResponse,
)
from app.services.auth_service import AuthService
from app.services.dependencies import get_auth_service

router = APIRouter(tags=["auth"])


@router.post("/auth/signup/patient", response_model=PatientSignupResponse)
async def signup_patient(
    payload: PatientSignupRequest,
    admin_data_client: SupabaseDataClient = Depends(get_service_role_data_client),
    auth_service: AuthService = Depends(get_auth_service),
) -> PatientSignupResponse:
    return await auth_service.signup_patient(
        payload=payload,
        admin_data_client=admin_data_client,
    )


@router.post("/auth/doctor/license-check", response_model=DoctorLicenseCheckResponse)
async def verify_doctor_license(
    payload: DoctorLicenseCheckRequest,
    auth_service: AuthService = Depends(get_auth_service),
) -> DoctorLicenseCheckResponse:
    return auth_service.verify_doctor_license(license_number=payload.license_number)
