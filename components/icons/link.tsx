import { Icon, type IconProps } from "./icon";

/** IconMCP "link". */
export function LinkIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <g transform="rotate(-45 8 8)">
        <path d="M7 5.75 H4.75 A2.25 2.25 0 0 0 4.75 10.25 H7" />
        <path d="M9 5.75 H11.25 A2.25 2.25 0 0 1 11.25 10.25 H9" />
        <line x1="5.75" y1="8" x2="10.25" y2="8" />
      </g>
    </Icon>
  );
}
