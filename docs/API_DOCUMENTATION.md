# LeadsBoard — Backend API Documentation
**Version:** 1.0.0  
**Base URL (Local):** `http://localhost:8000/api/v1`  
**Hostinger Base URL:** `https://your-domain.com/api/v1`

---

## 1. Overview & Architecture

The LeadsBoard backend ingests, normalizes, deduplicates, stores, and serves B2B lead data received primarily from upstream automations (e.g. n8n pipelines, Google Sheets master sync) and external services. It provides:
1. **Webhook Ingestion Endpoints** for upstream automation (n8n) with secret API key verification (`lb_sec_...`).
2. **Lead CRUD Endpoints** with intermediate search, multi-field filtering, sorting, pagination, and streamed CSV export.
3. **Dashboard Statistics & Summary Endpoints** for metric aggregations.
4. **Normalized 3NF Tier & Scope Architecture**:
   - Four normalized tiers: `free`, `pro`, `enterprise`, `developer`.
   - Granular scopes (`leads:read`, `leads:write`, `leads:export`, `leads:import`, `tags:*`, `stats:read`, `webhooks:post`).
   - Dual-bucket rate limiting (Account Aggregate + Key Budget) with daily quota ceilings.
   - Dynamic field masking via `LeadResource` (e.g. `contact_number: null` for Free tier).
5. **Customer Portal & Developer Tools (`/developer`)**:
   - Self-service API key management within user subscription tier ceilings.
   - Dynamic scope presets (Read Only, Write Only, Full Access).
   - Real-time API trace telemetry (`/developer/traces`) with status, latency, and payload inspection.
6. **Administrative Tier Management Workbench (`/tiers`)**:
   - Frontend management interface gated to administrators (`role === 'admin'`).
   - Full tier CRUD consuming `/api/v1/admin/tiers`.
   - Live quota configuration, scope toggles, and deletion safety guards.

---

## 2. Authentication Methods & Tiers

### Method A: Secret API Key (For n8n Pipelines & Automation)
Used on `/api/v1/webhook/*` routes. Webhooks authenticate using database-backed Secret API keys (`lb_sec_...`) possessing the `webhooks:post` scope. (The legacy `.env` `WEBHOOK_SECRET` has been phased out).

**Pre-seeded Test Key:** `lb_sec_n8n_test_automation_key` (Developer Tier)

**Headers:**
```http
X-API-Key: lb_sec_n8n_test_automation_key
```
*Or via Bearer:*
```http
Authorization: Bearer lb_sec_n8n_test_automation_key
```

### Method B: Public & Secret API Keys (For External Integrations)
Used on `/api/v1/external/*` routes. Keys are generated via the Developer Portal or Blade Admin and hashed with SHA-256.

- **Public Keys (`lb_pub_...`)**: For client-side widgets. Restricted to read-only scopes (`leads:read`, `tags:read`, `stats:read`).
- **Secret Keys (`lb_sec_...`)**: For server integrations. Support mutation and export scopes subject to tier ceiling.

**Headers:**
```http
X-API-Key: lb_sec_xxxxxxxxxxxxxxxxxxxxxxxxxxxx
```
*Or via Bearer:*
```http
Authorization: Bearer lb_sec_xxxxxxxxxxxxxxxxxxxxxxxxxxxx
```

**Rate Limiting & Tier Ceilings:**
Protected by a dual-bucket rate limiter. If a rate limit or daily quota is exceeded, the API returns `429 Too Many Requests` with `Retry-After`, `X-RateLimit-Limit`, `X-RateLimit-Remaining`, and `X-RateLimit-Reset` headers.

| Tier Slug | Name | Rate Limit | Daily Quota | Max Keys | Sensitive Fields |
|---|---|---|---|---|---|
| `free` | Free Client | 60 req/min | 5,000 req | 3 | Phone Masked (`null`) |
| `pro` | Pro / Growth | 300 req/min | 50,000 req | 10 | Unmasked |
| `enterprise` | Enterprise | 1,200 req/min | 500,000 req | 50 | Unmasked |
| `developer` | Developer / Internal | 2,400 req/min | 1,000,000 req | 100 | Unmasked |

