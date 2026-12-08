import { Icon, type IconProps } from "./icon";

/** IconMCP "bug". */
export function BugIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <g>
        <rect x="4.5" y="5.25" width="7" height="8.5" rx="3.5" />
        <path d="M5.031 4.677 A2.5 2.5 0 0 1 10.969 4.677" />
        <line x1="8" y1="8" x2="8" y2="13.75" />
        <line x1="2.25" y1="9" x2="4.5" y2="9" />
        <line x1="11.5" y1="9" x2="13.75" y2="9" />
        <line x1="2.5" y1="13" x2="4.75" y2="11.75" />
        <line x1="13.5" y1="13" x2="11.25" y2="11.75" />
      </g>
    </Icon>
  );
}
