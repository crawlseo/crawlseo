import { Icon, type IconProps } from "./icon";

/** IconMCP "collapse-left-panel". */
export function CollapseLeftPanelIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <g>
        <rect x="2.25" y="2.75" width="11.5" height="10.5" rx="2" />
        <line x1="6" y1="2.75" x2="6" y2="13.25" />
        <path d="M10.75 5.75 L8.5 8 L10.75 10.25" />
      </g>
    </Icon>
  );
}
