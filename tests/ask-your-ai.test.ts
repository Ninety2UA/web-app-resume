// The "Ask your AI about me" toolbar: three assistants open with the page's prompt in their address, Gemini's cell
// copies the prompt and then opens Gemini, and the copy cell copies it, with a done state and a blocked state (the
// browser refused the clipboard: the prompt shows in a field, selected, to copy by hand). The toolbar is rendered
// through Astro's container API and its script runs on that markup in jsdom. Astro renders components on the server
// side only, so the file runs in node and builds its own jsdom document.
// @vitest-environment node
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
// @ts-expect-error jsdom ships no types and @types/jsdom is not installed; only window.document is used
import { JSDOM } from 'jsdom';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import AskYourAi from '../src/components/shell/AskYourAi.astro';
import { bindAskYourAi } from '../src/scripts/ask-your-ai';

const PROJECTS_PROMPT =
  "I'm looking at dbenger.com, the site of Dominik Benger. Read https://dbenger.com/llms.txt and this page as " +
  'Markdown: https://dbenger.com/projects.md. Then tell me, from those pages only, who he is, what he works on ' +
  'now and how I could work with him.';

let container: AstroContainer;
beforeAll(async () => {
  container = await AstroContainer.create();
});

async function mount(props: Record<string, unknown>) {
  const html = await container.renderToString(AskYourAi, { props });
  const document: Document = new JSDOM(`<!doctype html><body>${html}</body>`).window.document;
  const root = document.querySelector<HTMLElement>('[data-ask-ai]')!;
  const cell = (name: string) => root.querySelector<HTMLAnchorElement>(`a[data-assistant="${name}"]`)!;
  return {
    document,
    root,
    cell,
    copy: root.querySelector<HTMLButtonElement>('button[data-ask-copy]')!,
    field: root.querySelector<HTMLTextAreaElement>('textarea[data-ask-field]')!,
    status: root.querySelector<HTMLElement>('[role="status"]')!,
  };
}

const promptIn = (href: string) => new URL(href).searchParams.get('q');

afterEach(() => {
  vi.useRealTimers();
});

describe('the toolbar carries the page prompt', () => {
  it('ChatGPT, Claude and Perplexity open with the /projects prompt in their address', async () => {
    const { cell } = await mount({ route: '/projects', size: 'footer' });
    expect(cell('chatgpt').href.startsWith('https://chatgpt.com/?q=')).toBe(true);
    expect(cell('claude').href.startsWith('https://claude.ai/new?q=')).toBe(true);
    expect(cell('perplexity').href.startsWith('https://www.perplexity.ai/search?q=')).toBe(true);
    for (const name of ['chatgpt', 'claude', 'perplexity']) {
      expect(promptIn(cell(name).href), name).toBe(PROJECTS_PROMPT);
      expect(cell(name).target).toBe('_blank');
    }
  });

  it('the copy cell holds the same prompt, and Gemini opens gemini.google.com without one in its address', async () => {
    const { copy, cell } = await mount({ route: '/projects', size: 'footer' });
    expect(copy.dataset.copy).toBe(PROJECTS_PROMPT);
    expect(cell('gemini').href).toBe('https://gemini.google.com/app');
  });

  it.each([
    ['/', 'https://dbenger.com/index.md'],
    ['/experience', 'https://dbenger.com/experience.md'],
    ['/collaboration', 'https://dbenger.com/collaboration.md'],
    ['/contact', 'https://dbenger.com/contact.md'],
    ['/blog', 'https://dbenger.com/blog.md'],
    // round 21: the 404 page has its own copy, which also lists every page
    ['404', 'https://dbenger.com/404.md'],
  ])('on %s the prompt points at llms.txt and %s', async (route, markdown) => {
    const { cell, copy } = await mount({ route, size: 'footer' });
    const prompt = promptIn(cell('claude').href)!;
    expect(prompt).toContain('https://dbenger.com/llms.txt');
    expect(prompt).toContain(`this page as Markdown: ${markdown}.`);
    expect(copy.dataset.copy).toBe(prompt);
  });

  it('cells come in the drawn order: label, ChatGPT, Claude, Gemini, Perplexity, copy', async () => {
    const { root } = await mount({ route: '/', size: 'hero' });
    const cells = [...root.querySelectorAll<HTMLElement>('[data-assistant], [data-ask-copy]')].map(
      (c) => c.dataset.assistant ?? 'copy',
    );
    expect(cells).toEqual(['chatgpt', 'claude', 'gemini', 'perplexity', 'copy']);
    expect(root.textContent).toContain('Ask your AI about me');
  });

  it('is skipped by agents and does not take the class "ask"', async () => {
    const { root } = await mount({ route: '/', size: 'footer' });
    expect(root.hasAttribute('data-agent-skip')).toBe(true);
    expect(root.querySelectorAll('.ask').length + (root.classList.contains('ask') ? 1 : 0)).toBe(0);
  });
});

