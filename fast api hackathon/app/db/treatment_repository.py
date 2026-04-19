from typing import Any

from app.db.supabase import SupabaseDataClient


class TreatmentRepository:
    async def list_for_patient(
        self,
        data_client: SupabaseDataClient,
        *,
        patient_id: str,
        limit: int = 50,
    ) -> list[dict[str, Any]]:
        return await data_client.select_rows(
            "treatment_history",
            columns="*",
            filters={"patient_id": f"eq.{patient_id}"},
            order_by="created_at",
            limit=limit,
        )

    async def create_for_patient(
        self,
        data_client: SupabaseDataClient,
        *,
        payload: dict[str, Any],
    ) -> dict[str, Any] | None:
        rows = await data_client.insert("treatment_history", payload=payload)
        return rows[0] if rows else None

    async def delete_for_patient(
        self,
        data_client: SupabaseDataClient,
        *,
        treatment_id: str,
        patient_id: str,
        added_by: str | None = None,
    ) -> dict[str, Any] | None:
        filters = {"id": f"eq.{treatment_id}", "patient_id": f"eq.{patient_id}"}
        if added_by:
            filters["added_by"] = f"eq.{added_by}"
        rows = await data_client.delete_rows("treatment_history", filters=filters)
        return rows[0] if rows else None
