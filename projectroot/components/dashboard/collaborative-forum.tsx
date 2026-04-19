"use client";

import {
  CheckCircle2,
  ChevronUp,
  Clock,
  FileSearch,
  Globe,
  Loader2,
  Mail,
  MessageSquare,
  Plus,
  Stethoscope,
  Upload,
  UserCheck,
  X
} from "lucide-react";
import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  buildCaseDisplayId,
  fetchFastApiJson,
  getBrowserAccessToken,
  type ApiForumCaseCreateRequest,
  type ApiForumCaseItem,
  type ApiForumCaseMatchResponse,
  type ApiForumCommentCreateRequest,
  type ApiForumCommentItem,
  type ApiForumCommentsResponse
} from "@/lib/fastapi";
import { formatDateTime } from "@/lib/utils";

interface CollaborativeForumProps {
  initialCases: ApiForumCaseItem[];
  currentProfileId: string;
}

type ForumTab = "global" | "my";
type ReplyState = Record<string, string>;
type CommentsByCaseId = Record<string, ApiForumCommentItem[]>;
type LoadingByCaseId = Record<string, boolean>;

function getStatusVariant(status: string): "success" | "warning" | "secondary" {
  if (status === "Resolved") return "success";
  if (status === "Needs Review") return "warning";
  return "secondary";
}

function getRequiredAccessToken() {
  const accessToken = getBrowserAccessToken();
  if (!accessToken) {
    throw new Error("Your session expired. Please sign in again.");
  }
  return accessToken;
}

function CaseMeta({
  authorName,
  specialty,
  createdAt
}: {
  authorName: string;
  specialty?: string | null;
  createdAt?: string | null;
}) {
  return (
    <p className="flex items-center gap-1.5 text-sm text-slate-600">
      <Stethoscope className="h-3.5 w-3.5 text-slate-400" />
      <span className="font-medium">{authorName}</span>
      <span className="text-slate-400">-</span>
      <span>{specialty || "General Medicine"}</span>
      <span className="text-slate-400">-</span>
      <span className="flex items-center gap-1 text-xs text-slate-400">
        <Clock className="h-3 w-3" />
        {createdAt ? formatDateTime(createdAt) : "Just now"}
      </span>
    </p>
  );
}

