/**
 * Fired on `window` by the workspace switcher once the switch has landed.
 * Stores kept outside react-query (the catalogue, the Ask assistant) hold one
 * workspace's data and listen for it to drop or reload that data.
 */
export const WORKSPACE_SWITCHED_EVENT = "taskpilot:workspace-switched";
