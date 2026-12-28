# Project and Team Management Module

Owner: **Melat** (Member 2)

This module is built inside the existing `auth/backend` and `auth/frontend` setup. It uses the existing login, JWT middleware (`authMiddleware.js`), roles (`student`, `lecturer`, `admin`), API response format, and frontend components.

---

## 1. What It Does

- Create, list, view, edit, and soft-delete group projects.
- Choose or change a supervisor (lecturer).
- Approve or reject pending proposals, and resubmit rejected ones.
- Manage each project's team (1 team per project): view, rename, remove a member, or leave the team.
- Invite students by exact email, list/cancel invites, and accept/reject invites (with a team limit of `6`).

### Frontend Pages

- `/projects` — Project list (search, status filter, pages, **New project** button for students and lecturers).
- `/projects/new` — Create a project (students and lecturers only).
- `/projects/:id` — Project details, edit, supervisor choice, resubmit, approve/reject, and delete.
- `/projects/:id/team` — Team name, members list, remove/leave, invite form, and project invitations table.
- `/invitations` — **My invitations** page to accept or reject pending invites.

---

## 2. Rules

- **Who can create:** Students and lecturers. Admin cannot create projects.
- **Starting status:** Every new project starts as `pending`.
- **Supervisor:**
  - A student can leave `supervisor_id` empty at first.
  - A lecturer creator starts as the supervisor.
  - The creator can choose, change, or clear the supervisor while the project is `pending` or `rejected` (including lecturer creators).
  - Only an active `lecturer` can be chosen as supervisor.
- **Approval and rejection:**
  - Only the chosen supervisor can approve or reject a `pending` project.
  - When rejected, an optional `rejection_reason` is saved and stays visible until resubmit.
  - Only the creator can resubmit a `rejected` project (sets status back to `pending` and clears `rejection_reason`).
- **Locked after approval:**
  - When a project becomes `approved`, all its `pending` invitations are automatically set to `cancelled`.
  - After approval, you cannot edit the project, change the supervisor, rename the team, send new invitations, remove members, or leave the team.
- **Soft delete:**
  - Only the creator can delete a project (allowed even after `approved`).
  - It is hidden using `is_deleted = 1` and `deleted_at`, never erased from the database.
- **Team and limit:**
  - Each project has **one** team. `teamName` is required on create.
  - Default team limit is `6` (`MAX_TEAM_SIZE=6` in `.env` / `config/index.js`, easy to change).
  - A student creator is added to `project_members` and counts inside the limit of `6`.
  - A lecturer creator is **not** added to `project_members` and does not count inside the limit of `6`.
  - Only the creator can rename the team or remove a member (before approval).
  - Members can leave the team (before approval). The creator cannot be removed and cannot leave.
- **Invitations:**
  - Only the creator can send or cancel invitations.
  - Only **students** can be invited, by **exact email** (case-insensitive). There is no user search endpoint.
  - Duplicate `pending` invitations for the same student and project are blocked.
  - A student who rejected (or was cancelled) can be invited again later.
  - Accepting an invite runs inside a database transaction so the team limit cannot be passed.
- **Admin:** Can view all non-deleted projects, teams, and project invitations, but cannot change them.

---

## 3. How to Run and Test

### Backend (`auth/backend/`)

1. Make sure `.env` is configured (optional: set `MAX_TEAM_SIZE=6`).
2. Run migrations (creates the 4 new tables if they do not exist):
   ```bash
   npm run migrate
   ```
3. Start the server:
   ```bash
   npm run dev
   ```
4. Run tests:
   ```bash
   npm test
   npm run test:projects
   ```

### Frontend (`auth/frontend/`)

1. Start the dev server:
   ```bash
   npm run dev
   ```
2. Build check:
   ```bash
   npm run build
   ```

### Quick Try with Two Students

1. Log in as **Student A** → click **Projects** → **New project** → create a project.
2. Open **Manage team**, type **Student B**'s exact email, and click **Send invite**.
3. Log in as **Student B** (or use a private window) → click **My invitations** → **Accept** or **Reject**.
4. Open the team page to see both members (`2 / 6`).

---

## 4. API Addresses

All endpoints require `Authorization: Bearer <token>`. Soft-deleted projects are hidden from all responses.

Response format:
- Success: `{ success: true, message, data }`
- Error: `{ success: false, message, errors? }`

### Projects (`/api/projects`)

