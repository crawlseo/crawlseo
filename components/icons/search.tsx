import { Icon, type IconProps } from "./icon";

/** IconMCP "search". */
export function SearchIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <g>
        <circle cx="7" cy="7" r="4.75" />
        <line x1="10.375" y1="10.375" x2="13.75" y2="13.75" />
      </g>
    </Icon>
  );
}
