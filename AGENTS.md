# AGENTS.md

## Standing conventions

1. **Home Chapter is the default reference.** When a request or question does
   not name a chapter, answer and build for the **Home Chapter** — the default
   tenant `d1000000-0000-4000-8000-000000000001` (`BNI Influencers`). Any other
   chapter is an explicit exception the user must name. Never design a flow
   where the Home Chapter needs manual per-user setup while another chapter
   does not; the reverse is fine.

2. **App users vs BNI members are different things.**
   - `members` = people created by XLS import; their chapter is derived by
     `lib/member-chapters.ts` (bold/Detail chapter, else home). Never manual.
   - `tenant_members` = app users (Firebase uids) mapped to a chapter.

## Repo facts

- Default/home tenant: `d1000000-0000-4000-8000-000000000001`, name
  `BNI Influencers`. **The home chapter never comes from `.env`** (the
  `NEXT_PUBLIC_CHAPTER_NAME` variable is gone): it is `tenants.home_chapter_name`
  (Settings) else the tenant's own name. Slip and PALMS files name their chapter in a
  `Chapter` header cell (`Influencers` = `BNI Influencers`); a file for another/unclear
  chapter makes the import offer an existing-chapter dropdown + a new-chapter box
  (`lib/chapter-target.ts`). Each import preview lists the NEW home-chapter members as
  checkboxes (ticked by default); un-ticked ones are not added (PALMS: their attendance
  is skipped too). Settings (`/settings`): switch chapter, add chapter, pick home chapter.
- **No roles.** Roles (admin/member) were removed on 2026-10-05: every member
  of a tenant can import, browse, export, toggle members and chat. Only sign-in
  and membership are enforced, in `lib/server-auth.ts`. `tenant_members.role`
  (migration 005) is still in the DB but unused, so roles can be re-applied later.
- Sign-in is Google (email) only; `app/login/page.tsx` has no phone/OTP flow.
- **Open sign-in**: the first sign-in auto-grants the **Home Chapter**
  (`lib/tenant-grant.ts`, idempotent upsert) — no SQL per user. Membership in
  any *other* chapter stays a manual SQL insert.
- **Traffic Lights = BNI's own reports** (2026-10-14): imported from the panel at the top of `/traffic-lights` (not on `/import` since 2026-10-16) from the **Chapter Summary PALMS Report** + **Chapter Sponsor Report** into `traffic_palms_rows` / `traffic_sponsor_rows` (**`010_traffic_reports.sql` is NEW — the user runs it**); the slip tables are no longer used for that screen.
- **`011_power_teams.sql` is NEW — the user runs it** (2026-11-20): `power_teams` table + `members.power_team_id`, seeded with the Home Chapter's 5 teams and 75 assignments from the Nov 2026 ASK sheet PDF (Rajesh Aggarwal / Lecon Financial = Rajesh Kumar Agarwal, same email, added 2026-11-25). The Members screen shows and filters it (2026-11-20).
- **`012_conclave_pairs.sql` is NEW — the user runs it** (2026-12-09): `conclave_pairs` table so the 121 Conclave pairs are saved on the server (shared by every visitor); until it is run the screen keeps the old per-browser saving.
- Migrations `001`–`007` are applied (**`008_member_aliases.sql` is NEW — the user runs it**: remembered member merges; `009_chat_owner_name.sql` is optional: chat owner names now come from the Firebase account itself) (006 = `member_attendance` for the PALMS
  Chapter Summary import, 007 = `palms_stats` for the PALMS-vs-slips
  comparison). No `DATABASE_URL` in `.env.local`, so the
  user runs any new DDL in the Supabase SQL editor.
- Build = `npm run build`; e2e suites in `tests/` need the prod server on
  :3000 (`npm run start`).

## Flow

Docs (`docs/PRD.md` → `docs/SYSTEM.md` → `docs/ARCHITECTURE.md`) before code;
minimal diffs; no commits unless asked.