### Method C: Sanctum Bearer Token (For Frontend / SPA / Authenticated Users)
Used on protected `/api/v1/*` routes. Obtained via the `/api/v1/auth/login` endpoint.

**Headers:**
```http
Authorization: Bearer 1|xxxxxxxxxxxxxxxxxxxxxxxxxxxx
```

---

## 3. Endpoints Reference

### 3.1. Webhook Ingestion (n8n Target)

#### `POST /api/v1/webhook/leads`
Ingest a single B2B lead. Normalizes names to Title Case, cleans root domains, lowercases emails, validates URLs, resolves country from HQ location, and checks for duplicates on `corporate_email`.

- **Auth:** Webhook Token (`Authorization: Bearer <WEBHOOK_SECRET>`)
- **Headers:** `Content-Type: application/json`

**Payload (Supports n8n-style human-readable keys or snake_case):**
```json
{
  "Full Name": "Frank Mortensen",
  "Job Title": "Deputy CEO",
  "Title Tier": "C-Level",
  "Corporate Work Email": "frank@sydbank.dk",
  "Email Status": "✅ Valid email",
  "Company Name": "AL Sydbank",
  "Clean Root Domain": "al-sydbank.dk",
  "Website Status": "HTTP 200 OK",
  "Executive LinkedIn URL": "https://www.linkedin.com/in/frank-mortensen62b972/",
  "Company LinkedIn Page": "https://www.linkedin.com/company/al-sydbank/",
  "Industry Classification": "Banking / Financial Services",
  "Employee Headcount": "53",
  "HQ Location": "Aabenraa, Southern Denmark, Denmark"
}
```

**Success Response (`201 Created`):**
```json
{
  "message": "Lead created successfully.",
  "data": {
    "id": 31,
    "full_name": "Frank Mortensen",
    "job_title": "Deputy CEO",
    "title_tier": "C-Level",
    "corporate_email": "frank@sydbank.dk",
    "email_status": "✅ Valid email",
    "company_name": "AL Sydbank",
    "clean_root_domain": "al-sydbank.dk",
    "website_status": "HTTP 200 OK",
    "executive_linkedin_url": "https://www.linkedin.com/in/frank-mortensen62b972/",
    "company_linkedin_page": "https://www.linkedin.com/company/al-sydbank/",
    "industry_classification": "Banking / Financial Services",
    "employee_headcount": 53,
    "hq_location": "Aabenraa, Southern Denmark, Denmark",
    "country": "Denmark",
    "ingestion_channel": "n8n",
    "status": "new",
    "notes": null,
    "created_at": "2026-08-20T18:50:00.000000Z",
    "updated_at": "2026-08-20T18:50:00.000000Z"
  }
}
```

**Duplicate Rejection (`409 Conflict`):**
```json
{
  "message": "Duplicate lead — this email already exists.",
  "errors": {
    "corporate_email": "A lead with this email already exists."
  }
}
```

**Validation Error (`422 Unprocessable Content`):**
```json
{
  "message": "Full name is required.",
  "errors": {
    "Full Name": ["Full name is required."]
  }
}
```

---

#### `POST /api/v1/webhook/leads/bulk`
Ingest an array of up to 500 leads in a single batch request.

- **Auth:** Webhook Token
- **Headers:** `Content-Type: application/json`

**Payload:**
```json
{
  "leads": [
    {
      "Full Name": "Ana Carolina Pinto",
      "Corporate Work Email": "ana.pinto@novatrail.io",
      "Company Name": "NovaTrail",
      "HQ Location": "Porto, Porto, Portugal"
    },
    {
      "Full Name": "Victor Hugo Marques",
      "Corporate Work Email": "victor.marques@luxuryfitco.pt",
      "Company Name": "Luxury Fit Co",
      "HQ Location": "Lisbon, Lisbon, Portugal"
    }
  ]
}
```

