# User & Company Profiles

TaskPilot provides comprehensive profile management for both individual users and organizations. This guide covers managing personal and company profile settings.

## Overview

TaskPilot supports two types of profiles:

- **User Profiles** - Personal information for individual users
- **Company Profiles** - Organization information for workspaces

## User Profiles

Every authenticated user has a profile containing their personal information.

### Profile Fields

| Field | Type | Description |
|-------|------|-------------|
| `display_name` | String | Name shown in UI |
| `email` | String | Email address (from auth) |
| `avatar_url` | String | Profile picture URL (OAuth or uploaded) |
| `banner_url` | String | Cover/banner image URL (uploaded) |
| `job_title` | String | Role/position |
| `department` | String | Team/department |
| `phone_number` | String | Contact phone |
| `bio` | String | Brief description |
| `city` | String | Location city |
| `state` | String | Location state |
| `country` | String | Location country |
| `address` | String | Full address |

### Managing User Profile

1. Navigate to **Settings** → **Profile**
2. Edit any field
3. Click **"Save Changes"**
4. Changes reflect immediately across the app

### Profile Form Component

The profile is managed via `ProfileForm.tsx`:

```typescript
// Location: src/app/settings/ProfileForm.tsx

export function ProfileForm({ profile }: ProfileFormProps) {
  const form = useForm({
    defaultValues: {
      displayName: profile.displayName || "",
      jobTitle: profile.jobTitle || "",
      department: profile.department || "",
      // ... other fields
    },
  });

  async function onSubmit(data: ProfileFormData) {
    await fetch("/api/profile", {
      method: "PATCH",
      body: JSON.stringify(data),
    });
  }

  return <Form onSubmit={onSubmit}>...</Form>;
}
```

## Company Profiles

Organization workspaces can have company profile information.

### Company Profile Fields

| Field | Type | Description |
|-------|------|-------------|
| `company_name` | String | Organization name |
| `logo_url` | String | Company logo |
| `industry` | String | Business sector |
| `website` | String | Company website |
| `address` | String | Office address |
| `city` | String | City |
| `state` | String | State/Province |
| `country` | String | Country |
| `phone` | String | Contact phone |
| `description` | String | About the company |

### Managing Company Profile

1. Navigate to **Settings** → **Company Profile**
2. Only available in organization workspaces
3. Requires **Admin** or **Owner** role
4. Enter a valid **company PAN** (required to save)
5. Optionally verify PAN and/or GSTIN via Setu
6. Edit other fields and save changes

### Dual identity verification tracks

Company profiles keep **two independent** verification tracks:

| Track | Columns | Purpose |
|-------|---------|---------|
| GSTIN | `identity_verification_*` | Optional; locks company name, trade name, address, GSTIN |
| PAN | `pan_verification_*` | Optional verify; PAN field itself is **required** to save |

APIs:

- `POST /api/company-profile/identity-verification/start` — GSTIN
- `POST /api/company-profile/pan-verification/start` — company PAN (reuses Setu PAN client)

### Company Profile Form Component

```typescript
// Location: src/app/settings/CompanyProfileForm.tsx

export function CompanyProfileForm({ profile }: CompanyProfileFormProps) {
  // Only org admins/owners can edit
  if (role !== "owner" && role !== "admin") {
    return <ReadOnlyView profile={profile} />;
  }

  return <EditableForm profile={profile} />;
}
```

## API Endpoints

### Get User Profile

```http
GET /api/profile
```

**Response:**
```json
{
  "ok": true,
  "profile": {
    "email": "user@example.com",
    "displayName": "John Doe",
    "jobTitle": "Software Engineer",
    "avatarUrl": "https://...",
    "bannerUrl": "https://...",
    "createdAt": "2025-01-01T00:00:00Z"
  }
}
```

### Update User Profile

```http
PATCH /api/profile
Content-Type: application/json

{
  "displayName": "Jane Doe",
  "jobTitle": "Senior Engineer"
}
```

### Upload Profile Media

