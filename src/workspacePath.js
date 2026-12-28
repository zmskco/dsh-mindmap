/** Resolve the directory that owns the Session currently viewed in the main column. */

/**
 * Read the Session's current working directory from its list projection,
 * falling back to the original project cwd carried by the same row.
 */
export function sessionWorkingDirectory(session) {
  if (!session) return null;
  const projected = session.projectionValues?.workingDirectory;
  if (typeof projected === 'string' && projected) return projected;
  if (typeof session.cwd === 'string' && session.cwd) return session.cwd;
  return null;
}

/**
 * Resolve the active Session's workspace directory, with the workspace group
 * path as a last resort when the Session row has no projected directory yet.
 */
export function workspaceDirectoryOf(session, workspaces) {
  const direct = sessionWorkingDirectory(session);
  if (direct) return direct;
  if (!session) return null;
  const workspace = workspaces?.items?.find(item => Array.isArray(item.sessionIds) && item.sessionIds.includes(session.id));
  return workspace?.path ?? null;
}

/**
 * Find the top-level Session for the main view while a global panel is open.
 * A subagent or side Session can own the main-view retention; DSH groups those
 * under their first non-special ancestor, which is the row that carries the
 * workspace directory.
 */
export function currentMainSession(sessions) {
  const byId = sessions?.byId;
  if (!byId) return null;
  let session = Object.values(byId).find(row => (row?.retainedBy?.mainView ?? 0) > 0) ?? null;
  const seen = new Set();
  while (session && (session.origin === 'subagent' || session.origin === 'side')
    && session.parentId && !seen.has(session.id)) {
    seen.add(session.id);
    const parent = byId[session.parentId];
    if (!parent) break;
    session = parent;
  }
  return session;
}
