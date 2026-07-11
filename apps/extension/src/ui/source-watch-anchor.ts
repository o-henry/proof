import {
  isRuntimeResponse,
  type RuntimeRequest,
  type RuntimeResponse,
} from '../shared/messages.js';
import type {
  DetectedAnswer,
  SerializableDetectedAnswer,
  SourceCheckResult,
  SourceWatchStatus,
} from '../shared/types.js';
import { SOURCE_WATCH_STYLE } from './source-watch-style.js';

export function createSourceWatchAnchor(answer: DetectedAnswer): HTMLElement {
  const host = document.createElement('div');
  host.dataset.nowproofAnchorHost = 'true';
  const shadow = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = SOURCE_WATCH_STYLE;
  const shell = element('div', 'np-shell');
  const toggle = button('np-toggle', `NowProof · 출처 ${answer.citations.length}개 · 로컬 미확인`);
  toggle.setAttribute('aria-expanded', 'false');
  const mark = element('span', 'np-mark', 'NP');
  mark.setAttribute('aria-hidden', 'true');
  toggle.prepend(mark);

  const panel = element('section', 'np-panel');
  panel.hidden = true;
  panel.setAttribute('aria-label', 'NowProof Source Watch');
  const heading = element('div', 'np-heading');
  const headingCopy = document.createElement('div');
  headingCopy.append(element('p', 'np-kicker', 'SOURCE WATCH'));
  headingCopy.append(element('h2', '', '인용 출처를 다시 확인'));
  const state = element('span', 'np-state', '아직 확인하지 않음');
  heading.append(headingCopy, state);

  const body = element('div', 'np-body');
  body.append(
    element(
      'p',
      'np-copy',
      '기준선과 재확인은 이 기기에서 처리됩니다. 대화문과 출처 원문은 서버로 전송하지 않습니다.',
    ),
  );
  const sourceList = element('ul', 'np-source-list');
  for (const citation of answer.citations) {
    const item = element('li', 'np-source');
    item.append(
      element('strong', '', citation.title ?? safeHostname(citation.url)),
      element('span', 'np-meta', safeHostname(citation.url)),
    );
    sourceList.append(item);
  }
  const checkList = element('ul', 'np-check-list');
  checkList.hidden = true;
  const actions = element('div', 'np-actions');
  const action = button('np-action', '로컬 기준선 저장');
  actions.append(action);
  const error = element('p', 'np-error');
  error.hidden = true;
  error.setAttribute('role', 'status');
  error.setAttribute('aria-live', 'polite');
  body.append(sourceList, checkList, actions, error);
  panel.append(heading, body);
  shell.append(toggle, panel);
  shadow.append(style, shell);

  let mode: 'start' | 'open_permission' | 'recheck' = 'start';
  let watchId: string | undefined;
  let idleActionLabel = '로컬 기준선 저장';
  toggle.addEventListener('click', () => {
    panel.hidden = !panel.hidden;
    toggle.setAttribute('aria-expanded', String(!panel.hidden));
  });
  action.addEventListener('click', () => {
    void runAction();
  });

  async function runAction(): Promise<void> {
    setBusy(true);
    error.hidden = true;
    const request = runtimeRequest(mode, answer, watchId);
    try {
      const response = await sendRuntime(request);
      if (!response.ok) {
        if (response.code === 'permission_required' && response.watchId !== undefined) {
          watchId = response.watchId;
          mode = 'open_permission';
          const count = response.origins?.length ?? 0;
          idleActionLabel = `출처 권한 설정 열기 · ${count}개`;
          action.textContent = idleActionLabel;
          state.textContent = '권한 확인 필요';
          state.dataset.tone = 'warning';
          error.textContent =
            '선택한 출처에만 접근 권한을 요청합니다. 허용 전에는 요청하지 않습니다.';
          error.hidden = false;
          return;
        }
        state.textContent = response.code === 'permission_denied' ? '권한 거부됨' : '확인 실패';
        state.dataset.tone = 'warning';
        error.textContent = errorCopy(response.code);
        error.hidden = false;
        return;
      }
      if ('opened' in response) {
        mode = 'recheck';
        idleActionLabel = '권한 허용 후 다시 확인';
        state.textContent = '권한 탭에서 허용';
        state.dataset.tone = 'warning';
        error.textContent = '새 탭에서 출처 도메인을 확인하고 허용한 뒤 이 버튼을 다시 누르세요.';
        error.hidden = false;
        return;
      }
      if (!('result' in response)) return;
      watchId = response.result.watch.id;
      mode = 'recheck';
      idleActionLabel = '지금 다시 확인';
      action.textContent = idleActionLabel;
      renderChecks(checkList, response.result.checks);
      checkList.hidden = false;
      setStatus(state, response.result.watch.status);
      toggle.lastChild?.remove();
      toggle.append(
        document.createTextNode(`NowProof · ${statusCopy(response.result.watch.status)}`),
      );
    } catch {
      state.textContent = '확인 실패';
      state.dataset.tone = 'warning';
      error.textContent = '확장 프로그램 응답을 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.';
      error.hidden = false;
    } finally {
      setBusy(false);
    }
  }

  function setBusy(busy: boolean): void {
    action.disabled = busy;
    if (busy) {
      action.textContent =
        mode === 'recheck'
          ? '다시 확인 중…'
          : mode === 'open_permission'
            ? '권한 설정 여는 중…'
            : '기준선 확인 중…';
      state.textContent = '확인 중';
      state.dataset.tone = 'neutral';
    } else {
      action.textContent = idleActionLabel;
    }
  }

  return host;
}

