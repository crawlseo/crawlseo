import { Icon, type IconProps } from "./icon";

/** IconMCP "chevrons-up-down". */
export function ChevronsUpDownIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <g>
        <path d="M4.75 6 L8 2.75 L11.25 6" />
        <path d="M4.75 10 L8 13.25 L11.25 10" />
      </g>
    </Icon>
  );
}
