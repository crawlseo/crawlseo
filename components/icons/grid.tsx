import { Icon, type IconProps } from "./icon";

/** IconMCP "grid". */
export function GridIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <g>
        <rect x="2.25" y="2.25" width="4.25" height="4.25" rx="1" />
        <rect x="9.5" y="2.25" width="4.25" height="4.25" rx="1" />
        <rect x="2.25" y="9.5" width="4.25" height="4.25" rx="1" />
        <rect x="9.5" y="9.5" width="4.25" height="4.25" rx="1" />
      </g>
    </Icon>
  );
}