| Method & Path | Who can use it | Purpose |
| --- | --- | --- |
| `GET /api/projects/supervisors` | Any logged-in user | List active lecturers (`?search=`) |
| `POST /api/projects` | `student`, `lecturer` | Create project and team (`status: 'pending'`) |
| `GET /api/projects` | Any logged-in user | List accessible projects (`?status=`, `?search=`, `?page=`, `?limit=`) |
| `GET /api/projects/:id` | Creator, member, supervisor, `admin` | View one project, its team, and members |
| `PUT /api/projects/:id` | Creator (not `approved`) | Edit `title`, `description`, `supervisorId` |
| `PATCH /api/projects/:id/supervisor` | Creator (not `approved`) | Set, change, or clear (`null`) supervisor |
| `POST /api/projects/:id/resubmit` | Creator (`rejected` only) | Send back to `pending` and clear `rejectionReason` |
| `POST /api/projects/:id/review` | Chosen supervisor (`pending` only) | Approve or reject (`{ action, rejectionReason? }`) |
| `DELETE /api/projects/:id` | Creator (any status) | Soft-delete project (`is_deleted = 1`) |

### Team & Members (`/api/projects/:id/...`)

| Method & Path | Who can use it | Purpose |
| --- | --- | --- |
| `GET /api/projects/:id/team` | Creator, member, supervisor, `admin` | View team, members, count, and `maxTeamSize` |
| `PUT /api/projects/:id/team` | Creator (not `approved`) | Rename team (`{ teamName }`) |
| `DELETE /api/projects/:id/members/:userId` | Creator (not `approved`) | Remove a member (not creator) |
| `POST /api/projects/:id/leave` | Member (not creator, not `approved`) | Leave the team |

### Invitations (`/api/projects/:id/invitations` & `/api/invitations`)

| Method & Path | Who can use it | Purpose |
| --- | --- | --- |
| `POST /api/projects/:id/invitations` | Creator (not `approved`) | Invite a student by exact email (`{ email }`) |
| `GET /api/projects/:id/invitations` | Creator, `admin` | List project invitations (`?status=`) |
| `PATCH /api/projects/:id/invitations/:invitationId/cancel` | Creator (`pending` only) | Cancel a pending invitation |
| `GET /api/invitations` | Any logged-in user | List my own invitations (`?status=`) |
| `POST /api/invitations/:invitationId/respond` | Invited user (`pending` only) | Accept or reject (`{ action: 'accept' \| 'reject' }`) |

---

## 5. New Database Tables

Created by `auth/backend/migrations/002_create_projects_and_teams.sql` (non-destructive, `CREATE TABLE IF NOT EXISTS`):

- **`projects`** — `id`, `title`, `description`, `status` (`pending`/`approved`/`rejected`), `supervisor_id` (NULL allowed, `ON DELETE SET NULL`), `created_by` (`ON DELETE RESTRICT`), `rejection_reason`, `is_deleted`, `deleted_at`, `created_at`, `updated_at`.
- **`teams`** — `id`, `project_id` (`UNIQUE`, 1 team per project, `ON DELETE CASCADE`), `team_name`, `created_at`, `updated_at`.
- **`project_members`** — `id`, `project_id` (`ON DELETE CASCADE`), `user_id` (`ON DELETE CASCADE`), `joined_at`. `UNIQUE (project_id, user_id)`.
- **`invitations`** — `id`, `project_id` (`ON DELETE CASCADE`), `user_id` (`ON DELETE CASCADE`), `invited_by` (`ON DELETE CASCADE`), `status` (`pending`/`accepted`/`rejected`/`cancelled`), `created_at`, `updated_at`. No unique pair rule so rejected/cancelled students can be invited again.

---

## 6. Files Added (This Module Only)

**Backend:**
- `auth/backend/migrations/002_create_projects_and_teams.sql`
- `auth/backend/src/utils/project.js`
- `auth/backend/src/validators/projectValidators.js`
- `auth/backend/src/controllers/projectController.js`
- `auth/backend/src/controllers/teamController.js`
- `auth/backend/src/routes/projectRoutes.js`
- `auth/backend/src/routes/invitationRoutes.js`
- `auth/backend/tests/project.test.js`

**Frontend:**
- `auth/frontend/src/pages/Projects.jsx`
- `auth/frontend/src/pages/CreateProject.jsx`
- `auth/frontend/src/pages/ProjectDetails.jsx`
- `auth/frontend/src/pages/TeamManagement.jsx`
- `auth/frontend/src/pages/MyInvitations.jsx`

---

## 7. Shared Files Changed (Small Edits Only)

1. `auth/backend/src/config/index.js` — added `maxTeamSize` (`MAX_TEAM_SIZE`, default `6`).
2. `auth/backend/.env.example` — added `MAX_TEAM_SIZE=6`.
3. `auth/backend/src/app.js` — mounted `/api/projects` and `/api/invitations`.
4. `auth/backend/package.json` — added `"test:projects"` script (`"test"` was not changed).
5. `auth/frontend/src/App.jsx` — added routes for `/projects`, `/projects/new`, `/projects/:id`, `/projects/:id/team`, and `/invitations`.
6. `auth/frontend/src/components/Navbar.jsx` — added **Projects** and **My invitations** links.
