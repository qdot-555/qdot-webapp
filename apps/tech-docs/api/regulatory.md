# Regulatory & Compliance API

Provides tracking for inward/outward postal dispatches (Doc In/Out), Digital Signature Certificates (DSC), government licenses, and vendor management.

## Endpoints

### 1. Document In/Out Register
- **Endpoints**:
  - `GET /api/doc-in-out` — List inward/outward dispatches.
  - `POST /api/doc-in-out` — Record new document handover.
  - `GET /api/doc-in-out/[docId]` — Get document dispatch details.
  - `PATCH /api/doc-in-out/[docId]` — Update courier tracking or handover recipient.
  - `DELETE /api/doc-in-out/[docId]` — Delete record (Admin).
- **Source**: `src/app/api/doc-in-out/route.ts`

#### Create Dispatch Request
```json
{
  "direction": "inward",
  "documentType": "PAN Card Physical Copy",
  "senderName": "Ramesh Gupta",
  "recipientName": "Office Front Desk",
  "courierName": "Blue Dart",
  "trackingNumber": "BLD82839219",
  "customerId": "customer-uuid"
}
```

---

### 2. Digital Signature Certificates (DSC)
- **Endpoints**:
  - `GET /api/dsc` — List active physical USB tokens and certificate expiry dates.
  - `POST /api/dsc` — Register new DSC token, owner, and storage slot.
  - `GET /api/dsc/[dscId]` — View token location and custody history.
  - `PATCH /api/dsc/[dscId]` — Check-in / check-out token to staff member.
  - `DELETE /api/dsc/[dscId]` — Remove DSC record (Admin).
- **Source**: `src/app/api/dsc/route.ts`

---

### 3. Statutory & Software Licenses
- **Endpoints**:
  - `GET /api/licenses` — List licenses and renewal deadlines.
  - `POST /api/licenses` — Add license record with expiry date and vendor.
  - `GET /api/licenses/[licenseId]` — Get license details.
  - `PATCH /api/licenses/[licenseId]` — Record renewal.
  - `DELETE /api/licenses/[licenseId]` — Remove license (Admin).
- **Source**: `src/app/api/licenses/route.ts`

---

### 4. Approved Vendors
- **Endpoints**:
  - `GET /api/vendors` — List vendors and procurement contacts.
  - `POST /api/vendors` — Register new vendor with GSTIN and payment terms.
  - `GET /api/vendors/[vendorId]` — Get vendor profile.
  - `PATCH /api/vendors/[vendorId]` — Update vendor information.
  - `DELETE /api/vendors/[vendorId]` — Remove vendor (Admin).
- **Source**: `src/app/api/vendors/route.ts`
