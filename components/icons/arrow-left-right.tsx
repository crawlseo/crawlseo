import { Icon, type IconProps } from "./icon";

/** IconMCP "arrow-left-right". */
export function ArrowLeftRightIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <g>
        <line x1="2.5" y1="8" x2="13.5" y2="8" />
        <path d="M5.75 4.75 L2.5 8 L5.75 11.25" />
        <path d="M10.25 4.75 L13.5 8 L10.25 11.25" />
      </g>
    </Icon>
  );
}
