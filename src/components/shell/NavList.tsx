import { useEffect, useState, type RefObject } from 'react';
import { ChevronDown } from 'lucide-react';
import { NAV_GROUPS, type NavGroup, type WorkspaceView } from './navigation';

interface NavListProps {
  activeView: WorkspaceView;
  compact?: boolean;
  /** Elemento que recibe el foco al abrir el cajón móvil. */
  activeRef?: RefObject<HTMLButtonElement | null>;
  onSelect: (view: WorkspaceView) => void;
}

function NavGroupSection({
  group,
  activeView,
  compact,
  activeRef,
  onSelect,
}: NavListProps & { group: NavGroup }) {
  const containsActive = group.items.some((item) => item.id === activeView);
  const [open, setOpen] = useState(!group.collapsible || containsActive);

  useEffect(() => {
    if (containsActive) setOpen(true);
  }, [containsActive]);

  const labelClass = 'px-2.5 text-xs font-semibold text-[var(--ink-muted)]';

  return (
    <div className={compact ? 'border-t border-[var(--border-hairline)] pt-3 first:border-t-0 first:pt-0' : ''}>
      {group.collapsible ? (
        <button
          type="button"
          aria-expanded={open}
          aria-label={compact ? group.label : undefined}
          title={compact ? group.label : undefined}
          onClick={() => setOpen((value) => !value)}
          className={`flex min-h-10 w-full cursor-pointer items-center rounded-lg hover:bg-[var(--surface-subtle)] hover:text-[var(--ink-primary)] ${labelClass} ${
            compact ? 'justify-center px-0' : 'justify-between'
          }`}
        >
          {!compact && group.label}
          <ChevronDown
            className={`size-4 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </button>
      ) : (
        !compact && <p className={`pb-1.5 ${labelClass}`}>{group.label}</p>
      )}

      {open && (
        <ul className="space-y-0.5">
          {group.items.map((item) => {
            const Icon = item.icon;
            const isActive = item.id === activeView;
            return (
              <li key={item.id}>
                <button
                  ref={isActive ? activeRef : undefined}
                  type="button"
                  aria-current={isActive ? 'page' : undefined}
                  aria-label={compact ? item.label : undefined}
                  title={compact ? item.label : undefined}
                  onClick={() => onSelect(item.id)}
                  className={`flex min-h-10 w-full cursor-pointer items-center gap-3 rounded-lg px-2.5 text-left text-sm transition-colors ${
                    isActive
                      ? 'bg-[var(--accent-soft)] font-semibold text-[var(--accent-ink)]'
                      : 'font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink-primary)]'
                  } ${compact ? 'justify-center px-0' : ''}`}
                >
                  <Icon className="size-[1.125rem] shrink-0" aria-hidden="true" />
                  {!compact && <span className="truncate">{item.label}</span>}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export default function NavList(props: NavListProps) {
  return (
    <div className={props.compact ? 'space-y-3' : 'space-y-5'}>
      {NAV_GROUPS.map((group) => (
        <NavGroupSection key={group.id} group={group} {...props} />
      ))}
    </div>
  );
}