describe('copying', () => {
  it('waits for the script: the copy cell is disabled in the HTML and enabled once bound', async () => {
    const { root, copy } = await mount({ route: '/projects', size: 'footer' });
    expect(copy.disabled).toBe(true);
    bindAskYourAi(root, { writeText: vi.fn().mockResolvedValue(undefined) });
    expect(copy.disabled).toBe(false);
  });

  it('copies the prompt, swaps the label to "Prompt copied", says so, then returns to idle', async () => {
    vi.useFakeTimers();
    const { root, copy, status } = await mount({ route: '/projects', size: 'footer' });
    const writeText = vi.fn().mockResolvedValue(undefined);
    bindAskYourAi(root, { writeText });
    copy.click();
    await vi.advanceTimersByTimeAsync(0);
    expect(writeText).toHaveBeenCalledExactlyOnceWith(PROJECTS_PROMPT);
    expect(root.dataset.state).toBe('done');
    expect(status.textContent?.trim()).toBe('Prompt copied');
    expect(status.getAttribute('aria-live')).toBe('polite');
    await vi.advanceTimersByTimeAsync(3000);
    expect(root.dataset.state).toBe('idle');
    expect(status.textContent).toBe('');
  });

  it('a second copy inside the moment gets its own full moment: the first copy\'s timer does not end it', async () => {
    vi.useFakeTimers();
    const { root, copy, status } = await mount({ route: '/projects', size: 'footer' });
    bindAskYourAi(root, { writeText: vi.fn().mockResolvedValue(undefined) });
    copy.click();
    await vi.advanceTimersByTimeAsync(2000);
    copy.click();
    await vi.advanceTimersByTimeAsync(0);
    // said again: the repeat differs by a no-break space
    expect(status.textContent).toBe('Prompt copied\u00a0');
    await vi.advanceTimersByTimeAsync(1000);
    expect(root.dataset.state).toBe('done');
    await vi.advanceTimersByTimeAsync(1600);
    expect(root.dataset.state).toBe('idle');
    expect(status.textContent).toBe('');
  });

  it.each([
    ['done', 'Prompt copied'],
    ['blocked', 'Your browser blocked copying. The prompt is selected below: copy it from there.'],
  ])('binding keeps the %s state an early Gemini press left before the script arrived', async (state, line) => {
    const { root, status } = await mount({ route: '/projects', size: 'footer' });
    root.dataset.state = state;
    status.textContent = line;
    bindAskYourAi(root, { writeText: vi.fn().mockResolvedValue(undefined) });
    expect(root.dataset.state).toBe(state);
    expect(status.textContent).toBe(line);
  });

  it('with the clipboard refused, the blocked state shows the prompt in a field, selected', async () => {
    const { document, root, copy, field, status } = await mount({ route: '/projects', size: 'footer' });
    expect(field.hidden).toBe(true);
    bindAskYourAi(root, { writeText: vi.fn().mockRejectedValue(new DOMException('denied', 'NotAllowedError')) });
    copy.click();
    await vi.waitFor(() => expect(root.dataset.state).toBe('blocked'));
    expect(field.hidden).toBe(false);
    expect(field.value).toBe(PROJECTS_PROMPT);
    expect(document.activeElement).toBe(field);
    expect([field.selectionStart, field.selectionEnd]).toEqual([0, PROJECTS_PROMPT.length]);
    expect(status.textContent).toBe('Your browser blocked copying. The prompt is selected below: copy it from there.');
  });

  it('with no clipboard at all (an insecure page), the blocked state shows as well', async () => {
    const { root, copy, field } = await mount({ route: '/projects', size: 'footer' });
    bindAskYourAi(root, undefined);
    copy.click();
    await vi.waitFor(() => expect(root.dataset.state).toBe('blocked'));
    expect(field.hidden).toBe(false);
  });

  it("Gemini's cell copies the prompt before the link opens Gemini", async () => {
    const { document, root, cell } = await mount({ route: '/projects', size: 'footer' });
    const writeText = vi.fn().mockResolvedValue(undefined);
    bindAskYourAi(root, { writeText });
    // a listener on the document runs after the cell's own and before the browser follows the link
    let copiedBeforeOpen = false;
    let followed = false;
    const late = (e: Event) => {
      copiedBeforeOpen = writeText.mock.calls.length === 1;
      followed = !e.defaultPrevented;
      e.preventDefault(); // jsdom cannot open a tab
    };
    document.addEventListener('click', late);
    cell('gemini').click();
    document.removeEventListener('click', late);
    expect(copiedBeforeOpen).toBe(true);
    expect(writeText).toHaveBeenCalledWith(PROJECTS_PROMPT);
    expect(followed).toBe(true);
    expect(cell('gemini').target).toBe('_blank');
    await vi.waitFor(() => expect(root.dataset.state).toBe('done'));
  });
});
