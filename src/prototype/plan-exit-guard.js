import { useContext, useEffect, useLayoutEffect, useRef } from 'react';
import { UNSAFE_NavigationContext } from 'react-router-dom';
import { plannerDraftStore } from '../domains/planner/services/planner-draft.mjs';
import { showConfirm } from '../utils/confirm-dialog.js';
import { t } from '../utils/i18n.js';

const leaveBlockers = new Set();

/**
 * Another screen with unsaved work asks before the app leaves it, through the same history handling as the planner.
 * blocker: { title, message, confirm, cancel (i18n keys; the buttons say what leaving throws away), active({ from, to, state }), discard() }. Returns the unregister function.
 */
export function registerLeaveBlocker(blocker) {
  leaveBlockers.add(blocker);
  return () => leaveBlockers.delete(blocker);
}

export function usePlanExitGuard(location, user) {
  const { navigator } = useContext(UNSAFE_NavigationContext);
  const current = useRef(null);
  const dialog = useRef(null);
  current.current = { path: location.pathname, returnTo: location.state?.returnTo, owner: user?.uid, index: window.history.state?.idx };
  useEffect(() => { dialog.current?.abort(); }, [location.pathname, user?.uid]);
  // Install before BrowserRouter subscribes to history in its parent layout effect.
  useLayoutEffect(() => {
    let pending = false;
    let restoring = false;
    let afterRestore;
    const editingDates = () => current.current.path === '/preference/1' && current.current.returnTo === '/plan';
    const shouldBlock = () => (current.current.path === '/plan' || editingDates()) && current.current.owner && !!plannerDraftStore.read().step;
    const discard = () => {
      plannerDraftStore.clear();
      window.dispatchEvent(new CustomEvent('planner-draft-discarded'));
    };
    const planBlocker = { title: 'planLeaveTitle', message: 'planLeaveMessage', confirm: 'planLeaveDiscard', cancel: 'planLeaveKeep', active: shouldBlock, discard };
    const blockerFor = move => {
      const from = current.current.path;
      if (move.to === from) return null;
      return [planBlocker, ...leaveBlockers].find(blocker => blocker.active({ from, ...move })) || null;
    };
    const ask = async (proceed, blocker, move) => {
      if (pending) return;
      // A running generation asks to stop it instead, which keeps the inputs.
      if (blocker === planBlocker && !window.dispatchEvent(new CustomEvent('plan-exit-requested', { cancelable: true }))) return;
      pending = true;
      const controller = new AbortController();
      dialog.current = controller;
      const from = current.current.path;
      try {
        const accepted = await showConfirm({ title: t(blocker.title), message: t(blocker.message), confirmText: t(blocker.confirm), cancelText: t(blocker.cancel), signal: controller.signal });
        // Work saved while the question was open has nothing left to discard, but the user still chose to leave.
        if (accepted) {
          if (blocker.active({ from, ...move })) blocker.discard();
          proceed();
        }
      } finally { pending = false; dialog.current = null; }
    };
    const originals = {};
    for (const method of ['push', 'replace']) {
      originals[method] = navigator[method];
      navigator[method] = (...args) => {
        const target = typeof args[0] === 'string' ? new URL(args[0], window.location.href).pathname : args[0].pathname;
        const proceed = () => originals[method].apply(navigator, args);
        const editNavigation = args[1]?.returnTo === '/plan' && (current.current.path === '/plan'
          ? ['/destination', '/preference/1', '/preference/2'].includes(target) : editingDates() && target === '/plan');
        const move = { to: target, state: args[1] };
        const blocker = editNavigation ? null : blockerFor(move);
        if (!blocker) {
          if (target !== current.current.path) dialog.current?.abort();
          return proceed();
        }
        void ask(proceed, blocker, move);
      };
    }
    const onPop = event => {
      const index = window.history.state?.idx;
      if (restoring) {
        event.stopImmediatePropagation();
        if (index !== current.current.index) { window.history.go(current.current.index - index); return; }
        restoring = false;
        const pendingAsk = afterRestore;
        afterRestore = null;
        if (pendingAsk) void ask(...pendingAsk);
        return;
      }
      // A history step carries no flag of its own, so only pushes can say they keep the trip.
      const move = { to: window.location.pathname };
      const blocker = blockerFor(move);
      if (!blocker) return;
      if (!Number.isInteger(index) || !Number.isInteger(current.current.index)) return;
      // Restore the indexed entry before showing the dialog, so cancellation keeps URL and form intact.
      event.stopImmediatePropagation();
      const delta = current.current.index - index;
      restoring = true;
      afterRestore = pending ? null : [() => window.history.go(-delta), blocker, move];
      window.history.go(delta);
    };
    const beforeUnload = event => {
      if (!blockerFor({ to: null })) return;
      event.preventDefault();
      event.returnValue = '';
    };
    const pageHide = () => { if (shouldBlock()) discard(); };
    window.addEventListener('popstate', onPop, true);
    window.addEventListener('beforeunload', beforeUnload);
    window.addEventListener('pagehide', pageHide);
    return () => {
      dialog.current?.abort();
      for (const method of ['push', 'replace']) navigator[method] = originals[method];
      window.removeEventListener('popstate', onPop, true);
      window.removeEventListener('beforeunload', beforeUnload);
      window.removeEventListener('pagehide', pageHide);
    };
  }, [navigator]);
}
