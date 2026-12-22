// Adapted from Nod src/web/components/action-card.tsx (Apache-2.0).
// Copyright 2026 n8n GmbH. See licenses/nod/LICENSE and NOTICE.
import { Fragment, type ReactNode } from 'react';
export function ActionCard({
  label,
  title,
  logo,
  settled = false,
  footer,
  children,
}: {
  label: string;
  title?: ReactNode;
  logo?: ReactNode;
  settled?: boolean;
  footer?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      className={`action-card${settled ? ' action-card-settled' : ''}`}
      aria-label={label}
      data-analytics-private
    >
      {title && (
        <>
          <header className="action-card-header">
            {logo}
            <h3 className="action-card-title">{title}</h3>
          </header>
          <div className="action-card-divider" aria-hidden="true" />
        </>
      )}
      <div className="action-card-body">{children}</div>
      {footer}
    </section>
  );
}

export function ApprovalFields({
  fields,
  body,
  bodyCut = false,
  truncatedLabel,
}: {
  fields: Array<{ label: string; value: string }>;
  body?: string;
  bodyCut?: boolean;
  truncatedLabel?: string;
}) {
  return (
    <>
      <dl className="action-card-fields">
        {fields.map((field) => (
          <Fragment key={field.label}>
            <dt>{field.label}</dt>
            <dd>{field.value}</dd>
          </Fragment>
        ))}
      </dl>
      {body && <div className="action-card-content">{body}</div>}
      {bodyCut && (
        <p className="action-card-cut">{truncatedLabel}</p>
      )}
    </>
  );
}
