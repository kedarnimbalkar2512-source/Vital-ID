from fastapi import HTTPException, status

from app.auth.models import CurrentUser, UserRole
from app.db.supabase import SupabaseAuthGateway, SupabaseDataClient
from app.db.patient_repository import PatientRepository
from app.db.user_repository import UserRepository


class AuthService:
    def __init__(
        self,
        auth_gateway: SupabaseAuthGateway,
        user_repository: UserRepository,
        patient_repository: PatientRepository,
    ) -> None:
        self.auth_gateway = auth_gateway
        self.user_repository = user_repository
        self.patient_repository = patient_repository

    async def bootstrap_user(
        self,
        *,
        access_token: str,
        requested_role: UserRole,
        admin_data_client: SupabaseDataClient,
    ) -> CurrentUser:
        auth_user = await self.auth_gateway.get_user(access_token)
        profile = await self.user_repository.get_profile_by_auth_user_id(
            data_client=admin_data_client,
            auth_user_id=auth_user["id"],
        )

        display_name = self._build_display_name(auth_user)
        profile_payload = {"id": auth_user["id"]}

        if not profile:
            profile_payload.update(
                {
                    "role": requested_role.value,
                    "full_name": display_name,
                }
            )
            profile = await self.patient_repository.upsert_profile(
                data_client=admin_data_client,
                payload=profile_payload,
            )
        else:
            if not profile.get("role"):
                profile_payload["role"] = requested_role.value
            if not profile.get("full_name"):
                profile_payload["full_name"] = display_name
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

        patient = None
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
                patient = await self.patient_repository.upsert_patient(
                    data_client=admin_data_client,
                    payload={
                        "id": profile["id"],
                        "user_id": profile["id"],
                    },
                )

        return CurrentUser(
            auth_user_id=auth_user["id"],
            profile_id=profile["id"],
            patient_id=patient.get("id") if patient else None,
            name=profile.get("full_name") or display_name,
            email=auth_user.get("email") or "",
            role=UserRole(role_value),
            access_token=access_token,
            raw_claims=auth_user,
        )

    async def authenticate(self, *, access_token: str, data_client: SupabaseDataClient) -> CurrentUser:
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

        patient = None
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

        display_name = profile.get("full_name") or self._build_display_name(auth_user)

        return CurrentUser(
            auth_user_id=auth_user["id"],
            profile_id=profile["id"],
            patient_id=patient.get("id") if patient else None,
            name=display_name,
            email=auth_user.get("email") or "",
            role=UserRole(role_value),
            access_token=access_token,
            raw_claims=auth_user,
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
