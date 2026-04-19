from pydantic import BaseModel, EmailStr, Field


class PatientSignupRequest(BaseModel):
    full_name: str = Field(min_length=1)
    email: EmailStr
    password: str = Field(min_length=6)
    blood_group: str = Field(min_length=1)
    dob: str = Field(min_length=1)
    emergency_contact: str | None = None
    allergies: list[str] = Field(default_factory=list)


class PatientSignupResponse(BaseModel):
    auth_user_id: str
    profile_id: str
    patient_id: str
    vital_id: str
    email: EmailStr
    full_name: str
    role: str = "patient"


class DoctorLicenseCheckRequest(BaseModel):
    license_number: str = Field(min_length=1)


class DoctorLicenseCheckResponse(BaseModel):
    license_number: str
    license_verified: bool
    message: str
