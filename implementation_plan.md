# Implementation Plan - Jonomot (BD Citizen Engagement Portal)

> **Not part of the IoT Smart Saline Stand.** Unrelated historical note — see root `README.md` for this repo’s real docs.

Jonomot (জনমত) is a production-grade, secure, and visually stunning web platform designed for Bangladeshi citizens to voice local/national problems, suggest solutions, propose policy enhancements, and request direct governmental intervention. 

The application facilitates direct interaction between:
1. **Citizens** (Users who post, filter, vote, save, and earn points).
2. **Ministries** (Official profiles linked to categories, viewing tagged issues, starring/saving posts, commenting authoritatively, and creating polls).
3. **Private Organizations** (Paid survey conductors seeking public opinion).
4. **Admins** (Moderators, payment verifiers, and role approvers).

The visual aesthetic is inspired by the Bangladesh National Flag, employing a curated, high-end color palette of deep forest green, pure white, and crimson red accents, wrapped in a responsive, glassmorphic UI.

---

## Technical Stack & Architecture

### Backend: PHP Laravel
- **Framework Version**: Laravel 11 (utilizing modern routing, dependency injection, and clean structures).
- **Database**: MySQL 8.0 (strict constraints, foreign keys, indexes, and optimized query scopes).
- **Authentication**: Laravel Sanctum (Stateful SPA authentication & API token authentication).
- **Storage**: Laravel Storage (with symbolic links) for secure image uploads.
- **Queue/Workers**: Database queue driver for processing async notification emails/SMS alerts and points ledger updates.

### Frontend: React JS (Vite)
- **Framework/Bundler**: React 18+ with Vite (for fast HMR and builds).
- **State Management**: React Context / Redux Toolkit (for global auth state, point tracking, and system notifications).
- **Styling**: Vanilla CSS with custom properties (CSS variables) to support dark/light modes and responsive grids.
- **Routing**: React Router DOM v6.
- **Data Fetching**: Axios with interceptors for JWT/Sanctum token inclusion, CSRF protection, and error handling.
- **Charts**: Recharts or Chart.js for analytics dashboards (ministries and companies).

### Third-Party API Integrations (Mocked/Sanboxed for Production Readiness)
1. **NID Verification API (National ID Card)**: Validates citizen voter eligibility using a simulated government gateway.
2. **SSLCommerz Payment Gateway**: Integrates sandbox payments for Private Orgs to fund surveys.
3. **Bangladesh Geo-Locations API**: Dynamically loads Divisions, Districts, and Upazilas for precise localization of problem posts.
4. **Laravel Mail/SMS Gateway**: Notifies users and targeted ministries.

---

## Database Schema Design

Below is the entity-relationship outline, optimized with indexing on foreign keys, search fields, and composite keys for query acceleration.

