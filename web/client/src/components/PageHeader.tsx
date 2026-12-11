
import { Link, To } from "react-router-dom";

/**
 * Virral page header (§2): breadcrumbs, title, one line of description, meta chips, actions on the right.
 * crumbs: [{ to, label }] — the last crumb is the current page and is not a link.
 */
export default function PageHeader({ title, description, crumbs, meta, actions, icon }: { title?: any; description?: any; crumbs?: any; meta?: any; actions?: any; icon?: any; }) {
  return (
    <header className="vx-head">
      {crumbs?.length > 0 && (
        <nav className="vx-crumbs" aria-label="Breadcrumb">
          {crumbs.map((c: any, i: any) => (
            <span key={i}>
              {i > 0 && <i aria-hidden="true">›</i>}
              {c.to && i < crumbs.length - 1 ? <Link to={c.to}>{c.label}</Link> : <span aria-current={i === crumbs.length - 1 ? "page" : undefined}>{c.label}</span>}
            </span>
          ))}
        </nav>
      )}
      <div className="vx-head-row">
        <div className="vx-head-text">
          <h1>
            {icon && <span className="vx-head-icon" aria-hidden="true">{icon}</span>}
            {title}
          </h1>
          {description && <p>{description}</p>}
          {meta && <div className="vx-head-meta">{meta}</div>}
        </div>
        {actions && <div className="vx-head-actions">{actions}</div>}
      </div>
    </header>
  );
}
