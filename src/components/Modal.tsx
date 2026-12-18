import { useEffect, useId, useRef } from 'react';
import type { KeyboardEvent, ReactNode, RefObject, SyntheticEvent } from 'react';
import { X } from 'lucide-react';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: ReactNode;
  role?: 'dialog' | 'alertdialog';
  ariaDescribedBy?: string;
  closeLabel?: string;
  showCloseButton?: boolean;
  closeDisabled?: boolean;
  initialFocusRef?: RefObject<HTMLElement | null>;
  maxWidthClassName?: string;
  variant?: 'default' | 'dark';
  contentClassName?: string;
  headerActions?: ReactNode;
  testId?: string;
  children: ReactNode;
}

export function Modal({
  isOpen,
  onClose,
  title,
  role = 'dialog',
  ariaDescribedBy,
  closeLabel = '關閉',
  showCloseButton = true,
  closeDisabled = false,
  initialFocusRef,
  maxWidthClassName = 'max-w-md',
  variant = 'default',
  contentClassName = '',
  headerActions,
  testId,
  children,
}: ModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const titleId = useId();

  useEffect(() => {
    if (!isOpen) return;

    const dialog = dialogRef.current;
    if (!dialog || !dialog.isConnected) return;

    previousFocusRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    if (!dialog.open) {
      dialog.showModal();
    }

    if (initialFocusRef?.current) {
      initialFocusRef.current.focus();
    }

    return () => {
      if (dialog.open) {
        dialog.close();
      }

      const target = previousFocusRef.current;
      previousFocusRef.current = null;

      if (target && target.isConnected && typeof target.focus === 'function') {
        target.focus();
        return;
      }

      const mainEl = document.querySelector('main');
      if (mainEl instanceof HTMLElement) {
        if (!mainEl.hasAttribute('tabindex')) {
          mainEl.setAttribute('tabindex', '-1');
        }
        mainEl.focus();
      }
    };
  }, [isOpen, initialFocusRef]);

  if (!isOpen) {
    return null;
  }

  const handleCancel = (e: SyntheticEvent<HTMLDialogElement>) => {
    e.preventDefault();
    if (!closeDisabled) {
      onClose();
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLDialogElement>) => {
    if (e.key !== 'Tab') return;
    const dialog = dialogRef.current;
    if (!dialog) return;

    const focusables = Array.from(
      dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
    ).filter((el) => el.offsetParent !== null);

    if (focusables.length === 0) {
      e.preventDefault();
      return;
    }

    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement;

    if (e.shiftKey) {
      if (active === first || !dialog.contains(active)) {
        e.preventDefault();
        last.focus();
      }
    } else if (active === last || !dialog.contains(active)) {
      e.preventDefault();
      first.focus();
    }
  };

  const isDark = variant === 'dark';

  return (
    <dialog
      ref={dialogRef}
      data-testid={testId}
      role={role === 'alertdialog' ? 'alertdialog' : undefined}
      aria-labelledby={titleId}
      aria-describedby={ariaDescribedBy}
      onCancel={handleCancel}
      onKeyDown={handleKeyDown}
      className={`${
        isDark
          ? 'pos-modal-dark pt-[max(env(safe-area-inset-top),24px)]'
          : 'pos-modal'
      } m-auto w-[calc(100%-2rem)] ${maxWidthClassName} bg-transparent border-0 p-0 overflow-visible`}
    >
      <div
        className={
          isDark
            ? `relative w-full p-4 ${contentClassName}`
            : `w-full p-6 bg-white rounded-lg shadow-xl dark:bg-gray-800 ${contentClassName}`
        }
      >
        <div className="flex items-center justify-between mb-4">
          <h2
            id={titleId}
            className={
              isDark
                ? 'flex items-center gap-2 text-lg font-medium text-white'
                : 'text-xl font-bold text-gray-900 dark:text-white'
            }
          >
            {title}
          </h2>
          {(headerActions || showCloseButton) && (
            <div className="flex items-center gap-2">
              {headerActions}
              {showCloseButton && (
                <button
                  type="button"
                  onClick={onClose}
                  disabled={closeDisabled}
                  aria-label={closeLabel}
                  className={
                    isDark
                      ? 'p-2 text-white rounded-full hover:bg-white/20 transition-colors disabled:opacity-50 disabled:cursor-not-allowed'
                      : 'p-1 text-gray-500 hover:text-gray-700 disabled:opacity-50 disabled:cursor-not-allowed dark:text-gray-400 dark:hover:text-gray-200'
                  }
                >
                  <X className="w-6 h-6" aria-hidden="true" />
                </button>
              )}
            </div>
          )}
        </div>

        {children}
      </div>
    </dialog>
  );
}
