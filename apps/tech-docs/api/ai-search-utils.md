# AI, Search & Utilities API

This module documents the AI documentation assistant, global spotlight search, team mentions, Indian postal code lookup, and profile management endpoints.

## Endpoints

### 1. Dashboard AI Help Assistant (Gemini)
- **Method**: `POST`
- **Path**: `/api/help/ask`
- **Auth**: Required
- **Source**: `src/app/api/help/ask/route.ts`

Proxies user questions to Google Gemini 2.5 Flash along with contextual documentation topics from `src/lib/help/registry.ts`. Falls back gracefully to fuzzy keyword search if the AI model is offline or unconfigured.

#### Request
```json
{
  "question": "How do I invite an external client to view their board?",
  "attachments": [
    {
      "name": "screenshot.png",
      "mimeType": "image/png",
      "data": "base64..."
    }
  ]
}
```

#### Response (`200 OK`)
```json
{
  "ok": true,
  "answer": "To invite an external client, navigate to Settings > Customers, select the customer, and click 'Invite to Portal'...",
  "matchedTopics": ["customer-portal", "invitations"],
  "source": "gemini"
}
```

---

### 2. Global Spotlight Search
- **Method**: `GET`
- **Path**: `/api/search`
- **Auth**: Required
- **Source**: `src/app/api/search/route.ts`

Provides instant search results across tasks, boards, customers, and documents for the `Cmd+K` / `Ctrl+K` modal.

---

### 3. Team Member @Mentions
- **Method**: `GET, POST`
- **Path**: `/api/mentions/search`
- **Auth**: Required
- **Source**: `src/app/api/mentions/search/route.ts`

Autocomplete endpoint for mention tags (`@username`) in comments and task descriptions.

---

### 4. Indian PIN Code Directory Lookup
- **Method**: `GET`
- **Path**: `/api/pincode/[pincode]`
- **Auth**: Public
- **Source**: `src/app/api/pincode/[pincode]/route.ts`

Proxies Indian Postal API to resolve a 6-digit PIN code into city, district, state, and region with caching.

#### Response (`200 OK`)
```json
{
  "ok": true,
  "data": {
    "pincode": "400001",
    "district": "Mumbai",
    "state": "Maharashtra",
    "postOffices": ["Mumbai G.P.O.", "Fort Market"]
  }
}
```

---

### 5. User Preferences & Task Settings
- `GET, PATCH /api/preferences` — Manage theme, dashboard widget layout, and notification toggles.
- `GET, PATCH /api/settings/task` — Configure workspace task defaults (ID prefix, default priority).

---

### 6. User Profiles & Media
- `POST /api/signup` — Provision initial user profile.
- `GET, PATCH /api/profile` — Current user profile.
- `POST, DELETE /api/profile/media` — Upload avatar/banner (`multipart/form-data`).
- `GET, PATCH /api/profile/employee` — Employee metadata (ID, department, joining date).
- `POST /api/profile/identity-verification/start` — Trigger Aadhaar/PAN identity check.

---

### 7. Company Profile & Statutory Details
- `GET, PATCH /api/company-profile` — Company details and industry.
- `GET, PATCH /api/company-profile/features` — Feature toggle flags.
- `GET, PATCH /api/company-profile/statutory` — PAN, TAN, CIN, MSME registration numbers.
- `GET, POST /api/company-profile/gst-registrations` — Multi-state GSTIN records.
- `PATCH, DELETE /api/company-profile/gst-registrations/[id]` — Update/delete state GSTIN.
- `POST /api/company-profile/pan-verification/start` — Trigger Setu official PAN verification.
- `POST /api/company-profile/identity-verification/start` — Verify GSTIN against government database.
