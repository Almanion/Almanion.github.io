// Chromium may omit the first click after a pinch. Dispatch one tap only
// for the same finger on a control, never for a drag or a multi-touch gesture.
export function bindZoomButtons(bar) {
    let tap;
    bar.addEventListener('touchstart', event => {
        tap = event.touches.length === 1 && event.target.closest('button') ? event.touches[0] : null;
    }, {passive:true});
    bar.addEventListener('touchcancel', () => { tap = null; }, {passive:true});
    bar.addEventListener('touchend', event => {
        const start = tap;
        tap = null;
        const point = event.changedTouches[0];
        const button = event.target.closest('button');
        if (!button || !start || !event.cancelable || event.touches.length || start.identifier !== point.identifier ||
            Math.hypot(start.clientX-point.clientX, start.clientY-point.clientY) > 9) return;
        event.preventDefault();
        button.click();
    }, {passive:false});
}

// Preserve native scrolling. A drag, a second contact or a cancelled press
// must never turn into a delayed selection.
export function onHold(button, open) {
    let press, timer, suppress = false;
    function cancel() {
        clearTimeout(timer);
        press = null;
    }
    function show() {
        cancel();
        if (!button.isConnected || button.disabled) return;
        suppress = true;
        open();
    }
    button.addEventListener('pointerdown', e => {
        suppress = false;
        if (!e.isPrimary || e.button !== 0) return cancel();
        press = e;
        timer = setTimeout(show, 460);
    });
    button.addEventListener('pointermove', e => {
        if (press && Math.hypot(e.clientX-press.clientX, e.clientY-press.clientY) > 9) cancel();
    });
    // On touch, the follow-up click may be retargeted to the newly opened
    // modal (even its backdrop). Cancel that click at the original contact.
    button.addEventListener('touchend', e => {
        if (suppress && e.cancelable) e.preventDefault();
    }, {passive:false});
    for (const name of ['pointerup','pointerleave','pointercancel','lostpointercapture','blur']) {
        button.addEventListener(name, cancel);
    }
    button.addEventListener('click', e => {
        if (suppress && e.detail) {
            e.preventDefault();
            e.stopImmediatePropagation();
        }
        suppress = false;
    }, true);
    button.addEventListener('contextmenu', e => {
        e.preventDefault();
        if (!suppress) show();
    });
    button.addEventListener('keydown', e => {
        if (e.key === 'Enter' && e.shiftKey) {
            e.preventDefault();
            e.stopPropagation();
            show();
        }
    });
    button.setAttribute('aria-keyshortcuts','Shift+Enter');
}
