// The browser tools (src/scripts/webmcp.ts) in jsdom, with the page opener and fetch stubbed: the two tools that open a
// page keep a half-written agenda goal as they keep a started message, every page with a Markdown copy can be read and
// opened (the legal pages included), and the posts come from the feed BLOG_FEED names.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildTools } from '../src/scripts/webmcp';
import { BLOG_FEED } from '../src/lib/seo';

/** The Contact page's fields as the island draws them: the form, its honeypot, and the agenda goal outside the form. */
const CONTACT_MAIN = `
  <main>
    <section id="contact-form">
      <form>
        <input id="contact-name" type="text" />
        <textarea id="contact-message"></textarea>
        <input id="contact-website" type="text" name="website" tabindex="-1" />
      </form>
    </section>
    <section id="call-agenda">
      <div class="agenda__form"><textarea class="agenda__goal" name="goal"></textarea></div>
    </section>
  </main>`;

function at(path: string) {
  window.history.replaceState(null, '', path);
  document.body.innerHTML = CONTACT_MAIN;
  const go = vi.fn();
  const tools = Object.fromEntries(buildTools(go).map((tool) => [tool.name, tool]));
  const call = async (name: string, input: Record<string, unknown> = {}) => (await tools[name].execute(input)).content[0].text;
  return { go, call };
}

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
  window.history.replaceState(null, '', '/');
});

describe('the WebMCP navigation tools keep what the visitor wrote on Contact', () => {
  it('open_page and open_contact_form open nothing while the agenda goal is the only field written in', async () => {
    const { go, call } = at('/contact');
    document.querySelector<HTMLTextAreaElement>('textarea[name="goal"]')!.value = 'Plan our measurement rebuild';
    expect(await call('open_page', { page: 'home' })).toContain('nothing was opened');
    expect(await call('open_contact_form', { topic: 'workshops' })).toContain('nothing was opened');
    expect(go).not.toHaveBeenCalled();
  });

  it('open_page and open_contact_form open nothing while the message holds text', async () => {
    const { go, call } = at('/contact');
    document.querySelector<HTMLTextAreaElement>('#contact-message')!.value = 'We need help with our attribution.';
    expect(await call('open_page', { page: 'home' })).toContain('nothing was opened');
    expect(await call('open_contact_form', { topic: 'workshops' })).toContain('nothing was opened');
    expect(go).not.toHaveBeenCalled();
  });

  it('both open their page when every field is empty, a filled honeypot included', async () => {
    const { go, call } = at('/contact');
    document.querySelector<HTMLInputElement>('#contact-website')!.value = 'bot';
    await call('open_page', { page: 'home' });
    await call('open_contact_form', { topic: 'workshops' });
    expect(go.mock.calls).toEqual([['/'], ['/contact?topic=workshops#send-a-message']]);
  });
});

describe('the WebMCP page tools', () => {
  it('open_page and read_page know the legal pages by their footer names', async () => {
    const fetched: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      fetched.push(url);
      return new Response('# Cookie policy', { status: 200 });
    });
    const { go, call } = at('/experience');
    expect(await call('open_page', { page: 'Privacy policy' })).toBe('Opening /privacy.');
    expect(go).toHaveBeenCalledWith('/privacy');
    expect(await call('read_page', { page: 'cookie policy' })).toBe('# Cookie policy');
    expect(fetched).toEqual(['/cookies.md']);
    expect(await call('read_page', { page: 'nowhere' })).toContain('legal notice, privacy policy, cookie policy');
  });

  it('list_posts reads the feed BLOG_FEED names', async () => {
    const fetched: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      fetched.push(url);
      return new Response('<rss><channel></channel></rss>', { status: 200 });
    });
    const { call } = at('/blog');
    expect(await call('list_posts')).toContain('No posts are published yet.');
    expect(fetched).toEqual([BLOG_FEED.path]);
  });
});
