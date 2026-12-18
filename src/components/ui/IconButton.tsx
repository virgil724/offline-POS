import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Link, type LinkProps } from 'react-router-dom';

interface IconButtonBaseProps {
  /** Required accessible name announced by screen readers (mapped to aria-label). */
  label: string;
  /** Decorative icon element rendered inside an aria-hidden wrapper. */
  icon: ReactNode;
  /** Optional visible text (e.g., responsive label hidden on narrow viewports). */
  children?: ReactNode;
  className?: string;
}

type IconButtonAsButtonProps = IconButtonBaseProps &
  Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label' | 'children'> & {
    to?: undefined;
  };

type IconButtonAsLinkProps = IconButtonBaseProps &
  Omit<LinkProps, 'aria-label' | 'children'> & {
    to: LinkProps['to'];
  };

export type IconButtonProps = IconButtonAsButtonProps | IconButtonAsLinkProps;

export function IconButton(props: IconButtonProps) {
  if ('to' in props && props.to !== undefined) {
    const { label, icon, children, title, ...linkProps } = props;
    return (
      <Link aria-label={label} title={title ?? label} {...linkProps}>
        <span aria-hidden="true" className="inline-flex items-center justify-center">
          {icon}
        </span>
        {children}
      </Link>
    );
  }

  const { label, icon, children, type = 'button', title, ...buttonProps } = props;
  return (
    <button type={type} aria-label={label} title={title ?? label} {...buttonProps}>
      <span aria-hidden="true" className="inline-flex items-center justify-center">
        {icon}
      </span>
      {children}
    </button>
  );
}
