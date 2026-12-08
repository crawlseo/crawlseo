import { Icon, type IconProps } from "./icon";

/** IconMCP "chevron-right". */
export function ChevronRightIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <g>
        <path d="M5.875 3.75 L10.125 8 L5.875 12.25" />
      </g>
    </Icon>
  );
}
