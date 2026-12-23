import { Icon } from "./icons";

// The workspace dock. Each tile is a workspace; the current one is raised, with a gold icon.
export const WORKSPACES = [
  { id: "week", icon: "week", name: "Week" },
  { id: "dispatch", icon: "dispatch", name: "Dispatch" },
  { id: "operations", icon: "operations", name: "Operations" },
  { id: "pipeline", icon: "pipeline", name: "Pipeline" },
  { id: "finances", icon: "finances", name: "Finances" },
];

// `variant` picks where it sits: "header" for desktop, "float" for the bottom of a phone. CSS shows one and hides the other.
const KEYS = { week: "G W", dispatch: "G D", operations: "G O", pipeline: "G P", finances: "G F" };

export function Dock({ current = "operations", onSelect, variant = "header", showLabels = false, shortcutsOn = false }) {
  return (
    <nav className={`dock dock--${variant} ink`} aria-label={variant === "float" ? "Workspaces (bottom bar)" : "Workspaces"}>
      {WORKSPACES.map(({ id, icon, name }) => {
        const isCurrent = id === current;
        return (
          <button type="button" key={id} className="dock__item" aria-label={name} aria-current={isCurrent ? "page" : undefined}
            data-tip={name} data-key={shortcutsOn ? KEYS[id] : undefined} onClick={() => onSelect(id)}>
            <Icon name={icon} size={variant === "header" ? 20 : 24} />
            {showLabels || variant === "header" ? <span className="dock__label">{name}</span> : null}
          </button>
        );
      })}
    </nav>
  );
}
