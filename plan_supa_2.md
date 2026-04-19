You are acting as a senior full-stack engineer.

Context:
- The frontend has been updated.
- The new frontend screens/flows are not fully connected to Supabase-backed endpoints yet.
- Backend stack is FastAPI.
- Authentication and database are handled with Supabase.
- I want you to go through the provided file(s) carefully and create a similar-level integration plan for the new frontend changes.
- Do not invent routes, schemas, tables, or business logic unless they are strongly implied by the code.
- Preserve the existing architecture and coding style as much as possible.

Your task:
1. Read the provided file(s) completely.
2. Identify all newly added or changed frontend flows, API calls, missing endpoint mappings, auth dependencies, data requirements, and Supabase integration gaps.
3. Compare what the frontend now expects vs what the FastAPI + Supabase backend currently appears to support.
4. Produce a precise implementation plan to integrate the new frontend changes into the backend.

Important constraints:
- Proceed only if you are at least 95% confident you understand the flow from the provided code.
- If confidence is below 95%, do NOT guess and do NOT start implementation. Instead, list only the exact clarifying questions needed.
- Do not produce vague suggestions.
- Do not give generic theory.
- Do not include errors, broken code, or placeholder nonsense.
- Keep the plan practical and aligned with real FastAPI + Supabase integration.

What to analyze:
- Expected frontend endpoints
- Request/response payload shapes
- Auth flow and user/session handling
- Supabase table interactions
- RLS/security implications
- Backend route additions or modifications
- Service layer changes
- Schema/Pydantic changes
- Repository/data-access changes
- Environment/config changes if needed
- Any migration or SQL policy updates if required
- Edge cases and validation needs

Output format:
Return your answer in this exact structure:

## 1. Understanding of the frontend change
- Summarize what the updated frontend is trying to do.
- Mention each major flow/screen/action affected.

## 2. Missing backend-to-frontend connections
Create a table with columns:
- Frontend Flow
- Expected Endpoint / Action
- Current Gap
- Required Backend Change
- Supabase Dependency

## 3. Detailed integration plan
Break this into numbered phases such as:
- Phase 1: Route mapping
- Phase 2: Schemas
- Phase 3: Services
- Phase 4: Repository / Supabase queries
- Phase 5: Auth / authorization
- Phase 6: SQL / RLS / migrations
- Phase 7: Testing and validation

For each phase, mention:
- files likely to change
- what should be added/edited
- why it is needed
- dependency order

## 4. API contract proposal
For every needed endpoint, specify:
- method
- route
- purpose
- request body
- response body
- auth requirement
- failure cases

## 5. Supabase integration details
Explain:
- which tables are involved
- which columns may be required
- whether joins, filters, inserts, updates, or policies are needed
- any RLS or auth considerations

## 6. Risks / assumptions
List only real assumptions based on the code.
Clearly separate:
- confirmed from code
- inferred from code

## 7. Implementation order
Give the exact safest order to implement so nothing breaks.

## 8. Final verdict
End with one of these:
- “I am 95%+ confident in this plan.”
or
- “I am below 95% confidence; clarification needed.”

If below 95% confidence, output only the clarification questions and nothing else.

Additional instructions:
- Be specific to the given codebase.
- Reuse existing patterns from the project.
- Prefer minimal-change integration over unnecessary rewrites.
- If a frontend flow already partially matches an existing backend route, say whether it should be reused, extended, or replaced.
- Flag anything that could break auth, session handling, or data consistency.
- Do not write code yet unless explicitly asked later. Right now I want the integration plan only.