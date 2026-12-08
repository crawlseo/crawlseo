import { Icon, type IconProps } from "./icon";

/** IconMCP "globe". */
export function GlobeIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <g>
        <circle cx="8" cy="8" r="6" />
        <line x1="2" y1="8" x2="14" y2="8" />
        <ellipse cx="8" cy="8" rx="2.5" ry="6" />
      </g>
    </Icon>
  );
}
