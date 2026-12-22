import { Menu } from 'lucide-react';
import { MOBILE_TABS, type WorkspaceView } from './navigation';

interface MobileTabBarProps {
  activeView: WorkspaceView;
  menuOpen: boolean;
  onSelect: (view: WorkspaceView) => void;
  onOpenMenu: () => void;
}

export default function MobileTabBar({ activeView, menuOpen, onSelect, onOpenMenu }: MobileTabBarProps) {
  const tabClass = (active: boolean) =>
    `flex min-h-14 w-full cursor-pointer flex-col items-center justify-center gap-1 text-xs ${
      active ? 'font-semibold text-[var(--accent-ink)]' : 'font-medium text-[var(--ink-muted)]'
    }`;
  const iconClass = (active: boolean) =>
    `flex h-7 w-12 items-center justify-center rounded-full ${active ? 'bg-[var(--accent-soft-strong)]' : ''}`;
  const inTabs = MOBILE_TABS.some((tab) => tab.id === activeView);

  return (
    <nav
      aria-label="Accesos principales"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-[var(--border-hairline)] bg-[var(--surface-panel)] pb-[env(safe-area-inset-bottom)] lg:hidden print:hidden"
    >
      <ul className="grid grid-cols-5 px-1 py-1">
        {MOBILE_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = tab.id === activeView;
          return (
            <li key={tab.id}>
              <button
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => onSelect(tab.id)}
                className={tabClass(active)}
              >
                <span className={iconClass(active)}>
                  <Icon className="size-5" aria-hidden="true" />
                </span>
                {tab.label}
              </button>
            </li>
          );
        })}
        <li>
          <button
            type="button"
            aria-haspopup="dialog"
            aria-expanded={menuOpen}
            onClick={onOpenMenu}
            className={tabClass(!inTabs)}
          >
            <span className={iconClass(!inTabs)}>
              <Menu className="size-5" aria-hidden="true" />
            </span>
            Más
          </button>
        </li>
      </ul>
    </nav>
  );
}
