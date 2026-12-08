import { Icon, type IconProps } from "./icon";

/** IconMCP "menu". */
export function MenuIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <g>
        <line x1="2.75" y1="3.75" x2="13.25" y2="3.75" />
        <line x1="2.75" y1="8" x2="13.25" y2="8" />
        <line x1="2.75" y1="12.25" x2="13.25" y2="12.25" />
      </g>
    </Icon>
  );
}
