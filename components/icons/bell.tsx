import { Icon, type IconProps } from "./icon";

/** IconMCP "bell". */
export function BellIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <g>
        <path d="M3.75 10.75 V6.5 A4.25 4.25 0 0 1 12.25 6.5 V10.75 L13.25 11.75 H2.75 Z" />
        <line x1="6.5" y1="13.75" x2="9.5" y2="13.75" />
      </g>
    </Icon>
  );
}
