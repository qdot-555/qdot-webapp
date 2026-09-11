/**
 * Who may open the Products & Services catalogue.
 *
 * Access is granted per email address. The signed-in account's address is what
 * a check compares against, so an admin can add someone before they have ever
 * opened the app, and an address keeps working when the person's name or role
 * changes.
 *
 * Nothing here touches the database or the network, so a client component can
 * import it — the rest of the module lives in `access-server.ts`.
 */

/** Membership role in the active organization, same enum as `memberships`. */
export type OrgRole = "owner" | "admin" | "member" | "viewer";

/**
 * Key the list lives under inside `organizations.settings`, so writing it never
 * disturbs whatever else that blob is carrying.
 */
export const GOODS_SERVICES_ACCESS_KEY = "goodsServicesAccess";

export interface GoodsServicesAccess {
  /** Allowed addresses, lower-cased and in alphabetical order. */
  emails: string[];
  /** When the list was last written, for the "last changed" line. */
  updatedAt?: string;
  /** Who wrote it, so a second admin can see where a change came from. */
  updatedBy?: string;
}

/** Addresses are compared with the padding trimmed and the case ignored. */
export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

/** Deliberately loose: something@something.tld, the same shape invites accept. */
const EMAIL_PATTERN = /^[^\s@,]+@[^\s@,]+\.[^\s@,]{2,}$/;

export function isEmail(raw: string): boolean {
  return EMAIL_PATTERN.test(normalizeEmail(raw));
}

/**
 * The list as stored, with anything unexpected discarded. Settings blobs outlive
 * the code that wrote them, so a bad value has to read as "nobody added yet"
 * rather than throw on a page load.
 */
export function readAccess(settings: unknown): GoodsServicesAccess {
  const bag =
    settings && typeof settings === "object"
      ? (settings as Record<string, unknown>)[GOODS_SERVICES_ACCESS_KEY]
      : null;
  if (!bag || typeof bag !== "object") return { emails: [] };

  const { emails, updatedAt, updatedBy } = bag as Record<string, unknown>;
  return {
    emails: Array.isArray(emails)
      ? sortEmails(
          emails.filter((e): e is string => typeof e === "string").map(normalizeEmail)
        )
      : [],
    updatedAt: typeof updatedAt === "string" ? updatedAt : undefined,
    updatedBy: typeof updatedBy === "string" ? updatedBy : undefined,
  };
}

/** The settings blob with our key replaced and every other key untouched. */
export function writeAccess(
  settings: unknown,
  access: GoodsServicesAccess
): Record<string, unknown> {
  const base =
    settings && typeof settings === "object"
      ? { ...(settings as Record<string, unknown>) }
      : {};
  return { ...base, [GOODS_SERVICES_ACCESS_KEY]: access };
}

function sortEmails(emails: string[]): string[] {
  return [...new Set(emails)].sort((a, b) => a.localeCompare(b));
}

/** The list with these addresses added; invalid and repeated ones are dropped. */
export function addEmails(emails: string[], additions: string[]): string[] {
  const valid = additions.map(normalizeEmail).filter(isEmail);
  return sortEmails([...emails.map(normalizeEmail), ...valid]);
}

export function removeEmail(emails: string[], email: string): string[] {
  const target = normalizeEmail(email);
  return emails.filter((e) => normalizeEmail(e) !== target);
}

/** Owners and admins hand out access; nobody else can change the list. */
export function canManageAccess(role: OrgRole | null): boolean {
  return role === "owner" || role === "admin";
}

export interface AccessCheck {
  /** Role in the active organization, or null on a personal workspace. */
  role: OrgRole | null;
  /** Email of the signed-in account. */
  email: string | null;
  allowedEmails: string[];
}

/**
 * Whether this account may open the catalogue.
 *
 * Owners and admins always may — they are the ones who grant it, and locking an
 * admin out of the screen that hands out access would be a trap. A personal
 * workspace has no one else in it, so there is nobody to keep out.
 */
export function canOpenGoodsServices({
  role,
  email,
  allowedEmails,
}: AccessCheck): boolean {
  if (!email) return false;
  if (role === null) return true;
  if (canManageAccess(role)) return true;
  const mine = normalizeEmail(email);
  return allowedEmails.some((e) => normalizeEmail(e) === mine);
}

/**
 * What someone may do inside the catalogue, once they are through the door.
 *
 * Three tiers, mapped onto the org roles the workspace already has rather than a
 * new set of names to explain:
 *
 * - **View** — anyone on the allowlist, plus owners and admins. The shop itself
 *   is open to everybody signed in; this is the catalogue behind it.
 * - **Edit** — the same people, except a `viewer`. Adding, editing, importing
 *   and moving an item to the Deleted tab all undo easily, so a member the
 *   admin has already vouched for gets them.
 * - **Purge** — owners and admins only. Deleting for good and emptying the bin
 *   are the two things nobody can undo, so they stay with the people who are
 *   accountable for the org.
 *
 * Granting access itself stays with owners and admins, as it always has.
 */
export interface GoodsServicesPermissions {
  view: boolean;
  /** Add, edit, clone, import, and move items to the Deleted tab. */
  edit: boolean;
  /** Delete permanently, and empty the Deleted tab. */
  purge: boolean;
  manageAccess: boolean;
}

export function goodsServicesPermissions(
  check: AccessCheck
): GoodsServicesPermissions {
  const view = canOpenGoodsServices(check);
  const admin = canManageAccess(check.role);
  // A personal workspace has one person in it, and everything in it is theirs.
  const solo = check.role === null;

  return {
    view,
    edit: view && (admin || solo || check.role !== "viewer"),
    purge: view && (admin || solo),
    manageAccess: admin,
  };
}
