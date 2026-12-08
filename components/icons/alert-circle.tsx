import { Icon, type IconProps } from "./icon";

/** IconMCP "alert-circle". */
export function AlertCircleIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <g>
        <circle cx="8" cy="8" r="6" />
        <line x1="8" y1="5.25" x2="8" y2="8.75" />
        <circle cx="8" cy="11.15" r="0.825" fill="currentColor" stroke="none" />
      </g>
    </Icon>
  );
}
