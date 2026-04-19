# Implement Patient Signup Provisioning

## Summary

Replace the simulated registration flow with a real Supabase-backed signup pipeline. The frontend will call FastAPI, FastAPI will create the Supabase Auth user and seed the required app rows, then the frontend will sign the new patient in and use the existing dashboard/session flow.

## Backend Changes

- Add `POST /api/auth/signup/patient` in the `fast api hackathon` FastAPI app.
- Add schemas:
  - `PatientSignupRequest`: `full_name`, `email`, `password`, `blood_group`, `dob`, optional `emergency_contact`, optional `allergies`.
  - `PatientSignupResponse`: `auth_user_id`, `profile_id`, `patient_id`, `vital_id`, `email`, `full_name`, `role`.
- Add a service-role Supabase gateway in `app/db/supabase.py` used only for trusted signup provisioning:
  - `create_auth_user(email, password, metadata)`
  - `delete_auth_user(user_id)` for rollback
  - service-role `insert`, `select_one`, and `upsert` helpers using `SUPABASE_SERVICE_ROLE_KEY`.
- Add repository/service logic that:
  - creates a Supabase Auth user with `email_confirm: true` for hackathon speed
  - inserts `profiles.id = auth.users.id`, `email`, `full_name`, `role = "patient"`
  - inserts a `patients` row with generated `vital_id`, `user_id`, `blood_group`, `dob`, `emergency_contact`, `allergies`
  - inserts default `patient_visibility_settings`
  - rolls back the Auth user if profile/patient provisioning fails
- Register the auth router in `app/api/router.py` under the existing `/api` prefix.

## Frontend Changes

- Update `LoginForm.handleRegister` in `projectroot/components/auth/login-form.tsx`.
- Replace the fake timeout/VitalID generation with:
  - call `POST /api/auth/signup/patient`
  - on success, call `supabase.auth.signInWithPassword`
  - set existing session cookies with role `patient`
  - show the returned `vital_id`
  - redirect to dashboard or keep the current success screen with a “Sign in” button that already works
- Add signup request/response types and helper in `projectroot/lib/fastapi.ts`.
- Extend profile mapping so `vital_id` returned by FastAPI is used instead of deriving `VID-${profile.id.slice(-6)}` where possible.

## Supabase SQL To Add

Run this in Supabase SQL editor before testing signup:

```sql
-- 003_patient_signup_support.sql

alter table public.profiles
  add column if not exists email text,
  add column if not exists full_name text,
  add column if not exists role text default 'patient',
  add column if not exists created_at timestamptz not null default now();

alter table public.patients
  add column if not exists user_id uuid references public.profiles (id) on delete cascade,
  add column if not exists vital_id text,
  add column if not exists blood_group text,
  add column if not exists allergies text[] default '{}'::text[],
  add column if not exists conditions text[] default '{}'::text[],
  add column if not exists vaccinations text[] default '{}'::text[],
  add column if not exists dob date,
  add column if not exists emergency_contact text,
  add column if not exists insurance_provider text,
  add column if not exists created_at timestamptz not null default now();

create unique index if not exists idx_patients_vital_id_unique
  on public.patients (vital_id)
  where vital_id is not null;

create index if not exists idx_patients_user_id
  on public.patients (user_id);

alter table public.profiles
  drop constraint if exists profiles_role_check;

alter table public.profiles
  add constraint profiles_role_check
  check (role in ('patient', 'doctor', 'admin'));
```

Add self-insert RLS policies as a fallback. FastAPI signup will use the service role, but these keep the schema friendly if you later allow client-side self-provisioning:

```sql
-- Optional but recommended RLS insert support.

alter table public.profiles enable row level security;
alter table public.patients enable row level security;
alter table public.patient_visibility_settings enable row level security;

drop policy if exists "profiles_self_insert" on public.profiles;
create policy "profiles_self_insert"
on public.profiles
for insert
to authenticated
with check (
  id = auth.uid()
  and role = 'patient'
);

drop policy if exists "patients_self_insert" on public.patients;
create policy "patients_self_insert"
on public.patients
for insert
to authenticated
with check (user_id = auth.uid());

drop policy if exists "visibility_self_insert" on public.patient_visibility_settings;
create policy "visibility_self_insert"
on public.patient_visibility_settings
for insert
to authenticated
with check (
  exists (
    select 1
    from public.patients patient
    where patient.id = patient_visibility_settings.patient_id
      and patient.user_id = auth.uid()
  )
);
```

If your `profiles.id` is not already linked to `auth.users`, add this only after confirming existing rows are compatible:

```sql
alter table public.profiles
  add constraint profiles_id_auth_users_fkey
  foreign key (id)
  references auth.users (id)
  on delete cascade;
```

## Test Plan

- Register a new patient from the signup tab.
- Confirm Supabase Auth has the new user.
- Confirm these rows exist:
  - `profiles.id = auth.users.id`
  - `patients.user_id = profiles.id`
  - `patients.vital_id` is unique and non-null
  - `patient_visibility_settings.patient_id = patients.id`
- Sign in with the new email/password.
- Confirm `/api/me` returns role `patient`.
- Confirm `/api/dashboard/patient` returns live patient data.
- Confirm the patient dashboard displays the persisted VitalID.
- Update patient identity and verify changes persist through the existing FastAPI identity endpoint.

## Assumptions

- `SUPABASE_SERVICE_ROLE_KEY` is available only in the FastAPI `.env`.
- Patient signup should auto-confirm email for hackathon/demo speed.
- Doctor signup and real medical licence verification remain out of scope.
- Signup creates the baseline identity; ongoing profile maintenance continues through existing protected FastAPI endpoints.
