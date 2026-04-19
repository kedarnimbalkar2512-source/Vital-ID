"use client";

import {
  Activity,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  FileText,
  KeyRound,
  LoaderCircle,
  LogOut,
  Pill,
  Plus,
  QrCode,
  ScanLine,
  Search,
  User,
  Zap
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  type ApiPatientFullProfileResponse,
  fetchFastApiJson,
  getBrowserAccessToken,
  lookupPatientByIdentifier,
  mapApiPatientFullProfileToLookup,
  type PatientLookupData
} from "@/lib/fastapi";
import {
  AUTH_COOKIE_NAME,
  AUTH_LICENSE_COOKIE_NAME,
  AUTH_LICENSE_VERIFIED_COOKIE_NAME,
  AUTH_ROLE_COOKIE_NAME,
  createBrowserSupabaseClient
} from "@/lib/supabase/client";

type AccessMethod = "manual" | "qr";

function extractLookupIdentifier(rawValue: string) {
  const trimmed = rawValue.trim();
  if (!trimmed) return "";

  if (trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed) as {
        vitalId?: string;
        vital_id?: string;
        patientId?: string;
      };
      return parsed.vitalId ?? parsed.vital_id ?? parsed.patientId ?? trimmed;
    } catch {
      return trimmed;
    }
  }

  return trimmed;
}

