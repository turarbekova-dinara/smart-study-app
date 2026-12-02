# Smart Study Web App

🌐 **Live demo:** https://smart-study-app-weld.vercel.app
Try it with `demo` / `demo12345`, or create your own account (data is saved in your browser).

A productivity app for students: plan tasks, keep notes, schedule classes and exams, time focus blocks with a Pomodoro timer and study to rain or lo‑fi sounds - all in one place.

## Team Members
- Turarbekova Dinara
- Kuntubay Assylzhan
- Barakhan Akniyet

## Features

| Page | What it does |
|---|---|
| **Login / Register** | Token authentication (log in with username or email), email required at sign-up, strong-password rules, rate-limited attempts, “Forgot your password?” with an email reset link. The demo button only shows in local development |
| **Today** | First-steps checklist for new users, greeting, countdown to the next exam/deadline, today’s focus ring with an editable daily-goal button, focus minutes for the last 7 days, day streak, tasks due soon (quick add, complete with undo), upcoming events |
| **Tasks** | Full CRUD, subjects (colour‑coded), priority, due date, description. Views: To do / Today / Overdue / Completed / All, grouped by Overdue → Today → Tomorrow → Next 7 days → Later. Search, subject filter, edit modal, undo for complete/delete, “focus on this task” |
| **Notes** | Full CRUD, colour, pin, subject, search, Ctrl+S to save. A YouTube lecture link opens **video + notes mode**: big player on top, wide writing area below |
| **Calendar** | Month / week / day views (FullCalendar). Click a day to add a class, exam, deadline, study or personal event; drag to reschedule. Task due dates are shown on the calendar too |
| **Focus** | Pomodoro timer (focus / short break / long break, configurable lengths, auto‑start), keeps running across pages and page refreshes, mini timer in the corner, browser notification + chime, finished blocks are saved to the backend with task & subject |
| **Sounds** | Ambient mixer synthesised in the browser with the Web Audio API (lo‑fi beat, rain, ocean, forest, fireplace, brown noise) + presets, master volume, and a player for your own audio files. No mp3 files needed in the repo |
| **Analytics** | Today / 7 days / 30 days / 12 months / all time; filter by subject; focus per hour-day-month chart with the daily-goal line, running-total progress chart, time by subject, tasks progress per subject, comparison with the previous period, table view |
| **Courses** | YouTube lectures with thumbnails, categories, progress (not started / in progress / finished), add your own courses, “Take notes” creates a linked note |
| **Settings** | Display name, email, daily goal, dark/light mode, Mocha/Plum colours, 6 backgrounds, subjects manager, change password, **download my data (JSON)**, **delete account**, log out |

Dark/light mode, the colour palette (**Mocha, Plum, Midnight, Crimson, Aura, Violet**) and the background (built-in photos, animated glow, or **your own photo**) are saved to the user’s profile on the server.

**Everywhere:** the focus timer and the music player float over every page (drag them anywhere, ✕ hides them without stopping anything); when a block ends a card with “Start break / Skip break” slides into the bottom-right corner. Press **Ctrl/⌘ + K** to search tasks and notes, jump to any page, start the timer, toggle sounds or theme, or add a task for today.
The background is alive (glows lean towards the cursor, dust motes float in the light, film grain) and buttons respond with ripples, lift and a cursor light — all switched off for users who prefer reduced motion.

## Technologies
- **Frontend:** Angular 21 (standalone components, signals, zoneless), FullCalendar, Font Awesome, self‑hosted fonts (Bricolage Grotesque + Figtree)
- **Backend:** Django + Django REST Framework, token authentication, django‑cors‑headers
- **Database:** SQLite (switchable to PostgreSQL in `config/settings.py`)

Smart Study is also a **PWA**: on a phone, “Add to Home screen” installs it like an app, and the app shell keeps loading offline.

## Run it locally

The quickest way (macOS / Linux) is one command from the project folder:
```bash
./start.sh
```
It creates the virtual environment, installs packages, migrates, adds demo data on the first run and starts both servers. Ctrl+C stops both.

Or step by step:

### 1. Backend (port 8000)
```bash
cd backend
python -m venv venv
source venv/bin/activate          # Windows: venv\Scripts\activate
pip install -r requirements.txt
python manage.py migrate
python manage.py seed_demo        # optional: demo / demo12345 with sample data
python manage.py runserver
```
Admin panel: `python manage.py createsuperuser`, then http://127.0.0.1:8000/admin/