```mermaid
erDiagram
    USERS {
        bigint id PK
        string name
        string email UK
        string password
        string role "citizen | ministry | company | admin"
        string address
        string division
        string district
        string upazila
        string nid_number UK
        boolean is_nid_verified
        int points
        timestamp email_verified_at
        timestamps
    }
    
    MINISTRY_DETAILS {
        bigint id PK
        bigint user_id FK "Cascade"
        string ministry_name UK
        string official_code UK "e.g. MOT"
        text description
        string website_url
        boolean is_verified
        timestamps
    }

    COMPANY_DETAILS {
        bigint id PK
        bigint user_id FK "Cascade"
        string company_name
        string bin_number UK
        string sector
        boolean is_verified
        timestamps
    }

    CATEGORIES {
        bigint id PK
        string name UK
        string slug UK
        text description
        timestamps
    }

    POSTS {
        bigint id PK
        bigint user_id FK
        string title
        text content
        string image_path
        string post_type "problem | solution | policy | advice"
        integer likes_count
        integer dislikes_count
        string status "active | flagged | archived"
        timestamps
    }

    POST_MINISTRY {
        bigint post_id FK
        bigint ministry_id FK
    }

    POST_VOTES {
        bigint id PK
        bigint user_id FK
        bigint post_id FK
        string vote_type "like | dislike"
        timestamps
    }

    POST_SAVES {
        bigint id PK
        bigint user_id FK
        bigint post_id FK
        timestamps
    }

    POST_REPORTS {
        bigint id PK
        bigint user_id FK
        bigint post_id FK
        string reason
        text details
        string status "pending | resolved | dismissed"
        timestamps
    }

    USER_INTERESTS {
        bigint user_id FK
        bigint category_id FK
    }

    POLLS {
        bigint id PK
        bigint creator_id FK "User id of creator"
        string title
        text description
        string creator_type "ministry | company | citizen"
        integer reward_points
        string payment_status "unpaid | paid | free"
        string transaction_id UK
        decimal amount
        timestamp expires_at
        timestamps
    }

    POLL_OPTIONS {
        bigint id PK
        bigint poll_id FK
        string option_text
        timestamps
    }

    POLL_RESPONSES {
        bigint id PK
        bigint user_id FK
        bigint poll_id FK
        bigint poll_option_id FK
        timestamps
    }

    COMMENTS {
        bigint id PK
        bigint post_id FK
        bigint user_id FK "Directly links to commenter"
        text content
        bigint parent_id FK "Self-referencing for replies"
        timestamps
    }

    POINTS_LEDGER {
        bigint id PK
        bigint user_id FK
        integer amount
        string type "credit | debit"
        string description
        timestamps
    }

    USERS ||--|| MINISTRY_DETAILS : "extends"
    USERS ||--|| COMPANY_DETAILS : "extends"
    USERS ||--o{ POSTS : "creates"
    USERS ||--o{ POST_VOTES : "casts"
    USERS ||--o{ POST_SAVES : "saves"
    USERS ||--o{ POST_REPORTS : "flags"
    USERS ||--o{ USER_INTERESTS : "has"
    USERS ||--o{ POLL_RESPONSES : "votes"
    USERS ||--o{ COMMENTS : "comments"
    USERS ||--o{ POINTS_LEDGER : "earns/spends"
    
    POSTS ||--o{ POST_MINISTRY : "targets"
    POSTS ||--o{ POST_VOTES : "receives"
    POSTS ||--o{ POST_SAVES : "is_saved_by"
    POSTS ||--o{ POST_REPORTS : "is_flagged_by"
    POSTS ||--o{ COMMENTS : "has_comments"

    POLLS ||--o{ POLL_OPTIONS : "contains"
    POLLS ||--o{ POLL_RESPONSES : "receives_votes"
    POLL_OPTIONS ||--o{ POLL_RESPONSES : "selects"
```

---

## Security & Middleware Architecture

We will implement standard middlewares in Laravel to ensure production-grade security:

1. **`RoleMiddleware`**: Filters routes based on user type (`citizen`, `ministry`, `company`, `admin`).
2. **`NidVerifiedMiddleware`**: Rejects requests to post, vote, or create polls if a user's NID status `is_nid_verified` is false.
3. **`SanitizeInput`**: Recursively strips HTML tags, prevents XSS vectors, and normalizes inputs across all API endpoints.
4. **`RateLimiter`**: Configured on sensitive endpoints (`api/login` 5 requests/min, `api/posts` 10 requests/hour, `api/polls/respond` 60 requests/min).
5. **`SecurityHeadersMiddleware`**: Restricts browsers from iframe embedding (Clickjacking), enforces HTTPS, and prevents MIME sniffing.

---

## User Review Required

> [!IMPORTANT]
> - **National ID (NID) Flow**: Since a real government NID verification system is gated behind state credentials, we will build a robust mock integration service. Users will supply a sample BD NID card number (e.g. 10-digit or 17-digit format) and their name, which we will validate against a mock local database of BD citizens. Please confirm if this simulated complexity matches your expected lab standards.
> - **User Comments Constraint**: The prompt notes: "ministry can comment on post", and "user can like, unlike and report a post, also user can create poll." Please confirm if citizens should also be able to comment on posts, or if comments are strictly restricted to official ministries replying/addressing citizens' reports. (The plan currently assumes *only* ministries can write authoritative official responses, but citizens can reply to those comments if permitted. We will default to limiting primary commenting to ministries as requested, unless you specify otherwise).
> - **Flag Themes and Palette**: A dark/light system utilizing high-end emerald green (`#0C5A3E`), soft crimson (`#D62828`), and clean whites will be implemented. This avoids overly bright/neon saturations to maintain standard premium styling.