export function CollaborativeForum({
  initialCases,
  currentProfileId
}: CollaborativeForumProps) {
  const [cases, setCases] = useState<ApiForumCaseItem[]>(initialCases);
  const [showPostForm, setShowPostForm] = useState(false);
  const [activeTab, setActiveTab] = useState<ForumTab>("global");
  const [savedStatus, setSavedStatus] = useState<string | null>(null);
  const [forumError, setForumError] = useState<string | null>(null);
  const [invitedDoctors, setInvitedDoctors] = useState<Set<string>>(new Set());
  const [postedCaseId, setPostedCaseId] = useState<string | null>(null);

  const [caseTitle, setCaseTitle] = useState("");
  const [caseSpecialty, setCaseSpecialty] = useState("");
  const [caseSymptoms, setCaseSymptoms] = useState("");
  const [caseDescription, setCaseDescription] = useState("");
  const [postingCase, setPostingCase] = useState(false);

  const [matchLoading, setMatchLoading] = useState(false);
  const [matchResult, setMatchResult] = useState<ApiForumCaseMatchResponse | null>(null);
  const [matchError, setMatchError] = useState<string | null>(null);

  const [openDiscussionId, setOpenDiscussionId] = useState<string | null>(null);
  const [replies, setReplies] = useState<ReplyState>({});
  const [commentsByCaseId, setCommentsByCaseId] = useState<CommentsByCaseId>({});
  const [loadingCommentsByCaseId, setLoadingCommentsByCaseId] = useState<LoadingByCaseId>({});
  const [commentSavingCaseId, setCommentSavingCaseId] = useState<string | null>(null);

  const myCases = cases.filter((item) => item.doctor_id === currentProfileId);
  const communityCases = cases.filter((item) => item.doctor_id !== currentProfileId);

  const handleInvite = (doctorName: string) => {
    setInvitedDoctors((previous) => new Set(previous).add(doctorName));
  };

  const loadComments = async (caseId: string) => {
    if (commentsByCaseId[caseId]) return;

    setLoadingCommentsByCaseId((previous) => ({ ...previous, [caseId]: true }));
    setForumError(null);

    try {
      const response = await fetchFastApiJson<ApiForumCommentsResponse>(
        `/api/forum/cases/${encodeURIComponent(caseId)}/comments`,
        {
          accessToken: getRequiredAccessToken()
        }
      );
      setCommentsByCaseId((previous) => ({ ...previous, [caseId]: response.comments }));
    } catch (caughtError) {
      setForumError(
        caughtError instanceof Error ? caughtError.message : "Unable to load case discussion."
      );
    } finally {
      setLoadingCommentsByCaseId((previous) => ({ ...previous, [caseId]: false }));
    }
  };

  const toggleDiscussion = async (caseId: string) => {
    if (openDiscussionId === caseId) {
      setOpenDiscussionId(null);
      return;
    }

    setOpenDiscussionId(caseId);
    await loadComments(caseId);
  };

  const handlePostCase = async () => {
    if (!caseTitle.trim() || !caseDescription.trim()) return;

    setForumError(null);
    setSavedStatus(null);
    setMatchResult(null);
    setMatchError(null);
    setPostingCase(true);

    try {
      const accessToken = getRequiredAccessToken();
      const payload: ApiForumCaseCreateRequest = {
        title: caseTitle.trim(),
        specialty: caseSpecialty.trim() || "General Medicine",
        symptoms: caseSymptoms.trim() || null,
        description: caseDescription.trim(),
        status: "Shared"
      };

      const createdCase = await fetchFastApiJson<ApiForumCaseItem>("/api/forum/cases", {
        method: "POST",
        accessToken,
        body: JSON.stringify(payload)
      });

      setCases((previous) => [createdCase, ...previous.filter((item) => item.id !== createdCase.id)]);
      setPostedCaseId(createdCase.id);
      setActiveTab("my");
      setShowPostForm(false);
      setSavedStatus("Your case is now live in the forum.");
      setCaseTitle("");
      setCaseSpecialty("");
      setCaseSymptoms("");
      setCaseDescription("");

      setMatchLoading(true);
      try {
        const matchResponse = await fetchFastApiJson<ApiForumCaseMatchResponse>(
          "/api/forum/cases/match",
          {
            method: "POST",
            accessToken,
            body: JSON.stringify({
              title: payload.title,
              specialty: payload.specialty,
              description: payload.description
            })
          }
        );
        setMatchResult(matchResponse);
      } catch (caughtError) {
        setMatchError(
          caughtError instanceof Error
            ? caughtError.message
            : "Unable to load AI match results for this case."
        );
      } finally {
        setMatchLoading(false);
      }
    } catch (caughtError) {
      setForumError(caughtError instanceof Error ? caughtError.message : "Unable to post case.");
    } finally {
      setPostingCase(false);
    }
  };

  const handleReply = async (caseId: string) => {
    const comment = replies[caseId]?.trim();
    if (!comment) return;

    setForumError(null);
    setSavedStatus(null);
    setCommentSavingCaseId(caseId);

    try {
      const payload: ApiForumCommentCreateRequest = { comment };
      const createdComment = await fetchFastApiJson<ApiForumCommentItem>(
        `/api/forum/cases/${encodeURIComponent(caseId)}/comments`,
        {
          method: "POST",
          accessToken: getRequiredAccessToken(),
          body: JSON.stringify(payload)
        }
      );

      setCommentsByCaseId((previous) => ({
        ...previous,
        [caseId]: [...(previous[caseId] ?? []), createdComment]
      }));
      setReplies((previous) => ({ ...previous, [caseId]: "" }));
      setSavedStatus("Your comment has been shared with the case thread.");
    } catch (caughtError) {
      setForumError(
        caughtError instanceof Error ? caughtError.message : "Unable to post your comment."
      );
    } finally {
      setCommentSavingCaseId(null);
    }
  };

  const renderDiscussion = (caseItem: ApiForumCaseItem) => {
    const comments = commentsByCaseId[caseItem.id] ?? [];
    const isLoading = loadingCommentsByCaseId[caseItem.id];
    const isSaving = commentSavingCaseId === caseItem.id;

    return (
      <div className="space-y-4 border-t border-border/50 pt-4">
        <div className="space-y-3">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-500">
            Discussion
          </p>

          {isLoading ? (
            <div className="flex items-center gap-2 rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading comments...
            </div>
          ) : comments.length > 0 ? (
            comments.map((comment) => (
              <div
                key={comment.id}
                className="rounded-2xl border border-border/60 bg-slate-50 px-4 py-3"
              >
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm font-semibold text-slate-900">{comment.author_name}</p>
                  <p className="text-xs text-slate-400">
                    {comment.created_at ? formatDateTime(comment.created_at) : "Just now"}
                  </p>
                </div>
                <p className="mt-2 text-sm leading-7 text-slate-700">{comment.comment}</p>
              </div>
            ))
          ) : (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 px-4 py-4 text-sm text-slate-500">
              No comments yet. Start the discussion for this case.
            </div>
          )}
        </div>

        <div className="space-y-3">
          <Label htmlFor={`reply-${caseItem.id}`}>Add a clinical note</Label>
          <Textarea
            id={`reply-${caseItem.id}`}
            placeholder="Share your clinical insight, suggested next steps, or a differential to explore..."
            rows={3}
            value={replies[caseItem.id] ?? ""}
            onChange={(event) =>
              setReplies((previous) => ({
                ...previous,
                [caseItem.id]: event.target.value
              }))
            }
          />
          <div className="flex gap-2">
            <Button
              size="sm"
              className="gap-1.5"
              onClick={() => handleReply(caseItem.id)}
              disabled={isSaving || !(replies[caseItem.id] ?? "").trim()}
            >
              {isSaving ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Sharing...
                </>
              ) : (
                <>
                  <MessageSquare className="h-3.5 w-3.5" />
                  Share Comment
                </>
              )}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setOpenDiscussionId(null)}>
              <X className="h-3.5 w-3.5" />
              Close
            </Button>
          </div>
        </div>
      </div>
    );
  };

  const renderCaseCard = (caseItem: ApiForumCaseItem) => {
    const isOpen = openDiscussionId === caseItem.id;
    const isMine = caseItem.doctor_id === currentProfileId;

    return (
      <Card key={caseItem.id} className={postedCaseId === caseItem.id ? "border-teal-300 ring-1 ring-teal-200" : ""}>
        <CardContent className="space-y-4 pt-5">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="rounded-lg border border-teal-200 bg-teal-50 px-2 py-0.5 font-mono text-xs font-bold text-teal-700">
                  {buildCaseDisplayId(caseItem.id)}
                </span>
                <Badge variant={getStatusVariant(caseItem.status)}>{caseItem.status}</Badge>
                {isMine ? <Badge variant="outline">Your case</Badge> : null}
              </div>
              <p className="text-lg font-semibold text-slate-900">{caseItem.title}</p>
              <CaseMeta
                authorName={caseItem.author_name}
                specialty={caseItem.specialty}
                createdAt={caseItem.created_at}
              />
            </div>
          </div>

          {caseItem.symptoms ? (
            <div className="rounded-xl border border-amber-100 bg-amber-50 px-4 py-3">
              <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-amber-700">
                Symptoms
              </p>
              <p className="mt-1 text-sm leading-7 text-slate-700">{caseItem.symptoms}</p>
            </div>
          ) : null}

          <p className="text-sm leading-7 text-slate-700">{caseItem.description}</p>

          <Button
            size="sm"
            variant="outline"
            className="gap-1.5"
            onClick={() => void toggleDiscussion(caseItem.id)}
          >
            <MessageSquare className="h-3.5 w-3.5" />
            {isOpen ? "Hide discussion" : isMine ? "View discussion" : "Respond to this case"}
          </Button>

          {isOpen ? renderDiscussion(caseItem) : null}
        </CardContent>
      </Card>
    );
  };

  return (
    <>
      {savedStatus ? (
        <div className="rounded-2xl border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-700">
          {savedStatus}
        </div>
      ) : null}

      {forumError ? (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {forumError}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex gap-2">
          <Button
            variant={activeTab === "global" ? "default" : "outline"}
            size="sm"
            onClick={() => setActiveTab("global")}
            className="gap-1.5"
          >
            <Globe className="h-3.5 w-3.5" />
            Global Cases
          </Button>
          <Button
            variant={activeTab === "my" ? "default" : "outline"}
            size="sm"
            onClick={() => setActiveTab("my")}
            className="gap-1.5"
          >
            <Stethoscope className="h-3.5 w-3.5" />
            My Posted Cases
          </Button>
        </div>

        <Button onClick={() => setShowPostForm((value) => !value)} className="gap-1.5" size="sm">
          {showPostForm ? (
            <>
              <ChevronUp className="h-3.5 w-3.5" />
              Hide Form
            </>
          ) : (
            <>
              <Plus className="h-3.5 w-3.5" />
              Post a Case
            </>
          )}
        </Button>
      </div>

      {showPostForm ? (
        <Card className="border-teal-200 bg-teal-50/50">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Post a Difficult Case</CardTitle>
            <CardDescription>
              Describe the case and the FastAPI forum service will persist it, then run AI matching for specialists and similar cases.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="forum-title">Case title</Label>
                <Input
                  id="forum-title"
                  placeholder="e.g. Unexplained hepatomegaly in a 9-year-old"
                  value={caseTitle}
                  onChange={(event) => setCaseTitle(event.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="forum-specialty">Specialty</Label>
                <Input
                  id="forum-specialty"
                  placeholder="e.g. Hepatology"
                  value={caseSpecialty}
                  onChange={(event) => setCaseSpecialty(event.target.value)}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="forum-symptoms">Symptoms / key findings</Label>
              <Input
                id="forum-symptoms"
                placeholder="e.g. recurrent seizures, poor AED response, subtle MRI changes"
                value={caseSymptoms}
                onChange={(event) => setCaseSymptoms(event.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="forum-description">Case description</Label>
              <Textarea
                id="forum-description"
                placeholder="Describe the anonymized case, workup so far, what has been ruled out, and the help you want from colleagues..."
                rows={5}
                value={caseDescription}
                onChange={(event) => setCaseDescription(event.target.value)}
              />
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Button variant="outline" className="gap-1.5" size="sm" type="button">
                <Upload className="h-3.5 w-3.5" />
                Attach Scans / Reports
              </Button>
              <Button
                type="button"
                onClick={handlePostCase}
                className="gap-1.5"
                disabled={postingCase || !caseTitle.trim() || !caseDescription.trim()}
              >
                {postingCase ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Posting...
                  </>
                ) : (
                  <>
                    <Globe className="h-3.5 w-3.5" />
                    Post and Find Matches
                  </>
                )}
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {matchLoading || matchResult || matchError ? (
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <div className="h-px flex-1 bg-border" />
            <span className="text-xs font-semibold uppercase tracking-widest text-slate-400">
              AI Match Results
            </span>
            <div className="h-px flex-1 bg-border" />
          </div>

          {matchLoading ? (
            <Card className="border-dashed border-teal-300">
              <CardContent className="flex items-center justify-center gap-3 py-10 text-slate-500">
                <Loader2 className="h-5 w-5 animate-spin text-teal-600" />
                <p className="text-sm">
                  The forum AI is analyzing your case and finding relevant matches...
                </p>
              </CardContent>
            </Card>
          ) : null}

          {matchError ? (
            <Card className="border-rose-200 bg-rose-50">
              <CardContent className="pt-5 text-sm text-rose-700">{matchError}</CardContent>
            </Card>
          ) : null}

          {matchResult ? (
            <div className="grid gap-6 lg:grid-cols-2">
              <Card>
                <CardHeader className="pb-3">
                  <div className="flex items-center gap-2">
                    <div className="rounded-xl bg-teal-50 p-2 text-teal-700">
                      <UserCheck className="h-4 w-4" />
                    </div>
                    <div>
                      <CardTitle className="text-base">Relevant Specialists</CardTitle>
                      <CardDescription>
                        Suggested doctors matched from the AI case analysis.
                      </CardDescription>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  {matchResult.matched_doctors.length > 0 ? (
                    matchResult.matched_doctors.map((doctor) => (
                      <div
                        key={`${doctor.name}-${doctor.hospital}`}
                        className="space-y-2 rounded-2xl border border-border/60 bg-slate-50 p-4"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-semibold text-slate-900">{doctor.name}</p>
                            <p className="text-xs text-slate-500">
                              {doctor.specialty} - {doctor.hospital}
                            </p>
                            <p className="text-xs text-slate-400">{doctor.country}</p>
                          </div>
                          <Button
                            size="sm"
                            variant={invitedDoctors.has(doctor.name) ? "secondary" : "outline"}
                            className="shrink-0 gap-1.5 text-xs"
                            onClick={() => handleInvite(doctor.name)}
                            disabled={invitedDoctors.has(doctor.name)}
                          >
                            {invitedDoctors.has(doctor.name) ? (
                              <>
                                <CheckCircle2 className="h-3 w-3" />
                                Invited
                              </>
                            ) : (
                              <>
                                <Mail className="h-3 w-3" />
                                Invite to Case
                              </>
                            )}
                          </Button>
                        </div>
                        <p className="rounded-lg border border-teal-100 bg-teal-50 px-3 py-1.5 text-xs leading-5 text-teal-700">
                          {doctor.reason}
                        </p>
                      </div>
                    ))
                  ) : (
                    <p className="text-sm text-slate-500">
                      No specialist suggestions came back for this case yet.
                    </p>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-3">
                  <div className="flex items-center gap-2">
                    <div className="rounded-xl bg-violet-50 p-2 text-violet-700">
                      <FileSearch className="h-4 w-4" />
                    </div>
                    <div>
                      <CardTitle className="text-base">Similar Past Cases</CardTitle>
                      <CardDescription>
                        Similar cases returned by the AI match endpoint.
                      </CardDescription>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  {matchResult.similar_cases.length > 0 ? (
                    matchResult.similar_cases.map((caseMatch) => (
                      <div
                        key={`${caseMatch.case_id}-${caseMatch.title}`}
                        className="space-y-2 rounded-2xl border border-border/60 bg-slate-50 p-4"
                      >
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="rounded-lg border border-violet-200 bg-violet-50 px-2 py-0.5 font-mono text-xs font-bold text-violet-700">
                            {caseMatch.case_id}
                          </span>
                          <Badge variant="secondary">{caseMatch.specialty}</Badge>
                        </div>
                        <p className="text-sm font-medium text-slate-900">{caseMatch.title}</p>
                        <p className="text-xs leading-5 text-slate-500">{caseMatch.description}</p>
                        <div className="rounded-xl border border-teal-200 bg-teal-50 px-3 py-2.5">
                          <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-teal-600">
                            Resolution
                          </p>
                          <p className="text-xs leading-5 text-teal-800">{caseMatch.resolution}</p>
                        </div>
                      </div>
                    ))
                  ) : (
                    <p className="text-sm text-slate-500">
                      No similar prior cases were returned for this post.
                    </p>
                  )}
                </CardContent>
              </Card>
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="space-y-4">
        {activeTab === "global" ? (
          <>
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              {communityCases.length} community case(s) currently available
            </p>
            {communityCases.length > 0 ? (
              communityCases.map(renderCaseCard)
            ) : (
              <Card>
                <CardContent className="pt-6 text-center text-slate-400">
                  <Globe className="mx-auto mb-3 h-8 w-8 opacity-30" />
                  <p className="text-sm">No community cases are available right now.</p>
                </CardContent>
              </Card>
            )}
          </>
        ) : (
          <>
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              {myCases.length} case(s) you&apos;ve posted
            </p>
            {myCases.length > 0 ? (
              myCases.map(renderCaseCard)
            ) : (
              <Card>
                <CardContent className="pt-6 text-center text-slate-400">
                  <Globe className="mx-auto mb-3 h-8 w-8 opacity-30" />
                  <p className="text-sm">You haven&apos;t posted any cases yet.</p>
                  <p className="mt-1 text-xs">
                    Use &quot;Post a Case&quot; to get help from the doctor network.
                  </p>
                </CardContent>
              </Card>
            )}
          </>
        )}
      </div>
    </>
  );
}
