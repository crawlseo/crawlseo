import { Icon, type IconProps } from "./icon";

/** IconMCP "key". */
export function KeyIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <g>
        <circle cx="5" cy="11" r="3" />
        <line x1="7.12" y1="8.88" x2="13.5" y2="2.5" />
        <line x1="11.5" y1="4.5" x2="13.25" y2="6.25" />
        <line x1="9.25" y1="6.75" x2="10.75" y2="8.25" />
      </g>
    </Icon>
  );
}
