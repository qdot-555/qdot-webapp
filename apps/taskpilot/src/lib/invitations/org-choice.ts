/**
 * Collaboration invitations to a person: whether they must choose the organization it is for.
 * Several organizations, or only one they are just a member of (sending it there as a request is
 * their decision, never automatic). One they own or administer connects straight away.
 * No imports: used by the invite page and the accept route alike.
 */
export function needsOrgChoice(options: ReadonlyArray<{ canConnect: boolean }>): boolean {
  return options.length > 1 || (options.length === 1 && !options[0].canConnect);
}
