import { Icon, type IconProps } from "./icon";

/** IconMCP "info". */
export function InfoIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <g>
        <circle cx="8" cy="8" r="6" />
        <line x1="8" y1="7.25" x2="8" y2="11" />
        <circle cx="8" cy="4.85" r="0.825" fill="currentColor" stroke="none" />
      </g>
    </Icon>
  );
}
