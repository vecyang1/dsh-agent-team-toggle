/**
 * dsh-agent-team-toggle — browser half (web).
 *
 * The native agent-team feature only exposes its on/off switch inside the model
 * menu (「智能体团队协作 → 开启/关闭」). This plugin puts the same switch on the
 * composer, next to the other session-scoped pills, so the state is visible at a
 * glance and one click away.
 *
 * Contract — every piece below mirrors the native `dsh-client-ui-agent-team`
 * plugin, so the two surfaces can never disagree:
 *   - read  : `useProjection('agentTeam')` is an object once teamwork is enabled
 *             for the session, `undefined` otherwise.
 *   - write : `remote.agentTeams.setEnabled(sessionId, enabled)` is the same
 *             remote call the native menu and its confirmation dialog make.
 *   - guard : switching OFF while the session has a logged model selection
 *             (`useProjection('modelSelection').lastUsed !== null`) throws away
 *             cached KV caches, so it asks for confirmation — the same rule the
 *             native menu applies.
 *   - scope : hidden for subagent sessions, where teamwork is not offered.
 *
 * Failure feedback: the native menu reports through
 * `ModelMenuControls.reportFailure`, which exists only inside the model menu, so
 * a standalone surface owns its own feedback — a toast (`role="status"`,
 * auto-dismissing) and a dialog (`role="dialog"`, Escape + tab trap).
 *
 * Styling: the page CSP allows `unsafe-inline` styles, so this package carries
 * one `<style>` block and uses design-system tokens only — never a raw colour —
 * so light/dark and future theme changes come for free.
 */

const NS = 'agent-team-toggle';
const COMPOSER_SLOT = 'conversation.input.left';
const OVERLAY_SLOT = 'shell.overlay';
/** After `dsh-peak-hours` (20) so the two session pills keep a stable order. */
const COMPOSER_ORDER = 30;
const OVERLAY_ORDER = 30;
const TOAST_TIMEOUT_MS = 8000;

const zh = {
  'pill.label': '团队协作',
  'pill.on': '开',
  'pill.off': '关',
  'pill.ariaOn': '团队协作已开启，点击关闭',
  'pill.ariaOff': '团队协作已关闭，点击开启',
  'mode.failed': '团队协作切换失败：{message}',
  'disable.title': '关闭智能体团队协作？',
  'disable.description': '关闭后将立即结束本次会话中由智能体团队发起的全部协作活动。已开启中的活动可能因此中断，未完成的协作任务需要在普通会话中重新发起。',
  'disable.warning': '如果本次会话已经选择过模型，关闭团队协作后，再次开启时模型缓存会被清理，原有的缓存复用也将失效。',
  'disable.cancel': '取消',
  'disable.confirm': '确认关闭',
  'disable.close': '关闭对话框',
  'toast.close': '关闭提示',
};

const en = {
  'pill.label': 'Team',
  'pill.on': 'On',
  'pill.off': 'Off',
  'pill.ariaOn': 'Agent teamwork is on. Click to turn it off.',
  'pill.ariaOff': 'Agent teamwork is off. Click to turn it on.',
  'mode.failed': 'Could not switch agent teamwork: {message}',
  'disable.title': 'Turn off agent teamwork?',
  'disable.description': 'Turning it off immediately ends every collaboration this session started through the agent team. Running activities may be interrupted, and unfinished collaborative tasks have to be started again in a normal session.',
  'disable.warning': 'If this session has already chosen a model, turning teamwork off clears the model caches, so the reuse of those cached tokens is lost when teamwork is turned on again.',
  'disable.cancel': 'Cancel',
  'disable.confirm': 'Turn off',
  'disable.close': 'Close dialog',
  'toast.close': 'Dismiss',
};