**Success Response (`201 Created` or `207 Multi-Status`):**
```json
{
  "message": "Bulk import complete: 2 inserted, 0 duplicates, 0 errors.",
  "summary": {
    "inserted": 2,
    "duplicates": 0,
    "errors": 0,
    "total": 2
  },
  "results": [
    {
      "index": 0,
      "success": true,
      "duplicate": false,
      "errors": [],
      "lead_id": 32
    },
    {
      "index": 1,
      "success": true,
      "duplicate": false,
      "errors": [],
      "lead_id": 33
    }
  ]
}
```

---

### 3.2. Authentication (Sanctum)

#### `POST /api/v1/auth/login`
- **Auth:** Public
- **Body:** `{"email": "admin@leadsboard.local", "password": "password"}`

**Response (`200 OK`):**
```json
{
  "message": "Login successful.",
  "data": {
    "token": "1|N4B7U9...sanctum_token...",
    "user": {
      "id": 1,
      "name": "Admin",
      "email": "admin@leadsboard.local",
      "role": "admin"
    }
  }
}
```

#### `GET /api/v1/auth/me`
- **Auth:** Sanctum Bearer Token
- **Response (`200 OK`):** Returns authenticated user profile.

#### `POST /api/v1/auth/logout`
- **Auth:** Sanctum Bearer Token
- **Response (`200 OK`):** Revokes current access token.

---

### 3.3. Leads Management (CRUD & Filtering)

#### `GET /api/v1/leads` or `GET /api/v1/external/leads`
List paginated leads with advanced filters and search.

- **Auth:** Sanctum Bearer Token OR API Key (on `/external/leads`)
- **Query Parameters:**

| Parameter | Type | Example | Description |
|-----------|------|---------|-------------|
| `search` | `string` | `Tech` | Searches Name, Email, Company, Title, Industry, Location, Country |
| `industry` | `string` | `Real Estate` | Exact match on `industry_classification` |
| `title_tier` | `string` | `C-Level` | Filter by `C-Level`, `VP-Level`, `Director-Level`, `Other` |
| `status` | `string` | `new` | Filter by `new`, `reviewed`, `qualified`, `rejected` |
| `country` | `string` | `Portugal` | Filter by country name |
| `ingestion_channel` | `string` | `n8n` | Filter by `n8n`, `manual`, `api`, `csv_import` |
| `date_from` | `date (YYYY-MM-DD)` | `2026-08-01` | Filter created on or after date |
| `date_to` | `date (YYYY-MM-DD)` | `2026-08-31` | Filter created on or before date |
| `per_page` | `integer` | `25` | Results per page (max: 100, default: 25) |
| `sort_by` | `string` | `created_at` | Sort field (`id`, `full_name`, `company_name`, `industry_classification`, `title_tier`, `status`, `country`, `created_at`, `employee_headcount`) |
| `sort_dir` | `string` | `desc` | Sort direction (`asc` or `desc`) |

**Response (`200 OK`):**
```json
{
  "current_page": 1,
  "data": [
    {
      "id": 1,
      "full_name": "Daniel Whitfield",
      "job_title": "President",
      "title_tier": "C-Level",
      "corporate_email": "d.whitfield@brightharbor.com",
      "email_status": "✔ Valid email",
      "company_name": "Bright Harbor Group",
      "clean_root_domain": "brightharbor.com",
      "website_status": "✔ HTTP 200 OK",
      "executive_linkedin_url": "https://www.linkedin.com/in/danielwhitfield",
      "company_linkedin_page": "https://www.linkedin.com/company/brightharbor",
      "industry_classification": "Real Estate",
      "employee_headcount": 42,
      "hq_location": "Lisbon, Lisbon, Portugal",
      "country": "Portugal",
      "ingestion_channel": "csv_import",
      "status": "new",
      "notes": null,
      "created_at": "2026-08-20T17:58:00.000000Z",
      "updated_at": "2026-08-20T17:58:00.000000Z"
    }
  ],
  "first_page_url": "http://localhost:8000/api/v1/leads?page=1",
  "from": 1,
  "last_page": 2,
  "last_page_url": "http://localhost:8000/api/v1/leads?page=2",
  "per_page": 25,
  "total": 30
}
```

---

