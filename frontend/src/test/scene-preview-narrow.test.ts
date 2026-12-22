import { describe, expect, it } from 'vitest';
import { fitNarrowScreens, NARROW_VIEWER_CSS } from '../components/ScenePreview';

describe('3D preview on narrow screens', () => {
  it('stacks the viewer panel under the model below 640 px', () => {
    expect(NARROW_VIEWER_CSS).toContain('container-type:inline-size');
    expect(NARROW_VIEWER_CSS).toMatch(/@container \(max-width:640px\)\{[^]*grid-template-columns:minmax\(0,1fr\)/);
  });

  it('adds its sheet to the viewer root and leaves other content alone', () => {
    const container = document.createElement('div');
    const host = document.createElement('div');
    container.appendChild(host);
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = '<main></main>';
    expect(() => fitNarrowScreens(container)).not.toThrow();
    if ('adoptedStyleSheets' in root && typeof CSSStyleSheet !== 'undefined') expect(root.adoptedStyleSheets.length).toBe(1);
    expect(root.innerHTML).toBe('<main></main>');
    expect(() => fitNarrowScreens(document.createElement('div'))).not.toThrow();
  });
});
