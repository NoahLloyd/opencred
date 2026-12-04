import { createStageMarkSvg, scoreDisplay, type SurfaceTheme } from '../lib/score';
import type { Platform, Subject } from '../lib/types';
import type { PopoverController } from './popover';

export const MARK_SIZE = 15;

export function createInlineMark(
  subject: Subject,
  surface: SurfaceTheme,
  popover: PopoverController,
  platform: Platform,
): HTMLSpanElement {
  const host = document.createElement('span');
  host.setAttribute('data-opencred-mark', '1');
  host.setAttribute('data-opencred-slug', subject.slug);
  host.style.display = 'inline-flex';
  host.style.alignItems = 'center';
  host.style.justifyContent = 'center';
  host.style.alignSelf = 'center';
  host.style.verticalAlign = '-2px';
  host.style.margin = platform === 'x' ? '0' : platform === 'bluesky' ? '0 0 0 4px' : '0 0 0 5px';
  host.style.padding = '0';
  host.style.flexShrink = '0';
  host.style.lineHeight = '0';
  host.style.width = `${MARK_SIZE}px`;
  host.style.height = `${MARK_SIZE}px`;
  host.style.position = 'relative';
  host.style.overflow = 'visible';

  const shadow = host.attachShadow({ mode: 'closed', delegatesFocus: true });
  const hoverRing = surface === 'dark' ? 'rgba(255, 255, 255, 0.14)' : 'rgba(28, 28, 28, 0.09)';
  const focusRing = surface === 'dark' ? 'rgba(255, 255, 255, 0.36)' : 'rgba(28, 28, 28, 0.32)';

  const style = document.createElement('style');
  style.textContent = `
    :host {
      all: initial;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: ${MARK_SIZE}px;
      height: ${MARK_SIZE}px;
      line-height: 0;
      flex-shrink: 0;
      overflow: visible;
    }
    button {
      all: unset;
      box-sizing: border-box;
      position: relative;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: ${MARK_SIZE}px;
      height: ${MARK_SIZE}px;
      padding: 0;
      margin: 0;
      border-radius: 999px;
      cursor: pointer;
      transition: transform 120ms cubic-bezier(0.16, 1, 0.3, 1), box-shadow 120ms ease;
    }
    button::after {
      content: '';
      position: absolute;
      inset: -4px;
      border-radius: 999px;
    }
    button:hover {
      box-shadow: 0 0 0 3px ${hoverRing};
    }
    button:focus-visible {
      box-shadow: 0 0 0 2px ${focusRing};
    }
  `;
  shadow.appendChild(style);

  // A mark is only mounted for a record that states a score (see shouldShowInlineMark); the
  // label still says in words what the record says if that ever stops being true.
  const display = scoreDisplay(subject);
  const button = document.createElement('button');
  button.type = 'button';
  button.setAttribute('aria-haspopup', 'dialog');
  button.setAttribute(
    'aria-label',
    display.kind === 'score'
      ? display.confidence === 'medium'
        ? `${subject.name}, opencred score ${display.text}, medium confidence`
        : `${subject.name}, opencred score ${display.text}`
      : `${subject.name}, opencred: ${display.label}`,
  );
  button.setAttribute(
    'aria-description',
    'Enter opens the record. Down Arrow moves to the score breakdown.',
  );
  button.appendChild(
    createStageMarkSvg(
      subject.score,
      MARK_SIZE,
      surface,
      display.kind === 'score' ? display.confidence : 'unstated',
    ),
  );
  shadow.appendChild(button);

  const stopBubble = (event: Event) => {
    event.stopPropagation();
  };

  const stopHostNav = (event: Event) => {
    event.preventDefault();
    event.stopPropagation();
  };

  host.addEventListener('mouseenter', () => {
    popover.onTriggerEnter(host, subject, surface);
  });
  host.addEventListener('mouseleave', () => {
    popover.onTriggerLeave(host);
  });

  button.addEventListener('focus', () => {
    // Only reveal the Hover A pill on keyboard focus (:focus-visible).
    // Showing the fixed pill on mouse focus would cover the ring between
    // mousedown and mouseup and swallow a direct click.
    try {
      if (button.matches(':focus-visible')) {
        popover.onTriggerFocus(host, subject, surface);
      }
    } catch {
      // Ignore if :focus-visible is unsupported.
    }
  });
  button.addEventListener('blur', () => {
    popover.onTriggerBlur(host);
  });
  button.addEventListener('keydown', (event) => {
    popover.onTriggerKeyDown(host, event);
  });

  button.addEventListener('pointerdown', (event) => {
    stopBubble(event);
    popover.onTriggerPointerDown();
  });
  button.addEventListener('mousedown', (event) => {
    stopBubble(event);
    popover.onTriggerPointerDown();
  });
  button.addEventListener('mouseup', stopBubble);
  button.addEventListener('click', (event) => {
    stopHostNav(event);
    popover.onTriggerClick(host, subject, surface);
  });

  host.addEventListener('pointerdown', stopBubble);
  host.addEventListener('mousedown', stopBubble);
  host.addEventListener('mouseup', stopBubble);
  host.addEventListener('click', stopHostNav);

  return host;
}
