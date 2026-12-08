import { Icon, type IconProps } from "./icon";

/** IconMCP "database". */
export function DatabaseIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <g>
        <path d="M2.5 4 C2.5 2.9 5 2 8 2 C11 2 13.5 2.9 13.5 4 V12 C13.5 13.1 11 14 8 14 C5 14 2.5 13.1 2.5 12 Z" />
        <path d="M2.5 4 C2.5 5.1 5 6 8 6 C11 6 13.5 5.1 13.5 4" />
        <path d="M2.5 8 C2.5 9.1 5 10 8 10 C11 10 13.5 9.1 13.5 8" />
      </g>
    </Icon>
  );
}
