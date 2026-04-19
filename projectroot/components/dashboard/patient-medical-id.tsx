"use client";

import {
  Activity,
  Building2,
  Calendar,
  Check,
  Download,
  FileText,
  Pencil,
  Pill,
  Plus,
  QrCode,
  Stethoscope,
  Trash2,
  User,
  X
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import {
  fetchFastApiJson,
  getBrowserAccessToken,
  mapPatientResponseToDashboardData,
  type ApiPatientIdentityResponse
} from "@/lib/fastapi";
import { formatDate } from "@/lib/utils";
import type { DashboardData } from "@/types";

const historyTypeColor: Record<string, string> = {
  Surgery: "border-rose-200 bg-rose-100 text-rose-700",
  Hospitalization: "border-amber-200 bg-amber-100 text-amber-700",
  Diagnosis: "border-blue-200 bg-blue-100 text-blue-700",
  Procedure: "border-violet-200 bg-violet-100 text-violet-700",
  Vaccination: "border-teal-200 bg-teal-100 text-teal-700"
};

const HISTORY_TYPES = [
  "Diagnosis",
  "Surgery",
  "Hospitalization",
  "Procedure",
  "Vaccination"
] as const;

type HistoryType = (typeof HISTORY_TYPES)[number];

interface EditFormData {
  fullName: string;
  bloodType: string;
  dob: string;
  emergencyContact: string;
  insuranceProvider: string;
  allergies: string;
  medications: string;
  conditions: string;
}

interface TreatmentFormData {
  date: string;
  diagnosis: string;
  specialty: string;
  treatment: string;
  notes: string;
  doctorName: string;
  followUp: string;
}

interface MedicalHistoryFormData {
  type: HistoryType;
  title: string;
  date: string;
  description: string;
  facility: string;
  doctorName: string;
}

function joinCsv(values: string[]) {
  return values.join(", ");
}

function splitCsv(value: string) {
  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function buildEditData(data: DashboardData): EditFormData {
  const latestRecord = data.medicalRecords[0];

  return {
    fullName: data.profile.fullName,
    bloodType: data.profile.bloodType,
    dob: data.profile.dob,
    emergencyContact: data.profile.emergencyContact,
    insuranceProvider: data.profile.insuranceProvider,
    allergies: joinCsv(latestRecord?.allergies ?? []),
    medications: joinCsv(latestRecord?.medications ?? []),
    conditions: joinCsv(latestRecord?.conditions ?? [])
  };
}

function createInitialTreatmentForm(): TreatmentFormData {
  return {
    date: "",
    diagnosis: "",
    specialty: "",
    treatment: "",
    notes: "",
    doctorName: "",
    followUp: ""
  };
}

function createInitialMedicalHistoryForm(): MedicalHistoryFormData {
  return {
    type: "Diagnosis",
    title: "",
    date: "",
    description: "",
    facility: "",
    doctorName: ""
  };
}

function getRequiredAccessToken() {
  const accessToken = getBrowserAccessToken();
  if (!accessToken) {
    throw new Error("Your session expired. Please sign in again.");
  }
  return accessToken;
}

export function PatientMedicalID({ data }: { data: DashboardData }) {
  const [dashboardData, setDashboardData] = useState(data);
  const [isEditing, setIsEditing] = useState(false);
  const [showQR, setShowQR] = useState(false);
  const [showAddTreatment, setShowAddTreatment] = useState(false);
  const [showAddMedicalHistory, setShowAddMedicalHistory] = useState(false);
  const [editData, setEditData] = useState<EditFormData>(() => buildEditData(data));
  const [newTreatment, setNewTreatment] = useState<TreatmentFormData>(createInitialTreatmentForm);
  const [newMedicalHistory, setNewMedicalHistory] =
    useState<MedicalHistoryFormData>(createInitialMedicalHistoryForm);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [savingAction, setSavingAction] = useState<"profile" | "treatment" | "history" | null>(
    null
  );
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const qrRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setDashboardData(data);
    setEditData(buildEditData(data));
  }, [data]);

  const { profile, medicalRecords, treatmentHistory, medicalHistory, fieldPermissions, viewer } =
    dashboardData;
  const latestRecord = medicalRecords[0];

  const qrData = JSON.stringify({
    vitalId: profile.vitalId,
    name: profile.fullName,
    bloodType: profile.bloodType,
    dob: profile.dob,
    emergencyContact: profile.emergencyContact,
    allergies: latestRecord?.allergies ?? [],
    medications: latestRecord?.medications ?? [],
    conditions: latestRecord?.conditions ?? []
  });

  const applyIdentityResponse = (response: ApiPatientIdentityResponse) => {
    const nextData = mapPatientResponseToDashboardData(response, viewer);
    setDashboardData(nextData);
    setEditData(buildEditData(nextData));
  };

  const handleDownloadQR = () => {
    const svg = qrRef.current?.querySelector("svg");
    if (!svg) return;

    const svgData = new XMLSerializer().serializeToString(svg);
    const blob = new Blob([svgData], { type: "image/svg+xml" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `VitalID-${profile.fullName.replace(/\s+/g, "-")}.svg`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const handleCancel = () => {
    setEditData(buildEditData(dashboardData));
    setIsEditing(false);
    setErrorMessage(null);
  };

  const handleSave = async () => {
    if (!editData.fullName.trim()) {
      setErrorMessage("Full name is required.");
      return;
    }

    setSavingAction("profile");
    setStatusMessage(null);
    setErrorMessage(null);

    try {
      const response = await fetchFastApiJson<ApiPatientIdentityResponse>("/api/patients/me/identity", {
        method: "PATCH",
        accessToken: getRequiredAccessToken(),
        body: JSON.stringify({
          full_name: editData.fullName.trim(),
          blood_group: editData.bloodType.trim() || null,
          dob: editData.dob || null,
          emergency_contact: editData.emergencyContact.trim() || null,
          insurance_provider: editData.insuranceProvider.trim() || null,
          allergies: splitCsv(editData.allergies),
          medications: splitCsv(editData.medications),
          conditions: splitCsv(editData.conditions)
        })
      });

      applyIdentityResponse(response);
      setIsEditing(false);
      setStatusMessage("Your medical ID has been updated.");
    } catch (caughtError) {
      setErrorMessage(
        caughtError instanceof Error ? caughtError.message : "Unable to save your profile."
      );
    } finally {
      setSavingAction(null);
    }
  };

  const handleAddTreatment = async () => {
    if (!newTreatment.diagnosis.trim() || !newTreatment.date) return;

    setSavingAction("treatment");
    setStatusMessage(null);
    setErrorMessage(null);

    try {
      const response = await fetchFastApiJson<ApiPatientIdentityResponse>(
        "/api/patients/me/treatment-history",
        {
          method: "POST",
          accessToken: getRequiredAccessToken(),
          body: JSON.stringify({
            date: newTreatment.date,
            diagnosis: newTreatment.diagnosis.trim(),
            specialty: newTreatment.specialty.trim() || null,
            treatment: newTreatment.treatment.trim() || null,
            notes: newTreatment.notes.trim() || null,
            doctor_name: newTreatment.doctorName.trim() || null,
            follow_up_date: newTreatment.followUp || null
          })
        }
      );

      applyIdentityResponse(response);
      setNewTreatment(createInitialTreatmentForm());
      setShowAddTreatment(false);
      setStatusMessage("Your treatment history entry was added.");
    } catch (caughtError) {
      setErrorMessage(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to add your treatment history entry."
      );
    } finally {
      setSavingAction(null);
    }
  };

  const handleDeleteTreatment = async (treatmentId: string) => {
    setDeletingId(treatmentId);
    setStatusMessage(null);
    setErrorMessage(null);

    try {
      const response = await fetchFastApiJson<ApiPatientIdentityResponse>(
        `/api/patients/me/treatment-history/${encodeURIComponent(treatmentId)}`,
        {
          method: "DELETE",
          accessToken: getRequiredAccessToken()
        }
      );

      applyIdentityResponse(response);
      setStatusMessage("The treatment history entry was removed.");
    } catch (caughtError) {
      setErrorMessage(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to delete that treatment history entry."
      );
    } finally {
      setDeletingId(null);
    }
  };

  const handleAddMedicalHistory = async () => {
    if (!newMedicalHistory.title.trim() || !newMedicalHistory.date) return;

    setSavingAction("history");
    setStatusMessage(null);
    setErrorMessage(null);

    try {
      const response = await fetchFastApiJson<ApiPatientIdentityResponse>(
        "/api/patients/me/medical-history",
        {
          method: "POST",
          accessToken: getRequiredAccessToken(),
          body: JSON.stringify({
            event_type: newMedicalHistory.type,
            title: newMedicalHistory.title.trim(),
            event_date: newMedicalHistory.date,
            description: newMedicalHistory.description.trim() || null,
            facility: newMedicalHistory.facility.trim() || null,
            doctor_name: newMedicalHistory.doctorName.trim() || null
          })
        }
      );

      applyIdentityResponse(response);
      setNewMedicalHistory(createInitialMedicalHistoryForm());
      setShowAddMedicalHistory(false);
      setStatusMessage("Your medical history entry was added.");
    } catch (caughtError) {
      setErrorMessage(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to add your medical history entry."
      );
    } finally {
      setSavingAction(null);
    }
  };

  const handleDeleteMedicalHistory = async (historyId: string) => {
    setDeletingId(historyId);
    setStatusMessage(null);
    setErrorMessage(null);

    try {
      const response = await fetchFastApiJson<ApiPatientIdentityResponse>(
        `/api/patients/me/medical-history/${encodeURIComponent(historyId)}`,
        {
          method: "DELETE",
          accessToken: getRequiredAccessToken()
        }
      );

      applyIdentityResponse(response);
      setStatusMessage("The medical history entry was removed.");
    } catch (caughtError) {
      setErrorMessage(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to delete that medical history entry."
      );
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <>
      <div className="flex flex-col gap-3 rounded-[1.5rem] border border-white/60 bg-white/70 p-6 backdrop-blur">
        <p className="text-[11px] font-semibold uppercase tracking-[0.28em] text-teal-700">
          Medical ID
        </p>
        <h1 className="font-serif text-3xl text-slate-900 lg:text-4xl">Your medical record</h1>
        <p className="max-w-2xl text-sm leading-7 text-slate-500">
          Your personal health information, treatment history, and QR-based VitalID access all stay in sync with your live patient record.
        </p>
        <div className="flex flex-wrap gap-3">
          <Button
            variant="outline"
            className="border-teal-200 bg-teal-50 text-teal-800 hover:bg-teal-100"
            onClick={() => setShowQR((value) => !value)}
          >
            <QrCode className="mr-2 h-4 w-4" />
            {showQR ? "Hide QR Code" : "Show My QR Code"}
          </Button>
          <Button variant="outline" onClick={() => setIsEditing((value) => !value)}>
            <Pencil className="mr-2 h-4 w-4" />
            {isEditing ? "Cancel Edit" : "Edit My Info"}
          </Button>
        </div>
      </div>

      {statusMessage ? (
        <div className="rounded-2xl border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-700">
          {statusMessage}
        </div>
      ) : null}

      {errorMessage ? (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {errorMessage}
        </div>
      ) : null}

      {showQR ? (
        <Card className="border-teal-100 bg-teal-50/40">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <QrCode className="h-5 w-5 text-teal-700" />
              Your VitalID QR Code
            </CardTitle>
            <CardDescription>
              Doctors can scan this QR code or use the VitalID directly to open your record.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col items-center gap-6 sm:flex-row sm:items-start">
            <div ref={qrRef} className="rounded-2xl border-4 border-white bg-white p-4 shadow-md">
              <QRCodeSVG value={qrData} size={200} level="H" includeMargin={false} />
            </div>
            <div className="flex-1 space-y-4">
              <div className="space-y-2">
                <p className="text-sm font-semibold text-slate-900">QR Code contains</p>
                <ul className="space-y-1 text-sm text-slate-600">
                  <li className="flex items-center gap-2">
                    <span className="h-1.5 w-1.5 rounded-full bg-teal-500" />
                    VitalID: {profile.vitalId}
                  </li>
                  <li className="flex items-center gap-2">
                    <span className="h-1.5 w-1.5 rounded-full bg-teal-500" />
                    Patient name and blood type
                  </li>
                  <li className="flex items-center gap-2">
                    <span className="h-1.5 w-1.5 rounded-full bg-teal-500" />
                    Active allergies, medications, and conditions
                  </li>
                  <li className="flex items-center gap-2">
                    <span className="h-1.5 w-1.5 rounded-full bg-teal-500" />
                    Emergency contact
                  </li>
                </ul>
              </div>
              <div className="rounded-xl border border-amber-100 bg-amber-50 px-4 py-3 text-xs text-amber-700">
                Full history access still requires a verified doctor session.
              </div>
              <Button onClick={handleDownloadQR} className="bg-teal-700 hover:bg-teal-800">
                <Download className="mr-2 h-4 w-4" />
                Download QR Code
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {isEditing ? (
        <Card className="border-blue-100 bg-blue-50/40">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Pencil className="h-5 w-5 text-blue-700" />
              Edit Your Medical Information
            </CardTitle>
            <CardDescription>
              Update the patient-facing details that feed your live medical ID.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-4 sm:grid-cols-2">
              {[
                { id: "fullName", label: "Full Name", type: "text", key: "fullName" },
                { id: "bloodType", label: "Blood Type", type: "text", key: "bloodType" },
                { id: "dob", label: "Date of Birth", type: "date", key: "dob" },
                {
                  id: "emergencyContact",
                  label: "Emergency Contact",
                  type: "text",
                  key: "emergencyContact"
                },
                {
                  id: "insuranceProvider",
                  label: "Insurance Provider",
                  type: "text",
                  key: "insuranceProvider"
                }
              ].map((field) => (
                <div key={field.id} className="space-y-2">
                  <Label htmlFor={field.id}>{field.label}</Label>
                  <Input
                    id={field.id}
                    type={field.type}
                    value={editData[field.key as keyof EditFormData]}
                    onChange={(event) =>
                      setEditData((previous) => ({
                        ...previous,
                        [field.key]: event.target.value
                      }))
                    }
                  />
                </div>
              ))}

              <div className="space-y-2">
                <Label htmlFor="allergies">Allergies (comma separated)</Label>
                <Input
                  id="allergies"
                  value={editData.allergies}
                  placeholder="e.g. Penicillin, Dust"
                  onChange={(event) =>
                    setEditData((previous) => ({ ...previous, allergies: event.target.value }))
                  }
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="medications">Medications (comma separated)</Label>
                <Input
                  id="medications"
                  value={editData.medications}
                  placeholder="e.g. Montelukast, Budesonide"
                  onChange={(event) =>
                    setEditData((previous) => ({ ...previous, medications: event.target.value }))
                  }
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="conditions">Conditions (comma separated)</Label>
                <Input
                  id="conditions"
                  value={editData.conditions}
                  placeholder="e.g. Asthma, Hypertension"
                  onChange={(event) =>
                    setEditData((previous) => ({ ...previous, conditions: event.target.value }))
                  }
                />
              </div>
            </div>

            <div className="mt-6 flex flex-wrap gap-3">
              <Button
                onClick={handleSave}
                className="bg-teal-700 hover:bg-teal-800"
                disabled={savingAction === "profile"}
              >
                <Check className="mr-2 h-4 w-4" />
                {savingAction === "profile" ? "Saving..." : "Save Changes"}
              </Button>
              <Button variant="outline" onClick={handleCancel} disabled={savingAction === "profile"}>
                <X className="mr-2 h-4 w-4" />
                Cancel
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}

      <Tabs defaultValue="overview">
        <TabsList>
          <TabsTrigger value="overview">Overview</TabsTrigger>
          {fieldPermissions.showTreatmentHistory ? (
            <TabsTrigger value="treatments">Treatment History</TabsTrigger>
          ) : null}
          {fieldPermissions.showMedicalHistory ? (
            <TabsTrigger value="history">Medical History</TabsTrigger>
          ) : null}
          <TabsTrigger value="records">Vitals History</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader className="pb-3">
                <div className="flex items-center gap-2">
                  <div className="rounded-xl bg-teal-50 p-2 text-teal-700">
                    <User className="h-4 w-4" />
                  </div>
                  <CardTitle className="text-base">Personal Information</CardTitle>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  {[
                    { label: "Full Name", value: profile.fullName },
                    { label: "VitalID", value: profile.vitalId },
                    { label: "Blood Type", value: profile.bloodType },
                    { label: "Date of Birth", value: profile.dob || "Not provided" },
                    ...(fieldPermissions.showInsurance
                      ? [{ label: "Insurance", value: profile.insuranceProvider }]
                      : [])
                  ].map((item) => (
                    <div key={item.label} className="rounded-xl bg-slate-50 px-4 py-3">
                      <p className="text-[10px] uppercase tracking-wide text-slate-500">
                        {item.label}
                      </p>
                      <p className="mt-1 text-sm font-semibold text-slate-900">{item.value}</p>
                    </div>
                  ))}
                </div>
                {fieldPermissions.showEmergencyContact ? (
                  <div className="rounded-xl border border-rose-100 bg-rose-50 px-4 py-3">
                    <p className="text-[10px] uppercase tracking-wide text-rose-500">
                      Emergency Contact
                    </p>
                    <p className="mt-1 text-sm font-semibold text-slate-900">
                      {profile.emergencyContact}
                    </p>
                  </div>
                ) : null}
              </CardContent>
            </Card>

            <Card className="border-slate-800 bg-slate-950 text-white">
              <CardHeader className="pb-3">
                <CardTitle className="text-base text-white">Live Summary</CardTitle>
                <CardDescription className="text-slate-400">
                  Quick-read card for intake and emergency situations.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div>
                  <p className="text-xs text-slate-400">Patient</p>
                  <p className="mt-0.5 font-serif text-2xl font-semibold text-white">
                    {profile.fullName}
                  </p>
                  <p className="mt-0.5 text-sm text-slate-400">{profile.vitalId}</p>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-xl border border-white/10 bg-white/5 px-3 py-2">
                    <p className="text-[10px] uppercase tracking-wide text-slate-500">
                      Blood Group
                    </p>
                    <p className="mt-1 text-lg font-bold text-white">{profile.bloodType}</p>
                  </div>
                  {fieldPermissions.showAllergies ? (
                    <div className="rounded-xl border border-white/10 bg-white/5 px-3 py-2">
                      <p className="text-[10px] uppercase tracking-wide text-slate-500">
                        Active Allergies
                      </p>
                      <p className="mt-1 text-lg font-bold text-white">
                        {latestRecord?.allergies.length ?? 0}
                      </p>
                    </div>
                  ) : null}
                  {fieldPermissions.showMedications ? (
                    <div className="rounded-xl border border-white/10 bg-white/5 px-3 py-2">
                      <p className="text-[10px] uppercase tracking-wide text-slate-500">
                        Medications
                      </p>
                      <p className="mt-1 text-lg font-bold text-white">
                        {latestRecord?.medications.length ?? 0}
                      </p>
                    </div>
                  ) : null}
                  {fieldPermissions.showConditions ? (
                    <div className="rounded-xl border border-white/10 bg-white/5 px-3 py-2">
                      <p className="text-[10px] uppercase tracking-wide text-slate-500">
                        Conditions
                      </p>
                      <p className="mt-1 text-lg font-bold text-white">
                        {latestRecord?.conditions.length ?? 0}
                      </p>
                    </div>
                  ) : null}
                </div>
                {fieldPermissions.showVitals && latestRecord ? (
                  <div className="space-y-2 border-t border-white/10 pt-3">
                    {[
                      { label: "Blood Pressure", value: latestRecord.bloodPressure },
                      { label: "Heart Rate", value: `${latestRecord.heartRate} bpm` },
                      { label: "Oxygen", value: `${latestRecord.oxygenSaturation}%` },
                      { label: "Weight", value: `${latestRecord.weightKg} kg` }
                    ].map((item) => (
                      <div key={item.label} className="flex items-center justify-between text-sm">
                        <span className="text-slate-400">{item.label}</span>
                        <span className="font-semibold text-white">{item.value}</span>
                      </div>
                    ))}
                  </div>
                ) : null}
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-6 lg:grid-cols-3">
            {fieldPermissions.showMedications ? (
              <Card>
                <CardHeader className="pb-3">
                  <div className="flex items-center gap-2">
                    <div className="rounded-xl bg-violet-50 p-2 text-violet-700">
                      <Pill className="h-4 w-4" />
                    </div>
                    <CardTitle className="text-base">Medications</CardTitle>
                  </div>
                </CardHeader>
                <CardContent className="space-y-2">
                  {latestRecord?.medications.length ? (
                    latestRecord.medications.map((item, index) => (
                      <div
                        key={`${item}-${index}`}
                        className="flex items-center gap-2 rounded-xl border border-border/50 bg-slate-50 px-3 py-2.5"
                      >
                        <div className="h-2 w-2 shrink-0 rounded-full bg-teal-500" />
                        <span className="text-sm text-slate-800">{item}</span>
                      </div>
                    ))
                  ) : (
                    <p className="text-sm text-slate-500">No medications recorded.</p>
                  )}
                </CardContent>
              </Card>
            ) : null}

            {fieldPermissions.showAllergies ? (
              <Card>
                <CardHeader className="pb-3">
                  <div className="flex items-center gap-2">
                    <div className="rounded-xl bg-amber-50 p-2 text-amber-700">
                      <Activity className="h-4 w-4" />
                    </div>
                    <CardTitle className="text-base">Allergies</CardTitle>
                  </div>
                </CardHeader>
                <CardContent>
                  {latestRecord?.allergies.length ? (
                    <div className="flex flex-wrap gap-2">
                      {latestRecord.allergies.map((item) => (
                        <Badge key={item} variant="warning">
                          {item}
                        </Badge>
                      ))}
                    </div>
                  ) : (
                    <p className="text-sm text-slate-500">No allergies recorded.</p>
                  )}
                </CardContent>
              </Card>
            ) : null}

            {fieldPermissions.showConditions ? (
              <Card>
                <CardHeader className="pb-3">
                  <div className="flex items-center gap-2">
                    <div className="rounded-xl bg-rose-50 p-2 text-rose-700">
                      <FileText className="h-4 w-4" />
                    </div>
                    <CardTitle className="text-base">Conditions</CardTitle>
                  </div>
                </CardHeader>
                <CardContent className="space-y-2">
                  {latestRecord?.conditions.length ? (
                    latestRecord.conditions.map((item, index) => (
                      <div
                        key={`${item}-${index}`}
                        className="flex items-center gap-2 rounded-xl border border-border/50 bg-slate-50 px-3 py-2.5"
                      >
                        <div className="h-2 w-2 shrink-0 rounded-full bg-rose-400" />
                        <span className="text-sm text-slate-800">{item}</span>
                      </div>
                    ))
                  ) : (
                    <p className="text-sm text-slate-500">No conditions recorded.</p>
                  )}
                </CardContent>
              </Card>
            ) : null}
          </div>
        </TabsContent>

        {fieldPermissions.showTreatmentHistory ? (
          <TabsContent value="treatments" className="space-y-4">
            <div className="flex items-center justify-between">
              <p className="text-sm text-slate-500">{treatmentHistory.length} record(s)</p>
              <Button
                size="sm"
                className="gap-2 bg-teal-700 hover:bg-teal-800"
                onClick={() => setShowAddTreatment((value) => !value)}
              >
                <Plus className="h-4 w-4" />
                Add Diagnosis
              </Button>
            </div>

            {showAddTreatment ? (
              <Card className="border-teal-100 bg-teal-50/40">
                <CardHeader className="pb-3">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Plus className="h-4 w-4 text-teal-700" />
                    New Diagnosis Entry
                  </CardTitle>
                  <CardDescription>
                    Add a diagnosis or treatment note to your personal history.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label>Diagnosis *</Label>
                      <Input
                        placeholder="e.g. Type 2 Diabetes"
                        value={newTreatment.diagnosis}
                        onChange={(event) =>
                          setNewTreatment((previous) => ({
                            ...previous,
                            diagnosis: event.target.value
                          }))
                        }
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Date *</Label>
                      <Input
                        type="date"
                        value={newTreatment.date}
                        onChange={(event) =>
                          setNewTreatment((previous) => ({ ...previous, date: event.target.value }))
                        }
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Specialty</Label>
                      <Input
                        placeholder="e.g. Endocrinology"
                        value={newTreatment.specialty}
                        onChange={(event) =>
                          setNewTreatment((previous) => ({
                            ...previous,
                            specialty: event.target.value
                          }))
                        }
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Doctor Name</Label>
                      <Input
                        placeholder="e.g. Dr. Sharma"
                        value={newTreatment.doctorName}
                        onChange={(event) =>
                          setNewTreatment((previous) => ({
                            ...previous,
                            doctorName: event.target.value
                          }))
                        }
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Treatment</Label>
                      <Input
                        placeholder="e.g. Metformin 500mg"
                        value={newTreatment.treatment}
                        onChange={(event) =>
                          setNewTreatment((previous) => ({
                            ...previous,
                            treatment: event.target.value
                          }))
                        }
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Follow-up</Label>
                      <Input
                        type="date"
                        value={newTreatment.followUp}
                        onChange={(event) =>
                          setNewTreatment((previous) => ({
                            ...previous,
                            followUp: event.target.value
                          }))
                        }
                      />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label>Notes</Label>
                    <Textarea
                      rows={2}
                      placeholder="Any additional notes..."
                      value={newTreatment.notes}
                      onChange={(event) =>
                        setNewTreatment((previous) => ({ ...previous, notes: event.target.value }))
                      }
                    />
                  </div>
                  <div className="flex flex-wrap gap-3">
                    <Button
                      onClick={handleAddTreatment}
                      className="gap-2 bg-teal-700 hover:bg-teal-800"
                      disabled={savingAction === "treatment" || !newTreatment.diagnosis || !newTreatment.date}
                    >
                      <Check className="h-4 w-4" />
                      {savingAction === "treatment" ? "Saving..." : "Save Entry"}
                    </Button>
                    <Button variant="outline" onClick={() => setShowAddTreatment(false)}>
                      <X className="mr-2 h-4 w-4" />
                      Cancel
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ) : null}

            {treatmentHistory.length > 0 ? (
              treatmentHistory.map((item) => (
                <Card key={item.id}>
                  <CardContent className="pt-5">
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                      <div className="flex-1 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="secondary">{item.specialty}</Badge>
                          {item.addedBy === "patient" ? (
                            <Badge variant="outline" className="border-teal-200 bg-teal-50 text-teal-700">
                              Added by you
                            </Badge>
                          ) : null}
                          <span className="flex items-center gap-1 text-xs text-slate-400">
                            <Calendar className="h-3 w-3" />
                            {item.date ? formatDate(item.date) : "Date not provided"}
                          </span>
                        </div>
                        <p className="font-semibold text-slate-900">{item.diagnosis}</p>
                        <p className="text-sm leading-6 text-slate-600">{item.treatment}</p>
                        {item.notes ? (
                          <p className="text-sm italic text-slate-500">{item.notes}</p>
                        ) : null}
                        {item.followUp ? (
                          <p className="text-xs font-medium text-teal-600">
                            Follow-up: {formatDate(item.followUp)}
                          </p>
                        ) : null}
                      </div>
                      <div className="flex items-center gap-3">
                        {item.doctorName ? (
                          <span className="flex items-center gap-1 text-sm text-slate-500">
                            <Stethoscope className="h-3.5 w-3.5" />
                            {item.doctorName}
                          </span>
                        ) : null}
                        {item.addedBy === "patient" ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="text-rose-500 hover:bg-rose-50 hover:text-rose-700"
                            disabled={deletingId === item.id}
                            onClick={() => void handleDeleteTreatment(item.id)}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))
            ) : (
              <Card>
                <CardContent className="pt-6 text-sm text-slate-500">
                  No treatment history is available yet.
                </CardContent>
              </Card>
            )}
          </TabsContent>
        ) : null}

        {fieldPermissions.showMedicalHistory ? (
          <TabsContent value="history" className="space-y-4">
            <div className="flex items-center justify-between">
              <p className="text-sm text-slate-500">{medicalHistory.length} record(s)</p>
              <Button
                size="sm"
                className="gap-2 bg-teal-700 hover:bg-teal-800"
                onClick={() => setShowAddMedicalHistory((value) => !value)}
              >
                <Plus className="h-4 w-4" />
                Add Medical History
              </Button>
            </div>

            {showAddMedicalHistory ? (
              <Card className="border-blue-100 bg-blue-50/40">
                <CardHeader className="pb-3">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Plus className="h-4 w-4 text-blue-700" />
                    New Medical History Entry
                  </CardTitle>
                  <CardDescription>
                    Add a past procedure, hospitalization, diagnosis, or other medical event.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label>Type</Label>
                      <select
                        className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring"
                        value={newMedicalHistory.type}
                        onChange={(event) =>
                          setNewMedicalHistory((previous) => ({
                            ...previous,
                            type: event.target.value as HistoryType
                          }))
                        }
                      >
                        {HISTORY_TYPES.map((item) => (
                          <option key={item}>{item}</option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <Label>Date *</Label>
                      <Input
                        type="date"
                        value={newMedicalHistory.date}
                        onChange={(event) =>
                          setNewMedicalHistory((previous) => ({
                            ...previous,
                            date: event.target.value
                          }))
                        }
                      />
                    </div>
                    <div className="space-y-1.5 sm:col-span-2">
                      <Label>Title *</Label>
                      <Input
                        placeholder="e.g. Appendectomy"
                        value={newMedicalHistory.title}
                        onChange={(event) =>
                          setNewMedicalHistory((previous) => ({
                            ...previous,
                            title: event.target.value
                          }))
                        }
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Doctor Name</Label>
                      <Input
                        placeholder="e.g. Dr. Mehta"
                        value={newMedicalHistory.doctorName}
                        onChange={(event) =>
                          setNewMedicalHistory((previous) => ({
                            ...previous,
                            doctorName: event.target.value
                          }))
                        }
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Facility / Hospital</Label>
                      <Input
                        placeholder="e.g. Ruby Hall Clinic"
                        value={newMedicalHistory.facility}
                        onChange={(event) =>
                          setNewMedicalHistory((previous) => ({
                            ...previous,
                            facility: event.target.value
                          }))
                        }
                      />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label>Description</Label>
                    <Textarea
                      rows={2}
                      placeholder="Describe what happened, the outcome, or recovery details..."
                      value={newMedicalHistory.description}
                      onChange={(event) =>
                        setNewMedicalHistory((previous) => ({
                          ...previous,
                          description: event.target.value
                        }))
                      }
                    />
                  </div>
                  <div className="flex flex-wrap gap-3">
                    <Button
                      onClick={handleAddMedicalHistory}
                      className="gap-2 bg-teal-700 hover:bg-teal-800"
                      disabled={
                        savingAction === "history" ||
                        !newMedicalHistory.title ||
                        !newMedicalHistory.date
                      }
                    >
                      <Check className="h-4 w-4" />
                      {savingAction === "history" ? "Saving..." : "Save Entry"}
                    </Button>
                    <Button variant="outline" onClick={() => setShowAddMedicalHistory(false)}>
                      <X className="mr-2 h-4 w-4" />
                      Cancel
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ) : null}

            {medicalHistory.length > 0 ? (
              medicalHistory.map((item) => (
                <Card key={item.id}>
                  <CardContent className="pt-5">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="flex-1 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                              historyTypeColor[item.type] ?? "border-slate-200 bg-slate-100 text-slate-700"
                            }`}
                          >
                            {item.type}
                          </span>
                          {item.addedBy === "patient" ? (
                            <Badge variant="outline" className="border-teal-200 bg-teal-50 text-teal-700">
                              Added by you
                            </Badge>
                          ) : null}
                          <span className="flex items-center gap-1 text-xs text-slate-400">
                            <Calendar className="h-3 w-3" />
                            {item.date ? formatDate(item.date) : "Date not provided"}
                          </span>
                        </div>
                        <p className="font-semibold text-slate-900">{item.title}</p>
                        {item.description ? (
                          <p className="text-sm leading-6 text-slate-600">{item.description}</p>
                        ) : null}
                      </div>
                      <div className="flex items-start gap-3">
                        <div className="space-y-1 text-right">
                          {item.doctorName ? (
                            <p className="flex items-center justify-end gap-1 text-sm text-slate-500">
                              <Stethoscope className="h-3.5 w-3.5" />
                              {item.doctorName}
                            </p>
                          ) : null}
                          {item.facility ? (
                            <p className="flex items-center justify-end gap-1 text-xs text-slate-400">
                              <Building2 className="h-3 w-3" />
                              {item.facility}
                            </p>
                          ) : null}
                        </div>
                        {item.addedBy === "patient" ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="text-rose-500 hover:bg-rose-50 hover:text-rose-700"
                            disabled={deletingId === item.id}
                            onClick={() => void handleDeleteMedicalHistory(item.id)}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))
            ) : (
              <Card>
                <CardContent className="pt-6 text-sm text-slate-500">
                  No medical history entries are available yet.
                </CardContent>
              </Card>
            )}
          </TabsContent>
        ) : null}

        <TabsContent value="records" className="space-y-4">
          {medicalRecords.length > 0 ? (
            medicalRecords.map((item, index) => (
              <Card key={item.id}>
                <CardContent className="pt-5">
                  <div className="mb-3 flex items-center justify-between">
                    <p className="text-sm font-semibold text-slate-700">
                      {item.recordedAt ? formatDate(item.recordedAt) : "Date not provided"}
                    </p>
                    {index === 0 ? <Badge variant="success">Latest</Badge> : null}
                  </div>
                  {fieldPermissions.showVitals ? (
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {[
                        { label: "Blood Pressure", value: item.bloodPressure },
                        { label: "Heart Rate", value: `${item.heartRate} bpm` },
                        { label: "O2 Sat", value: `${item.oxygenSaturation}%` },
                        { label: "Temperature", value: item.temperature }
                      ].map((vital) => (
                        <div key={vital.label} className="rounded-xl bg-slate-50 px-3 py-2">
                          <p className="text-[10px] uppercase tracking-wide text-slate-500">
                            {vital.label}
                          </p>
                          <p className="mt-0.5 text-sm font-bold text-slate-900">
                            {vital.value}
                          </p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-sm text-slate-500">Vitals are hidden for this view.</p>
                  )}
                </CardContent>
              </Card>
            ))
          ) : (
            <Card>
              <CardContent className="pt-6 text-sm text-slate-500">
                No vitals history is available yet.
              </CardContent>
            </Card>
          )}
        </TabsContent>
      </Tabs>
    </>
  );
}
