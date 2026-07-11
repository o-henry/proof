import { isRuntimeResponse } from '../shared/messages.js';
import type { PermissionRequestDetails } from '../shared/types.js';

const domainList = requiredElement('domain-list');
const sourceList = requiredElement('source-list');
const domainCount = requiredElement('domain-count');
const grantButton = requiredButton('grant');
const status = requiredElement('status');

let details: PermissionRequestDetails | undefined;
void loadDetails();

grantButton.addEventListener('click', () => {
  if (details === undefined) return;
  // permissions.request is intentionally invoked synchronously inside this
  // click handler so Chrome can bind the prompt to a visible user gesture.
  const permissionRequest =
    details.origins.length === 0
      ? Promise.resolve(true)
      : chrome.permissions.request({ origins: [...details.origins] });
  setBusy(true);
  void permissionRequest
    .then(async (granted) => {
      if (!granted) {
        status.textContent = '허용하지 않았습니다. 어떤 출처 요청도 시작하지 않았습니다.';
        status.dataset.tone = 'error';
        return;
      }
      const response: unknown = await chrome.runtime.sendMessage({
        type: 'NP_RECHECK_WATCH',
        watchId: details?.watchId,
      });
      if (!isRuntimeResponse(response) || !response.ok || !('result' in response)) {
        throw new Error('check_failed');
      }
      status.textContent = `확인 완료 · 출처 ${response.result.checks.length}개 · 이 탭을 닫고 원래 답변으로 돌아가세요.`;
      status.dataset.tone = 'success';
      grantButton.textContent = '확인 완료';
      grantButton.disabled = true;
    })
    .catch(() => {
      status.textContent = '권한 또는 출처 확인을 완료하지 못했습니다. 다시 시도해 주세요.';
      status.dataset.tone = 'error';
    })
    .finally(() => {
      if (grantButton.textContent !== '확인 완료') setBusy(false);
    });
});

async function loadDetails(): Promise<void> {
  const watchId = new URLSearchParams(window.location.search).get('watchId');
  if (watchId === null || !/^sha256:[a-f0-9]{64}$/u.test(watchId)) {
    fail('유효한 로컬 기준선 식별자가 없습니다.');
    return;
  }
  try {
    const response: unknown = await chrome.runtime.sendMessage({
      type: 'NP_GET_PERMISSION_DETAILS',
      watchId,
    });
    if (!isRuntimeResponse(response) || !response.ok || !('permissionDetails' in response)) {
      throw new Error('invalid_response');
    }
    details = response.permissionDetails;
    renderDetails(details);
    grantButton.disabled = false;
    grantButton.textContent = details.origins.length === 0 ? '출처 다시 확인' : '도메인 접근 허용';
    status.textContent =
      details.origins.length === 0
        ? '필요한 권한이 이미 허용되어 있습니다.'
        : '도메인을 확인한 뒤 허용 여부를 선택하세요.';
  } catch {
    fail('저장된 출처 권한 정보를 불러오지 못했습니다.');
  }
}

function renderDetails(value: PermissionRequestDetails): void {
  domainList.replaceChildren();
  sourceList.replaceChildren();
  domainCount.textContent = String(value.origins.length);
  if (value.origins.length === 0) {
    domainList.append(element('li', '', '추가로 요청할 도메인 없음'));
  } else {
    for (const origin of value.origins) {
      const item = document.createElement('li');
      item.append(element('code', '', origin.replace(/\/\*$/u, '')));
      domainList.append(item);
    }
  }
  for (const source of value.sources) {
    const item = document.createElement('li');
    item.append(
      element('strong', '', source.title),
      element('span', '', source.origin === 'null' ? 'NowProof 합성 fixture' : source.origin),
    );
    sourceList.append(item);
  }
}

function setBusy(busy: boolean): void {
  grantButton.disabled = busy;
  if (busy) {
    grantButton.textContent = '권한 확인 중…';
    status.textContent = 'Chrome 권한 응답을 기다리는 중입니다.';
    delete status.dataset.tone;
  } else {
    grantButton.textContent = details?.origins.length === 0 ? '출처 다시 확인' : '도메인 접근 허용';
  }
}

function fail(message: string): void {
  status.textContent = message;
  status.dataset.tone = 'error';
  grantButton.disabled = true;
}

function requiredElement(id: string): HTMLElement {
  const node = document.getElementById(id);
  if (node === null) throw new Error(`missing_element:${id}`);
  return node;
}

function requiredButton(id: string): HTMLButtonElement {
  const node = document.getElementById(id);
  if (!(node instanceof HTMLButtonElement)) throw new Error(`missing_button:${id}`);
  return node;
}

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className.length > 0) node.className = className;
  node.textContent = text;
  return node;
}