```http
POST /api/profile/media
Content-Type: multipart/form-data

kind=avatar|banner
file=<image>
```

Returns `{ ok: true, kind, avatarUrl }` or `{ ok: true, kind, bannerUrl }`. Updates the profile row immediately.

### Remove Profile Media

```http
DELETE /api/profile/media
Content-Type: application/json

{ "kind": "avatar" }
```

### Get Company Profile

```http
GET /api/company-profile
```

Requires workspace context header.

### Update Company Profile

```http
PATCH /api/company-profile
Content-Type: application/json

{
  "companyName": "Acme Corp",
  "industry": "Technology",
  "website": "https://acme.com"
}
```

## Database Schema

### Profiles Table

```sql
CREATE TABLE profiles (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL UNIQUE REFERENCES auth.users(id),
    email           TEXT NOT NULL UNIQUE,
    display_name    TEXT,
    job_title       TEXT,
    department      TEXT,
    phone_number    TEXT,
    city            TEXT,
    state           TEXT,
    country         TEXT,
    address         TEXT,
    bio             TEXT,
    avatar_url      TEXT,
    banner_url      TEXT,
    active_workspace_id UUID REFERENCES workspaces(id),
    created_at      TIMESTAMPTZ DEFAULT NOW(),
    updated_at      TIMESTAMPTZ DEFAULT NOW()
);
```

### Company Profiles Table

```sql
CREATE TABLE company_profiles (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id    UUID NOT NULL REFERENCES workspaces(id),
    company_name    TEXT,
    logo_url        TEXT,
    industry        TEXT,
    website         TEXT,
    address         TEXT,
    city            TEXT,
    state           TEXT,
    country         TEXT,
    phone           TEXT,
    description     TEXT,
    created_at      TIMESTAMPTZ DEFAULT NOW(),
    updated_at      TIMESTAMPTZ DEFAULT NOW()
);
```

## Validation

Profile data is validated using Zod schemas:

```typescript
const ProfileSchema = z.object({
  displayName: z.string().min(1).max(100).optional(),
  jobTitle: z.string().max(100).optional(),
  department: z.string().max(100).optional(),
  phoneNumber: z.string().max(20).optional(),
  bio: z.string().max(500).optional(),
  city: z.string().max(100).optional(),
  state: z.string().max(100).optional(),
  country: z.string().max(100).optional(),
});

const CompanyProfileSchema = z.object({
  companyName: z.string().min(1).max(200),
  industry: z.string().max(100).optional(),
  website: z.string().url().optional(),
  phone: z.string().max(20).optional(),
  description: z.string().max(1000).optional(),
});
```

## Avatar & Banner Management

Profile media is stored in the public Supabase Storage bucket `profile-media`.

1. **OAuth Avatar** — Automatically set from Google/Microsoft on signup
2. **Custom Upload** — Crop and upload avatar (1:1) or banner (3:1) via `POST /api/profile/media`
3. **Remove** — `DELETE /api/profile/media` with `{ kind: "avatar" | "banner" }`
4. **Fallback** — Initials when no photo is set

Uploads update the profile immediately (independent of the Save Changes form). Max sizes: avatar 2 MB, banner 5 MB. Allowed types: JPEG, PNG, WebP.

Create the bucket in Supabase Dashboard → Storage as a **public** bucket named `profile-media` if it does not already exist.

## Settings Navigation

Profile settings are accessed through the settings page:

```
/settings
├── /profile          ← User profile
├── /company-profile  ← Company profile (org workspaces)
├── /team-reports     ← Team analytics
└── /preferences      ← App preferences
```

## Permissions

| Action | Personal Workspace | Organization Workspace |
|--------|-------------------|----------------------|
| View own profile | ✅ All | ✅ All |
| Edit own profile | ✅ All | ✅ All |
| View company profile | N/A | ✅ All roles |
| Edit company profile | N/A | Owner, Admin only |

## Related Documentation

- [Workspaces](/features/workspaces) - Workspace context
- [Authentication](/features/authentication) - User management
- [API Reference](/api/) - Full API documentation

