import { Icon, type IconProps } from "./icon";

/** IconMCP "terminal". */
export function TerminalIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <g>
        <rect x="1.75" y="2.75" width="12.5" height="10.5" rx="2" />
        <path d="M4.5 6 L6.5 8 L4.5 10" />
        <line x1="8" y1="10" x2="11" y2="10" />
      </g>
    </Icon>
  );
}
