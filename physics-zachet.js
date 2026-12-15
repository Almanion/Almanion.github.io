'use strict';

if (window.renderMathInElement) {
    renderMathInElement(document.querySelector('main'), {
        delimiters: [
            { left: '\\[', right: '\\]', display: true },
            { left: '\\(', right: '\\)', display: false }
        ],
        throwOnError: false
    });
}

const sheets = Array.from(document.querySelectorAll('main section'));
const links = document.querySelectorAll('nav a');
const previous = document.getElementById('prev');
const next = document.getElementById('next');
const current = document.getElementById('current');
let pageIndex = -1;

function updatePosition() {
    let index = 0;
    while (index + 1 < sheets.length && sheets[index + 1].getBoundingClientRect().top <= 110) index++;
    if (index === pageIndex) return;
    if (pageIndex >= 0) links[pageIndex].removeAttribute('aria-current');
    pageIndex = index;
    current.textContent = String(index + 1);
    previous.disabled = !index;
    next.disabled = index === sheets.length - 1;
    const link = links[index];
    link.setAttribute('aria-current', 'location');
    const menu = link.parentElement;
    const { top, bottom } = menu.getBoundingClientRect();
    const rect = link.getBoundingClientRect();
    if (rect.top < top || rect.bottom > bottom) menu.scrollTop += rect.top - top - menu.clientHeight / 3;
}

previous.addEventListener('click', () => { location.hash = sheets[pageIndex - 1].id; });
next.addEventListener('click', () => { location.hash = sheets[pageIndex + 1].id; });
window.addEventListener('scroll', updatePosition, { passive: true });
window.addEventListener('resize', updatePosition);
window.addEventListener('load', updatePosition);
updatePosition();

if (!window.matchMedia('print').matches) {
    const viewer = document.createElement('dialog');
    viewer.setAttribute('aria-label', 'Увеличенный рисунок');
    const close = document.createElement('button');
    close.type = 'button';
    close.textContent = 'Закрыть ×';
    const panel = document.createElement('div');
    viewer.append(close, panel);
    document.body.append(viewer);
    viewer.addEventListener('click', () => viewer.close());

    document.querySelectorAll('.art img').forEach(image => {
        image.tabIndex = 0;
        image.setAttribute('role', 'button');
        image.setAttribute('aria-label', 'Увеличить. ' + image.alt);
        image.setAttribute('aria-haspopup', 'dialog');
        image.addEventListener('click', () => {
            const full = new Image();
            full.src = image.src;
            full.alt = image.alt;
            panel.replaceChildren(full);
            viewer.showModal();
            panel.scrollTo(0, 0);
        });
        image.addEventListener('keydown', event => {
            if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                image.click();
            }
        });
    });
}
