import { Icon, type IconProps } from "./icon";

/** IconMCP "shield-check". */
export function ShieldCheckIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <g>
        <path d="M5 2.5 L11 2.5 A2 2 0 0 1 13 4.5 L13 6.525 C13 8.02 13 9.805 8 14 C3 9.805 3 8.02 3 6.525 L3 4.5 A2 2 0 0 1 5 2.5 Z" />
        <path d="M5.5 7.75 L7.25 9.5 L10.5 6.25" />
      </g>
    </Icon>
  );
}
