import { Icon, type IconProps } from "./icon";

/** IconMCP "page-speed-gauge". */
export function PageSpeedGaugeIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <g>
        <rect x="2" y="2" width="12" height="12" rx="2" />
        <line x1="2" y1="4.75" x2="14" y2="4.75" />
        <path d="M4.25 11.5 A3.75 3.75 0 0 1 11.75 11.5" />
        <line x1="8" y1="11.5" x2="9.25" y2="10.25" />
      </g>
    </Icon>
  );
}
