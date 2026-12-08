import { Icon, type IconProps } from "./icon";

/** IconMCP "log-out". */
export function LogOutIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <g>
        <path d="M6.25 2.25 L4.75 2.25 C3.922 2.25 3.25 2.922 3.25 3.75 L3.25 12.25 C3.25 13.078 3.922 13.75 4.75 13.75 L6.25 13.75" />
        <line x1="6.75" y1="8" x2="13.5" y2="8" />
        <path d="M10.5 5 L13.5 8 L10.5 11" />
      </g>
    </Icon>
  );
}
