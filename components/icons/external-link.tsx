import { Icon, type IconProps } from "./icon";

/** IconMCP "external-link". */
export function ExternalLinkIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <g>
        <path d="M7 2.75 L4.75 2.75 C3.645 2.75 2.75 3.645 2.75 4.75 L2.75 11.25 C2.75 12.355 3.645 13.25 4.75 13.25 L11.25 13.25 C12.355 13.25 13.25 12.355 13.25 11.25 L13.25 9" />
        <line x1="7.5" y1="8.5" x2="13.25" y2="2.75" />
        <path d="M9.25 2.75 L13.25 2.75 L13.25 6.75" />
      </g>
    </Icon>
  );
}
