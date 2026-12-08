import { Icon, type IconProps } from "./icon";

/** IconMCP "alert". */
export function AlertIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <g>
        <path d="M9.311 4.36 L13.012 11.022 C13.567 12.021 12.844 13.25 11.701 13.25 L4.299 13.25 C3.156 13.25 2.433 12.021 2.988 11.022 L6.689 4.36 C7.26 3.332 8.74 3.332 9.311 4.36 Z" />
        <line x1="8" y1="6.25" x2="8" y2="8.75" />
        <circle cx="8" cy="10.9" r="0.825" fill="currentColor" stroke="none" />
      </g>
    </Icon>
  );
}
