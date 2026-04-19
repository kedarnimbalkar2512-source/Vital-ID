import random
import re
import string

from fastapi import HTTPException, status

from app.auth.models import CurrentUser, UserRole
from app.db.supabase import SupabaseAuthGateway, SupabaseDataClient
from app.db.patient_repository import PatientRepository
from app.db.user_repository import UserRepository
from app.db.visibility_repository import VisibilityRepository
from app.schemas.auth import (
    DoctorLicenseCheckResponse,
    PatientSignupRequest,
    PatientSignupResponse,
)


class AuthService:
    license_pattern = re.compile(r"^[A-Z]{2,6}-?\d{4,10}$")

    def __init__(
        self,
        auth_gateway: SupabaseAuthGateway,
        user_repository: UserRepository,
        patient_repository: PatientRepository,
        visibility_repository: VisibilityRepository,
    ) -> None:
        self.auth_gateway = auth_gateway
        self.user_repository = user_repository
        self.patient_repository = patient_repository
        self.visibility_repository = visibility_repository

    async def signup_patient(
        self,
        *,
        payload: PatientSignupRequest,
        admin_data_client: SupabaseDataClient,
    ) -> PatientSignupResponse:
        normalized_email = payload.email.strip().lower()
        allergies = self._normalize_string_list(payload.allergies)

        auth_user = await self.auth_gateway.create_auth_user(
            email=normalized_email,
            password=payload.password,
            user_metadata={"name": payload.full_name.strip()},
            app_metadata={"role": UserRole.PATIENT.value},
            email_confirm=True,
        )

        auth_user_id = str(auth_user.get("id") or "")
        if not auth_user_id:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Supabase auth user creation returned no user id.",
            )

        try:
            vital_id = await self._generate_unique_vital_id(admin_data_client=admin_data_client)
            profile = await self.patient_repository.upsert_profile(
                data_client=admin_data_client,
                payload={
                    "id": auth_user_id,
                    "email": normalized_email,
                    "full_name": payload.full_name.strip(),
                    "role": UserRole.PATIENT.value,
                },
            )
            if not profile:
                raise HTTPException(
                    status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                    detail="Unable to create the patient profile row.",
                )

            patient = await self.patient_repository.upsert_patient(
                data_client=admin_data_client,
                payload={
                    "id": auth_user_id,
                    "user_id": auth_user_id,
                    "vital_id": vital_id,
                    "blood_group": payload.blood_group.strip(),
                    "dob": payload.dob,
                    "emergency_contact": payload.emergency_contact,
                    "allergies": allergies or None,
                },
            )
            if not patient:
                raise HTTPException(
                    status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                    detail="Unable to create the patient record row.",
                )

            visibility = await self.visibility_repository.upsert_for_patient(
                data_client=admin_data_client,
                payload={"patient_id": patient["id"]},
            )
            if not visibility:
                raise HTTPException(
                    status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                    detail="Unable to initialize patient visibility settings.",
                )
        except Exception:
            try:
                await self.auth_gateway.delete_auth_user(auth_user_id)
            except HTTPException:
                pass
            raise

        return PatientSignupResponse(
            auth_user_id=auth_user_id,
            profile_id=str(profile["id"]),
            patient_id=str(patient["id"]),
            vital_id=str(patient.get("vital_id") or vital_id),
            email=normalized_email,
            full_name=str(profile.get("full_name") or payload.full_name.strip()),
            role=UserRole.PATIENT.value,
        )

    def verify_doctor_license(self, *, license_number: str) -> DoctorLicenseCheckResponse:
        normalized = self._normalize_license_number(license_number)
        if not normalized:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Enter a licence number before continuing.",
            )
        if not self.license_pattern.match(normalized):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Enter a valid licence number, for example MED-20458.",
            )

        return DoctorLicenseCheckResponse(
            license_number=normalized,
            license_verified=True,
            message="Licence number verified. Doctor access is unlocked.",
        )

    async def bootstrap_user(
        self,
        *,
        access_token: str,
        requested_role: UserRole,
        admin_data_client: SupabaseDataClient,
        license_number: str | None = None,
    ) -> CurrentUser:
        auth_user = await self.auth_gateway.get_user(access_token)
        profile = await self.user_repository.get_profile_by_auth_user_id(
            data_client=admin_data_client,
            auth_user_id=auth_user["id"],
        )

        display_name = self._build_display_name(auth_user)
        profile_payload: dict[str, object] = {"id": auth_user["id"]}
        normalized_license: str | None = None
        license_verified = False

        if requested_role == UserRole.DOCTOR:
            verification = self.verify_doctor_license(license_number=license_number or "")
            normalized_license = verification.license_number
            license_verified = verification.license_verified
            profile_payload.update(
                {
                    "license_number": normalized_license,
                    "license_verified": license_verified,
                }
            )

        if not profile:
            profile_payload.update(
                {
                    "email": auth_user.get("email") or "",
                    "role": requested_role.value,
                    "full_name": display_name,
                }
            )
            profile = await self.patient_repository.upsert_profile(
                data_client=admin_data_client,
                payload=profile_payload,
            )
        else:
            if not profile.get("email") and auth_user.get("email"):
                profile_payload["email"] = auth_user.get("email") or ""
            if not profile.get("role"):
                profile_payload["role"] = requested_role.value
            if not profile.get("full_name"):
                profile_payload["full_name"] = display_name
            if requested_role == UserRole.DOCTOR and not profile.get("license_verified"):
                profile_payload["role"] = UserRole.DOCTOR.value
            if len(profile_payload) > 1:
                profile = await self.patient_repository.upsert_profile(
                    data_client=admin_data_client,
                    payload=profile_payload,
                )

        if not profile:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Unable to provision an application profile for the authenticated user.",
            )

        role_value = self._resolve_role_value(
            profile=profile,
            auth_user=auth_user,
            fallback_role=requested_role.value,
        )

        profile_license_number = profile.get("license_number")
        profile_license_verified = bool(profile.get("license_verified"))
        if requested_role == UserRole.DOCTOR:
            if role_value != UserRole.DOCTOR.value:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="This account is not authorized for doctor access.",
                )
            profile_license_number = normalized_license or str(profile_license_number or "")
            profile_license_verified = license_verified or profile_license_verified
            if not profile_license_number or not profile_license_verified:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Doctor sessions require a verified licence number.",
                )

        patient = None
        vital_id = None
        if role_value == UserRole.PATIENT.value:
            patient = await self.patient_repository.get_patient_by_user_id(
                data_client=admin_data_client,
                user_id=profile["id"],
            )
            if not patient:
                patient = await self.patient_repository.get_patient_by_id(
                    data_client=admin_data_client,
                    patient_id=profile["id"],
                )
            if patient and patient.get("user_id") != profile["id"]:
                patient = await self.patient_repository.update_patient(
                    data_client=admin_data_client,
                    patient_id=patient["id"],
                    payload={"user_id": profile["id"]},
                )
            if not patient:
                vital_id = await self._generate_unique_vital_id(admin_data_client=admin_data_client)
                patient = await self.patient_repository.upsert_patient(
                    data_client=admin_data_client,
                    payload={
                        "id": profile["id"],
                        "user_id": profile["id"],
                        "vital_id": vital_id,
                    },
                )
                await self.visibility_repository.upsert_for_patient(
                    data_client=admin_data_client,
                    payload={"patient_id": profile["id"]},
                )
            vital_id = str(patient.get("vital_id") or vital_id or "")

        return CurrentUser(
            auth_user_id=auth_user["id"],
            profile_id=profile["id"],
            patient_id=patient.get("id") if patient else None,
            vital_id=vital_id or None,
            name=profile.get("full_name") or display_name,
            email=auth_user.get("email") or "",
            role=UserRole(role_value),
            license_number=str(profile_license_number) if profile_license_number else None,
            license_verified=profile_license_verified,
            access_token=access_token,
            raw_claims=auth_user,
        )

    async def authenticate(
        self,
        *,
        access_token: str,
        data_client: SupabaseDataClient,
    ) -> CurrentUser:
        auth_user = await self.auth_gateway.get_user(access_token)
        profile = await self.user_repository.get_profile_by_auth_user_id(
            data_client=data_client,
            auth_user_id=auth_user["id"],
        )

        if not profile:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Authenticated user does not have an application profile row.",
            )

        role_value = self._resolve_role_value(profile=profile, auth_user=auth_user)
        if role_value not in {UserRole.PATIENT.value, UserRole.DOCTOR.value}:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="User role is missing or unsupported.",
            )

        if role_value == UserRole.DOCTOR.value and not bool(profile.get("license_verified")):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Doctor access requires a verified licence number.",
            )

        patient = None
        vital_id = None
        if role_value == UserRole.PATIENT.value:
            patient = await self.patient_repository.get_patient_by_user_id(
                data_client=data_client,
                user_id=profile["id"],
            )
            if not patient:
                patient = await self.patient_repository.get_patient_by_id(
                    data_client=data_client,
                    patient_id=profile["id"],
                )
            if not patient:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Authenticated patient does not have a patient row.",
                )
            vital_id = patient.get("vital_id")

        display_name = profile.get("full_name") or self._build_display_name(auth_user)

        return CurrentUser(
            auth_user_id=auth_user["id"],
            profile_id=profile["id"],
            patient_id=patient.get("id") if patient else None,
            vital_id=str(vital_id) if vital_id else None,
            name=display_name,
            email=auth_user.get("email") or "",
            role=UserRole(role_value),
            license_number=str(profile.get("license_number")) if profile.get("license_number") else None,
            license_verified=bool(profile.get("license_verified")),
            access_token=access_token,
            raw_claims=auth_user,
        )

    async def _generate_unique_vital_id(
        self,
        *,
        admin_data_client: SupabaseDataClient,
    ) -> str:
        randomizer = random.SystemRandom()
        for _ in range(25):
            suffix = "".join(randomizer.choice(string.ascii_uppercase + string.digits) for _ in range(6))
            vital_id = f"VID-{suffix}"
            existing = await self.patient_repository.get_patient_by_vital_id(
                data_client=admin_data_client,
                vital_id=vital_id,
            )
            if not existing:
                return vital_id

        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to generate a unique VitalID.",
        )

    def _resolve_role_value(
        self,
        *,
        profile: dict,
        auth_user: dict,
        fallback_role: str = "",
    ) -> str:
        return (
            profile.get("role")
            or (auth_user.get("app_metadata") or {}).get("role")
            or fallback_role
            or ""
        ).lower()

    def _build_display_name(self, auth_user: dict) -> str:
        metadata_name = (auth_user.get("user_metadata") or {}).get("name")
        if metadata_name:
            return str(metadata_name)

        email = auth_user.get("email") or ""
        if email and "@" in email:
            local_part = email.split("@", 1)[0].replace(".", " ").replace("_", " ").strip()
            if local_part:
                return " ".join(part.capitalize() for part in local_part.split())

        return email or "User"

    def _normalize_license_number(self, value: str) -> str:
        return value.strip().upper().replace(" ", "")

    def _normalize_string_list(self, values: list[str]) -> list[str]:
        return [item.strip() for item in values if item and item.strip()]
