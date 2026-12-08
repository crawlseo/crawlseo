import { Icon, type IconProps } from "./icon";

/** IconMCP "arrow-up-right". */
export function ArrowUpRightIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <g>
        <line x1="3.5" y1="12.5" x2="12.5" y2="3.5" />
        <path d="M6 3.5 L12.5 3.5 L12.5 10" />
      </g>
    </Icon>
  );
}
