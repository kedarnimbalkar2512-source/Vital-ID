-- Extend RLS for the refreshed frontend flows.
-- The FastAPI app still uses service-role fallback in places, but these policies
-- allow direct authenticated access patterns to align with the new patient-owned writes.

drop policy if exists "treatment_history_patients_insert_self_added" on public.treatment_history;
create policy "treatment_history_patients_insert_self_added"
on public.treatment_history
for insert
to authenticated
with check (
  added_by = 'patient'
  and exists (
    select 1
    from public.patients patient
    where patient.id = treatment_history.patient_id
      and patient.user_id = auth.uid()
  )
);

drop policy if exists "treatment_history_patients_delete_self_added" on public.treatment_history;
create policy "treatment_history_patients_delete_self_added"
on public.treatment_history
for delete
to authenticated
using (
  added_by = 'patient'
  and exists (
    select 1
    from public.patients patient
    where patient.id = treatment_history.patient_id
      and patient.user_id = auth.uid()
  )
);

drop policy if exists "medical_history_patients_insert_self_added" on public.medical_history;
create policy "medical_history_patients_insert_self_added"
on public.medical_history
for insert
to authenticated
with check (
  added_by = 'patient'
  and exists (
    select 1
    from public.patients patient
    where patient.id = medical_history.patient_id
      and patient.user_id = auth.uid()
  )
);

drop policy if exists "medical_history_patients_delete_self_added" on public.medical_history;
create policy "medical_history_patients_delete_self_added"
on public.medical_history
for delete
to authenticated
using (
  added_by = 'patient'
  and exists (
    select 1
    from public.patients patient
    where patient.id = medical_history.patient_id
      and patient.user_id = auth.uid()
  )
);

drop policy if exists "treatment_history_doctors_insert" on public.treatment_history;
create policy "treatment_history_doctors_insert"
on public.treatment_history
for insert
to authenticated
with check (public.is_doctor());

drop policy if exists "medical_history_doctors_insert" on public.medical_history;
create policy "medical_history_doctors_insert"
on public.medical_history
for insert
to authenticated
with check (public.is_doctor());
