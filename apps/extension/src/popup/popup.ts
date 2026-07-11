import { isRuntimeResponse } from '../shared/messages.js';
import type { SourceWatchStatus, WatchSummary } from '../shared/types.js';

const list = requiredElement('watch-list');
const count = requiredElement('watch-count');
const fixtureButton = requiredElement('open-fixture');

fixtureButton.addEventListener('click', () => {
  void chrome.tabs.create({ url: chrome.runtime.getURL('fixtures/synthetic-ai.html') });
});

void loadWatches();

async function loadWatches(): Promise<void> {
  list.replaceChildren(emptyState('저장된 기준선을 불러오는 중…'));
  try {
    const response: unknown = await chrome.runtime.sendMessage({ type: 'NP_LIST_WATCHES' });
    if (!isRuntimeResponse(response) || !response.ok || !('watches' in response)) {
      throw new Error('invalid_response');
    }
    renderWatches(response.watches);
  } catch {
    count.textContent = '—';
    list.replaceChildren(emptyState('로컬 기준선을 불러오지 못했습니다.'));
  }
}

function renderWatches(watches: readonly WatchSummary[]): void {
  count.textContent = String(watches.length);
  list.replaceChildren();
  if (watches.length === 0) {
    list.append(emptyState('AI 답변의 NowProof 버튼에서 첫 기준선을 저장할 수 있습니다.'));
    return;
  }
  for (const watch of watches) {
    const row = element('article', 'watch-row');
    const topLine = element('div', 'watch-topline');
    topLine.append(element('strong', 'watch-title', watch.title), deleteButton(watch));
    row.append(
      topLine,
      statusElement(watch.status),
      element(
        'span',
        'watch-meta',
        `${formatTime(watch.updatedAt)} · 출처 ${watch.sourceCount} · 변경 ${watch.changedSourceCount}`,
      ),
    );
    list.append(row);
  }
}

function deleteButton(watch: WatchSummary): HTMLButtonElement {
  const button = element('button', 'watch-delete', '삭제');
  button.type = 'button';
  button.setAttribute('aria-label', `로컬 기준선 삭제: ${watch.title}`);
  let armed = false;
  let resetTimer: ReturnType<typeof setTimeout> | undefined;
  button.addEventListener('click', () => {
    if (!armed) {
      armed = true;
      button.textContent = '다시 눌러 삭제';
      resetTimer = setTimeout(() => {
        armed = false;
        button.textContent = '삭제';
      }, 15_000);
      return;
    }
    if (resetTimer !== undefined) clearTimeout(resetTimer);
    button.disabled = true;
    button.textContent = '삭제 중…';
    void chrome.runtime
      .sendMessage({ type: 'NP_DELETE_WATCH', watchId: watch.id })
      .then((response: unknown) => {
        if (!isRuntimeResponse(response) || !response.ok || !('deleted' in response)) {
          throw new Error('delete_failed');
        }
        return loadWatches();
      })
      .catch(() => {
        button.disabled = false;
        armed = false;
        button.textContent = '삭제 실패';
      });
  });
  return button;
}

function statusElement(status: SourceWatchStatus): HTMLElement {
  const node = element('span', 'watch-status', statusCopy(status));
  node.dataset.tone = statusTone(status);
  return node;
}

function statusCopy(status: SourceWatchStatus): string {
  const copy: Record<SourceWatchStatus, string> = {
    pending_permission: '권한 확인 필요',
    checking: '확인 중',
    baseline: '기준선 저장됨',
    unchanged: '의미 있는 변경 없음',
    changed: '출처 변경 감지',
    partial: '일부만 확인됨',
    error: '확인할 수 없음',
  };
  return copy[status];
}

function statusTone(status: SourceWatchStatus): string {
  if (status === 'changed') return 'changed';
  if (status === 'partial' || status === 'error' || status === 'pending_permission')
    return 'warning';
  if (status === 'checking') return 'neutral';
  return 'fresh';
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

function emptyState(text: string): HTMLElement {
  return element('p', 'empty-state', text);
}

function requiredElement(id: string): HTMLElement {
  const node = document.getElementById(id);
  if (node === null) throw new Error(`missing_element:${id}`);
  return node;
}

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
