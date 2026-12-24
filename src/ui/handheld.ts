/** The page for phones and tablets: says where the game can be played, with the link to the author and a way to take the address over to the PC. It stands alone: nothing of the game is loaded. Links to a race are often opened on the phone first: then the page says so, and the link it hands on still leads into that room. */
import './typeface.css';
import './handheld.css';
import { AUTHOR, LOGO } from './author';
import { cleanCode } from '../net/code';
import { h, markup } from './dom';
import { sign } from './sign';

const img = new Image(); img.alt = ''; img.className = 'photo'; img.onload = () => img.classList.add('on'); img.src = 'assets/ui/still.avif';
const title = h('div', 'title', sign(592, 108, 42), h('span', '', 'Trollvei'), h('span', '', '84'));
const room = cleanCode(new URLSearchParams(location.search).get('race')), address = location.origin + location.pathname + (room && '?race=' + room);
/** The first thing to do is a sign, the second one is only written below it. */
const act = (tag: 'a' | 'button', first: boolean, ...words: (Node | string)[]) => h(tag, first ? 'follow' : 'share', ...(first ? [sign(560, 96), h('span', '', ...words)] : words)), told = h('b', '', 'share' in navigator ? 'Send the link to your PC' : 'Copy the link');
const follow = act('a', !room, markup(LOGO), 'Follow ' + AUTHOR.name) as HTMLAnchorElement; follow.href = AUTHOR.follow; follow.target = '_blank'; follow.rel = 'noopener';
const share = act('button', !!room, told) as HTMLButtonElement; share.type = 'button'; let back = 0;
const say = (t: string) => { const old = told.textContent; clearTimeout(back); told.textContent = t; back = window.setTimeout(() => { told.textContent = old; back = 0; }, 2000); };
const copy = () => { const ok = () => say('Copied'), byHand = () => { const f = h('input'); f.value = address; f.readOnly = true; share.after(f); f.focus(); f.select(); let done = false; try { done = document.execCommand('copy'); } catch { /* not allowed */ } if (done) { f.remove(); ok(); } }; if (navigator.clipboard) navigator.clipboard.writeText(address).then(ok, byHand); else byHand(); };
share.addEventListener('click', () => { if (back) return; if ('share' in navigator) navigator.share({ title: document.title, url: address }).catch(e => { if (e?.name !== 'AbortError') copy(); }); else copy(); });
document.getElementById('view')?.remove(); document.documentElement.classList.add('handheld');
document.body.append(h('main', '', img, title, h('div', 'words', ...(room ? [h('h1', '', 'You are invited to a race'), h('p', '', 'This is only playable on\u00a0PC. Open the same link there and you are in.'), share, follow] : [h('h1', '', 'This is only playable on\u00a0PC'), h('p', '', 'While you switch to your PC, you can follow me on\u00a0X.'), follow, share]))));
document.fonts.ready.then(() => { (window as any).__ready = true; });
