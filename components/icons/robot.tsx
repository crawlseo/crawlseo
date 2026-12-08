import { Icon, type IconProps } from "./icon";

/** IconMCP "robot". */
export function RobotIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <g>
        <rect x="2.5" y="5.5" width="11" height="8.25" rx="2" />
        <line x1="8" y1="5.5" x2="8" y2="3.25" />
        <circle cx="8" cy="2.5" r="0.825" fill="currentColor" stroke="none" />
        <circle cx="5.75" cy="9.5" r="0.825" fill="currentColor" stroke="none" />
        <circle cx="10.25" cy="9.5" r="0.825" fill="currentColor" stroke="none" />
      </g>
    </Icon>
  );
}
