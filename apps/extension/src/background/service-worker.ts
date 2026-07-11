import { isRuntimeRequest, type RuntimeRequest, type RuntimeResponse } from '../shared/messages.js';
import { deleteWatch, listWatches, summarizeWatch } from '../storage/vault.js';
import {
  getPermissionDetails,
  PermissionRequiredError,
  recheckWatch,
  startWatch,
} from './watch-service.js';

chrome.runtime.onMessage.addListener((message: unknown, sender, sendResponse) => {
  if (!isRuntimeRequest(message)) return false;
  if (sender.id !== chrome.runtime.id) {
    sendResponse({ ok: false, code: 'invalid_message' } satisfies RuntimeResponse);
    return false;
  }
  void handleRequest(message)
    .then(sendResponse)
    .catch((error: unknown) => {
      if (error instanceof PermissionRequiredError) {
        sendResponse({
          ok: false,
          code: 'permission_required',
          origins: error.origins,
          watchId: error.watchId,
        } satisfies RuntimeResponse);
        return;
      }
      sendResponse({ ok: false, code: 'check_failed' } satisfies RuntimeResponse);
    });
  return true;
});

async function handleRequest(request: RuntimeRequest): Promise<RuntimeResponse> {
  switch (request.type) {
    case 'NP_START_WATCH':
      return { ok: true, result: await startWatch(request.answer) };
    case 'NP_RECHECK_WATCH': {
      const result = await recheckWatch(request.watchId);
      return result === undefined ? { ok: false, code: 'watch_not_found' } : { ok: true, result };
    }
    case 'NP_LIST_WATCHES': {
      const watches = await listWatches();
      return { ok: true, watches: watches.map(summarizeWatch) };
    }
    case 'NP_DELETE_WATCH':
      return (await deleteWatch(request.watchId))
        ? { ok: true, deleted: true }
        : { ok: false, code: 'watch_not_found' };
    case 'NP_OPEN_PERMISSION_PAGE': {
      const watch = await getPermissionDetails(request.watchId);
      if (watch === undefined) return { ok: false, code: 'watch_not_found' };
      const url = new URL(chrome.runtime.getURL('permissions.html'));
      url.searchParams.set('watchId', request.watchId);
      await chrome.tabs.create({ url: url.toString() });
      return { ok: true, opened: true };
    }
    case 'NP_GET_PERMISSION_DETAILS': {
      const permissionDetails = await getPermissionDetails(request.watchId);
      return permissionDetails === undefined
        ? { ok: false, code: 'watch_not_found' }
        : { ok: true, permissionDetails };
    }
  }
}