#### `GET /api/v1/leads/{id}` or `GET /api/v1/external/leads/{id}`
- **Auth:** Sanctum Token OR API Key
- **Response (`200 OK`):** Returns single lead record.

#### `POST /api/v1/leads`
- **Auth:** Sanctum Token
- **Body:** Same payload structure as webhook endpoint. Sets `ingestion_channel = "api"`.
- **Response (`201 Created` / `409 Conflict` / `422 Unprocessable Content`).

#### `PUT /api/v1/leads/{id}`
Update lead details, classification, status, or review notes.

- **Auth:** Sanctum Token
- **Body:**
```json
{
  "status": "qualified",
  "notes": "Spoke on phone, scheduled follow up for next Tuesday."
}
```
- **Response (`200 OK`):** Returns updated lead data.

#### `DELETE /api/v1/leads/{id}`
- **Auth:** Sanctum Token
- **Response (`200 OK`):** `{"message": "Lead deleted successfully."}`

---

#### `GET /api/v1/leads/export/csv` or `GET /api/v1/external/leads/export/csv`
Streamed CSV download of leads with filters applied. Includes UTF-8 BOM for full Microsoft Excel compatibility.

- **Auth:** Sanctum Token OR API Key
- **Query Parameters:** Same filtering parameters as `GET /api/v1/leads` (`search`, `industry`, `status`, `country`, `date_from`, `date_to`, etc.)
- **Response:** `200 OK` with `Content-Type: text/csv; charset=UTF-8` and `Content-Disposition: attachment; filename="leads_export_YYYY-MM-DD_HHmmss.csv"`

---

#### `GET /api/v1/leads/filters` or `GET /api/v1/external/leads/filters`
Fetch distinct available filter options to dynamically populate UI dropdowns.

- **Auth:** Sanctum Token OR API Key
- **Response (`200 OK`):**
```json
{
  "industries": [
    "Artificial Intelligence",
    "Banking / Financial Services",
    "Cybersecurity",
    "Real Estate",
    "Software"
  ],
  "title_tiers": ["C-Level", "VP-Level", "Director-Level", "Other"],
  "statuses": ["new", "reviewed", "qualified", "rejected"],
  "countries": ["Austria", "Denmark", "Iceland", "India", "Ireland", "Portugal", "Spain"],
  "channels": ["n8n", "manual", "api", "csv_import"]
}
```

---

### 3.4. Dashboard Statistics & Summaries

#### `GET /api/v1/stats/summary` or `GET /api/v1/external/stats/summary`
- **Auth:** Sanctum Token OR API Key
- **Response (`200 OK`):**
```json
{
  "data": {
    "total_leads": 30,
    "today": 30,
    "this_week": 30,
    "this_month": 30,
    "status_counts": {
      "new": 30,
      "reviewed": 0,
      "qualified": 0,
      "rejected": 0
    }
  }
}
```

#### `GET /api/v1/stats/by-industry`
- **Response (`200 OK`):** `[{"industry_classification": "Real Estate", "count": 2}, ...]`

#### `GET /api/v1/stats/by-title-tier`
- **Response (`200 OK`):** `[{"title_tier": "C-Level", "count": 28}, {"title_tier": "Director-Level", "count": 2}]`

#### `GET /api/v1/stats/by-status`
- **Response (`200 OK`):** `[{"status": "new", "count": 30}]`

#### `GET /api/v1/stats/by-country`
- **Response (`200 OK`):** `[{"country": "Portugal", "count": 17}, {"country": "Austria", "count": 4}, ...]`

#### `GET /api/v1/stats/timeline?days=30`
- **Query Parameter:** `days` (integer, default: 30, max: 365)
- **Response (`200 OK`):** `{"data": [{"date": "2026-08-20", "count": 30}], "range": {"from": "2026-07-21", "to": "2026-08-20", "days": 30}}`

---

## 4. Web Dashboard UI

The application includes a minimal, responsive Blade web dashboard built according to the **Fresh Minimalism** design specification.

