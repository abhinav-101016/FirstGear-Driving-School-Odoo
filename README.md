# FirstGear Driving School — Management System (Odoo Hackathon)

Digital backbone for FirstGear Driving School (Pune): schema-isolated, event-driven backend covering learners, instructors, scheduling, GST billing/payments, fleet & RTO tracking, audit analytics, and async notifications.

## Repository Structure (Zero-Conflict Team Layout)

Each team member works **strictly inside their own service folder** under `backend/services/`. Never edit another teammate's service folder or root files on a feature branch.

```text
FirstGear-Driving-School-Odoo/
├── README.md
├── .gitignore
└── backend/
    └── services/
        ├── firstgear-auth-rbac/   # Module 1: Auth, JWT & RBAC (schema: auth.*)
        ├── onboarding/            # Module 2: Evaluations & enrollments (schema: onboarding.*)
        ├── scheduling/            # Module 3: Shifts, slots & locks (schema: scheduling.*)
        ├── billing/               # Module 4: GST invoices, split payments & payouts (schema: billing.*)
        ├── fleet-rto/             # Module 5: Fleet, logs, progress, RTO (schema: fleet.*)
        ├── audit/                 # Module 6: Immutable audit & admin analytics (schema: audit.*)
        └── notifications/         # Module 7: Async email/SMS worker (schema: notifications.*)
```

## Team Git Workflow (No Merge Conflicts)

1. **Pull latest `main` first**
   ```bash
   git checkout main
   git pull origin main
   ```
2. **Create your own branch from `main`**
   ```bash
   git checkout -b <your-name-or-service>
   ```
3. **Add/edit only your folder** under `backend/services/<your-service>/`.
4. **Commit & push your branch**
   ```bash
   git add backend/services/<your-service>
   git commit -m "feat(<your-service>): implement <summary>"
   git push -u origin <your-name-or-service>
   ```
5. **Open a Pull Request into `main`** — because every service is isolated in its own directory and PostgreSQL schema, PRs merge cleanly with zero conflicts.

## Shared Integration Contract

- **Auth JWT Payload**: `{ userId, role, linkedLearnerId?, linkedLearnerIds?, mustChangePassword, profileComplete, tokenVersion }`
- **Roles**: `ADMIN`, `FIELD_STAFF`, `OFFICE_STAFF`, `INSTRUCTOR`, `PARENT`, `CHILD`, `SELF`
- **Hard Rule**: `CHILD` role is strictly blocked (`403 Forbidden`) on all `/payments/*` and `/billing/*` routes.
- **No Cross-Schema SQL**: Services communicate only via internal service APIs or Redis/BullMQ events (e.g., `INSTRUCTOR_PASSED`, `EXTRA_LESSON_BOOKED`).
- **Env Secrets**: Copy `.env.example` → `.env` locally (never commit `.env`). All services share the same `JWT_SECRET`, `JWT_ISSUER`, and `JWT_AUDIENCE`.