function runtimeRequest(
  mode: 'start' | 'open_permission' | 'recheck',
  answer: DetectedAnswer,
  watchId: string | undefined,
): RuntimeRequest {
  if (mode === 'recheck' && watchId !== undefined) {
    return { type: 'NP_RECHECK_WATCH', watchId };
  }
  if (mode === 'open_permission' && watchId !== undefined) {
    return { type: 'NP_OPEN_PERMISSION_PAGE', watchId };
  }
  const serialized: SerializableDetectedAnswer = {
    adapterId: answer.adapterId,
    stableLocalId: answer.stableLocalId,
    answerTextHash: answer.answerTextHash,
    citations: answer.citations,
  };
  return { type: 'NP_START_WATCH', answer: serialized };
}

async function sendRuntime(request: RuntimeRequest): Promise<RuntimeResponse> {
  const response: unknown = await chrome.runtime.sendMessage(request);
  if (!isRuntimeResponse(response)) throw new Error('invalid_runtime_response');
  return response;
}

function renderChecks(list: HTMLElement, checks: readonly SourceCheckResult[]): void {
  list.replaceChildren();
  for (const check of checks) {
    const item = element('li', 'np-check');
    const result = element('span', 'np-result', changeClassCopy(check.changeClass));
    result.dataset.tone = changeTone(check.changeClass);
    item.append(
      element('strong', '', check.title),
      result,
      element(
        'span',
        'np-meta',
        `${formatTime(check.checkedAt)} · 추가 ${check.addedBlocks} · 제거 ${check.removedBlocks}`,
      ),
    );
    list.append(item);
  }
}

function setStatus(element: HTMLElement, status: SourceWatchStatus): void {
  element.textContent = statusCopy(status);
  element.dataset.tone = statusTone(status);
}

function statusCopy(status: SourceWatchStatus): string {
  const copy: Record<SourceWatchStatus, string> = {
    pending_permission: '권한 확인 필요',
    checking: '확인 중',
    baseline: '로컬 기준선 저장됨',
    unchanged: '의미 있는 변경 없음',
    changed: '출처 변경 감지',
    partial: '일부만 확인됨',
    error: '확인할 수 없음',
  };
  return copy[status];
}

function statusTone(status: SourceWatchStatus): string {
  if (status === 'changed') return 'changed';
  if (status === 'baseline' || status === 'unchanged') return 'fresh';
  if (status === 'partial' || status === 'error' || status === 'pending_permission')
    return 'warning';
  return 'neutral';
}

function changeClassCopy(changeClass: SourceCheckResult['changeClass']): string {
  const copy: Record<SourceCheckResult['changeClass'], string> = {
    baseline: '기준선 저장',
    unchanged: '변경 없음',
    minor_change: '휘발성·경미한 변경',
    meaningful_change: '의미 있는 변경',
    citation_anchor_changed: '인용 근거 문구 변경',
    unavailable: '현재 응답 없음',
    access_changed: '접근 조건 변경',
    unknown: '판정 불가',
  };
  return copy[changeClass];
}

function changeTone(changeClass: SourceCheckResult['changeClass']): string {
  if (['meaningful_change', 'citation_anchor_changed'].includes(changeClass)) return 'changed';
  if (['unavailable', 'access_changed', 'unknown'].includes(changeClass)) return 'warning';
  return 'fresh';
}

function errorCopy(code: string): string {
  if (code === 'permission_denied') return '권한을 허용하지 않아 출처를 요청하지 않았습니다.';
  if (code === 'watch_not_found') return '저장된 기준선을 찾지 못했습니다.';
  return '출처를 확인하지 못했습니다. 원문 상태와 네트워크를 확인해 주세요.';
}

function safeHostname(input: string): string {
  try {
    const parsed = new URL(input);
    return parsed.protocol === 'chrome-extension:' ? 'NowProof 합성 fixture' : parsed.hostname;
  } catch {
    return '알 수 없는 출처';
  }
}

function formatTime(input: string): string {
  const date = new Date(input);
  return Number.isNaN(date.getTime())
    ? '시각 알 수 없음'
    : new Intl.DateTimeFormat('ko-KR', {
        dateStyle: 'short',
        timeStyle: 'short',
      }).format(date);
}

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className.length > 0) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function button(className: string, text: string): HTMLButtonElement {
  const node = element('button', className, text);
  node.type = 'button';
  return node;
}