const CSS = `
.att-pill {
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 28px;
  min-width: 0;
  padding: 0 8px;
  border: 0;
  border-radius: var(--dsw-radius-sm);
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font-family: inherit;
  font-size: 13px;
  font-weight: 500;
  line-height: 20px;
  white-space: nowrap;
  cursor: pointer;
}
.att-pill[data-state='on'] {
  color: var(--dsw-alias-label-primary);
}
.att-dot {
  flex: none;
  width: 6px;
  height: 6px;
  border-radius: 999px;
  background: var(--dsw-alias-border-l3);
}
.att-pill[data-state='on'] .att-dot {
  background: var(--dsw-alias-state-success-primary);
}
.att-label {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}
.att-state {
  color: var(--dsw-alias-label-tertiary);
  font-weight: 400;
}
.att-pill[data-state='on'] .att-state {
  color: var(--dsw-alias-label-secondary);
}
.att-pill:disabled {
  opacity: 0.5;
  cursor: default;
}
.att-pill:focus-visible {
  outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color);
  outline-offset: 2px;
}
.att-backdrop {
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: var(--dsw-alias-bg-mask-1);
  backdrop-filter: var(--dsw-mask-blur);
}
.att-dialog {
  box-sizing: border-box;
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 20px;
  width: min(440px, 100%);
  max-height: 100%;
  padding: 22px 24px 20px;
  overflow: auto;
  border-radius: var(--dsw-radius-panel);
  background: var(--dsw-alias-bg-layer-2);
  box-shadow: var(--dsw-elevation-prominent);
  color: var(--dsw-alias-label-primary);
}
.att-dialog:focus {
  outline: none;
}
.att-head {
  display: flex;
  align-items: flex-start;
  gap: 8px;
}
.att-title {
  flex: 1;
  min-width: 0;
  margin: 0;
  font-size: 16px;
  font-weight: 500;
  line-height: 24px;
}
.att-icon {
  flex: none;
  margin-top: 3px;
  color: var(--dsw-alias-state-warn-primary);
}
.att-close {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  margin: -4px -6px 0 0;
  padding: 0;
  border: 0;
  border-radius: var(--dsw-radius-sm);
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
}
.att-close:disabled {
  opacity: 0.4;
  cursor: default;
}
.att-close:focus-visible {
  outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color);
  outline-offset: -2px;
}
.att-copy {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
  margin: 0;
  color: var(--dsw-alias-label-secondary);
  font-size: 14px;
  line-height: 22px;
  overflow-wrap: anywhere;
}
.att-copy p {
  margin: 0;
}
.att-error {
  margin: 0;
  color: var(--dsw-alias-state-error-primary);
  font-size: 13px;
  line-height: 20px;
  overflow-wrap: anywhere;
}
.att-footer {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
}
.att-button {
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 36px;
  padding: 0 14px;
  border: 0;
  border-radius: var(--dsw-radius-md);
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font-family: inherit;
  font-size: 14px;
  line-height: 22px;
  cursor: pointer;
}
.att-button:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}
.att-button:focus-visible {
  outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color);
  outline-offset: 2px;
}
.att-button[data-variant='primary'] {
  background: var(--dsw-alias-button-primary-fill);
  color: var(--dsw-alias-label-primary-foreground);
}
.att-button[data-variant='outline'] {
  box-shadow: inset 0 0 0 var(--dsh-hairline-width) var(--dsh-button-outline-color);
}
.att-toast {
  position: fixed;
  left: 50%;
  bottom: 28px;
  z-index: 1000;
  box-sizing: border-box;
  display: flex;
  align-items: flex-start;
  gap: 8px;
  width: max-content;
  max-width: min(480px, calc(100vw - 32px));
  padding: 10px 12px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-layer-2);
  box-shadow: var(--dsw-elevation-panel);
  color: var(--dsw-alias-label-primary);
  font-size: 13px;
  line-height: 20px;
  transform: translateX(-50%);
}
.att-toastText {
  min-width: 0;
  overflow-wrap: anywhere;
}
.att-toastClose {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  margin: -2px -4px 0 0;
  padding: 0;
  border: 0;
  border-radius: var(--dsw-radius-sm);
  background: transparent;
  color: var(--dsw-alias-label-tertiary);
  cursor: pointer;
}
.att-toastClose:focus-visible {
  outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color);
  outline-offset: -2px;
}
@media (hover: hover) {
  .att-pill:hover:not(:disabled),
  .att-close:hover:not(:disabled),
  .att-button[data-variant='outline']:hover:not(:disabled),
  .att-toastClose:hover {
    background: var(--dsw-alias-interactive-bg-hover);
  }
  .att-button[data-variant='primary']:hover:not(:disabled) {
    background: var(--dsw-alias-button-primary-hover);
  }
}
@media (prefers-reduced-motion: no-preference) {
  .att-dot {
    transition: background-color var(--ds-transition-duration) ease;
  }
  .att-pill[data-pending='true'] .att-dot {
    animation: att-pulse 1s ease-in-out infinite;
  }
}
@keyframes att-pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.35; }
}
`;

