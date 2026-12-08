import { Icon, type IconProps } from "./icon";

/** IconMCP "loader-circle". */
export function LoaderCircleIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <g>
        <path d="M14 8 A6 6 0 1 1 8 2" />
      </g>
    </Icon>
  );
}
