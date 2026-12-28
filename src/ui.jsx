/** Small host-consistent controls owned by mindmap. No Harness Client package is imported here. */

import React, { useEffect, useId, useRef, useState } from 'react';
import { Icon } from './icons.jsx';

export function cx(...parts) {
  return parts.filter(Boolean).join(' ');
}

export function Button({
  children, icon, iconSize = 16, variant = 'ghost', size = 'md', active = false, disabled = false,
  title, onClick, className, type = 'button', ariaLabel, ariaPressed, buttonRef, ...rest
}) {
  return (
    <button
      ref={buttonRef}
      type={type}
      className={cx('mm-btn', `mm-btn-${variant}`, `mm-btn-${size}`, active && 'is-active', className)}
      disabled={disabled}
      title={title}
      aria-label={ariaLabel ?? (typeof title === 'string' ? title : undefined)}
      aria-pressed={ariaPressed ?? (active ? true : undefined)}
      onClick={onClick}
      {...rest}
    >
      {icon ? <Icon name={icon} size={iconSize} /> : null}
      {children != null ? <span className="mm-btn-label">{children}</span> : null}
    </button>
  );
}

export function IconButton({
  icon, label, size = 18, variant = 'ghost', active = false, disabled = false, onClick, className,
  buttonRef, ariaPressed, ...rest
}) {
  return (
    <button
      ref={buttonRef}
      type="button"
      className={cx('mm-icon-btn', `mm-icon-btn-${variant}`, active && 'is-active', className)}
      aria-label={label}
      title={label}
      disabled={disabled}
      aria-pressed={ariaPressed ?? (active ? true : undefined)}
      onClick={onClick}
      {...rest}
    >
      <Icon name={icon} size={size} />
    </button>
  );
}

export function Switch({ checked, onChange, label, describedBy, id }) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      aria-describedby={describedBy}
      className={cx('mm-switch', checked && 'is-on')}
      onClick={() => onChange(!checked)}
    >
      <span className="mm-switch-thumb" />
    </button>
  );
}

/** Local draft that commits on blur; Enter/Escape/⌘-Enter finish from the keyboard. */
export function useDraft(value) {
  const [draft, setDraft] = useState(value ?? '');
  const previous = useRef(value);
  useEffect(() => {
    if (previous.current !== value) {
      previous.current = value;
      setDraft(value ?? '');
    }
  }, [value]);
  return [draft, setDraft];
}

export function DraftField({
  value, onCommit, placeholder, label, multiline = false, rows = 3, disabled = false,
  inputRef, className, id, onKeyDown, autoFocus, maxLength, ariaDescribedBy, onDraftChange, onFocus,
}) {
  const [draft, setDraft] = useDraft(value ?? '');
  const skipBlur = useRef(false);
  const Tag = multiline ? 'textarea' : 'input';
  const commit = () => {
    if (draft !== (value ?? '')) onCommit(draft);
  };
  const finish = event => {
    if (event.key === 'Escape') {
      event.preventDefault();
      skipBlur.current = true;
      setDraft(value ?? '');
      event.currentTarget.blur();
      return;
    }
    if (event.key === 'Enter' && (!multiline || event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      event.currentTarget.blur();
      return;
    }
    if (onKeyDown) onKeyDown(event);
  };
  return (
    <Tag
      id={id}
      ref={inputRef}
      className={cx('mm-field', multiline && 'mm-field-multiline', className)}
      value={draft}
      placeholder={placeholder}
      aria-label={label}
      aria-describedby={ariaDescribedBy}
      disabled={disabled}
      rows={multiline ? rows : undefined}
      maxLength={maxLength}
      autoFocus={autoFocus}
      spellCheck
      onChange={event => {
        setDraft(event.target.value);
        if (onDraftChange) onDraftChange(event.target.value);
      }}
      onFocus={onFocus}
      onBlur={() => {
        if (skipBlur.current) {
          skipBlur.current = false;
          return;
        }
        commit();
      }}
      onKeyDown={finish}
    />
  );
}

export function Kbd({ children }) {
  return <kbd className="mm-kbd">{children}</kbd>;
}

/**
 * Modal dialog using the host's document portal. Focus is moved in, Tab stays
 * inside, Escape closes, and focus returns to the opener on unmount.
 */
export function Dialog({ open, title, description, onClose, children, footer, width = 540, Portal, className, closeLabel = 'Close' }) {
  const titleId = useId();
  const descId = useId();
  const dialogRef = useRef(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return undefined;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const node = dialogRef.current;
    const focusable = () => Array.from(node?.querySelectorAll(
      'button:not([disabled]), [href], input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
    ) ?? []).filter(el => el instanceof HTMLElement && el.getClientRects().length > 0);
    const queue = window.setTimeout(() => {
      const target = node?.querySelector('[data-autofocus]') ?? focusable()[0] ?? node;
      target?.focus?.({ preventScroll: true });
    }, 30);
    const onKeyDown = event => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        closeRef.current?.();
        return;
      }
      if (event.key !== 'Tab') return;
      const items = focusable();
      if (!items.length) {
        event.preventDefault();
        node?.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.clearTimeout(queue);
      document.removeEventListener('keydown', onKeyDown, true);
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, [open]);
  if (!open) return null;
  const content = (
    <div className="mm-dialog-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose?.(); }}>
      <div
        ref={dialogRef}
        className={cx('mm-dialog', className)}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descId : undefined}
        tabIndex={-1}
        style={{ '--mm-dialog-width': `${width}px` }}
      >
        <header className="mm-dialog-head">
          <div>
            <h2 id={titleId}>{title}</h2>
            {description ? <p id={descId}>{description}</p> : null}
          </div>
          <IconButton icon="close" label={closeLabel} onClick={onClose} />
        </header>
        <div className="mm-dialog-body">{children}</div>
        {footer ? <footer className="mm-dialog-foot">{footer}</footer> : null}
      </div>
    </div>
  );
  return Portal ? <Portal>{content}</Portal> : content;
}

export function Toast({ notice, message, onDismiss, Portal, dismissLabel = 'Dismiss' }) {
  if (!notice) return null;
  const content = (
    <div className={cx('mm-toast', notice.tone === 'error' && 'is-error')} role={notice.tone === 'error' ? 'alert' : 'status'}>
      <Icon name={notice.tone === 'error' ? 'warning' : 'info'} size={17} />
      <span>{message}</span>
      <button type="button" className="mm-toast-close" onClick={onDismiss} aria-label={dismissLabel}>
        <Icon name="close" size={14} />
      </button>
    </div>
  );
  return Portal ? <Portal>{content}</Portal> : content;
}
