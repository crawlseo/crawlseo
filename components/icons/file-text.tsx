import { Icon, type IconProps } from "./icon";

/** IconMCP "file-text". */
export function FileTextIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <g>
        <path d="M5.25 2 L9 2 L12.75 5.75 L12.75 12 C12.75 13.105 11.855 14 10.75 14 L5.25 14 C4.145 14 3.25 13.105 3.25 12 L3.25 4 C3.25 2.895 4.145 2 5.25 2 Z" />
        <path d="M9 2 L9 4.75 C9 5.302 9.448 5.75 10 5.75 L12.75 5.75" />
        <line x1="5.5" y1="5.75" x2="7" y2="5.75" />
        <line x1="5.5" y1="8.5" x2="10.5" y2="8.5" />
        <line x1="5.5" y1="11" x2="10.5" y2="11" />
      </g>
    </Icon>
  );
}
