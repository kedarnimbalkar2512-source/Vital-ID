import { CollaborativeForum } from "@/components/dashboard/collaborative-forum";
import { getDashboardData } from "@/lib/dashboard-data";
import { type ApiForumCaseItem, type ApiForumCasesResponse, fetchFastApiJson } from "@/lib/fastapi";
import { AUTH_COOKIE_NAME } from "@/lib/supabase/client";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

export default async function DiagnosisPage() {
  const data = await getDashboardData();
  if (data.viewer.role !== "doctor") redirect("/dashboard");

  const cookieStore = await cookies();
  const accessToken = cookieStore.get(AUTH_COOKIE_NAME)?.value;
  let initialCases: ApiForumCaseItem[] = [];

  if (accessToken) {
    try {
      const response = await fetchFastApiJson<ApiForumCasesResponse>("/api/forum/cases", {
        accessToken
      });
      initialCases = response.cases;
    } catch {
      initialCases = [];
    }
  }

  return (
    <>
      <div className="flex flex-col gap-3 rounded-[1.5rem] border border-white/60 bg-white/70 p-6 backdrop-blur">
        <p className="text-[11px] font-semibold uppercase tracking-[0.28em] text-teal-700">Collaborative Diagnosis</p>
        <h1 className="font-serif text-3xl text-slate-900 lg:text-4xl">Global Case Forum</h1>
        <p className="text-sm leading-7 text-slate-500 max-w-2xl">
          Post difficult cases for the global doctor community to review. Browse open cases and share your expertise with fellow clinicians worldwide.
        </p>
      </div>
      <CollaborativeForum initialCases={initialCases} currentProfileId={data.profile.id} />
    </>
  );
}
