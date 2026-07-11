import { JSDOM } from 'jsdom';

export function installDom(html: string, url = 'https://chatgpt.com/'): JSDOM {
  const dom = new JSDOM(html, { url });
  Object.assign(globalThis, {
    DOMException: dom.window.DOMException,
    DOMParser: dom.window.DOMParser,
    Element: dom.window.Element,
    HTMLElement: dom.window.HTMLElement,
    HTMLAnchorElement: dom.window.HTMLAnchorElement,
    HTMLButtonElement: dom.window.HTMLButtonElement,
    Location: dom.window.Location,
    MutationObserver: dom.window.MutationObserver,
    Node: dom.window.Node,
    document: dom.window.document,
    window: dom.window,
  });
  return dom;
}