export function DoctorDashboard() {
  const router = useRouter();
  const [accessMethod, setAccessMethod] = useState<AccessMethod>("manual");
  const [vitalId, setVitalId] = useState("");
  const [scannedId, setScannedId] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [patientData, setPatientData] = useState<PatientLookupData | null>(null);
  const [showAddDiagnosis, setShowAddDiagnosis] = useState(false);
  const [showAddTreatment, setShowAddTreatment] = useState(false);
  const [diagnosisNote, setDiagnosisNote] = useState("");
  const [treatmentNote, setTreatmentNote] = useState("");
  const [saveStatus, setSaveStatus] = useState<string | null>(null);

  const handleLogout = async () => {
    const supabase = createBrowserSupabaseClient();
    if (supabase) await supabase.auth.signOut();
    document.cookie = `${AUTH_COOKIE_NAME}=; path=/; max-age=0; samesite=lax`;
    document.cookie = `${AUTH_ROLE_COOKIE_NAME}=; path=/; max-age=0; samesite=lax`;
    document.cookie = `${AUTH_LICENSE_COOKIE_NAME}=; path=/; max-age=0; samesite=lax`;
    document.cookie = `${AUTH_LICENSE_VERIFIED_COOKIE_NAME}=; path=/; max-age=0; samesite=lax`;
    router.push("/login");
    router.refresh();
  };

  const loadPatient = async (rawIdentifier: string) => {
    setError(null);
    setSaveStatus(null);
    setLoading(true);

    try {
      const identifier = extractLookupIdentifier(rawIdentifier);
      if (!identifier) {
        throw new Error("Enter a patient ID before looking up the record.");
      }

      const accessToken = getBrowserAccessToken();
      if (!accessToken) {
        throw new Error("Your session expired. Please sign in again.");
      }

      const mapped = await lookupPatientByIdentifier(identifier, accessToken);
      setPatientData(mapped);
      setVitalId(mapped.vitalId);
      setScannedId(mapped.vitalId);
    } catch (caughtError) {
      setPatientData(null);
      setError(caughtError instanceof Error ? caughtError.message : "Lookup failed.");
    } finally {
      setLoading(false);
    }
  };

  const handleManualLookup = async (event: React.FormEvent) => {
    event.preventDefault();
    await loadPatient(vitalId);
  };

  const handleQrLookup = async () => {
    await loadPatient(scannedId);
  };

  const refreshPatientFromResponse = (response: ApiPatientFullProfileResponse) => {
    const mapped = mapApiPatientFullProfileToLookup(response);
    setPatientData(mapped);
    setVitalId(mapped.vitalId);
    setScannedId(mapped.vitalId);
  };

  const handleSaveDiagnosis = async () => {
    if (!diagnosisNote.trim() || !patientData) return;

    setSaving(true);
    setSaveStatus("Saving diagnosis...");
    setError(null);

    try {
      const accessToken = getBrowserAccessToken();
      if (!accessToken) {
        throw new Error("Your session expired. Please sign in again.");
      }

      const response = await fetchFastApiJson<ApiPatientFullProfileResponse>(
        `/api/patients/${encodeURIComponent(patientData.patientId)}/diagnoses`,
        {
          method: "POST",
          accessToken,
          body: JSON.stringify({
            diagnosis: diagnosisNote.trim(),
            notes: diagnosisNote.trim()
          })
        }
      );

      refreshPatientFromResponse(response);
      setSaveStatus("Diagnosis saved to the live patient record.");
      setDiagnosisNote("");
      setShowAddDiagnosis(false);
    } catch (caughtError) {
      setSaveStatus(null);
      setError(caughtError instanceof Error ? caughtError.message : "Unable to save diagnosis.");
    } finally {
      setSaving(false);
    }
  };

  const handleSaveTreatment = async () => {
    if (!treatmentNote.trim() || !patientData) return;

    setSaving(true);
    setSaveStatus("Saving treatment...");
    setError(null);

    try {
      const accessToken = getBrowserAccessToken();
      if (!accessToken) {
        throw new Error("Your session expired. Please sign in again.");
      }

      const response = await fetchFastApiJson<ApiPatientFullProfileResponse>(
        `/api/patients/${encodeURIComponent(patientData.patientId)}/treatments`,
        {
          method: "POST",
          accessToken,
          body: JSON.stringify({
            treatment: treatmentNote.trim(),
            notes: treatmentNote.trim()
          })
        }
      );

      refreshPatientFromResponse(response);
      setSaveStatus("Treatment saved to the live patient record.");
      setTreatmentNote("");
      setShowAddTreatment(false);
    } catch (caughtError) {
      setSaveStatus(null);
      setError(caughtError instanceof Error ? caughtError.message : "Unable to save treatment.");
    } finally {
      setSaving(false);
    }
  };

  const patient = patientData;
  const latestRecord = patient?.medicalRecords[0];

  return (
    <>
      <div className="flex flex-col gap-3 rounded-[1.5rem] border border-white/60 bg-white/70 p-6 backdrop-blur lg:flex-row lg:items-center lg:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.28em] text-teal-700">
            Doctor Dashboard
          </p>
          <h1 className="mt-1 font-serif text-3xl text-slate-900 lg:text-4xl">
            Patient Lookup
          </h1>
          <p className="mt-2 text-sm leading-7 text-slate-500">
            Enter a patient&apos;s VitalID or load a decoded QR payload to open the live medical record.
          </p>
        </div>
        <Button variant="outline" onClick={handleLogout} className="w-fit gap-2">
          <LogOut className="h-4 w-4" /> Sign out
        </Button>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center gap-2">
            <div className="rounded-xl bg-teal-50 p-2 text-teal-700">
              <Search className="h-4 w-4" />
            </div>
            <CardTitle className="text-base">Access Patient Record</CardTitle>
          </div>
          <CardDescription>Choose how to identify the patient</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => {
                setAccessMethod("manual");
                setScannedId("");
                setPatientData(null);
                setError(null);
              }}
              className={`flex items-center justify-center gap-2 rounded-2xl border-2 px-4 py-4 text-sm font-medium transition-all ${
                accessMethod === "manual"
                  ? "border-teal-600 bg-teal-50 text-teal-800"
                  : "border-border bg-slate-50 text-slate-600 hover:bg-slate-100"
              }`}
            >
              <KeyRound className="h-4 w-4" />
              Enter VitalID Manually
            </button>
            <button
              type="button"
              onClick={() => {
                setAccessMethod("qr");
                setVitalId("");
                setPatientData(null);
                setError(null);
              }}
              className={`flex items-center justify-center gap-2 rounded-2xl border-2 px-4 py-4 text-sm font-medium transition-all ${
                accessMethod === "qr"
                  ? "border-teal-600 bg-teal-50 text-teal-800"
                  : "border-border bg-slate-50 text-slate-600 hover:bg-slate-100"
              }`}
            >
              <QrCode className="h-4 w-4" />
              Load QR Patient ID
            </button>
          </div>

          {accessMethod === "manual" ? (
            <form onSubmit={handleManualLookup} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="vitalid">VitalID Number</Label>
                <Input
                  id="vitalid"
                  placeholder="Enter patient VitalID"
                  value={vitalId}
                  onChange={(event) => setVitalId(event.target.value)}
                  required
                  className="font-mono"
                />
              </div>
              <Button type="submit" className="gap-2 bg-teal-700 hover:bg-teal-800" disabled={loading}>
                {loading ? (
                  <>
                    <LoaderCircle className="h-4 w-4 animate-spin" />
                    Searching...
                  </>
                ) : (
                  <>
                    <Search className="h-4 w-4" />
                    Look up Patient
                  </>
                )}
              </Button>
            </form>
          ) : (
            <div className="space-y-4">
              <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-700">
                <Zap className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  <strong>QR lookup:</strong> paste the decoded QR payload or the VitalID inside it to
                  load the live record.
                </span>
              </div>

              <div className="flex flex-col items-center gap-4 rounded-2xl border-2 border-dashed border-teal-200 bg-teal-50/50 p-6">
                <div className="rounded-2xl border border-teal-100 bg-white p-4 shadow-sm">
                  <ScanLine className="h-16 w-16 text-teal-300" />
                </div>
                <div className="w-full max-w-md space-y-2">
                  <Label htmlFor="scanned-patient-id">Scanned patient data</Label>
                  <Input
                    id="scanned-patient-id"
                    placeholder='Paste the QR payload or VitalID, for example {"vitalId":"VID-AB12CD"}'
                    value={scannedId}
                    onChange={(event) => setScannedId(event.target.value)}
                    className="font-mono"
                  />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  className="gap-2 border-teal-200 text-teal-700 hover:bg-teal-50"
                  onClick={handleQrLookup}
                  disabled={loading}
                >
                  {loading ? (
                    <>
                      <LoaderCircle className="h-4 w-4 animate-spin" />
                      Loading patient
                    </>
                  ) : (
                    <>
                      <QrCode className="h-4 w-4" />
                      Load scanned patient
                    </>
                  )}
                </Button>
              </div>
            </div>
          )}

          {error ? (
            <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
              <AlertTriangle className="h-4 w-4 shrink-0" /> {error}
            </div>
          ) : null}

          {saveStatus ? (
            <div className="rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-700">
              {saveStatus}
            </div>
          ) : null}
        </CardContent>
      </Card>

      {patient ? (
        <>
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader className="pb-3">
                <div className="flex items-center gap-2">
                  <div className="rounded-xl bg-teal-50 p-2 text-teal-700">
                    <User className="h-4 w-4" />
                  </div>
                  <CardTitle className="text-base">Patient Details</CardTitle>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  {[
                    { label: "Full Name", value: patient.profile.fullName },
                    { label: "VitalID", value: patient.vitalId },
                    { label: "Blood Type", value: patient.profile.bloodType },
                    { label: "Date of Birth", value: patient.profile.dob || "Not provided" },
                    { label: "Insurance", value: patient.profile.insuranceProvider }
                  ].map((field) => (
                    <div key={field.label} className="rounded-xl bg-slate-50 px-4 py-3">
                      <p className="text-[10px] uppercase tracking-wide text-slate-500">
                        {field.label}
                      </p>
                      <p className="mt-1 text-sm font-semibold text-slate-900">{field.value}</p>
                    </div>
                  ))}
                </div>
                <div className="rounded-xl border border-rose-100 bg-rose-50 px-4 py-3">
                  <p className="text-[10px] uppercase tracking-wide text-rose-500">
                    Emergency Contact
                  </p>
                  <p className="mt-1 text-sm font-semibold text-slate-900">
                    {patient.profile.emergencyContact}
                  </p>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <div className="flex items-center gap-2">
                  <div className="rounded-xl bg-violet-50 p-2 text-violet-700">
                    <Activity className="h-4 w-4" />
                  </div>
                  <CardTitle className="text-base">Latest Vitals</CardTitle>
                </div>
                <CardDescription>Most recent recorded measurements</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                {latestRecord ? (
                  <>
                    <div className="grid grid-cols-2 gap-2">
                      {[
                        { label: "Blood Pressure", value: latestRecord.bloodPressure },
                        { label: "Heart Rate", value: `${latestRecord.heartRate} bpm` },
                        { label: "O2 Saturation", value: `${latestRecord.oxygenSaturation}%` },
                        { label: "Temperature", value: latestRecord.temperature },
                        { label: "Height", value: `${latestRecord.heightCm} cm` },
                        { label: "Weight", value: `${latestRecord.weightKg} kg` }
                      ].map((vital) => (
                        <div key={vital.label} className="rounded-xl bg-slate-50 px-3 py-2">
                          <p className="text-[10px] uppercase tracking-wide text-slate-500">
                            {vital.label}
                          </p>
                          <p className="mt-0.5 text-sm font-bold text-slate-900">{vital.value}</p>
                        </div>
                      ))}
                    </div>
                    <div className="mt-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
                      <p className="mb-2 text-[10px] uppercase tracking-wide text-amber-600">
                        Allergies
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {patient.allergies.length > 0 ? (
                          patient.allergies.map((allergy) => (
                            <Badge key={allergy} variant="warning">
                              {allergy}
                            </Badge>
                          ))
                        ) : (
                          <p className="text-sm text-slate-600">No allergies recorded.</p>
                        )}
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-6 text-sm text-slate-500">
                    No vitals have been recorded for this patient yet.
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader className="pb-3">
                <div className="flex items-center gap-2">
                  <div className="rounded-xl bg-blue-50 p-2 text-blue-700">
                    <Pill className="h-4 w-4" />
                  </div>
                  <CardTitle className="text-base">Current Medications</CardTitle>
                </div>
              </CardHeader>
              <CardContent className="space-y-2">
                {latestRecord?.medications.length ? (
                  latestRecord.medications.map((medication, index) => (
                    <div
                      key={`${medication}-${index}`}
                      className="flex items-center justify-between rounded-xl border border-border/60 bg-slate-50 px-4 py-3"
                    >
                      <div className="flex items-center gap-3">
                        <div className="h-2 w-2 rounded-full bg-teal-500" />
                        <p className="text-sm font-medium text-slate-900">{medication}</p>
                      </div>
                      <Badge variant="secondary">Active</Badge>
                    </div>
                  ))
                ) : (
                  <p className="text-sm text-slate-500">No current medications on record.</p>
                )}
              </CardContent>
            </Card>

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
                {patient.conditions.length > 0 ? (
                  patient.conditions.map((condition, index) => (
                    <div
                      key={`${condition}-${index}`}
                      className="flex items-center gap-3 rounded-xl border border-border/60 bg-slate-50 px-4 py-3"
                    >
                      <div className="h-2 w-2 rounded-full bg-rose-400" />
                      <p className="text-sm font-medium text-slate-900">{condition}</p>
                    </div>
                  ))
                ) : (
                  <p className="text-sm text-slate-500">No conditions on record.</p>
                )}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="rounded-xl bg-teal-50 p-2 text-teal-700">
                    <Plus className="h-4 w-4" />
                  </div>
                  <CardTitle className="text-base">Add New Diagnosis</CardTitle>
                </div>
                <Button variant="ghost" size="sm" onClick={() => setShowAddDiagnosis((value) => !value)}>
                  {showAddDiagnosis ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                </Button>
              </div>
            </CardHeader>
            {showAddDiagnosis ? (
              <CardContent className="space-y-4">
                <div className="space-y-1.5">
                  <Label>Diagnosis Notes</Label>
                  <Textarea
                    placeholder="Enter your diagnosis, observations, and recommended next steps..."
                    rows={4}
                    value={diagnosisNote}
                    onChange={(event) => setDiagnosisNote(event.target.value)}
                  />
                </div>
                <Button onClick={handleSaveDiagnosis} className="gap-2" disabled={saving || !diagnosisNote.trim()}>
                  {saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                  Save Diagnosis
                </Button>
              </CardContent>
            ) : null}
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="rounded-xl bg-violet-50 p-2 text-violet-700">
                    <Plus className="h-4 w-4" />
                  </div>
                  <CardTitle className="text-base">Add New Treatment</CardTitle>
                </div>
                <Button variant="ghost" size="sm" onClick={() => setShowAddTreatment((value) => !value)}>
                  {showAddTreatment ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                </Button>
              </div>
            </CardHeader>
            {showAddTreatment ? (
              <CardContent className="space-y-4">
                <div className="space-y-1.5">
                  <Label>Treatment Details</Label>
                  <Textarea
                    placeholder="Describe the treatment prescribed, medications, dosage, and follow-up instructions..."
                    rows={4}
                    value={treatmentNote}
                    onChange={(event) => setTreatmentNote(event.target.value)}
                  />
                </div>
                <Button onClick={handleSaveTreatment} className="gap-2" disabled={saving || !treatmentNote.trim()}>
                  {saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                  Save Treatment
                </Button>
              </CardContent>
            ) : null}
          </Card>
        </>
      ) : null}
    </>
  );
}
