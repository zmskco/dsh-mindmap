/** Browser client for the authenticated Host mindmap file route. */

import { MINDMAP_FILE_ROUTE } from './fileProtocol.js';
import { mapForDisk } from './state.js';

export class FileApiError extends Error {
  constructor(message, { code = 'file-error', status = 0 } = {}) {
    super(message);
    this.name = 'FileApiError';
    this.code = code;
    this.status = status;
  }
}

/**
 * Build the three file operations over an injectable Fetch implementation.
 * The default instance resolves the Host route against the page origin.
 */
export function createMindmapFileApi(fetcher = (input, init) => fetch(input, init)) {
  async function request(payload) {
    let response;
    try {
      response = await fetcher(MINDMAP_FILE_ROUTE, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });
    } catch {
      throw new FileApiError('The Host file service could not be reached.', { code: 'network' });
    }
    let data;
    try {
      data = await response.json();
    } catch {
      throw new FileApiError(`The Host file service answered with HTTP ${response.status}.`, {
        code: 'invalid-response', status: response.status,
      });
    }
    if (!response.ok || !data?.ok) {
      throw new FileApiError(data?.error?.message ?? `File request failed (HTTP ${response.status}).`, {
        code: data?.error?.code ?? 'file-error',
        status: response.status,
      });
    }
    return data;
  }
  return {
    read(path, workspaceDir) {
      return request({
        action: 'read',
        path,
        ...(workspaceDir ? { workspaceDir } : {}),
      });
    },
    create(workspaceDir, title, map) {
      return request({ action: 'create', workspaceDir, title, map: mapForDisk(map) });
    },
    write(path, map) {
      return request({ action: 'write', path, map: mapForDisk(map) });
    },
    list(workspaceDir) {
      return request({ action: 'list', workspaceDir });
    },
    pick({ workspaceDir, title, mode } = {}) {
      return request({
        action: 'pick',
        ...(workspaceDir ? { workspaceDir } : {}),
        ...(title ? { title } : {}),
        ...(mode === 'directory' ? { mode: 'directory' } : {}),
      });
    },
    listDirectory(dir) {
      return request({ action: 'list', path: dir });
    },
  };
}

export const mindmapFileApi = createMindmapFileApi();
