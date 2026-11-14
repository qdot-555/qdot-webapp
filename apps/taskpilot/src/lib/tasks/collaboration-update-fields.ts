// The shared fields of a collaboration (migration 0079): what the upper side passes down.

export const SHARED_FIELDS = ["title", "description", "dueDate", "priority", "files"] as const;
export type SharedField = (typeof SHARED_FIELDS)[number];

export const SHARED_FIELD_LABEL: Record<SharedField, string> = {
  title: "title",
  description: "description",
  dueDate: "due date",
  priority: "priority",
  files: "files",
};

/** "description and due date" */
export function describeFields(fields: readonly string[]): string {
  const labels = new Map(Object.entries(SHARED_FIELD_LABEL));
  const names = SHARED_FIELDS.filter((f) => fields.includes(f)).map((f) => labels.get(f) ?? f);
  return names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}
