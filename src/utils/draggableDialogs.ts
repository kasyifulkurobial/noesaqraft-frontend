const DRAG_HANDLE_SELECTOR = '.v-card-title, .v-card-item, .v-toolbar';
const INTERACTIVE_SELECTOR =
  'button, a, input, select, textarea, label, .v-btn, .v-field, .v-selection-control, [role="button"], [contenteditable="true"]';

interface Offset {
  x: number;
  y: number;
}

const offsets = new WeakMap<HTMLElement, Offset>();
let installed = false;

function clampOffset(content: HTMLElement, x: number, y: number): Offset {
  const rect = content.getBoundingClientRect();
  const prev = offsets.get(content) ?? { x: 0, y: 0 };
  // Un-shifted base box relative to viewport
  const baseLeft = rect.left - prev.x;
  const baseTop = rect.top - prev.y;
  const minVisible = 80;

  const minX = minVisible - (baseLeft + rect.width);
  const maxX = window.innerWidth - minVisible - baseLeft;
  const minY = 8 - baseTop;
  const maxY = window.innerHeight - minVisible - baseTop;

  return {
    x: Math.min(Math.max(x, minX), maxX),
    y: Math.min(Math.max(y, minY), maxY),
  };
}

function resetContentOffset(content: HTMLElement) {
  offsets.delete(content);
  content.style.transform = '';
}

/**
 * Enables Odoo-style drag-by-header positioning on all Vuetify dialogs / wizards across the app.
 */
export function installDraggableDialogs(): void {
  if (installed || typeof document === 'undefined') return;
  installed = true;

  let activeContent: HTMLElement | null = null;
  let startPointerX = 0;
  let startPointerY = 0;
  let startOffsetX = 0;
  let startOffsetY = 0;

  const stopDragging = () => {
    if (!activeContent) return;
    activeContent.classList.remove('erp-dialog-dragging');
    activeContent = null;
    document.body.style.userSelect = '';
  };

  document.addEventListener('pointerdown', (e: PointerEvent) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (!target) return;

    const handle = target.closest(DRAG_HANDLE_SELECTOR) as HTMLElement | null;
    if (!handle) return;

    // Ignore clicks on buttons/inputs inside the header
    if (target.closest(INTERACTIVE_SELECTOR)) return;

    const overlay = handle.closest('.v-overlay.v-dialog') as HTMLElement | null;
    const content = handle.closest('.v-overlay__content') as HTMLElement | null;
    if (!overlay || !content || overlay.classList.contains('v-dialog--fullscreen')) return;

    const current = offsets.get(content) ?? { x: 0, y: 0 };
    activeContent = content;
    startPointerX = e.clientX;
    startPointerY = e.clientY;
    startOffsetX = current.x;
    startOffsetY = current.y;

    content.classList.add('erp-dialog-dragging');
    document.body.style.userSelect = 'none';
  });

  document.addEventListener('pointermove', (e: PointerEvent) => {
    if (!activeContent) return;
    const rawX = startOffsetX + (e.clientX - startPointerX);
    const rawY = startOffsetY + (e.clientY - startPointerY);
    const clamped = clampOffset(activeContent, rawX, rawY);
    offsets.set(activeContent, clamped);
    activeContent.style.transform = `translate3d(${clamped.x}px, ${clamped.y}px, 0)`;
  });

  document.addEventListener('pointerup', stopDragging);
  document.addEventListener('pointercancel', stopDragging);

  // Reset position when a dialog closes so it opens centered next time
  const observer = new MutationObserver((mutations) => {
    for (const m of mutations) {
      if (m.type === 'attributes' && m.attributeName === 'style') {
        const el = m.target as HTMLElement;
        if (el.classList.contains('v-overlay__content') && el.style.display === 'none') {
          resetContentOffset(el);
        }
      }
      if (m.type === 'attributes' && m.attributeName === 'class') {
        const el = m.target as HTMLElement;
        if (el.classList.contains('v-dialog') && !el.classList.contains('v-overlay--active')) {
          const content = el.querySelector('.v-overlay__content') as HTMLElement | null;
          if (content) resetContentOffset(content);
        }
      }
    }
  });

  observer.observe(document.body, {
    subtree: true,
    attributes: true,
    attributeFilter: ['style', 'class'],
  });
}
