import { Icon, type IconProps } from "./icon";

/** IconMCP "chevron-down". */
export function ChevronDownIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <g transform="rotate(90 8 8)">
        <path d="M5.875 3.75 L10.125 8 L5.875 12.25" />
      </g>
    </Icon>
  );
}
