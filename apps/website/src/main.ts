import { startDemo } from './demo';
import { startRace } from './race';
import { type System, detectSystem } from './system';
import './styles.css';

const NAMES: Record<System, string> = { mac: 'Mac', windows: 'Windows', linux: 'Linux' };

const get = (selector: string) => document.querySelector<HTMLElement>(selector)!;
const system = detectSystem(navigator);

if (system === 'phone') {
  get('#main-label').textContent = 'See the downloads';
  get('#main-note').textContent = 'For computers. Open this page on your Mac, Windows or Linux computer.';
} else if (system) {
  // Shows the keys and pictures of this system in the whole page.
  document.documentElement.dataset.system = system;
  if (system !== 'mac') {
    // The app looks the same on Windows and Linux, and has the same keys.
    const video = document.querySelector('video')!;
    video.poster = video.poster.replace('mac', 'windows');
    for (const source of video.querySelectorAll('source')) source.src = source.src.replace('mac', 'windows');
    video.load();
  }
  const row = get(`#${system}`);
  // The row holds the address, the size and the requirements. This only repeats them.
  const link = row.querySelector<HTMLAnchorElement>('a.button')!;
  const main = get('#main-download') as HTMLAnchorElement;
  main.href = link.href;
  get('#main-label').textContent = `Download for ${NAMES[system]}`;
  get('#main-note').textContent = row.querySelector('.needs')!.textContent;
  get('#others').hidden = false;
  row.parentElement!.prepend(row);
  row.dataset.mine = '';
  row.querySelector('details')!.open = true;
  // The download starts by itself. What comes next is explained in the row.
  main.addEventListener('click', () => row.scrollIntoView({ block: 'center' }));
}

// Headings are quiet until they are read. Then one word gets loud.
const readers = new IntersectionObserver(
  (entries) => {
    for (const { isIntersecting, target } of entries) {
      if (!isIntersecting) continue;
      target.classList.remove('unread');
      readers.unobserve(target);
    }
  },
  { rootMargin: '0px 0px -20% 0px' },
);
for (const heading of document.querySelectorAll('h2')) {
  heading.classList.add('unread');
  readers.observe(heading);
}

startDemo(get('#demo'));
startRace(get('#race'));
