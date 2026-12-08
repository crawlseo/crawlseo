import { Icon, type IconProps } from "./icon";

/** IconMCP "layout-dashboard". */
export function LayoutDashboardIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <g>
        <rect x="2.25" y="2.75" width="11.5" height="10.5" rx="2" />
        <line x1="7" y1="2.75" x2="7" y2="13.25" />
        <line x1="2.25" y1="9.5" x2="7" y2="9.5" />
        <line x1="7" y1="6.5" x2="13.75" y2="6.5" />
      </g>
    </Icon>
  );
}
