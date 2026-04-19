-- Support the refreshed frontend flows that now route through FastAPI only.
-- Safe to re-run where possible.

alter table public.profiles
  add column if not exists license_number text,
  add column if not exists license_verified boolean not null default false;

alter table public.patients
  add column if not exists vital_id text;

update public.patients
set vital_id = concat('VID-', upper(substr(replace(id::text, '-', ''), 1, 6)))
where vital_id is null;

create unique index if not exists idx_patients_vital_id
  on public.patients (vital_id)
  where vital_id is not null;

alter table public.treatment_history
  add column if not exists doctor_name text,
  add column if not exists added_by text not null default 'doctor';

alter table public.medical_history
  add column if not exists added_by text not null default 'doctor';

alter table public.treatment_history
  alter column doctor_id drop not null;

do $$
begin
  if exists (
    select 1
    from pg_constraint
    where conname = 'treatment_history_added_by_check'
      and conrelid = 'public.treatment_history'::regclass
  ) then
    alter table public.treatment_history
      drop constraint treatment_history_added_by_check;
  end if;
end $$;

alter table public.treatment_history
  add constraint treatment_history_added_by_check
  check (added_by in ('patient', 'doctor'));

do $$
begin
  if exists (
    select 1
    from pg_constraint
    where conname = 'medical_history_added_by_check'
      and conrelid = 'public.medical_history'::regclass
  ) then
    alter table public.medical_history
      drop constraint medical_history_added_by_check;
  end if;
end $$;

alter table public.medical_history
  add constraint medical_history_added_by_check
  check (added_by in ('patient', 'doctor'));