const ICON_WARNING = {
  viewBox: '0 0 16 16',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1,
  'aria-hidden': 'true',
};

const ICON_CLOSE = {
  viewBox: '0 0 1024 1024',
  fill: 'currentColor',
  'aria-hidden': 'true',
  path: 'M254 780q-8-8-8-19t8-19l189-189-189-189q-8-8-8-19t8-19l19-19q8-8 19-8t19 8l189 189 189-189q8-8 19-8t19 8l19 19q8 8 8 19t-8 19L446 534l189 189q8 8 8 19t-8 19l-19 19q-8 8-19 8t-19-8L389 591 200 780q-8 8-19 8t-19-8l-19-19z',
};

const ICON_WARNING_PATHS = [
  'M8 14.5C11.5899 14.5 14.5 11.5899 14.5 8C14.5 4.41015 11.5899 1.5 8 1.5C4.41015 1.5 1.5 4.41015 1.5 8C1.5 11.5899 4.41015 14.5 8 14.5Z',
  'M8 4.29199V9.79199',
  'M8 10.708V11.708',
];

/** Minimal external store: one immutable value, stable subscribe/getSnapshot. */
function createStore(initial) {
  let value = initial;
  const listeners = new Set();
  return {
    getSnapshot() {
      return value;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    set(next) {
      if (next === value) return;
      value = next;
      for (const listener of [...listeners]) listener();
    },
  };
}

/** Best-effort, never-throwing message for anything a remote call can reject with. */
function messageOf(error) {
  if (error === undefined || error === null) return 'error';
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  if (typeof error === 'object' && typeof error.message === 'string') return error.message;
  try {
    return String(error);
  } catch {
    return 'error';
  }
}

/** `{name}` interpolation for the locale values above. */
function translate(dict, key, params) {
  const template = Object.prototype.hasOwnProperty.call(dict, key) ? dict[key] : key;
  if (params === undefined) return template;
  return template.replace(/\{(\w+)\}/g, (match, name) =>
    Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : match);
}

const LOCALE = { zh, en };

function createPlugin(require) {
  const React = require('react');
  const h = React.createElement;
  const { useCallback, useEffect, useRef, useState, useSyncExternalStore } = React;

  /** The mounted pill; the dialog returns focus here when it closes. */
  const pillFocus = { current: null };

  function resolveT(props) {
    if (typeof props.t === 'function') return props.t;
    // Fallback keeps the UI readable instead of printing raw keys.
    return (key, params) => translate(zh, key, params);
  }

  function CloseIcon() {
    return h('svg', { width: 14, height: 14, viewBox: ICON_CLOSE.viewBox, fill: ICON_CLOSE.fill, 'aria-hidden': 'true' },
      h('path', { d: ICON_CLOSE.path }));
  }

  function Toast(props) {
    const { notice, t, onClose } = props;
    if (notice === null) return null;
    return h('div', { className: 'att-toast', role: 'status' },
      h('span', { className: 'att-toastText' }, notice.message),
      h('button', { type: 'button', className: 'att-toastClose', 'aria-label': t('toast.close'), title: t('toast.close'), onClick: onClose },
        h(CloseIcon)));
  }

  function DisableDialog(props) {
    const { request, t, selectTeamMode, cancelDialog } = props;
    const [state, setState] = useState({ kind: 'ready' });
    const saving = state.kind === 'saving';
    const savingRef = useRef(saving);
    savingRef.current = saving;
    const cardRef = useRef(null);

    useEffect(() => {
      const card = cardRef.current;
      if (card === null) return undefined;
      const onKeyDown = (event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          if (!savingRef.current) cancelDialog();
          return;
        }
        if (event.key !== 'Tab') return;
        const nodes = card.querySelectorAll(
          "button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex='-1'])",
        );
        if (nodes.length === 0) {
          event.preventDefault();
          return;
        }
        const first = nodes[0];
        const last = nodes[nodes.length - 1];
        const active = document.activeElement;
        if (event.shiftKey && (active === first || !card.contains(active))) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && (active === last || !card.contains(active))) {
          event.preventDefault();
          first.focus();
        }
      };
      document.addEventListener('keydown', onKeyDown, true);
      return () => {
        document.removeEventListener('keydown', onKeyDown, true);
      };
    }, [cancelDialog]);

    const confirm = useCallback(() => {
      setState({ kind: 'saving' });
      void selectTeamMode(request.sessionId, false).then((failure) => {
        if (failure === null) {
          cancelDialog();
          return;
        }
        setState({ kind: 'failed', message: t('mode.failed', { message: failure }) });
      }, (error) => {
        setState({ kind: 'failed', message: t('mode.failed', { message: messageOf(error) }) });
      });
    }, [cancelDialog, request.sessionId, selectTeamMode, t]);

    return h('div', {
      className: 'att-backdrop',
      onClick: (event) => {
        if (event.target === event.currentTarget && !savingRef.current) cancelDialog();
      },
    }, h('div', {
      className: 'att-dialog',
      role: 'dialog',
      'aria-modal': 'true',
      'aria-label': t('disable.title'),
      tabIndex: -1,
      ref: cardRef,
    },
    h('div', { className: 'att-head' },
      h('svg', { className: 'att-icon', width: 18, height: 18, viewBox: ICON_WARNING.viewBox, fill: ICON_WARNING.fill, stroke: ICON_WARNING.stroke, strokeWidth: ICON_WARNING.strokeWidth, 'aria-hidden': 'true' },
        ...ICON_WARNING_PATHS.map((d, index) => h('path', { key: index, d }))),
      h('h2', { className: 'att-title' }, t('disable.title')),
      h('button', { type: 'button', className: 'att-close', 'aria-label': t('disable.close'), title: t('disable.close'), disabled: saving, onClick: cancelDialog },
        h(CloseIcon))),
    h('div', { className: 'att-copy' },
      h('p', null, t('disable.description')),
      h('p', null, t('disable.warning'))),
    state.kind === 'failed' ? h('p', { className: 'att-error', role: 'alert' }, state.message) : null,
    h('div', { className: 'att-footer' },
      h('button', { type: 'button', className: 'att-button', 'data-variant': 'outline', autoFocus: true, disabled: saving, onClick: cancelDialog },
        t('disable.cancel')),
      h('button', { type: 'button', className: 'att-button', 'data-variant': 'primary', disabled: saving, onClick: confirm },
        t('disable.confirm')))));
  }

  function TeamOverlay(props) {
    const t = resolveT(props);
    const { dialog, toast, closeToast } = props;
    const request = useSyncExternalStore(dialog.subscribe, dialog.getSnapshot);
    const notice = useSyncExternalStore(toast.subscribe, toast.getSnapshot);

    useEffect(() => {
      if (notice === null) return undefined;
      const timer = setTimeout(closeToast, TOAST_TIMEOUT_MS);
      return () => {
        clearTimeout(timer);
      };
    }, [notice, closeToast]);

    return h(React.Fragment, null,
      h('style', { key: 'style' }, CSS),
      h(Toast, { key: 'toast', notice, t, onClose: closeToast }),
      request === null ? null : h(DisableDialog, {
        key: request.sessionId,
        request,
        t,
        selectTeamMode: props.selectTeamMode,
        cancelDialog: props.cancelDialog,
      }));
  }

  function TeamModePill(props) {
    const t = resolveT(props);
    const { sessionId, useProjection, useSession, useSessions } = props;
    const enabled = useProjection('agentTeam') !== undefined;
    const selection = useProjection('modelSelection');
    const inRootSession = useSessions((state) => state.byId[sessionId]?.origin !== 'subagent');
    const inDirectSession = useSession((snapshot) => snapshot.subagent === null);
    const [pending, setPending] = useState(false);

    const needsConfirmation = enabled && selection !== undefined && selection.lastUsed !== null;

    const toggle = async (next) => {
      if (pending) return;
      setPending(true);
      try {
        const failure = await props.selectTeamMode(sessionId, next);
        if (failure !== null) props.notify(t('mode.failed', { message: failure }));
      } finally {
        setPending(false);
      }
    };

    const onClick = () => {
      if (pending) return;
      if (!enabled) {
        void toggle(true);
        return;
      }
      if (needsConfirmation) {
        props.requestDisable(sessionId);
        return;
      }
      void toggle(false);
    };

    const label = enabled ? t('pill.ariaOn') : t('pill.ariaOff');

    return h(React.Fragment, null,
      h('style', { key: 'style' }, CSS),
      h('button', {
        key: 'pill',
        type: 'button',
        className: 'att-pill',
        'data-testid': 'agent-team-toggle',
        'data-state': enabled ? 'on' : 'off',
        'data-pending': pending ? 'true' : 'false',
        role: 'switch',
        'aria-checked': enabled,
        'aria-busy': pending ? 'true' : 'false',
        'aria-label': label,
        title: label,
        disabled: pending || !inRootSession || !inDirectSession,
        ref: pillFocus,
        onClick,
      },
      h('span', { key: 'dot', className: 'att-dot', 'aria-hidden': 'true' }),
      h('span', { key: 'label', className: 'att-label' }, t('pill.label')),
      h('span', { key: 'state', className: 'att-state' }, enabled ? t('pill.on') : t('pill.off'))));
  }

  return {
    inject: ['slots', 'locale'],
    apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, LOCALE), 'agent-team-toggle: dictionaries');

      // The native agent-team bundle registers its surfaces the same way: both
      // `remote` (the namespace plugin) and `remote.agentTeams` must be ready.
      ctx.inject(['remote', 'remote.agentTeams'], (scope) => {
        const agentTeams = scope.remote.agentTeams;
        const dialog = createStore(null);
        const toast = createStore(null);

        const cancelDialog = () => {
          dialog.set(null);
          pillFocus.current?.focus?.();
        };

        const closeToast = () => {
          toast.set(null);
        };

        const notify = (message) => {
          toast.set({ message });
        };

        /**
         * Resolves to `null` on success, or to a human-readable failure message.
         * The remote call returns `{ ok, error }`; a throw is a failure too.
         */
        const selectTeamMode = async (sessionId, enabled) => {
          if (agentTeams === undefined) return 'agent team remote is unavailable';
          try {
            const response = await agentTeams.setEnabled(sessionId, enabled);
            if (response !== undefined && response !== null && response.ok === false) return messageOf(response.error);
            return null;
          } catch (error) {
            return messageOf(error);
          }
        };

        // `slots.inject` waits until the parent's slot is declared and re-runs
        // when the declaration epoch changes. It registers its own effect on the
        // slots service's context, so tie the returned disposers to THIS scope
        // (same shape as dsh-peak-hours) or they outlive the plugin on disable.
        scope.effect(() => {
          const disposeComposer = scope.slots.inject(COMPOSER_SLOT, () => scope.slots.register({
            name: COMPOSER_SLOT,
            id: 'agent-team-toggle',
            order: COMPOSER_ORDER,
            locale: NS,
            inject: (sessionId) => ({
              sessionId,
              selectTeamMode,
              requestDisable: (target) => {
                dialog.set({ sessionId: target });
              },
              notify,
            }),
          }, TeamModePill));

          const disposeOverlay = scope.slots.inject(OVERLAY_SLOT, () => scope.slots.register({
            name: OVERLAY_SLOT,
            id: 'agent-team-toggle',
            order: OVERLAY_ORDER,
            locale: NS,
            inject: () => ({
              dialog,
              toast,
              selectTeamMode,
              cancelDialog,
              closeToast,
            }),
          }, TeamOverlay));

          return () => {
            disposeComposer();
            disposeOverlay();
          };
        }, 'agent-team-toggle: slots');
      });
    },
  };
}

window.__ModuleLoader__.load({
  id: '@local/dsh-agent-team-toggle',
  factory(require) {
    return createPlugin(require);
  },
});
