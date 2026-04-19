import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import {
  type ApiMeResponse,
  type ApiPatientIdentityResponse,
  type ApiPatientDashboardResponse,
  fetchFastApiJson,
  mapPatientResponseToDashboardData
} from "@/lib/fastapi";
import {
  AUTH_COOKIE_NAME,
  AUTH_LICENSE_COOKIE_NAME,
  AUTH_LICENSE_VERIFIED_COOKIE_NAME,
  AUTH_ROLE_COOKIE_NAME,
  isSessionRole
} from "@/lib/supabase/client";
import type { DashboardData, FieldPermissions, ViewerContext } from "@/types";

const doctorFieldPermissions: FieldPermissions = {
  showAllergies: true,
  showMedications: true,
  showConditions: true,
  showVitals: true,
  showMedicalHistory: true,
  showTreatmentHistory: true,
  showPsychologicalInfo: true,
  showEmergencyContact: true,
  showInsurance: true
};

async function resolveCurrentSession(
  accessToken: string,
  requestedRole: "doctor" | "patient",
  licenseNumber: string | null
): Promise<ApiMeResponse> {
  try {
    return await fetchFastApiJson<ApiMeResponse>("/api/me", {
      accessToken
    });
  } catch {
    try {
      return await fetchFastApiJson<ApiMeResponse>("/api/session/bootstrap", {
        method: "POST",
        accessToken,
        body: JSON.stringify({
          role: requestedRole,
          license_number: requestedRole === "doctor" ? licenseNumber : null
        })
      });
    } catch {
      redirect("/login");
    }
  }
}

function buildViewer(
  role: "doctor" | "patient",
  licenseNumber: string | null,
  licenseVerified: boolean
): ViewerContext {
  return {
    role,
    canViewSensitive: role === "doctor",
    licenseNumber: role === "doctor" ? licenseNumber : null,
    licenseVerified: role === "doctor" ? licenseVerified : false
  };
}

function buildDoctorDashboardData(me: ApiMeResponse, viewer: ViewerContext): DashboardData {
  return {
    viewer,
    profile: {
      id: me.profile_id,
      vitalId: me.vital_id ?? me.profile_id,
      fullName: me.name,
      role: "Doctor",
      bloodType: "",
      emergencyContact: "",
      insuranceProvider: "",
      dob: ""
    },
    consultations: [],
    credentials: [],
    diagnoses: [],
    medicalRecords: [],
    treatmentHistory: [],
    medicalHistory: [],
    fieldPermissions: doctorFieldPermissions,
    alerts: []
  };
}

export async function getDashboardData(): Promise<DashboardData> {
  const cookieStore = await cookies();
  const accessToken = cookieStore.get(AUTH_COOKIE_NAME)?.value;
  const roleValue = cookieStore.get(AUTH_ROLE_COOKIE_NAME)?.value;
  const requestedRole = isSessionRole(roleValue) ? roleValue : null;
  const licenseNumber = cookieStore.get(AUTH_LICENSE_COOKIE_NAME)?.value ?? null;
  const licenseVerified =
    cookieStore.get(AUTH_LICENSE_VERIFIED_COOKIE_NAME)?.value === "true";

  if (!accessToken || !requestedRole) {
    redirect("/login");
  }

  if (requestedRole === "doctor" && !licenseVerified) {
    redirect("/login");
  }

  const me = await resolveCurrentSession(accessToken, requestedRole, licenseNumber);
  const viewer = buildViewer(
    me.role,
    me.license_number ?? licenseNumber,
    me.license_verified ?? licenseVerified
  );

  if (me.role === "doctor") {
    return buildDoctorDashboardData(me, viewer);
  }

  const data = await fetchFastApiJson<ApiPatientDashboardResponse>("/api/dashboard/patient", {
    accessToken
  });
  return mapPatientResponseToDashboardData(data, viewer);
}

export async function getPatientIdentityData(): Promise<DashboardData> {
  const cookieStore = await cookies();
  const accessToken = cookieStore.get(AUTH_COOKIE_NAME)?.value;
  const roleValue = cookieStore.get(AUTH_ROLE_COOKIE_NAME)?.value;
  const requestedRole = isSessionRole(roleValue) ? roleValue : null;
  const licenseNumber = cookieStore.get(AUTH_LICENSE_COOKIE_NAME)?.value ?? null;
  const licenseVerified =
    cookieStore.get(AUTH_LICENSE_VERIFIED_COOKIE_NAME)?.value === "true";

  if (!accessToken || !requestedRole) {
    redirect("/login");
  }

  const me = await resolveCurrentSession(accessToken, requestedRole, licenseNumber);
  if (me.role !== "patient") {
    redirect("/dashboard");
  }

  const viewer = buildViewer(
    me.role,
    me.license_number ?? licenseNumber,
    me.license_verified ?? licenseVerified
  );
  const data = await fetchFastApiJson<ApiPatientIdentityResponse>("/api/patients/me/identity", {
    accessToken
  });
  return mapPatientResponseToDashboardData(data, viewer);
}
