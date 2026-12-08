import { Icon, type IconProps } from "./icon";

/** IconMCP "check". */
export function CheckIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <g>
        <path d="M2.75 8.5 L6.25 12 L13.25 4.5" />
      </g>
    </Icon>
  );
}