- **URL:** `http://localhost:8000/dashboard` (or `https://your-domain.com/dashboard`)
- **Default Admin Login:**
  - **Email:** `admin@leadsboard.local`
  - **Password:** `password` (Note: In local dev, the login form is pre-filled to bypass manual entry).
- **Features:**
  - Top metric summary cards (Total Leads, Today, This Week, This Month).
  - Search input with debounce support.
  - Multi-select filters for Industry, Title Tier, Status, Country, and Date Range. All filters can be combined using `AND` logic.
  - Interactive table with **clickable column headers** to toggle A-Z and Z-A sorting dynamically.
  - One-click CSV Export retaining active filter criteria and sort order.
  - Paginated navigation.

### 4.1. API Key Management (Internal Laravel Blade)
A dedicated **🔑 API Keys** section (`/dashboard/api-keys`) and **Tiers** section (`/dashboard/tiers`) are available in the Blade dashboard for administrators and developers.

### 4.2. Frontend Customer Portal & Developer Workbench (`/developer`)
Built with React and Vite:
- **Plan Entitlement Overview**: Displays the authenticated subscriber's plan badge, rate limits, daily quotas, and allowed scopes.
- **Dynamic Scope Resolution**: Scopes are populated dynamically from backend `meta.all_scopes`, allowing custom backend scopes to reflect immediately without code updates.
- **Scope Presets**: Quick-select presets (`Read Only`, `Write Only`, `Full Access`) matching permissible tier ceilings.
- **Key Cards & Modal**: View active keys, prefix, creation date, last used timestamp, custom rate limit override, and instant rotation.
- **Trace Telemetry (`/developer/traces`)**: Interactive table of API requests showing method, path, HTTP status, execution latency, caller key, IP address, and payload inspection.

### 4.3. Admin Tier Management Page (`/tiers`)
Admin-only page in the React frontend:
- **Role Guard**: Conditionally rendered in `Sidebar.jsx` and protected on route `/tiers` only when `user.role === 'admin'`.
- **Summary Metrics**: Real-time counts for Total Tiers, Total Subscriptions, and Governed API Keys.
- **Tier Cards**: View quotas, rate limits, export & bulk flags, and assigned scopes.
- **Tier Modal**: Create and edit subscription tiers with real-time validation and resource-grouped scope checkboxes.
- **Safety Guards**: Safe deletion check prevents deleting tiers that have active subscriptions or governed keys.

---

## 5. Hostinger Shared Hosting Deployment Guide

### Prerequisites
1. Hostinger cPanel / hPanel with PHP 8.2+ and MySQL database.
2. SSH or Git repository access on Hostinger.

### Step-by-Step Setup
1. **Upload Files & Point Document Root**:
   - In hPanel, set the Domain Document Root to the project's `public/` directory (e.g. `/home/u123456789/public_html/public` or move `public` files into `public_html` and adjust paths).
2. **Environment Configuration**:
   - Create a MySQL database and user in hPanel.
   - Copy `.env.example` to `.env` on Hostinger:
     ```env
     APP_NAME=LeadsBoard
     APP_ENV=production
     APP_DEBUG=false
     APP_URL=https://your-domain.com

     DB_CONNECTION=mysql
     DB_HOST=127.0.0.1
     DB_PORT=3306
     DB_DATABASE=u123456789_leadsboard
     DB_USERNAME=u123456789_leadsuser
     DB_PASSWORD=YourStrongDatabasePassword

     WEBHOOK_SECRET=generate_a_secure_64_char_secret_here
     LEADS_PER_PAGE=25
     API_DEFAULT_RATE_LIMIT=120
     ```
3. **Generate Key & Run Migrations**:
   ```bash
   php artisan key:generate --force
   php artisan migrate --seed --force
   php artisan config:cache
   php artisan route:cache
   php artisan view:cache
   ```
4. **n8n Configuration**:
   - In the n8n HTTP Request node:
     - **Method:** `POST`
     - **URL:** `https://your-domain.com/api/v1/webhook/leads`
     - **Authentication:** Generic Credential Header / Header Auth
     - **Header Name:** `Authorization`
     - **Header Value:** `Bearer YOUR_CONFIGURED_WEBHOOK_SECRET`
