import { Icon, type IconProps } from "./icon";

/** IconMCP "refresh". */
export function RefreshIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <g>
        <path d="M13.75 8 A5.75 5.75 0 1 1 8 2.25 C9.6 2.25 11.1 2.9 12.25 4 L13.75 5.5" />
        <path d="M13.75 2.25 L13.75 5.5 L10.5 5.5" />
      </g>
    </Icon>
  );
}