Run the API tests: `python manage.py test`

### 2. Frontend (port 4200)
```bash
cd frontend
npm install
npm start
```
Open http://localhost:4200 and log in (or press **Try the demo account** after running `seed_demo`).

## API

All endpoints except register/login need the header `Authorization: Token <token>`.
Every user only sees their own data.

| Method | URL | Description |
|---|---|---|
| POST | `/api/auth/register/` | Create account → `{token, profile}` |
| POST | `/api/auth/login/` | Log in → `{token, profile}` |
| POST | `/api/auth/logout/` | Delete token |
| GET / PATCH | `/api/auth/me/` | Profile: display name, email, theme, background, daily goal |
| POST | `/api/auth/password/` | Change password |
| POST | `/api/auth/password-reset/` | Email a reset link (same answer whether or not the email exists) |
| POST | `/api/auth/password-reset/confirm/` | `{uid, token, new_password}` → logged in |
| GET | `/api/auth/me/export/` | Everything stored about the user as JSON |
| POST | `/api/auth/me/delete/` | `{password}` → deletes the account and all its data |
| GET / POST | `/api/tasks/?status=active\|done&subject=&search=` | List / create tasks |
| GET / PUT / PATCH / DELETE | `/api/tasks/<id>/` | One task (`completed_at` is set automatically) |
| GET / POST | `/api/subjects/` | Subjects with open‑task counts |
| GET / PUT / PATCH / DELETE | `/api/subjects/<id>/` | One subject |
| GET / POST | `/api/notes/?search=&subject=` | List / create notes |
| GET / PUT / PATCH / DELETE | `/api/notes/<id>/` | One note |
| GET / POST | `/api/events/?start=&end=` | Calendar events in a date range |
| GET / PUT / PATCH / DELETE | `/api/events/<id>/` | One event |
| GET / POST | `/api/sessions/?days=7` | Finished focus blocks |
| GET | `/api/analytics/?range=day\|week\|month\|year\|all&subject=<id>\|none` | Focus minutes per hour/day/month, totals, previous-period comparison, by-subject breakdown |
| GET | `/api/stats/` | Dashboard data: today/week minutes, streak, task counts, due soon, upcoming events |

Sample requests are in the `Todo API/` folder.

## Deploying

See **[DEPLOY.md](DEPLOY.md)** - Railway (backend + PostgreSQL) and Vercel (frontend), step by step.
Production settings come from environment variables (`backend/.env.example`): `DEBUG` off, secret key, allowed hosts,
PostgreSQL via `DATABASE_URL`, HTTPS-only cookies and HSTS, gunicorn + whitenoise, emails through Brevo/Resend HTTPS APIs.

## Project structure
```
backend/
  config/         settings (env-driven), root urls, HTTPS email backends
  templates/      password-reset email (text + HTML)
  users/          UserProfile, register/login/logout/me/password, seed_demo command
  tasks/          Subject, Task
  notes/          Note
  calendar_app/   Event
  focus/          StudySession, stats endpoint, API tests
frontend/src/app/
  core/           models, API services, auth service + interceptor + guards,
                  theme, toasts, Pomodoro timer service, sound engine
  layout/         shell (sidebar, top bar, mini players), animated backdrop, toasts
  pages/          auth, home, tasks, notes, calendar, pomodoro, music, courses, settings
```

### Course requirements covered
- **Models:** 6 (`UserProfile`, `Subject`, `Task`, `Note`, `Event`, `StudySession`), ForeignKeys to `User`, `Subject`, `Task`
- **Serializers:** `serializers.Serializer` (Register, Login, ChangePassword) and `ModelSerializer` (Profile, Subject, Task, Note, Event, StudySession)
- **Views:** function‑based (`register`, `login`, `logout`, `change_password`, `notes_list`, `note_detail`, `stats`) and class‑based (`MeView`, `TaskListCreateView`, `TaskDetailView`, generic views for subjects, events, sessions)
- **Auth:** token login/logout, HTTP interceptor adds the token, route guards, 401 → automatic logout
- **Angular:** routing with lazy‑loaded pages, services, `[(ngModel)]` forms, many click events, `@if` / `@for`, error handling with readable messages