---

## Open Questions

- **Do we need actual SMS gateway endpoints?** (We will use Laravel's Log/Mail transport driver to simulate SMS/Email gateways. Let us know if you want sandbox credentials for Twilio/Nexmo instead).
- **Payment Mocking**: Should the SSLCommerz payment flow redirect to an interactive sandbox payment selection page, or do you prefer a simulated backend transaction API response? (An interactive sandbox is recommended as it showcases full UI integration).

---

## Proposed Changes & 40-Step Implementation Roadmap

The project is structured under the root `c:\Jonomot`. We will separate development into Backend (Laravel) and Frontend (React/Vite).

---

### Step-by-Step Implementation Roadmap

#### Phase 1: Environment & Project Initialization (Steps 1-4)
1. **[NEW] Backend Setup**: Initialize a fresh Laravel 11 application using Composer, configure environment variables (`.env`) for MySQL, queues, and mailers.
2. **[NEW] Frontend Setup**: Create a React frontend inside the root using `npx -y create-vite-app@latest frontend --template react` (or configure a standard Vite+React structure).
3. **[NEW] Database Setup**: Create the MySQL database `jonomot_db` and configure database connection parameters.
4. **[NEW] Git & Architecture Alignment**: Finalize the folder layout, set up structural folders in React (components, context, hooks, layout, assets), and run validation checks.

#### Phase 2: Database Layer & Eloquent Relations (Steps 5-10)
5. **[NEW] Auth & Profiles Migrations**: Create tables for `users`, `ministry_details`, and `company_details` with indexing and constraints.
6. **[NEW] Post & Interaction Migrations**: Create tables for `categories`, `posts`, `post_ministry` (pivot), `post_saves`, `post_reports`, and `post_votes`.
7. **[NEW] Poll & Point System Migrations**: Create tables for `polls`, `poll_options`, `poll_responses`, and `points_ledger`.
8. **[NEW] Database Seeders**: Write robust seeds to populate default categories (e.g. Health, Education, Roads, Energy), verified ministries, mock private organizations, and mock citizens.
9. **[NEW] Eloquent Model Relations**: Define relationships inside Laravel Models (`User`, `Post`, `MinistryDetail`, `CompanyDetail`, `Category`, `Poll`, `Comment`, `PointsLedger`).
10. **[NEW] Database Optimization**: Enforce database constraints and verify indexing using MySQL profiling queries.

#### Phase 3: Core API Services & Security Middlewares (Steps 11-16)
11. **[NEW] Sanitizer & Security Headers Middlewares**: Build and register Laravel middleware for input sanitization and secure headers.
12. **[NEW] Role-Based Access Control (RBAC) Middleware**: Create custom middleware enforcing role access boundaries for API routes.
13. **[NEW] NID Verification Gateway Service**: Build a simulated NID lookup service using dummy government data.
14. **[NEW] NID Verification Middleware**: Build custom middleware blocking unverified citizens from writing posts or participating in polls.
15. **[NEW] Custom API Rate Limiters**: Configure API rate limits for auth, posting, and voting to prevent spam.
16. **[NEW] API Error Handling**: Implement a centralized Exception Handler returning uniform JSON errors (validation error formats, unauthorized, forbidden).

#### Phase 4: Authentication & Profile APIs (Steps 17-21)
17. **[NEW] Multi-Role Registration API**: Implement secure user registration supporting Citizens (with optional NID input), Ministries (requires admin review), and Companies (requires BIN validation).
18. **[NEW] Multi-Role Authentication API**: Implement login endpoint returning Sanctions tokens and user role state.
19. **[NEW] Citizen Profile Management API**: Endpoints to change password, edit username/address/geo-location parameters, and list points.
20. **[NEW] Citizen Activity API**: Endpoints listing citizen-specific activities (posts, saves, casted votes).
21. **[NEW] Admin Approvals API**: Endpoints for Admins to view pending ministry profiles, verify BINs for companies, and approve accounts.

#### Phase 5: Post & Tagging Operations (Steps 22-26)
22. **[NEW] Category & Ministry Discovery API**: Retrieve listing of active categories and registered ministries to populate UI dropdowns.
23. **[NEW] Post Creation API**: Enforce validation (requires title, type, selected ministries, text body, and exactly one image upload). Save uploads securely to storage.
24. **[NEW] Dynamic Post Feed API**: Retrieve feed with pagination, filtering by category (or targeted user interest categories), sorting by score (likes - dislikes), and searching.
25. **[NEW] Like/Dislike/Report Actions API**: Multi-purpose endpoints to cast likes, dislikes, and file reports with reasons.
26. **[NEW] Post Bookmarking (Save) API**: Endpoints allowing users and ministries to save posts to their profile collections.

#### Phase 6: Ministry & Organization Interactive APIs (Steps 27-31)
27. **[NEW] Ministry Inbox API**: Retrieve lists of posts specifically targeting the authenticated ministry.
28. **[NEW] Ministry Post Actions API**: Allow ministries to toggle "Starred/Appreciated" flags on targeted posts.
29. **[NEW] Comment System API**: Allow ministries to post official responses/comments on posts.
30. **[NEW] Poll Management API**: Endpoints to create MCQ/polls (Govt/Ministry polls are free; citizen polls are free; company polls require payment).
31. **[NEW] SSLCommerz Payment Gateway Mock**: Create payment routes (`pay`, `success`, `fail`, `cancel`, `ipn`) for Company paid surveys. Integrates with the Poll model.

#### Phase 7: React Frontend - Design System & Layout (Steps 32-35)
32. **[NEW] Theme & Styling Foundation**: Setup global CSS variables representing the BD national flag palette (emeralds, light gray base, white glassmorphic panels, and crimson tags) with light/dark support.
33. **[NEW] Auth & API Interceptor Context**: React hook contexts providing global authentication states, NID verification popups, and points trackers.
34. **[NEW] Dynamic Navigation & Layout**: Responsive sidebar/header with customized menus for Citizen, Ministry, Company, and Admin dashboards.
35. **[NEW] BD Geo-Selector Component**: Custom React select form displaying divisions, districts, and upazilas dynamically (linked to JSON data).

#### Phase 8: Frontend Screen Development (Steps 36-41)
36. **[NEW] Multi-Role Authentication Screens**: Modern login, registration, and onboarding forms with tabbed views.
37. **[NEW] Citizen Feed & Post Creation Modal**: Responsive dashboard displaying interactive posts, filters, tags, like/dislike buttons, and problem submission modal.
38. **[NEW] Ministry Dashboard & Inbox**: Tailored UI displaying posts tagging the ministry, starring functionality, bookmark lists, and an official comment section.
39. **[NEW] Poll & Voting Hub**: Visual cards showing active polls, countdown timers, conducted by tag, rewards in points, and MCQ select input.
40. **[NEW] Company Survey Analytics Screen**: Dashboard using Recharts displaying user response metrics, pie charts, and payment processing logs.
41. **[NEW] Admin Control Center Screen**: Interface managing reports (flagged posts), pending ministries/companies, and payment status updates.

#### Phase 9: Verification & System Integration (Steps 42-45)
42. **System Integration Testing**: Integrate backend API calls with frontend Axios instances, validating headers, CORS, and Sanctum CSRF cookies.
43. **Security Audits**: Perform automated test runs to check XSS sanitization, rate limit limits, and unauthorized access attempts.
44. **UI Performance Optimization**: Implement image lazy loading, component memoization, and loading states for an ultra-smooth UX.
45. **Walkthrough & Project Documentation**: Create final summaries, export data structures, and prepare documentation for execution.

---

## Verification Plan

### Automated Verification
- Verify database migrations and seeders execute without error: `php artisan migrate:fresh --seed`.
- Run PHPUnit tests to verify backend endpoint security: `php artisan test`.
- Verify frontend production build success: `npm run build` in the React subfolder.

### Manual Verification
- Deploy local dev servers: Run PHP development server and Vite server concurrently.
- Test Citizen post creation with image uploads and category filters.
- Test Ministry star/comment features.
- Test Company poll checkout via SSLCommerz mock redirection.
- Test Admin panel by flagging a citizen's post and verifying its suppression.
