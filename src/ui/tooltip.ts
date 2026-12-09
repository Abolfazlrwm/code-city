import { replaceChildren } from './dom.ts';

/** Floating tooltip that follows the pointer and stays inside the viewport. */
export class Tooltip {
  readonly element: HTMLElement;

  constructor() {
    this.element = document.createElement('div');
    this.element.className = 'tooltip';
    this.element.setAttribute('role', 'tooltip');
    this.element.hidden = true;
  }

  show(clientX: number, clientY: number, ...content: Node[]): void {
    replaceChildren(this.element, ...content);
    this.element.hidden = false;
    const offset = 16;
    const { innerWidth, innerHeight } = window;
    const rect = this.element.getBoundingClientRect();
    let left = clientX + offset;
    let top = clientY + offset;
    if (left + rect.width > innerWidth - 8) {
      left = clientX - rect.width - offset;
    }
    if (top + rect.height > innerHeight - 8) {
      top = clientY - rect.height - offset;
    }
    this.element.style.transform = `translate(${Math.max(8, left)}px, ${Math.max(8, top)}px)`;
  }

  hide(): void {
    this.element.hidden = true;
  }
}
