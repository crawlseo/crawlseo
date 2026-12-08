import { Icon, type IconProps } from "./icon";

/** IconMCP "x-circle". */
export function XCircleIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <g>
        <circle cx="8" cy="8" r="6" />
        <line x1="5.75" y1="5.75" x2="10.25" y2="10.25" />
        <line x1="10.25" y1="5.75" x2="5.75" y2="10.25" />
      </g>
    </Icon>
  );
}
