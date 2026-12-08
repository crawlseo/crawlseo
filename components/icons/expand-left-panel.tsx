import { Icon, type IconProps } from "./icon";

/** IconMCP "expand-left-panel". */
export function ExpandLeftPanelIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <g>
        <rect x="2.25" y="2.75" width="11.5" height="10.5" rx="2" />
        <line x1="6" y1="2.75" x2="6" y2="13.25" />
        <path d="M8.5 5.5 L11.5 8 L8.5 10.5" />
      </g>
    </Icon>
  );
}
